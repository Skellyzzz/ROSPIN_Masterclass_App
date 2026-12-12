# Dive Spot Finder – GIS pipeline

**Cliff-diving spot safety from Earth Observation & LiDAR.**

Built for the **ROSPIN Satellite Data Processing Masterclass** (3rd edition).

Dive Spot Finder finds coastal cliffs you can jump from and rates each one: is the water deep enough, are there rocks at the
entry, is there room for a run-up, where do you climb out, how often is the sea calm, and which months are best.
Everything is built from free or research-licensed data, much of it from satellites.

Areas (Mallorca, Spain): `east_coast`, the ~2 km test strip south of Cala Varques, 132 jump spots; and
`porto_cristo`, ~9 × 9 km of coast around Porto Cristo, 514 jump spots. See [Results per area](#results-per-area).
`mallorca`, the whole island's coast, is being prepared: see [`MALLORCA_PLAN.md`](MALLORCA_PLAN.md).

> Dive Spot Finder is a pre-selection tool, not a safety guarantee. Satellite-derived depth has an error of ~1–3 m and
> boulders in deep or dark water are not visible. Always check the depth on site and never jump alone.

## What it does

| Check | Data | Flags the spot when… |
| --- | --- | --- |
| Height and horizontal distance to the water | LiDAR | the water is more than 5 m away |
| Run-up, ledges, cracks behind the lip | LiDAR | there is no run-up or a ledge has to be cleared |
| Water depth at the entry | PlanetScope + ICESat-2 (satellite) | below 3 / 4 / 5 / 6 m for cliffs under 5 / 10 / 20 / over 20 m |
| Seabed type | PlanetScope (satellite) + Balearic habitat map | rocky or dark bottom |
| Rocks at the entry | 25 cm aerial orthophoto | rocks at the surface or visible boulders |
| Wave exposure | Open-Meteo wave history + coastline shape | exposed spot, frequent waves |
| Foam and turbidity | PlanetScope + Sentinel-2 (satellite) | frequent foam or turbid water |
| Swim route to a safe exit | LiDAR (shortest path through water) | exit more than 150 m away |
| Access | OpenStreetMap | (information only) |
| Best months | Open-Meteo + Sentinel-2 | (information only: ≥ 80% calm days, water ≥ 21 °C, little foam) |

Each spot gets **Promising / Caution / Unsafe** with the reasons spelled out, and a difficulty from Beginner (< 5 m)
to Extreme (> 20 m).

### Web app

- Map (Esri satellite) with the spots coloured by safety, filters, and a live 3-day wave forecast per spot.
- Spot sheet with the verdict, depth, seabed, run-up, swim to the exit, exposure, access and best months.
- **3D diorama** of each spot: a round tabletop model cut from the LiDAR terrain with the orthophoto on top, the
  satellite-derived seabed under translucent water, the animated jump arc (fall time, entry speed) and the swim route.
  Three modes: hybrid (terrain + LiDAR point texture), 3D model, LiDAR points.
- **Tiled 3D data:** terrain, texture and points are stored once in 50 × 50 m tiles (43 MB for `east_coast`, 173 MB for `porto_cristo`). A
  diorama downloads only the tiles inside its circle (usually under 1 MB) and neighbouring spots reuse them.

## Data

### Satellite data

| Data | What it is | Used for |
| --- | --- | --- |
| PlanetScope SuperDove, 8 bands, 3 m | multispectral imagery, 3 dates per area (28 Aug 2024, 31 Aug 2025, 30 Aug 2026) | water depth, seabed type, turbidity, algae, foam |
| ICESat-2 ATL24 (NASA) | satellite laser bathymetry | calibrating the Planet depth |
| Sentinel-2 L2A (ESA Copernicus), 10 m | 565–567 cloud-free images per area, 2018–2026 | monthly foam and turbidity → best months |
| Esri World Imagery | satellite basemap | web map background |

### Other data

| Data | What it is | Used for |
| --- | --- | --- |
| LiDAR PNOA 2024 (IGN Spain) | airborne point cloud, 5–10 pts/m², RGB | cliff height and shape, run-up, exits, 3D model |
| PNOA orthophoto 25 cm (IGN Spain) | aerial photo, May 2024 | rocks at the entry, foam, 3D texture |
| Balearic seabed habitat map (IDEIB) | sand, Posidonia, rock with algae | seabed type at the entry |
| Open-Meteo Marine | wave and sea temperature history + forecast | exposure, best months, daily conditions |
| OpenStreetMap | paths, roads, parking | access |

## How it works

| Step | Script | Runs in | Per |
| --- | --- | --- | --- |
| 1 | `water_products.py` – water mask, corrections, turbidity, chlorophyll, depth ratio, seabed classes from Planet | QGIS | area |
| 2 | `fetch_icesat2_atl24.py` – ICESat-2 bottom photons via SlideRule (needs `SLIDERULE_GITHUB_TOKEN`) | venv | area |
| 3 | `calibrate_sdb.py` – calibrates the Planet depth on ICESat-2 (Stumpf / Lyzenga, leave-one-track-out) | QGIS | area |
| 4 | `lidar_rasters.py` – DTM (TIN of classes 2 + 9, edges ≤ 25 m), ground / water / vegetation heights, LiDAR footprint, sea mask | QGIS (PDAL) | block |
| 5 | `fetch_pnoa_ortho.py` – 25 cm orthophoto from the IGN WMS | QGIS | block |
| 6 | `ortho_rocks.py` – rocks, foam and dark objects at the cliff foot | QGIS | block |
| 7 | `seabed_type.py` – seabed type from the IDEIB habitat map | QGIS | block |
| 8 | `cliff_analysis.py` – terrain analysis, jump spots, swim routes, safety and difficulty | QGIS | block |
| 9 | `merge_blocks.py` – joins the blocks of an area (nothing to do for one-block areas) | QGIS | area |
| 10 | `wave_exposure.py` – wave exposure and monthly calm days per spot | QGIS | area |
| 11 | `osm_access.py` – access from OpenStreetMap (input: `fetch_osm_access.py`, run once per area) | QGIS | area |
| 12 | `s2_timeseries.py` – Sentinel-2 monthly statistics | venv | area |
| 13 | `export_app.py`, `export_tiles.py`, `export_layers.py` – web app data, 3D tiles and map layers | QGIS / venv / QGIS | area |
| 14 | `load_layers.py` – loads and styles all layers in the QGIS project (one layer per block for rasters that are not mosaicked) | QGIS | area |

`tools/run_area.sh <area> [step ...]` runs these in order (all of them without arguments, except that it stops
before step 2 when `SLIDERULE_GITHUB_TOKEN` is not set), looping the block steps over the area's blocks.

**Blocks.** Large areas are processed in blocks (`areas.json` -> `lidar_blocks`, groups of LiDAR tiles, at most
about 2 x 2 km so a block fits in memory) with `block_margin_m` of surrounding LiDAR (a multiple of 10 m), so spots
near a block edge see their surroundings. Block steps read and write `outputs/areas/<area>/blocks/<n>/`; choose the
block with `DIVESPOT_BLOCK` (1, 2, ...) in the QGIS console or for `tools/run_qgis_step.sh`. `merge_blocks.py` keeps
each block's spots inside its own tiles (no duplicates), renumbers them and builds area mosaics (sea mask, DTM,
orthophoto, seabed type). A swim route whose exit only counts because it touches the edge of the analysed block, or a spot whose
sea reaches the block edge without any exit, gets the warning `exit_may_be_farther`. Cells outside the area's LiDAR
tiles are no-data (footprint), not flat ground. `east_coast` is a single block without margin and keeps `outputs/`.
`export_tiles.py` exports areas with several blocks in 1 km pieces (each with its points and a 60 m border), so
memory stays near 1.5 GB whatever the area's size; one-block areas are exported in one piece as before. On
`east_coast` both ways give the same heights, textures and spot data and the same points in every tile; only the
order of the points in the files differs. For the same reason `lidar_rasters.py` builds the DTM of a block in 1 km
pieces (each piece's points cut out first, with a 60 m border), `ortho_rocks.py` classifies the 25 cm orthophoto in
1 km pieces with a 50 m border, and `s2_timeseries.py` computes the season statistics 128 rows at a time. On
`east_coast` the orthophoto classes and the Sentinel-2 statistics come out identical either way.

**LiDAR rasters.** `lidar_rasters = "pdal"` builds them with the QGIS PDAL algorithms; on the test strip this
reproduces the hand-made release rasters (same 132 spots, one swim distance 1 m different). `"release"` uses the
rasters from the GitHub Release and only adds the footprint and sea mask.

Detailed notes on every product and method: [`outputs/README.md`](outputs/README.md) (Romanian).

## Getting the data

- **In this repository:** code, the QGIS project, the jump spots (`outputs/spots`), swim routes, waves, ICESat-2,
  OpenStreetMap and Sentinel-2 statistics, and the complete web app with its 3D tiles.
- **[GitHub Release gis-data-v1](https://github.com/Skellyzzz/ROSPIN_Masterclass_App/releases/tag/gis-data-v1) (`dive-spot-finder-gis-data-v1.zip`):** the two LiDAR `.laz` tiles and the larger rasters (LiDAR, orthophoto,
  seabed, Sentinel-2). Unzip it into the `gis/` folder.
- **Not included: PlanetScope imagery** and the products that keep its pixel values (`outputs/water`). The Planet
  Education & Research license does not allow publishing them. With your own Planet access, order PSScene
  `analytic_8b_sr_udm2` for the area and rerun step 1.

### Running

All commands below run from the `gis/` folder.

- QGIS 4.2 (with PDAL): open `cliff_dive_spot_finder.qgz` (relative paths) and run a script from the Python console:
  `exec(open(QgsProject.instance().homePath() + "/scripts/<script>.py", encoding="utf-8").read())`
- Python 3.12 venv for the venv steps:
  `py -3.12 -m venv .venv-icesat2` then `.venv-icesat2/Scripts/python -m pip install -r requirements.txt`
- Web app locally: `py -m http.server 8765 --directory outputs/webapp`, then open http://localhost:8765

Scripts find the project folder automatically (the open QGIS project, or the parent of `scripts/`); set
`DIVESPOT_ROOT` to override it.

### Areas

Every area-specific value (LiDAR tiles, Planet scenes per date, reference date, ICESat-2 search polygon,
Sentinel-2 grid, wave point, map-layer clip) lives in [`areas.json`](areas.json), one entry per area code. All
scripts read it through one helper, `scripts/area_config.py`, which validates the entry and stops with a clear
message if something is missing or wrong. The area is chosen with the environment variable `DIVESPOT_AREA`
(default `east_coast`, the test strip; its outputs stay in `outputs/`).

- QGIS Python console: set the area once, then run the steps as usual:
  `import os; os.environ["DIVESPOT_AREA"] = "porto_cristo"`
- Shell / venv steps: `DIVESPOT_AREA=porto_cristo .venv-icesat2/bin/python scripts/s2_timeseries.py`

Each script prints the area it uses (`[area] east_coast (...) -> .../outputs`) as its first line.

Options per area in `areas.json`:

- `planet.dates`: scene ids per date, in priority order. `water_products.py` mosaics the frames of a date on the
  common 3 m grid of all the area's frames (they share one pixel lattice); the first frame wins where several are
  clear. `planet.reference_date` gives the water mask.
- `depth`: which dates feed the depth (`"dates": "all"` or a list), the model per date (`"models": "auto"` picks
  the lowest error in 0–10 m against ICESat-2, or `{"20240828": "stumpf"}`), and how dates are combined
  (`"combine": "min"`, the shallowest, or `"median"`). `east_coast` uses all dates, auto, min (the Task A result).
  The choice is written to `outputs/icesat2/calibration_report.json` (`depth_rule`).
- `edges.planet_nodata`: what counts where the reference date has no clear Planet pixels
  (`water/planet_valid.tif` = 0). `"land"` treats it as land (wave rays stop there); `"lidar"` lets the LiDAR sea
  mask decide, and where there is no LiDAR either, the nearest clear Planet pixel (so no-data beyond the order's
  coastal strip counts as sea offshore and as land inland). The cliff sea mask already falls back to LiDAR
  water points (class 9) where Planet has no data.
- `id_offset`: added to the pipeline's spot numbers (1, 2, ...) in the web data, so numbers stay unique across
  areas: the 3D prototype links to `#punct-<number>` and the backend keeps it as `source_id`. A multiple of
  100000, different for every area (`east_coast` 0, `porto_cristo` 100000).
- `tiles_url` (optional): where the browser loads the area's 3D tiles from, ending in `/`; a URL on another server
  once they are hosted elsewhere. Default: the local folder below.

**Web data layout** (`outputs/webapp/`, served by the frontend as `/gis-prototype`):

| Path | What | In git |
| --- | --- | --- |
| `index.html`, `viewer3d.js`, `deep-link.js`, `tiles-base.js`, `translations.js` | 3D prototype, shared by all areas | yes |
| `spots.js` | every exported area's spots (each with its `area`) and `META.areas` (wave point, tile address) | yes |
| `spots.geojson`, `spots_meta.json` | `east_coast` spots for the backend import; other areas: `outputs/areas/<area>/webapp/` | yes |
| `tiles/` | `east_coast` 3D tiles | yes |
| `tiles/<area>/` | other areas' 3D tiles | no (ignored; host them separately) |
| `layers/layers.json` | map layers, version 2: per layer one legend and one image per area | yes |
| `layers/*.png`, `layers/<area>/*.png` | layer images of `east_coast` / other areas, each cut at its `layer_clip` | yes |

Import an area into the backend (from `backend/`, dry run first):
`python -m scripts.import_spots --area porto_cristo ../gis/outputs/areas/porto_cristo/webapp/spots.geojson --dry-run`

**Large areas with an outline** (`mallorca`). `outline` is a GeoJSON coast strip (`outlines/`). Such an area can
start before its data exist: `"planet": "pending"` and `"lidar_plan": "block_plan.json"` (instead of
`lidar_tiles`/`lidar_blocks`) mark Planet and LiDAR as pending, and every step that needs them stops with a message.
`tools/plan_blocks.py <area>` groups the downloaded tiles into blocks along the coast (at most 3 × 2 km, ~4.3 GB
peak); `--final` marks the plan ready. Steps that need only the outline:

- `fetch_icesat2_atl24.py` (search polygon: the strip's outer edge, in `icesat2_polygon`);
- `fetch_wave_history.py`: waves and sea temperature at every `wave_points` entry (`waves/points/<id>/`);
- `fetch_osm_access.py`: paths and parking within 2 km of the coast, queried in ~20 km sections;
- `fetch_ortho_cache.py`: the 25 cm orthophoto of the whole strip, once, in 500 m JPEG cells (`ortho_cache/`);
  `fetch_pnoa_ortho.py` then builds each block's mosaic from it, with internal JPEG overviews.

The IDEIB habitat map: an area's own `seabed/ideib_layer4.geojson` is used if present (mallorca has the full layer
for the island, 286 polygons; the shared `outputs/seabed` copy has 115).

**Adding an area.**

1. Download the area's LiDAR tiles (CNIG centre de descargas, `PNOA-2024-...-<E>-<N>-...laz`) into `gis/` and order
   the PlanetScope `analytic_8b_sr_udm2` scenes for its dates (one folder per order, as for `east_coast`).
2. Add an entry to `areas.json`, copying `porto_cristo`: `output_dir` (`outputs/areas/<area>`), `bbox_ll`,
   `lidar_tiles`, `lidar_blocks` (groups of at most about 2 × 2 tiles) and `block_margin_m`, `planet.dates` and
   `reference_date`, `icesat2_polygon`, `s2_grid_32631`, `wave_point`, `layer_clip`, `depth`, `edges`, and an
   `id_offset` not used by any other area. `scripts/area_config.py` checks the entry when a step starts.
3. Download the OpenStreetMap paths and parking once:
   `DIVESPOT_AREA=<area> .venv-icesat2/bin/python scripts/fetch_osm_access.py`. The seabed step uses
   `outputs/seabed/ideib_layer4.geojson`, which covers all of Mallorca, unless the area has its own copy.
4. Run everything: `SLIDERULE_GITHUB_TOKEN=... tools/run_area.sh <area>` (under an hour for `porto_cristo` on a 15 GB
   laptop; every step logs to `~/divespot_logs/`).
5. Check the spots in QGIS (`load_layers.py`), then import them into the backend (dry run first, see above) and
   host `outputs/webapp/tiles/<area>/` with the web app, or set `tiles_url`.

**Running one step for one area.** Pick the area with `DIVESPOT_AREA`, and for block steps the block with
`DIVESPOT_BLOCK`; or let `run_area.sh` loop over the blocks:

    tools/run_area.sh porto_cristo ortho_rocks seabed_type          # these steps, all blocks, in order
    DIVESPOT_AREA=porto_cristo DIVESPOT_BLOCK=2 tools/run_qgis_step.sh cliff_analysis
    DIVESPOT_AREA=porto_cristo .venv-icesat2/bin/python scripts/s2_timeseries.py

After a block step, rerun `merge_blocks` and the area steps after it.

**Output layout of an area** (`east_coast` uses `outputs/` and has no `blocks/`):

| Path in `outputs/areas/<area>/` | What | In git |
| --- | --- | --- |
| `water/` | Planet products (depth, turbidity, seabed classes) | never (Planet license) |
| `icesat2/` | ATL24 photons (`.gpkg`, `.csv`) and `calibration_report.json` | yes; `.parquet` ignored, and for `mallorca` the photons too (85 MB; `fetch_icesat2_atl24.py` rebuilds them in under a minute) |
| `blocks/<n>/lidar/`, `ortho/`, `seabed/`, `spots/` | each block's rasters, orthophoto and spots | no |
| `lidar/`, `ortho/`, `seabed/` | area mosaics from `merge_blocks.py` (`.vrt` over the blocks, sea mask `.tif`); `seabed/` also an area's own IDEIB download | no |
| `ortho_cache/` | outline areas: the orthophoto of the whole strip in 500 m JPEG cells (`fetch_ortho_cache.py`) | no |
| `block_plan.json` | outline areas: the LiDAR blocks from `tools/plan_blocks.py` | yes |
| `spots/` | `cliff_spots.gpkg` (all blocks merged), `summary.json` | yes |
| `waves/` | wave history and exposure; outline areas: `points.json` and per point `grid_point.json`, `sst_monthly.json` | yes; outline areas' per-point hourly CSVs ignored (`fetch_wave_history.py`) |
| `osm/` | OpenStreetMap input (`access_raw.json`) and access (`osm_access.gpkg`) | yes; `_parts/` (download cache) ignored, and `mallorca`'s `access_raw.json` (31 MB) |
| `s2/` | Sentinel-2 statistics (`.json` in git; rasters and `cache_v2/` ignored) | `.json` only |
| `webapp/` | `spots.geojson` and `spots_meta.json` for the backend import | yes |

## Results per area

Depth calibration against ICESat-2 (leave-one-track-out; the model is picked per date by the lowest error in
0–10 m). The margin is subtracted from the depth used for safety (`depth_est_m`).

| Area | ICESat-2 | Date | Model | RMSE | R² | RMSE 0–5 m | RMSE 5–10 m | Margin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `east_coast` | 1,326 samples, 26 tracks | 28 Aug 2024 | Stumpf | 1.74 m | 0.84 | 1.47 m (n=41) | 1.14 m (n=94) | 1.25 m |
| | | 31 Aug 2025 | Lyzenga | 1.74 m | 0.85 | 1.46 m (n=41) | 3.01 m (n=91) | 2.63 m |
| | | 30 Aug 2026 | Lyzenga | 1.59 m | 0.87 | 2.53 m (n=43) | 1.85 m (n=87) | 2.10 m |
| `porto_cristo` | 3,593 samples, 70 tracks | 28 Aug 2024 | Stumpf | 1.95 m | 0.87 | 1.33 m (n=676) | 1.90 m (n=737) | 1.65 m |
| | | 31 Aug 2025 | Lyzenga | 2.79 m | 0.72 | 2.56 m (n=674) | 3.93 m (n=681) | 3.32 m |
| | | 30 Aug 2026 | Lyzenga | 2.35 m | 0.81 | 2.42 m (n=675) | 2.66 m (n=756) | 2.55 m |

The depth of a spot is the shallowest of the three dates (`depth.combine = "min"`). On `porto_cristo` the
31 Aug 2025 date (two Planet frames) is the weakest.

| Area | Spots | Promising | Caution | Unsafe | 3D tiles |
| --- | --- | --- | --- | --- | --- |
| `east_coast` | 132 | 6 | 51 | 75 | 272 tiles, 43 MB |
| `porto_cristo` | 514 | 6 | 113 | 395 | 1,312 tiles, 173 MB (not in git) |

### Running steps headless (Flatpak QGIS on Linux)

`tools/run_qgis_step.sh <step>` runs one script in the Flatpak QGIS 4.4 (`org.qgis.qgis`, with PDAL) without the
GUI, the same way as the Python console: it opens `cliff_dive_spot_finder.qgz`, initialises Processing and runs
`scripts/<step>.py`. It logs to `~/divespot_logs/<step>_<area>_<time>.log` (or `DIVESPOT_LOG_DIR`), with time and
peak memory at the end, and returns the step's exit code.

    DIVESPOT_AREA=east_coast tools/run_qgis_step.sh cliff_analysis

The Flatpak QGIS has no scipy, matplotlib or pip (`cliff_analysis.py`, `ortho_rocks.py` need scipy;
`export_layers.py` needs matplotlib). Install them once, with any host Python 3 pip, into
`tools/pylib-flatpak/` (ignored by git); the runner puts that folder on `PYTHONPATH`:

    .venv-icesat2/bin/pip install --target tools/pylib-flatpak --python-version 3.13 --implementation cp \
        --abi cp313 --platform manylinux2014_x86_64 --only-binary=:all: --no-deps -r tools/flatpak-pylib.txt

`--no-deps` matters: numpy must stay the Flatpak's own (1.26); a numpy 2 copy in that folder breaks GDAL inside
QGIS. Check with
`flatpak run --env=PYTHONPATH=$PWD/tools/pylib-flatpak --command=python3 org.qgis.qgis -c "import scipy, matplotlib"`.
If your QGIS has a different Python version, change `--python-version`/`--abi` to match
(`flatpak run --command=python3 org.qgis.qgis --version`).

`load_layers.py` also runs headless (it falls back to QGIS's own colour ramps), but the runner does not save the
project: use it as a check that every layer loads, and run it in the QGIS console to keep the layers. QGIS writes
to a GeoPackage when it opens one, so git may then show `.gpkg` files as changed although their data are the same.

## Known issues

- **Ortho values shift slightly when an area is split into blocks.** Running `east_coast` as two blocks (300 m
  margin) instead of one gives the same 132 spots with the same safety, difficulty and warnings, but the orthophoto
  values (`ortho_rock_m2`, `ortho_foam_pct`, `ortho_bottomvis_pct`, ...) change on about 44 spots, by at most 5.4 m²
  or 5 percentage points. Part of it is explained: a one-block run treats the end of the LiDAR data as coast, so sea
  within 30 m of it falls in the coastal band, while a block sees the Planet sea continuing past that edge. That does
  not explain all of it: the changed spots lie a median of about 500 m from the east edge of the LiDAR, and the rest
  of the cause has not been found.

## Team

- Dan Alupei
- Sebastian Ciui
- Gabriel Feraru
- Oana Tătărău
- Irinuca Ștefania Ungureanu
- Denisa Ileana Urda

## Licenses and attribution

Code: [MIT](LICENSE). Data keep their own licenses:

- Planet Team (2026). Planet Application Program Interface: In Space for Life on Earth. San Francisco, CA. https://api.planet.com
  — imagery under the Planet Education & Research program; only derived products are published here.
- LiDAR-PNOA 2024 and PNOA orthophoto: CC BY 4.0, © Instituto Geográfico Nacional (scne.es).
- Contains modified Copernicus Sentinel data (2018–2026).
- NASA ICESat-2 ATL24, accessed through SlideRule.
- Seabed habitats: Govern de les Illes Balears – IDEIB (CC BY-SA).
- Wave and sea-temperature data by Open-Meteo.com (CC BY 4.0).
- © OpenStreetMap contributors (ODbL).
- Basemap: Esri, Maxar, Earthstar Geographics.
