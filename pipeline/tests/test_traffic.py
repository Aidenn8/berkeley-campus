"""Road graph, walking graph, bus lines, doors and street detail (World.traffic / World.details)."""
import json
import math

import numpy as np
import pytest
from shapely.geometry import LineString, Point, Polygon, box

from bake import config, roads, transit, walk
from bake.geo import Frame
from bake.osm import OSM

F = Frame(565273.88, 4191879.51)
BOX = (-300.0, 300.0, -300.0, 300.0)


def mk_osm(nodes: dict, ways: list) -> OSM:
    """nodes: {id: (x, z) or (x, z, tags)}; ways: [(id, [node ids], tags)] in world metres."""
    els = []
    for nid, v in nodes.items():
        lon, lat = F.xz_to_lonlat(v[0], v[1])
        els.append({"type": "node", "id": nid, "lon": float(lon), "lat": float(lat), "tags": v[2] if len(v) > 2 else {}})
    for wid, nds, tags in ways:
        els.append({"type": "way", "id": wid, "nodes": nds, "tags": tags})
    o = OSM({"elements": els})
    o.set_frame(F)
    return o


def node_at(g, osm_id):
    return next(i for i, n in enumerate(g.nodes) if n.osm == osm_id)


def edge_between(g, a, b):
    return [i for i, e in enumerate(g.edges) if {e.a, e.b} == {a, b}]


def travel(g, ei):
    """(from, to) graph nodes of a one-way edge."""
    e = g.edges[ei]
    assert (e.attr.fwd == 0) != (e.attr.bwd == 0)
    return (e.a, e.b) if e.attr.fwd else (e.b, e.a)


RES = {"highway": "residential"}


# ------------------------------------------------------------------ road graph

def test_junction_split_and_degree2_merge():
    nodes = {1: (-200, 0), 2: (-100, 0), 3: (0, 0), 4: (100, 0), 5: (150, 0), 6: (250, 0), 7: (0, -150), 8: (0, 150)}
    ways = [
        (10, [1, 2, 3, 4], {**RES, "name": "A Street"}),
        (11, [4, 5], {**RES, "name": "A Street"}),  # same street continues: merged through node 4
        (12, [5, 6], {**RES, "name": "A Street", "lanes": "4"}),  # lanes change: node 5 stays
        (13, [7, 3, 8], {**RES, "name": "B Street"}),  # crosses A at node 3 (interior of both ways)
    ]
    g = roads.build_graph(mk_osm(nodes, ways), BOX)
    assert sorted(n.osm for n in g.nodes) == [1, 3, 5, 6, 7, 8]
    assert len(g.edges) == 5
    e35 = g.edges[edge_between(g, node_at(g, 3), node_at(g, 5))[0]]
    assert len(e35.points) == 3 and e35.line.length == pytest.approx(150, abs=0.5)
    assert len(edge_between(g, node_at(g, 1), node_at(g, 3))) == 1
    assert len(edge_between(g, node_at(g, 7), node_at(g, 3))) == 1
    assert len(edge_between(g, node_at(g, 3), node_at(g, 8))) == 1
    inc = g.incident()
    assert len(inc[node_at(g, 3)]) == 4


def test_parking_aisles_and_private_driveways_are_skipped():
    nodes = {1: (-200, 0), 2: (0, 0), 3: (200, 0), 4: (0, 60), 5: (0, -60)}
    ways = [(1, [1, 2, 3], RES), (2, [2, 4], {"highway": "service", "service": "parking_aisle"}),
            (3, [2, 5], {"highway": "service", "access": "private"})]
    g = roads.build_graph(mk_osm(nodes, ways), BOX)
    assert len(g.edges) == 1 and len(g.nodes) == 2


