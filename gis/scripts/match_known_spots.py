"""Match the known real spots (frontend/src/data/known_spots.json) to the pipeline spots of every area.

For each known spot the nearest pipeline spot of any area is found in the web exports
(outputs/webapp/spots.geojson for east_coast, outputs/areas/<area>/webapp/spots.geojson for the others).
Within MATCH_M it becomes matched_pipeline_spot, with its area and source_id (the export's "id"):
the app matches on area + source_id, since source_id repeats across areas. Farther away the known spot
has no match and keeps its own marker on the map.

    python scripts/match_known_spots.py            # from gis/, rewrites known_spots.json in place
    python scripts/match_known_spots.py --check    # only reports changes
"""
import argparse
import json
import math
from pathlib import Path

GIS = Path(__file__).resolve().parent.parent
KNOWN = GIS.parent / "frontend" / "src" / "data" / "known_spots.json"
MATCH_M = 50.0     # a known spot this close to a pipeline spot is the same place
NEAR_M = 150.0     # pipeline_spots_within_150m
# as in the backend (app/schemas/spot.py): the export's safety level -> the app's safety
SAFETY = {1: "promising", 2: "caution", 3: "unsafe"}
SAFETY_TXT = {"promising": "Promițător", "caution": "Atenție - verifică", "unsafe": "Nesigur"}


def area_exports() -> dict[str, Path]:
    out = {"east_coast": GIS / "outputs" / "webapp" / "spots.geojson"}
    for path in sorted((GIS / "outputs" / "areas").glob("*/webapp/spots.geojson")):
        out.setdefault(path.parent.parent.name, path)
    return {area: path for area, path in out.items() if path.exists()}


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    spots = []  # (area, properties, lat, lon)
    for area, path in area_exports().items():
        for feature in json.loads(path.read_text())["features"]:
            lon, lat = feature["geometry"]["coordinates"][:2]
            spots.append((area, feature["properties"], lat, lon))

    known = json.loads(KNOWN.read_text())
    for spot in known:
        ranked = sorted(((distance_m(spot["lat"], spot["lon"], lat, lon), area, p) for area, p, lat, lon in spots),
                        key=lambda row: row[0])
        nearest = ranked[0] if ranked else None
        spot["pipeline_nearest_m"] = round(nearest[0], 1) if nearest else None
        spot["pipeline_spots_within_150m"] = sum(1 for d, _, _ in ranked if d <= NEAR_M)
        old = spot.get("matched_pipeline_spot")
        if nearest and nearest[0] <= MATCH_M:
            d, area, p = nearest
            spot["matched_pipeline_spot"] = {
                "spot_id": p["id"], "area": area, "distance_m": round(d, 1), "within_30_50m": True,
                "safety": SAFETY[p["safety"]], "safety_txt": SAFETY_TXT[SAFETY[p["safety"]]], "height_m": p["height_m"],
                "depth_est_m": p.get("depth_est_m"), "depth_cal_m": p.get("depth_cal_m"),
                "min_depth_req_m": p.get("min_depth_req_m"), "issue_codes": p.get("issue_codes", []),
            }
        else:
            spot["matched_pipeline_spot"] = None
        new = spot["matched_pipeline_spot"]
        was = f"{old.get('area', 'east_coast')}:{old['spot_id']}" if old else "-"
        now = f"{new['area']}:{new['spot_id']} at {new['distance_m']} m" if new else f"- (nearest {spot['pipeline_nearest_m']} m)"
        print(f"{spot['id'][:40]:40s} {was:>18s} -> {now}")

    if not args.check:
        KNOWN.write_text(json.dumps(known, indent=2, ensure_ascii=False) + "\n")
        print(f"wrote {KNOWN}")


if __name__ == "__main__":
    main()
