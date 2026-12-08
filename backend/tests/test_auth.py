import os
from datetime import datetime, timedelta, timezone

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["CORS_ORIGINS"] = '["http://localhost:5173"]'
os.environ["JWT_SECRET"] = "test-secret-not-for-production-1234567890"

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.security import password_hash
from app.db.session import get_db
from app.main import app
from app.models import AuthSession, LoginFailure, User


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    User.__table__.create(engine)
    AuthSession.__table__.create(engine)
    LoginFailure.__table__.create(engine)

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client, engine
    app.dependency_overrides.clear()
    engine.dispose()


def test_registration_duplicate_and_login(client):
    http, engine = client
    data = {"first_name": " Ana ", "last_name": "Pop", "email": "ANA@example.com", "password": "password123"}
    response = http.post("/api/auth/register", json=data)
    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"user", "token", "token_type"}
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "Secure" in response.headers["set-cookie"]
    assert "Path=/api/auth" in response.headers["set-cookie"]
    assert body["user"]["email"] == "ana@example.com"
    assert body["user"]["first_name"] == "Ana"
    assert body["token_type"] == "bearer"
    assert "password_hash" not in body["user"]
    with Session(engine) as session:
        user = session.scalar(select(User))
        assert user.password_hash != data["password"]
        assert password_hash.verify(data["password"], user.password_hash)
    assert http.post("/api/auth/register", json=data).status_code == 409
    response = http.post("/api/auth/login", json={"email": "ana@example.com", "password": data["password"]})
    assert response.status_code == 200
    assert set(response.json()) == {"user", "token", "token_type"}
    for email, password in [("ana@example.com", "wrong"), ("other@example.com", "password123")]:
        assert http.post("/api/auth/login", json={"email": email, "password": password}).status_code == 401


def test_bearer_tokens(client):
    http, _ = client
    data = {"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": "password123"}
    body = http.post("/api/auth/register", json=data).json()
    response = http.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert response.status_code == 200
    assert response.json() == body["user"]
    now = datetime.now(timezone.utc)
    secret = settings.jwt_secret.get_secret_value()
    user_id = str(body["user"]["id"])
    expired = jwt.encode({"sub": user_id, "ver": 0, "iat": now - timedelta(hours=2), "exp": now - timedelta(hours=1)}, secret, algorithm="HS256")
    unknown = jwt.encode({"sub": "99999", "ver": 0, "iat": now, "exp": now + timedelta(minutes=5)}, secret, algorithm="HS256")
    wrong_signature = jwt.encode({"sub": user_id, "ver": 0, "iat": now, "exp": now + timedelta(minutes=5)}, "wrong-secret-which-is-long-enough", algorithm="HS256")
    no_version = jwt.encode({"sub": user_id, "iat": now, "exp": now + timedelta(minutes=5)}, secret, algorithm="HS256")
    old_version = jwt.encode({"sub": user_id, "ver": -1, "iat": now, "exp": now + timedelta(minutes=5)}, secret, algorithm="HS256")
    tokens = ["invalid", expired, unknown, wrong_signature, no_version, old_version]
    for headers in [{}, {"Authorization": "Basic abc"}, *({"Authorization": f"Bearer {token}"} for token in tokens)]:
        response = http.get("/api/auth/me", headers=headers)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"


def test_user_model_registered_for_migrations():
    import app.models
    assert "User" in app.models.__all__


def test_update_profile(client):
    http, _ = client
    body = http.post("/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": "password123"}).json()
    headers = {"Authorization": f"Bearer {body['token']}"}
    assert http.patch("/api/auth/me", json={"first_name": "Other"}).status_code == 401
    response = http.patch("/api/auth/me", headers=headers, json={"first_name": "  Maria  ", "last_name": "  Ionescu "})
    assert response.status_code == 200
    assert response.json() == {**body["user"], "first_name": "Maria", "last_name": "Ionescu"}
    response = http.patch("/api/auth/me", headers=headers, json={"first_name": " Ana "})
    assert response.json()["last_name"] == "Ionescu"
    for data in [{"first_name": "  "}, {"last_name": "x" * 101}, {"first_name": None}]:
        assert http.patch("/api/auth/me", headers=headers, json=data).status_code == 422
    assert http.get("/api/auth/me", headers=headers).json()["first_name"] == "Ana"


