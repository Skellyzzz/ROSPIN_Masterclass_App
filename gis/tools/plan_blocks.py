"""Plans the LiDAR processing blocks of a large area along its coast outline.

    .venv-icesat2/bin/python tools/plan_blocks.py <area> [--estimate | --final]

Tiles: the area's PNOA .laz files found in gis/ and gis/lidars/ that touch the outline, or with --estimate the
1 km tiles whose land part of the outline is non-empty (PNOA has no tiles over open sea). Blocks follow the coast:
tiles are sorted by their position along the outline and grouped while the block's bounding box stays within
MAX_BLOCK tiles (3 x 2 km in either direction, at most MAX_TILES tiles). That bounds the work extent (box + 2 x
block_margin_m) to 3.6 x 2.6 km, about 4.3 GB peak in cliff_analysis.py (porto_cristo: 3.1 GB for 2.6 x 2.6 km).
Prints the plan and memory / disk estimates and writes <output_dir>/<lidar_plan> (areas.json -> lidar_plan).
Only --final (all tiles downloaded) marks the plan final: until then the area's LiDAR steps stop with a message.
"""
import glob
import json
import os
import re
import sys

import geopandas as gpd
from shapely.geometry import box, Point
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_BLOCK = (2, 3)          # tiles, sorted (short side, long side)
MAX_TILES = 6
GB_PER_KM2 = 0.46           # cliff_analysis.py peak per km2 of work extent (porto_cristo)
# disk per km2 of work extent: LiDAR rasters 69 MB on porto_cristo block 1 (6.8 km2); orthophoto mosaic from the
# shared cache with internal JPEG overviews 36 MB on a 7 km2 mallorca test block
MB_PER_KM2 = {"LiDAR rasters": 10, "orthophoto mosaic": 5.2, "spots, seabed": 0.2}


def tile_box(t):
    e, n = int(t[:3]) * 1000, int(t[4:]) * 1000
    return box(e, n - 1000, e + 1000, n)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    code = sys.argv[1]
    cfg_all = json.load(open(f"{ROOT}/areas.json", encoding="utf-8"))
    cfg = cfg_all["areas"][code]
    outline = gpd.read_file(f"{ROOT}/{cfg['outline']}").to_crs(25831).union_all()
    margin = float(cfg["block_margin_m"])
    # land side of the strip: the holes are the land 'landward_m' inland of the coast, so the coast is their
    # boundary pushed out by that distance
    landward = float(gpd.read_file(f"{ROOT}/{cfg['outline']}").iloc[0].get("landward_m", 300))
    land = unary_union([gpd.GeoSeries([__import__("shapely").geometry.Polygon(r)]).buffer(landward).iloc[0]
                        for r in outline.interiors])
    coast = land.boundary

    if "--estimate" in sys.argv:
        x0, y0, x1, y1 = outline.bounds
        cand = [f"{e}-{n}" for e in range(int(x0 // 1000), int(x1 // 1000) + 1)
                for n in range(int(y0 // 1000) + 1, int(y1 // 1000) + 2)]
        land_strip = outline.intersection(land)
        tiles = sorted(t for t in cand if tile_box(t).intersects(land_strip))
        source = "estimated from the outline (tiles with land inside the strip)"
    else:
        files = glob.glob(f"{ROOT}/PNOA_2024_BAL_*.laz") + glob.glob(f"{ROOT}/lidars/PNOA_2024_BAL_*.laz")
        found = {re.search(r"BAL_(\d{3}-\d{4})_", f).group(1) for f in files if not f.endswith(".copc.laz")}
        tiles = sorted(t for t in found if tile_box(t).intersects(outline))
        source = f"{len(tiles)} downloaded tiles touching the outline (of {len(found)} on disk)"

    # position along the coast (the longest coast ring first, then islets)
    rings = sorted(getattr(coast, "geoms", [coast]), key=lambda r: -r.length)
    def pos(t):
        c = tile_box(t).centroid
        k = min(range(len(rings)), key=lambda i: rings[i].distance(c))
        return (k, rings[k].project(c))
    order = sorted(tiles, key=pos)

    blocks, cur = [], []
    def fits(ts):
        es = [int(t[:3]) for t in ts]; ns = [int(t[4:]) for t in ts]
        dims = sorted((max(es) - min(es) + 1, max(ns) - min(ns) + 1))
        return len(ts) <= MAX_TILES and dims[0] <= MAX_BLOCK[0] and dims[1] <= MAX_BLOCK[1]
    for t in order:
        if cur and not fits(cur + [t]):
            blocks.append(cur); cur = []
        cur.append(t)
    if cur:
        blocks.append(cur)

    def work_km2(b):
        es = [int(t[:3]) for t in b]; ns = [int(t[4:]) for t in b]
        return ((max(es) - min(es) + 1) * 1000 + 2 * margin) * ((max(ns) - min(ns) + 1) * 1000 + 2 * margin) / 1e6
    works = [work_km2(b) for b in blocks]
    sizes = [len(b) for b in blocks]
    print(f"area {code}: {len(tiles)} tiles, {source}")
    print(f"blocks: {len(blocks)} (tiles per block: min {min(sizes)}, median {sorted(sizes)[len(sizes) // 2]}, "
          f"max {max(sizes)}); work extent per block up to {max(works):.1f} km2, total {sum(works):.0f} km2")
    print(f"peak memory (cliff_analysis.py) up to ~{max(works) * GB_PER_KM2:.1f} GB")
    per_km2 = sum(MB_PER_KM2.values())
    print(f"block outputs: ~{sum(works) * per_km2 / 1000:.0f} GB ({per_km2:g} MB per km2 of work extent: "
          f"{', '.join(f'{k} {v:g} MB' for k, v in MB_PER_KM2.items())}; {sum(works) / len(tiles):.1f} km2 per tile)")
    final = "--final" in sys.argv and "--estimate" not in sys.argv
    out = f"{ROOT}/{cfg['output_dir']}/{cfg.get('lidar_plan', 'block_plan.json')}"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as fh:
        fh.write('{"final": %s, "source": %s, "max_block_tiles": %s, "block_margin_m": %s,\n "tiles": %s,\n "blocks": [\n  %s\n ]}\n'
                 % (json.dumps(final), json.dumps(source), json.dumps(list(MAX_BLOCK)), json.dumps(margin),
                    json.dumps(tiles), ",\n  ".join(json.dumps(b) for b in blocks)))
    print(f"plan written to {out} ({'final: the LiDAR steps will use it' if final else 'not final: LiDAR steps stay pending'})")


if __name__ == "__main__":
    main()
