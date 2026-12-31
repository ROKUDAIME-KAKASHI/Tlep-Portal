"""JSON API blueprint for the React + Tailwind + Framer Motion frontend (/api/*)
and static serving of the built SPA (/app/*). Reuses all existing backend logic verbatim."""
import sqlite3
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path

from flask import Blueprint, current_app, get_flashed_messages, jsonify, redirect, request, send_file, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

from . import STATES, TERM
from . import files as K
from . import track as T
from . import auth as A
from . import courses as C
from . import dept as D
from . import form as F
from . import mailer
from . import office as O
from . import reports as R
from . import review as V
from .db import Taken, dump, log, now, one, rows, run, set_returned

bp = Blueprint("api", __name__)
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def _err(text, status=400, **more):
    return jsonify(ok=False, error=text, **more), status


def _need(role=None):
    def wrap(fn):
        @wraps(fn)
        def inner(*args, **kwargs):
            u = A.me()
            if not u:
                return _err("You are signed out.", 401)
            if u["must_change"]:
                return _err("Please choose your own password first.", 403, must_change=True)
            if role and u["role"] != role:
                return _err("You cannot open this with your login.", 403)
            return fn(*args, **kwargs)
        return inner
    return wrap


def _user_json(u):
    if not u:
        return None
    waiting = one("SELECT COUNT(*) n FROM tleps WHERE sent_at IS NOT NULL AND approved_at IS NULL")["n"] if u["role"] == "office" else 0
    name = one("SELECT name FROM departments WHERE code=?", u["dept"])["name"] if u.get("as_office") else u["name"]
    return {"username": u["username"], "role": u["role"], "dept": u["dept"], "name": name,
            "must_change": bool(u["must_change"]), "waiting": waiting, "as_office": bool(u.get("as_office"))}


def _spec():
    return {"course": F.COURSE, "long": F.LONG, "levels": F.LEVELS, "sections": F.SECTIONS}


# ---- binary downloads used by the React SPA
@bp.get("/department/tlep/<int:key>/word")
@_need("department")
def dept_word_download(key):
    return D.word(D.course(A.me()["dept"], key))


@bp.get("/office/department/<code>/tlep/<int:key>/word")
@_need("office")
def office_word_download(code, key):
    return D.word(D.course(code, key))


@bp.get("/api/dept/tlep/<int:key>/file/<int:no>")
@_need("department")
def dept_file(key, no):
    D.course(A.me()["dept"], key)
    return K.send(key, no) or _err("This file is not here any more. Please reload.", 404)


@bp.get("/api/office/department/<code>/tlep/<int:key>/file/<int:no>")
@_need("office")
def office_file(code, key, no):
    D.course(code, key)
    return K.send(key, no) or _err("This file is not here any more. Please reload.", 404)


