"""The whole portal: signing in, course lists, filling, submitting, the checklist, sending back."""
import io
import json
import re

import pytest

from tlep import create_app
from tlep import form as F
from tlep import mailer
from tlep import review as V

def filled(code="21COM101", title="Financial Accounting"):
    """A form with everything needed filled in."""
    d = F.blank()
    d["course"] = {k: "x" for k in d["course"]}
    d["course"].update(course_code=code, course_title=title, credits="3", ltpe="3-0-0-0", ca_max="40", ca_min="16", ue_max="60", ue_pass="24",
                       contact_hours="45", passing_marks="40", question_paper_marks="100", notional_hours="90",
                       email="faculty@example.edu")
    d["pos"] = [{"code": "PO01", "text": "Apply knowledge"}]
    d["los"] = [{"code": "LO1", "text": "Work in a team"}]
    d["cos"] = [{"code": "CO01", "text": "Prepare accounts", "level": "Applying", "po": {"PO01": "3"}}]
    d["dimensions"] = [{"name": "Application"}]
    d["activities"] = [{"co": "CO01", "pedagogy": "Lecture", "skill": "Recording", "activity": "Ledger", "dimension": "Application", "lo": "LO1"}]
    d["modules"] = [{"no": "1", "title": "Basics", "hours": "10", "topics": "Journal, ledger"}]
    d["books"] = [{"kind": "Text Book", "title": "Accounts, 2nd edition"}]
    d["sessions"] = [{"module": "1", "session": "1", "topic": "Journal", "references": "Chapter 1", "pedagogy": "Lecture",
                      "co": "CO01", "mode": "CHALK & TALK"}]
    d["assessments"] = [{"code": "CA-1", "name": "Test", "weight": "40", "dimension": "Application", "when": "Week 5", "co": {"CO01": "40"}}]
    return F.clean(d)


COURSE = {"semester": 2, "code": "CSE201", "title": "Data Structures", "credits": "3", "ltpe": "3-0-0-0", "ca": "40", "ue": "60"}
STRUCTURE = [
    {"code": "CSE", "name": "Computer Science", "school": "Engineering", "campus": "Kochi", "credit_rule": True, "programmes": [
        {"code": "BT", "name": "Bachelor of Technology", "last_semester": 8, "courses": [COURSE, {**COURSE, "semester": 8, "code": "CSE801", "title": "Project"}]},
        {"code": "MT", "name": "Master of Technology", "last_semester": 4, "courses": []}]},
    {"code": "COM", "name": "Commerce", "school": "Commerce", "campus": "Bangalore", "credit_rule": True, "programmes": [
        {"code": "BCOM", "name": "Bachelor of Commerce", "last_semester": 6, "courses": []}]}]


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
    """Signed in, with a password of their own."""
    from tlep import auth
    with app.app_context():
        password = auth.set_login(who, role, dept, who.title())
    c = app.test_client()
    assert c.post("/login", data={"username": who, "password": password}).status_code == 302
    c.post("/password", data={"old": password, "new": "a-long-password", "again": "a-long-password"})
    return c


@pytest.fixture()
def cse(app):
    c = enter(app, "cse", "department", "CSE")
    c.post("/department/contacts", data={"spoc": "spoc@example.edu", "hod": "hod@example.edu"})
    return c


@pytest.fixture()
def office(app):
    return enter(app, "office", "office")


def start(c, course="CSE201", programme="BT", **more):
    r = c.post("/department/", data={"programme": programme, "course": course, **more}, content_type="multipart/form-data")
    return int(r.location.rsplit("/", 1)[1]) if r.status_code == 302 else r


def tlep(app, key):
    r = sql(app, "SELECT * FROM tleps WHERE id=?", key)[0]
    return {**r, **{k: json.loads(r[k]) for k in ("data", "review", "returned") if r[k]}}


def save(c, app, key, data, rev=None):
    return c.post(f"/department/tlep/{key}/save", json={"data": data, "rev": rev or tlep(app, key)["rev"]})


