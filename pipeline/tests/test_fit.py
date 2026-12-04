"""Traced outlines redrawn in straight runs and arcs (bake/fit.py)."""
import math

import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon

from bake import fit


def wander(n, amp, corr, seed):
    r = np.random.default_rng(seed).normal(size=n)
    g = ndimage.gaussian_filter1d(r, corr, mode="wrap")
    return g / g.std() * amp


def ring(sides):
    """Dense points along a closed polygon."""
    return fit.even(np.asarray(sides, float), 0.5, True)


def noisy(P, amp=0.3, corr=3, seed=1):
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    t /= np.hypot(*t.T)[:, None]
    return P + np.c_[-t[:, 1], t[:, 0]] * wander(len(P), amp, corr, seed)[:, None]


def turning(p):
    a = np.roll(p, -1, 0) - p
    b = np.roll(a, -1, 0)
    return np.degrees(np.abs(np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1)))).sum()


def test_wavy_rectangle_becomes_four_straight_sides():
    true = [[0, 0], [40, 0], [40, 18], [0, 18]]
    for seed in range(4):
        q = fit.outline(noisy(ring(true), seed=seed))
        assert len(q) <= 12
        assert Polygon(q).symmetric_difference(Polygon(true)).area < 0.35 * 116
        assert turning(q) < 400


def test_arcs_stay_arcs():
    t = np.linspace(0, math.pi, 60)
    half = np.c_[25 * np.cos(t), 25 * np.sin(t)]
    q = fit.outline(noisy(ring(half), seed=3))
    far = q[q[:, 1] > 2]
    assert abs(np.hypot(*far.T) - 25).max() < 0.5
    assert turning(q) < 390


def test_round_bed_is_a_circle():
    t = np.linspace(0, 2 * math.pi, 80, endpoint=False)
    q = fit.outline(noisy(np.c_[4 * np.cos(t), 4 * np.sin(t)], amp=0.12))
    r = np.hypot(*(q - q.mean(0)).T)
    assert r.std() < 0.01 and abs(r.mean() - 4) < 0.2


def test_open_line_keeps_its_ends_and_real_bends():
    way = fit.even(np.array([[0, 0], [60, 0], [100, 20], [160, 20]], float), 0.5, False)
    noise = way + np.c_[np.zeros(len(way)), wander(len(way), 0.3, 4, 2)]
    q = fit.outline(noise, closed=False)
    assert np.hypot(*(q[0] - way[0])) < 0.6 and np.hypot(*(q[-1] - way[-1])) < 0.6
    from shapely.geometry import LineString
    assert LineString(q).hausdorff_distance(LineString(way)) < 0.9
    assert turning(q[:-1]) < 400  # no waves (the way back adds 333)


def test_straight_sides_turn_onto_a_wall():
    P = noisy(ring([[0, 0], [30, 0.3], [30, 12], [0, 11.8]]), amp=0.2, seed=5)
    walls = np.array([[1.0, 0.0], [0.0, 1.0]])
    q = fit.outline(P, dirs=lambda c, d: walls)
    e = np.roll(q, -1, 0) - q
    long = e[np.hypot(*e.T) > 8]
    a = np.degrees(np.arctan2(long[:, 1], long[:, 0])) % 90
    assert np.minimum(a, 90 - a).max() < 1.5


def test_fillet_touches_both_sides():
    sq = np.array([[0, 0], [10, 0], [10, 10], [0, 10]], float)
    q = fit.fillet(sq, lambda i, t, la, lb: 2.0)
    assert abs(Polygon(q).area - (100 - 4 * (4 - math.pi))) < 0.1
