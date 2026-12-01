"""Shops (World.shops): categories, opening hours, wall faces, frontage split and the wall each shop fronts."""
import math
from types import SimpleNamespace

from shapely.geometry import LineString, Polygon

from bake.buildings import footprint_ccw_from_above
from bake.geo import Frame
from bake.osm import OSM
from bake.shops import bake_shops, category, colours, faces, front_range, ground_floor, parse_hours, partition, project

F = Frame(565273.88, 4191879.51)
BOX = (-300.0, 300.0, -300.0, 300.0)


def mk_osm(nodes: dict) -> OSM:
    els = []
    for nid, (x, z, tags) in nodes.items():
        lon, lat = F.xz_to_lonlat(x, z)
        els.append({"type": "node", "id": nid, "lon": float(lon), "lat": float(lat), "tags": tags})
    o = OSM({"elements": els})
    o.set_frame(F)
    return o


def test_category():
    assert category({"amenity": "cafe", "name": "Mezzo"}) == "cafe"
    assert category({"amenity": "cafe", "name": "Yi Fang Tea"}) == "tea"
    assert category({"amenity": "pub", "name": "Raleigh's Pub"}) == "bar"
    assert category({"shop": "books", "name": "Moe's Books"}) == "books"
    assert category({"shop": "something_new", "name": "X"}) == "service"
    assert category({"amenity": "library", "name": "Doe"}) is None
    assert category({"shop": "books"}) is None  # unnamed
    assert category({"shop": "vacant", "name": "X"}) is None


def test_ground_floor():
    assert ground_floor({})
    assert ground_floor({"level": "0"})
    assert ground_floor({"level": "1"})  # US mappers use 1 for the street floor
    assert ground_floor({"level": "0;1"})
    assert not ground_floor({"level": "2"})
    assert not ground_floor({"level": "-1"})


def test_colours_signature_and_palette():
    bg, fg, sig = colours("Walgreens", "Walgreens", "pharmacy", 7)
    assert sig and bg == 0xE31837 and fg == 0xFFFFFF
    assert colours("Peet's Coffee", None, "cafe", 1)[2]
    a = colours("Mezzo", None, "cafe", 1)
    b = colours("Mezzo", None, "cafe", 2)
    assert not a[2] and a[:2] != b[:2]


def test_parse_hours():
    h = parse_hours("Mo-Fr 11:00-22:00; Sa,Su 12:00-02:00")
    assert h[0] == [11.0, 22.0] and h[4] == [11.0, 22.0]
    assert h[5] == [12.0, 26.0] and h[6] == [12.0, 26.0]
    assert parse_hours("24/7") == [[0.0, 24.0]] * 7
    h = parse_hours("Tu-Su 08:30-15:00; Mo off")
    assert h[0] == 0 and h[1] == [8.5, 15.0]
    # wrap-around day range and split spans
    h = parse_hours("Fr-Mo 10:00-14:00,17:00-21:30")
    assert h[4] == [10.0, 21.5] and h[0] == [10.0, 21.5] and h[2] == 0
    assert parse_hours("10:00-18:00") == [[10.0, 18.0]] * 7
    assert parse_hours("Mo-Fr sunrise-sunset") is None
    assert parse_hours(None) is None


def test_faces_merge_and_outward_normals():
    # 20 x 10 m box with an extra point on its south side: four faces, normals pointing out
    poly = Polygon([(0, 0), (10, 0), (20, 0), (20, 10), (0, 10)])
    ring, _ = footprint_ccw_from_above(poly)
    fs = faces(ring)
    assert len(fs) == 4
    for f in fs:
        mx, mz = (f["a"][0] + f["c"][0]) / 2, (f["a"][1] + f["c"][1]) / 2
        out = (mx + f["n"][0] * 0.5, mz + f["n"][1] * 0.5)
        assert not poly.contains(Polygon([out, (out[0] + 0.01, out[1]), (out[0], out[1] + 0.01)]))
    long = [f for f in fs if abs(f["length"] - 20) < 1e-6]
    assert len(long) == 2


def test_partition_splits_and_drops_crowded():
    items = [{"t": 3.0, "w": 6.0, "k": "a"}, {"t": 9.0, "w": 6.0, "k": "b"}, {"t": 9.2, "w": 6.0, "k": "c"}, {"t": 11.5, "w": 5.0, "k": "d"}]
    out = partition(items, 24.0)
    keys = [o["k"] for o in out]
    assert "a" in keys and "d" in keys and len(out) == 3  # c is squeezed between b and d: dropped
    for a, b in zip(out, out[1:]):
        assert a["s1"] <= b["s0"] + 1e-9
    assert all(o["s0"] >= 0.35 - 1e-9 and o["s1"] <= 24 - 0.35 + 1e-9 for o in out)
    assert all(o["s1"] - o["s0"] >= 2.6 for o in out)
    # a lone shop is centred on its point and keeps its width
    one = partition([{"t": 12.0, "w": 6.0}], 30.0)[0]
    assert abs(one["s0"] - 9.0) < 1e-9 and abs(one["s1"] - 15.0) < 1e-9
    # near a corner it slides inward instead of shrinking
    one = partition([{"t": 1.0, "w": 6.0}], 30.0)[0]
    assert abs(one["s0"] - 0.35) < 1e-9 and abs(one["s1"] - 6.35) < 1e-9


