"""Accounts end to end: forgotten passwords, changing details, exporting and deleting your data, and login limits."""
import io
import re

import pytest
from fastapi.testclient import TestClient

from app.core import auth, mailer, ratelimit
from app.core.config import settings
from app.db.database import get_db
from app.main import app
from app.rag.vector_store import vector_store
from fakes import offline  # noqa: F401
from helpers import ADMIN, sign_up

pytestmark = pytest.mark.usefixtures("offline")
PASSWORD = "correct horse battery"


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(mailer, "enabled", lambda: True)
    monkeypatch.setattr(settings, "PUBLIC_URL", "https://tutor.example.com/")
    monkeypatch.setattr(mailer, "send", lambda to, subject, body: sent.append((to, subject, body)) or True)
    return sent


def login(client, email, password=PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_forgotten_password_by_email(client, outbox):
    token, user = sign_up(client)
    unknown = client.post("/api/auth/forgot", json={"email": "nobody@example.com"})
    known = client.post("/api/auth/forgot", json={"email": user["email"].upper()})
    assert unknown.json() == known.json() == {"emailed": True}, "the answer must not reveal who has an account"
    assert [to for to, _, _ in outbox] == [user["email"]]

    reset = re.search(r"https://tutor\.example\.com/reset\?token=(\S+)", outbox[0][2]).group(1)
    assert client.post("/api/auth/reset", json={"token": reset, "password": "short"}).status_code == 422
    done = client.post("/api/auth/reset", json={"token": reset, "password": "a brand new password"})
    assert done.status_code == 200 and done.json()["user"]["email"] == user["email"]

    assert client.get("/api/auth/me").status_code == 401, "the old sign-in must stop working"
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {done.json()['token']}"}).status_code == 200
    assert login(client, user["email"]).status_code == 401
    assert login(client, user["email"], "a brand new password").status_code == 200
    again = client.post("/api/auth/reset", json={"token": reset, "password": "another password"})
    assert again.status_code == 400 and "expired or was already used" in again.json()["detail"]


def test_reset_links_expire(client):
    _, user = sign_up(client)
    token = auth.create_reset_token(user["id"], minutes=-1)
    assert client.post("/api/auth/reset", json={"token": token, "password": "a brand new password"}).status_code == 400


def test_without_email_the_operator_makes_the_link(client):
    _, user = sign_up(client)
    assert client.post("/api/auth/forgot", json={"email": user["email"]}).json() == {"emailed": False}
    assert client.post(f"/api/admin/students/{user['id']}/reset-link").status_code == 401, "students cannot make reset links"
    path = client.post(f"/api/admin/students/{user['id']}/reset-link", headers=ADMIN).json()["path"]
    assert client.post("/api/auth/reset", json={"token": path.split("token=")[1], "password": "a brand new password"}).status_code == 200
    assert client.post("/api/admin/students/nobody/reset-link", headers=ADMIN).status_code == 404


def test_change_name_and_email(client):
    _, other = sign_up(client, "Other")
    _, user = sign_up(client, "Ada")
    renamed = client.patch("/api/auth/me", json={"name": " Ada L ", "email": user["email"]})
    assert renamed.status_code == 200 and renamed.json()["user"]["name"] == "Ada L"
    new_email = "new-" + user["email"]
    assert client.patch("/api/auth/me", json={"name": "Ada", "email": new_email}).status_code == 403
    assert client.patch("/api/auth/me", json={"name": "Ada", "email": other["email"], "current_password": PASSWORD}).status_code == 409
    assert client.patch("/api/auth/me", json={"name": "Ada", "email": "nope", "current_password": PASSWORD}).status_code == 422
    assert client.patch("/api/auth/me", json={"name": "  ", "email": user["email"]}).status_code == 422
    assert client.patch("/api/auth/me", json={"name": "Ada", "email": new_email, "current_password": PASSWORD}).status_code == 200
    assert login(client, new_email).status_code == 200


def test_change_password_signs_out_other_devices(client):
    _, user = sign_up(client)
    phone = {"Authorization": f"Bearer {login(client, user['email']).json()['token']}"}
    wrong = client.post("/api/auth/password", json={"current_password": "nope", "new_password": "a brand new password"})
    assert wrong.status_code == 403
    assert client.post("/api/auth/password", json={"current_password": PASSWORD, "new_password": "a brand new password"}).status_code == 200
    assert client.get("/api/auth/me").status_code == 200
    assert client.get("/api/auth/me", headers=phone).status_code == 401
    assert login(client, user["email"]).status_code == 401

    phone = {"Authorization": f"Bearer {login(client, user['email'], 'a brand new password').json()['token']}"}
    assert client.post("/api/auth/logout-others").json() == {"signed_out": 1}
    assert client.get("/api/auth/me", headers=phone).status_code == 401
    assert client.get("/api/auth/me").status_code == 200


def test_export_and_delete_everything(client):
    _, user = sign_up(client, "Leaver")
    made = client.post("/api/trial/tutors", data={"subject": "Rocks"}, files={
        "file": ("rocks.txt", io.BytesIO(b"Igneous rocks form when magma cools and hardens into solid rock."), "text/plain")})
    assert made.status_code == 201, made.text
    tutor_id = made.json()["id"]
    sid = client.post("/api/chat/session/new", json={"tutor_id": tutor_id}).json()["session_id"]
    assert '"type": "done"' in client.post("/api/chat/open", json={"session_id": sid}).text

    data = client.get("/api/auth/export").json()
    assert data["account"]["email"] == user["email"]
    assert data["tutors"][0]["filename"] == "rocks.txt" and data["messages"] and data["progress"][0]["notes"]["points"]
    assert "password" not in str(data).lower() and "scrypt" not in str(data)

    with get_db() as db:
        path = db.execute("SELECT file_path FROM documents WHERE tutor_id = ?", (tutor_id,)).fetchone()["file_path"]
    assert vector_store.count(tutor_id) > 0
    assert client.post("/api/auth/delete", json={"password": "wrong"}).status_code == 403
    assert client.post("/api/auth/delete", json={"password": PASSWORD}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert login(client, user["email"]).status_code == 401
    assert vector_store.count(tutor_id) == 0
    with pytest.raises(FileNotFoundError):
        open(path)
    with get_db() as db:
        for table, column in (("tutors", "owner_id"), ("sessions", "user_id"), ("lesson_progress", "user_id"), ("usage_daily", "user_id"), ("auth_tokens", "user_id")):
            assert db.execute(f"SELECT COUNT(*) AS n FROM {table} WHERE {column} = ?", (user["id"],)).fetchone()["n"] == 0, table
        assert db.execute("SELECT COUNT(*) AS n FROM messages WHERE session_id = ?", (sid,)).fetchone()["n"] == 0


def test_repeated_wrong_passwords_are_slowed_down(client):
    _, user = sign_up(client)
    codes = [login(client, user["email"], f"guess {i}").status_code for i in range(9)]
    assert codes == [401] * 8 + [429]
    blocked = login(client, user["email"])
    assert blocked.status_code == 429 and int(blocked.headers["retry-after"]) > 0
    _, someone_else = sign_up(client)
    assert login(client, someone_else["email"]).status_code == 200, "one person's wrong guesses must not lock out others"

    ratelimit.reset_all()
    codes = [client.post("/api/admin/login", json={"password": f"guess {i}"}).status_code for i in range(9)]
    assert codes == [401] * 8 + [429]


def test_example_admin_password_only_works_on_the_same_machine(client, monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_PASSWORD", "admin123")
    outside = {"X-Forwarded-For": "203.0.113.9"}
    blocked = client.post("/api/admin/login", json={"password": "admin123"}, headers=outside)
    assert blocked.status_code == 403 and "ADMIN_PASSWORD" in blocked.json()["detail"]
    assert client.get("/api/admin/tutors", headers={**ADMIN, **outside}).status_code == 403
    assert client.post("/api/admin/login", json={"password": "admin123"}).status_code == 200
    monkeypatch.setattr(settings, "ADMIN_PASSWORD", "a private password")
    monkeypatch.setattr(settings, "ADMIN_TOKEN", "a-private-token")
    assert client.post("/api/admin/login", json={"password": "a private password"}, headers=outside).status_code == 200


def test_operator_sees_students_and_feedback(client):
    _, user = sign_up(client, '=HYPERLINK("http://x")')
    assert client.get("/api/admin/students").status_code == 401
    found = client.get("/api/admin/students", params={"search": user["email"]}, headers=ADMIN).json()
    assert found["total"] == 1 and found["students"][0]["email"] == user["email"] and "password_hash" not in found["students"][0]
    assert client.get("/api/admin/students", params={"search": "100%_"}, headers=ADMIN).json()["total"] == 0
    sheet = client.get("/api/admin/students.csv", headers=ADMIN)
    assert user["email"] in sheet.text and "'=HYPERLINK" in sheet.text, "names must not run as spreadsheet formulas"
    assert client.get("/api/admin/feedback", headers=ADMIN).status_code == 200


def test_health_and_security_headers(client, monkeypatch):
    ok = client.get("/api/health")
    assert ok.status_code == 200 and ok.json()["status"] == "healthy"
    assert ok.headers["x-content-type-options"] == "nosniff" and ok.headers["x-frame-options"] == "DENY"
    assert ok.headers["cache-control"] == "no-store" and client.get("/").headers["cache-control"] == "no-cache"

    from sqlalchemy.exc import OperationalError
    from app.api import health

    def down():
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))
    monkeypatch.setattr(health, "get_db", down)
    assert client.get("/api/health").status_code == 503


def test_email_is_sent_over_smtp(monkeypatch):
    calls = []

    class FakeSmtp:
        def __init__(self, host, port, timeout):
            calls.append((host, port))
        def __enter__(self):
            return self
        def __exit__(self, *_):
            return False
        def starttls(self, context):
            calls.append("tls")
        def login(self, user, password):
            calls.append(user)
        def send_message(self, message):
            calls.append((message["To"], message["Subject"], message.get_content().strip()))
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSmtp)
    for key, value in {"SMTP_HOST": "mail.example.com", "SMTP_USER": "me", "EMAIL_FROM": "a@example.com", "PUBLIC_URL": "https://x.example"}.items():
        monkeypatch.setattr(settings, key, value)
    assert mailer.enabled() and mailer.send("b@example.com", "Hi", "Hello")
    assert calls == [("mail.example.com", 587), "tls", "me", ("b@example.com", "Hi", "Hello")]
