"""Trees and the understorey: crowns out of a synthetic canopy, trunks kept off streets and doors, kinds from sources."""
import math

import numpy as np
import pytest

from bake import canopy, crowns
from bake import species as S
from bake import trees as T
from bake.grids import Grid

F = Grid(0.0, 0.0, 0.5, 240, 240)


def dome(hag, x, z, r, h, sharp=0.5):
    """Adds a crown: h tall in the middle, falling away to 0.45 h at its edge (`sharp` 1 = a cone)."""
    xs, zs = F.x0 + np.arange(F.nx) * F.cell, F.z0 + np.arange(F.nz) * F.cell
    d = np.hypot(xs[None] - x, zs[:, None] - z) / r
    np.maximum(hag, np.where(d < 1, h * (1 - 0.55 * np.clip(d, 0, 1) ** (1 / sharp)), 0), out=hag)


def crowns_of(hag, seeds=()):
    mask = hag > 2.5
    d = crowns.discs(crowns.regions(hag, mask, np.array(seeds, int).reshape(-1, 2)), hag)
    d = crowns.fit(mask, crowns.prune(mask, d, np.zeros(len(d["c"]), bool)), 4)
    return mask, crowns.prune(mask, d, np.zeros(len(d["c"]), bool))


def test_neighbouring_crowns_are_told_apart_and_have_the_right_size():
    hag = np.zeros(F.shape)
    real = [(20, 30, 6.0, 12), (30, 30, 5.0, 10), (70, 60, 3.0, 25), (90, 20, 8.5, 15)]
    for x, z, r, h in real:
        dome(hag, x, z, r, h)
    mask, d = crowns_of(hag)
    assert len(d["R"]) == len(real)
    for x, z, r, h in real:
        q = np.hypot(d["c"] * 0.5 - x, d["r"] * 0.5 - z)
        i = int(q.argmin())
        assert q[i] < 1.6
        assert d["R"][i] == pytest.approx(r, rel=0.3)
        assert d["h"][i] == pytest.approx(h, rel=0.15)
    cover = crowns.paint(F.shape, d["c"], d["r"], d["R"] * 2) > 0
    assert (cover & mask).sum() / (cover | mask).sum() > 0.85


def test_a_known_trunk_keeps_its_own_crown():
    """Two street trees grown together with hardly a dip between them: the survey says there are two."""
    hag = np.zeros(F.shape)
    dome(hag, 40, 40, 4, 9, 0.3)
    dome(hag, 45, 40, 4, 9, 0.3)
    _, d = crowns_of(hag, [(80, 80), (80, 90)])
    assert len(d["R"]) == 2


def test_redwood_clumps_are_cut_into_spires():
    hag = np.zeros(F.shape)
    tops = [(40, 40), (47, 41), (43, 47)]
    for x, z in tops:
        dome(hag, x, z, 4.5, 40, 1.0)
    own = (hag > 2.5).astype(int)
    parts, cut = T.spires(np.array([0]), own, hag, np.array([7.5]), np.array([40.0]))
    assert cut[0] and len(parts) == 3
    for x, z in tops:
        assert min(math.hypot(c * 0.5 - x, r * 0.5 - z) for _, r, c, _, _ in parts) < 2.5
    assert all(2 < R < 6 for _, _, _, R, _ in parts)


