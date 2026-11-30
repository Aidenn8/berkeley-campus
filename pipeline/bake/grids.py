"""Regular grids in the world frame, and the one streaming pass over the lidar nodes that fills them."""
from dataclasses import dataclass

import numpy as np

from . import config
from .geo import Frame
from .lidar import GROUND, NOISE


@dataclass
class Grid:
    """Cell centres at (x0 + ix * cell, z0 + iz * cell); row 0 is the northern edge (smallest z)."""

    x0: float
    z0: float
    cell: float
    nx: int
    nz: int

    @property
    def shape(self):
        return (self.nz, self.nx)

    def index(self, x, z):
        ix = np.floor((np.asarray(x) - self.x0) / self.cell + 0.5).astype(np.int64)
        iz = np.floor((np.asarray(z) - self.z0) / self.cell + 0.5).astype(np.int64)
        return ix, iz

    def centers(self):
        xs = self.x0 + np.arange(self.nx) * self.cell
        zs = self.z0 + np.arange(self.nz) * self.cell
        return xs, zs

    def sample(self, data, x, z):
        """Bilinear sample (NaN outside)."""
        fx = (np.asarray(x, dtype=np.float64) - self.x0) / self.cell
        fz = (np.asarray(z, dtype=np.float64) - self.z0) / self.cell
        out = np.full(np.broadcast(fx, fz).shape, np.nan)
        ok = (fx >= 0) & (fz >= 0) & (fx <= self.nx - 1) & (fz <= self.nz - 1)
        fx, fz = np.broadcast_arrays(fx, fz)
        fxo, fzo = fx[ok], fz[ok]
        ix = np.minimum(np.floor(fxo).astype(int), self.nx - 2)
        iz = np.minimum(np.floor(fzo).astype(int), self.nz - 2)
        tx, tz = fxo - ix, fzo - iz
        a = data[iz, ix] * (1 - tx) + data[iz, ix + 1] * tx
        b = data[iz + 1, ix] * (1 - tx) + data[iz + 1, ix + 1] * tx
        out[ok] = a * (1 - tz) + b * tz
        return out

    def sub(self, factor: int) -> "Grid":
        """A finer grid over the same area (factor cells per cell, centres offset to tile the area)."""
        c = self.cell / factor
        return Grid(self.x0 - self.cell / 2 + c / 2, self.z0 - self.cell / 2 + c / 2, c, self.nx * factor, self.nz * factor)


def core_bounds(frame: Frame):
    """Axis-aligned world rectangle covering the lat/lon box, rounded out to whole metres."""
    lons = np.array([config.WEST, config.EAST, config.EAST, config.WEST])
    lats = np.array([config.SOUTH, config.SOUTH, config.NORTH, config.NORTH])
    x, z = frame.lonlat_to_xz(lons, lats)
    return float(np.floor(x.min())), float(np.ceil(x.max())), float(np.floor(z.min())), float(np.ceil(z.max()))


def core_grid(frame: Frame) -> Grid:
    minx, maxx, minz, maxz = core_bounds(frame)
    c = config.CORE_CELL
    nx = int(round((maxx - minx) / c)) + 1
    nz = int(round((maxz - minz) / c)) + 1
    return Grid(minx, minz, c, nx, nz)


class LidarGrids:
    """Raw-datum accumulators: ground sum/count on `grid`, DSM (max z of all non-noise points) on `fine`."""

    def __init__(self, grid: Grid, dsm_factor: int = 2):
        self.grid = grid
        self.fine = grid.sub(dsm_factor)
        self.gsum = np.zeros(grid.shape, dtype=np.float64)
        self.gcnt = np.zeros(grid.shape, dtype=np.uint32)
        self.isum = np.zeros(grid.shape, dtype=np.float64)  # ground-return intensity sum
        self.dsm = np.full(self.fine.shape, np.nan, dtype=np.float32)
        self.points = 0

    def save(self, path):
        np.savez(path, gsum=self.gsum, gcnt=self.gcnt, isum=self.isum, dsm=self.dsm, points=self.points)

    @classmethod
    def load(cls, path, grid: Grid, dsm_factor: int = 2):
        d = np.load(path)
        g = cls(grid, dsm_factor)
        g.gsum, g.gcnt, g.isum, g.dsm, g.points = d["gsum"], d["gcnt"], d["isum"], d["dsm"], int(d["points"])
        return g


def rasterize_lidar(ept, keys, frame: Frame, grid: Grid, dsm_factor: int = 2, shift=(0.0, 0.0), log=print) -> LidarGrids:
    """One streaming pass over the given EPT nodes (one node in memory at a time).
    shift = (dx, dz) is subtracted from the lidar positions (horizontal alignment onto OSM)."""
    out = LidarGrids(grid, dsm_factor)
    fine = out.fine
    gsum = out.gsum.reshape(-1)
    gcnt = out.gcnt.reshape(-1)
    isum = out.isum.reshape(-1)
    dsm = np.full(fine.nx * fine.nz, -np.inf, dtype=np.float32)
    keys = sorted(keys)
    for i, k in enumerate(keys):
        x, z, y, cls, inten = ept.read(k, frame)
        x = x - shift[0]
        z = z - shift[1]
        keep = ~np.isin(cls, NOISE)
        x, z, y, cls, inten = x[keep], z[keep], y[keep], cls[keep], inten[keep]
        ix, iz = grid.index(x, z)
        g = (ix >= 0) & (iz >= 0) & (ix < grid.nx) & (iz < grid.nz) & (cls == GROUND)
        flat = iz[g] * grid.nx + ix[g]
        np.add.at(gsum, flat, y[g])
        np.add.at(gcnt, flat, 1)
        np.add.at(isum, flat, inten[g].astype(np.float64))
        fx, fz = fine.index(x, z)
        ok = (fx >= 0) & (fz >= 0) & (fx < fine.nx) & (fz < fine.nz)
        np.maximum.at(dsm, fz[ok] * fine.nx + fx[ok], y[ok])
        out.points += int(ok.sum())
        if log and i % 500 == 0:
            log(f"  {ept.name}: {i}/{len(keys)} nodes, {out.points / 1e6:.1f}M points")
    dsm[~np.isfinite(dsm)] = np.nan
    out.dsm = dsm.reshape(fine.shape)
    return out
