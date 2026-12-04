"""
Aerial image of the box: USGS NAIP Plus (public domain, 0.3 m, red/green/blue/near-infrared), resampled onto
`core.sub(4)` (0.25 m, world frame, row 0 = north) and shifted so the ground lines up with the lidar.

Roofs lean a little (the photo is not a true orthophoto), so sample roofs from well inside the footprint and treat
the outer ~1 m, and the ground just north of tall buildings (shadow), as unreliable.
"""
import io

import numpy as np
from PIL import Image

from . import config
from .fetch import cached
from .geo import Frame
from .grids import Grid

URL = ("https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
       "?bbox={a},{b},{c},{d}&bboxSR=32610&imageSR=32610&size={w},{h}&format=png&bandIds={bands}"
       "&interpolation=RSP_BilinearInterpolation&f=image")
TILE = 2000  # px
FACTOR = 4
# (south, east) in pixels. Measured 2026-12 by sliding the near-infrared band over the lidar intensity of open ground:
# best at 0 m east and 0-1 m south in every quarter of the box (r = 0.43).
SHIFT = (2, 0)


def _mosaic(frame: Frame, g: Grid) -> np.ndarray:
    out = np.zeros((g.nz, g.nx, 4), np.uint8)
    for r in range(0, g.nz, TILE):
        for c in range(0, g.nx, TILE):
            h, w = min(TILE, g.nz - r), min(TILE, g.nx - c)
            west, north = frame.e0 + g.x0 + (c - 0.5) * g.cell, frame.n0 - (g.z0 + (r - 0.5) * g.cell)
            for bands, sl in (("0,1,2", slice(0, 3)), ("3,3,3", slice(3, 4))):
                url = URL.format(a=west, b=north - h * g.cell, c=west + w * g.cell, d=north, w=w, h=h, bands=bands)
                p = cached(url, f"naip/{r}_{c}_{'nir' if bands[0] == '3' else 'rgb'}.png")
                a = np.asarray(Image.open(io.BytesIO(p.read_bytes())).convert("RGB"))
                out[r:r + h, c:c + w, sl] = a if bands[0] == "0" else a[..., :1]
    return out


def load(frame: Frame, core: Grid) -> tuple[np.ndarray, Grid]:
    """(rgbn uint8 [nz, nx, 4], its grid). Cached in cache/naip/core.npy after the first call."""
    g = core.sub(FACTOR)
    path = config.CACHE / "naip" / "core.npy"
    if path.exists():
        a = np.load(path, mmap_mode="r")
        if a.shape == (g.nz, g.nx, 4):
            return a, g
    raw = _mosaic(frame, g)
    raw = np.roll(raw, SHIFT, (0, 1))
    np.save(path, raw)
    return np.load(path, mmap_mode="r"), g


def ndvi(rgbn: np.ndarray) -> np.ndarray:
    """Vegetation index, -1..1: living plants are above about 0.1 in this image; roofs, paving and bare soil below."""
    r, n = rgbn[..., 0].astype(np.float32), rgbn[..., 3].astype(np.float32)
    return (n - r) / np.maximum(n + r, 1)


if __name__ == "__main__":
    import json

    w = json.loads((config.REPO / "public" / "data" / "world.json").read_text())["meta"]["origin"]
    from .grids import core_grid

    fr = Frame.from_lonlat(w["lon"], w["lat"])
    a, g = load(fr, core_grid(fr))
    v = ndvi(np.asarray(a[::8, ::8]))
    print(a.shape, g.cell, "m; NDVI percentiles", np.percentile(v, [5, 25, 50, 75, 95]).round(2))
    Image.fromarray(np.asarray(a[::4, ::4, :3])).save(config.CACHE / "naip" / "preview.jpg", quality=85)
