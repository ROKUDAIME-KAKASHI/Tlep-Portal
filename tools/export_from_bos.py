"""Take the structure from the Board of Studies portal: departments, programmes and course lists.

    <BoS folder>/venv/Scripts/python tools/export_from_bos.py <BoS folder> [its venv/local_data.json]

It only reads BoS, and writes tlep/data/structure.json here; the TLEP portal loads that file as it starts. With no data
file given it reads the database named in BoS's own .env. No logins, passwords or email addresses are taken.
"""
import json
import os
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
BOS = Path(sys.argv[1]).resolve()
sys.path[:0] = [str(BOS), str(HERE)]
os.chdir(BOS)

from app import create_app                                                            # noqa: E402
from app import db as database                                                        # noqa: E402

if len(sys.argv) > 2:                      # a computer without MongoDB: BoS's local data file
    import mongomock
    from bson import json_util
    client = mongomock.MongoClient(tz_aware=True)
    database.MongoClient = lambda *a, **k: client
    for name, rows in json_util.loads(Path(sys.argv[2]).read_text(encoding="utf-8")).items():
        if rows:
            client[os.getenv("MONGO_DB", "jain_bos_portal")][name].insert_many(rows)
    app = create_app()
else:
    # not create_app(): starting BoS can change its data, and this must only read
    from flask import Flask
    from pymongo import MongoClient
    app = Flask("export")
    app.config.from_object("config.Config")
    database._db = MongoClient(app.config["MONGO_URI"], tz_aware=True)[app.config["MONGO_DB"]]

from app import schema as S                                                           # noqa: E402
from app import workflow as W                                                         # noqa: E402

START = 2026                               # the 2026-27 even semester


def last_semester(p, dept):
    """8 for a B.Tech, 6 for the other UG, 4 or 2 for PG, 10 for a five-year LL.B."""
    level = p.get("degree_level") or ""
    if S.is_pg(level) or str(p.get("degree") or "").startswith("PG"):
        return p.get("batch_semesters") or W.programme_semesters(p) or 4
    if level == S.LAW_UG:
        return 10
    return 8 if S.is_fet(dept) or re.search(r"Bachelor of Technology|\bB\.?\s?Tech\b", p["programme_name"], re.I) else 6


def rows_of(rows, semester):
    out = {}
    for r in rows or []:
        if not isinstance(r, dict) or str(r.get("semester")).split(".")[0] != str(semester):
            continue
        info = S.course_info(r)
        ca, _, ue = str(info.get("ca_ese") or ":").partition(":")
        for code, title in W.course_options(r.get("course_code"), r.get("course_title")):
            code = re.sub(r"\s+", "", code).upper()
            if code and code not in out:
                out[code] = {"semester": semester, "code": code, "title": " ".join(str(title).split()),
                             "credits": str(info.get("credits", "")), "ltpe": info.get("ltpe", ""), "ca": ca, "ue": ue}
    return list(out.values())


def courses(sub, dept, p, last):
    """Each even semester's courses. BoS's batches are for a later year than these TLEPs, so they are matched by
    semester: the batch nearest to the one now in it that has the semester, else the current Curriculum."""
    parts = (sub.get("programmes") or {}).get(p["programme_code"]) or {}
    page = lambda key: (parts.get(key) or {}).get("data") or {}                       # noqa: E731
    kept, current, out = W.batches(dept=dept), page("prog_curriculum"), []
    for s in range(2, last + 1, 2):
        begins, found = START - (s // 2 - 1), []
        for b in sorted(kept["existing"], key=lambda b: abs(b["start"] - begins)):
            d = page(b["key"])
            found = rows_of((d.get("batch_courses") or []) + (d.get("courses") or []), s)
            if found:
                break
        out += found or rows_of((current.get("semester_structure") or []) + [r for r, _ in W.basket_courses(current, p, dept)], s)
    return out


with app.app_context():
    db = database.get_db()
    year = (db.settings.find_one({"_id": "app"}) or {}).get("academic_year") or app.config["ACADEMIC_YEAR"]
    out = []
    for d in db.departments.find({"active": {"$ne": False}, "test": {"$ne": True}}).sort("dept_code", 1):
        sub = db.submissions.find_one({"dept_code": d["dept_code"], "academic_year": year}) or {}
        programmes = []
        for p in W.programmes_of(sub, d):
            last = last_semester(p, d)
            programmes.append({"code": p["programme_code"], "name": " ".join(p["programme_name"].split()), "last_semester": last,
                               "courses": courses(sub, d, p, last)})
        out.append({"code": d["dept_code"], "name": d["dept_name"], "school": d.get("school") or "", "campus": d.get("campus") or "",
                    "credit_rule": not S.is_flow(d), "programmes": programmes})
(HERE / "tlep" / "data" / "structure.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(out), "departments,", sum(len(d["programmes"]) for d in out), "programmes,",
      sum(len(p["courses"]) for d in out for p in d["programmes"]), "courses")
