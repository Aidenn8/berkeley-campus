"""Buildings with several masses: zones cut from a made-up lidar surface, their roofs and shells."""
import numpy as np
import pytest
import shapely
from shapely.geometry import Polygon, box

from bake import massing
from bake.buildings import MAT, Bldg
from bake.grids import Grid
from bake.shells import ROOF, TRIM, WALL, bake_all, bake_zoned
from bake.zones import Survey, Zone, build, roof_faces

BASE = 50.0
rng = np.random.default_rng(3)


def site(*solids, ndvi=None) -> Survey:
    """Flat ground at 50 m on a 120 m square with solids on it: (polygon, height function of x and z)."""
    core = Grid(0.0, 0.0, 1.0, 120, 120)
    fine = core.sub(2)
    xs, zs = fine.centers()
    X, Z = np.meshgrid(xs, zs)
    H = np.full(fine.shape, BASE)
    g = np.ones(core.shape, np.int32)
    for p, f in solids:
        m = shapely.contains_xy(p, X, Z)
        H[m] = np.maximum(H[m], (f(X, Z) if callable(f) else np.full(H.shape, BASE + f))[m])
        cx, cz = np.meshgrid(*core.centers())
        g[shapely.contains_xy(p, cx, cz)] = 0
    H += rng.normal(0, 0.03, H.shape)
    return Survey(H.astype(np.float32), fine, np.full(core.shape, BASE, np.float32), core, g, ndvi)


def bldg(poly, h, **kw) -> Bldg:
    b = Bldg("w1", kw.pop("tags", {"building": "yes"}), poly)
    b.base, b.eave, b.top, b.source = BASE, BASE + h, BASE + h, "lidar"
    for k, v in kw.items():
        setattr(b, k, v)
    return b


def mesh_volume(m) -> float:
    """Volume between the mesh and the plane of the base: closed above it, open below."""
    P = np.asarray(m.pos) - [0, BASE, 0]
    return float(sum(np.dot(P[a], np.cross(P[b], P[c])) for a, b, c in np.asarray(m.tri).reshape(-1, 3)) / 6)


def test_podium_and_tower_come_out_square():
    foot = box(20, 20, 70, 60)
    sv = site((foot, 8.0), (box(20, 20, 40, 60), 26.0))
    zones, out, _ = build(foot, sv)
    assert sorted(round(z.eave - BASE) for z in zones) == [8, 26]
    tower = max(zones, key=lambda z: z.eave)
    assert tower.poly.area == pytest.approx(800, rel=0.03)
    assert len(tower.poly.simplify(0.05).exterior.coords) == 5  # four corners
    assert abs(out.symmetric_difference(foot).area) < 1


def test_zones_tile_the_footprint_and_the_shell_is_closed():
    foot = box(20, 20, 70, 60)
    sv = site((foot, 8.0), (box(20, 20, 40, 60), 26.0), (box(50, 30, 60, 45), 12.0))
    b = bldg(foot, 8.0)
    assert massing.shape(b, sv)
    assert len(b.zones) == 3
    for i, z in enumerate(b.zones):
        for o in b.zones[i + 1:]:
            assert z.poly.intersection(o.poly).area < 0.05
    assert sum(z.poly.area for z in b.zones) == pytest.approx(foot.area, abs=0.5)
    for z in b.zones:
        z.parapet = 0  # parapets are extra skins
    want = sum(z.poly.area * (z.eave - BASE) for z in b.zones)
    assert mesh_volume(bake_zoned(b)) == pytest.approx(want, rel=0.002)


def test_walls_show_only_above_lower_neighbours():
    foot = box(20, 20, 70, 60)
    b = bldg(foot, 8.0)
    assert massing.shape(b, site((foot, 8.0), (box(20, 20, 40, 60), 26.0)))
    m = bake_zoned(b)
    P, part = np.asarray(m.pos), np.asarray(m.part)
    inner = (part == WALL) & (np.abs(P[:, 0] - 40) < 0.4) & (P[:, 2] > 21) & (P[:, 2] < 59)
    assert not inner.any() or P[inner, 1].min() > BASE + 7.5
    mark = np.asarray(m.mark)
    assert {0, 1} == set(mark[:, 0].astype(int))


def test_courtyard_is_open_ground():
    foot = box(20, 20, 70, 70)
    court = box(35, 35, 55, 55)
    sv = site((foot.difference(court), 15.0))
    b = bldg(foot, 15.0)
    assert massing.shape(b, sv)
    assert b.poly.interiors and b.poly.area == pytest.approx(foot.area - court.area, rel=0.03)
    assert not any(z.poly.contains(court.centroid) for z in b.zones)


