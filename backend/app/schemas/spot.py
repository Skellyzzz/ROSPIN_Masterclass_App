"""Shapes of the /api/spots responses. Text values are codes; the frontend translates them."""
from typing import Literal

from pydantic import BaseModel

Safety = Literal["promising", "caution", "unsafe"]
SAFETY_BY_LEVEL: dict[int, Safety] = {1: "promising", 2: "caution", 3: "unsafe"}
LEVEL_BY_SAFETY: dict[Safety, int] = {v: k for k, v in SAFETY_BY_LEVEL.items()}

LonLat = tuple[float, float]


# ---------------------------------------------------------------- GET /api/spots (map)
class PointGeometry(BaseModel):
    type: Literal["Point"] = "Point"
    coordinates: LonLat


class SpotMapProperties(BaseModel):
    id: int
    area: str  # e.g. "east_coast", "palma"
    source_id: int | None  # the pipeline's number, unique within an area; known spots link to it
    safety: Safety
    difficulty: int  # 1 beginner .. 5 extreme
    height_m: float


class SpotFeature(BaseModel):
    type: Literal["Feature"] = "Feature"
    id: int
    geometry: PointGeometry
    properties: SpotMapProperties


class SpotCollection(BaseModel):
    """GeoJSON FeatureCollection with only what a map marker needs."""
    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[SpotFeature]


# ---------------------------------------------------------------- GET /api/spots/{id} (spot sheet)
class LineGeometry(BaseModel):
    type: Literal["LineString"] = "LineString"
    coordinates: list[LonLat]


class Issue(BaseModel):
    code: str  # e.g. "rocks_at_entry"
    severity: Literal["danger", "warning", "info"]
    values: dict[str, int | float]  # numbers for the translated sentence, e.g. {"area_m2": 16}


class Jump(BaseModel):
    height_m: float
    clearance_m: float | None  # horizontal distance from the lip to the water
    face_angle_deg: float | None
    run_up_m: float | None
    ledge_h_m: float | None
    crevasse_behind: bool


class Water(BaseModel):
    min_depth_req_m: float | None  # recommended minimum for this height
    depth_est_m: float | None  # conservative satellite estimate
    depth_cal_m: float | None  # calibrated on ICESat-2
    seabed: str | None  # sand, rock_algae, ...
    bottom_visibility: str | None  # bright_sand_shallow, visible, ...
    turbidity_fnu: float | None
    chl_mg_m3: float | None


class EntryHazards(BaseModel):
    rocks_landing_m2: float | None
    ortho_rock_out_m2: float | None
    ortho_rock_base_m2: float | None
    ortho_foam_pct: float | None


class Exit(BaseModel):
    type: str | None  # low_rock, flat_shore, none
    distance_m: float | None
    swim_route: LineGeometry | None


class Exposure(BaseModel):
    level: str | None  # sheltered, moderate, exposed
    facing_deg: float | None
    open_deg: float | None  # 0 = closed, 360 = open all round
    open_from_deg: float | None
    open_to_deg: float | None
    open_mask: str | None  # 72 x 5 degrees, "1" = open sea
    summer_calm_days_pct: float | None


class Access(BaseModel):
    walk_from_parking_m: float | None
    off_trail_m: float | None


class MonthConditions(BaseModel):
    calm: float | None  # % of days calm enough to jump
    rough: float | None  # % of rough days
    sst: float | None  # sea temperature, deg C
    foam: float | None  # % of Sentinel-2 scenes with foam
    turb: float | None  # median turbidity


class SpotDetail(BaseModel):
    id: int
    area: str
    # The pipeline's own number (cliff_spots.gpkg feature id). The 3D page links to a spot by it (#punct-<n>).
    source_id: int | None
    safety: Safety
    difficulty: int
    location: LonLat  # where you jump from
    landing: LonLat  # where you hit the water
    issues: list[Issue]
    jump: Jump
    water: Water
    entry_hazards: EntryHazards
    exit: Exit
    exposure: Exposure
    access: Access
    months: dict[int, MonthConditions]  # 1 = January
    best_months: list[int]
