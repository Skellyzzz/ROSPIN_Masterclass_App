# Mallorca (whole coast): plan

Area `mallorca` in `areas.json`: the coast strip `outlines/mallorca_coast_strip.geojson` (1 km seaward, 300 m
inland, 540 km², 388 km of outer edge; OpenStreetMap land polygons, ODbL). The LiDAR (642 PNOA 2024 tiles,
~22.5 GB) and the Planet imagery (3 dates) are still downloading, so the area is marked *pending* for both:
any step that needs them stops with a message instead of running on missing data.

## Done now (outline only)

| Step | Result | Size | In git |
| --- | --- | --- | --- |
| `fetch_icesat2_atl24.py` | 267,773 ATL24 bottom photons; 208,664 inside the strip (158,695 with confidence ≥ 0.75, 793 tracks, 2018–2026) | 98 MB | no (rerun: 35 s) |
| `fetch_wave_history.py` (new) | hourly waves (Oct 2021 – 2025) and sea temperature at 14 points, every ~25 km, 3 km beyond the strip; 14 different model cells, 2.4–6.7 km from the requested points | 36 MB | no |
| `fetch_osm_access.py` | 43,469 roads and paths and 144 parking nodes within 2 km of the coast, in 23 coast sections (section 8, around Palma, split twice after Overpass timeouts) | 31 MB (+31 MB of saved sections in `_parts/`) | no |
| IDEIB bionomy (layer 4) | the full layer for Mallorca: 286 polygons, covering 48% of the strip's sea (the shared `outputs/seabed` copy has 115 and covers 29%) | 72 MB | no |
| `fetch_ortho_cache.py` (new) | PNOA orthophoto 25 cm for the whole strip, once, in 3,196 cells of 500 m (799 km²), 43 min | 2.6 GB | no |
| `tools/plan_blocks.py` (new) | block plan estimated from the outline: 606 tiles in 136 blocks | | the script; the plan file is not |

Not run, because they need data that is still downloading:

- **Sentinel-2** (`s2_timeseries.py`) reads the Planet water mask to decide which pixels are sea, and only uses
  MGRS tile 31SED. Mallorca spans four tiles: 31SDD, 31SED, 31TDE and 31TEE. See below.
- **Seabed type** (`seabed_type.py`) rasterises the habitat polygons onto each block's LiDAR grid.
- **Wave exposure** (`wave_exposure.py`) needs the spots and the water mask.

## Blocks

`tools/plan_blocks.py mallorca` sorts the tiles by their position along the coast and groups them while a block's
box stays within 3 × 2 km (any orientation, at most 6 tiles). With `block_margin_m` = 300 the work extent is at
most 3.6 × 2.6 km = 9.4 km². The largest per-block memory is `cliff_analysis.py`, about 0.46 GB per km² of work
extent on porto_cristo (3.1 GB for 2.6 × 2.6 km), so **about 4.3 GB per block**. The other block steps already
work in 1 km pieces (`lidar_rasters`, `ortho_rocks`) and stay under 1.5 GB.

Estimate from the outline: 606 tiles (the download has 642: the coarse outline misses some islets and edge tiles),
**136 blocks**, median 4 tiles, 1,228 km² of work extent in total.

When the LiDAR download has finished:

    .venv-icesat2/bin/python tools/plan_blocks.py mallorca --final

writes `outputs/areas/mallorca/block_plan.json` from the tiles on disk and marks it final; the LiDAR steps
then use it. Without `--final` (or with `--estimate`) the plan is only informative.

**Time:** on porto_cristo the block steps took ~110 s per LiDAR tile (`lidar_rasters` 93 s), so the island needs
**~20 h** of block processing plus ~2 h of 3D tile export. `run_area.sh` should get a way to skip blocks that
are already done (their `spots/` exists), so the run can be split over several nights.

## Disk

Free now: 264 GB (269 GB before these downloads). Nothing in `outputs/areas/` is in git: `.git/info/exclude`
excludes the folder locally.

| What | Size |
| --- | --- |
| LiDAR tiles (download) | 22.5 GB (2.5 GB already here) |
| Planet, 3 dates over the strip (download) | ~2–4 GB (8-band SR, ~1.3 MB/km² per date, plus UDM2) |
| Orthophoto cache (`ortho_cache/`, downloaded) | 2.6 GB |
| Block outputs (`blocks/`): LiDAR rasters ~10 MB/km², orthophoto mosaic ~5 MB/km² (measured on a test block) | ~19 GB |
| Water products (`water/`), strip only, in chunks | ~2.5 GB |
| Sentinel-2 cache and statistics, strip only | ~4 GB |
| 3D tiles for the web app (~11 MB per LiDAR tile on porto_cristo) | ~7 GB |
| ICESat-2, waves, OSM, seabed (downloaded) | 0.3 GB |
| **Total** | **~61–63 GB**, leaving ~200 GB free |

