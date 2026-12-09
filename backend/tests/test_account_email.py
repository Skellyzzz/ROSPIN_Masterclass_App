"""Email confirmation and password reset: the emails are caught here instead of sent, and their links used."""
import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

import re
from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.session import get_db
from app.main import app
from app.models import EmailSend, LoginFailure, User
from app.services import account_emails

PASSWORD = "password123"


@pytest.fixture
def outbox(monkeypatch):
    sent: list[dict] = []
    monkeypatch.setattr(account_emails, "send_email",
                        lambda to, subject, text: sent.append({"to": to, "subject": subject, "text": text}) or True)
    return sent


@pytest.fixture
def client(outbox):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))
    for model in (User, LoginFailure, EmailSend):
        model.__table__.create(engine)

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client, engine
    app.dependency_overrides.clear()
    engine.dispose()


def link_token(email: dict, page: str) -> str:
    url = re.search(r"https?://\S+", email["text"]).group(0)
    assert url.startswith(f"{settings.frontend_url}/{page}?")
    return parse_qs(urlparse(url).query)["token"][0]


def register(http: TestClient, email: str = "ana@example.com") -> dict:
    response = http.post("/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": email, "password": PASSWORD})
    assert response.status_code == 201
    return response.json()


def bearer(body: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {body['token']}"}


# ------------------------------------------------------------------ confirmation
def test_sign_up_sends_a_confirmation_link_that_confirms(client, outbox):
    http, _ = client
    body = register(http)
    assert body["user"]["email_verified"] is False
    assert [m["to"] for m in outbox] == ["ana@example.com"]

    token = link_token(outbox[0], "verify-email")
    assert http.post("/api/auth/verify-email", json={"token": token}).status_code == 204
    assert http.get("/api/auth/me", headers=bearer(body)).json()["email_verified"] is True
    assert http.post("/api/auth/verify-email", json={"token": token}).status_code == 204  # opening it twice is fine


def test_resend_is_limited_and_stops_once_confirmed(client, outbox):
    http, _ = client
    headers = bearer(register(http))
    for _ in range(5):
        assert http.post("/api/auth/resend-verification", headers=headers).status_code == 204
    assert len(outbox) == account_emails.MAX_PER_HOUR  # sign-up + 2 resends, then nothing more this hour

    http.post("/api/auth/verify-email", json={"token": link_token(outbox[0], "verify-email")})
    outbox.clear()
    with Session(client[1]) as session:  # an hour later
        session.execute(update(EmailSend).values(created_at=EmailSend.created_at - timedelta(hours=2)))
        session.commit()
    http.post("/api/auth/resend-verification", headers=headers)
    assert outbox == []  # already confirmed: nothing to send


def test_bad_confirmation_links(client, outbox):
    http, _ = client
    body = register(http)
    token = link_token(outbox[0], "verify-email")
    secret = settings.jwt_secret.get_secret_value()
    claims = jwt.decode(token, secret, algorithms=["HS256"], options={"verify_aud": False})
    for bad in [
        "garbage",
        jwt.encode({**claims, "exp": claims["iat"] - 1}, secret, algorithm="HS256"),  # expired
        jwt.encode({**claims, "email": "other@example.com"}, secret, algorithm="HS256"),  # for another address
        jwt.encode(claims, "another-secret-that-is-long-enough-1234", algorithm="HS256"),  # forged
        body["token"],  # a login token is not a link
    ]:
        assert http.post("/api/auth/verify-email", json={"token": bad}).status_code == 400
    assert http.get("/api/auth/me", headers=bearer(body)).json()["email_verified"] is False


def test_a_link_is_not_a_login(client, outbox):
    http, _ = client
    register(http)
    token = link_token(outbox[0], "verify-email")
    assert http.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_strict_mode_blocks_login_until_confirmed(client, outbox, monkeypatch):
    http, _ = client
    register(http)
    monkeypatch.setattr(settings, "require_email_verification", True)
    login = {"email": "ana@example.com", "password": PASSWORD}
    assert http.post("/api/auth/login", json=login).status_code == 403
    http.post("/api/auth/verify-email", json={"token": link_token(outbox[0], "verify-email")})
    assert http.post("/api/auth/login", json=login).status_code == 200


# ------------------------------------------------------------------ password reset
def test_forgot_and_reset_password(client, outbox):
    http, _ = client
    old = register(http)
    outbox.clear()

    response = http.post("/api/auth/forgot-password", json={"email": "ANA@example.com"})
    assert response.status_code == 202
    token = link_token(outbox[0], "reset-password")

    response = http.post("/api/auth/reset-password", json={"token": token, "new_password": "brand-new-pass"})
    assert response.status_code == 200
    assert response.json()["user"]["email_verified"] is True  # the link proved the address
    assert http.get("/api/auth/me", headers=bearer(response.json())).status_code == 200  # signed in
    assert http.get("/api/auth/me", headers=bearer(old)).status_code == 401  # other sessions ended
    assert http.post("/api/auth/login", json={"email": "ana@example.com", "password": PASSWORD}).status_code == 401
    assert http.post("/api/auth/login", json={"email": "ana@example.com", "password": "brand-new-pass"}).status_code == 200
    # The link works once.
    again = http.post("/api/auth/reset-password", json={"token": token, "new_password": "another-pass-1"})
    assert again.status_code == 400


def test_forgot_password_does_not_reveal_accounts(client, outbox):
    http, _ = client
    register(http)
    outbox.clear()
    known = http.post("/api/auth/forgot-password", json={"email": "ana@example.com"})
    unknown = http.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    assert [m["to"] for m in outbox] == ["ana@example.com"]


def test_forgot_password_is_limited(client, outbox):
    http, _ = client
    register(http)
    outbox.clear()
    for _ in range(6):
        assert http.post("/api/auth/forgot-password", json={"email": "ana@example.com"}).status_code == 202
    assert len(outbox) == account_emails.MAX_PER_HOUR


def test_reset_clears_the_login_lock(client, outbox):
    http, _ = client
    register(http)
    for _ in range(6):
        http.post("/api/auth/login", json={"email": "ana@example.com", "password": "wrong"})
    assert http.post("/api/auth/login", json={"email": "ana@example.com", "password": PASSWORD}).status_code == 429
    outbox.clear()
    http.post("/api/auth/forgot-password", json={"email": "ana@example.com"})
    http.post("/api/auth/reset-password", json={"token": link_token(outbox[0], "reset-password"), "new_password": "brand-new-pass"})
    assert http.post("/api/auth/login", json={"email": "ana@example.com", "password": "brand-new-pass"}).status_code == 200


def test_reset_rejects_bad_input_without_echoing_it(client, outbox):
    http, _ = client
    register(http)
    outbox.clear()
    http.post("/api/auth/forgot-password", json={"email": "ana@example.com"})
    token = link_token(outbox[0], "reset-password")
    short = http.post("/api/auth/reset-password", json={"token": token, "new_password": "short"})
    assert short.status_code == 422 and "short" not in short.text
    verify_link = jwt.encode(
        {**jwt.decode(token, settings.jwt_secret.get_secret_value(), algorithms=["HS256"], options={"verify_aud": False}),
         "aud": "divespot-api:verify-email"}, settings.jwt_secret.get_secret_value(), algorithm="HS256")
    assert http.post("/api/auth/reset-password", json={"token": verify_link, "new_password": "brand-new-pass"}).status_code == 400

