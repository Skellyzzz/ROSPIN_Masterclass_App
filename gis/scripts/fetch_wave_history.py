"""Descarca istoricul valurilor si temperatura apei pentru fiecare punct din areas.json -> wave_points (zonele mari,
unde un singur punct nu descrie toata coasta). Nu are nevoie de LiDAR sau Planet.

    DIVESPOT_AREA=mallorca .venv-icesat2/bin/python scripts/fetch_wave_history.py

Iesiri: <zona>/waves/points/<id>/wave_history_2016_2025.csv, grid_point.json, sst_monthly.json si
<zona>/waves/points.json (punctul cerut, celula modelului, distanta dintre ele, completitudinea datelor).
Date: Open-Meteo Marine (CC BY 4.0).
"""
import csv
import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import area_config  # noqa: E402
import wave_history  # noqa: E402

AREA = area_config.load(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
points = AREA.cfg.get("wave_points")
if not points:
    sys.exit(f"area '{AREA.code}' has no wave_points in areas.json (the one-point areas use wave_exposure.py)")
summary = []
for p in points:
    folder = AREA.path("waves", "points", p["id"])
    os.makedirs(folder, exist_ok=True)
    t0 = time.time()
    fresh = not os.path.exists(f"{folder}/{wave_history.HIST_NAME}")
    hist = wave_history.download_history(p["lat"], p["lon"], folder)
    wave_history.download_sst(p["lat"], p["lon"], folder)
    g = json.load(open(f"{folder}/grid_point.json"))
    rows = list(csv.DictReader(open(hist)))
    have = sum(1 for r in rows if r["wave_height"] not in ("", "None"))
    first = next((r["time"][:10] for r in rows if r["wave_height"] not in ("", "None")), None)
    dist_km = math.hypot((g["lat"] - p["lat"]) * 111.2, (g["lon"] - p["lon"]) * 111.2 * math.cos(math.radians(p["lat"])))
    summary.append({**p, "grid_lat": g["lat"], "grid_lon": g["lon"], "grid_dist_km": round(dist_km, 2),
                    "hours_with_waves": have, "first_day": first})
    print(f"{p['id']}: grid {g['lat']:.3f}, {g['lon']:.3f} ({dist_km:.1f} km away), {have} hours with waves from {first}"
          f" ({time.time() - t0:.0f} s)", flush=True)
    if fresh:
        time.sleep(20)                          # Open-Meteo limiteaza cererile pe minut
json.dump(summary, open(AREA.path("waves", "points.json"), "w"), indent=1)
same = {}
for s_ in summary:
    same.setdefault((s_["grid_lat"], s_["grid_lon"]), []).append(s_["id"])
dups = [v for v in same.values() if len(v) > 1]
print(f"{len(summary)} points, {len(same)} different model cells" + (f"; same cell: {dups}" if dups else ""))
