import copy
import json

import pytest

from bake import changes as C
from bake.geo import Frame

FRAME = Frame.from_lonlat(-122.2578, 37.87206)
RAW = json.loads(C.PATH.read_text())


def test_file_is_valid_and_lands_in_the_box():
    cs = C.load(FRAME)
    assert len(cs) >= 3
    for c in cs:
        for p in c.parts:
            x0, z0, x1, z1 = p.poly.bounds
            assert -1200 < x0 < x1 < 1500 and -900 < z0 < z1 < 1100
            assert p.poly.area > 4
            assert x1 - x0 < 300 and z1 - z0 < 300


def test_big_new_buildings_are_there_with_drawn_heights():
    by = {c.id: c for c in C.load(FRAME)}
    top = lambda i: max(p.hi for p in by[i].parts)
    assert top("gateway") == pytest.approx(91 * 0.3048, abs=0.3)  # 91 ft in the EIR addendum
    assert top("undergraduate-academic-building") == pytest.approx(72 * 0.3048, abs=0.3)
    a = by["anchor-house"]
    # 170 ft 6 in above the sidewalk at University and Oxford (63.2 m in the lidar ground)
    assert a.ground + top("anchor-house") == pytest.approx(63.2 + 170.5 * 0.3048, abs=0.5)


def test_stacked_parts_do_not_float():
    """Anything overhead has another part within reach below it; only a bridge hangs between two other buildings."""
    for c in C.load(FRAME):
        for p in c.parts:
            if p.lo > 0.5 and not p.open and not p.what.startswith("bridge "):
                assert any(q is not p and q.hi >= p.lo - 0.3 and q.lo < p.lo and q.poly.buffer(1.5).intersects(p.poly)
                           for q in c.parts), f"{c.id}: {p.what}"


def test_lookups():
    cs = C.load()
    assert "w1024370045" in C.gone(cs)
    assert C.names(cs)["w1460053154"] == "Undergraduate Academic Building"


@pytest.mark.parametrize("edit", [
    lambda e: e.update(action="paint"),
    lambda e: e.update(colour="#fff"),
    lambda e: e.update(wall="#ABC"),
    lambda e: e.update(sources=[]),
    lambda e: e.update(parts=[]),
    lambda e: e.pop("ground"),
    lambda e: e["parts"][0].update(height=500),
    lambda e: e["parts"][0].update(outline=[[-122.2, 37.8], [-122.21, 37.8], [-122.2, 37.81]]),
    lambda e: e.update(osm=["24025044"]),
])
def test_mistakes_are_caught(edit):
    d = copy.deepcopy(RAW)
    edit(d["changes"][0])
    with pytest.raises(ValueError):
        C.parse(d)


def test_an_outline_has_one_owner():
    d = copy.deepcopy(RAW)
    d["changes"].append({"id": "twice", "action": "remove", "status": "demolished", "confidence": "low",
                         "osm": [d["changes"][0]["osm"][0]], "sources": ["https://example.org"]})
    with pytest.raises(ValueError):
        C.parse(d)


def test_roof_coverings_go_on_the_parts_that_have_them():
    import numpy as np
    from types import SimpleNamespace as NS

    from shapely.geometry import box

    raw = copy.deepcopy(next(e for e in RAW["changes"] if e["id"] == "gateway"))
    c = C.parse({"asOf": "2026-12-03", "changes": [raw]})[0]
    k = next(i for i, p in enumerate(c.parts) if p.roof_kind == "paving")
    low, high = box(0, 0, 10, 10), box(10, 0, 20, 10)
    b = NS(id=c.osm[0], index=7, zones=[NS(poly=low, eave=90.0, top=90.0, fit={"part": k}),
                                        NS(poly=high, eave=96.0, top=96.0, fit={"part": next(i for i, p in enumerate(c.parts) if not p.roof_kind)})])
    # a wall of the building, its two roofs, and a roof of the neighbour
    pos = np.array([[0, 80, 0], [10, 80, 0], [10, 90, 0], [0, 90, 0], [10, 90, 0], [10, 90, 10],
                    [10, 96, 0], [20, 96, 0], [20, 96, 10], [1, 90, 1], [3, 90, 1], [3, 90, 3]], float)
    chunk = {"position": pos, "index": np.arange(12), "bid": np.array([7] * 9 + [8] * 3),
             "part": np.array([0, 0, 0] + [1] * 9), "tint": np.zeros(12, np.uint16)}
    tints = [{"color": 0, "kind": 0}]
    assert C.tint_roofs([chunk], [b], [c], tints) == 1
    assert chunk["tint"].tolist() == [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0]
    assert tints[1] == {"color": 0xb98a78, "kind": 10}
