import json

import numpy as np
import pytest
from shapely.geometry import box

from bake import changes, config
from bake.buildings import Bldg, load_styles
from bake.colours import (BLACK, GAIN, KIND_ID, RoofLook, RoofPhoto, classify, load_kits, paint_shells, paint_walls, resolve_look,
                          resolve_looks, tidy, to_surface, wall_paint)
from bake.grids import Grid


def photo_of(areas, ground=(119, 116, 110), size=200):
    """A synthetic aerial (0.5 m cells, origin -size/4): `areas` = [(x0, z0, x1, z1, surface rgb, nir)]."""
    g = Grid(-size / 4, -size / 4, 0.5, size, size)
    to_photo = lambda c: np.asarray(c) / GAIN + BLACK  # noqa: E731
    img = np.zeros((size, size, 4), np.uint8)
    img[..., :3] = to_photo(ground)
    img[..., 3] = 110
    for x0, z0, x1, z1, rgb, nir in areas:
        i = lambda v: int(round((v + size / 4) / 0.5))  # noqa: E731
        img[i(z0):i(z1), i(x0):i(x1), :3] = np.clip(to_photo(rgb), 0, 255)
        img[i(z0):i(z1), i(x0):i(x1), 3] = nir
    return RoofPhoto(None, None, image=(img, g))


def rgb(c):
    return np.array([c >> 16 & 255, c >> 8 & 255, c & 255])


def test_calibration_puts_known_surfaces_where_they_belong():
    assert np.allclose(to_surface([210, 213, 218]), [232, 232, 230], atol=3)  # white membrane roofs
    assert np.allclose(to_surface([145, 152, 158]), [119, 116, 103], atol=3)  # sunlit asphalt
    assert np.allclose(to_surface([120, 131, 145]), [76, 76, 76], atol=1)  # dark composition shingle


def test_classify_and_tidy():
    assert classify([171, 92, 64], True) == "tile"
    assert classify([171, 92, 64], False) == "gravel"  # a flat roof has no clay tile
    assert classify([90, 130, 110], True) == "copper"
    assert classify([76, 76, 76], True) == "shingle"
    assert classify([232, 232, 228], False) == "membrane"
    white = tidy([250, 250, 250], "membrane")
    assert white.max() < 215  # no burnt-out roofs at noon
    for c in ([240, 120, 60], [220, 150, 130], [120, 50, 30]):  # tile stays in one family
        t = tidy(c, "tile")
        assert t[0] > 1.25 * t[1] > 1.2 * t[2] and 110 < t[0] < 180


def test_sample_looks_where_the_roof_appears():
    # the roof's white shows 0.165 * 20 = 3.3 m east of the building, a tree covers a corner
    P = photo_of([(3.3, 0, 23.3, 20, (230, 230, 226), 110), (3.3, 0, 9, 6, (60, 80, 40), 200)])
    r = P.sample(box(0, 0, 20, 20), 20.0)
    assert r.kind == "membrane" and r.conf > 0.7
    assert P.sample(box(-40, -40, -36, -38), 0.0).kind != "membrane"


def test_segment_cuts_a_roof_into_its_areas_without_gaps():
    P = photo_of([(0, 0, 40, 30, (225, 225, 220), 110), (24, 0, 40, 30, (128, 122, 112), 110)])
    poly = box(0, 0, 40, 30)
    parts = P.segment(poly, 0.0)
    assert sum(p.area for p, _ in parts) == pytest.approx(poly.area, abs=0.5)
    assert {k.kind for _, k in parts} == {"membrane", "gravel"}
    white = max(parts, key=lambda a: rgb(a[1].color).mean())
    assert white[0].area == pytest.approx(24 * 30, rel=0.08)


def test_one_colour_on_small_roofs():
    P = photo_of([(0, 0, 6, 10, (225, 225, 220), 110), (6, 0, 12, 10, (80, 80, 80), 110)])
    assert len(P.segment(box(0, 0, 12, 10), 0.0)) == 1


def test_paint_shells_keeps_the_roof_surface():
    P = photo_of([(0, 0, 40, 30, (225, 225, 220), 110), (24, 0, 40, 30, (128, 122, 112), 110)])
    pos = np.array([[0, 5, 0], [0, 5, 30], [40, 5, 30], [40, 5, 0], [0, 0, 0], [40, 0, 0]], np.float32)
    c = {"position": pos, "normal": np.tile([0, 1, 0], (6, 1)).astype(np.float32), "uv": pos[:, [0, 2]].copy(),
         "bid": np.zeros(6, np.uint16), "part": np.array([1, 1, 1, 1, 0, 0], np.uint8), "extra": np.arange(6, dtype=np.uint8),
         "index": np.array([0, 1, 2, 0, 2, 3, 4, 5, 5], np.uint32)}
    tints, main = paint_shells([c], P, lambda x, z: 5.0)
    t = c["index"].reshape(-1, 3)
    roof = c["part"][t[:, 0]] == 1
    Q = c["position"][t[roof]].astype(float)
    n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0])
    assert (n[:, 1] > 0).all() and n[:, 1].sum() / 2 == pytest.approx(1200, abs=1)
    assert np.allclose(Q[..., 1], 5, atol=0.02)
    assert len(c["extra"]) == len(c["position"]) == len(c["tint"])  # other per-vertex arrays follow
    assert (c["tint"][t[roof]] > 0).all() and (c["tint"][c["part"] == 0] == 0).all()
    assert tints[main[0]]["kind"] == KIND_ID["membrane"]


