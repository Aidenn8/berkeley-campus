"""Ground regraded round buildings finished after the survey (bake/grades.py): on a made-up slope, and the real entries."""
import numpy as np
import pytest
from shapely.geometry import Point, Polygon

from bake import grades as R
from bake.grids import Grid

G = Grid(0.5, 0.5, 1.0, 60, 50)


def slope():
    X, _ = np.meshgrid(*G.centers())
    return (10 + X * 0.1).astype(np.float32)


def entry(**more):
    ring = [[20, 10], [40, 10], [40, 40], [20, 40]]
    return {"place": "pit", "ring": ring, "poly": Polygon(ring), "at": [[25, 20, 8.0], [35, 20, 8.0], [25, 30, 8.0], [35, 30, 8.0]], **more}


def test_level_inside_untouched_outside_and_no_step_at_the_ring():
    d = slope()
    r = R.regrade(d, G, [entry()])
    assert G.sample(r, 30, 25) == pytest.approx(8, abs=0.02)
    X, Z = np.meshgrid(*G.centers())
    out = (X < 20) | (X > 40) | (Z < 10) | (Z > 40)
    assert np.array_equal(r[out], d[out]) and np.array_equal(d, slope())
    assert abs(G.sample(r, 20.5, 25) - G.sample(d, 19.5, 25)) < 0.8  # 4 m down over 5 m, not all at once


def test_kept_corners_hold_their_own_height_under_a_building():
    r = R.regrade(slope(), G, [entry(keep=[[40, 10, 8.0], [40, 40, 8.0]])])
    assert G.sample(r, 39.5, 25) == pytest.approx(8, abs=0.05)


def test_the_real_entries_are_small_sound_and_explained():
    for e in R.load():
        assert e["why"] and e["place"]
        assert 20 < e["poly"].area < 6000
        for x, z, y in e["at"]:
            assert e["poly"].buffer(0.5).contains(Point(x, z)), (e["place"], x, z)
            assert 40 < y < 140
        corners = {tuple(p) for p in e["ring"]}
        assert all(tuple(p[:2]) in corners for p in e.get("keep", []))
