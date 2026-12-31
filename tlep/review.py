"""The University's TLEP review template (53 points) run on what a TLEP says, and the letter with the reasons.

Pure functions. A point is answered here only when the TLEP itself shows the answer. The others (approved lists,
judgement) are left empty with a hint, for the reviewer.
The points themselves are in data/checklist.json, the same as in the Office's workbook.
"""
import json
import re
from pathlib import Path

from . import form as tf

POINTS = json.loads((Path(__file__).parent / "data" / "checklist.json").read_text(encoding="utf-8"))["items"]
STATUSES = {"yes": "Yes", "partially": "Partly", "no": "No", "na": "N/A"}
MET = ("yes", "na")          # a TLEP is approved when every point is one of these

VERBS = set("""
define describe duplicate enumerate identify label list match memorize memorise name outline quote recall recite recognize
recognise record relate remember repeat reproduce retrieve select state tell locate
appreciate arrange classify clarify comprehend convert defend discuss distinguish explain express extend generalize generalise
illustrate indicate infer interpret paraphrase predict report restate review rewrite summarize summarise translate
understand exemplify
apply calculate carry change choose complete compute conduct construct demonstrate determine develop discover dramatize
employ examine execute experiment implement manipulate modify operate perform practice practise prepare produce schedule
show sketch solve use utilize utilise write
analyse analyze appraise attribute break categorize categorise compare contrast correlate criticize criticise debate
deconstruct detect diagram differentiate dissect inspect investigate organize organise question separate test
argue assess check conclude critique decide estimate evaluate judge justify measure prioritize prioritise rank rate
recommend support validate value verify
articulate assemble build collaborate combine compile compose conceive create define deliver design devise engage
formulate generate integrate invent make manage originate plan propose reconstruct revise set simulate synthesize synthesise
""".split())
_LEAD = re.compile(r"^(?:CO\s*0*\d{1,2}\s*[:.\-\u2013]?\s*|(?:the\s+)?(?:students?|learners?)\s+(?:will|shall|should|would)\s+be\s+able\s+to\s+"
                   r"|(?:be\s+)?able\s+to\s+|to\s+)", re.I)
HOURS_A_CREDIT = 30  # notional hours, as in the Office's TLEP checker
_EXPERIENTIAL = re.compile(r"experien|field\s*(work|visit|trip)|industrial visit|internship", re.I)
_CLASS_ASSESSMENT = re.compile(r"\b(CA|CIA|IA|UT|quiz|internal\s+test|class\s+test|unit\s+test|mid[- ]?term|written\s+test|viva|assessment)\b", re.I)
_SUMMATIVE = tf.FINAL_EXAM


def _names(items, most=6):
    items = list(items)
    return ", ".join(items[:most]) + (f" and {len(items) - most} more" if len(items) > most else "")


def _part(good, total):
    return "yes" if good == total else "partially" if good else "no"


