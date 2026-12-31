"""TLEP Portal test suite: React SPA serving, JSON API auth, upload-first, 53-point checklist,
send-back email, Excel course lists, logins, cross-dept isolation, Word export, and PDF reading."""
import io
import json
import os
import re
import uuid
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
    url = os.environ.get("TEST_DATABASE_URL")   # the same tests on Postgres: a schema of its own for each test
    if not url:
        yield create_app(tmp_path, TESTING=True, STRUCTURE=STRUCTURE, SMTP={})
        return
    from tlep.db import connect
    monkeypatch.setenv("OFFICE_PASSWORD", "first-office-password")
    schema, c = f"t{uuid.uuid4().hex}", connect(url)
    c.execute(f"CREATE SCHEMA {schema}")
    made = create_app(tmp_path, TESTING=True, STRUCTURE=STRUCTURE, SMTP={}, DATABASE=f"{url}?options=-csearch_path%3D{schema}")
    yield made
    for k in made.extensions["kept"].free:
        k.close()
    c.execute(f"DROP SCHEMA {schema} CASCADE")
    c.close()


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
    for path in ("/login", "/department", "/office"):
        r = c.get(path)
        assert r.status_code == 200 and '<div id="root">' in r.text, path
    assert c.get("/app/").status_code == 301


def test_files_with_a_new_name_each_build_are_kept_by_the_browser(app):
    """Everything was fetched again on every page: it made the portal feel slow. Pages and data are never kept."""
    c = app.test_client()
    script = re.search(r'src="(/assets/[^"]+)"', c.get("/login").text)[1]
    assert "immutable" in c.get(script).headers["Cache-Control"] and "max-age" in c.get("/fonts/hanken-grotesk.woff2").headers["Cache-Control"]
    for path in ("/login", "/api/me", "/assets/gone.js", "/welcome/assets/system.css"):
        assert c.get(path).headers["Cache-Control"] == "no-store", path


def test_a_file_with_no_course_code_asks_for_it_and_keeps_what_it_read(cse):
    doc = F.make_docx(filled("", "Data Structures"))
    r = open_tlep(cse, course="", file=(io.BytesIO(doc), "tlep.docx"))
    assert r.status_code == 400 and r.json["need"] == "semester" and r.json["course_code"] == "" and r.json["course_title"] == "Data Structures"
    assert "file is kept" in r.json["error"]


def test_the_front_page_shows_before_the_login_only(app):
    c = app.test_client()
    r = c.get("/")
    assert r.status_code == 200 and 'href="/login"' in r.text and "53 points" in r.text and 'id="root"' not in r.text
    assert r.headers["Cache-Control"] == "no-store"
    for file in ("/welcome/assets/system.css", "/welcome/assets/system.js", "/jain-logo.png"):
        assert c.get(file).status_code == 200, file
    with c.session_transaction() as s:
        s["user"] = "office"
    assert 'id="root"' in c.get("/").text


def test_the_workflow_page_opens_without_a_login(app):
    r = app.test_client().get("/workflow.html")
    assert r.status_code == 200 and "How the TLEP Portal works" in r.text and 'id="root"' not in r.text


def test_unknown_api_route_returns_404_json(app):
    r = app.test_client().get("/api/does-not-exist")
    assert r.status_code == 404 and r.json["ok"] is False


# ---- auth
def test_first_login_file_deleted_after_password_change(app):
    f = app.config["FOLDER"] / "first-login.txt"
    pw = f.read_text().split("Password: ")[1].strip() if f.exists() else os.environ["OFFICE_PASSWORD"]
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


def test_the_office_lists_say_the_faculty_and_school_of_each_department(office):
    for path in ("home", "courses", "logins"):
        table = office.get(f"/api/office/{path}").json["table"]
        assert table and all({"faculty", "school", "campus"} <= set(r.get("dept", r)) for r in table), path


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


def test_a_wrong_value_stops_submitting(app, cse):
    key = open_tlep(cse).json["id"]
    bad = filled()
    bad["course"]["email"] = "not-an-email"
    cse.post(f"/api/dept/tlep/{key}/save", json={"data": bad, "rev": 1})
    r = cse.post(f"/api/dept/tlep/{key}/submit", json={"rev": tlep_row(app, key)["rev"]})
    assert r.status_code == 400 and "cannot be submitted" in r.json["error"]


def test_empty_boxes_warn_but_do_not_stop_it(app, cse, office):
    key = open_tlep(cse).json["id"]
    url = f"/api/dept/tlep/{key}/"
    r = cse.post(url + "submit", json={"rev": 1})                                      # an empty form
    assert r.status_code == 400 and "no course outcomes" in r.json["error"]
    d = filled()
    d["course"].update(coordinator="", ai_use="")
    d["books"] = []
    assert len(cse.post(url + "save", json={"data": d, "rev": 1}).json["gaps"]) == 3
    assert cse.post(url + "submit", json={"rev": 2}).json["ok"] is True
    row = tlep_row(app, key)
    said = row["review"]["answers"]
    assert row["sent_at"] and row["todo"] == 3 and said["6"]["status"] == said["52"]["status"] == "no"
    assert "No book or reference is added" in said["21"]["note"] and said["21"]["status"] == "partially"
    points = {p["item_no"]: p["status"] for p in office.get(f"/api/office/department/CSE/tlep/{key}").json["points"]}
    assert points[6] == points[52] == "no"


def test_every_empty_box_is_seen_in_the_53_points():
    facts, full = {"code": "CSE201", "semester": 2}, filled()
    before = V.review(full, facts)
    blanks = [("course", k) for k, _, needed in F.COURSE if needed]
    for sec in F.ROWS:
        blanks += [(sec, None)] + [(sec, k) for k in (full[sec][0] if full[sec] else {})]
    for sec, k in blanks:
        d = json.loads(json.dumps(full))
        if sec == "course":
            d["course"][k] = ""
        elif k is None:
            d[sec] = []
        else:
            d[sec][0][k] = {} if isinstance(d[sec][0][k], dict) else ""
            if k == "cos":
                d[sec][0]["co"] = {}
        d = F.clean(d)
        if F.gaps(d):
            after = V.review(d, facts)
            assert any(after[n][0] in ("no", "partially") and after[n] != before[n] for n in after), (sec, k)


def test_l_t_p_without_e_is_a_part_not_filled():
    d = filled()
    d["course"]["ltpe"] = "3-0-0"
    assert F.checks(d) == [] and [g["path"] for g in F.gaps(d)] == ["course.ltpe"]
    assert V.review(d, {"code": "CSE201", "semester": 2})[10][0] == "partially"
    d["course"]["ltpe"] = "3-0"
    assert len(F.checks(d)) == 1


def test_a_short_form_is_read_in_the_words_of_the_tlep_s_own_list():
    d = word("BoS Approved Dimensions", [["Sr No", "Approved Dimension"], ["1", "Critical Thinking & Analytical Reasoning"]], COS,
             [["CO", "Pedagogy", "Skill", "Learning Activity", "Dimension", "LO"], ["CO1", "Lecture", "Recording", "Ledger", "CT", "LO1"],
              ["CO2", "Lecture", "Recording", "Ledger", "Critical Thinking", "LO1"], ["CO2", "Lecture", "Recording", "Ledger", "Personal Effectiveness & Adaptive Capability", "LO1"]])
    assert d["activities"][0]["dimension"] == "Critical Thinking & Analytical Reasoning"
    assert [c["text"] for c in F.checks(d)] == ["Row 3: Personal Effectiveness & Adaptive Capability is not in the approved dimensions"]


