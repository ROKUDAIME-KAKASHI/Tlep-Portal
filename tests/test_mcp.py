"""The portal's MCP (tools/mcp_server.py), against a portal running for the test."""
import sys
import threading
from pathlib import Path

import pytest
from werkzeug.serving import make_server

from test_portal import app, cse, fast_hash, office, sql  # noqa: F401  the fixtures

sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))
import mcp_server as M  # noqa: E402

LOGIN = {w: (w, "a-long-password") for w in ("cse", "office")}
SAMPLE = str(Path(__file__).parents[1] / "samples" / "CeRSSE_MAPSIR_Mini_TLEP.docx")


@pytest.fixture
def portal(app, cse, office):                 # cse and office: their logins are made
    server = make_server("127.0.0.1", 0, app, threaded=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


def use(p, name, **given):
    r = M.answer(p, {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": given}})["result"]
    text = r["content"][0]["text"]
    return (False, text) if r.get("isError") else (True, M.json.loads(text))


def test_each_login_gets_only_its_own_tools(portal):
    d, o = M.Portal(portal, *LOGIN["cse"]), M.Portal(portal, *LOGIN["office"])
    names = lambda p: {t["name"] for t in M.answer(p, {"id": 1, "method": "tools/list"})["result"]["tools"]}  # noqa: E731
    assert "submit_tlep" in names(d) and "office_review" not in names(d)
    assert "office_review" in names(o) and "submit_tlep" not in names(o)
    assert use(d, "office_overview") == (False, "This needs the Office's login.")


def test_a_department_uploads_fills_and_submits(portal, tmp_path):
    p = M.Portal(portal, *LOGIN["cse"])
    ok, r = use(p, "list_programmes")
    assert ok
    programme = r["programmes"][0]
    ok, r = use(p, "open_tlep", programme=programme["code"], course_code="26TS201", course_title="Sample",
                semester=programme["semesters"][0]["semester"], file=SAMPLE)
    assert ok and r["state"] == "draft" and r["filled"]["cos"], r
    key = r["id"]
    ok, r = use(p, "fill_tlep", id=key, changes={"course": {"exam_fees": "None at all"}})
    assert ok and use(p, "get_tlep", id=key)[1]["data"]["course"]["exam_fees"] == "None at all"
    assert not use(p, "fill_tlep", id=key, changes={"nothing": []})[0]
    ok, r = use(p, "upload_into_tlep", id=key, file=SAMPLE, other_course=True)
    assert ok and use(p, "get_tlep", id=key)[1]["data"]["course"]["exam_fees"] == "None at all"          # what was filled is kept
    use(p, "set_contacts", spoc="spoc@example.edu", hod="hod@example.edu")
    ok, r = use(p, "submit_tlep", id=key)
    assert ok and r["state"] == "submitted", r
    assert len(use(p, "get_report", id=key)[1]["points"]) == 53
    assert use(p, "download_word", id=key, save_to=str(tmp_path / "a.docx"))[0]
    assert not use(p, "download_word", id=key, save_to=str(tmp_path / "a.docx"))[0]          # never over a file that is there
    assert not use(p, "remove_tlep", id=key)[0]
    o = M.Portal(portal, *LOGIN["office"])
    ok, r = use(o, "office_overview", state="submitted")
    assert ok and len(r["departments"]) == 1
    dept = r["departments"][0]["code"]
    assert use(o, "office_review", department=dept, id=key, decision="save", answers={"32": {"status": "yes"}})[0]
    assert not use(o, "office_review", department=dept, id=key, decision="approve")[0]


def test_only_tlep_files_and_known_arguments(portal, tmp_path):
    p = M.Portal(portal, *LOGIN["cse"])
    (tmp_path / "x.txt").write_text("x")
    assert "file" in use(p, "open_tlep", programme="X", file=str(tmp_path / "x.txt"))[1]
    assert use(p, "get_tlep", id="1")[1] == "id must be a number."
    assert not use(p, "get_tlep", id=1, more=1)[0] and not use(p, "no_such_tool")[0]


def test_a_wrong_password_is_tried_once(app, portal):  # noqa: F811
    p = M.Portal(portal, "cse", "not-the-password")
    M.answer(p, {"id": 1, "method": "tools/list"})
    assert all("not right" in use(p, "whoami")[1] for _ in range(10))
    assert sql(app, "SELECT COUNT(*) n FROM wrong WHERE key=?", "u:cse")[0]["n"] == 1


def test_the_password_is_not_sent_in_the_open_or_told():
    ok, said = use(M.Portal("http://portal.example.edu", "cse", "very-secret-1"), "whoami")
    assert not ok and "https" in said and "very-secret-1" not in said


def test_all_the_data_goes_to_one_file(portal, tmp_path):
    d, o = M.Portal(portal, *LOGIN["cse"]), M.Portal(portal, *LOGIN["office"])
    to = tmp_path / "all.json"
    ok, r = use(o, "export_all", save_to=str(to))
    assert ok and r["departments"] == 2, r
    kept = M.json.loads(to.read_text("utf-8"))
    assert {x["department"]["code"] for x in kept["departments"]} == {"CSE", "COM"} and "password" not in M.json.dumps(kept).lower()
    assert not use(o, "export_all", save_to=str(to))[0]                              # never over a file that is there
    assert use(d, "export_all", save_to=str(tmp_path / "mine.json"))[1]["departments"] == 1
    found = use(d, "find_programmes", text="B.Sc. in Chemistry")[1]["found"]
    assert use(d, "add_programmes", programmes={"items": found})[1]["added"] == 1
