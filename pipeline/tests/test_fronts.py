"""Street walls described from photos (fronts.json): the pieces, and the file itself."""
import json

import pytest

from bake import config
from bake.fronts import EAVE, build_face, height, load_fronts, outline, store_style
from bake.shops import CATEGORIES


def test_heights_count_from_the_sidewalk_or_the_top_of_the_wall():
    assert height(3.5) == 3.5
    assert height("e") == EAVE and height("e-1.2") == EAVE - 1.2 and height("e+0.5") == EAVE + 0.5
    with pytest.raises(ValueError):
        height("3 m")


def test_outlines_stand_on_their_base():
    for name in ("mission", "arch", "segment", "gable", "step", "scallop", "flare", "ogee"):
        pts = outline(name)
        assert abs(pts[0][1]) < 1e-9 and abs(pts[-1][1]) < 1e-9
        assert abs(max(y for _, y in pts) - 1) < 1e-6
        assert all(abs(x) < 1.0001 for x, _ in pts)
        for (x, y), (x2, y2) in zip(pts, reversed(pts)):  # the same on both sides
            assert abs(x + x2) < 1e-6 and abs(y - y2) < 1e-6
    with pytest.raises(ValueError):
        outline("swirl")


def test_pieces_stay_on_the_face():
    parts = [
        {"k": "band", "y": "e-0.5", "h": 0.3, "o": 0.2, "c": "#ffffff", "dentils": 0.1},
        {"k": "windows", "n": 4, "y": [4.0, 5.5], "w": 1.2, "bars": 2, "sill": "#cccccc"},
        {"k": "piers", "at": [0.0, -0.0, 6.0, -0.3], "y": [0, 5], "w": 0.6, "c": "#aaaaaa", "cap": "#ffffff"},
        {"k": "bay", "at": 5.0, "w": 2.6, "d": 0.8, "cant": 0.6, "y": [4.0, "e-1"], "floors": 2, "c": "#dddddd"},
        {"k": "balcony", "at": [9.0], "y": [4.0], "w": 2.4, "c": "#dddddd", "solid": 1},
        {"k": "tile", "y": "e+0.1", "brackets": "#553322"},
        {"k": "sign", "at": 7.0, "y": 6.0, "h": 0.5, "t": "NAME", "fg": "#ffffff"},
        {"k": "quad", "pts": [[1, 2, 0.1], [2, 2, 0.1], [2, "e", 0.1], [1, "e", 0.1]], "c": "#6f4a35", "finish": 3},
    ]
    f = build_face(16.0, 10.0, parts)
    for k in ("boxes", "fine"):
        v = f[k]
        assert len(v) % 7 == 0
        for i in range(0, len(v), 7):
            s, y0, y1, w, o0, o1, c = v[i:i + 7]
            assert -0.6 < s - w / 2 and s + w / 2 < 16.6
            assert y1 > y0 and o1 > o0 and 0 <= c < 2 << 24
    assert len(f["quads"]) % 13 == 0
    assert any(c >> 24 == 3 for c in f["quads"][12::13]) and any(c >> 24 == 2 for c in f["quads"][12::13])  # shingles, glass
    assert [s["t"] for s in f["signs"]] == ["NAME"] and f["signs"][0]["m"] == 2


def test_unknown_pieces_and_fields_are_refused():
    with pytest.raises(ValueError):
        build_face(10.0, 8.0, [{"k": "mural", "y": [0, 3]}])
    with pytest.raises(ValueError):
        store_style({"logo": "x"})


def test_the_file_names_its_sources_and_builds():
    plan = load_fronts()
    assert len(plan["buildings"]) >= 45
    for osm, e in plan["buildings"].items():
        assert osm[0] in "wr" and osm[1:].isdigit()
        assert e["name"] and e["src"], osm
        for key, face in e["faces"].items():
            f = build_face(20.0, 10.0, face.get("parts", []))
            assert not face.get("clear") or f, (osm, key)
            # nothing between the sidewalk and the wall top may be mistaken for a height half way up to 1000
            ys = [q for i, q in enumerate(f.get("quads", [])) if i % 13 in (1, 4, 7, 10)] + [y for p in f.get("polys", []) for y in p["p"][1::2]]
            assert all(y < 60 or y > EAVE - 60 for y in ys), (osm, key)
            store_style(face.get("store", {}))
            for u in face.get("units", []):
                assert u["w"] > 0
                assert u.get("cat") in (None, *CATEGORIES)
                store_style({**face.get("store", {}), **u.get("store", {})})
    for t in plan["tenants"]:
        assert t["st"] and t["no"] and t["src"] and (t.get("name") or t.get("closed"))


def test_the_file_stays_small():
    assert len(json.dumps(json.loads((config.PIPELINE / "fronts.json").read_text()))) < 1_600_000
