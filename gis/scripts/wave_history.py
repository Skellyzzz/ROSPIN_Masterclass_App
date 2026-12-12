"""Istoricul valurilor si temperatura apei dintr-un punct (Open-Meteo Marine, gratuit, fara cheie, CC BY 4.0).
Folosit de wave_exposure.py (wave_point) si de fetch_wave_history.py (wave_points, zone mari)."""
import csv
import json
import os
import time
import urllib.error
import urllib.request

import numpy as np

VARS = "wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction"
HIST_NAME = "wave_history_2016_2025.csv"
SST_NAME = "sst_monthly.json"


def _get(url, tries=6):
    """GET cu reincercare: la HTTP 429 (prea multe cereri pe minut/ora) asteapta si incearca din nou."""
    for k in range(tries):
        req = urllib.request.Request(url, headers={"User-Agent": "research-client"})
        try:
            return json.loads(urllib.request.urlopen(req, timeout=120).read())
        except urllib.error.HTTPError as err:
            if err.code != 429 or k == tries - 1:
                raise
            time.sleep(60 * (k + 1))


def download_history(lat, lon, folder):
    """Valuri orare 2016-2025 (datele exista din oct 2021) -> <folder>/wave_history_2016_2025.csv si
    grid_point.json (celula modelului). Nu face nimic daca fisierul exista."""
    hist = f"{folder}/{HIST_NAME}"
    if os.path.exists(hist):
        return hist
    rows = []
    for year in range(2016, 2026):
        js = _get(f"https://marine-api.open-meteo.com/v1/marine?latitude={lat}&longitude={lon}&hourly={VARS}"
                  f"&start_date={year}-01-01&end_date={year}-12-31&timezone=Europe%2FMadrid")
        hh = js["hourly"]
        for i, t in enumerate(hh["time"]):
            rows.append([t] + [hh[v][i] for v in VARS.split(",")])
    with open(hist, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["time"] + VARS.split(","))
        w.writerows(rows)
    json.dump({"lat": js["latitude"], "lon": js["longitude"]}, open(f"{folder}/grid_point.json", "w"))
    return hist


def download_sst(lat, lon, folder):
    """Temperatura apei la suprafata, climatologie lunara oct 2021 - oct 2026 -> <folder>/sst_monthly.json."""
    path = f"{folder}/{SST_NAME}"
    if os.path.exists(path):
        return path
    js = _get(f"https://marine-api.open-meteo.com/v1/marine?latitude={lat}&longitude={lon}"
              f"&hourly=sea_surface_temperature&start_date=2021-10-01&end_date=2026-10-31&timezone=Europe%2FMadrid")
    tv = np.array([x if x is not None else np.nan for x in js["hourly"]["sea_surface_temperature"]], float)
    tm = np.array([int(t[5:7]) for t in js["hourly"]["time"]])
    out = {}
    for m in range(1, 13):
        s_ = np.isfinite(tv) & (tm == m)
        if s_.any():
            out[m] = {"sst_mean": round(float(tv[s_].mean()), 1), "sst_p10": round(float(np.percentile(tv[s_], 10)), 1),
                      "sst_p90": round(float(np.percentile(tv[s_], 90)), 1)}
    json.dump(out, open(path, "w"), indent=1)
    return path
