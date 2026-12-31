"""Copy this computer's logins, contacts, course lists and TLEPs into an empty Neon (Postgres) database.

    set DATABASE_URL to Neon's address, then: venv\\Scripts\\python tools\\copy_to_neon.py

instance/tlep.db is only read. It stops if Neon already has a login or a TLEP, so nothing there is ever replaced."""
import os
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tlep import db  # noqa: E402

TABLES = ("departments", "programmes", "courses", "users", "tleps", "expected", "files")  # not: log, wrong passwords, report links


def copy(source, url):
    here = sqlite3.connect(f"file:{Path(source).as_posix()}?mode=ro", uri=True)
    here.row_factory = sqlite3.Row
    there = db.Postgres(url)
    try:
        db._prepare_postgres(there, None, db.read_structure())
        there.execute("BEGIN")
        there.execute("SELECT pg_advisory_xact_lock(8200)")
        if there.execute("SELECT (SELECT COUNT(*) FROM users) + (SELECT COUNT(*) FROM tleps) n").fetchone()["n"]:
            raise SystemExit("Nothing was copied: this database already has logins or TLEPs.")
        for t in ("courses", "programmes", "departments"):
            there.execute(f"DELETE FROM {t}")
        done = {}
        for t in TABLES:
            rows = [dict(r) for r in here.execute(f"SELECT * FROM {t}")]
            if rows:
                names = list(rows[0])
                there.executemany(f"INSERT INTO {t} ({', '.join(names)}) VALUES ({', '.join('?' * len(names))})", [list(r.values()) for r in rows])
            done[t] = there.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"]
            assert done[t] == len(rows), t
        for t in ("tleps", "files"):
            there.execute(f"SELECT setval(pg_get_serial_sequence('{t}', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM {t}), false)")
        there.execute("COMMIT")
        return done
    finally:
        there.close()   # not committed: nothing is kept
        here.close()


if __name__ == "__main__":
    if not db.is_postgres(os.environ.get("DATABASE_URL", "")):
        raise SystemExit("Set DATABASE_URL to Neon's address first.")
    print("Copied:", copy(ROOT / "instance" / "tlep.db", os.environ["DATABASE_URL"]))
