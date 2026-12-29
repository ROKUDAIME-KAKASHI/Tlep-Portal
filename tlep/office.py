"""The Office's pages: how far each department is, the checklist, approve or send back, course lists and logins."""
import secrets

from flask import Blueprint, abort, current_app, flash, jsonify, redirect, render_template, request, send_file, url_for

from . import TERM
from . import courses as C
from . import mailer
from . import review as V
from .auth import me, needs, set_login
from .db import dump, log, now, one, rows, run
from .dept import course, department, form_page, save_contacts, tlep_report, typed, word

bp = Blueprint("office", __name__, url_prefix="/office")


@bp.route("/")
@needs("office")
def home():
    all_of = C.by_programme()
    table = [{"dept": d, "n": C.total(p["n"] for p in all_of.get(d["code"], []))} for d in rows("SELECT * FROM departments ORDER BY name, campus")]
    return render_template("office/home.html", table=table, n=C.total(r["n"] for r in table), inbox=_inbox())


def _inbox():
    """The TLEPs waiting for the Office, the newest first."""
    return [{**r, "score": C.score(r)} for r in rows("""SELECT t.id, t.dept, t.course_code, t.course_title, t.programme, t.semester, t.sent_at,
            t.seen_at, t.review, d.name dept_name, d.campus FROM tleps t JOIN departments d ON d.code=t.dept
            WHERE t.sent_at IS NOT NULL AND t.approved_at IS NULL ORDER BY t.sent_at DESC""")]


@bp.route("/news")
@needs("office")
def news():
    """What came in, for the count in the menu, the list on the first page and the message on an open page."""
    inbox = _inbox()
    return jsonify(count=len(inbox), html=render_template("office/_inbox.html", inbox=inbox), items=[
        {"key": f"{r['id']} {r['sent_at']}", "text": f"New TLEP: {r['course_code']} {r['course_title']}, {r['dept_name']}.",
         "url": url_for("office.tlep", code=r["dept"], key=r["id"]) + "#checklist"} for r in inbox])


@bp.route("/department/<code>")
@needs("office")
def dept_page(code):
    """One department's analysis: its courses by state, programme and semester, and the points most often not met."""
    return render_template("office/department.html", **dept_report(department(code)))


def dept_report(dept):
    programmes, sems = C.by_programme(dept["code"]).get(dept["code"], []), {}
    for p in programmes:
        for s in p["sems"]:
            sems.setdefault(s["semester"], []).extend(s["rows"])
    return {"dept": dept, "programmes": programmes, "n": C.total(p["n"] for p in programmes),
            "sems": [(s, C.count(r)) for s, r in sorted(sems.items()) if r], "unmet": C.unmet(r for s in sems.values() for r in s)}


# ---- reports, and the links that open them without a login
def _share(kind, ref):
    s = one("SELECT * FROM shares WHERE kind=? AND ref=?", kind, ref)
    return s and {**s, "url": (current_app.config["PUBLIC_URL"] or request.host_url.rstrip("/")) + url_for("office.shared", token=s["token"])}


@bp.route("/department/<code>/report")
@needs("office")
def dept_report_page(code):
    return render_template("report/department.html", share=_share("dept", code), kind="dept", ref=code, **dept_report(department(code)))


@bp.route("/department/<code>/tlep/<int:key>/report")
@needs("office")
def report(code, key):
    row = course(code, key)
    if not row["review"]:
        abort(404)
    return render_template("report/tlep.html", share=_share("tlep", str(key)), kind="tlep", ref=key, **tlep_report(row))


@bp.post("/share")
@needs("office")
def share():
    """Make the report's link, or stop it. A link made again is a new one."""
    kind, ref = request.form.get("kind"), typed("ref")
    if kind == "dept":
        back = url_for("office.dept_report_page", code=department(ref)["code"])
    else:
        row = one("SELECT id, dept FROM tleps WHERE id=? AND review IS NOT NULL", ref) or abort(404)
        kind, back = "tlep", url_for("office.report", code=row["dept"], key=row["id"])
    if request.form.get("what") == "stop":
        run("DELETE FROM shares WHERE kind=? AND ref=?", kind, ref)
        flash("The link is stopped. It no longer opens.", "success")
    else:
        run("INSERT OR IGNORE INTO shares VALUES (?,?,?,?,?)", secrets.token_urlsafe(18), kind, ref, now(), me()["name"])
        flash("The link is ready. Anyone who has it can read this report without a login.", "success")
    log(me()["username"], "report link stopped" if request.form.get("what") == "stop" else "report link made", f"{kind} {ref}")
    return redirect(back)


