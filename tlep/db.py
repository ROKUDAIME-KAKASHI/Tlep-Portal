"""The database: one SQLite file, instance/tlep.db."""
import json
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import current_app, g

SCHEMA = """
CREATE TABLE IF NOT EXISTS departments (code TEXT PRIMARY KEY, name TEXT NOT NULL, school TEXT NOT NULL, campus TEXT NOT NULL,
  credit_rule INTEGER NOT NULL, spoc TEXT NOT NULL DEFAULT '', hod TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS programmes (dept TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, last_semester INTEGER NOT NULL,
  place INTEGER NOT NULL, PRIMARY KEY (dept, code));
CREATE TABLE IF NOT EXISTS courses (dept TEXT NOT NULL, programme TEXT NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL,
  semester INTEGER NOT NULL, credits TEXT NOT NULL, ltpe TEXT NOT NULL, ca TEXT NOT NULL, ue TEXT NOT NULL,
  PRIMARY KEY (dept, programme, code));
CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL, dept TEXT, name TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1, last_login TEXT);
CREATE TABLE IF NOT EXISTS tleps (id INTEGER PRIMARY KEY AUTOINCREMENT, year TEXT NOT NULL, dept TEXT NOT NULL, programme TEXT NOT NULL,
  programme_name TEXT NOT NULL, semester INTEGER NOT NULL, course_code TEXT NOT NULL, course_title TEXT NOT NULL, data TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1, todo INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  sent_at TEXT, sent_by TEXT, approved_at TEXT, approved_by TEXT, review TEXT, returned TEXT,
  UNIQUE (year, dept, programme, course_code));
CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, kind TEXT NOT NULL, ref TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL,
  UNIQUE (kind, ref));
CREATE TABLE IF NOT EXISTS log (at TEXT NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, about TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wrong (key TEXT NOT NULL, at TEXT NOT NULL);
"""
STRUCTURE = Path(__file__).parent / "data" / "structure.json"
JSON = ("data", "review", "returned")


def connect(path):
    c = sqlite3.connect(path, timeout=15, isolation_level=None)      # each write is saved at once; several: transaction()
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    return c


def db():
    if "db" not in g:
        g.db = connect(current_app.config["DATABASE"])
    return g.db


class transaction:
    """Several writes that are all saved, or none."""
    def __enter__(self):
        db().execute("BEGIN IMMEDIATE")
        return db()

    def __exit__(self, wrong, *_):
        db().execute("ROLLBACK" if wrong else "COMMIT")


def _dict(row):
    d = dict(row)
    for k in JSON:
        if d.get(k):
            d[k] = json.loads(d[k])
    return d


def rows(sql, *args):
    return [_dict(r) for r in db().execute(sql, args)]


def one(sql, *args):
    r = db().execute(sql, args).fetchone()
    return _dict(r) if r else None


def run(sql, *args):
    """How many rows it changed."""
    return db().execute(sql, args).rowcount


def dump(value):
    return json.dumps(value, ensure_ascii=False)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def when(at):
    """A stored time as Indian time."""
    return (datetime.fromisoformat(at) + timedelta(hours=5, minutes=30)).strftime("%d %b %Y, %I:%M %p") if at else ""


def log(who, what, about=""):
    run("INSERT INTO log VALUES (?,?,?,?)", now(), who, what, about)


def load_structure(c, structure):
    """Departments, programmes and courses as the Board of Studies has them. Run at every start: what is new is added and
    names are brought up to date; nothing filled in, and no course added here, is removed."""
    for d in structure:
        c.execute("""INSERT INTO departments (code, name, school, campus, credit_rule) VALUES (?,?,?,?,?) ON CONFLICT (code) DO UPDATE
                     SET name=excluded.name, school=excluded.school, campus=excluded.campus, credit_rule=excluded.credit_rule""",
                  (d["code"], d["name"], d["school"], d["campus"], int(d["credit_rule"])))
        for i, p in enumerate(d["programmes"]):
            c.execute("""INSERT INTO programmes VALUES (?,?,?,?,?) ON CONFLICT (dept, code) DO UPDATE
                         SET name=excluded.name, last_semester=excluded.last_semester, place=excluded.place""",
                      (d["code"], p["code"], p["name"], p["last_semester"], i))
            for r in p["courses"]:
                c.execute("INSERT INTO courses VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                          (d["code"], p["code"], r["code"], r["title"], r["semester"], r["credits"], r["ltpe"], r["ca"], r["ue"]))


def init_app(app):
    from werkzeug.security import generate_password_hash
    c = connect(app.config["DATABASE"])
    c.executescript(SCHEMA)
    if "seen_at" not in {r["name"] for r in c.execute("PRAGMA table_info(tleps)")}:       # when the Office first opened this submission
        c.execute("ALTER TABLE tleps ADD COLUMN seen_at TEXT")
    c.execute("BEGIN IMMEDIATE")
    load_structure(c, app.config.get("STRUCTURE") or json.loads(STRUCTURE.read_text(encoding="utf-8")))
    if not c.execute("SELECT 1 FROM users WHERE role='office'").fetchone():
        # the first login, for the Office: in a file on this computer only, deleted once the password is changed
        password = secrets.token_urlsafe(9)
        c.execute("INSERT INTO users (username, password, role, name) VALUES ('office',?,'office','Office of Academic Affairs')",
                  (generate_password_hash(password),))
        (app.config["FOLDER"] / "first-login.txt").write_text(f"Username: office\nPassword: {password}\n", encoding="utf-8")
    c.execute("COMMIT")
    c.close()

    @app.teardown_appcontext
    def close(_):
        if "db" in g:
            g.pop("db").close()
