"""Put a folder of TLEP files into the portal as drafts, each under its department, programme and semester.

    venv\\Scripts\\python tools\\load_tleps.py "C:\\folder"            only says what it would do
    venv\\Scripts\\python tools\\load_tleps.py "C:\\folder" --save     puts them in
    venv\\Scripts\\python tools\\load_tleps.py --undo                  takes out those that nobody has changed or submitted since

The folder has one folder for each department (FOLDERS below). A file is put in only when the programme and the semester are certain from
the document; the others are listed with the reason. Nothing is guessed, no TLEP is submitted, and one that is there is never changed.
It works on instance/tlep.db, or on DATABASE_URL when that is set. Take a copy of the database first."""
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
BY = "Loaded from the TLEP files"
FOLDERS = {
    "Aerospace Engineering": "AE-JGC", "Allied Healthcare": "AHS-WHF", "Animation and Virtual Reality": "AVR-JYN", "Art and Design": "AD-YLH",
    "Biotechnology": "BG-JCR", "CeRSSE": "CERS-KCH", "Chemistry and Biochemistry": "CB-JCR", "Civil Engineering": "CE-JGC", "Commerce": "COMM-JYN",
    "Computer Science and Engineering": "CSE-JGC", "Computer Science and IT": "CSI-JYN", "Data Analytics": "DAMS-JCR", "Economics": "ECON-JYN",
    "Electrical and Electronics": "EEE-JGC", "Electronics and Communication": "ECE-JGC", "Food Technology": "FT-JGC", "Forensic Science": "FS-JCR",
    "Humanities and Social Sciences": "HSS-JYN", "Information Science": "ISE-JGC", "Interior Design": "ID-JPN",
    "Journalism and Mass Communication": "JMC-LBG", "Languages": "LANG-JYN", "Law": "LAW-SHR", "Management (BBA)": "MS-LBG", "Management (MBA)": "MS-CBS-SHR",
    "Mechanical Engineering": "ME-JGC", "Microbiology and Botany": "MB-JCR", "Performing Arts": "PACS-JPN", "Physics": "PE-JCR", "Psychology": "PAS-JCR", "SSER": "AHS-TSS",
}
SMALL = {"of", "the", "and", "in", "with", "honours", "hons", "research", "bachelor", "master", "programme", "programmes", "all", "semester", "sem", "department"}
DEGREES = [("BTECH", r"b\W*tech\w*|bachelor of technology"), ("MTECH", r"m\W*tech\w*|master of technology"), ("MBA", r"mba|masters? of business administration"),
           ("BBA", r"bba|bachelor of business administration"), ("BCA", r"bca|bachelor of computer applications?"), ("MCA", r"mca\w*|master of computer applications?"),
           ("MPES", r"mpes|master of physical education"), ("BPES", r"bpes|bachelor of physical education"), ("BSS", r"bachelor of sports? science"),
           ("BOPT", r"bachelor of optometry|bsopto"), ("LLM", r"ll\W?m\w*|master of laws?"), ("BCOM", r"b\W*com|bachelor of commerce"), ("MCOM", r"m\W*com|master of commerce"),
           ("BDES", r"b\W*des|bachelor of design"), ("MSC", r"m\W*sc|master of science"), ("BSC", r"b\W*sc|bachelor of science"),
           ("MA", r"m\W?a|master of arts"), ("BA", r"b\W?a|bachelor of arts")]


def degree(text):
    """The degree named first in the text."""
    found = [(m.start(), -len(m.group()), k) for k, p in DEGREES for m in [re.search(rf"(?<![a-z])(?:{p})(?![a-z])", text, re.I)] if m]
    return min(found)[2] if found else ""


def words(text):
    for _, p in DEGREES:
        text = re.sub(rf"(?<![a-z])(?:{p})(?![a-z])", " ", text, flags=re.I)
    return {re.sub(r"(ies|y|s)$", "", w) for w in re.findall(r"[a-z]{3,}", text.lower())} - SMALL


def programme(said, name, choices):
    """The one programme the document names, or None."""
    tokens = set(re.findall(r"[A-Z]{4,}", said))
    exact = [p for p in choices if p["code"] in tokens]
    if len(exact) == 1:
        return exact[0]
    kind = degree(said) or degree(name)
    same = [p for p in choices if degree(p["name"]) == kind] if kind else choices
    if re.search(r"\ball\b", said, re.I):       # a course for all programmes
        return None
    if said and kind and len(same) == 1:
        return same[0]
    mine = words(said)
    if not mine:
        return None
    rated = sorted(((len(mine & words(p["name"])) / len(mine | words(p["name"])), p) for p in same), key=lambda x: -x[0])
    if rated and rated[0][0] >= 0.5 and (len(rated) < 2 or rated[1][0] < rated[0][0]):
        return rated[0][1]
    return None


