"""Measured kerbs, medians, side aisles, sidewalks and overhead wires (kerbs.json, streets.json)."""
import math

import numpy as np
import pytest
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, box

from bake import kerbs, roads, streetside, surfaces, transit, trees, walk, wires
from bake.grids import Grid
from bake.osm import OSM
from tests.test_traffic import BOX, edge_between, mk_osm, node_at

MAJOR = {"highway": "secondary", "name": "Long Avenue"}
CROSS = {1: (-150, 0), 2: (0, 0), 3: (150, 0), 4: (0, -150), 5: (0, 150)}


def cross():
    osm = mk_osm(CROSS, [(1, [1, 2, 3], {"highway": "tertiary", "name": "A Street"}), (2, [4, 2, 5], {"highway": "residential", "name": "B Street"})])
    return osm, roads.build_graph(osm, BOX)


def street_points(left=4.0, right=6.0, kerb=0.15, seed=1):
    """Lidar returns of a street along x: crowned asphalt between two kerbs, brighter concrete behind them."""
    r = np.random.default_rng(seed)
    n = 40000
    x, z = r.uniform(-75, 75, n), r.uniform(-11, 11, n)
    inside = (z > -left) & (z < right)
    y = 50 + 0.02 * x - 0.02 * np.abs(z) + np.where(inside, 0, kerb) + r.normal(0, 0.01, n)
    return np.c_[x, z, y, np.where(inside, 9000, 16000) + r.normal(0, 800, n)].astype(np.float32)


def test_kerbs_are_found_where_the_ground_steps_up():
    p = street_points()
    o, h, br = kerbs.profile(LineString([(-75, 0), (75, 0)]), p, cKDTree(p[:, :2]), 6)
    right, left = kerbs.curve(o, h, br, 2.0, 9.0), kerbs.curve(-o[::-1], h[::-1], br[::-1], 2.0, 9.0)
    assert kerbs.C[right.argmax()] == pytest.approx(6.0, abs=0.25)
    assert kerbs.C[left.argmax()] == pytest.approx(4.0, abs=0.25)


def test_a_bright_strip_without_a_step_is_no_kerb():
    p = street_points(kerb=0.0)
    q = street_points()
    line = LineString([(-75, 0), (75, 0)])
    flat = kerbs.curve(*kerbs.profile(line, p, cKDTree(p[:, :2]), 6), 2.0, 9.0).max()
    real = kerbs.curve(*kerbs.profile(line, q, cKDTree(q[:, :2]), 6), 2.0, 9.0).max()
    assert flat < 0.6 * real


def test_centre_lines_run_midway_between_the_kerbs():
    osm, g = cross()
    west = g.edges[edge_between(g, node_at(g, 1), node_at(g, 2))[0]]
    s = 1 if west.points[0][0] < west.points[-1][0] else -1  # right of a -> b is south when it runs east
    k = {kerbs.key(west): {"left": 5.0, "right": 7.0} if s == 1 else {"left": 7.0, "right": 5.0}}
    stats = kerbs.apply(g, k, osm.ways)
    assert stats["kerbsMeasured"] == 1 and west.attr.width == 12.0
    assert west.line.interpolate(0.5, normalized=True).y == pytest.approx(1.0, abs=0.05)
    for n in g.nodes:
        assert n.osm != 2 or math.hypot(n.x, n.z) < 2.01
    for e in g.edges:  # every edge still ends at its nodes
        assert math.dist(e.points[0], (g.nodes[e.a].x, g.nodes[e.a].z)) < 1e-6 and math.dist(e.points[-1], (g.nodes[e.b].x, g.nodes[e.b].z)) < 1e-6


def test_roadbed_covers_the_lanes_and_rounds_the_corners():
    _, g = cross()
    bed = shapely.union_all(kerbs.roadbed(g))
    assert bed.covers(Point(0, 0)) and bed.covers(Point(-100, 0))
    hw = [g.edges[edge_between(g, node_at(g, 2), node_at(g, n))[0]].hw for n in (3, 5)]
    corner = Point(hw[1], hw[0])
    assert bed.distance(Point(corner.x + 0.5, corner.y + 0.5)) == 0  # filled up to the rounded kerb
    assert bed.distance(Point(corner.x + 8, corner.y + 8)) > 2