def test_one_way_lanes_and_direction():
    nodes = {1: (-250, 0), 2: (-50, 0), 3: (150, 0),
             11: (-250, 100), 12: (250, 100), 21: (-250, -100), 22: (250, -100), 31: (-250, 200), 32: (250, 200)}
    ways = [
        (1, [1, 2], {**RES, "name": "Durant", "oneway": "yes", "lanes": "3"}),
        (2, [3, 2], {**RES, "name": "Durant", "oneway": "-1", "lanes": "3"}),  # drawn backwards, flows 2 -> 3
        (3, [11, 12], {**RES, "name": "Two Way", "lanes": "3"}),
        (4, [21, 22], {**RES, "name": "Split", "lanes:forward": "2", "lanes:backward": "1"}),
        (5, [31, 32], {**RES, "name": "Plain"}),
    ]
    g = roads.build_graph(mk_osm(nodes, ways), BOX)
    # ways 1 and 2 flow the same way, so they merge into one edge running 1 -> 3
    e = edge_between(g, node_at(g, 1), node_at(g, 3))
    assert len(e) == 1
    assert travel(g, e[0]) == (node_at(g, 1), node_at(g, 3))
    ed = g.edges[e[0]]
    assert max(ed.attr.fwd, ed.attr.bwd) == 3
    two = g.edges[edge_between(g, node_at(g, 11), node_at(g, 12))[0]]
    assert (two.attr.fwd, two.attr.bwd) == (1, 1)  # the odd third lane is a centre turn lane
    sp = g.edges[edge_between(g, node_at(g, 21), node_at(g, 22))[0]]
    fwd = sp.attr.fwd if g.nodes[sp.a].osm == 21 else sp.attr.bwd
    bwd = sp.attr.bwd if g.nodes[sp.a].osm == 21 else sp.attr.fwd
    assert (fwd, bwd) == (2, 1)
    plain = g.edges[edge_between(g, node_at(g, 31), node_at(g, 32))[0]]
    assert (plain.attr.fwd, plain.attr.bwd) == (1, 1)
    assert plain.attr.speed == pytest.approx(25 * 0.44704, abs=0.01)
    assert plain.attr.park_r and plain.attr.park_l
    assert plain.attr.width == pytest.approx(2 * 3.2 + 2 * 2.2)


def test_speed_parking_and_width_from_tags():
    a = roads.way_attr({"highway": "secondary", "maxspeed": "15 mph", "lanes": "2", "parking:lane:right": "parallel",
                        "parking:lane:left": "no_stopping"})
    assert a.speed == pytest.approx(15 * 0.44704, abs=0.01) and a.mph == 15
    assert (a.park_r, a.park_l) == (True, False)
    assert a.width == pytest.approx(2 * 3.2 + 2.2)
    b = roads.way_attr({"highway": "secondary", "width": "12"})
    assert b.width == 12 and (b.park_r, b.park_l) == (False, False)  # arterials park only where tagged
    c = roads.way_attr({"highway": "residential", "sidewalk": "no"})
    assert (c.park_r, c.park_l) == (False, False)  # no sidewalk, no kerb to park at


def _cross_net(extra_nodes, main_nodes, main_tags=None):
    nodes = {1: (-200, 0), 2: (0, 0), 4: (20, 0), 5: (200, 0), 6: (0, -100), 7: (0, 100), 8: (20, -100), 9: (20, 100)}
    nodes.update(extra_nodes)
    ways = [(20, main_nodes, {**RES, "name": "Main", **(main_tags or {})}),
            (21, [6, 2, 7], {**RES, "name": "First"}), (22, [8, 4, 9], {**RES, "name": "Second"})]
    return roads.build_graph(mk_osm(nodes, ways), BOX)


def test_stop_attaches_to_the_junction_its_direction_faces():
    # the stop sign is 6 m from junction 4 but faces westbound traffic, which reaches junction 2 after 14 m
    g = _cross_net({3: (14, 0, {"highway": "stop", "direction": "backward"})}, [1, 2, 3, 4, 5])
    j2, j4 = node_at(g, 2), node_at(g, 4)
    assert g.nodes[j2].control == "stop"
    assert g.nodes[j4].control == "none"
    (between,) = edge_between(g, j2, j4)
    assert g.approaches == {(j2, between): "stop"}
    # same place, facing eastbound traffic: junction 4
    g = _cross_net({3: (14, 0, {"highway": "stop", "direction": "forward"})}, [1, 2, 3, 4, 5])
    assert g.nodes[node_at(g, 4)].control == "stop" and g.nodes[node_at(g, 2)].control == "none"
    # a give-way without direction goes to the nearest junction
    g = _cross_net({3: (17, 0, {"highway": "give_way"})}, [1, 2, 3, 4, 5])
    assert g.nodes[node_at(g, 4)].control == "yield"


