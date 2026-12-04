"""Motor-road graph from OSM for the traffic simulation.

Ways are split at shared junction nodes, degree-2 chains with matching attributes are merged into one edge,
and the result is clipped to the playable box plus a margin (edges crossing the margin end at a "portal"
node of degree 1 where cars enter and leave). Junction control comes from nearby OSM signal / stop /
give-way nodes; crossings from OSM crossing nodes on the roads.

Sides: in the world frame (x east, z south) the normal n = (-dz, dx) of a direction (dx, dz) points to the
driver's RIGHT. OSM's left/right (relative to the way direction) map onto it the same way.
"""
import math
from collections import defaultdict
from dataclasses import dataclass, field, replace

import numpy as np
from shapely.geometry import LineString, Point, box

MPH = 0.44704
MOTOR = {
    "primary": "major", "primary_link": "major", "secondary": "major", "secondary_link": "major",
    "trunk": "major", "trunk_link": "major",
    "tertiary": "road", "tertiary_link": "road", "residential": "road", "unclassified": "road",
    "living_street": "road", "service": "service",
}
RANK = {"major": 3, "road": 2, "service": 1}
SKIP_SERVICE = {"parking_aisle", "driveway", "drive-through", "emergency_access"}
NO_ACCESS = {"private", "no"}
DEFAULT_MPH = {"living_street": 10, "service": 15}  # everything else: 25 mph (Berkeley's city-wide default)
LANE_W = 3.2
PARK_W = 2.2
PARK_YES = {"parallel", "diagonal", "reverse_diagonal", "perpendicular", "lane", "street_side", "on_kerb",
            "half_on_kerb", "marked", "yes", "painted_area_only", "shoulder"}
PARK_NO = {"no", "no_parking", "no_stopping", "no_standing", "separate", "fire_lane"}
CONTROL_RANK = {"none": 0, "yield": 1, "stop": 2, "signal": 3}


def _int(v):
    try:
        return int(str(v).split(";")[0].strip())
    except (TypeError, ValueError):
        return None


def _metres(v):
    """'8', '8 m', '26\\'', "26'6\\"" -> metres (None if unreadable)."""
    if v is None:
        return None
    s = str(v).strip().replace(",", ".")
    try:
        if "'" in s:
            ft, _, rest = s.partition("'")
            inch = rest.replace('"', "").strip()
            return float(ft) * 0.3048 + (float(inch) * 0.0254 if inch else 0.0)
        return float(s.split()[0])
    except ValueError:
        return None


def oneway(t: dict) -> int:
    v = t.get("oneway")
    if v in ("yes", "true", "1"):
        return 1
    if v in ("-1", "reverse"):
        return -1
    if v in ("no", "false", "0", "reversible", "alternating"):
        return 0
    if t.get("junction") in ("roundabout", "circular") or t.get("highway") in ("motorway", "motorway_link"):
        return 1
    return 0


def speed_of(t: dict) -> tuple[float, int | None]:
    """(m/s, tagged mph or None)."""
    v = t.get("maxspeed")
    if v:
        s = str(v).strip().lower()
        try:
            if s.endswith("mph"):
                mph = float(s[:-3])
                return mph * MPH, int(round(mph))
            kmh = float(s.split()[0])
            return kmh / 3.6, int(round(kmh / 1.609344))
        except ValueError:
            pass
    hw = t.get("highway", "").replace("_link", "")
    return DEFAULT_MPH.get(hw, 25) * MPH, None


