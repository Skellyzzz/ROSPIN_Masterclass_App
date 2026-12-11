"""The importer keeps spot ids across pipeline runs and areas. Needs PostGIS: see tests/test_favorites.py
for TEST_DATABASE_URL; without it only the matching tests run."""
import json
import os
import sys

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("CORS_ORIGINS", '["http://localhost:5173"]')
os.environ.setdefault("JWT_SECRET", "test-secret-not-for-production-1234567890")

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
from app.models import EmailSend, Favorite, Spot, User
from scripts import import_spots
from scripts.import_spots import distance_m, match

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
needs_postgis = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL (a PostGIS database) is not set")

# About 1.1 m per 0.00001 degree of latitude.
BASE = (3.3000, 39.5000)


def shifted(metres_north: float, metres_east: float = 0.0) -> tuple[float, float]:
    return (BASE[0] + metres_east / 85_900, BASE[1] + metres_north / 111_200)


def test_distance():
    assert distance_m(BASE, shifted(100)) == pytest.approx(100, rel=0.01)
    assert distance_m(BASE, shifted(0, 100)) == pytest.approx(100, rel=0.01)


def test_match_pairs_closest_first_and_once():
    old = {7: shifted(0), 8: shifted(50)}
    new = [shifted(52), shifted(3), shifted(4), shifted(500)]
    # 8 goes to the spot 2 m away; 7 to the one 3 m away, not the one 4 m away; the far one is new.
    assert match(new, old, max_m=10) == {0: 8, 1: 7}


def test_block_edge_warning_is_a_known_code():
    # cliff_analysis.py writes it when a swim-route search reaches the edge of a processing block
    issue = {"code": "exit_may_be_farther", "severity": "warning", "values": {}}
    assert import_spots.check_issues([issue]) == [issue]
    with pytest.raises(import_spots.UnknownCode):
        import_spots.check_issues([{"code": "not_a_code", "severity": "warning", "values": {}}])


def feature(source_id: int, lon_lat: tuple[float, float], safety: int = 1) -> dict:
    return {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": list(lon_lat)},
        "properties": {
            "id": source_id, "landing": list(lon_lat), "safety": safety, "difficulty": 2, "height_m": 6.0,
            "issue_codes": [],
        },
    }


@pytest.fixture
def db(monkeypatch, tmp_path):
    engine = create_engine(TEST_DATABASE_URL)
    tables = [Spot.__table__, User.__table__, Favorite.__table__, EmailSend.__table__]
    Base.metadata.drop_all(engine, tables=tables)
    Base.metadata.create_all(engine, tables=tables)
    monkeypatch.setattr(import_spots, "SessionLocal", sessionmaker(bind=engine))

    def run(area: str, features: list[dict], *extra: str) -> None:
        path = tmp_path / f"{area}.geojson"
        path.write_text(json.dumps({"type": "FeatureCollection", "features": features}), encoding="utf-8")
        monkeypatch.setattr(sys, "argv", ["import_spots", "--area", area, str(path), *extra])
        import_spots.main()

    with Session(engine) as session:
        yield session, run
    Base.metadata.drop_all(engine, tables=tables)
    engine.dispose()


def ids_by_source(session: Session, area: str) -> dict[int, int]:
    session.expire_all()
    return dict(session.execute(select(Spot.source_id, Spot.id).where(Spot.area == area)).all())


@needs_postgis
def test_rerun_keeps_ids(db):
    session, run = db
    run("east_coast", [feature(1, shifted(0)), feature(2, shifted(100)), feature(3, shifted(200))])
    first = ids_by_source(session, "east_coast")

    # The next pipeline run finds one more spot first (so its numbers shift), moves the others a few metres,
    # rates one differently, and no longer finds the one at 200 m.
    run("east_coast", [feature(1, shifted(300)), feature(2, shifted(2), safety=3), feature(3, shifted(103))])
    second = ids_by_source(session, "east_coast")

    assert second[2] == first[1]  # same place, same id, although the pipeline now calls it 2
    assert second[3] == first[2]
    assert second[1] not in first.values()  # the new spot got a new id
    assert first[3] not in second.values()  # the spot no longer found is gone
    assert session.get(Spot, first[1]).safety == 3  # and the kept spot has the new rating


@needs_postgis
def test_areas_do_not_touch_each_other(db):
    session, run = db
    run("east_coast", [feature(1, shifted(0)), feature(2, shifted(100))])
    east = ids_by_source(session, "east_coast")
    run("palma", [feature(1, shifted(0, 50_000)), feature(2, shifted(100, 50_000))])
    palma = ids_by_source(session, "palma")

    assert ids_by_source(session, "east_coast") == east  # importing Palma left the east coast alone
    assert set(palma.values()).isdisjoint(east.values())  # both start at 1 in the pipeline, ids differ
    run("palma", [])
    assert ids_by_source(session, "palma") == {}
    assert ids_by_source(session, "east_coast") == east


@needs_postgis
def test_new_ids_continue_after_existing_ones(db):
    session, run = db
    session.add(Spot(id=133, area="east_coast", location="SRID=4326;POINT(3 39)", landing="SRID=4326;POINT(3 39)",
                     safety=1, difficulty=1, height_m=5, crevasse_behind=False, issues=[], months={}, best_months=[]))
    session.commit()
    # What the migration does for the spots that already exist.
    session.execute(select(func.setval(func.pg_get_serial_sequence("spots", "id"), 134, False)))
    session.commit()
    run("palma", [feature(1, shifted(0, 50_000))])
    assert ids_by_source(session, "palma") == {1: 134}


@needs_postgis
def test_dry_run_changes_nothing(db, capsys):
    session, run = db
    run("east_coast", [feature(1, shifted(0))])
    before = ids_by_source(session, "east_coast")
    run("east_coast", [feature(1, shifted(500))], "--dry-run")
    assert ids_by_source(session, "east_coast") == before
    assert "kept 0 spot(s) (same id), added 1, removed 1" in capsys.readouterr().out


@needs_postgis
def test_spot_sheet_gives_the_pipeline_number(db):
    # The 3D prototype links to a spot by the pipeline's number (#punct-<source_id>), not by the database id.
    from app.services.spots import get_spot
    session, run = db
    run("east_coast", [feature(1, shifted(0)), feature(2, shifted(100))])
    run("east_coast", [feature(1, shifted(300)), feature(2, shifted(2))])  # numbers shift; ids stay
    for source_id, spot_id in ids_by_source(session, "east_coast").items():
        assert get_spot(session, spot_id).source_id == source_id


@needs_postgis
def test_map_list_gives_area_and_pipeline_number(db):
    # Known spots link to an app spot by area + source_id: the same source_id can exist in two areas.
    from app.services.spots import list_spots
    session, run = db
    run("east_coast", [feature(13, shifted(0)), feature(14, shifted(100))])
    run("porto_cristo", [feature(13, shifted(5000))])
    by_key = {(f.properties.area, f.properties.source_id): f.id for f in list_spots(session).features}
    assert by_key == {("east_coast", 13): ids_by_source(session, "east_coast")[13],
                      ("east_coast", 14): ids_by_source(session, "east_coast")[14],
                      ("porto_cristo", 13): ids_by_source(session, "porto_cristo")[13]}