def submitted(c, app):
    key = start(c)
    assert save(c, app, key, filled()).json["gaps"] == []
    r = c.post(f"/department/tlep/{key}/submit", json={"rev": tlep(app, key)["rev"]})
    assert r.status_code == 200, r.json
    return key


def check(c, app, key, what, status="yes", **changed):
    return c.post(f"/office/department/CSE/tlep/{key}/review", data={
        "what": what, "rev": tlep(app, key)["rev"], **{f"s{it['item_no']}": status for it in V.POINTS}, **changed})


# ---- signing in
def test_the_first_login_is_in_a_file_until_the_password_is_changed(app):
    file = app.config["FOLDER"] / "first-login.txt"
    password = file.read_text().split("Password: ")[1].strip()
    c = app.test_client()
    c.post("/login", data={"username": "office", "password": password})
    assert c.get("/office/").location == "/password"
    c.post("/password", data={"old": password, "new": "another-password", "again": "another-password"})
    assert c.get("/office/").status_code == 200 and not file.exists()


def test_wrong_passwords_are_stopped(app):
    c = app.test_client()
    for _ in range(8):
        assert c.post("/login", data={"username": "office", "password": "no"}).status_code == 401
    assert "Too many wrong passwords" in c.post("/login", data={"username": "office", "password": "no"}).text


def test_after_signing_in_it_goes_only_to_the_portal_s_own_pages(app, office):
    for to in ("https://example.com", "//example.com", "/\\example.com"):
        r = app.test_client().post("/login", data={"username": "office", "password": "a-long-password", "next": to})
        assert r.location == "/office/"


def test_every_page_needs_the_right_login(app, cse, office):
    key = start(cse)
    for url in ("/office/", "/office/department/CSE", f"/office/department/CSE/tlep/{key}", "/office/logins", "/office/courses"):
        assert app.test_client().get(url).status_code == 302 and cse.get(url).status_code == 403, url
        assert office.get(url).status_code == 200, url
    for url in ("/department/", f"/department/tlep/{key}"):
        assert app.test_client().get(url).status_code == 302 and office.get(url).status_code == 403, url
        assert cse.get(url).status_code == 200, url


def test_a_department_reaches_only_its_own(app, cse):
    key, com = start(cse), enter(app, "com", "department", "COM")
    assert com.get(f"/department/tlep/{key}").status_code == 404 and com.get(f"/department/tlep/{key}/word").status_code == 404
    assert save(com, app, key, filled()).status_code == 404 and com.post(f"/department/tlep/{key}/remove").status_code == 404
    assert com.get("/department/programme/BT").status_code == 404 and start(com).status_code == 400


def test_a_form_from_another_site_is_refused(app, cse):
    key = start(cse)
    assert cse.post(f"/department/tlep/{key}/remove", headers={"Origin": "https://example.com"}).status_code == 403
    assert sql(app, "SELECT id FROM tleps")


def test_the_office_makes_logins_and_a_new_password_ends_the_old_one(app, office):
    page = office.post("/office/logins").text
    username, password = re.findall(r'class="mono">([^<]+)</td>', page.split('id="made"')[1].split("</table>")[0])[2:4]
    assert username == "cse"
    c = app.test_client()
    c.post("/login", data={"username": username, "password": password})
    assert c.get("/department/").location == "/password"
    office.post("/office/logins", data={"dept": "CSE"})
    assert c.get("/department/").location.startswith("/login")
    assert password not in office.get("/office/logins").text


# ---- choosing a course
def test_the_batches_and_semesters_of_the_term(app, cse):
    page = cse.get("/department/").text
    data = json.loads(re.search(r'id="ta-data">(.*?)</script>', page, re.S)[1])
    assert [(s["semester"], s["batch"]) for s in data["BT"]] == [(2, "2026–2030"), (4, "2025–2029"), (6, "2024–2028"), (8, "2023–2027")]
    assert [(s["semester"], s["batch"]) for s in data["MT"]] == [(2, "2026–2028"), (4, "2025–2027")]
    from tlep.courses import batch
    assert batch(6, 6) == "2024–2027"


