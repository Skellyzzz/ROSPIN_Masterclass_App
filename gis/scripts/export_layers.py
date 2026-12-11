"""Export derived GIS rasters to transparent EPSG:4326 PNG overlays + layers.json.

Run via QGIS Python (from repository root or gis/):
    & "C:\\Program Files\\QGIS 3.44.15\\bin\\python-qgis-ltr.bat" "gis/scripts/export_layers.py"

Outputs (in outputs/webapp/layers/ for east_coast, outputs/webapp/layers/<area>/ for other areas):
    estimated_depth.png
    turbidity.png
    foam_frequency.png
    seabed_type.png
    wave_exposure.png
    sentinel2.png
    layers.json   (always outputs/webapp/layers/layers.json, shared by all areas)

layers.json version 2: one entry per layer with its legend and one image per area,
    {"id", "name", "legend", "images": [{"area", "url", "bounds"}, ...]}
Exporting one area replaces that area's images and keeps the others. Version 1 files (one "url" and "bounds"
per layer, east_coast only) are read and converted.

Area: DIVESPOT_AREA (areas.json); images are cut to the area's layer_clip so neighbouring areas don't overlap.

License guard:
    Raw PlanetScope PSScene imagery (*psscene*, AnalyticMS_SR, udm2, rho_corr_*)
    is never read or exported. Only derived products and open datasets are exported.
"""
import csv
import json
import math
import os
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.image as mpimg
import numpy as np
from osgeo import gdal

gdal.UseExceptions()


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
_AREA_ORDER = sys.modules["area_config"].all_codes(AREA.root)
OUT_ROOT = AREA.out
MANIFEST_DIR = AREA.web_path("layers")
LAYERS_DIR = AREA.web_path(AREA.web_layers)
os.makedirs(LAYERS_DIR, exist_ok=True)

NODATA_F32 = -9999.0
FORBIDDEN_FRAGMENTS = ("psscene", "analyticms", "udm2", "rho_corr")

SEABED_CLASSES = [
    (1, "#f3e6a8", "Sand"),
    (2, "#b8d98a", "Sand & Posidonia"),
    (3, "#2e7d32", "Posidonia"),
    (4, "#8bc34a", "Cymodocea on sand"),
    (5, "#8d6e63", "Rock with algae"),
    (6, "#5d4037", "Rock with algae & Posidonia"),
    (9, "#bdbdbd", "Other"),
]


def _assert_not_raw_planet(path):
    low = path.replace("\\", "/").lower()
    for frag in FORBIDDEN_FRAGMENTS:
        if frag in low:
            raise ValueError(f"Refusing to export raw PlanetScope dataset: {path}")


def _hex_to_rgb(hex_color):
    h = hex_color.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _rgb_to_hex(rgb_float):
    r, g, b = [int(round(max(0.0, min(1.0, c)) * 255)) for c in rgb_float[:3]]
    return f"#{r:02x}{g:02x}{b:02x}"


def _warp_to_4326(src_ds_or_path, resampling, dst_nodata):
    if isinstance(src_ds_or_path, str):
        _assert_not_raw_planet(src_ds_or_path)
    opts = gdal.WarpOptions(
        format="MEM",
        dstSRS="EPSG:4326",
        resampleAlg=resampling,
        dstNodata=dst_nodata,
    )
    warped = gdal.Warp("", src_ds_or_path, options=opts)
    gt = warped.GetGeoTransform()
    arr = warped.GetRasterBand(1).ReadAsArray()
    warped = None
    arr, gt = _clip_to_area(arr, gt)
    h, w = arr.shape
    west = gt[0]
    north = gt[3]
    east = west + w * gt[1]
    south = north + h * gt[5]
    bounds = [
        [round(float(south), 6), round(float(west), 6)],
        [round(float(north), 6), round(float(east), 6)],
    ]
    return arr, bounds


