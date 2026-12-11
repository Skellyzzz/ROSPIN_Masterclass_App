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
CODE_RE = re.compile(r"^[a-z0-9_]+$")          # acelasi format ca Spot.area din backend
TILE_RE = re.compile(r"^\d{3}-\d{4}$")         # <E km>-<N km> (coltul NV al dalei PNOA LiDAR)
DATE_RE = re.compile(r"^\d{8}$")
SCENE_RE = re.compile(r"^\d{8}_\d{6}_\d{2}_[0-9a-f]{4}$")
CLIP_KEYS = {"north", "south", "west", "east"}
REQUIRED = ("name", "output_dir", "bbox_ll", "lidar_tiles", "planet", "icesat2_polygon", "ortho_margin_m",
            "s2_grid_32631", "wave_point")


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
        self.lidar_tiles = list(tiles)

        pl = cfg["planet"]
        for k in ("folder", "dates", "reference_date"):
            if k not in pl:
                _fail(f"area '{code}': planet.{k} is missing")
        self.planet_dir = f"{root}/{pl['folder'].strip('/')}"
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
        self.dates = {d: list(dates[d]) for d in sorted(dates)}
        self.date_list = list(self.dates)
        if pl["reference_date"] not in self.dates:
            _fail(f"area '{code}': planet.reference_date {pl['reference_date']} is not one of {self.date_list}")
        self.reference_date = pl["reference_date"]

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

    # ---------------------------------------------------------------- cai
    def path(self, *parts):
        """Cale in folderul de iesiri al zonei, ex. AREA.path("water", "water_mask.tif")."""
        return "/".join([self.out] + [p.strip("/") for p in parts])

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

    def laz_files(self, check=True):
        files = [f"{self.root}/PNOA_2024_BAL_{t}_H31_NPC03.laz" for t in self.lidar_tiles]
        if check:
            missing = [os.path.basename(f) for f in files if not os.path.exists(f)]
            if missing:
                _fail(f"area '{self.code}': LiDAR tiles not found in {self.root}: {', '.join(missing)} "
                      "(download them from the CNIG centre de descargas, see README -> Getting the data)")
        return files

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

    def describe(self):
        return f"[area] {self.code} ({self.name}) -> {self.out}"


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
    seen = {}
    for c, cfg in data["areas"].items():
        if not CODE_RE.match(c):
            _fail(f"areas.json: '{c}' is not a valid area code (lowercase letters, digits, _)")
        out = cfg.get("output_dir", "").strip("/")
        if out in seen:
            _fail(f"areas.json: areas '{seen[out]}' and '{c}' write to the same output_dir '{out}'")
        seen[out] = c
    area = Area(root, code, data["areas"][code])
    print(area.describe(), flush=True)
    return area
