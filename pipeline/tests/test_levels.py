"""Raised decks, steps and fills (bake/levels.py): on a made-up site, and the real ones of levels.json on the bake."""
import gzip
import json
import os
from pathlib import Path

import numpy as np
import pytest
import shapely
from shapely.geometry import Point, Polygon, box

from bake import config
from bake import levels as V
from bake.grids import Grid

DATA = Path(os.environ.get("BAKE_OUT", config.REPO / "public/data"))
G = Grid(0.5, 0.5, 1.0, 60, 50)


def site(**more):
    """Ground at 10 m, rising east of x = 45 to 14 m; a deck at 14 m over x 20-45, z 10-40 that the ground model misses."""
    X, Z = np.meshgrid(*G.centers())
    dtm = np.where(X > 45, 14.0, 10.0).astype(np.float32)
    fine = G.sub(2)
    fx, fz = np.meshgrid(*fine.centers())
    deck = (fx > 20) & (fx < 45) & (fz > 10) & (fz < 40)
    dsm = np.where(deck, 14.0, np.where(fx > 45, 14.0, 10.0)).astype(np.float32)
    dsm[(fx > 28) & (fx < 34) & (fz > 20) & (fz < 26)] = 19.0  # a tree on it
    d = {"floors": [], "bridges": [], "ramps": [], "fills": [], "decks": [{"place": "d", "y": [13.5, 14.5], "ring": [[20, 10], [45, 10], [45, 40], [20, 40]]}], **more}
    for k in ("floors", "decks", "bridges", "fills"):
        for e in d[k]:
            e["poly"] = Polygon(e["ring"])
    return dtm, dsm, d


def test_a_deck_is_stood_on_but_is_not_in_the_terrain():
    dtm, dsm, d = site()
    v = V.Levels(dtm, dsm, G, [], d)
    assert v.at([21, 32, 44.9], [11, 23, 39]) == pytest.approx([14, 14, 14], abs=0.05)
    assert v.at([19.5, 5], [20, 5]) == pytest.approx([10, 10], abs=0.05)
    assert v.ground[20, 25] == pytest.approx(10) and v.stand[20, 25] == pytest.approx(14, abs=0.05)
    # walls all round, but none where the ground is level with the deck
    w = np.array(v.walls)
    assert sum(np.hypot(w[:, 2] - w[:, 0], w[:, 3] - w[:, 1])) == pytest.approx(25 + 30 + 25, abs=0.1)
    assert not (w[:, [0, 2]] > 44.99).all(1).any()
    assert w[:, 4:6] == pytest.approx(14, abs=0.05) and w[:, 6] == pytest.approx(10, abs=0.05)
    # the deck lies towards (-dz, dx)
    for a in w:
        dx, dz = a[2] - a[0], a[3] - a[1]
        n = np.hypot(dx, dz)
        assert d["decks"][0]["poly"].contains(Point((a[0] + a[2]) / 2 - dz / n, (a[1] + a[3]) / 2 + dx / n))


def test_no_wall_against_a_house_at_the_head_of_steps_or_on_a_bridge():
    ramp = {"place": "r", "width": 3.0, "pts": [[20, 25, 14.2], [12, 25, 10.3]]}
    dtm, dsm, d = site(ramps=[ramp], bridges=[{"place": "b", "y": 14.0, "ring": [[30, 10], [33, 10], [33, 2], [30, 2]]}])
    v = V.Levels(dtm, dsm, G, [box(15, 39.9, 50, 48)], d)
    assert d["ramps"][0]["pts"] == [[20, 25, 14.0], [12, 25, 10.0]]  # level with what they lead to
    assert v.at(16, 25) == pytest.approx([12], abs=0.02)
    w = np.array(v.walls)
    mid = (w[:, :2] + w[:, 2:4]) / 2
    assert not (mid[:, 1] > 39).any()
    assert not ((mid[:, 0] < 20.1) & (mid[:, 0] > 19.9) & (np.abs(mid[:, 1] - 25) < 1.4)).any()
    assert ((np.abs(np.abs(mid[:, 1] - 25) - 1.5) < 0.01) & (mid[:, 0] < 19.9)).sum() >= 6  # both sides of the steps
    over = (np.abs(mid[:, 1] - 10) < 0.01) & (mid[:, 0] > 30.2) & (mid[:, 0] < 32.8)
    assert over.any() and (w[over, 7] == 0).all()
    inside = [b for b in v.barriers() if b.intersects(shapely.LineString([(31.5, 12), (31.5, 6)]))]
    assert not inside and any(b.intersects(shapely.LineString([(25, 12), (25, 6)])) for b in v.barriers())


def test_a_court_is_cut_out_and_a_pit_filled():
    dtm, dsm, d = site()
    dtm[20:26, 2:10] = 4.0
    d["fills"] = [{"place": "f", "ring": [[1, 19], [11, 19], [11, 27], [1, 27]], "poly": box(1, 19, 11, 27)}]
    v = V.Levels(dtm, dsm, G, [], d)
    assert v.ground[18:28, 0:12] == pytest.approx(10, abs=0.05) and v.report["filled"] == 48