def disagrees(code, p, sem):
    """What a code such as 22MSFS3H02 says (M: a master's, semester 3) against the programme and semester found."""
    m = re.match(r"\d{2}([BM])[A-Z]{1,8}?(\d)?(?=[A-Z]|\d|$)", code)
    if m and m.group(1) != (degree(p["name"]) or m.group(1))[0] and degree(p["name"])[:1] in "BM":
        return "code is of another degree"
    m = re.search(r"[A-Z]{2,}(\d)[CDEHMPS]\d", code)
    return "code is of another semester" if m and int(m.group(1)) != sem else ""


def semester(read, file, code):
    """From the document, else from the file's name, else from a code such as 23MAPSIR3H01 (semester 3)."""
    from tlep import form as F
    m = re.search(r"[A-Z]{2,}(\d)[CDEHMPS]\d{2}[A-Z]?$", code)
    return read.get("semester") or F._semester(F._SEMESTER.findall(re.sub(r"[_.]", " ", file))) or (int(m.group(1)) if m else 0)


def one_file(path):
    from tlep import form as F
    try:
        return path, F.read_document(Path(path).read_bytes(), Path(path).name)[0]
    except F.Unreadable as e:
        return path, str(e)


def undo():
    from tlep.db import log, run
    n = run("DELETE FROM tleps WHERE updated_by=? AND rev=1 AND sent_at IS NULL", BY)
    log(BY, "files taken out", str(n))
    print(n, "taken out.")


def load(folder, save):
    from tlep import TERM
    from tlep import courses as C
    from tlep import dept as D
    from tlep import form as F
    from tlep.db import dump, log, now, one, rows, run
    files = [str(p) for f in FOLDERS for p in sorted((Path(folder) / f).glob("*")) if p.suffix.lower() in (".docx", ".pdf", ".xlsx")]
    with ProcessPoolExecutor(4) as pool:
        read = list(pool.map(one_file, files, chunksize=4))
    done, left = 0, []
    for path, data in read:
        file, code = Path(path), FOLDERS[Path(path).parent.name]
        if isinstance(data, str):
            left.append((file, "cannot be read"))
            continue
        dept, c = D.department(code), data["course"]
        cc, ct = C.code(re.sub(r"[^A-Za-z0-9 -]", "", c["course_code"])), C.title(c["course_title"]).strip(" -\u2013\u2014:")
        p = programme(c["programme"], file.stem, rows("SELECT * FROM programmes WHERE dept=?", code))
        sem = semester(data, file.stem, cc)
        have = p and one("SELECT 1 x FROM tleps WHERE year=? AND dept=? AND programme=? AND course_code=?", TERM["year"], code, p["code"], cc)
        why = ("no course code" if not re.fullmatch(r"(?=.*\d)[A-Z0-9-]{4,16}", cc) else
               "code is not final" if "X" in cc[-3:] else
               "no course title" if len(ct) < 4 or C.code(ct) == cc else
               "title is cut" if re.match(r"(and|of|in|the|for) ", ct) else
               "programme not certain" if not p else
               "semester not said" if not sem else
               "semester beyond the programme" if sem > p["last_semester"] + 2 else
               disagrees(cc, p, sem) or ("" if F.has_content(data) else "nothing to show") or ("there already" if have else ""))
        if why:
            left.append((file, why))
            continue
        row = {"programme": p["code"], "programme_name": p["name"], "course_code": cc, "course_title": ct}
        data = D.own(data, row)
        done += 1
        print(f"{code:11} {p['code']:9} sem {sem:<2} {cc:15} {F.done(data)['percent']:3}%  {ct[:50]}")
        if save:
            run("""INSERT INTO tleps (year, dept, programme, programme_name, semester, course_code, course_title, data, todo, done, updated_at, updated_by)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""", TERM["year"], code, p["code"], p["name"], sem, cc, ct, dump(data), D._todo(data, dept), dump(F.done(data)), now(), BY)
    if save:
        log(BY, "files put in", str(done))
    print(f"\n{done} {'put in' if save else 'would be put in'}, {len(left)} left out:")
    for why in sorted({w for _, w in left}):
        print(f"  {why}: {sum(w == why for _, w in left)}")
    return left


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    from tlep import create_app
    given = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not given and "--undo" not in sys.argv:
        sys.exit(__doc__)
    with create_app().app_context():
        undo() if "--undo" in sys.argv else load(given[0], "--save" in sys.argv)
