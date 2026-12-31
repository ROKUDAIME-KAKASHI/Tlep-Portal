"""The files the departments upload, kept as they came: what was read from one can always be compared with it."""
import hashlib
import io
import os

from flask import current_app, send_file

from .db import is_postgres, now, one, rows, run

VERSIONS = 3          # of one TLEP: the newest ones
ONLINE_MB = 300       # in all, on Postgres. A full database would stop every save, so the files stop first. FILES_MAX_MB changes it


def most():
    """The room for all the files, in bytes; None on this computer, where there is no limit."""
    given = os.environ.get("FILES_MAX_MB", "")
    if given.isdigit():
        return int(given) * 1024 * 1024
    return ONLINE_MB * 1024 * 1024 if is_postgres(current_app.config["DATABASE"]) else None


def room():
    """{files, bytes, most} for the Office."""
    n = one("SELECT COUNT(*) files, COALESCE(SUM(size), 0) bytes FROM files")
    return {"files": n["files"], "bytes": int(n["bytes"]), "most": most()}


def keep(tlep, name, body, who):
    """Keep it with its TLEP. False: there is no room. The TLEP itself is never lost for that."""
    mark = hashlib.sha256(body).hexdigest()
    if one("SELECT id FROM files WHERE tlep=? AND mark=?", tlep, mark):          # the same file again: it becomes the newest
        run("DELETE FROM files WHERE tlep=? AND mark=?", tlep, mark)
    elif most() is not None and room()["bytes"] + len(body) > most():
        return False
    name = "".join(c for c in (name or "").replace("\\", "/").rsplit("/", 1)[-1] if c.isprintable())[-150:] or "file"
    run("INSERT INTO files (tlep, name, size, mark, at, by, body) VALUES (?,?,?,?,?,?,?)", tlep, name, len(body), mark, now(), who, body)
    for r in of(tlep)[VERSIONS:]:
        run("DELETE FROM files WHERE id=?", r["id"])
    return True


def of(tlep):
    """What is kept of one TLEP, the newest first, without the files themselves."""
    return rows("SELECT id, name, size, at, by FROM files WHERE tlep=? ORDER BY id DESC", tlep)


def forget(tlep):
    run("DELETE FROM files WHERE tlep=?", tlep)


def send(tlep, key):
    """The file as it came, always as a download: it is never opened inside the portal. None: it is not here."""
    r = one("SELECT name, body FROM files WHERE id=? AND tlep=?", key, tlep)
    return send_file(io.BytesIO(bytes(r["body"])), as_attachment=True, download_name=r["name"], mimetype="application/octet-stream") if r else None
