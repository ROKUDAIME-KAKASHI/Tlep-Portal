"""The department's pages: choose a programme and a course, fill its TLEP, submit it."""
import io
import re

from flask import g, Blueprint, abort, flash, jsonify, redirect, render_template, request, send_file, url_for

from . import STATES, TERM
from . import files
from . import courses as C
from . import form as F
from . import review as V
from .auth import me, needs
from .db import Taken, dump, log, now, one, rows, run, when

bp = Blueprint("dept", __name__, url_prefix="/department")
EMAIL = re.compile(r"[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>.]+")


def department(code=None):
    return one("SELECT * FROM departments WHERE code=?", code or me()["dept"]) or abort(404)


def course(dept_code, key):
    return one("SELECT * FROM tleps WHERE id=? AND dept=?", key, dept_code) or abort(404)


def _programmes():
    return C.by_programme(me()["dept"]).get(me()["dept"], [])


# ---- the form, for the department and the Office alike
def own(data, row):
    """The form as this course's: its programme, code and title are the ones chosen, never typed over."""
    data = F.clean(data)
    data["course"].update(course_code=row["course_code"], course_title=row["course_title"],
                          programme=f"{row['programme']} - {row['programme_name']}")
    return data


def wrong_in(data, dept):
    return F.checks(data, credit_rule=bool(dept["credit_rule"]))


def _todo(data, dept):
    return len(F.gaps(data)) + len(wrong_in(data, dept))


def _reply(row, dept, **more):
    data = F.clean(row["data"])
    found = V.review(data, {"code": row["course_code"], "semester": row["semester"]})
    points = [f"{it['component']}: {found[it['item_no']][1]}" for it in V.POINTS if found[it["item_no"]][0] in ("no", "partially")]
    return {"ok": True, "rev": row["rev"], "points": points, "fixes": V.fixes(row, found), "gaps": F.gaps(data), "checks": wrong_in(data, dept),
            "saved": f"Last saved by {row['updated_by']}, {when(row['updated_at'])}.", **more}


def form_page(row, dept, **urls):
    """What the form's page needs. The Office gives no `save`, so it only reads."""
    return _reply(row, dept, data=F.clean(row["data"]), semester=row["semester"], urls=urls,
                  read_only=bool(row["sent_at"]) or "save" not in urls,
                  spec={"course": F.COURSE, "long": F.LONG, "levels": F.LEVELS, "sections": F.SECTIONS})


def word(row):
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", row["course_code"]).strip("_") or "course"
    return send_file(io.BytesIO(F.make_docx(F.clean(row["data"]))), as_attachment=True, download_name=f"TLEP_{name}.docx",
                     mimetype="application/vnd.openxmlformats-officedocument.wordprocessingml.document")


def _read_upload():
    """(form data, sections not found, "") of the uploaded document, or (None, [], why not)."""
    f = request.files.get("file")
    if not f or not f.filename:
        return None, [], "Choose a TLEP document first."
    try:
        g.upload = (f.filename, f.read())     # to be kept with the TLEP
        data, missing = F.read_document(g.upload[1], f.filename)
    except F.Unreadable as e:
        return None, [], str(e)
    optional = dict(F.SECTIONS)["wks"]        # only some programmes have it: not worth a warning
    g.semester = data.get("semester", 0)      # what the document says; the course's own semester is kept by the portal
    return F.clean(data), [m for m in missing if m != optional], ""


def _refuse(text, status=400):
    return jsonify(ok=False, error=text), status


# ---- where the send-back mail goes
def save_contacts(dept, spoc, hod):
    """"" or what is wrong with the two addresses."""
    for who, v in (("SPOC", spoc), ("HoD", hod)):
        if not EMAIL.fullmatch(v):
            return f"The {who}'s email address is not right. Please check it." if v else f"Type the {who}'s email address."
    run("UPDATE departments SET spoc=?, hod=? WHERE code=?", spoc, hod, dept["code"])
    return ""


def typed(key, most=200):
    return (request.form.get(key) or "").strip()[:most]


