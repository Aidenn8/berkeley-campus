"""Lamp posts from the lidar, and the places in furniture.json."""
import numpy as np
import pytest
from shapely.geometry import LineString, Point, Polygon, box

from bake import lamps as L
from bake import posts as raw
from bake.grids import Grid

NONE = {"lamps": {"none": [], "add": []}, "hedges": {"none": []}}


@pytest.fixture
def scene():
    """120 x 60 m: a campus walk along z = 20 (x 0 to 120), a street along z = 45; half-metre heights over flat ground."""
    g = Grid(0.0, 0.0, 1.0, 120, 60)
    dsm = np.zeros((120, 240))

    def put(x, z, h, r=0.1):
        zz, xx = np.mgrid[0:120, 0:240] * 0.5 - 0.25
        dsm[np.hypot(xx - x, zz - z) <= max(r, 0.36)] = h

    put(30, 22.25, 4.8)  # lantern beside the walk
    put(60, 22.25, 4.8, 2.5)  # a bush as tall
    put(50, 39.5, 9.4)  # street mast
    put(100, 20, 9.0, 8)  # a tree over the walk
    paths = [{"kind": "footway", "hw": "footway", "tags": {}, "width": 3.0, "line": LineString([(0, 20), (120, 20)])},
             {"kind": "road", "hw": "residential", "tags": {}, "width": 9.0, "line": LineString([(0, 45), (120, 45)])}]
    return g, dsm, np.zeros(g.shape), paths


def place(scene, osm=(), closed=None, hand=NONE):
    g, dsm, dtm, paths = scene
    return L.place(list(osm), paths, box(0, 0, 120, 34), box(0, 0, 119, 59), dsm, dtm, g, [], closed, hand, np.zeros((0, 2)))


def test_posts_are_thin_and_of_the_two_known_heights(scene):
    g, dsm, dtm, _ = scene
    lanterns, masts = L.posts(*L.heights(dsm, dtm, g, []))
    assert lanterns.round().tolist() == [[30, 22]]
    assert masts.round().tolist() == [[50, 40]] or masts.round().tolist() == [[50, 39]]


def test_lamps_stand_where_the_survey_saw_them_and_are_made_up_only_under_trees(scene):
    out, n = place(scene)
    assert (n["lidarLanterns"], n["lidarMasts"]) == (1, 1)
    mast = next(p for p in out if len(p) == 3 and abs(p[0] - 50) < 1)
    assert abs(abs(mast[2]) - np.pi) < 0.1  # its arm points south (0 = north), over the street
    walk = [p for p in out if len(p) == 2 and abs(p[0] - 30) > 1]
    # only under the tree and the bush, which hide the ground from the survey
    assert walk and all(Point(p).distance(Point(100, 20)) < 10.5 or Point(p).distance(Point(60, 22.25)) < 4 for p in walk)
    assert len(walk) == n["generatedLamps"] - sum(len(p) == 3 and abs(p[0] - 50) > 1 for p in out)


def test_a_mapped_lamp_takes_the_place_of_its_post(scene):
    out, n = place(scene, [Point(31, 23)])
    assert n["osmLamps"] == 1 and n["lidarLanterns"] == 0
    assert min(Point(p[:2]).distance(Point(30, 22.25)) for p in out) < 0.6


def test_no_lamp_behind_a_building_fence_or_where_photos_show_none(scene):
    assert not [p for p in place(scene, closed=box(20, 10, 40, 30))[0] if 20 < p[0] < 40 and p[1] < 30]
    hand = {**NONE, "lamps": {"none": [{"poly": [[20, 10], [40, 10], [40, 30], [20, 30]]}], "add": [{"at": [10, 22]}]}}
    out, n = place(scene, hand=hand)
    assert n["byHand"] == 1 and (10, 22) in out and not [p for p in out if 20 < p[0] < 40 and p[1] < 30]


def test_the_list_by_hand_is_sound():
    d = L.curated()
    for e in d["lamps"]["none"] + d["hedges"]["none"]:
        assert Polygon(e["poly"]).is_valid and 10 < Polygon(e["poly"]).area < 12_000, e["note"]


def test_lanterns_in_the_raw_points_between_crowns():
    r = np.random.default_rng(4)
    post = np.c_[r.normal(10, 0.06, 9), r.normal(10, 0.06, 9), np.r_[np.linspace(2, 4, 4), np.linspace(4.3, 4.7, 5)], np.full(9, 18000.0)]
    a = r.uniform(0, 2 * np.pi, 500)
    tree = np.c_[14.5 + 3 * np.cos(a), 10 + 3 * np.sin(a), r.uniform(2.5, 6, 500), r.uniform(25000, 60000, 500)]  # its rim is 1.5 m away
    assert raw.find(np.vstack([post, tree])).round().tolist() == [[10, 10]]
    assert len(raw.find(tree)) == 0


def test_a_post_of_the_raw_points_is_used_once(scene):
    g, dsm, dtm, paths = scene
    seen = np.array([[30.2, 22.1], [75.0, 22.0]])
    made = []
    out, n = L.place([], paths, box(0, 0, 120, 34), box(0, 0, 119, 59), dsm, dtm, g, [], None, NONE, seen, made)
    assert n["lidarLanterns"] == 2 and (75.0, 22.0) in out and len(made) == n["generatedLamps"]


def test_guessed_lamps_leave_the_paving_and_posts_stay():
    labels = np.zeros((80, 80), np.uint8)
    labels[30:50] = 1  # a walk 10 m wide
    guess, real, lost = (10.0, 16.0), (20.0, 20.0), (30.0, 20.0)
    out, gone = L.beside_paving([guess, real, lost], [guess, lost], labels, (0.25, 0.25), 0.5, [1])
    assert gone == 1 and real in out and len(out) == 2
    assert out[0][1] < 15 - 0.4