def test_change_password(client):
    http, engine = client
    body = http.post("/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": "password123"}).json()
    headers = {"Authorization": f"Bearer {body['token']}"}
    payload = {"current_password": "password123", "new_password": "newpassword123"}
    assert http.post("/api/auth/change-password", json=payload).status_code == 401
    response = http.post("/api/auth/change-password", headers=headers, json={**payload, "new_password": "short"})
    assert response.status_code == 422
    assert "short" not in response.text and payload["current_password"] not in response.text
    response = http.post("/api/auth/change-password", headers=headers, json={**payload, "current_password": "wrong"})
    assert response.status_code == 400
    assert "wrong" not in response.text and payload["new_password"] not in response.text
    response = http.post("/api/auth/change-password", headers=headers, json=payload)
    assert response.status_code == 200
    assert set(response.json()) == {"user", "token", "token_type"}
    assert "password_hash" not in response.text and payload["new_password"] not in response.text
    # Every older token stops working; the new one keeps this session signed in.
    assert http.get("/api/auth/me", headers=headers).status_code == 401
    assert http.get("/api/auth/me", headers={"Authorization": f"Bearer {response.json()['token']}"}).status_code == 200
    assert http.post("/api/auth/login", json={"email": "ana@example.com", "password": "password123"}).status_code == 401
    assert http.post("/api/auth/login", json={"email": "ana@example.com", "password": "newpassword123"}).status_code == 200
    with Session(engine) as session:
        user = session.scalar(select(User))
        assert user.password_hash != payload["new_password"]
        assert password_hash.verify(payload["new_password"], user.password_hash)


def test_refresh_rotation_logout_and_expiry(client):
    http, engine = client
    response = http.post("/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": "password123"})
    old_refresh = response.cookies["refresh_token"]
    origin = {"Origin": "http://localhost:5173"}
    with Session(engine) as session:
        stored = session.scalar(select(AuthSession))
        assert stored.token_hash != old_refresh
        expiry = stored.expires_at
        assert timedelta(hours=7, minutes=59) < expiry - datetime.now(timezone.utc).replace(tzinfo=None) <= timedelta(hours=8)
    assert http.post("/api/auth/refresh", headers=origin).status_code == 401  # Secure cookies are not sent over HTTP
    rotated = http.post("https://testserver/api/auth/refresh", headers=origin)
    assert rotated.status_code == 200
    new = rotated.json()
    new_refresh = rotated.cookies["refresh_token"]
    assert new_refresh != old_refresh
    assert set(new) == {"user", "token", "token_type"}
    assert http.post("https://testserver/api/auth/refresh", headers={**origin, "Cookie": f"refresh_token={old_refresh}"}).status_code == 401
    with Session(engine) as session:
        assert session.scalar(select(AuthSession)).expires_at == expiry
    assert http.post("https://testserver/api/auth/logout", headers=origin).status_code == 204
    assert http.get("/api/auth/me", headers={"Authorization": f"Bearer {new['token']}"}).status_code == 401
    assert http.post("https://testserver/api/auth/refresh", headers={**origin, "Cookie": f"refresh_token={new_refresh}"}).status_code == 401


def test_refresh_expiry_and_password_change_revocation(client):
    http, engine = client
    response = http.post("/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": "password123"})
    body = response.json()
    old_refresh = response.cookies["refresh_token"]
    headers = {"Authorization": f"Bearer {body['token']}"}
    response = http.post("/api/auth/change-password", headers=headers, json={"current_password": "password123", "new_password": "newpassword123"})
    changed = response.json()
    origin = {"Origin": "http://localhost:5173"}
    assert http.post("https://testserver/api/auth/refresh", headers={**origin, "Cookie": f"refresh_token={old_refresh}"}).status_code == 401
    with Session(engine) as session:
        session.execute(update(AuthSession).values(expires_at=datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(seconds=1)))
        session.commit()
    assert http.post("https://testserver/api/auth/refresh", headers=origin).status_code == 401
    assert http.get("/api/auth/me", headers={"Authorization": f"Bearer {changed['token']}"}).status_code == 401


def test_cookie_endpoints_require_allowed_origin(client):
    http, _ = client
    http.post("https://testserver/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": "password123"})
    for path in ("refresh", "logout"):
        for headers in ({}, {"Origin": "https://evil.example"}, {"Origin": "null"}):
            assert http.post(f"https://testserver/api/auth/{path}", headers=headers).status_code == 403
    assert http.post("https://testserver/api/auth/refresh", headers={"Origin": "http://localhost:5173"}).status_code == 200