@bp.route("/shared/<token>")
def shared(token):
    """A report opened by its link: read only, as it is now, with no email address."""
    s = one("SELECT * FROM shares WHERE token=?", token) or abort(404)
    if s["kind"] == "dept":
        page = render_template("report/department.html", public=True, **dept_report(department(s["ref"])))
    else:
        row = one("SELECT * FROM tleps WHERE id=? AND review IS NOT NULL", s["ref"]) or abort(404)
        page = render_template("report/tlep.html", public=True, **tlep_report(row))
    return page, {"X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer"}


# ---- one TLEP
@bp.route("/department/<code>/tlep/<int:key>")
@needs("office")
def tlep(code, key):
    dept, row = department(code), course(code, key)
    if row["sent_at"] and not row["seen_at"]:
        run("UPDATE tleps SET seen_at=? WHERE id=? AND rev=?", now(), key, row["rev"])
    return render_template("office/tlep.html", dept=dept, row=row, state=C.state(row), statuses=V.STATUSES,
                           points=V.checklist(row) if row["sent_at"] or row["review"] else [],
                           form=form_page(row, dept, word=url_for("office.as_word", code=code, key=key)))


@bp.route("/department/<code>/tlep/<int:key>/word")
@needs("office")
def as_word(code, key):
    return word(course(code, key))


@bp.post("/department/<code>/tlep/<int:key>/review")
@needs("office")
def review(code, key):
    """Save the checklist; then, as asked, approve the TLEP or go on to send it back."""
    row, what = course(code, key), request.form.get("what")
    here = redirect(url_for("office.tlep", code=code, key=key) + "#checklist")
    answers = {}
    for it in V.POINTS:
        k = str(it["item_no"])
        status = request.form.get(f"s{k}")
        answers[k] = {"status": status if status in V.STATUSES else "", "note": typed(f"n{k}", 500)}
    left = [k for k, a in answers.items() if a["status"] not in V.MET]
    approve = what == "approve" and not left
    at, who = now(), me()["name"]
    if typed("rev") != str(row["rev"]) or not run(
            "UPDATE tleps SET review=?, approved_at=?, approved_by=? WHERE id=? AND rev=? AND sent_at IS NOT NULL AND approved_at IS NULL",
            dump({"answers": answers, "by": who, "at": at, "rev": row["rev"]}), at if approve else None, who if approve else None, key, row["rev"]):
        flash("This TLEP has changed since you opened it, so the checklist was not saved. This is how it is now.", "error")
        return here
    if approve:
        log(me()["username"], "TLEP approved", f"{code} {row['programme']} {row['course_code']}")
        flash(f"{row['course_code']} is approved.", "success")
        return redirect(url_for("office.dept_page", code=code))
    if what == "approve":
        flash(f"The checklist is saved, but the TLEP is not approved: {len(left)} of {len(V.POINTS)} points are not met or not "
              f"answered (no. {', '.join(left[:12])}{' …' if len(left) > 12 else ''}).", "error")
    elif what == "return" and V.letter(row, answers):
        return redirect(url_for("office.send_back", code=code, key=key))
    elif what == "return":
        flash("The checklist is saved. To send the TLEP back, mark at least one point No or Partly.", "error")
    else:
        flash("The checklist is saved.", "success")
    return here