def review(d, facts, sure=True):
    """{item_no: (status or None, note, hint)}. facts: code, title, coordinator (what the portal knows).

    sure=False: d was read by the computer from the department's own document, so a section it could not find
    is left for the reviewer instead of being called missing.
    """
    out = {}
    c = d["course"]

    def put(n, status, note=""):
        out[n] = (status, note, "")

    def person(n, hint=""):
        out[n] = (None, "", hint)

    def missing(n, note):
        if sure:
            put(n, "no", note)
        else:
            person(n, f"Not found in the file by the computer. If it is not there: {note}")

    def box(n, key, label):
        put(n, "yes") if c[key] else missing(n, f"{label} is not filled.")

    def texts(n, rows, what):
        bad = [r["code"] for r in rows if not r["text"]]
        if not rows:
            missing(n, f"No {what} is given.")
        else:
            put(n, _part(len(rows) - len(bad), len(rows)), f"No statement for {_names(bad)}." if bad else "")

    pos, cos, sessions = d["pos"], d["cos"], d["sessions"]
    ca = [r for r in d["assessments"] if not _SUMMATIVE.search(r["code"] + " " + r["name"])]
    mapped = [r for r in cos if r["po"]]
    found = tf.gaps(d)
    wrong = tf.checks(d)

    # ---- completeness
    for n in (1, 3, 8):  # department, semester and year: the TLEP is filed under them
        put(n, "yes")
    box(2, "programme", "Programme")
    box(4, "faculty_name", "Faculty name")
    norm = lambda v: re.sub(r"[^a-z0-9]", "", (v or "").lower())  # noqa: E731
    if not c["course_code"] and not c["course_title"]:
        missing(5, "Course code and title are not filled.")
    elif not c["course_code"] or not c["course_title"]:
        put(5, "partially", f"Course {'title' if c['course_code'] else 'code'} is not filled.")
    elif norm(c["course_code"]) != norm(facts.get("code")):
        put(5, "partially", f"The TLEP says course code {c['course_code']}, but it was sent for {facts.get('code')}.")
    else:
        put(5, "yes")
    if facts.get("coordinator"):
        put(6, "yes")
    else:
        box(6, "coordinator", "Faculty co-ordinator")
    box(7, "credits", "Credits")
    box(9, "notional_hours", "Total notional hours")
    box(10, "ltpe", "L-T-P-E")
    if c["email"] and not re.search(r"\S+@\S+\.\S+", c["email"]):
        put(11, "partially", f"\u201c{c['email'][:60]}\u201d is not an email address.")
    else:
        box(11, "email", "Faculty email ID")
    texts(12, [r for r in pos if not r["code"].startswith("PSO")], "programme outcome")
    if d["wks"]:
        texts(13, d["wks"], "WK")
    else:
        person(13, "No WK is given. Choose N/A if the programme does not use WK.")
    texts(14, [r for r in pos if r["code"].startswith("PSO")], "programme specific outcome (PSO)")
    texts(15, d["los"], "learning outcome")
    box(16, "description", "Course description")
    box(17, "objective", "Course objective")
    texts(18, cos, "course outcome")
    if not mapped:
        missing(19, "The CO to PO mapping is not filled.")
    else:
        bad = [r["code"] for r in cos if not r["po"]]
        put(19, "partially" if bad else "yes", f"{_names(bad)} not mapped to any PO or PSO." if bad else "")
    for n, sec, name in ((20, "activities", "pedagogy, skill and dimension mapping"), (21, "sessions", "session plan")):
        if not d[sec]:
            missing(n, f"The {name} is not filled.")
            continue
        bad = [g["text"] for g in found if g["section"] == sec and g["path"]]
        put(n, "partially" if bad else "yes",
            f"{len(bad)} box{'es' if len(bad) > 1 else ''} not filled: {'; '.join(b.replace(' is not filled', '') for b in bad[:4])}"
            f"{' and more' if len(bad) > 4 else ''}." if bad else "")
    marks = [label for k, label in (("ca_max", "CA maximum marks"), ("ue_max", "UE maximum marks")) if not c[k]]
    if len(marks) == 2:
        missing(22, "CA and UE maximum marks are not filled.")
    else:
        put(22, "partially" if marks else "yes", f"{marks[0]} not filled." if marks else "")
    if not ca:
        missing(23, "No continuous assessment (CA) is given.")
    else:
        bad = [r["code"] or r["name"] or "one row" for r in ca if not r["name"] or not r["weight"]]
        put(23, "partially" if bad else "yes", f"Instrument or weightage not filled for {_names(bad)}." if bad else "")
    box(24, "real_world", "Real-world application assessment")
    ue = [label for k, label in (("ue_max", "UE maximum marks"), ("ue_pass", "UE passing marks"),
                                 ("question_paper_marks", "marks for question paper")) if not c[k]]
    if tf.number(c["ue_max"]) == "0":
        put(25, "na", "100% continuous assessment (UE maximum marks is 0).")
    elif len(ue) == 3:
        missing(25, "Nothing is given for the end-semester examination.")
    elif not sure and c["ue_max"] and ue:
        person(25, f"UE maximum marks ({c['ue_max']}) found; check {', '.join(ue)} in the file.")
    else:
        put(25, "partially" if ue else "yes", f"Not filled: {', '.join(ue)}." if ue else "")
    listed = [r["name"] for r in d["dimensions"] if r["name"]]
    put(26, "yes") if listed else missing(26, "The BoS approved dimensions are not listed.")
    rows = d["assessments"]
    for n, k, what in ((27, "dimension", "dimension"), (28, "when", "date or week")):
        bad = [r["code"] or r["name"] or "one row" for r in rows if not r[k]]
        if len(bad) == len(rows):
            missing(n, f"No assessment has its {what}.")
        else:
            put(n, "partially" if bad else "yes", f"No {what} for {_names(bad)}." if bad else "")
    names = [label for v, label in ((c["course_incharge"], "course in-charge"), (c["faculty_name"], "faculty"),
                                    (c["coordinator"] or facts.get("coordinator"), "faculty co-ordinator")) if not v]
    if len(names) == 3 or (names and not sure):
        missing(29, f"Not filled: {', '.join(names)}.")
    else:
        put(29, "partially" if names else "yes", f"Not filled: {', '.join(names)}." if names else "")

    # ---- consistency
    ltpe = [w for w in wrong if w["path"] == "course.ltpe"]
    if not c["ltpe"] or not c["credits"]:
        missing(30, "It cannot be checked: L-T-P-E or credits are not filled.")
    elif len(re.findall(r"\d+(?:\.\d+)?", c["ltpe"])) != 4:
        person(30, f"L-T-P-E is written as {c['ltpe']}.")
    else:
        put(30, "no" if ltpe else "yes", ltpe[0]["text"] + "." if ltpe else "")
    if not c["notional_hours"] or not c["credits"]:
        missing(31, "It cannot be checked: credits or notional hours are not filled.")
    else:
        hours, due = float(tf.number(c["notional_hours"]) or 0), HOURS_A_CREDIT * float(tf.number(c["credits"]) or 0)
        put(31, "yes" if hours == due else "no",
            "" if hours == due else f"{c['credits']} credits need {due:g} notional hours ({HOURS_A_CREDIT} for each credit), "
                                    f"but {hours:g} are given.")
    person(32, "Compare with the approved POs.")
    person(33, "Compare with the approved WK.")
    person(34, "Compare with the PSOs of the programme.")
    person(35, f"{len(d['los'])} learning outcomes for semester {facts.get('semester') or '?'}.")
    person(36, f"{len(cos)} COs for {c['credits'] or '?'} credits.")
    said = [r for r in cos if r["text"]]
    if not said:
        missing(37, "It cannot be checked: the COs are not filled.")
    else:
        bad = []
        for r in said:
            w = re.match(r"[A-Za-z]+", _LEAD.sub("", r["text"].lstrip(" .:-\u2013\"'")))
            if not w or w.group().lower() not in VERBS:
                bad.append(f"{r['code']} (\u201c{w.group() if w else r['text'][:12]}\u201d)")
        put(37, _part(len(said) - len(bad), len(said)),
            f"Does not start with a Bloom's verb: {_names(bad)}." if bad else "")
    person(38, "Levels: " + (_names([f"{r['code']} {r['level'] or 'not chosen'}" for r in cos], 12) or "none") + ".")
    if not mapped:
        for n in (39, 42):
            missing(n, "It cannot be checked: the CO to PO mapping is not filled.")
        person(40, "The CO to PO mapping is not filled.")
    else:
        bad = [r["code"] for r in cos if "3" not in r["po"].values()]
        put(39, _part(len(cos) - len(bad), len(cos)), f"No mapping at level 3 for {_names(bad)}." if bad else "")
        none = [r["code"] for r in cos if not r["po"]]
        # the workbook words this one the other way round; it is met when no CO is left unmapped
        put(40, _part(len(cos) - len(none), len(cos)), f"Not mapped to any PO: {_names(none)}." if none else "")
        high = [k for k, v in tf.averages(d).items() if v and float(v) >= 2]
        pct = 100 * len(high) / len(pos) if pos else 0
        put(42, "yes" if pct >= 40 else "no",
            "" if pct >= 40 else f"Only {pct:.0f}% of the POs and PSOs have an average of 2 or more; at least 40% is needed.")
    person(41)
    if not d["activities"] or not cos:
        missing(43, "It cannot be checked: the pedagogy, skill and dimension mapping or the COs are not filled.")
    else:
        there = {x for r in d["activities"] for x in tf.co_codes(r["co"])}
        bad = [r["code"] for r in cos if r["code"] not in there]
        put(43, _part(len(cos) - len(bad), len(cos)), f"{_names(bad)} not in the mapping." if bad else "")
    if not listed or not any(r["dimension"] for r in d["activities"]):
        missing(44, "It cannot be checked: the approved dimensions or the mapping are not filled.")
    else:
        bad = [w["text"] for w in wrong if w["path"].startswith("activities.") and w["path"].endswith(".dimension")]
        put(44, "partially" if bad else "yes", f"{'; '.join(bad[:4])}{' and more' if len(bad) > 4 else ''}." if bad else "")
    person(45)
    person(46, f"{len(sessions)} sessions for {c['credits'] or '?'} credits (L-T-P-E {c['ltpe'] or 'not filled'}).")
    if not sessions:
        for n in (47, 48):
            missing(n, "It cannot be checked: the session plan is not filled.")
    else:
        has_ca_ses = any(tf.is_assessment(r) or (not sure and _CLASS_ASSESSMENT.search(r["mode"] + " " + r["topic"])) for r in sessions)
        put(47, "yes") if has_ca_ses else put(47, "no", "No session is kept for an assessment in class.")
        n = re.findall(r"\d+(?:\.\d+)?", c["ltpe"])
        if any(_EXPERIENTIAL.search(r["mode"] + " " + r["pedagogy"]) for r in sessions):
            put(48, "yes")
        elif len(n) == 4 and float(n[3]) == 0:
            put(48, "na", "The course has no experiential hours (E is 0).")
        else:
            put(48, "no", "No session is marked as experiential learning.")
    sums = [w["text"] for w in wrong if w["section"] == "assessments" and not w["path"].endswith(".dimension")]
    if not ca or not c["ca_max"]:
        missing(49, "It cannot be checked: the CA marks or the assessments are not filled.")
    else:
        put(49, "no" if sums else "yes", "; ".join(sums[:3]) + "." if sums else "")
    modes = " ".join(tf._key(r["mode"] + r["topic"] + ("" if sure else r["pedagogy"])) for r in sessions)
    late = [r["code"] or r["name"] for r in ca if not r["when"]]
    lost = [r["code"] for r in ca if r["code"] and tf._key(r["code"]) not in modes]
    if not ca or len(late) == len(ca):
        missing(50, "It cannot be checked: the assessments have no date or week.")
    elif not sure and not late:
        put(50, "yes")
    else:
        why = ([f"No date or week for {_names(late)}"] if late else []) + ([f"No session in the plan names {_names(lost)}"] if (sure or late) and lost else [])
        put(50, "partially" if why else "yes", "; ".join(why) + "." if why else "")
    person(51)
    if sure:  # needed boxes that no point names: each is told under the nearest one, so that none goes unseen
        def also(n, note):
            was, said, _ = out[n]
            put(n, "no" if was == "no" else "partially", " ".join(x for x in (said, note) if x))
        if re.fullmatch(tf.LTP, c["ltpe"]):
            also(10, "The E of L-T-P-E is not given.")
        if not c["contact_hours"]:
            also(10, "Contact hours is not filled.")
        if not c["passing_marks"]:
            also(22, "Course passing marks (%) is not filled.")
        bad = [r["code"] for r in cos if not r["level"]]
        if bad:
            also(38, f"No Bloom's level is chosen for {_names(bad)}.")
        for sec, name in (("modules", "Course contents"), ("books", "Books and references")):
            bad = [g["text"] for g in found if g["section"] == sec]
            if bad:
                also(21, f"{name}: {'; '.join(bad[:3])}{' and more' if len(bad) > 3 else ''}.")
        bad = [r["code"] or r["name"] or "one row" for r in rows if not r["cos"] and not r["co"]]
        if bad and cos:
            also(51, f"COs assessed is not filled for {_names(bad)}.")
    box(52, "ai_use", "Use of AI in the course")
    skills = [r for r in d["activities"] if r["skill"]]
    put(53, "yes") if skills else missing(53, "No skill is given in the pedagogy, skill and dimension mapping.")
    return out


