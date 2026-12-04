"""The surface map: outlines, distances, hand-drawn places, and (when a bake is there) what it says of known places."""
import json
import os
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from shapely.geometry import LineString, Point, Polygon

from bake import config
from bake import surfaces as S
from bake.grids import Grid
from bake.groundmap import REACH, SS, Pavement, edge_distance, load_palette

GRID = Grid(0.0, 0.0, 0.5, 120, 100)


def field_of(poly):
    """Signed distance (m, positive inside) of a polygon on GRID, by brute force."""
    import shapely

    z, x = np.mgrid[0:GRID.nz, 0:GRID.nx] * GRID.cell
    p = shapely.points(x, z)
    d = shapely.distance(poly.exterior, p)
    return np.where(shapely.contains(poly, p), d, -d)


def test_outline_of_a_rectangle_is_straight():
    r = Polygon([(8, 6), (46, 12), (42, 38), (4, 32)])
    out = S.outlines(field_of(r), GRID)
    assert len(out) == 1
    assert out[0].symmetric_difference(r).area < 0.02 * r.area
    assert len(out[0].exterior.coords) < 16


def test_outline_keeps_holes():
    ring = field_of(Polygon([(5, 5), (50, 5), (50, 45), (5, 45)]))
    hole = field_of(Polygon([(20, 18), (34, 18), (34, 30), (20, 30)]))
    out = S.outlines(np.minimum(ring, -hole), GRID)
    assert len(out) == 1 and len(out[0].interiors) == 1
    assert out[0].area == pytest.approx(45 * 40 - 14 * 12, rel=0.02)


def test_edge_distance_counts_from_the_texel_centre():
    c = np.zeros((16 * SS, 16 * SS), np.uint8) + S.ID["lawn"]
    c[:, 8 * SS:] = S.ID["concrete"]
    d = edge_distance(c, 16, 0.5)
    assert d[8, 8] == pytest.approx(0.25, abs=0.02)
    assert d[8, 7] == pytest.approx(0.25, abs=0.02)
    assert d[8, 9] == pytest.approx(0.75, abs=0.02)
    assert d[8, 12] == pytest.approx(REACH)


def test_edges_are_evened_out_but_brick_is_not():
    c = np.zeros((80, 80), np.uint8) + S.ID["lawn"]
    c[40:] = S.ID["asphalt"]
    c[36:40, 20:23] = S.ID["asphalt"]  # a burr
    c[8:12, 8:12] = S.ID["brick"]
    out = S.smooth_classes(c, 4.0)
    assert (out[30:39] == S.ID["lawn"]).all() and (out[40:] == S.ID["asphalt"]).all()
    assert (out[8:12, 8:12] == S.ID["brick"]).all()


def test_the_joint_between_path_and_drive_has_distances():
    """Without them it is drawn in steps of a texel. (The shader draws no rim between two kinds of paving.)"""
    c = np.zeros((16 * SS, 16 * SS), np.uint8) + S.ID["asphalt"]
    c[:, 8 * SS:] = S.ID["road"]
    d = edge_distance(c, 16, 0.5)
    assert d[:, 7:9] == pytest.approx(0.25, abs=0.01) and d[:, :5].min() == pytest.approx(REACH)


def test_runs_and_clean_labels():
    m = np.array([0, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1], bool)
    assert S.runs(m) == [(1, 2), (4, 6), (10, 10)]
    assert S.runs(m, 1, 2) == [(1, 6)]
    lab = np.zeros((20, 20), int)
    lab[5:7, 5:7] = 1
    lab[10:18, 10:18] = 2
    out = S.clean_labels(lab, 3, 10)
    assert (out != 1).all() and (out == 2).sum() == 64


def test_palette_names_every_class():
    assert set(load_palette()) == set(S.CLASSES)
    assert len(S.CLASSES) == 32  # five bits in the client's texture


def test_hand_drawn_places_are_sound():
    out = S.Layers()
    places = S.by_hand(out)
    assert len(places) >= 10
    for cls, polys, _ in out.items:
        for p in polys:
            assert p.is_valid and p.area > 1, cls
            x0, z0, x1, z1 = p.bounds
            assert -1100 < x0 and x1 < 1420 and -800 < z0 and z1 < 980


