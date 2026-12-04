"""Walking network: OSM footways, paths, steps, cycleways and crossings, plus sidewalks generated along the
road graph where none are mapped, joined at junction corners and across the roads by crossings.

Built as chains of vertex keys (("o", osm id) for OSM nodes, ("g", n) for generated points), so ways that
share an OSM node join; then endpoints are snapped / attached to the nearest walking line, edges through
building footprints are dropped, and tiny islands are removed.

Kind per edge: 0 footway, 1 path, 2 cycleway, 3 steps, 4 crossing, 5 sidewalk.
"""
import itertools
import math
from collections import defaultdict

import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, box

from . import kerbs
from .roads import RoadGraph, add_crossing, paint_of

FOOTWAY, PATH, CYCLEWAY, STEPS, CROSSING, SIDEWALK = range(6)
WALK_HW = {"footway", "path", "pedestrian", "steps", "cycleway", "track", "bridleway"}
SIDEWALK_GAP = 2.0  # sidewalk centre this far beyond the kerb
_gen = itertools.count()


def gkey():
    return ("g", next(_gen))


def _levels(v):
    out = []
    for p in str(v).split(";"):
        try:
            out.append(float(p))
        except ValueError:
            pass
    return out


def walk_kind(t: dict) -> int | None:
    hw = t.get("highway")
    if hw not in WALK_HW or t.get("area") == "yes" or t.get("indoor") == "yes" or t.get("access") == "no":
        return None
    if t.get("tunnel") in ("yes", "building_passage", "culvert"):
        return None
    try:
        if int(t.get("layer", "0")) < 0:
            return None
    except ValueError:
        pass
    lv = _levels(t.get("level", ""))
    if lv and (min(lv) >= 2 or max(lv) < 0):
        return None
    sub = t.get("footway") or t.get("path") or t.get("cycleway")
    if sub == "crossing":
        return CROSSING
    if sub == "sidewalk":
        return SIDEWALK
    if hw == "steps":
        return STEPS
    if hw == "cycleway":
        return CYCLEWAY
    if hw in ("path", "track", "bridleway"):
        return PATH
    return FOOTWAY


class Chains:
    """Vertex positions by key, chains of keys with a kind per segment, bridge flags, attach requests."""

    def __init__(self):
        self.pos: dict = {}
        self.chains: list = []  # (keys, kinds, bridges)
        self.requests: list = []  # (key, maxd, connector kind, road edges the connector may cross)

    def point(self, key, xy):
        self.pos.setdefault(key, (float(xy[0]), float(xy[1])))
        return key

    def add(self, keys, kinds, bridges=None):
        if len(keys) < 2:
            return
        self.chains.append((list(keys), list(kinds), list(bridges or [False] * (len(keys) - 1))))


def _interp(pts, cum, s):
    """Point at arc length s on polyline pts (cumulative lengths cum)."""
    s = min(max(s, 0.0), cum[-1])
    k = int(np.searchsorted(cum, s, side="right") - 1)
    k = min(max(k, 0), len(pts) - 2)
    seg = cum[k + 1] - cum[k]
    f = (s - cum[k]) / seg if seg > 0 else 0.0
    (x0, z0), (x1, z1) = pts[k], pts[k + 1]
    return (x0 + (x1 - x0) * f, z0 + (z1 - z0) * f), k


def _cum(pts):
    d = [0.0]
    for i in range(1, len(pts)):
        d.append(d[-1] + math.dist(pts[i - 1], pts[i]))
    return np.array(d)


def _tangent(pts, cum, s):
    (x, z), k = _interp(pts, cum, s)
    dx, dz = pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]
    # at a vertex, average the two segment directions
    if k > 0 and abs(s - cum[k]) < 1e-6:
        px, pz = pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]
        lp, ln = math.hypot(px, pz) or 1, math.hypot(dx, dz) or 1
        dx, dz = dx / ln + px / lp, dz / ln + pz / lp
    L = math.hypot(dx, dz) or 1.0
    return dx / L, dz / L, k


class Obstacles:
    """Building footprints (shrunk slightly so touching a wall is fine) and road centrelines."""

    def __init__(self, footprints, g: RoadGraph):
        self.fp = [p.buffer(-0.5) for p in footprints]
        self.fp = [p for p in self.fp if not p.is_empty]
        self.fp_tree = shapely.STRtree(self.fp)
        self.fp_full = list(footprints)
        self.full_tree = shapely.STRtree(self.fp_full)
        self.roads = [e.line for e in g.edges]
        self.road_tree = shapely.STRtree(self.roads)

    def in_building(self, xy, pad=0.3) -> bool:
        p = Point(xy)
        hits = self.full_tree.query(p.buffer(pad), predicate="intersects")
        return len(hits) > 0

    def line_blocked(self, a, b, allow_roads=()) -> bool:
        ln = LineString([a, b])
        if len(self.fp_tree.query(ln, predicate="intersects")):
            return True
        for i in self.road_tree.query(ln, predicate="intersects"):
            if int(i) not in allow_roads:
                return True
        return False