def test_a_listed_course_starts_with_what_the_list_has(app, cse):
    c = tlep(app, start(cse))["data"]["course"]
    assert (c["course_title"], c["credits"], c["ltpe"], c["ca_max"], c["ue_max"]) == ("Data Structures", "3", "3-0-0-0", "40", "60")
    assert start(cse) == 1                   # opened again, not made twice


def test_a_course_not_in_the_list_needs_its_semester_code_and_title(app, cse):
    assert start(cse, "other", semester="3", course_code="X1", course_title="X").status_code == 400
    assert start(cse, "other", semester="2", course_code="", course_title="X").status_code == 400
    key = start(cse, "other", semester="4", course_code=" x 1", course_title="New  course")
    row = tlep(app, key)
    assert (row["course_code"], row["course_title"], row["semester"]) == ("X1", "New course", 4)


def test_a_document_fills_the_form(app, cse):
    doc = F.make_docx(filled("CSE201", "Another title"))
    key = start(cse, file=(io.BytesIO(doc), "t.docx"))
    data = tlep(app, key)["data"]
    assert data["cos"][0]["text"] == "Prepare accounts" and data["course"]["course_title"] == "Data Structures"
    before = tlep(app, key)
    r = cse.post(f"/department/tlep/{key}/read", data={"file": (io.BytesIO(F.make_docx(filled("OTHER1"))), "t.docx")})
    assert "OTHER1" in r.json["warning"] and tlep(app, key) == before
    assert cse.post(f"/department/tlep/{key}/read", data={"file": (io.BytesIO(b"no"), "t.docx")}).status_code == 400


# ---- filling and submitting
@pytest.mark.parametrize("change", [
    lambda d: d["course"].update(email=""), lambda d: d["course"].update(email="nobody"), lambda d: d["course"].update(credits="many"),
    lambda d: d["cos"].clear(), lambda d: d["sessions"][0].update(topic=""), lambda d: d["course"].update(ca_min="50")])
def test_it_cannot_be_submitted_until_everything_is_filled_and_right(app, cse, change):
    key, data = start(cse), filled()
    change(data)
    r = save(cse, app, key, data).json
    assert r["gaps"] or r["checks"]
    r = cse.post(f"/department/tlep/{key}/submit", json={"rev": tlep(app, key)["rev"]})
    assert r.status_code == 400 and "cannot be submitted yet" in r.json["error"] and not tlep(app, key)["sent_at"]


def test_the_two_addresses_are_needed_to_submit(app):
    c = enter(app, "cse", "department", "CSE")
    key = start(c)
    save(c, app, key, filled())
    assert "email address" in c.post(f"/department/tlep/{key}/submit", json={"rev": 2}).json["error"]
    c.post("/department/contacts", data={"spoc": "spoc@example.edu", "hod": "wrong"})
    assert not sql(app, "SELECT hod FROM departments WHERE code='CSE'")[0]["hod"]


def test_two_people_do_not_overwrite_each_other(app, cse):
    key = start(cse)
    assert save(cse, app, key, filled(), rev=1).status_code == 200
    assert save(cse, app, key, F.blank(), rev=1).status_code == 409
    assert cse.post(f"/department/tlep/{key}/submit", json={"rev": 1}).status_code == 409


def test_submitted_it_is_locked_until_edited_again(app, cse):
    key = submitted(cse, app)
    assert save(cse, app, key, F.blank()).status_code == 409
    cse.post(f"/department/tlep/{key}/remove")
    assert tlep(app, key)["sent_at"]
    cse.post(f"/department/tlep/{key}/reopen")
    assert save(cse, app, key, filled()).status_code == 200


# ---- the Office
def test_the_checklist_has_53_points_and_opens_with_what_the_tlep_shows(app, cse, office):
    key = submitted(cse, app)
    page = office.get(f"/office/department/CSE/tlep/{key}").text
    assert len(V.POINTS) == 53 == page.count("data-met>") and page.count(" selected") > 20


