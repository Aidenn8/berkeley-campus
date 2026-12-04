"""Where the real kerbs are.

OpenStreetMap says how many lanes a street has, not how wide it is: widths guessed from lanes, parking and cycle lanes
come out up to 3 m wrong, which puts street trees in the road on Channing Way and Bowditch Street and the kerb of
University Avenue into its parking lane. The lidar of 2021 sees the kerb itself: a step of 8 to 25 cm in the ground, and
concrete brighter than asphalt behind it. `measure` finds it on both sides of every street and writes pipeline/kerbs.json;
`apply` gives the road graph those widths and moves centre lines to the middle between the kerbs.

  uv run python -m bake.kerbs          # measure again (about 6 minutes; needs the lidar in cache/)

Offsets are metres from the mapped centre line, right (+) of the direction a -> b of the edge.
"""
import json
import math
from collections import defaultdict
from dataclasses import replace

import numpy as np
import shapely
import shapely.ops

from . import config

PATH = config.PIPELINE / "kerbs.json"
POINTS = config.CACHE / "kerb_points.npy"
REACH, STEP = 14.0, 0.2  # of the cross-section (m)
C = np.arange(1.4, 13.0, 0.1)  # places tried for a kerb
NEAR = 450.0  # a street keeps its kerbs for about this far (m)
PARK, LANE, BIKE = 2.2, 3.2, 1.5


def key(e) -> str:
    """Names an edge by the map's own node ids at its ends."""
    return f"{e.osm[0]}-{e.osm[-1]}"


def load(path=PATH, hand=config.PIPELINE / "streets.json") -> dict:
    """{edge key: {"left", "right", ...}}; what streets.json says by hand comes first."""
    out = json.loads(path.read_text())["edges"] if path.exists() else {}
    for e in json.loads(hand.read_text())["kerbs"] if hand.exists() else []:
        out.update({k: {"name": e["street"], "left": e["left"], "right": e["right"]} for k in e["edges"]})
    return out


# ------------------------------------------------------------------------------------------------
# Measuring


def ground_points(frame, g, bounds, shift) -> np.ndarray:
    """(x, z, height, lidar brightness) of every ground point within 17 m of a street."""
    import laspy
    from PIL import Image, ImageDraw

    from .lidar import EPT, GROUND, box_merc

    x0, z0 = bounds[0] - 100, bounds[2] - 100
    im = Image.new("1", (int(bounds[1] - x0 + 100), int(bounds[3] - z0 + 100)))
    d = ImageDraw.Draw(im)
    for e in g.edges:
        if e.attr.kind != "service":
            d.polygon([(x - x0, z - z0) for x, z in e.line.buffer(REACH + 3).exterior.coords], fill=1)
    near = np.asarray(im)
    out = []
    for name in (config.EPT_PRIMARY, config.EPT_FILL):
        ept = EPT(name)
        for k in sorted(ept.nodes(box_merc(), config.EPT_MAX_DEPTH)):
            if not ept.node_path(k).exists():
                continue
            las = laspy.read(ept.node_path(k))
            ok = np.asarray(las.classification) == GROUND
            if not ok.any():
                continue
            x, z = frame.merc_to_xz(np.asarray(las.x, np.float64)[ok], np.asarray(las.y, np.float64)[ok])
            i, j = np.floor(x - x0).astype(int), np.floor(z - z0).astype(int)
            m = (i >= 0) & (j >= 0) & (i < near.shape[1]) & (j < near.shape[0])
            m[m] = near[j[m], i[m]]
            out.append(np.c_[x[m] - shift[0], z[m] - shift[1], np.asarray(las.z, np.float64)[ok][m],
                             np.asarray(las.intensity, np.float64)[ok][m]].astype(np.float32))
    return np.concatenate(out)


