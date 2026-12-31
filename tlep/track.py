"""How far the collection is: the courses each department expects this term, what has come in, what is still to come, and the last date."""
import io
import re
from datetime import date, datetime, timedelta, timezone

from . import STATES, TERM
from . import courses as C
from .db import now, one, rows, run, transaction

ILLEGAL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")      # Excel refuses these
MOST = 300                                     # courses of one programme in one semester: more is a slip of the finger
STATUS = {"none": "No programmes yet", "counts": "Course counts not given", "pending": "TLEPs to come", "done": "Complete"}
LAST_DATE = f"last date {TERM['year']}"


# ---- the last date
def last_date():
    """{date, text, days}: days left by the calendar in India, below 0 when it is over. None: not set."""
    kept = one("SELECT value FROM meta WHERE key=?", LAST_DATE)
    if not kept:
        return None
    d = date.fromisoformat(kept["value"])
    today = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()
    return {"date": kept["value"], "text": f"{d.day} {d:%B %Y}", "days": (d - today).days}


def set_last_date(text):
    """What is wrong, or ''. Empty: no last date."""
    if not text:
        run("DELETE FROM meta WHERE key=?", LAST_DATE)
        return ""
    try:
        d = date.fromisoformat(text)
    except (TypeError, ValueError):
        return "Choose a date."
    if not TERM["start"] <= d.year <= TERM["start"] + 2:
        return f"Choose a date in {TERM['start']} to {TERM['start'] + 2}."
    run("INSERT INTO meta VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value", LAST_DATE, d.isoformat())
    return ""


# ---- the counts
def of(all_of, dept=None):
    """{department: {lines, and their sums}} from C.by_programme(). Only the even semesters running this term are counted.
    How many courses: what the department says; else what the course list has; never fewer than there are TLEPs."""
    where, args = ("AND dept=?", (dept,)) if dept else ("", ())
    said = {(r["dept"], r["programme"], r["semester"]): r["n"] for r in rows(f"SELECT * FROM expected WHERE year=? {where}", TERM["year"], *args)}
    listed = {(r["dept"], r["programme"], r["semester"]): r["n"] for r in
              rows(f"SELECT dept, programme, semester, COUNT(*) n FROM courses WHERE 1=1 {where} GROUP BY dept, programme, semester", *args)}
    out = {}
    for d, programmes in all_of.items():
        lines = []
        for p in programmes:
            for s in p["sems"]:
                if s["semester"] % 2:
                    continue
                key = (d, p["code"], s["semester"])
                n = C.count(r for r in s["rows"] if r["state"] != "new")
                typed = said.get(key)
                count = typed if typed is not None else listed.get(key)
                sent = n["submitted"] + n["approved"]
                expected = None if count is None else max(count, n["all"])
                lines.append({"programme": p["code"], "name": p["name"], "semester": s["semester"], "said": typed, "listed": listed.get(key, 0),
                              "expected": expected, "opened": n["all"], "returned": n["returned"], "sent": sent, "approved": n["approved"],
                              "pending": None if expected is None else expected - sent})
        out[d] = summary(lines)
    return out


def summary(lines):
    t = {k: sum(x[k] or 0 for x in lines) for k in ("expected", "opened", "returned", "sent", "approved", "pending")}
    t.update(lines=lines, asked=len(lines), given=sum(x["expected"] is not None for x in lines))
    t["status"] = "none" if not lines else "counts" if t["given"] < t["asked"] else "pending" if t["pending"] else "done"
    return t


def save_expected(dept, items, who):
    """[{programme, semester, n}], n None: not known. What is wrong, or ''. All are saved, or none."""
    runs = {(p["code"], s["semester"]) for p in C.by_programme(dept).get(dept, []) for s in p["sems"] if s["semester"] % 2 == 0}
    if not isinstance(items, list) or not items:
        return "Type the number of courses first."
    for x in items:
        if not isinstance(x, dict) or not isinstance(x.get("programme"), str) or type(x.get("semester")) is not int \
                or (x["programme"], x["semester"]) not in runs:
            return "A programme has changed. Please reload the page."
        if x.get("n") is not None and (type(x["n"]) is not int or not 0 <= x["n"] <= MOST):
            return f"Type a whole number from 0 to {MOST} for {x['programme']}, semester {x['semester']}."
    with transaction():
        for x in items:
            if x.get("n") is None:
                run("DELETE FROM expected WHERE year=? AND dept=? AND programme=? AND semester=?", TERM["year"], dept, x["programme"], x["semester"])
            else:
                run("""INSERT INTO expected (year, dept, programme, semester, n, at, by) VALUES (?,?,?,?,?,?,?) ON CONFLICT (year, dept, programme, semester)
                       DO UPDATE SET n=excluded.n, at=excluded.at, by=excluded.by""", TERM["year"], dept, x["programme"], x["semester"], x["n"], now(), who)
    return ""


