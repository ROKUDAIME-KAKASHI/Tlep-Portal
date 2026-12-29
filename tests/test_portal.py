"""TLEP Portal test suite: React SPA serving, JSON API auth, upload-first, 53-point checklist,
send-back email, Excel course lists, logins, cross-dept isolation, Word export, and PDF reading."""
import io
import json
import pytest

from tlep import create_app
from tlep import form as F
from tlep import mailer
from tlep import review as V


def filled(code="CSE201", title="Data Structures"):
    d = F.blank()
    d["course"] = {k: "x" for k in d["course"]}
    d["course"].update(
        course_code=code, course_title=title, credits="3", ltpe="3-0-0-0",
        ca_max="40", ca_min="16", ue_max="60", ue_pass="24", contact_hours="45",
        passing_marks="40", question_paper_marks="100", notional_hours="90",
        email="faculty@example.edu",
    )
    d["pos"] = [{"code": "PO01", "text": "Apply knowledge"}]
    d["los"] = [{"code": "LO1", "text": "Work in a team"}]
    d["cos"] = [{"code": "CO01", "text": "Prepare accounts", "level": "Applying", "po": {"PO01": "3"}}]
    d["dimensions"] = [{"name": "Application"}]
    d["activities"] = [{"co": "CO01", "pedagogy": "Lecture", "skill": "Recording", "activity": "Ledger", "dimension": "Application", "lo": "LO1"}]
    d["modules"] = [{"no": "1", "title": "Basics", "hours": "10", "topics": "Journal, ledger"}]
    d["books"] = [{"kind": "Text Book", "title": "Accounts, 2nd edition"}]
    d["sessions"] = [{"module": "1", "session": "1", "topic": "Journal", "references": "Chapter 1", "pedagogy": "Lecture", "co": "CO01", "mode": "CHALK & TALK"}]
    d["assessments"] = [{"code": "CA-1", "name": "Test", "weight": "40", "dimension": "Application", "when": "Week 5", "co": {"CO01": "40"}}]
    return F.clean(d)


COURSE = {"semester": 2, "code": "CSE201", "title": "Data Structures", "credits": "3", "ltpe": "3-0-0-0", "ca": "40", "ue": "60"}
STRUCTURE = [
    {"code": "CSE", "name": "Computer Science", "school": "Engineering", "campus": "Kochi", "credit_rule": True, "programmes": [
        {"code": "BT", "name": "Bachelor of Technology", "last_semester": 8, "courses": [COURSE, {**COURSE, "semester": 8, "code": "CSE801", "title": "Project"}]},
        {"code": "MT", "name": "Master of Technology", "last_semester": 4, "courses": []}]},
    {"code": "COM", "name": "Commerce", "school": "Commerce", "campus": "Bangalore", "credit_rule": True, "programmes": [
        {"code": "BCOM", "name": "Bachelor of Commerce", "last_semester": 6, "courses": []}]},
]


@pytest.fixture(scope="session")
def fast_hash():
    import werkzeug.security as w
    real = w.generate_password_hash
    return lambda p: real(p, method="pbkdf2:sha256:1000")


@pytest.fixture()
def app(tmp_path, monkeypatch, fast_hash):
    monkeypatch.setattr("tlep.auth.generate_password_hash", fast_hash)
    return create_app(tmp_path, TESTING=True, STRUCTURE=STRUCTURE, SMTP={})


def sql(app, query, *args):
    from tlep.db import connect
    c = connect(app.config["DATABASE"])
    out = [dict(r) for r in c.execute(query, args)]
    c.close()
    return out


def enter(app, who, role, dept=None):
    from tlep import auth
    with app.app_context():
        pw = auth.set_login(who, role, dept, who.title())
    c = app.test_client()
    assert c.post("/api/login", json={"username": who, "password": pw}).status_code == 200
    assert c.post("/api/password", json={"old": pw, "new": "a-long-password", "again": "a-long-password"}).status_code == 200
    return c


@pytest.fixture()
def cse(app):
    c = enter(app, "cse", "department", "CSE")
    assert c.post("/api/dept/contacts", json={"spoc": "spoc@example.edu", "hod": "hod@example.edu"}).status_code == 200
    return c


@pytest.fixture()
def office(app):
    return enter(app, "office", "office")


def open_tlep(c, course="CSE201", programme="BT", **more):
    return c.post("/api/dept/open", data={"programme": programme, "course": course, **more}, content_type="multipart/form-data")


def tlep_row(app, key):
    r = sql(app, "SELECT * FROM tleps WHERE id=?", key)[0]
    return {**r, **{k: json.loads(r[k]) for k in ("data", "review", "returned") if r[k]}}


