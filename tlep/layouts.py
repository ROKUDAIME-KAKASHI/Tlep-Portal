"""The table layouts found in the departments' real TLEPs of 2026-27, read into the form's boxes.

form.read_document gives every table here first. Most departments use the University's 2026 Word format: its assessment
part is spread over six small tables, which are kept in found["parts"] and put together at the end (finish).
The older layouts (Course File, KSA, the ERP print) differ mostly in the words of their headings.
"""
import re

from . import form as F

DIMENSIONS = {"CT": "Critical Thinking", "IP": "Innovation and Professional Development", "IN": "Innovation and Professional Development",
              "IPD": "Innovation and Professional Development", "RE": "Research Experience", "YD": "Youth Development",
              "RWE": "Real World Exposure", "RW": "Real World Exposure", "AC": "Adaptive Capability"}
ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}
_RUBRIC = r"criteri|excellent|performancedescriptor|needsimprovement|rubric"
_CODE = re.compile(r"\s*((?:CA|IA|CIA)\s*-?\s*\d+\s*(?:\(?[a-zA-Z]\)?(?![a-zA-Z]))?|SEE|ESE|ESA|UE)\b\s*[:.\-\u2013\u2014]*\s*(.*)", re.I | re.S)
_FINAL = re.compile(r"\b(SEE|ESE|ESA|UE)\b|end[ -]?(term|sem)|final exam|summative", re.I)
_TICK = re.compile(r"[^\s\-\u2013\u2014]")

# ---- headings between the tables
_HEADS = [  # section, what its heading looks like once spaces and signs are gone
    ("description", r"\d*(brief)?course(description|overview)"),
    ("objective", r"\d*course(learning)?objectives?(clos?)?|\d*learningobjectives?|\d*objectives?ofthecourse"),
    ("dimensions", r"(bos)?approveddimensions.*|availabledimensions|dimensionmappinglegend|bosapproveddimensions.*"),
    ("real_world", r"\d*realworld(application|exposure)s?(assessments?)?"),
    ("formative", r"\d*(formative|continuous)assessments?.{0,14}"), ("summative", r"\d*summativeassessments?.{0,18}"),
    ("ai", r"\d*ai(integration|usage|policy|use)(strategy|policy|levels)?|\d*useofai.*"),
    ("", r"\d*(program(me)?(specific)?outcomes?|psos?|pos?|knowledge(and)?attitudeprofile|yearwise(learning)?outcomes?|courseoutcomes?|"
         r"(co)?popsomapping|copo.*|mapping.*|pedagogy.*|session.*|coursecontents?|syllabus|assessment.*|overallassessment.*|dimensiondistribution.*|"
         r"component.*|coursefacilitator.*|(text|reference)books?.*|courseoutline|prerequisites?|ltpe.*|coursedelivery.*|rubrics?.*|"
         r"yearlevel.*|(primary|secondary)dimension.*|formatoptions.*|courseinformation|commonassessment.*|books.*|skill.*).*"),
]


def heading(text):
    """(section, True) when a line is the heading of one; ('', False) when it is ordinary text."""
    t = F._one(text)
    head, colon, after = t.partition(":")
    k = re.sub(r"^\d+", "", F._key(head if colon else t))
    if not k or len(k) > 60 or (len(after.split()) > 8 and len(head.split()) > 7):
        return "", False
    for name, p in _HEADS:
        if re.fullmatch(p, k):
            return name, True
    return "", False


def line(text, found, state):
    """One line of text outside the tables: the longer boxes of the form are written this way."""
    for a, b in re.findall(r"\b([A-Z]{2,4})\s*[=\u2013:]\s*((?:Critical|Innovation|Research|Youth|Real|Adaptive|Industry)[A-Za-z &]*)", text):
        dimension(found, b, a)
    name, is_head = heading(text)
    parts = found["parts"]
    if is_head:
        state["part"] = name
        after = F._one(text.partition(":")[2])
        if name in ("description", "objective") and after:
            parts[name].append(after)
        return
    name = state.get("part")
    if name in ("description", "objective") and len(" ".join(parts[name])) < 2800:
        parts[name].append(F._one(text))
    elif name == "real_world" and len(" ".join(parts["real_world"])) < 900:
        parts["real_world"].append(F._one(text))
    elif name == "ai" and re.search(r"\bAI\b", text):
        parts["ai_text"].append(F._one(text, 400))