def test_a_sports_ground_keeps_its_lines():
    """Worn grass and clay that the aerial took for paving do not bite into the fields (Evans Diamond)."""
    from shapely.geometry import box

    plain, patchy = S.Layers(), S.Layers()
    patchy.paving = (0, 0, [box(-480, 250, -455, 285)])
    S.by_hand(plain), S.by_hand(patchy)
    area = lambda out: {c: sum(p.area for k, polys, _ in out.items if k in (c, S.ID[c]) for p in polys) for c in S.SPORT}  # noqa: E731
    assert area(plain)["clay"] > 100 and area(plain) == area(patchy)


def test_bands_of_another_stone_cross_their_ring():
    ring = [[0, 0], [12, 0], [12, 6], [0, 6]]
    out = S.bands([{"bands": [{"color": "a0b0c0", "width": 0.4, "ring": ring, "every": [3, 2], "from": [0, 0], "dir": 0}]}])
    assert len(out) == 1 and out[0]["laid"] and out[0]["color"] == 0xA0B0C0
    got = {tuple(round(v) for v in out[0]["lines"][i:i + 4]) for i in range(0, len(out[0]["lines"]), 5)}
    assert (0, 3, 12, 3) in got  # along `dir`, every 3 m to the side
    assert {(x, 0, x, 6) for x in (2, 4, 6, 8, 10)} <= got  # square to them, every 2 m
    assert all(0 <= v <= 12 for ln in got for v in ln) and set(out[0]["lines"][4::5]) == {0.4}
    cut = S.bands([{"bands": [{"color": "a0b0c0", "width": 0.4, "ring": ring, "every": [3, 0], "from": [0, 0], "dir": 0,
                               "holes": [[[4, 2], [8, 2], [8, 5], [4, 5]]]}]}])[0]["lines"]
    assert {(0, 3, 4, 3), (8, 3, 12, 3)} <= {tuple(round(v) for v in cut[i:i + 4]) for i in range(0, len(cut), 5)}  # round the bed


def test_a_fountain_is_not_painted_as_a_pond():
    assert S.round_basin(Point(281, 282).buffer(3.4))
    assert not S.round_basin(Polygon([(0, 0), (6, 0), (6, 6), (0, 6)]))  # square, level with its paving
    assert not S.round_basin(Point(0, 0).buffer(9))  # the size of a pond


def test_the_floor_of_the_covered_walk_is_kept():
    places = S.by_hand(S.Layers())
    walk = [p for g in places if "Morrison" in g["place"] for p in g.get("under", [])]
    assert walk and walk[0].contains(Point(160, 125)) and walk[0].contains(Point(158, 110))


def test_ways_move_onto_the_paving():
    """A path mapped 1 m to one side of the strip the photo shows moves onto it, and the walking nodes with it."""
    z, x = np.mgrid[0:GRID.nz, 0:GRID.nx] * GRID.cell
    F = 1.5 - np.abs(z - 21.0)  # paving 3 m wide along z = 21
    p = {"kind": "footway", "width": 3.0, "line": LineString([(3, 20), (55, 20)]), "tags": {}}
    p["measured"] = S.measure_way(p, F, np.ones_like(F), GRID)
    nodes, rep = S.centre_ways([p], np.array([[10.0, 20.0], [30.0, 20.0], [30.0, 40.0]]))
    assert rep["waysMoved"] == 1
    assert np.abs(np.asarray(p["line"].coords)[:, 1] - 21).max() < 0.15
    assert nodes[0, 1] == pytest.approx(21, abs=0.15) and nodes[2, 1] == 40
    assert p["width"] == pytest.approx(3.0, abs=0.3)


# ---- the baked map (BAKE_OUT, or public/data): needs a bake with surface tiles

OUT = Path(os.environ.get("BAKE_OUT") or config.REPO / "public/data")


@pytest.fixture(scope="module")
def baked():
    w = json.loads((OUT / "world.json").read_text()) if (OUT / "world.json").exists() else {"ground": [{}]}
    if "surface" not in w["ground"][0]:
        pytest.skip("no surface tiles in this bake")
    return w


def surface_at(w, x, z):
    for t in w["ground"]:
        if t["x0"] <= x < t["x1"] and t["z0"] <= z < t["z1"]:
            a = np.asarray(Image.open(OUT / t["surface"]))
            n = a.shape[0]
            return S.CLASSES[a[int((z - t["z0"]) / (t["z1"] - t["z0"]) * n), int((x - t["x0"]) / (t["x1"] - t["x0"]) * n), 0]]


