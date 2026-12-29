"""Signing in. The portal's own logins: one for the Office and one for each department, made by the Office."""
import secrets
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Blueprint, abort, current_app, flash, g, jsonify, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from .db import log, now, one, run

bp = Blueprint("auth", __name__)
TRIES, MINUTES, SHORTEST = 8, 15, 10
LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"       # none that look alike


def me():
    """The signed-in user, afresh from the database: a new password signs the old sessions out."""
    if "me" not in g:
        u = one("SELECT * FROM users WHERE username=?", session["user"]) if session.get("user") else None
        g.me = u if u and u["version"] == session.get("version") else None
    return g.me


def needs(role):
    def wrap(view):
        @wraps(view)
        def inner(*args, **kwargs):
            u = me()
            if not u:
                if request.is_json or request.path.endswith("/read"):
                    return jsonify(ok=False, error="You are signed out."), 401
                return redirect(url_for("auth.login", next=request.full_path.rstrip("?") if request.method == "GET" else None))
            if u["role"] != role:
                abort(403)
            if u["must_change"]:
                return redirect(url_for("auth.password"))
            return view(*args, **kwargs)
        return inner
    return wrap


def new_password():
    return "-".join("".join(secrets.choice(LETTERS) for _ in range(4)) for _ in range(3))


def set_login(username, role, dept, name):
    """Make the login, or give it a new password; returns the password, which is not kept anywhere."""
    password = new_password()
    run("""INSERT INTO users (username, password, role, dept, name) VALUES (?,?,?,?,?) ON CONFLICT (username) DO UPDATE
           SET password=excluded.password, must_change=1, version=users.version+1""",
        username, generate_password_hash(password), role, dept, name)
    return password


def _enter(u):
    session.clear()
    session.update(user=u["username"], version=u["version"])


def _home(u):
    return url_for("office.home" if u["role"] == "office" else "dept.home")


@bp.route("/")
def index():
    return redirect(_home(me()) if me() else url_for("auth.login"))


@bp.route("/login", methods=["GET", "POST"])
def login():
    if me() and request.method == "GET":
        return redirect(_home(me()))
    name = (request.form.get("username") or "").strip().lower()[:80]
    if request.method == "POST":
        since = (datetime.now(timezone.utc) - timedelta(minutes=MINUTES)).isoformat(timespec="seconds")
        run("DELETE FROM wrong WHERE at < ?", since)
        keys = [f"u:{name}", f"a:{request.remote_addr}"]
        tries = [one("SELECT COUNT(*) n FROM wrong WHERE key=?", k)["n"] for k in keys]
        u = one("SELECT * FROM users WHERE username=?", name)
        if tries[0] >= TRIES or tries[1] >= TRIES * 5:
            flash(f"Too many wrong passwords. Please wait {MINUTES} minutes and try again.", "error")
        elif u and check_password_hash(u["password"], request.form.get("password") or ""):
            run("DELETE FROM wrong WHERE key=?", keys[0])
            run("UPDATE users SET last_login=? WHERE username=?", now(), name)
            _enter(u)
            to = request.form.get("next") or ""
            own = to.startswith("/") and not to.startswith("//") and "\\" not in to
            return redirect(to if own else _home(u))
        else:
            for k in keys:
                run("INSERT INTO wrong VALUES (?,?)", k, now())
            flash("The username or password is not right.", "error")
    return render_template("login.html", name=name, next=request.values.get("next") or ""), 401 if request.method == "POST" else 200


@bp.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("auth.login"))


@bp.route("/password", methods=["GET", "POST"])
def password():
    u = me()
    if not u:
        return redirect(url_for("auth.login"))
    if request.method == "POST":
        old, new = request.form.get("old") or "", request.form.get("new") or ""
        wrong = "The present password is not right." if not check_password_hash(u["password"], old) else \
            f"The new password needs at least {SHORTEST} characters." if len(new) < SHORTEST else \
            "The two new passwords are not the same." if new != request.form.get("again") else \
            "Choose a password different from the present one." if new == old else ""
        if not wrong:
            run("UPDATE users SET password=?, must_change=0, version=version+1 WHERE username=?", generate_password_hash(new), u["username"])
            log(u["username"], "password changed")
            if u["role"] == "office":
                (current_app.config["FOLDER"] / "first-login.txt").unlink(missing_ok=True)
            _enter({**u, "version": u["version"] + 1})
            flash("Your password is changed.", "success")
            return redirect(_home(u))
        flash(wrong, "error")
    return render_template("password.html", shortest=SHORTEST)