def test_signal_near_a_junction_controls_it_and_a_midblock_signal_gets_its_own_node():
    g = _cross_net({10: (-8, 0, {"highway": "traffic_signals"}), 11: (-120, 0, {"highway": "traffic_signals"}),
                    3: (14, 0, {"highway": "stop", "direction": "backward"})}, [1, 11, 10, 2, 3, 4, 5])
    j2 = node_at(g, 2)
    assert g.nodes[j2].control == "signal"  # 8 m away: the junction's own light; it also beats the stop sign
    assert all(n.osm != 10 for n in g.nodes)  # not split out
    mid = node_at(g, 11)  # 120 m from any junction: a midblock light on its own node
    assert g.nodes[mid].control == "signal" and len(g.incident()[mid]) == 2
    assert not any(j == j2 for j, _ in g.approaches)


def test_clip_keeps_edges_that_cross_the_box_and_ends_them_at_portals():
    nodes = {1: (-200, 0), 2: (0, 0), 3: (700, 0), 4: (0, -200), 5: (0, 200)}
    g = roads.build_graph(mk_osm(nodes, [(1, [1, 2, 3], {**RES, "name": "Long"}), (2, [4, 2, 5], RES)]), BOX, margin=60)
    portal = [n for n in g.nodes if n.portal]
    assert len(portal) == 1 and portal[0].x == pytest.approx(360, abs=0.01)
    assert all(n.osm != 3 for n in g.nodes)


# ------------------------------------------------------------------ bus lines

def test_bus_route_is_an_ordered_continuous_traversal_with_stops_in_order():
    nodes = {1: (-200, 0), 2: (0, 0), 3: (0, 200), 4: (200, 200), 5: (-200, 200), 6: (200, 0),
             90: (-100, 7, {"highway": "bus_stop", "name": "First Stop"}), 91: (100, 207, {"highway": "bus_stop"}),
             92: (6, 100, {"highway": "bus_stop", "name": "Middle"})}
    ways = [(1, [1, 2], {**RES, "name": "A"}), (2, [3, 2], {**RES, "name": "B"}), (3, [3, 4], {**RES, "name": "C"}),
            (4, [5, 3], {**RES, "name": "D"}), (5, [2, 6], {**RES, "name": "E"})]
    osm = mk_osm(nodes, ways)
    g = roads.build_graph(osm, BOX)
    members = [{"type": "node", "ref": 90, "role": "platform"}, {"type": "node", "ref": 92, "role": "platform"},
               {"type": "node", "ref": 91, "role": "platform"},
               {"type": "way", "ref": 1, "role": ""}, {"type": "way", "ref": 2, "role": ""}, {"type": "way", "ref": 3, "role": ""}]
    raw = {"elements": [{"type": "relation", "id": 1, "members": members,
                         "tags": {"type": "route", "route": "bus", "ref": "51B", "network": "AC Transit"}},
                        {"type": "relation", "id": 2, "members": members,
                         "tags": {"type": "route", "route": "bus", "ref": "2000", "network": "Flixbus"}}]}
    stops, routes, rep = transit.bus_routes(osm, g, raw)
    assert [r["ref"] for r in routes] == ["51B"]  # intercity coaches are not local lines
    r = routes[0]
    assert len(r["edges"]) == 3
    path = [(g.edges[e].b, g.edges[e].a) if rev else (g.edges[e].a, g.edges[e].b) for e, rev in zip(r["edges"], r["reversed"])]
    assert [g.nodes[p[0]].osm for p in path] == [1, 2, 3]
    for (a0, b0), (a1, b1) in zip(path, path[1:]):
        assert b0 == a1
    assert [stops[s].get("name") for s in r["stops"]] == ["First Stop", "Middle", None]
    # each stop sits on the kerb to the right of the bus
    first = stops[r["stops"][0]]
    assert first["z"] > 0  # travelling east (+x): right is +z (south)


# ------------------------------------------------------------------ walking graph

def _flat(x, z):
    return np.full(np.shape(x), 50.0)


