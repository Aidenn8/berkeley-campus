"""
What the ground is made of, as far as the sources show it, on the half-metre grid `core.sub(2)` (the ground map's
own texels): the aerial image averaged to 0.5 m, and the lidar's 1064 nm brightness of the ground itself, which works
in shade and between the leaves of a tree as well (plants and pale concrete reflect strongly, asphalt weakly).
"""
import numpy as np
from scipy import ndimage

from . import config, imagery
from .geo import Frame
from .grids import Grid
from .lidar import EPT, GROUND, box_merc


def lidar_brightness(frame: Frame, fine: Grid, shift=(1.15, 0.15), log=print) -> tuple[np.ndarray, np.ndarray]:
    """(mean intensity of undivided ground returns, their number) per 0.5 m cell. Pulses that a leaf has already
    weakened (return 2 of 3 ...) are left out: they make every surface look dark. Cached."""
    path = config.CACHE / f"ground_intensity_d{config.EPT_MAX_DEPTH}.npz"
    if path.exists():
        d = np.load(path)
        if d["n"].shape == fine.shape:
            return d["mean"], d["n"]
    import laspy

    # the second survey only fills the corner the first one lacks; its gain is brought to the first one's below
    parts = []
    for name in (config.EPT_PRIMARY, config.EPT_FILL):
        ept = EPT(name)
        s, n = np.zeros(fine.nz * fine.nx), np.zeros(fine.nz * fine.nx)
        keys = sorted(k for k in ept.nodes(box_merc(), config.EPT_MAX_DEPTH)
                      if (config.CACHE / "ept" / name / "data" / f"{k}.laz").exists())
        for i, k in enumerate(keys):
            las = laspy.read(ept.node_path(k))
            ok = (np.asarray(las.classification) == GROUND) & (np.asarray(las.number_of_returns) == 1)
            if not ok.any():
                continue
            x, z = frame.merc_to_xz(np.asarray(las.x, np.float64)[ok], np.asarray(las.y, np.float64)[ok])
            ix, iz = fine.index(x - shift[0], z - shift[1])
            g = (ix >= 0) & (iz >= 0) & (ix < fine.nx) & (iz < fine.nz)
            f = iz[g] * fine.nx + ix[g]
            np.add.at(s, f, np.asarray(las.intensity, np.float64)[ok][g])
            np.add.at(n, f, 1)
            if i % 400 == 0:
                log(f"  ground brightness {name}: {i}/{len(keys)}")
        parts.append((s.reshape(fine.shape), n.reshape(fine.shape)))
    (s0, n0), (s1, n1) = parts
    both = (n0 > 1) & (n1 > 1)
    if both.sum() > 1000:
        s1 = s1 * np.median((s0 / np.maximum(n0, 1))[both]) / np.median((s1 / np.maximum(n1, 1))[both])
    use1 = ndimage.uniform_filter((n0 > 0).astype(np.float32), 15) < 0.05
    tot, num = np.where(use1, s1, s0), np.where(use1, n1, n0)
    mean = (tot / np.maximum(num, 1)).astype(np.float32)
    num = num.astype(np.uint16)
    np.savez(path, mean=mean, n=num)
    return mean, num


def photo(frame: Frame, core: Grid) -> np.ndarray:
    """(nz, nx, 4) float32 R, G, B, NIR of the aerial averaged onto the half-metre grid."""
    a, _ = imagery.load(frame, core)
    f = core.sub(2)
    out = np.empty((f.nz, f.nx, 4), np.float32)
    for b in range(4):
        c = np.asarray(a[..., b], np.float32)
        out[..., b] = (c[::2, ::2] + c[1::2, ::2] + c[::2, 1::2] + c[1::2, 1::2]) / 4
    return out
