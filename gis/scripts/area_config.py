"""Configuratia zonei de lucru (area) pentru toate scripturile din pipeline.

Zonele sunt in gis/areas.json. Zona se alege cu variabila de mediu DIVESPOT_AREA (implicit "default_area",
adica east_coast). In consola Python din QGIS, inainte de exec(...):
    import os; os.environ["DIVESPOT_AREA"] = "porto_cristo"

Fiecare script incarca zona cu functia _load_area() de la inceputul lui (gaseste folderul proiectului si
importa acest modul), apoi foloseste AREA.out, AREA.dates, AREA.laz_files() etc.
Erorile de configurare opresc scriptul cu un mesaj clar (AreaConfigError).
"""
import json
import os
import re

AREA_ENV = "DIVESPOT_AREA"
BLOCK_ENV = "DIVESPOT_BLOCK"                   # 1, 2, ... (doar zonele cu mai multe blocuri)
CODE_RE = re.compile(r"^[a-z0-9_]+$")          # acelasi format ca Spot.area din backend
TILE_RE = re.compile(r"^\d{3}-\d{4}$")         # <E km>-<N km> (coltul NV al dalei PNOA LiDAR)
DATE_RE = re.compile(r"^\d{8}$")
SCENE_RE = re.compile(r"^\d{8}_\d{6}_\d{2}_[0-9a-f]{4}$")
CLIP_KEYS = {"north", "south", "west", "east"}
MODELS = ("stumpf", "stumpf2", "lyzenga")         # modelele din calibrate_sdb.py
COMBINE = ("min", "median")
PLANET_NODATA = ("land", "lidar")
ID_STEP = 100000                                  # id_offset: multiplu de 100000 (cel mult 99999 puncte pe zona)
REQUIRED = ("name", "output_dir", "bbox_ll", "lidar_tiles", "planet", "icesat2_polygon", "ortho_margin_m",
            "s2_grid_32631", "wave_point", "depth", "edges", "lidar_rasters", "lidar_blocks", "block_margin_m")
# O zona mare (ex. toata insula) poate porni inainte sa existe datele ei: "outline" (fasia de coasta, GeoJSON),
# "lidar_plan" in loc de lidar_tiles/lidar_blocks (blocurile din tools/plan_blocks.py) si "planet": "pending".
# Pasii care au nevoie de datele lipsa se opresc cu un mesaj clar (PENDING_HINT).
PENDING = "pending"
PENDING_HINT = {
    "lidar": "its LiDAR tiles are not planned yet: when they are downloaded, run tools/plan_blocks.py <area>",
    "planet": "its Planet scenes are not listed yet: set planet.dates and planet.reference_date in areas.json",
}


class AreaConfigError(Exception):
    """Configuratie de zona lipsa sau gresita (gis/areas.json / DIVESPOT_AREA)."""


def _fail(msg):
    raise AreaConfigError(msg)


def _bbox(v, what):
    if not (isinstance(v, list) and len(v) == 4 and all(isinstance(x, (int, float)) for x in v)):
        _fail(f"{what} must be a list of 4 numbers [west, south, east, north]")
    if not (v[0] < v[2] and v[1] < v[3]):
        _fail(f"{what} must be [west, south, east, north] with west < east and south < north, got {v}")
    return [float(x) for x in v]


