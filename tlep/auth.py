"""Signing in. The portal's own logins: one for the Office and one for each department, made by the Office."""
import re
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Blueprint, abort, current_app, flash, g, jsonify, redirect, render_template, request, session, url_for
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

from .db import Taken, log, now, one, run, transaction

bp = Blueprint("auth", __name__)
TRIES, MINUTES, SHORTEST = 8, 15, 10
LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"       # none that look alike
ROLE_COOKIES = {"office": "tlep_office_session", "department": "tlep_dept_session"}
TOKEN_MAX_AGE = 60 * 60 * 24 * 30


def _serializer():
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="tlep-session")


def make_token(u):
    return _serializer().dumps({"user": u["username"], "version": u["version"], "role": u["role"],
                                **({"as": u["dept"]} if u.get("as_office") else {})})


def read_token(tok):
    if not tok:
        return None
    try:
        data = _serializer().loads(tok, max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired):
        return None
    if not isinstance(data, dict) or not data.get("user") or "version" not in data:
        return None
    return data


def request_area():
    """Which part of the portal this request belongs to: 'office', 'department', or None."""
    p = request.path or ""
    if p.startswith("/api/office/") or p == "/api/office" or p.startswith("/office/"):
        return "office"
    if p.startswith("/api/dept/") or p == "/api/dept" or p.startswith("/department/"):
        return "department"
    h = (request.headers.get("X-Portal-Area") or "").strip().lower()
    return h if h in ROLE_COOKIES else None


def has_any_cookie():
    return bool(session.get("user") or any(request.cookies.get(name) for name in ROLE_COOKIES.values()))


def _bearer_payload():
    auth = request.headers.get("Authorization") or ""
    if auth.lower().startswith("bearer "):
        return read_token(auth[7:].strip())
    return None


def _session_payload():
    """Find the active session payload: per-tab Bearer token first, then the cookie for this area
    (falling back to the other role's cookie or legacy Flask session so single-login clients still get 403 on wrong role)."""
    tok = _bearer_payload()
    if tok is not None:
        return tok
    if (request.headers.get("Authorization") or "").lower().startswith("bearer "):
        return None
    area = request_area()
    order = []
    if area:
        order.append(ROLE_COOKIES[area])
        order.extend(name for k, name in ROLE_COOKIES.items() if k != area)
    else:
        order.extend(ROLE_COOKIES.values())
    for name in order:
        data = read_token(request.cookies.get(name))
        if data:
            return data
    if session.get("user"):
        return {"user": session["user"], "version": session.get("version")}
    return None


def set_role_cookie(resp, u):
    """Set only this role's HttpOnly cookie so Office and Department stay signed in side by side.
    Returns the signed token so the tab can also pin itself via sessionStorage."""
    tok = make_token(u)
    cookie = ROLE_COOKIES.get(u["role"])
    if cookie:
        resp.set_cookie(
            cookie, tok,                       # no age: it ends when the browser is closed, for computers many people use
            httponly=True, samesite="Lax", secure=bool(current_app.config.get("SESSION_COOKIE_SECURE")),
        )
    return tok


def clear_role_cookie(resp, area=None):
    """Sign out only this area's cookie (and leave the other role alone).
    When a tab token is present, clear the role cookie only if it belongs to the same user."""
    tok = _bearer_payload()
    target = area if area in ROLE_COOKIES else (tok.get("role") if tok and tok.get("role") in ROLE_COOKIES else None)
    if tok and tok.get("as"):
        return                                 # the Office leaves a department: every real login stays
    if target:
        cookie = ROLE_COOKIES[target]
        current = read_token(request.cookies.get(cookie))
        if not tok or not current or current.get("user") == tok.get("user"):
            resp.delete_cookie(cookie)
        if session.get("user") and (not tok or session.get("user") == tok.get("user")):
            session.clear()
    else:
        for cookie in ROLE_COOKIES.values():
            resp.delete_cookie(cookie)
        session.clear()


def me():
    """The signed-in user, afresh from the database: a new password signs the old sessions out."""
    if "me" not in g:
        payload = _session_payload()
        u = one("SELECT * FROM users WHERE username=?", payload["user"]) if payload else None
        u = u if u and u["version"] == payload["version"] else None
        g.me = as_department(u, payload["as"]) if u and payload.get("as") else u
    return g.me


def as_department(u, code):
    """The Office inside a department: it sees and does what the department can, and all of it is kept under the Office's
    name. No password of the department is used or changed, so it works for one without a login too."""
    if u["role"] != "office" or u["must_change"] or not one("SELECT 1 there FROM departments WHERE code=?", code):
        return None
    return {**u, "role": "department", "dept": code, "as_office": True}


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


USERNAME = re.compile(r"[a-z0-9][a-z0-9._@+-]{2,78}[a-z0-9]")


def add_login(username, dept):
    """One more login of a department, under a name or mail ID the Office types. (password, "") or ("", what is wrong)."""
    if not USERNAME.fullmatch(username):
        return "", "Type a mail ID, or a username of 4 to 80 small letters, numbers, dots or hyphens."
    if username != dept["code"].lower() and one("SELECT 1 there FROM departments WHERE LOWER(code)=?", username):
        return "", f"{username} is kept for another department. Choose another name."
    password = new_password()
    try:   # the version starts anywhere: a name removed and made again never opens with an old sign-in
        run("INSERT INTO users (username, password, role, dept, name, version) VALUES (?,?,'department',?,?,?)",
            username, generate_password_hash(password), dept["code"], dept["name"], 1000 + secrets.randbelow(10**9))
    except Taken:
        return "", f"{username} already has a login. Choose another, or give it a new password in the list."
    return password, ""


def set_login(username, role, dept, name):
    """Make the login, or give it a new password; returns the password, which is not kept anywhere."""
    password = new_password()
    run("""INSERT INTO users (username, password, role, dept, name) VALUES (?,?,?,?,?) ON CONFLICT (username) DO UPDATE
           SET password=excluded.password, must_change=1, version=users.version+1""",
        username, generate_password_hash(password), role, dept, name)
    return password


def set_logins(depts):
    """A new password for the main login of each department, made if it has none: all of them, or none."""
    made = [(d, d["code"].lower(), new_password()) for d in depts]
    with ThreadPoolExecutor(4) as pool:                 # slow on purpose, so before the database is held
        kept = list(pool.map(generate_password_hash, [password for _, _, password in made]))
    with transaction() as c:
        c.executemany("""INSERT INTO users (username, password, role, dept, name) VALUES (?,?,'department',?,?) ON CONFLICT (username)
                         DO UPDATE SET password=excluded.password, must_change=1, version=users.version+1""",
                      [(name, k, d["code"], d["name"]) for (d, name, _), k in zip(made, kept)])
    return [{"dept": d, "username": name, "password": password} for d, name, password in made]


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
    if not u or u.get("as_office"):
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
