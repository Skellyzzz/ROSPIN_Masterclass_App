"""Rasterele LiDAR ale unui bloc de procesare si masca marii la 1 m (inainte de ortho_rocks.py / cliff_analysis.py).

Rulare (in consola Python din QGIS, cu proiectul deschis; are nevoie de algoritmii PDAL din QGIS):
    import os; os.environ["DIVESPOT_AREA"] = "porto_cristo"; os.environ["DIVESPOT_BLOCK"] = "1"
    exec(open(QgsProject.instance().homePath() + "/scripts/lidar_rasters.py", encoding="utf-8").read())
sau: DIVESPOT_AREA=porto_cristo DIVESPOT_BLOCK=1 tools/run_qgis_step.sh lidar_rasters (tools/run_area.sh ia toate blocurile)

Grila: 1 m, EPSG:25831, extinderea de lucru a blocului (dalele blocului + block_margin_m), nodata -9999.
Iesiri (in <bloc>/lidar/):
  dtm_1m.tif         TIN din clasele 2 (sol) + 9 (apa) (pdal:exportrastertin, laturi <= 25 m)
  ground_z_bin.tif   cota medie a punctelor clasa 2 pe celula (pdal:exportraster, Z)
  water_z_bin.tif    idem clasa 9
  veg_z_bin.tif      idem clasele 4 + 5 (vegetatie medie / inalta)
  footprint_1m.tif   1 = celula acoperita de o dala LiDAR a zonei (in rest: fara date, nu teren plat)
  sea_mask_1m.tif    masca marii (aceeasi regula ca in cliff_analysis.py, lidar_common.build_sea_mask)
areas.json -> lidar_rasters: "pdal" construieste rasterele de mai sus; "release" foloseste rasterele din arhiva
GitHub Release (facute manual in QGIS cu aceiasi algoritmi) si scrie doar amprenta si masca marii.
"""
import os
import time

import numpy as np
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
import importlib  # noqa: E402
import lidar_common  # noqa: E402
importlib.reload(lidar_common)

gdal.UseExceptions()
LID = AREA.bpath("lidar")
os.makedirs(LID, exist_ok=True)
NODATA = -9999.0
X0, Y0, X1, Y1 = AREA.block_work()
NX, NY = int(round(X1 - X0)), int(round(Y1 - Y0))
GT = (X0, 1.0, 0.0, Y1, 0.0, -1.0)
# triunghiurile TIN mai lungi de 25 m raman goale (peste apa fara puncte ar inventa teren); 25 m reproduce
# exact golurile DTM-ului din arhiva (facut manual in QGIS)
TIN_MAX_EDGE_M = 25.0
RASTERS = {   # nume: (algoritm, filtru, tip)
    "ground_z_bin": ("pdal:exportraster", "Classification = 2", gdal.GDT_Float32),
    "water_z_bin": ("pdal:exportraster", "Classification = 9", gdal.GDT_Float32),
    "veg_z_bin": ("pdal:exportraster", "Classification = 4 OR Classification = 5", gdal.GDT_Float32),
    "dtm_1m": ("pdal:exportrastertin", "Classification = 2 OR Classification = 9", gdal.GDT_Float64),
}
print(f"bloc {AREA.block}/{AREA.n_blocks}: nucleu {AREA.block_core()}, lucru {AREA.block_work()} -> {NX} x {NY} celule; "
      f"rastere: {AREA.lidar_rasters}")


def grid_of(path):
    ds = gdal.Open(path)
    return ds.GetGeoTransform(), ds.RasterXSize, ds.RasterYSize


FP = lidar_common.footprint(AREA, GT, (NY, NX))
if AREA.lidar_rasters == "release":
    for name in RASTERS:
        p = f"{LID}/{name}.tif"
        if not os.path.exists(p):
            raise FileNotFoundError(f"{p} lipseste: dezarhiveaza GitHub Release in gis/ (README -> Getting the data) "
                                    f"sau pune lidar_rasters = \"pdal\" in areas.json")
        gt, w, h = grid_of(p)
        if (w, h) != (NX, NY) or any(abs(a - b) > 1e-6 for a, b in zip(gt, GT)):
            raise RuntimeError(f"{p}: grila {w}x{h} {gt} nu e extinderea blocului {NX}x{NY} {GT}")
    print("rastere din arhiva (release): grila verificata")
