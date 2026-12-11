"""Functii comune pentru pasii LiDAR (lidar_rasters.py, cliff_analysis.py): masca marii la 1 m si amprenta dalelor.

Un singur loc pentru regula mastii marii, ca lidar_rasters.py (care o scrie inainte de ortho_rocks.py) si
cliff_analysis.py sa dea exact acelasi rezultat.
"""
import numpy as np
from scipy import ndimage


def build_sea_mask(z, has_ground, gz, has_water, planet_water):
    """Masca marii pe grila DTM (1 m).

    z            DTM cu golurile TIN puse la 0
    has_ground   exista puncte de sol (clasa 2) in celula; gz = cota lor
    has_water    exista puncte de apa (clasa 9) in celula
    planet_water masca de apa Planet reproiectata pe grila DTM (1 = apa)
    """
    rock = has_ground & (gz > 0.3)                       # sol LiDAR peste nivelul marii
    # golurile TIN NU sunt automat mare (pot fi sub vegetatie deasa): apa = Planet sau puncte LiDAR clasa 9
    sea = ((planet_water == 1) | has_water) & ~rock & (z < 1.5)
    lab, n = ndimage.label(sea)
    if n == 0:
        return sea
    sizes = ndimage.sum(sea, lab, range(1, n + 1))
    sea = lab == (int(np.argmax(sizes)) + 1)
    # umple gauri mici fara puncte de sol (barci, spuma), dar pastreaza stancile emerse
    holes = ndimage.binary_fill_holes(sea) & ~sea
    hl, nh = ndimage.label(holes)
    hs = ndimage.sum(holes, hl, range(1, nh + 1))
    hg = ndimage.sum(has_ground, hl, range(1, nh + 1))
    fill_ids = np.nonzero((hs < 40) & (hg == 0))[0] + 1
    sea |= np.isin(hl, fill_ids)
    return sea


def footprint(area, gt, shape):
    """1 = celula acoperita de o dala LiDAR a zonei (grila gt/shape in EPSG:25831, 1 m)."""
    fp = np.zeros(shape, bool)
    x0, y0, rx, ry = gt[0], gt[3], gt[1], -gt[5]
    for t in area.lidar_tiles:
        a, b, c, d = area.tile_box(t)
        c0, c1 = int(round((a - x0) / rx)), int(round((c - x0) / rx))
        r0, r1 = int(round((y0 - d) / ry)), int(round((y0 - b) / ry))
        fp[max(r0, 0):max(r1, 0), max(c0, 0):max(c1, 0)] = True
    return fp
