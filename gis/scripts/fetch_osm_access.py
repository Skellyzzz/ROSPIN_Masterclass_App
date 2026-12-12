"""Descarca din OpenStreetMap (Overpass API) drumurile, potecile si parcarile zonei -> <zona>/osm/access_raw.json,
intrarea pentru osm_access.py. O singura data pe zona (east_coast are fisierul din noiembrie 2026).

Rulare (mediul virtual sau orice Python 3):
    DIVESPOT_AREA=porto_cristo .venv-icesat2/bin/python scripts/fetch_osm_access.py
Extinderea: bbox_ll din areas.json + MARGIN_DEG (~2 km), ca parcarile si drumurile de acces din jur sa intre.
Zonele cu "outline" (ex. toata insula): tot ce e la cel mult 2 km de tarm, interogat pe bucati de ~20 km de coasta.
Date (c) OpenStreetMap contributors, ODbL.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


def _load_area():
    """Zona de lucru (DIVESPOT_AREA, implicit east_coast) din gis/areas.json; vezi scripts/area_config.py."""
    import importlib
    import os as _os
    import sys as _sys
    root = _os.environ.get("DIVESPOT_ROOT", "")
    if not root and "qgis.core" in _sys.modules:
        from qgis.core import QgsProject
        home = QgsProject.instance().homePath()
        root = home if home and _os.path.isdir(_os.path.join(home, "scripts")) else ""
    if not root:
        root = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
    root = root.replace("\\", "/")
    if f"{root}/scripts" not in _sys.path:
        _sys.path.insert(0, f"{root}/scripts")
    import area_config
    return importlib.reload(area_config).load(root)


AREA = _load_area()

URL = "https://overpass-api.de/api/interpreter"
MARGIN_DEG = 0.02
out = AREA.path("osm", "access_raw.json")
if os.path.exists(out) and "--force" not in sys.argv:
    sys.exit(f"{out} exista deja; --force ca sa-l descarci din nou")


def overpass(query, tries=4):
    for k in range(tries):
        req = urllib.request.Request(URL, data=urllib.parse.urlencode({"data": query}).encode(),
                                     headers={"User-Agent": "divespot-gis-pipeline/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                return json.load(r)
        except urllib.error.HTTPError as err:           # 429 / 504: serviciul e ocupat, asteptam
            if err.code not in (429, 502, 503, 504) or k == tries - 1:
                raise
            time.sleep(60 * (k + 1))


if AREA.outline_path is None:
    # zona mica: dreptunghiul zonei + ~2 km
    w, s, e, n = AREA.bbox_ll
    b = f"{s - MARGIN_DEG:.4f},{w - MARGIN_DEG:.4f},{n + MARGIN_DEG:.4f},{e + MARGIN_DEG:.4f}"
    data = overpass(f'[out:json][timeout:180];(way["highway"]({b});node["amenity"="parking"]({b});'
                    f'way["amenity"="parking"]({b}););out geom;')
    where = f"bbox {b}"
else:
    # zona mare (outline): tot ce e la cel mult AROUND_M de tarm, pe bucati de ~SECTION_M de coasta, una dupa alta
    from shapely.geometry import LineString
    AROUND_M, SECTION_M = 2000, 20000
    coast = AREA.coastline(25831).simplify(50)
    import geopandas as gpd
    sections = []
    for ring in getattr(coast, "geoms", [coast]):
        k = max(1, round(ring.length / SECTION_M))
        for i in range(k):
            a, z = ring.length * i / k, ring.length * (i + 1) / k
            pts = [ring.interpolate(d) for d in [a + (z - a) * j / 200 for j in range(201)]] if ring.length > 400 \
                else [ring.interpolate(0), ring.interpolate(ring.length)]
            sections.append(gpd.GeoSeries([LineString(pts)], crs=25831).to_crs(4326).iloc[0])
    # fiecare bucata se salveaza in osm/_parts/ (reluabil); o bucata care tot da timeout se imparte in doua
    PARTS = AREA.path("osm", "_parts")
    os.makedirs(PARTS, exist_ok=True)

    def section(key, sec, depth=0):
        path = f"{PARTS}/{key}.json"
        if os.path.exists(path):
            return json.load(open(path, encoding="utf-8"))
        line = ",".join(f"{y:.5f},{x:.5f}" for x, y in sec.coords)
        q = (f'[out:json][timeout:600];(way["highway"](around:{AROUND_M},{line});'
             f'node["amenity"="parking"](around:{AROUND_M},{line});way["amenity"="parking"](around:{AROUND_M},{line}););out geom;')
        try:
            part = overpass(q, tries=2 if depth < 3 else 4)
        except urllib.error.HTTPError as err:
            if err.code not in (429, 502, 503, 504) or depth >= 3:
                raise
            print(f"  section {key}: HTTP {err.code}, splitting it in two", flush=True)
            c = list(sec.coords); m = len(c) // 2
            a, b = section(f"{key}a", LineString(c[:m + 1]), depth + 1), section(f"{key}b", LineString(c[m:]), depth + 1)
            part = dict(a, elements=a["elements"] + b["elements"])
        json.dump(part, open(path, "w", encoding="utf-8"), ensure_ascii=False)
        time.sleep(5)
        return part

    data, seen = None, set()
    for i, sec in enumerate(sections):
        part = section(f"{i + 1:02d}", sec)
        if data is None:
            data = dict(part, elements=[])
        new = [x for x in part["elements"] if (x["type"], x["id"]) not in seen]
        seen.update((x["type"], x["id"]) for x in new)
        data["elements"] += new
        print(f"  section {i + 1}/{len(sections)}: +{len(new)} elements ({len(data['elements'])} in total)", flush=True)
    where = f"{len(sections)} coast sections, {AROUND_M} m around the coast"
els = data.get("elements", [])
if not els:
    sys.exit("Overpass nu a intors nimic (zona gresita sau serviciul ocupat?)")
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as fh:
    json.dump(data, fh, ensure_ascii=False)
print(f"{out}: {sum(x['type'] == 'way' for x in els)} cai, {sum(x['type'] == 'node' for x in els)} noduri ({where})")
