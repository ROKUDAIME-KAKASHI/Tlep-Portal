"""The TLEP form: its boxes, what is not filled, reading an uploaded document into it, and the Word file.

Follows the University's "Teaching Learning Evaluation Plan" print (sample: 21JUGE1119), with the boxes the Office's
review template (53 points) asks for and the print has no place for. Pure functions: no
FastAPI, no database. The same rules serve the page, the check and the file, so a box is defined only here.
"""
import difflib
import html
import io
import re
import threading

COURSE = [  # key, label, needed
    ("programme", "Programme", True), ("course_code", "Course code", True), ("course_title", "Course title", True),
    ("credits", "Credits", True), ("ltpe", "L - T - P - E", True), ("contact_hours", "Contact hours", True),
    ("passing_marks", "Course passing marks (%)", True), ("ca_max", "CA marks: maximum", True),
    ("ca_min", "CA marks: minimum", False), ("ue_max", "UE marks: maximum", True), ("ue_pass", "UE marks: passing", True),
    ("question_paper_marks", "Marks for question paper", True), ("exam_fees", "Special examination fees", False),
    ("cohort", "Cohort", False), ("faculty_name", "Faculty name", True),
    ("email", "Faculty email ID", True), ("course_incharge", "Course in-charge", True),
    ("coordinator", "Faculty co-ordinator", True), ("notional_hours", "Total notional hours", True),
    ("description", "Course description", True), ("objective", "Course objective", True),
    ("prerequisites", "Pre-requisite(s)", False), ("real_world", "Real-world application assessment", True),
    ("ai_use", "Use of AI in the course", True),
]
LONG = ("objective", "description", "real_world", "ai_use")  # boxes of more than one line
LEVELS = ["Remembering", "Understanding", "Applying", "Analyzing", "Evaluating", "Creating"]
ROWS = {  # section: (row boxes, most rows)
    "pos": (("code", "text"), 40), "wks": (("code", "text"), 20), "los": (("code", "text"), 30),
    "dimensions": (("name",), 40), "activities": (("co", "pedagogy", "skill", "activity", "dimension", "lo"), 60), "cos": (("code", "text", "level"), 15),
    "modules": (("no", "title", "hours", "topics"), 20), "books": (("kind", "title"), 80),
    "sessions": (("module", "session", "topic", "references", "pedagogy", "co", "mode"), 250),
    "assessments": (("code", "name", "weight", "dimension", "when", "cos"), 25),
}
SECTIONS = [("course", "Course details"), ("pos", "Programme outcomes"),
            ("wks", "Knowledge and attitude profile (WK)"), ("los", "Year-wise learning outcomes"),
            ("cos", "Course outcomes"), ("mapping", "CO to PO mapping"), ("dimensions", "BoS approved dimensions"),
            ("activities", "Pedagogy, skill and dimension mapping"),
            ("modules", "Course contents"), ("books", "Books and references"),
            ("sessions", "Session plan"), ("assessments", "Assessment plan")]
SESSION_NEEDS = [("module", "module"), ("topic", "topic"), ("references", "references and readings"),
                 ("pedagogy", "pedagogy and activity"), ("co", "CO"), ("mode", "mode of delivery")]
ACTIVITY_NEEDS = [("co", "CO"), ("pedagogy", "pedagogy"), ("skill", "skill"), ("activity", "learning activity"),
                  ("dimension", "dimension"), ("lo", "learning outcome")]


def blank():
    d = {"course": {k: "" for k, _, _ in COURSE}}
    d.update({k: [] for k in ROWS})
    return d


# ---- small text helpers
def _s(v, limit=3000):
    if v is None or isinstance(v, (dict, list, bool)):
        return ""
    t = re.sub(r"[ \t\u00a0]+", " ", html.unescape(str(v)).replace("\r", ""))
    return re.sub(r"\s*\n\s*", "\n", t).strip()[:limit]


def _one(v, limit=3000):
    """One line; also empties the print's own markers for 'nothing here'."""
    t = re.sub(r"\s+", " ", _s(v, limit)).strip()
    return "" if t.upper() in ("NVL", "NULL", "-", "--", "\u2013", "\u2014", "NONE") else t


def _key(v):
    return re.sub(r"[^a-z0-9]+", "", _one(v).lower())


def number(v):
    """'10.00' -> '10', '10%' -> '10', anything without a number -> ''."""
    m = re.search(r"\d+(?:\.\d+)?", _one(v))
    return f"{float(m.group()):g}" if m else ""


def level(v):
    t = _one(v).lower()
    for name in LEVELS:
        if name.lower()[:5] in t:  # understand / understanding, analyse / analyze
            return name
    m = re.search(r"[1-6]", t)
    return LEVELS[int(m.group()) - 1] if m else ""


def co_codes(v):
    """'CO 1', '1, 2', '1-5', 'CO01,\\nCO02' -> ['CO01', ...]"""
    t, out = _one(v).upper(), []
    for a, b in re.findall(r"(?:CO?0?\s*-?\s*)?(\d{1,2})(?:\s*(?:-|TO|\u2013)\s*(?:CO)?\s*(\d{1,2}))?", t):
        for n in range(int(a), int(b or a) + 1):
            if 1 <= n <= 15 and f"CO{n:02d}" not in out:
                out.append(f"CO{n:02d}")
    return out


def po_code(v):
    """'PO1' -> 'PO01'; 'PSO 2', and 'PS02' as often typed -> 'PSO02'."""
    m = re.fullmatch(r"P(S?)[O0]?\s*-?\s*0*(\d{1,2})", _one(v).upper())
    return f"P{m.group(1)}O{int(m.group(2)):02d}" if m and int(m.group(2)) else ""


def num_code(prefix, v):
    """'WK 01' -> 'WK1', 'lo2' -> 'LO2'."""
    m = re.fullmatch(prefix + r"\s*-?\s*0*(\d{1,2})", _one(v), re.I)
    return f"{prefix}{int(m.group(1))}" if m and int(m.group(1)) else ""


def dimensions(v):
    """The dimensions written in one box: 'Knowledge, Skill' -> ['Knowledge', 'Skill']."""
    return [t for t in (_one(x) for x in re.split(r"[,;/\n]", _s(v))) if t]


# ---- what is kept
def clean(data):
    """Only the known boxes, as text, within limits."""
    data = data if isinstance(data, dict) else {}
    out = blank()
    src = data.get("course") if isinstance(data.get("course"), dict) else {}
    for k in out["course"]:
        out["course"][k] = _s(src.get(k)) if k in LONG else _one(src.get(k), 500)
    for sec, (keys, most) in ROWS.items():
        rows = data.get(sec) if isinstance(data.get(sec), list) else []
        for r in rows[:most]:
            if isinstance(r, dict):
                out[sec].append({k: _s(r.get(k)) for k in keys})
    for sec, code in (("pos", po_code), ("wks", lambda v: num_code("WK", v)), ("los", lambda v: num_code("LO", v)), ("cos", lambda v: (co_codes(v) or [""])[0])):
        seen, keep = set(), []
        for r in out[sec]:
            r["code"] = code(r["code"])
            if r["code"] and r["code"] not in seen:
                seen.add(r["code"])
                keep.append(r)
        out[sec] = keep
    pos, cos = [r["code"] for r in out["pos"]], [r["code"] for r in out["cos"]]
    raw = {(co_codes(r.get("code")) or [""])[0]: r for r in data.get("cos") or [] if isinstance(r, dict)}
    for r in out["cos"]:
        r["level"] = level(r["level"])
        given = raw.get(r["code"], {}).get("po")
        given = given if isinstance(given, dict) else {}
        r["po"] = {p: str(given[p]) for p in pos if str(given.get(p)) in ("1", "2", "3")}
    los = [r["code"] for r in out["los"]]
    for r in out["activities"]:
        r["lo"] = ", ".join(x for x in los if re.search(rf"\bLO\s*-?\s*0*{x[2:]}\b", r["lo"], re.I))
    for r in out["sessions"] + out["activities"]:
        r["co"] = ", ".join(c for c in co_codes(r["co"]) if c in cos)
    rows = [r for r in data.get("assessments") or [] if isinstance(r, dict)] if isinstance(data.get("assessments"), list) else []
    for r, given in zip(out["assessments"], rows):
        r["weight"] = number(r["weight"])
        marks = given.get("co") if isinstance(given.get("co"), dict) else {}
        r["co"] = {c: number(marks.get(c)) for c in cos if number(marks.get(c))}
        said = cos if re.search(r"\ball\b", r["cos"], re.I) else co_codes(r["cos"])
        r["cos"] = ", ".join(c for c in cos if c in said or r["co"].get(c, "0") != "0")  # the COs it measures; marks for each are optional
    return out