def profile(line, pts, tree, trim: float):
    """(offsets, height over the crown of the road, lidar brightness) across a street, medians along its whole length."""
    L = line.length
    at = shapely.get_coordinates(shapely.line_interpolate_point(line, np.arange(0, L + 6, 6.0)))
    idx = np.unique(np.concatenate([np.asarray(k, int) for k in tree.query_ball_point(at, REACH + 4)]))
    if len(idx) < 200:
        return None
    p = pts[idx].astype(np.float64)
    sa = shapely.line_locate_point(line, shapely.points(p[:, 0], p[:, 1]))
    on = lambda s: shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(s, 0, L)))  # noqa: E731
    t = on(sa + 0.5) - on(sa - 0.5)
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    d = p[:, :2] - on(sa)
    off = -d[:, 0] * t[:, 1] + d[:, 1] * t[:, 0]
    ok = (sa > trim) & (sa < L - trim) & (np.abs(off) < REACH) & (np.abs((d * t).sum(1)) < 0.1)
    sa, off, y, br = sa[ok], off[ok], p[ok, 2], p[ok, 3] / 1000
    # the crown's own height every 2 m
    mid = np.abs(off) < 2.0
    k = (sa / 2).astype(int)
    crown = np.array([np.median(y[mid & (k == j)]) if (mid & (k == j)).sum() > 2 else np.nan for j in range(int(L / 2) + 1)])
    good = np.isfinite(crown)
    if good.sum() < 3:
        return None
    h = y - np.interp(sa, np.nonzero(good)[0] * 2 + 1, crown[good])
    n = int(round(2 * REACH / STEP))
    j = ((off + REACH) / STEP).astype(int)
    med = lambda v: np.array([np.median(v[j == q]) if (j == q).sum() > 4 else np.nan for q in range(n)])  # noqa: E731
    return -REACH + (np.arange(n) + 0.5) * STEP, med(h), med(br)


def curve(o, h, br, lo: float, hi: float) -> np.ndarray:
    """How much a kerb at each distance C from the centre line looks like one: the step up and the brighter ground behind."""
    s = np.full(len(C), -1.0)
    raw = np.isfinite(h)
    if raw.sum() < 12:
        return s
    h, br = (np.interp(np.arange(len(v)), np.nonzero(np.isfinite(v))[0], v[np.isfinite(v)]) for v in (h, br))
    for i, c in enumerate(C):
        if not lo <= c <= hi:
            continue
        a, b = (o > c - 0.9) & (o < c - 0.15), (o > c + 0.15) & (o < c + 0.9)
        A, B = (o > c - 1.6) & (o < c - 0.15), (o > c + 0.15) & (o < c + 1.6)
        if raw[a].sum() < 2 or raw[b].sum() < 2:
            continue
        ka = np.clip(np.polyfit(o[A], h[A], 1)[0], -0.1, 0.03)
        kb = np.clip(np.polyfit(o[B], h[B], 1)[0], -0.03, 0.06)
        step = np.median(h[b] - kb * (o[b] - c)) - np.median(h[a] - ka * (o[a] - c))
        # brighter ground without a step is a concrete bus pad or a painted line
        s[i] = min(step, 0.2) / 0.12 + 0.45 * np.clip((np.median(br[B]) - np.median(br[A])) / 10, -1, 1.2) * np.clip(step / 0.07, 0.2, 1) - 0.05 * c
    return s


def heading(e) -> int:
    """+1 where a -> b runs east or south, the way neighbouring blocks of one street are compared."""
    (x0, z0), (x1, z1) = e.points[0], e.points[-1]
    return 1 if 0.8 * (x1 - x0) + 0.6 * (z1 - z0) >= 0 else -1


def _flow(g) -> list[int]:
    """The traffic of one-way edges: +1 east or south, -1 west or north; 0 for two-way ones."""
    return [heading(e) * (1 if e.attr.fwd and not e.attr.bwd else -1 if e.attr.bwd and not e.attr.fwd else 0) for e in g.edges]


def twins(g) -> list[int | None]:
    """For each one-way edge, its twin: the nearest edge of the same street in the other direction within 26 m, or None."""
    lines = [e.line for e in g.edges]
    tree = shapely.STRtree(lines)
    flow = _flow(g)
    out = []
    for i, e in enumerate(g.edges):
        best, bd = None, 26.0
        if flow[i] and e.attr.name:
            m = lines[i].interpolate(0.5, normalized=True)
            for j in tree.query(m.buffer(26.0), predicate="intersects"):
                if g.edges[j].attr.name == e.attr.name and flow[j] == -flow[i] and lines[j].distance(m) < bd:
                    best, bd = int(j), lines[j].distance(m)
        out.append(best)
    return out


def median_side(g, i, tw) -> int:
    """+1 where edge i has its twin on the right of a -> b, -1 on the left."""
    e = g.edges[i].line
    m = e.interpolate(0.5, normalized=True)
    a, b = e.interpolate(max(0, e.length / 2 - 1)), e.interpolate(min(e.length, e.length / 2 + 1))
    q = g.edges[tw].line.interpolate(g.edges[tw].line.project(m))
    return 1 if -(b.y - a.y) * (q.x - m.x) + (b.x - a.x) * (q.y - m.y) > 0 else -1


