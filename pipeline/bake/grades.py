"""Ground that was dug out or built up round buildings finished after the 2021 lidar (pipeline/grades.json)."""
import json

import numpy as np
import shapely
from scipy.interpolate import LinearNDInterpolator
from shapely.geometry import Polygon

from . import config
from .grids import Grid

GRADES = config.PIPELINE / "grades.json"
STEP = 2.0  # spacing of the points along the ring that hold the surveyed ground (m)


def load(path=GRADES) -> list:
    out = json.loads(path.read_text())["grades"]
    for e in out:
        e["poly"] = Polygon(e["ring"])
        if not e["poly"].is_valid:
            raise ValueError(f"grades.json: ring of {e['place']!r} crosses itself")
    return out


def regrade(dtm: np.ndarray, g: Grid, grades: list | None = None) -> np.ndarray:
    """The ground with every area of grades.json replaced by a surface through its points."""
    out = dtm.copy()
    for e in load() if grades is None else grades:
        keep = {tuple(p[:2]): p[2] for p in e.get("keep", [])}
        ring = [tuple(p) for p in e["ring"]]
        pts = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            n = max(1, int(np.ceil(np.hypot(b[0] - a[0], b[1] - a[1]) / STEP)))
            for t in np.arange(n) / n:
                x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                if a in keep and b in keep:
                    y = keep[a] + (keep[b] - keep[a]) * t
                elif t == 0 and a in keep:
                    y = keep[a]
                else:
                    y = float(g.sample(dtm, x, z))
                pts.append((x, z, y))
        pts = np.array(pts + [tuple(p) for p in e["at"]], float)
        x0, z0, x1, z1 = e["poly"].bounds
        (i0, i1), (j0, j1) = g.index(np.array([x0, x1]), np.array([z0, z1]))
        xs, zs = g.centers()
        s = np.s_[max(j0, 0):j1 + 1, max(i0, 0):i1 + 1]
        X, Z = np.meshgrid(xs[s[1]], zs[s[0]])
        inside = shapely.contains_xy(e["poly"], X, Z)
        h = LinearNDInterpolator(pts[:, :2], pts[:, 2])(X, Z)
        out[s] = np.where(inside & np.isfinite(h), h, out[s])
    return out.astype(dtm.dtype)