def test_sidewalks_on_both_sides_and_never_through_buildings():
    nodes = {1: (-200, 0), 2: (200, 0)}
    osm = mk_osm(nodes, [(1, [1, 2], {**RES, "name": "C Street"})])
    g = roads.build_graph(osm, BOX)
    house = Polygon([(-20, 4), (20, 4), (20, 30), (-20, 30)])  # built right up to where the south sidewalk goes
    out = walk.build_walk(osm, BOX, g, [{"index": 0, "poly": house, "name": None, "blocks": True}], _flat)
    xy = out["xy"]
    e = out["edges"].reshape(-1, 2)
    side = e[out["kind"] == walk.SIDEWALK]
    # along the road (the dead ends at both ends are joined round the end of the road)
    side = np.array([(a, b) for a, b in side if abs(xy[a][0] - xy[b][0]) > abs(xy[a][1] - xy[b][1])])
    assert len(side)
    hw = g.edges[0].hw
    zs = [(xy[a][1] + xy[b][1]) / 2 for a, b in side]
    south = sum(math.dist(xy[a], xy[b]) for (a, b), z in zip(side, zs) if z > 0)
    north = sum(math.dist(xy[a], xy[b]) for (a, b), z in zip(side, zs) if z < 0)
    assert north > 350 and south > 300
    assert all(abs(abs(z) - (hw + walk.SIDEWALK_GAP)) < 1.2 for z in zs)
    inner = house.buffer(-0.5)
    for a, b in e:
        assert not LineString([xy[a], xy[b]]).intersects(inner)
    # heights come from the ground model
    assert np.allclose(out["nodes"].reshape(-1, 3)[:, 1], 50.0)


def test_footway_over_a_road_becomes_a_crossing_joined_to_both_sidewalks():
    nodes = {1: (-200, 0), 2: (0, 0), 3: (200, 0), 10: (5, -40), 11: (5, 40)}
    osm = mk_osm(nodes, [(1, [1, 2, 3], {**RES, "name": "D Street"}), (2, [10, 11], {"highway": "footway"})])
    g = roads.build_graph(osm, BOX)
    out = walk.build_walk(osm, BOX, g, [], _flat)
    assert len(g.crossings) == 1
    c = g.crossings[0]
    assert c["x"] == pytest.approx(5, abs=0.01) and c["z"] == pytest.approx(0, abs=0.01)
    graph = out["graph"]
    comps = graph.components()
    assert len(comps) == 1  # footway, both sidewalks and the crossing are one network
    xy = out["xy"]
    e = out["edges"].reshape(-1, 2)
    cross = e[out["kind"] == walk.CROSSING]
    assert any(math.dist(xy[a], (5, 0)) < 0.05 or math.dist(xy[b], (5, 0)) < 0.05 for a, b in cross)
    assert c["paint"] == "none"  # a footway that crosses, and no crossing on the map


def test_what_is_painted_at_a_crossing_comes_from_the_map():
    assert roads.paint_of(None) == roads.paint_of({"crossing": "unmarked"}) == roads.paint_of({"crossing": "marked", "crossing:markings": "no"}) == "none"
    assert roads.paint_of({"crossing": "marked"}) == roads.paint_of({"crossing": "marked", "crossing:markings": "yes"}) == ""
    assert [roads.paint_of({"crossing:markings": m}) for m in ("zebra", "lines", "ladder", "ladder:skewed", "zebra:double")] == ["bars", "lines", "ladder", "ladder", "bars"]
    assert {roads.paint_of({"crossing:markings": m}) for m in ("zebra", "surface", "lines")} <= set(roads.PAINT)
    nodes = {1: (-200, 0), 2: (0, 0, {"highway": "crossing", "crossing": "marked", "crossing:markings": "zebra"}), 3: (200, 0)}
    g = roads.build_graph(mk_osm(nodes, [(1, [1, 2, 3], {**RES, "name": "D Street"})]), BOX)
    assert [c["paint"] for c in g.crossings] == ["bars"]


# ------------------------------------------------------------------ real data

