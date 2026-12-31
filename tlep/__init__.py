"""The TLEP portal: each course's Teaching Learning Evaluation Plan, filled by the departments and checked by the Office.

A portal of its own, with its own logins and its own database (instance/tlep.db). From the Board of Studies portal it has
only the structure: departments, programmes and course lists, in data/structure.json (tools/export_from_bos.py). The codes
are kept as they are there, so that the two can be connected later.

    db.py       the database and what is kept in it     form.py     the TLEP form: boxes, rules, reading a file, Word
    auth.py     signing in, passwords                   review.py   the checklist of 53 points
    courses.py  programmes, course lists, counts        mailer.py   the send-back mail
    dept.py     the department's pages                  office.py   the Office's pages
"""
import os
import secrets
from pathlib import Path

from flask import Flask, abort, jsonify, request

TERM = {"year": "2026-27", "start": 2026, "name": "Even semester"}
STATES = {"new": "Not started", "draft": "In progress", "returned": "Sent back", "submitted": "To review", "approved": "Approved"}


def _env(folder):
    """The settings in .env, without replacing any already in the environment."""
    path = folder / ".env"
    for line in path.read_text(encoding="utf-8").splitlines() if path.exists() else []:
        key, eq, value = line.partition("=")
        if eq and not key.lstrip().startswith("#"):
            os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def _secret(folder):
    path = folder / "secret.key"
    if not path.exists():
        path.write_text(secrets.token_hex(32), encoding="utf-8")
    return path.read_text(encoding="utf-8").strip()


def create_app(folder=None, **config):
    root = Path(__file__).resolve().parent.parent
    if folder is None:
        _env(root)
    online = bool(os.environ.get("VERCEL"))  # there no file can be kept: the data is in Postgres and the settings in the environment
    given = os.environ.get("DATABASE_URL") if folder is None else None  # a portal in a folder of its own (a test) never opens the real data
    folder = Path(folder or ("/tmp" if online else root / "instance"))
    folder.mkdir(parents=True, exist_ok=True)
    database = config.get("DATABASE") or given or (folder / "tlep.db")
    if online and (not given or len(os.environ.get("SECRET_KEY", "")) < 32):
        raise RuntimeError("Set DATABASE_URL and SECRET_KEY (32 characters or more) in the project's settings.")
    app = Flask(__name__)
    if online:  # the visitor's own address is in the header the host sets; without it a few wrong passwords would lock everyone out
        from werkzeug.middleware.proxy_fix import ProxyFix
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
    app.config.update(
        SECRET_KEY=os.environ.get("SECRET_KEY") or _secret(folder), FOLDER=folder, DATABASE=database, MAX_CONTENT_LENGTH=25 * 1024 * 1024,
        SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=online or os.environ.get("HTTPS") == "1",
        SESSION_COOKIE_NAME="tlep_session", PUBLIC_URL=os.environ.get("PUBLIC_URL", "").rstrip("/"),
        SMTP={k.lower(): os.environ.get(f"SMTP_{k}", "") for k in ("HOST", "PORT", "USER", "PASSWORD", "FROM")})
    app.config.update(config)

    from . import api, db
    db.init_app(app)
    app.register_blueprint(api.bp)

    @app.before_request
    def same_site():
        """A form is taken only from the portal's own pages."""
        if request.method == "POST":
            source = request.headers.get("Origin") or request.headers.get("Referer") or ""
            if source and source.split("://", 1)[-1].split("/", 1)[0] != request.host:
                abort(403)

    @app.after_request
    def headers(r):
        r.headers.setdefault("X-Frame-Options", "DENY")
        r.headers.setdefault("X-Content-Type-Options", "nosniff")
        r.headers.setdefault("Referrer-Policy", "same-origin")
        page = r.status_code not in (200, 206, 304) or r.mimetype in ("text/html", "application/json")
        if not page and request.path.startswith("/assets/"):         # a new build gives these files new names
            r.headers["Cache-Control"] = "public, max-age=31536000, s-maxage=31536000, immutable"
        elif not page and request.path.endswith((".woff2", ".png", ".jpg", ".svg", ".ico", ".webp")):
            r.headers["Cache-Control"] = "public, max-age=86400, s-maxage=86400"
        else:
            r.headers["Cache-Control"] = "no-store"
        return r

    for code, text in ((403, "You cannot open this page with your login."), (404, "This page is not here."),
                       (413, "This file is too large. The most is 25 MB.")):
        app.register_error_handler(code, lambda e, code=code, text=text: (jsonify(ok=False, error=text), code))
    return app
