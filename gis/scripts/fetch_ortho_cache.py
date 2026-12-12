"""Ortofoto PNOA 25 cm (IGN, WMS public) pentru zonele cu "outline", descarcata o singura data pe toata fasia de
coasta, inainte de blocuri. Nu are nevoie de LiDAR sau Planet.

    DIVESPOT_AREA=mallorca .venv-icesat2/bin/python scripts/fetch_ortho_cache.py [--count]

Grila: celule de CELL x CELL m aliniate la multipli de CELL in EPSG:25831, doar cele care ating conturul (+ ortho_margin_m).
Fiecare celula: <zona>/ortho_cache/<E>_<N>.jpg (JPEG-ul primit de la WMS, nemodificat) + .jgw (georeferentiere);
fara GeoTIFF-uri intermediare. fetch_pnoa_ortho.py asambleaza apoi mozaicul fiecarui bloc din cache.
Reluabil: celulele existente se sar. Cererile se fac una dupa alta (serviciul public IGN).
"""
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import area_config  # noqa: E402

AREA = area_config.load(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if not AREA.outline_path:
    sys.exit(f"area '{AREA.code}' has no outline: its orthophoto is fetched per block by fetch_pnoa_ortho.py")
URL = "https://www.ign.es/wms-inspire/pnoa-ma"
RES, CELL = 0.25, 500
OUT = AREA.path("ortho_cache")


def cells():
    from shapely.geometry import box
    from shapely.prepared import prep
    shape = AREA.outline(25831).buffer(AREA.ortho_margin_m)
    pshape = prep(shape)
    x0, y0, x1, y1 = shape.bounds
    out = []
    for e in range(int(x0 // CELL) * CELL, int(x1) + CELL, CELL):
        for n in range(int(y0 // CELL) * CELL, int(y1) + CELL, CELL):
            if pshape.intersects(box(e, n, e + CELL, n + CELL)):
                out.append((e, n))
    return out


def fetch(e, n, tries=5):
    px = int(CELL / RES)
    q = (f"{URL}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES="
         f"&CRS=EPSG:25831&BBOX={e},{n},{e + CELL},{n + CELL}&WIDTH={px}&HEIGHT={px}&FORMAT=image/jpeg")
    for k in range(tries):
        try:
            req = urllib.request.Request(q, headers={"User-Agent": "qgis-research-client"})
            with urllib.request.urlopen(req, timeout=180) as r:
                data = r.read()
            if data[:2] == b"\xff\xd8":                 # JPEG; altfel e un mesaj de eroare WMS
                return data
            err = data[:200]
        except (urllib.error.URLError, TimeoutError, ConnectionError) as ex:
            err = ex
        time.sleep(10 * (k + 1))
    raise RuntimeError(f"cell {e}_{n}: no JPEG after {tries} tries ({err})")


grid = cells()
todo = [(e, n) for e, n in grid if not os.path.exists(f"{OUT}/{e}_{n}.jpg")]
print(f"{len(grid)} cells of {CELL} m ({len(grid) * CELL * CELL / 1e6:.0f} km2), {len(todo)} to download", flush=True)
if "--count" in sys.argv:
    sys.exit(0)
os.makedirs(OUT, exist_ok=True)
t0, nbytes = time.time(), 0
for i, (e, n) in enumerate(todo):
    data = fetch(e, n)
    tmp = f"{OUT}/{e}_{n}.jpg.part"
    with open(tmp, "wb") as fh:
        fh.write(data)
    with open(f"{OUT}/{e}_{n}.jgw", "w") as fh:   # world file: pixel, rotatii, -pixel, centrul pixelului stanga-sus
        fh.write(f"{RES}\n0\n0\n{-RES}\n{e + RES / 2}\n{n + CELL - RES / 2}\n")
    os.replace(tmp, f"{OUT}/{e}_{n}.jpg")
    nbytes += len(data)
    if (i + 1) % 100 == 0 or i + 1 == len(todo):
        rate = (time.time() - t0) / (i + 1)
        print(f"  {i + 1}/{len(todo)}  {nbytes / 1e6:.0f} MB, {rate:.1f} s/cell, "
              f"~{(len(todo) - i - 1) * rate / 60:.0f} min left", flush=True)
print("gata", flush=True)
