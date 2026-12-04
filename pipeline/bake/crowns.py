"""Tree crowns from the lidar surface: which cells are canopy, one region per crown, one disc per region.

Heights alone can't tell a wide oak from a clump: the canopy is cut into regions round every local top (watershed), then
neighbouring regions are joined again when only a shallow dip separates them and the joint crown is still a plausible
size for its height. Trunks known from a survey (the city's street trees, OSM) are kept as separate crowns. Each region
becomes a disc with the region's area, long regions several; what stays uncovered is filled with lower crowns.
"""
import heapq
import math

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from .grids import Grid

MIN_H = 3.0  # canopy starts here; lower plants are shrubs


def half_metre_surface(dsm: np.ndarray, dtm: np.ndarray, g: Grid) -> np.ndarray:
    """Surface height above the ground on g.sub(2); empty cells take the highest neighbour."""
    h = np.where(np.isfinite(dsm), dsm, -1e9)[: g.nz * 2, : g.nx * 2]
    filled = ndimage.maximum_filter(h, size=3)
    h = np.where(h < -1e8, filled, h)
    ground = ndimage.zoom(dtm, 2, order=1, grid_mode=True, mode="nearest")
    return np.where(h < -1e8, 0, np.clip(h - ground, 0, 90)).astype(np.float32)


def plant_mask(hag: np.ndarray, ndvi: np.ndarray, multi: np.ndarray, near_wall: np.ndarray, known: np.ndarray,
               min_h: float = MIN_H) -> np.ndarray:
    """Cells (0.5 m) higher than min_h that are leaves and branches, not roofs, poles, wires or awnings.

    ndvi: 0.5 m, the 2022 aerial. multi: 1 m, share of lidar returns from split pulses (leaves let a pulse through,
    roofs don't). near_wall: within ~2 m of a footprint, where wall edges split pulses too. known: cells within a couple
    of metres of a surveyed trunk: pruned planes are mostly wood in both surveys.
    """
    m2 = np.repeat(np.repeat(ndimage.uniform_filter(multi, 3), 2, 0), 2, 1)[: hag.shape[0], : hag.shape[1]]
    v = ndimage.gaussian_filter(ndvi, 1.2)
    leaf = (v > 0.05) & (m2 > 0.25) | (v > 0.13) | (v > -0.06) & (m2 > 0.6)
    leaf &= ~near_wall | (v > 0.07) & (m2 > 0.3) | (v > 0.2)
    m = (hag > min_h) & (leaf | known)
    # Wires and poles are thinner than 1.5 m: gone after an opening. Keep what touches a surviving core.
    disc = np.hypot(*np.mgrid[-2:3, -2:3]) <= 2.1
    core = ndimage.binary_opening(m, np.ones((3, 3), bool))
    m &= ndimage.binary_dilation(core, disc)
    m = ndimage.binary_closing(m, np.ones((3, 3), bool)) & (hag > min_h * 0.7)
    lab, n = ndimage.label(m)
    if n:
        size = np.bincount(lab.ravel())
        m &= size[lab] >= 12  # 3 m2
    return m


def max_radius(h):
    """Widest plausible crown (m) for a height: open-grown live oaks and planes are about as wide as tall."""
    return np.clip(0.62 * np.asarray(h, np.float64) + 0.4, 1.8, 10.5)