def measure(g, pts) -> dict:
    """{edge key: {"left", "right", "sure": [left, right]}}. A side seen badly takes the kerb the street has in the next blocks."""
    from scipy.spatial import cKDTree

    tree = cKDTree(pts[:, :2])
    tw = twins(g)
    own, mid, groups = {}, {}, defaultdict(list)
    rings = [i for i, e in enumerate(g.edges) if e.attr.ring]
    for i, e in enumerate(g.edges):
        if e.attr.kind == "service" or not e.attr.name or e.attr.ring:
            continue
        L, lanes = e.line.length, e.attr.fwd + e.attr.bwd
        r = profile(e.line, pts, tree, min(14.0, max(4.0, 0.22 * L))) if L > 24 else None
        mid[i] = np.array(e.line.interpolate(0.5, normalized=True).coords[0])
        ms = median_side(g, i, tw[i]) if tw[i] is not None else 0
        for side in (-1, 1):
            # the mapped line is the middle of the lanes, or near it; parking, a cycle lane and a gutter lie outside them
            lo = max(1.4, lanes * 1.25 - 0.5 * (ms != 0))
            hi = lanes * 1.75 + (1.6 if side == ms else 2.6 + 2.6)
            s = np.full(len(C), -1.0)
            if r is not None:
                m = r[0] * side > 0
                o = np.argsort(r[0][m] * side)
                s = curve((r[0][m] * side)[o], r[1][m][o], r[2][m][o], lo, min(hi, 12.8))
            own[i, side] = s
            # beside a median a turn lane takes from the median, so only blocks with as many lanes are alike there
            alike = (e.attr.name, side * heading(e), ms and heading(e) * (1 if e.attr.fwd else -1), lanes if side == ms else 0)
            groups[alike].append((i, side))
    out = {}
    for mem in groups.values():
        for i, side in mem:
            w = [math.exp(-float(np.hypot(*(mid[i] - mid[j]))) / NEAR * 2) * min(g.edges[j].line.length, 120) / 120 * (j != i) for j, _ in mem]
            street = sum((a * np.clip(own[j, s], 0, 2) for a, (j, s) in zip(w, mem)), np.zeros(len(C))) / max(sum(w), 1.0)
            # kerbs wander a little along a street
            street = np.convolve(np.pad(street, 4, mode="edge"), np.ones(9) / 9, mode="valid")
            s = own[i, side] + 1.2 * street
            k = int(s.argmax())
            sure = float(own[i, side][k])
            if sure < 0.3:
                k = int(street.argmax())
                if street[k] < 0.35:
                    continue
                sure = 0.0
            d = out.setdefault(i, {"sure": [0.0, 0.0]})
            d["right" if side > 0 else "left"] = round(float(C[k]), 1)
            d["sure"][side > 0] = round(sure, 2)
    # what nobody saw: the nearest block of the same kerb; beside a median 3 m less of it per extra lane
    flat = [(m, a) for a, mem in groups.items() for m in mem]
    for (i, side), a in flat:
        nm = "right" if side > 0 else "left"
        if nm in out.get(i, {}):
            continue
        best, bd = None, 260.0
        for (j, s2), b in flat:
            v = out.get(j, {}).get("right" if s2 > 0 else "left")
            if v is None or b[:3] != a[:3] or max(out[j]["sure"][s2 > 0], 0.0) < 0.5:
                continue
            d = float(np.hypot(*(mid[i] - mid[j]))) + 60 * abs(b[3] - a[3])
            if d < bd:
                best, bd = round(v + 3.0 * (a[3] - b[3]), 1), d
        if best is not None and best > 1.4:
            out.setdefault(i, {"sure": [0.0, 0.0]})[nm] = best
    # a roundabout is measured whole; its pieces are short
    whole = shapely.line_merge(shapely.union_all([g.edges[i].line for i in rings]))
    for m in getattr(whole, "geoms", [whole]):
        r = profile(m, pts, tree, 0.0) if m.length > 40 else None
        if r is None:
            continue
        side = [C[int(q.argmax())] if q.max() > 0.5 else None for q in (curve((r[0] * s)[::s], r[1][::s], r[2][::s], 1.8, 6.0) for s in (-1, 1))]
        for i in rings:
            e = g.edges[i]
            if None not in side and m.distance(e.line.centroid) < 3:
                same = m.project(shapely.Point(e.points[1])) > m.project(shapely.Point(e.points[0]))
                a, b = side if same else side[::-1]
                mid[i] = np.array(e.line.interpolate(0.5, normalized=True).coords[0])
                out[i] = {"sure": [1.0, 1.0], "left": round(float(a), 1), "right": round(float(b), 1)}
    return {key(g.edges[i]): {"name": g.edges[i].attr.name, "at": [round(float(v)) for v in mid[i]], **d} for i, d in sorted(out.items())}


