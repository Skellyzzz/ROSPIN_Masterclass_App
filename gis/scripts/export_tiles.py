"""Datele 3D ale aplicatiei web, stocate O SINGURA DATA in dale de 50 m (in loc de cate un decupaj per punct).

Rulare (mediul virtual: laspy[lazrs], rasterio, scipy, pillow, geopandas):
    .venv-icesat2/Scripts/python scripts/export_tiles.py   (din folderul proiectului)

Grila: dale de TILE m aliniate la EPSG:25831 (cheia "ix_iy" = floor(E/TILE)_floor(N/TILE)); se exporta doar dalele
atinse de macheta (cercul) vreunui punct. Pentru fiecare dala, in outputs/webapp/tiles/ (alte zone: tiles/<zona>/):
  <k>.h      cote int16 (unitate 2 cm), (TILE+1) x (TILE+1) varfuri la 1 m, randul 0 = nord, marginile comune
             cu dalele vecine. Uscat = suprafata LiDAR (cota maxima pe celula), mare = fundul estimat din satelit
             (sdb_cal_safe, conservator, ICESat-2), unde nu se vede -> 18 m
  <k>.jpg    ortofoto PNOA 25 cm pentru exact aceeasi extindere (TEX x TEX px)
  <k>.p0     puncte LiDAR rare (unul pe voxel de 1 m): int16 x3 (2 cm, fata de centrul dalei), RGB u8 x3,
             normala i8 x3, raza fina u8, raza rara u8 (2 cm)  -> 14 octeti/punct; se descarca pentru toata macheta
  <k>.p1     restul punctelor (detaliu): int16 x3, RGB u8 x3, normala i8 x3, raza fina u8 -> 13 octeti/punct;
             se descarca doar pentru dalele de langa saritura
  index.json  marimea dalei, unitati, numarul de puncte pe dala
  spots.json  pentru fiecare punct (cheia = numarul din aplicatie, fid + id_offset): originea (desprinderea, E/N), cota desprinderii, intrarea, traseul de inot,
              iesirea si cercul machetei (coordonate locale, m fata de desprindere)
Normalele (PCA pe 10 vecini) si razele discurilor se calculeaza cu o margine de 3 m in jurul dalei, ca sa nu apara
cusaturi la marginea dalelor.
"""
import io
import json
import os

import geopandas as gpd
import laspy
import numpy as np
import rasterio
from PIL import Image
from rasterio.warp import Resampling, reproject, transform_bounds
from rasterio.windows import from_bounds
from scipy import ndimage
from scipy.spatial import cKDTree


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

OUT = AREA.web_path(AREA.web_tiles)   # east_coast: outputs/webapp/tiles; alte zone: outputs/webapp/tiles/<zona>
LAZ = AREA.laz_files()
LID_B = AREA.lidar_bounds   # extinderea dalelor LiDAR ale zonei (EPSG:25831)
TILE, TEX, UNIT, BUF, VOX0 = 50, 200, 0.02, 3.0, 1.0
R_MIN, R_MAX, R_PAD = 45.0, 190.0, 16.0          # macheta: raza minima / maxima / margine in jurul scenei
DEEP = 18.0

# se sterg doar fisierele: sub tiles/ ale east_coast stau folderele celorlalte zone
os.makedirs(OUT, exist_ok=True)
for _f in os.listdir(OUT):
    if os.path.isfile(f"{OUT}/{_f}"):
        os.remove(f"{OUT}/{_f}")

# Zonele cu un singur bloc (east_coast) se exporta dintr-o bucata, ca inainte. Zonele cu mai multe blocuri se
# exporta pe bucati de 1 km (grila dalelor LiDAR), fiecare cu punctele si grila de cote doar pe bucata + PIECE_M:
# toata zona odata nu incape in memorie (porto_cristo ~110 M puncte). PIECE_M acopera filtrele grilei
# (umplerea adancimii 30 m + netezirea ~8 m) si marginea BUF a punctelor.
PIECE = 1000
PIECE_M = 60
ONE_PIECE = AREA.n_blocks == 1
dtm_ds = rasterio.open(AREA.raster("lidar", "dtm_1m.tif"))


