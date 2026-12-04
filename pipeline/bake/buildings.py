"""Building table: footprints from OSM, heights and roof shape from lidar, styles from the curated table.

Heights: base = lowest DTM under the footprint; eave/top from robust fits to the lidar surface (DSM) inside
the slightly shrunk footprint. When the lidar has no structure there (the building is newer than the 2021
survey, or it is an open-air structure) the OSM `height` / `building:levels` or a curated override is used.
"""
import hashlib
import json
import math
import re
from dataclasses import dataclass, field

import numpy as np
import shapely
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient

from . import config
from .grids import Grid
from .osm import OSM, polygons_of

MAT = {"granite": 0, "brick": 1, "concrete": 2, "stucco": 3, "modern": 4, "wood": 5, "generic": 6}
ROOF = {"flat": 0, "hipped": 1, "gabled": 2, "dome": 3, "mansard": 4, "skillion": 5, "pyramid": 6}

# Campus buildings renamed 2020-2023: old name -> current name (OSM mostly has the current ones already).
RENAMED = {
    "Barrows Hall": "Social Sciences Building",
    "LeConte Hall": "Physics South",
    "Le Conte Hall": "Physics South",
    "Boalt Hall": "The Law Building",
    "Kroeber Hall": "Anthropology and Art Practice Building",
    "Moses Hall": "Philosophy Hall",
    "Wurster Hall": "Bauer Wurster Hall",
}

SKIP_TYPES = {"no", "roof", "underground", "construction", "ruins", "collapsed", "carport"}
RESIDENTIAL = {"house", "detached", "residential", "apartments", "semidetached_house", "terrace", "bungalow", "dormitory"}
SMALL = {"garage", "garages", "shed", "kiosk", "greenhouse", "hut", "toilets", "portable", "service"}


@dataclass
class Bldg:
    id: str
    tags: dict
    poly: Polygon  # world (x, z)
    name: str | None = None
    index: int = -1
    base: float = 0.0
    eave: float = 0.0
    top: float = 0.0
    levels: int = 1
    roof: str = "flat"
    slope: float = 0.0
    inset: float = 0.0  # pitched roof starts this far inside the footprint (flat ledge in between)
    mat: str = "generic"
    wall: int = 0xCCCCCC
    roof_color: int = 0x888888
    source: str = "lidar"  # lidar | osm | curated | default
    fit: dict = field(default_factory=dict)
    zones: list = field(default_factory=list)  # zones.Zone; empty = one mass as described above
    floor: float | None = None  # storey height for the window rows (massing.floor_height)
    drop: float = 0.0  # ground on the uphill side above `base`
    hidden: bool = False  # trees cover its roof: the lidar says nothing about its height
    units: list = field(default_factory=list)  # plant on its roofs: (x, y, z, along, height, across, yaw)