def averages(d):
    """Articulation: the average of the marked levels under each PO."""
    out = {}
    for p in d["pos"]:
        v = [int(c["po"][p["code"]]) for c in d["cos"] if c["po"].get(p["code"])]
        out[p["code"]] = f"{sum(v) / len(v):.2f}" if v else ""
    return out


# ---- what is not filled, and what does not add up
FINAL_EXAM = re.compile(r"\b(ESE|UE|SEE|ESA|SEA)\b|end[ -]*(sem|term)", re.I)


def is_assessment(row):
    return bool(re.match(r"(CA|UT|IA|Assessment)\b", row["mode"].strip(), re.I))


def gaps(d):
    """[{section, path, text}] in the order of the form. 'path' is the box on the page, or '' for a whole section."""
    out = []

    def add(section, path, text):
        out.append({"section": section, "path": path, "text": text})
    no_exam = number(d["course"]["ue_max"]) == "0"  # 100% continuous assessment: no question paper and no passing marks
    for k, label, needed in COURSE:
        if needed and not d["course"][k] and not (no_exam and k in ("ue_pass", "question_paper_marks")):
            add("course", f"course.{k}", f"{label} is not filled")
    if re.fullmatch(LTP, d["course"]["ltpe"]):
        add("course", "course.ltpe", "L - T - P - E: the E is not given (0 if there is none)")
    if not d["pos"]:
        add("pos", "", "No programme outcome is added")
    for i, r in enumerate(d["pos"]):
        if not r["text"]:
            add("pos", f"pos.{i}.text", f"{r['code']}: description is not filled")
    for i, r in enumerate(d["wks"]):  # WK itself is optional: not every programme has it
        if not r["text"]:
            add("wks", f"wks.{i}.text", f"{r['code']}: statement is not filled")
    if not d["los"]:
        add("los", "", "No learning outcome is added")
    for i, r in enumerate(d["los"]):
        if not r["text"]:
            add("los", f"los.{i}.text", f"{r['code']}: statement is not filled")
    if not d["cos"]:
        add("cos", "", "No course outcome is added")
    for i, r in enumerate(d["cos"]):
        if not r["text"]:
            add("cos", f"cos.{i}.text", f"{r['code']}: description is not filled")
        if not r["level"]:
            add("cos", f"cos.{i}.level", f"{r['code']}: Bloom's level is not chosen")
    if d["cos"] and d["pos"]:
        for r in d["cos"]:
            if not r["po"]:
                add("mapping", "", f"{r['code']} is not mapped to any programme outcome")
    else:
        add("mapping", "", "The mapping needs the programme outcomes and the course outcomes first")
    if not d["dimensions"]:
        add("dimensions", "", "No dimension is added")
    for i, r in enumerate(d["dimensions"]):
        if not r["name"]:
            add("dimensions", f"dimensions.{i}.name", f"Dimension {i + 1} is not filled")
    if not d["activities"]:
        add("activities", "", "No row is added")
    for i, r in enumerate(d["activities"]):
        for k, label in ACTIVITY_NEEDS:
            if not r[k]:
                add("activities", f"activities.{i}.{k}", f"Row {i + 1}: {label} is not filled")
    if d["activities"]:
        there = {c for r in d["activities"] for c in co_codes(r["co"])}
        for r in d["cos"]:
            if r["code"] not in there:
                add("activities", "", f"{r['code']} is not in any row")
    if not d["modules"]:
        add("modules", "", "No module is added")
    for i, r in enumerate(d["modules"]):
        for k, label in (("title", "title"), ("hours", "contact hours"), ("topics", "topics")):
            if not r[k]:
                add("modules", f"modules.{i}.{k}", f"Module {r['no']}: {label} is not filled")
    if not d["books"]:
        add("books", "", "No book or reference is added")
    for i, r in enumerate(d["books"]):
        if not r["title"]:
            add("books", f"books.{i}.title", f"Book {i + 1}: title is not filled")
    if not d["sessions"]:
        add("sessions", "", "No session is added")
    for i, r in enumerate(d["sessions"]):
        for k, label in SESSION_NEEDS:
            if not r[k] and not (is_assessment(r) and k in ("module", "references", "co")):
                add("sessions", f"sessions.{i}.{k}", f"Session {r['session'] or i + 1}: {label} is not filled")
    if d["sessions"]:
        taught = {c for r in d["sessions"] for c in co_codes(r["co"])}
        for r in d["cos"]:
            if r["code"] not in taught:
                add("sessions", "", f"{r['code']} is not covered in any session")
    if not d["assessments"]:
        add("assessments", "", "No assessment is added")
    for i, r in enumerate(d["assessments"]):
        if not r["name"]:
            add("assessments", f"assessments.{i}.name", f"{r['code'] or 'Assessment ' + str(i + 1)}: instrument is not filled")
        if not r["weight"]:
            add("assessments", f"assessments.{i}.weight", f"{r['code'] or 'Assessment ' + str(i + 1)}: weightage is not filled")
        for k, label in (("dimension", "dimension"), ("when", "date or week")):
            if not r[k]:
                add("assessments", f"assessments.{i}.{k}", f"{r['code'] or 'Assessment ' + str(i + 1)}: {label} is not filled")
        if d["cos"] and not r["cos"] and not r["co"]:
            add("assessments", f"assessments.{i}.cos", f"{r['code'] or 'Assessment ' + str(i + 1)}: COs assessed is not filled")
    return out


LTP = r"\d+(\.\d+)?(\s*[-:\u2013]\s*\d+(\.\d+)?){2}"  # the older format, without E
LTPE = r"\d+(\.\d+)?(\s*[-:\u2013]\s*\d+(\.\d+)?){3}"
NUMBERS = ("credits", "contact_hours", "passing_marks", "ca_max", "ca_min", "ue_max", "ue_pass", "question_paper_marks",
           "notional_hours")