def test_everything_in_a_department_s_own_layout_is_read():
    pos = [["At the end of the Programme, students will be able to:"] * 2] + [[f"PO {n}", f"Demonstrate the outcome numbered {n}"] for n in range(1, 9)]
    d = word("Programme Outcomes (POs)", pos, "COURSE OUTCOMES (COs):", COS, "Module 1 \u2013 Foundations (10 Hours)", "Visual thinking.",
             "Module II \u2013 Responsible Practice (9)", "Ethics in design.",
             "Book References:", "Lester, Paul \u2013 Visual Communication", "Wong, Wucius \u2013 Principles of Form",
             "Web References:", "\u00b7 AIGA \u2013 Articles on design", "Academic Integrity Guidelines", "Follow the referencing style.", "Session-Wise Plan",
             [["Sl. No.", "Session No.", "Module", "Topic Description", "Readings & References", "Pedagogy / Activity Planned", "CO", "Mode of Delivery"],
              ["1", "1", "Module 1", "Meaning", "Lester", "Lecture", "CO1", "Offline"], ["2", "2", "Practical", "Poster", "Wong", "Studio", "CO2", "Offline"],
              ["3", "3", "Assessment", "Portfolio", "All", "Presentation", "CO2", "Offline"]],
             "Assessment Scheme: CA:ESE - 50:50",
             [["Sl. No.", "Assessment instrument", "Formative/Summative", "Frequency", "Weightage (%)", "CO"],
              ["1.", "Unit Test", "Formative", "Once \u2013 26-Oct-2026 (Session 20)", "30", "CO1"], ["2.", "Seminar", "Formative", "Once", "20", "CO1, CO2"],
              ["3.", "End Semester Examination (ESE)", "Summative", "End of Semester", "50", "CO1, CO2"]])
    assert [p["code"] for p in d["pos"]] == [f"PO{n:02d}" for n in range(1, 9)] and d["pos"][7]["text"].endswith("numbered 8")
    assert [(m["no"], m["title"], m["hours"], m["topics"]) for m in d["modules"]] == [
        ("1", "Foundations", "10", "Visual thinking."), ("2", "Responsible Practice", "9", "Ethics in design.")]
    assert [(b["kind"], b["title"]) for b in d["books"]] == [
        ("Reference Book", "Lester, Paul \u2013 Visual Communication"), ("Reference Book", "Wong, Wucius \u2013 Principles of Form"),
        ("Web Reference", "AIGA \u2013 Articles on design")]
    assert [(a["name"], a["when"]) for a in d["assessments"]] == [("Unit Test", "26-Oct-2026 (Session 20)"), ("Seminar", "")]
    assert [s["mode"] for s in d["sessions"]] == ["Offline", "Practical \u2013 Offline", "Assessment \u2013 Offline"]
    assert V.review(d, {"code": "CSE201", "semester": 2})[47][0] == "yes"  # a session is kept for an assessment


def test_a_co_with_no_marks_is_not_assessed():
    d = word(COS, "Assessment Plan", [["S.No.", "Assessment Instrument", "Weightage", "CO01", "CO02"], ["CA-1", "UNIT TEST", "10.00", "5.00", "5.00"],
                                      ["CA-2", "ASSIGNMENT", "10.00", "10.00", "0.00"]])
    assert [a["cos"] for a in d["assessments"]] == ["CO01, CO02", "CO01"]
    assert F.checks(d) == []