def _clip_to_area(arr, gt):
    """Taie imaginea la AREA.layer_clip (grade): pastreaza doar randurile / coloanele intregi al caror centru e
    in interior, deci pixelii ramasi sunt identici cu cei din imaginea netaiata. Zonele vecine impart granita
    (ex. east_coast north = porto_cristo south), ca imaginile lor sa nu se suprapuna pe harta."""
    clip = AREA.layer_clip
    if not clip:
        return arr, gt
    h, w = arr.shape
    lat = gt[3] + (np.arange(h) + 0.5) * gt[5]
    lon = gt[0] + (np.arange(w) + 0.5) * gt[1]
    rows = (lat < clip.get("north", np.inf)) & (lat >= clip.get("south", -np.inf))
    cols = (lon >= clip.get("west", -np.inf)) & (lon < clip.get("east", np.inf))
    if not rows.any() or not cols.any():
        return arr[:0, :0], gt
    r0, r1 = np.nonzero(rows)[0][[0, -1]]
    c0, c1 = np.nonzero(cols)[0][[0, -1]]
    gt = (gt[0] + c0 * gt[1], gt[1], gt[2], gt[3] + r0 * gt[5], gt[4], gt[5])
    return arr[r0:r1 + 1, c0:c1 + 1], gt


def _build_wave_exposure_mem():
    """Compute % of summer hours with unobstructed waves > 0.5 m across coastal water (9 m grid)."""
    hist_path = f"{OUT_ROOT}/waves/wave_history_2016_2025.csv"
    wm_path = f"{OUT_ROOT}/water/water_mask.tif"
    dist_path = f"{OUT_ROOT}/water/dist_shore_m.tif"
    for p in (hist_path, wm_path, dist_path):
        if not os.path.exists(p):
            raise FileNotFoundError(f"Missing input for wave exposure raster: {p}")

    hs_list, dir_list = [], []
    with open(hist_path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row["wave_height"] and row["wave_direction"]:
                month = int(row["time"][5:7])
                if 5 <= month <= 10:
                    hs_list.append(float(row["wave_height"]))
                    dir_list.append(float(row["wave_direction"]))
    hs = np.array(hs_list, dtype=np.float32)
    wdir = np.array(dir_list, dtype=np.float32)
    bin_idx = (np.round(wdir / 5.0).astype(int)) % 72
    total_hrs = len(hs)
    bin_gt05 = np.array(
        [100.0 * ((bin_idx == b) & (hs > 0.5)).sum() / total_hrs for b in range(72)],
        dtype=np.float32,
    )

    wm_ds = gdal.Open(wm_path)
    wgt = wm_ds.GetGeoTransform()
    wkt = wm_ds.GetProjection()
    wm = wm_ds.GetRasterBand(1).ReadAsArray() == 1
    wm_ds = None
    blocked = AREA.ray_blockers(wm, wgt, wkt)   # areas.json -> edges.planet_nodata
    dist_ds = gdal.Open(dist_path)
    dist = dist_ds.GetRasterBand(1).ReadAsArray()
    dist_ds = None

    step_px = 3  # 3 m * 3 = 9 m resolution
    wm_sub = wm[::step_px, ::step_px]
    dist_sub = dist[::step_px, ::step_px]
    coastal = wm_sub & (dist_sub > 0) & (dist_sub <= 300.0)
    rr, cc = np.nonzero(coastal)

    py_m = rr * step_px + 0.5
    px_m = cc * step_px + 0.5
    h_wm, w_wm = wm.shape
    s_steps = np.arange(13, 501, 3, dtype=np.float32)  # ~39 m to 1500 m
    exp_pct = np.zeros(len(rr), dtype=np.float32)

    for b in range(72):
        if bin_gt05[b] == 0:
            continue
        az = b * 5.0
        dx = math.sin(math.radians(az))
        dy = -math.cos(math.radians(az))
        c_ray = np.rint(px_m[:, None] + dx * s_steps[None, :]).astype(np.int32)
        r_ray = np.rint(py_m[:, None] + dy * s_steps[None, :]).astype(np.int32)
        inb = (r_ray >= 0) & (r_ray < h_wm) & (c_ray >= 0) & (c_ray < w_wm)
        hit_land = inb & blocked[np.clip(r_ray, 0, h_wm - 1), np.clip(c_ray, 0, w_wm - 1)]
        opened = ~hit_land.any(axis=1)
        exp_pct += opened * bin_gt05[b]

    out_arr = np.full(wm_sub.shape, NODATA_F32, dtype=np.float32)
    out_arr[rr, cc] = exp_pct

    mem_drv = gdal.GetDriverByName("MEM")
    mem_ds = mem_drv.Create("", wm_sub.shape[1], wm_sub.shape[0], 1, gdal.GDT_Float32)
    mem_ds.SetGeoTransform((wgt[0], wgt[1] * step_px, wgt[2], wgt[3], wgt[4], wgt[5] * step_px))
    mem_ds.SetProjection(wkt)
    band = mem_ds.GetRasterBand(1)
    band.SetNoDataValue(NODATA_F32)
    band.WriteArray(out_arr)
    return mem_ds


def _render_gradient_png(arr, nodata, cmap_name, vmin, vmax, out_path, alpha_fade_min=None, alpha_max=225):
    valid = np.isfinite(arr) & (arr != nodata) & (arr > -1e6)
    norm = np.zeros(arr.shape, dtype=np.float32)
    norm[valid] = np.clip((arr[valid] - vmin) / max(vmax - vmin, 1e-9), 0.0, 1.0)

    cmap = matplotlib.colormaps[cmap_name]
    rgba = (cmap(norm) * 255.0).astype(np.uint8)

    alpha = np.zeros(arr.shape, dtype=np.uint8)
    if alpha_fade_min is not None:
        fade = np.clip((arr[valid] - alpha_fade_min) / max((vmax * 0.25) - alpha_fade_min, 1e-6), 0.0, 1.0)
        alpha[valid] = (fade * alpha_max).astype(np.uint8)
    else:
        alpha[valid] = alpha_max
    rgba[..., 3] = alpha
    mpimg.imsave(out_path, rgba)

    stops = []
    for frac in (0.0, 0.25, 0.5, 0.75, 1.0):
        val = vmin + frac * (vmax - vmin)
        stops.append({
            "value": round(float(val), 2),
            "color": _rgb_to_hex(cmap(frac)),
        })
    return stops


def _render_categorical_png(arr, classes, out_path, alpha_val=215):
    rgba = np.zeros((arr.shape[0], arr.shape[1], 4), dtype=np.uint8)
    for code, hex_color, _ in classes:
        r, g, b = _hex_to_rgb(hex_color)
        mask = arr == code
        rgba[mask] = (r, g, b, alpha_val)
    mpimg.imsave(out_path, rgba)


def main():
    specs = [
        {
            "id": "estimated_depth",
            "name": "Estimated Water Depth (m)",
            "source": f"{OUT_ROOT}/water/sdb_cal_safe.tif",
            "kind": "gradient",
            "cmap": "YlGnBu",
            "vmin": 0.0,
            "vmax": 20.0,
            "unit": "m",
            "resampling": gdal.GRA_Bilinear,
            "nodata": NODATA_F32,
            "alpha_fade_min": None,
        },
        {
            "id": "turbidity",
            "name": "Water Turbidity (FNU)",
            "source": f"{OUT_ROOT}/water/turbidity_FNU_median.tif",
            "kind": "gradient",
            "cmap": "turbo",
            "vmin": 0.0,
            "vmax": 6.0,
            "unit": "FNU",
            "resampling": gdal.GRA_Bilinear,
            "nodata": NODATA_F32,
            "alpha_fade_min": None,
        },
        {
            "id": "foam_frequency",
            "name": "Summer Foam Frequency (%)",
            "source": f"{OUT_ROOT}/s2/s2_foam_freq_vara.tif",
            "kind": "gradient",
            "cmap": "Reds",
            "vmin": 0.0,
            "vmax": 0.25,
            "unit": "%",
            "unit_scale": 100.0,
            "resampling": gdal.GRA_Bilinear,
            "nodata": NODATA_F32,
            "alpha_fade_min": 0.005,
        },
        {
            "id": "seabed_type",
            "name": "Seabed Habitat Type",
            "source": AREA.raster("seabed", "seabed_type_1m.tif"),
            "kind": "categorical",
            "classes": SEABED_CLASSES,
            "resampling": gdal.GRA_NearestNeighbour,
            "nodata": 0,
        },
        {
            "id": "wave_exposure",
            "name": "Summer Wave Exposure (% > 0.5 m)",
            "source": _build_wave_exposure_mem,
            "kind": "gradient",
            "cmap": "RdYlGn_r",
            "vmin": 0.0,
            "vmax": 50.0,
            "unit": "%",
            "resampling": gdal.GRA_Bilinear,
            "nodata": NODATA_F32,
            "alpha_fade_min": None,
        },
        {
            "id": "sentinel2",
            "name": "Sentinel-2 Summer Turbidity (90th pct, FNU)",
            "source": f"{OUT_ROOT}/s2/s2_turb_p90_vara.tif",
            "kind": "gradient",
            "cmap": "plasma",
            "vmin": 0.5,
            "vmax": 4.0,
            "unit": "FNU",
            "resampling": gdal.GRA_Bilinear,
            "nodata": NODATA_F32,
            "alpha_fade_min": None,
        },
    ]

    manifest_layers = []
    for spec in specs:
        src = spec["source"]() if callable(spec["source"]) else spec["source"]
        if isinstance(src, str) and not os.path.exists(src):
            raise FileNotFoundError(f"Missing raster source: {src}")

        arr, bounds = _warp_to_4326(src, spec["resampling"], spec["nodata"])
        if not isinstance(src, str):
            src = None
        if arr.size == 0:
            print(f"Skipped {spec['id']}: nothing left inside layer_clip {AREA.layer_clip}")
            continue

        png_name = f"{spec['id']}.png"
        png_path = f"{LAYERS_DIR}/{png_name}"

        if spec["kind"] == "gradient":
            stops = _render_gradient_png(
                arr,
                spec["nodata"],
                spec["cmap"],
                spec["vmin"],
                spec["vmax"],
                png_path,
                alpha_fade_min=spec.get("alpha_fade_min"),
            )
            scale = spec.get("unit_scale", 1.0)
            for st in stops:
                st["value"] = round(st["value"] * scale, 2)
                st["label"] = f"{st['value']:g} {spec['unit']}"
            legend = {
                "type": "gradient",
                "unit": spec["unit"],
                "min": round(spec["vmin"] * scale, 2),
                "max": round(spec["vmax"] * scale, 2),
                "stops": stops,
            }
        else:
            _render_categorical_png(arr, spec["classes"], png_path)
            legend = {
                "type": "categorical",
                "items": [
                    {"code": code, "color": color, "label": label}
                    for code, color, label in spec["classes"]
                ],
            }

        manifest_layers.append({
            "id": spec["id"],
            "name": spec["name"],
            "legend": legend,
            "image": {"area": AREA.code, "url": f"{AREA.web_layers}/{png_name}", "bounds": bounds},
        })
        print(f"Exported {spec['id']}: {arr.shape[1]}x{arr.shape[0]} px, bounds={bounds}")

    manifest_path = f"{MANIFEST_DIR}/layers.json"
    manifest = merge_manifest(_read_manifest(manifest_path), manifest_layers, AREA.code)
    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"Wrote {manifest_path} ({len(manifest['layers'])} layers; images of {AREA.code}: {len(manifest_layers)})")


