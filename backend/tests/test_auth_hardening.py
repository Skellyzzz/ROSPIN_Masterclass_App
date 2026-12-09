import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api import auth
from app.db.session import get_db
from app.main import app
from app.models import EmailSend, Favorite, LoginFailure, User, UserPreferences

PASSWORD = "password123"


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))  # for ON DELETE CASCADE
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


def sign_up(http: TestClient, email: str) -> dict[str, str]:
    data = {"first_name": "Ana", "last_name": "Pop", "email": email, "password": PASSWORD}
    response = http.post("/api/auth/register", json=data)
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']}"}


def log_in(http: TestClient, email: str, password: str) -> int:
    return http.post("/api/auth/login", json={"email": email, "password": password}).status_code


# ------------------------------------------------------------------ too many failed logins
def test_locks_one_email_after_five_failures(client):
    http, _ = client
    sign_up(http, "ana@example.com")
    sign_up(http, "ion@example.com")
    for _ in range(auth.MAX_FAILURES_PER_EMAIL):
        assert log_in(http, "ana@example.com", "wrong") == 401

    response = http.post("/api/auth/login", json={"email": "ana@example.com", "password": PASSWORD})
    assert response.status_code == 429  # even the right password, so guessing stops here
    assert response.headers["retry-after"] == "900"
    assert log_in(http, "ion@example.com", PASSWORD) == 200  # other accounts are not affected


def test_lock_ends_after_the_window(client):
    http, engine = client
    sign_up(http, "ana@example.com")
    for _ in range(auth.MAX_FAILURES_PER_EMAIL):
        log_in(http, "ana@example.com", "wrong")
    assert log_in(http, "ana@example.com", PASSWORD) == 429

    with Session(engine) as session:  # pretend 15 minutes went by
        session.execute(update(LoginFailure).values(created_at=LoginFailure.created_at - auth.FAILURE_WINDOW - timedelta(seconds=1)))
        session.commit()
    assert log_in(http, "ana@example.com", PASSWORD) == 200


def test_success_clears_the_count(client):
    http, _ = client
    sign_up(http, "ana@example.com")
    for _ in range(auth.MAX_FAILURES_PER_EMAIL - 1):
        log_in(http, "ana@example.com", "wrong")
    assert log_in(http, "ana@example.com", PASSWORD) == 200
    assert log_in(http, "ana@example.com", "wrong") == 401  # counting starts again from zero


def test_locks_one_address_trying_many_emails(client):
    http, _ = client
    sign_up(http, "ana@example.com")
    for i in range(auth.MAX_FAILURES_PER_IP):
        assert log_in(http, f"guess{i}@example.com", "wrong") == 401
    assert log_in(http, "ana@example.com", PASSWORD) == 429


def test_unknown_emails_count_too(client):
    http, _ = client
    for _ in range(auth.MAX_FAILURES_PER_EMAIL):
        assert log_in(http, "nobody@example.com", "wrong") == 401
    assert log_in(http, "nobody@example.com", "wrong") == 429


# ------------------------------------------------------------------ delete account
def test_delete_account(client):
    http, engine = client
    ana = sign_up(http, "ana@example.com")
    ion = sign_up(http, "ion@example.com")
    with Session(engine) as session:
        ana_id = session.scalar(select(User.id).where(User.email == "ana@example.com"))
        session.add_all([Favorite(user_id=ana_id, spot_id=1), UserPreferences(user_id=ana_id, level="beginner")])
        session.commit()

    assert http.request("DELETE", "/api/auth/me", json={"password": PASSWORD}).status_code == 401
    response = http.request("DELETE", "/api/auth/me", json={"password": "wrong"}, headers=ana)
    assert response.status_code == 400 and "wrong" not in response.text
    assert http.request("DELETE", "/api/auth/me", json={}, headers=ana).status_code == 400  # this account has a password

    assert http.request("DELETE", "/api/auth/me", json={"password": PASSWORD}, headers=ana).status_code == 204
    assert http.get("/api/auth/me", headers=ana).status_code == 401  # the token belongs to nobody now
    assert log_in(http, "ana@example.com", PASSWORD) == 401
    assert http.get("/api/auth/me", headers=ion).status_code == 200  # other accounts stay
    with Session(engine) as session:  # and the account's data went with it
        assert session.scalar(select(Favorite)) is None
        assert session.scalar(select(UserPreferences)) is None
    # The email can be used again.
    assert http.post("/api/auth/register", json={"first_name": "Ana", "last_name": "Pop", "email": "ana@example.com", "password": PASSWORD}).status_code == 201


def test_session_lasts_a_working_day_by_default():
    from app.core.config import Settings
    assert Settings.model_fields["jwt_access_token_minutes"].default == 480  # JWT_ACCESS_TOKEN_MINUTES overrides it
