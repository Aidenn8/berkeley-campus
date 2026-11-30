"""Trees from the lidar canopy height model (CHM = DSM - DTM): local maxima -> position, height, crown.

Building footprints (dilated) are masked out. Species is a heuristic: OSM tree tags nearby, the Eucalyptus
Grove and the tallest hill trees -> eucalyptus, tall narrow conifers -> redwood, small narrow crowns on tall
trunks -> palm, a few pines on the hills, street trees -> plane, coast live oak by default.
"""
import math

import numpy as np
import shapely
from scipy import ndimage

from .grids import Grid

OAK, REDWOOD, EUCALYPTUS, PALM, PLANE, PINE, BROADLEAF = range(7)


def chm_grid(dsm: np.ndarray, fine: Grid, dtm: np.ndarray, g: Grid) -> np.ndarray:
    """CHM on the 1 m grid: max DSM in each 1 m cell minus the ground."""
    h, w = dsm.shape
    d = np.nan_to_num(dsm, nan=-1e9)[: h - h % 2, : w - w % 2]
    m = d.reshape(h // 2, 2, w // 2, 2).max(axis=(1, 3))
    m = m[: g.nz, : g.nx]
    chm = m - dtm[: m.shape[0], : m.shape[1]]
    chm[m < -1e8] = 0.0
    return np.clip(chm, 0, 90).astype(np.float32)


def find_trees(chm: np.ndarray, g: Grid, mask: np.ndarray, min_h: float = 4.0):
    """Local maxima with a height-dependent window. mask = cells where trees are not allowed."""
    c = np.where(mask, 0, chm)
    sm = ndimage.gaussian_filter(c, 1.0)
    peaks = np.zeros(c.shape, bool)
    # window grows with tree height: small trees 3 m, tall trees up to 11 m
    for lo, hi, win in ((min_h, 10, 3), (10, 18, 5), (18, 28, 7), (28, 40, 9), (40, 99, 11)):
        mx = ndimage.maximum_filter(sm, size=win)
        sel = (sm >= mx - 1e-6) & (sm >= lo) & (sm < hi)
        peaks |= sel
    iz, ix = np.nonzero(peaks & ~mask)
    # use the raw CHM max near each peak for the height
    raw = ndimage.maximum_filter(c, size=3)
    h = raw[iz, ix]
    return ix, iz, h, sm


def crown_radius(sm: np.ndarray, ix, iz, h, cell=1.0, rays=8, rmax=14):
    """Mean distance along 8 rays until the canopy drops below 55% of the tree height or rises again."""
    nz, nx = sm.shape
    out = np.zeros(len(ix), np.float32)
    angles = np.linspace(0, 2 * math.pi, rays, endpoint=False)
    steps = np.arange(1, rmax + 1)
    radii = np.zeros((len(ix), rays))
    for k, a in enumerate(angles):
        dx, dz = math.cos(a), math.sin(a)
        px = np.clip(np.round(ix[:, None] + dx * steps[None, :]).astype(int), 0, nx - 1)
        pz = np.clip(np.round(iz[:, None] + dz * steps[None, :]).astype(int), 0, nz - 1)
        v = sm[pz, px]
        top = sm[iz, ix][:, None]
        stop = (v < 0.55 * top) | (v > top + 0.5)
        first = np.where(stop.any(axis=1), stop.argmax(axis=1), rmax)
        radii[:, k] = first + 0.5
    out = np.median(radii, axis=1) * cell
    return np.clip(out, 1.0, 14.0).astype(np.float32)


def limit_crowns(x, z, h, r):
    """Crowns can't be wider than the spacing to the nearest tree allows, nor absurdly wide for the height."""
    from scipy.spatial import cKDTree

    if len(x) < 2:
        return r
    d, _ = cKDTree(np.stack([x, z], 1)).query(np.stack([x, z], 1), k=2)
    nn = d[:, 1]
    return np.minimum.reduce([r, np.maximum(1.0, 0.75 * nn), 1.5 + 0.35 * h]).astype(np.float32)


def species(x, z, h, r, y, osm_trees, grove, hills_y: float, street_lines, seed=1):
    """Heuristic species per tree (see module docstring)."""
    n = len(x)
    sp = np.full(n, OAK, np.uint8)
    rng = np.random.default_rng(seed)
    ratio = r / np.maximum(h, 1)
    pts = shapely.points(x, z)
    # deciduous mix in town
    sp[(rng.random(n) < 0.35) & (h < 16)] = BROADLEAF
    # street trees: London planes / sycamores
    if street_lines is not None:
        near_st = shapely.dwithin(street_lines, pts, 9.0)
        sp[near_st & (h >= 6) & (h < 22) & (rng.random(n) < 0.55)] = PLANE
    # tall narrow conifers
    sp[(h >= 16) & (ratio < 0.2)] = REDWOOD
    # palms: small round crown on a tall trunk, not too tall
    sp[(h >= 9) & (h < 24) & (r <= 2.6) & (ratio < 0.17) & (rng.random(n) < 0.5)] = PALM
    # hills: eucalyptus plantations and some pines
    hill = y > hills_y
    sp[hill & (h >= 22)] = EUCALYPTUS
    sp[hill & (h >= 12) & (h < 22) & (rng.random(n) < 0.25)] = PINE
    # very tall trees anywhere are blue gums
    sp[h >= 38] = EUCALYPTUS
    if grove is not None:
        sp[shapely.contains_xy(grove, x, z) & (h >= 10)] = EUCALYPTUS
    # OSM-tagged trees win for the nearest lidar tree within 4 m
    if osm_trees:
        tx = np.array([t[0] for t in osm_trees])
        tz = np.array([t[1] for t in osm_trees])
        ts = np.array([t[2] for t in osm_trees])
        tree_idx = shapely.STRtree(pts)
        for px_, pz_, s_ in zip(tx, tz, ts):
            cand = tree_idx.query(shapely.Point(px_, pz_).buffer(4.0))
            if len(cand):
                dd = (x[cand] - px_) ** 2 + (z[cand] - pz_) ** 2
                sp[cand[int(np.argmin(dd))]] = s_
    return sp


def osm_tree_species(tags: dict) -> int | None:
    s = " ".join(str(tags.get(k, "")) for k in ("genus", "species", "taxon", "species:en", "leaf_type")).lower()
    if not s.strip():
        return None
    for keys, sp in ((("platanus", "plane", "sycamore"), PLANE), (("quercus", "oak"), OAK), (("sequoia", "redwood", "taxodium", "cedrus", "cedar"), REDWOOD),
                     (("eucalyptus",), EUCALYPTUS), (("arecaceae", "palm", "phoenix", "washingtonia", "syagrus"), PALM),
                     (("pinus", "pine"), PINE)):
        if any(k in s for k in keys):
            return sp
    if "broadleaved" in s or s.strip():
        return BROADLEAF
    return None