def dimension(found, name, short=""):
    name = F._one(name).strip(" .,;*")
    if not name or re.search(r"\b(target\s*:|primary dimension|secondary dimension)\b", name, re.I):
        return
    if short and name:
        found["parts"]["short"][short.upper()] = name
    if all(F._key(name) != F._key(r["name"]) for r in found["dimensions"]):
        found["dimensions"].append({"name": name})


def names(text, found):
    """'CT (66%) + RWE (34%)' -> 'Critical Thinking, Real World Exposure'. Words that are not short forms stay as written."""
    t = re.sub(r"\(?\s*\d+(\.\d+)?\s*%\s*\)?", " ", F._one(text))
    t = re.sub(r"\(\s*(?:primary|secondary|supporting|major|minor|terminology)[^),;+&\n]*\)?", " ", t, flags=re.I)
    t = re.sub(r"\s*-\s*(?:primary|secondary|supporting|major|minor)\b[^,;+&\n]*", " ", t, flags=re.I)
    out = []
    for x in re.split(r"[,;/+&\n)]|\band\b(?=\s+[A-Z]{2,3}\b)", t):
        x = F._one(x).strip(" .:-\u2013()")
        x = found["parts"]["short"].get(x.upper()) or DIMENSIONS.get(x.upper()) or x
        if x and not re.fullmatch(r"(?i)(primary|secondary|supporting|major|minor)", x) and x not in out:
            out.append(x)
    return ", ".join(out)


def split_code(text):
    """'CA-1: Quiz' -> ('CA-1', 'Quiz'); 'Quiz' -> ('', 'Quiz')."""
    m = _CODE.match(F._one(text))
    if not m:
        return "", F._one(text)
    c = re.sub(r"^(CA|IA|CIA)-?(\d+)\(?([A-Z]?)\)?$", r"\1-\2\3", re.sub(r"\s+", "", m.group(1)).upper())
    return c, m.group(2).strip(" -:\u2013")


def _part(found, kind, code, **boxes):
    """One row of one of the assessment tables. The same component met again only fills what is still empty."""
    row = found["parts"][kind].setdefault(code, {})
    for k, v in boxes.items():
        if v and not row.get(k):
            row[k] = v


def _roman(v):
    v = F._one(v).upper().strip(" .:-\u2013")
    return str(ROMAN[v]) if v in ROMAN else str(int(v)) if re.fullmatch(r"\d{1,2}", v) else ""


_UNIT = re.compile(r"\s*(?:module|unit)\s*[-\u2013:]?\s*0*(\d{1,2}|[IVX]+)\b\s*[:.\-\u2013]*\s*(.*)", re.I | re.S)


def units(rows, found):
    """Course contents as boxes one below the other: 'UNIT - I | 8 Hours', then the topics."""
    if sum(bool(_UNIT.match(F._one(r[0]))) for r in rows if r) < 2 or found["modules"]:
        return False
    now = None
    for r in rows:
        cells = [F._s(c) for n, c in enumerate(r) if c and (n == 0 or c != r[n - 1])]
        if not cells:
            continue
        m = _UNIT.match(cells[0])
        if m and _roman(m.group(1)):
            first, _, rest = m.group(2).partition("\n")
            hours = next((x for x in [first, *cells[1:]] if re.search(r"\d\s*(\+\s*\d+\s*)?(h|hrs?|hours?)\b", x, re.I)), "")
            n = [int(x) for x in re.findall(r"\d+", hours.split("\n")[0])] if hours else []
            title = F._one(re.sub(r"\(?\s*[\d+ ]+\s*(h|hrs?|hours?)\.?\s*\)?", " ", first, flags=re.I)).strip(" -:\u2013()")
            extra = [c for c in cells[1:] if c != hours]
            now = {"no": _roman(m.group(1)), "title": title or (F._one(extra.pop(0), 200) if extra else ""),
                   "hours": str(sum(n)) if n else "", "topics": F._one(" ".join([rest, *extra]))}
            found["modules"].append(now)
        elif now and not re.match(r"(pedagogy|skills?|activit)", cells[0], re.I):
            text = F._one(" ".join(cells))
            if not now["title"]:
                now["title"], _, text = (x.strip() for x in text.partition(":")) if ":" in text[:150] else (text[:120], "", text)
            now["topics"] = (now["topics"] + " " + text).strip()
    return True