def _overlaps(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


# ------------------------------------------------------------------ puncte LiDAR curatate
def load_points(bounds=None):
    """Punctele curatate, sortate dupa X; bounds (x0, y0, x1, y1) = doar cele din extindere (None = toate)."""
    files = LAZ if bounds is None else [f for f, t in zip(LAZ, AREA.lidar_tiles) if _overlaps(AREA.tile_box(t), bounds)]
    xs, ys, zs, cs, cl = [], [], [], [], []
    for f in files:
        las = laspy.read(f)
        c = np.asarray(las.classification)
        z = np.asarray(las.z)
        m = np.isin(c, [1, 2, 3, 4, 5, 6]) | ((c == 12) & (z >= 0.5))   # clasa 12 (suprapunere) doar peste apa
        x, y = np.asarray(las.x), np.asarray(las.y)
        if bounds is not None:
            m &= (x >= bounds[0]) & (x < bounds[2]) & (y >= bounds[1]) & (y < bounds[3])
        xs.append(x[m]); ys.append(y[m]); zs.append(z[m]); cl.append(c[m])
        cs.append((np.stack([np.asarray(las.red)[m], np.asarray(las.green)[m], np.asarray(las.blue)[m]], 1) >> 8).astype("u1"))
        del las, c, z, x, y, m
    if not xs:
        e = np.zeros(0)
        return e, e, e, np.zeros((0, 3), "u1"), np.zeros(0, "u1")
    X, Y, Z = (np.concatenate(a) for a in (xs, ys, zs))
    RGB, CL = np.concatenate(cs), np.concatenate(cl)
    del xs, ys, zs, cs, cl
    if bounds is None:
        dtm, dtr = dtm_ds.read(1), dtm_ds.transform
    else:
        w = from_bounds(*bounds, dtm_ds.transform)
        dtm = dtm_ds.read(1, window=w, boundless=True, fill_value=-9999)
        dtr = dtm_ds.window_transform(w)
    r_, c_ = rasterio.transform.rowcol(dtr, X, Y)
    r_ = np.clip(np.asarray(r_), 0, dtm.shape[0] - 1); c_ = np.clip(np.asarray(c_), 0, dtm.shape[1] - 1)
    ref = np.where(dtm[r_, c_] > -1000, dtm[r_, c_], 0.0)
    ok = (Z <= ref + 20) & (RGB.astype("i4").sum(1) >= 40)   # aberante (pasari, zgomot) si puncte fara culoare
    del r_, c_, ref, dtm
    X, Y, Z, RGB, CL = X[ok], Y[ok], Z[ok], RGB[ok], CL[ok]
    o = np.argsort(X)
    return X[o], Y[o], Z[o], RGB[o], CL[o]


def window(P, x0, x1, y0, y1):
    X, Y = P[0], P[1]
    i0, i1 = np.searchsorted(X, x0), np.searchsorted(X, x1)
    idx = np.arange(i0, i1)
    return idx[(Y[idx] >= y0) & (Y[idx] < y1)]


def takeoff_height(P, tx, ty, fallback):
    X, Y, Z, _, CL = P
    g0 = window(P, tx - 1.5, tx + 1.5, ty - 1.5, ty + 1.5)
    g0 = g0[(CL[g0] == 2) & (np.hypot(X[g0] - tx, Y[g0] - ty) <= 1.5)]
    return float(np.median(Z[g0])) if g0.size >= 3 else float(fallback)


# ------------------------------------------------------------------ punctele de saritura si machetele
gp = AREA.path("spots", "cliff_spots.gpkg")
spots_l = gpd.read_file(gp, layer="spots")
jumps_l = gpd.read_file(gp, layer="jumps")
swim_l = gpd.read_file(gp, layer="swim").set_index("spot_fid")
spots, takeoffs = {}, {}
for i in range(len(spots_l)):
    fid = i + 1
    (tx, ty), (lx, ly) = list(jumps_l.geometry.iloc[i].coords)[:2]
    route = list(swim_l.loc[fid].geometry.coords) if fid in swim_l.index else []
    allx = np.array([tx, lx] + [p[0] for p in route]); ally = np.array([ty, ly] + [p[1] for p in route])
    ccx, ccy = (allx.min() + allx.max()) / 2, (ally.min() + ally.max()) / 2
    cr = max(float(np.hypot(allx - ccx, ally - ccy).max()) + R_PAD, R_MIN)
    if cr > R_MIN:
        cr = min(cr, R_MAX, ccx - LID_B[0], LID_B[2] - ccx, ccy - LID_B[1], LID_B[3] - ccy)
    loc = lambda x, y: [round(x - tx, 2), round(y - ty, 2)]   # noqa: E731
    key = fid + AREA.id_offset
    spots[key] = {"origin": [round(tx, 2), round(ty, 2)], "takeoff": [0.0, 0.0, None],
                  "entry": loc(lx, ly) + [0.0], "swim": [loc(x, y) for x, y in route],
                  "exit": loc(*route[-1]) if route else None,
                  "circle": [round(ccx - tx, 2), round(ccy - ty, 2), round(cr, 2)]}
    takeoffs[key] = (tx, ty, spots_l.iloc[i]["height_m"])

# dalele atinse de vreun cerc
need = set()
for s in spots.values():
    cx, cy, r = s["circle"][0] + s["origin"][0], s["circle"][1] + s["origin"][1], s["circle"][2]
    for ix in range(int((cx - r) // TILE), int((cx + r) // TILE) + 1):
        for iy in range(int((cy - r) // TILE), int((cy + r) // TILE) + 1):
            ex, ey = ix * TILE, iy * TILE
            if ex < LID_B[0] or ey < LID_B[1] or ex + TILE > LID_B[2] or ey + TILE > LID_B[3]:
                continue
            dx = max(ex - cx, 0, cx - (ex + TILE)); dy = max(ey - cy, 0, cy - (ey + TILE))
            if dx * dx + dy * dy <= r * r:
                need.add((ix, iy))
print(f"dale necesare: {len(need)}", flush=True)

ortho = rasterio.open(AREA.raster("ortho", "pnoa_ortho_25cm.tif"))


def surfels(P, k=10):
    """Normala (PCA pe k vecini, orientata in sus) si raza (~0.9 x distanta medie la 6 vecini) pentru fiecare punct."""
    tree = cKDTree(P)
    dd, nn = tree.query(P, k=min(k, len(P)))
    rad = np.clip(dd[:, 1:7].mean(1) * 0.9, 0.12, 0.9)
    nb = P[nn] - P[nn].mean(1, keepdims=True)
    _, vec = np.linalg.eigh(np.einsum("nki,nkj->nij", nb, nb))
    nrm = vec[:, :, 0]
    nrm[nrm[:, 2] < 0] *= -1
    return nrm, rad


q16 = lambda a: np.clip(np.round(a / UNIT), -32767, 32767).astype("<i2")   # noqa: E731
q8n = lambda a: np.clip(np.round(a * 127), -127, 127).astype("i1")          # noqa: E731
q8r = lambda a: np.clip(np.round(a / UNIT), 1, 255).astype("u1")            # noqa: E731
tiles = {}


def build_heights(P, GB):
    """Grila de cote (varfuri la 1 m, randul 0 = nord) pe GB = (x0, y0, x1, y1), metri intregi."""
    X, Y, Z = P[0], P[1], P[2]
    NX, NY = GB[2] - GB[0] + 1, GB[3] - GB[1] + 1
    tr_v = rasterio.transform.from_origin(GB[0] - 0.5, GB[3] + 0.5, 1.0, 1.0)

    def warp(path, resampling, dtype="float32", fill=np.nan):
        dst = np.full((NY, NX), fill, dtype)
        with rasterio.open(path) as src:
            if ONE_PIECE:
                reproject(rasterio.band(src, 1), dst, dst_transform=tr_v, dst_crs="EPSG:25831", dst_nodata=fill,
                          resampling=resampling)
            else:   # doar fereastra sursei de sub bucata (+50 m), nu tot rasterul zonei
                b = transform_bounds("EPSG:25831", src.crs, GB[0] - 50, GB[1] - 50, GB[2] + 50, GB[3] + 50)
                w = from_bounds(*b, src.transform).round_offsets().round_lengths()
                arr = src.read(1, window=w, boundless=True, fill_value=src.nodata if src.nodata is not None else 0)
                reproject(arr, dst, src_transform=src.window_transform(w), src_crs=src.crs, src_nodata=src.nodata,
                          dst_transform=tr_v, dst_crs="EPSG:25831", dst_nodata=fill, resampling=resampling)
        return dst

    col = np.clip(np.round(X - GB[0]).astype(int), 0, NX - 1)
    row = np.clip(np.round(GB[3] - Y).astype(int), 0, NY - 1)
    dsm = np.full(NY * NX, -np.inf, "float32")
    np.maximum.at(dsm, row * NX + col, Z.astype("float32"))
    del col, row
    dsm = dsm.reshape(NY, NX)
    has = np.isfinite(dsm)
    sea = warp(AREA.raster("lidar", "sea_mask_1m.tif"), Resampling.nearest, "uint8", 255) == 1
    isl = has & sea                                  # "insule" mici si joase in mare (stropi, barci) -> mare
    lab, nl = ndimage.label(isl, structure=np.ones((3, 3)))
    if nl:
        ids = np.arange(1, nl + 1)
        sz = ndimage.sum(isl, lab, ids)
        zmax = ndimage.maximum(np.where(isl, dsm, -1e9), lab, ids)
        has &= ~np.isin(lab, ids[(sz < 4.0) | (zmax < 0.8)])
    land = has | ~sea
    dtm_v = warp(AREA.raster("lidar", "dtm_1m.tif"), Resampling.bilinear)
    surf = np.where(has, dsm, np.where(np.isfinite(dtm_v) & (dtm_v > -1000), dtm_v, 0.3))
    surf = np.where(has, surf, ndimage.uniform_filter(surf, 3))
    med = ndimage.median_filter(surf, 3)
    surf = np.where(surf - med > 2.5, med, surf)     # varfuri izolate
    d = warp(AREA.path("water", "sdb_cal_safe.tif"), Resampling.bilinear)
    d[d < -1000] = np.nan
    valid = np.isfinite(d)
    dist, (ri, ci) = ndimage.distance_transform_edt(~valid, return_indices=True)
    d = np.where(valid, d, np.where(dist <= 30, d[ri, ci], DEEP))
    d = ndimage.gaussian_filter(np.clip(d, 0.5, 30), 2.0)
    return np.where(land, surf, -d).astype("float32")


def write_tiles(P, ZZ, GB, keys):
    X, Y, Z, RGB, _ = P
    for (ix, iy) in sorted(keys):
        k = f"{ix}_{iy}"
        E0, N0 = ix * TILE, iy * TILE
        # cote: varfurile [E0, E0+TILE] x [N0, N0+TILE]
        r0, c0 = GB[3] - (N0 + TILE), E0 - GB[0]
        open(f"{OUT}/{k}.h", "wb").write(q16(ZZ[r0:r0 + TILE + 1, c0:c0 + TILE + 1]).tobytes())
        # textura
        rgb = ortho.read(window=from_bounds(E0, N0, E0 + TILE, N0 + TILE, ortho.transform), out_shape=(3, TEX, TEX),
                         resampling=Resampling.bilinear, boundless=True, fill_value=0)
        b = io.BytesIO()
        Image.fromarray(np.moveaxis(rgb, 0, -1)).save(b, "JPEG", quality=80, optimize=True)
        open(f"{OUT}/{k}.jpg", "wb").write(b.getvalue())
        # puncte: dala + margine (pentru vecini), fara puncte joase izolate
        wi = window(P, E0 - BUF, E0 + TILE + BUF, N0 - BUF, N0 + TILE + BUF)
        if wi.size < 20:
            tiles[k] = [0, 0]
            continue
        Q = np.stack([X[wi], Y[wi], Z[wi]], 1)
        dd4, _ = cKDTree(Q).query(Q, k=4)
        keep = ~((Q[:, 2] < 1.5) & (dd4[:, 1:].mean(1) > 1.2))
        wi, Q = wi[keep], Q[keep]
        if len(Q) < 20:                          # doar puncte joase izolate (stropi): dala fara puncte
            tiles[k] = [0, 0]
            continue
        nrm, rad = surfels(Q)
        inside = (Q[:, 0] >= E0) & (Q[:, 0] < E0 + TILE) & (Q[:, 1] >= N0) & (Q[:, 1] < N0 + TILE)
        # nivelul rar: primul punct din fiecare voxel global de 1 m (acelasi indiferent de dala)
        vk = np.floor(Q / VOX0).astype(np.int64)
        _, first = np.unique(vk, axis=0, return_index=True)
        is0 = np.zeros(len(Q), bool); is0[first] = True
        _, rad0 = surfels(Q[is0]) if is0.sum() >= 10 else (None, np.full(is0.sum(), 0.9))
        rad_c = np.zeros(len(Q)); rad_c[is0] = np.clip(rad0 * 1.0, 0.3, 1.6)
        ctr = np.array([E0 + TILE / 2, N0 + TILE / 2, 0.0])
        for name, sel, coarse in (("p0", inside & is0, True), ("p1", inside & ~is0, False)):
            with open(f"{OUT}/{k}.{name}", "wb") as fh:
                fh.write(q16(Q[sel] - ctr).tobytes()); fh.write(RGB[wi[sel]].tobytes())
                fh.write(q8n(nrm[sel]).tobytes()); fh.write(q8r(rad[sel]).tobytes())
                if coarse:
                    fh.write(q8r(rad_c[sel]).tobytes())
        tiles[k] = [int((inside & is0).sum()), int((inside & ~is0).sum())]


if ONE_PIECE:
    P = load_points()
    print(f"puncte: {len(P[0]):,}", flush=True)
    for key, (tx, ty, h) in takeoffs.items():
        spots[key]["takeoff"][2] = round(takeoff_height(P, tx, ty, h), 2)
    ZZ = build_heights(P, LID_B)
    print("cote: gata", flush=True)
    write_tiles(P, ZZ, LID_B, need)
else:
    pieces = {}
    for (ix, iy) in need:
        pieces.setdefault(((ix * TILE) // PIECE, (iy * TILE) // PIECE), set()).add((ix, iy))
    for key, (tx, ty, h) in takeoffs.items():
        pieces.setdefault((int(tx // PIECE), int(ty // PIECE)), set())
    n_pts = 0
    for n, (pe, pn) in enumerate(sorted(pieces), 1):
        core = (pe * PIECE, pn * PIECE, (pe + 1) * PIECE, (pn + 1) * PIECE)
        GB = (max(core[0] - PIECE_M, LID_B[0]), max(core[1] - PIECE_M, LID_B[1]),
              min(core[2] + PIECE_M, LID_B[2]), min(core[3] + PIECE_M, LID_B[3]))
        P = load_points(GB)
        n_pts += int(((P[0] >= core[0]) & (P[0] < core[2]) & (P[1] >= core[1]) & (P[1] < core[3])).sum())
        for key, (tx, ty, h) in takeoffs.items():
            if core[0] <= tx < core[2] and core[1] <= ty < core[3]:
                spots[key]["takeoff"][2] = round(takeoff_height(P, tx, ty, h), 2)
        if pieces[(pe, pn)]:
            ZZ = build_heights(P, GB)
            write_tiles(P, ZZ, GB, pieces[(pe, pn)])
            del ZZ
        print(f"bucata {n}/{len(pieces)} E{core[0]} N{core[1]}: {len(P[0]):,} puncte, {len(pieces[(pe, pn)])} dale", flush=True)
        del P
    print(f"puncte: {n_pts:,}", flush=True)

json.dump(spots, open(f"{OUT}/spots.json", "w"))
json.dump({"tile": TILE, "unit": UNIT, "hres": 1, "tex_px": TEX, "bounds": LID_B, "tiles": tiles, "area": AREA.code},
          open(f"{OUT}/index.json", "w"))
tot = sum(os.path.getsize(f"{OUT}/{f}") for f in os.listdir(OUT) if os.path.isfile(f"{OUT}/{f}"))
p1 = sum(os.path.getsize(f"{OUT}/{f}") for f in os.listdir(OUT) if f.endswith(".p1"))
print(f"dale: {len(tiles)}; total {tot / 1e6:.0f} MB (din care detaliu p1: {p1 / 1e6:.0f} MB)", flush=True)