def regions(hag: np.ndarray, mask: np.ndarray, seeds: np.ndarray, dip=(0.5, 0.09)) -> np.ndarray:
    """Labels (0 = none) of crown regions on the 0.5 m grid. seeds: (k, 2) row/column of known trunks."""
    s = np.where(mask, hag, 0)
    closed = ndimage.grey_closing(s, size=(3, 3))
    sm = ndimage.gaussian_filter(closed, 1.2)  # 0.6 m
    wide = ndimage.gaussian_filter(closed, 2.2)  # 1.1 m, for tall crowns
    sm = np.where(hag > 14, 0.4 * sm + 0.6 * wide, sm)
    sm = np.where(mask, sm, 0)
    peak = (sm >= ndimage.maximum_filter(sm, size=5) - 1e-6) & mask
    lab, n = ndimage.label(peak, np.ones((3, 3), int))
    fixed = np.zeros(n + 1 + len(seeds), bool)
    if len(seeds):
        r, c = seeds[:, 0], seeds[:, 1]
        for i, (a, b) in enumerate(zip(r, c)):
            lab[max(0, a - 1):a + 2, max(0, b - 1):b + 2] = n + 1 + i
        fixed[n + 1:] = True
        # a peak within 1.6 m of a trunk is that tree's own top
        pr, pc = np.nonzero(peak)
        t = cKDTree(seeds)
        dist, at = t.query(np.stack([pr, pc], 1), distance_upper_bound=3.2)
        near = np.isfinite(dist)
        lab[pr[near], pc[near]] = n + 1 + at[near]
    return merge(flood(sm, np.where(mask, lab, 0).astype(np.int32), mask), sm, fixed, dip)


def flood(sm: np.ndarray, lab: np.ndarray, mask: np.ndarray, step: float = 0.08) -> np.ndarray:
    """Labels spread downhill from the markers, level by level (`step` m), so that a cell goes to the top it slopes up to.
    (scipy's watershed_ift follows the gentlest steps instead, and lets a crown flow round its neighbour's rim.)"""
    W = sm.shape[1]
    near = np.array([-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1])
    inside = mask.copy()
    inside[[0, -1]] = inside[:, [0, -1]] = False
    cells = np.flatnonzero(inside)
    h = sm.ravel()
    level = np.floor(h[cells] / step).astype(np.int32)
    order = np.argsort(-level, kind="stable")
    cells, level = cells[order], level[order]
    cuts = np.flatnonzero(np.diff(level)) + 1
    out = lab.copy().ravel()
    wait = np.zeros(0, np.int64)
    for part in np.split(cells, cuts):
        todo = np.concatenate([wait, part[out[part] == 0]])
        while len(todo):
            nb = todo[:, None] + near
            up = np.where(out[nb] > 0, h[nb], -1.0)
            best = up.argmax(1)
            got = up[np.arange(len(todo)), best] >= 0
            if not got.any():
                break
            out[todo[got]] = out[nb[got, best[got]]]
            todo = todo[~got]
        wait = todo
    return out.reshape(sm.shape)