# ---- pages
@bp.route("/", methods=["GET", "POST"])
@needs("department")
def home():
    dept, programmes = department(), _programmes()
    was = {k: typed(k) for k in ("programme", "course", "semester", "course_code", "course_title")}
    was["programme"] = was["programme"] or request.args.get("programme", "")
    if request.method == "POST":
        key, wrong = _open(dept, programmes, was)
        if key:
            return redirect(url_for("dept.tlep", key=key))
        flash(wrong, "error")
    choices = {p["code"]: [{"semester": s["semester"], "batch": s["batch"], "courses": [
        {"code": r["course_code"], "title": r["course_title"], "state": "" if r["state"] == "new" else STATES[r["state"]]}
        for r in s["rows"]]} for s in p["sems"]] for p in programmes}
    mine = sorted((r for p in programmes for s in p["sems"] for r in s["rows"] if r["state"] != "new"), key=lambda r: r["updated_at"], reverse=True)
    return render_template("dept/home.html", dept=dept, programmes=programmes, choices=choices, typed=was, n=C.count(
        r for p in programmes for s in p["sems"] for r in s["rows"]), doing=sorted((r for r in mine if r["state"] in ("returned", "draft")),
        key=lambda r: r["state"] != "returned")[:6], away=[r for r in mine if r["state"] == "submitted"][:6]), \
        400 if request.method == "POST" else 200


@bp.post("/contacts")
@needs("department")
def contacts():
    wrong = save_contacts(department(), typed("spoc"), typed("hod"))
    flash(wrong or "The email addresses are saved.", "error" if wrong else "success")
    return redirect(url_for("dept.home"))


@bp.route("/programme/<code>")
@needs("department")
def programme(code):
    p = next((p for p in _programmes() if p["code"] == code), None) or abort(404)
    return render_template("dept/programme.html", dept=department(), p=p)


NO_ROOM = "The form is filled, but the file itself could not be kept: there is no more room for files. Please keep your copy and tell the Office."
ASK_SEMESTER = "The file does not say which semester this course is in, and the course is not in the list. Please choose the semester."
ASK_COURSE = "The file does not show a clear course code. Type the semester, code and title below, then press Open the TLEP again. Your file is kept."


def _detect_semester(read, p):
    """The semester the TLEP's cohort gives, or the only one there is; None when it is not known (it is asked, never guessed)."""
    sems = [s["semester"] for s in p["sems"]]
    if not sems:
        return None
    m = re.search(r"sem(?:ester)?\s*(\d+)", read["course"].get("cohort", ""), re.I)
    n = int(m.group(1)) if m else g.get("semester", 0)
    if n:                                     # one that is not running is asked, never put under another
        return n if n in sems else None
    return sems[0] if len(sems) == 1 else None


def _open(dept, programmes, was):
    """(the course's TLEP, "") or (None, what is wrong). One that has a TLEP is opened, never made twice.
    When a file is uploaded without picking a course, reads the file first to pull code, title, and semester."""
    p = next((p for p in programmes if p["code"] == was["programme"]), None)
    if not p:
        return None, "Choose the programme."
    upload = bool(request.files.get("file") and request.files["file"].filename)
    pre_read, pre_missing = None, []
    if was["course"] == "other":              # not in the course list
        code, title = C.code(was["course_code"]), C.title(was["course_title"])
        semester = next((s["semester"] for s in p["sems"] if str(s["semester"]) == was["semester"]), None)
        if not semester:
            return None, "Choose the semester."
        if not code or not title:
            return None, "Type the course code and the course title."
    elif not was["course"] and upload:        # upload-first: scrape course details from the file
        pre_read, pre_missing, wrong = _read_upload()
        if wrong:
            return None, wrong
        code = C.code(pre_read["course"]["course_code"])
        title = C.title(pre_read["course"]["course_title"]) or code
        if not code or len(code) > 25 or " " in pre_read["course"]["course_code"].strip():
            was.update(course_code="", course_title="" if len(title) > 120 or title == code else title)
            return None, ASK_COURSE
        listed_match = one("SELECT * FROM courses WHERE dept=? AND programme=? AND code=?", dept["code"], p["code"], code)
        semester = listed_match["semester"] if listed_match else _detect_semester(pre_read, p)
        if not semester:
            was.update(course_code=code, course_title=title)
            return None, ASK_SEMESTER
    else:
        code = was["course"]
        r = next((r for s in p["sems"] for r in s["rows"] if r["course_code"] == code), None)
        if not r:
            return None, "Choose the course, or upload a TLEP document."
        semester, title = r["semester"], r["course_title"]
    # typed or chosen, a listed course is as the list has it
    listed = one("SELECT * FROM courses WHERE dept=? AND programme=? AND code=?", dept["code"], p["code"], code)
    if listed:
        semester, title = listed["semester"], listed["title"]
    there = one("SELECT id, sent_at FROM tleps WHERE year=? AND dept=? AND programme=? AND course_code=?", TERM["year"], dept["code"], p["code"], code)
    if there:
        flash(f"{code} already has a TLEP. This is it." + (" Your document was not read: upload it here." if upload and not there["sent_at"] else ""), "info")
        return there["id"], ""
    if semester not in {s["semester"] for s in p["sems"]}:
        return None, f"Semester {semester} of this programme is not running this term."
    row = {"programme": p["code"], "programme_name": p["name"], "course_code": code, "course_title": title}
    data, missing, theirs = F.blank(), [], ""
    if listed:
        data["course"].update(credits=listed["credits"], ltpe=listed["ltpe"], ca_max=listed["ca"], ue_max=listed["ue"])
    if upload:
        if pre_read is not None:
            read, missing, wrong = pre_read, pre_missing, ""
        else:
            read, missing, wrong = _read_upload()
        if wrong:
            return None, wrong
        theirs = C.code(read["course"]["course_code"])
        read["course"].update({k: v for k, v in data["course"].items() if v})
        data = read
    if not data["pos"]:                       # the programme's outcomes, from another of its courses
        other = next((r for r in rows("SELECT data FROM tleps WHERE dept=? AND programme=? ORDER BY updated_at DESC LIMIT 30",
                                      dept["code"], p["code"]) if r["data"].get("pos")), None)
        if other:
            data["pos"] = F.clean(other["data"])["pos"]
    data = own(data, row)
    try:
        run("""INSERT INTO tleps (year, dept, programme, programme_name, semester, course_code, course_title, data, todo, done, updated_at, updated_by)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""", TERM["year"], dept["code"], p["code"], p["name"], semester, code, title, dump(data),
            _todo(data, dept), dump(F.done(data)), now(), me()["name"])
    except Taken:            # added by someone else this moment
        return None, f"{code} already has a TLEP. Choose it again to open it."
    if upload:
        other = f" The document is for {theirs}, not {code}. Please check it is the right one." if theirs and theirs != code else ""
        flash("Filled from the document. Please read it through." + other
              + (f" Not found in it: {', '.join(missing)}." if missing else ""), "warning" if missing or other else "success")
    log(me()["username"], "TLEP added", f"{p['code']} {code}")
    key = one("SELECT id FROM tleps WHERE year=? AND dept=? AND programme=? AND course_code=?", TERM["year"], dept["code"], p["code"], code)["id"]
    if upload and not files.keep(key, *g.upload, me()["name"]):
        flash(NO_ROOM, "warning")
    return key, ""