def banks(g, pts, least: float = 2.0) -> dict:
    """{edge key: [left, right]}: how far the level strip with the road reaches in the hills, where walls, garages and driveways
    look like kerbs (Highland Place and Hillside Avenue came out 13 m wide). None: no bank within 13 m."""
    from scipy.spatial import cKDTree

    tree, out = cKDTree(pts[:, :2]), {}
    c = np.arange(-12.75, 13.0, 0.5)
    for e in g.edges:
        if e.attr.kind == "service" or not e.attr.name or e.attr.ring or e.line.length < 24:
            continue
        found = {-1: [], 1: []}
        n = 0
        for s in np.arange(8.0, e.line.length - 6.0, 5.0):
            p, q = e.line.interpolate(s), e.line.interpolate(s + 0.5)
            d = np.array([q.x - p.x, q.y - p.y]) * 2
            r = pts[tree.query_ball_point((p.x, p.y), 13.5)]
            al, ac = (r[:, :2] - (p.x, p.y)) @ d, (r[:, :2] - (p.x, p.y)) @ np.array([-d[1], d[0]])
            m = np.abs(al) < 2.5
            h = np.array([np.median(r[m & (np.abs(ac - k) < 0.25), 2]) if (m & (np.abs(ac - k) < 0.25)).any() else np.nan for k in c])
            mid = (np.abs(c) < 2.5) & np.isfinite(h)
            if mid.sum() < 6:
                continue
            a, b = np.polyfit(c[mid], h[mid], 1)
            off = np.abs(h - b - np.clip(a, -0.06, 0.06) * c)
            n += 1
            for side in (-1, 1):
                v, w = off[c * side > 0][::side], np.abs(c[c * side > 0])[::side]
                ok = np.isfinite(v) & (w >= least)
                v, w = v[ok], w[ok]
                for k in range(len(v) - 1):
                    if v[k] > 0.3 and v[k + 1] > 0.3 and v[(w > w[k] + 1) & (w < w[k] + 4)].max(initial=0) > 0.8:
                        found[side].append(float(w[k]) - 0.25)
                        break
        if n >= 3:
            out[key(e)] = [round(float(np.median(v)), 1) if len(v) > 0.6 * n else None for v in (found[-1], found[1])]
    return out


# ------------------------------------------------------------------------------------------------
# Using


def _bike(t: dict, side: str) -> bool:
    return any(t.get(k) in ("lane", "track") for k in (f"cycleway:{side}", "cycleway:both", "cycleway"))


def _untagged(t: dict, side: str) -> bool:
    return not any(k.startswith((f"parking:{side}", f"parking:lane:{side}", f"parking:condition:{side}", "parking:both", "parking:lane:both"))
                   for k in t)


def parking(e, width: float, ways: dict, median: int) -> tuple[bool, bool]:
    """Parking (right, left) once the width is known: an untagged kerb of a main street has it where there is room beside
    the lanes, and nobody parks where there is none. median: the side with the other carriageway (+1 right), or 0."""
    a = e.attr
    tags, flip = {}, False
    for o, wid, _, _ in e.info:
        tags, flip = ways.get(wid, (None, {}))[1] or {}, o < 0
        break
    side = {1: "left" if flip else "right", -1: "right" if flip else "left"}
    has = {1: a.park_r, -1: a.park_l}
    bikes = sum(BIKE * _bike(tags, side[s]) for s in (1, -1))
    room = width - (a.fwd + a.bwd) * 2.95 - bikes
    flow = 1 if a.fwd or not a.bwd else -1  # the kerb on the right of the traffic first
    order = [s for s in (flow, -flow) if s != median]
    for s in order:
        if has[s]:
            room -= PARK - 0.1
    if median and has[median] and room + bikes < PARK:
        has[median] = False
    for s in reversed(order):  # not enough room for what the tags or the default promise (cycle lanes are narrower where cars park)
        if has[s] and room + bikes < -0.4 and _untagged(tags, side[s]):
            has[s], room = False, room + PARK - 0.1
    for s in order:
        if not has[s] and a.kind == "major" and room >= PARK - 0.1 and _untagged(tags, side[s]):
            has[s], room = True, room - (PARK - 0.1)
    return has[1], has[-1]