def test_hipped_roof_round_a_flat_well():
    foot = box(20, 20, 80, 50)
    edge = lambda X, Z: BASE + 12 + 0.5 * np.minimum(np.minimum(X - 20, 80 - X), np.minimum(Z - 20, 50 - Z)).clip(0, 6)  # noqa: E731
    sv = site((foot, edge), )
    zones, _, _ = build(foot, sv)
    assert len(zones) == 1 and zones[0].roof in ("hipped", "pyramid")
    z = zones[0]
    assert z.eave - BASE == pytest.approx(12, abs=0.4) and z.top - BASE == pytest.approx(15, abs=0.4)
    faces = roof_faces(z)
    assert sum(p.area for p, _ in faces) == pytest.approx(z.poly.area, rel=0.005)


def test_l_shaped_hip_keeps_its_faces_inside():
    L = Polygon([(20, 20), (60, 20), (60, 32), (32, 32), (32, 70), (20, 70)])
    f = lambda X, Z: BASE + 7 + 0.6 * np.minimum.reduce([X - 20, Z - 20, np.where(X > 32, 32 - Z, 60 - X), np.where(Z > 32, 32 - X, 70 - Z),  # noqa: E731
                                                          np.maximum(32 - X, 32 - Z)]).clip(0, 6)
    b = bldg(L, 7.0)
    massing.shape(b, site((L, f)))
    for z in b.zones:
        assert sum(p.area for p, _ in z.faces) == pytest.approx(z.poly.area, rel=0.01)
        for p, pl in z.faces:
            c = np.asarray(p.exterior.coords)
            assert (pl[0] * c[:, 0] + pl[1] * c[:, 1] + pl[2] < BASE + 12.5).all()


def test_a_tree_over_the_roof_is_not_a_mass():
    foot = box(20, 20, 40, 32)
    nd = np.full((240, 240), -0.1, np.float32)
    X, Z = np.meshgrid(*Grid(0.0, 0.0, 1.0, 120, 120).sub(2).centers())
    crown = np.hypot(X - 40, Z - 32) < 5.5
    nd[crown] = 0.4
    sv = site((foot, 6.0), ndvi=nd)
    sv.dsm[crown] = (BASE + 13 + rng.uniform(-3, 3, crown.sum())).astype(np.float32)
    b = bldg(foot, 6.0)
    massing.shape(b, sv)
    assert b.top - BASE < 8


def test_weave_gives_neighbours_the_same_corners():
    a, c, d = massing.weave([box(0, 0, 10, 10), box(10, 0, 20, 5), box(10, 5, 20, 10)])
    assert (10.0, 5.0) in list(a.exterior.coords)
    assert a.area == pytest.approx(100) and c.area == d.area == pytest.approx(50)


def test_storeys_count_the_basement_on_a_slope():
    b = bldg(box(0, 0, 10, 12), 9.0, tags={"building": "house", "building:levels": "2"}, drop=3.0)
    assert massing.floor_height(b, 9.0) == pytest.approx(3.0)
    b.drop = 0.0
    assert massing.floor_height(b, 6.2) == pytest.approx(3.1)
    b.tags = {"building": "university", "building:levels": "6"}
    assert massing.floor_height(b, 27.0) == pytest.approx(4.5)


def test_units_are_boxes_on_flat_roofs():
    foot = box(20, 20, 60, 50)
    b = bldg(foot, 12.0)
    sv = site((foot, 12.0), (box(30, 30, 34, 33), 14.0))
    (x, y, z, w, h, d, _), = massing.units(b, sv)
    assert (x, z) == (pytest.approx(32, abs=0.5), pytest.approx(31.5, abs=0.5))
    assert y == pytest.approx(BASE + 12, abs=0.2) and h == pytest.approx(2.0, abs=0.2)
    assert sorted((w, d)) == [pytest.approx(3, abs=0.6), pytest.approx(4, abs=0.6)]
    # the crown of a low hipped roof is not one
    low = lambda X, Z: BASE + 12 + 0.15 * np.minimum(np.minimum(X - 20, 60 - X), np.minimum(Z - 20, 50 - Z)).clip(0, 12)  # noqa: E731
    assert massing.units(b, site((foot, low))) == []


def test_steep_slopes_at_a_step_stay_flat():
    foot = box(20, 20, 60, 32)
    ramp = lambda X, Z: BASE + 8 + 1.4 * (Z - 20).clip(0, 12)  # noqa: E731
    zones, _, _ = build(foot, site((foot, ramp)))
    for z in zones:
        assert z.roof != "skillion" or z.top - z.eave <= 4 or z.slope <= 0.9


class Part:
    def __init__(self, poly, lo, hi, **kw):
        self.poly, self.lo, self.hi, self.floors, self.roof, self.mat = poly, lo, hi, 5, "flat", "modern"
        self.wall, self.trim, self.roof_color, self.open = "#888888", None, "#aaaaaa", False
        self.__dict__.update(kw)


