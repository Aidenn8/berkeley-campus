"""Blocks of flats by type (lots.py): addresses, the city's lists, years and what photos say."""
from types import SimpleNamespace

from shapely.geometry import Polygon, box

from bake.lots import addresses, assign_types, flats_type, soft_addresses, streets_key


def test_addresses_in_lists_and_parcels():
    assert streets_key("Blake Street") == streets_key("BLAKE ST") == streets_key("BLAKE ST BERKELEY 94704") == "BLAKE"
    assert streets_key("Le Conte Ave") == "LECONTE"
    assert addresses("2325-2331 BLAKE ST (2503 DANA ST)") == [("BLAKE", 2325, 2331), ("DANA", 2503, 2503)]
    assert addresses("3179-85 COLLEGE AVE") == [("COLLEGE", 3179, 3185)]
    assert addresses("2415 COLLEGE AVE BERKELEY 94704") == [("COLLEGE", 2415, 2415)]
    assert addresses("") == [] and addresses(None) == []
    assert len(soft_addresses()) > 200


def test_types_by_list_year_roof_and_height():
    assert flats_type(3, 9, False, False, True, 0.9) == "dingbat"
    assert flats_type(3, 9, False, False, True, 0.9, year=1926) != "dingbat"  # an old block with an open front
    assert flats_type(3, 9, False, False, False, 0.1, year=1999) == "infill"
    assert flats_type(3, 9, False, False, False, 0.9, year=1962) == "dingbat"
    assert flats_type(3, 9, False, False, False, 0.9, year=1948) == "fifties"
    assert flats_type(3, 9, True, False, False, 0.5, year=1912) == "revival"
    assert flats_type(3, 9, False, True, False, 0.5) == "medit"
    assert flats_type(8, 25, False, False, False, 0.1) == "infill"
    low = [flats_type(3, 9, False, False, False, i / 100) for i in range(100)]
    assert 30 < low.count("prewar") < 55 and 30 < low.count("fifties") < 55 and 5 < low.count("infill") < 25


def block(i, x, **o):
    return SimpleNamespace(**{"index": i, "id": f"w{i}", "name": None, "tags": {"building": "apartments"}, "poly": box(x, 0, x + 15, 20), "base": 50.0, "eave": 59.0,
                              "levels": 3, "roof": "flat", "wall": 0x123456, "mat": "generic", **o})


def test_assign_types():
    lots = [("7200", "2400 BLAKE ST BERKELEY 94704", box(0, -2, 18, 24)), ("1100", "2406 BLAKE ST BERKELEY 94704", box(20, -2, 38, 24)),
            ("7200", "2410 BLAKE ST", box(40, -2, 58, 24)), ("7200", "2416 BLAKE ST", box(60, -2, 78, 24)), ("7700", "2420 BLAKE ST", box(80, -2, 98, 24))]
    house = block(1, 20, tags={"building": "house"})
    seen = block(2, 40, wall_seen=True)
    photo = block(3, 60, tags={"building": "yes"})
    school = block(4, 80, tags={"building": "school"})
    kept = [block(0, 0), house, seen, photo, school]
    styles = {"w3": {"flats": "dingbat", "parts": "garage gallery"}}
    years = [(1925, Polygon(kept[2].poly.exterior.coords))]
    n = assign_types(kept, lots, [("BLAKE", 2398, 2402)], styles, log=lambda m: None, years=years)
    assert kept[0].type == "dingbat" and kept[0].soft and kept[0].mat == "stucco"
    assert kept[0].auto_look["kit"] == "flats-parking" and kept[0].wall != 0x123456
    assert not hasattr(house, "type") and not hasattr(school, "type")
    assert seen.year == 1925 and seen.type in ("medit", "prewar") and seen.wall == 0x123456  # the photo's colour stays
    assert photo.type == "dingbat" and photo.parts == "garage gallery" and not hasattr(photo, "auto_look")
    assert n["onCityList"] == 1 and n["yearKnown"] == 1 and n["fromPhotos"] == 1


def test_houses_from_photos_keep_their_colour():
    b = block(0, 0, tags={"building": "house"})
    assign_types([b], [("1100", "", box(0, -2, 18, 24))], [], {"w0": {"house": "victorian"}}, log=lambda m: None)
    assert b.house == "victorian" and b.wall_seen