def lanes_of(t: dict) -> tuple[int, int]:
    """Lanes (forward, backward) relative to the way direction."""
    ow = oneway(t)
    hw = t.get("highway", "")
    total = _int(t.get("lanes"))
    lf, lb = _int(t.get("lanes:forward")), _int(t.get("lanes:backward"))
    both = _int(t.get("lanes:both_ways")) or 0
    if hw == "service" and total is None:
        return (1, 0) if ow == 1 else (0, 1) if ow == -1 else (1, 1)
    if ow == 1:
        return max(1, lf or total or 1), 0
    if ow == -1:
        return 0, max(1, lb or total or 1)
    if lf and lb:
        return lf, lb
    if total:
        n = max(2, total - both)
        if lf:
            return lf, max(1, n - lf)
        if lb:
            return max(1, n - lb), lb
        return max(1, n // 2), max(1, n // 2)  # an odd middle lane is a centre turn lane
    if hw in ("primary", "trunk"):
        return 2, 2
    return 1, 1


def _park_value(v) -> bool | None:
    if v is None:
        return None
    if v in PARK_YES:
        return True
    if v in PARK_NO:
        return False
    return None


def parking_of(t: dict, kind: str) -> tuple[bool, bool]:
    """Kerbside parking (right, left) relative to the way direction."""
    out = []
    walk = dict(zip(("right", "left"), sidewalk_of(t)))
    for side in ("right", "left"):
        val = None
        for k in (f"parking:lane:{side}", f"parking:{side}", "parking:lane:both", "parking:both"):
            val = _park_value(t.get(k))
            if val is not None:
                break
        for k in (f"parking:condition:{side}", "parking:condition:both", f"parking:{side}:restriction",
                  "parking:both:restriction"):
            if t.get(k) in ("no_parking", "no_stopping", "no_standing", "no"):
                val = False
        if val is None:
            # residential-type streets park on both sides; arterials and service roads only as tagged; a side
            # without a sidewalk has no kerb to park at (narrow hill lanes)
            val = kind == "road" and t.get("bridge") in (None, "no") and walk[side] != "no"
        out.append(bool(val))
    return out[0], out[1]


def sidewalk_of(t: dict) -> tuple[str | None, str | None]:
    """Sidewalk policy (right, left) relative to the way direction: 'yes', 'no', 'separate' or None (unknown)."""
    def norm(v):
        if v in ("yes", "both", "left", "right"):
            return "yes"
        if v in ("no", "none"):
            return "no"
        if v == "separate":
            return "separate"
        return None

    r = l = None
    v = t.get("sidewalk")
    if v in ("both", "yes"):
        r = l = "yes"
    elif v == "right":
        r, l = "yes", "no"
    elif v == "left":
        r, l = "no", "yes"
    elif v in ("no", "none"):
        r = l = "no"
    elif v == "separate":
        r = l = "separate"
    b = norm(t.get("sidewalk:both"))
    if b:
        r = l = b
    r = norm(t.get("sidewalk:right")) or r
    l = norm(t.get("sidewalk:left")) or l
    return r, l


def motor_way(t: dict) -> bool:
    hw = t.get("highway")
    if hw not in MOTOR or t.get("area") == "yes":
        return False
    if t.get("access") in NO_ACCESS or t.get("motor_vehicle") in NO_ACCESS or t.get("vehicle") in NO_ACCESS:
        return False
    if hw == "service" and t.get("service") in SKIP_SERVICE:
        return False
    if t.get("tunnel") in ("yes", "building_passage"):
        return False
    try:
        if int(t.get("layer", "0")) < 0:
            return False
    except ValueError:
        pass
    return True


@dataclass(frozen=True)
class Attr:
    """Way attributes, oriented along a segment (forward = the segment's direction)."""
    kind: str
    fwd: int
    bwd: int
    speed: float
    width: float
    name: str | None
    park_r: bool
    park_l: bool
    mph: int | None  # tagged speed limit (for signs)
    ring: bool = False  # part of a roundabout

    def flipped(self) -> "Attr":
        return replace(self, fwd=self.bwd, bwd=self.fwd, park_r=self.park_l, park_l=self.park_r)


def way_attr(t: dict) -> Attr:
    kind = MOTOR[t["highway"]]
    fwd, bwd = lanes_of(t)
    speed, mph = speed_of(t)
    pr, pl = parking_of(t, kind)
    w = _metres(t.get("width"))
    if w is None or not (2.5 <= w <= 40):
        if kind == "service" and _int(t.get("lanes")) is None:
            w = 5.5 if (fwd and bwd) else 3.8
        else:
            w = (fwd + bwd) * LANE_W + PARK_W * (pr + pl)
            for side in ("right", "left"):
                cw = t.get(f"cycleway:{side}") or t.get("cycleway:both") or t.get("cycleway")
                if cw in ("lane", "track", "shared_lane") and cw != "shared_lane":
                    w += 1.5
    ring = t.get("junction") in ("roundabout", "circular")
    return Attr(kind, fwd, bwd, round(speed, 2), round(float(w), 1), t.get("name"), pr, pl, mph, ring)


@dataclass
class Seg:
    """A piece of road between graph nodes, as OSM node ids, with per-piece side info."""
    nodes: list  # OSM node ids
    attr: Attr
    # per consecutive node pair: (orientation relative to the OSM way: +1 / -1, way id, sidewalk right, left)
    info: list
    bridges: list  # per consecutive node pair

    def flipped(self) -> "Seg":
        return Seg(self.nodes[::-1], self.attr.flipped(),
                   [(-o, w, sl, sr) for (o, w, sr, sl) in self.info[::-1]], self.bridges[::-1])


@dataclass
class Edge:
    a: int
    b: int
    points: list  # [(x, z)]
    attr: Attr
    osm: list  # OSM node id per point (None for cut points)
    info: list  # per point pair, see Seg.info
    bridge: list = field(default_factory=list)  # per point pair

    @property
    def line(self) -> LineString:
        return LineString(self.points)

    @property
    def hw(self) -> float:
        return self.attr.width / 2


@dataclass
class Node:
    x: float
    z: float
    osm: int | None
    control: str = "none"
    portal: bool = False


@dataclass
class RoadGraph:
    nodes: list
    edges: list
    approaches: dict  # (node, edge) -> 'stop' | 'yield'
    signal_osm: dict  # graph node -> list of OSM signal node ids attached
    crossings: list  # dicts: x, z, edge, t, signal, width, osm (node id or None)
    report: dict
    forced: set = field(default_factory=set)  # OSM ids of midblock signal nodes split out as graph nodes

    def incident(self) -> dict:
        inc = defaultdict(list)
        for i, e in enumerate(self.edges):
            inc[e.a].append(i)
            if e.b != e.a:
                inc[e.b].append(i)
        return inc

    def toward(self, edge: int, node: int) -> int:
        """Lanes travelling along `edge` toward `node`."""
        e = self.edges[edge]
        return e.attr.fwd if e.b == node else e.attr.bwd


def _signal_like(t: dict) -> bool:
    if t.get("highway") == "traffic_signals":
        return True
    return t.get("highway") == "crossing" and (t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes")


def build_graph(osm, bounds, margin: float = 60.0, kerbs: dict | None = None) -> RoadGraph:
    """Road graph for ways in bounds (minx, maxx, minz, maxz) + margin. kerbs: measured kerb lines (kerbs.load)."""
    minx, maxx, minz, maxz = bounds
    clip = box(minx - margin, minz - margin, maxx + margin, maxz + margin)
    ways = {}
    for wid, (nds, t) in osm.ways.items():
        if not t or not motor_way(t) or len(nds) < 2:
            continue
        if any(n not in osm._nodexz for n in nds):
            nds = [n for n in nds if n in osm._nodexz]
            if len(nds) < 2:
                continue
        xs = [osm.xz(n) for n in nds]
        if not LineString(xs).intersects(clip.buffer(200)):
            continue
        ways[wid] = (list(nds), t)

    # segment ends per OSM node: interior appearance counts 2, way end 1
    ends = defaultdict(int)
    endpoint = set()
    for wid, (nds, t) in ways.items():
        for i, n in enumerate(nds):
            interior = 0 < i < len(nds) - 1
            ends[n] += 2 if interior else 1
            if not interior:
                endpoint.add(n)
    real_junction = [n for n, c in ends.items() if c >= 3]
    jxy = np.array([osm.xz(n) for n in real_junction]) if real_junction else np.zeros((0, 2))
    from scipy.spatial import cKDTree

    jtree = cKDTree(jxy) if len(jxy) else None

    def near_junction(n, r):
        if jtree is None:
            return False
        return bool(jtree.query_ball_point(osm.xz(n), r))

    # midblock signals (pedestrian signals or isolated lights) become their own graph nodes
    forced = set()
    for n, c in ends.items():
        t = osm.nodes[n][2]
        if t and _signal_like(t) and c <= 2:
            r = 15.0 if t.get("highway") == "traffic_signals" else 25.0
            if not near_junction(n, r):
                forced.add(n)
    split = {n for n, c in ends.items() if c != 2} | endpoint | forced

    segs: list[Seg] = []
    for wid, (nds, t) in ways.items():
        a = way_attr(t)
        sr, sl = sidewalk_of(t)
        br = t.get("bridge") not in (None, "no")
        cur = [nds[0]]
        info = []
        for k in range(1, len(nds)):
            cur.append(nds[k])
            info.append((1, wid, sr, sl, br))
            if nds[k] in split or k == len(nds) - 1:
                segs.append(Seg(cur, a, [(o, w, r, l) for (o, w, r, l, _) in info], [b for (*_, b) in info]))
                cur = [nds[k]]
                info = []

    # merge degree-2 chains with matching attributes
    alive = dict(enumerate(segs))
    at = defaultdict(list)
    for i, s in alive.items():
        at[s.nodes[0]].append(i)
        at[s.nodes[-1]].append(i)
    nxt = len(segs)

    merged = 0
    for n in list(at.keys()):
        lst = at[n]
        if n in forced or len(lst) != 2 or lst[0] == lst[1]:
            continue
        i, j = lst
        si, sj = alive[i], alive[j]
        if si.nodes[-1] != n:
            si = si.flipped()
        if sj.nodes[0] != n:
            sj = sj.flipped()
        if si.attr != sj.attr:
            continue
        m = Seg(si.nodes + sj.nodes[1:], si.attr, si.info + sj.info, si.bridges + sj.bridges)
        k = nxt
        nxt += 1
        del alive[i], alive[j]
        alive[k] = m
        at[n] = []
        for end in (m.nodes[0], m.nodes[-1]):
            at[end] = [k if x in (i, j) else x for x in at[end]]
        merged += 1

    # clip to the margin box; runs of inside points become edges, cut points become portals
    nodes: list[Node] = []
    node_of: dict = {}

    def node_for(osm_id, xy, portal=False):
        if osm_id is not None and not portal:
            if osm_id not in node_of:
                node_of[osm_id] = len(nodes)
                nodes.append(Node(xy[0], xy[1], osm_id))
            return node_of[osm_id]
        nodes.append(Node(xy[0], xy[1], None, portal=True))
        return len(nodes) - 1

    edges: list[Edge] = []
    cut = 0
    for s in alive.values():
        pts = [osm.xz(n) for n in s.nodes]
        inside = [clip.contains(Point(p)) for p in pts]
        if all(inside):
            a = node_for(s.nodes[0], pts[0])
            b = node_for(s.nodes[-1], pts[-1])
            edges.append(Edge(a, b, pts, s.attr, list(s.nodes), list(s.info), list(s.bridges)))
            continue
        k = 0
        while k < len(pts):
            if not inside[k]:
                k += 1
                continue
            j = k
            while j + 1 < len(pts) and inside[j + 1]:
                j += 1
            rp = pts[k:j + 1]
            ro = list(s.nodes[k:j + 1])
            ri = list(s.info[k:j])
            rb = list(s.bridges[k:j])
            start_portal = end_portal = False
            if k > 0:
                q = LineString([pts[k - 1], pts[k]]).intersection(clip.exterior)
                q = q if q.geom_type == "Point" else (q.geoms[0] if hasattr(q, "geoms") and len(q.geoms) else None)
                if q is not None:
                    rp = [(q.x, q.y)] + rp
                    ro = [s.nodes[k - 1]] + ro
                    ri = [s.info[k - 1]] + ri
                    rb = [s.bridges[k - 1]] + rb
                    start_portal = True
            if j < len(pts) - 1:
                q = LineString([pts[j], pts[j + 1]]).intersection(clip.exterior)
                q = q if q.geom_type == "Point" else (q.geoms[0] if hasattr(q, "geoms") and len(q.geoms) else None)
                if q is not None:
                    rp = rp + [(q.x, q.y)]
                    ro = ro + [s.nodes[j + 1]]
                    ri = ri + [s.info[j]]
                    rb = rb + [s.bridges[j]]
                    end_portal = True
            if len(rp) >= 2 and LineString(rp).length > 1.0:
                a = node_for(ro[0], rp[0], portal=start_portal)
                b = node_for(ro[-1], rp[-1], portal=end_portal)
                edges.append(Edge(a, b, rp, s.attr, ro, ri, rb))
                cut += 1
            k = j + 1

    # drop small fragments (a few metres of road joined to nothing else)
    parent = list(range(len(nodes)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for e in edges:
        parent[find(e.a)] = find(e.b)
    comp_len = defaultdict(float)
    for e in edges:
        comp_len[find(e.a)] += e.line.length
    keep = [e for e in edges if comp_len[find(e.a)] >= 150.0]
    dropped_edges = len(edges) - len(keep)
    used = sorted({e.a for e in keep} | {e.b for e in keep})
    remap = {o: i for i, o in enumerate(used)}
    nodes = [nodes[o] for o in used]
    for e in keep:
        e.a, e.b = remap[e.a], remap[e.b]
    edges = keep
    g = RoadGraph(nodes, edges, {}, {}, [], {"merged": merged, "clippedEdges": cut, "droppedFragmentEdges": dropped_edges},
                  forced=set(forced))
    if kerbs:
        from .kerbs import apply

        g.report["kerbs"] = apply(g, kerbs, ways)
    _attach_control(g, osm, ways)
    _crossings(g, osm)
    return g


def _edge_index(g: RoadGraph):
    """OSM node id -> [(edge, point index)] over all edges."""
    idx = defaultdict(list)
    for ei, e in enumerate(g.edges):
        for k, n in enumerate(e.osm):
            if n is not None:
                idx[n].append((ei, k))
    return idx


def arc_at(points, k) -> float:
    s = 0.0
    for i in range(k):
        s += math.dist(points[i], points[i + 1])
    return s


def _attach_control(g: RoadGraph, osm, ways):
    inc = g.incident()
    deg = {n: len(v) for n, v in inc.items()}
    junctions = [i for i in range(len(g.nodes)) if deg.get(i, 0) >= 3]
    from scipy.spatial import cKDTree

    jxy = np.array([(g.nodes[i].x, g.nodes[i].z) for i in junctions]) if junctions else np.zeros((0, 2))
    jtree = cKDTree(jxy) if len(jxy) else None
    on_edge = _edge_index(g)
    node_of = {n.osm: i for i, n in enumerate(g.nodes) if n.osm is not None and not n.portal}
    highway_nodes = set()
    for _, (nds, t) in osm.ways.items():
        if t.get("highway"):
            highway_nodes.update(nds)
    rep = {"signalNodes": 0, "signalsUnattached": 0, "stopNodes": 0, "stopsUnattached": 0, "yieldNodes": 0}

    def set_control(i, c):
        if CONTROL_RANK[c] > CONTROL_RANK[g.nodes[i].control]:
            g.nodes[i].control = c

    def nearest_junction(xy, r):
        if jtree is None:
            return None
        d, k = jtree.query(xy)
        return junctions[int(k)] if d <= r else None

    # signals: on the junction node itself, else the nearest junction within 15 m (25 m for signalised
    # crossings); a midblock signal far from any junction was made its own graph node in build_graph
    for nid, (lon, lat, t) in osm.nodes.items():
        if not t or not _signal_like(t):
            continue
        i = node_of.get(nid)
        if i is not None and (deg.get(i, 0) >= 3 or nid in g.forced):
            target = i
        else:
            target = nearest_junction(osm.xz(nid), 15.0 if t.get("highway") == "traffic_signals" else 25.0)
            if target is None and i is not None and deg.get(i, 0) == 2:
                target = i
        if target is None:
            if nid in on_edge and t.get("highway") == "traffic_signals":
                rep["signalsUnattached"] += 1
            continue
        set_control(target, "signal")
        g.signal_osm.setdefault(target, []).append(nid)

    # stop and give-way signs, per approach (node, edge)
    xs = [n.x for n in g.nodes]
    zs = [n.z for n in g.nodes]
    extent = (min(xs), max(xs), min(zs), max(zs)) if xs else (0, 0, 0, 0)
    for nid, (lon, lat, t) in osm.nodes.items():
        if not t or t.get("highway") not in ("stop", "give_way"):
            continue
        x, z = osm.xz(nid)
        if not (extent[0] <= x <= extent[1] and extent[2] <= z <= extent[3]):
            continue  # beyond the road graph
        kind = "stop" if t["highway"] == "stop" else "yield"
        direction = t.get("direction")
        approaches = []
        if nid in node_of and deg.get(node_of[nid], 0) >= 2:
            i = node_of[nid]
            ins = [e for e in inc[i] if g.toward(e, i) > 0]
            if t.get("stop") == "minor":
                top = max(RANK[g.edges[e].attr.kind] for e in inc[i])
                ins = [e for e in ins if RANK[g.edges[e].attr.kind] < top] or ins
            approaches = [(i, e) for e in ins]
        elif nid in on_edge:
            for ei, k in on_edge[nid]:
                e = g.edges[ei]
                L = e.line.length
                s = arc_at(e.points, k)
                o = e.info[min(k, len(e.info) - 1)][0]
                if direction in ("forward", "backward"):
                    along = (o == 1) == (direction == "forward")  # travel a -> b
                    j, d = (e.b, L - s) if along else (e.a, s)
                    if d <= 40.0 and g.toward(ei, j) > 0:
                        approaches.append((j, ei))
                else:
                    j, d = (e.a, s) if s <= L - s else (e.b, L - s)
                    if d <= 25.0 and g.toward(ei, j) > 0:
                        approaches.append((j, ei))
        elif nid not in highway_nodes:
            # a standalone sign node beside the road: the nearest junction within 15 m
            j = nearest_junction(osm.xz(nid), 15.0)
            if j is not None:
                p = Point(osm.xz(nid))
                best = min(inc[j], key=lambda e: g.edges[e].line.distance(p))
                if g.toward(best, j) > 0:
                    approaches.append((j, best))
        if not approaches:
            rep["stopsUnattached"] += 1
            continue
        for j, ei in approaches:
            if g.nodes[j].control == "signal":
                continue
            prev = g.approaches.get((j, ei))
            if prev != "stop":
                g.approaches[(j, ei)] = kind
            set_control(j, kind)
    for i, n in enumerate(g.nodes):
        if n.control == "signal":
            # a signal overrides signs at the same junction
            for e in inc[i]:
                g.approaches.pop((i, e), None)
    allway = 0
    for i, n in enumerate(g.nodes):
        if n.control == "stop":
            ins = [e for e in inc[i] if g.toward(e, i) > 0]
            if ins and all(g.approaches.get((i, e)) == "stop" for e in ins):
                allway += 1
    rep["signalNodes"] = sum(n.control == "signal" for n in g.nodes)
    rep["stopNodes"] = sum(n.control == "stop" for n in g.nodes)
    rep["allWayStops"] = allway
    rep["yieldNodes"] = sum(n.control == "yield" for n in g.nodes)
    g.report.update(rep)


def _crossings(g: RoadGraph, osm):
    """Crossings from OSM crossing nodes on road edges (geometric ones from footways come from walk.py)."""
    inc = g.incident()
    on_edge = _edge_index(g)
    node_of = {n.osm: i for i, n in enumerate(g.nodes) if n.osm is not None and not n.portal}
    skipped = 0
    for nid, (lon, lat, t) in osm.nodes.items():
        if not t or t.get("highway") != "crossing" or t.get("crossing") == "no":
            continue
        hits = [(ei, k) for ei, k in on_edge.get(nid, []) if 0 < k < len(g.edges[ei].points) - 1]
        if not hits and nid in node_of and len(inc[node_of[nid]]) == 2:
            i = node_of[nid]
            ei = inc[i][0]
            e = g.edges[ei]
            hits = [(ei, 0 if e.a == i else len(e.points) - 1)]
        if not hits:
            if nid in node_of:
                skipped += 1
            continue
        ei, k = hits[0]
        e = g.edges[ei]
        x, z = osm.xz(nid)
        add_crossing(g, ei, x, z, signal=t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes",
                     osm_id=nid, inc=inc, paint=paint_of(t))
    g.report["crossingsAtJunctionNodesSkipped"] = skipped


PAINT = ("", "none", "lines", "bars", "ladder")


def paint_of(tags: dict | None) -> str:
    """What is painted at a crossing: "" where it is marked and nobody says how. Where OpenStreetMap has no crossing at
    all there is none: in the aerial of 2022 those 180 places are no brighter than the asphalt beside them, like the ones
    tagged unmarked, while marked ones are."""
    if not tags or tags.get("crossing") in ("unmarked", "no") or tags.get("crossing:markings") == "no":
        return "none"
    m = tags.get("crossing:markings", "")
    return "ladder" if m.startswith("ladder") else "bars" if "zebra" in m else "lines" if m.startswith("lines") else ""


def add_crossing(g: RoadGraph, ei: int, x: float, z: float, *, signal: bool = False, width: float = 3.0, osm_id=None,
                 inc=None, generated=False, paint="none") -> int:
    e = g.edges[ei]
    ln = e.line
    s = ln.project(Point(x, z))
    L = ln.length
    t = s / L if L > 0 else 0.0
    if not signal:
        # a crossing within 30 m of a signalised end of its road is part of that junction's signal
        for end, d in ((e.a, s), (e.b, L - s)):
            if g.nodes[end].control == "signal" and d <= 30.0:
                signal = True
    g.crossings.append({"x": float(x), "z": float(z), "edge": ei, "t": float(t), "signal": bool(signal),
                        "width": float(width), "osm": osm_id, "generated": generated,
                        "paint": "" if signal and osm_id is None and paint == "none" else paint})
    return len(g.crossings) - 1


def strongly_connected_share(g: RoadGraph) -> float:
    """Share of edge length in the largest strongly connected part of the directed lane graph."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    rows, cols = [], []
    for e in g.edges:
        if e.attr.fwd:
            rows.append(e.a)
            cols.append(e.b)
        if e.attr.bwd:
            rows.append(e.b)
            cols.append(e.a)
    n = len(g.nodes)
    m = coo_matrix((np.ones(len(rows)), (rows, cols)), shape=(n, n))
    _, lab = connected_components(m, directed=True, connection="strong")
    lens = defaultdict(float)
    for e in g.edges:
        if lab[e.a] == lab[e.b]:
            lens[lab[e.a]] += e.line.length
    total = sum(e.line.length for e in g.edges) or 1.0
    return max(lens.values(), default=0.0) / total
