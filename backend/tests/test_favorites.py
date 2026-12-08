"""Favourites need PostGIS (spot coordinates come from ST_X/ST_Y), so these tests run against a real
PostGIS database given in TEST_DATABASE_URL, and are skipped without one. Use a database of its own:
the tests drop and recreate the spots, users and favorites tables in it.

    docker compose up -d
    docker exec divespot-db createdb -U divespot divespot_test
    docker exec divespot-db psql -U divespot -d divespot_test -c "CREATE EXTENSION IF NOT EXISTS postgis"
    $env:TEST_DATABASE_URL = "postgresql+psycopg://divespot:<password>@localhost:5433/divespot_test"
    pytest tests/test_favorites.py
"""
import os

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, select
from sqlalchemy.orm import Session

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import AuthSession, Favorite, Spot, User

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL (a PostGIS database) is not set")


def make_spot(spot_id: int, lon: float = 3.3, lat: float = 39.5) -> Spot:
    point = f"SRID=4326;POINT({lon} {lat})"
    return Spot(
        id=spot_id, area="east_coast", location=point, landing=point, safety=1, difficulty=2, height_m=5.0,
        crevasse_behind=False, issues=[], months={}, best_months=[],
    )


@pytest.fixture
def client():
    engine = create_engine(TEST_DATABASE_URL)
    tables = [Spot.__table__, User.__table__, Favorite.__table__, AuthSession.__table__]
    Base.metadata.drop_all(engine, tables=tables)
    Base.metadata.create_all(engine, tables=tables)
    with Session(engine) as session:
        session.add_all([make_spot(1), make_spot(2, 3.31, 39.51), make_spot(3)])
        session.commit()

    def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client, engine
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine, tables=tables)
    engine.dispose()


def sign_up(http: TestClient, email: str) -> dict[str, str]:
    data = {"first_name": "Ana", "last_name": "Pop", "email": email, "password": "password123"}
    response = http.post("/api/auth/register", json=data)
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']}"}


def favorite_ids(http: TestClient, headers: dict[str, str]) -> list[int]:
    response = http.get("/api/favorites", headers=headers)
    assert response.status_code == 200
    return [feature["id"] for feature in response.json()["features"]]


def test_needs_sign_in(client):
    http, _ = client
    assert http.get("/api/favorites").status_code == 401
    assert http.put("/api/favorites/1").status_code == 401
    assert http.delete("/api/favorites/1").status_code == 401


def test_add_list_and_remove(client):
    http, _ = client
    ana = sign_up(http, "ana@example.com")
    assert favorite_ids(http, ana) == []

    assert http.put("/api/favorites/1", headers=ana).status_code == 204
    assert http.put("/api/favorites/2", headers=ana).status_code == 204
    assert http.put("/api/favorites/2", headers=ana).status_code == 204  # saving twice changes nothing
    assert favorite_ids(http, ana) == [2, 1]  # most recently saved first

    body = http.get("/api/favorites", headers=ana).json()
    spots = http.get("/api/spots").json()
    assert body["features"][0] == next(f for f in spots["features"] if f["id"] == 2)  # same shape as the map

    assert http.delete("/api/favorites/2", headers=ana).status_code == 204
    assert http.delete("/api/favorites/2", headers=ana).status_code == 204  # removing twice changes nothing
    assert favorite_ids(http, ana) == [1]


def test_unknown_spot(client):
    http, _ = client
    ana = sign_up(http, "ana@example.com")
    assert http.put("/api/favorites/999", headers=ana).status_code == 404
    assert favorite_ids(http, ana) == []


def test_users_see_only_their_own(client):
    http, _ = client
    ana = sign_up(http, "ana@example.com")
    ion = sign_up(http, "ion@example.com")
    http.put("/api/favorites/1", headers=ana)
    http.put("/api/favorites/3", headers=ion)
    assert favorite_ids(http, ana) == [1]
    assert favorite_ids(http, ion) == [3]
    http.delete("/api/favorites/3", headers=ana)  # someone else's favourite is not touched
    assert favorite_ids(http, ion) == [3]


def test_survive_spot_reimport_and_go_with_the_user(client):
    http, engine = client
    ana = sign_up(http, "ana@example.com")
    http.put("/api/favorites/1", headers=ana)

    # A spot a new pipeline run no longer finds is deleted, and comes back with its id if it is found again.
    with Session(engine) as session:
        session.execute(delete(Spot))
        session.commit()
        assert favorite_ids(http, ana) == []  # a spot that is gone is not listed
        session.add(make_spot(1))
        session.commit()
    assert favorite_ids(http, ana) == [1]

    with Session(engine) as session:
        session.delete(session.scalar(select(User)))
        session.commit()
        assert session.scalar(select(Favorite)) is None  # deleting an account deletes its favourites
