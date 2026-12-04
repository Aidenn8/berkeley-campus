"""The bare ground: false pits from pulses that went through a grate."""
import numpy as np
import pytest

from bake.terrain import close_shafts


def ground(n=60, slope=0.05):
    z, x = np.mgrid[0:n, 0:n].astype(np.float32)
    h = 100 + slope * x
    return h, np.repeat(np.repeat(h, 2, 0), 2, 1)


def dig(a, j, i, size, depth, k=1):
    a[j * k:(j + size) * k, i * k:(i + size) * k] -= depth


@pytest.mark.parametrize("size", [2, 5])
def test_a_shaft_under_a_grate_is_closed(size):
    h, dsm = ground()
    want = h.copy()
    dig(h, 30, 30, size, 2.5)
    assert np.abs(close_shafts(h, dsm) - want).max() < 0.3


def test_an_open_stairwell_stays():
    h, dsm = ground()
    dig(h, 30, 30, 4, 2.5)
    dig(dsm, 30, 30, 4, 2.5, 2)
    assert np.array_equal(close_shafts(h, dsm), h)


def test_under_trees_only_narrow_pits_are_closed():
    h, dsm = ground()
    want = h.copy()
    dsm += 9  # crowns
    dig(h, 10, 10, 2, 1.5)
    dig(h, 35, 35, 6, 1.5)  # could be a hollow
    got = close_shafts(h, dsm)
    assert np.abs(got[:25] - want[:25]).max() < 0.3
    assert np.array_equal(got[28:], h[28:])


def test_slopes_and_steps_are_left_alone():
    h, dsm = ground(slope=0.4)
    h[:, 30:] += 3
    dsm[:, 60:] += 3
    assert np.array_equal(close_shafts(h, dsm), h)
