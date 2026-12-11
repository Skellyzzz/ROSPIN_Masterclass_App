"""Exporta punctele de saritura pentru aplicatia web (WGS84).

  <zona>/webapp/spots.geojson     punctele zonei (pentru backend: python -m scripts.import_spots --area <zona> <fisier>);
                                  pentru east_coast: outputs/webapp/spots.geojson
  <zona>/webapp/spots_meta.json   punctul de val, statisticile lunare, unde sunt dalele 3D
  outputs/webapp/spots.js         toate zonele exportate (prototipul 3D), refacut la fiecare rulare
Numarul unui punct este fid + id_offset al zonei (areas.json), unic intre zone: prototipul il foloseste in #punct-<n>,
backendul il pastreaza ca source_id.

    exec(open(QgsProject.instance().homePath() + "/scripts/export_app.py", encoding="utf-8").read())

Luni bune pentru fiecare punct (toate conditiile, pe istoricul disponibil):
  - valuri: >= 80% din zile calme (val efectiv maxim 09-19 < 0.5 m)   outputs/waves/wave_monthly_spots.json
  - apa: temperatura medie la suprafata >= 21 C                        outputs/waves/sst_monthly.json
  - spuma (Sentinel-2): in <= 25% din scenele lunii, daca exista date    outputs/s2/s2_spot_stats.json
"""
import json
import os

from osgeo import ogr, osr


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
import sys as _sys
_ac = _sys.modules["area_config"]

OUT = AREA.outdir("webapp")

src = osr.SpatialReference(); src.ImportFromEPSG(25831)
dst = osr.SpatialReference(); dst.ImportFromEPSG(4326)
for s_ in (src, dst):
    s_.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
TR = osr.CoordinateTransformation(src, dst)

def _load(path):
    return json.load(open(path)) if os.path.exists(path) else {}


s2 = _load(AREA.path("s2", "s2_spot_stats.json"))
wave_m = _load(AREA.path("waves", "wave_monthly_spots.json"))
sst = _load(AREA.path("waves", "sst_monthly.json"))
CALM_MIN, SST_MIN, FOAM_MAX = 80, 21.0, 25

KEEP = ["height_m", "clearance_m", "face_angle_deg", "difficulty", "difficulty_txt", "min_depth_req_m",
        "safety", "safety_txt", "issues", "bottom_txt", "depth_est_m", "depth_cal_m", "seabed_txt",
        "rocks_landing_m2", "exit_type", "ortho_rock_out_m2", "ortho_rock_base_m2", "ortho_foam_pct", "run_up_m",
        "ledge_h_m", "crevasse_behind", "exit_dist_m", "turbidity_FNU", "chl_mg_m3",
        "facing_deg", "open_sector", "open_mask", "summer_calm_days_pct", "exposure_txt",
        "walk_from_parking_m", "off_trail_m", "access_txt",
        # coduri neutre fata de limba pentru aplicatie (cliff_analysis.py, wave_exposure.py)
        "seabed_code", "bottom_code", "exit_code", "exposure_code", "open_deg", "open_from_deg", "open_to_deg"]

ds = ogr.Open(AREA.path("spots", "cliff_spots.gpkg"))
jumps = {f.GetFID(): f.GetGeometryRef().Clone() for f in ds.GetLayer("jumps")}
# traseul de inot pana la iesire, [[lon, lat], ...] (5 zecimale ~ 1 m)
swim = {}
if ds.GetLayerByName("swim"):
    for f in ds.GetLayer("swim"):
        g = f.GetGeometryRef()
        swim[f.GetField("spot_fid")] = [[round(c, 6) for c in TR.TransformPoint(*g.GetPoint_2D(i))[:2]]
                                        for i in range(g.GetPointCount())]