def checks(d, credit_rule=True):
    """Filled, but not right: a box that is not a number or an email address, or numbers that do not agree:
    [{section, path, text}]. credit_rule=False: a department whose credits do not follow L-T-P-E (No UGC).
    The University's Word format says which COs an assessment measures, not the marks of each: those are checked only when given."""
    out = []
    c = d["course"]
    label = {k: v for k, v, _ in COURSE}

    def wrong(key, text):
        out.append({"section": "course", "path": f"course.{key}", "text": text})
    for k in NUMBERS:
        if c[k] and not re.fullmatch(r"\d+(\.\d+)?\s*%?", c[k]):
            wrong(k, f"{label[k]} must be a number")
    if c["credits"] and number(c["credits"]) == "0" and credit_rule:
        wrong("credits", "Credits cannot be 0")
    if c["email"] and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s.]+", c["email"]):
        wrong("email", "Faculty email ID is not an email address")
    if c["ltpe"] and not re.fullmatch(LTPE, c["ltpe"]) and not re.fullmatch(LTP, c["ltpe"]):
        wrong("ltpe", "L - T - P - E must be four numbers, for example 3-0-0-0")
    for low, high in (("ca_min", "ca_max"), ("ue_pass", "ue_max")):
        if "%" not in c[low] and number(c[low]) and number(c[high]) and float(number(c[low])) > float(number(c[high])):
            wrong(low, f"{label[low]} is more than the maximum")
    for i, r in enumerate(d["modules"]):
        if r["hours"] and not re.fullmatch(r"\d+(\.\d+)?\s*(h|hrs?|hours?)?\.?", r["hours"], re.I):
            out.append({"section": "modules", "path": f"modules.{i}.hours", "text": f"Module {r['no']}: contact hours must be a number"})
    n = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", c["ltpe"])]
    if credit_rule and len(n) == 4 and number(c["credits"]):
        worth = n[0] + n[1] + n[2] / 2 + n[3] / 3
        if abs(worth - float(number(c["credits"]))) > 0.5:         # as the Curriculum allows
            out.append({"section": "course", "path": "course.ltpe",
                        "text": f"L-T-P-E {c['ltpe']} comes to {worth:.4g} credits, but Credits says {c['credits']}"})
    # the end-semester examination has its own marks (UE), so it is not part of the CA total
    weights = [float(r["weight"]) for r in d["assessments"]
               if r["weight"] and not FINAL_EXAM.search(r["code"] + " " + r["name"])]
    if weights and number(c["ca_max"]) and abs(sum(weights) - float(number(c["ca_max"]))) > 0.01:
        out.append({"section": "assessments", "path": "",
                    "text": f"The weightages add up to {sum(weights):g}, but the CA maximum is {c['ca_max']}"})
    for i, r in enumerate(d["assessments"]):
        got = sum(float(v) for v in r["co"].values())
        if r["weight"] and r["co"] and abs(got - float(r["weight"])) > 0.01:
            out.append({"section": "assessments", "path": f"assessments.{i}.weight",
                        "text": f"{r['code'] or 'Assessment ' + str(i + 1)}: the CO marks add up to {got:g}, but the weightage is {r['weight']}"})
    listed = {_key(r["name"]) for r in d["dimensions"] if r["name"] and not re.search(r"\btarget\s*:", r["name"], re.I)}
    if listed:
        for sec, name in (("activities", "Row"), ("assessments", "Assessment")):
            for i, r in enumerate(d[sec]):
                other = [x for x in dimensions(r["dimension"]) if _key(x) not in listed
                         and not (len(_key(x)) > 9 and any(n.startswith(_key(x)) for n in listed))]  # "Critical Thinking" of "Critical Thinking & …"
                if other and _key(r["dimension"]) not in listed and r["dimension"] != "As in the dimension distribution":
                    out.append({"section": sec, "path": f"{sec}.{i}.dimension",
                                "text": f"{r.get('code') or f'{name} {i + 1}'}: {', '.join(other)} is not in the approved dimensions"})
    return out


def done(d):
    """How much is filled: {"percent": 62, "parts": [["course", 80], …]}, every part counted alike. WK is left out: it is optional."""
    lacks = {}
    for g in gaps(d):
        lacks[g["section"]] = lacks.get(g["section"], 0) + 1
    needs = {"pos": 1, "los": 1, "cos": 2, "mapping": 1, "dimensions": 1, "activities": 6, "modules": 3, "books": 1, "sessions": 6, "assessments": 5}
    parts = []
    for k, _ in SECTIONS:
        if k == "wks":
            continue
        n = sum(1 for x in COURSE if x[2]) if k == "course" else len(d["cos" if k == "mapping" else k]) * needs[k]
        if k == "mapping" and not d["pos"]:
            n = 0
        parts.append([k, max(0, round(100 * (n - lacks.get(k, 0)) / n)) if n else 0])
    return {"percent": round(sum(p for _, p in parts) / len(parts)), "parts": parts}


def has_content(d):
    return bool(d["cos"] or d["modules"] or d["sessions"] or d["assessments"])


def gap_note(found, more, limit=950):
    """One short note for the Office about what was sent unfilled."""
    parts = []
    for key, label in SECTIONS:
        mine = [g["text"] for g in found if g["section"] == key]
        if mine:
            parts.append(f"{label}: {mine[0] if len(mine) == 1 else str(len(mine)) + ' boxes'}")
    t = "Filled on the TLEP form. "
    t += ("Not filled: " + "; ".join(parts) + ". ") if parts else "All needed boxes are filled. "
    if more:
        t += "To check: " + "; ".join(g["text"] for g in more) + "."
    return t.strip()[:limit]


# ==== reading an uploaded document ====
MSG_KIND = "Please choose a Word (.docx), PDF or Excel (.xlsx) file."
MSG_BROKEN = "This file is damaged, or it has a password. Open it on your computer, save it again as .docx or PDF without a password, and upload that."
MSG_OLD_WORD = "This is an old Word file (.doc). Open it in Word, save it as .docx or PDF, and upload it again."
MSG_NO_TEXT = ("This file has no text that can be read. It may be a scan or a photo. "
               "Please upload the Word file, or a PDF saved from Word.")
MSG_BAD = "This file could not be opened. Please save it again and upload it once more."
PDF_PAGES = 80


class Unreadable(ValueError):
    pass


def _docx_blocks(contents):
    import docx
    from docx.table import Table
    from docx.oxml.ns import qn
    W = {k: qn(f"w:{k}") for k in ("t", "tab", "br", "cr", "p", "tbl", "sdt", "sdtContent", "txbxContent", "noBreakHyphen")}
    d = docx.Document(io.BytesIO(contents))

    def text(p):
        """What a paragraph shows: with fill-in controls and accepted insertions, without text boxes (read on their own)."""
        out = []

        def walk(el):
            for x in el.iterchildren():
                if x.tag == W["t"]:
                    out.append(x.text or "")
                elif x.tag == W["tab"]:
                    out.append("\t")
                elif x.tag in (W["br"], W["cr"]):
                    out.append("\n")
                elif x.tag == W["noBreakHyphen"]:
                    out.append("-")
                elif x.tag != W["txbxContent"] and not str(x.tag).endswith("}Fallback") and not str(x.tag).endswith("}pPr"):
                    walk(x)
        walk(p)
        return "".join(out)

    def inside(el):
        """Paragraphs and tables, also those inside a content control."""
        for x in el.iterchildren():
            if x.tag == W["sdt"]:
                for y in x.iterchildren(W["sdtContent"]):
                    yield from inside(y)
            elif x.tag in (W["p"], W["tbl"]):
                yield x

    def blocks(el, depth=0):
        for x in inside(el):
            if x.tag == W["p"]:
                t = _s(text(x))
                if t:
                    yield "p", t
                for box in x.iter(W["txbxContent"]):
                    if not any(str(a.tag).endswith("}Fallback") for a in box.iterancestors()):
                        yield from blocks(box, depth + 1)
                continue
            rows, nested, seen = [], [], set()
            for row in Table(x, d).rows:
                cells = []
                for c in row.cells:
                    cells.append(_s("\n".join(text(p) for p in inside(c._tc) if p.tag == W["p"])))
                    if c._tc not in seen:     # the cell itself, not its id(): Python gives a freed id to another cell
                        seen.add(c._tc)
                        nested += [(c._tc, y) for y in inside(c._tc) if y.tag == W["tbl"]]
                rows.append(cells)
            yield "t", rows
            for cell in dict.fromkeys(c for c, _ in nested) if depth < 3 else ():
                yield from (b for b in blocks(cell, depth + 1) if b[0] == "t")

    yield from blocks(d.element.body)


def _xlsx_blocks(contents):
    import openpyxl
    wb = openpyxl.load_workbook(io.BytesIO(contents), read_only=True, data_only=True)
    for ws in wb.worksheets[:40]:
        rows = []
        for row in ws.iter_rows(max_row=2000, max_col=40, values_only=True):
            row = [_s(c) for c in row]
            while row and not row[-1]:
                row.pop()
            if row:
                rows.append(row)
            elif rows:
                yield "t", rows
                rows = []
        if rows:
            yield "t", rows


_ONE_PDF = threading.Lock()  # PyMuPDF is not made for threads: two PDFs read at once get each other's text


def _pdf_blocks(contents, found):
    with _ONE_PDF:
        return list(_pdf_pages(contents, found))


def _tidy(rows):
    """A PDF table as it looks on paper: no spacer columns, and headings printed over two rows in one row."""
    wide = max(map(len, rows), default=0)
    if wide >= 9 and wide % 3 == 0 and all(sum(bool(c) for c in r[i:i + 3]) < 2 for r in rows for i in range(0, wide, 3)):
        rows = [[next((c for c in r[i:i + 3] if c), None) for i in range(0, wide, 3)] for r in rows]
    for _ in range(2):
        if len(rows) < 3 or rows[1][0] or sum(bool(c) for c in rows[0]) < 2:
            break
        top, low = rows[0], rows[1]
        if any(c and (len(c) > 40 or re.search(r"\d", c) and not re.fullmatch(r"(PO|PSO|CO)\s*", a or "", re.I)) for a, c in zip(top, low)):
            break                              # already the first row of the contents
        rows = [[" ".join(x for x in (a, c) if x) or None for a, c in zip(top, low)]] + rows[2:]
    return rows