def checklist(row):
    """The 53 points of a TLEP with their answers. As they were saved for this submission; for one just submitted, what
    the TLEP itself shows, and for the other points what the reviewer said last time, if anything."""
    saved = row["review"] or {}
    answers = saved.get("answers") or {}
    fresh = bool(row["sent_at"]) and saved.get("rev") != row["rev"]
    found = review(tf.clean(row["data"]), {"code": row["course_code"], "semester": row["semester"]})
    out = []
    for it in POINTS:
        a, (status, note, hint) = answers.get(str(it["item_no"])) or {}, found.get(it["item_no"], (None, "", ""))
        if not fresh or not status:
            status, note = a.get("status") or "", a.get("note") or ""
        out.append({**it, "status": status, "note": note, "hint": hint})
    return out


def answers_of(points):
    return {str(p["item_no"]): {"status": p["status"], "note": p["note"]} for p in points}


def score(statuses):
    """How many points are met, not met and still for the Office to check."""
    n = {k: 0 for k in (*STATUSES, "")}
    for s in statuses:
        n[s] += 1
    met, bad, total = n["yes"] + n["na"], n["no"] + n["partially"], sum(n.values())
    return {**n, "met": met, "bad": bad, "left": n[""], "all": total, "percent": round(100 * met / total) if total else 0}