def test_trunks_leave_streets_and_doors_but_not_their_crown():
    from shapely import LineString, Point, box

    street = [{"kind": "road", "line": LineString([(0, 30), (120, 30)]), "width": 8.0},
              {"kind": "footway", "line": LineString([(0, 35.5), (120, 35.5)]), "width": 3.0}]  # 34 to 37, right by the kerb
    blocked = T.trunk_space(F, [box(60, 60, 80, 80)], street, [], [], [Point(70, 60)])
    x, z = np.array([20.0, 30.0, 40.0, 70.0, 100.0]), np.array([27.0, 30.0, 27.5, 59.0, 100.0])
    r, fixed = np.array([4.0, 1.2, 0.9, 5.0, 3.0]), np.array([False, False, True, False, False])
    nx, nz, ok = T.settle(x, z, r, blocked, F, fixed)
    assert ok.tolist() == [True, False, True, True, True]  # the second one's crown does not reach the kerb
    iz, ix = np.round(nz / 0.5).astype(int), np.round(nx / 0.5).astype(int)
    assert not blocked[iz[ok], ix[ok]].any()
    assert (np.hypot(nx - x, nz - z)[ok] <= np.maximum(r[ok], 3.5)).all()
    assert math.hypot(nx[3] - 70, nz[3] - 60) > T.DOOR - 0.6
    assert (nx[4], nz[4]) == (100, 100)
    # A crown over the pavement: its trunk goes to the kerb, not across the walk.
    _, z, ok = T.settle(np.array([50.0]), np.array([35.4]), np.array([3.0]), blocked, F, np.array([False]))
    assert ok[0] and 34.2 < z[0] < 35.4
    # A crossing keeps its kerb free, and so do the walks on either side of it.
    street.append({"kind": "footway", "line": LineString([(50, 20), (50, 40)]), "width": 3.0})
    blocked = T.trunk_space(F, [], street, [], [])
    assert blocked[round(34.6 / 0.5), 100] and not blocked[round(34.6 / 0.5), 80]


def test_trunks_beside_a_walk_not_on_it():
    paved = np.zeros(F.shape, bool)
    paved[:, 40:56] = True  # a walk 8 m wide, x 20 to 28
    none = np.zeros(F.shape, bool)
    x, z = T.onto_soil(np.array([22.0, 22.0, 24.0, 22.0]), np.full(4, 30.0), np.array([6.0, 2.0, 5.0, 6.0]), none, paved, F,
                       np.array([True, True, True, False]))
    assert x[0] < 20 and abs(z[0] - 30) < 0.6
    assert x[1:].tolist() == [22, 24, 22]  # a small crown, no soil near enough, a surveyed trunk