def test_paths_through_a_wall_are_cut():
    dtm, dsm, d = site(bridges=[{"place": "b", "y": 14.0, "ring": [[30, 10], [33, 10], [33, 2], [30, 2]]}])
    v = V.Levels(dtm, dsm, G, [], d)
    nodes = np.array([[25, 10, 5], [25, 14, 14], [31.5, 14, 14], [31.5, 14, 4], [50, 14, 14]], float)
    t = {"ped": {"nodes": nodes.ravel(), "edges": np.array([0, 1, 1, 2, 2, 3, 2, 4]), "kind": np.array([0, 1, 2, 3])}}
    assert v.cut_paths(t) == 1
    assert t["ped"]["edges"].tolist() == [1, 2, 2, 3, 2, 4] and t["ped"]["kind"].tolist() == [1, 2, 3]


def test_a_fill_can_give_the_level_and_a_closed_outline_stops_walkers():
    dtm, dsm, d = site(fills=[{"place": "bowl", "y": 8.0, "ring": [[5, 20], [10, 20], [10, 30], [5, 30]]}], closed=[{"place": "stair", "poly": box(3, 5, 8, 8)}])
    v = V.Levels(dtm, dsm, G, [], d)
    assert v.at([7, 2], [25, 25]) == pytest.approx([8, 10], abs=0.02) and v.ground[24, 7] == pytest.approx(8)
    assert any(b.contains(Point(5, 6)) for b in v.barriers())
    ped = {"nodes": np.array([[5, 10, 2], [5, 10, 10], [12, 10, 2], [12, 10, 10]], float).ravel(), "edges": np.array([0, 1, 2, 3]), "kind": np.array([0, 0])}
    assert v.cut_paths({"ped": ped}) == 1 and list(ped["edges"]) == [2, 3]


def test_a_deck_built_by_a_landmark_gives_heights_but_no_walls_to_draw():
    ring = [[20, 10], [45, 10], [45, 40], [20, 40]]
    v = V.Levels(*site()[:2], G, [], site(decks=[{"place": "d", "built": "hall", "y": [14.2, 14.2], "ring": ring}])[2])
    assert v.at([21, 31], [11, 23]) == pytest.approx([14.2, 14.2])
    assert v.draw()["walls"] == [] and v.draw()["decks"][0]["built"] == "hall"
    assert any(b.intersects(shapely.LineString([(25, 12), (25, 6)])) for b in v.barriers())


def test_rings_of_the_real_list():
    d = V.load()
    for e in d["decks"] + d["floors"]:
        assert e["y"][0] < e["y"][1] or "built" in e
        assert e["poly"].area > 100
    for e in d["decks"] + d["ramps"] + d["bridges"]:
        assert "built" not in e or (config.REPO / "src/landmarks" / e["built"]).is_dir(), e["place"]
    for e in d["bridges"]:
        (a, b, c, f) = np.array(e["ring"])
        assert a + c == pytest.approx(b + f, abs=0.05), e["place"]
    for r in d["ramps"]:
        assert r["width"] > 1.5
        for (ax, az, ay), (bx, bz, by) in zip(r["pts"][:-1], r["pts"][1:]):
            assert abs(by - ay) < 0.95 * np.hypot(bx - ax, bz - az), r["place"]


@pytest.fixture(scope="module")
def baked():
    w = json.loads((DATA / "world.json").read_text()) if (DATA / "world.json").exists() else {}
    if "terraces" not in w.get("groundDetail", {}):
        pytest.skip("bake without raised decks")
    return w


def test_decks_of_the_bake(baked):
    t = baked["groundDetail"]["terraces"]
    decks = [(Polygon(d["ring"]), Grid(d["x0"], d["z0"], d["cell"], d["nx"], len(d["y"]) // d["nx"]), d) for d in t["decks"]]
    # sports centre, Chemistry Plaza twice, North Gate, Davis Hall, Wurster Hall, Gattis Plaza
    for x, z, y in ((-490, 410, 72.4), (210, -70, 106.7), (145, -88, 106.7), (-100, -316, 107.9), (-40, -252, 107.7), (290, 170, 103.65), (620, 225, 132.2)):
        hit = [g.sample(np.reshape(d["y"], g.shape) / 100 + d["base"], x, z) for p, g, d in decks if p.contains(Point(x, z))]
        assert len(hit) == 1 and hit[0] == pytest.approx(y, abs=0.4), (x, z)


def test_nobody_walks_through_a_wall(baked):
    pk = baked["packs"]["traffic"]
    buf = gzip.decompress((DATA / pk["file"]).read_bytes())
    arr = lambda n: np.frombuffer(buf, {"i8": "i1", "u8": "u1", "i16": "<i2", "u16": "<u2", "u32": "<u4"}[pk["arrays"][n]["type"]], pk["arrays"][n]["length"], pk["arrays"][n]["offset"])  # noqa: E731
    xy = np.stack([arr("pnX"), arr("pnZ")], 1) / 10
    a = np.cumsum(arr("peA").astype(np.int64))
    b = a + arr("peD")
    edges = shapely.linestrings(np.stack([xy[a], xy[b]], 1))
    walls = np.array(baked["groundDetail"]["terraces"]["walls"])
    walls = walls[(walls[:, 7] > 0) & (walls[:, 4:6].mean(1) - walls[:, 6] > 0.6)]
    i, _ = shapely.STRtree(shapely.linestrings(walls[:, :4].reshape(-1, 2, 2))).query(edges, predicate="intersects")
    assert len(set(i.tolist())) == 0, [xy[a[k]].tolist() for k in set(i.tolist())]
