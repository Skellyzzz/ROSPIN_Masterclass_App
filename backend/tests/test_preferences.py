import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.session import get_db
from app.main import app
from app.models import AuthSession, User, UserPreferences


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))  # for ON DELETE CASCADE
    User.__table__.create(engine)
    AuthSession.__table__.create(engine)
    UserPreferences.__table__.create(engine)

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client, engine
    app.dependency_overrides.clear()
    engine.dispose()


def sign_up(http: TestClient, email: str) -> dict[str, str]:
    data = {"first_name": "Ana", "last_name": "Pop", "email": email, "password": "password123"}
    response = http.post("/api/auth/register", json=data)
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']}"}


EMPTY = {"level": None, "max_height_m": None, "max_walk_m": None}


def test_needs_sign_in(client):
    http, _ = client
    assert http.get("/api/preferences").status_code == 401
    assert http.put("/api/preferences", json={}).status_code == 401


def test_empty_until_saved_then_replaced(client):
    http, _ = client
    ana = sign_up(http, "ana@example.com")
    assert http.get("/api/preferences", headers=ana).json() == EMPTY

    saved = {"level": "intermediate", "max_height_m": 12.5, "max_walk_m": 800}
    response = http.put("/api/preferences", json=saved, headers=ana)
    assert response.status_code == 200
    assert response.json() == saved
    assert http.get("/api/preferences", headers=ana).json() == saved

    # PUT replaces everything: a field left out goes back to "no limit".
    response = http.put("/api/preferences", json={"level": "advanced"}, headers=ana)
    assert response.json() == {**EMPTY, "level": "advanced"}
    assert http.get("/api/preferences", headers=ana).json() == {**EMPTY, "level": "advanced"}


@pytest.mark.parametrize("bad", [
    {"level": "expert"},
    {"max_height_m": 0},
    {"max_height_m": -3},
    {"max_height_m": 500},
    {"max_walk_m": -1},
    {"max_walk_m": "far"},
])
def test_rejects_invalid_values(client, bad):
    http, _ = client
    ana = sign_up(http, "ana@example.com")
    assert http.put("/api/preferences", json=bad, headers=ana).status_code == 422
    assert http.get("/api/preferences", headers=ana).json() == EMPTY


def test_users_see_only_their_own_and_go_with_the_user(client):
    http, engine = client
    ana = sign_up(http, "ana@example.com")
    ion = sign_up(http, "ion@example.com")
    http.put("/api/preferences", json={"level": "beginner"}, headers=ana)
    assert http.get("/api/preferences", headers=ion).json() == EMPTY

    with Session(engine) as session:
        session.delete(session.scalar(select(User).where(User.email == "ana@example.com")))
        session.commit()
        assert session.scalar(select(UserPreferences)) is None  # deleting an account deletes its preferences