def test_understorey_is_shrubs_not_low_crowns_cars_or_lawn():
    g = Grid(0.0, 0.0, 1.0, 60, 60)
    f = g.sub(2)
    n = len(canopy.BANDS) + 1
    bands = np.zeros((60, 60, n), np.uint16)
    bands[..., 0] = 6  # ground all over
    hag = np.zeros(f.shape)
    v = np.full(f.shape, 0.3)
    at = lambda i, j: (slice(i, i + 8), slice(j, j + 8))  # noqa: E731
    half = lambda i, j: (slice(2 * i, 2 * i + 16), slice(2 * j, 2 * j + 16))  # noqa: E731
    bands[at(4, 4)][..., 1:4] = 4  # a shrub bed in the open, 1.5 m tall
    hag[half(4, 4)] = 1.5
    bands[at(4, 24)][..., 1:5] = 3  # ivy and saplings under a tall tree
    bands[at(4, 24)][..., 7] = 12
    hag[half(4, 24)] = 12
    bands[at(4, 44)][..., 4] = 9  # a low crown over a lawn: leaves from 2 m up
    hag[half(4, 44)] = 5
    bands[at(24, 4)][..., 2:4] = 5  # a parked car
    hag[half(24, 4)] = 1.5
    v[half(24, 4)] = 0.0
    bands[at(24, 24)][..., 1:4] = 4  # shrubs where a court is now
    hag[half(24, 24)] = 1.5
    hard = np.zeros(f.shape, bool)
    hard[half(24, 24)] = True
    none = np.zeros(f.shape, bool)
    u = T.understorey({"bands": bands}, hag, v, none, f, g, hard, none)
    cell = lambda i, j: u[(i + 4) // 2, (j + 4) // 2]  # noqa: E731
    assert 10 <= cell(4, 4) <= 20
    assert cell(4, 24) > 0
    assert cell(4, 44) == cell(24, 4) == cell(24, 24) == 0
    assert u[25, 25] == 0


def test_a_mapped_stand_holds_the_mapped_trunks_and_no_others():
    out = {"x": np.array([5.0, 11.0, 40.0]), "z": np.array([5.0, 6.0, 5.0]), "h": np.array([14.0, 3.0, 12.0]), "r": np.array([7.0, 1.0, 5.0]),
           "kind": np.array([0, 0, 1]), "src": np.array([0, 0, 0])}
    K = np.array([[3.0, 5.0], [9.0, 5.0], [15.0, 5.0], [41.0, 5.0], [12.0, 9.0]])
    stand = {"kind": "plane", "poly": [[0, 0], [20, 0], [20, 10], [0, 10]], "mapped": [4.5, 9.0]}
    got = T.mapped_stands(out, [stand, {"kind": "oak", "at": [40, 5], "r": 9}], K, np.array([True, True, True, True, False]), np.array([12.0, 7.0, 0.4, 9.0, 8.0]))
    assert sorted(zip(got["x"], got["h"])) == [(3.0, 9.0), (9.0, 7.0), (15.0, 5.0), (40.0, 12.0)]
    inside = got["x"] < 20
    assert (got["kind"][inside] == S.ID["plane"]).all() and got["r"][inside] == pytest.approx(got["h"][inside] / 3)


def test_low_shrubs_are_cleared_where_photos_show_none():
    g = Grid(0.0, 0.0, 1.0, 40, 40)
    under = np.full((20, 20), 20, np.uint8)
    under[2, 3] = 45
    T.clear_under(under, [{"poly": [[0, 0], [20, 0], [20, 40], [0, 40]], "under": 3.1}, {"at": [30, 30], "r": 5, "min": 0}], g)
    assert under[2, 3] == 45 and (under[:, 10:] == 20).all() and under[:, :10].sum() == 45


def test_kinds_come_from_names():
    assert S.kind_of("Quercus agrifolia") == "oak"
    assert S.kind_of("Platanus x hispanica") == "plane"
    assert S.kind_of("Ginkgo biloba") == "ginkgo"
    assert S.kind_of("Sequoia sempervirens") == "redwood"
    assert S.kind_of("Not a tree") is None
    assert S.osm_kind({"species": "Platanus × acerifolia"}) == "plane"
    assert S.osm_kind({"natural": "tree"}) is None
    assert len(S.KINDS) == 16 and set(S.FORM) == set(S.KINDS)


def test_curated_trees_have_kinds_and_sources():
    cur = S.curated()
    assert len(cur["stands"]) > 30
    for e in cur["stands"] + cur["trees"] + cur["planted"]:
        assert e["kind"] in S.ID and e["src"] and e["note"]
    # Where the sources put them: gums in the Grove, planes on the Esplanade, oaks in Faculty Glade.
    x, z = np.array([-545.0, -10.0, 95.0]), np.array([60.0, -40.0, 90.0])
    got = S.stand_kinds(x, z, np.array([52.0, 8.0, 12.0]), np.zeros(3, bool), cur["stands"])
    assert [S.KINDS[k] for k in got] == ["eucalyptus", "plane", "oak"]


def test_held_out_guesses_never_see_their_own_block():
    rng = np.random.default_rng(1)
    x, z = rng.uniform(0, 600, 400), rng.uniform(0, 600, 400)
    y = rng.integers(0, 2, 400)
    prior = np.zeros((400, len(S.KINDS)))
    tells = rng.normal(size=(400, 6)) + y[:, None] * 4  # measurements that do separate the two kinds
    assert S.report(y, S.held_out(tells, y, x, z, prior))["right"] > 0.95
    noise = rng.normal(size=(400, 6))  # measurements that say nothing
    assert S.report(y, S.held_out(noise, y, x, z, prior))["right"] < 0.65