class Area:
    """O zona din areas.json, validata. Caile sunt absolute, cu '/'."""

    def __init__(self, root, code, cfg):
        self.root = root
        self.code = code
        self.cfg = cfg
        self.pending = set()
        self.outline_path = None
        if cfg.get("outline") is not None:
            o = str(cfg["outline"]).strip("/")
            if os.path.isabs(o) or ".." in o.split("/") or not os.path.exists(f"{root}/{o}"):
                _fail(f"area '{code}': outline must be a GeoJSON file inside gis/, got '{cfg['outline']}'")
            self.outline_path = f"{root}/{o}"
        if "lidar_plan" in cfg and not ("lidar_tiles" in cfg or "lidar_blocks" in cfg):
            plan = f"{root}/{str(cfg['output_dir']).strip('/')}/{cfg['lidar_plan']}"
            pj = json.load(open(plan, encoding="utf-8")) if os.path.exists(plan) else {}
            if pj.get("final"):
                cfg = dict(cfg, lidar_tiles=pj["tiles"], lidar_blocks=pj["blocks"])
            else:                                   # lipsa sau doar estimat din contur
                self.pending.add("lidar")
                cfg = dict(cfg, lidar_tiles=["000-0000"], lidar_blocks=[["000-0000"]])
        if cfg.get("planet") == PENDING:
            self.pending.add("planet")
            cfg = dict(cfg, planet={"folder": "-", "dates": {"20000101": ["20000101_000000_00_0000"]},
                                    "reference_date": "20000101"})
        missing = [k for k in REQUIRED if k not in cfg]
        if missing:
            _fail(f"area '{code}' in areas.json is missing: {', '.join(missing)}")
        self.name = cfg["name"]
        out = cfg["output_dir"].strip("/")
        if os.path.isabs(out) or ".." in out.split("/"):
            _fail(f"area '{code}': output_dir must be a folder inside gis/, got '{cfg['output_dir']}'")
        self.out = f"{root}/{out}"
        self.bbox_ll = _bbox(cfg["bbox_ll"], f"area '{code}': bbox_ll")

        tiles = cfg["lidar_tiles"]
        if not (isinstance(tiles, list) and tiles):
            _fail(f"area '{code}': lidar_tiles must be a non-empty list like [\"525-4372\"]")
        bad = [t for t in tiles if not (isinstance(t, str) and TILE_RE.match(t))]
        if bad:
            _fail(f"area '{code}': bad LiDAR tile names {bad} (expected <E km>-<N km>, e.g. 525-4372)")
        if len(set(tiles)) != len(tiles):
            _fail(f"area '{code}': lidar_tiles has duplicates")
        self._lidar_tiles = list(tiles)
        self.lidar_rasters = cfg["lidar_rasters"]
        if self.lidar_rasters not in ("release", "pdal"):
            _fail(f"area '{code}': lidar_rasters must be \"release\" (rasters from the GitHub Release) or \"pdal\" "
                  "(built by lidar_rasters.py)")
        blocks = cfg["lidar_blocks"]
        if not (isinstance(blocks, list) and blocks and all(isinstance(b, list) and b for b in blocks)):
            _fail(f"area '{code}': lidar_blocks must be a list of tile lists, e.g. [[\"525-4372\", \"525-4373\"]]")
        flat = [t for b in blocks for t in b]
        if sorted(flat) != sorted(tiles):
            extra = sorted(set(flat) - set(tiles)); miss = sorted(set(tiles) - set(flat))
            dup = sorted({t for t in flat if flat.count(t) > 1})
            _fail(f"area '{code}': every LiDAR tile must be in exactly one block "
                  f"(not in lidar_tiles: {extra}, in no block: {miss}, in several blocks: {dup})")
        self._lidar_blocks = [list(b) for b in blocks]
        self.block_margin_m = float(cfg["block_margin_m"])
        if not (0 <= self.block_margin_m <= 1000) or self.block_margin_m % 10:
            # pdal_wrench rotunjeste limitele la 6 cifre semnificative (10 m pe axa N)
            _fail(f"area '{code}': block_margin_m must be a multiple of 10 m between 0 and 1000")
        if len(blocks) > 1 and self.block_margin_m == 0:
            _fail(f"area '{code}': an area with several blocks needs block_margin_m > 0 (spots near block edges)")
        self.block = None                          # ales in load() (DIVESPOT_BLOCK); 1 pentru un singur bloc

        pl = cfg["planet"]
        for k in ("folder", "dates", "reference_date"):
            if k not in pl:
                _fail(f"area '{code}': planet.{k} is missing")
        self._planet_dir = f"{root}/{pl['folder'].strip('/')}"
        dates = pl["dates"]
        if not (isinstance(dates, dict) and dates):
            _fail(f"area '{code}': planet.dates must map YYYYMMDD -> [scene ids]")
        for d, ids in dates.items():
            if not DATE_RE.match(d):
                _fail(f"area '{code}': planet date '{d}' is not YYYYMMDD")
            if not (isinstance(ids, list) and ids):
                _fail(f"area '{code}': planet.dates['{d}'] must be a non-empty list of scene ids")
            for sid in ids:
                if not (isinstance(sid, str) and SCENE_RE.match(sid)):
                    _fail(f"area '{code}': '{sid}' is not a PlanetScope scene id (YYYYMMDD_HHMMSS_NN_xxxx)")
                if sid[:8] != d:
                    _fail(f"area '{code}': scene {sid} is listed under date {d}")
        self._dates = {d: list(dates[d]) for d in sorted(dates)}
        if pl["reference_date"] not in self._dates:
            _fail(f"area '{code}': planet.reference_date {pl['reference_date']} is not one of {list(self._dates)}")
        self._reference_date = pl["reference_date"]

        poly = cfg["icesat2_polygon"]
        if not (isinstance(poly, list) and len(poly) >= 3 and all(isinstance(p, list) and len(p) == 2 for p in poly)):
            _fail(f"area '{code}': icesat2_polygon must be a list of [lon, lat] pairs (at least 3)")
        self.icesat2_polygon = [[float(p[0]), float(p[1])] for p in poly]
        self.ortho_margin_m = float(cfg["ortho_margin_m"])
        self.s2_grid_32631 = tuple(_bbox(cfg["s2_grid_32631"], f"area '{code}': s2_grid_32631"))
        wp = cfg["wave_point"]
        if not (isinstance(wp, dict) and -90 <= wp.get("lat", 999) <= 90 and -180 <= wp.get("lon", 999) <= 180):
            _fail(f"area '{code}': wave_point must be {{\"lat\": .., \"lon\": ..}}")
        self.wave_point = {"lat": float(wp["lat"]), "lon": float(wp["lon"])}
        clip = cfg.get("layer_clip") or {}
        if not isinstance(clip, dict) or set(clip) - CLIP_KEYS:
            _fail(f"area '{code}': layer_clip may only have the keys {sorted(CLIP_KEYS)} (degrees)")
        self.layer_clip = {k: float(v) for k, v in clip.items()}

        dep = cfg["depth"]
        if not isinstance(dep, dict) or set(dep) - {"dates", "models", "combine"}:
            _fail(f"area '{code}': depth must be {{\"dates\": .., \"models\": .., \"combine\": ..}}")
        dd = dep.get("dates", "all")
        if dd == "all":
            self._depth_dates = list(self._dates)
        elif isinstance(dd, list) and dd and all(d in self._dates for d in dd):
            self._depth_dates = sorted(set(dd))
        elif "planet" in self.pending:
            self._depth_dates = list(self._dates)   # verificat cand se completeaza planet
        else:
            _fail(f"area '{code}': depth.dates must be \"all\" or a non-empty list of planet dates {list(self._dates)}")
        mm = dep.get("models", "auto")
        if mm == "auto":
            mm = {}
        if "planet" in self.pending:
            mm = {}
        if not isinstance(mm, dict) or set(mm) - set(self._depth_dates):
            _fail(f"area '{code}': depth.models must be \"auto\" or {{date: model}} for dates in {self._depth_dates}")
        for d, m in mm.items():
            if m != "auto" and m not in MODELS:
                _fail(f"area '{code}': depth.models['{d}'] = '{m}'; use auto or one of {', '.join(MODELS)}")
        self._depth_models = {d: mm.get(d, "auto") for d in self._depth_dates}
        self.depth_combine = dep.get("combine", "min")
        if self.depth_combine not in COMBINE:
            _fail(f"area '{code}': depth.combine must be one of {COMBINE}")
        edges = cfg["edges"]
        if not isinstance(edges, dict) or edges.get("planet_nodata") not in PLANET_NODATA:
            _fail(f"area '{code}': edges.planet_nodata must be one of {PLANET_NODATA}")
        self.planet_nodata = edges["planet_nodata"]
        # aplicatia web: numerele punctelor = fid + id_offset (unice intre zone, pentru legaturile #punct-<n>)
        self.id_offset = cfg.get("id_offset", 0)
        if not (isinstance(self.id_offset, int) and self.id_offset >= 0 and self.id_offset % ID_STEP == 0):
            _fail(f"area '{code}': id_offset must be 0 or a multiple of {ID_STEP}")
        # folderul web comun (servit ca /gis-prototype); east_coast (output_dir "outputs") pastreaza caile vechi
        self.web = f"{root}/outputs/webapp"
        legacy = out == "outputs"
        self.web_tiles = "tiles" if legacy else f"tiles/{code}"
        self.web_layers = "layers" if legacy else f"layers/{code}"
        tu = cfg.get("tiles_url")
        if tu is not None and not (isinstance(tu, str) and tu.endswith("/")):
            _fail(f"area '{code}': tiles_url must be a URL or path ending in '/', e.g. \"https://example.org/tiles/{code}/\"")
        self.tiles_url = tu or f"{self.web_tiles}/"

    # ---------------------------------------------------------------- date care pot lipsi inca (pending)
    def require(self, what):
        """Opreste pasul daca zona nu are inca datele 'lidar' sau 'planet' (vezi PENDING_HINT)."""
        if what in self.pending:
            _fail(f"area '{self.code}': {PENDING_HINT[what]}")

    lidar_tiles = property(lambda self: (self.require("lidar"), self._lidar_tiles)[1])
    lidar_blocks = property(lambda self: (self.require("lidar"), self._lidar_blocks)[1])
    planet_dir = property(lambda self: (self.require("planet"), self._planet_dir)[1])
    dates = property(lambda self: (self.require("planet"), self._dates)[1])
    date_list = property(lambda self: list(self.dates))
    reference_date = property(lambda self: (self.require("planet"), self._reference_date)[1])
    depth_dates = property(lambda self: (self.require("planet"), self._depth_dates)[1])
    depth_models = property(lambda self: (self.require("planet"), self._depth_models)[1])

    def outline(self, crs=25831):
        """Conturul zonei (shapely, in crs), sau None daca zona nu are 'outline'."""
        if not self.outline_path:
            return None
        import geopandas as gpd
        return gpd.read_file(self.outline_path).to_crs(crs).union_all()

    def coastline(self, crs=25831):
        """Linia tarmului aproximata din contur: fasia are gauri pe uscat, la landward_m de tarm, deci tarmul e
        marginea lor impinsa cu landward_m spre mare (MultiLineString, in crs)."""
        if not self.outline_path:
            return None
        import geopandas as gpd
        from shapely.geometry import Polygon
        from shapely.ops import unary_union
        g = gpd.read_file(self.outline_path)
        landward = float(g.iloc[0].get("landward_m", 300)) if "landward_m" in g.columns else 300.0
        u = g.to_crs(25831).union_all()
        rings = [r for p in getattr(u, "geoms", [u]) for r in p.interiors]
        land = unary_union([Polygon(r).buffer(landward) for r in rings])
        return gpd.GeoSeries([land.boundary], crs=25831).to_crs(crs).iloc[0]

    # ---------------------------------------------------------------- cai
    def path(self, *parts):
        """Cale in folderul de iesiri al zonei, ex. AREA.path("water", "water_mask.tif")."""
        return "/".join([self.out] + [p.strip("/") for p in parts])

    def web_path(self, *parts):
        """Cale in folderul web comun (outputs/webapp), ex. AREA.web_path(AREA.web_tiles)."""
        return "/".join([self.web] + [p.strip("/") for p in parts])

    def outdir(self, *parts):
        """Ca path(), dar creeaza folderul."""
        p = self.path(*parts)
        os.makedirs(p, exist_ok=True)
        return p

    # ---------------------------------------------------------------- LiDAR
    @staticmethod
    def tile_box(tile):
        """Extinderea unei dale PNOA <E>-<N> in EPSG:25831: (xmin, ymin, xmax, ymax)."""
        e, n = int(tile[:3]) * 1000, int(tile[4:]) * 1000
        return e, n - 1000, e + 1000, n

    @property
    def lidar_bounds(self):
        boxes = [self.tile_box(t) for t in self.lidar_tiles]
        return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))

    def laz_files(self, check=True, tiles=None):
        files = [f"{self.root}/PNOA_2024_BAL_{t}_H31_NPC03.laz" for t in (tiles or self.lidar_tiles)]
        if check:
            missing = [os.path.basename(f) for f in files if not os.path.exists(f)]
            if missing:
                _fail(f"area '{self.code}': LiDAR tiles not found in {self.root}: {', '.join(missing)} "
                      "(download them from the CNIG centre de descargas, see README -> Getting the data)")
        return files

    # ---------------------------------------------------------------- blocuri de procesare
    @property
    def n_blocks(self):
        return len(self.lidar_blocks)

    def require_block(self):
        """Pasii pe bloc (lidar_rasters, ortofoto, seabed_type, cliff_analysis) cer un bloc ales."""
        if self.block is None:
            _fail(f"area '{self.code}' has {self.n_blocks} processing blocks: set {BLOCK_ENV} to 1..{self.n_blocks} "
                  f"(or use tools/run_area.sh, which loops over them)")
        return self.block

    @property
    def block_dir(self):
        """Folderul blocului: folderul zonei daca are un singur bloc, altfel <zona>/blocks/<n>."""
        if self.n_blocks == 1:
            return self.out
        return f"{self.out}/blocks/{self.require_block()}"

    def bpath(self, *parts):
        """Cale in folderul blocului ales, ex. AREA.bpath("lidar", "dtm_1m.tif")."""
        return "/".join([self.block_dir] + [p.strip("/") for p in parts])

    def block_core(self, block=None):
        """Extinderea dalelor blocului (EPSG:25831): punctele gasite aici apartin blocului."""
        tiles = self.lidar_blocks[(block or self.require_block()) - 1]
        boxes = [self.tile_box(t) for t in tiles]
        return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))

    def block_work(self, block=None):
        """Extinderea de lucru a blocului: nucleul + block_margin_m de jur imprejur."""
        x0, y0, x1, y1 = self.block_core(block)
        m = self.block_margin_m
        return (x0 - m, y0 - m, x1 + m, y1 + m)

    def block_tiles(self, block=None):
        """Dalele zonei care ating extinderea de lucru a blocului (nucleu + margine)."""
        x0, y0, x1, y1 = self.block_work(block)
        return [t for t in self.lidar_tiles
                if self.tile_box(t)[0] < x1 and self.tile_box(t)[2] > x0 and self.tile_box(t)[1] < y1 and self.tile_box(t)[3] > y0]

    def raster(self, *parts):
        """Raster la nivel de zona: <nume>.tif sau, pentru zonele cu blocuri, mozaicul <nume>.vrt (merge_blocks.py)."""
        p = self.path(*parts)
        if not os.path.exists(p) and p.endswith(".tif") and os.path.exists(p[:-4] + ".vrt"):
            return p[:-4] + ".vrt"
        return p

    # ---------------------------------------------------------------- Planet
    def first_scene(self, date):
        return self.dates[date][0]

    def require_planet(self):
        """Verifica scenele (SR 8 benzi, UDM2, metadata) inainte de un pas care le citeste."""
        if not os.path.isdir(self.planet_dir):
            _fail(f"area '{self.code}': Planet folder not found: {self.planet_dir}")
        missing = []
        for ids in self.dates.values():
            for sid in ids:
                for suf in ("_3B_AnalyticMS_SR_8b_clip.tif", "_3B_udm2_clip.tif", "_metadata.json"):
                    if not os.path.exists(f"{self.planet_dir}/{sid}{suf}"):
                        missing.append(sid + suf)
        if missing:
            _fail(f"area '{self.code}': {len(missing)} Planet files missing in {self.planet_dir}, "
                  f"e.g. {', '.join(missing[:3])}")

    def combine_depths(self, values):
        """Combina adancimile pe date dupa depth.combine (min = cea mai mica, median); ignora None/NaN."""
        v = [x for x in values if x is not None and x == x]
        if not v:
            return None
        if self.depth_combine == "min":
            return min(v)
        v = sorted(v)
        k = len(v) // 2
        return v[k] if len(v) % 2 else (v[k - 1] + v[k]) / 2

    # ---------------------------------------------------------------- marginea imaginii Planet
    def ray_blockers(self, water, gt, wkt):
        """Celulele care opresc o raza (valuri) pe grila mastii de apa Planet (3 m), ca matrice booleana.

        edges.planet_nodata = "land": tot ce nu e apa opreste raza, inclusiv lipsa datelor Planet (ca in Task A).
        edges.planet_nodata = "lidar": unde data de referinta nu are pixeli senini (water/planet_valid.tif = 0)
        decide masca marii LiDAR (lidar/sea_mask_1m.tif, 0 = uscat); unde nu e nici LiDAR, celula ia clasa celui
        mai apropiat pixel Planet senin (comanda Planet e o fasie de coasta: lipsa datelor din larg devine mare,
        cea din interiorul insulei devine uscat). Razele care ies din grila raman deschise, ca inainte.
        """
        if self.planet_nodata == "land":
            return ~water
        import numpy as np
        from osgeo import gdal
        from scipy import ndimage
        pv, sm = self.path("water", "planet_valid.tif"), self.raster("lidar", "sea_mask_1m.tif")
        for p in (pv, sm):
            if not os.path.exists(p):
                _fail(f"area '{self.code}': edges.planet_nodata = lidar needs {p} (run water_products.py and "
                      "cliff_analysis.py first)")
        valid = gdal.Open(pv).ReadAsArray() == 1
        if valid.shape != water.shape:
            _fail(f"area '{self.code}': {pv} does not match the water mask grid; rerun water_products.py")
        h, w = water.shape
        ds = gdal.Warp("", sm, format="MEM", dstSRS=wkt, outputBounds=(gt[0], gt[3] + h * gt[5], gt[0] + w * gt[1], gt[3]),
                       width=w, height=h, resampleAlg="near", srcNodata=255, dstNodata=255)
        lid = ds.GetRasterBand(1).ReadAsArray()
        ds = None
        iy, ix = ndimage.distance_transform_edt(~valid, return_distances=False, return_indices=True)
        nearest_land = ~water[iy, ix]               # clasa celui mai apropiat pixel Planet senin
        del iy, ix
        return np.where(valid, ~water, np.where(lid != 255, lid == 0, nearest_land))

    def describe(self):
        b = "" if self.block is None or self.n_blocks == 1 else f", block {self.block}/{self.n_blocks}"
        p = f"; pending: {', '.join(sorted(self.pending))}" if self.pending else ""
        return f"[area] {self.code} ({self.name}{b}{p}) -> {self.out}"