Two changes keep the block outputs at ~19 GB instead of ~90 GB: the orthophoto comes from the shared cache (no
per-block download of overlapping margins and no uncompressed GeoTIFF per WMS tile, which was 335 MB of the 568 MB
of porto_cristo block 1), and the block mosaic gets internal JPEG overviews instead of a 114 MB `.ovr`. A 7 km²
test block built from the cache: 36 MB in 6 s (porto_cristo block 1 of the same size: 499 MB of orthophoto files).

## Water mask with cloud gaps

`water_products.py` builds `water_mask.tif` from one reference date: pixels that are clear in that date's UDM2
and have NIR < 0.06, then **only the largest connected patch**. Clear pixels of other dates are not used for the
mask. On east_coast and porto_cristo the reference date was fully clear. Over the whole island that breaks in two
ways:

1. A cloud across the strip cuts the sea into pieces, and every piece except the largest is dropped, i.e. whole
   stretches of coast lose their sea.
2. Pixels under clouds or cloud shadows are not water in the mask; downstream they count as land unless
   `edges.planet_nodata = "lidar"` (set for mallorca) lets the LiDAR sea mask decide.

Plan:

- **Fill from the other dates.** For each pixel take the first date in a priority order (`planet.mask_dates`,
  default: reference date first, then the other dates by clear share) where it is clear, and classify it there
  with the same NIR rule. Write `water_mask_date.tif` (which date decided each pixel, 0 = none) so seams can be
  checked.
- **Keep every patch connected to the open sea**, not just the largest. Seeds: water pixels in the outer 500 m of
  the strip (always sea in the outline). A cloud cutting the strip leaves both sides touching the seaward edge, so
  both are kept; inland ponds and cliff shadows are still dropped.
- `planet_valid.tif` becomes "clear in any mask date". What is left (no clear pixel in any of the 3 dates) is
  handled as today by `edges.planet_nodata = "lidar"`: LiDAR water points (class 9) and the LiDAR sea mask, and
  beyond the LiDAR the nearest clear Planet pixel.
- The per-date products stay as they are (`water & clear` of that date), and the depth combines only the dates
  that have a value (`calibrate_sdb.py` combines them with `np.nanmin`, which skips missing dates), so a pixel clouded on one date gets its depth
  from the other two.
- Report per date and per block the cloud share and the share of the strip's sea that no date sees, and add a
  spot warning when the depth at the entry comes from fewer than 2 dates.

**Memory:** the union of the frames is ~103 × 80 km, 34,000 × 26,000 pixels at 3 m: one date's 8 bands would need
~29 GB. `water_products.py` has to run in chunks of ~10 × 10 km on the 3 m grid, only those touching the strip,
with a 1 km overlap (distance to land up to 300 m, adjacency filter 90 m). The open-sea seeds above make the mask
independent of the chunk boundaries. ~40 chunks, ~0.4 GB per date per chunk.

**Calibration:** a "date" over the whole island is several frames taken minutes to hours apart, with different
haze and sun glint. `calibrate_sdb.py` should calibrate per frame (or per group of frames) where there are enough
ICESat-2 samples, and fall back to the date's pooled model elsewhere. ICESat-2 is not the limit: 158,695 photons
inside the strip.

## Other steps at island scale

- **Sentinel-2:** use the new water mask, search all MGRS tiles over the island and process the strip in chunks
  (the 10 m grid of the whole box is 82 M pixels × ~570 scenes). Keep the per-scene cache per chunk.
- **Waves:** `wave_exposure.py` gives each spot the history of the nearest of the 14 `wave_points` on its open
  side (the point the open directions face), instead of the single `wave_point`.
- **Seabed:** layer 4 (bionomy, LIC sites) covers 48% of the strip's sea. IDEIB layer 2 (*Posidonia oceanica*,
  22,016 polygons over Mallorca) covers the whole island and could fill Posidonia presence elsewhere; absence of
  Posidonia there would stay "not mapped", not "sand". Spots outside both keep "not mapped" (today 143 of 514 on
  porto_cristo).
- **Web app:** with ~30 spots per LiDAR tile (porto_cristo: 514 on 16 tiles), the island gives ~20,000 spots. The
  map should cluster markers; `id_offset` 200000 leaves room for 99,999. 3D tiles ~7 GB must be hosted outside
  the repository (`tiles_url`). The layer images per area should be split per region instead of one image.
