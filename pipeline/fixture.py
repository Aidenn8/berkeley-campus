"""Writes the tiny test world used by the TypeScript decoder test (src/data/fixtures/tiny/), through the
same writer as the real build, plus expected.json with the values the decoder must reproduce.

    cd pipeline && uv run python fixture.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import LineString, Polygon

sys.path.insert(0, str(Path(__file__).resolve().parent))

from bake import config  # noqa: E402
from bake.buildings import MAT, Bldg  # noqa: E402
from bake.geo import Frame  # noqa: E402
from bake.grids import Grid  # noqa: E402
from bake.shells import bake_all  # noqa: E402
from bake.world import write_world  # noqa: E402

OUT = config.REPO / "src" / "data" / "fixtures" / "tiny"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ground").mkdir(exist_ok=True)
    frame = Frame(565273.88, 4191879.51)
    grid = Grid(-10.0, -8.0, 1.0, 21, 17)
    xs, zs = grid.centers()
    X, Z = np.meshgrid(xs, zs)
    dtm = (80 + 0.05 * X + 0.02 * Z + 0.7 * np.sin(X / 3.0) * np.cos(Z / 4.0)).astype(np.float32)
    og = Grid(-300.0, -300.0, 60.0, 11, 11)
    OX, OZ = np.meshgrid(*og.centers())
    outer = np.where(OX < -150, -6.0, 60 + 0.1 * OX).astype(np.float32)
    bounds = (-10.0, 10.0, -8.0, 8.0)
    flat = Bldg("w1", {"building": "university"}, Polygon([(-8, 6), (-2, 6), (-2, 1), (-8, 1)]), "Flat Hall")
    flat.base, flat.eave, flat.top, flat.roof, flat.levels = 79.5, 91.5, 91.5, "flat", 3
    flat.mat, flat.wall, flat.roof_color = "concrete", 0xBDB7AB, 0x8C8984
    hip = Bldg("w2", {"building": "university"}, Polygon([(1, -6), (9, -6), (9, -1), (1, -1)]), "Hip Hall")
    hip.base, hip.eave, hip.roof, hip.slope, hip.levels = 80.0, 88.0, "hipped", 0.6, 2
    hip.top = 88.0 + 0.6 * 2.5
    hip.mat, hip.wall, hip.roof_color = "granite", 0xD9D3C4, 0xA5563C
    kept = [flat, hip]
    for i, b in enumerate(kept):
        b.index = i
    chunks, tops = bake_all(kept, MAT)
    tx = np.array([-5.0, 0.5, 6.25])
    tz = np.array([-4.0, 3.0, 5.5])
    ty = np.array([79.2, 80.1, 80.6])
    th = np.array([12.5, 30.0, 8.2])
    tr = np.array([4.0, 6.5, 2.3])
    tsp = np.array([0, 2, 4], np.uint8)
    Image.new("RGB", (4, 4), (134, 181, 82)).save(OUT / "ground" / "ground_0_0.webp", "WEBP", lossless=True)
    tiles = [{"file": "ground_0_0.webp", "x0": -10.0, "z0": -8.0, "x1": 10.0, "z1": 12.0}]
    pts = {"lamps": [(1.5, 2.5)], "benches": [{"x": 0.0, "z": 0.0, "yaw": 1.2}], "fountains": [{"x": 3.0, "z": 3.0, "r": 2.0, "name": "Test Fountain"}],
           "bikeRacks": []}
    creek = [{"id": "w9", "name": "Test Creek", "line": LineString([(-10, 7), (0, 6.5), (10, 7.5)]), "width": 2.5}]
    pond = [{"id": "w8", "kind": "pool", "name": "Test Pool", "poly": Polygon([(4, 4), (6, 4), (6, 6), (4, 6)]), "level": 79.85}]
    plist = [{"kind": "footway", "width": 2.5, "line": LineString([(-10, 0), (10, 0)]), "name": "Test Walk", "tags": {}},
             {"kind": "road", "width": 10.0, "line": LineString([(0, -8), (0, 8)]), "name": None, "tags": {}}]
    places = [{"id": "test-place", "name": "Test Place", "caption": "Built 1914", "kind": "building", "center": [-5.0, 3.5],
               "radius": 10.0, "buildings": [0], "berkeleyTime": True, "source": "https://example.org/"}]
    spawn = {"x": 0.0, "z": 7.0, "yaw": 0.0}
    traffic = {
        "nodes": [{"x": -8.0, "z": 0.0, "y": 80.2, "control": "signal"}, {"x": 8.0, "z": 0.0, "y": 80.9, "control": "stop"},
                  {"x": 0.0, "z": 7.5, "y": 80.55, "control": "none"}],
        "edges": [{"a": 0, "b": 1, "points": [[-8.0, 0.0], [0.0, 0.5], [8.0, 0.0]], "lanesAB": 2, "lanesBA": 1,
                   "speed": 11.2, "kind": "major", "width": 12.5, "name": "Fixture Avenue", "parkingAB": True,
                   "parkingBA": False},
                  {"a": 1, "b": 2, "points": [[8.0, 0.0], [0.0, 7.5]], "lanesAB": 1, "lanesBA": 0, "speed": 6.7,
                   "kind": "service", "width": 5.5, "name": None, "parkingAB": False, "parkingBA": False}],
        "crossings": [{"x": -4.0, "z": 0.3, "edge": 0, "t": 0.25, "signal": True, "width": 3.0},
                      {"x": 4.0, "z": 0.3, "edge": 0, "t": 0.75, "signal": False, "width": 2.4, "paint": "bars"}],
        "busStops": [{"x": 0.0, "z": 6.6, "edge": 0, "t": 0.5, "name": "Fixture Stop"}],
        "busRoutes": [{"ref": "51B", "edges": [0, 1], "reversed": [False, False], "stops": [0]}],
        "ped": {"nodes": np.array([-9.0, 80.1, -6.5, 9.0, 81.0, -6.5, 9.3, 81.05, 6.2, -9.2, 80.2, 6.4], np.float32),
                "edges": np.array([2, 3, 0, 1, 3, 0, 1, 2], np.uint32), "kind": np.array([3, 5, 0, 4], np.uint8)},
        "entrances": [{"x": -5.0, "z": 1.0, "building": 0, "yaw": 3.1416, "main": True},
                      {"x": 5.0, "z": -1.0, "building": 1, "yaw": -1.2, "main": False}],
    }
    details = {
        "hedges": [{"points": [[-9.0, 7.0], [-2.0, 7.0]], "height": 1.2}],
        "beds": [{"ring": [[1.0, 1.0], [3.0, 1.0], [3.0, 3.0]], "kind": "flowers"}],
        "trashCans": [[1.5, -2.0]],
        "signs": [{"x": 7.0, "z": 1.5, "yaw": 0.5, "kind": "stop"},
                  {"x": -7.0, "z": 1.5, "yaw": 0.0, "kind": "street-name", "text": "Fixture Avenue / Test Lane"}],
        "artwork": [{"x": 2.0, "z": -3.0, "name": "Test Bear"}],
    }
    from bake.features import box_polygon

    rep = write_world(OUT, frame=frame, bounds=bounds, grid=grid, dtm=dtm, og=og, outer=outer, tiles=tiles, kept=kept,
                      chunks=chunks, tree_arrays=(tx, tz, ty, th, tr, tsp), pts=pts, creek_list=creek, pond_list=pond,
                      plist=plist, places=places, spawn=spawn, clip=box_polygon(bounds).buffer(1), version="fixture",
                      traffic=traffic, details=details)
    expected = {
        "terrain": {"nx": grid.nx, "nz": grid.nz, "data": [round(float(v), 4) for v in dtm.ravel()]},
        "outer": {"nx": og.nx, "nz": og.nz, "data": [round(float(v), 4) for v in outer.ravel()]},
        "shells": [{"vertices": int(len(c["position"])), "indices": int(len(c["index"])),
                    "position": [round(float(v), 4) for v in c["position"].ravel()],
                    "normal": [round(float(v), 4) for v in c["normal"].ravel()],
                    "uv": [round(float(v), 4) for v in c["uv"].ravel()],
                    "part": c["part"].tolist(), "bid": c["bid"].tolist(), "mat": c["mat"].tolist(),
                    "index": c["index"].tolist()} for c in chunks],
        "trees": {"x": tx.tolist(), "z": tz.tolist(), "y": ty.tolist(), "height": th.tolist(), "radius": tr.tolist(),
                  "species": tsp.tolist()},
        "tops": {str(k): round(v, 4) for k, v in tops.items()},
        "traffic": {**{k: v for k, v in traffic.items() if k != "ped"},
                    "ped": {"nodes": [round(float(v), 4) for v in traffic["ped"]["nodes"]],
                            "edges": traffic["ped"]["edges"].tolist(), "kind": traffic["ped"]["kind"].tolist()}},
        "details": details,
        "files": rep["files"],
    }
    (OUT / "expected.json").write_text(json.dumps(expected))
    print("fixture written:", rep["files"])


if __name__ == "__main__":
    main()
