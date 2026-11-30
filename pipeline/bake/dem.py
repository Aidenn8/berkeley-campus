"""AWS Terrain Tiles (terrarium PNG): height = R*256 + G + B/256 - 32768 (metres, orthometric)."""
import io
import math

import numpy as np
from PIL import Image

from . import config
from .fetch import cached


def lonlat_to_tile(lon, lat, z):
    """Fractional tile coordinates (x, y) at zoom z."""
    n = 2.0**z
    lat_r = np.radians(lat)
    x = (np.asarray(lon) + 180.0) / 360.0 * n
    y = (1.0 - np.log(np.tan(lat_r) + 1.0 / np.cos(lat_r)) / math.pi) / 2.0 * n
    return x, y


def tile(z: int, x: int, y: int) -> np.ndarray:
    p = cached(config.TERRARIUM_URL.format(z=z, x=x, y=y), f"terrarium/{z}/{x}/{y}.png")
    im = np.asarray(Image.open(io.BytesIO(p.read_bytes())).convert("RGB"), dtype=np.float64)
    return im[..., 0] * 256.0 + im[..., 1] + im[..., 2] / 256.0 - 32768.0


class Mosaic:
    """A mosaic of terrarium tiles covering a lon/lat box at one zoom; bilinear sampling by lon/lat."""

    def __init__(self, west, south, east, north, z):
        self.z = z
        tx0, ty0 = lonlat_to_tile(west, north, z)
        tx1, ty1 = lonlat_to_tile(east, south, z)
        self.tx0, self.ty0 = int(math.floor(tx0)), int(math.floor(ty0))
        self.tx1, self.ty1 = int(math.floor(tx1)), int(math.floor(ty1))
        rows = []
        for ty in range(self.ty0, self.ty1 + 1):
            rows.append(np.concatenate([tile(z, tx, ty) for tx in range(self.tx0, self.tx1 + 1)], axis=1))
        self.img = np.concatenate(rows, axis=0)

    def sample(self, lon, lat):
        tx, ty = lonlat_to_tile(lon, lat, self.z)
        # pixel centres are at +0.5
        px = (tx - self.tx0) * 256.0 - 0.5
        py = (ty - self.ty0) * 256.0 - 0.5
        h, w = self.img.shape
        px = np.clip(px, 0, w - 1.001)
        py = np.clip(py, 0, h - 1.001)
        ix = np.floor(px).astype(int)
        iy = np.floor(py).astype(int)
        fx = px - ix
        fy = py - iy
        im = self.img
        a = im[iy, ix] * (1 - fx) + im[iy, ix + 1] * fx
        b = im[iy + 1, ix] * (1 - fx) + im[iy + 1, ix + 1] * fx
        return a * (1 - fy) + b * fy
