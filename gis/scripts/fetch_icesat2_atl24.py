"""Descarca fotonii de batimetrie ICESat-2 ATL24 peste zona Planet, prin serviciul public SlideRule.

Rulare (in mediul virtual separat, nu in QGIS):
    .venv-icesat2/Scripts/python scripts/fetch_icesat2_atl24.py   (din folderul proiectului)

ATL24 = produsul oficial NASA de batimetrie costiera ICESat-2: fotonii sunt deja clasificati
(fund / suprafata), cu corectie de refractie si cote ortometrice (EGM2008).
Iesire: outputs/icesat2/atl24_photons.gpkg (+ .parquet)
"""
import os
import sys

from sliderule import sliderule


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

OUT = AREA.path("icesat2")
os.makedirs(OUT, exist_ok=True)

# zona de cautare (lon/lat) din areas.json -> icesat2_polygon: extinderea Planet, cu ~1 km in plus in larg
AOI = [{"lon": lon, "lat": lat} for lon, lat in AREA.icesat2_polygon + AREA.icesat2_polygon[:1]]

sliderule.init(verbose=True)
# Serverul public cere acum autentificare ("Invalid or missing authorization"), dar clientul 5.x se autentifica
# singur doar la clusterele private: daca verificarea de mai sus a esuat, ne autentificam cu tokenul GitHub din
# mediu (SLIDERULE_GITHUB_TOKEN, citit de client; nu se afiseaza si nu se scrie nicaieri) si verificam din nou.
if os.environ.get("SLIDERULE_GITHUB_TOKEN"):
    print("autentificare SlideRule cu SLIDERULE_GITHUB_TOKEN ...", flush=True)
    import importlib
    importlib.import_module("sliderule.sliderule").slideruleSession.authenticate()   # sesiunea globala reala
    if not sliderule.check_version():
        sys.exit("SlideRule: verificarea versiunii esueaza si dupa autentificare (token expirat?)")
parms = {"atl24": {"class_ph": ["bathymetry", "sea_surface"]}} if "--with-surface" in sys.argv else {}
gdf = sliderule.run("atl24x", parms, aoi=AOI)
print("fotoni:", len(gdf))
if len(gdf):
    print(gdf.columns.tolist())
    print(gdf.head())
    gdf.to_parquet(f"{OUT}/atl24_photons.parquet")
    gdf.to_file(f"{OUT}/atl24_photons.gpkg", layer="photons", driver="GPKG")

    # CSV in UTM 31N (grila Planet) pentru calibrate_sdb.py
    g = gdf.reset_index()
    g["depth"] = g["surface_h"] - g["ortho_h"]
    g = g.to_crs(32631)
    g["x"], g["y"] = g.geometry.x, g.geometry.y
    g["date"] = g["time_ns"].dt.strftime("%Y%m%d")
    g["track"] = g["date"] + "_" + g["rgt"].astype(str) + "_" + g["gt"].astype(str)
    cols = ["x", "y", "depth", "surface_h", "ortho_h", "confidence", "quality_ph", "track", "date", "x_atc"]
    g[cols].to_csv(f"{OUT}/atl24_photons_utm31n.csv", index=False)