def table(rows, found, state):
    """True when the table is one of the layouts here, and its rows are read."""
    col, cell, one = F._col, F._cell, F._one
    if units(rows, found):
        return True
    for i, row in enumerate(rows[:3]):
        head, body = [F._key(c) for c in row], rows[i + 1:]
        if sum(bool(h) for h in head) < 2 or not body:
            continue
        joined = " ".join(head)
        if re.search(_RUBRIC, joined) and not re.search(r"weightage|bloom", joined):
            return True  # a rubric: nothing of the form is in it

        # the statements: PO, PSO, WK, learning outcomes
        said = col(head, r"statement", r"^(yearwise)?learningoutcomes?$", r"^descriptions?$", r"attheend")
        for sec, p in (("pso", r"^(psos?(no|code)?|programspecificoutcomes?)$"), ("po", r"^pos?(no|code)?$"), ("wks", r"^wks?(no|code)?$")):
            n = col(head, p)
            if n is not None and len([h for h in head if h]) <= 3 and len(body) >= 1 and not col(head, r"^cos?$"):
                at = said if said not in (None, n) else next((k for k in range(len(head)) if k > n), None)
                for k, r in enumerate(body):
                    raw, text = one(cell(r, n)), one(cell(r, at))
                    if sec == "wks":
                        c = F.num_code("WK", raw) or (f"WK{int(raw)}" if raw.isdigit() else "")
                        if c and text and all(x["code"] != c for x in found["wks"]):
                            found["wks"].append({"code": c, "text": text})
                    else:
                        c = raw if F.po_code(raw) else re.sub(r"\D", "", raw) and f"{sec.upper()}{re.sub(r'[^0-9]', '', raw)}"
                        F._po(found, c or "", text)
                return True
        lo, dim = col(head, r"^(y?los?(no|code)?|slno)$"), col(head, r"^dim(ension)?s?$")
        lo_text = col(head, r"^(yearwise|ylo|lo)?(learningoutcomes?)?statements?$", r"^(yearwise)?learningoutcomes?$")
        if dim is not None and lo_text is not None and lo_text != dim and not col(head, r"pedagog", r"^cos?$"):
            if lo is None:
                lo = next((n for n, h in enumerate(row) if n not in (dim, lo_text) and one(h) in ("#", "")), None)
            for r in body:
                text = one(cell(r, lo_text))
                m = re.search(r"\d+", one(cell(r, lo)))
                c = f"LO{int(m.group())}" if m else f"LO{len(found['los']) + 1}"
                if any(x["code"] == c for x in found["los"]):  # numbered again from 1 in each dimension
                    c = f"LO{len(found['los']) + 1}"
                if text and F._key(text) != head[lo_text]:
                    found["los"].append({"code": c, "text": text})
                if len(one(cell(r, dim))) > 1:
                    found["parts"]["lo_dims"].append(names(cell(r, dim), found))
            return True

        # pedagogy, skill and dimension mapping
        cols = {"co": col(head, r"^cos?(no|number|code)?$", r"^courseoutcomes?$"), "pedagogy": col(head, r"pedagog", r"andragog", r"teachinglearning"),
                "skill": col(head, r"^skill"), "activity": col(head, r"activit"), "dimension": col(head, r"^dimension"),
                "lo": col(head, r"^los?(mapping|no|addressed|covered|linked|mapped|ref|code|ids?|s)?$", r"learningoutcome", r"^[yu]los?")}
        if cols["pedagogy"] is not None and (cols["dimension"] is not None or cols["skill"] is not None) and cols["co"] is not None \
                and col(head, r"^topics?", r"^sessions?") is None:
            last = ""
            for r in body:
                got = {k: one(cell(r, n)) for k, n in cols.items()}
                if F._key(got["pedagogy"]) == head[cols["pedagogy"]] or not any(v for k, v in got.items() if k != "co"):
                    continue
                last = got["co"] = got["co"] or last
                got["dimension"] = names(got["dimension"], found)
                found["activities"].append(got)
            state["act"] = (cols, len(row))
            return True

        # the assessment part
        comp = col(head, r"^(assessment)?components?$", r"^assessment(tool|instrument|type)s?$", r"^(tool|instrument)s?$", r"assessmentinstrument", r"^assessments?$")
        marks = col(head, r"^weight", r"^(max(imum)?)?marks$")
        if comp is not None and col(head, r"^policylevel", r"^ai(policy|use|level)") is not None:
            n = col(head, r"^policylevel", r"^ai(policy|use|level)")
            found["parts"]["ai"] += [f"{one(cell(r, comp))}: {one(cell(r, n))}" for r in body if one(cell(r, n))]
            return True
        week = col(head, r"^(week|wk)s?(no)?$")
        cas = {n: split_code(c)[0] for n, c in enumerate(row) if split_code(c)[0]}
        if week == 0 and cas:
            for r in body:
                w = one(cell(r, 0))
                for n, c in cas.items():
                    if re.search(r"\d", w) and _TICK.search(one(cell(r, n))):
                        found["parts"]["weeks"].setdefault(c, []).append(re.sub(r"(?i)^(week|wk)\s*", "", w))
            found["parts"]["calendar"] = True
            return True
        if cas and len(cas) >= 2 and comp is None and marks is None and head[0] in ("co", "cos", "courseoutcome", "learningoutcome", "lo", "learningoutcomes"):
            return True  # which component measures which outcome: the form keeps the marks only
        if comp is not None and marks is not None:
            dist = {F._key(one(cell(r, comp))): F.number(cell(r, marks)) for r in body}
            if any(re.match(r"(formative|summative)", k) for k in dist) and len([h for h in head if h]) <= 3:
                for k, v in dist.items():
                    m = re.match(r"(formative|summative|realworld|portfolio)", k)
                    if m and v:
                        found["parts"]["split"].setdefault(m.group(1), v)
                return True
            if col(head, r"^primary") is not None:
                prim, sec_ = col(head, r"^primary(%|marks)?$"), col(head, r"^secondary$")
                for r in body:
                    c, name = split_code(cell(r, comp))
                    if (c or name) and not re.match(r"(?:ca\s*)?(?:sub\s*-?\s*)?total\b|grand\s*total\b", name, re.I) and F.number(cell(r, marks)):
                        _part(found, "dist", c or name, name=name, weight=F.number(cell(r, marks)),
                              share=" ".join(one(cell(r, n)) for n in range(len(head)) if n not in (comp, marks) and re.match(r"(primary|secondary)", head[n])))
                found["parts"]["spread"] = bool(found["parts"]["dist"])
                return True
            weeks, focus = col(head, r"^weeks?", r"^schedule", r"^when", r"^date"), col(head, r"^dimension")
            if weeks is not None or focus is not None:
                if any(re.fullmatch(r"co0?\d+", h) for h in head):
                    return False  # per-CO marks table: let form._table() capture CO marks too
                kind_ = col(head, r"^type", r"^assessmenttype")
                for r in body:
                    c, name = split_code(cell(r, comp))
                    if (c or name) and not re.match(r"(?:ca\s*)?(?:sub\s*-?\s*)?total\b|grand\s*total\b", name, re.I):
                        _part(found, "over", c or name, name=name or one(cell(r, kind_)), weight=F.number(cell(r, marks)),
                              when=one(cell(r, weeks)), dimension=names(cell(r, focus), found))
                return True
            where = state.get("part")
            text = col(head, r"^(assessmenttype|type|title)$")
            if col(head, r"question", r"^duration") is not None:
                where = "summative"
            if col(head, r"^cos?", r"cosassessed", r"^frequency", r"^formative") is None and where not in ("formative", "real_world", "summative"):
                continue
            weighs = [n for n in cas if n not in (comp, marks)]
            if any(re.fullmatch(r"co0?\d+", h) for h in head) and not weighs:
                return False  # marks CO by CO: the reader of the print knows it
            for r in body:
                c, name = split_code(cell(r, comp))
                name = one(cell(r, text)) if text not in (None, comp) and not name else name
                w = F.number(cell(r, marks))
                if not (c or name) or re.match(r"(?:ca\s*)?(?:sub\s*-?\s*)?total\b|grand\s*total\b", name, re.I) or not w:
                    continue
                kind = "last" if where == "summative" or _FINAL.search(f"{c} {name}") else "tools"
                _part(found, kind, c or name, name=name, weight=w, real="yes" if where == "real_world" else "")
                if where == "real_world":
                    found["parts"]["real_world"].append(f"{name or c} ({w}%)")
            return True
    # the mapping goes on in a second table without its heading
    if state.get("act") and len(rows[0]) == state["act"][1] and F.co_codes(rows[0][0]) and re.match(r"\s*CO", rows[0][0] or "", re.I) \
            and not any(F.po_code(c) for c in rows[0]) and max(len(c or "") for c in rows[0]) > 12:
        for r in rows:
            got = {k: F._one(F._cell(r, n)) for k, n in state["act"][0].items()}
            if got["pedagogy"]:
                got["dimension"] = names(got["dimension"], found)
                found["activities"].append(got)
        return True
    return False


