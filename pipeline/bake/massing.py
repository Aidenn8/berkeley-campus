"""Turns measured footprints into buildings with their real masses: zones from the lidar (zones.py), plant on the
roofs, and the buildings newer than the survey from their drawings (changes.py)."""
import contextlib
import hashlib
import math
import multiprocessing as mp
import os
import pickle
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Polygon, box
from shapely.geometry.polygon import orient

from .osm import polygons_of
from .zones import AREA, Surface, Survey, Zone, _inradius, _sample, build, directions, roof_faces, surface


# ---------------------------------------------------------------- zones into one building

def weave(polys: list[Polygon]) -> list[Polygon]:
    """The same polygons on a 1 cm grid, with every corner of one that lies on an edge of another put into that edge,
    so neighbours share all their edges point for point."""
    R = [[np.round(np.asarray(r.coords)[:-1], 2) for r in (orient(p, 1.0).exterior, *orient(p, 1.0).interiors)] for p in polys]
    V = np.unique(np.concatenate([r for rs in R for r in rs]), axis=0)
    tree = shapely.STRtree(shapely.points(V))
    out = []
    for p, rs in zip(polys, R):
        rings = []
        for r in rs:
            n = len(r)
            q = []
            for i in range(n):
                a, b = r[i], r[(i + 1) % n]
                d = b - a
                ln = float(np.hypot(*d))
                if ln < 1e-9:
                    continue
                q.append(a)
                c = V[np.sort(tree.query(LineString([a, b]), predicate="dwithin", distance=0.015))]
                t = (c - a) @ d / (ln * ln)
                m = (t * ln > 0.02) & ((1 - t) * ln > 0.02)
                q += list(c[m][np.argsort(t[m])])
            if len(q) >= 3:
                rings.append(q)
        g = Polygon(rings[0], rings[1:]) if rings else p
        out.append(g if g.is_valid and abs(g.area - p.area) < 0.02 * p.area + 0.5 else p)
    return out


def ground_drop(b, dtm, grid) -> float:
    """How much higher the ground is on the uphill side than where the walls start (m)."""
    from .buildings import cells_in

    iz, ix, _, _ = cells_in(b.poly.buffer(2.5).difference(b.poly.buffer(0.5)), grid)
    v = dtm[iz, ix]
    v = v[np.isfinite(v)]
    return float(max(0.0, np.percentile(v, 85) - b.base)) if len(v) else 0.0


def _outline_share(z: Zone, foot) -> float:
    """Share of a zone's boundary that is the building's outside."""
    ln = z.poly.exterior.length
    return float(z.poly.exterior.intersection(foot.boundary.buffer(0.02)).length) / max(ln, 1e-6)


def old_error(b, S: Surface) -> float:
    """Mean height error (cut at 2 m) of the building as one mass (buildings.measure)."""
    from .roofs import gable_axis

    m = _sample(S, b.poly) & ~S.veg & ~S.open
    if m.sum() < 8:
        return math.inf
    y = S.H[m]
    pts = np.stack([S.X[m], S.Z[m]], 1)
    if b.roof == "flat" or b.slope <= 0:
        r = np.full(len(y), b.eave)
    elif b.roof == "gabled":
        c, _, ac, w = gable_axis(b.poly)
        r = b.eave + b.slope * np.clip(w - np.abs((pts - c) @ ac), 0, None)
    else:
        d = np.asarray(shapely.distance(shapely.points(pts), b.poly.boundary))
        r = np.minimum(b.eave + b.slope * np.maximum(d - b.inset, 0), b.top)
    return float(np.minimum(np.abs(y - r), 2.0).mean())