def test_online_it_needs_its_settings_and_sees_each_visitor(tmp_path, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr("tlep._env", lambda folder: None)
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        create_app()
    monkeypatch.setenv("DATABASE_URL", str(tmp_path / "online.db"))
    monkeypatch.setenv("SECRET_KEY", "s" * 40)
    a = create_app(STRUCTURE=STRUCTURE)
    assert a.config["SESSION_COOKIE_SECURE"] is True and a.config["SECRET_KEY"] == "s" * 40
    for n in range(50):  # many wrong passwords from one place do not stop another
        a.test_client().post("/api/login", json={"username": f"x{n}", "password": "no"}, headers={"X-Forwarded-For": "203.0.113.5"})
    tried = lambda ip: a.test_client().post("/api/login", json={"username": "y", "password": "no"}, headers={"X-Forwarded-For": ip}).status_code
    assert tried("203.0.113.5") == 429 and tried("203.0.113.9") == 401


def test_bangalore_follows_the_university_s_chart_and_kochi_is_unchanged(tmp_path):
    from tlep.db import CHART, STRUCTURE as path, read_structure
    chart, before = json.loads(CHART.read_text(encoding="utf-8")), {d["code"]: d for d in json.loads(path.read_text(encoding="utf-8"))}
    after = {d["code"]: {**d, "programmes": [{k: v for k, v in p.items() if k != "started"} for p in d["programmes"]]} for d in read_structure()}
    kochi = {c for c, d in before.items() if d["campus"] == "Kochi Campus"}
    assert kochi and not kochi & set(chart) and all(after[c] == before[c] for c in kochi)
    assert set(before) - kochi - set(chart) == {"JAIN-KCH"}   # Jainology is not in the chart
    assert after["AHS-TSS"]["school"] == "School of Allied Healthcare and Sciences"
    assert after["LAW-SHR"]["faculty"] == "Faculty of Arts, Humanities and Social Sciences"
    assert all(after[c]["programmes"] == before[c]["programmes"] and after[c]["campus"] == before[c]["campus"] for c in before)
    from tlep.db import connect
    a = create_app(tmp_path, TESTING=True, SMTP={})           # a database from before the chart is brought up to date, logins too
    c = connect(a.config["DATABASE"])
    c.execute("ALTER TABLE departments DROP COLUMN faculty")
    c.execute("INSERT INTO users (username, password, role, dept, name) VALUES ('dams-jcr','x','department','DAMS-JCR','Old name')")
    create_app(tmp_path, TESTING=True, SMTP={})
    new = "Department of Data Analytics and Mathematical Sciences"
    assert c.execute("SELECT name FROM users WHERE username='dams-jcr'").fetchone()["name"] == new
    assert dict(c.execute("SELECT name, faculty FROM departments WHERE code='DAMS-JCR'").fetchone()) == {"name": new, "faculty": "Faculty of Basic and Applied Sciences"}
    c.close()


def test_only_the_semesters_running_this_term_are_offered(tmp_path):
    from tlep import courses as C, dept as D
    from tlep.db import read_structure, run
    assert [C.running(8, y) for y in (2026, 2025, 2024, 2023, 2009, 0)] == [[2], [2, 4], [2, 4, 6], [2, 4, 6, 8], [2, 4, 6, 8], [2, 4, 6, 8]]
    by = {(d["code"], p["code"]): p for d in read_structure() for p in d["programmes"]}
    assert by["BG-JCR", "BSBIOT"]["started"] == 2026 and by["CSI-JYN", "BCAREG"]["started"] == 0
    new = {**STRUCTURE[0], "programmes": [{"code": "NEW", "name": "New programme", "last_semester": 6, "started": 2025, "courses": [
        {**COURSE, "semester": 4, "code": "N4"}, {**COURSE, "semester": 6, "code": "N6"}]}]}
    a = create_app(tmp_path, TESTING=True, STRUCTURE=[new], SMTP={})
    with a.test_request_context():
        p = C.by_programme("CSE")["CSE"][0]
        assert [s["semester"] for s in p["sems"]] == [2, 4] and p["n"]["all"] == 1
        said = lambda text: D._detect_semester({"course": {"cohort": text}}, {"sems": [{"semester": 2}]})
        assert (said("Semester 2"), said(""), said("Semester 4")) == (2, 2, None)
        file = lambda sem: _course_file([["CSE", "NEW", "", sem, "X1", "Title", 3, "3-0-0-0", 40, 60]])
        assert "no semester 6 yet" in C.read_list(file(6))[2][0] and not C.read_list(file(4))[2]
        run("""INSERT INTO tleps (year, dept, programme, programme_name, semester, course_code, course_title, data, todo, updated_at, updated_by)
               VALUES ('2026-27','CSE','NEW','New programme',6,'N6','Old','{}',0,'2026-01-01','x')""")
        assert [s["semester"] for s in C.by_programme("CSE")["CSE"][0]["sems"]] == [2, 4, 6]   # it has a TLEP: never hidden


def _course_file(lines):
    import openpyxl
    from tlep.courses import HEADS
    wb, buf = openpyxl.Workbook(), io.BytesIO()
    for line in (HEADS, *lines):
        wb.active.append(line)
    wb.save(buf)
    return buf.getvalue()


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


# ---- undo an approval, and mail again
YES = {str(it["item_no"]): {"status": "yes", "note": ""} for it in V.POINTS}


def review(c, app, key, what, **more):
    return c.post(f"/api/office/department/CSE/tlep/{key}/review", json={"rev": tlep_row(app, key)["rev"], "what": what, "answers": YES, **more})


def test_an_approval_can_be_undone_and_the_tlep_sent_back(app, cse, office):
    key, url = submitted(cse, app), "/api/office/department/CSE/tlep/{}/unapprove"
    rev = tlep_row(app, key)["rev"]
    assert office.post(url.format(key), json={"rev": rev}).status_code == 409          # not approved yet
    review(office, app, key, "approve")
    assert cse.post(f"/api/dept/tlep/{key}/reopen").status_code == 409                 # the department cannot undo it
    assert cse.post(url.format(key), json={"rev": rev}).status_code == 403 and tlep_row(app, key)["approved_at"]
    assert office.post(url.format(key), json={"rev": rev + 1}).status_code == 409
    assert office.post(url.format(key), json={"rev": rev}).status_code == 200
    row = tlep_row(app, key)
    assert row["sent_at"] and not row["approved_at"] and row["review"]["answers"] == YES
    r = review(office, app, key, "return", answers={**YES, "7": {"status": "no", "note": "Fix credits"}}, send=True)
    assert r.json["returned"] is True and tlep_row(app, key)["returned"]


def test_a_mail_that_failed_says_why_and_can_go_again(app, cse, office, monkeypatch):
    key = submitted(cse, app)
    url = f"/api/office/department/CSE/tlep/{key}/mail"
    body = {"spoc": "spoc@example.edu", "hod": "hod@example.edu", "text": "Reasons"}
    assert office.post(url, json={**body, "rev": tlep_row(app, key)["rev"]}).status_code == 409      # not sent back yet
    r = review(office, app, key, "return", answers={**YES, "7": {"status": "no", "note": ""}}, send=True)
    assert "not set up" in r.json["mail_error"] and "not set up" in tlep_row(app, key)["returned"]["mail"]["why"]
    sent, rev = [], tlep_row(app, key)["rev"]
    monkeypatch.setattr(mailer, "send", lambda *a: sent.append(a) or "")
    assert office.post(url, json={**body, "rev": rev, "spoc": "no address"}).status_code == 400 and not sent
    assert office.post(url, json={**body, "rev": rev}).json["mail_error"] == ""
    assert sent[0][:2] == ("spoc@example.edu", "hod@example.edu") and "Reasons" in sent[0][3]
    assert tlep_row(app, key)["returned"]["mail"]["why"] == "" and tlep_row(app, key)["returned"]["text"] == "Reasons"
    assert cse.post(url, json={**body, "rev": rev}).status_code == 403


# ---- what an upload says
def test_an_upload_says_what_happened_to_the_document(app, cse):
    doc = lambda *a: (io.BytesIO(F.make_docx(filled(*a))), "tlep.docx")
    said = lambda r: " ".join(m["text"] for m in r.json["messages"])
    assert "Filled from the document" in said(open_tlep(cse, "", file=doc()))
    assert "already has a TLEP" in (t := said(open_tlep(cse, "", file=doc()))) and "was not read" in t
    assert "The document is for CSE201, not CSE801" in said(open_tlep(cse, "CSE801", file=doc()))
    assert open_tlep(cse, "CSE801").json["messages"][0]["text"].count("already has a TLEP") == 1     # said once, not kept


def test_the_semester_is_asked_when_the_file_does_not_say_it(app, cse):
    doc = lambda: (io.BytesIO(F.make_docx(filled("XYZ999", "Other Course"))), "tlep.docx")
    r = open_tlep(cse, "", file=doc())
    assert r.status_code == 400 and r.json["need"] == "semester" and not sql(app, "SELECT * FROM tleps")
    r = open_tlep(cse, "other", semester="4", course_code=r.json["course_code"], course_title=r.json["course_title"], file=doc())
    assert tlep_row(app, r.json["id"])["semester"] == 4 and tlep_row(app, r.json["id"])["data"]["cos"]


# ---- the live news
def test_the_news_tells_the_office_and_the_department(app, cse, office):
    assert office.get("/api/news").json["items"] == [] == cse.get("/api/news").json["items"]
    key = submitted(cse, app)
    news = office.get("/api/news").json
    assert news["count"] == 1 and "CSE201" in news["items"][0]["text"] and cse.get("/api/news").json["items"] == []
    review(office, app, key, "approve")
    assert office.get("/api/news").json["count"] == 0 and "approved" in cse.get("/api/news").json["items"][0]["text"]
    assert enter(app, "com", "department", "COM").get("/api/news").json["items"] == []


# ---- reports
@pytest.mark.parametrize("kind", ["tlep", "dept"])
def test_a_report_opens_by_its_link_only_while_the_link_is_on(app, cse, office, kind):
    key, anyone = submitted(cse, app), app.test_client()
    ref = key if kind == "tlep" else "CSE"
    review(office, app, key, "save", answers={**YES, "11": {"status": "no", "note": "Write to someone@example.edu"}})
    url = f"/api/office/report/{kind}/{ref}"
    assert anyone.get(url).status_code == 401 and cse.get(url).status_code == 403
    assert anyone.post(url + "/link", json={"on": True}).status_code == 401 and cse.post(url + "/link", json={"on": True}).status_code == 403
    assert office.get(url).json["link"] == "" and not sql(app, "SELECT * FROM shares")
    link = office.post(url + "/link", json={"on": True}).json["link"]
    assert link == office.get(url).json["link"] and link.startswith("http://localhost/office/shared/")
    page = link.removeprefix("http://localhost")
    r = anyone.get(page.replace("/office/", "/api/"))
    assert r.status_code == 200 and "CSE201" in r.text and "noindex" in r.headers["X-Robots-Tag"]
    assert "@" not in r.text and "Cse" not in r.text and "Prepare accounts" not in r.text        # no address, person or text of the TLEP
    shell = anyone.get(page)
    assert shell.status_code == 200 and "noindex" in shell.headers["X-Robots-Tag"] and shell.headers["Referrer-Policy"] == "no-referrer"
    office.post(url + "/link", json={"on": False})
    assert anyone.get(page).status_code == 404 and anyone.get(page.replace("/office/", "/api/")).status_code == 404
    assert office.post(url + "/link", json={"on": True}).json["link"] != link                    # a new link, not the old one


def test_a_department_reads_the_report_of_its_own_tlep_only(app, cse):
    key = open_tlep(cse).json["id"]
    assert cse.get(f"/api/dept/tlep/{key}/report").status_code == 404                            # not submitted yet
    cse.post(f"/api/dept/tlep/{key}/save", json={"data": filled(), "rev": 1})
    cse.post(f"/api/dept/tlep/{key}/submit", json={"rev": 2})
    r = cse.get(f"/api/dept/tlep/{key}/report").json["report"]
    assert r["score"]["all"] == 53 == sum(len(s["points"]) for s in r["sections"])
    assert enter(app, "com", "department", "COM").get(f"/api/dept/tlep/{key}/report").status_code == 404


# ---- what the University's Word format gives, and what it does not
def word(*blocks):
    """A Word file with these lines (text) and tables (lists of rows)."""
    import docx
    doc, buf = docx.Document(), io.BytesIO()
    for b in blocks:
        if isinstance(b, str):
            doc.add_paragraph(b)
        else:
            t = doc.add_table(rows=0, cols=len(b[0]))
            for r in b:
                for cell, v in zip(t.add_row().cells, r):
                    cell.text = v
            doc.add_paragraph("")
    doc.save(buf)
    return F.read_document(buf.getvalue(), "tlep.docx")[0]


COS = [["CO#", "Course Outcome statement", "Blooms Level"], ["CO1", "Prepare accounts", "Apply"], ["CO2", "Explain a ledger", "Understand"]]


def test_the_cos_assessed_are_enough_and_marks_are_optional():
    d = filled()
    said = lambda: [g["text"] for g in F.gaps(d) + F.checks(d)]
    d["assessments"][0].update(co={}, cos="CO1")
    d = F.clean(d)
    assert d["assessments"][0]["cos"] == "CO01" and said() == []
    d["assessments"][0]["cos"] = ""
    assert said() == ["CA-1: COs assessed is not filled"]
    d["assessments"][0]["co"] = {"CO01": "15"}                  # given, so they must be right
    assert said() == ["CA-1: the CO marks add up to 15, but the weightage is 40"]
    assert F.clean(d)["assessments"][0]["cos"] == "CO01"        # a TLEP saved before, with marks only


def test_the_word_format_s_cos_assessed_are_read():
    d = word(COS, "Formative Assessments", [["Assessment Tool", "Weightage", "Frequency", "COs Assessed", "Individualization"],
             ["CA-1: Quiz", "20", "2", "CO1-CO2", "Individual"], ["CA-2: Case study", "30", "1", "CO2", "Group"]])
    assert [(r["code"], r["weight"], r["cos"], r["co"]) for r in d["assessments"]] == [
        ("CA-1", "20", "CO01, CO02", {}), ("CA-2", "30", "CO02", {})]
    assert not [c for c in F.checks(d) if "CO marks" in c["text"]]


def test_a_place_left_unused_in_the_format_is_no_assessment():
    d = word(COS, [["Component", "Assessment Type", "Weightage", "Week", "Dimension"], ["CA-1", "Quiz", "20", "3", "CT"],
                   ["CA-2", "Not applicable", "\u2014", "\u2014", "\u2014"]])
    assert [(r["code"], r["when"], r["dimension"]) for r in d["assessments"]] == [("CA-1", "3", "Critical Thinking")]


def test_a_dimension_with_and_in_its_name_stays_whole():
    d = word("BoS Approved Dimensions", [["Sr No", "Approved Dimension"], ["1", "Professional & Interpersonal Effectiveness"], ["2", "Critical Thinking"]], COS,
             [["CO", "Pedagogy", "Skill", "Learning Activity", "Dimension", "LO"], ["CO1", "Lecture", "Recording", "Ledger", "Critical Thinking & Professional & Interpersonal Effectiveness", "LO1"]])
    assert d["activities"][0]["dimension"] == "Critical Thinking, Professional & Interpersonal Effectiveness"
    assert not [c for c in F.checks(d) if "approved dimensions" in c["text"]]


def test_a_co_name_or_a_tick_is_not_a_mark():
    d = word(COS, [["Sl. No.", "Assessment Instrument", "Weightage", "CO1", "CO2"], ["1", "Quiz", "10", "CO1", ""],
                   ["2", "Seminar", "15", "\u2713", "\u2713"], ["3", "Test", "25", "10", "15"]])
    assert [(r["cos"], r["co"]) for r in d["assessments"]] == [
        ("CO01", {}), ("CO01, CO02", {}), ("CO01, CO02", {"CO01": "10", "CO02": "15"})]


def test_the_facts_written_on_one_line_are_read():
    c = word("Course Code: 24BCA4C02 Course Title: Web Technology Credits Units: 03 Contact Hours: 45 L-T-P-E: 2-0-1-2",
             "CA: UE Weightage \u2013 50: 50 Pass Marks (CA and UE): 0 and 40% Aggregate Pass Marks: 40%", "UE Question Paper Marks: 100", COS)["course"]
    assert (c["course_code"], c["course_title"], c["credits"], c["contact_hours"], c["ltpe"]) == ("24BCA4C02", "Web Technology", "3", "45", "2-0-1-2")
    assert (c["ca_max"], c["ue_max"], c["ca_min"], c["ue_pass"], c["passing_marks"], c["question_paper_marks"]) == ("50", "50", "0%", "40%", "40", "100")
    c = word("Pass Marks - CA: ESE - 0:40", "L-T-P: 3-0-0", COS)["course"]
    assert c["ca_max"] == c["ue_max"] == "" and c["ltpe"] == "3-0-0"      # passing marks are not the shares; no E is made up


def test_modules_books_and_roman_numbers_are_read():
    d = word(COS, [["Module", "Details", "Contact Hours (45)", "COs"], ["I", "Basics: Journal and ledger", "8", "CO1"], ["II", "Accounts: Final accounts", "9 hours", "CO2"]],
             "Reference Books:", [["R1", "Accounts for all, 2nd edition"], ["T1", "Ledger and journal, 3rd edition"]], "Session Plan",
             [["Module", "Session", "Topic", "Readings and References", "Pedagogy/ Activity Planned", "CO", "Mode of Delivery"],
              ["I", "1", "Journal", "R1", "Lecture", "CO1", "Offline"], ["", "2", "Ledger", "R1", "Lecture", "CO1", "Offline"], ["II", "3", "Accounts", "T1", "Lecture", "CO2", "Offline"]])
    assert [(m["no"], m["title"], m["hours"], m["topics"]) for m in d["modules"]] == [("1", "Basics", "8", "Journal and ledger"), ("2", "Accounts", "9", "Final accounts")]
    assert [b["kind"] for b in d["books"]] == ["Reference Book", "Text Book"]
    assert [s["module"] for s in d["sessions"]] == ["1", "1", "2"]


def test_a_course_with_no_final_exam_needs_no_question_paper():
    d = filled()
    d["course"].update(ca_max="100", ue_max="0", ue_pass="", question_paper_marks="")
    d["assessments"][0].update(weight="100", co={}, cos="CO01")
    assert F.gaps(d) == [] == F.checks(d) and V.review(d, {"code": "CSE201", "semester": 2})[25][0] == "na"
    d["course"]["ue_max"] = "60"
    assert len(F.gaps(d)) == 2


def test_the_word_file_we_give_keeps_the_cos_assessed():
    d = filled()
    d["assessments"][0].update(co={}, cos="CO01")
    back = F.read_document(F.make_docx(d), "t.docx")[0]["assessments"][0]
    assert back["cos"] == "CO01" and back["co"] == {} and back["when"] == "Week 5"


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


# ---- found by uploading real TLEPs of every department
def pdf(*tables):
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.platypus import PageBreak, SimpleDocTemplate, Spacer, Table
    buf, flow = io.BytesIO(), []
    for t in tables:
        flow += [Table(t, style=[("GRID", (0, 0), (-1, -1), 0.5, "black")]), Spacer(1, 12)] if t else [PageBreak()]
    SimpleDocTemplate(buf, pagesize=landscape(A4)).build(flow)
    return buf.getvalue()


def test_pdfs_read_at_the_same_moment_keep_their_own_text():
    from concurrent.futures import ThreadPoolExecutor
    head = ["Sr. No.", "Course Outcome", "Description", "Blooms Taxonomy Level"]
    files = [pdf([head] + [[str(i), f"CO0{i}", f"Paper {n} outcome {i}", "Applying"] for i in range(1, 6)]) for n in range(6)]
    with ThreadPoolExecutor(6) as pool:
        got = list(pool.map(lambda c: F.read_document(c, "t.pdf")[0], files * 3))
    for n, d in enumerate(got):
        assert [r["text"] for r in d["cos"]] == [f"Paper {n % 6} outcome {i}" for i in range(1, 6)]


def test_a_pdf_table_goes_on_after_a_page_break():
    d = F.read_document(pdf([["CO Code", "Course Outcome", "BTL"], ["CO1", "Prepare accounts", "3"]], None, [["CO2", "Explain a ledger", "2"], ["CO3", "Compare banks", "4"]]), "t.pdf")[0]
    assert [r["code"] for r in d["cos"]] == ["CO01", "CO02", "CO03"]


def test_pdf_tables_with_spacer_columns_or_two_heading_rows():
    wide = [["", "S.No.", "", "", "Assessment Instrument", "", "", "Weightage", ""], ["CA-1", "", "", "QUIZ", "", "", "15.00", "", ""]]
    assert F._tidy(wide) == [["S.No.", "Assessment Instrument", "Weightage"], ["CA-1", "QUIZ", "15.00"]]
    split = [["Sr No", "Method", "Assessments", None], [None, None, "For CA", "Marks"], ["1", "Quiz", "1", "10"]]
    assert F._tidy(split) == [["Sr No", "Method", "Assessments For CA", "Marks"], ["1", "Quiz", "1", "10"]]
    plan = [["Module", "Session", "Topic"], [None, "1", "Ledger"], [None, "2", "Journal"]]
    assert F._tidy(plan) == plan


def test_outcomes_written_as_lines_are_read():
    d = word("Course Outcomes", "CO1: Prepare simple accounts of a firm", "CO2: Explain a ledger to a client")
    assert [r["code"] for r in d["cos"]] == ["CO01", "CO02"]


def test_the_semester_is_the_one_the_document_says():
    assert F._semester(F._SEMESTER.findall("Semester: III | Course")) == 3 and F._semester(F._SEMESTER.findall("SEMESTER \u2013 I")) == 1
    assert F._semester(F._SEMESTER.findall("Semester: 4th 2025 Batch")) == 4 and F._semester(F._SEMESTER.findall("Fifth Semester")) == 5
    assert F._semester(F._SEMESTER.findall("in Semester 1 and Semester 2")) == 0 and F._semester(F._SEMESTER.findall("the course")) == 0
    assert word("Semester: Third", COS)["semester"] == 3 and "semester" not in word(COS)


def test_boxes_left_empty_in_the_format_stay_empty():
    c = F.blank()["course"]
    for label, value in (("Faculty Name", "[To be filled]"), ("Cohort", "______"), ("Course Incharge", "[Dr A Name]")):
        F._label(c, label, value)
    assert c["faculty_name"] == c["cohort"] == "" and c["course_incharge"] == "Dr A Name"


def test_the_same_assessments_given_twice_are_counted_once():
    head = ["Component", "Assessment Type", "Formative / Summative", "Weightage", "CO1", "CO2", "Total"]
    one = [head, ["CA1", "MCQ Quiz", "Formative", "20", "10", "10", "20"], ["CA2", "Review", "Formative", "30", "", "30", "30"]]
    two = [head, ["CA1", "MCQ test \u2013 1", "F", "20", "10", "10", "20"], ["CA2", "Group review", "F", "30", "", "30", "30"]]
    assert [r["weight"] for r in word(COS, one, two)["assessments"]] == ["20", "30"]


def test_the_books_go_on_under_their_own_headings():
    d = word(COS, "Text Books:", "Please note: give the edition", "Kotler, P. (2019). Marketing Management. Pearson.", "Other References:",
             "Levitt, T. (2006). On Marketing. Harvard.", "Action plan for continuous improvement", "Meet every week")
    assert [r["title"].split(",")[0] for r in d["books"]] == ["Kotler", "Levitt"]


# ---- programmes a department adds itself, how much is filled, and all the data in one piece
def test_a_department_adds_programmes_from_text_or_a_file(app, cse):
    import docx
    read = lambda **f: cse.post("/api/dept/programmes/read", data=f, content_type="multipart/form-data")   # noqa: E731
    found = read(text="1. B.Sc. in Chemistry\nBCOMH, Bachelor of Commerce (Honours)\nMaster of Science in Data Science\n\nBachelor of Technology").json["found"]
    assert [(p["name"], p["semesters"], p["have"]) for p in found] == [("B.Sc. in Chemistry", 6, False), ("Bachelor of Commerce (Honours)", 6, False),
                                                                      ("Master of Science in Data Science", 4, False), ("Bachelor of Technology", 8, True)]
    assert found[1]["code"] == "BCOMH" and len({p["code"] for p in found}) == 4
    doc, buf = docx.Document(), io.BytesIO()
    doc.add_paragraph("Department of Computer Science: list of programmes")
    t = doc.add_table(rows=0, cols=3)
    for r in (("Sl", "Programme", "Code"), ("1", "B.C.A. in Cloud Computing", "BCACC"), ("2", "Ph.D in Computer Science", "")):
        for cell, v in zip(t.add_row().cells, r):
            cell.text = v
    doc.save(buf)
    got = read(file=(io.BytesIO(buf.getvalue()), "list.docx")).json["found"]
    assert [p["name"] for p in got] == ["B.C.A. in Cloud Computing", "Ph.D in Computer Science"] and got[0]["code"] == "BCACC"
    assert read(text="").status_code == 400 and read(file=(io.BytesIO(b"nothing"), "a.txt")).status_code == 400

    new = {"code": "BSCHEM", "name": "B.Sc. in Chemistry", "semesters": 6}
    add = lambda *items: cse.post("/api/dept/programmes", json={"items": list(items)})   # noqa: E731
    assert add(new, {**new, "code": "X2"}).status_code == 400 and add({**new, "code": "BT"}).status_code == 400 and add({**new, "semesters": 5}).status_code == 400
    assert add().status_code == 400 and add(new).json["count"] == 1
    p = next(p for p in cse.get("/api/dept/home").json["programmes"] if p["code"] == "BSCHEM")
    assert [s["semester"] for s in p["sems"]] == [2, 4, 6] and p["added"]
    create_app(app.config["FOLDER"], TESTING=True, STRUCTURE=STRUCTURE, SMTP={}, DATABASE=app.config["DATABASE"])       # the portal starts again
    key = open_tlep(cse, course="other", programme="BSCHEM", course_code="CH1", course_title="Atoms", semester="2").json["id"]
    assert cse.delete("/api/dept/programmes/BSCHEM").status_code == 409 and cse.delete("/api/dept/programmes/BT").status_code == 409
    assert cse.delete(f"/api/dept/tlep/{key}").status_code == 200 and cse.delete("/api/dept/programmes/BSCHEM").status_code == 200


def test_how_much_of_a_tlep_is_filled_is_shown(app, cse, office):
    assert F.done(F.blank())["percent"] == 0 and F.done(filled())["percent"] > 95
    key = open_tlep(cse).json["id"]
    before = cse.get(f"/api/dept/tlep/{key}").json["done"]
    assert dict(before["parts"])["cos"] == 0 and 0 < before["percent"] < 20
    cse.post(f"/api/dept/tlep/{key}/save", json={"data": filled(), "rev": 1})
    row = cse.get("/api/dept/home").json["doing"][0]
    assert row["done"]["percent"] > 95
    n = office.get("/api/office/home").json["n"]
    assert n["all"] == 2 and 45 < n["done"] <= 50                                    # one filled, one not begun


def test_all_the_data_of_a_department_and_no_one_else_s(app, cse, office):
    key = submitted(cse, app)
    d = cse.get("/api/export/CSE").json
    assert d["tleps"][0]["id"] == (key if isinstance(key, int) else d["tleps"][0]["id"]) and d["tleps"][0]["data"]["cos"] and len(d["tleps"][0]["review"]["answers"]) == 53
    assert cse.get("/api/export/COM").status_code == 404 and office.get("/api/export/COM").json["tleps"] == []
    assert "password" not in json.dumps(d).lower()


def test_loading_a_folder_of_tleps_guesses_nothing():
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))
    import load_tleps as L
    have = [{"code": "BSCCHE", "name": "Bachelor of Science in Chemistry"}, {"code": "MSCCHE", "name": "Master of Science in Chemistry"},
            {"code": "MSCPHY", "name": "Master of Science in Physics"}]
    code = lambda said: (L.programme(said, "", have) or {}).get("code")   # noqa: E731
    assert code("M.Sc. Physics") == "MSCPHY" and code("B.Sc") == "BSCCHE" and code("M.Sc.") is None and code("All programmes") is None and code("") is None
    assert not L.disagrees("22MSPH3H03", have[2], 3) and L.disagrees("22MSPH3H03", have[2], 1) and L.disagrees("22BSPH3C03", have[2], 3)


