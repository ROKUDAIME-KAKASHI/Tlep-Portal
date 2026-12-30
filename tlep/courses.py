"""The departments' programmes, their course lists, and how far each TLEP is."""
import io
import re

from . import STATES, TERM
from . import form as F
from . import review as V
from .db import db, dump, one, rows, run, transaction

HEADS = ["Department code", "Programme code", "Programme name", "Semester", "Course code", "Course title", "Credits", "L-T-P-E",
         "CA marks", "UE marks"]
LIST = """id, programme, programme_name, semester, course_code, course_title, rev, todo, updated_at, updated_by,
          sent_at, seen_at, sent_by, approved_at, approved_by, review, returned, done"""      # all but the form itself


def code(text):
    return re.sub(r"\s+", "", str(text or "")).upper()[:40]


def title(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:200]


def begins_in(semester):
    """The year in which the batch now in that semester began (1 and 2: this year)."""
    return TERM["start"] - ((semester + 1) // 2 - 1)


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
    for r in rows("SELECT id, data FROM tleps WHERE done=''"):          # from before this was kept
        run("UPDATE tleps SET done=? WHERE id=?", dump(F.done(F.clean(r["data"]))), r["id"])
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
    n["done"] = round(n["filled"] / n["all"]) if n["all"] else 0       # how much is filled, over all the courses
    return n


def count(items):
    """How many courses are in each state, and in all."""
    n, items = dict.fromkeys(STATES, 0), list(items)
    for r in items:
        n[r["state"]] += 1
    n["all"] = sum(n.values())
    n["filled"] = 0
    for r in items:
        n["filled"] += (r.get("done") or {}).get("percent", 0)
    return _percent(n)


def total(counts):
    out = dict.fromkeys((*STATES, "all", "filled"), 0)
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


# ---- programmes a department adds itself: a file or a list of names, whatever its form
_DEGREE = re.compile(r"\s*(bachelor|master|doctor|integrated|(post\s*-?\s*graduate|pg|advanced|under\s*-?\s*graduate)?\s*(diploma|certificate)|ph\.?\s*d|ll\.?\s*[bmd]\b|"
                     r"[bm]\.?\s*(tech|sc|com|des|voc|ed|arch|pharm|plan|lib|phil|p\.?\s*ed|p\.?\s*t|b\.?\s*a|c\.?\s*a|f\.?\s*a|s\.?\s*w|e|a)\b)", re.I)
_CODE = re.compile(r"(?=[^a-z]*[A-Z])[A-Z0-9-]{2,20}")


def _semesters(name):
    """The usual length of such a programme; the department can change it before it is added."""
    if re.search(r"integrated|(b\.?\s*a|bba|b\.?\s*com)\W*(ll\.?\s*b|bachelor of law)", name, re.I):
        return 10
    if re.search(r"diploma|certificate", name, re.I):
        return 2
    if re.match(r"\s*(master|m\.?\s*[a-z]|ll\.?\s*m)", name, re.I):
        return 4
    return 8 if re.search(r"technology|b\.?\s*tech|physiotherapy|b\.?\s*p\.?\s*t\b|design|b\.?\s*des", name, re.I) else 6


def _short(name, taken):
    """A code for a programme that has none: BSCHEM for B.Sc. in Chemistry."""
    head, _, subject = re.sub(r"\([^)]*\)", " ", name).partition(" in ")
    letters = "".join(w[0] for w in re.findall(r"[A-Za-z]+", head) if w.lower() not in ("of", "the", "and"))[:4]
    words = [w for w in re.findall(r"[A-Za-z]+", subject) if w.lower() not in ("of", "the", "and", "in")]
    tail = words[0][:4] if len(words) == 1 else "".join(w[:2] if i else w[:3] for i, w in enumerate(words[:3]))
    made = first = (letters + tail).upper()[:12] or "PROG"
    n = 2
    while len(made) < 2 or made in taken:
        made, n = f"{first}{n}", n + 1
    return made


def read_programmes(dept, text="", raw=b"", filename=""):
    """[{code, name, semesters, have}] found in the names typed, or in a Word, PDF or Excel file. Nothing is saved."""
    lines = []                                # (code, name)
    if raw:
        kind = F._zip_kind(raw)
        if raw.startswith(b"%PDF-"):
            blocks = F._pdf_blocks(raw, F.blank())
        elif kind in ("docx", "xlsx"):
            blocks = (F._docx_blocks if kind == "docx" else F._xlsx_blocks)(raw)
        else:
            raise F.Unreadable("Upload a Word (.docx), PDF or Excel (.xlsx) file, or paste the names.")
        for kind, b in blocks:
            for row in (b if kind == "t" else [[x] for x in b.split("\n")]):
                cells = [title(c) for c in row if c and c.strip()]
                name = next((c for c in cells if _DEGREE.match(re.sub(r"^\W*\d*[.)]?\s*", "", c)) and len(c) > 6), "")
                if name:
                    lines.append((next((c for c in cells if c != name and _CODE.fullmatch(c) and not c.isdigit() and not re.fullmatch(r"[IVX]+|UG|PG", c)), ""), name))
    for line in text.splitlines():
        cells = [title(c) for c in re.split(r"\t|\s[-\u2013|]\s|,(?=\s*[A-Z0-9-]{2,20}\s*$)", line) if c.strip()]
        first = re.match(r"\s*(?:\d+[.)]\s*)?([A-Z][A-Z0-9-]{1,19})\s*,\s*(\S.+)", line)
        if first:
            cells = [first.group(1), title(first.group(2))]
        found = next((c for c in cells if len(cells) > 1 and _CODE.fullmatch(c)), "")
        name = " - ".join(c for c in cells if c != found)
        if len(name) > 3:
            lines.append((found, name))
    mine = rows("SELECT code, name FROM programmes WHERE dept=?", dept)
    taken, names, out = {p["code"] for p in mine}, {F._key(p["name"]) for p in mine}, []
    for c, name in lines:
        name = title(re.sub(r"^(\W*\d{1,3}[.)]\s*|[^\w(]+)", "", name))
        if F._key(name) in {F._key(p["name"]) for p in out} or not F._key(name):
            continue
        c = code(c)
        have = F._key(name) in names or c in {p["code"] for p in mine}
        c = c if c and (have or c not in taken) else _short(name, taken)
        taken.add(c)
        out.append({"code": c, "name": name, "semesters": _semesters(name), "have": have})
    return out[:80]


def add_programmes(dept, items, who):
    """Add them all, or none. "" or what is wrong."""
    mine, good = rows("SELECT code, name FROM programmes WHERE dept=?", dept), []
    codes, names = {p["code"] for p in mine}, {F._key(p["name"]) for p in mine}
    for p in items if isinstance(items, list) else []:
        c, name = code(p.get("code") if isinstance(p, dict) else ""), title(p.get("name") if isinstance(p, dict) else "")
        if len(name) < 4:
            return "Write the full name of each programme."
        if not re.fullmatch(r"[A-Z0-9-]{2,20}", c):
            return f"{name}: the code needs 2 to 20 letters or numbers."
        if str(p.get("semesters")) not in ("2", "4", "6", "8", "10"):
            return f"{name}: choose how many semesters it has."
        if c in codes or F._key(name) in names:
            return f"{name} ({c}) is there already, or twice in the list."
        codes.add(c)
        names.add(F._key(name))
        good.append((dept, c, name, int(p["semesters"]), len(mine) + len(good), who))
    if not good:
        return "There is no programme to add."
    if len(good) > 80:
        return "Add up to 80 programmes at a time."
    with transaction():
        db().executemany("INSERT INTO programmes (dept, code, name, last_semester, place, added) VALUES (?,?,?,?,?,?)", good)
    return ""


def remove_programme(dept, which):
    """Only one the department added, while it has no TLEP and no course. "" or why not."""
    p = one("SELECT added FROM programmes WHERE dept=? AND code=?", dept, which)
    if not p or not p["added"]:
        return "Only a programme that the department added can be removed."
    if one("SELECT 1 x FROM tleps WHERE dept=? AND programme=?", dept, which) or one("SELECT 1 x FROM courses WHERE dept=? AND programme=?", dept, which):
        return "This programme has courses or TLEPs, so it cannot be removed."
    run("DELETE FROM programmes WHERE dept=? AND code=? AND added<>''", dept, which)
    return ""