@pytest.fixture(scope="session")
def real(osm, frame, survey):
    path = config.OUT / "world.json"
    if not path.exists():
        pytest.skip("no build output yet")
    from bake.features import campus_area
    from bake.grids import core_bounds
    from bake import changes
    from bake.traffic import bake_traffic, blocks, newer_obstacles

    w = json.loads(path.read_text())
    grid, dtm = survey["grid"], survey["dtm"]

    def height(x, z):
        y = grid.sample(dtm, x, z)
        return np.where(np.isfinite(y), y, 80.0)

    blds = []
    for b in w["buildings"]:
        # buildings OSM does not have carry their name in pipeline/changes.json as id
        n = int(b["id"][1:]) if b["id"][1:].isdigit() else 0
        tags = (osm.ways if b["id"][0] == "w" else osm.rels).get(n, ([], {}))[1]
        # flags and foot of each zone, as world.zone_json writes them
        blds.append({"index": b["index"], "poly": Polygon(b["footprint"]), "name": b.get("name"),
                     "blocks": blocks(tags, [bool(z[3] & 2) or z[4] is not None for z in b.get("zones", [])])})
    bounds = core_bounds(frame)
    tr, det, rep = bake_traffic(osm, bounds, blds, height, campus=campus_area(osm), log=lambda m: None)
    # (the bake itself lets people under the covered bridges of changes.json)
    return {"traffic": tr, "details": det, "report": rep, "buildings": newer_obstacles(changes.load(frame), blds)[0], "bounds": bounds}


def _length_by_direction(tr, name):
    """Summed length of one-way edges of a street by travel direction (dx, dz sign of start -> end)."""
    out = {"east": 0.0, "west": 0.0, "north": 0.0, "south": 0.0}
    for e in tr["edges"]:
        if e["name"] != name or (e["lanesAB"] > 0) == (e["lanesBA"] > 0):
            continue
        p = e["points"] if e["lanesAB"] else e["points"][::-1]
        dx, dz = p[-1][0] - p[0][0], p[-1][1] - p[0][1]
        L = LineString(p).length
        if abs(dx) > abs(dz):
            out["east" if dx > 0 else "west"] += L
        else:
            out["south" if dz > 0 else "north"] += L
    return out


@pytest.mark.parametrize("name,way", [
    ("Bancroft Way", "west"), ("Durant Avenue", "east"), ("Haste Street", "west"), ("Dwight Way", "east"),
    ("Dana Street", "south"), ("Ellsworth Street", "north"),
])
def test_real_one_way_streets_follow_osm(real, name, way):
    d = _length_by_direction(real["traffic"], name)
    assert d[way] > 300, d
    assert d[way] > 5 * (sum(d.values()) - d[way]), d


def test_real_channing_way_is_two_way(real):
    assert sum(_length_by_direction(real["traffic"], "Channing Way").values()) < 30


def test_real_road_graph_counts_and_control(real):
    tr, rep = real["traffic"], real["report"]
    assert 400 <= len(tr["nodes"]) <= 1200 and 500 <= len(tr["edges"]) <= 1500
    assert rep["control"]["signal"] >= 50 and rep["control"]["stop"] >= 80
    assert rep["stronglyConnectedShare"] > 0.9
    for e in tr["edges"]:
        a, b = tr["nodes"][e["a"]], tr["nodes"][e["b"]]
        assert math.dist(e["points"][0], (a["x"], a["z"])) < 0.01 and math.dist(e["points"][-1], (b["x"], b["z"])) < 0.01


def test_hours_count_departures():
    from bake.timetable import hours

    h = hours((6.75, 10.75, 20), (19.75, 25.75, 30))
    assert h[6:11] == [1, 3, 3, 3, 3] and h[19:] == [1, 2, 2, 2, 2] and h[:3] == [2, 2, 0] and sum(h) == 13 + 13


def test_real_bus_lines_run_as_often_as_the_timetable_says(real):
    """Buses an hour per line and direction, as AC Transit and Bear Transit publish them."""
    lines = {}
    for r in real["traffic"]["busRoutes"]:
        assert len(r["trips"]) == 24, r["ref"]
        lines.setdefault(r["ref"], []).append(r["trips"])
    assert [t[13] for t in lines["51B"]] == [5, 5] and [t[13] for t in lines["18"]] == [4, 4] and [t[13] for t in lines["7"]] == [1, 1]
    assert all(t[13] == 0 for ref in ("800", "851", "N", "S", "C", "FS") for t in lines[ref])  # nights and peaks only
    assert all(t[3] == 0 for ref in ("51B", "18", "P", "H") for t in lines[ref]) and all(t[3] > 0 for t in lines["800"])
    # the two ways of a line differ: no direction has taken both tables
    assert sorted(t[6] for t in lines["52"]) == [3, 4] and sorted(t[23] for t in lines["F"]) == [2, 2]


