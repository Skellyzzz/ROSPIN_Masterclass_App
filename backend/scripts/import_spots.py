"""Load the jump spots exported by the GIS pipeline into the spots table.

Run from the backend/ folder, after `alembic upgrade head`:

    python -m scripts.import_spots                       # default: ../gis/outputs/webapp/spots.geojson
    python -m scripts.import_spots path/to/spots.geojson

The pipeline (gis/scripts/cliff_analysis.py, wave_exposure.py, export_app.py) writes language-neutral
codes next to its Romanian texts, e.g. seabed_code = "sand" and
    issue_codes = [{"code": "rocks_at_entry", "severity": "danger", "values": {"area_m2": 16}}, ...]
This script copies the codes and checks each one against the lists below. An unknown code means the
pipeline gained a value the frontend cannot translate yet: the script stops and lists it instead of
importing it. Add it here (and a translation in the frontend), then run the import again.

The import replaces every spot in one transaction: run it again after the pipeline changes.
"""
import argparse
import json
import sys
from pathlib import Path

from sqlalchemy import delete

from app.db.session import SessionLocal
from app.models import Spot

DEFAULT_SOURCE = Path(__file__).resolve().parents[2] / "gis" / "outputs" / "webapp" / "spots.geojson"

# Every code the pipeline can write; keep in step with gis/scripts/cliff_analysis.py and wave_exposure.py.
ISSUE_CODES = {
    "needs_run_up", "exit_swim", "water_far_base_hazard", "water_far", "no_run_up", "ledge_to_clear",
    "rocky_seabed", "crevasse_behind", "rocks_at_entry", "possible_rocks_at_entry", "too_shallow",
    "depth_borderline", "bottom_visible", "dark_bottom", "no_water_observation", "surface_rocks",
    "possible_surface_rocks", "rock_shelf_at_base", "possible_submerged_rocks", "breaking_waves",
    "frequent_foam", "floating_algae", "turbid_water", "long_swim_to_exit", "no_exit_found",
}
SEVERITIES = {"danger", "warning", "info"}
SEABED_CODES = {"sand", "sand_posidonia", "posidonia", "cymodocea_sand", "rock_algae", "rock_algae_posidonia",
                "other", "unmapped"}
BOTTOM_CODES = {"unknown", "bright_sand_shallow", "visible", "optically_deep", "dark_visible"}
EXIT_CODES = {"low_rock", "flat_shore", "none"}
EXPOSURE_CODES = {"sheltered", "moderate", "exposed"}


class UnknownCode(ValueError):
    pass


def known(value: str | None, allowed: set[str], field: str) -> str | None:
    if value is not None and value not in allowed:
        raise UnknownCode(f"{field}: {value!r}")
    return value


def check_issues(issues: list[dict]) -> list[dict]:
    for issue in issues:
        known(issue.get("code"), ISSUE_CODES, "issue code")
        known(issue.get("severity"), SEVERITIES, "issue severity")
        if not isinstance(issue.get("values"), dict):
            raise UnknownCode(f"issue {issue.get('code')}: values must be an object")
    return issues


def point(lon_lat: list[float]) -> str:
    return f"SRID=4326;POINT({lon_lat[0]} {lon_lat[1]})"


def line(coords: list[list[float]] | None) -> str | None:
    if not coords or len(coords) < 2:
        return None
    return "SRID=4326;LINESTRING(" + ", ".join(f"{x} {y}" for x, y in coords) + ")"


def to_spot(feature: dict) -> Spot:
    p = feature["properties"]
    if "issue_codes" not in p:
        raise UnknownCode("no issue_codes field: spots.geojson is from an older pipeline, rerun export_app.py")
    return Spot(
        id=p["id"],
        location=point(feature["geometry"]["coordinates"]),
        landing=point(p["landing"]),
        swim_route=line(p.get("swim")),
        safety=p["safety"],
        difficulty=p["difficulty"],
        height_m=p["height_m"],
        clearance_m=p.get("clearance_m"),
        face_angle_deg=p.get("face_angle_deg"),
        run_up_m=p.get("run_up_m"),
        ledge_h_m=p.get("ledge_h_m"),
        crevasse_behind=bool(p.get("crevasse_behind")),
        min_depth_req_m=p.get("min_depth_req_m"),
        depth_est_m=p.get("depth_est_m"),
        depth_cal_m=p.get("depth_cal_m"),
        seabed=known(p.get("seabed_code"), SEABED_CODES, "seabed_code"),
        bottom_visibility=known(p.get("bottom_code"), BOTTOM_CODES, "bottom_code"),
        turbidity_fnu=p.get("turbidity_FNU"),
        chl_mg_m3=p.get("chl_mg_m3"),
        rocks_landing_m2=p.get("rocks_landing_m2"),
        ortho_rock_out_m2=p.get("ortho_rock_out_m2"),
        ortho_rock_base_m2=p.get("ortho_rock_base_m2"),
        ortho_foam_pct=p.get("ortho_foam_pct"),
        exit_type=known(p.get("exit_code"), EXIT_CODES, "exit_code"),
        exit_dist_m=p.get("exit_dist_m"),
        facing_deg=p.get("facing_deg"),
        open_deg=p.get("open_deg"),
        open_from_deg=p.get("open_from_deg"),
        open_to_deg=p.get("open_to_deg"),
        open_mask=p.get("open_mask"),
        exposure=known(p.get("exposure_code"), EXPOSURE_CODES, "exposure_code"),
        summer_calm_days_pct=p.get("summer_calm_days_pct"),
        walk_from_parking_m=p.get("walk_from_parking_m"),
        off_trail_m=p.get("off_trail_m"),
        issues=check_issues(p["issue_codes"]),
        months=p.get("months") or {},
        best_months=p.get("best_months") or [],
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", nargs="?", type=Path, default=DEFAULT_SOURCE,
                        help="spots.geojson from gis/scripts/export_app.py")
    args = parser.parse_args()

    features = json.loads(args.source.read_text(encoding="utf-8"))["features"]

    # Check everything first, so one unknown code does not leave a half-done import.
    spots, errors = [], []
    for feature in features:
        try:
            spots.append(to_spot(feature))
        except UnknownCode as e:
            errors.append(f"spot {feature['properties'].get('id')}: {e}")
    if errors:
        print(f"Not imported: {len(errors)} problem(s). Add new codes to the lists in {__file__}:")
        print("\n".join(f"  {e}" for e in errors))
        sys.exit(1)

    with SessionLocal() as db, db.begin():
        db.execute(delete(Spot))
        db.add_all(spots)
    print(f"Imported {len(spots)} spots from {args.source}")


if __name__ == "__main__":
    main()