def by_eye(row, answers):
    """The points the Office marked not met though the computer finds them in order: only the Office can say they are corrected."""
    found = review(tf.clean(row["data"]), {"code": row["course_code"], "semester": row["semester"]})
    return [it["item_no"] for it in POINTS if (answers.get(str(it["item_no"])) or {}).get("status") in ("no", "partially")
            and found.get(it["item_no"], (None,))[0] in MET]


def fixes(row, found):
    """What a TLEP sent back still needs, point by point: what is wrong, what is needed, and where. `state`: "done" once the
    computer finds it in order in the form as it is now, "open", or "eye" when only the Office can tell."""
    if not row["returned"] or row["sent_at"]:
        return []
    answers, eye, out = (row["review"] or {}).get("answers") or {}, row["returned"].get("eye") or [], []
    for it in POINTS:
        a, now = answers.get(str(it["item_no"])) or {}, found.get(it["item_no"], (None, "", ""))
        if a.get("status") not in ("no", "partially"):
            continue
        state = "eye" if it["item_no"] in eye or not now[0] else "done" if now[0] in MET else "open"
        out.append({"no": it["item_no"], "name": it["component"], "at": it["at"], "need": it["need"], "state": state,
                    "wrong": (state == "open" and now[1]) or a.get("note") or ""})
    return out


def letter(row, answers, person=""):
    """The reasons in plain words, for the department; "" when no point is marked No or Partly."""
    parts = []
    for status, head in (("no", "Not done"), ("partially", "Partly done")):
        lines = []
        for it in POINTS:
            a = answers.get(str(it["item_no"])) or {}
            if a.get("status") == status:
                note = (a.get("note") or "").strip()
                lines.append(f"{it['item_no']}. {it['component']}" + (f": {note}" if note else "") + f"\n   Needed: {it['need']}")
        if lines:
            parts.append(head + ":\n" + "\n".join(lines))
    if not parts:
        return ""
    return (f"The TLEP of {row['course_code']} {row['course_title']} ({row['programme']}, semester {row['semester']}) "
            "was checked with the University's TLEP checklist. It is sent back for these reasons.\n\n" + "\n\n".join(parts)
            + "\n\nPlease correct these in the TLEP portal and submit it again."
            + (f"\n\n{person}" if person else ""))
