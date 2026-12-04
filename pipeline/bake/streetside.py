"""What lies between and beside the carriageways: medians, the side aisles of Shattuck Avenue with their angled bays, and
the pavement in front of the shops. The road graph (roads.py, kerbs.py) says where the kerbs are; OpenStreetMap has the
aisles; streets.json has what photos say about the medians."""
import json
import math

import numpy as np
import shapely
import shapely.ops
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon, box

from . import config, kerbs

PATH = config.PIPELINE / "streets.json"
AISLE = 3.5  # width of a side aisle (m)
# Bays at 45 degrees: 5.4 m deep, one every 3.6 m (the aerial has 12 cars in 44 m south of Allston Way)
BAY_DEEP, BAY_EVERY, BAY_ANGLE = 5.4, 3.6, 45.0


def load(path=PATH) -> dict:
    """streets.json, checked: every entry names a listed source."""
    d = json.loads(path.read_text())
    for e in d["medians"] + d["underground"] + d["kerbs"] + d["nodes"]:
        for s in e["src"].split():
            if s not in d["sources"]:
                raise ValueError(f"streets.json: unknown source {s}")
    return d


def medians(g, bed=None, data=None, campus=None) -> list[dict]:
    """The medians, roundabout islands and traffic islands: [{"poly", "name", "kind" (a ground class, or None), "chain": whether
    posts with a chain stand along them, "isle": a kerb runs round it, as it lies wholly between roadways}]. Not on campus."""
    data = load() if data is None else data
    old = kerbs.medians(g, bed) + circles(g)
    drawn = (kerbs.roadbed(g) if bed is None else bed) + kerbs.junctions(g)
    new = []
    for p in kerbs.islands(g, drawn)[0]:
        if campus is not None and campus.intersects(p):
            continue
        m = max(old, key=lambda m: m["poly"].intersection(p).area, default=None)
        new.append({"name": m["name"] if m and m["poly"].intersects(p) else None, "poly": p, "isle": True})
    whole = shapely.union_all([m["poly"] for m in new])
    out = []
    for m in new + [m for m in old if m["poly"].intersection(whole).area < 0.3 * m["poly"].area]:
        c = m["poly"].representative_point()
        e = next((e for e in data["medians"] if e["street"] == m["name"] and ("in" not in e or box(*e["in"]).contains(c))), {})
        out.append({"isle": False, **m, "kind": e.get("kind"), "chain": bool(e.get("chain"))})
    return out


def circles(g) -> list[dict]:
    """The islands of the roundabouts."""
    out = []
    for p in shapely.get_parts(shapely.polygonize([e.line for e in g.edges if e.attr.ring])):
        e = next(e for e in g.edges if e.attr.ring and e.line.distance(p.exterior) < 0.01)
        q = p.buffer(-e.hw)
        if q.area > 12:
            out.append({"name": e.attr.name, "poly": q})
    return out


