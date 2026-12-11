"""Uneste blocurile de procesare ale unei zone (dupa cliff_analysis.py pe fiecare bloc).

Rulare (consola QGIS sau tools/run_qgis_step.sh merge_blocks), dupa ce toate blocurile au trecut de cliff_analysis.py:
    import os; os.environ["DIVESPOT_AREA"] = "porto_cristo"
    exec(open(QgsProject.instance().homePath() + "/scripts/merge_blocks.py", encoding="utf-8").read())

Zonele cu un singur bloc (east_coast) scriu direct in folderul zonei: nu e nimic de unit.
Pentru celelalte:
  spots/cliff_spots.gpkg  punctele fiecarui bloc aflate in NUCLEUL lui (dalele blocului, fara margine), renumerotate
                          1..N in ordinea blocurilor; straturile jumps / swim (spot_fid) / rejected urmeaza aceeasi regula
  spots/summary.json      refacut pe zona (+ numarul de puncte pe bloc)
  lidar/sea_mask_1m.tif   masca marii pe toata zona (nucleele blocurilor)
  lidar/dtm_1m.vrt, ortho/pnoa_ortho_25cm.vrt   mozaicuri ale nucleelor (pentru export_tiles.py)
  seabed/seabed_type_1m.vrt                     mozaic al nucleelor (pentru export_layers.py)
"""
import json
import os

import numpy as np
from osgeo import gdal, ogr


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
gdal.UseExceptions()
LEVELS = ("Incepator", "Intermediar", "Avansat", "Expert", "Extrem")
SAFETY = ("Promitator", "Atentie - verifica", "Nesigur")


def inside(core, x, y):
    return core[0] <= x < core[2] and core[1] <= y < core[3]


def merge_spots():
    out_dir = AREA.path("spots")
    os.makedirs(out_dir, exist_ok=True)
    gp = f"{out_dir}/cliff_spots.gpkg"
    if os.path.exists(gp):
        ogr.GetDriverByName("GPKG").DeleteDataSource(gp)
    dst = ogr.GetDriverByName("GPKG").CreateDataSource(gp)
    layers, kept, per_block, records = {}, {}, {}, []
    new_fid = 0
    for b in range(1, AREA.n_blocks + 1):
        src_p = f"{AREA.out}/blocks/{b}/spots/cliff_spots.gpkg"
        if not os.path.exists(src_p):
            raise FileNotFoundError(f"bloc {b}: {src_p} lipseste (ruleaza cliff_analysis.py cu DIVESPOT_BLOCK={b})")
        src = ogr.Open(src_p)
        core = AREA.block_core(b)
        for lname in ("spots", "jumps", "swim", "rejected"):
            sl = src.GetLayerByName(lname)
            if lname not in layers:
                dl = dst.CreateLayer(lname, sl.GetSpatialRef(), sl.GetGeomType())
                for i in range(sl.GetLayerDefn().GetFieldCount()):
                    dl.CreateField(sl.GetLayerDefn().GetFieldDefn(i))
                layers[lname] = dl
        # puncte: pastrate daca sunt in nucleul blocului; jumps au aceeasi ordine (fid) ca spots
        sp = src.GetLayerByName("spots")
        mapping = {}
        for f in sp:
            g = f.GetGeometryRef()
            if inside(core, g.GetX(), g.GetY()):
                new_fid += 1
                mapping[f.GetFID()] = new_fid
        for lname in ("spots", "jumps"):
            sl, dl = src.GetLayerByName(lname), layers[lname]
            sl.ResetReading()
            for f in sl:
                if f.GetFID() in mapping:
                    nf = ogr.Feature(dl.GetLayerDefn())
                    nf.SetFrom(f)
                    dl.CreateFeature(nf)
                    if lname == "spots":
                        records.append({k: f.GetField(k) for k in ("safety_txt", "difficulty_txt", "height_m")})
        sl, dl = src.GetLayerByName("swim"), layers["swim"]
        for f in sl:
            if f.GetField("spot_fid") in mapping:
                nf = ogr.Feature(dl.GetLayerDefn())
                nf.SetFrom(f)
                nf.SetField("spot_fid", mapping[f.GetField("spot_fid")])
                dl.CreateFeature(nf)
        sl, dl = src.GetLayerByName("rejected"), layers["rejected"]
        n_rej = 0
        for f in sl:
            g = f.GetGeometryRef()
            if inside(core, g.GetX(), g.GetY()):
                nf = ogr.Feature(dl.GetLayerDefn())
                nf.SetFrom(f)
                dl.CreateFeature(nf)
                n_rej += 1
        per_block[b] = {"spots_in_core": len(mapping), "spots_found": sp.GetFeatureCount(), "rejected_in_core": n_rej}
        kept[b] = len(mapping)
        src = None
    dst = None
    summary = {
        "rejected_not_cliff": sum(v["rejected_in_core"] for v in per_block.values()),
        "spots": len(records),
        "by_safety": {t: sum(1 for r in records if r["safety_txt"] == t) for t in SAFETY},
        "by_difficulty": {n: sum(1 for r in records if r["difficulty_txt"] == n) for n in LEVELS},
        "height_range": [min(r["height_m"] for r in records), max(r["height_m"] for r in records)] if records else None,
        "blocks": per_block,
    }
    json.dump(summary, open(f"{out_dir}/summary.json", "w"), indent=2)
    print(json.dumps(summary, indent=1))


def mosaic(sub, name, nodata):
    """VRT din nucleele blocurilor (fara margini, deci fara suprapuneri)."""
    parts = []
    for b in range(1, AREA.n_blocks + 1):
        p = f"{AREA.out}/blocks/{b}/{sub}/{name}.tif"
        if not os.path.exists(p):
            print(f"  {sub}/{name}: lipseste in blocul {b}, mozaicul nu se face")
            return None
        x0, y0, x1, y1 = AREA.block_core(b)
        core = f"{AREA.out}/blocks/{b}/{sub}/_core_{name}.vrt"
        gdal.Translate(core, p, format="VRT", projWin=[x0, y1, x1, y0])
        parts.append(core)
    os.makedirs(AREA.path(sub), exist_ok=True)
    out = AREA.path(sub, f"{name}.vrt")
    gdal.BuildVRT(out, parts, srcNodata=nodata, VRTNodata=nodata)
    print(f"  {sub}/{name}.vrt din {len(parts)} blocuri")
    return out


if AREA.n_blocks == 1:
    print(f"zona {AREA.code} are un singur bloc: rezultatele sunt deja in {AREA.out}, nu e nimic de unit")
else:
    merge_spots()
    mosaic("lidar", "dtm_1m", -9999)
    mosaic("ortho", "pnoa_ortho_25cm", None)
    mosaic("seabed", "seabed_type_1m", 0)
    sm = mosaic("lidar", "sea_mask_1m", 255)
    if sm:   # masca marii ca GeoTIFF (folosita la razele de val: areas.json -> edges)
        gdal.Translate(AREA.path("lidar", "sea_mask_1m.tif"), sm, creationOptions=["COMPRESS=DEFLATE", "TILED=YES"])
        os.remove(sm)
        print("  lidar/sea_mask_1m.tif scris")