def test_a_curated_covering_wins_over_the_photo():
    P = photo_of([(0, 0, 40, 30, (128, 122, 112), 110)])
    pos = np.array([[0, 5, 0], [0, 5, 30], [40, 5, 30], [40, 5, 0]], np.float32)
    c = {"position": pos, "normal": np.tile([0, 1, 0], (4, 1)).astype(np.float32), "uv": pos[:, [0, 2]].copy(),
         "bid": np.zeros(4, np.uint16), "part": np.ones(4, np.uint8), "index": np.array([0, 1, 2, 0, 2, 3], np.uint32)}
    tints, main = paint_shells([c], P, lambda x, z: 5.0, known=lambda b: RoofLook(0xA7B8B3, "glass", 1.0))
    assert tints[main[0]]["kind"] == KIND_ID["glass"] and (c["tint"] == main[0]).all()


def test_walls_seen_from_the_side():
    # lean 0.165 at x = 0: a 24 m building shows a strip of its west wall 4 m wide; the roof starts east of it
    P = photo_of([(0, 0, 4, 30, (198, 176, 140), 110), (4, 0, 24, 30, (225, 225, 220), 110)])
    w = P.wall([(box(0, 0, 20, 30), 24.0)])
    assert np.allclose(rgb(w.color), [198, 176, 140], atol=6)
    assert P.wall([(box(0, 0, 20, 30), 6.0)]) is None  # strip too narrow
    trees = photo_of([(0, 0, 4, 30, (60, 80, 40), 200)])
    assert trees.wall([(box(0, 0, 20, 30), 24.0)]) is None
    a = Bldg("w1", {}, box(0, 0, 20, 30), eave=24.0, wall=0x112233)
    b = Bldg("w2", {}, box(0, 0, 20, 30), eave=24.0, wall=0x112233)
    assert paint_walls([a, b], P, {"w2": {}}) == 1  # curated walls stay
    assert a.wall != 0x112233 and a.wall_seen and b.wall == 0x112233


def test_wall_paint_refuses_shadows_and_glare():
    assert wall_paint(0x201810) is None
    assert wall_paint(0x2050E0) is None
    assert wall_paint(0x606468) is None  # dark grey: shade
    c = rgb(wall_paint(0xC8B48C))
    assert c.mean() > 180 and (c.max() - c.min()) / c.max() < 60 / 200 + 0.01  # paler, no more colourful than the photo
    grey = rgb(wall_paint(0xB2B4B6))
    assert grey[0] > grey[2] and grey.max() - grey.min() < 16  # haze taken off
    assert rgb(wall_paint(0x6B4A2F))[0] < 125  # brown shingle stays dark


# ---------------------------------------------------------------- styles.json

STYLES = json.loads((config.PIPELINE / "styles.json").read_text())


def test_every_curated_building_has_a_look_and_a_source():
    ids = [o for e in STYLES["buildings"] for o in e["osm"]]
    assert len(ids) == len(set(ids)) and len(STYLES["buildings"]) > 150
    for e in STYLES["buildings"]:
        assert e["source"] or e.get("photo"), e["name"]
        for k in ("wall", "roofColor", "trim", "base", "frame", "glass", "spandrel"):
            if e.get(k):
                assert len(e[k]) == 7 and int(e[k][1:], 16) >= 0, (e["name"], k)
        if e.get("kit"):
            k = resolve_look(e, STYLES["kits"])
            assert 0.9 < k["bay"] < 16 and 0 < k["ww"] < 1 and 0 <= k["wb"] <= k["wt"] <= 1, e["name"]


def test_bad_looks_are_refused():
    e = {"name": "x", "wall": "#ffffff", "kit": "nope"}
    with pytest.raises(ValueError):
        resolve_look(e, STYLES["kits"])
    with pytest.raises(ValueError):
        resolve_look({**e, "kit": "brick", "look": {"bey": 3}}, STYLES["kits"])


def test_newer_buildings_take_colours_from_changes_json():
    cs = changes.load()
    first = {c.osm[0] if c.osm else c.id for c in cs}
    rebuilt = {o for c in cs if c.action in ("add", "replace") for o in c.osm}
    assert set(STYLES["newer"]) <= first
    assert not rebuilt & {o for e in STYLES["buildings"] for o in e["osm"]}
    b = Bldg("w1024370045", {}, box(0, 0, 10, 10), name="Anchor House", wall=0x8B8B8E)
    table = resolve_looks([b], load_styles(), load_kits(), cs)
    trim = next(c.raw["trim"] for c in cs if c.id == "anchor-house")
    assert b.look == 0 and table[0]["trim"] == int(trim[1:], 16)


def test_roofs_past_the_edge_of_the_photo_look_like_the_rest_of_the_building():
    P = photo_of([(0, 0, 40, 30, (225, 225, 220), 110)])
    x1 = P.g.x0 + P.g.nx * P.g.cell
    quads = [(0, 40, 5.0), (x1 - 3, x1 + 40, 9.0)]  # one roof in plain view, one 3 m within the photo
    pos = np.array([p for a, b, y in quads for p in ([a, y, 0], [a, y, 30], [b, y, 30], [b, y, 0])], np.float32)
    c = {"position": pos, "normal": np.tile([0, 1, 0], (8, 1)).astype(np.float32), "uv": pos[:, [0, 2]].copy(),
         "bid": np.zeros(8, np.uint16), "part": np.ones(8, np.uint8), "index": np.array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], np.uint32)}
    tints, main = paint_shells([c], P, lambda x, z: 5.0)
    far = c["tint"][c["position"][:, 1] > 8]
    assert len(far) and (far == main[0]).all() and tints[main[0]]["kind"] == KIND_ID["membrane"]