def aisles(osm, g) -> list[dict]:
    """One-way side aisles along main streets: mapped service ways with the street's own name.

    {"line": centre, in the direction of travel, "way": the whole way with its ends in the carriageway, "side": +1 bays on
    the right, "bays": [(x, z, yaw)], "kerb": the pavement's kerb behind the bays, "island": strip between aisle and
    street, "area": the asphalt}"""
    main = [e for e in g.edges if e.attr.kind == "major" and e.attr.name]
    tree = shapely.STRtree([e.line for e in main])
    out = []
    for wid, (nds, t) in osm.ways.items():
        if not t or t.get("service") != "parking_aisle" or not t.get("name") or t.get("oneway") != "yes":
            continue
        xy = [osm.xz(n) for n in nds if n in osm._nodexz]
        if len(xy) < 2:
            continue
        way = LineString(xy)
        near = [main[int(k)] for k in tree.query(way.buffer(14)) if main[int(k)].attr.name == t["name"]]
        near = [e for e in near if e.line.distance(way) < 12]
        if not near:
            continue
        bed = shapely.union_all([e.line.buffer(e.hw, cap_style="flat") for e in near])
        # the part of the way that runs along the street
        s = np.arange(0.5, way.length, 0.5)
        p, a, b = (shapely.line_interpolate_point(way, np.clip(s + d, 0, way.length)) for d in (0, -0.5, 0.5))
        dv = shapely.get_coordinates(b) - shapely.get_coordinates(a)
        dv /= np.maximum(np.hypot(*dv.T), 1e-9)[:, None]
        road = min(near, key=lambda e: e.line.distance(way.interpolate(0.5, normalized=True)))
        c = road.line.interpolate(road.line.project(way.interpolate(0.5, normalized=True)))
        q = road.line.interpolate(road.line.project(c) + 1.0)
        u = np.array([q.x - c.x, q.y - c.y])
        u /= np.hypot(*u) or 1.0
        if road.attr.fwd == 0:
            u = -u
        off = shapely.distance(p, bed)
        ok = (dv @ u > 0.985) & (off > 1.2)
        if ok.sum() < 40:
            continue
        i = np.nonzero(ok)[0]
        m = way.interpolate(float(s[i].mean()))
        side = 1 if (m.x - c.x) * -u[1] + (m.y - c.y) * u[0] > 0 else -1
        n = np.array([-u[1], u[0]]) * side
        mid = shapely.get_coordinates(p[i[0] : i[-1] + 1])
        w = LineString([mid[0], mid[-1]]) if LineString([mid[0], mid[-1]]).hausdorff_distance(LineString(mid)) < 0.35 else LineString(mid).simplify(0.2)
        gap = float(np.median(off[i]))  # street kerb to aisle centre
        if gap > 9:  # its street is off the map
            continue
        line = np.asarray(w.coords)
        # bays from one end to the other, cars nose in
        L, h = w.length, math.radians(BAY_ANGLE)
        head = u * math.cos(h) + n * math.sin(h)
        out_to = AISLE / 2 + BAY_DEEP / 2
        bays = []
        k = int(L // BAY_EVERY)
        for j in range(k):
            x = w.interpolate((j + 0.5) * L / k)
            cx, cz = x.x + n[0] * out_to, x.y + n[1] * out_to
            bays.append((cx, cz, math.atan2(-head[0], -head[1])))
        move = lambda d: [(x + n[0] * d, z + n[1] * d) for x, z in line]  # noqa: E731
        kerb = LineString(move(AISLE / 2 + BAY_DEEP))
        area = Polygon(move(-AISLE / 2) + move(AISLE / 2 + BAY_DEEP)[::-1]).union(way.buffer(AISLE / 2 + 0.2))
        island = Polygon(move(-AISLE / 2 - 0.02) + move(-gap)[::-1]).difference(bed).difference(way.buffer(AISLE / 2))
        # before and after the bays the pavement comes out to the street, but for the aisle's own way in and out
        a, b = line[0] - (line[1] - line[0]) / np.hypot(*(line[1] - line[0])) * 16, line[-1] + (line[-1] - line[-2]) / np.hypot(*(line[-1] - line[-2])) * 16
        strip = Polygon([(x + n[0] * d, z + n[1] * d) for x, z in (a, b) for d in (-gap, AISLE / 2 + BAY_DEEP)][i] for i in (0, 1, 3, 2))
        corners = strip.difference(shapely.union_all([bed, area, island, way.buffer(AISLE / 2 + 0.6)]))
        area = area.union(strip.intersection(way.buffer(AISLE / 2 + 0.6)))  # its way in and out is the same asphalt
        out.append({"way": way, "line": w, "side": side, "bays": bays, "kerb": kerb, "gap": gap, "osm": wid, "corners": [q for q in _polys(corners) if q.area > 2],
                    "area": area.difference(bed), "island": [q for q in _polys(island) if q.area > 1.5]})
    return out


def _polys(g) -> list[Polygon]:
    return [q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon" and not q.is_empty]


def pavement(grid, bm, bed, blocked, campus, corners) -> np.ndarray:
    """Cells between a street and the front of a building, where the ground is a pavement even if the photo shows a dark one:
    within 4.5 m of a kerb, or within 4 m of a wall that faces the street, or on `corners` (beside the mouths of side aisles).
    Not on campus, whose edges are mapped, nor on `blocked` ground (driveways, car parks, side aisles)."""
    far, (bz, bx) = ndimage.distance_transform_edt(~bed, return_indices=True)
    wall, (wz, wx) = ndimage.distance_transform_edt(~bm, return_indices=True)
    far, wall = far * grid.cell, wall * grid.cell
    z, x = np.indices(bed.shape, dtype=np.int32)
    dot = (bz - z) * (wz - z) + (bx - x) * (wx - x)
    facing = dot * grid.cell**2 < -0.6 * far * wall
    return ~bed & ~bm & ~blocked & ~campus & (corners | (far < 4.5) | ((wall < 4.0) & (far < 26) & facing))