def test_it_is_approved_only_when_every_point_is_met(app, cse, office):
    key = submitted(cse, app)
    check(office, app, key, "approve", s7="no")
    assert not tlep(app, key)["approved_at"] and tlep(app, key)["review"]["answers"]["7"]["status"] == "no"
    check(office, app, key, "approve", s7="na")
    assert tlep(app, key)["approved_at"]
    cse.post(f"/department/tlep/{key}/reopen")
    assert tlep(app, key)["approved_at"]


def test_sent_back_it_mails_the_spoc_with_the_hod_in_copy(app, cse, office, monkeypatch):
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
    assert check(office, app, key, "return", s7="no", n7="Write the title in full").location.endswith("/send-back")
    url = f"/office/department/CSE/tlep/{key}/send-back"
    page = office.get(url).text
    assert "Write the title in full" in page and "spoc@example.edu" in page and not sent
    data = {"rev": tlep(app, key)["rev"], "spoc": "spoc@example.edu", "hod": "hod@example.edu", "text": "Write the title in full"}
    office.post(url, data=data)
    assert [(m["To"], m["Cc"]) for m in sent] == [("spoc@example.edu", "hod@example.edu")] and "Write the title in full" in sent[0].get_content()
    row = tlep(app, key)
    assert not row["sent_at"] and "Write the title in full" in cse.get(f"/department/tlep/{key}").text
    office.post(url, data=data)              # the same form pressed twice
    assert len(sent) == 1
    assert save(cse, app, key, filled()).status_code == 200


def test_a_mail_that_fails_says_why_and_the_tlep_is_still_sent_back(app, cse, office):
    key = submitted(cse, app)
    check(office, app, key, "return", s7="no")
    url = f"/office/department/CSE/tlep/{key}/send-back"
    r = office.post(url, data={"rev": tlep(app, key)["rev"], "spoc": "spoc@example.edu", "hod": "hod@example.edu", "text": "Reasons"},
                    follow_redirects=True)
    assert "the mail did not go: mail is not set up yet" in r.text and not tlep(app, key)["sent_at"]
    assert "Reasons" in office.get(url).text


def test_the_checklist_is_not_saved_over_a_changed_tlep(app, cse, office):
    key = submitted(cse, app)
    cse.post(f"/department/tlep/{key}/reopen")
    check(office, app, key, "approve")
    row = tlep(app, key)
    assert not row["approved_at"] and row["review"]["by"] == "Automatic check"


def test_the_analysis_counts_each_course_once(app, cse, office):
    key = submitted(cse, app)
    check(office, app, key, "save", s7="no")
    from tlep.courses import by_programme, total
    with app.app_context():
        n = total(p["n"] for p in by_programme("CSE")["CSE"])
    assert (n["all"], n["submitted"], n["new"]) == (2, 1, 1)
    assert "Checklist points most often not met" in office.get("/office/department/CSE").text


def test_word_files_download(app, cse, office):
    key = submitted(cse, app)
    for c, url in ((cse, f"/department/tlep/{key}/word"), (office, f"/office/department/CSE/tlep/{key}/word")):
        assert F.read_document(c.get(url).data, "t.docx")[0]["course"]["course_code"] == "CSE201"


# ---- the check by itself, the news, the report
def test_submitting_checks_the_53_points_by_itself(app, cse, office):
    key = submitted(cse, app)
    review = tlep(app, key)["review"]
    s = V.score(a["status"] for a in review["answers"].values())
    assert s["all"] == 53 and s["met"] > 35 and s["left"] == 11 and review["by"] == "Automatic check"
    assert "Automatic check" in cse.get(f"/department/tlep/{key}").text and cse.get(f"/department/tlep/{key}/report").status_code == 200
    # sent again, it is checked again, and what the reviewer said on the other points stays
    check(office, app, key, "save", s32="no", n32="Old POs", s7="no", n7="Wrong")
    cse.post(f"/department/tlep/{key}/reopen")
    cse.post(f"/department/tlep/{key}/submit", json={"rev": tlep(app, key)["rev"]})
    a = tlep(app, key)["review"]["answers"]
    assert a["32"] == {"status": "no", "note": "Old POs"} and a["7"]["status"] == "yes"