# ---- online: the connection to Postgres is kept open between requests
def test_a_connection_is_used_again_never_shared_and_a_dead_one_is_replaced(monkeypatch):
    from tlep import db

    class Fake:
        def __init__(self, url): self.works, self.half, self.closed = True, False, False
        def usable(self): return self.works
        def idle(self): return not self.half
        def close(self): self.closed = True
    monkeypatch.setattr(db, "Postgres", Fake)
    kept = db.Kept()
    a, b = kept.take("x"), kept.take("x")
    assert a is not b                          # two requests at once
    kept.give(a)
    assert kept.take("x") is a                 # not opened again
    kept.give(a)
    a.works = False                            # Neon went to sleep
    assert kept.take("x") not in (a, b)
    b.half = True                              # a request that broke in the middle of its writes
    kept.give(b)
    assert b.closed and not kept.free
    many = [Fake("x") for _ in range(9)]
    for c in many:
        kept.give(c)
    assert len(kept.free) == kept.MOST and sum(c.closed for c in many) == 9 - kept.MOST


@pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="needs a throwaway Postgres")
def test_postgres_is_opened_once_and_again_after_it_closed(app, office):
    c, kept = office, app.extensions["kept"]
    pid = lambda: kept.free[-1].execute("SELECT pg_backend_pid() n").fetchone()["n"]
    first = pid()
    for _ in range(5):
        assert c.get("/api/office/home").status_code == 200
    assert len(kept.free) == 1 and pid() == first
    sql(app, "SELECT pg_terminate_backend(?)", first)
    assert c.get("/api/office/home").status_code == 200 and pid() != first


