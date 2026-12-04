"""Height zones: splits a footprint into parts with their own roof, from the 0.5 m lidar surface.

A building is rarely one box: wings, towers, setbacks, podiums, penthouses, courtyards. For each footprint:

1. `surface`: the lidar surface inside it, with dropouts, thin rails and trees over the roof taken out.
2. `segment`: a label per cell. Sloped roof faces that hang together are one pitched part; everything else is
   merged from small flat patches while the height error it costs is less than the wall it saves (Mumford-Shah).
   Places the lidar sees the ground in (courtyards, outlines drawn too big) are a part of their own.
3. `regularise`: straight edges. The label borders vote for lines along the building's own directions (and for
   others where a long border really runs another way), lines close to an outline edge or corner snap onto it, and
   the footprint is cut by them; each piece takes the part most of it belongs to, short jogs are traded away.
4. `fit_roof`: each part gets a flat, hipped, gabled or lean-to roof: eaves are the edges the lidar roof falls
   towards, and where a part runs into a taller one its ridge runs into that wall.

Pure geometry and arrays: no files are read here. Coordinates are world (x, z), y up.
"""
import heapq
import math
from dataclasses import dataclass, field

import numpy as np
import shapely
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.geometry.polygon import orient

from .grids import Grid
from .osm import polygons_of

CELL = 0.5
AREA = CELL * CELL
CAP = 4.0  # m: a height error counts no more than this (so masts and slivers don't win walls)
WALL = 1.6  # m3 of height error a metre of new wall has to save
PART = 12.0  # m3 a new part has to save on top
BIN = 0.25


@dataclass
class Survey:
    """The lidar rasters `zones` needs (see terrain.survey)."""

    dsm: np.ndarray
    fine: Grid
    dtm: np.ndarray
    core: Grid
    gcnt: np.ndarray
    ndvi: np.ndarray | None = None  # on `fine`


@dataclass
class Surface:
    X: np.ndarray
    Z: np.ndarray
    H: np.ndarray  # cleaned surface height
    gnd: np.ndarray  # ground model under it
    open: np.ndarray  # the lidar saw the ground here (no roof)
    veg: np.ndarray  # tree over the roof: height not trusted
    inside: np.ndarray


@dataclass
class Zone:
    poly: Polygon
    roof: str = "flat"  # flat | hipped | gabled | skillion | pyramid | dome
    eave: float = 0.0  # lowest wall top
    top: float = 0.0  # highest roof point
    slope: float = 0.0
    cap: float = math.inf  # pitched roofs are cut flat here
    eaves: list = field(default_factory=list)  # indices of `outline` edges that are eaves (pitched roofs)
    outline: Polygon | None = None  # outline the pitched roof is built on
    blank: bool = False  # walls without windows (lift and plant rooms on a roof)
    parapet: float = 0.0
    fit: dict = field(default_factory=dict)
    faces: list = field(default_factory=list)  # roof faces, see roofs.pitched_faces
    # Only on buildings built from drawings (changes.py), whose parts can stand over one another:
    lo: float | None = None  # y its walls start at; None = the building's base
    open: bool = False  # a roof on posts
    floors: int = 0
    mat: str | None = None
    wall: int | None = None
    trim: int | None = None
    roof_color: int | None = None
    covered: list = field(default_factory=list)  # where other parts stand on its roof
    under: list = field(default_factory=list)  # where it stands on other parts


# ---------------------------------------------------------------- 1. surface

def _window(poly, g: Grid, pad: float = 4.0):
    x0, z0, x1, z1 = poly.bounds
    ix0, iz0 = g.index(x0 - pad, z0 - pad)
    ix1, iz1 = g.index(x1 + pad, z1 + pad)
    ix0, iz0 = max(0, int(ix0)), max(0, int(iz0))
    ix1, iz1 = min(g.nx - 1, int(ix1)), min(g.nz - 1, int(iz1))
    X, Z = np.meshgrid(g.x0 + np.arange(ix0, ix1 + 1) * g.cell, g.z0 + np.arange(iz0, iz1 + 1) * g.cell)
    return (slice(iz0, iz1 + 1), slice(ix0, ix1 + 1)), X, Z


def surface(poly: Polygon, sv: Survey) -> Surface | None:
    s, X, Z = _window(poly, sv.fine)
    H = sv.dsm[s].astype(np.float64)
    bad = ~np.isfinite(H)
    if H.size == 0 or bad.mean() > 0.5:
        return None
    if bad.any():
        H = H[tuple(ndimage.distance_transform_edt(bad, return_distances=False, return_indices=True))]
    jump = np.abs(H - ndimage.median_filter(H, 5))  # none along straight walls and on roof planes, a lot in leaves
    H = ndimage.median_filter(H, 3)
    gnd = sv.core.sample(sv.dtm, X, Z)
    gnd = np.where(np.isfinite(gnd), gnd, np.nanmin(gnd) if np.isfinite(gnd).any() else 0.0)
    ci, cj = sv.core.index(X, Z)
    seen = sv.gcnt[np.clip(cj, 0, sv.core.nz - 1), np.clip(ci, 0, sv.core.nx - 1)] > 0
    # leaves: the surface jumps about between neighbouring cells
    rough = ndimage.uniform_filter(np.abs(H - ndimage.median_filter(H, 5)), 5)
    open_ = seen & ((H - gnd < 1.2) | (rough > 0.3))
    open_ = ndimage.binary_opening(ndimage.binary_closing(open_, iterations=1), iterations=2)
    inside = shapely.contains_xy(poly, X, Z)
    # trees over the roof: uneven and green, or (on a house) uneven and well above its roof
    uneven = ndimage.uniform_filter((jump > 0.3).astype(np.float32), 7)
    green = ndimage.uniform_filter(sv.ndvi[s].astype(np.float32), 3) if sv.ndvi is not None else np.full(H.shape, -1.0)
    veg = (uneven > 0.3) & (green > 0.03) | (uneven > 0.15) & (green > 0.12)
    calm = inside & ~open_ & (uneven < 0.25) & (green < 0.03)
    if poly.area < 700 and calm.sum() > 60:
        veg |= (uneven > 0.35) & (H > np.median(H[calm]) + 2.0)
    veg = ndimage.binary_opening(veg & (H - gnd > 2.0), iterations=1)
    veg = ndimage.binary_dilation(veg, iterations=2) & ~open_
    H = np.where(open_, gnd, H)
    known = inside & ~veg & ~open_ & (np.abs(H - ndimage.median_filter(H, 7)) < 0.5)
    if known.sum() > 0.2 * inside.sum():  # under the leaves the roof carries on as beside them
        j, i = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
        H = np.where(veg & inside, H[j, i], H)
    return Surface(X, Z, H, gnd, open_, veg, inside)


