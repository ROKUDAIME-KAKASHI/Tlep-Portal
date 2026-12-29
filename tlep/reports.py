"""The reports the Office shares: of one TLEP, or of a department. Each names every value it gives out, because its link
opens without a login: no email address, no text of the TLEP and no name of a person is in it."""
import re
import secrets

from flask import current_app, request

from . import TERM
from . import courses as C
from . import dept as D
from . import office as O
from . import review as V
from .db import now, one, run

_EMAIL = re.compile(r"[^@\s,;<>()]+@[^@\s,;<>()]+")
KINDS = ("tlep", "dept")


def _dept(d):
    return {k: d[k] for k in ("code", "name", "faculty", "school", "campus")}


def tlep(row):
    """The 53 points of one TLEP, as they were when it was last checked."""
    r = D.tlep_report(row)
    point = lambda p: {"item_no": p["item_no"], "component": p["component"], "status": p["status"],          # noqa: E731
                       "note": _EMAIL.sub("(email address)", p["note"] or "")}
    return {"kind": "tlep", "term": TERM, "dept": _dept(r["dept"]), "state": r["state"], "statuses": V.STATUSES, "score": r["score"],
            **{k: row[k] for k in ("course_code", "course_title", "programme_name", "semester")}, "checked_at": row["review"]["at"],
            "kinds": [{"name": name, "score": s} for name, s in r["kinds"]],
            "sections": [{"name": name, "score": s, "points": [point(p) for p in ps]} for name, s, ps in r["sections"]]}


def department(dept):
    r = O.dept_report(dept)
    return {"kind": "dept", "term": TERM, "dept": _dept(dept), "n": r["n"],
            "unmet": [{"item_no": no, "component": point, "courses": k} for no, point, k in r["unmet"]],
            "programmes": [{"name": p["name"], "code": p["code"], "n": p["n"], "courses": [
                {"semester": s["semester"], "course_code": c["course_code"], "course_title": c["course_title"], "state": c["state"],
                 "score": C.score(c) if c.get("review") else None} for s in p["sems"] for c in s["rows"]]}
                for p in r["programmes"] if p["n"]["all"]]}


# ---- the links
def find(kind, ref):
    """What a report is about, or None: a department, or a TLEP that has been checked."""
    if kind == "dept":
        return one("SELECT * FROM departments WHERE code=?", ref)
    return one("SELECT * FROM tleps WHERE id=? AND review IS NOT NULL", ref) if kind == "tlep" else None


def link(kind, ref):
    s = one("SELECT token FROM shares WHERE kind=? AND ref=?", kind, str(ref))
    return (current_app.config["PUBLIC_URL"] or request.host_url.rstrip("/")) + "/office/shared/" + s["token"] if s else ""


def make(kind, ref, who):
    """A link made again after it was stopped is a new one."""
    run("INSERT INTO shares VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING", secrets.token_urlsafe(18), kind, str(ref), now(), who)
    return link(kind, ref)


def stop(kind, ref):
    run("DELETE FROM shares WHERE kind=? AND ref=?", kind, str(ref))


def shared(token):
    """The report of a link, as it is now; None when there is no such link."""
    s = one("SELECT kind, ref FROM shares WHERE token=?", token)
    of = s and find(s["kind"], s["ref"])
    return (department if s["kind"] == "dept" else tlep)(of) if of else None