_HEADS = re.compile(r"course\s*outcome|assessment\s*(tool|instrument|details|method|type|requirement)|weight|programme?\s*outcome", re.I)


def _goes_on(head, rows):
    """The first table of a page, when it starts with a numbered row under the headings of the last table above it."""
    if len(rows[0]) != len(head) or not _HEADS.search(" ".join(c or "" for c in head)) or _HEADS.search(" ".join(c or "" for c in rows[0][:2])):
        return False
    first = next((r[0] for r in rows if r[0]), "")
    return bool(re.fullmatch(r"\d{1,2}[.)]?|(CO|PO|PSO|CA|LO)\s*-?\s*\d{1,2}", first.strip(), re.I))


def _pdf_pages(contents, found):
    """Lines and tables of a PDF. Modules and the objective need the position or boldness, so they go straight to 'found'."""
    import pymupdf
    d = pymupdf.open(stream=contents, filetype="pdf")
    mods, in_contents, above = [], False, None
    for page in list(d)[:PDF_PAGES]:
        lines = []
        for b in page.get_text("dict")["blocks"]:
            for ln in b.get("lines", []):
                t = _one("".join(s["text"] for s in ln["spans"]))
                if t and abs(ln["dir"][0]) > 0.9:  # level text only: module names run up the side of the session plan
                    lines.append((t, any(s["flags"] & 16 for s in ln["spans"]), ln["bbox"]))
        for t, _, _ in lines:
            yield "p", t
        for t, bold, _ in lines:
            k = _key(t)
            if k == "coursecontents":
                in_contents = True
                continue
            if in_contents and k in ("textbooksandreferences", "sessionplan"):
                in_contents = False
                continue
            if not in_contents:
                continue
            if re.match(r"(Programme\s*:|Teaching\s+Learning|Course Contents)", t, re.I):
                continue
            if not bold:
                if mods:
                    mods[-1]["topics"] = (mods[-1]["topics"] + " " + t).strip()
                continue
            if not mods or mods[-1]["topics"]:
                mods.append({"no": "", "title": "", "hours": "", "topics": ""})
            whole = re.fullmatch(r"Module\s*0*(\d+)\s+(.*?)\s*Contact Hours\s*:\s*(.*)", t, re.I)  # all on one line
            if whole:
                mods[-1].update(no=whole.group(1), title=whole.group(2), hours=number(whole.group(3)))
                continue
            m, h = re.fullmatch(r"Module\s*0*(\d+)", t, re.I), re.fullmatch(r"Contact Hours\s*:\s*(.*)", t, re.I)
            if m:
                mods[-1]["no"] = m.group(1)
            elif h:
                mods[-1]["hours"] = number(h.group(1))
            else:
                mods[-1]["title"] = (mods[-1]["title"] + " " + t).strip()
        # Course Objective and Pre-requisite(s): the value is printed to the right of the label
        labels = [("objective", b) for t, _, b in lines if _key(t) == "courseobjective"]
        labels += [("prerequisites", b) for t, _, b in lines if _key(t) in ("prerequisites", "prerequisite")]
        if labels and labels[0][0] == "objective":
            right = max(b[2] for _, b in labels)
            for t, _, b in lines:
                if b[0] > right and b[0] < page.rect.width / 2 and labels[0][1][1] - 4 < b[1] < labels[-1][1][3] + 20:
                    k = min(labels, key=lambda lb: abs(lb[1][1] - b[1]))[0]
                    found["course"][k] = (found["course"][k] + " " + t).strip()
        for n, tab in enumerate(page.find_tables().tables):
            rows = _tidy([[None if c is None else _s(c) for c in row] for row in tab.extract()])
            if not rows:
                continue
            if n == 0 and above and _goes_on(above, rows):
                rows = [above] + rows          # the table of the page before goes on here, without its headings
            above = rows[0]
            yield "t", rows
    found["modules"] += [m for m in mods if m["no"]]


_LABELS = [  # what a label looks like once spaces and signs are gone
    ("course_code", r"(course|subject)code"), ("course_title", r"(course|subject)(title|name)|nameofthecourse"),
    ("credits", r"(total|course|no(of)?|numberof)?credits?(values?|points?)?"), ("ltpe", r"ltpe?(distribution|structure|ratio|pattern|ltpe)*|(distribution|structure)ltpe"),
    ("contact_hours", r"(total)?contacthours"), ("notional_hours", r"(total)?(no(of)?)?notional(learning)?hours(available)?"),
    ("email", r"(faculty(member)?)?e?mail(id|address)?"), ("coordinator", r"(faculty|course|programme?)?coordinator(name)?"),
    ("course_incharge", r"courseincharge(name)?|coursefacilitators?(name)?"), ("description", r"course(description|overview)|descriptionofthecourse"),
    ("real_world", r"realworldapplication(assessment)?"), ("ai_use", r"useofai(inthecourse)?|aiusage"), ("passing_marks", r"coursepassingmarks"),
    ("ca", r"ca(marks)?maxmin"), ("ue", r"uemarksmaxpassing"), ("question_paper_marks", r"marksforquestionpaper"),
    ("exam_fees", r"specialexaminationfees"), ("cohort", r"cohort"),
    ("faculty_name", r"(faculty|instructor)(s|member)?(name|incharge)|nameofthe(course)?(faculty|instructor)|courseinstructor"),
    ("prerequisites", r"prerequisites?(ifany)?"), ("objective", r"courseobjectives?"), ("programme", r"program(me)?(name)?"),
]


_NEXT = re.compile(r"\s+(?:(?:total\s+)?credits?(?:\s*units?)?|(?:total\s+)?contact\s*h(?:ou)?rs?|L\s*-?\s*T\s*-?\s*P(?:\s*-?\s*E)?|"
                   r"(?:CA|IA|CIA)\s*:\s*(?:UE|SEE|ESE)(?:\s*weightage)?|(?:total\s+)?notional\s*hours)\s*[:\u2013-]", re.I)


_SIGNED = re.compile(r"(hod|headofthedepartment|programmehead|signature|(module|course|programme?)*coordinator|(course|faculty)incharge|dean|director|name|date)*")


def _label(course, label, value):
    k, v = _key(label), re.sub(r"_{2,}", " ", _one(value)).strip(" :")
    if re.fullmatch(r"\[(dr|prof|mr|ms|mrs)\b[^\]]*\]", v, re.I):
        v = v[1:-1].strip()  # a real name left in the brackets of the format
    if re.fullmatch(r"\[[^\]]*\]", v) or any(re.fullmatch(p, _key(v)) for _, p in _LABELS) or _SIGNED.fullmatch(_key(v)):
        return  # "[to be filled]", or the next label: this box is empty
    if len(v) < 400:  # several facts on one line: this one ends where the next label begins
        v = _NEXT.split(v, maxsplit=1)[0].strip()
    if not v or len(k) > 40:
        return
    if re.fullmatch(r"(course|subject)(code(and)?(title|name)|(title|name)(and)?code)", k):  # both in one box
        m = re.search(r"\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,14}\b", v)
        course["course_code"] = course["course_code"] or (m.group() if m else "")
        course["course_title"] = course["course_title"] or _one(v.replace(m.group(), " ") if m else v).strip(" -/:,()\u2013")
        return
    for name, pattern in _LABELS:
        if re.fullmatch(pattern, k):
            if name in ("ca", "ue"):
                n = re.findall(r"\d+(?:\.\d+)?", v) + ["", ""]
                for part, x in zip(("ca_max", "ca_min") if name == "ca" else ("ue_max", "ue_pass"), n):
                    course[part] = course[part] or number(x)
                return
            if name in ("credits", "contact_hours", "notional_hours", "passing_marks", "question_paper_marks"):
                v = number(v)
            if name == "email":  # "Name <address>", or two of them
                v = next(iter(re.findall(r"[^\s<>\"',;()\[\]]+@[^\s<>\"',;()\[\]]+\.\w+", v)), v)
            if name == "course_code":
                m_ct = re.split(r"\b(?:course|subject)\s*(?:title|name)\s*[:.\-\u2013]?\s*", v, maxsplit=1, flags=re.I)
                if len(m_ct) == 2:
                    v = m_ct[0].strip(" -/:,()\u2013")
                    course["course_title"] = course["course_title"] or _one(m_ct[1]).strip(" -/:,()\u2013")
                m = re.search(r"\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,14}\b", v)
                if m:  # without the brackets around it, or a note after it
                    v = m.group()
            if name == "ltpe":
                n = re.findall(r"\d+(?:\.\d+)?", v)
                v = "-".join(n) if len(n) in (3, 4) else ""
            course[name] = course[name] or v
            return