def test_real_bus_routes_are_continuous_and_stops_ordered(real):
    tr = real["traffic"]
    refs = {r["ref"] for r in tr["busRoutes"]}
    assert {"51B", "52", "6", "36", "F", "79"} - refs <= {"79"}  # the 79 no longer runs past campus
    for r in tr["busRoutes"]:
        ends = []
        for ei, rev in zip(r["edges"], r["reversed"]):
            e = tr["edges"][ei]
            ends.append((e["b"], e["a"]) if rev else (e["a"], e["b"]))
            assert (e["lanesBA"] if rev else e["lanesAB"]) > 0  # never against a one-way
        for (a0, b0), (a1, b1) in zip(ends, ends[1:]):
            assert b0 == a1, r["ref"]
        # a stop belongs to the next traversal of its edge that has it on the right-hand kerb
        pos = []
        k = 0
        for si in r["stops"]:
            s = tr["busStops"][si]
            ln = LineString(tr["edges"][s["edge"]]["points"])
            c = ln.interpolate(s["t"], normalized=True)
            q = ln.interpolate(min(1.0, s["t"] + 0.01), normalized=True)
            p0 = ln.interpolate(max(0.0, s["t"] - 0.01), normalized=True)
            dx, dz = q.x - p0.x, q.y - p0.y
            right_ab = (s["x"] - c.x) * -dz + (s["z"] - c.y) * dx > 0
            k = next(i for i in range(k, len(r["edges"])) if r["edges"][i] == s["edge"] and right_ab != r["reversed"][i])
            L = ln.length
            pos.append(sum(LineString(tr["edges"][ei]["points"]).length for ei in r["edges"][:k])
                       + (1 - s["t"] if r["reversed"][k] else s["t"]) * L)
        assert pos == sorted(pos), r["ref"]


def test_real_walking_graph_is_connected(real):
    ped = real["traffic"]["ped"]
    n = len(ped["nodes"]) // 3
    e = ped["edges"].reshape(-1, 2)
    parent = list(range(n))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in e:
        parent[find(int(a))] = find(int(b))
    roots = np.array([find(i) for i in range(n)])
    main = np.bincount(roots).max()
    assert main / n >= 0.95
    assert n > 5000 and len(e) > n


def test_real_walking_edges_stay_out_of_buildings(real):
    import shapely

    ped = real["traffic"]["ped"]
    xyz = ped["nodes"].reshape(-1, 3)
    lines = [LineString([xyz[a][[0, 2]], xyz[b][[0, 2]]]) for a, b in ped["edges"].reshape(-1, 2)]
    polys = [b["poly"].buffer(-0.5) for b in real["buildings"] if b["blocks"]]
    tree = shapely.STRtree([p for p in polys if not p.is_empty])
    hits = tree.query(lines, predicate="intersects")
    assert len(hits[0]) == 0


def test_walkers_go_round_building_sites_and_under_bridges():
    from types import SimpleNamespace as NS

    from bake.traffic import newer_obstacles

    link, hall, works = box(0, 0, 4, 20), box(10, 0, 20, 20), box(30, 0, 60, 30)
    news = [NS(site=None, parts=[NS(poly=link, lo=4.0, open=False)], footprint=link, on_ground=Polygon()),
            NS(site=None, parts=[NS(poly=hall, lo=0.0, open=False)], footprint=hall, on_ground=hall),
            NS(site=NS(poly=works, fence="screened"), parts=[], footprint=Polygon(), on_ground=Polygon())]
    blds, closed = newer_obstacles(news, [{"index": i, "poly": p, "name": None, "blocks": True} for i, p in enumerate((link, hall))])
    assert [b["blocks"] for b in blds] == [False, True]
    assert closed == [works, hall]