def shape(b, sv: Survey, hints=()) -> bool:
    """Gives a measured building its zones (b.zones) and cuts what is open ground out of its footprint. Returns False
    when one mass describes it as well (b stays as buildings.measure left it)."""
    if b.source != "lidar" or b.poly.area > 14000:
        return False
    got = build(b.poly, sv, hints)
    if got is None:  # no piece of roof in it at all
        S = surface(b.poly, sv)
        if S is not None and S.inside.any() and (S.inside & S.veg).sum() > 0.5 * S.inside.sum():
            through_leaves(b, S)
        return False
    zones, foot, info = got
    S = info["S"]
    known = S.inside & ~S.veg
    if known.sum() < 0.35 * S.inside.sum():
        through_leaves(b, S)
        return False
    parts = [p for p in polygons_of(foot) if p.area > 20]
    if not parts:
        return False
    main = max(parts, key=lambda p: p.area)
    if main.area < 0.55 * b.poly.area:
        return False  # the outline covers something else
    if len(parts) > 1:  # pieces cut off by open ground stay only as part of the outline: keep the whole
        zones = [z for z in zones if z.poly.distance(main) < 0.01]
    seen = box(sv.core.x0, sv.core.z0, sv.core.x0 + sv.core.nx * sv.core.cell, sv.core.z0 + sv.core.nz * sv.core.cell)
    if any(z.poly.intersection(seen).area < 0.12 * z.poly.area for z in zones):
        return False  # at the edge of the map: a piece nearly all beyond the survey
    cut = b.poly.area - main.area
    err = sum(z.fit["err"] * z.poly.area for z in zones) / sum(z.poly.area for z in zones)
    if len(zones) == 1 and cut < 20:
        z = zones[0]
        if err > old_error(b, S) - 0.12 or "plane" in z.fit and z.poly.area < 150:
            return False
    elif err > old_error(b, S) - 0.08 and cut < 20:
        return False  # the pieces say nothing the single mass does not
    finish(b, zones, main if cut >= 1 else None)
    return True


def through_leaves(b, S: Surface) -> None:
    """Height of a building mostly under trees, from the bits of roof that show between them: what was measured over its
    whole outline is the height of the trees. `b.hidden` when too little shows (see like_neighbours)."""
    see = S.inside & ~S.veg & ~S.open & (S.H - S.gnd > 2.2)
    if see.sum() * 0.25 < 4.0:
        b.hidden = True
    else:
        plain_roof(b, float(np.median(S.H[see])) - b.base)


def plain_roof(b, h: float) -> None:
    """One mass with its roof at `h` above the base on average: a low hip on houses, flat on anything larger."""
    from .buildings import osm_height, storey
    from .roofs import max_inset

    b.inset = 0.0
    b.roof, b.slope, rise = ("hipped", 0.45, min(0.45 * max_inset(b.poly), 2.6)) if b.poly.area < 350 else ("flat", 0.0, 0.0)
    b.eave = b.base + max(h - 0.35 * rise, b.drop + 2.2, 2.5)
    b.top = b.eave + rise
    b.levels = osm_height(b)[1] or max(1, round((b.eave - b.base) / storey(b)))


def like_neighbours(buildings) -> None:
    """Buildings whose roofs the trees hide altogether get the height of those round about, when that is lower."""
    seen = [b for b in buildings if b.source == "lidar" and not b.hidden]
    if not seen:
        return
    tree = shapely.STRtree([b.poly.centroid for b in seen])
    for b in buildings:
        if not b.hidden:
            continue
        near = [seen[k] for k in tree.query(b.poly.centroid.buffer(120))]
        near = [o for o in near if b.poly.area / 2.5 < o.poly.area < b.poly.area * 2.5]
        near = sorted(near, key=lambda o: o.poly.centroid.distance(b.poly.centroid))[:7]
        h = float(np.median([o.eave - o.base + 0.35 * min(o.top - o.eave, 2.6) for o in near])) if near else 3.0 if b.poly.area < 60 else 6.0
        if h < b.eave - b.base:
            plain_roof(b, h)
            b.floor = floor_height(b, max(0.5, b.eave - b.base))


def finish(b, zones: list[Zone], foot=None) -> None:
    """Weaves the zones together, works out roof faces, parapets, blank walls and the building's own numbers."""
    for z, p in zip(zones, weave([z.poly for z in zones])):
        z.poly = p
    b.poly = max(polygons_of(shapely.union_all([z.poly for z in zones], grid_size=0.01)), key=lambda p: p.area)
    for z in zones:
        z.faces = roof_faces(z)
    b.zones = zones
    total = sum(z.poly.area for z in zones)
    for z in zones:
        z.eave = max(z.eave, b.base + 0.6)
        z.top = max(z.top, z.eave)
        step = z.eave - _around(z, zones, b)
        z.blank = z.roof == "flat" and len(zones) > 1 and z.poly.area < 0.35 * total and 0 < step < 6.5 \
            and z.poly.area < 500 and _outline_share(z, b.poly) < 0.02
        h = z.eave - b.base
        if z.roof == "flat" and not z.blank and h > 3.5 and z.poly.area > 30:
            z.parapet = 0.6 if h < 12 else 0.9
    summarise(b)


def _around(z: Zone, zones, b) -> float:
    """Highest roof this zone stands on (the base when it reaches the ground all round)."""
    best = b.base
    for o in zones:
        if o is not z and o.eave < z.eave and o.poly.distance(z.poly) < 0.02:
            if o.poly.boundary.intersection(z.poly.boundary.buffer(0.02)).length > 0.3 * z.poly.exterior.length:
                best = max(best, o.eave)
    return best