def _read_manifest(path):
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def merge_manifest(old, exported, area, default_area="east_coast"):
    """layers.json v2 with this area's images replaced. old: v1 (east_coast only), v2 or None."""
    layers = []
    for lay in (old or {}).get("layers", []):
        if "images" in lay:
            imgs = [dict(i) for i in lay["images"]]
        else:  # v1: one image, of the default area
            imgs = [{"area": default_area, "url": lay["url"], "bounds": lay["bounds"]}]
        layers.append({"id": lay["id"], "name": lay["name"], "legend": lay["legend"],
                       "images": [i for i in imgs if i["area"] != area]})
    by_id = {lay["id"]: lay for lay in layers}
    for e in exported:
        if e["id"] in by_id:
            lay = by_id[e["id"]]
            lay["name"], lay["legend"] = e["name"], e["legend"]
        else:
            lay = {"id": e["id"], "name": e["name"], "legend": e["legend"], "images": []}
            layers.append(lay)
            by_id[e["id"]] = lay
        lay["images"].append(e["image"])
    for lay in layers:   # ordinea zonelor din areas.json, ca rezultatul sa nu depinda de ordinea exporturilor
        order = {c: i for i, c in enumerate(_AREA_ORDER)}
        lay["images"].sort(key=lambda i: order.get(i["area"], len(order)))
    return {"version": 2, "crs": "EPSG:4326", "layers": [lay for lay in layers if lay["images"]]}


if __name__ == "__main__":
    main()