def test_junctions_have_the_corners_the_game_draws():
    _, g = cross()
    (j,) = [q for q in kerbs.junctions(g) if q.covers(Point(0, 0))]
    legs = shapely.union_all([e.line.buffer(e.hw, cap_style="flat") for e in g.edges])
    hw = [g.edges[edge_between(g, node_at(g, 2), node_at(g, n))[0]].hw for n in (3, 5)]
    at = [Point(hw[1] + t, hw[0] + t) for t in (0.5, 1.05, 1.4)]
    assert j.covers(at[0]) and j.covers(at[1]) and not j.covers(at[2])  # 4.5 m back: 1.12 m at the diagonal
    assert not legs.covers(at[0])


def test_lamps_leave_the_roadway_or_are_none():
    bed = [box(0, 0, 100, 8), box(0, 9.2, 100, 17)]  # two carriageways with 1.2 m between them
    (a, b, c), stats = kerbs.off_road([(10.0, 1.0, 0.5), (20.0, 7.0), (30.0, 4.0), (40.0, -2.0)], bed)
    assert a == (10.0, -0.4, 0.5)  # back to the kerb, still looking the same way
    assert b == (20.0, 8.4) and c == (40.0, -2.0)
    assert stats == {"back": 2, "gone": 1}
    (d,), _ = kerbs.off_road([(50.0, 6.0)], bed)  # farther off, but the strip with the double masts is there
    assert 8 < d[1] < 9.2
    assert kerbs.off_road([(50.0, 2.0)], bed)[0] == []


def test_on_a_hillside_the_road_ends_where_the_level_strip_does():
    _, g = cross()
    r = np.random.default_rng(5)
    x, z = r.uniform(-74, 74, 90000), r.uniform(-13, 13, 90000)
    up, down = np.clip(-z - 4.5, 0, None), np.clip(z - 6, 0, None)
    pts = np.c_[x, z, 80 + 0.04 * x + up * 0.9 - down * 0.7 + r.normal(0, 0.01, len(x)), np.full(len(x), 9000)].astype(np.float32)
    e = g.edges[edge_between(g, node_at(g, 1), node_at(g, 2))[0]]
    north, south = kerbs.banks(g, pts)[kerbs.key(e)][:: 1 if e.points[0][0] < e.points[-1][0] else -1]
    assert north == pytest.approx(4.8, abs=0.5) and south == pytest.approx(6.3, abs=0.5)


def test_kerbs_by_hand_come_first():
    d, k = streetside.load(), kerbs.load()
    for e in d["kerbs"]:
        for n in e["edges"]:
            assert (k[n]["left"], k[n]["right"]) == (e["left"], e["right"]) and 2 < e["left"] < 8 and 2 < e["right"] < 8


def test_the_maps_sidewalks_keep_out_of_a_street_wider_than_mapped():
    osm, g = cross()
    e = g.edges[edge_between(g, node_at(g, 1), node_at(g, 2))[0]]
    kerbs.apply(g, {kerbs.key(e): {"left": 7.0, "right": 7.0}}, osm.ways)
    at = {"kerb": (-80.0, 6.2), "line": (-80.0, 7.0), "walk": (-80.0, 9.0), "middle": (-80.0, 0.5)}
    moved = kerbs.off_bed(at, g)
    assert set(moved) <= {"kerb", "line"} and moved["kerb"] == pytest.approx((-80.0, 7.7), abs=0.05)


def test_nobody_walks_along_a_median():
    nodes = {1: (-7, -200), 2: (-7, 200), 3: (7, 200), 4: (7, -200)}
    tags = {"highway": "tertiary", "name": "Broad Street", "oneway": "yes", "lanes": "2", "sidewalk": "no"}
    osm = mk_osm(nodes, [(1, [1, 2], tags), (2, [3, 4], tags)])
    g = roads.build_graph(osm, BOX)
    w = walk.build_walk(osm, BOX, g, [], lambda x, z: np.zeros(np.shape(x)))
    x = np.asarray(w["nodes"], float).reshape(-1, 3)[:, 0]
    assert len(x) and (np.abs(x) > 5).all() and x.min() < -7 < 7 < x.max()  # on the two outer sides only


def test_a_bus_line_stays_whole_on_a_street_moved_to_its_kerbs():
    osm, g = cross()
    line = {"type": "relation", "id": 1, "members": [{"type": "way", "ref": 1, "role": ""}], "tags": {"type": "route", "route": "bus", "ref": "6", "network": "AC Transit"}}
    before = transit.bus_routes(osm, g, {"elements": [line]})[1]
    e = g.edges[edge_between(g, node_at(g, 1), node_at(g, 2))[0]]
    n = len(e.points)
    kerbs.apply(g, {kerbs.key(e): {"left": 5.0, "right": 7.0}}, osm.ways)
    assert len(e.points) > n  # a bend on the way from the junction's place to the street's own
    after = transit.bus_routes(osm, g, {"elements": [line]})[1]
    assert len(after) == 1 and after[0]["edges"] == before[0]["edges"] and len(after[0]["edges"]) == 2


