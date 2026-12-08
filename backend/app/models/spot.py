from geoalchemy2 import Geometry
from sqlalchemy import CheckConstraint, Float, Identity, Integer, SmallInteger, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Spot(Base):
    """A cliff jumping spot found and rated by the GIS pipeline (gis/scripts/cliff_analysis.py).

    Text fields hold language-neutral codes (e.g. seabed = "sand"); the frontend translates them.
    """

    __tablename__ = "spots"
    __table_args__ = (
        CheckConstraint("safety BETWEEN 1 AND 3", name="safety_range"),
        CheckConstraint("difficulty BETWEEN 1 AND 5", name="difficulty_range"),
        CheckConstraint("area ~ '^[a-z0-9_]+$'", name="area_code"),
    )

    # Given by the database once and never changed, so links (/spot?id=42) and favourites stay valid.
    # scripts/import_spots.py keeps a spot's id when a new pipeline run finds it in the same place.
    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    # Which pipeline run the spot comes from, e.g. "east_coast" or "palma"; an import replaces one area.
    area: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    # The pipeline's own number (feature id in cliff_spots.gpkg). It changes between runs: for debugging only.
    source_id: Mapped[int | None] = mapped_column(Integer)

    # Geometry, lon/lat (WGS84). GeoAlchemy2 adds a spatial (GiST) index to each column.
    location = mapped_column(Geometry("POINT", srid=4326), nullable=False)  # where you jump from
    landing = mapped_column(Geometry("POINT", srid=4326), nullable=False)  # where you hit the water
    swim_route = mapped_column(Geometry("LINESTRING", srid=4326))  # swim to the exit

    # Verdict: safety 1 promising, 2 caution, 3 unsafe; difficulty 1 beginner .. 5 extreme.
    safety: Mapped[int] = mapped_column(SmallInteger, nullable=False, index=True)
    difficulty: Mapped[int] = mapped_column(SmallInteger, nullable=False, index=True)

    # Jump
    height_m: Mapped[float] = mapped_column(Float, nullable=False, index=True)
    clearance_m: Mapped[float | None] = mapped_column(Float)
    face_angle_deg: Mapped[float | None] = mapped_column(Float)
    run_up_m: Mapped[float | None] = mapped_column(Float)
    ledge_h_m: Mapped[float | None] = mapped_column(Float)
    crevasse_behind: Mapped[bool] = mapped_column(nullable=False, default=False)

    # Water
    min_depth_req_m: Mapped[float | None] = mapped_column(Float)
    depth_est_m: Mapped[float | None] = mapped_column(Float)  # conservative estimate
    depth_cal_m: Mapped[float | None] = mapped_column(Float)  # calibrated on ICESat-2
    # Codes as written by gis/scripts/cliff_analysis.py (SEABED_CODES, BOTTOM_CODES).
    seabed: Mapped[str | None] = mapped_column(Text)  # sand, rock_algae, ... unmapped
    bottom_visibility: Mapped[str | None] = mapped_column(Text)  # bright_sand_shallow, visible, ... unknown
    turbidity_fnu: Mapped[float | None] = mapped_column(Float)
    chl_mg_m3: Mapped[float | None] = mapped_column(Float)

    # Hazards at the entry (25 cm orthophoto and satellite)
    rocks_landing_m2: Mapped[float | None] = mapped_column(Float)
    ortho_rock_out_m2: Mapped[float | None] = mapped_column(Float)
    ortho_rock_base_m2: Mapped[float | None] = mapped_column(Float)
    ortho_foam_pct: Mapped[float | None] = mapped_column(Float)

    # Exit from the water
    exit_type: Mapped[str | None] = mapped_column(Text)  # low_rock, flat_shore, none
    exit_dist_m: Mapped[float | None] = mapped_column(Float)

    # Wave exposure
    facing_deg: Mapped[float | None] = mapped_column(Float)
    # Directions open to the sea, clockwise from north. open_deg is the total width: 0 = closed,
    # 360 = open all round; only in between are open_from_deg / open_to_deg set.
    open_deg: Mapped[float | None] = mapped_column(Float)
    open_from_deg: Mapped[float | None] = mapped_column(Float)
    open_to_deg: Mapped[float | None] = mapped_column(Float)
    open_mask: Mapped[str | None] = mapped_column(Text)  # 72 x 5 degrees, 1 = open sea
    exposure: Mapped[str | None] = mapped_column(Text)  # sheltered, moderate, exposed
    summer_calm_days_pct: Mapped[float | None] = mapped_column(Float)

    # Access (OpenStreetMap)
    walk_from_parking_m: Mapped[float | None] = mapped_column(Float)
    off_trail_m: Mapped[float | None] = mapped_column(Float)

    # [{"code": "rocks_at_entry", "severity": "danger", "values": {"area_m2": 16}}, ...]
    issues: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    # {"1": {"calm": 81.0, "rough": 12.0, "sst": 15.8, "foam": 7.0, "turb": 0.24}, ...}
    months: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    best_months: Mapped[list[int]] = mapped_column(ARRAY(SmallInteger), nullable=False, default=list)