def _col(head, *patterns):
    for p in patterns:
        for i, h in enumerate(head):
            if re.search(p, h):
                return i
    return None


def _cell(row, i):
    return "" if i is None or i >= len(row) or row[i] is None else row[i]


_BARE_CO = re.compile(r"(CO\s*-?\s*\d{0,2}|\d{1,2})[\s.:]*", re.I)


def _session_rows(rows, col, found, last, repeat_blank):
    module = last
    for r in rows:
        raw = r[col["module"]] if col["module"] is not None and col["module"] < len(r) else ""
        mode, topic = _one(_cell(r, col["mode"])), _one(_cell(r, col["topic"]))
        said = {_one(c) for c in r if _one(c)}
        head = next((c for c in said if _MODULE.match(c)), "") if len(said) <= 2 or (_MODULE.match(topic) and re.search(r"\d\s*h(ou)?rs?\b", topic, re.I)) else ""
        if head and not re.fullmatch(r"\d+", _one(_cell(r, col["session"]))):  # "Module 1: Title (9 hours)" across the table: a heading, not a session
            module = _MODULE.match(head).group(1) if col["module"] is None or re.search(r"\D", _one(raw)) or not raw else raw
            continue
        if raw is None or (raw == "" and repeat_blank and not re.match(r"CA\b", mode)):
            raw = module
        elif raw:
            module = raw
        ses = [x for x in re.sub(r"\s*[\u2013\u2014]\s*", "-", _s(_cell(r, col["session"]))).split("\n") if re.fullmatch(r"\d+(\s*([-&,]|to)\s*\d+)*", x.strip())]
        # a numbered session with its topic left empty is kept, to be shown as not filled
        if _key(topic) == "topic" or not (topic or (ses and _one(_cell(r, col["pedagogy"])))):
            continue
        found["sessions"].append({
            "module": _one(raw), "session": ses[-1].strip() if ses else "", "topic": topic,
            "references": _one(_cell(r, col["references"])), "pedagogy": _one(_cell(r, col["pedagogy"])).lstrip(". "),
            "co": ", ".join(co_codes(_cell(r, col["co"]))), "mode": mode})
    return module


def _table(rows, found, state, repeat_blank):
    rows = [r for r in rows if any(c for c in r)]
    if not rows:
        return
    # two tables read as one (a PDF where they stand close together): each has its own heading
    again = next((n for n, r in enumerate(rows) if n and re.fullmatch(r"s(r|l)?no", _key(r[0])) and sum(bool(c) for c in r) > 1), None)
    if again and re.fullmatch(r"s(r|l)?no", _key(rows[0][0])):
        _table(rows[:again], found, state, repeat_blank)
        _table(rows[again:], found, state, repeat_blank)
        return
    from . import layouts
    if layouts.table(rows, found, state):
        return
    for i, row in enumerate(rows[:4]):
        head = [_key(c) for c in row]
        body = rows[i + 1:]
        topic, ses = _col(head, r"^topics?", r"^(module)?contents?$", r"^details?ofthetopic", r"^(sub|session|focusarea|lecture)topic", r"^experiments?"), _col(head, r"^sess", r"^lecture(no|hour)?$", r"^(s(l|r)?(no)?|day|week|hour)s?$")
        if topic is not None and ses is not None and _col(head, r"pedagog", r"andragog", r"activit", r"^mode", r"^teaching") is not None:
            col = {"module": _col(head, r"^(module|unit|mod)"), "session": ses, "topic": topic,
                   "references": _col(head, r"^reading", r"^reference", r"^resources?$"),
                   "pedagogy": _col(head, r"^pedagog", r"andragog", r"activity", r"^teaching", r"pedagog"),
                   "co": _col(head, r"^cos?(mapping|no|mapped|covered|addressed)?$", r"^courseoutcome", r"^lo?co"), "mode": _col(head, r"^mode", r"^delivery")}
            state["cols"], state["width"] = col, len(row)
            state["module"] = _session_rows(body, col, found, "", repeat_blank)
            return
        cols = {k: _col(head, p) for k, p in (("co", r"^(cos?|courseoutcomes?)$"), ("pedagogy", r"^pedagogy"), ("skill", r"^skill"),
                                              ("activity", r"activit"), ("dimension", r"^dimension"), ("lo", r"^(los?|learningoutcomes?)$"))}
        if cols["pedagogy"] is not None and cols["dimension"] is not None and "weightage" not in head:
            for r in body:
                got = {k: _one(_cell(r, n)) for k, n in cols.items()}
                if any(got.values()):
                    found["activities"].append(got)
            return
        said = _col(head, r"^(statement|description)$")
        for sec, p in (("wks", r"^(wks?|knowledge(and)?attitudeprofile(wk)?)$"), ("los", r"^(los?|(yearwise)?learningoutcomes?)$")):
            n = _col(head, p)
            if n is not None and said is not None:
                for r in body:
                    c, t = num_code(sec[:2].upper(), _cell(r, n)), _one(_cell(r, said))
                    if c and t and all(x["code"] != c for x in found[sec]):
                        found[sec].append({"code": c, "text": t})
                return
        dim = _col(head, r"approveddimensions?")
        if dim is not None:
            found["dimensions"] += [{"name": _one(_cell(r, dim))} for r in body
                                    if _one(_cell(r, dim)) and not re.search(r"\b(target\s*:|primary dimension|secondary dimension)\b", _one(_cell(r, dim)), re.I)]
            return
        lv = _col(head, r"bloom", r"^btl?(levels?)?$", r"^(knowledge|cognitive|taxonomy)level$", r"^blm$", r"^ksalevel$", r"^level$")
        text = _col(head, r"^description$", r"statement", r"^(revised)?courseoutcomes?(cos?)?(details?|text)?$")
        if text is not None and all(_BARE_CO.fullmatch(_one(_cell(r, text))) for r in body if _one(_cell(r, text))):
            text = _col([h if n not in (text, lv) else "" for n, h in enumerate(head)], r"^(explanation|details?|description|outcomes?)$")  # that column has only the numbers
        if lv is not None and text is not None and lv != text:
            code = _col([h if n != text else "" for n, h in enumerate(head)], r"^cocode$", r"^courseoutcomes?(no|cos?)?$", r"^cos?(no|number)?$")
            for r in body:
                t = _one(_cell(r, text))
                n = co_codes(_cell(r, code)) or [f"CO{len(found['cos']) + 1:02d}"]
                if t and not _BARE_CO.fullmatch(t) and all(c["code"] != n[0] for c in found["cos"]):
                    found["cos"].append({"code": n[0], "text": t, "level": level(_cell(r, lv)), "po": {}})
            return
        weight = _col(head, r"^weight")
        marks = {n: co_codes(c)[0] for n, c in enumerate(row) if re.fullmatch(r"co?0?\d+", _key(c)) and co_codes(c)}
        if weight is not None and marks:
            name, about = _col(head, r"instrument", r"^assessmenttype", r"^assessment(details?|scheme|components?|tools?|requirements?)$"), _col(head, r"^briefdescription")
            code, said = _col(head, r"^continuousassessment$", r"^s(r|l)?no$"), _col(head, r"^cosassessed$")
            dim, when, before = _col(head, r"^dimension"), _col(head, r"^(when|date|week|schedule)"), list(found["assessments"])
            end = r"\btotals?\b"
            here = sum(float(number(_cell(r, weight)) or 0) for r in body if not re.search(end, " ".join(c or "" for c in r[:3]), re.I)
                       and not FINAL_EXAM.search(" ".join(c or "" for c in r[:3])))
            if any(FINAL_EXAM.search(f"{a['code']} {a['name']}") for a in before) and len(before) >= len(marks):
                here = min(here, sum(float(a["weight"] or 0) for a in before if not FINAL_EXAM.search(f"{a['code']} {a['name']}")))
            twice = here > 0 and here == sum(float(a["weight"] or 0) for a in before if not FINAL_EXAM.search(f"{a['code']} {a['name']}"))
            for r in body:
                nm = " - ".join(x for x in (_one(_cell(r, name)), _one(_cell(r, about), 400)) if x)
                nm = re.sub(r"^\d{1,2}\s*[.)]?\s+(?=[A-Za-z])", "", nm)
                w = number(_cell(r, weight)) or (number(_cell(r, weight + 1)) if weight + 1 < len(head) and not head[weight + 1] else "")
                c = re.sub(r"^CA\s*-?\s*(\d+)$", r"CA-\1", _one(_cell(r, code)))
                if before and twice or any(a["weight"] == w and (_key(a["name"]) == _key(nm) or (c.startswith("CA") and a["code"] == c)) for a in before):
                    continue  # the same table once more
                if nm and w and not re.match(r"(?:ca\s*)?(?:sub\s*-?\s*)?totals?\b|grand\s*totals?\b|.*[-\s]total$", nm, re.I):
                    c = re.sub(r"^CA\s*-?\s*(\d+)$", r"CA-\1", _one(_cell(r, code)))
                    found["assessments"].append({"code": c, "name": nm, "weight": w,
                                                 "dimension": _one(_cell(r, dim)), "when": _one(_cell(r, when)),
                                                 "co": {k: number(_cell(r, n)) for n, k in marks.items() if re.match(r"\s*\d", _cell(r, n))},
                                                 "cos": _one(_cell(r, said)) or ", ".join(
                                                     k for n, k in marks.items() if re.search(r"[^\s\-\u2013\u2014]", _cell(r, n)) and number(_cell(r, n)) != "0")})
            return
        pcols = {n: po_code(c) for n, c in enumerate(row) if po_code(c)}
        if len(pcols) >= 3 or (pcols and head[0] in ("co", "cocode")):
            for r in body:
                n = co_codes(_cell(r, 0)) if re.match(r"\s*C[O0]?\s*\d", _cell(r, 0), re.I) else []
                if n:
                    was = found["map"].setdefault(n[0], {})  # the first table is the mapping; a later one is its attainment
                    was.update({p: number(_cell(r, k)) for k, p in pcols.items() if p not in was and number(_cell(r, k)) in ("1", "2", "3")})
            return
        po, desc = _col(head, r"^program(me)?outcomes?$"), _col(head, r"^description$")
        if po is not None and desc is not None:
            for r in body:
                _po(found, _cell(r, po), _cell(r, desc))
            return
        kind, title = _col(head, r"flag$", r"^type"), _col(head, r"book.*titt?le$", r"^titleofthebook")
        if title is not None:
            for r in body:
                t = _one(_cell(r, title)).lstrip("\u2022 ")
                if t:
                    found["books"].append({"kind": _one(_cell(r, kind)) or "Reference", "title": t})
            return
    if len(rows[0]) >= 2:
        got = []
        for r in rows:
            cells = [_one(c) for n, c in enumerate(r) if c and (n == 0 or c != r[n - 1])]
            if len(cells) > 1 and re.fullmatch(r"CO\s*-?\s*0*\d{1,2}\s*[.:]?", cells[0], re.I) and len(cells[1]) > 15 and " " in cells[1]:
                got.append((co_codes(cells[0])[0], cells[1], level(cells[-1]) if len(cells) > 2 and len(cells[-1]) < 40 else ""))
        if len(got) >= 2 and (not found["cos"] or state.get("co_table")) and not re.search(r"pedagog|skill|activit", " ".join(_key(c) for c in rows[0])):
            for code, t, lv in got:
                if all(c["code"] != code for c in found["cos"]):
                    found["cos"].append({"code": code, "text": t, "level": lv, "po": {}})
            state["co_table"] = True
            return
    if state.get("cols") and len(rows[0]) == state["width"] and state["fresh"] \
            and not re.search(r"weightage|formative|instrument", " ".join(_key(c) for r in rows[:2] for c in r)):  # the session plan goes on, on the next page
        state["module"] = _session_rows(rows, state["cols"], found, state["module"], repeat_blank)
        return
    for r in rows:
        cells = [c for n, c in enumerate(r) if c and (n == 0 or c != r[n - 1]) and c != ":"]
        if len(cells) == 1:
            _lines(cells[0], found)
        for c in cells:
            label, _, value = c.partition(":")
            _label(found["course"], label, value)
        for a, b in zip(cells, cells[1:]):
            if ":" in b and any(re.fullmatch(p, _key(b.partition(":")[0])) for _, p in _LABELS):
                continue  # the next box is a label of its own, so this one is empty
            _label(found["course"], a, b)


