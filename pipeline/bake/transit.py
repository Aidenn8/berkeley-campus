"""Bus lines (OSM route=bus relations) as ordered traversals of the road graph, with their stops.

The relations are fetched once from Overpass (the main box query doesn't include route relations) and
cached in pipeline/cache/osm/bus_routes.json. Only local lines are kept (AC Transit and the campus Bear
Transit shuttles), by route number only.
"""
import heapq
import json
import math
from collections import defaultdict

from shapely.geometry import LineString, Point

from . import config, timetable
from .fetch import cached
from .roads import RoadGraph

NETWORKS = {"AC Transit", "Bear Transit"}
MIN_PIECE = 200.0  # m of route inside the box worth driving


def fetch_routes() -> dict:
    m = config.OSM_MARGIN
    s, w, n, e = config.SOUTH - m, config.WEST - m, config.NORTH + m, config.EAST + m
    q = f"[out:json][timeout:180][bbox:{s},{w},{n},{e}];relation[type=route][route=bus];out body;"
    path = cached(config.OVERPASS_URL, "osm/bus_routes.json", data={"data": q})
    return json.loads(path.read_text())


def _node_sequence(osm, way_ids):
    """Ordered OSM node ids along consecutive member ways; a gap (missing or unconnected way) splits it."""
    pieces, cur = [], None
    ways = [w if w in osm.ways else None for w in way_ids]

    def nodes_of(w):
        return list(osm.ways[w][0])

    for i, w in enumerate(ways):
        if w is None:
            if cur:
                pieces.append(cur)
            cur = None
            continue
        nds = nodes_of(w)
        nxt = nodes_of(ways[i + 1]) if i + 1 < len(ways) and ways[i + 1] is not None else None
        if cur is not None:
            last = cur[-1]
            if nds[0] == nds[-1] and last in nds:
                # closed way (loop / roundabout): ride it forward from where we join to where the next way leaves
                k = nds.index(last)
                ring = nds[k:-1] + nds[:k] + [last]
                exit_k = len(ring) - 1
                if nxt:
                    for j in range(1, len(ring)):
                        if ring[j] in (nxt[0], nxt[-1]):
                            exit_k = j
                            break
                cur += ring[1:exit_k + 1]
                continue
            if nds[0] == last:
                cur += nds[1:]
                continue
            if nds[-1] == last:
                cur += nds[::-1][1:]
                continue
            pieces.append(cur)
            cur = None
        # start a new piece, oriented toward the next way
        if nxt and nds[0] in (nxt[0], nxt[-1]) and nds[-1] not in (nxt[0], nxt[-1]):
            nds = nds[::-1]
        cur = nds
    if cur:
        pieces.append(cur)
    return pieces


def _pair_map(g: RoadGraph):
    pm = {}
    for ei, e in enumerate(g.edges):
        ids = [n for n in e.osm if n is not None]  # (kerbs.apply adds points of its own between the map's)
        for u, v in zip(ids, ids[1:]):
            pm[(u, v)] = (ei, False)
            pm[(v, u)] = (ei, True)
    return pm


def _ends(g, ei, rev):
    e = g.edges[ei]
    return (e.b, e.a) if rev else (e.a, e.b)


def _shortest(g: RoadGraph, src, dst, limit):
    """Directed shortest path src -> dst (lanes permitting) as [(edge, reversed)], or None beyond `limit` m."""
    out = defaultdict(list)
    for ei, e in enumerate(g.edges):
        L = e.line.length
        if e.attr.fwd:
            out[e.a].append((e.b, ei, False, L))
        if e.attr.bwd:
            out[e.b].append((e.a, ei, True, L))
    dist = {src: 0.0}
    prev = {}
    pq = [(0.0, src)]
    while pq:
        d, u = heapq.heappop(pq)
        if u == dst:
            break
        if d > dist.get(u, math.inf) or d > limit:
            continue
        for v, ei, rev, L in out[u]:
            nd = d + L
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                prev[v] = (u, ei, rev)
                heapq.heappush(pq, (nd, v))
    if dst not in prev or dist[dst] > limit:
        return None
    path, u = [], dst
    while u != src:
        p, ei, rev = prev[u]
        path.append((ei, rev))
        u = p
    return path[::-1], dist[dst]


def _length(g, seq):
    return sum(g.edges[ei].line.length for ei, _ in seq)