def test_the_form_says_beforehand_what_the_checklist_will_mark(app, cse):
    key, data = start(cse), filled()
    data["cos"][0]["text"] = "Knows accounts"
    r = save(cse, app, key, data).json
    assert not r["gaps"] + r["checks"] and any("Bloom" in p for p in r["points"])


def test_the_office_is_told_of_a_new_tlep_until_it_is_opened(app, cse, office):
    assert office.get("/office/news").json == {"count": 0, "items": [], "html": office.get("/office/news").json["html"]}
    key = submitted(cse, app)
    news = office.get("/office/news").json
    assert news["count"] == 1 and "CSE201" in news["items"][0]["text"] and ">New<" in news["html"]
    office.get(f"/office/department/CSE/tlep/{key}")
    assert ">New<" not in office.get("/office/").text and office.get("/office/news").json["count"] == 1
    assert cse.get("/office/news").status_code == 403


def test_the_department_is_told_what_the_office_decided(app, cse, office):
    key = submitted(cse, app)
    assert cse.get("/department/news").json["items"] == []
    check(office, app, key, "approve")
    assert "approved" in cse.get("/department/news").json["items"][0]["text"]
    assert enter(app, "com", "department", "COM").get("/department/news").json["items"] == []


def test_a_report_opens_by_its_link_only_while_the_link_is_on(app, cse, office):
    key, anyone = submitted(cse, app), app.test_client()
    for kind, ref, page in (("tlep", key, f"/office/department/CSE/tlep/{key}/report"), ("dept", "CSE", "/office/department/CSE/report")):
        assert anyone.get(page).status_code == 302 and cse.get(page).status_code == 403
        assert anyone.post("/office/share", data={"kind": kind, "ref": ref}).status_code == 302 and not sql(app, "SELECT * FROM shares")
        office.post("/office/share", data={"kind": kind, "ref": ref, "what": "make"})
        url = re.search(r'value="http://localhost(/office/shared/[^"]+)"', office.get(page).text)[1]
        r = anyone.get(url)
        assert r.status_code == 200 and "CSE201" in r.text and "@" not in r.text and "noindex" in r.headers["X-Robots-Tag"]
        assert "/office/share\"" not in r.text and "data-news" not in office.get(url).text
        office.post("/office/share", data={"kind": kind, "ref": ref, "what": "stop"})
        assert anyone.get(url).status_code == 404
    assert anyone.get("/office/shared/guess").status_code == 404


def test_an_older_database_gets_the_new_column(app, tmp_path):
    from tlep.db import connect
    c = connect(app.config["DATABASE"])
    c.execute("ALTER TABLE tleps DROP COLUMN seen_at")
    c.close()
    again = create_app(app.config["FOLDER"], TESTING=True, STRUCTURE=STRUCTURE)
    assert "seen_at" in {r["name"] for r in sql(again, "PRAGMA table_info(tleps)")}


# ---- course lists
def sheet(*rows):
    import openpyxl
    from tlep.courses import HEADS
    wb, buf = openpyxl.Workbook(), io.BytesIO()
    for r in (HEADS, *rows):
        wb.active.append(r)
    wb.save(buf)
    return io.BytesIO(buf.getvalue()), "list.xlsx"


def load(office, *rows, replace="0"):
    return office.post("/office/courses", data={"file": sheet(*rows), "replace": replace}, content_type="multipart/form-data")