def read_config(root):
    p = f"{root}/areas.json"
    if not os.path.exists(p):
        _fail(f"areas.json not found in {root}")
    try:
        with open(p, encoding="utf-8") as fh:
            data = json.load(fh)
    except json.JSONDecodeError as e:
        _fail(f"{p} is not valid JSON: {e}")
    if not isinstance(data.get("areas"), dict) or not data["areas"]:
        _fail(f"{p} must contain an \"areas\" object with at least one area")
    return data


def all_codes(root):
    """Codurile tuturor zonelor din areas.json, in ordinea din fisier."""
    return list(read_config(root.replace("\\", "/").rstrip("/"))["areas"])


def load(root, code=None):
    """Zona aleasa: argumentul code, altfel DIVESPOT_AREA, altfel default_area din areas.json."""
    root = root.replace("\\", "/").rstrip("/")
    data = read_config(root)
    code = code or os.environ.get(AREA_ENV) or data.get("default_area") or "east_coast"
    code = code.strip()
    if not CODE_RE.match(code):
        _fail(f"{AREA_ENV}='{code}' is not a valid area code (lowercase letters, digits, _)")
    if code not in data["areas"]:
        _fail(f"area '{code}' is not in areas.json; known areas: {', '.join(sorted(data['areas']))}")
    seen, offsets = {}, {}
    for c, cfg in data["areas"].items():
        if not CODE_RE.match(c):
            _fail(f"areas.json: '{c}' is not a valid area code (lowercase letters, digits, _)")
        out = cfg.get("output_dir", "").strip("/")
        if out in seen:
            _fail(f"areas.json: areas '{seen[out]}' and '{c}' write to the same output_dir '{out}'")
        seen[out] = c
        off = cfg.get("id_offset", 0)
        if off in offsets:
            _fail(f"areas.json: areas '{offsets[off]}' and '{c}' have the same id_offset {off}")
        offsets[off] = c
    area = Area(root, code, data["areas"][code])
    blk = os.environ.get(BLOCK_ENV, "").strip()
    if "lidar" in area.pending:
        if blk:
            area.require("lidar")
    elif area.n_blocks == 1:
        area.block = 1
    elif blk:
        if not (blk.isdigit() and 1 <= int(blk) <= area.n_blocks):
            _fail(f"{BLOCK_ENV}='{blk}': area '{code}' has blocks 1..{area.n_blocks}")
        area.block = int(blk)
    print(area.describe(), flush=True)
    return area