def build_walk(osm, bounds, g: RoadGraph, buildings, height, *, campus=None, margin=30.0, closed=()) -> dict:
    """Walking graph and building doors.

    buildings: [{"index", "poly", "name", "blocks"}] (blocks = walls people can't walk through; overhead
    structures such as skybridges don't). height(x, z) -> ground y (arrays). campus: polygon for the fallback
    doors of named campus buildings. closed: fenced building sites, no way through.
    Adds crossings found here (footways over roads, generated junction
    crossings) to g.crossings."""
    rep = {}
    minx, maxx, minz, maxz = bounds
    area = box(minx - margin, minz - margin, maxx + margin, maxz + margin)
    obs = Obstacles([*(b["poly"] for b in buildings if b.get("blocks", True)), *closed], g)
    C = Chains()

    # ------------------------------------------------------------------ OSM walking ways
    osm_lines = []
    for wid, (nds, t) in osm.ways.items():
        k = walk_kind(t) if t else None
        if k is None:
            continue
        nds = [n for n in nds if n in osm._nodexz]
        if len(nds) < 2:
            continue
        pts = [osm.xz(n) for n in nds]
        ln = LineString(pts)
        if not ln.intersects(area):
            continue
        bridge = t.get("bridge") not in (None, "no")
        osm_lines.append({"id": wid, "keys": [("o", n) for n in nds], "pts": pts, "kind": k, "bridge": bridge,
                          "width": t.get("width"), "tags": t})
    if "kerbs" in g.report:  # sidewalks are drawn in the map beside streets as wide as it thinks they are
        off = kerbs.off_bed({k: p for L in osm_lines if L["kind"] not in (CROSSING, STEPS) and not L["bridge"] for k, p in zip(L["keys"], L["pts"])}, g)
        for L in osm_lines:
            L["pts"] = [off.get(k, p) for k, p in zip(L["keys"], L["pts"])]
        rep["sidewalkPointsMoved"] = len(off)
    for L in osm_lines:
        for key, p in zip(L["keys"], L["pts"]):
            C.point(key, p)
    rep["osmWays"] = len(osm_lines)

    # mapped walking segments, for "a sidewalk is already mapped here" checks
    mapped_segs, mapped_dirs = [], []
    for L in osm_lines:
        if L["kind"] in (CROSSING, STEPS):
            continue
        for a, b in zip(L["pts"], L["pts"][1:]):
            d = math.dist(a, b)
            if d > 0.5:
                mapped_segs.append(LineString([a, b]))
                mapped_dirs.append(((b[0] - a[0]) / d, (b[1] - a[1]) / d))
    mapped_tree = shapely.STRtree(mapped_segs) if mapped_segs else None

    # ------------------------------------------------------------------ footways meeting roads
    edge_ids_by_osm = defaultdict(set)
    for ei, e in enumerate(g.edges):
        for n in e.osm:
            if n is not None:
                edge_ids_by_osm[n].add(ei)
    road_tree = obs.road_tree
    crossing_near = defaultdict(list)  # edge -> crossing ids
    for ci, c in enumerate(g.crossings):
        crossing_near[c["edge"]].append(ci)
    osm_crossing_nodes = {c["osm"]: ci for ci, c in enumerate(g.crossings) if c["osm"] is not None}
    on_walk = set()
    stubs = 0
    made_cross = 0
    for L in osm_lines:
        if L["bridge"] or L["tags"].get("layer") not in (None, "0"):
            _emit(C, L, [], [])
            continue
        ln = LineString(L["pts"])
        cum = _cum(L["pts"])
        inserts = []  # (s, key)
        intervals = []  # (s0, s1, kind or None for removal)
        for ei in road_tree.query(ln, predicate="intersects"):
            e = g.edges[int(ei)]
            inter = ln.intersection(e.line)
            pts = [inter] if inter.geom_type == "Point" else [q for q in getattr(inter, "geoms", []) if q.geom_type == "Point"]
            for P in pts:
                s = ln.project(P)
                key = None
                for kk, (vk, vp) in enumerate(zip(L["keys"], L["pts"])):
                    if math.dist(vp, (P.x, P.y)) < 0.05:
                        key = vk
                        s = float(cum[kk])
                        break
                if key is None:
                    key = gkey()
                C.point(key, (P.x, P.y))
                inserts.append((s, key))
                reach = e.hw + 0.3

                def exit_at(direction):
                    d = 0.0
                    while d < 25.0:
                        d += 0.25
                        q = s + direction * d
                        if q <= 0 or q >= cum[-1]:
                            return None
                        if e.line.distance(Point(_interp(L["pts"], cum, q)[0])) >= reach:
                            return q
                    return None

                s1, s2 = exit_at(-1), exit_at(+1)
                if L["kind"] != CROSSING:
                    if s1 is not None and s2 is not None:
                        intervals.append((s1, s2, CROSSING))
                        inserts += [(s1, gkey()), (s2, gkey())]
                    elif s1 is not None:
                        intervals.append((s1, cum[-1] + 1, None))
                        kk = gkey()
                        inserts.append((s1, kk))
                        C.requests.append((kk, 8.0, SIDEWALK, ()))
                        stubs += 1
                        continue
                    elif s2 is not None:
                        intervals.append((-1, s2, None))
                        kk = gkey()
                        inserts.append((s2, kk))
                        C.requests.append((kk, 8.0, SIDEWALK, ()))
                        stubs += 1
                        continue
                    else:
                        continue
                # a crossing over this road: reuse an OSM crossing node or a crossing already within 3 m
                ci = osm_crossing_nodes.get(key[1]) if key[0] == "o" else None
                if ci is None:
                    for cj in crossing_near[int(ei)]:
                        c = g.crossings[cj]
                        if math.hypot(c["x"] - P.x, c["z"] - P.y) < 3.0:
                            ci = cj
                            break
                if ci is None:
                    sig = L["tags"].get("crossing") == "traffic_signals" or L["tags"].get("crossing:signals") == "yes"
                    w = _width(L["width"], 3.0)
                    ci = add_crossing(g, int(ei), P.x, P.y, signal=sig, width=w,
                                      paint=paint_of(L["tags"] if "crossing" in L["tags"] else None))
                    crossing_near[int(ei)].append(ci)
                    made_cross += 1
                c = g.crossings[ci]
                c["x"], c["z"] = C.pos[key]
                on_walk.add(ci)
        _emit(C, L, inserts, intervals)
        # dangling ends of mapped crossings reach for the sidewalk at the kerb
        if L["kind"] == CROSSING:
            for key in (L["keys"][0], L["keys"][-1]):
                C.requests.append((key, 6.0, SIDEWALK, ()))
    rep["footwayStubsCut"] = stubs
    rep["crossingsFromFootways"] = made_cross

    # ------------------------------------------------------------------ generated sidewalks
    legs = defaultdict(list)  # node -> [(edge, end)]
    for ei, e in enumerate(g.edges):
        legs[e.a].append((ei, "a"))
        legs[e.b].append((ei, "b"))
    lens = [e.line.length for e in g.edges]
    cums = [_cum(e.points) for e in g.edges]

    def leave_dir(ei, end):
        e = g.edges[ei]
        pts, cum = e.points, cums[ei]
        L = cum[-1]
        d = min(8.0, L / 2)
        p0 = pts[0] if end == "a" else pts[-1]
        q = _interp(pts, cum, d if end == "a" else L - d)[0]
        dx, dz = q[0] - p0[0], q[1] - p0[1]
        n = math.hypot(dx, dz) or 1.0
        return dx / n, dz / n

    def off_of(e):
        return e.hw + (1.5 if e.attr.kind == "service" else SIDEWALK_GAP)

    trim = {}
    for n, lg in legs.items():
        for ei, end in lg:
            if len(lg) == 1:
                r = 0.0  # portal or dead end: the sidewalks run to the end of the road
            elif len(lg) == 2:
                r = 1.0
            else:
                d0 = leave_dir(ei, end)
                r = 2.0
                for ej, end2 in lg:
                    if (ej, end2) == (ei, end):
                        continue
                    d1 = leave_dir(ej, end2)
                    cosang = d0[0] * d1[0] + d0[1] * d1[1]
                    ang = math.degrees(math.acos(max(-1.0, min(1.0, cosang))))
                    if ang > 155:
                        continue
                    sn = max(math.sin(math.radians(max(ang, 25.0))), 0.42)
                    r = max(r, (off_of(g.edges[ej]) + 0.5) / sn)
                r = min(r, 30.0)
            trim[(ei, end)] = r

    inside_box = box(minx - 20, minz - 20, maxx + 20, maxz + 20)
    corner = {}  # (edge, end, side_edge) -> key
    run_ends = []  # keys of run ends that are not junction corners
    other_tree = obs.road_tree
    stat = {"runs": 0, "covered": 0, "blocked": 0, "verge": 0}
    between = {i: kerbs.median_side(g, i, j) for i, j in enumerate(kerbs.twins(g)) if j is not None}

    def gen_side(ei, side, verge=False):
        """Sidewalk (or, with verge, a walking line along the edge of a road without sidewalks) on one side."""
        e = g.edges[ei]
        pts, cum = e.points, cums[ei]
        L = cum[-1]
        ra, rb = trim[(ei, "a")], trim[(ei, "b")]
        short = L - ra - rb < 2.0
        off = e.hw + 0.8 if verge else off_of(e)
        kind = PATH if verge else SIDEWALK
        if short:
            svals = [L * (ra / (ra + rb)) if ra + rb > 0 else L / 2]
        else:
            svals = list(np.arange(ra, L - rb, 3.0)) + [L - rb]
            svals += [float(c) for c in cum[1:-1] if ra < c < L - rb]
            svals = sorted(set(round(v, 3) for v in svals))
        samples = []
        prev = None
        made = covered = 0
        # no sidewalk on the island side of a roundabout (the driver's left)
        inner = e.attr.ring and ((side == -1 and e.attr.fwd > 0) or (side == 1 and e.attr.fwd == 0))
        for s in svals:
            dx, dz, k = _tangent(pts, cum, s)
            pol = e.info[k][2] if side == 1 else e.info[k][3]
            # nobody walks along the median of a divided street, unless the map has a sidewalk there
            ok = (verge or pol in ("yes", None)) and not inner and not (between.get(ei) == side and (verge or pol is None))
            (cx, cz), _ = _interp(pts, cum, s)
            nx, nz = -dz * side, dx * side
            q = None
            if ok:
                for o in ((off,) if verge else (off, e.hw + 1.0)):
                    cand = (cx + nx * o, cz + nz * o)
                    if obs.in_building(cand):
                        continue
                    q = cand
                    break
                if q is None:
                    stat["blocked"] += 1
            if q is not None:
                # inside another road's carriageway (dual carriageways, acute junction corners)
                qp = Point(q)
                for oj in other_tree.query(qp.buffer(16.0)):
                    oj = int(oj)
                    if oj == ei:
                        continue
                    if g.edges[oj].line.distance(qp) < g.edges[oj].hw + 0.6:
                        q = None
                        break
            if q is not None and mapped_tree is not None and _covered((cx, cz), (dx, dz), (nx, nz), e.hw, mapped_tree,
                                                                   mapped_segs, mapped_dirs):
                covered += 1
                q = None
            if q is not None and prev is not None and (q[0] - prev[0]) * dx + (q[1] - prev[1]) * dz <= 0.05:
                q = None  # folds back on the inside of a tight bend
            samples.append((s, q, e.bridge[k] if e.bridge else False))
            if q is not None:
                prev = q
        runs, cur = [], []
        for s, q, br in samples:
            if q is None:
                if cur:
                    runs.append(cur)
                cur = []
            else:
                cur.append((s, q, br))
        if cur:
            runs.append(cur)
        for run in runs:
            length = sum(math.dist(a[1], b[1]) for a, b in zip(run, run[1:]))
            is_start = abs(run[0][0] - svals[0]) < 1e-6
            is_end = abs(run[-1][0] - svals[-1]) < 1e-6
            if len(run) == 1 and not (short and is_start):
                continue
            if len(run) > 1 and length < 4.0 and not (is_start or is_end):
                continue
            keep = _simplify_run(run)
            keys = [C.point(gkey(), q) for _, q, _ in keep]
            if len(keys) > 1:
                C.add(keys, [kind] * (len(keys) - 1), [b for _, _, b in keep[1:]])
                made += 1
            if is_start:
                corner[(ei, "a", side)] = keys[0]
            else:
                run_ends.append(keys[0])
            if is_end:
                corner[(ei, "b", side)] = keys[-1]
            elif len(keys) > 1:
                run_ends.append(keys[-1])
        stat["runs"] += made
        stat["covered"] += covered
        return made, covered

    for ei, e in enumerate(g.edges):
        if not e.line.intersects(inside_box):
            continue
        m1, c1 = gen_side(ei, 1)
        m2, c2 = gen_side(ei, -1)
        if m1 == 0 and m2 == 0 and c1 == 0 and c2 == 0 and e.attr.kind != "major":
            # no sidewalk either side and nothing mapped alongside (campus service roads, hill lanes):
            # people walk along the edge of the road, so keep one walking line there
            stat["verge"] += (gen_side(ei, 1, verge=True)[0] > 0) + (gen_side(ei, -1, verge=True)[0] > 0)
    gen_runs = stat["runs"]
    covered_samples = stat["covered"]
    blocked = stat["blocked"]
    rep["vergePaths"] = stat["verge"]
    rep["sidewalkRuns"] = gen_runs
    rep["sidewalkSamplesCovered"] = covered_samples
    rep["sidewalkSamplesBlockedByBuildings"] = blocked

    # ------------------------------------------------------------------ junction rings
    connected = set()
    gen_cross = 0
    corner_links = 0

    def corner_key(ei, end, side_leave):
        side_edge = side_leave if end == "a" else -side_leave
        return corner.get((ei, end, side_edge))

    def link(a, b, kind, allow=()):
        if a is None or b is None or a == b:
            return False
        pa, pb = C.pos[a], C.pos[b]
        if math.dist(pa, pb) > 45.0 or obs.line_blocked(pa, pb, allow):
            return False
        C.add([a, b], [kind])
        connected.update((a, b))
        return True

    for n, lg in legs.items():
        node = g.nodes[n]
        if node.portal:
            continue
        if not inside_box.contains(Point(node.x, node.z)):
            continue
        if len(lg) == 1:
            ei, end = lg[0]
            if link(corner_key(ei, end, 1), corner_key(ei, end, -1), SIDEWALK, allow={ei}):
                corner_links += 1
            continue
        order = sorted(lg, key=lambda le: math.atan2(leave_dir(*le)[1], leave_dir(*le)[0]))
        for i, (ei, end) in enumerate(order):
            ej, end2 = order[(i + 1) % len(order)]
            if (ej, end2) == (ei, end):
                continue
            if link(corner_key(ei, end, 1), corner_key(ej, end2, -1), SIDEWALK):
                corner_links += 1
        if len(lg) < 3:
            continue
        for ei, end in lg:
            e = g.edges[ei]
            L = lens[ei]
            if L < 8.0:
                continue
            r = trim[(ei, end)]
            near = False
            for cj in crossing_near[ei]:
                c = g.crossings[cj]
                d = c["t"] * L if end == "a" else (1 - c["t"]) * L
                if d <= r + 15.0:
                    near = True
                    if node.control == "signal":
                        c["signal"] = True
                        c["paint"] = "" if c["osm"] is None and c["paint"] == "none" else c["paint"]
            if near:
                continue
            pa, pb = corner_key(ei, end, 1), corner_key(ei, end, -1)
            if pa is None or pb is None:
                continue
            A, B = C.pos[pa], C.pos[pb]
            mid = Point((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
            s = e.line.project(mid)
            cp = e.line.interpolate(s)
            if obs.line_blocked(A, (cp.x, cp.y), {ei}) or obs.line_blocked((cp.x, cp.y), B, {ei}):
                continue
            ck = C.point(gkey(), (cp.x, cp.y))
            C.add([pa, ck, pb], [CROSSING, CROSSING])
            connected.update((pa, pb))
            ci = add_crossing(g, ei, cp.x, cp.y, signal=node.control == "signal", generated=True)
            g.crossings[ci]["x"], g.crossings[ci]["z"] = C.pos[ck]
            crossing_near[ei].append(ci)
            on_walk.add(ci)
            gen_cross += 1
    rep["cornerLinks"] = corner_links
    rep["generatedCrossings"] = gen_cross
    for key in list(corner.values()):
        if key not in connected:
            C.requests.append((key, 8.0, SIDEWALK, ()))
    for key in run_ends:
        C.requests.append((key, 6.0, SIDEWALK, ()))

    # ------------------------------------------------------------------ OSM crossing nodes with no footway
    lone = 0
    for ci, c in enumerate(g.crossings):
        if ci in on_walk or c["generated"]:
            continue
        e = g.edges[c["edge"]]
        if not inside_box.contains(Point(c["x"], c["z"])):
            continue
        dx, dz, _ = _tangent(e.points, cums[c["edge"]], c["t"] * lens[c["edge"]])
        r = e.hw + 0.3
        mk = ("o", c["osm"]) if c["osm"] is not None else gkey()
        C.point(mk, (c["x"], c["z"]))
        a = C.point(gkey(), (c["x"] - dz * r, c["z"] + dx * r))
        b = C.point(gkey(), (c["x"] + dz * r, c["z"] - dx * r))
        C.add([a, mk, b], [CROSSING, CROSSING])
        C.requests += [(a, 6.0, SIDEWALK, ()), (b, 6.0, SIDEWALK, ())]
        lone += 1
    rep["crossingsWithoutFootway"] = lone

    # ------------------------------------------------------------------ graph
    graph = _Graph(C)
    rep["walkLinesNodedAtCrossings"] = graph.node_intersections()
    graph.snap_endpoints(1.5)
    def cross(ei, x, z):
        ci = add_crossing(g, ei, x, z, generated=True)
        crossing_near[ei].append(ci)

    graph.attach(C.requests, obs, cross=cross)
    graph.attach_dangling(1.5, obs)
    graph.drop_blocked(obs)
    graph.clip(box(minx - margin, minz - margin, maxx + margin, maxz + margin))
    doors = _entrances(osm, bounds, buildings, graph, obs, campus, rep)
    comps_before = graph.components()
    graph.drop_small(min_nodes=5, min_len=25.0)
    graph.drop_outside(box(minx, minz, maxx, maxz))
    comps = graph.components()
    rep["crossingsFromDanglingEnds"] = getattr(graph, "crossed", 0)
    rep["componentsBeforeCleanup"] = len(comps_before)
    rep["components"] = len(comps)
    rep["mainComponentShare"] = round(max(len(c) for c in comps) / max(1, sum(len(c) for c in comps)), 4) if comps else 0
    out = graph.export(C, height)
    rep["nodes"] = int(len(out["nodes"]) // 3)
    rep["edges"] = int(len(out["kind"]))
    rep["kinds"] = {k: int((out["kind"] == i).sum()) for i, k in enumerate(("footway", "path", "cycleway", "steps", "crossing", "sidewalk"))}
    out["report"] = rep
    out["graph"] = graph
    # each door's walking node (if it was joined to the network), as an index into the exported nodes
    for d in doors:
        i = d.pop("node", None)
        d["ped"] = graph.remap.get(i) if i is not None else None
    out["entrances"] = doors
    rep["entrances"] = len(doors)
    rep["entrancesJoined"] = sum(d["ped"] is not None for d in doors)
    return out


def _outward(poly, x, z):
    """Unit outward normal of the footprint ring at the ring point nearest (x, z), and that point."""
    ring = LineString(poly.exterior.coords)
    s = ring.project(Point(x, z))
    p = ring.interpolate(s)
    a = ring.interpolate(max(0.0, s - 0.5))
    b = ring.interpolate(min(ring.length, s + 0.5))
    if a.distance(b) < 1e-6:
        a, b = ring.interpolate(s), ring.interpolate(min(ring.length, s + 1.0))
    dx, dz = b.x - a.x, b.y - a.y
    L = math.hypot(dx, dz) or 1.0
    nx, nz = -dz / L, dx / L
    if poly.contains(Point(p.x + nx * 0.6, p.y + nz * 0.6)):
        nx, nz = -nx, -nz
    return (p.x, p.y), (nx, nz)


def _yaw(dx, dz):
    """three.js rotation.y that turns the default forward (0, 0, -1) to face (dx, dz)."""
    return math.atan2(-dx, -dz)


def _entrances(osm, bounds, buildings, graph: "_Graph", obs: Obstacles, campus, rep) -> list:
    """OSM entrance nodes on building outlines (+ one fallback door for named campus buildings without
    any); each joined to the walking network by a short path from just outside the door."""
    minx, maxx, minz, maxz = bounds
    inner = box(minx, minz, maxx, maxz)
    polys = [b["poly"] for b in buildings]
    tree = shapely.STRtree(polys)
    doors = []
    has = set()
    requests = []
    near_node = cKDTree(np.array(graph.xy)) if graph.xy else None
    adj = graph.adjacency()
    for nid, (lon, lat, t) in osm.nodes.items():
        v = t.get("entrance") if t else None
        if not v or v in ("no", "gate"):
            continue
        x, z = osm.xz(nid)
        if not inner.contains(Point(x, z)):
            continue
        best = None
        for h in tree.query(Point(x, z).buffer(1.0)):
            h = int(h)
            d = polys[h].exterior.distance(Point(x, z))
            if d <= 1.0 and (best is None or d < best[0]):
                best = (d, h)
        if best is None:
            continue
        b = buildings[best[1]]
        (px, pz), (nx, nz) = _outward(b["poly"], x, z)
        doors.append({"x": px, "z": pz, "building": b["index"], "yaw": _yaw(nx, nz), "main": v in ("main", "yes"),
                      "out": (nx, nz)})
        has.add(b["index"])
    fallback = 0
    keys, lines = graph._segments()
    seg_tree = shapely.STRtree(lines) if lines else None
    if campus is not None and seg_tree is not None:
        zone = campus.buffer(20.0)
        for b in buildings:
            if not b.get("name") or b["index"] in has or not b.get("blocks", True):
                continue
            poly = b["poly"]
            if not zone.contains(poly.centroid) or not inner.contains(poly.centroid):
                continue
            ring = list(poly.exterior.coords)
            best = None
            for (ax, az), (bx, bz) in zip(ring, ring[1:]):
                L = math.hypot(bx - ax, bz - az)
                if L < 2.5:
                    continue
                for f in (0.5,) if L < 8 else (0.25, 0.5, 0.75):
                    mx, mz = ax + (bx - ax) * f, az + (bz - az) * f
                    (px, pz), (nx, nz) = _outward(poly, mx, mz)
                    q = Point(px + nx * 0.5, pz + nz * 0.5)
                    h = seg_tree.nearest(q)
                    d = lines[int(h)].distance(q)
                    if best is None or d < best[0]:
                        best = (d, px, pz, nx, nz)
            if best is None or best[0] > 60:
                continue
            _, px, pz, nx, nz = best
            doors.append({"x": px, "z": pz, "building": b["index"], "yaw": _yaw(nx, nz), "main": True, "out": (nx, nz)})
            fallback += 1
    # join each door to the network: a node on the door (if a path already ends there) or just outside it
    for d in doors:
        nx, nz = d.pop("out")
        hit = None
        if near_node is not None:
            for j in near_node.query_ball_point((d["x"], d["z"]), 0.6):
                if adj[j]:
                    hit = j
                    break
        if hit is not None:
            d["node"] = hit
            continue
        key = gkey()
        i = graph._node(key, (d["x"] + nx * 0.4, d["z"] + nz * 0.4))
        d["node"] = i
        requests.append((key, 40.0, FOOTWAY, ()))
    graph.attach(requests, obs)
    adj = graph.adjacency()
    for d in doors:
        if not adj.get(d["node"]):
            d["node"] = None
    rep["entrancesOsm"] = len(doors) - fallback
    rep["entrancesFallback"] = fallback
    return doors


def _width(v, default):
    try:
        w = float(str(v).split()[0])
        return w if 1.0 <= w <= 8.0 else default
    except (TypeError, ValueError):
        return default


def _covered(c, d, n, hw, tree, segs, dirs) -> bool:
    """Is a walking line already mapped alongside the road at centre point c (direction d), on side n?"""
    hits = tree.query(Point(c).buffer(hw + 7.0))
    for i in hits:
        i = int(i)
        sd = dirs[i]
        if abs(sd[0] * d[0] + sd[1] * d[1]) < 0.85:
            continue
        sg = segs[i]
        m = sg.interpolate(sg.project(Point(c)))
        vx, vz = m.x - c[0], m.y - c[1]
        across = vx * n[0] + vz * n[1]
        if hw - 1.5 <= across <= hw + 7.0 and abs(vx * d[0] + vz * d[1]) < 3.0:
            return True
    return False


def _simplify_run(run, tol=0.25):
    if len(run) <= 2:
        return run
    ln = LineString([q for _, q, _ in run])
    simple = ln.simplify(tol, preserve_topology=False)
    keep_xy = {(round(x, 6), round(z, 6)) for x, z in simple.coords}
    out = [r for r in run if (round(r[1][0], 6), round(r[1][1], 6)) in keep_xy]
    if out[0] is not run[0]:
        out.insert(0, run[0])
    if out[-1] is not run[-1]:
        out.append(run[-1])
    return out


def _emit(C: Chains, L, inserts, intervals):
    """Rebuilds an OSM line with inserted points, kind overrides and removed stretches."""
    pts, keys = L["pts"], L["keys"]
    cum = _cum(pts)
    items = [(float(cum[i]), keys[i]) for i in range(len(keys))]
    for s, key in inserts:
        if key not in C.pos:
            C.point(key, _interp(pts, cum, s)[0])
        items.append((float(s), key))
    items.sort(key=lambda it: it[0])
    dedup = []
    for s, key in items:
        if dedup and (dedup[-1][1] == key or (abs(dedup[-1][0] - s) < 0.05 and key[0] == "g")):
            continue
        if dedup and abs(dedup[-1][0] - s) < 0.05 and dedup[-1][1][0] == "g" and key[0] == "o":
            dedup[-1] = (s, key)
            continue
        dedup.append((s, key))
    chain, kinds, bridges = [dedup[0][1]], [], []
    for (s0, k0), (s1, k1) in zip(dedup, dedup[1:]):
        mid = (s0 + s1) / 2
        kind = L["kind"]
        removed = False
        for a, b, kk in intervals:
            if a <= mid <= b:
                if kk is None:
                    removed = True
                else:
                    kind = kk
        if removed:
            C.add(chain, kinds, bridges)
            chain, kinds, bridges = [k1], [], []
            continue
        chain.append(k1)
        kinds.append(kind)
        bridges.append(L["bridge"])
    C.add(chain, kinds, bridges)


class _Graph:
    def __init__(self, C: Chains):
        self.idx = {}
        self.xy = []
        self.keys = []
        self.edges = {}  # (i, j) sorted -> kind
        self.bridge = set()
        for keys, kinds, bridges in C.chains:
            ids = [self._node(k, C.pos[k]) for k in keys]
            for a, b, kd, br in zip(ids, ids[1:], kinds, bridges):
                self._edge(a, b, kd, br)

    def _node(self, key, xy):
        if key not in self.idx:
            self.idx[key] = len(self.xy)
            self.xy.append(xy)
            self.keys.append(key)
        return self.idx[key]

    def _edge(self, a, b, kind, bridge=False):
        if a == b:
            return
        k = (a, b) if a < b else (b, a)
        if k not in self.edges or kind == CROSSING:
            self.edges[k] = kind
        if bridge:
            self.bridge.add(k)

    def node_intersections(self) -> int:
        """Joins walking lines that cross each other without a shared node (not on bridges)."""
        keys = [k for k in self.edges if k not in self.bridge]
        lines = [LineString([self.xy[a], self.xy[b]]) for a, b in keys]
        if not lines:
            return 0
        tree = shapely.STRtree(lines)
        left, right = tree.query(lines, predicate="crosses")
        cuts = defaultdict(list)
        n = 0
        for i, j in zip(left, right):
            i, j = int(i), int(j)
            if i >= j:
                continue
            x = lines[i].intersection(lines[j])
            if x.geom_type != "Point":
                continue
            m = self._node(gkey(), (x.x, x.y))
            cuts[i].append((lines[i].project(x, normalized=True), m))
            cuts[j].append((lines[j].project(x, normalized=True), m))
            n += 1
        for i, items in cuts.items():
            a, b = keys[i]
            if (a, b) not in self.edges:
                continue
            kd = self.edges.pop((a, b))
            chain = [a] + [m for _, m in sorted(items)] + [b]
            for u, v in zip(chain, chain[1:]):
                self._edge(u, v, kd)
        return n

    def adjacency(self):
        adj = defaultdict(set)
        for a, b in self.edges:
            adj[a].add(b)
            adj[b].add(a)
        return adj

    def snap_endpoints(self, r):
        """Merges dead ends into any other node within r (union-find, so chains of snaps can't loop)."""
        adj = self.adjacency()
        ends = [i for i in range(len(self.xy)) if len(adj[i]) == 1]
        if not ends:
            return
        tree = cKDTree(np.array(self.xy))
        parent = {}

        def find(x):
            while parent.get(x, x) != x:
                x = parent[x]
            return x

        for i in ends:
            for j in tree.query_ball_point(self.xy[i], r):
                if j == i or j in adj[i] or len(adj[j]) == 0:
                    continue
                ri, rj = find(i), find(j)
                if ri != rj:
                    parent[ri] = rj
                break
        if not parent:
            return
        new = {}
        for (a, b), kd in self.edges.items():
            a2, b2 = find(a), find(b)
            if a2 == b2:
                continue
            k = (a2, b2) if a2 < b2 else (b2, a2)
            if k not in new or kd == CROSSING:
                new[k] = kd
        self.edges = new
        self.snapped = len(parent)

    def _segments(self):
        keys = list(self.edges.keys())
        lines = [LineString([self.xy[a], self.xy[b]]) for a, b in keys]
        return keys, lines

    def attach(self, requests, obs: Obstacles, cross=None, cross_range=22.0):
        """Connects each dangling request point to the nearest walking segment within its range, not through
        buildings or over roads. With `cross` (callback(edge, x, z)), a point that finds nothing may instead
        cross one road to a walking line on the far side (a crossing is recorded where it meets the road)."""
        keys, lines = self._segments()
        if not lines:
            return
        tree = shapely.STRtree(lines)
        adj = self.adjacency()
        plan = defaultdict(list)  # segment index -> [(param, node, kind, crossing or None)]
        self.crossed = getattr(self, "crossed", 0)
        for key, maxd, kind, allow in requests:
            if key not in self.idx:
                continue
            i = self.idx[key]
            if len(adj[i]) >= 2:
                continue  # already joined to something
            p = Point(self.xy[i])
            best = None
            for h in tree.query(p.buffer(maxd)):
                h = int(h)
                a, b = keys[h]
                if i in (a, b) or (a in adj[i] and b in adj[i]):
                    continue
                d = lines[h].distance(p)
                if d > maxd or (best is not None and d >= best[0]):
                    continue
                q = lines[h].interpolate(lines[h].project(p))
                if d > 0.05 and obs.line_blocked(self.xy[i], (q.x, q.y), allow):
                    continue
                best = (d, h, lines[h].project(p, normalized=True), None)
            if best is None and cross is not None:
                cands = []
                for h in tree.query(p.buffer(cross_range)):
                    h = int(h)
                    a, b = keys[h]
                    if i in (a, b) or (a in adj[i] and b in adj[i]):
                        continue
                    cands.append((lines[h].distance(p), h))
                for d, h in sorted(cands):
                    q = lines[h].interpolate(lines[h].project(p))
                    ln = LineString([self.xy[i], (q.x, q.y)])
                    if ln.length < 0.5 or len(obs.fp_tree.query(ln, predicate="intersects")):
                        continue
                    roads = [int(r) for r in obs.road_tree.query(ln, predicate="intersects")]
                    if len(roads) != 1:
                        continue
                    x = ln.intersection(obs.roads[roads[0]])
                    if x.geom_type != "Point":
                        continue
                    best = (d, h, lines[h].project(p, normalized=True), (roads[0], x.x, x.y))
                    break
            if best is None:
                continue
            plan[best[1]].append((best[2], i, kind, best[3]))
        for h, items in plan.items():
            a, b = keys[h]
            if (a, b) not in self.edges:
                continue
            kd = self.edges.pop((a, b))
            items.sort(key=lambda it: it[0])
            chain = [a]
            la = math.dist(self.xy[a], self.xy[b])
            for f, i, kind, cr in items:
                if f * la < 0.3:
                    m = a
                elif (1 - f) * la < 0.3:
                    m = b
                else:
                    x = self.xy[a][0] + (self.xy[b][0] - self.xy[a][0]) * f
                    z = self.xy[a][1] + (self.xy[b][1] - self.xy[a][1]) * f
                    m = self._node(gkey(), (x, z))
                if m != chain[-1] and m not in (a, b):
                    chain.append(m)
                if cr is None:
                    self._edge(i, m, kind)
                else:
                    c = self._node(gkey(), (cr[1], cr[2]))
                    self._edge(i, c, CROSSING)
                    self._edge(c, m, CROSSING)
                    cross(cr[0], cr[1], cr[2])
                    self.crossed += 1
            chain.append(b)
            for u, v in zip(chain, chain[1:]):
                self._edge(u, v, kd)

    def attach_dangling(self, r, obs):
        adj = self.adjacency()
        reqs = [(self.keys[i], r, self.edges.get(_k(i, next(iter(adj[i])))), ()) for i in range(len(self.xy)) if len(adj[i]) == 1]
        self.attach(reqs, obs)

    def drop_blocked(self, obs: Obstacles):
        keys, lines = self._segments()
        if not lines:
            return
        hit = obs.fp_tree.query(lines, predicate="intersects")
        bad = {keys[int(i)] for i in hit[0]}
        for k in bad:
            del self.edges[k]
        self.dropped_blocked = len(bad)

    def clip(self, area):
        """Keeps what lies inside `area`; an edge leaving it is cut at the boundary."""
        keep = {}
        inside = {}

        def ins(i):
            if i not in inside:
                inside[i] = area.contains(Point(self.xy[i]))
            return inside[i]

        for (a, b), kd in list(self.edges.items()):
            ia, ib = ins(a), ins(b)
            if ia and ib:
                keep[(a, b)] = kd
            elif ia or ib:
                x = LineString([self.xy[a], self.xy[b]]).intersection(area.exterior)
                if x.geom_type != "Point":
                    continue
                m = self._node(gkey(), (x.x, x.y))
                inside[m] = True
                u = a if ia else b
                keep[(u, m) if u < m else (m, u)] = kd
        self.edges = keep

    def components(self):
        parent = {}

        def find(x):
            parent.setdefault(x, x)
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        for a, b in self.edges:
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[ra] = rb
        comps = defaultdict(list)
        for x in list(parent):
            comps[find(x)].append(x)
        return sorted(comps.values(), key=len, reverse=True)

    def drop_small(self, min_nodes, min_len):
        comps = self.components()
        small = set()
        for c in comps[1:]:
            cs = set(c)
            length = sum(math.dist(self.xy[a], self.xy[b]) for a, b in self.edges if a in cs)
            if len(c) < min_nodes or length < min_len:
                small |= cs
        self.edges = {k: v for k, v in self.edges.items() if k[0] not in small}
        self.dropped_small = len(small)

    def drop_outside(self, inner):
        """Removes islands lying wholly in the margin (pieces of paths that join the network outside the box)."""
        drop = set()
        for c in self.components()[1:]:
            if not any(inner.contains(Point(self.xy[i])) for i in c):
                drop |= set(c)
        self.edges = {k: v for k, v in self.edges.items() if k[0] not in drop}
        self.dropped_outside = len(drop)

    def export(self, C: Chains, height) -> dict:
        used = sorted({a for a, _ in self.edges} | {b for _, b in self.edges})
        remap = {o: i for i, o in enumerate(used)}
        xy = np.array([self.xy[o] for o in used], np.float64).reshape(-1, 2)
        y = np.asarray(height(xy[:, 0], xy[:, 1]), np.float64) if len(xy) else np.zeros(0)
        # footbridges and road bridges: interpolate the deck between the ground at both ends
        badj = defaultdict(set)
        for a, b in self.bridge:
            if (a, b) in self.edges:
                badj[remap[a]].add(remap[b])
                badj[remap[b]].add(remap[a])
        adj = defaultdict(set)
        for a, b in self.edges:
            adj[remap[a]].add(remap[b])
            adj[remap[b]].add(remap[a])
        seen = set()
        for start in list(badj):
            if start in seen:
                continue
            comp, stack = [], [start]
            seen.add(start)
            while stack:
                u = stack.pop()
                comp.append(u)
                for v in badj[u]:
                    if v not in seen:
                        seen.add(v)
                        stack.append(v)
            ends = [u for u in comp if len(adj[u] - badj[u]) > 0 or len(badj[u]) == 1]
            if len(ends) < 2:
                continue
            ex = xy[ends]
            ey = y[ends]
            for u in comp:
                if u in ends:
                    continue
                d = np.hypot(ex[:, 0] - xy[u, 0], ex[:, 1] - xy[u, 1]) + 1e-6
                w = 1 / d ** 2
                y[u] = float((w * ey).sum() / w.sum())
        order = sorted(self.edges.items(), key=lambda kv: (remap[kv[0][0]], remap[kv[0][1]]))
        edges = np.array([[remap[a], remap[b]] for (a, b), _ in order], np.uint32).reshape(-1, 2)
        kind = np.array([kd for _, kd in order], np.uint8)
        nodes = np.stack([xy[:, 0], y, xy[:, 1]], 1).astype(np.float32).ravel() if len(xy) else np.zeros(0, np.float32)
        self.used = used
        self.remap = remap
        return {"nodes": nodes, "edges": edges.ravel(), "kind": kind, "xy": xy, "y": y}


def _k(a, b):
    return (a, b) if a < b else (b, a)