@pytest.mark.parametrize("what,x,z,classes", [
    ("Memorial Glade", -140, -115, {"lawn"}), ("Campanile Way", -120, 37, {"asphalt", "road"}),
    ("Upper Sproul, brick", -130, 280, {"brick"}), ("Dwinelle Plaza", -155, 150, {"asphalt"}),
    ("Esplanade, brick walk", -14, -44, {"brick"}), ("Esplanade, grass panel", -23, -52, {"lawn"}),
    ("Maxwell Field", 430, -40, {"turf"}), ("Underhill Field", 265, 570, {"aqua"}),
    ("Mining Circle pool", 72, -182, {"pool"}), ("Faculty Glade", 110, 55, {"lawn"}),
])
def test_known_places(baked, what, x, z, classes):
    assert surface_at(baked, x, z) in classes, what


def test_tiles_and_detail_agree(baked):
    d = baked["groundDetail"]
    assert len(d["axes"]) == 32
    assert all(len(g["lines"]) % 5 == 0 for g in d["paint"]) and sum(len(g["lines"]) for g in d["paint"]) > 5000
    for t in baked["ground"]:
        a = np.asarray(Image.open(OUT / t["surface"]))
        assert a.shape == (1024, 1024, 3) and a[..., 0].max() < 32 and a[..., 1].max() < 64 and a[..., 2].max() < 32
    assert sum(f["bytes"] for f in baked["files"] if f["path"].startswith("ground/")) < 8e6


def test_kerbs_run_along_a_drive_where_it_meets_planting_or_a_walk():
    from shapely.geometry import box

    layers = S.Layers()
    layers.drives = box(0, 10, 60, 16)
    layers.paving = (0, 0, [box(0, 10, 60, 16)])
    labels = np.full((60, 120), S.ID["lawn"], np.uint8)  # half-metre cells from (0, 0)
    labels[20:32] = S.ID["road"]
    labels[32:, 40:60] = S.ID["asphalt"]  # a path leads off at x 20..30
    (kerb,) = S.edging([], layers, Pavement(layers), labels, 0.0, 0.0, 0.5)
    v = np.reshape(kerb["lines"], (-1, 5))
    assert kerb["laid"] and set(v[:, 4]) == {S.KERB["width"]}
    inset = S.KERB["width"] / 2
    north, south = v[np.abs(v[:, 1] - 10 - inset) < 0.02], v[np.abs(v[:, 1] - 16 + inset) < 0.02]
    length = lambda q: np.hypot(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]).sum()
    assert 58 < length(north) < 61 and 46 < length(south) < 52
    assert not any(min(a, b) < 25 < max(a, b) for a, b in south[:, [0, 2]])


def test_kerbs_of_a_drive_stop_at_a_sidewalk_drawn_over_its_end():
    from shapely.geometry import box

    layers = S.Layers()
    layers.drives = box(0, 10, 60, 16)
    layers.paving = (0, 0, [box(0, 10, 60, 16)])
    labels = np.full((60, 120), S.ID["lawn"], np.uint8)
    labels[20:32] = S.ID["road"]
    labels[:, 80:] = S.ID["concrete"]  # the sidewalk from x 40 on
    (kerb,) = S.edging([], layers, Pavement(layers), labels, 0.0, 0.0, 0.5)
    v = np.reshape(kerb["lines"], (-1, 5))
    assert 36 < v[:, [0, 2]].max() < 42


def test_an_edging_course_follows_the_paving_inside_its_ring():
    from shapely.geometry import box

    layers = S.Layers()
    layers.paving = (0, 0, [box(0, 10, 60, 14)])
    labels = np.full((60, 120), S.ID["lawn"], np.uint8)
    labels[20:28] = S.ID["asphalt"]
    places = [{"place": "walk", "edging": [{"color": "8a5548", "width": 0.5, "ring": [[10, 0], [30, 0], [30, 30], [10, 30]]}]}]
    (course,) = S.edging(places, layers, Pavement(layers), labels, 0.0, 0.0, 0.5)
    v = np.reshape(course["lines"], (-1, 5))
    assert course["color"] == 0x8A5548 and set(np.round(v[:, 1], 2)) == {10.25, 13.75}
    assert 9 < v[:, [0, 2]].min() < 12 and 28 < v[:, [0, 2]].max() < 31


def test_a_bed_drawn_by_hand_ends_where_the_paving_begins():
    from shapely.geometry import box

    walk = box(0, 0, 40, 4)
    bed = S.beside(box(5, 5, 30, 12), walk)  # a metre short of the walk: filled
    assert abs(bed.bounds[1] - 4) < 0.05 and bed.intersection(walk).area < 0.2
    bed = S.beside(box(5, 3, 30, 12), walk)  # a metre over it: cut
    assert abs(bed.bounds[1] - 4) < 0.05
    island = box(10, 10, 14, 14)
    assert S.beside(island, box(0, 0, 40, 40)).equals(island)  # an island in a plaza stays