def merge(ws: np.ndarray, sm: np.ndarray, fixed: np.ndarray, dip) -> np.ndarray:
    """Joins neighbours across shallow dips, strongest link first, while the joint crown stays plausible."""
    n = int(ws.max()) + 1
    area = np.bincount(ws.ravel(), minlength=n).astype(np.float64) / 4
    peak = np.zeros(n)
    np.maximum.at(peak, ws.ravel(), sm.ravel())
    rr, cc = np.indices(ws.shape, dtype=np.float32)
    sx = np.bincount(ws.ravel(), weights=cc.ravel(), minlength=n)
    sz = np.bincount(ws.ravel(), weights=rr.ravel(), minlength=n)
    sxx = np.bincount(ws.ravel(), weights=(cc.ravel().astype(np.float64)) ** 2 + (rr.ravel().astype(np.float64)) ** 2, minlength=n)
    del rr, cc
    links: dict[tuple[int, int], list] = {}
    for a, b, ha, hb in ((ws[:, :-1], ws[:, 1:], sm[:, :-1], sm[:, 1:]), (ws[:-1], ws[1:], sm[:-1], sm[1:])):
        e = (a != b) & (a > 0) & (b > 0)
        la, lb, s = a[e], b[e], np.minimum(ha[e], hb[e])
        lo, hi = np.minimum(la, lb), np.maximum(la, lb)
        key = lo.astype(np.int64) * n + hi
        o = np.argsort(key, kind="stable")
        key, s = key[o], s[o]
        if not len(key):
            continue
        start = np.r_[0, np.nonzero(np.diff(key))[0] + 1]
        mx, ln = np.maximum.reduceat(s, start), np.diff(np.r_[start, len(key)])
        for k, m, c in zip(key[start], mx, ln):
            p = links.setdefault((int(k // n), int(k % n)), [0.0, 0])
            p[0] = max(p[0], float(m))
            p[1] += int(c)
    adj: dict[int, dict[int, list]] = {}
    for (a, b), v in links.items():
        adj.setdefault(a, {})[b] = v
        adj.setdefault(b, {})[a] = v
    parent = np.arange(n)
    px = area * 4

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def gain(a, b, sad, border):
        """> 0 when the two are one crown."""
        if fixed[a] and fixed[b]:
            return -1.0
        low, high = min(peak[a], peak[b]), max(peak[a], peak[b])
        A = area[a] + area[b]
        R = math.sqrt(A / math.pi)
        lim = float(max_radius(high))
        if R > lim:
            return -1.0
        small = min(area[a], area[b])
        # a sliver (too small for its height to be a tree) joins more easily
        sliver = small < math.pi * (0.35 + 0.045 * low) ** 2 * 2.2
        allow = dip[0] + dip[1] * low
        if sliver:
            allow *= 2.2
        # roundness: spread of the joint region against a disc of the same area
        m = px[a] + px[b]
        mx, mz = (sx[a] + sx[b]) / m, (sz[a] + sz[b]) / m
        var = (sxx[a] + sxx[b]) / m - mx * mx - mz * mz
        stretch = var / max(m / (2 * math.pi), 1e-6)  # 1 for a disc
        allow *= np.clip(2.2 - stretch, 0.15, 1.1)
        allow *= np.clip(1.75 - 1.0 * R / lim, 0.5, 1.3) if high < 19 else np.clip(1.5 - 0.9 * R / lim, 0.35, 1.2)
        return allow - (low - sad)

    heap = []
    for (a, b), (sad, border) in links.items():
        gn = gain(a, b, sad, border)
        if gn > 0:
            heapq.heappush(heap, (-gn, a, b, area[a] + area[b]))
    while heap:
        _, a, b, stamp = heapq.heappop(heap)
        if parent[a] != a or parent[b] != b or abs(area[a] + area[b] - stamp) > 1e-9:
            continue
        parent[b] = a
        for v in (area, sx, sz, sxx, px):
            v[a] += v[b]
        peak[a] = max(peak[a], peak[b])
        fixed[a] = fixed[a] or fixed[b]
        nb, na = adj.pop(b), adj[a]
        na.pop(b, None)
        for c, v in nb.items():
            if c == a:
                continue
            adj[c].pop(b, None)
            if c in na:
                na[c][0] = max(na[c][0], v[0])
                na[c][1] += v[1]
            else:
                na[c] = v
            adj[c][a] = na[c]
        for c, v in na.items():
            gn = gain(a, c, *v)
            if gn > 0:
                heapq.heappush(heap, (-gn, a, c, area[a] + area[c]))
    root = np.array([find(i) for i in range(n)])
    _, inv = np.unique(root, return_inverse=True)
    return inv[ws].astype(np.int32) if inv[0] == 0 else np.where(ws > 0, inv[ws] + 1, 0).astype(np.int32)


def discs(lab: np.ndarray, hag: np.ndarray) -> dict:
    """One disc per region (several for long ones): x, z in cells, r in metres (equal area), h (98th percentile)."""
    n = int(lab.max()) + 1
    order = np.argsort(lab.ravel(), kind="stable")
    sl = lab.ravel()[order]
    starts = np.searchsorted(sl, np.arange(1, n + 1))
    W = lab.shape[1]
    out = []
    rng = np.random.default_rng(5)
    for i in range(1, n):
        idx = order[starts[i - 1]:starts[i]]
        if len(idx) < 8:
            continue
        c, r, h = (idx % W).astype(float), (idx // W).astype(float), hag.ravel()[idx]
        P = np.stack([c, r], 1)
        A = len(idx) / 4
        R = math.sqrt(A / math.pi)
        hm = float(np.percentile(h, 98))
        cov = np.cov(P.T) / 4  # m2
        ev = np.sqrt(np.maximum(np.linalg.eigvalsh(cov), 1e-6)) * 2  # half axes (m) of the matching ellipse
        k = 1
        if ev[1] > 1.55 * ev[0] and ev[1] > 1.6:
            k = int(np.clip(round(ev[1] / max(ev[0], 0.9)), 2, 5))
        k = max(k, int(math.ceil((R / float(max_radius(hm))) ** 2 - 0.15)))
        if k == 1:
            w = np.clip(h - 0.5 * hm, 0.05, None)
            cx, cz = (P * w[:, None]).sum(0) / w.sum() * 0.35 + P.mean(0) * 0.65
            out.append((cx, cz, R, hm, i, A))
            continue
        C = P[rng.choice(len(P), k, replace=False)]
        a, v = np.linalg.eigh(cov)
        C = P.mean(0) + v[:, 1][None] * (np.linspace(-1, 1, k) * ev[1] * 2 * 0.75)[:, None]
        for _ in range(8):
            d = ((P[:, None] - C[None]) ** 2).sum(-1).argmin(1)
            C = np.stack([P[d == j].mean(0) if (d == j).any() else C[j] for j in range(k)])
        for j in range(k):
            q = d == j
            if q.sum() < 8:
                continue
            out.append((C[j, 0], C[j, 1], math.sqrt(q.sum() / 4 / math.pi), float(np.percentile(h[q], 98)), i, q.sum() / 4))
    a = np.array(out, np.float64).reshape(-1, 6)
    return dict(c=a[:, 0], r=a[:, 1], R=a[:, 2], h=a[:, 3], lab=a[:, 4].astype(int), area=a[:, 5])


def paint(shape, c, r, R_cells) -> np.ndarray:
    """How many discs cover each cell."""
    m = np.zeros(shape, np.uint8)
    for a, b, q in zip(c, r, R_cells):
        c0, c1 = max(0, int(math.ceil(a - q))), min(shape[1] - 1, int(a + q))
        r0, r1 = max(0, int(math.ceil(b - q))), min(shape[0] - 1, int(b + q))
        if c1 < c0 or r1 < r0:
            continue
        dx, dz = np.arange(c0, c1 + 1) - a, np.arange(r0, r1 + 1) - b
        m[r0:r1 + 1, c0:c1 + 1] += (dx[None] ** 2 + dz[:, None] ** 2 <= q * q).astype(np.uint8)
    return m


def fill_gaps(mask: np.ndarray, hag: np.ndarray, d: dict, min_r: float = 1.6, rounds: int = 3) -> dict:
    """More crowns where canopy is left uncovered: at the middle of each bare patch, as big as the patch allows."""
    for _ in range(rounds):
        bare = mask & (paint(mask.shape, d["c"], d["r"], d["R"] * 2) == 0)
        dt = ndimage.distance_transform_edt(bare) / 2
        sm = ndimage.gaussian_filter(dt, 1.0)
        pk = (sm >= ndimage.maximum_filter(sm, size=9) - 1e-6) & (dt >= min_r * 0.75)
        r, c = np.nonzero(pk)
        if not len(r):
            break
        o = np.argsort(-dt[r, c])
        r, c = r[o], c[o]
        R = dt[r, c] * 1.25 + 0.2  # reaches a little under its neighbours
        keep, tree = [], []
        for i in range(len(r)):  # bigger first; not on top of one just placed
            if all((r[i] - r[j]) ** 2 + (c[i] - c[j]) ** 2 > ((R[i] + R[j]) * 2 * 0.62) ** 2 for j in tree[-40:]):
                keep.append(i)
                tree.append(i)
        r, c, R = r[keep], c[keep], np.maximum(R[keep], min_r)
        hh = ndimage.maximum_filter(np.where(mask, hag, 0), size=5)[r, c]
        d = {k: np.concatenate([d[k], v]) for k, v in dict(c=c, r=r, R=R, h=hh, lab=np.zeros(len(r), int), area=math.pi * R * R).items()}
    return d


def least_radius(h):
    """Narrowest crown (m) worth its own tree: a young street tree has 1 m, a 30 m redwood at least 2.2."""
    return 0.95 + 0.042 * np.asarray(h, np.float64)


def prune(mask: np.ndarray, d: dict, known: np.ndarray) -> dict:
    """Drops slivers: thin discs whose canopy their neighbours mostly cover already, smallest first. known: surveyed trunks."""
    cnt = paint(mask.shape, d["c"], d["r"], d["R"] * 2).astype(np.int16)
    keep = np.ones(len(d["c"]), bool)
    lean = d["R"] / least_radius(d["h"])
    for i in np.argsort(lean):
        if lean[i] > 2.4:
            break
        if known[i]:
            continue
        a, b, q = d["c"][i], d["r"][i], d["R"][i] * 2
        r0, r1, c0, c1 = max(0, int(b - q)), min(mask.shape[0], int(b + q) + 2), max(0, int(a - q)), min(mask.shape[1], int(a + q) + 2)
        if r1 <= r0 or c1 <= c0:
            continue
        D = (np.arange(c0, c1) - a)[None] ** 2 + (np.arange(r0, r1) - b)[:, None] ** 2 <= q * q
        own = (D & mask[r0:r1, c0:c1] & (cnt[r0:r1, c0:c1] == 1)).sum() / max(D.sum(), 1)
        if own < np.interp(lean[i], [0.8, 1.2, 2.4], [0.8, 0.5, 0.22]):
            keep[i] = False
            cnt[r0:r1, c0:c1] -= D
    return {k: v[keep] for k, v in d.items()}


def fit(mask: np.ndarray, d: dict, iters: int = 6, lo: float = 0.75, hi: float = 1.45) -> dict:
    """Grows and shrinks discs a little so that together they cover the canopy and not much else."""
    R0 = d["R"].copy()
    R = R0.copy()
    for _ in range(iters):
        cnt = paint(mask.shape, d["c"], d["r"], R * 2)
        for i in range(len(R)):
            a, b, q = d["c"][i], d["r"][i], R[i] * 2
            s = q + 2.4
            r0, r1, c0, c1 = max(0, int(b - s)), min(mask.shape[0], int(b + s) + 2), max(0, int(a - s)), min(mask.shape[1], int(a + s) + 2)
            if r1 <= r0 or c1 <= c0:
                continue
            dx, dz = np.arange(c0, c1) - a, np.arange(r0, r1) - b
            D = np.sqrt(dx[None] ** 2 + dz[:, None] ** 2)
            out = (D > q) & (D <= q + 1.6)
            inn = (D <= q) & (D > q - 1.6)
            sub, cn = mask[r0:r1, c0:c1], cnt[r0:r1, c0:c1]
            win = (sub & (cn == 0) & out).sum() - (~sub & (cn == 0) & out).sum()  # ring just outside: canopy won, ground lost
            lose = (~sub & (cn == 1) & inn).sum() - (sub & (cn == 1) & inn).sum()  # ring just inside, only this disc's
            if win > 0 and win >= lose:
                R[i] = min(R[i] + 0.3, R0[i] * hi)
            elif lose > 0:
                R[i] = max(R[i] - 0.3, R0[i] * lo, 0.9)
    return {**d, "R": R}
