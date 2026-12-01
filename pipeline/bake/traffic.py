"""World.traffic and World.details from OSM: road graph, crossings, bus lines, walking graph, doors, detail.

Output is shaped like the TypeScript contract (src/data/types.ts) and packed by world.write_world.
"""

import numpy as np
from shapely.geometry import LineString

from . import details as D
from . import roads, transit, walk

CONTROL = ("none", "signal", "stop", "yield")
KIND = ("major", "road", "service")


def bake_traffic(osm, bounds, buildings, height, *, campus=None, routes_raw=None, log=print) -> tuple[dict, dict, dict]:
    """buildings: [{"index", "poly", "name", "blocks"}]; height(x, z) -> ground y for arrays.
    Returns (traffic, details, report)."""
    rep = {}
    g = roads.build_graph(osm, bounds)
    log(f"  roads: {len(g.nodes)} nodes, {len(g.edges)} edges")
    w = walk.build_walk(osm, bounds, g, buildings, height, campus=campus)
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
    crossings = [{k: c[k] for k in ("x", "z", "edge", "t", "signal", "width")} for c in g.crossings]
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
    det, drep = D.build_details(osm, bounds, g, footprints, walk_lines, stops)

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
