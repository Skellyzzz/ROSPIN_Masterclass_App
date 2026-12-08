from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.spot import LEVEL_BY_SAFETY, SpotCollection, SpotDetail
from app.services import spots as spots_service

router = APIRouter(prefix="/spots", tags=["spots"])


def parse_bbox(bbox: str | None) -> tuple[float, float, float, float] | None:
    if bbox is None:
        return None
    try:
        min_lon, min_lat, max_lon, max_lat = (float(v) for v in bbox.split(","))
    except ValueError:
        raise HTTPException(422, "bbox must be four numbers: minLon,minLat,maxLon,maxLat")
    if not (-180 <= min_lon < max_lon <= 180 and -90 <= min_lat < max_lat <= 90):
        raise HTTPException(422, "bbox must be minLon,minLat,maxLon,maxLat with min < max, in degrees")
    return min_lon, min_lat, max_lon, max_lat


def parse_safety(safety: str | None) -> list[int] | None:
    if safety is None:
        return None
    codes = [c.strip() for c in safety.split(",") if c.strip()]
    unknown = [c for c in codes if c not in LEVEL_BY_SAFETY]
    if unknown:
        raise HTTPException(422, f"unknown safety {unknown}; use {sorted(LEVEL_BY_SAFETY)}")
    return [LEVEL_BY_SAFETY[c] for c in codes]


@router.get("", response_model=SpotCollection)
def list_spots(
    db: Annotated[Session, Depends(get_db)],
    area: Annotated[str | None, Query(
        pattern=r"^[a-z0-9_]+$", description="Only spots of this area", examples=["east_coast"],
    )] = None,
    bbox: Annotated[str | None, Query(
        description="Only spots inside this box: minLon,minLat,maxLon,maxLat", examples=["3.29,39.49,3.31,39.51"],
    )] = None,
    safety: Annotated[str | None, Query(
        description="Comma-separated: promising, caution, unsafe", examples=["promising,caution"],
    )] = None,
    difficulty_max: Annotated[int | None, Query(ge=1, le=5, description="1 beginner .. 5 extreme")] = None,
    height_min: Annotated[float | None, Query(ge=0, description="Metres")] = None,
    height_max: Annotated[float | None, Query(ge=0, description="Metres")] = None,
) -> SpotCollection:
    """All spots as GeoJSON points with the fields a map marker needs. Filters combine with AND."""
    if height_min is not None and height_max is not None and height_min > height_max:
        raise HTTPException(422, "height_min must not be greater than height_max")
    return spots_service.list_spots(
        db,
        area=area,
        bbox=parse_bbox(bbox),
        safety_levels=parse_safety(safety),
        difficulty_max=difficulty_max,
        height_min=height_min,
        height_max=height_max,
    )


@router.get("/{spot_id}", response_model=SpotDetail)
def get_spot(spot_id: int, db: Annotated[Session, Depends(get_db)]) -> SpotDetail:
    """Everything about one spot, for its sheet."""
    spot = spots_service.get_spot(db, spot_id)
    if spot is None:
        raise HTTPException(404, f"Spot {spot_id} not found")
    return spot