@bp.route("/tlep/<int:key>")
@needs("department")
def tlep(key):
    dept, row = department(), course(me()["dept"], key)
    urls = {"save": url_for("dept.save", key=key), "read": url_for("dept.read", key=key),
            "word": url_for("dept.as_word", key=key), "submit": url_for("dept.submit", key=key)}
    return render_template("dept/tlep.html", dept=dept, row=row, state=C.state(row), form=form_page(row, dept, **urls), score=C.score(row))


def tlep_report(row):
    """What the report of one TLEP shows: its points by section, and the counts. No email address is in it."""
    points, sections = V.checklist(row), {}
    for p in points:
        sections.setdefault(p["section"], []).append(p)
    of = lambda ps: V.score(p["status"] for p in ps)                                  # noqa: E731
    return {"dept": department(row["dept"]), "row": row, "state": C.state(row), "statuses": V.STATUSES, "score": of(points),
            "kinds": [(name, of([p for p in points if p["kind"] == kind])) for name, kind in (("Completeness", "completeness"), ("Consistency", "consistency"))],
            "sections": [(name, of(ps), ps) for name, ps in sections.items()], "points": points}


@bp.route("/news")
@needs("department")
def news():
    """What the Office decided, for the message on an open page."""
    out = []
    for r in rows("SELECT id, course_code, approved_at, returned, sent_at FROM tleps WHERE dept=? AND (approved_at IS NOT NULL OR returned IS NOT NULL)", me()["dept"]):
        at, word = (r["approved_at"], "approved by the Office") if r["approved_at"] else (r["returned"]["at"], "sent back by the Office")
        out.append({"key": f"{r['id']} {at}", "text": f"{r['course_code']} is {word}.", "url": url_for("dept.tlep", key=r["id"])})
    return jsonify(items=out)


@bp.post("/tlep/<int:key>/save")
@needs("department")
def save(key):
    """Body {data, rev}. Saves only over the version the page was opened with."""
    dept, row, body = department(), course(me()["dept"], key), request.get_json(silent=True)
    if not isinstance(body, dict) or not isinstance(body.get("data"), dict) or not isinstance(body.get("rev"), int):
        return _refuse("Nothing to save.")
    if row["sent_at"]:
        return _refuse("This TLEP is submitted, so it cannot be changed. Reload the page.", 409)
    data = own(body["data"], row)
    if not run("UPDATE tleps SET data=?, todo=?, done=?, updated_at=?, updated_by=?, rev=rev+1 WHERE id=? AND rev=? AND sent_at IS NULL",
               dump(data), _todo(data, dept), dump(F.done(data)), now(), me()["name"], key, body["rev"]):
        return _refuse("Someone else has changed this TLEP. Reload the page to see their changes.", 409)
    return jsonify(_reply({**course(dept["code"], key), "data": data, "rev": body["rev"] + 1}, dept))