def bus_routes(osm, g: RoadGraph, raw: dict) -> tuple[list, list, dict]:
    """Returns (busStops, busRoutes, report) in the contract's shape (stops/routes index the graph)."""
    pm = _pair_map(g)
    stops: list = []
    stop_at: dict = {}
    routes: list = []
    rep = {"relations": 0, "kept": [], "dropped": [], "repairs": 0, "pieces": 0, "againstOneWay": 0, "duplicateVariants": 0}
    seen: dict = {}
    for rel in raw.get("elements", []):
        t = rel.get("tags", {})
        if t.get("network") not in NETWORKS or not t.get("ref"):
            continue
        rep["relations"] += 1
        ref = t["ref"]
        members = rel.get("members", [])
        way_ids = [m["ref"] for m in members if m["type"] == "way" and not m.get("role", "").startswith("platform")]
        stop_nodes = [m["ref"] for m in members if m["type"] == "node"
                      and (m.get("role", "").startswith("stop") or m.get("role", "").startswith("platform"))]
        # node sequence -> edge traversal pieces
        pieces = []
        for seq in _node_sequence(osm, way_ids):
            cur = []
            for u, v in zip(seq, seq[1:]):
                hit = pm.get((u, v))
                if hit is None:
                    if cur:
                        pieces.append(cur)
                    cur = []
                    continue
                if cur and cur[-1] == hit:
                    continue
                if cur and _ends(g, *cur[-1])[1] != _ends(g, *hit)[0]:
                    pieces.append(cur)
                    cur = []
                cur.append(hit)
            if cur:
                pieces.append(cur)
        # repair short gaps along the graph
        merged = []
        for p in pieces:
            if merged:
                a = _ends(g, *merged[-1][-1])[1]
                b = _ends(g, *p[0])[0]
                if a == b:
                    merged[-1] += p
                    continue
                na, nb = g.nodes[a], g.nodes[b]
                straight = math.hypot(na.x - nb.x, na.z - nb.z)
                if straight < 400:
                    sp = _shortest(g, a, b, min(800.0, 2 * straight + 150))
                    if sp is not None:
                        merged[-1] += sp[0] + p
                        rep["repairs"] += 1
                        continue
            merged.append(list(p))
        kept = [p for p in merged if _length(g, p) >= MIN_PIECE]
        if not kept:
            rep["dropped"].append(ref)
            continue
        for p in kept:
            sig = (ref, tuple(p))
            if sig in seen:
                rep["duplicateVariants"] += 1
                seen[sig]["relations"].add(rel.get("id"))
                seen[sig]["names"].add(t.get("name", ""))
                continue
            rep["againstOneWay"] += sum(1 for ei, rev in p if (g.edges[ei].attr.bwd if rev else g.edges[ei].attr.fwd) == 0)
            route = {"ref": ref, "edges": [ei for ei, _ in p], "reversed": [bool(r) for _, r in p], "stops": []}
            route["stops"] = _route_stops(osm, g, p, stop_nodes, stops, stop_at)
            route.update(relations={rel.get("id")}, names={t.get("name", "")},
                         line=LineString([c for ei, rev in p for c in (g.edges[ei].line.coords[::-1] if rev else g.edges[ei].line.coords)]))
            seen[sig] = route
            routes.append(route)
            rep["pieces"] += 1
        rep["kept"].append(ref)
    rep["kept"] = sorted(set(rep["kept"]), key=lambda r: (len(r), r))
    rep["dropped"] = sorted(set(rep["dropped"]) - set(rep["kept"]))
    rep["stops"] = len(stops)
    timetable.assign(routes, timetable.load(), osm.frame)
    rep["tripsAt13"] = {f"{r['ref']} {k}": r["trips"][13] for k, r in enumerate(routes) if "trips" in r}
    return stops, routes, rep


def _route_stops(osm, g, piece, stop_nodes, stops, stop_at):
    """Snaps the relation's stop / platform nodes onto the traversal, in driving order."""
    cum = [0.0]
    for ei, _ in piece:
        cum.append(cum[-1] + g.edges[ei].line.length)
    found = []  # (route position, seq index, t, name, node)
    last = 0.0
    for nid in stop_nodes:
        if nid not in osm.nodes or nid not in osm._nodexz:
            continue
        p = Point(osm.xz(nid))
        tags = osm.nodes[nid][2]
        best = None
        for j, (ei, rev) in enumerate(piece):
            if cum[j + 1] < last - 1.0 or cum[j] > last + 1500:
                continue
            ln = g.edges[ei].line
            d = ln.distance(p)
            if d > 30.0:
                continue
            s = ln.project(p)
            pos = cum[j] + (ln.length - s if rev else s)
            if pos < last - 1.0:
                continue
            if best is None or d < best[0] - 0.5:
                best = (d, pos, j, s / ln.length if ln.length else 0.0)
        if best is None:
            continue
        d, pos, j, t = best
        name = tags.get("name")
        if found and pos - found[-1][0] < 25.0:
            # a stop_position and its platform: one stop
            if name and not found[-1][3]:
                found[-1] = found[-1][:3] + (name,)
            continue
        found.append((pos, j, t, name))
        last = pos
    out = []
    for pos, j, t, name in found:
        ei, rev = piece[j]
        e = g.edges[ei]
        L = e.line.length
        key = (ei, rev, round(t * L / 5.0))
        if key in stop_at:
            out.append(stop_at[key])
            continue
        c = e.line.interpolate(t * L)
        a = e.line.interpolate(max(0.0, t * L - 0.5))
        b = e.line.interpolate(min(L, t * L + 0.5))
        dx, dz = b.x - a.x, b.y - a.y
        n = math.hypot(dx, dz) or 1.0
        rx, rz = -dz / n, dx / n  # right of a -> b
        if rev:
            rx, rz = -rx, -rz
        off = e.hw + 0.4
        st = {"x": c.x + rx * off, "z": c.y + rz * off, "edge": ei, "t": t}
        if name:
            st["name"] = name
        stop_at[key] = len(stops)
        out.append(len(stops))
        stops.append(st)
    return out