def test_front_range_runs_to_close_corners():
    shops = [{"s0": 3.0, "s1": 9.0}, {"s0": 12.0, "s1": 18.0}]
    assert front_range(shops, 20.0) == (0.35, 20.0 - 0.35)
    assert front_range(shops, 60.0) == (0.35, 18.0)


def test_bake_shops_puts_shop_on_street_face():
    # building 20 x 12 m north of an east-west road (z = 20) and a party wall on its east side
    b0 = SimpleNamespace(index=0, id="w1", tags={"building": "retail"}, poly=Polygon([(0, 0), (20, 0), (20, 12), (0, 12)]))
    b1 = SimpleNamespace(index=1, id="w2", tags={"building": "retail"}, poly=Polygon([(20, 0), (32, 0), (32, 12), (20, 12)]))
    road = {"kind": "road", "line": LineString([(-50, 20), (80, 20)]), "name": "Durant Avenue", "hw": "residential"}
    osm = mk_osm({
        1: (5.0, 6.0, {"amenity": "cafe", "name": "Mezzo", "opening_hours": "Mo-Su 07:00-19:00", "addr:street": "Durant Avenue"}),
        2: (14.0, 5.0, {"shop": "books", "name": "Sleepy Cat Books"}),
        3: (15.0, 6.0, {"amenity": "cafe", "name": "Upstairs", "level": "2"}),
    })
    data, rep = bake_shops(osm, BOX, [b0, b1], [road], log=lambda m: None)
    assert rep["count"] == 3 - 1  # the upstairs one is left out
    assert rep["perStreet"] == {"Durant Avenue": 2}
    # both on building 0's south face (z = 12), normal pointing south (+z) toward the road
    fronts = data["fronts"]
    assert len(fronts) == 1
    fr = fronts[0]
    assert fr["b"] == 0 and abs(fr["a"][1] - 12) < 1e-6 and abs(fr["c"][1] - 12) < 1e-6
    assert abs(fr["n"][0]) < 1e-6 and fr["n"][1] > 0.99
    names = {s["name"]: s for s in data["list"]}
    mezzo = names["Mezzo"]
    assert mezzo["hours"][0] == [7.0, 19.0]
    # shop positions along the front: Mezzo (x = 5) is before the bookshop (x = 14) in the a -> c direction
    ax, cx = fr["a"][0], fr["c"][0]
    d = 1 if cx > ax else -1
    mx = ax + d * (mezzo["s0"] + mezzo["s1"]) / 2
    bx = ax + d * (names["Sleepy Cat Books"]["s0"] + names["Sleepy Cat Books"]["s1"]) / 2
    assert abs(mx - 5) < 1.5 and abs(bx - 14) < 1.5


def test_project():
    f = {"a": (0.0, 0.0), "d": (1.0, 0.0), "n": (0.0, 1.0)}
    t, off = project(f, 3.0, 2.0)
    assert math.isclose(t, 3.0) and math.isclose(off, 2.0)


def test_unnamed_fronts_on_commercial_streets(monkeypatch):
    import bake.shops as shops_mod

    monkeypatch.setattr(shops_mod, "COMMERCIAL_MIN", 1)
    b0 = SimpleNamespace(index=0, id="w1", tags={"building": "retail"}, poly=Polygon([(0, 0), (20, 0), (20, 12), (0, 12)]))
    b1 = SimpleNamespace(index=1, id="w2", tags={"building": "apartments"}, poly=Polygon([(20, 0), (32, 0), (32, 12), (20, 12)]))
    b2 = SimpleNamespace(index=2, id="w3", tags={"building": "house"}, poly=Polygon([(40, 0), (52, 0), (52, 12), (40, 12)]))
    b3 = SimpleNamespace(index=3, id="w4", tags={"building": "retail"}, poly=Polygon([(300, 0), (312, 0), (312, 12), (300, 12)]))
    road = {"kind": "road", "line": LineString([(-50, 20), (400, 20)]), "name": "Durant Avenue", "hw": "residential", "width": 10.0}
    osm = mk_osm({1: (5.0, 6.0, {"amenity": "cafe", "name": "Mezzo"})})
    data, rep = bake_shops(osm, (-500.0, 500.0, -500.0, 500.0), [b0, b1, b2, b3], [road], log=lambda m: None)
    plain = [f for f in data["fronts"] if f.get("plain")]
    # the apartment block next door gets an unnamed front; the house and the far block do not
    assert [f["b"] for f in plain] == [1]
    assert rep["plainFronts"] == {"Durant Avenue": 1}
    assert all(s["f"] < len(data["fronts"]) and not data["fronts"][s["f"]].get("plain") for s in data["list"])