def _po(found, code, text):
    c, t = po_code(code), _one(text)
    if c and t and all(p["code"] != c for p in found["pos"]):
        found["pos"].append({"code": c, "text": t})


_MODULE = re.compile(r"(?:Module|Unit)\s*[-:\u2013]?\s*0*(\d{1,2}|[IVX]{1,4})\b\s*[:.\-\u2013]*\s*(.*)$", re.I | re.S)


def _module(found, text):
    """'Module 1: 8 Hours' or 'Module 1 - Title (9 hours)' and, below it in the same box, the topics."""
    first, _, rest = text.partition("\n")
    m = _MODULE.match(first)
    if not m:
        return None
    from .layouts import ROMAN
    no = str(ROMAN.get(m.group(1).upper(), m.group(1)))
    if any(x["no"] == no for x in found["modules"]):
        return None
    title, h = m.group(2), (
        re.search(r"contact hours\s*:\s*(\d*)", m.group(2), re.I)
        or re.search(r"\(?\s*(\d+)\s*(hours?|hrs?)\.?\s*\)?", m.group(2), re.I)
        or re.search(r"\(\s*(\d{1,2})\s*\)\s*$", m.group(2)))  # "Module V - Title (9)"
    if h:
        title = title.replace(h.group(0), " ")
    row = {"no": no, "title": _one(title).strip(" -:\u2013"), "hours": h.group(1) if h else "", "topics": _one(rest)}
    found["modules"].append(row)
    return row


def _lines(text, found):
    """A box holding a list: programme outcomes, or a module."""
    if _MODULE.match(text):
        _module(found, text)
        return
    last = None
    for m in re.finditer(r"^[\s\u2022\u00b7\uf0b7.]*CO\s*-?\s*0*(\d{1,2})\s*[:.)\-\u2013\u2014]*[ \t]+(?=[^\W\d])(?!CO\s*-?\d|and\b|to\b)([^\n]{16,})", text, re.I | re.M):
        found["parts"]["co_lines"].setdefault(f"CO{int(m.group(1)):02d}", _one(m.group(2)))
    for ln in text.split("\n"):
        m = re.match(r"[.\s]*(PS?O\s*-?\s*\d{1,2})\s*[:.)\-\u2013]*\s+(.+)", ln, re.I)
        if m:
            _po(found, m.group(1), m.group(2))
            last = found["pos"][-1] if found["pos"] else None
        elif last and ln.strip():
            last["text"] = _one(last["text"] + " " + ln)


def _zip_kind(contents):
    """Word or Excel by what is inside: some files come with no ending in the name, or another one."""
    import zipfile
    if not contents.startswith(b"PK"):
        return ""
    try:
        names = zipfile.ZipFile(io.BytesIO(contents)).namelist()
    except zipfile.BadZipFile as e:
        raise Unreadable(MSG_BAD) from e
    return "docx" if "word/document.xml" in names else "xlsx" if "xl/workbook.xml" in names else ""