def test_the_office_makes_more_logins_for_a_department(app, office):
    make = lambda **b: office.post("/api/office/logins", json=b)
    r = make(dept="CSE", username=" Asha.K@Example.edu ")
    assert r.status_code == 200
    who, pw = r.json["made"][0]["username"], r.json["made"][0]["password"]
    assert who == "asha.k@example.edu"
    c = app.test_client()
    old = c.post("/api/login", json={"username": who, "password": pw}).json
    assert old["user"]["dept"] == "CSE" and old["user"]["must_change"]
    row = next(d for d in office.get("/api/office/logins").json["table"] if d["code"] == "CSE")
    assert who in [u["username"] for u in row["logins"]]
    for bad in ({"dept": "CSE", "username": who}, {"dept": "COM", "username": who}, {"dept": "CSE", "username": "a b"},
                {"dept": "CSE", "username": "office"}, {"dept": "COM", "username": "cse"}, {"username": "new.person"}):
        assert make(**bad).status_code == 400, bad
    assert make(dept="COM", username=who, again=True).status_code == 404          # not a login of that department
    assert make(dept="CSE", username=who, again=True).json["made"][0]["password"] != pw
    assert office.delete(f"/api/office/logins/{who}").status_code == 200
    assert make(dept="COM", username=who).status_code == 200                      # made again: the old sign-in stays closed
    me = app.test_client().get("/api/me", headers={"Authorization": f"Bearer {old['token']}"})
    assert me.json["user"] is None
    make(dept="CSE")
    assert office.delete("/api/office/logins/cse").status_code == 409             # the main login stays
    assert office.delete("/api/office/logins/office").status_code == 404
    assert c.delete(f"/api/office/logins/{who}").status_code in (401, 403)


