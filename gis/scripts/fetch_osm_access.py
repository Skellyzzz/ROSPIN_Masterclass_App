"""Descarca din OpenStreetMap (Overpass API) drumurile, potecile si parcarile zonei -> <zona>/osm/access_raw.json,
intrarea pentru osm_access.py. O singura data pe zona (east_coast are fisierul din noiembrie 2026).

Rulare (mediul virtual sau orice Python 3):
    DIVESPOT_AREA=porto_cristo .venv-icesat2/bin/python scripts/fetch_osm_access.py
Extinderea: bbox_ll din areas.json + MARGIN_DEG (~2 km), ca parcarile si drumurile de acces din jur sa intre.
Date (c) OpenStreetMap contributors, ODbL.
"""
import json
import os
import sys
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
w, s, e, n = AREA.bbox_ll
b = f"{s - MARGIN_DEG:.4f},{w - MARGIN_DEG:.4f},{n + MARGIN_DEG:.4f},{e + MARGIN_DEG:.4f}"
query = f'[out:json][timeout:180];(way["highway"]({b});node["amenity"="parking"]({b});way["amenity"="parking"]({b}););out geom;'
out = AREA.path("osm", "access_raw.json")
if os.path.exists(out) and "--force" not in sys.argv:
    sys.exit(f"{out} exista deja; --force ca sa-l descarci din nou")
req = urllib.request.Request(URL, data=urllib.parse.urlencode({"data": query}).encode(),
                             headers={"User-Agent": "divespot-gis-pipeline/1.0"})
with urllib.request.urlopen(req, timeout=240) as r:
    data = json.load(r)
els = data.get("elements", [])
if not els:
    sys.exit("Overpass nu a intors nimic (zona gresita sau serviciul ocupat?)")
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as fh:
    json.dump(data, fh, ensure_ascii=False)
print(f"{out}: {sum(x['type'] == 'way' for x in els)} cai, {sum(x['type'] == 'node' for x in els)} noduri (bbox {b})")