def apply(g, kerbs: dict, ways: dict) -> dict:
    """Gives the edges of a fresh road graph their measured widths, and moves nodes and bends so that the centre lines run
    midway between the kerbs. Returns what changed."""
    shift, widths = {}, []
    tw = twins(g)
    for i, e in enumerate(g.edges):
        k = kerbs.get(key(e))
        if not k or "left" not in k or "right" not in k:
            continue
        if e.attr.ring:
            e.attr = replace(e.attr, width=round(2 * min(k["left"], k["right"]), 1))
            continue
        w = k["left"] + k["right"]
        lanes = e.attr.fwd + e.attr.bwd
        if w < 2.7 * lanes or w < 4.6:
            continue
        ms = median_side(g, i, tw[i]) if tw[i] is not None else 0
        pr, pl = parking(e, w, ways, ms)
        widths.append((e.line.length, w - e.attr.width))
        e.attr = replace(e.attr, width=round(w, 1), park_r=pr, park_l=pl)
        shift[i] = float(np.clip((k["right"] - k["left"]) / 2, -1.8, 1.8))

    def normal(e, end):
        p = e.points if end == 0 else e.points[::-1]
        j = next((j for j in range(1, len(p)) if math.dist(p[0], p[j]) > 4), len(p) - 1)
        dx, dz = p[j][0] - p[0][0], p[j][1] - p[0][1]
        s = (1 if end == 0 else -1) / (math.hypot(dx, dz) or 1)
        return np.array([-dz * s, dx * s])

    # every node moves by what its streets ask for, least squares
    A = np.tile(np.eye(2) * 0.08, (len(g.nodes), 1, 1))
    b = np.zeros((len(g.nodes), 2))
    for i, e in enumerate(g.edges):
        if e.attr.kind == "service" or e.attr.ring:
            continue
        for end, n in ((0, e.a), (1, e.b)):
            u = normal(e, end)
            q = 1.0 if i in shift else 0.15
            A[n] += q * np.outer(u, u)
            b[n] += q * u * shift.get(i, 0.0)
    move = np.linalg.solve(A, b[..., None])[..., 0] if len(g.nodes) else b
    for e in g.edges:
        if e.attr.ring:  # circles stay round
            move[e.a] = move[e.b] = 0.0
    ln = np.hypot(*move.T)
    move *= np.where(ln > 2.0, 2.0 / np.maximum(ln, 1e-9), 1.0)[:, None]

    for i, e in enumerate(g.edges):
        ends = move[e.a], move[e.b]
        if max(np.hypot(*ends[0]), np.hypot(*ends[1]), abs(shift.get(i, 0.0))) < 0.02:
            continue
        pts = np.asarray(e.points, float)
        s = np.r_[0.0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
        L = s[-1]
        if i in shift and L > 44:  # the bend from the junction's place to the street's own
            for want in (14.0, L - 14.0):
                k = int(np.searchsorted(s, want))
                if min(abs(s - want)) > 5 and 0 < k < len(s):
                    f = (want - s[k - 1]) / (s[k] - s[k - 1])
                    pts = np.insert(pts, k, pts[k - 1] + f * (pts[k] - pts[k - 1]), axis=0)
                    s = np.insert(s, k, want)
                    e.osm.insert(k, None)
                    e.info.insert(k, e.info[k - 1])
                    e.bridge.insert(k, e.bridge[k - 1])
        d = np.gradient(pts, axis=0) if len(pts) > 2 else np.diff(pts, axis=0).repeat(2, axis=0)
        n = np.c_[-d[:, 1], d[:, 0]] / np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        wa, wb = np.clip(1 - s / 14, 0, 1), np.clip(1 - (L - s) / 14, 0, 1)
        if i not in shift or L <= 44:  # short links and alleys only follow their ends
            own = ends[0] * (1 - s / L)[:, None] + ends[1] * (s / L)[:, None]
        else:
            own = n * shift[i]
        k = np.maximum(wa + wb, 1.0)
        out = pts + ends[0] * (wa / k)[:, None] + ends[1] * (wb / k)[:, None] + own * np.clip(1 - wa - wb, 0, 1)[:, None]
        out[0], out[-1] = pts[0] + ends[0], pts[-1] + ends[1]
        e.points = [tuple(map(float, q)) for q in out]
    for n, d in zip(g.nodes, move):
        n.x, n.z = float(n.x + d[0]), float(n.z + d[1])
    w = np.array(widths).reshape(-1, 2)
    return {"kerbsMeasured": len(widths), "metres": round(float(w[:, 0].sum())),
            "widthChange": round(float((np.abs(w[:, 1]) * w[:, 0]).sum() / max(w[:, 0].sum(), 1)), 2),
            "moved": round(float(np.hypot(*move.T).max()), 2) if len(move) else 0.0}


# ------------------------------------------------------------------------------------------------
# The roadway as areas, for the ground map, the trees and the lamps


def _near(line, n_at_start: bool, reach: float):
    return shapely.ops.substring(line, 0, reach) if n_at_start else shapely.ops.substring(line, max(0.0, line.length - reach), line.length)


def roadbed(g, kinds=("major", "road")) -> list:
    """Polygons of everything between kerbs: the streets and their junctions with rounded corners."""
    out, at = [], defaultdict(list)
    for e in g.edges:
        if e.attr.kind in kinds:
            out.append(e.line.buffer(e.hw, cap_style="flat", join_style="mitre"))
            at[e.a].append(_near(e.line, True, 24.0).buffer(e.hw, cap_style="flat", join_style="mitre"))
            at[e.b].append(_near(e.line, False, 24.0).buffer(e.hw, cap_style="flat", join_style="mitre"))
    for n, legs in at.items():
        if len(legs) > 1:
            r = 2.2 if len(legs) == 2 else 4.2
            out.append(shapely.union_all(legs).buffer(r, quad_segs=3).buffer(-r, quad_segs=3))
    return [q for p in out for q in getattr(p, "geoms", [p]) if q.geom_type == "Polygon" and q.area > 0.5]


def _meet(p, d, q, e):
    """Where the lines p + s d and q + u e cross: (s, u), or None."""
    den = d[0] * e[1] - d[1] * e[0]
    if abs(den) < 1e-6:
        return None
    w = q - p
    return (w[0] * e[1] - w[1] * e[0]) / den, (w[0] * d[1] - w[1] * d[0]) / den


def junctions(g) -> list:
    """The asphalt of the junctions exactly as the game draws it (junctionShapes in src/world/streetsPlan.ts): rounded corners
    between neighbouring streets, 6 m at a main street, 4.5 m elsewhere and 2.5 m at a driveway. Only where a street ends."""

    class End:
        def __init__(self, e, at_a):
            p = np.round(np.array(e.points if at_a else e.points[::-1], float), 1)  # as the game reads them
            keep = np.r_[True, np.hypot(*np.diff(p, axis=0).T) > 1e-4]
            self.p, self.kind, self.hw = p[keep], e.attr.kind, max(1.2, e.attr.width / 2)
            self.cum = np.r_[0.0, np.cumsum(np.hypot(*np.diff(self.p, axis=0).T))]
            self.len, self.mouth = float(self.cum[-1]), 0.0
            if len(self.p) < 2:
                return
            d = self.at(min(8.0, self.len * 0.5))[0] - self.p[0]
            self.u = d / (np.hypot(*d) or 1.0)
            self.ang = math.atan2(self.u[1], self.u[0])

        def at(self, s):
            i = min(max(int(np.searchsorted(self.cum, s, side="right")), 1), len(self.p) - 1)
            d = self.p[i] - self.p[i - 1]
            q = self.p[i - 1] + d * min(1.0, max(0.0, (s - self.cum[i - 1]) / (self.cum[i] - self.cum[i - 1])))
            return q, d / np.hypot(*d)

        def kerb(self, s, side):
            q, d = self.at(s)
            return q + np.array([-d[1], d[0]]) * side * self.hw, d

    at = defaultdict(list)
    for e in g.edges:
        for n, end in ((e.a, End(e, True)), (e.b, End(e, False))):
            if len(end.p) > 1:
                at[n].append(end)
    rank, out = {"service": 0, "road": 1, "major": 2}, []
    for ends in at.values():
        if len(ends) < 2 or all(e.kind == "service" for e in ends):
            continue
        ends.sort(key=lambda e: e.ang)
        pairs, reach = [], lambda e: min(28.0, e.len * 0.45)
        for A, B in zip(ends, ends[1:] + ends[:1]):
            delta, sr, sl = (B.ang - A.ang) % (2 * math.pi), None, None
            if 0.42 <= delta <= 2.7:
                hit = _meet(np.array([-A.u[1], A.u[0]]) * A.hw, A.u, np.array([B.u[1], -B.u[0]]) * B.hw, B.u) or (0.0, 0.0)
                lo, hi = min(rank[A.kind], rank[B.kind]), max(rank[A.kind], rank[B.kind])
                tau = min(12.0, (2.5 if lo == 0 else 6.0 if hi == 2 else 4.5) / math.tan(delta / 2))
                sr, sl = min(reach(A), max(0.0, hit[0]) + tau), min(reach(B), max(0.0, hit[1]) + tau)
                A.mouth, B.mouth = max(A.mouth, sr), max(B.mouth, sl)
            pairs.append((A, B, sr, sl))
        ring = []
        for A, B, sr, sl in pairs:
            ring += [A.kerb(A.mouth, -1)[0], A.kerb(A.mouth, 1)[0]]
            if sr is None:
                continue
            ring += [A.kerb(s, 1)[0] for s in np.linspace(A.mouth, sr, max(1, math.ceil((A.mouth - sr) / 2)) + 1)[1:]]
            (a, da), (b, db) = A.kerb(sr, 1), B.kerb(sl, -1)
            hit = _meet(b, -db, a, -da)
            c = b - db * hit[0] if hit and 0 < hit[0] < 40 and 0 < hit[1] < 40 else (a + b) / 2
            ring += [(1 - t) ** 2 * a + 2 * t * (1 - t) * c + t * t * b for t in np.linspace(0, 1, 9)]
            ring += [B.kerb(s, -1)[0] for s in np.linspace(sl, B.mouth, max(1, math.ceil((B.mouth - sl) / 2)) + 1)[1:-1]]
        out.append(shapely.make_valid(shapely.Polygon(ring)))
    return [q for p in out for q in getattr(p, "geoms", [p]) if q.geom_type == "Polygon" and q.area > 0.5]


def off_road(lamps: list, bed: list, near: float = 1.4, gap: float = 2.6) -> tuple[list, dict]:
    """Lamps that stand in the roadway as it is drawn: up to `near` m from its edge (corners are cut a little differently, the
    posts of the survey are half a metre off) they go back to the kerb, as far as `gap` when that is the narrow strip between two
    carriageways, as on Fulton Street. The others are no lamps: wires that cross, a lorry."""
    bed = shapely.union_all(bed)
    shapely.prepare(bed)
    edge = bed.boundary
    inside = shapely.contains_xy(bed, [q[0] for q in lamps], [q[1] for q in lamps]) if lamps else []
    out, stats = [], {"back": 0, "gone": 0}
    for q, i in zip(lamps, inside):
        if not i:
            out.append(q)
            continue
        p = shapely.Point(q[:2])
        c = edge.interpolate(edge.project(p))
        d = p.distance(c)
        ux, uz = ((c.x - p.x) / d, (c.y - p.y) / d) if d > 0.01 else (0.0, 0.0)
        strip = next((s for s in np.arange(0.2, 3.0, 0.2) if bed.contains(shapely.Point(c.x + ux * s, c.y + uz * s))), None)
        if d > (near if strip is None else gap):
            stats["gone"] += 1
            continue
        s = 0.4 if strip is None else min(0.4, strip / 2)
        out.append((round(c.x + ux * s, 2), round(c.y + uz * s, 2)) + tuple(q[2:]))
        stats["back"] += 1
    return out, stats


def fit_paths(plist: list, g) -> int:
    """Gives the mapped streets of the ground map the line and width they have in the road graph. Returns how many."""
    named = defaultdict(list)
    for e in g.edges:
        if e.attr.kind != "service" and e.attr.name:
            named[e.attr.name].append(e)
    done = 0
    for p in plist:
        es = named.get(p["name"]) if p["kind"] in ("road", "major") else None
        if not es:
            continue
        lines = [e.line for e in es]
        tree = shapely.STRtree(lines)
        L = p["line"].length
        own = shapely.get_coordinates(p["line"])
        s = np.unique(np.r_[np.arange(0, L, 8.0), L, shapely.line_locate_point(p["line"], shapely.points(own))])
        at = shapely.line_interpolate_point(p["line"], s)
        xy, w = [], []
        for q in at:
            k = int(tree.nearest(q))
            d = lines[k].distance(q)
            c = lines[k].interpolate(lines[k].project(q))
            xy.append((c.x, c.y) if d < 2.6 else (q.x, q.y))
            if d < 2.6:
                w.append(es[k].attr.width)
        keep = [xy[0]] + [b for a, b in zip(xy[:-1], xy[1:]) if math.dist(a, b) > 0.05]
        if w and len(keep) > 1:
            p["line"], p["width"] = shapely.LineString(keep).simplify(0.05), float(np.median(w))
            done += 1
    return done


def off_bed(points: dict, g, deep: float = 2.5, out: float = 0.7) -> dict:
    """The map's points of sidewalks and paths {key: (x, z)} that lie in the roadway between its measured kerbs, up to `deep` m from
    the kerb, at their new places on the sidewalk. (Deeper ones cross the street.)"""
    bed = shapely.union_all(roadbed(g))
    shapely.prepare(bed)
    keys = list(points)
    xy = np.array([points[k] for k in keys], float).reshape(-1, 2)
    moved = {}
    for i in np.flatnonzero(shapely.contains_xy(bed, *xy.T)):
        p = shapely.Point(xy[i])
        c = bed.boundary.interpolate(bed.boundary.project(p))
        d = p.distance(c)
        if d > deep:
            continue
        # straight away from the kerb, also from right on it
        u = (c.x - p.x, c.y - p.y) if d > 0.05 else next(((math.cos(a), math.sin(a)) for a in np.arange(0, 6.28, 0.26) if not bed.contains(shapely.Point(c.x + 0.5 * math.cos(a), c.y + 0.5 * math.sin(a)))), (0.0, 0.0))
        n = math.hypot(*u) or 1.0
        q = (c.x + u[0] / n * out, c.y + u[1] / n * out)
        if not bed.contains(shapely.Point(q)):
            moved[keys[i]] = q
    return moved


def medians(g, bed=None) -> list[dict]:
    """The ground between the two carriageways of a divided street: [{"name", "poly", "edges"}], strips of 0.6 m or more."""
    tw = twins(g)
    bed = shapely.union_all(roadbed(g) if bed is None else bed)
    strips = defaultdict(list)
    flow = _flow(g)
    for i, j in enumerate(tw):
        if j is None:
            continue
        e = g.edges[i]
        a = shapely.get_coordinates(e.line.segmentize(4.0))
        other = shapely.union_all([o.line for k, o in enumerate(g.edges) if o.attr.name == e.attr.name and flow[k] == -flow[i] and o.line.distance(e.line) < 27])
        b = np.array([shapely.ops.nearest_points(other, shapely.Point(q))[0].coords[0] for q in a])
        ok = np.hypot(*(b - a).T) < 26
        for k in range(len(a) - 1):
            if ok[k] and ok[k + 1]:
                q = shapely.Polygon([a[k], a[k + 1], b[k + 1], b[k]])
                strips[e.attr.name].append(q if q.is_valid else q.buffer(0))
    out = []
    for name, qs in strips.items():
        m = shapely.union_all([q for q in qs if q.area > 0]).buffer(0.05).difference(bed).buffer(-0.3, join_style="mitre").buffer(0.3, join_style="mitre")
        out += [{"name": name, "poly": q} for q in getattr(m, "geoms", [m]) if q.geom_type == "Polygon" and q.area > 6]
    return out


def islands(g, drawn) -> tuple[list, list]:
    """The islands in the roadway `drawn` (roadbed and junctions), with rounded ends, and the slivers between carriageways that
    are too narrow to be one (asphalt)."""
    u = shapely.union_all(drawn)
    hull = shapely.box(*u.bounds).buffer(5)
    isles, slivers = [], []
    for p in shapely.get_parts(hull.difference(u)):
        if p.area > 1200 or p.intersects(hull.exterior):
            continue
        q = p.buffer(-0.35).buffer(0.35, quad_segs=4).intersection(p)
        isles += [r for r in getattr(q, "geoms", [q]) if r.geom_type == "Polygon" and r.area > 8]
        slivers += [r for r in shapely.get_parts(p.difference(shapely.union_all(isles[-4:]).buffer(0.02))) if r.area > 0.01]
    return isles, slivers


def main():
    from . import roads
    from .grids import core_bounds
    from .osm import OSM, fetch_osm
    from .origin import make_frame

    osm = OSM(fetch_osm())
    frame = make_frame(osm)
    osm.set_frame(frame)
    bounds = core_bounds(frame)
    g = roads.build_graph(osm, bounds)
    if not POINTS.exists():
        s = json.loads((config.PIPELINE / "report.json").read_text())["lidar"]["lidarShift"]
        np.save(POINTS, ground_points(frame, g, bounds, (s["dx"], s["dz"])))
    pts = np.load(POINTS)
    edges = measure(g, pts)
    for k, lim in banks(g, pts).items():
        for side, most in zip(("left", "right"), lim):
            v = edges.get(k, {}).get(side)
            if v is not None and most is not None and most < v - 0.5:
                edges[k][side], edges[k]["bank"] = most, True
    lines = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in edges.items())
    about = ("Distance of the kerbs from the mapped centre line (m), left and right of the edge's direction, measured in the 2021 lidar by "
             "bake/kerbs.py. sure: how clearly each was seen (0: taken from the next blocks of the street). bank: narrowed to the "
             "level strip on a hillside.")
    PATH.write_text('{\n "about": %s,\n "edges": {\n%s\n }\n}\n' % (json.dumps(about), lines))
    print(f"{len(edges)} edges")


if __name__ == "__main__":
    main()
