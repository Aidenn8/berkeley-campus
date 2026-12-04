"""Vegetation in the raw lidar points: how many returns sit at each height above the ground, per 1 m cell.

The surface model (highest return) only shows the top of the canopy. This pass counts returns per height band, so the
bake can see shrubs under trees, where a crown starts above its trunk, and tell leaves (pulses split into several
returns) from roofs, poles and awnings (one return per pulse). Cached: the point files are ~1 GB and don't change.
"""
import laspy
import numpy as np

from . import config
from .geo import Frame
from .grids import Grid
from .lidar import EPT, NOISE, box_merc

# Lower edges of the height bands (m above ground); the last band is open.
BANDS = (0.3, 0.7, 1.3, 2.0, 3.0, 5.0, 8.0, 12.0, 18.0, 26.0)


def _accumulate(ept: EPT, keys, frame: Frame, g: Grid, dtm: np.ndarray, shift, offset: float, out: dict):
    n = g.nz * g.nx
    for k in sorted(keys):
        las = laspy.read(ept.node_path(k))
        x, z = frame.merc_to_xz(np.asarray(las.x, np.float64), np.asarray(las.y, np.float64))
        cls = np.asarray(las.classification, np.uint8)
        ix, iz = g.index(x - shift[0], z - shift[1])
        ok = (ix >= 0) & (iz >= 0) & (ix < g.nx) & (iz < g.nz) & ~np.isin(cls, NOISE)
        if not ok.any():
            continue
        c = iz[ok] * g.nx + ix[ok]
        h = np.asarray(las.z, np.float32)[ok] + offset - dtm.reshape(-1)[c]
        multi = np.asarray(las.number_of_returns, np.uint8)[ok] > 1
        inten = np.asarray(las.intensity, np.float32)[ok]
        b = np.searchsorted(BANDS, h, side="right")  # 0 = below the first band (ground)
        np.add.at(out["bands"].reshape(-1), c * (len(BANDS) + 1) + b, 1)
        high = h > 2.0
        out["high"] += np.bincount(c[high], minlength=n)
        out["multi"] += np.bincount(c[high & multi], minlength=n)
        out["inten"] += np.bincount(c[high], weights=inten[high], minlength=n)


def vegetation(frame: Frame, g: Grid, dtm: np.ndarray, lidar_info: dict, log=print) -> dict:
    """bands (nz, nx, len(BANDS) + 1): returns per height band; multi (nz, nx): share of returns above 2 m that come from
    a split pulse; inten: their mean intensity. Uses the survey's alignment (report["lidar"])."""
    path = config.CACHE / "vegetation.npz"
    s = lidar_info["lidarShift"]
    stamp = np.array([s["dx"], s["dz"], lidar_info["primary"]["datumApplied"], g.nx, g.nz])
    if path.exists():
        d = np.load(path)
        if np.array_equal(d["stamp"], stamp):
            return {k: d[k] for k in ("bands", "multi", "inten")}
    n = g.nz * g.nx
    out = {"bands": np.zeros((g.nz, g.nx, len(BANDS) + 1), np.uint32), "high": np.zeros(n), "multi": np.zeros(n), "inten": np.zeros(n)}
    shift = (s["dx"], s["dz"])
    sources = [(EPT(config.EPT_PRIMARY), lidar_info["primary"]["datumApplied"])]
    if "fill" in lidar_info:
        sources.append((EPT(config.EPT_FILL), lidar_info["fill"]["datumApplied"]))
    done = None
    for ept, off in sources:
        part = {k: np.zeros_like(v) for k, v in out.items()}
        _accumulate(ept, ept.nodes(box_merc(), config.EPT_MAX_DEPTH), frame, g, dtm, shift, off, part)
        seen = part["bands"].sum(-1) > 0
        use = seen if done is None else seen & ~done  # the second source only where the first has nothing
        out["bands"][use] = part["bands"][use]
        for k in ("high", "multi", "inten"):
            out[k][use.reshape(-1)] = part[k][use.reshape(-1)]
        done = seen if done is None else done | seen
        log(f"  {ept.name}: returns by height in {int(use.sum())} cells")
    hi = np.maximum(out["high"], 1)
    res = {"bands": np.minimum(out["bands"], 65535).astype(np.uint16), "multi": (out["multi"] / hi).reshape(g.shape).astype(np.float32),
           "inten": (out["inten"] / hi).reshape(g.shape).astype(np.float32)}
    np.savez_compressed(path, stamp=stamp, **res)
    return res