def test_the_edge_of_a_slanting_path_lies_where_it_was_drawn():
    """Read back as the shader does it (between two texels, by their distances), the edge of a path is straight to 2 cm."""
    from shapely.geometry import box

    from bake.groundmap import MARGIN

    cell, px = 0.5, 80
    strip = LineString([(2, 5), (38, 21.3)]).buffer(2.2, cap_style="flat")
    layers = S.Layers()
    layers.add("asphalt", [strip.buffer(1)], 20.0)
    layers.paving = (0, 1, [strip])
    layers.add("mulch", [box(26, 0, 29, 60)])  # a bed across it, drawn later
    n = px + 2 * MARGIN
    cv = S.ClassCanvas(np.full((200, 200), S.ID["lawn"], np.uint8), Grid(0, 0, cell, 200, 200), -MARGIN * cell, -MARGIN * cell, n * cell, n, SS)
    cv.layers(layers, lambda d: 3)
    raw, way = np.asarray(cv.cls), np.asarray(cv.dir)
    c = S.smooth_classes(raw, 0.3 * SS / cell)
    d = edge_distance(c, n, cell)[MARGIN:-MARGIN, MARGIN:-MARGIN]
    m = MARGIN * SS
    cls, dirs = c[m:-m, m:-m][SS // 2::SS, SS // 2::SS].copy(), way[m:-m, m:-m][SS // 2::SS, SS // 2::SS].copy()
    Pavement(layers).settle(cls, dirs, d, raw, way, cell / 2, cell / 2, cell, MARGIN, SS)
    on = cls == S.ID["asphalt"]
    j, i = np.nonzero(on[:, 1:] != on[:, :-1])
    f = d[j, i] / np.maximum(d[j, i] + d[j, i + 1], 1e-6)
    x, z = (i + 0.5 + f) * cell, (j + 0.5) * cell
    clear = (x > 5) & (x < 24) | (x > 31) & (x < 35)
    off = [abs(strip.exterior.distance(Point(a, b))) for a, b in zip(x[clear], z[clear])]
    assert len(off) > 40 and max(off) < 0.02
    assert set(dirs[on & (cls == S.ID["asphalt"])]) == {3}
    assert (cls[:, 54:57] != S.ID["asphalt"]).all()


def test_the_joint_between_a_walk_and_a_drive_lies_where_it_was_drawn():
    from shapely.geometry import box

    from bake.groundmap import MARGIN

    cell, px = 0.5, 80
    ground = box(-10, -10, 50, 50)
    for a, b, sets in (("road", "asphalt", ({"road"}, {"asphalt"})), ("asphalt", "concrete", ({"asphalt", "road"}, None))):
        strip = LineString([(2, 8), (38, 14.4)]).buffer(2.2, cap_style="flat")
        layers = S.Layers()
        layers.add(b, [ground])
        layers.add(a, [strip])
        layers.paving = (0, 2, [ground])
        n = px + 2 * MARGIN
        cv = S.ClassCanvas(np.full((200, 200), S.ID["lawn"], np.uint8), Grid(0, 0, cell, 200, 200), -MARGIN * cell, -MARGIN * cell, n * cell, n, SS)
        cv.layers(layers, lambda d: 0)
        raw, way = np.asarray(cv.cls), np.asarray(cv.dir)
        c = S.smooth_classes(raw, 0.3 * SS / cell)
        d = edge_distance(c, n, cell)[MARGIN:-MARGIN, MARGIN:-MARGIN]
        m = MARGIN * SS
        cls, dirs = c[m:-m, m:-m][SS // 2::SS, SS // 2::SS].copy(), way[m:-m, m:-m][SS // 2::SS, SS // 2::SS].copy()
        Pavement(layers, *sets).settle(cls, dirs, d, raw, way, cell / 2, cell / 2, cell, MARGIN, SS)
        on = cls == S.ID[a]
        assert set(np.unique(cls)) == {S.ID[a], S.ID[b]}
        i, j = np.nonzero(on[1:].T != on[:-1].T)
        z = (j + 0.5 + d[j, i] / np.maximum(d[j, i] + d[j + 1, i], 1e-6)) * cell
        x = (i + 0.5) * cell
        off = [strip.exterior.distance(Point(p)) for p in zip(x, z) if 4 < p[0] < 36]
        assert len(off) > 100 and max(off) < 0.02