def test_side_aisles_have_bays_towards_the_sidewalk():
    nodes = {1: (0, -200), 2: (0, 200), 3: (3, -30), 4: (9, -24), 5: (9, 24), 6: (3, 30)}
    osm = mk_osm(nodes, [(1, [1, 2], {"highway": "secondary", "name": "Long Avenue", "oneway": "yes", "lanes": "2"}),
                         (2, [3, 4, 5, 6], {"highway": "service", "service": "parking_aisle", "name": "Long Avenue", "oneway": "yes"})])
    g = roads.build_graph(osm, BOX)
    (a,) = streetside.aisles(osm, g)
    assert a["side"] == -1 and 8 <= len(a["bays"]) <= 14  # driving south, the bays are on the left
    bed = shapely.union_all(kerbs.roadbed(g))
    for x, z, yaw in a["bays"]:
        assert x > 11 and abs(z) < 26
        car = LineString([(x + math.sin(yaw) * 2.3, z + math.cos(yaw) * 2.3), (x - math.sin(yaw) * 2.3, z - math.cos(yaw) * 2.3)])
        assert car.coords[1][0] > car.coords[0][0]  # nose to the sidewalk
        assert not car.intersects(bed) and not car.intersects(a["line"].buffer(0.8)) and not car.intersects(a["kerb"])
    assert all(q.distance(bed) < 0.1 and not q.intersects(a["line"]) for q in a["island"])
    for q in a["corners"]:  # pavement before and after the bays, clear of the way in and out
        assert q.centroid.x > 3 and abs(q.centroid.y) > 20 and not q.intersects(a["way"]) and not q.buffer(-0.01).intersects(bed)
    assert sum(q.area for q in a["corners"]) > 60


def test_sidewalk_where_the_photo_shows_dark_ground_in_front_of_a_wall():
    grid = Grid(0.0, 0.0, 1.0, 60, 40)
    bed, house, none = (np.zeros(grid.shape, bool) for _ in range(3))
    bed[:, 10:20] = True
    house[:, 32:50] = True
    walk = streetside.pavement(grid, house, bed, none, none, none)
    row = walk[20]
    assert row[20:24].all() and row[29:32].all()  # along the kerb, and in front of the wall
    assert not row[26] and not row[10:20].any() and not row[32:].any()  # a front yard stays what it is
    assert not row[50:56].any()  # nor behind the house
    assert not streetside.pavement(grid, house, bed, ~none, none, none).any()
    assert streetside.pavement(grid, house, bed, none, none, ~none)[20, 20:32].all()  # the corner beside a side aisle's mouth


def test_islands_are_the_gaps_in_the_roadway():
    road = [box(0, 0, 100, 8), box(0, 11, 100, 19), box(0, 0, 8, 19), box(92, 0, 100, 19), box(0, 19, 100, 25), box(40, 25.4, 60, 30), box(40, 25, 41, 30), box(59, 25, 60, 30)]
    isles, slivers = kerbs.islands(None, road)
    assert len(isles) == 1 and isles[0].area == pytest.approx(84 * 3, rel=0.02)
    assert box(7.99, 7.99, 92.01, 11.01).contains(isles[0])
    assert any(q.bounds[1] >= 24.99 for q in slivers)  # 0.4 m between two roadways is no island
    assert sum(q.area for q in isles + slivers) == pytest.approx(84 * 3 + 18 * 0.4, rel=0.01)


def test_streets_json_and_its_sources(tmp_path):
    d = streetside.load()
    assert {e["kind"] for e in d["medians"]} <= {"lawn", "planting", "mulch", "brick"}
    assert all(4 < math.dist(e["line"][:2], e["line"][2:]) < 11 for e in d["arms"])
    at = {i: q for w in d["nodes"] for i, q in w["at"].items()}
    i, q = next(iter(at.items()))
    assert mk_osm({int(i): (0, 0), 7: (3, 4)}, []).xz(int(i)) == tuple(q)  # moved to where the lidar shows it
    p = tmp_path / "streets.json"
    p.write_text('{"sources": {}, "medians": [{"street": "X", "kind": "lawn", "src": "nowhere"}], "underground": [], "arms": [], "kerbs": [], "nodes": []}')
    with pytest.raises(ValueError, match="nowhere"):
        streetside.load(p)


