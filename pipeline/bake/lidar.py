"""USGS 3DEP lidar from Entwine Point Tiles: fetch only the octree nodes over the box, and stream them
node by node into per-cell grids (never one giant point cloud in memory).

EPT coordinates are Web Mercator (EPSG:3857), reprojected here to the world frame (UTM 10N minus origin).
Z is kept as delivered; the vertical datum is checked against the DEM later (terrain.datum_offset).
"""
import json
from concurrent.futures import ThreadPoolExecutor

import laspy
import numpy as np

from . import config
from .fetch import cached
from .geo import Frame, lonlat_to_merc

# ASPRS classes
GROUND = 2
LOW_NOISE = 7
WATER = 9
BRIDGE = 17
HIGH_NOISE = 18
NOISE = (LOW_NOISE, HIGH_NOISE)


class EPT:
    def __init__(self, name: str):
        self.name = name
        self.url = f"{config.EPT_BASE}/{name}"
        self.meta = json.loads(cached(f"{self.url}/ept.json", f"ept/{name}/ept.json").read_text())

    def node_bounds(self, key: str):
        d, X, Y, Z = map(int, key.split("-"))
        b = self.meta["bounds"]
        w = (b[3] - b[0]) / 2**d
        return b[0] + X * w, b[1] + Y * w, b[2] + Z * w, w

    def _hier(self, key: str) -> dict:
        return json.loads(cached(f"{self.url}/ept-hierarchy/{key}.json", f"ept/{self.name}/hierarchy/{key}.json").read_text())

    def nodes(self, merc_box, max_depth: int) -> dict[str, int]:
        """All octree nodes (key -> point count) intersecting merc_box = (x0, y0, x1, y1), depth <= max_depth."""
        x0, y0, x1, y1 = merc_box

        def hits(key):
            a, c, _, w = self.node_bounds(key)
            return a < x1 and a + w > x0 and c < y1 and c + w > y0

        out: dict[str, int] = {}
        pending = ["0-0-0-0"]
        seen = set()
        while pending:
            hkey = pending.pop()
            if hkey in seen:
                continue
            seen.add(hkey)
            for k, n in self._hier(hkey).items():
                if int(k.split("-")[0]) > max_depth or not hits(k):
                    continue
                if n == -1:
                    pending.append(k)
                elif n > 0:
                    out[k] = n
        return out

    def node_path(self, key: str):
        return cached(f"{self.url}/ept-data/{key}.laz", f"ept/{self.name}/data/{key}.laz")

    def download(self, keys, workers: int = 6):
        with ThreadPoolExecutor(workers) as ex:
            list(ex.map(self.node_path, keys))

    def read(self, key: str, frame: Frame):
        """World x, z (float64), raw z (float32), classification (uint8), intensity (uint16)."""
        las = laspy.read(self.node_path(key))
        x, z = frame.merc_to_xz(np.asarray(las.x, dtype=np.float64), np.asarray(las.y, dtype=np.float64))
        return (x, z, np.asarray(las.z, dtype=np.float32), np.asarray(las.classification, dtype=np.uint8),
                np.asarray(las.intensity, dtype=np.uint16))


def box_merc(margin_deg: float = 0.0004):
    x0, y0 = lonlat_to_merc(config.WEST - margin_deg, config.SOUTH - margin_deg)
    x1, y1 = lonlat_to_merc(config.EAST + margin_deg, config.NORTH + margin_deg)
    return x0, y0, x1, y1