def test_a_browser_forgets_the_login_when_it_is_closed_and_a_tab_gets_its_own(app, office):
    r = office.get("/api/me")
    assert office.get("/api/me", headers={"Authorization": f"Bearer {r.json['token']}"}).json["user"]["role"] == "office"
    assert app.test_client().get("/api/me").json["token"] is None
    pw = sql_login(app)
    cookie = app.test_client().post("/api/login", json={"username": "cse", "password": pw}).headers["Set-Cookie"]
    assert "Max-Age" not in cookie and "Expires" not in cookie and "HttpOnly" in cookie


def sql_login(app):
    from tlep import auth
    with app.app_context():
        return auth.set_login("cse", "department", "CSE", "CSE")


def test_the_office_logs_in_as_a_department(app, office):
    pw = sql_login(app)
    tok = office.post("/api/office/as/CSE").json["token"]
    tab = {"Authorization": f"Bearer {tok}"}
    me = office.get("/api/me", headers=tab).json
    assert me["user"]["role"] == "department" and me["user"]["dept"] == "CSE" and me["user"]["as_office"]
    assert me["user"]["name"] == "Computer Science"
    again = {"Authorization": f"Bearer {me['token']}"}                    # a reload keeps the tab where it is
    assert office.get("/api/dept/home", headers=again).json["dept"]["code"] == "CSE"
    assert office.get("/api/office/logins", headers=tab).status_code == 403
    assert office.post("/api/password", json={}, headers=tab).status_code == 403
    assert "Set-Cookie" not in office.post("/api/logout", headers={**tab, "X-Portal-Area": "department"}).headers
    assert office.get("/api/office/logins").status_code == 200                # the Office is still signed in
    assert app.test_client().post("/api/login", json={"username": "cse", "password": pw}).status_code == 200
    assert office.post("/api/office/as/COM").status_code == 200               # it has no login of its own
    assert office.post("/api/office/as/NONE").status_code == 404

    from tlep import db
    with app.app_context():
        assert db.one("SELECT 1 there FROM log WHERE who='office' AND what='opened as department' AND about='CSE'")
        db.run("UPDATE users SET version=version+1 WHERE username='office'")
    assert office.get("/api/dept/home", headers=tab).status_code == 401       # a new Office password ends it