def test_a_course_list_is_loaded_from_excel(app, cse, office):
    key = start(cse)
    assert load(office, ["cse", "BT", "", 4, "CSE401", "Networks", 4, "3-1-0-0", 40, 60]).status_code == 302
    assert "CSE401" in cse.get("/department/").text and "CSE201" in cse.get("/department/").text
    load(office, ["CSE", "BT", "", 6, "CSE601", "Compilers", "", "", "", ""], replace="1")
    assert [c["code"] for c in sql(app, "SELECT code FROM courses WHERE programme='BT'")] == ["CSE601"]
    assert tlep(app, key)                    # a TLEP already started stays
    load(office, ["COM", "MCOM", "Master of Commerce", 4, "M401", "Audit", "", "", "", ""])
    assert sql(app, "SELECT last_semester n FROM programmes WHERE code='MCOM'") == [{"n": 4}]


def test_a_course_list_with_a_mistake_loads_nothing(app, office):
    before = sql(app, "SELECT * FROM courses")
    r = load(office, ["CSE", "BT", "", 2, "OK1", "Right", "", "", "", ""], ["XYZ", "BT", "", 2, "A", "A", "", "", "", ""],
             ["CSE", "BT", "", 3, "B", "B", "", "", "", ""], ["CSE", "MT", "", 6, "C", "C", "", "", "", ""],
             ["CSE", "NEW", "", 2, "D", "D", "", "", "", ""], ["CSE", "BT", "", 2, "OK1", "Twice", "x", "", "", ""])
    assert r.status_code == 400 and all(f"Row {n}:" in r.text for n in (3, 4, 5, 6, 7)) and sql(app, "SELECT * FROM courses") == before
    assert office.post("/office/courses", data={"file": (io.BytesIO(b"no"), "a.xlsx")}).status_code == 400


def test_the_template_reads_back(app, office):
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(office.get("/office/courses/template").data))
    assert wb.sheetnames == ["Courses", "Codes"] and wb["Codes"].max_row == 4


def test_starting_again_keeps_what_is_there(app, cse, office):
    key = start(cse)
    load(office, ["CSE", "BT", "", 4, "CSE401", "Networks", "", "", "", ""])
    again = create_app(app.config["FOLDER"], TESTING=True, STRUCTURE=STRUCTURE)
    assert tlep(again, key) and len(sql(again, "SELECT * FROM courses")) == 3 and len(sql(again, "SELECT * FROM users WHERE role='office'")) == 1


def test_the_structure_from_bos_has_no_people_in_it():
    from tlep.db import STRUCTURE as path
    text = path.read_text(encoding="utf-8")
    assert "@" not in text and "password" not in text.lower() and len(json.loads(text)) > 40


# ---- reading PDF files
def test_two_tables_read_as_one_are_told_apart():
    found = {**F.blank(), "map": {}}
    state = {"cols": None, "width": 0, "module": "", "fresh": False}
    F._table([["Sr No", "LO", "Statement", ""], ["1", "LO1", "Work in a team", ""],
              ["Sr. No.", "Course Outcome", "Description", "Blooms Taxonomy Level"],
              ["1", "CO01", "Prepare accounts", "Applying"]], found, state, False)
    assert found["los"] == [{"code": "LO1", "text": "Work in a team"}]
    assert found["cos"][0]["code"] == "CO01" and found["cos"][0]["level"] == "Applying"


def test_a_pdf_with_tables_is_read():
    """The University's print is a PDF: its tables must come through."""
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.platypus import SimpleDocTemplate, Spacer, Table
    buf, grid = io.BytesIO(), [("GRID", (0, 0), (-1, -1), 0.5, "black")]
    SimpleDocTemplate(buf, pagesize=landscape(A4)).build([
        Table([["Sr No", "LO", "Statement"], ["1", "LO1", "Work in a team"]], style=grid), Spacer(1, 8),
        Table([["Sr. No.", "Course Outcome", "Description", "Blooms Taxonomy Level"],
               ["1", "CO01", "Prepare accounts", "Applying"]], style=grid)])
    data, _ = F.read_document(buf.getvalue(), "t.pdf")
    assert [r["code"] for r in data["los"]] == ["LO1"] and [r["text"] for r in data["cos"]] == ["Prepare accounts"]