else:
    import processing  # noqa: E402  (QGIS)
    tiles = AREA.block_tiles()
    laz = AREA.laz_files(tiles=tiles)
    print(f"dale: {', '.join(tiles)}")
    t0 = time.time()
    vpc = processing.run("pdal:virtualpointcloud", {"LAYERS": laz, "BOUNDARY": False, "STATISTICS": False,
                                                    "OVERVIEW": False, "OUTPUT": f"{LID}/_tiles.vpc"})["OUTPUT"]
    extent = f"{X0},{X1},{Y0},{Y1} [EPSG:25831]"
    for name, (alg, expr, dtype) in RASTERS.items():
        raw = f"{LID}/_{name}_raw.tif"
        # fara ORIGIN_X/Y: pdal_wrench pica daca extinderea nu e un numar intreg de dale de 1000 m; grila iese
        # aliniata la extindere (metri intregi), apoi e copiata exact pe grila blocului
        p = {"INPUT": vpc, "RESOLUTION": 1, "TILE_SIZE": 1000, "FILTER_EXPRESSION": expr, "FILTER_EXTENT": extent,
             "OUTPUT": raw}
        if alg == "pdal:exportraster":
            p["ATTRIBUTE"] = "Z"
        else:
            p["MAX_EDGE_LENGTH"] = TIN_MAX_EDGE_M
        processing.run(alg, p)
        # exact pe grila blocului (grilele PDAL sunt aliniate la metri intregi -> copiere fara reesantionare)
        rgt = gdal.Open(raw).GetGeoTransform()
        off = max(abs((rgt[0] - X0) - round(rgt[0] - X0)), abs((rgt[3] - Y1) - round(rgt[3] - Y1)))
        if off > 0.01:
            print(f"  atentie: grila PDAL pentru {name} e decalata cu {off:.2f} m fata de metrii intregi")
        ds = gdal.Warp("", raw, format="MEM", outputBounds=(X0, Y0, X1, Y1), xRes=1, yRes=1, resampleAlg="near",
                       dstNodata=NODATA, outputType=dtype)
        a = ds.GetRasterBand(1).ReadAsArray()
        ds = None
        a[~FP] = NODATA                                  # in afara dalelor zonei: fara date
        out = gdal.GetDriverByName("GTiff").Create(f"{LID}/{name}.tif", NX, NY, 1, dtype, ["COMPRESS=DEFLATE"])
        out.SetGeoTransform(GT)
        out.SetProjection(gdal.Open(raw).GetProjection())
        b = out.GetRasterBand(1)
        b.SetNoDataValue(NODATA)
        b.WriteArray(a)
        out = None
        os.remove(raw)
        print(f"{name}: {np.count_nonzero(a != NODATA):,} celule cu date ({time.time() - t0:.0f} s)", flush=True)
    os.remove(vpc)


def write(path, arr, dtype, nodata, wkt):
    ds = gdal.GetDriverByName("GTiff").Create(path, NX, NY, 1, dtype, ["COMPRESS=DEFLATE", "TILED=YES"])
    ds.SetGeoTransform(GT)
    ds.SetProjection(wkt)
    b = ds.GetRasterBand(1)
    b.SetNoDataValue(nodata)
    b.WriteArray(arr)
    b.ComputeStatistics(False)
    ds = None


WKT = gdal.Open(f"{LID}/dtm_1m.tif").GetProjection()
write(f"{LID}/footprint_1m.tif", FP.astype("uint8"), gdal.GDT_Byte, 255, WKT)

# ------------------------------------------------------------------ masca marii (ca in cliff_analysis.py)
z = gdal.Open(f"{LID}/dtm_1m.tif").ReadAsArray().astype("float32")
z_valid = (z > -1000) & FP
z = np.where(z_valid, z, 0.0)


def read_bin(name):
    ds = gdal.Open(f"{LID}/{name}.tif")
    a = ds.ReadAsArray().astype("float32")
    return a, a != ds.GetRasterBand(1).GetNoDataValue()


gz, has_ground = read_bin("ground_z_bin")
wz, has_water = read_bin("water_z_bin")
pw = gdal.Warp("", AREA.path("water", "water_mask.tif"), format="MEM", dstSRS="EPSG:25831",
               outputBounds=(X0, Y0, X1, Y1), xRes=1, yRes=1, resampleAlg="near")
planet_water = pw.GetRasterBand(1).ReadAsArray()
pw = None
sea = lidar_common.build_sea_mask(z, has_ground, gz, has_water, planet_water)
write(f"{LID}/sea_mask_1m.tif", sea.astype("uint8"), gdal.GDT_Byte, 255, WKT)
print(f"amprenta LiDAR {FP.mean() * 100:.0f}% din bloc; mare {sea.sum():,} celule")
