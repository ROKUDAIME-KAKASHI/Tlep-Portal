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

from flask import Flask, abort, render_template, request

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
    folder = Path(folder or root / "instance")
    folder.mkdir(parents=True, exist_ok=True)
    app = Flask(__name__)
    app.config.update(
        SECRET_KEY=_secret(folder), FOLDER=folder, DATABASE=folder / "tlep.db", MAX_CONTENT_LENGTH=25 * 1024 * 1024,
        SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=os.environ.get("HTTPS") == "1",
        SESSION_COOKIE_NAME="tlep_session", PUBLIC_URL=os.environ.get("PUBLIC_URL", "").rstrip("/"),
        SMTP={k.lower(): os.environ.get(f"SMTP_{k}", "") for k in ("HOST", "PORT", "USER", "PASSWORD", "FROM")})
    app.config.update(config)

    from . import api, auth, db, dept, office
    db.init_app(app)
    for module in (auth, dept, office, api):
        app.register_blueprint(module.bp)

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
        if request.endpoint != "static":
            r.headers["Cache-Control"] = "no-store"
        return r

    @app.context_processor
    def common():
        u = auth.me()
        waiting = db.one("SELECT COUNT(*) n FROM tleps WHERE sent_at IS NOT NULL AND approved_at IS NULL")["n"] if u and u["role"] == "office" else 0
        return {"me": u, "term": TERM, "states": STATES, "waiting": waiting}

    @app.template_global()
    def asset(name):
        from flask import url_for
        return url_for("static", filename=name, v=int((Path(app.static_folder) / name).stat().st_mtime))

    app.add_template_filter(db.when, "when")
    for code, text in ((403, "You cannot open this page with your login."), (404, "This page is not here."),
                       (413, "This file is too large. The most is 25 MB.")):
        app.register_error_handler(code, lambda e, code=code, text=text: (
            ({"ok": False, "error": text}, code) if request.is_json or request.path.endswith("/read")
            else (render_template("message.html", text=text), code)))
    return app