def test_drawings_stack_and_overhang():
    b = bldg(box(0, 0, 40, 20), 0.0)
    massing.from_parts(b, [Part(box(0, 0, 40, 20), 0, 6), Part(box(0, 0, 20, 20), 6, 30), Part(box(40, 0, 50, 20), 4, 12)], BASE)
    assert b.source == "curated" and b.top == BASE + 30
    assert [z.lo for z in b.zones] == [None, BASE + 6, BASE + 4]
    m = bake_zoned(b)
    P, part = np.asarray(m.pos), np.asarray(m.part)
    roof = part == ROOF
    assert set(np.round(P[roof, 1] - BASE)) == {6, 12, 30}
    under = (part == TRIM) & (np.abs(P[:, 1] - BASE - 4) < 0.01)
    assert under.any()  # the overhang has an underside
    # the roof under the tower is not drawn
    T = np.asarray(m.tri).reshape(-1, 3)
    low = [P[t].mean(0) for t in T if part[t[0]] == ROOF and abs(P[t[0], 1] - BASE - 6) < 0.01]
    assert all(c[0] > 19.9 for c in low)


def test_chunks_carry_the_zone_of_every_vertex():
    foot = box(20, 20, 70, 60)
    b = bldg(foot, 8.0)
    massing.shape(b, site((foot, 8.0), (box(20, 20, 40, 60), 26.0)))
    b.index = 0
    o = bldg(box(80, 80, 95, 95), 6.0)
    o.index, o.id = 1, "w2"
    chunks, tops = bake_all([b, o], MAT)
    z = np.concatenate([c["zone"] for c in chunks])
    bid = np.concatenate([c["bid"] for c in chunks])
    assert set(z[bid == 0]) == {0, 1} and set(z[bid == 1]) == {0}
    assert tops[0] >= BASE + 26


def test_zone_json_round_trip():
    from bake.world import zone_json

    foot = Polygon([(20, 20), (70, 20), (70, 60), (20, 60)], [[(30, 30), (40, 30), (40, 40), (30, 40)]])
    b = bldg(foot, 8.0)
    z = Zone(foot, "flat", BASE + 8, BASE + 8, blank=True, lo=BASE + 3)
    r, eave, top, flags, lo, mat, wall, rings = zone_json(z, b)
    assert (eave, top, flags, lo, mat, wall) == (BASE + 8, BASE + 8, 1, BASE + 3, None, None)
    c = (round(foot.centroid.x, 2), round(foot.centroid.y, 2))
    got = [[(c[0] + v[i] / 100, c[1] + v[i + 1] / 100) for i in range(0, len(v), 2)] for v in rings]
    assert Polygon(got[0], got[1:]).symmetric_difference(foot).area < 0.5


def test_one_mass_is_listed_only_when_it_hangs_over_the_ground():
    from bake.world import listed

    b = bldg(box(0, 0, 20, 10), 8.0)
    assert not listed(b)
    b.zones = [Zone(b.poly, "flat", BASE + 8, BASE + 8)]
    assert not listed(b)
    massing.from_parts(b, [Part(box(0, 0, 20, 4), 5, 8)], BASE)  # a bridge
    assert listed(b)
    massing.from_parts(b, [Part(box(0, 0, 20, 4), 0, 3, open=True)], BASE)  # a canopy
    assert listed(b)


def test_a_house_under_trees_is_not_as_tall_as_they_are():
    foot, crown = box(20, 20, 32, 32), box(16, 16, 40, 29)
    leaves = lambda X, Z: BASE + 18 + rng.normal(0, 1.5, X.shape)  # noqa: E731
    sv = site((foot, 6.0), (crown, leaves))
    X, Z = np.meshgrid(*sv.fine.centers())
    green = np.where(shapely.contains_xy(crown, X, Z), 0.3, -0.1).astype(np.float32)
    sv = Survey(sv.dsm, sv.fine, sv.dtm, sv.core, sv.gcnt, green)
    b = bldg(foot, 17.0)
    assert not massing.shape(b, sv)
    assert 4.5 < b.eave - BASE < 6.5 and b.top - BASE < 8.5 and b.levels <= 2


def test_a_house_no_roof_shows_of_is_hidden():
    foot, crown = box(20, 20, 32, 32), box(14, 14, 40, 40)
    sv = site((foot, 6.0), (crown, lambda X, Z: BASE + 20 + rng.normal(0, 3, X.shape)))
    sv = Survey(sv.dsm, sv.fine, sv.dtm, sv.core, sv.gcnt, np.full(sv.fine.shape, 0.3, np.float32))
    b = bldg(foot, 22.0)
    assert not massing.shape(b, sv) and b.hidden


def test_a_hidden_house_is_as_tall_as_its_neighbours():
    row = [bldg(box(x, 0, x + 10, 12), h) for x, h in ((0, 6.0), (14, 6.5), (28, 22.0), (42, 7.0))]
    row[2].hidden = True
    massing.like_neighbours(row)
    assert row[2].eave - BASE == pytest.approx(6.5 - 0.35 * 0.45 * 5, abs=0.3)
    assert [b.eave - BASE for b in (row[0], row[1], row[3])] == [6.0, 6.5, 7.0]