def test_no_brick_on_the_bare_hills():
    grid = Grid(0.0, 0.0, 1.0, 90, 60)
    bm, camp = np.zeros(grid.shape, bool), np.zeros(grid.shape, bool)
    bm[20:40, 10:20] = True
    dtm = np.full(grid.shape, 60.0)
    dtm[:, 45:] += np.arange(45) * 0.3  # a slope
    ok = surfaces.brick_ground(OSM({"elements": []}), [], bm, dtm, camp, grid)
    assert ok[30, 25] and not ok[30, 40] and not ok[30, 70]
    bm[20:40, 70:75] = True
    assert not surfaces.brick_ground(OSM({"elements": []}), [], bm, dtm, camp, grid)[30, 66]  # beside a house, but steep
    assert not surfaces.brick_ground(OSM({"elements": []}), [], bm, dtm + 200, camp, grid).any()


def test_earth_with_the_colour_of_brick_is_no_paving():
    grid = Grid(0.0, 0.0, 0.5, 80, 60)
    L = np.full((7, 60, 80), -9.0, np.float32)
    L[2], L[4] = -1.0, -3.0  # brick first, dry grass second
    may, camp = np.zeros(grid.shape, bool), np.zeros(grid.shape, bool)
    may[:, :30] = True  # in front of a building
    camp[:, 60:] = True
    none, ways = np.zeros(grid.shape, bool), {"grid": grid, "list": []}
    seen = np.ones(grid.shape, np.float32)
    assert (surfaces.paved_field(L, seen, none, ways)[0] > 0).all()
    low = L.copy()
    surfaces.bare_earth(low, may, camp, np.full(grid.shape, 90.0), none)
    F = surfaces.paved_field(low, seen, none, ways)[0]
    assert (F[:, :25] > 0).all() and (F[:, 35:55] < 0).all() and (F[:, 65:] > 0).all()
    surfaces.bare_earth(L, may, camp, np.full(grid.shape, 300.0), none)  # the university's land in the hills
    F = surfaces.paved_field(L, seen, none, ways)[0]
    assert (F[:, :25] > 0).all() and (F[:, 35:] < 0).all()


def test_a_hillside_with_nothing_on_the_map_is_not_paved():
    grid = Grid(0.0, 0.0, 0.5, 160, 60)
    L = np.full((7, 60, 160), -9.0, np.float32)
    L[1], L[4] = -1.0, -3.0  # concrete first, dry grass second
    none = np.zeros(grid.shape, bool)
    slope = 300 + np.arange(160) * 0.5 * 0.3 * np.ones((60, 1))
    house = none.copy()
    house[:, :10] = True
    wild = surfaces.hillside(slope, house, [box(55, -10, 90, 40)], grid)
    assert not wild[30, 40] and wild[30, 60] and not wild[30, 130]
    assert not surfaces.hillside(slope - 200, house, [], grid).any() and not surfaces.hillside(np.full(grid.shape, 300.0), house, [], grid).any()
    wall = 300 + 3.0 * (np.arange(160) > 60) * np.ones((60, 1))
    assert not surfaces.hillside(wall, none, [], grid).any()
    surfaces.bare_earth(L, none, none, slope, wild)
    F = surfaces.paved_field(L, np.ones(grid.shape, np.float32), none, {"grid": grid, "list": []})[0]
    assert (F[:, :44] > 0).all() and (F[:, 56:104] < 0).all() and (F[:, 116:] > 0).all()


def test_trunks_keep_out_of_the_measured_roadway():
    f = Grid(0.0, 0.0, 0.5, 80, 80)
    street = {"kind": "road", "line": LineString([(0, 20), (40, 20)]), "width": 6.0}
    free = trees.trunk_space(f, [], [street], [], [])
    real = trees.trunk_space(f, [], [street], [], [], roadway=[box(0, 15, 40, 25)])
    at = lambda m, z: bool(m[int(z / 0.5), 40])  # noqa: E731
    assert not at(free, 15.5) and at(real, 15.5)  # the mapped street is too narrow
    assert not at(real, 14.0) and at(real, 15.0)


def test_wires_are_an_unbroken_line_of_lone_high_cells():
    _, g = cross()
    i = edge_between(g, node_at(g, 1), node_at(g, 2))[0]
    e = g.edges[i]
    x = np.arange(-150, 150, 0.5)
    line = np.c_[x, np.full(len(x), e.hw + 0.5)]  # along the south kerb of A Street
    r = np.random.default_rng(3)
    crowns = np.c_[r.uniform(-150, 150, 60), r.uniform(-12, -3, 60)]
    pts = np.r_[line, crowns]
    left, right = wires.line_share(e, pts, cKDTree(pts))
    south = right if e.points[0][0] < e.points[-1][0] else left
    assert south > 0.95 and min(left, right) < wires.LIKELY