@bp.post("/tlep/<int:key>/read")
@needs("department")
def read(key):
    """Read a document for the form on the page, and keep the file. The form is not saved here. One for another course is
    kept only when the person says it is right (`keep`)."""
    row = course(me()["dept"], key)
    if row["sent_at"]:
        return _refuse("This TLEP is submitted, so it cannot be changed. Reload the page.", 409)
    data, missing, wrong = _read_upload()
    if wrong:
        return _refuse(wrong)
    theirs = C.code(data["course"]["course_code"])
    warning = f"This document is for {theirs}, but this course is {row['course_code']}." if theirs and theirs != row["course_code"] else ""
    kept = (not warning or typed("keep") == "1") and files.keep(key, *g.upload, me()["name"])
    return jsonify(ok=True, data=data, not_found=missing, warning=warning, files=files.of(key),
                   no_room="" if kept or warning and typed("keep") != "1" else NO_ROOM)


@bp.route("/tlep/<int:key>/word")
@needs("department")
def as_word(key):
    return word(course(me()["dept"], key))


@bp.post("/tlep/<int:key>/submit")
@needs("department")
def submit(key):
    """Body {rev}: what the person saw is what is submitted. Empty boxes do not stop it: the 53 points show them as not met.
    A wrong value does (marks that do not add up, an email address that is not one), and so does a TLEP with nothing in it."""
    dept, row, body = department(), course(me()["dept"], key), request.get_json(silent=True)
    data = F.clean(row["data"])
    left = wrong_in(data, dept)
    if left:
        return _refuse(f"It cannot be submitted yet: {len(left)} to correct. First: {left[0]['text']}.")
    if not F.has_content(data):
        return _refuse("It cannot be submitted yet: it has no course outcomes, contents, sessions or assessments.")
    empty = len(F.gaps(data))
    if not dept["spoc"] or not dept["hod"]:
        return _refuse("Add the SPOC's and the HoD's email address on the TLEP page first. The Office's reply goes there.")
    at = now()                                # the 53 points are checked at once; the Office sees the result with the TLEP
    checked = {"answers": V.answers_of(V.checklist({**row, "sent_at": at, "rev": row["rev"]})), "by": "Automatic check", "at": at, "rev": row["rev"]}
    if not run("""UPDATE tleps SET sent_at=?, sent_by=?, todo=?, seen_at=NULL, review=? WHERE id=? AND rev=? AND sent_at IS NULL""",
               at, me()["name"], empty, dump(checked), key, body.get("rev") if isinstance(body, dict) else None):
        return _refuse("This TLEP has changed since the page was opened. Reload the page and submit again.", 409)
    log(me()["username"], "TLEP submitted", f"{row['programme']} {row['course_code']}" + (f", {empty} empty" if empty else ""))
    return jsonify(ok=True, next=f"/department/tlep/{key}")


@bp.post("/tlep/<int:key>/reopen")
@needs("department")
def reopen(key):
    """Edit again, until the Office approves it."""
    row = course(me()["dept"], key)
    if run("UPDATE tleps SET sent_at=NULL, rev=rev+1 WHERE id=? AND sent_at IS NOT NULL AND approved_at IS NULL", key):
        log(me()["username"], "TLEP reopened", f"{row['programme']} {row['course_code']}")
        flash("You can edit it again. Submit it when you have finished.", "info")
    else:
        flash("An approved TLEP cannot be changed. Ask the Office to send it back.", "error")
    return redirect(url_for("dept.tlep", key=key))


@bp.post("/tlep/<int:key>/remove")
@needs("department")
def remove(key):
    row = course(me()["dept"], key)
    if run("DELETE FROM tleps WHERE id=? AND sent_at IS NULL", key):
        run("DELETE FROM shares WHERE kind='tlep' AND ref=?", str(key))
        files.forget(key)
        log(me()["username"], "TLEP removed", f"{row['programme']} {row['course_code']}")
        flash(f"The TLEP of {row['course_code']} is removed.", "success")
    else:
        flash("A submitted TLEP cannot be removed.", "error")
    return redirect(url_for("dept.programme", code=row["programme"]))