def submitted(c, app):
    key = open_tlep(c).json["id"]
    assert c.post(f"/api/dept/tlep/{key}/save", json={"data": filled(), "rev": 1}).json["gaps"] == []
    r = c.post(f"/api/dept/tlep/{key}/submit", json={"rev": tlep_row(app, key)["rev"]})
    assert r.status_code == 200 and r.json["ok"]
    return key


# ---- SPA serving
def test_react_spa_served_at_root(app):
    c = app.test_client()
    for path in ("/", "/login", "/department", "/office"):
        r = c.get(path)
        assert r.status_code == 200 and '<div id="root">' in r.text, path
    assert c.get("/app/").status_code == 301


def test_unknown_api_route_returns_404_json(app):
    r = app.test_client().get("/api/does-not-exist")
    assert r.status_code == 404 and r.json["ok"] is False


# ---- auth
def test_first_login_file_deleted_after_password_change(app):
    f = app.config["FOLDER"] / "first-login.txt"
    pw = f.read_text().split("Password: ")[1].strip()
    c = app.test_client()
    r = c.post("/api/login", json={"username": "office", "password": pw})
    assert r.status_code == 200 and r.json["user"]["must_change"] is True
    assert c.get("/api/office/home").status_code == 403
    assert c.post("/api/password", json={"old": pw, "new": "another-password", "again": "another-password"}).status_code == 200
    assert c.get("/api/office/home").status_code == 200 and not f.exists()


def test_wrong_passwords_rate_limited(app):
    c = app.test_client()
    for _ in range(8):
        assert c.post("/api/login", json={"username": "office", "password": "no"}).status_code == 401
    assert c.post("/api/login", json={"username": "office", "password": "no"}).status_code == 429


def test_role_based_access_control(app, cse, office):
    key = open_tlep(cse).json["id"]
    anon = app.test_client()
    assert anon.get("/api/office/home").status_code == 401
    assert cse.get("/api/office/home").status_code == 403
    assert office.get("/api/office/home").status_code == 200
    assert office.get(f"/api/dept/tlep/{key}").status_code == 403
    assert cse.get(f"/api/dept/tlep/{key}").status_code == 200


def test_cross_department_isolation(app, cse):
    key, com = open_tlep(cse).json["id"], enter(app, "com", "department", "COM")
    assert com.get(f"/api/dept/tlep/{key}").status_code == 404
    assert com.post(f"/api/dept/tlep/{key}/save", json={"data": filled(), "rev": 1}).status_code == 404
    assert com.delete(f"/api/dept/tlep/{key}").status_code == 404
    assert com.get("/department/tlep/1/word").status_code == 404


def test_cross_site_post_refused(app, cse):
    key = open_tlep(cse).json["id"]
    assert cse.post(f"/api/dept/tlep/{key}/reopen", headers={"Origin": "https://example.com"}).status_code == 403


def test_office_generates_and_resets_login(app, office):
    r = office.post("/api/office/logins", json={})
    assert r.status_code == 200 and r.json["made"]
    entry = next(m for m in r.json["made"] if m["username"] == "cse")
    c = app.test_client()
    assert c.post("/api/login", json={"username": "cse", "password": entry["password"]}).status_code == 200
    assert office.post("/api/office/logins", json={"dept": "CSE"}).status_code == 200
    assert c.get("/api/dept/home").status_code == 401


# ---- upload-first & editing
def test_upload_first_without_course_selection(app, cse):
    doc = F.make_docx(filled("CSE201", "Data Structures"))
    r = open_tlep(cse, course="", file=(io.BytesIO(doc), "tlep.docx"))
    assert r.status_code == 200
    d = cse.get(f"/api/dept/tlep/{r.json['id']}").json["row"]["data"]
    assert d["course"]["course_code"] == "CSE201" and d["cos"][0]["text"] == "Prepare accounts"


def test_stale_revision_conflict(app, cse):
    key = open_tlep(cse).json["id"]
    assert cse.post(f"/api/dept/tlep/{key}/save", json={"data": filled(), "rev": 1}).status_code == 200
    assert cse.post(f"/api/dept/tlep/{key}/save", json={"data": F.blank(), "rev": 1}).status_code == 409


def test_submit_blocks_when_incomplete(app, cse):
    key = open_tlep(cse).json["id"]
    bad = filled()
    bad["course"]["email"] = "not-an-email"
    cse.post(f"/api/dept/tlep/{key}/save", json={"data": bad, "rev": 1})
    r = cse.post(f"/api/dept/tlep/{key}/submit", json={"rev": tlep_row(app, key)["rev"]})
    assert r.status_code == 400 and "cannot be submitted" in r.json["error"]


def test_submitted_locked_until_reopened(app, cse):
    key = submitted(cse, app)
    assert cse.post(f"/api/dept/tlep/{key}/save", json={"data": F.blank(), "rev": 2}).status_code == 409
    assert cse.delete(f"/api/dept/tlep/{key}").status_code == 409
    assert cse.post(f"/api/dept/tlep/{key}/reopen").status_code == 200
    assert cse.post(f"/api/dept/tlep/{key}/save", json={"data": filled(), "rev": tlep_row(app, key)["rev"]}).status_code == 200


