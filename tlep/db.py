"""The database: one SQLite file, instance/tlep.db; or Postgres (Neon) when DATABASE_URL is set. The same SQL is used for both."""
import hashlib
import json
import os
import secrets
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import current_app, g

SCHEMA = """
CREATE TABLE IF NOT EXISTS departments (code TEXT PRIMARY KEY, name TEXT NOT NULL, school TEXT NOT NULL, campus TEXT NOT NULL,
  credit_rule INTEGER NOT NULL, spoc TEXT NOT NULL DEFAULT '', hod TEXT NOT NULL DEFAULT '',
  faculty TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS programmes (dept TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, last_semester INTEGER NOT NULL,
  place INTEGER NOT NULL, started INTEGER NOT NULL DEFAULT 0, added TEXT NOT NULL DEFAULT '', PRIMARY KEY (dept, code));
CREATE TABLE IF NOT EXISTS courses (dept TEXT NOT NULL, programme TEXT NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL,
  semester INTEGER NOT NULL, credits TEXT NOT NULL, ltpe TEXT NOT NULL, ca TEXT NOT NULL, ue TEXT NOT NULL,
  PRIMARY KEY (dept, programme, code));
CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL, dept TEXT, name TEXT NOT NULL,
  must_change INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1, last_login TEXT);
CREATE TABLE IF NOT EXISTS tleps (id INTEGER PRIMARY KEY AUTOINCREMENT, year TEXT NOT NULL, dept TEXT NOT NULL, programme TEXT NOT NULL,
  programme_name TEXT NOT NULL, semester INTEGER NOT NULL, course_code TEXT NOT NULL, course_title TEXT NOT NULL, data TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1, todo INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
  sent_at TEXT, sent_by TEXT, approved_at TEXT, approved_by TEXT, review TEXT, returned TEXT, done TEXT NOT NULL DEFAULT '',
  UNIQUE (year, dept, programme, course_code));
CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, kind TEXT NOT NULL, ref TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL,
  UNIQUE (kind, ref));
CREATE TABLE IF NOT EXISTS log (at TEXT NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL, about TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wrong (key TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS expected (year TEXT NOT NULL, dept TEXT NOT NULL, programme TEXT NOT NULL, semester INTEGER NOT NULL,
  n INTEGER NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL, PRIMARY KEY (year, dept, programme, semester));
CREATE TABLE IF NOT EXISTS files (id INTEGER PRIMARY KEY AUTOINCREMENT, tlep INTEGER NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL,
  mark TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL, body BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS files_tlep ON files (tlep);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
STRUCTURE = Path(__file__).parent / "data" / "structure.json"
STARTED = STRUCTURE.with_name("started.json")   # the year each programme of the 2026-27 list started
CHART = STRUCTURE.with_name("chart.json")   # the University's chart: faculty, school and name of each Bangalore department
JSON = ("data", "review", "returned", "done")


class Taken(Exception):
    """The row is there already."""


class Postgres:
    """The few calls the portal makes on a SQLite connection, on a Postgres one."""
    def __init__(self, url):
        import psycopg
        from psycopg.rows import dict_row
        self.errors = psycopg.errors
        self.c = psycopg.connect(url, autocommit=True, row_factory=dict_row, connect_timeout=15, prepare_threshold=None)

    @staticmethod
    def _sql(sql):
        return "BEGIN" if sql == "BEGIN IMMEDIATE" else sql.replace("%", "%%").replace("?", "%s")

    @staticmethod
    def _args(args):
        return [a.replace("\x00", "") if isinstance(a, str) else a for a in args]  # Postgres keeps no NUL in a text

    def execute(self, sql, args=()):
        try:
            return self.c.execute(self._sql(sql), self._args(args))
        except self.errors.UniqueViolation as e:
            raise Taken from e

    def executemany(self, sql, many):
        try:
            with self.c.cursor() as cur:
                cur.executemany(self._sql(sql), [self._args(a) for a in many])
        except self.errors.UniqueViolation as e:
            raise Taken from e

    def usable(self):
        """Still open at the other end? Neon closes them when it sleeps. One short trip, where a new connection takes many."""
        try:
            self.c.execute("SELECT 1")
            return True
        except self.errors.Error:
            self.c.close()
            return False

    def idle(self):
        """Nothing half done, so the next request may have it."""
        return not self.c.closed and self.c.info.transaction_status == 0

    def close(self):
        self.c.close()


class Kept:
    """Postgres connections kept open from one request to the next. Opening one for every request made each click slow online.
    Each is with a single request at a time, and is tried before it is used again."""
    MOST = 4

    def __init__(self):
        self.free, self.lock = [], threading.Lock()

    def take(self, url):
        while True:
            with self.lock:
                c = self.free.pop() if self.free else None
            if c is None:
                return Postgres(url)
            if c.usable():
                return c

    def give(self, c):
        if c.idle():
            with self.lock:
                if len(self.free) < self.MOST:
                    self.free.append(c)
                    return
        c.close()


def is_postgres(target):
    return str(target).startswith(("postgres://", "postgresql://"))


def connect(path):
    if is_postgres(path):
        return Postgres(path)
    c = sqlite3.connect(path, timeout=15, isolation_level=None)      # each write is saved at once; several: transaction()
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    return c


def db():
    if "db" not in g:
        kept = current_app.extensions.get("kept")
        g.db = kept.take(current_app.config["DATABASE"]) if kept else connect(current_app.config["DATABASE"])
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
    try:
        return db().execute(sql, args).rowcount
    except sqlite3.IntegrityError as e:
        raise Taken from e


def dump(value):
    return json.dumps(value, ensure_ascii=False)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def when(at):
    """A stored time as Indian time."""
    return (datetime.fromisoformat(at) + timedelta(hours=5, minutes=30)).strftime("%d %b %Y, %I:%M %p") if at else ""


def log(who, what, about=""):
    run("INSERT INTO log VALUES (?,?,?,?)", now(), who, what, about)


def set_returned(key, **more):
    """Add to what is kept about a TLEP sent back."""
    with transaction():
        row = one(f"SELECT returned FROM tleps WHERE id=?{' FOR UPDATE' if is_postgres(current_app.config['DATABASE']) else ''}", key)
        if row and row["returned"]:
            run("UPDATE tleps SET returned=? WHERE id=?", dump({**row["returned"], **more}), key)


def read_structure():
    """The Board of Studies' structure, with the University's chart over it. Kochi is not in the chart and stays as it is."""
    chart = json.loads(CHART.read_text(encoding="utf-8"))
    started = json.loads(STARTED.read_text(encoding="utf-8"))
    return [{**d, **chart.get(d["code"], {}), "programmes": [{**p, "started": started.get(p["code"], 0)} for p in d["programmes"]]}
            for d in json.loads(STRUCTURE.read_text(encoding="utf-8"))]


def load_structure(c, structure):
    """Departments, programmes and courses as the Board of Studies has them. Run at every start: what is new is added and
    names are brought up to date; nothing filled in, and no course added here, is removed."""
    programmes, courses = [], []
    for d in structure:
        c.execute("""INSERT INTO departments (code, name, faculty, school, campus, credit_rule) VALUES (?,?,?,?,?,?) ON CONFLICT (code) DO UPDATE
                     SET name=excluded.name, faculty=excluded.faculty, school=excluded.school, campus=excluded.campus, credit_rule=excluded.credit_rule""",
                  (d["code"], d["name"], d.get("faculty", ""), d["school"], d["campus"], int(d["credit_rule"])))
        for i, p in enumerate(d["programmes"]):
            programmes.append((d["code"], p["code"], p["name"], p["last_semester"], i, p.get("started", 0)))
            courses += [(d["code"], p["code"], r["code"], r["title"], r["semester"], r["credits"], r["ltpe"], r["ca"], r["ue"]) for r in p["courses"]]
    c.execute("UPDATE users SET name=(SELECT name FROM departments WHERE code=users.dept) WHERE dept IN (SELECT code FROM departments)")
    if programmes:
        c.executemany("""INSERT INTO programmes (dept, code, name, last_semester, place, started) VALUES (?,?,?,?,?,?) ON CONFLICT (dept, code) DO UPDATE
                         SET name=excluded.name, last_semester=excluded.last_semester, place=excluded.place, started=excluded.started""", programmes)
    if courses:
        c.executemany("INSERT INTO courses VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING", courses)


def _prepare_postgres(c, app, structure):
    """Tables, structure and the first login. A server online starts often, so nothing is done when nothing is new."""
    from werkzeug.security import generate_password_hash
    mark = hashlib.sha256((SCHEMA + dump(structure)).encode()).hexdigest()
    if c.execute("SELECT to_regclass('meta') IS NOT NULL there").fetchone()["there"]:
        have = c.execute("SELECT value FROM meta WHERE key='structure'").fetchone()
        if have and have["value"] == mark and c.execute("SELECT 1 FROM users WHERE role='office'").fetchone():
            return
    c.execute("BEGIN")
    c.execute("SELECT pg_advisory_xact_lock(8200)")  # two servers starting together
    for statement in SCHEMA.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY").replace(" BLOB ", " BYTEA ").split(";"):
        if statement.strip():
            c.execute(statement)
    c.execute("ALTER TABLE tleps ADD COLUMN IF NOT EXISTS seen_at TEXT")
    c.execute("ALTER TABLE departments ADD COLUMN IF NOT EXISTS faculty TEXT NOT NULL DEFAULT ''")
    c.execute("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS started INTEGER NOT NULL DEFAULT 0")
    c.execute("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS added TEXT NOT NULL DEFAULT ''")
    c.execute("ALTER TABLE tleps ADD COLUMN IF NOT EXISTS done TEXT NOT NULL DEFAULT ''")
    load_structure(c, structure)
    first = os.environ.get("OFFICE_PASSWORD", "")
    if first and not c.execute("SELECT 1 FROM users WHERE role='office'").fetchone():
        c.execute("INSERT INTO users (username, password, role, name) VALUES ('office',?,'office','Office of Academic Affairs')",
                  (generate_password_hash(first),))
    c.execute("INSERT INTO meta VALUES ('structure',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value", (mark,))
    c.execute("COMMIT")


def init_app(app):
    from werkzeug.security import generate_password_hash
    structure = app.config.get("STRUCTURE") or read_structure()

    @app.teardown_appcontext
    def close(_):
        if "db" in g:
            c, kept = g.pop("db"), app.extensions.get("kept")
            kept.give(c) if kept else c.close()

    c = connect(app.config["DATABASE"])
    if is_postgres(app.config["DATABASE"]):
        kept = app.extensions["kept"] = Kept()
        try:
            _prepare_postgres(c, app, structure)
        except BaseException:
            c.close()
            raise
        kept.give(c)                           # the first request has it
        return
    c.executescript(SCHEMA)
    if "seen_at" not in {r["name"] for r in c.execute("PRAGMA table_info(tleps)")}:       # when the Office first opened this submission
        c.execute("ALTER TABLE tleps ADD COLUMN seen_at TEXT")
    if "faculty" not in {r["name"] for r in c.execute("PRAGMA table_info(departments)")}:
        c.execute("ALTER TABLE departments ADD COLUMN faculty TEXT NOT NULL DEFAULT ''")
    if "started" not in {r["name"] for r in c.execute("PRAGMA table_info(programmes)")}:
        c.execute("ALTER TABLE programmes ADD COLUMN started INTEGER NOT NULL DEFAULT 0")
    if "added" not in {r["name"] for r in c.execute("PRAGMA table_info(programmes)")}:    # who of the department added it; "": the University's list
        c.execute("ALTER TABLE programmes ADD COLUMN added TEXT NOT NULL DEFAULT ''")
    if "done" not in {r["name"] for r in c.execute("PRAGMA table_info(tleps)")}:          # how much of each part is filled
        c.execute("ALTER TABLE tleps ADD COLUMN done TEXT NOT NULL DEFAULT ''")
    c.execute("BEGIN IMMEDIATE")
    load_structure(c, structure)
    if not c.execute("SELECT 1 FROM users WHERE role='office'").fetchone():
        # the first login, for the Office: in a file on this computer only, deleted once the password is changed
        password = secrets.token_urlsafe(9)
        c.execute("INSERT INTO users (username, password, role, name) VALUES ('office',?,'office','Office of Academic Affairs')",
                  (generate_password_hash(password),))
        (app.config["FOLDER"] / "first-login.txt").write_text(f"Username: office\nPassword: {password}\n", encoding="utf-8")
    c.execute("COMMIT")
    c.close()