def summarise(b) -> None:
    """Building-wide numbers from its zones: roof and eave of the largest one, highest top, floors of the main mass."""
    from .buildings import osm_height, storey

    zs = b.zones
    total = sum(z.poly.area for z in zs)
    main = max(zs, key=lambda z: z.poly.area)
    b.roof, b.eave, b.slope, b.inset = main.roof, main.eave, main.slope, 0.0
    b.top = max(z.top for z in zs)
    tall = max((z for z in zs if not z.blank and (z.poly.area > 0.15 * total or z.poly.area > 150)), key=lambda z: z.eave, default=main)
    wall = max(0.5, tall.eave - b.base)
    _, lv = osm_height(b)
    if not lv or not 2.5 <= wall / lv <= 6.5:
        lv = max(1, round(wall / storey(b)))
    b.levels = int(lv)
    b.floor = floor_height(b, wall)


def floor_height(b, wall: float) -> float:
    """Storey height for the window rows. Walls start at the lowest ground round the building, so on a slope they hold
    the mapped storeys and the basement that stands clear below them."""
    from .buildings import RESIDENTIAL, osm_height, storey

    _, lv = osm_height(b)
    home = b.tags.get("building") in RESIDENTIAL or (not b.name and b.poly.area < 600)
    st = 3.2 if home else storey(b)
    n = (lv or b.levels) + (int(round(b.drop / st)) if lv else 0)
    if not 2.5 <= wall / max(n, 1) <= 1.45 * st:
        n = round(wall / (1.1 * st))
    return float(np.clip(wall / max(1, n), 2.6, 6.5))


# ---------------------------------------------------------------- plant on the roofs

def units(b, sv: Survey, most: int = 14) -> list[tuple]:
    """Boxes for the plant and lift heads that stand on the building's flat roofs, as the lidar shows them:
    (x, y, z, along, height, across, yaw), biggest first. Yaw turns +x (along) as three.js does."""
    if b.source != "lidar":
        return []
    flat = [z for z in b.zones if z.roof == "flat" and z.lo is None] or \
        ([Zone(b.poly, "flat", b.eave, b.top)] if not b.zones and b.roof == "flat" else [])
    S = surface(b.poly, sv)
    if S is None or not flat:
        return []
    t0 = directions(b.poly)[0]
    ax, ac = np.array([math.cos(t0), math.sin(t0)]), np.array([-math.sin(t0), math.cos(t0)])
    out = []
    for z in flat:
        m = _sample(S, z.poly, 1.1) & ~S.veg & ~S.open
        up = m & (S.H - z.eave > 0.9) & (S.H - z.eave < 6.0)
        lab, n = ndimage.label(ndimage.binary_opening(up, np.ones((2, 2), bool)))
        for k, s in enumerate(ndimage.find_objects(lab), 1):
            c = lab[s] == k
            area = c.sum() * AREA
            if area < 2.0 or area > 60:
                continue
            P = np.stack([S.X[s][c], S.Z[s][c]], 1)
            a, e = P @ ax, P @ ac
            a0, a1, e0, e1 = a.min() - 0.25, a.max() + 0.25, e.min() - 0.25, e.max() + 0.25
            w, d = a1 - a0, e1 - e0
            if area < 0.5 * w * d or min(w, d) < 1.0:
                continue  # pipes, rails, leaves
            h = float(np.percentile(S.H[s][c], 70)) - z.eave
            win = tuple(slice(max(0, q.start - 3), q.stop + 3) for q in s)
            near = lab[win] == k
            ring = ndimage.binary_dilation(near, iterations=3) & ~ndimage.binary_dilation(near) & S.inside[win]
            if ring.any() and np.median(S.H[win][ring]) - z.eave > 0.35 * h:
                continue  # the crown of a low roof, not a box on it
            q = ax * (a0 + a1) / 2 + ac * (e0 + e1) / 2
            out.append((w * d * h, (float(q[0]), z.eave, float(q[1]), w, h, d, -t0)))
    out.sort(key=lambda v: -v[0])
    return [v for _, v in out[:most]]


# ---------------------------------------------------------------- buildings the lidar has not seen

def _hex(c):
    return None if c is None else int(c.lstrip("#"), 16)