def test_a_department_cannot_log_in_as_another(app):
    c = app.test_client()
    pw = sql_login(app)
    c.post("/api/login", json={"username": "cse", "password": pw})
    from tlep import db
    with app.app_context():
        db.run("UPDATE users SET must_change=0 WHERE username='cse'")
    assert c.post("/api/office/as/COM").status_code == 403
    assert app.test_client().post("/api/office/as/COM").status_code == 401


def test_the_office_makes_passwords_for_many_departments(app, office):
    many = lambda **b: office.post("/api/office/logins/many", json=b)
    enter = lambda who, pw: app.test_client().post("/api/login", json={"username": who, "password": pw})
    first = {m["username"]: m["password"] for m in many(depts=["CSE", "COM"]).json["made"]}
    assert set(first) == {"cse", "com"} and first["cse"] != first["com"]
    assert enter("cse", first["cse"]).json["user"]["must_change"]                 # now in use
    second = many(depts=["CSE", "COM", "NONE"]).json["made"]
    assert [m["username"] for m in second] == ["com"]                             # the one in use is left alone
    assert enter("cse", first["cse"]).status_code == 200 and enter("com", first["com"]).status_code == 401
    assert many(depts=["CSE"]).status_code == 409
    assert [m["username"] for m in many(depts=["CSE"], used=True).json["made"]] == ["cse"]
    assert enter("cse", first["cse"]).status_code == 401
    assert many().status_code == 400 and many(depts="CSE").status_code == 400
    assert app.test_client().post("/api/office/logins/many", json={"depts": ["CSE"]}).status_code == 401


def test_course_counts_and_what_is_still_to_come(app, cse, office):
    track = lambda: cse.get("/api/dept/home").json["track"]
    line = lambda p, s: next(x for x in track()["lines"] if (x["programme"], x["semester"]) == (p, s))
    t = track()
    assert [(x["programme"], x["semester"]) for x in t["lines"]] == [("BT", 2), ("BT", 4), ("BT", 6), ("BT", 8), ("MT", 2), ("MT", 4)]
    assert line("BT", 2)["expected"] == 1 and line("BT", 4)["expected"] is None and t["status"] == "counts"     # the course list has one
    save = lambda *items: cse.post("/api/dept/expected", json={"items": [dict(zip(("programme", "semester", "n"), i)) for i in items]})
    assert save(("BT", 2, 3), ("BT", 4, 0), ("BT", 6, 0), ("BT", 8, 0), ("MT", 2, 0), ("MT", 4, 0)).status_code == 200
    key = submitted(cse, app)
    t = track()
    assert (t["expected"], t["sent"], t["pending"], t["status"]) == (3, 1, 2, "pending")
    total = office.get("/api/office/pending").json["total"]
    assert (total["expected"], total["sent"], total["pending"], total["by"]["pending"]) == (3, 1, 2, 1)
    for bad in (("BT", 2, -1), ("BT", 2, 301), ("BT", 2, "3"), ("BT", 2, True), ("BT", 3, 1), ("BCOM", 2, 1)):
        assert save(("BT", 2, 9), bad).status_code == 400, bad
    assert line("BT", 2)["said"] == 3                                      # one wrong: none is saved
    assert cse.post("/api/dept/expected", json=[]).status_code == 400
    save(("BT", 2, 0))
    assert line("BT", 2)["expected"] == 1 and track()["status"] == "done"   # never fewer than the TLEPs there are
    save(("BT", 2, None))
    assert line("BT", 2)["said"] is None and line("BT", 2)["expected"] == 1

    sql_run(app, "INSERT INTO tleps (year, dept, programme, programme_name, semester, course_code, course_title, data, todo, updated_at, updated_by)"
                 " SELECT year, dept, programme, programme_name, 3, 'CSE301', '=1+1', data, todo, updated_at, updated_by FROM tleps WHERE id=?", key)
    r = office.get("/api/office/pending").json
    row = {x["dept"]["code"]: x for x in r["table"]}
    assert r["odd"] == 1 and row["CSE"]["opened"] == 1 and row["COM"]["status"] == "counts"
    assert r["total"]["departments"] == 2 and r["total"]["by"] == {"none": 0, "counts": 1, "pending": 0, "done": 1}
    assert cse.get("/api/office/pending").status_code == 403 and cse.get("/api/office/pending.xlsx").status_code == 403


def sql_run(app, query, *args):
    from tlep import db
    with app.app_context():
        db.run(query, *args)


def test_the_status_excel(app, cse, office):
    from openpyxl import load_workbook
    submitted(cse, app)
    sql_run(app, "UPDATE tleps SET course_title='=1+1'")
    r = office.get("/api/office/pending.xlsx")
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.data))
    assert wb.sheetnames == ["Departments", "Still to come", "TLEPs"]
    names = [x[0].value for x in wb["Departments"].iter_rows(min_row=2)]
    assert "Computer Science" in names and names[-1] == "Total"
    assert wb["TLEPs"]["G2"].value == "=1+1" and wb["TLEPs"]["G2"].data_type == "s"      # words, not a formula
    assert {x[4].value for x in wb["Still to come"].iter_rows(min_row=2)} >= {"BT", "MT", "BCOM"}


def test_the_last_date(app, cse, office):
    from datetime import date, timedelta
    put = lambda d: office.post("/api/office/last-date", json={"date": d})
    assert cse.get("/api/dept/home").json["last_date"] is None
    day = date.today() + timedelta(days=10)
    assert put(day.isoformat()).status_code == 200
    seen = cse.get("/api/dept/home").json["last_date"]
    assert seen["date"] == day.isoformat() and seen["days"] in (9, 10, 11)
    for bad in ("tomorrow", "1999-01-01", 5, None):
        assert put(bad).status_code == 400, bad
    assert cse.post("/api/office/last-date", json={"date": ""}).status_code == 403
    assert put("").json["last_date"] is None