def read_document(contents, filename):
    """(form data, [labels of the sections nothing was found for]). Raises Unreadable with words for the person."""
    name = (filename or "").lower()
    if not contents:
        raise Unreadable("This file is empty (0 bytes). Please choose a saved copy and upload it again.")
    found = blank()
    found["map"] = {}
    from . import layouts
    found["parts"] = layouts.parts()
    inside = _zip_kind(contents)
    if contents.startswith(b"%PDF-"):
        blocks, is_pdf = _pdf_blocks(contents, found), True
    elif inside == "docx":
        blocks, is_pdf = _docx_blocks(contents), False
    elif inside == "xlsx":
        blocks, is_pdf = _xlsx_blocks(contents), False
    elif name.endswith(".doc"):
        raise Unreadable(MSG_OLD_WORD)
    elif name.endswith((".docx", ".pdf", ".xlsx", ".xlsm")):
        raise Unreadable(MSG_BROKEN)
    else:
        raise Unreadable(MSG_KIND)
    state, books, module, want, seen = {"fresh": False}, "", None, "", False
    terms = []                                # the semester, where the first pages say it
    try:
        for at, (kind, b) in enumerate(_split_lists(blocks)):
            seen = True
            if at < 40:
                terms += _SEMESTER.findall(" | ".join(_one(c) for r in b[:15] for c in r if c) if kind == "t" else _one(b))
            if kind == "t":
                layouts.facts("\n".join(" | ".join(dict.fromkeys(_one(c) for c in r if c)) for r in b), found["course"])
                if layouts.books(b, found, books) or layouts.modules(b, found):
                    module, want, state["fresh"] = None, "", False
                    continue
                books, module, want = "", None, ""
                _table(b, found, state, not is_pdf)
                state["fresh"] = True
                continue
            if not is_pdf:
                state["fresh"] = False
            t = _one(b)
            layouts.line(b, found, state)
            layouts.facts(t, found["course"])
            if want:
                found["course"][want] = found["course"][want] or t
                want = ""
                continue
            label, colon, value = t.partition(":")
            if colon and value.strip():
                _label(found["course"], label, value)
            if is_pdf:
                continue
            bare = re.sub(r"^[(]?(\d{1,2}|[IVX]{1,4}|[a-z])[.)]+\s*", "", t)
            head = _is_reading(bare)
            if state.get("part") in ("description", "objective"):
                books = ""
                if head or (_MODULE.match(t) and re.search(r"h(ou)?rs?\b", t, re.I)):
                    state["part"] = ""  # the objective ends where the contents begin
                else:
                    module = None
                    continue
            if head:
                books, module = ("Text Book" if re.match(r"(basic|text|prescribed|essential|main)", bare, re.I) else "Reference Book"), None
                continue
            web = re.fullmatch(r"(books?|web|online|e-?)\s*-?\s*(references?|resources?|links?)\s*:?", t, re.I)
            if books and re.match(r"please note\b", t, re.I):
                continue
            if books and not web and len(bare) < 60 and bare.endswith(":") and re.search(r"\b(readings?|references?|texts?|books?)\b", bare, re.I):
                books = "Web Reference" if re.match(r"web", bare, re.I) else "Reference Book"
                continue
            if books and not web and (layouts.heading(bare)[1] and len(bare) < 60 or _NOT_BOOK.match(bare) or (bare.endswith(":") and len(bare) < 60)):
                books = ""
                continue
            if books and found["books"] and t[0].islower() and not re.match(r"(https?:|www\.)", t):
                found["books"][-1]["title"] = _one(found["books"][-1]["title"] + " " + t)  # the line above goes on
                continue
            if web:
                books, module = ("Reference Book" if t.lower().startswith("book") else "Web Reference"), None
                continue
            if _MODULE.match(t):
                books, module = "", _module(found, b)
                continue
            if re.match(r"(session|assessment|course outcome|syllabus|program|mapping|co-)", t, re.I) and len(t) < 90:
                books, module = "", None
            elif books.startswith("Web") and not _WEB.search(t) and (books != "Web Reference" or not re.search(r"\s[-\u2013\u2014]\s|\((19|20)\d\d\)", t)):
                books = "Web"  # the list has ended; only an address still belongs to it
            elif books:
                m = re.match(r"([TRW])B?\s*-?\s*\d{1,2}\b[\s.:)-]*", t)
                found["books"].append({"kind": {"T": "Text Book", "R": "Reference Book"}.get(m.group(1), books) if m else "Web Reference" if books == "Web" else books,
                                       "title": t[m.end():] if m else re.sub(r"^(\d+\s*[.)]|[\u00b7\u2022\uf0b7\uf0a7\uf0d8\u25cf\u25aa])\s*", "", t)})
            elif module:
                module["topics"] = (module["topics"] + ", " + t).strip(", ")
            else:
                _lines(b, found)
    except Unreadable:
        raise
    except Exception as e:  # damaged or locked file: never a server error
        raise Unreadable(MSG_BAD) from e
    if not seen:
        raise Unreadable(MSG_NO_TEXT)

    layouts.finish(found)
    for c in found["cos"]:
        c["po"] = found["map"].get(c["code"], {})
    have = {p["code"] for p in found["pos"]}
    for p in sorted({p for m in found["map"].values() for p in m} - have):
        found["pos"].append({"code": p, "text": ""})  # used in the mapping, described nowhere
    found["pos"].sort(key=lambda p: (p["code"].startswith("PSO"), p["code"]))
    for r in found["sessions"]:
        said, r["module"] = r["module"], _module_no(r["module"], found["modules"])
        if not r["module"] and _key(said) not in _key(r["mode"]) and re.fullmatch(r"(assessment|practicals?|lab(oratory)?|tutorial|experiential( learning)?)", said, re.I):
            r["mode"] = " \u2013 ".join(x for x in (said, r["mode"]) if x)  # the kind of session, typed where the module goes
    n = [int(r["session"]) if r["session"].isdigit() else None for r in found["sessions"]]
    if None not in n and len(set(n)) == len(n):
        found["sessions"].sort(key=lambda r: int(r["session"]))
    out = clean({k: v for k, v in found.items() if k not in ("map", "parts")})
    if _semester(terms):
        out["semester"] = _semester(terms)
    empty = [label for key, label in SECTIONS
             if not (any(c["po"] for c in out["cos"]) if key == "mapping"
                     else any(out["course"].values()) if key == "course" else out[key])]
    if len(empty) == len(SECTIONS):
        raise Unreadable("No part of a TLEP was recognised in this file. Is it the right file?")
    return out, empty


_WEB = re.compile(r"\b(coursera|linkedin|nptel|swayam|udemy|edx)\b|https?://|www\.|\b[a-z0-9-]+\.(com|org|edu|in|net|gov|io)\b", re.I)


_READING = re.compile(r"((basic|prescribed|recommended|suggested|essential|further|supplementary|main|additional|core|other)\s+)?(text|reference|reading|book)s?\s*"
                      r"(books?|materials?|lists?|readings?|texts?|s)?(\s*(and|/|&)\s*(references?|text\s*books?|readings?))?(\s*\([^)]*\))?\s*[:.\-\u2013]*", re.I)
_NOT_BOOK = re.compile(r"(activity\s*\d|others? details|action plan|mapped mooc|consultation|discipline|pre-?reading|session plan|website references)\b", re.I)


_ORDER = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"]
_SEMESTER = re.compile(r"\bsem(?:ester)?\b([\s:|\u2013\u2014-]*)(?:sem\b\s*)?(\d{1,2}(?:st|nd|rd|th)?|[IVX]{1,4}|" + "|".join(_ORDER) + r")\b(?!\s*(?:LLO|courses?|week))"
                       r"|\b(\d{1,2}(?:st|nd|rd|th)|[IVX]{1,4}|" + "|".join(_ORDER) + r")\s+sem(?:ester)?\b", re.I)


def _semester(said):
    """The one semester the first pages name; 0 when there is none, or more than one."""
    from .layouts import ROMAN
    n = set()
    clear = [x for x in said if x[0].strip()]  # "Semester: III" says more than "in Semester 1" in a sentence
    for _, *pair in clear or said:
        w = "".join(pair)
        n.add(_ORDER.index(w.lower()) + 1 if w.lower() in _ORDER else ROMAN.get(w.upper()) or int(re.sub(r"\D", "", w) or 0))
    return n.pop() if len(n) == 1 and max(n) <= 10 else 0


def _is_reading(t):
    """'Basic Texts:', 'Reading List', 'Text Books (TB)': the heading of a list of books."""
    return len(t) < 60 and (_READING.fullmatch(t) or (len(t) < 45 and re.match(r"(text|reference)s?\s*(books?|s)?\b[^\d]{0,32}:?$", t, re.I)))


