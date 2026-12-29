"""The send-back mail, through the mail server named in .env."""
import smtplib
from email.message import EmailMessage

from flask import current_app


def send(to, cc, subject, body):
    """"" when the mail went, else why not (never a password)."""
    s = current_app.config["SMTP"]
    sender = s.get("from") or s.get("user")
    if not s.get("host") or not sender:
        return "mail is not set up yet (SMTP_HOST and SMTP_FROM in .env)."
    m = EmailMessage()
    m["Subject"], m["From"], m["To"], m["Cc"] = " ".join(subject.split()), sender, to, cc
    m.set_content(body)
    try:
        port = int(s.get("port") or 587)
        with (smtplib.SMTP_SSL if port == 465 else smtplib.SMTP)(s["host"], port, timeout=20) as server:
            if port != 465:
                server.starttls()
            if s.get("user"):
                server.login(s["user"], s.get("password") or "")
            server.send_message(m)
        return ""
    except Exception as e:                    # a mail that fails never loses the decision
        return f"{type(e).__name__}: {e}"[:200]