feats = []
for f in ds.GetLayer("spots"):
    g = f.GetGeometryRef()
    lon, lat, _ = TR.TransformPoint(g.GetX(), g.GetY())
    jg = jumps[f.GetFID()]
    llon, llat, _ = TR.TransformPoint(*jg.GetPoint_2D(1))
    props = {k: f.GetField(k) for k in KEEP if f.GetFieldIndex(k) >= 0}
    if f.GetFID() >= _ac.ID_STEP:
        raise ValueError(f"spot fid {f.GetFID()} >= {_ac.ID_STEP}: too many spots for one id_offset step")
    props["id"] = f.GetFID() + AREA.id_offset
    # in GeoPackage e text JSON; in aplicatie ajunge ca lista: [{"code", "severity", "values"}, ...]
    if f.GetFieldIndex("issue_codes") >= 0:
        props["issue_codes"] = json.loads(f.GetField("issue_codes") or "[]")
    props["landing"] = [round(llon, 6), round(llat, 6)]
    if f.GetFID() in swim:
        props["swim"] = swim[f.GetFID()]
    st = s2.get(str(f.GetFID()), {}).get("monthly", {})
    wm_ = wave_m.get(str(f.GetFID()), {})
    months = {}
    for m in range(1, 13):
        k = str(m)
        w_, t_, s_ = wm_.get(k), sst.get(k), st.get(k)
        months[m] = {"calm": w_["calm_pct"] if w_ else None, "rough": w_["rough_pct"] if w_ else None,
                     "sst": t_["sst_mean"] if t_ else None,
                     "foam": s_["foam_scenes_pct"] if s_ else None, "turb": s_["turb_median"] if s_ else None}
    def ok(v):
        return ((v["calm"] is not None and v["calm"] >= CALM_MIN) and (v["sst"] is not None and v["sst"] >= SST_MIN)
                and (v["foam"] is None or v["foam"] <= FOAM_MAX))
    props["months"] = months
    props["best_months"] = [m for m, v in months.items() if ok(v)]
    feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 6), round(lat, 6)]},
                  "properties": props})
ds = None

BEST_RULE = {"calm_min_pct": CALM_MIN, "sst_min_c": SST_MIN, "foam_max_pct": FOAM_MAX}
meta = {"name": AREA.name, "wave_point": AREA.wave_point, "tiles": AREA.tiles_url,
        "s2_monthly": _load(AREA.path("s2", "s2_monthly.json")) or None, "sst_monthly": sst or None}
with open(f"{OUT}/spots.geojson", "w", encoding="utf-8") as fh:
    json.dump({"type": "FeatureCollection", "features": feats}, fh, ensure_ascii=False)
with open(f"{OUT}/spots_meta.json", "w", encoding="utf-8") as fh:
    json.dump(meta, fh, ensure_ascii=False)
print("exportat:", len(feats), "puncte ->", OUT)

# prototipul: toate zonele exportate pana acum, fiecare punct cu zona lui
all_feats, areas_meta = [], {}
for code in _ac.all_codes(AREA.root):
    a = AREA if code == AREA.code else _ac.Area(AREA.root, code, _ac.read_config(AREA.root)["areas"][code])
    gj, mj = a.path("webapp", "spots.geojson"), a.path("webapp", "spots_meta.json")
    if not (os.path.exists(gj) and os.path.exists(mj)):
        print(f"  zona {code}: neexportata inca, lipseste din spots.js")
        continue
    fs = json.load(open(gj, encoding="utf-8"))["features"]
    for ft in fs:
        ft["properties"]["area"] = code
    all_feats += fs
    areas_meta[code] = json.load(open(mj, encoding="utf-8"))
    print(f"  spots.js: {code} {len(fs)} puncte")
ids = [ft["properties"]["id"] for ft in all_feats]
if len(ids) != len(set(ids)):
    raise ValueError("duplicate spot numbers across areas: check id_offset in areas.json")
with open(f"{AREA.web}/spots.js", "w", encoding="utf-8") as fh:
    fh.write("window.SPOTS = ")
    json.dump({"type": "FeatureCollection", "features": all_feats}, fh, ensure_ascii=False)
    fh.write(";\nwindow.META = ")
    json.dump({"generated": __import__("datetime").date.today().isoformat(), "best_rule": BEST_RULE,
               "areas": areas_meta}, fh, ensure_ascii=False)
    fh.write(";\n")