def plane_fit(H: np.ndarray, r: int = 2):
    """Slope (gx, gz) and rms residual of the best plane in a (2r + 1) cell window round every cell."""
    k = 2 * r + 1
    t = np.arange(-r, r + 1) * CELL
    sxx = float((t ** 2).sum() * k)
    one = np.ones(k)

    def f(a, kz, kx):
        return ndimage.correlate1d(ndimage.correlate1d(a, kz, axis=0, mode="nearest"), kx, axis=1, mode="nearest")

    m = H - H.mean()
    s1, gx, gz, s2 = f(m, one, one), f(m, one, t) / sxx, f(m, t, one) / sxx, f(m * m, one, one)
    sse = s2 - s1 * s1 / (k * k) - (gx * gx + gz * gz) * sxx
    return gx, gz, np.sqrt(np.maximum(sse, 0) / (k * k))


# ---------------------------------------------------------------- 2. segmentation

def _chain(mask: np.ndarray, H: np.ndarray, step, extra: np.ndarray | None = None) -> np.ndarray:
    """Labels (0 = outside mask) of 4-connected cells whose heights differ by less than `step` (one number or one per cell)."""
    n = H.size
    ids = np.arange(n).reshape(H.shape)
    rows, cols = [], []
    for a, b in (((slice(None), slice(None, -1)), (slice(None), slice(1, None))),
                 ((slice(None, -1), slice(None)), (slice(1, None), slice(None)))):
        ok = mask[a] & mask[b] & (np.abs(H[a] - H[b]) < (step if np.isscalar(step) else np.minimum(step[a], step[b])))
        if extra is not None:
            ok &= extra[a] == extra[b]
        rows.append(ids[a][ok])
        cols.append(ids[b][ok])
    r, c = np.concatenate(rows), np.concatenate(cols)
    _, lab = connected_components(coo_matrix((np.ones(len(r), np.int8), (r, c)), shape=(n, n)), directed=False)
    lab = lab.reshape(H.shape)
    out = np.zeros(H.shape, np.int64)
    u, inv = np.unique(lab[mask], return_inverse=True)
    out[mask] = inv + 1
    return out


def _fill_small(lab: np.ndarray, mask: np.ndarray, H: np.ndarray, min_cells: int) -> np.ndarray:
    """Gives cells of labels smaller than min_cells (and label 0 inside mask) to the nearest kept label."""
    cnt = np.bincount(lab.ravel())
    keep = cnt >= min_cells
    keep[0] = False
    good = keep[lab] & mask
    if not good.any():
        return np.where(mask, 1, 0)
    idx = ndimage.distance_transform_edt(~good, return_distances=False, return_indices=True)
    return np.where(mask, lab[tuple(idx)], 0)


