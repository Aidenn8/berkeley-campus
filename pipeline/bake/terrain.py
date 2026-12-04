"""Core ground model (DTM) from lidar ground points, vertical datum check, outer DEM from terrain tiles."""
import numpy as np
from scipy import ndimage

from . import config
from .dem import Mosaic
from .geo import Frame
from .grids import Grid


def push_pull_fill(values: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Fills invalid cells smoothly from valid ones (multi-resolution push-pull), keeps valid cells."""
    v = np.where(valid, values, 0.0).astype(np.float64)
    w = valid.astype(np.float64)
    levels = [(v, w)]
    while min(v.shape) > 1:
        h, wd = v.shape
        ph, pw = h % 2, wd % 2
        vp = np.pad(v * w, ((0, ph), (0, pw)))
        wp = np.pad(w, ((0, ph), (0, pw)))
        vs = vp.reshape(vp.shape[0] // 2, 2, vp.shape[1] // 2, 2).sum(axis=(1, 3))
        ws = wp.reshape(wp.shape[0] // 2, 2, wp.shape[1] // 2, 2).sum(axis=(1, 3))
        v = np.where(ws > 0, vs / np.maximum(ws, 1e-12), 0.0)
        w = np.minimum(ws, 1.0)
        levels.append((v, w))
    # pull: from coarse to fine, fill weak cells from the bilinear upsampled coarser level
    up = levels[-1][0]
    for v, w in reversed(levels[:-1]):
        h, wd = v.shape
        zoomed = ndimage.zoom(up, 2, order=1, mode="nearest", grid_mode=True)[:h, :wd]
        if zoomed.shape != v.shape:
            zoomed = np.pad(zoomed, ((0, h - zoomed.shape[0]), (0, wd - zoomed.shape[1])), mode="edge")
        up = w * v + (1 - w) * zoomed
    return np.where(valid, values, up)


def relax(values: np.ndarray, fixed: np.ndarray, iters: int = 60) -> np.ndarray:
    """Jacobi Laplace smoothing of the non-fixed cells (removes push-pull blockiness in big gaps)."""
    v = values.copy()
    k = np.array([[0, 0.25, 0], [0.25, 0, 0.25], [0, 0.25, 0]])
    for _ in range(iters):
        s = ndimage.convolve(v, k, mode="nearest")
        v = np.where(fixed, values, s)
    return v


def ground_mean(gsum, gcnt):
    return np.where(gcnt > 0, gsum / np.maximum(gcnt, 1), np.nan)


def clean_ground(mean: np.ndarray, cnt: np.ndarray, tol: float = 1.5) -> np.ndarray:
    """Drops isolated ground cells far from their neighbourhood (misclassified points)."""
    valid = np.isfinite(mean)
    filled = push_pull_fill(np.nan_to_num(mean), valid)
    med = ndimage.median_filter(filled, size=7)
    bad = valid & (np.abs(mean - med) > tol) & (cnt <= 2)
    out = mean.copy()
    out[bad] = np.nan
    return out


def build_dtm(gsum, gcnt, offset: float) -> np.ndarray:
    mean = ground_mean(gsum, gcnt) + offset
    mean = clean_ground(mean, gcnt)
    valid = np.isfinite(mean)
    filled = push_pull_fill(np.nan_to_num(mean), valid)
    # smooth only the gaps that are wider than a few metres (keeps measured detail)
    far = ndimage.distance_transform_edt(~valid) > 1.5
    filled = relax(filled, ~far, iters=80)
    # light 3x3 smoothing of the measured surface (per-cell point noise)
    sm = ndimage.uniform_filter(filled, size=3, mode="nearest")
    return np.where(far, filled, 0.5 * filled + 0.5 * sm).astype(np.float32)


def close_shafts(h: np.ndarray, dsm: np.ndarray, deep: float = 0.4, small: int = 12, most: int = 60, log=None) -> np.ndarray:
    """Fills false pits: where the pulse went through a grate, a vent or a manhole, the ground class has the bottom of the
    shaft, yet the first surface (dsm, on the grid twice as fine) lies level with the ground round it. A real hole, such as
    an open stair or a light well, has its first surface down in it and stays."""
    r = 5
    y, x = np.mgrid[-r:r + 1, -r:r + 1]
    lid = ndimage.grey_closing(h, footprint=x * x + y * y <= r * r)
    depth = lid - h
    lab, n = ndimage.label(depth > deep)
    out, filled = h.copy(), 0
    for i, s in enumerate(ndimage.find_objects(lab), 1):
        m = lab[s] == i
        cells = int(m.sum())
        if cells > most or depth[s][m].max() < 0.7:
            continue  # shallow: the bed of a creek, rough ground
        iz, ix = np.nonzero(m)
        iz, ix = iz + s[0].start, ix + s[1].start
        first = np.stack([dsm[2 * iz + a, 2 * ix + b] for a in (0, 1) for b in (0, 1)]) - lid[iz, ix]
        first = first[np.isfinite(first)]
        if not len(first) or (first < -deep).mean() >= 0.05:
            continue  # open to the sky: a real one
        if (np.abs(first) <= deep).mean() < 0.3 and cells > small:
            continue  # under a tree or a roof, and too wide for a shaft
        w = tuple(slice(max(q.start - 2, 0), q.stop + 2) for q in s)
        hit = ndimage.binary_dilation(lab[w] == i, iterations=2) & (depth[w] > 0.05) & ((lab[w] == i) | (lab[w] == 0))
        out[w] = np.where(hit, lid[w], out[w])
        filled += 1
    if log:
        log(f"  {filled} shafts under grates and manholes closed")
    return out


def core_dem(frame: Frame, grid: Grid) -> np.ndarray:
    """Terrain-tile DEM (z15, ~3.8 m) sampled on the core grid; the reference for the datum check."""
    m = Mosaic(config.WEST - 0.002, config.SOUTH - 0.002, config.EAST + 0.002, config.NORTH + 0.002, 15)
    xs, zs = grid.centers()
    X, Z = np.meshgrid(xs, zs)
    lon, lat = frame.xz_to_lonlat(X, Z)
    return m.sample(lon, lat).astype(np.float32)


def datum_offset(lidar_ground: np.ndarray, dem: np.ndarray, slope_max: float = 0.03) -> tuple[float, int]:
    """Median (DEM - lidar ground) over flat cells with lidar ground. Returns (offset, cells used).
    ~0 means the lidar Z is already orthometric; ~+32 m here would mean ellipsoidal heights."""
    gz, gx = np.gradient(dem)
    ok = np.isfinite(lidar_ground) & np.isfinite(dem) & (np.hypot(gx, gz) < slope_max)
    d = (dem - lidar_ground)[ok]
    return float(np.median(d)), int(ok.sum())


def choose_offset(measured: float, threshold: float = 1.0) -> float:
    """Apply the measured offset only when it is a real datum difference (metres), not DEM noise."""
    return measured if abs(measured) > threshold else 0.0


def outer_grid() -> Grid:
    c = config.OUTER_CELL
    nx = int(round((config.OUTER_MAX_X - config.OUTER_MIN_X) / c)) + 1
    nz = int(round((config.OUTER_MAX_Z - config.OUTER_MIN_Z) / c)) + 1
    return Grid(config.OUTER_MIN_X, config.OUTER_MIN_Z, c, nx, nz)


def build_outer(frame: Frame, og: Grid, core: Grid, dtm: np.ndarray) -> np.ndarray:
    """Outer ring heights. Bay water and anything below sea level is kept as negative sea floor
    (clamped), so a water plane at y = 0 covers it. Inside the core area it is the block mean of the DTM,
    blended over a 300 m band, so the two grids meet without a step."""
    xs, zs = og.centers()
    X, Z = np.meshgrid(xs, zs)
    lon, lat = frame.xz_to_lonlat(X, Z)
    m = Mosaic(float(lon.min()) - 0.01, float(lat.min()) - 0.01, float(lon.max()) + 0.01, float(lat.max()) + 0.01,
               config.TERRARIUM_ZOOM)
    h = m.sample(lon, lat)
    # mean of the DTM over each outer cell (box filter, then bilinear sample). Inside the core and on its
    # edge the outer grid equals that mean; outside it fades to the terrain tiles over 300 m, continuing the
    # value at the nearest core edge point, so the two grids meet without a step.
    k = int(round(og.cell / core.cell))
    sm = ndimage.uniform_filter(dtm.astype(np.float64), size=k, mode="nearest")
    minx, maxx = core.x0, core.x0 + (core.nx - 1) * core.cell
    minz, maxz = core.z0, core.z0 + (core.nz - 1) * core.cell
    cx = np.clip(X, minx, maxx)
    cz = np.clip(Z, minz, maxz)
    edge_val = core.sample(sm, cx, cz)
    dist = np.hypot(X - cx, Z - cz)  # 0 inside the core
    t = np.clip(1.0 - dist / 300.0, 0, 1)
    t = t * t * (3 - 2 * t)  # smoothstep
    h = (1 - t) * h + t * edge_val
    # sea floor: keep it below the water plane but not deep (no visible holes at the shore)
    h = np.where(h < 0.3, np.clip(h, -12.0, -0.6), h)
    return h.astype(np.float32)


def hole_mask(dsm: np.ndarray, block: int = 16) -> np.ndarray:
    """Fine-grid mask of blocks (block x block cells) with no lidar point at all: coverage holes."""
    h, w = dsm.shape
    ph, pw = (-h) % block, (-w) % block
    has = np.pad(np.isfinite(dsm), ((0, ph), (0, pw)), constant_values=True)
    blk = has.reshape(has.shape[0] // block, block, has.shape[1] // block, block).any(axis=(1, 3))
    holes = ~blk
    holes = ndimage.binary_dilation(holes, iterations=1)
    return np.repeat(np.repeat(holes, block, 0), block, 1)[:h, :w]


def footprint_mask(polys, fine: Grid) -> np.ndarray:
    from .buildings import cells_in

    m = np.zeros(fine.shape, bool)
    for p in polys:
        iz, ix, _, _ = cells_in(p, fine)
        m[iz, ix] = True
    return m


def estimate_shift(mask: np.ndarray, dsm: np.ndarray, ground: np.ndarray, cell: float, radius: int = 8):
    """Horizontal offset (dx, dz) in metres of lidar structures relative to OSM footprints: the shift that
    maximises the overlap of the footprint mask with 'more than 2.5 m above ground' lidar cells.
    Sub-cell precision from a parabola through the peak. Returns (dx, dz, overlap_at_zero, overlap_best)."""
    hi = np.nan_to_num(dsm - ground) > 2.5
    H, W = mask.shape
    R = radius
    a = mask[R:H - R, R:W - R]
    tot = max(a.sum(), 1)
    score = np.zeros((2 * R + 1, 2 * R + 1))
    for dz in range(-R, R + 1):
        for dx in range(-R, R + 1):
            score[dz + R, dx + R] = (a & hi[R + dz:H - R + dz, R + dx:W - R + dx]).sum() / tot
    iz, ix = np.unravel_index(np.argmax(score), score.shape)

    def para(m, c, p):
        den = m - 2 * c + p
        return 0.0 if den >= 0 else 0.5 * (m - p) / den

    fx = para(score[iz, ix - 1], score[iz, ix], score[iz, ix + 1]) if 0 < ix < 2 * R else 0.0
    fz = para(score[iz - 1, ix], score[iz, ix], score[iz + 1, ix]) if 0 < iz < 2 * R else 0.0
    return (ix - R + fx) * cell, (iz - R + fz) * cell, float(score[R, R]), float(score[iz, ix])


def survey(frame: Frame, grid: Grid, dem: np.ndarray, footprints, log=print) -> dict:
    """Runs the lidar pass for the primary source, aligns it horizontally onto the OSM footprints, fills
    coverage holes from the fill source, and corrects each source's vertical datum against the DEM.
    Returns corrected ground sum/count + DSM (both in the OSM-aligned world frame)."""
    from .grids import LidarGrids, rasterize_lidar
    from .lidar import EPT, box_merc

    info = {}

    def run(ept, keys, shift):
        tag = f"{shift[0]:+.2f}_{shift[1]:+.2f}"
        cache = config.CACHE / f"grids2_{ept.name}_d{config.EPT_MAX_DEPTH}_{len(keys)}_{tag}.npz"
        if cache.exists():
            return LidarGrids.load(cache, grid)
        log(f"  {ept.name}: {len(keys)} nodes, {sum(keys.values()) / 1e6:.0f}M points, shift {tag}")
        ept.download(sorted(keys))
        lg = rasterize_lidar(ept, keys, frame, grid, shift=shift, log=log)
        lg.save(cache)
        return lg

    primary = EPT(config.EPT_PRIMARY)
    pkeys = primary.nodes(box_merc(), config.EPT_MAX_DEPTH)
    raw = run(primary, pkeys, (0.0, 0.0))
    # horizontal alignment onto OSM
    fine = raw.fine
    ground0 = build_dtm(raw.gsum, raw.gcnt, 0.0)
    gfine = np.repeat(np.repeat(ground0, 2, 0), 2, 1)[: fine.nz, : fine.nx]
    dx, dz, s0, s1 = estimate_shift(footprint_mask(footprints, fine), raw.dsm, gfine, fine.cell)
    shift = (round(dx * 20) / 20, round(dz * 20) / 20)
    if abs(shift[0]) < 0.25 and abs(shift[1]) < 0.25:
        shift = (0.0, 0.0)
    info["lidarShift"] = {"dx": shift[0], "dz": shift[1], "overlapBefore": round(s0, 4), "overlapAfter": round(s1, 4)}
    log(f"  lidar sits {dx:+.2f} m east, {dz:+.2f} m south of OSM; shifting by {shift}")
    p = raw if shift == (0.0, 0.0) else run(primary, pkeys, shift)

    measured, n = datum_offset(ground_mean(p.gsum, p.gcnt), dem)
    off0 = choose_offset(measured)
    info["primary"] = {"source": primary.name, "nodes": len(pkeys), "points": p.points, "datumMeasured": round(measured, 3),
                       "datumCells": n, "datumApplied": round(off0, 3)}
    log(f"  {primary.name}: DEM - lidar = {measured:+.2f} m over {n} flat cells; applied {off0:+.2f}")

    gsum = p.gsum + off0 * p.gcnt
    gcnt = p.gcnt.copy()
    isum = p.isum.copy()
    dsm = p.dsm + off0
    holes = hole_mask(p.dsm)
    if holes.any():
        fill = EPT(config.EPT_FILL)
        iz, ix = np.nonzero(holes)
        xs = fine.x0 + np.array([ix.min(), ix.max()]) * fine.cell
        zs = fine.z0 + np.array([iz.min(), iz.max()]) * fine.cell
        mx, my = frame.xz_to_merc(np.array([xs[0], xs[1], xs[0], xs[1]]), np.array([zs[0], zs[0], zs[1], zs[1]]))
        fkeys = fill.nodes((mx.min() - 20, my.min() - 20, mx.max() + 20, my.max() + 20), config.EPT_MAX_DEPTH)
        s = run(fill, fkeys, shift)
        gm = ground_mean(s.gsum, s.gcnt)
        measured_f, nf = datum_offset(gm, dem)
        both = (s.gcnt > 0) & (p.gcnt > 0)
        rel = float(np.median(ground_mean(p.gsum, p.gcnt)[both] + off0 - gm[both])) if both.sum() > 100 else measured_f
        off1 = choose_offset(rel, threshold=0.05)
        info["fill"] = {"source": fill.name, "nodes": len(fkeys), "points": s.points, "holeCells": int(holes.sum()),
                        "datumMeasured": round(measured_f, 3), "datumCells": nf, "relativeToPrimary": round(rel, 3),
                        "overlapCells": int(both.sum()), "datumApplied": round(off1, 3)}
        log(f"  {fill.name}: fills {holes.sum()} fine cells; offset to primary {rel:+.2f} m ({both.sum()} cells)")
        holes_f = ndimage.binary_dilation(holes, iterations=8)
        dsm = np.where(holes_f & np.isfinite(s.dsm), s.dsm + off1, dsm)
        holes_c = holes_f[::2, ::2][: grid.nz, : grid.nx]
        gsum = np.where(holes_c, s.gsum + off1 * s.gcnt, gsum)
        gcnt = np.where(holes_c, s.gcnt, gcnt)
        isum = np.where(holes_c, s.isum, isum)
    info["groundCoverage"] = round(float((gcnt > 0).mean()), 3)
    info["dsmCoverage"] = round(float(np.isfinite(dsm).mean()), 3)
    return {"gsum": gsum, "gcnt": gcnt, "isum": isum, "dsm": dsm.astype(np.float32), "fine": fine, "info": info}