def _hash01(s: str, salt: str = "") -> float:
    return int(hashlib.md5((s + salt).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def _num(v) -> float | None:
    if v is None:
        return None
    m = re.match(r"\s*([0-9]+(?:\.[0-9]+)?)", str(v))
    return float(m.group(1)) if m else None


def clean_polygon(p: Polygon) -> Polygon | None:
    p = p.simplify(0.15, preserve_topology=True)
    if not p.is_valid:
        p = p.buffer(0)
    ps = polygons_of(p)
    if not ps:
        return None
    p = max(ps, key=lambda g: g.area)
    # drop holes that are tiny slivers
    holes = [h for h in p.interiors if Polygon(h).area > 4.0]
    p = Polygon(p.exterior, holes)
    return p if p.area >= 4.0 else None


def belongs(p: Polygon, bounds, share: float = 0.2, least: float = 25.0, big: float = 150.0) -> bool:
    """A building stands on the map when its middle does, or when a good part of it does: a fifth (and 25 m2), or 150 m2 of a
    large one. Its whole outline is drawn, also past the edge."""
    minx, maxx, minz, maxz = bounds
    if minx <= p.centroid.x <= maxx and minz <= p.centroid.y <= maxz:
        return True
    a = shapely.make_valid(p).intersection(box(minx, minz, maxx, maxz)).area
    return a >= big or a >= max(least, share * p.area)


def collect(osm: OSM, bounds) -> list[Bldg]:
    out = []
    for ft in osm.areas(lambda t: "building" in t):
        t = ft.tags
        if t.get("building") in SKIP_TYPES or t.get("location") == "underground":
            continue
        if _num(t.get("building:levels")) == 0 and not t.get("height"):
            continue
        try:
            if int(t.get("layer", "0")) < 0:
                continue
        except ValueError:
            pass
        if not belongs(ft.geom, bounds):
            continue
        p = clean_polygon(ft.geom)
        if p is None:
            continue
        name = t.get("name")
        name = RENAMED.get(name, name)
        out.append(Bldg(ft.id, t, p, name))
    out.sort(key=lambda b: (b.poly.centroid.x, b.poly.centroid.y))
    return out


# ---------------------------------------------------------------- lidar sampling

def cells_in(poly: Polygon, g: Grid):
    """Indices (iz, ix) and centres of grid cells whose centre lies in poly."""
    x0, z0, x1, z1 = poly.bounds
    ix = np.arange(max(0, math.floor((x0 - g.x0) / g.cell)), min(g.nx, math.ceil((x1 - g.x0) / g.cell) + 1))
    iz = np.arange(max(0, math.floor((z0 - g.z0) / g.cell)), min(g.nz, math.ceil((z1 - g.z0) / g.cell) + 1))
    if len(ix) == 0 or len(iz) == 0:
        e = np.zeros(0, int)
        return e, e, np.zeros(0), np.zeros(0)
    IX, IZ = np.meshgrid(ix, iz)
    X, Z = g.x0 + IX * g.cell, g.z0 + IZ * g.cell
    m = shapely.contains_xy(poly, X, Z)
    return IZ[m], IX[m], X[m], Z[m]


def base_height(poly: Polygon, dtm: np.ndarray, g: Grid) -> float:
    iz, ix, _, _ = cells_in(poly.buffer(0.5), g)
    vals = list(dtm[iz, ix])
    ext = np.asarray(poly.exterior.coords)
    vals += list(g.sample(dtm, ext[:, 0], ext[:, 1]))
    vals = np.asarray(vals, float)
    vals = vals[np.isfinite(vals)]
    return float(vals.min()) if len(vals) else 0.0


@dataclass
class Sample:
    x: np.ndarray
    z: np.ndarray
    y: np.ndarray  # DSM y
    hag: np.ndarray  # height above local ground
    d: np.ndarray  # distance to the footprint edge
    ground_frac: float
    n_cells: int


def sample_lidar(poly: Polygon, dsm: np.ndarray, fine: Grid, dtm: np.ndarray, g: Grid, gcnt: np.ndarray) -> Sample:
    shrink = 0.8 if poly.area > 150 else 0.4
    sp = poly.buffer(-shrink)
    if sp.is_empty or sp.area < 2.0:
        sp = poly
    iz, ix, X, Z = cells_in(sp, fine)
    y = dsm[iz, ix].astype(np.float64)
    ok = np.isfinite(y)
    X, Z, y = X[ok], Z[ok], y[ok]
    ground = g.sample(dtm, X, Z)
    d = shapely.distance(shapely.points(X, Z), poly.boundary) if len(X) else np.zeros(0)
    ciz, cix, _, _ = cells_in(sp, g)
    gf = float((gcnt[ciz, cix] > 0).mean()) if len(ciz) else 0.0
    return Sample(X, Z, y, y - ground, np.asarray(d), gf, len(iz))


# ---------------------------------------------------------------- roof fitting (pure, tested)

def _mode(v: np.ndarray, bin_w: float = 0.25) -> float:
    """Densest value (smoothed histogram peak): the dominant roof plane, robust to wings and trees."""
    lo, hi = float(v.min()), float(v.max())
    if hi - lo < bin_w:
        return float(np.median(v))
    h, edges = np.histogram(v, bins=int(np.ceil((hi - lo) / bin_w)) + 1, range=(lo, lo + (int(np.ceil((hi - lo) / bin_w)) + 1) * bin_w))
    h = np.convolve(h, [1, 2, 3, 2, 1], mode="same")
    k = int(np.argmax(h))
    sel = (v >= edges[max(0, k - 1)]) & (v <= edges[min(len(edges) - 1, k + 2)])
    return float(np.median(v[sel])) if sel.any() else float(0.5 * (edges[k] + edges[k + 1]))


def _tol(s: float, small: bool = False) -> float:
    # vertical tolerance; on small steep towers half a metre of footprint offset is worth s * 0.5 m
    return 0.75 + 0.5 * s if small else 0.75


def _fit_pitched(y, d, cap, slopes, insets, small=False):
    """Consensus fit of y ~ min(e + s * max(d - d0, 0), cap): best inlier fraction over slopes/insets."""
    best = (-1.0, 0.0, 0.0, 0.0, -np.inf)
    for d0 in insets:
        dd = np.maximum(d - d0, 0.0)
        for s in slopes:
            r0 = y - s * dd
            e = _mode(r0)
            under = (e + s * dd) < cap - 0.3
            if under.sum() >= 8:
                e = _mode(r0[under])
            m = np.minimum(e + s * dd, cap)
            res = np.abs(y - m)
            inl = res < _tol(s, small)
            f = float(np.mean(inl))
            # ties in inlier fraction (common on clean roofs) go to the tighter fit
            score = f - 0.05 * (float(res[inl].mean()) if inl.any() else 1.0)
            if score > best[4]:
                best = (f, float(s), e, float(d0), score)
    return best[:4]


def _rises(y, d, d0, s, span) -> bool:
    """True if heights really rise with distance from the edge over the first `span` metres (a pitched
    roof), not a flat roof with a penthouse in the middle."""
    m = (d >= d0) & (d <= d0 + span)
    if m.sum() < 10:
        return True
    bins = np.linspace(d0, d0 + span, 5)
    idx = np.digitize(d[m], bins)
    xs, ys = [], []
    for k in range(1, len(bins)):
        sel = idx == k
        if sel.sum() >= 3:
            xs.append(d[m][sel].mean())
            ys.append(np.median(y[m][sel]))
    if len(xs) < 3:
        return True
    k = np.polyfit(xs, ys, 1)[0]
    return k >= 0.4 * s


def classify_roof(y: np.ndarray, d: np.ndarray, d_gable: np.ndarray | None, dmax: float, w_gable: float | None,
                  tower: bool = False) -> dict:
    """Fits flat / hipped (distance-to-edge, capped) / gabled models to roof heights y (absolute) at
    distances d from the footprint edge, by consensus (fraction of cells within tolerance of the model).
    Returns {'roof', 'eave', 'top', 'slope', 'inset', and the inlier fractions}."""
    y = np.asarray(y, float)
    d = np.asarray(d, float)
    if len(y) > 6000:  # plenty for a fit; keeps big buildings fast
        idx = np.random.default_rng(0).choice(len(y), 6000, replace=False)
        y, d = y[idx], d[idx]
        d_gable = None if d_gable is None else np.asarray(d_gable)[idx]
    small = tower  # towers/spires: steep slopes and a roof inset from the footprint allowed
    eave_f = _mode(y)
    f_flat = float(np.mean(np.abs(y - eave_f) < _tol(0)))
    # spires come to a point: no flat cap on small towers (the lidar rarely hits the very tip)
    cap = np.inf if small else float(np.percentile(y, 97))
    smax = 6.0 if small else 1.2
    slopes = np.concatenate([np.arange(0.3, 1.2, 0.05), np.arange(1.2, smax + 1e-6, 0.1)])
    insets = (0.0, 0.75, 1.5) if small else (0.0,)
    f_hip, s_hip, e_hip, d0 = _fit_pitched(y, d, cap, slopes, insets, small)
    res = {"inFlat": f_flat, "inHip": f_hip}
    apex = e_hip + s_hip * (dmax - d0)
    if small:
        cap = float(np.percentile(y, 97))
    res.update(hipSlope=s_hip, hipEave=e_hip, hipTop=(apex if small or cap >= apex - 0.3 else cap))
    rise_hip = min(cap, apex) - e_hip
    span = min(4.0, max(1.0, (dmax - d0) / 2))
    hip_ok = rise_hip >= 1.0 and f_hip >= f_flat + 0.12 and f_hip >= 0.45 and _rises(y, d, d0, s_hip, span)
    gab = None
    if d_gable is not None and w_gable:
        dg = np.asarray(d_gable, float)
        f_g, s_g, e_g, _ = _fit_pitched(y, dg, np.inf, slopes[slopes <= 1.2], (0.0,))
        res["inGable"] = f_g
        if (s_g * w_gable >= 1.0 and f_g >= f_flat + 0.12 and f_g >= 0.45
                and _rises(y, dg, 0.0, s_g, min(4.0, max(1.0, w_gable / 2)))):
            gab = (f_g, s_g, e_g)
    if d_gable is not None and w_gable:
        res.update(gabSlope=float(s_g), gabEave=float(e_g))
    if gab and (not hip_ok or gab[0] > f_hip + 0.05):
        res.update(roof="gabled", eave=gab[2], slope=gab[1], top=gab[2] + gab[1] * w_gable, inset=0.0)
    elif hip_ok:
        capped = (not small) and cap < apex - 0.3
        res.update(roof="hipped", eave=e_hip, slope=s_hip, top=cap if capped else apex, inset=d0)
    else:
        # weak flat consensus = several roof levels: take an upper-middle level, not the lowest wing
        e = eave_f if f_flat >= 0.5 else max(eave_f, float(np.percentile(y, 65)))
        res.update(roof="flat", eave=e, slope=0.0, top=e, inset=0.0)
    return res


# ---------------------------------------------------------------- per-building heights

def rectangularity(poly: Polygon) -> float:
    return poly.area / max(poly.minimum_rotated_rectangle.area, 1e-9)


def osm_height(b: Bldg) -> tuple[float | None, int | None]:
    h = _num(b.tags.get("height"))
    lv = _num(b.tags.get("building:levels"))
    return h, (int(round(lv)) if lv else None)


def storey(b: Bldg) -> float:
    return 3.3 if b.tags.get("building") in RESIDENTIAL else 4.0


def measure(b: Bldg, dtm, g: Grid, dsm, fine: Grid, gcnt, override: dict | None = None):
    from .roofs import gable_axis, max_inset

    b.base = base_height(b.poly, dtm, g)
    s = sample_lidar(b.poly, dsm, fine, dtm, g, gcnt)
    struct = float((s.hag > 2.0).mean()) if len(s.y) else 0.0
    b.fit = {"groundFrac": round(s.ground_frac, 3), "structFrac": round(struct, 3), "cells": len(s.y)}
    lidar_ok = len(s.y) >= 6 and s.ground_frac < 0.35 and struct >= 0.5
    oh, olv = osm_height(b)
    if override and override.get("postLidar"):
        lidar_ok = False  # curated: finished after the 2021 survey
    if lidar_ok:
        keep = s.hag > 1.5
        y, d = s.y[keep], s.d[keep]
        dmax = max_inset(b.poly)
        d_g = w_g = None
        if rectangularity(b.poly) > 0.85 and b.poly.area < 3000:
            c, _al, ac, w = gable_axis(b.poly)
            pts = np.stack([s.x[keep], s.z[keep]], 1)
            d_g = np.clip(w - np.abs((pts - c) @ ac), 0, None)
            w_g = w
        tower = dmax < 8.0 and (float(np.median(y)) - b.base) > 4.0 * dmax
        f = classify_roof(y, d, d_g, dmax, w_g, tower)
        b.fit.update({k: round(v, 3) for k, v in f.items() if isinstance(v, float)})
        b.roof, b.eave, b.top, b.slope = f["roof"], f["eave"], f["top"], f["slope"]
        b.inset = f["inset"]
        if b.eave - b.base < 2.0:  # roof barely above ground: a canopy/low structure, keep a minimum
            b.eave = b.base + 2.5
            b.top = max(b.top, b.eave)
        b.source = "lidar"
        if olv and len(cells_in(b.poly, fine)[0]) * fine.cell**2 < 0.5 * b.poly.area and b.base + olv * storey(b) > b.top + 4:
            # mostly past the edge of the survey, and the map counts more floors than the bit that was seen has
            b.roof, b.eave, b.slope, b.source = "flat", b.base + olv * storey(b) + 0.5, 0.0, "osm"
            b.top = b.eave
    else:
        # the lidar ground inside a newer footprint may be a construction pit: take the base from a ring
        # just outside the footprint instead
        ring = b.poly.buffer(4.0).difference(b.poly.buffer(1.0))
        iz, ix, _, _ = cells_in(ring, g)
        if len(iz):
            b.base = float(np.percentile(dtm[iz, ix], 5))
        h = (override or {}).get("height") or oh
        lv = (override or {}).get("levels") or olv
        if h:
            b.eave = b.base + h
            b.source = "curated" if override and override.get("height") else "osm"
        elif lv:
            b.eave = b.base + lv * storey(b) + 0.5
            b.source = "curated" if override and override.get("levels") else "osm"
        elif b.tags.get("building") in SMALL:
            b.eave = b.base + 3.0
            b.source = "default"
        else:
            return False  # no structure in the lidar and nothing known: open-air bowl, pool, lot
        b.roof, b.top, b.slope = "flat", b.eave, 0.0
    lv = olv or (override or {}).get("levels")
    b.levels = int(max(1, lv if lv else round((b.eave - b.base) / storey(b))))
    return True


# ---------------------------------------------------------------- styles

DEFAULT_STYLE = {
    "granite": (0xD9D3C4, 0xA5563C),
    "brick": (0x9E5440, 0x7D7A74),
    "concrete": (0xBDB7AB, 0x8C8984),
    "stucco": (0xE3D9C6, 0x8E8A83),
    "modern": (0x8FA3AE, 0x7F8488),
    "wood": (0x7A5A3C, 0x5E5B57),
    "generic": (0xCFC8BA, 0x8A8680),
}
STUCCO_TINTS = [0xE8DFCC, 0xE6D3B3, 0xDCCFB8, 0xEDE6D8, 0xD9C7A8, 0xE2D6C4, 0xCFC3AE, 0xE9D9C0]
HOUSE_ROOFS = [0x5E5A55, 0x6B5F55, 0x7A4E3E, 0x56575A, 0x8A5A44]


def _jitter(c: int, key: str, amt: float = 0.05) -> int:
    f = 1.0 + (2 * _hash01(key, "j") - 1) * amt
    r, g, b = (c >> 16) & 255, (c >> 8) & 255, c & 255
    return (min(255, int(r * f)) << 16) | (min(255, int(g * f)) << 8) | min(255, int(b * f))


def load_styles() -> dict:
    p = config.PIPELINE / "styles.json"
    if not p.exists():
        return {}
    data = json.loads(p.read_text())
    out = {}
    for e in data.get("buildings", []):
        for oid in e.get("osm", []):
            out[oid] = e
    return out


def _hex(s: str) -> int:
    return int(s.lstrip("#"), 16)


def style(b: Bldg, styles: dict):
    e = styles.get(b.id)
    if e:
        b.mat = e["mat"]
        b.wall = _hex(e["wall"])
        b.roof_color = _hex(e["roofColor"])
        return e
    t = b.tags
    m = (t.get("building:material") or "").lower()
    typ = t.get("building")
    if m in ("brick",):
        mat = "brick"
    elif m in ("concrete", "reinforced_concrete"):
        mat = "concrete"
    elif m in ("glass", "metal", "steel"):
        mat = "modern"
    elif m in ("wood", "timber_framing"):
        mat = "wood"
    elif m in ("stone", "granite", "sandstone"):
        mat = "granite"
    elif m in ("plaster", "stucco"):
        mat = "stucco"
    elif typ in ("house", "detached", "residential", "semidetached_house", "bungalow"):
        mat = "wood" if _hash01(b.id, "m") < 0.4 else "stucco"
    elif typ in ("university", "college", "school", "parking", "hospital"):
        mat = "concrete"
    elif typ in ("apartments", "dormitory", "retail", "commercial", "mixed_use", "office", "hotel", "church", "yes"):
        mat = "stucco"
    else:
        mat = "generic"
    b.mat = mat
    wall, roof = DEFAULT_STYLE[mat]
    if mat == "stucco":
        wall = STUCCO_TINTS[int(_hash01(b.id, "t") * len(STUCCO_TINTS)) % len(STUCCO_TINTS)]
    b.wall = _jitter(wall, b.id)
    if b.roof != "flat" and typ in RESIDENTIAL | {"yes"} and b.poly.area < 600:
        roof = HOUSE_ROOFS[int(_hash01(b.id, "r") * len(HOUSE_ROOFS)) % len(HOUSE_ROOFS)]
    elif b.roof != "flat" and mat == "granite":
        roof = 0xA5563C
    b.roof_color = _jitter(roof, b.id + "r", 0.06)
    return None


def footprint_ccw_from_above(p: Polygon):
    """Outer ring CCW seen from above (+y) with z south = negative shoelace in (x, z); holes opposite."""
    p = orient(p, -1.0)  # exterior CW in math (x, z) == CCW seen from above
    ext = [(round(x, 2), round(z, 2)) for x, z in list(p.exterior.coords)[:-1]]
    holes = [[(round(x, 2), round(z, 2)) for x, z in list(h.coords)[:-1]] for h in p.interiors]
    return ext, holes