def from_parts(b, parts, ground: float) -> None:
    """Zones from drawings (changes.Part). Parts may stand over one another and leave the ground free under them."""
    polys = [orient(p.poly.buffer(0), 1.0) for p in parts]
    rings = [LineString(r.coords) for p in weave(polys) for r in (p.exterior, *p.interiors)]
    cells = [c for c in shapely.polygonize(shapely.get_parts(shapely.node(shapely.union_all(rings)))).geoms if c.area > 0.02]
    cells = weave([c for c in cells if any(p.contains(c.representative_point()) for p in polys)])
    has = [[i for i, p in enumerate(polys) if p.contains(c.representative_point())] for c in cells]
    zs = []
    for i, p in enumerate(parts):
        mine = [c for c, h in zip(cells, has) if i in h]
        if not mine:
            continue
        for g in polygons_of(shapely.union_all(mine)):
            lo = None if p.lo <= 0.05 else ground + p.lo
            z = Zone(g, "flat", ground + p.hi, ground + p.hi, lo=lo, open=p.open, floors=p.floors, mat=p.mat, wall=_hex(p.wall),
                     trim=_hex(p.trim), roof_color=_hex(p.roof_color))
            if p.roof in ("hipped", "gabled", "pyramid", "mansard"):
                r = min(0.45 * (p.hi - max(p.lo, 0)), 0.5 * _inradius(g))
                z.roof, z.eave, z.slope = "hipped", z.top - r, r / max(_inradius(g), 0.1)
                z.outline, z.eaves, z.fit = g, list(range(len(g.exterior.coords) - 1)), {"reach": 1.0}
            z.fit["part"] = i
            zs.append(z)
    ring_pts = weave([z.poly for z in zs] + cells)
    cells = ring_pts[len(zs):]
    for z, g in zip(zs, ring_pts):
        z.poly = g
        z.faces = roof_faces(z)
    b.zones = zs
    solid = [z for z in zs if z.lo is None]
    b.poly = max(polygons_of(shapely.union_all([z.poly for z in solid or zs], grid_size=0.01)), key=lambda p: p.area)
    b.cells = [(c, [k for k, z in enumerate(zs) if z.poly.contains(c.representative_point())]) for c in cells]
    total = sum(z.poly.area for z in zs)
    for z in zs:
        over = [c for c, h in b.cells for k in h if zs[k] is not z and any(zs[j] is z for j in h)
                and (b.base if zs[k].lo is None else zs[k].lo) <= z.eave + 0.05 and zs[k].eave > z.eave + 0.01]
        below = [c for c, h in b.cells for k in h if z.lo is not None and zs[k] is not z and any(zs[j] is z for j in h)
                 and zs[k].eave >= z.lo - 0.05 and (zs[k].lo is None or zs[k].lo < z.lo)]
        z.covered, z.under = over, below
        share = sum(c.area for c in over) / z.poly.area
        z.blank = z.floors == 0 and z.poly.area < 0.4 * total and not z.open
        if z.roof == "flat" and not z.open and not z.blank and share < 0.9 and z.poly.area > 30:
            z.parapet = 0.9
    summarise(b)
    main = max(zs, key=lambda z: z.floors * z.poly.area)
    if main.floors:
        b.levels = main.floors
        b.floor = float(np.clip((main.eave - (main.lo or b.base)) / main.floors, 2.6, 6.5))
        b.levels = max(b.levels, int(round((max(z.eave for z in zs if not z.blank) - b.base) / b.floor)))
    b.source = "curated"


def newer(changes, old: dict, dtm, grid) -> list:
    """Buildings built from drawings (changes.py add and replace). `old`: the OSM outlines by id, for their tags."""
    from .buildings import Bldg, cells_in

    out = []
    for c in changes:
        if c.action not in ("add", "replace") or not c.parts:
            continue
        was = next((old[o] for o in c.osm if o in old), None)
        b = Bldg(c.osm[0] if c.osm else c.id, dict(was.tags) if was else {"building": "yes"}, c.parts[0].poly,
                 c.name or (was.name if was else None))
        foot = c.on_ground if not c.on_ground.is_empty else c.footprint
        iz, ix, _, _ = cells_in(foot.buffer(4.0).difference(foot.buffer(0.5)), grid)
        near = dtm[iz, ix]
        near = near[np.isfinite(near)]
        b.base = float(np.percentile(near, 3)) if len(near) else c.ground
        b.base = min(b.base, c.ground)
        p = c.parts[0]
        b.mat, b.wall, b.roof_color = p.mat, _hex(p.wall), _hex(p.roof_color)
        from_parts(b, c.parts, c.ground)
        out.append(b)
    return out