def test_real_streets_have_a_walking_line_along_both_kerbs(real, frame):
    """Residential blocks have a sidewalk (generated or mapped) along each kerb, or, where OSM says there is
    none, a walking line along the edge of the road. Not beside a building site: its fence takes the sidewalk. And not on the
    median, the side of a divided street's other carriageway."""
    from bake import changes

    sites = [c.site.poly for c in changes.load(frame) if c.site is not None and c.site.fence]
    tr = real["traffic"]
    xyz = tr["ped"]["nodes"].reshape(-1, 3)
    import shapely

    along = np.isin(tr["ped"]["kind"], [walk.FOOTWAY, walk.PATH, walk.CYCLEWAY, walk.SIDEWALK])
    side = tr["ped"]["edges"].reshape(-1, 2)[along]
    tree = shapely.STRtree([LineString([xyz[a][[0, 2]], xyz[b][[0, 2]]]) for a, b in side])
    minx, maxx, minz, maxz = real["bounds"]
    both = checked = 0
    oneway = [(o["name"], LineString(o["points"] if o["lanesAB"] else o["points"][::-1])) for o in tr["edges"] if (o["lanesAB"] == 0) != (o["lanesBA"] == 0)]

    def median(e, c, n, along):
        """Whether the other carriageway of this street, which runs the other way, lies on the side n of the point c."""
        if e["name"] is None or (e["lanesAB"] == 0) == (e["lanesBA"] == 0):
            return False
        flow = np.array(along) * (1 if e["lanesAB"] else -1)
        for name, ln in oneway:
            s = ln.project(c)
            q, u = ln.interpolate(s), ln.interpolate(min(s + 2, ln.length))
            v = ln.interpolate(max(s - 2, 0))
            if name == e["name"] and 3 < q.distance(c) < 26 and (q.x - c.x) * n[0] + (q.y - c.y) * n[1] > 0.8 * q.distance(c) \
                    and (u.x - v.x) * flow[0] + (u.y - v.y) * flow[1] < 0:
                return True
        return False

    for e in tr["edges"]:
        if e["kind"] != "road" or LineString(e["points"]).length < 80:
            continue
        ln = LineString(e["points"])
        c = ln.interpolate(0.5, normalized=True)
        if not (minx + 20 < c.x < maxx - 20 and minz + 20 < c.y < maxz - 20):
            continue
        a, b = ln.interpolate(0.45, normalized=True), ln.interpolate(0.55, normalized=True)
        dx, dz = b.x - a.x, b.y - a.y
        n = math.hypot(dx, dz)
        nx, nz = -dz / n, dx / n
        found = []
        for s in (1, -1):
            p = (c.x + s * nx * (e["width"] / 2 + 2), c.y + s * nz * (e["width"] / 2 + 2))
            found.append(len(tree.query(Point(p).buffer(6.0), predicate="intersects")) > 0
                         or any(q.distance(Point(p)) < 4.0 for q in sites) or median(e, c, (s * nx, s * nz), (dx / n, dz / n)))
        checked += 1
        both += all(found)
    assert checked > 100 and both / checked > 0.9


def test_real_crossings_sit_on_walking_nodes(real):
    rep = real["report"]
    assert rep["crossings"] > 400
    assert rep["crossingsWithWalkNode"] / rep["crossings"] > 0.85


def test_real_entrances_lie_on_footprints_and_face_out(real):
    tr = real["traffic"]
    by = {b["index"]: b["poly"] for b in real["buildings"]}
    assert len(tr["entrances"]) > 200
    assert sum(d["main"] for d in tr["entrances"]) > 100
    for d in tr["entrances"]:
        poly = by[d["building"]]
        p = Point(d["x"], d["z"])
        assert poly.exterior.distance(p) < 0.6
        fx, fz = -math.sin(d["yaw"]), -math.cos(d["yaw"])
        assert not poly.contains(Point(d["x"] + fx * 1.0, d["z"] + fz * 1.0))
    assert real["report"]["walk"]["entrancesJoined"] / len(tr["entrances"]) > 0.85


def test_real_details(real):
    det = real["details"]
    minx, maxx, minz, maxz = real["bounds"]
    assert len(det["hedges"]) >= 10 and len(det["beds"]) >= 10 and len(det["trashCans"]) >= 50
    assert len(det["artwork"]) >= 10
    names = {a.get("name") for a in det["artwork"]}
    assert "The Last Dryad" not in names and "The Big C" not in names
    kinds = {s["kind"] for s in det["signs"]}
    assert {"stop", "street-name", "one-way", "no-entry", "info"} <= kinds
    for s in det["signs"]:
        assert minx <= s["x"] <= maxx and minz <= s["z"] <= maxz
    tel = [s for s in det["signs"] if s["kind"] == "street-name" and "Telegraph Avenue" in s.get("text", "")]
    assert any("Bancroft Way" in s["text"] for s in tel)