def _split_lists(blocks):
    """A heading of books with the books below it in the same paragraph is read line by line."""
    for kind, b in blocks:
        first, _, rest = b.partition("\n") if kind == "p" else ("", "", "")
        if rest and _is_reading(first):
            yield from (("p", x) for x in b.split("\n") if x.strip())
        else:
            yield kind, b


def _module_no(text, modules):
    """A module's number, from its number or from its (sometimes cut) title."""
    from .layouts import ROMAN
    m = re.fullmatch(r"(?:module|unit|mod|m)?\s*[-:.\u2013]?\s*0*(\d{1,2}|[IVX]{1,4})\s*[.:)]?", text, re.I) or \
        re.match(r"(?:module|unit)\s*[-:\u2013]?\s*0*(\d{1,2}|[IVX]{1,4})\b", text, re.I)
    if m and (m.group(1).isdigit() or m.group(1).upper() in ROMAN):
        return str(ROMAN.get(m.group(1).upper()) or int(m.group(1)))
    n = re.match(r"0*(\d{1,2})\s*\.", text)  # "2. Functions", as the Word file here prints it
    if n and any(m["no"] == n.group(1) for m in modules):
        return n.group(1)
    best = max(modules, key=lambda m: difflib.SequenceMatcher(None, _key(text), _key(m["title"])).ratio(), default=None)
    if text and best and difflib.SequenceMatcher(None, _key(text), _key(best["title"])).ratio() > 0.8:
        return best["no"]
    return ""


# ==== the Word file ====
def make_docx(d):
    """The filled form in the order and with the headings of the University's print."""
    import docx
    from docx.enum.section import WD_ORIENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Mm, Pt
    doc = docx.Document()
    st = doc.styles["Normal"]
    st.font.name, st.font.size = "Arial", Pt(9)
    sec = doc.sections[0]
    sec.orientation, sec.page_width, sec.page_height = WD_ORIENT.LANDSCAPE, Mm(297), Mm(210)
    sec.left_margin = sec.right_margin = Mm(15)
    sec.top_margin = sec.bottom_margin = Mm(14)
    c = d["course"]

    def para(text, size=9, bold=False, centre=False, before=0):
        p = doc.add_paragraph()
        r = p.add_run(text)
        r.bold, r.font.size = bold, Pt(size)
        p.paragraph_format.space_before, p.paragraph_format.space_after = Pt(before), Pt(4)
        if centre:
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        return p

    def heading(text):
        para(text, 11, True, before=12).paragraph_format.keep_with_next = True

    def table(head, rows, widths):
        t = doc.add_table(rows=1, cols=len(head))
        t.style, t.autofit = "Table Grid", False
        mark = OxmlElement("w:tblHeader")  # the headings again on every page
        mark.set(qn("w:val"), "true")
        t.rows[0]._tr.get_or_add_trPr().append(mark)
        for i, h in enumerate(head):
            t.rows[0].cells[i].paragraphs[0].add_run(h).bold = True
        for r in rows:
            cells = t.add_row().cells
            for i, v in enumerate(r):
                cells[i].text = v
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Mm(w)
    para(f"Programme : {c['programme']}", 12, True, True)
    para("Teaching Learning Evaluation Plan", 12, True, True)
    facts = [("Course Code", c["course_code"]), ("Course Title", c["course_title"]), ("Contact Hours", c["contact_hours"]),
             ("Credits", c["credits"]), ("L - T - P - E", c["ltpe"]),
             ("Course Passing Marks", c["passing_marks"] and c["passing_marks"].rstrip("% ") + " %"),
             ("CA (Max / Min)", f"{c['ca_max']} / {c['ca_min']}" if c["ca_max"] or c["ca_min"] else ""),
             ("UE Marks (Max/Passing)", f"{c['ue_max']} / {c['ue_pass']}" if c["ue_max"] or c["ue_pass"] else ""),
             ("COHORT", c["cohort"]), ("Marks For Question Paper", c["question_paper_marks"]),
             ("Special Examination Fees", c["exam_fees"]), ("Faculty Name", c["faculty_name"]),
             ("Faculty Email ID", c["email"]), ("Course In-charge", c["course_incharge"]),
             ("Faculty Co-ordinator", c["coordinator"]), ("Total Notional Hours", c["notional_hours"])]
    t = doc.add_table(rows=0, cols=3)
    for i in range(0, len(facts), 3):
        cells = t.add_row().cells
        for cell, (k, v) in zip(cells, facts[i:i + 3]):
            cell.paragraphs[0].add_run(f"{k} : {v}").bold = True
    para(f"Course Description : {c['description']}", before=8)
    para(f"Course Objective : {c['objective']}")
    para(f"Pre - requisite(s) : {c['prerequisites']}")
    heading("At the end of the programme student will be able to :")
    table(["Sr No", "Programme Outcome", "Description"],
          [[str(i + 1), p["code"], p["text"]] for i, p in enumerate(d["pos"])], [15, 32, 220])
    if d["wks"]:
        heading("Knowledge and Attitude Profile (WK)")
        table(["Sr No", "WK", "Statement"], [[str(i + 1), r["code"], r["text"]] for i, r in enumerate(d["wks"])], [15, 32, 220])
    heading("Year-wise Learning Outcomes")
    table(["Sr No", "LO", "Statement"], [[str(i + 1), r["code"], r["text"]] for i, r in enumerate(d["los"])], [15, 32, 220])
    heading("Course Outcome")
    table(["Sr. No.", "Course Outcome", "Description", "Blooms Taxonomy Level"],
          [[str(i + 1), o["code"], o["text"], o["level"]] for i, o in enumerate(d["cos"])], [15, 32, 175, 45])
    heading("Mapping COs To POs :")
    codes = [p["code"] for p in d["pos"]]
    if codes:
        avg = averages(d)
        table(["CO"] + codes, [[o["code"]] + [o["po"].get(p, "-") for p in codes] for o in d["cos"]]
              + [["Articulation"] + [avg[p] or "-" for p in codes]], [27] + [240 / len(codes)] * len(codes))
    heading("BoS Approved Dimensions")
    table(["Sr No", "Approved Dimension"], [[str(i + 1), r["name"]] for i, r in enumerate(d["dimensions"])], [15, 252])
    heading("Pedagogy, Skill, Learning Activity, Dimension and LO Mapping")
    table(["CO", "Pedagogy", "Skill", "Learning Activity", "Dimension", "LO"],
          [[r[k] for k in ("co", "pedagogy", "skill", "activity", "dimension", "lo")] for r in d["activities"]],
          [30, 55, 50, 62, 40, 30])
    heading("Course Contents :")
    names = {}
    for m in d["modules"]:
        names[m["no"]] = m["title"]
        para(f"Module {m['no'].zfill(2)}    {m['title']}    Contact Hours : {m['hours']}", 10, True, before=6)
        para(m["topics"])
    heading("Text Books And References")
    table(["Text, Reference & Reading Flag", "Text, Reference & Reading Book Title"],
          [[b["kind"], b["title"]] for b in d["books"]], [60, 207])
    heading("Session Plan :")
    table(["Module", "Session", "Topic", "References and Readings", "Pedagogy and Activity Planned", "CO", "Mode Of Delivery"],
          [[(s["module"] and f"{s['module']}. {names.get(s['module'], '')}".strip()), s["session"], s["topic"], s["references"],
            s["pedagogy"], s["co"], s["mode"]] for s in d["sessions"]], [40, 17, 55, 50, 55, 17, 33])
    heading("Assessment Plan")
    cos = [o["code"] for o in d["cos"]]
    table(["S.No.", "Assessment Instrument", "Weightage", "Dimension", "When", "COs Assessed"] + cos,
          [[a["code"], a["name"], a["weight"], a["dimension"], a["when"], a["cos"]] + [a["co"].get(k, "-") for k in cos] for a in d["assessments"]],
          [20, 60, 24, 36, 27, 30] + [70 / max(1, len(cos))] * len(cos))
    para(f"Real-world Application Assessment : {c['real_world']}", before=8)
    para(f"Use of AI in the Course : {c['ai_use']}")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