@bp.route("/department/<code>/tlep/<int:key>/send-back", methods=["GET", "POST"])
@needs("office")
def send_back(code, key):
    """The mail as it will go, to the SPOC with the HoD in copy; a POST sends the TLEP back and mails it. One already sent
    back is only mailed again."""
    dept, row = department(code), course(code, key)
    before, here = C.state(row), redirect(url_for("office.tlep", code=code, key=key))
    text = row["returned"]["text"] if before == "returned" else V.letter(row, (row["review"] or {}).get("answers") or {})
    if before == "draft" or not text:
        flash("Go through the checklist first, and mark what is not met.", "error")
        return here
    to, subject = {"spoc": dept["spoc"], "hod": dept["hod"]}, f"TLEP sent back: {row['course_code']} {row['course_title']}"
    if request.method == "POST":
        to, text = {"spoc": typed("spoc"), "hod": typed("hod")}, typed("text", 8000).replace("\r", "")
        wrong = "This TLEP has changed since you opened this page. Please look at it again." if typed("rev") != str(row["rev"]) \
            else save_contacts(dept, **to) or ("" if text else "Write the reasons.")
        if wrong:
            flash(wrong, "error")
        else:
            back = {"at": now(), "by": me()["name"], **(row["returned"] if before == "returned" else {}), "text": text}
            if not run(f"""UPDATE tleps SET returned=?, sent_at=NULL, approved_at=NULL, approved_by=NULL, rev=rev+1
                           WHERE id=? AND rev=? AND sent_at IS {'NULL' if before == 'returned' else 'NOT NULL'}""", dump(back), key, row["rev"]):
                flash("This TLEP has changed since you opened this page. Nothing was sent.", "error")
                return here
            portal = current_app.config["PUBLIC_URL"]
            why = mailer.send(to["spoc"], to["hod"], subject, f"Dear SPOC,\n\n{text}\n\nOffice of Academic Affairs" + (f"\n{portal}" if portal else ""))
            run("UPDATE tleps SET returned=json_set(returned, '$.mail', json(?)) WHERE id=?", dump({"at": now(), "why": why}), key)
            log(me()["username"], "TLEP sent back", f"{code} {row['programme']} {row['course_code']}" + (" (mail failed)" if why else ""))
            if why:
                flash(f"{row['course_code']} is sent back and the department sees the reasons here, but the mail did not go: {why}", "warning")
                return here
            flash(f"{row['course_code']} is sent back and mailed to the SPOC, with the HoD in copy.", "success")
            return redirect(url_for("office.dept_page", code=code))
    return render_template("office/send_back.html", dept=dept, row=row, state=before, to=to, subject=subject, text=text)


# ---- course lists
@bp.route("/courses", methods=["GET", "POST"])
@needs("office")
def course_lists():
    wrong = []
    if request.method == "POST":
        f = request.files.get("file")
        found, new, wrong = C.read_list(f.read()) if f and f.filename else ([], {}, ["Choose the Excel file first."])
        if not wrong:
            C.save_list(found, new, request.form.get("replace") == "1")
            log(me()["username"], "course list loaded", f"{len(found)} courses")
            flash(f"{len(found)} course{'s are' if len(found) != 1 else ' is'} in the lists"
                  + (f", with {len(new)} new programme{'s' if len(new) != 1 else ''}" if new else "") + ".", "success")
            return redirect(url_for("office.course_lists"))
    table = rows("""SELECT d.code, d.name, d.campus, (SELECT COUNT(*) FROM programmes WHERE dept=d.code) programmes,
                    (SELECT COUNT(DISTINCT programme) FROM courses WHERE dept=d.code) filled,
                    (SELECT COUNT(*) FROM courses WHERE dept=d.code) courses FROM departments d ORDER BY d.name, d.campus""")
    return render_template("office/courses.html", table=table, wrong=wrong), 400 if wrong else 200


@bp.route("/courses/template")
@needs("office")
def course_template():
    return send_file(C.template(), as_attachment=True, download_name=f"TLEP course list {TERM['year']} even.xlsx",
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


# ---- logins
@bp.route("/logins", methods=["GET", "POST"])
@needs("office")
def logins():
    """A POST makes the login of one department, or of every department without one. Passwords are shown this once."""
    made = []
    if request.method == "POST":
        which = request.form.get("dept")
        found = rows("SELECT * FROM departments WHERE code=?", which) if which else \
            rows("SELECT * FROM departments WHERE code NOT IN (SELECT dept FROM users WHERE dept IS NOT NULL) ORDER BY name, campus")
        if which and not found:
            abort(404)
        for d in found:
            made.append({"dept": d, "username": d["code"].lower(), "password": set_login(d["code"].lower(), "department", d["code"], d["name"])})
        log(me()["username"], "logins made", ", ".join(m["dept"]["code"] for m in made))
        if not made:
            flash("Every department already has a login.", "info")
    table = rows("SELECT d.code, d.name, d.campus, u.username, u.last_login, u.must_change FROM departments d LEFT JOIN users u ON u.dept=d.code ORDER BY d.name, d.campus")
    return render_template("office/logins.html", table=table, made=made)