def test_the_uploaded_file_is_kept_as_it_came(app, cse, office, monkeypatch):
    raw = F.make_docx(filled())
    up = lambda url, body=raw, name="My plan (final).docx", **more: cse.post(url, data={"file": (io.BytesIO(body), name), **more}, content_type="multipart/form-data")
    key = up("/api/dept/open", programme="BT", course="CSE201").json["id"]
    kept = cse.get(f"/api/dept/tlep/{key}").json["files"]
    assert [f["name"] for f in kept] == ["My plan (final).docx"] and kept[0]["size"] == len(raw)
    for c, base in ((cse, f"/api/dept/tlep/{key}"), (office, f"/api/office/department/CSE/tlep/{key}")):
        r = c.get(f"{base}/file/{kept[0]['id']}")
        assert r.data == raw and "attachment" in r.headers["Content-Disposition"] and r.mimetype == "application/octet-stream"
    assert office.get(f"/api/office/department/CSE/tlep/{key}").json["files"] == kept
    other = enter(app, "com", "department", "COM")
    assert other.get(f"/api/dept/tlep/{key}/file/{kept[0]['id']}").status_code == 404
    assert app.test_client().get(f"/api/dept/tlep/{key}/file/{kept[0]['id']}").status_code == 401

    read = f"/api/dept/tlep/{key}/read"
    assert len(up(read).json["files"]) == 1                                    # the same file again
    wrong = F.make_docx(filled("CSE999"))
    assert len(up(read, wrong).json["files"]) == 1 and len(up(read, wrong, keep="1").json["files"]) == 2   # another course's: only when it is said to be right
    for i in range(3):
        last = up(read, F.make_docx(filled(title=f"Data {i}")), f"..\\x/{i}.docx").json
    assert [f["name"] for f in last["files"]] == ["2.docx", "1.docx", "0.docx"]

    monkeypatch.setenv("FILES_MAX_MB", "0")                                    # no room: the TLEP is still made, and it is said
    r = up("/api/dept/open", F.make_docx(filled("CSE801", "Project")), programme="BT", course="CSE801")
    assert r.status_code == 200 and "could not be kept" in " ".join(m["text"] for m in r.json["messages"])
    assert cse.get(f"/api/dept/tlep/{r.json['id']}").json["files"] == []
    assert office.get("/api/office/pending").json["files"]["files"] == 3
    assert cse.delete(f"/api/dept/tlep/{key}").status_code == 200
    assert sql(app, "SELECT COUNT(*) n FROM files")[0]["n"] == 0


def test_a_send_back_says_what_is_wrong_what_is_needed_and_ticks_off(app, cse, office):
    assert all(it["need"] and it["at"] in dict(F.SECTIONS) for it in V.POINTS)
    d = filled()
    d["course"]["real_world"] = ""
    r = cse.post("/api/dept/open", data={"programme": "BT", "course": "CSE201", "file": (io.BytesIO(F.make_docx(d)), "a.docx")}, content_type="multipart/form-data")
    key = r.json["id"]
    assert cse.get(f"/api/dept/tlep/{key}").json["fixes"] == []                 # nothing before it is sent back
    rev = cse.get(f"/api/dept/tlep/{key}").json["rev"]
    assert cse.post("/api/dept/contacts", json={"spoc": "s@example.edu", "hod": "h@example.edu"}).status_code == 200
    r = cse.post(f"/api/dept/tlep/{key}/submit", json={"rev": rev})
    assert r.status_code == 200, r.json
    url = f"/api/office/department/CSE/tlep/{key}"
    row = office.get(url).json
    answers = {str(p["item_no"]): {"status": "yes", "note": ""} for p in row["points"]}
    answers["24"] = {"status": "no", "note": "Nothing real here."}                # the computer can see this one
    answers["16"] = {"status": "partially", "note": "Too short."}                 # filled, but the Office does not like it
    answers["41"] = {"status": "no", "note": ""}                                  # only a person can say
    body = {"rev": row["row"]["rev"], "what": "return", "answers": answers, "spoc": "s@example.edu", "hod": "h@example.edu"}
    text = office.post(url + "/review", json=body).json["draft_letter"]
    assert "Too short." in text and text.count("Needed: ") == 3
    assert office.post(url + "/review", json={**body, "send": True, "text": text}).json["returned"]
    t = cse.get(f"/api/dept/tlep/{key}").json
    got = {f["no"]: f for f in t["fixes"]}
    assert {n: f["state"] for n, f in got.items()} == {24: "open", 16: "eye", 41: "eye"} and not t["letter_edited"]
    assert got[24]["at"] == "course" and got[24]["need"] and got[16]["wrong"] == "Too short."
    data = t["row"]["data"]
    data["course"]["real_world"] = "A survey of a real shop."
    r = cse.post(f"/api/dept/tlep/{key}/save", json={"data": data, "rev": t["rev"]}).json
    assert {f["no"]: f["state"] for f in r["fixes"]} == {24: "done", 16: "eye", 41: "eye"}


def test_dual_role_cookies_and_per_tab_tokens(app):
    """Option 1: Office and Department cookies coexist in one browser without overwriting each other.
    Option 2: Per-tab Bearer tokens keep two different departments + Office isolated simultaneously."""
    from tlep import auth
    with app.app_context():
        pw_o = auth.set_login("office", "office", None, "Office")
        pw_c = auth.set_login("cse", "department", "CSE", "CSE Dept")
        pw_m = auth.set_login("com", "department", "COM", "Commerce Dept")
    with app.app_context():
        from tlep.db import run
        run("UPDATE users SET must_change=0")
    c = app.test_client()
    r_o = c.post("/api/login", json={"username": "office", "password": pw_o})
    r_c = c.post("/api/login", json={"username": "cse", "password": pw_c})
    assert r_o.status_code == 200 and r_c.status_code == 200
    tok_o, tok_c = r_o.json["token"], r_c.json["token"]
    # Option 1: both role cookies live side by side in the same client
    assert c.get("/api/office/home").status_code == 200
    assert c.get("/api/dept/home").status_code == 200
    assert c.get("/api/me", headers={"X-Portal-Area": "office"}).json["user"]["role"] == "office"
    assert c.get("/api/me", headers={"X-Portal-Area": "department"}).json["user"]["role"] == "department"
    # Option 2: signing in as a second department overwrites the dept cookie, while the first tab's Bearer token stays pinned
    r_m = c.post("/api/login", json={"username": "com", "password": pw_m})
    assert r_m.status_code == 200
    tok_m = r_m.json["token"]
    assert c.get("/api/dept/home", headers={"Authorization": f"Bearer {tok_c}"}).json["dept"]["code"] == "CSE"
    assert c.get("/api/dept/home", headers={"Authorization": f"Bearer {tok_m}"}).json["dept"]["code"] == "COM"
    assert c.get("/api/office/home", headers={"Authorization": f"Bearer {tok_o}"}).status_code == 200
    # Signing out the CSE tab does not sign out Commerce or Office
    assert c.post("/api/logout", headers={"Authorization": f"Bearer {tok_c}", "X-Portal-Area": "department"}).status_code == 200
    assert c.get("/api/dept/home", headers={"Authorization": f"Bearer {tok_m}"}).json["dept"]["code"] == "COM"
    assert c.get("/api/office/home").status_code == 200
    # Invalid Bearer token fails cleanly with 401 (never falls back to another login's cookie)
    assert c.get("/api/dept/home", headers={"Authorization": "Bearer invalid"}).status_code == 401