# ---- Office 53-point review & send-back mail
def test_checklist_auto_review_and_approve(app, cse, office):
    key = submitted(cse, app)
    r = office.get(f"/api/office/department/CSE/tlep/{key}").json
    assert len(r["points"]) == 53
    all_yes = {str(it["item_no"]): {"status": "yes", "note": ""} for it in V.POINTS}
    # Missing one point blocks approval
    bad = {**all_yes, "7": {"status": "no", "note": "Check"}}
    assert office.post(f"/api/office/department/CSE/tlep/{key}/review", json={"rev": r["row"]["rev"], "what": "approve", "answers": bad}).status_code == 400
    assert office.post(f"/api/office/department/CSE/tlep/{key}/review", json={"rev": r["row"]["rev"], "what": "approve", "answers": all_yes}).json["approved"] is True
    assert tlep_row(app, key)["approved_at"]


def test_send_back_emails_spoc_and_hod(app, cse, office, monkeypatch):
    sent = []

    class Server:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def starttls(self): pass
        def send_message(self, m): sent.append(m)

    monkeypatch.setattr(mailer.smtplib, "SMTP", Server)
    app.config["SMTP"] = {"host": "mail.example.edu", "from": "office@example.edu"}
    key = submitted(cse, app)
    rev = tlep_row(app, key)["rev"]
    answers = {str(it["item_no"]): {"status": "yes", "note": ""} for it in V.POINTS}
    answers["7"] = {"status": "no", "note": "Fix credits"}
    r = office.post(f"/api/office/department/CSE/tlep/{key}/review",
                    json={"rev": rev, "what": "return", "answers": answers, "send": True, "spoc": "spoc@example.edu", "hod": "hod@example.edu", "text": "Fix credits"})
    assert r.status_code == 200 and r.json["returned"] is True
    assert [(m["To"], m["Cc"]) for m in sent] == [("spoc@example.edu", "hod@example.edu")]
    assert not tlep_row(app, key)["sent_at"]


def test_word_export_and_template_downloads(app, cse, office):
    key = submitted(cse, app)
    assert F.read_document(cse.get(f"/department/tlep/{key}/word").data, "t.docx")[0]["course"]["course_code"] == "CSE201"
    assert F.read_document(office.get(f"/office/department/CSE/tlep/{key}/word").data, "t.docx")[0]["course"]["course_code"] == "CSE201"
    tpl = office.get("/office/courses/template")
    assert tpl.status_code == 200 and len(tpl.data) > 1000


def test_course_list_excel_import(app, office):
    import openpyxl
    from tlep.courses import HEADS
    wb, buf = openpyxl.Workbook(), io.BytesIO()
    wb.active.append(HEADS)
    wb.active.append(["CSE", "BT", "", 4, "CSE401", "Networks", 4, "3-1-0-0", 40, 60])
    wb.save(buf)
    r = office.post("/api/office/courses", data={"file": (io.BytesIO(buf.getvalue()), "list.xlsx"), "replace": "0"}, content_type="multipart/form-data")
    assert r.status_code == 200 and r.json["count"] == 1


def test_pdf_and_docx_roundtrip_and_split_tables():
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.platypus import SimpleDocTemplate, Spacer, Table
    buf, grid = io.BytesIO(), [("GRID", (0, 0), (-1, -1), 0.5, "black")]
    SimpleDocTemplate(buf, pagesize=landscape(A4)).build([
        Table([["Sr No", "LO", "Statement"], ["1", "LO1", "Work in a team"]], style=grid), Spacer(1, 8),
        Table([["Sr. No.", "Course Outcome", "Description", "Blooms Taxonomy Level"], ["1", "CO01", "Prepare accounts", "Applying"]], style=grid),
    ])
    data, _ = F.read_document(buf.getvalue(), "t.pdf")
    assert [r["code"] for r in data["los"]] == ["LO1"] and [r["text"] for r in data["cos"]] == ["Prepare accounts"]


def test_empty_and_combined_course_code_guards():
    with pytest.raises(F.Unreadable, match="empty"):
        F.read_document(b"", "empty.pdf")
    c = {"course_code": "", "course_title": ""}
    F._label(c, "Course Code", "24MTFT101 Course Title: Advances in Food Technology")
    assert c["course_code"] == "24MTFT101" and c["course_title"] == "Advances in Food Technology"


def test_structure_has_no_credentials():
    from tlep.db import STRUCTURE as path
    text = path.read_text(encoding="utf-8")
    assert "@" not in text and "password" not in text.lower() and len(json.loads(text)) > 40
