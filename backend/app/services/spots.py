"""Database queries for spots, turned into the response shapes in app/schemas/spot.py."""
import json

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models import Spot
from app.schemas.spot import (
    SAFETY_BY_LEVEL,
    Access,
    EntryHazards,
    Exit,
    Exposure,
    Jump,
    LineGeometry,
    SpotCollection,
    SpotDetail,
    SpotFeature,
    SpotMapProperties,
    Water,
)


def list_spots(
    db: Session,
    *,
    area: str | None = None,
    bbox: tuple[float, float, float, float] | None = None,
    safety_levels: list[int] | None = None,
    difficulty_max: int | None = None,
    height_min: float | None = None,
    height_max: float | None = None,
) -> SpotCollection:
    query = map_query().order_by(Spot.id)
    if area is not None:
        query = query.where(Spot.area == area)
    if bbox is not None:
        # && compares bounding boxes, which uses the spatial index; for points that is exact.
        query = query.where(Spot.location.op("&&")(func.ST_MakeEnvelope(*bbox, 4326)))
    if safety_levels:
        query = query.where(Spot.safety.in_(safety_levels))
    if difficulty_max is not None:
        query = query.where(Spot.difficulty <= difficulty_max)
    if height_min is not None:
        query = query.where(Spot.height_m >= height_min)
    if height_max is not None:
        query = query.where(Spot.height_m <= height_max)
    return to_collection(db, query)


def map_query() -> Select:
    """The columns a map marker needs; add filters and an order, then pass it to to_collection."""
    return select(
        Spot.id,
        Spot.area,
        Spot.source_id,
        Spot.safety,
        Spot.difficulty,
        Spot.height_m,
        func.ST_X(Spot.location).label("lon"),
        func.ST_Y(Spot.location).label("lat"),
    )


def to_collection(db: Session, query: Select) -> SpotCollection:
    return SpotCollection(features=[
        SpotFeature(
            id=row.id,
            geometry={"coordinates": (row.lon, row.lat)},
            properties=SpotMapProperties(
                id=row.id, area=row.area, source_id=row.source_id, safety=SAFETY_BY_LEVEL[row.safety], difficulty=row.difficulty,
                height_m=row.height_m,
            ),
        )
        for row in db.execute(query)
    ])


def get_spot(db: Session, spot_id: int) -> SpotDetail | None:
    row = db.execute(
        select(
            Spot,
            func.ST_X(Spot.location).label("lon"),
            func.ST_Y(Spot.location).label("lat"),
            func.ST_X(Spot.landing).label("landing_lon"),
            func.ST_Y(Spot.landing).label("landing_lat"),
            func.ST_AsGeoJSON(Spot.swim_route).label("swim_geojson"),
        ).where(Spot.id == spot_id)
    ).one_or_none()
    if row is None:
        return None
    s: Spot = row.Spot
    swim = json.loads(row.swim_geojson) if row.swim_geojson else None

    return SpotDetail(
        id=s.id,
        area=s.area,
        source_id=s.source_id,
        safety=SAFETY_BY_LEVEL[s.safety],
        difficulty=s.difficulty,
        location=(row.lon, row.lat),
        landing=(row.landing_lon, row.landing_lat),
        issues=s.issues,
        jump=Jump(
            height_m=s.height_m, clearance_m=s.clearance_m, face_angle_deg=s.face_angle_deg,
            run_up_m=s.run_up_m, ledge_h_m=s.ledge_h_m, crevasse_behind=s.crevasse_behind,
        ),
        water=Water(
            min_depth_req_m=s.min_depth_req_m, depth_est_m=s.depth_est_m, depth_cal_m=s.depth_cal_m,
            seabed=s.seabed, bottom_visibility=s.bottom_visibility,
            turbidity_fnu=s.turbidity_fnu, chl_mg_m3=s.chl_mg_m3,
        ),
        entry_hazards=EntryHazards(
            rocks_landing_m2=s.rocks_landing_m2, ortho_rock_out_m2=s.ortho_rock_out_m2,
            ortho_rock_base_m2=s.ortho_rock_base_m2, ortho_foam_pct=s.ortho_foam_pct,
        ),
        exit=Exit(
            type=s.exit_type, distance_m=s.exit_dist_m,
            swim_route=LineGeometry(coordinates=swim["coordinates"]) if swim else None,
        ),
        exposure=Exposure(
            level=s.exposure, facing_deg=s.facing_deg, open_deg=s.open_deg,
            open_from_deg=s.open_from_deg, open_to_deg=s.open_to_deg, open_mask=s.open_mask,
            summer_calm_days_pct=s.summer_calm_days_pct,
        ),
        access=Access(walk_from_parking_m=s.walk_from_parking_m, off_trail_m=s.off_trail_m),
        months=s.months,
        best_months=s.best_months,
    )
