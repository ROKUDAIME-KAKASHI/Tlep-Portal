"""The departments' programmes, their course lists, and how far each TLEP is."""
import io
import re

from . import STATES, TERM
from . import form as F
from . import review as V
from .db import db, one, rows, transaction

HEADS = ["Department code", "Programme code", "Programme name", "Semester", "Course code", "Course title", "Credits", "L-T-P-E",
         "CA marks", "UE marks"]
LIST = """id, programme, programme_name, semester, course_code, course_title, rev, todo, updated_at, updated_by,
          sent_at, seen_at, sent_by, approved_at, approved_by, review, returned"""      # all but the form itself


def code(text):
    return re.sub(r"\s+", "", str(text or "")).upper()[:40]


def title(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:200]


def begins_in(semester):
    """The year in which the batch now in that semester began."""
    return TERM["start"] - (semester // 2 - 1)


def running(last, started):
    """The even semesters running this term. A programme started in 2025 has nobody in semester 6 yet. When its first year is not
    known (0: it is not in the University's list), all are kept."""
    return [s for s in range(2, last + 1, 2) if begins_in(s) >= started]


def batch(semester, last):
    """The batch in that semester this term: semester 8 of a B.Tech is 2023–2027."""
    begins = begins_in(semester)
    return f"{begins}–{begins + last // 2}"


def state(row):
    return "approved" if row["approved_at"] else "submitted" if row["sent_at"] else "returned" if row["returned"] else "draft"


def score(row):
    """How the TLEP stands against the 53 points; None until it is first submitted."""
    answers = (row["review"] or {}).get("answers")
    return V.score(a["status"] for a in answers.values()) if answers else None


def unmet(items):
    """[(point no., point, in how many courses)]: the points most often not met."""
    n = {}
    for r in items:
        for no, a in ((r.get("review") or {}).get("answers") or {}).items():
            if a["status"] in ("no", "partially"):
                n[int(no)] = n.get(int(no), 0) + 1
    points = {it["item_no"]: it["component"] for it in V.POINTS}
    return [(no, points[no], k) for no, k in sorted(n.items(), key=lambda x: (-x[1], x[0]))[:8]]


def by_programme(dept=None):
    """{department: its programmes}, each with its even semesters and their courses: those of the course list, started or
    not, and any the department typed. All departments with one read of each table."""
    where, args = ("WHERE dept=?", (dept,)) if dept else ("", ())
    listed, have, out = {}, {}, {}
    for r in rows(f"SELECT * FROM courses {where} ORDER BY semester, code", *args):
        listed.setdefault((r["dept"], r["programme"]), []).append(r)
    for r in rows(f"SELECT dept, {LIST} FROM tleps WHERE year=? {'AND dept=?' if dept else ''} ORDER BY semester, course_code", TERM["year"], *args):
        have.setdefault((r["dept"], r["programme"]), {})[r["course_code"]] = {**r, "state": state(r), "score": score(r)}
    for p in rows(f"SELECT * FROM programmes {where} ORDER BY dept, place", *args):
        mine, last = have.get((p["dept"], p["code"]), {}), p["last_semester"]
        sems = {s: {"semester": s, "batch": batch(s, last), "rows": []}
                for s in sorted({*running(last, p["started"]), *(r["semester"] for r in mine.values())})}   # one with a TLEP is never hidden
        for c in listed.get((p["dept"], p["code"]), []):
            r = mine.pop(c["code"], None) or {"state": "new", "semester": c["semester"], "course_code": c["code"], "course_title": c["title"]}
            if r["semester"] in sems:
                sems[r["semester"]]["rows"].append(r)
        for r in mine.values():                  # typed by the department
            if r["semester"] in sems:
                sems[r["semester"]]["rows"].append(r)
        p["sems"] = list(sems.values())
        p["n"] = count(r for s in p["sems"] for r in s["rows"])
        out.setdefault(p["dept"], []).append(p)
    return out


def _percent(n):
    n["percent"] = round(100 * n["approved"] / n["all"]) if n["all"] else 0
    return n


def count(items):
    """How many courses are in each state, and in all."""
    n = dict.fromkeys(STATES, 0)
    for r in items:
        n[r["state"]] += 1
    n["all"] = sum(n.values())
    return _percent(n)


def total(counts):
    out = dict.fromkeys((*STATES, "all"), 0)
    for n in counts:
        for k in out:
            out[k] += n[k]
    return _percent(out)


# ---- the course lists, from the Office's Excel file
def template():
    """An empty course list to fill, with every department and programme on a second sheet."""
    from openpyxl import Workbook
    from openpyxl.styles import Font
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    ws, names = wb.active, wb.create_sheet("Codes")
    ws.title = "Courses"
    ws.append(HEADS)
    names.append(["Department code", "Department", "Programme code", "Programme", "Semesters"])
    for r in rows("""SELECT d.code d, d.name dn, p.code p, p.name pn, p.last_semester l, p.started y FROM departments d
                     LEFT JOIN programmes p ON p.dept=d.code ORDER BY d.code, p.place"""):
        names.append([r["d"], r["dn"], r["p"] or "", r["pn"] or "", ", ".join(map(str, running(r["l"] or 0, r["y"] or 0)))])
    for sheet, widths in ((ws, (17, 17, 40, 10, 16, 44, 9, 11, 11, 11)), (names, (17, 44, 17, 70, 14))):
        sheet.freeze_panes = "A2"
        for i, w in enumerate(widths, 1):
            sheet.column_dimensions[get_column_letter(i)].width = w
            sheet.cell(1, i).font = Font(bold=True)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def read_list(raw):
    """(the file's courses, the new programmes in it, what is wrong). Nothing is saved."""
    from openpyxl import load_workbook
    try:
        ws = load_workbook(io.BytesIO(raw), read_only=True, data_only=True).worksheets[0]
        lines = [[("" if v is None else str(v)).strip() for v in r] for r in ws.iter_rows(values_only=True)]
    except Exception:
        return [], {}, ["This is not an Excel file (.xlsx) that can be read."]
    key = lambda v: re.sub(r"[^a-z]", "", v.lower())  # noqa: E731
    top = next((i for i, r in enumerate(lines[:10]) if "coursecode" in map(key, r)), None)
    if top is None:
        return [], {}, ["The headings were not found. Please use the headings of the template."]
    at = {key(v): i for i, v in reversed(list(enumerate(lines[top]))) if v}
    lacks = [h for h in HEADS if key(h) not in at and h in ("Department code", "Programme code", "Semester", "Course code", "Course title")]
    if lacks:
        return [], {}, [f"These columns are missing: {', '.join(lacks)}."]
    known = {(p["dept"], p["code"]): (p["last_semester"], p["started"]) for p in rows("SELECT dept, code, last_semester, started FROM programmes")}
    depts = {d["code"] for d in rows("SELECT code FROM departments")}
    out, new, wrong, seen = [], {}, [], set()
    for no, line in enumerate(lines[top + 1:], top + 2):
        if not any(line):
            continue
        v = {h: (line[at[key(h)]] if key(h) in at and at[key(h)] < len(line) else "") for h in HEADS}
        d, p, c, t = code(v["Department code"]), code(v["Programme code"]), code(v["Course code"]), title(v["Course title"])
        sem = F.number(v["Semester"])
        bad = []
        if d not in depts:
            bad.append(f"department code “{d}” is not known" if d else "no department code")
        if not p or not c or not t:
            bad.append("programme code, course code and course title are all needed")
        if sem not in ("2", "4", "6", "8", "10"):
            bad.append(f"semester “{v['Semester']}” is not an even semester")
        elif d in depts and p and (d, p) not in known:
            if title(v["Programme name"]) or (d, p) in new:
                name, last = new.get((d, p), ("", 0))
                new[d, p] = (name or title(v["Programme name"]), max(last, int(sem)))
            else:
                bad.append(f"programme “{p}” is not in {d}; to add it, give its Programme name")
        elif (d, p) in known and int(sem) > known[d, p][0]:
            bad.append(f"{p} has semesters up to {known[d, p][0]} only")
        elif (d, p) in known and int(sem) not in running(*known[d, p]):
            bad.append(f"{p} started in {known[d, p][1]}, so it has no semester {sem} yet")
        for h in ("Credits", "CA marks", "UE marks"):
            if v[h] and not re.fullmatch(r"\d+(\.\d+)?", v[h]):
                bad.append(f"{h} must be a number")
        if v["L-T-P-E"] and not re.fullmatch(F.LTPE, v["L-T-P-E"]):
            bad.append("L-T-P-E must be four numbers, for example 3-0-0-0")
        if (d, p, c) in seen:
            bad.append(f"{c} is twice in the file for {p}")
        seen.add((d, p, c))
        if bad:
            wrong.append(f"Row {no}: {'; '.join(bad)}.")
        else:
            out.append((d, p, c, t, int(sem), F.number(v["Credits"]), v["L-T-P-E"], F.number(v["CA marks"]), F.number(v["UE marks"])))
    if not out and not wrong:
        wrong.append("There are no courses in the file.")
    return out, new, wrong


def save_list(courses, new, replace):
    """Add the courses, or put them in place of the present lists of the programmes in the file. TLEPs are never touched."""
    with transaction():
        for (d, p), (name, last) in new.items():
            place = one("SELECT COUNT(*) n FROM programmes WHERE dept=?", d)["n"]
            db().execute("INSERT INTO programmes (dept, code, name, last_semester, place) VALUES (?,?,?,?,?)", (d, p, name, last, place))
        if replace:
            for d, p in {(c[0], c[1]) for c in courses}:
                db().execute("DELETE FROM courses WHERE dept=? AND programme=?", (d, p))
        db().executemany("""INSERT INTO courses VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (dept, programme, code) DO UPDATE SET
                            title=excluded.title, semester=excluded.semester, credits=excluded.credits, ltpe=excluded.ltpe,
                            ca=excluded.ca, ue=excluded.ue""", courses)
