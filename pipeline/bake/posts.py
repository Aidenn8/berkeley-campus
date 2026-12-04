"""Lamp posts in the raw lidar points, also between and under trees.

The half-metre height map (lamps.posts) only shows a post that stands clear of any crown. The points themselves (about 15 a
square metre, several returns a pulse) show the head of a lantern 4.0 to 5.5 m up as a knot of dark returns a hand wide with
nothing beside it, and often the post under it. This takes minutes, so what it finds is kept in posts.json:

    uv run python -m bake.posts
"""
import json

import numpy as np
from scipy.spatial import cKDTree

from . import config

PATH = config.PIPELINE / "posts.json"
HEAD = (4.0, 5.45)  # m over the ground: a lantern's head
DARK = 32000  # lidar brightness: cast iron under this, leaves over it


def load(path=PATH) -> np.ndarray:
    """(n, 2) world positions."""
    return np.array(json.loads(path.read_text())["posts"], float).reshape(-1, 2) if path.exists() else np.zeros((0, 2))


def find(p: np.ndarray) -> np.ndarray:
    """(x, z) of the lantern posts among points (x, z, height over the ground, brightness)."""
    q = p[(p[:, 2] > HEAD[0]) & (p[:, 2] < HEAD[1])]
    body = p[(p[:, 2] > 1.5) & (p[:, 2] < 8)]
    if not len(q):
        return np.zeros((0, 2))
    t, tb = cKDTree(q[:, :2]), cKDTree(body[:, :2])
    dark = q[q[:, 3] < DARK]
    if not len(dark):
        return np.zeros((0, 2))
    knot = t.query_ball_point(dark[:, :2], 0.3)
    n = np.array([len(i) for i in knot])
    ok = np.flatnonzero((n >= 2) & (t.query_ball_point(dark[:, :2], 1.1, return_length=True) - n <= 2))
    seeds, used, out = cKDTree(dark[ok, :2]) if len(ok) else None, np.zeros(len(ok), bool), []
    for k in np.argsort(-n[ok], kind="stable"):
        if used[k]:
            continue
        used[seeds.query_ball_point(dark[ok[k], :2], 1.2)] = True
        c = q[knot[ok[k]], :2].mean(0)
        a = body[tb.query_ball_point(c, 1.2)]
        d = np.hypot(*(a[:, :2] - c).T)
        post = ((d < 0.35) & (a[:, 2] < HEAD[0])).sum()
        if ((d > 0.45).sum() <= 4) and not ((d < 0.5) & (a[:, 2] > HEAD[1])).any() and (n[ok[k]] >= 4 or post >= 2):
            out.append(c)
    return np.array(out).reshape(-1, 2)


def points(frame, grid, dtm, area, shift) -> np.ndarray:
    """Every return 0.4 to 8 m over the ground inside `area` (a polygon in world metres)."""
    import laspy
    import shapely

    from .lidar import EPT, box_merc

    x0, z0, x1, z1 = area.bounds
    ept, out = EPT(config.EPT_PRIMARY), []
    shapely.prepare(area)
    for k in sorted(ept.nodes(box_merc(), config.EPT_MAX_DEPTH)):
        if not ept.node_path(k).exists():
            continue
        las = laspy.read(ept.node_path(k))
        x, z = frame.merc_to_xz(np.asarray(las.x, np.float64), np.asarray(las.y, np.float64))
        x, z = x - shift[0], z - shift[1]
        m = np.flatnonzero((x > x0) & (x < x1) & (z > z0) & (z < z1))
        if not len(m):
            continue
        i = np.clip(np.round((x[m] - grid.x0) / grid.cell).astype(int), 0, grid.nx - 1)
        j = np.clip(np.round((z[m] - grid.z0) / grid.cell).astype(int), 0, grid.nz - 1)
        h = np.asarray(las.z, np.float64)[m] - dtm[j, i]
        ok = (h > 0.4) & (h < 8)
        ok[ok] = shapely.contains_xy(area, x[m][ok], z[m][ok])
        out.append(np.c_[x[m][ok], z[m][ok], h[ok], np.asarray(las.intensity, np.float64)[m][ok]].astype(np.float32))
    return np.concatenate(out)


def main():
    from .features import campus_area
    from .geo import Frame
    from .grids import core_grid
    from .osm import OSM, fetch_osm

    report = json.loads((config.PIPELINE / "report.json").read_text())
    o = json.loads((config.REPO / "public/data/world.json").read_text())["meta"]["origin"]
    frame = Frame.from_lonlat(o["lon"], o["lat"])
    osm = OSM(fetch_osm())
    osm.set_frame(frame)
    s = report["lidar"]["lidarShift"]
    p = points(frame, core_grid(frame), np.load(config.CACHE / "dtm.npy"), campus_area(osm), (s["dx"], s["dz"]))
    at = find(p)
    at = at[np.lexsort((at[:, 1], at[:, 0]))]
    PATH.write_text(json.dumps({"about": "Lantern posts on campus in the lidar survey of 2021 (x, z in world metres), found by bake/posts.py",
                                "posts": [[round(float(a), 2), round(float(b), 2)] for a, b in at]}, separators=(",", ":")).replace("],[", "],\n[") + "\n")
    print(len(at), "posts")


if __name__ == "__main__":
    main()
