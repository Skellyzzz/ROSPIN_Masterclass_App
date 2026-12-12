"""Descarca ortofoto PNOA (IGN, 25 cm, mai 2024) pentru zona LiDAR, prin WMS-ul public IGN.

    exec(open(QgsProject.instance().homePath() + "/scripts/fetch_pnoa_ortho.py", encoding="utf-8").read())

Iesire: outputs/ortho/pnoa_ortho_25cm.tif (RGB, EPSG:25831, grila aliniata la LiDAR)
"""
import os
import urllib.request

from osgeo import gdal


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

AREA.require_block()
OUT = AREA.bpath("ortho")          # ortofoto pe bloc (extinderea de lucru a blocului)
os.makedirs(OUT if AREA.outline_path else f"{OUT}/tiles", exist_ok=True)
URL = "https://www.ign.es/wms-inspire/pnoa-ma"
RES = 0.25
_M = AREA.ortho_margin_m
_B = AREA.block_work()               # dalele blocului + block_margin_m (east_coast: zona LiDAR)
X0, Y0, X1, Y1 = (_B[0] - _M, _B[1] - _M, _B[2] + _M, _B[3] + _M)   # + 20 m
if AREA.outline_path:
    # zone cu contur (ex. toata insula): ortofoto e descarcata o data in <zona>/ortho_cache (fetch_ortho_cache.py),
    # pe celule de 500 m; blocul o asambleaza din cache, fara alte descarcari si fara GeoTIFF-uri intermediare
    CACHE, CELL = AREA.path("ortho_cache"), 500
    need = [(e, n) for e in range(int(X0 // CELL) * CELL, int(X1), CELL) for n in range(int(Y0 // CELL) * CELL, int(Y1), CELL)]
    jpgs = [f"{CACHE}/{e}_{n}.jpg" for e, n in need if os.path.exists(f"{CACHE}/{e}_{n}.jpg")]
    if not jpgs:
        raise RuntimeError(f"no orthophoto cells in {CACHE} for this block: run scripts/fetch_ortho_cache.py first")
    vrt = gdal.BuildVRT(f"{OUT}/_ortho.vrt", jpgs, outputSRS="EPSG:25831", outputBounds=[X0, Y0, X1, Y1],
                        xRes=RES, yRes=RES, resampleAlg="nearest")
    vrt = None
    gdal.Translate(f"{OUT}/pnoa_ortho_25cm.tif", f"{OUT}/_ortho.vrt",
                   creationOptions=["COMPRESS=JPEG", "JPEG_QUALITY=92", "PHOTOMETRIC=YCBCR", "TILED=YES"])
    for k, v in (("COMPRESS_OVERVIEW", "JPEG"), ("PHOTOMETRIC_OVERVIEW", "YCBCR"), ("INTERLEAVE_OVERVIEW", "PIXEL")):
        gdal.SetConfigOption(k, v)                   # previzualizari interne, comprimate (nu un .ovr mare)
    ds = gdal.Open(f"{OUT}/pnoa_ortho_25cm.tif", gdal.GA_Update)
    ds.BuildOverviews("AVERAGE", [2, 4, 8, 16])
    for k in ("COMPRESS_OVERVIEW", "PHOTOMETRIC_OVERVIEW", "INTERLEAVE_OVERVIEW"):
        gdal.SetConfigOption(k, None)
    print("ortofoto:", ds.RasterXSize, "x", ds.RasterYSize, ds.GetGeoTransform(), f"from {len(jpgs)} cached cells "
          f"({len(need) - len(jpgs)} cells of the block box are outside the outline or not downloaded: left black)")
    ds = None
else:
    TW, TH = 520, 510                                    # m pe tile -> 2080 x 2040 px (< 4096)

    tiles = []
    y = Y0
    while y < Y1:
        x = X0
        while x < X1:
            bx1, by1 = min(x + TW, X1), min(y + TH, Y1)
            w, h = int(round((bx1 - x) / RES)), int(round((by1 - y) / RES))
            name = f"{OUT}/tiles/t_{int(x)}_{int(y)}.jpg"
            if not os.path.exists(name):
                q = (f"{URL}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES="
                     f"&CRS=EPSG:25831&BBOX={x},{y},{bx1},{by1}&WIDTH={w}&HEIGHT={h}&FORMAT=image/jpeg")
                req = urllib.request.Request(q, headers={"User-Agent": "qgis-research-client"})
                with urllib.request.urlopen(req, timeout=120) as r, open(name, "wb") as f:
                    f.write(r.read())
            # georeferentiere: GeoTIFF fara pierderi de la JPEG
            tif = name.replace(".jpg", ".tif")
            gdal.Translate(tif, name, outputSRS="EPSG:25831", outputBounds=[x, by1, bx1, y])
            tiles.append(tif)
            x = bx1
        y = min(y + TH, Y1)

    vrt = gdal.BuildVRT(f"{OUT}/_ortho.vrt", tiles)
    vrt = None
    gdal.Translate(f"{OUT}/pnoa_ortho_25cm.tif", f"{OUT}/_ortho.vrt",
                   creationOptions=["COMPRESS=JPEG", "JPEG_QUALITY=92", "PHOTOMETRIC=YCBCR", "TILED=YES"])
    ds = gdal.Open(f"{OUT}/pnoa_ortho_25cm.tif")
    ds.BuildOverviews("AVERAGE", [2, 4, 8, 16])
    print("ortofoto:", ds.RasterXSize, "x", ds.RasterYSize, ds.GetGeoTransform(), "tiles", len(tiles))