@bp.get("/office/courses/template")
@_need("office")
def office_template_download():
    return send_file(C.template(), as_attachment=True, download_name=f"TLEP course list {TERM['year']} even.xlsx",
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


# ---- serve built React SPA at / (and redirect legacy /app/)
@bp.route("/app")
@bp.route("/app/")
@bp.route("/app/<path:path>")
def legacy_app(path=""):
    return redirect("/" + path, code=301)


@bp.route("/")
@bp.route("/<path:path>")
def spa(path=""):
    if path.startswith("api/"):
        return _err("Not found.", 404)
    if not DIST.exists():
        return "Frontend not built yet. Run `npm run build` in frontend/.", 404
    if path.startswith("office/shared/"):     # a report's link: the page is there only while the link is on
        found = one("SELECT 1 FROM shares WHERE token=?", path.removeprefix("office/shared/"))
        r = send_from_directory(DIST, "index.html")
        r.headers.update({"X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer"})
        return r, 200 if found else 404
    if not path and not A.has_any_cookie() and (DIST / "welcome" / "index.html").is_file():
        r = send_from_directory(DIST / "welcome", "index.html")   # the page before the login; signed in, / is their own page
        r.headers.update({"Cache-Control": "no-store", "Vary": "Cookie"})
        return r
    target = DIST / path
    if path and target.is_file():
        return send_from_directory(DIST, path)
    return send_from_directory(DIST, "index.html")


# ---- auth
@bp.get("/api/me")
def me():
    u = A.me()                                 # the token: a tab keeps the login it was opened with
    return jsonify(ok=True, user=_user_json(u), term=TERM, states=STATES, shortest=A.SHORTEST, token=A.make_token(u) if u else None)


@bp.post("/api/login")
def login():
    body = request.get_json(silent=True) or {}
    name = (body.get("username") or "").strip().lower()[:80]
    pw = body.get("password") or ""
    since = (datetime.now(timezone.utc) - timedelta(minutes=A.MINUTES)).isoformat(timespec="seconds")
    run("DELETE FROM wrong WHERE at < ?", since)
    keys = [f"u:{name}", f"a:{request.remote_addr}"]
    tries = [one("SELECT COUNT(*) n FROM wrong WHERE key=?", k)["n"] for k in keys]
    if tries[0] >= A.TRIES or tries[1] >= A.TRIES * 5:
        return _err(f"Too many wrong passwords. Please wait {A.MINUTES} minutes and try again.", 429)
    u = one("SELECT * FROM users WHERE username=?", name)
    if not u or not check_password_hash(u["password"], pw):
        for k in keys:
            run("INSERT INTO wrong VALUES (?,?)", k, now())
        return _err("The username or password is not right.", 401)
    run("DELETE FROM wrong WHERE key=?", keys[0])
    run("UPDATE users SET last_login=? WHERE username=?", now(), name)
    token = A.make_token(u)
    resp = jsonify(ok=True, user=_user_json(u), term=TERM, states=STATES, token=token)
    A.set_role_cookie(resp, u)
    return resp


@bp.post("/api/logout")
def logout():
    resp = jsonify(ok=True)
    A.clear_role_cookie(resp, A.request_area())
    return resp


@bp.post("/api/password")
def password():
    u = A.me()
    if not u:
        return _err("You are signed out.", 401)
    if u.get("as_office"):
        return _err("Go back to the Office to change a password.", 403)
    body = request.get_json(silent=True) or {}
    old, new, again = body.get("old") or "", body.get("new") or "", body.get("again") or ""
    wrong = ("The present password is not right." if not check_password_hash(u["password"], old) else
             f"The new password needs at least {A.SHORTEST} characters." if len(new) < A.SHORTEST else
             "The two new passwords are not the same." if new != again else
             "Choose a password different from the present one." if new == old else "")
    if wrong:
        return _err(wrong, 400)
    run("UPDATE users SET password=?, must_change=0, version=version+1 WHERE username=?", generate_password_hash(new), u["username"])
    log(u["username"], "password changed")
    if u["role"] == "office":
        (current_app.config["FOLDER"] / "first-login.txt").unlink(missing_ok=True)
    fresh = one("SELECT * FROM users WHERE username=?", u["username"])
    token = A.make_token(fresh)
    resp = jsonify(ok=True, user=_user_json(fresh), token=token)
    A.set_role_cookie(resp, fresh)
    return resp


# ---- live news
@bp.get("/api/news")
@_need()
def news():
    u = A.me()
    if u["role"] == "office":
        inbox = O._inbox()
        return jsonify(ok=True, count=len(inbox), items=[
            {"key": f"{r['id']} {r['sent_at']}",
             "text": f"New TLEP: {r['course_code']} {r['course_title']}, {r['dept_name']}.",
             "url": f"/office/department/{r['dept']}/tlep/{r['id']}#checklist"} for r in inbox])
    found = rows("""SELECT id, course_code, course_title, approved_at, returned FROM tleps
                    WHERE dept=? AND (approved_at IS NOT NULL OR returned IS NOT NULL) ORDER BY updated_at DESC LIMIT 20""", u["dept"])
    items = []
    for r in found:
        if r["approved_at"]:
            items.append({"key": f"{r['id']} a {r['approved_at']}", "text": f"{r['course_code']} {r['course_title']} is approved.", "url": f"/department/tlep/{r['id']}"})
        elif r["returned"] and r["returned"].get("at"):
            items.append({"key": f"{r['id']} r {r['returned']['at']}", "text": f"{r['course_code']} {r['course_title']} was sent back.", "url": f"/department/tlep/{r['id']}"})
    return jsonify(ok=True, items=items)


# ---- department
@bp.get("/api/dept/home")
@_need("department")
def dept_home():
    dept, programmes = D.department(), D._programmes()
    choices = {p["code"]: [{"semester": s["semester"], "batch": s["batch"], "courses": [
        {"code": r["course_code"], "title": r["course_title"], "state": "" if r["state"] == "new" else STATES[r["state"]]}
        for r in s["rows"]]} for s in p["sems"]] for p in programmes}
    mine = sorted((r for p in programmes for s in p["sems"] for r in s["rows"] if r["state"] != "new"),
                  key=lambda r: r["updated_at"], reverse=True)
    return jsonify(ok=True, dept=dept, programmes=programmes, choices=choices, last_date=T.last_date(),
                   track=T.of({dept["code"]: programmes}, dept["code"])[dept["code"]],
                   n=C.count(r for p in programmes for s in p["sems"] for r in s["rows"]),
                   doing=sorted((r for r in mine if r["state"] in ("returned", "draft")), key=lambda r: r["state"] != "returned"),
                   away=[r for r in mine if r["state"] == "submitted"])


@bp.post("/api/dept/contacts")
@_need("department")
def dept_contacts():
    body = request.get_json(silent=True) or {}
    wrong = D.save_contacts(D.department(), (body.get("spoc") or "").strip()[:200], (body.get("hod") or "").strip()[:200])
    if wrong:
        return _err(wrong, 400)
    return jsonify(ok=True, dept=D.department())


@bp.post("/api/dept/expected")
@_need("department")
def dept_expected():
    """Body {items: [{programme, semester, n}]}: how many courses there are this term. n null: not known."""
    body = request.get_json(silent=True)
    wrong = T.save_expected(A.me()["dept"], body.get("items") if isinstance(body, dict) else None, A.me()["name"])
    if wrong:
        return _err(wrong, 400)
    log(A.me()["username"], "course counts saved", A.me()["dept"])
    return jsonify(ok=True)


@bp.post("/api/dept/programmes/read")
@_need("department")
def dept_programmes_read():
    """The programmes in a file, or in the names typed. Saves nothing."""
    f = request.files.get("file")
    try:
        found = C.read_programmes(A.me()["dept"], (request.form.get("text") or "")[:20000], f.read() if f and f.filename else b"")
    except Exception as e:
        return _err(str(e) if isinstance(e, F.Unreadable) else "This file could not be read. Paste the names instead.", 400)
    return jsonify(ok=True, found=found) if found else _err("No programme name was found. Paste the names, one on each line.", 400)


@bp.post("/api/dept/programmes")
@_need("department")
def dept_programmes_add():
    items = (request.get_json(silent=True) or {}).get("items")
    try:
        wrong = C.add_programmes(A.me()["dept"], items, A.me()["name"])
    except (Taken, sqlite3.IntegrityError):
        wrong = "One of them was added by someone else just now. Please reload."
    if wrong:
        return _err(wrong, 400)
    log(A.me()["username"], "programmes added", ", ".join(C.code(p["code"]) for p in items)[:500])
    return jsonify(ok=True, count=len(items))


@bp.delete("/api/dept/programmes/<code>")
@_need("department")
def dept_programmes_remove(code):
    wrong = C.remove_programme(A.me()["dept"], code)
    if wrong:
        return _err(wrong, 409)
    log(A.me()["username"], "programme removed", code)
    return jsonify(ok=True)


@bp.get("/api/export/<code>")
@_need()
def export(code):
    """All that is kept of one department: its programmes, courses and TLEPs, whole. A department gets its own only. No login and no share link."""
    if A.me()["role"] != "office" and code != A.me()["dept"]:
        return _err("Not found.", 404)
    dept = D.department(code)
    tleps = [{**{k: v for k, v in r.items() if k != "todo"}, "state": C.state(r), "score": C.score(r)} for r in rows("SELECT * FROM tleps WHERE dept=? ORDER BY id", code)]
    return jsonify(ok=True, department=dept, tleps=tleps, programmes=rows("SELECT * FROM programmes WHERE dept=? ORDER BY place", code),
                   courses=rows("SELECT * FROM courses WHERE dept=? ORDER BY programme, semester, code", code))


@bp.post("/api/dept/open")
@_need("department")
def dept_open():
    dept, programmes = D.department(), D._programmes()
    was = {k: (request.form.get(k) or "").strip()[:200] for k in ("programme", "course", "semester", "course_code", "course_title")}
    key, wrong = D._open(dept, programmes, was)
    said = [{"kind": kind, "text": text} for kind, text in get_flashed_messages(with_categories=True)]
    if not key:
        more = {"need": "semester", "course_code": was["course_code"], "course_title": was["course_title"]} if wrong in (D.ASK_SEMESTER, D.ASK_COURSE) else {}
        return _err(wrong, 400, **more)
    return jsonify(ok=True, id=key, messages=said)


@bp.get("/api/dept/programme/<code>")
@_need("department")
def dept_programme(code):
    p = next((p for p in D._programmes() if p["code"] == code), None)
    if not p:
        return _err("Programme not found.", 404)
    return jsonify(ok=True, dept=D.department(), programme=p)


@bp.get("/api/dept/tlep/<int:key>")
@_need("department")
def dept_tlep(key):
    dept, row = D.department(), D.course(A.me()["dept"], key)
    data = F.clean(row["data"])
    found = V.review(data, {"code": row["course_code"], "semester": row["semester"]})
    points = [f"{it['component']}: {found[it['item_no']][1]}" for it in V.POINTS if found[it["item_no"]][0] in ("no", "partially")]
    return jsonify(ok=True, dept=dept, row={**row, "data": data}, state=C.state(row), score=C.score(row), done=F.done(data),
                   rev=row["rev"], read_only=bool(row["sent_at"]), gaps=F.gaps(data), checks=D.wrong_in(data, dept),
                   points=points, fixes=V.fixes(row, found), letter_edited=bool(row["returned"]) and row["returned"]["text"] != V.letter(row, (row["review"] or {}).get("answers") or {}),
                   spec=_spec(), files=K.of(key), word_url=f"/department/tlep/{key}/word")


@bp.post("/api/dept/tlep/<int:key>/save")
@_need("department")
def dept_save(key):
    return D.save(key)


@bp.post("/api/dept/tlep/<int:key>/read")
@_need("department")
def dept_read(key):
    return D.read(key)


@bp.post("/api/dept/tlep/<int:key>/submit")
@_need("department")
def dept_submit(key):
    return D.submit(key)


@bp.post("/api/dept/tlep/<int:key>/reopen")
@_need("department")
def dept_reopen(key):
    row = D.course(A.me()["dept"], key)
    if not run("UPDATE tleps SET sent_at=NULL, sent_by=NULL, rev=rev+1 WHERE id=? AND sent_at IS NOT NULL AND approved_at IS NULL", key):
        return _err("An approved TLEP cannot be changed. Ask the Office to send it back." if row["approved_at"]
                    else "This TLEP is already open for editing. Please reload.", 409)
    log(A.me()["username"], "TLEP reopened", f"{row['programme']} {row['course_code']}")
    return jsonify(ok=True)


@bp.delete("/api/dept/tlep/<int:key>")
@_need("department")
def dept_remove(key):
    row = D.course(A.me()["dept"], key)
    if row["sent_at"]:
        return _err("A submitted TLEP cannot be removed.", 409)
    if not run("DELETE FROM tleps WHERE id=? AND sent_at IS NULL", key):
        return _err("A submitted TLEP cannot be removed.", 409)
    R.stop("tlep", key)
    K.forget(key)
    log(A.me()["username"], "TLEP removed", f"{row['programme']} {row['course_code']}")
    return jsonify(ok=True)


# ---- office
@bp.get("/api/office/home")
@_need("office")
def office_home():
    all_of = C.by_programme()
    table = [{"dept": d, "n": C.total(p["n"] for p in all_of.get(d["code"], []))}
             for d in rows("SELECT * FROM departments ORDER BY name, campus")]
    return jsonify(ok=True, table=table, n=C.total(r["n"] for r in table), inbox=O._inbox())


@bp.get("/api/office/department/<code>")
@_need("office")
def office_dept(code):
    return jsonify(ok=True, **O.dept_report(D.department(code)))


@bp.get("/api/office/department/<code>/tlep/<int:key>")
@_need("office")
def office_tlep(code, key):
    dept, row = D.department(code), D.course(code, key)
    if row["sent_at"] and not row["seen_at"]:
        run("UPDATE tleps SET seen_at=? WHERE id=? AND rev=?", now(), key, row["rev"])
    data = F.clean(row["data"])
    points = V.checklist(row) if row["sent_at"] or row["review"] else []
    return jsonify(ok=True, dept=dept, row={**row, "data": data}, state=C.state(row),
                   points=points, statuses=V.STATUSES, spec=_spec(),
                   gaps=F.gaps(data), checks=D.wrong_in(data, dept), files=K.of(key),
                   word_url=f"/office/department/{code}/tlep/{key}/word")


def _mail(row, spoc, hod, text):
    """Mail the reasons to the SPOC with the HoD in copy, and keep how it went. "" or why it did not go."""
    portal = current_app.config["PUBLIC_URL"]
    why = mailer.send(spoc, hod, f"TLEP sent back: {row['course_code']} {row['course_title']}",
                      f"Dear SPOC,\n\n{text}\n\nOffice of Academic Affairs" + (f"\n{portal}" if portal else ""))
    set_returned(row["id"], mail={"at": now(), "why": why})
    return why


@bp.post("/api/office/department/<code>/tlep/<int:key>/mail")
@_need("office")
def office_mail_again(code, key):
    """The mail of a TLEP already sent back, once more: it did not go, or an address was wrong."""
    dept, row, body = D.department(code), D.course(code, key), request.get_json(silent=True) or {}
    if C.state(row) != "returned" or str(body.get("rev")) != str(row["rev"]):
        return _err("This TLEP has changed since you opened it. Nothing was sent. Please reload.", 409)
    spoc, hod = str(body.get("spoc") or "").strip()[:200], str(body.get("hod") or "").strip()[:200]
    text = str(body.get("text") or "").strip()[:20000]
    wrong = D.save_contacts(dept, spoc, hod) or ("" if text else "Write the reasons.")
    if wrong:
        return _err(wrong, 400)
    set_returned(key, text=text)
    why = _mail(row, spoc, hod, text)
    log(A.me()["username"], "TLEP mailed again", f"{code} {row['programme']} {row['course_code']}" + (" (mail failed)" if why else ""))
    return jsonify(ok=True, mail_error=why, message=f"The mail did not go: {why}" if why else "Mailed to the SPOC, with the HoD in copy.")


@bp.post("/api/office/department/<code>/tlep/<int:key>/unapprove")
@_need("office")
def office_unapprove(code, key):
    """An approval taken back: the TLEP waits for the Office again, with its checklist as it was."""
    row, body = D.course(code, key), request.get_json(silent=True) or {}
    if not run("UPDATE tleps SET approved_at=NULL, approved_by=NULL WHERE id=? AND rev=? AND approved_at IS NOT NULL", key, body.get("rev")):
        return _err("This TLEP has changed since you opened it. Please reload.", 409)
    log(A.me()["username"], "TLEP approval undone", f"{code} {row['programme']} {row['course_code']}")
    return jsonify(ok=True, message=f"The approval of {row['course_code']} is undone. It is waiting for you again.")


# ---- reports, and the links that open them without a login
@bp.get("/api/office/report/<kind>/<ref>")
@_need("office")
def office_report(kind, ref):
    of = R.find(kind, ref)
    if not of:
        return _err("There is no report here yet. A TLEP has one after it is submitted.", 404)
    return jsonify(ok=True, report=R.department(of) if kind == "dept" else R.tlep(of), link=R.link(kind, ref),
                   back=f"/office/department/{of['code'] if kind == 'dept' else of['dept'] + '/tlep/' + str(of['id'])}")


@bp.post("/api/office/report/<kind>/<ref>/link")
@_need("office")
def office_report_link(kind, ref):
    """Body {on}: make the report's link, or stop it."""
    if not R.find(kind, ref):
        return _err("There is no report here yet.", 404)
    on = bool((request.get_json(silent=True) or {}).get("on"))
    url = R.make(kind, ref, A.me()["name"]) if on else R.stop(kind, ref)
    log(A.me()["username"], "report link made" if on else "report link stopped", f"{kind} {ref}")
    return jsonify(ok=True, link=url or "")


@bp.get("/api/dept/tlep/<int:key>/report")
@_need("department")
def dept_report(key):
    row = D.course(A.me()["dept"], key)
    if not row["review"]:
        return _err("There is no report here yet. It is made when the TLEP is submitted.", 404)
    return jsonify(ok=True, report=R.tlep(row), back=f"/department/tlep/{key}")


@bp.get("/api/shared/<token>")
def shared(token):
    """A report opened by its link: read only, as it is now."""
    report = R.shared(token)
    r = jsonify(ok=True, report=report) if report else jsonify(ok=False, error="This link has been stopped, or it is not complete.")
    r.headers["X-Robots-Tag"] = "noindex, nofollow"
    return r, 200 if report else 404


@bp.post("/api/office/department/<code>/tlep/<int:key>/review")
@_need("office")
def office_review(code, key):
    row = D.course(code, key)
    body = request.get_json(silent=True) or {}
    what = body.get("what")
    raw_answers = body.get("answers") or {}
    answers = {str(it["item_no"]): {
        "status": (raw_answers.get(str(it["item_no"])) or {}).get("status") if (raw_answers.get(str(it["item_no"])) or {}).get("status") in V.STATUSES else "",
        "note": str((raw_answers.get(str(it["item_no"])) or {}).get("note") or "")[:500]
    } for it in V.POINTS}
    left = [k for k, a in answers.items() if a["status"] not in V.MET]
    approve = what == "approve" and not left
    at, who = now(), A.me()["name"]
    if str(body.get("rev")) != str(row["rev"]) or not run(
            "UPDATE tleps SET review=?, approved_at=?, approved_by=? WHERE id=? AND rev=? AND sent_at IS NOT NULL AND approved_at IS NULL",
            dump({"answers": answers, "by": who, "at": at, "rev": row["rev"]}),
            at if approve else None, who if approve else None, key, row["rev"]):
        return _err("This TLEP has changed since you opened it. Please reload.", 409)
    if approve:
        log(A.me()["username"], "TLEP approved", f"{code} {row['programme']} {row['course_code']}")
        return jsonify(ok=True, approved=True, message=f"{row['course_code']} is approved.")
    if what == "return":
        text = V.letter(row, answers)
        if not text:
            return _err("Checklist saved. Mark at least one point No or Partly to send back.", 400)
        dept = D.department(code)
        spoc, hod = (body.get("spoc") or dept["spoc"]).strip(), (body.get("hod") or dept["hod"]).strip()
        msg = (body.get("text") or text).strip()[:20000]
        if body.get("send"):
            wrong = D.save_contacts(dept, spoc, hod)
            if wrong:
                return _err(wrong, 400)
            back = {"at": now(), "by": who, "text": msg, "eye": V.by_eye(row, answers)}
            if not run("""UPDATE tleps SET returned=?, sent_at=NULL, approved_at=NULL, approved_by=NULL, rev=rev+1
                          WHERE id=? AND rev=? AND sent_at IS NOT NULL AND approved_at IS NULL""", dump(back), key, row["rev"]):
                return _err("This TLEP has changed since you opened it. Nothing was sent. Please reload.", 409)
            why = _mail(row, spoc, hod, msg)
            log(A.me()["username"], "TLEP sent back", f"{code} {row['programme']} {row['course_code']}")
            return jsonify(ok=True, returned=True, mail_error=why,
                           message=f"{row['course_code']} sent back." + (f" Mail did not go: {why}" if why else " Mail sent to SPOC."))
        return jsonify(ok=True, draft_letter=text, spoc=dept["spoc"], hod=dept["hod"])
    if what == "approve":
        return _err(f"Checklist saved, but {len(left)} of {len(V.POINTS)} points are not met or unanswered.", 400, left=left)
    return jsonify(ok=True, message="Checklist saved.")


@bp.get("/api/office/courses")
@_need("office")
def office_courses():
    table = rows("""SELECT d.code, d.name, d.campus, d.faculty, d.school, (SELECT COUNT(*) FROM programmes WHERE dept=d.code) programmes,
                    (SELECT COUNT(DISTINCT programme) FROM courses WHERE dept=d.code) filled,
                    (SELECT COUNT(*) FROM courses WHERE dept=d.code) courses FROM departments d ORDER BY d.name, d.campus""")
    return jsonify(ok=True, table=table, template_url="/office/courses/template")


@bp.post("/api/office/courses")
@_need("office")
def office_courses_upload():
    f = request.files.get("file")
    if not f or not f.filename:
        return _err("Choose the Excel file first.", 400)
    found, new, wrong = C.read_list(f.read())
    if wrong:
        return _err("Nothing was loaded. Fix the errors below.", 400, errors=wrong[:200])
    C.save_list(found, new, request.form.get("replace") == "1")
    log(A.me()["username"], "course list loaded", f"{len(found)} courses")
    return jsonify(ok=True, count=len(found), new_programmes=len(new))


@bp.get("/api/office/logins")
@_need("office")
def office_logins():
    have = {}
    for u in rows("SELECT dept, username, last_login, must_change FROM users WHERE role='department' ORDER BY username"):
        u["main"] = u["username"] == u["dept"].lower()
        have.setdefault(u["dept"], []).append(u)
    table = rows("SELECT code, name, campus, faculty, school FROM departments ORDER BY name, campus")
    return jsonify(ok=True, table=[{**d, "logins": sorted(have.get(d["code"], []), key=lambda u: not u["main"])} for d in table])


@bp.post("/api/office/logins")
@_need("office")
def office_logins_make():
    """Body {}: every department without a login. {dept}: its main login. {dept, username}: one more, or that one's new password with {again}."""
    body = request.get_json(silent=True) or {}
    which, username = body.get("dept"), str(body.get("username") or "").strip().lower()
    found = rows("SELECT * FROM departments WHERE code=?", which) if which else \
        rows("SELECT * FROM departments WHERE code NOT IN (SELECT dept FROM users WHERE dept IS NOT NULL) ORDER BY name, campus")
    if which and not found:
        return _err("Department not found.", 404)
    if username:
        if not which:
            return _err("Choose the department.", 400)
        if body.get("again"):
            if not one("SELECT 1 there FROM users WHERE username=? AND dept=? AND role='department'", username, which):
                return _err("This login is not here any more. Please reload.", 404)
            password = A.set_login(username, "department", which, found[0]["name"])
        else:
            password, wrong = A.add_login(username, found[0])
            if wrong:
                return _err(wrong, 400)
        log(A.me()["username"], "new password" if body.get("again") else "login made", f"{which} {username}")
        return jsonify(ok=True, made=[{"dept": found[0], "username": username, "password": password}])
    made = [{"dept": d, "username": d["code"].lower(),
             "password": A.set_login(d["code"].lower(), "department", d["code"], d["name"])} for d in found]
    log(A.me()["username"], "logins made", ", ".join(m["dept"]["code"] for m in made))
    return jsonify(ok=True, made=made)


@bp.get("/api/office/pending")
@_need("office")
def office_pending():
    table, total, odd, _ = T.everyone()
    return jsonify(ok=True, table=table, total=total, odd=odd, last_date=T.last_date(), files=K.room())


@bp.get("/api/office/pending.xlsx")
@_need("office")
def office_pending_file():
    return send_file(T.workbook(), as_attachment=True, download_name=f"TLEP status {TERM['year']} even.xlsx",
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@bp.post("/api/office/last-date")
@_need("office")
def office_last_date():
    body = request.get_json(silent=True)
    text = body.get("date") if isinstance(body, dict) else None
    wrong = "Choose a date." if text is None else T.set_last_date(text)
    if wrong:
        return _err(wrong, 400)
    log(A.me()["username"], "last date", text or "taken away")
    return jsonify(ok=True, last_date=T.last_date())


@bp.post("/api/office/logins/many")
@_need("office")
def office_logins_many():
    """Body {depts: [codes], used}: a new password for the main login of each. Without `used`, a login someone has signed in with is left alone."""
    body = request.get_json(silent=True)
    body = body if isinstance(body, dict) else {}
    asked = body.get("depts")
    if not isinstance(asked, list) or not asked:
        return _err("Choose the departments.", 400)
    used = {u["username"] for u in rows("SELECT username FROM users WHERE role='department' AND last_login IS NOT NULL")}
    found = [d for d in rows("SELECT * FROM departments ORDER BY name, campus")
             if d["code"] in asked and (body.get("used") is True or d["code"].lower() not in used)]
    if not found:
        return _err("All of these logins are in use. Nothing was changed.", 409)
    made = A.set_logins(found)
    log(A.me()["username"], "new passwords", ", ".join(d["code"] for d in found))
    return jsonify(ok=True, made=made)


@bp.post("/api/office/as/<code>")
@_need("office")
def office_as(code):
    """The Office opens the portal as this department, in a tab of its own: only a token, so no cookie changes."""
    u = A.as_department(A.me(), code)
    if not u:
        return _err("Department not found.", 404)
    log(u["username"], "opened as department", code)
    return jsonify(ok=True, token=A.make_token(u))


@bp.delete("/api/office/logins/<username>")
@_need("office")
def office_login_remove(username):
    """A login made by the Office is taken away; whoever uses it is signed out. The main one of a department stays."""
    u = one("SELECT username, dept FROM users WHERE username=? AND role='department'", username)
    if not u:
        return _err("This login is not here any more. Please reload.", 404)
    if u["username"] == u["dept"].lower():
        return _err("The main login of a department cannot be removed. Give it a new password instead.", 409)
    run("DELETE FROM users WHERE username=? AND role='department'", username)
    log(A.me()["username"], "login removed", f"{u['dept']} {username}")
    return jsonify(ok=True)
