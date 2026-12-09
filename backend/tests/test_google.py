"""Google sign-in, both halves: the verifier function (google_verify/) and POST /api/auth/google.
Google is replaced by an RSA key made here, so the tests need no internet and no Google account."""
import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

import json
import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.session import get_db
from app.main import app
from app.models import EmailSend, Favorite, LoginFailure, User, UserPreferences
from google_verify import verify

CLIENT_ID = "test-client.apps.googleusercontent.com"
SECRET = "assertion-secret-for-tests-only-0123456789"
GOOGLE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture(autouse=True)
def fake_google(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setenv("GOOGLE_ASSERTION_SECRET", SECRET)
    keys = SimpleNamespace(get_signing_key_from_jwt=lambda token: SimpleNamespace(key=GOOGLE_KEY.public_key()))
    monkeypatch.setattr(verify, "_google_keys", keys)
    monkeypatch.setattr(settings, "google_assertion_secret", SecretStr(SECRET))


def google_token(**overrides) -> str:
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com", "aud": CLIENT_ID, "sub": "google-123",
        "email": "Ana.Pop@gmail.com", "email_verified": True, "given_name": "Ana", "family_name": "Pop",
        "iat": now, "exp": now + 3600, **overrides,
    }
    return jwt.encode({k: v for k, v in claims.items() if v is not None}, GOOGLE_KEY, algorithm="RS256")


def call_verifier(body: str, method: str = "POST") -> dict:
    return verify.handler({"requestContext": {"http": {"method": method}}, "body": body})


# ------------------------------------------------------------------ the verifier function
def test_verifier_turns_a_google_token_into_an_assertion():
    response = call_verifier(json.dumps({"credential": google_token()}))
    assert response["statusCode"] == 200
    claims = jwt.decode(json.loads(response["body"])["assertion"], SECRET, algorithms=["HS256"],
                        audience=verify.ASSERTION_AUDIENCE)
    assert claims["sub"] == "google-123"
    assert claims["email"] == "ana.pop@gmail.com"
    assert claims["exp"] - claims["iat"] == verify.ASSERTION_SECONDS


@pytest.mark.parametrize("bad", [
    {"aud": "another-app.apps.googleusercontent.com"},  # made for someone else's app
    {"iss": "https://evil.example.com"},
    {"exp": int(time.time()) - 10},
    {"email_verified": False},
    {"email_verified": None},
    {"email": None},
])
def test_verifier_rejects_bad_google_tokens(bad):
    assert call_verifier(json.dumps({"credential": google_token(**bad)}))["statusCode"] == 401


def test_verifier_rejects_other_signatures_and_garbage():
    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    forged = jwt.encode(jwt.decode(google_token(), options={"verify_signature": False}), other_key, algorithm="RS256")
    for body in [json.dumps({"credential": forged}), json.dumps({"credential": ""}), json.dumps({}), "not json", "[]"]:
        assert call_verifier(body)["statusCode"] == 401
    assert call_verifier("{}", method="GET")["statusCode"] == 405


# ------------------------------------------------------------------ POST /api/auth/google
@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))
    for model in (User, LoginFailure, EmailSend, Favorite, UserPreferences):
        model.__table__.create(engine)

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client, engine
    app.dependency_overrides.clear()
    engine.dispose()


def assertion(**overrides) -> str:
    return verify.assertion_for(google_token(**overrides))


def sign_in(http: TestClient, value: str):
    return http.post("/api/auth/google", json={"assertion": value})


def test_first_sign_in_creates_the_account_then_finds_it(client):
    http, engine = client
    response = sign_in(http, assertion())
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email"] == "ana.pop@gmail.com"
    assert (body["user"]["first_name"], body["user"]["last_name"]) == ("Ana", "Pop")
    assert body["user"]["email_verified"] is True  # Google verified the address
    assert body["user"]["has_password"] is False  # so the site asks no password to delete it
    me = http.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200

    # Same Google person again, even after changing the Gmail address: same account.
    again = sign_in(http, assertion(email="new.address@gmail.com"))
    assert again.json()["user"]["id"] == body["user"]["id"]
    with Session(engine) as session:
        user = session.scalar(select(User))
        assert user.google_sub == "google-123" and user.password_hash is None
        assert session.scalar(select(User).where(User.id != user.id)) is None


def test_links_an_account_made_with_a_password(client):
    http, engine = client
    data = {"first_name": "Ana", "last_name": "Pop", "email": "ana.pop@gmail.com", "password": "password123"}
    registered = http.post("/api/auth/register", json=data).json()["user"]
    assert registered["email_verified"] is False
    linked = sign_in(http, assertion()).json()["user"]
    assert linked["id"] == registered["id"]
    assert linked["email_verified"] is True  # signing in with Google confirms the address
    # The password keeps working too.
    assert http.post("/api/auth/login", json={"email": data["email"], "password": data["password"]}).status_code == 200


def test_email_taken_by_another_google_account(client):
    http, _ = client
    sign_in(http, assertion())
    assert sign_in(http, assertion(sub="google-999")).status_code == 409


def test_rejects_bad_assertions(client):
    http, _ = client
    now = int(time.time())
    good = {"sub": "google-123", "email": "ana@gmail.com", "aud": verify.ASSERTION_AUDIENCE, "iat": now, "exp": now + 60}
    for value in [
        "garbage",
        jwt.encode(good, "some-other-secret-that-is-long-enough-123", algorithm="HS256"),  # not from our verifier
        jwt.encode({**good, "aud": "something-else"}, SECRET, algorithm="HS256"),
        jwt.encode({**good, "exp": now - 1}, SECRET, algorithm="HS256"),
        jwt.encode({**good, "email": ""}, SECRET, algorithm="HS256"),
    ]:
        assert sign_in(http, value).status_code == 401


def test_off_without_a_secret(client, monkeypatch):
    http, _ = client
    monkeypatch.setattr(settings, "google_assertion_secret", None)
    assert sign_in(http, assertion()).status_code == 503


def test_google_only_account_has_no_password(client):
    http, _ = client
    token = sign_in(http, assertion()).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    # No password to log in with or to change...
    assert http.post("/api/auth/login", json={"email": "ana.pop@gmail.com", "password": "anything"}).status_code == 401
    change = {"current_password": "anything", "new_password": "newpassword123"}
    assert http.post("/api/auth/change-password", json=change, headers=headers).status_code == 400
    # ...and deleting it needs none.
    assert http.request("DELETE", "/api/auth/me", json={}, headers=headers).status_code == 204
    assert http.get("/api/auth/me", headers=headers).status_code == 401
