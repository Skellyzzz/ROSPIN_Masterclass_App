"""Load the jump spots exported by the GIS pipeline into the spots table.

Run from the backend/ folder, after `alembic upgrade head`:

    python -m scripts.import_spots --area east_coast                          # ../gis/outputs/webapp/spots.geojson
    python -m scripts.import_spots --area porto_cristo ../gis/outputs/areas/porto_cristo/webapp/spots.geojson --dry-run
    python -m scripts.import_spots --area porto_cristo ../gis/outputs/areas/porto_cristo/webapp/spots.geojson

--dry-run only prints what would change. Each area's file is <output_dir>/webapp/spots.geojson (gis/areas.json).
Its spot numbers (source_id) are the pipeline's numbers plus the area's id_offset, so they differ between areas.

The pipeline (gis/scripts/cliff_analysis.py, wave_exposure.py, export_app.py) writes language-neutral
codes next to its Romanian texts, e.g. seabed_code = "sand" and
    issue_codes = [{"code": "rocks_at_entry", "severity": "danger", "values": {"area_m2": 16}}, ...]
This script copies the codes and checks each one against the lists below. An unknown code means the
pipeline gained a value the frontend cannot translate yet: the script stops and lists it instead of
importing it. Add it here (and a translation in the frontend), then run the import again.

An import updates one area, in one transaction, and leaves the other areas alone. Spot ids belong to
the database, not to the pipeline (whose numbers start at 1 on every run), so a spot keeps its id,
and with it its links and favourites, as long as a new run finds it in the same place:
  - a new spot within --match-m metres of an existing one in the area is the same spot: updated, same id;
  - a new spot with none nearby is added with a new id;
  - an existing spot the new run no longer finds is deleted.
Run it again after the pipeline changes.
"""
import argparse
import json
import math
import re
import sys
from pathlib import Path

from sqlalchemy import delete, func, select

from app.db.session import SessionLocal
from app.models import Spot

DEFAULT_SOURCE = Path(__file__).resolve().parents[2] / "gis" / "outputs" / "webapp" / "spots.geojson"

# Every code the pipeline can write; keep in step with gis/scripts/cliff_analysis.py and wave_exposure.py.
ISSUE_CODES = {
    "needs_run_up", "exit_swim", "water_far_base_hazard", "water_far", "no_run_up", "ledge_to_clear",
    "rocky_seabed", "crevasse_behind", "rocks_at_entry", "possible_rocks_at_entry", "too_shallow",
    "depth_borderline", "bottom_visible", "dark_bottom", "no_water_observation", "surface_rocks",
    "possible_surface_rocks", "rock_shelf_at_base", "possible_submerged_rocks", "breaking_waves",
    "frequent_foam", "floating_algae", "turbid_water", "long_swim_to_exit", "no_exit_found", "exit_may_be_farther",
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


def spot_fields(feature: dict, area: str) -> dict:
    """The column values for one pipeline spot; the id is left out, the import decides it."""
    p = feature["properties"]
    if "issue_codes" not in p:
        raise UnknownCode("no issue_codes field: spots.geojson is from an older pipeline, rerun export_app.py")
    return dict(
        area=area,
        source_id=p["id"],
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


def distance_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance between two lon/lat points; exact enough for a few metres."""
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def match(new: list[tuple[float, float]], old: dict[int, tuple[float, float]], max_m: float) -> dict[int, int]:
    """Pairs each new spot (index in new) with at most one existing spot id, closest pairs first."""
    pairs = sorted(
        (d, i, spot_id)
        for i, point in enumerate(new)
        for spot_id, old_point in old.items()
        if (d := distance_m(point, old_point)) <= max_m
    )
    matched: dict[int, int] = {}
    taken: set[int] = set()
    for _, i, spot_id in pairs:
        if i not in matched and spot_id not in taken:
            matched[i] = spot_id
            taken.add(spot_id)
    return matched


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", nargs="?", type=Path, default=DEFAULT_SOURCE,
                        help="spots.geojson from gis/scripts/export_app.py")
    parser.add_argument("--area", required=True,
                        help="which area this run covers, e.g. east_coast or palma (lowercase, digits, _)")
    parser.add_argument("--match-m", type=float, default=10.0,
                        help="a new spot this close to an existing one keeps its id (default 10 m)")
    parser.add_argument("--dry-run", action="store_true", help="print what would change, change nothing")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9_]+", args.area):
        parser.error("--area must be lowercase letters, digits and _, e.g. east_coast")

    features = json.loads(args.source.read_text(encoding="utf-8"))["features"]

    # Check everything first, so one unknown code does not leave a half-done import.
    spots, errors = [], []
    for feature in features:
        try:
            spots.append(spot_fields(feature, args.area))
        except UnknownCode as e:
            errors.append(f"spot {feature['properties'].get('id')}: {e}")
    if errors:
        print(f"Not imported: {len(errors)} problem(s). Add new codes to the lists in {__file__}:")
        print("\n".join(f"  {e}" for e in errors))
        sys.exit(1)

    with SessionLocal() as db:
        rows = db.execute(
            select(Spot.id, func.ST_X(Spot.location), func.ST_Y(Spot.location)).where(Spot.area == args.area)
        )
        old = {spot_id: (lon, lat) for spot_id, lon, lat in rows}
        new = [tuple(f["geometry"]["coordinates"][:2]) for f in features]
        matched = match(new, old, args.match_m)
        gone = sorted(set(old) - set(matched.values()))

        for i, fields in enumerate(spots):
            if i in matched:
                db.merge(Spot(id=matched[i], **fields))
            else:
                db.add(Spot(**fields))
        if gone:
            db.execute(delete(Spot).where(Spot.id.in_(gone)))

        print(f"Area {args.area} from {args.source}: kept {len(matched)} spot(s) (same id), "
              f"added {len(spots) - len(matched)}, removed {len(gone)}" + (f": ids {gone}" if gone else ""))
        if args.dry_run:
            db.rollback()
            print("Dry run: nothing was changed.")
        else:
            db.commit()


if __name__ == "__main__":
    main()
