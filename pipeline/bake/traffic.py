"""World.traffic and World.details from OSM: road graph, crossings, bus lines, walking graph, doors, detail.

Output is shaped like the TypeScript contract (src/data/types.ts) and packed by world.write_world.
"""

import numpy as np
from shapely.geometry import LineString
from shapely.ops import unary_union

from . import changes
from . import details as D
from . import roads, transit, walk
from .lamps import curated

CONTROL = ("none", "signal", "stop", "yield")
KIND = ("major", "road", "service")


def blocks(tags: dict, overhead: list[bool]) -> bool:
    """Whether a building stands in the way of people on foot. `overhead`: for each of its zones, whether it hangs over the
    ground (a roof on posts, storeys over a passage); bridges and buildings of such zones alone stop nobody."""
    return tags.get("building") not in ("bridge", "roof", "canopy") and not (overhead and all(overhead))


def newer_obstacles(news, buildings) -> tuple[list, list]:
    """What pipeline/changes.json adds to the things people can't walk through: fenced building sites and walls on the
    ground. Buildings that only pass overhead (covered bridges) stop nobody."""
    closed = [c.site.poly for c in news if c.site is not None and c.site.fence]
    closed += [p.poly for c in news for p in c.parts if p.lo <= 0.05 and not p.open]
    over = [c.footprint for c in news if c.parts and c.on_ground.is_empty]

    def overhead(poly) -> bool:
        return any(poly.intersection(o).area > 0.5 * poly.area for o in over if o.intersects(poly))

    return [{**b, "blocks": b.get("blocks", True) and not overhead(b["poly"])} for b in buildings], closed


def bake_traffic(osm, bounds, buildings, height, *, campus=None, routes_raw=None, closed=(), graph=None, streets=None, log=print) -> tuple[dict, dict, dict]:
    """buildings: [{"index", "poly", "name", "blocks"}]; height(x, z) -> ground y for arrays.
    closed: more outlines nobody can walk through. graph: the road graph, if made already. streets: streetside.py's medians
    and side aisles. Returns (traffic, details, report)."""
    rep = {}
    g = graph or roads.build_graph(osm, bounds)
    log(f"  roads: {len(g.nodes)} nodes, {len(g.edges)} edges")
    buildings, sites = newer_obstacles(changes.load(osm.frame), buildings)
    w = walk.build_walk(osm, bounds, g, buildings, height, campus=campus, closed=[*sites, *closed])
    log(f"  walking: {w['report']['nodes']} nodes, {w['report']['edges']} edges, main component "
        f"{w['report']['mainComponentShare'] * 100:.1f}%")
    stops, routes, brep = transit.bus_routes(osm, g, routes_raw if routes_raw is not None else transit.fetch_routes())
    log(f"  bus: {len(routes)} route pieces ({', '.join(brep['kept'])}), {len(stops)} stops")

    nxz = np.array([(n.x, n.z) for n in g.nodes]).reshape(-1, 2)
    ny = np.asarray(height(nxz[:, 0], nxz[:, 1]), np.float64) if len(nxz) else np.zeros(0)
    nodes = [{"x": n.x, "z": n.z, "y": float(y), "control": n.control} for n, y in zip(g.nodes, ny)]
    edges = []
    for e in g.edges:
        a = e.attr
        edges.append({"a": e.a, "b": e.b, "points": [list(p) for p in e.points], "lanesAB": a.fwd, "lanesBA": a.bwd,
                      "speed": a.speed, "kind": a.kind, "width": a.width, "name": a.name,
                      "parkingAB": a.park_r, "parkingBA": a.park_l})
    crossings = [{k: c[k] for k in ("x", "z", "edge", "t", "signal", "width", "paint")} for c in g.crossings]
    ped = {"nodes": w["nodes"], "edges": w["edges"], "kind": w["kind"]}
    doors = [{k: d[k] for k in ("x", "z", "building", "yaw", "main")} for d in w["entrances"]]
    traffic = {"nodes": nodes, "edges": edges, "crossings": crossings, "busStops": stops, "busRoutes": routes,
               "ped": ped, "entrances": doors,
               # per-approach signs from OSM (which approaches of a 'stop' junction actually stop); not in the
               # TypeScript contract yet, so world.json carries it undecoded
               "approaches": sorted([n, e, c] for (n, e), c in g.approaches.items())}

    xy = w["xy"]
    ekeys = w["edges"].reshape(-1, 2)
    walk_lines = [LineString([xy[a], xy[b]]) for a, b in ekeys]
    footprints = [b["poly"] for b in buildings]
    det, drep = D.build_details(osm, bounds, g, footprints, walk_lines, stops, unary_union(sites), curated())
    if streets is not None:
        xz = lambda pts: [[round(float(x), 2), round(float(z), 2)] for x, z in pts]  # noqa: E731
        det["medians"] = [{"ring": xz(m["poly"].simplify(0.08).exterior.coords[:-1]), **{k: m[k] for k in ("kind", "chain", "isle") if m[k]}} for m in streets["medians"]]
        det["wires"] = list(streets["wires"])
        det["arms"] = streets["arms"]
        det["aisles"] = [{"line": xz(a["line"].coords), "way": xz(a["way"].coords), "side": a["side"], "gap": round(a["gap"], 2), "kerb": xz(a["kerb"].coords),
                          "bays": [[round(x, 2), round(z, 2), round(w, 4)] for x, z, w in a["bays"]]} for a in streets["aisles"]]

    oneway = sum(1 for e in g.edges if (e.attr.fwd == 0) != (e.attr.bwd == 0))
    # every crossing should have a walking node on it (people find their crossing by position)
    from scipy.spatial import cKDTree

    tree = cKDTree(xy) if len(xy) else None
    with_node = sum(1 for c in crossings if tree is not None and tree.query((c["x"], c["z"]))[0] < 0.2)
    rep.update({
        "roadNodes": len(nodes), "roadEdges": len(edges), "oneWayEdges": oneway,
        "roadKm": round(sum(e.line.length for e in g.edges) / 1000, 2),
        "portals": sum(n.portal for n in g.nodes),
        "control": {c: sum(n["control"] == c for n in nodes) for c in CONTROL},
        "stopApproaches": sum(v == "stop" for v in g.approaches.values()),
        "yieldApproaches": sum(v == "yield" for v in g.approaches.values()),
        "stronglyConnectedShare": round(roads.strongly_connected_share(g), 4),
        "crossings": len(crossings), "signalCrossings": sum(c["signal"] for c in crossings),
        "crossingsWithWalkNode": with_node,
        "busRoutes": len(routes), "busStops": len(stops), "bus": brep,
        "graph": g.report, "walk": w["report"], "details": drep,
    })
    return traffic, det, rep