def parts():
    return {"description": [], "objective": [], "real_world": [], "ai": [], "ai_text": [], "short": {}, "lo_dims": [], "weeks": {},
            "split": {}, "dist": {}, "over": {}, "tools": {}, "last": {}, "calendar": False, "spread": False}


def finish(found):
    """The six assessment tables become the form's one, and the longer boxes are filled."""
    p, c = found["parts"], found["course"]
    for k, sep in (("description", " "), ("objective", "\n")):
        c[k] = c[k] or sep.join(p[k])[:2900]
    c["real_world"] = c["real_world"] or "; ".join(dict.fromkeys(p["real_world"]))[:900]
    c["ai_use"] = c["ai_use"] or "; ".join(p["ai"])[:1500] or " ".join(p["ai_text"])[:600]
    if p["split"]:
        n = {k: float(v) for k, v in p["split"].items()}
        last = n.get("summative")
        if last is None:
            last = max(0.0, 100 - sum(n.values()))
        c["ue_max"], c["ca_max"] = c["ue_max"] or f"{last:g}", c["ca_max"] or f"{100 - last:g}"
    if not found["assessments"]:
        main = max((p["over"], p["dist"], p["tools"]), key=lambda t: sum(bool(re.match(r"C?I?A-", k)) for k in t) or len(t) / 100)
        for code, r in main.items():
            if _FINAL.search(f"{code} {r.get('name', '')}"):
                continue
            is_code = bool(_CODE.match(code))
            same = [t.get(code, {}) for t in (p["dist"], p["tools"], p["over"])]
            pick = lambda k: next((x[k] for x in same if x.get(k)), "") or r.get(k, "")  # noqa: E731
            share = [x for x in re.split(r"[^\d.]+", pick("share")) if x and float(x) > 0]
            found["assessments"].append({
                "code": code if is_code else "", "name": pick("name") or ("" if is_code else code), "weight": pick("weight"),
                "dimension": pick("dimension") or ("As in the dimension distribution" if share else ""),
                "when": pick("when") or (f"Week {', '.join(p['weeks'][code])}" if code in p["weeks"] else ""), "co": {}})
    for r in found["activities"]:
        lo = r.get("lo", "")
        if lo and not re.search(r"\bLO\s*-?\s*\d", lo, re.I):  # the outcome written out, or its number alone
            n = re.findall(r"\d+", lo) if re.fullmatch(r"[\d,;\s&]+", lo) else []
            key = F._key(lo)
            r["lo"] = ", ".join([f"LO{int(x)}" for x in n] or
                                [x["code"] for x in found["los"] if len(key) > 12 and (F._key(x["text"]) in key or key in F._key(x["text"]))])
            r["lo_text"] = lo