class _Regions:
    """Region adjacency graph with a height histogram per region, merged by the cheapest wall first."""

    def __init__(self, lab: np.ndarray, H: np.ndarray, weight: np.ndarray, frozen: set[int]):
        self.n = int(lab.max()) + 1
        m = lab > 0
        lo = float(np.floor(H[m].min())) - 1
        nb = int((H[m].max() - lo) / BIN) + 3
        self.lo, self.nb = lo, nb
        b = ((H[m] - lo) / BIN).astype(int)
        self.hist = np.zeros((self.n, nb))
        np.add.at(self.hist, (lab[m], b), weight[m] * AREA)
        c = np.arange(nb)
        self.K = np.minimum(np.abs(c[:, None] - c[None, :]) * BIN, CAP)
        self.cells = np.bincount(lab[m], minlength=self.n).astype(float)
        self.frozen = frozen
        self.cost = np.zeros(self.n)
        self.mode = np.zeros(self.n, int)
        for i in range(1, self.n):
            self.cost[i], self.mode[i] = self._cost(self.hist[i])
        self.adj: list[dict[int, float]] = [dict() for _ in range(self.n)]
        for a, b_ in (((slice(None), slice(None, -1)), (slice(None), slice(1, None))),
                      ((slice(None, -1), slice(None)), (slice(1, None), slice(None)))):
            p, q = lab[a].ravel(), lab[b_].ravel()
            d = (p != q) & (p > 0) & (q > 0)
            p, q = np.minimum(p[d], q[d]), np.maximum(p[d], q[d])
            if not len(p):
                continue
            key, cn = np.unique(p * self.n + q, return_counts=True)
            for k, c_ in zip(key, cn):
                i, j = int(k // self.n), int(k % self.n)
                self.adj[i][j] = self.adj[i].get(j, 0.0) + c_ * CELL
                self.adj[j][i] = self.adj[j].get(i, 0.0) + c_ * CELL
        self.parent = np.arange(self.n)
        self.ver = np.zeros(self.n, int)

    def _cost(self, h):
        nz = np.flatnonzero(h)
        if not len(nz):
            return 0.0, 0
        lo, hi = nz[0], nz[-1] + 1
        c = self.K[lo:hi, lo:hi] @ h[lo:hi]
        k = int(np.argmin(c))
        return float(c[k]), lo + k

    def key(self, i, j):
        if i in self.frozen or j in self.frozen:
            return math.inf
        c, _ = self._cost(self.hist[i] + self.hist[j])
        return (c - self.cost[i] - self.cost[j] - PART) / self.adj[i][j]

    def run(self, wall: float):
        heap = []
        for i in range(1, self.n):
            for j in self.adj[i]:
                if i < j:
                    k = self.key(i, j)
                    if k < wall:
                        heapq.heappush(heap, (k, i, j, 0, 0))
        while heap:
            k, i, j, vi, vj = heapq.heappop(heap)
            if self.ver[i] != vi or self.ver[j] != vj or self.parent[i] != i or self.parent[j] != j:
                continue
            if self.cells[i] < self.cells[j]:
                i, j = j, i
            self.parent[j] = i
            self.hist[i] += self.hist[j]
            self.cells[i] += self.cells[j]
            self.cost[i], self.mode[i] = self._cost(self.hist[i])
            self.ver[i] += 1
            for q, ln in self.adj[j].items():
                del self.adj[q][j]
                if q == i:
                    continue
                self.adj[i][q] = self.adj[i].get(q, 0.0) + ln
                self.adj[q][i] = self.adj[i][q]
            self.adj[j] = {}
            for q in self.adj[i]:
                kk = self.key(i, q)
                if kk < wall:
                    a, b = (i, q) if i < q else (q, i)
                    heapq.heappush(heap, (kk, a, b, self.ver[a], self.ver[b]))

    def root(self):
        p = self.parent.copy()
        while True:
            q = p[p]
            if np.array_equal(q, p):
                return p
            p = q


def _surfaces(face, H, sl):
    """Connected roof surfaces: cells joined without a step, where the join is wider than a metre or so. A low ridge
    that meets a tall eave at one point does not join the two roofs. On steep faces (mansards) a cell's own slope is no step."""
    step = np.zeros_like(face)
    lim = np.maximum(0.95, 0.35 + CELL * np.minimum(sl, 2.4))
    for ax in (0, 1):
        d = np.abs(np.diff(H, axis=ax)) > (np.minimum(lim[1:], lim[:-1]) if ax == 0 else np.minimum(lim[:, 1:], lim[:, :-1]))
        both = (face[1:] & face[:-1]) if ax == 0 else (face[:, 1:] & face[:, :-1])
        d &= both
        if ax == 0:
            step[1:] |= d
            step[:-1] |= d
        else:
            step[:, 1:] |= d
            step[:, :-1] |= d
    core = ndimage.binary_erosion(face & ~step, iterations=1)
    lab = _chain(core, H, lim)
    cnt = np.bincount(lab.ravel())
    cnt[0] = 0
    lab[cnt[lab] < 12] = 0
    if not (lab > 0).any():
        return _chain(face, H, lim)
    # grow back over the faces, step by step, only across gentle joins
    for _ in range(6):
        todo = face & (lab == 0)
        if not todo.any():
            break
        best = lim.copy()
        new = lab.copy()
        for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            q, h = np.roll(lab, sh, ax), np.roll(H, sh, ax)
            d = np.abs(h - H)
            m = todo & (q > 0) & (d < best)
            new[m] = q[m]
            best[m] = d[m]
        if (new == lab).all():
            break
        lab = new
    return lab


def _pockets(mask, within, max_area):
    """Holes of `mask` smaller than max_area (m2) that lie wholly in `within`."""
    lab, n = ndimage.label(~mask)
    if n == 0:
        return np.zeros_like(mask)
    cnt = np.bincount(lab.ravel(), minlength=n + 1)
    bad = np.zeros(n + 1, bool)
    bad[np.unique(lab[~within & ~mask])] = True
    edge = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    bad[np.unique(edge)] = True
    small = (cnt * AREA < max_area) & ~bad
    small[0] = False
    return small[lab]


def segment(S: Surface, wall: float = WALL) -> tuple[np.ndarray, dict[int, str]]:
    """Labels per cell (0 outside the footprint) and each label's kind: 'flat' | 'pitched' | 'open'."""
    H, inside = S.H, S.inside
    trust = ~S.veg
    if S.veg.any() and (inside & trust).any():
        # under trees: the height of the nearest trusted cell
        idx = ndimage.distance_transform_edt(S.veg | ~inside, return_distances=False, return_indices=True)
        H = np.where(S.veg, H[tuple(idx)], H)
    gx, gz, res = plane_fit(H)
    sl = np.hypot(gx, gz)
    ok = inside & ~S.open & ~S.veg
    slopey = (sl > 0.2) & (sl < 2.4) & (res < 0.1 + 0.06 * sl) & ok
    slopey = ndimage.binary_opening(slopey, iterations=1)
    # faces run on to their eaves, ridges and hips: cells that lie on the plane of the nearest face cell
    face = slopey.copy()
    if face.any():
        dist, (jn, in_) = ndimage.distance_transform_edt(~slopey, return_indices=True)
        J, I = np.mgrid[0:H.shape[0], 0:H.shape[1]]
        pred = H[jn, in_] + gx[jn, in_] * (I - in_) * CELL + gz[jn, in_] * (J - jn) * CELL
        face |= ok & (dist <= 5) & (np.abs(H - pred) < 0.3 + 0.1 * dist * CELL)
        # chimneys, dormers and skylights in a face
        face |= _pockets(face, ok, 15.0)
    pl = _surfaces(face, H, sl)
    cnt = np.bincount(pl.ravel())
    good = np.zeros(len(cnt), bool)
    slices = ndimage.find_objects(pl)
    for k in range(1, len(cnt)):
        if cnt[k] * AREA < 18:
            continue
        m = np.pad(pl[slices[k - 1]] == k, 1)
        good[k] = (pl[slices[k - 1]] == k)[slopey[slices[k - 1]]].sum() >= 0.4 * cnt[k] and \
            ndimage.distance_transform_edt(m).max() * CELL >= 1.3
    pitched = good[pl] & (pl > 0)
    pl = np.where(pitched, pl, 0)

    rest = inside & ~pitched & ~S.open
    quant = np.floor(H / 1.5).astype(int)
    lab = _chain(rest, H, 0.35, quant)
    lab = _fill_small(lab, rest, H, 5)
    # labels: flats first, then pitched parts, then one label for the open ground
    u, inv = np.unique(lab[rest], return_inverse=True)
    out = np.zeros(H.shape, np.int64)
    out[rest] = inv + 1
    nf = len(u)
    kinds: dict[int, str] = {}
    frozen: set[int] = set()
    for k in np.unique(pl[pitched]):
        nf += 1
        out[pl == k] = nf
        kinds[nf] = "pitched"
        frozen.add(nf)
    ol, no = ndimage.label(S.open & inside)
    for k in range(1, no + 1):
        nf += 1
        out[ol == k] = nf
        kinds[nf] = "open"
        frozen.add(nf)
    if not (out > 0).any():
        return out, kinds
    R = _Regions(out, H, np.where(trust, 1.0, 0.15), frozen)
    R.run(wall)
    root = R.root()
    out = np.where(out > 0, root[out], 0)
    for k in np.unique(out[out > 0]):
        kinds.setdefault(int(k), "flat")
    kinds = {int(k): v for k, v in kinds.items() if (out == k).any()}
    return out, kinds


# ---------------------------------------------------------------- label clean-up

_PAIRS = (((slice(None), slice(None, -1)), (slice(None), slice(1, None)), (0.5, 0.0)),
          ((slice(None, -1), slice(None)), (slice(1, None), slice(None)), (0.0, 0.5)))


def _borders(lab: np.ndarray, H: np.ndarray):
    """Cell pairs on either side of a label border: (label a < label b, height step there, x, z index of the edge)."""
    out = []
    jz = np.zeros_like(H)
    jz[:-1] = np.abs(np.diff(H, axis=0))
    jx = np.zeros_like(H)
    jx[:, :-1] = np.abs(np.diff(H, axis=1))
    # a wall may sit a cell beside the label border: the biggest step within a cell of it
    jx, jz = ndimage.maximum_filter1d(jx, 3, axis=1), ndimage.maximum_filter1d(jz, 3, axis=0)
    J, I = np.mgrid[0:H.shape[0], 0:H.shape[1]]
    for (a, b, (ox, oz)), j in zip(_PAIRS, (jx, jz)):
        p, q = lab[a], lab[b]
        d = (p != q) & (p > 0) & (q > 0)
        out.append((np.minimum(p[d], q[d]), np.maximum(p[d], q[d]), j[a][d], I[a][d] + ox, J[a][d] + oz))
    return [np.concatenate(v) for v in zip(*out)]


@dataclass
class Part:
    kind: str
    cells: int
    h: float  # densest height (flat), median (pitched), ground (open)
    wide: float  # inscribed width (m)
    leaves: float = 0.0  # share of it under trees


def _parts(S: Surface, lab, kinds) -> dict[int, Part]:
    out = {}
    slices = ndimage.find_objects(lab)
    for k, kind in kinds.items():
        s = slices[k - 1] if k - 1 < len(slices) else None
        if s is None:
            continue
        m = lab[s] == k
        v = S.H[s][m & ~S.veg[s]] if (m & ~S.veg[s]).sum() >= 4 else S.H[s][m]
        w = 2 * float(ndimage.distance_transform_edt(np.pad(m, 1)).max()) * CELL
        out[k] = Part(kind, int(m.sum()), mode(v) if kind == "flat" else float(np.median(v)), w,
                      float(S.veg[s][m].mean()))
    return out


def mode(v: np.ndarray, bin_w: float = 0.25) -> float:
    """Densest height: the main roof plane, whatever stands on it."""
    from .buildings import _mode

    return _mode(np.asarray(v, float), bin_w)


def _outer_length(lab) -> dict[int, float]:
    """Border length (m) of each label with the outside of the footprint."""
    q = np.pad(lab, 1)
    out: dict[int, float] = {}
    for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
        m = (q > 0) & (np.roll(q, sh, ax) == 0)
        for k, c in zip(*np.unique(q[m], return_counts=True)):
            out[int(k)] = out.get(int(k), 0.0) + c * CELL
    return out


def tidy(S: Surface, lab: np.ndarray, kinds: dict[int, str], min_area: float = 9.0, min_step: float = 0.9) -> tuple[np.ndarray, dict[int, str]]:
    """Merges parts too small, thin or similar to be worth a wall."""
    lab, kinds = lab.copy(), dict(kinds)
    for _ in range(400):
        P = _parts(S, lab, kinds)
        if len(P) < 2:
            break
        a, b, step, _, _ = _borders(lab, S.H)
        if not len(a):
            break
        key, inv = np.unique(a * 100000 + b, return_inverse=True)
        order = np.argsort(inv, kind="stable")
        bounds = np.flatnonzero(np.diff(inv[order], prepend=-1))
        info = {}
        for k, seg in zip(key, np.split(order, bounds[1:])):
            info[(int(k // 100000), int(k % 100000))] = (len(seg) * CELL, float(np.median(step[seg])))
        near: dict[int, list] = {}
        for (i, j), (ln, st) in info.items():
            near.setdefault(i, []).append((j, ln, st))
            near.setdefault(j, []).append((i, ln, st))

        out_len = _outer_length(lab)
        merge = None
        # 1. slivers and crumbs, smallest first, into the neighbour they fit best
        for k in sorted(P, key=lambda k: P[k].cells):
            p = P[k]
            if k not in near:
                continue
            limit = 20.0 if p.kind == "open" else min_area
            # strips along the outside are the outline and the lidar not quite agreeing
            outer = out_len.get(k, 0.0) > 0.35 * (out_len.get(k, 0.0) + sum(t[1] for t in near[k]))
            thin = 2.8 if outer or p.kind == "open" else 2.0
            if p.cells * AREA >= limit and p.wide >= thin:
                continue
            best = max(near[k], key=lambda t: t[1] / (0.6 + min(abs(P[t[0]].h - p.h) if P[t[0]].kind != "pitched" else 2 * t[2], CAP)
                                                     + (3.0 if P[t[0]].kind == "open" else 0.0)))
            merge = (k, best[0])
            break
        # parts that are mostly leaves belong to whatever is beside them
        if merge is None:
            for k in sorted(P, key=lambda k: P[k].cells):
                if k in near and P[k].leaves > 0.6:
                    merge = (k, max(near[k], key=lambda t: t[1] / (0.3 + P[t[0]].leaves))[0])
                    break
        # 2. flat tops that carry on from a pitched part without a step: the roof is cut flat there
        if merge is None:
            for (i, j), (ln, st) in info.items():
                if {P[i].kind, P[j].kind} != {"flat", "pitched"}:
                    continue
                f, p = (i, j) if P[i].kind == "flat" else (j, i)
                around = sum(t[1] for t in near[f])
                up = sum(t[1] for t in near[f] if P[t[0]].kind == "pitched" and t[2] < 0.5)
                if st < 0.5 and up >= 0.6 * around and P[f].h > P[p].h - 0.3:
                    merge = (f, p)
                    break
        # 3. flat parts with hardly a step between them
        if merge is None:
            c = []
            for (i, j), (ln, st) in info.items():
                if P[i].kind != "flat" or P[j].kind != "flat":
                    continue
                d = abs(P[i].h - P[j].h)
                if d < min_step or (st < 0.4 and d < 1.8):
                    c.append((d, i, j))
            if c:
                _, i, j = min(c)
                merge = (i, j) if P[i].cells < P[j].cells else (j, i)
        if merge is None:
            break
        i, j = merge
        lab[lab == i] = j
        kinds.pop(i)
    return lab, kinds


# ---------------------------------------------------------------- 3. straight edges

def directions(poly: Polygon) -> list[float]:
    """The building's main directions (radians, 0..pi/2), strongest first: one, or two for a building with wings
    at an angle."""
    L, A = [], []
    for r in [poly.exterior, *poly.interiors]:
        c = np.asarray(r.coords)
        d = np.diff(c, axis=0)
        ln = np.hypot(d[:, 0], d[:, 1])
        L.append(ln)
        A.append(np.arctan2(d[:, 1], d[:, 0]))
    L, A = np.concatenate(L), np.concatenate(A) % (np.pi / 2)
    out = []
    w = L ** 1.5
    for _ in range(2):
        bins = np.arange(0, 90, 1.0)
        dd = np.abs((A[:, None] * 180 / np.pi - bins[None] + 45) % 90 - 45)
        score = (w[:, None] * np.exp(-(dd / 2.5) ** 2)).sum(0)
        k = int(np.argmax(score))
        if out and score[k] < 0.25 * first:
            break
        first = score[k] if not out else first
        sel = dd[:, k] < 5
        ang = bins[k] + np.average(((A[sel] * 180 / np.pi - bins[k] + 45) % 90 - 45), weights=w[sel])
        out.append(float(np.radians(ang % 90)))
        w = np.where(dd[:, k] < 14, 0, w)
        if w.sum() <= 0:
            break
    return out


def _outline_lines(polys) -> list[tuple[float, float, float, float, float]]:
    """(angle 0..pi, offset, length, mid x, mid z) of every straight edge of the given polygons."""
    out = []
    for p in polys:
        for r in [p.exterior, *p.interiors]:
            c = np.asarray(r.coords)
            for a, b in zip(c[:-1], c[1:]):
                d = b - a
                ln = float(np.hypot(*d))
                if ln < 1.0:
                    continue
                ang = math.atan2(d[1], d[0]) % math.pi
                n = (-math.sin(ang), math.cos(ang))
                out.append((ang, float(a @ n), ln, *((a + b) / 2)))
    return out


def _cut_lines(S: Surface, lab, poly, hints, min_len: float) -> list[tuple[float, float]]:
    """Lines (angle, offset along the normal (-sin, cos)) the label borders lie on."""
    a, b, step, I, J = _borders(lab, S.H)
    if not len(a):
        return []
    x, z = S.X[0, 0] + I * CELL, S.Z[0, 0] + J * CELL
    # border direction: gradient of the blurred label mask
    gx, gz = np.zeros(len(a)), np.zeros(len(a))
    for k in np.unique(a):
        m = ndimage.gaussian_filter((lab == k).astype(np.float32), 2.0)
        dz, dx = np.gradient(m)
        s = a == k
        i, j = np.round(I[s]).astype(int), np.round(J[s]).astype(int)
        i, j = np.clip(i, 0, lab.shape[1] - 1), np.clip(j, 0, lab.shape[0] - 1)
        gx[s], gz[s] = dx[j, i], dz[j, i]
    ang = (np.arctan2(gz, gx) + np.pi / 2) % np.pi  # along the border
    w = 0.25 + np.minimum(step, 3.0) / 3.0
    dirs = directions(poly)
    main = [d % np.pi for d in dirs] + [(d + np.pi / 2) % np.pi for d in dirs]
    lines: list[tuple[float, float]] = []
    used = np.zeros(len(a), bool)
    edges = _outline_lines([poly])
    corners = np.concatenate([np.asarray(r.coords)[:-1] for r in [poly.exterior, *poly.interiors]])
    hint_edges = _outline_lines(hints)

    def snap(t, rho):
        n = np.array([-math.sin(t), math.cos(t)])
        best, bd = rho, None
        for es, reach in ((edges, 0.9), (hint_edges, 1.1)):
            c = [(abs(o - rho) / min(ln, 12), o) for an, o, ln, _, _ in es
                 if ln > 2 and abs((an - t + np.pi / 2) % np.pi - np.pi / 2) < 0.035 and abs(o - rho) < reach]
            if c:
                return min(c)[1], True
        co = corners @ n
        k = int(np.argmin(np.abs(co - rho)))
        if abs(co[k] - rho) < 0.7:
            best, bd = float(co[k]), True
        return best, bd is not None

    def take(t, sel, need):
        n = (-math.sin(t), math.cos(t))
        per = CELL / (abs(math.cos(t)) + abs(math.sin(t)))  # border length a cell edge stands for
        rho = x * n[0] + z * n[1]
        while True:
            s = sel & ~used
            if s.sum() * per < need:
                return
            r = rho[s]
            lo = r.min() - 1
            h = np.bincount(((r - lo) / 0.25).astype(int), weights=w[s] * per, minlength=8)
            h = np.convolve(h, [0.5, 1, 1, 1, 0.5], mode="same")
            k = int(np.argmax(h))
            c = lo + (k + 0.5) * 0.25
            m = s & (np.abs(rho - c) < 0.75)
            if m.sum() * per < need:
                used[s & (np.abs(rho - c) < 0.3)] = True
                if (sel & ~used).sum() == s.sum():
                    return
                continue
            c = float(np.average(rho[m], weights=w[m]))
            c, _ = snap(t, c)
            if all(not (abs(tt - t) < 1e-6 and abs(cc - c) < 0.9) for tt, cc in lines):
                lines.append((t, c))
            used[m | (s & (np.abs(rho - c) < 0.95))] = True

    dd = np.stack([np.abs((ang - m + np.pi / 2) % np.pi - np.pi / 2) for m in main])
    near = dd.argmin(0)
    for i, t in enumerate(main):
        take(t, (near == i) & (dd[i] < math.radians(24)), min_len)
    # long borders that run another way (fans, chamfers)
    need = 9.0 if poly.area < 700 else 6.0
    for _ in range(10):
        s = ~used
        if s.sum() * 0.4 < 5:
            break
        best = None
        for t in np.radians(np.arange(0, 180, 4.0)):
            if min(abs((t - m + np.pi / 2) % np.pi - np.pi / 2) for m in main) < math.radians(10):
                continue
            q = s & (np.abs((ang - t + np.pi / 2) % np.pi - np.pi / 2) < math.radians(12))
            if q.sum() < 10:
                continue
            per = CELL / (abs(math.cos(t)) + abs(math.sin(t)))
            r = x[q] * -math.sin(t) + z[q] * math.cos(t)
            lo = r.min() - 1
            h = np.bincount(((r - lo) / 0.4).astype(int), minlength=6) * per
            h = np.convolve(h, [1, 1], mode="same")
            k = int(np.argmax(h))
            if best is None or h[k] > best[0]:
                best = (h[k], t)
        if best is None or best[0] < need:
            break
        before = int(used.sum())
        t = float(best[1])
        q = np.abs((ang - t + np.pi / 2) % np.pi - np.pi / 2) < math.radians(14)
        n0 = len(lines)
        take(t, q, need)
        if len(lines) == n0 or used.sum() == before:
            break
    return lines


def regularise(S: Surface, lab, kinds, poly: Polygon, hints=(), min_len: float = 2.5, wall: float = 1.1) -> list[tuple[int, Polygon]]:
    """The parts as polygons with straight edges that tile `poly` exactly: [(label, polygon)]."""
    if len(kinds) < 2:
        return [(next(iter(kinds), 0), poly)]
    lines = _cut_lines(S, lab, poly, hints, min_len)
    x0, z0, x1, z1 = poly.bounds
    cx, cz, far = (x0 + x1) / 2, (z0 + z1) / 2, math.hypot(x1 - x0, z1 - z0)
    geo = [LineString(r.coords) for r in [poly.exterior, *poly.interiors]]
    for t, rho in lines:
        n, d = np.array([-math.sin(t), math.cos(t)]), np.array([math.cos(t), math.sin(t)])
        c = np.array([cx, cz])
        p = c + n * (rho - c @ n)
        geo.append(LineString([p - d * far, p + d * far]))
    cells = [g for g in shapely.polygonize(shapely.get_parts(shapely.node(shapely.multilinestrings(geo)))).geoms]
    cells = [c for c in cells if c.area > 1e-6 and poly.contains(c.representative_point())]
    if len(cells) < 2:
        return [(max(kinds, key=lambda k: (lab == k).sum()), poly)]
    P = _parts(S, lab, kinds)
    ids = sorted(P)
    col = {k: i for i, k in enumerate(ids)}
    m = lab > 0
    tree = shapely.STRtree(cells)
    pts = shapely.points(S.X[m], S.Z[m])
    qi, ci = tree.query(pts, predicate="intersects")
    N = np.zeros((len(cells), len(ids)))
    lm = np.array([col.get(int(k), 0) for k in range(lab.max() + 1)])[lab[m]]
    np.add.at(N, (ci, lm[qi]), AREA)
    h = np.array([P[k].h for k in ids])
    D = 0.6 + np.minimum(np.abs(h[:, None] - h[None, :]), 3.0)
    for i, k in enumerate(ids):
        if P[k].kind != "flat":
            D[i, :] = np.maximum(D[i, :], 1.6)
            D[:, i] = np.maximum(D[:, i], 1.6)
    np.fill_diagonal(D, 0)
    U = N @ D  # cost of giving cell c to part l
    # shared edges between cells
    ai, bi = tree.query(cells, predicate="intersects")
    s = ai < bi
    ai, bi = ai[s], bi[s]
    ca = np.array(cells, dtype=object)
    ln = shapely.length(shapely.intersection(ca[ai], ca[bi]))
    s = ln > 1e-6
    ai, bi, ln = ai[s], bi[s], ln[s]
    adj = [[] for _ in cells]
    for i, j, l_ in zip(ai, bi, ln):
        adj[i].append((j, l_))
        adj[j].append((i, l_))
    L = U.argmin(1)
    empty = N.sum(1) < AREA
    order = np.argsort([c.area for c in cells])
    for _ in range(12):
        changed = 0
        for c in order:
            cost = U[c].copy()
            tot = 0.0
            for j, l_ in adj[c]:
                if empty[j] and _ == 0:
                    continue
                cost += wall * l_
                cost[L[j]] -= wall * l_
                tot += l_
            k = int(cost.argmin())
            if cost[k] < cost[L[c]] - 1e-9:
                L[c] = k
                changed += 1
        empty[:] = False
        if not changed:
            break
    return _assemble(cells, [ids[i] for i in L], P)


def _assemble(cells, labels, P, min_area: float = 8.0, min_wide: float = 1.5) -> list[tuple[int, Polygon]]:
    """Joins cells into one polygon per connected part and hands crumbs to a neighbour."""
    out: list[list] = []
    for k in sorted(set(labels)):
        g = shapely.union_all([c for c, l_ in zip(cells, labels) if l_ == k])
        out += [[k, p] for p in polygons_of(g)]
    while len(out) > 1:
        sizes = [(p.area, i) for i, (k, p) in enumerate(out)
                 if p.area < min_area or p.buffer(-min_wide / 2).is_empty]
        if not sizes:
            break
        _, i = min(sizes)
        k, p = out[i]
        best, bs = None, 0.0
        for j, (kj, q) in enumerate(out):
            if j == i:
                continue
            ln = p.boundary.intersection(q.boundary).length if p.distance(q) < 1e-6 else 0.0
            if ln < 1e-3:
                continue
            sc = ln / (0.6 + min(abs(P[kj].h - P[k].h), CAP) + (2.0 if P[kj].kind == "open" else 0))
            if sc > bs:
                best, bs = j, sc
        if best is None:
            break
        u = polygons_of(shapely.union_all([p, out[best][1]]))
        out[best][1] = max(u, key=lambda g: g.area)
        out.pop(i)
    return [(k, p) for k, p in out]


# ---------------------------------------------------------------- 4. roofs

def _eave_edges(S: Surface, grad, outline: Polygon, m, slope0: float):
    """Which outline edges the roof falls towards. Returns (edge indices, all edges are)."""
    from .roofs import ring_edges

    gx, gz, ok = grad
    X, Z, gx, gz = S.X[m & ok], S.Z[m & ok], gx[m & ok], gz[m & ok]
    E = ring_edges(outline)
    if len(X) < 10:
        return set(range(len(E)))
    pts = np.stack([X, Z], 1)
    out, lens, undecided = set(), [], []
    for i, (a, b) in enumerate(E):
        d = b - a
        ln = float(np.hypot(*d))
        lens.append(ln)
        t = (pts - a) @ d / max(ln * ln, 1e-9)
        nin = np.array([-d[1], d[0]]) / max(ln, 1e-9)
        o = (pts - a) @ nin
        s = (t > 0.05) & (t < 0.95) & (o > 0.3) & (o < 3.5)
        if ln < 1.5 or s.sum() < 6:
            undecided.append(i)
            continue
        g = gx[s] * nin[0] + gz[s] * nin[1]
        if np.mean(g > 0.6 * slope0) > 0.4:
            out.add(i)
    n = 0
    from .roofs import _rings

    for r in _rings(outline):
        k = len(r)
        for i in range(n, n + k):
            if i in undecided:
                p, q = n + (i - n - 1) % k, n + (i - n + 1) % k
                if (p in out) or (q in out):
                    out.add(i)
        n += k
    return out


def _peak(r, bin_w=0.2):
    """Quick densest value."""
    lo = float(r.min())
    h = np.bincount(((r - lo) / bin_w).astype(np.int64))
    if len(h) > 2:
        g = h.astype(np.float64)
        g[1:] += 0.7 * h[:-1]
        g[:-1] += 0.7 * h[1:]
        h = g
    c = lo + (int(h.argmax()) + 0.5) * bin_w
    return float(np.median(r[np.abs(r - c) <= 1.5 * bin_w]))


def _fit_plane_err(y, d, small=2.0):
    """Best (error, eave, slope, cap) of y ~ min(eave + slope d, cap): mean |residual| cut at 2 m."""
    best = (math.inf, 0.0, 0.0, math.inf)
    if len(y) < 8:
        return best
    top = d > 0.75 * d.max()
    caps = [math.inf]
    if top.sum() >= 6:
        caps.append(_peak(y[top]))
    caps.append(float(np.percentile(y, 96)))

    def test(slopes):
        nonlocal best
        for s in slopes:
            r = y - s * d
            for cap in caps:
                q = r[y < cap - 0.3]
                if len(q) < 8:
                    continue
                e = _peak(q)
                if cap < e + 0.5:
                    continue
                err = float(np.minimum(np.abs(y - np.minimum(e + s * d, cap)), small).mean()) + (0.01 if math.isfinite(cap) else 0.0)
                if err < best[0]:
                    best = (err, e, float(s), cap)

    test((0.15, 0.22, 0.3, 0.4, 0.5, 0.62, 0.78, 1.0, 1.3, 1.7, 2.3))
    if best[2]:
        s = best[2]
        test((0.87 * s, 0.94 * s, 1.07 * s, 1.14 * s))
    return best


def fit_flat(y) -> tuple[float, float]:
    """(level, mean error cut at 2 m). A crowded roof (plant, pipes) takes an upper-middle level."""
    e = mode(y)
    if np.mean(np.abs(y - e) < 0.75) < 0.45:
        e = float(np.percentile(y, 60))
    return e, float(np.minimum(np.abs(y - e), 2.0).mean())


def _sample(S: Surface, poly, inset=0.6):
    p = poly.buffer(-inset)
    if p.is_empty or p.area < 4:
        p = poly
    x0, z0, x1, z1 = p.bounds
    i0, i1 = max(0, int((x0 - S.X[0, 0]) / CELL)), int((x1 - S.X[0, 0]) / CELL) + 2
    j0, j1 = max(0, int((z0 - S.Z[0, 0]) / CELL)), int((z1 - S.Z[0, 0]) / CELL) + 2
    out = np.zeros(S.H.shape, bool)
    s = (slice(j0, j1), slice(i0, i1))
    shapely.prepare(p)
    out[s] = shapely.contains_xy(p, S.X[s], S.Z[s])
    return out


def _inradius(poly: Polygon) -> float:
    return float(shapely.maximum_inscribed_circle(poly, tolerance=0.05).length)


def fit_pitched(S: Surface, grad, poly: Polygon, holes_filled: Polygon, points: int = 1200) -> tuple[float, Zone | None]:
    """Best pitched roof for a part. Returns (mean error cut at 2 m, zone)."""
    from .roofs import open_ends, ring_edges

    m = _sample(S, poly) & ~S.veg
    if m.sum() < 20:
        return math.inf, None
    outline = holes_filled.simplify(0.6, preserve_topology=True)
    if not outline.is_valid or outline.is_empty or abs(outline.area - holes_filled.area) > 0.06 * holes_filled.area:
        outline = holes_filled
    outline = orient(outline, 1.0)
    x, z, y = S.X[m], S.Z[m], S.H[m]
    if len(y) > points:
        i = np.random.default_rng(0).choice(len(y), points, replace=False)
        x, z, y = x[i], z[i], y[i]
    pts = shapely.points(x, z)
    gx, gz, ok = grad
    sl = np.hypot(gx, gz)[m & ok]
    s0 = float(np.median(sl)) if len(sl) else 0.4
    E = ring_edges(outline)
    every = frozenset(range(len(E)))
    L = np.array([np.hypot(*(b - a)) for a, b in E])
    sets = [frozenset(_eave_edges(S, grad, outline, m, s0)), every]
    if len(E) == 4:
        sets += [frozenset((0, 2)), frozenset((1, 3))]
    dmax = _inradius(outline)
    best = (math.inf, None)
    for ev in dict.fromkeys(sets):
        if not ev or (len(E) == 4 and len(ev) == 4 and len(y) < 1):
            continue
        reach = min(dmax + 2.0 if len(ev) > 1 else math.hypot(outline.bounds[2] - outline.bounds[0], outline.bounds[3] - outline.bounds[1]), 60.0)
        if len(ev) < len(E):
            reach = max(reach, 1.2 * dmax + 1)
            if len(ev) <= 2:
                reach = max(reach, float(L.max()))
        ext = open_ends(outline, ev, reach) if len(ev) < len(E) else outline
        d = np.asarray(shapely.distance(pts, ext.boundary))
        err, e, s, cap = _fit_plane_err(y, d)
        if err < best[0] - 0.01:
            peak = e + s * _inradius(ext)
            c = cap if math.isfinite(cap) and cap < peak - 0.25 else math.inf
            top = min(peak, c) if not math.isfinite(c) else c
            roof = "hipped" if len(ev) == len(E) or len(ev) > 2 else "gabled" if len(ev) == 2 else "skillion"
            zn = Zone(poly, roof, e, float(max(min(top, float(y.max()) + 1.0), e)), s, c, sorted(ev), outline,
                      fit={"reach": reach, "err": err})
            best = (err, zn)
    return best


def split_pitched(S: Surface, grad, poly: Polygon, fill, depth=0, others=()) -> list[tuple[float, Zone]]:
    """Fits a pitched part; where one roof does not describe it (wings of different height that meet), cuts it at an
    inside corner and fits both sides."""
    err, zn = fit_pitched(S, grad, poly, fill(poly))
    area = poly.area
    if zn is None:
        return []
    if err < 0.35 or depth >= 5 or area < 60:
        return [(err, zn)]
    cuts = []
    whole = Polygon(poly.exterior)
    from .roofs import _rings

    for r in _rings(poly):
        n = len(r)
        for i in range(n):
            a, b, c = r[i - 1], r[i], r[(i + 1) % n]
            d1, d2 = b - a, c - b
            if d1[0] * d2[1] - d1[1] * d2[0] >= -1e-3 * np.hypot(*d1) * np.hypot(*d2):
                continue  # convex
            if min(np.hypot(*d1), np.hypot(*d2)) < 1.5:
                continue
            cuts += [(b, d1 / np.hypot(*d1)), (b, -d2 / np.hypot(*d2))]
    best = None
    cand = []
    for b, d in cuts:
        ray = LineString([b - d * 0.01, b + d * 400]).intersection(whole)
        parts = [g for g in getattr(ray, "geoms", [ray]) if g.geom_type == "LineString" and g.length > 1]
        if not parts:
            continue
        seg = min(parts, key=lambda g: g.distance(shapely.Point(b)))
        if seg.distance(shapely.Point(b)) > 0.05 or seg.length > 0.7 * math.sqrt(area) + 15:
            continue
        cand.append((seg.length, b, d))
    cand.sort(key=lambda t: t[0])
    cand = cand[:16]
    if err > 0.5 and area > 250 and depth < 3:  # wings in one line: cuts straight across
        c = np.asarray(poly.exterior.coords)
        for t in directions(poly)[:1]:
            for d in (np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])):
                n = np.array([-d[1], d[0]])
                lo, hi = (c @ n).min(), (c @ n).max()
                for f in np.arange(0.1, 0.95, 0.1):
                    o = lo + (hi - lo) * f
                    g = LineString([n * o - d * 1e4, n * o + d * 1e4]).intersection(whole)
                    if g.geom_type == "LineString" and g.length > 3:
                        e = np.asarray(g.coords)
                        cand.append((g.length, e[0], (e[-1] - e[0]) / g.length))
    seen = []
    for ln, b, d in cand:
        q = shapely.polygonize(shapely.get_parts(shapely.node(shapely.union_all(
            [LineString(rr.coords) for rr in [poly.exterior, *poly.interiors]] + [LineString([b - d * 0.001, b + d * (ln + 0.001)])])))).geoms
        q = [g for g in q if poly.contains(g.representative_point())]
        if not 2 <= len(q) <= 3 or min(g.area for g in q) < 25:
            continue
        key = round(max(g.area for g in q), 0)
        if key in seen:
            continue
        seen.append(key)
        f = [fit_pitched(S, grad, g, fill(g), 350) for g in q]
        if any(v[1] is None for v in f):
            continue
        tot = sum(v[0] * g.area for v, g in zip(f, q))
        if best is None or tot + 1.2 * ln < best[0]:
            best = (tot + 1.2 * ln, q)
    if best is None or best[0] > err * area - 12:
        return [(err, zn)]
    out = []
    for g in best[1]:
        out += split_pitched(S, grad, g, fill, depth + 1)
    return out


def _fit_tilt(S: Surface, m):
    """Plane through a nearly flat part: (error, (a, b, c), rise over the part)."""
    x, z, y = S.X[m], S.Z[m], S.H[m]
    cx, cz = x.mean(), z.mean()
    A = np.stack([x - cx, z - cz, np.ones_like(x)], 1)
    w = np.ones(len(y))
    p = np.zeros(3)
    for _ in range(6):
        p = np.linalg.lstsq(A * w[:, None], y * w, rcond=None)[0]
        w = 1 / np.sqrt(np.maximum(np.abs(y - A @ p), 0.1))
    err = float(np.minimum(np.abs(y - A @ p), 2.0).mean())
    v = A[:, :2] @ p[:2]
    return err, (float(p[0]), float(p[1]), float(p[2] - p[0] * cx - p[1] * cz)), float(np.percentile(v, 98) - np.percentile(v, 2))


def split_faces(S: Surface, poly: Polygon, hints=()) -> list[tuple[float, Zone]]:
    """A roof of separate slopes (saw teeth, folded planes) that is no hip or gable: one lean-to per slope."""
    m = S.inside & shapely.contains_xy(poly, S.X, S.Z)
    gx, gz, _ = plane_fit(S.H, 3)
    sl = np.hypot(gx, gz)
    t0 = directions(poly)[0]
    k = np.round((np.arctan2(gz, gx) - t0) / (np.pi / 2)).astype(int) % 4
    cls = np.where(sl < 0.12, 0, k + 1)
    votes = np.stack([ndimage.uniform_filter(((cls == c) & m).astype(np.float32), 5) for c in range(5)])
    cls = votes.argmax(0)
    lab = _chain(m, S.H, 1.2, cls)
    cnt = np.bincount(lab.ravel())
    lab = _fill_small(lab, m, S.H, int(20 / AREA))
    ids = [int(i) for i in np.unique(lab) if i > 0]
    if not 2 <= len(ids) <= 14 or len(cnt) < 2:
        return []
    T = Surface(S.X, S.Z, S.H, S.gnd, np.zeros_like(S.open), S.veg, m)
    kinds = {i: "pitched" for i in ids}
    out = []
    for _, p in regularise(T, lab, kinds, poly, hints):
        q = _sample(S, p, 0.4)
        if q.sum() < 12:
            return []
        terr, pl, rise = _fit_tilt(S, q)
        e, err = fit_flat(S.H[q])
        if rise > 0.8 and terr < err - 0.1 and math.hypot(pl[0], pl[1]) < 1.6:
            out.append((terr, _tilted(p, pl, terr)))
        else:
            out.append((err, Zone(p, "flat", e, e, fit={"err": err})))
    return out


def _tilted(p: Polygon, pl, err) -> Zone:
    c = np.asarray(p.exterior.coords)
    ys = pl[0] * c[:, 0] + pl[1] * c[:, 1] + pl[2]
    return Zone(p, "skillion", float(ys.min()), float(ys.max()), math.hypot(pl[0], pl[1]), fit={"err": err, "plane": pl})


def build(poly: Polygon, sv: Survey, hints=()) -> tuple[list[Zone], Polygon, dict] | None:
    """Zones that tile the footprint (without the ground it does not cover): (zones, footprint, info)."""
    S = surface(poly, sv)
    if S is None or S.inside.sum() < 30:
        return None
    lab, kinds = segment(S)
    a = poly.area
    min_area, min_step = (16.0, 1.6) if a < 450 else (12.0, 1.2) if a < 1200 else (max(9.0, 0.003 * a), 1.0)
    lab, kinds = tidy(S, lab, kinds, min_area, min_step)
    if not kinds:
        return None
    parts = regularise(S, lab, kinds, poly, hints)
    gx, gz, res = plane_fit(S.H)
    sl = np.hypot(gx, gz)
    grad = (gx, gz, (sl > 0.2) & (sl < 2.4) & (res < 0.1 + 0.06 * sl) & S.inside)
    solid = [(k, p) for k, p in parts if kinds.get(k) != "open"]
    if not solid:
        return None
    hole_polys = [Polygon(r) for r in poly.interiors] + [p for k, p in parts if kinds.get(k) == "open"]

    def fill(p: Polygon) -> Polygon:
        """The part with the zones that stand inside it filled in, but not the courtyards."""
        keep = [h for h in p.interiors if any(Polygon(h).intersection(c).area > 0.5 * Polygon(h).area for c in hole_polys)]
        return Polygon(p.exterior, keep)

    zones: list[Zone] = []
    for k, p in solid:
        p = Polygon(p.exterior, p.interiors)
        m = _sample(S, p)
        if (m & ~S.veg).sum() >= 12:
            m &= ~S.veg
        if m.sum() < 4:
            m = shapely.contains_xy(p.buffer(0.3), S.X, S.Z)
        if not m.any():
            continue
        y = S.H[m]
        e, err = fit_flat(y)
        flat = Zone(p, "flat", e, e, fit={"err": err})
        best = err
        # Steep roofs full of dormers and chimneys have no even faces to tell them by, only their slope and a poor flat fit.
        broken = err > 0.6 and p.area > 40 and 0.4 < float(np.median(sl[m])) < 2.4
        if kinds.get(k) == "pitched" or broken:
            got = split_pitched(S, grad, p, fill)
            tot = sum(e_ * z.poly.area for e_, z in got) / p.area if got else math.inf
            if broken and kinds.get(k) != "pitched" and got:  # it must also leave less of the roof far off than a flat one
                wide = lambda h: float((np.abs(y - h) > 2.0).mean())  # noqa: E731
                if wide(np.nan_to_num(heights([z for _, z in got], S.X[m], S.Z[m]), nan=e)) > 0.8 * wide(e):
                    tot = math.inf
            if tot < (0.9 if kinds.get(k) == "pitched" else 0.85) * err:
                best = tot
            else:
                got = []
            if best > 0.6 and p.area > 80:
                alt = split_faces(S, p, hints)
                t2 = sum(e_ * z.poly.area for e_, z in alt) / p.area if alt else math.inf
                if t2 < 0.65 * best:
                    got = alt
            if got:
                zones += [z for _, z in got]
                continue
        if len(y) >= 40:
            terr, pl, rise = _fit_tilt(S, m)
            if rise > 1.4 and terr < 0.5 * err and math.hypot(pl[0], pl[1]) < 0.9:
                flat = _tilted(p, pl, terr)
        zones.append(flat)
    for i, z in enumerate(zones):  # a steep tall slope is the edge of a higher roof in the wrong place, not a roof
        if z.roof == "skillion" and z.slope > 0.9 and z.top - z.eave > 4:
            m = _sample(S, z.poly)
            y = S.H[m if m.any() else S.inside & shapely.contains_xy(z.poly.buffer(0.3), S.X, S.Z)]
            if len(y):
                e, err = fit_flat(y)
                zones[i] = Zone(z.poly, "flat", e, e, fit={"err": err})
    foot = shapely.union_all([z.poly for z in zones])
    ps = polygons_of(foot)
    if not ps:
        return None
    return zones, foot, {"S": S, "lab": lab, "kinds": kinds, "parts": parts}


def roof_faces(z: Zone):
    """Roof faces of a zone (see roofs.pitched_faces)."""
    from .roofs import pitched_faces

    if "plane" in z.fit:
        return [(z.poly, z.fit["plane"])]
    if z.roof in ("flat", "dome") or z.outline is None:
        return [(z.poly, (0.0, 0.0, z.eave))]
    return pitched_faces(z.poly, z.outline, z.eaves, z.eave, z.slope, z.cap, z.fit["reach"])


def heights(zs: list[Zone], X, Z) -> np.ndarray:
    """Drawn roof height at points (NaN outside every zone)."""
    out = np.full(X.shape, np.nan)
    for z in zs:
        for p, (a, b, c) in z.faces or roof_faces(z):
            m = shapely.contains_xy(p, X, Z)
            out[m] = a * X[m] + b * Z[m] + c
    return out