def alter(b, change) -> None:
    """Colours and fields given for a building that stands as the lidar saw it."""
    r = change.raw
    b.mat = r.get("mat") or b.mat
    if r.get("wall"):
        b.wall = _hex(r["wall"])
    if r.get("roofColor"):
        b.roof_color = _hex(r["roofColor"])


# ---------------------------------------------------------------- everything

def osm_parts(osm) -> list:
    """OSM building:part areas (wings and towers drawn one by one)."""
    return [f for f in osm.areas(lambda t: t.get("building:part") not in (None, "no") and "building" not in t)]


_JOB: dict = {}


def _one(i: int):
    b, sv, hints = _JOB["b"][i], _JOB["sv"], _JOB["hints"][i]
    note = ""
    b.drop = ground_drop(b, sv.dtm, sv.core)
    try:
        done = shape(b, sv, hints)
    except Exception as e:  # a building never breaks the bake: it stays one mass
        done, note = False, f"{type(e).__name__}: {e}"
    if not b.zones:
        b.floor = floor_height(b, max(0.5, b.eave - b.base))
    try:
        b.units = units(b, sv)
    except Exception as e:
        b.units, note = [], note or f"units: {e}"
    return i, done, {k: getattr(b, k) for k in KEEP}, note


KEEP = ("poly", "zones", "units", "roof", "eave", "top", "slope", "inset", "levels", "floor", "drop", "hidden")


def _keys(buildings, sv: Survey, hints) -> list[str]:
    """What each building's zones depend on: this code, the survey, its outline, tags and measured fit."""
    here = Path(__file__).parent
    h = hashlib.sha1(b"".join((here / f).read_bytes() for f in ("zones.py", "massing.py", "roofs.py", "buildings.py")))
    for a in (sv.dsm, sv.dtm, sv.gcnt, sv.ndvi):
        if a is not None:
            h.update(np.ascontiguousarray(a[::3, ::3]).tobytes())
    return [hashlib.sha1(h.digest() + b.poly.wkb + b"".join(p.wkb for p in near) + repr(
        (b.id, b.name, sorted(b.tags.items()), b.source, b.base, b.eave, b.top, b.roof, b.slope, b.inset, b.levels)).encode()).hexdigest()
        for b, near in zip(buildings, hints)]


def shape_all(buildings, sv: Survey, osm, workers: int | None = None, cache: Path | None = None, log=lambda m: None) -> dict:
    """Zones and rooftop plant for every building the lidar saw (in parallel: each stands alone). `cache`: a file that keeps
    the results of earlier bakes, so only buildings whose inputs changed are worked out again."""
    parts = osm_parts(osm)
    tree = shapely.STRtree([f.geom for f in parts])
    hints = []
    for b in buildings:
        near = [parts[k].geom for k in tree.query(b.poly, predicate="intersects")] if parts else []
        hints.append([p for g in near for p in polygons_of(g) if p.intersection(b.poly).area > 0.6 * p.area and p.area > 12])
    _JOB.update(b=buildings, sv=sv, hints=hints)
    keys = _keys(buildings, sv, hints)
    known = {}
    if cache and cache.exists():
        with contextlib.suppress(Exception):
            known = pickle.loads(cache.read_bytes())
    order = sorted((i for i in range(len(buildings)) if keys[i] not in known), key=lambda i: -buildings[i].poly.area)
    n = workers if workers is not None else max(1, min(4, (mp.cpu_count() or 2) - 2))
    if n > 1 and len(order) > 20:
        with mp.get_context("fork").Pool(n) as pool:
            got = list(pool.imap_unordered(_one, order, chunksize=4))
    else:
        got = [_one(i) for i in order]
    _JOB.clear()
    if cache and got:
        known = {k: v for k, v in known.items() if k in set(keys)}
        known.update({keys[i]: (done, keep, note) for i, done, keep, note in got})
        tmp = cache.with_suffix(f".{os.getpid()}.tmp")
        tmp.write_bytes(pickle.dumps(known))
        tmp.replace(cache)
    got = [(i, *known[keys[i]]) for i in range(len(buildings))] if cache else got
    split = 0
    for i, done, keep, note in got:
        for k, v in keep.items():
            setattr(buildings[i], k, v)
        split += done
        if note:
            log(f"  {buildings[i].id} {buildings[i].name or ''}: {note}")
    like_neighbours(buildings)
    many = [b for b in buildings if len(b.zones) > 1]
    return {"zoned": split, "severalZones": len(many), "zones": sum(len(b.zones) for b in many),
            "units": sum(len(b.units) for b in buildings), "hiddenByTrees": sum(b.hidden for b in buildings)}