# ---- for the Office
def everyone():
    """(each department with its counts, their sums, the TLEPs of odd semesters, which are not counted)."""
    all_of = C.by_programme()
    t = of(all_of)
    table = [{"dept": d, **t.get(d["code"], summary([]))} for d in rows("SELECT code, name, faculty, school, campus, spoc, hod FROM departments ORDER BY name, campus")]
    total = {k: sum(r[k] for r in table) for k in ("expected", "opened", "sent", "approved", "returned", "pending")}
    total.update(departments=len(table), by={k: sum(r["status"] == k for r in table) for k in STATUS})      # by: departments, not TLEPs
    odd = sum(r["state"] != "new" for ps in all_of.values() for p in ps for s in p["sems"] if s["semester"] % 2 for r in s["rows"])
    return table, total, odd, all_of


def workbook():
    """The Excel for a meeting: every department, what is still to come, and every TLEP."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    table, total, _, all_of = everyone()
    wb = Workbook()

    def sheet(name, heads, lines, widths):
        ws = wb.create_sheet(name)
        for i, line in enumerate([heads, *lines], 1):
            for j, v in enumerate(line, 1):
                cell = ws.cell(i, j, ILLEGAL.sub("", v) if isinstance(v, str) else v)
                if isinstance(v, str):
                    cell.data_type = "s"       # a title that begins with = is not a formula
        for j, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(j)].width = w
            top = ws.cell(1, j)
            top.font, top.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="12408F")
            top.alignment = Alignment(wrap_text=True, vertical="center")
        ws.freeze_panes, ws.auto_filter.ref = "A2", f"A1:{get_column_letter(len(heads))}{len(lines) + 1}"
        return ws

    del wb["Sheet"]
    ws = sheet("Departments", ["Department", "Code", "Campus", "Faculty", "School", "Status", "Courses expected", "TLEPs opened", "Submitted", "Approved",
                               "Sent back", "Still to submit", "Semesters with no count", "SPOC email", "HoD email"],
               [[r["dept"]["name"], r["dept"]["code"], r["dept"]["campus"], r["dept"]["faculty"], r["dept"]["school"], STATUS[r["status"]], r["expected"],
                 r["opened"], r["sent"], r["approved"], r["returned"], r["pending"], r["asked"] - r["given"], r["dept"]["spoc"], r["dept"]["hod"]] for r in table],
               (46, 12, 22, 34, 34, 24, 11, 10, 11, 10, 10, 11, 14, 30, 30))
    end = len(table) + 2
    ws.cell(end, 1, "Total")
    for j in range(7, 14):
        ws.cell(end, j, f"=SUM({get_column_letter(j)}2:{get_column_letter(j)}{end - 1})")
    for j in range(1, 16):
        ws.cell(end, j).font = Font(bold=True)
    sheet("Still to come", ["Department", "Code", "Campus", "Programme", "Programme code", "Semester", "Courses expected", "Submitted", "Still to submit"],
          [[r["dept"]["name"], r["dept"]["code"], r["dept"]["campus"], x["name"], x["programme"], x["semester"],
            "Not given" if x["expected"] is None else x["expected"], x["sent"], "Not known" if x["pending"] is None else x["pending"]]
           for r in table for x in r["lines"] if x["pending"] != 0], (46, 12, 22, 60, 16, 10, 11, 11, 11))
    sheet("TLEPs", ["Department", "Code", "Campus", "Programme", "Semester", "Course code", "Course title", "Status", "Filled %", "Submitted on", "Approved on"],
          [[r["dept"]["name"], r["dept"]["code"], r["dept"]["campus"], p["name"], s["semester"], x["course_code"], x["course_title"], STATES[x["state"]],
            (x["done"] or {}).get("percent", 0), _day(x["sent_at"]), _day(x["approved_at"])]
           for r in table for p in all_of.get(r["dept"]["code"], []) for s in p["sems"] if s["semester"] % 2 == 0 for x in s["rows"] if x["state"] != "new"],
          (46, 12, 22, 60, 10, 18, 50, 18, 10, 14, 14))
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _day(at):
    return (datetime.fromisoformat(at) + timedelta(hours=5, minutes=30)).strftime("%d-%m-%Y") if at else ""
