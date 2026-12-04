"""
What every half metre of open ground is made of.

1. Evidence (`unary`): for each cell, how well the aerial's colour and near-infrared and the lidar's brightness of the
   ground fit asphalt, concrete, brick, soil, dry grass, lawn and dark planting. Under trees and in shade only the
   lidar speaks, and the mapped paths.
2. Paving (`paved_mask`): paved or not, from the evidence plus the OpenStreetMap ways; then its outline is traced and
   straightened into polygons, because people build in straight lines and smooth curves.
3. Material of the paving, decided well inside each piece of it (cells on an edge mix two materials) and spread out
   to its edges; kind of planting the same way.
4. Things maps know better than photos (pitches, courts, pools, car parks) and places corrected by hand
   (pipeline/surfaces.json) go on top.

The output is a list of painted layers (class, polygons, direction), bottom first, over a raster of the natural
ground; groundmap.py draws it.
"""
import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import Polygon

# Surface classes: the numbers are stored in the surface tiles (5 bits) and read by src/world/surface.ts.
CLASSES = ["none", "asphalt", "road", "concrete", "slab", "brick", "tile", "stone", "gravel", "lawn", "dry", "ivy",
           "mulch", "woodland", "turf", "court", "track", "pool", "pond", "creekBed", "creekBank", "clay", "steps",
           "aqua", "dirt", "planting", "sand", "bare", "yard", "scrub", "field", "courtEdge"]
ID = {k: i for i, k in enumerate(CLASSES)}
PAVED = {"asphalt", "road", "concrete", "slab", "brick", "tile", "stone", "steps", "court", "courtEdge"}

# Evidence classes: mean and spread of (NDVI, red - blue, brightness, lidar brightness / 1000) on clear examples,
# measured on OSM-tagged roads, concrete sidewalks, lawns, grassland and on plazas of known paving.
EV = {
    "asphalt": ((-0.090, 0.028), (-11, 7), (152, 12), (37.5, 3.6)),
    "concrete": ((-0.065, 0.022), (-5, 7), (177, 14), (45.3, 2.8)),
    "brick": ((-0.060, 0.020), (11, 6), (165, 9), (47.8, 2.2)),
    "mulch": ((-0.030, 0.030), (14, 8), (160, 15), (54.0, 3.0)),
    "dry": ((-0.020, 0.030), (19, 6), (150, 10), (50.7, 2.2)),
    "lawn": ((0.190, 0.070), (8, 9), (126, 11), (54.8, 2.0)),
    "shrub": ((0.200, 0.100), (2, 10), (105, 14), (52.5, 3.0)),
}
EVK = list(EV)
HARD = [0, 1, 2]
SOFT = [3, 4, 5, 6]


def unary(rgbn: np.ndarray, inten: np.ndarray, cnt: np.ndarray, hidden: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Log-likelihood of every evidence class per cell, and how much was seen there (0 nothing, 1 plenty).
    hidden: cells whose photo shows something else than the ground (tree crowns, roofs)."""
    r, g, b, n = (rgbn[..., i] for i in range(4))
    v = (r + g + b) / 3
    nd = (n - r) / np.maximum(n + r, 1)
    rb = r - b
    shade = (v < 128) & (nd < 0.1) & (rb < 0)
    seen = np.where(hidden | shade, 0.0, 1.0).astype(np.float32)
    w = ndimage.gaussian_filter(cnt.astype(np.float32), 0.9)
    i = ndimage.gaussian_filter(inten * cnt, 0.9) / np.maximum(w, 1e-3) / 1000
    lw = np.clip(w / 0.12, 0, 1)
    out = []
    for (a, sa), (c, sc), (e, se), (h, sh) in EV.values():
        lp = np.maximum(-0.5 * (((nd - a) / sa) ** 2 + ((rb - c) / sc) ** 2 + ((v - e) / se) ** 2), -12)
        li = -0.5 * np.minimum(((i - h) / sh) ** 2, 16)
        out.append((seen * 0.6 * (lp - np.log(sa * sc * se * 10)) + lw * (li - np.log(sh))).astype(np.float32))
    return np.stack(out), np.maximum(seen, lw)


def despeckle(m: np.ndarray, island: int, hole: int) -> np.ndarray:
    """Removes set pieces under `island` cells and fills holes under `hole` cells."""
    for val, lim in ((True, island), (False, hole)):
        lab, k = ndimage.label(m == val)
        if k:
            small = np.bincount(lab.ravel()) < lim
            small[0] = False
            m = np.where(small[lab], not val, m)
    return m


def spread(lab: np.ndarray, ok: np.ndarray) -> np.ndarray:
    """Labels of the cells in `ok`, carried to every other cell from the nearest one."""
    if ok.all() or not ok.any():
        return lab
    iz, ix = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
    return lab[iz, ix]


def vote(score: np.ndarray, ok: np.ndarray, sigma: float) -> np.ndarray:
    """Per-class scores averaged over the cells in `ok` around each cell."""
    w = ndimage.gaussian_filter(ok.astype(np.float32), sigma)
    return np.stack([ndimage.gaussian_filter(np.where(ok, s, 0), sigma) for s in score]) / np.maximum(w, 1e-4)


# ------------------------------------------------------------------------------------------------
# Outlines


def trace(field: np.ndarray, level: float = 0.0) -> list[np.ndarray]:
    """Closed outlines (n, 2) in (column, row) cell coordinates round the cells where field > level, set cells on the
    left hand side going round; each point is moved to where the field crosses the level (linear between cells)."""
    f = np.pad(field.astype(np.float32) - level, 1, constant_values=-1.0)
    m = f > 0
    H, W = m.shape
    # crack edges between a set and an unset cell, keyed by their start corner (row * (W + 1) + col)
    # directions: 0 east, 1 south, 2 west, 3 north in (row down) image coordinates
    step = (1, W + 1, -1, -(W + 1))
    edges: dict[int, list] = {}
    S = W + 1

    def put(rows, cols, start, d):
        for k, r, c in zip(start(rows, cols).tolist(), rows.tolist(), cols.tolist()):
            edges.setdefault(k, []).append((d, r, c))

    r, c = np.nonzero(m[1:, :] & ~m[:-1, :])  # top side of cell (r + 1, c): walk east
    put(r + 1, c, lambda a, b: a * S + b, 0)
    r, c = np.nonzero(m[:, :-1] & ~m[:, 1:])  # right side: walk south
    put(r, c, lambda a, b: a * S + b + 1, 1)
    r, c = np.nonzero(m[:-1, :] & ~m[1:, :])  # bottom side: walk west
    put(r, c, lambda a, b: (a + 1) * S + b + 1, 2)
    r, c = np.nonzero(m[:, 1:] & ~m[:, :-1])  # left side: walk north
    put(r, c + 1, lambda a, b: (a + 1) * S + b, 3)
    out = []
    nb = ((-1, 0), (0, 1), (1, 0), (0, -1))  # the unset neighbour across each side
    while edges:
        k0, lst = next(iter(edges.items()))
        k, d = k0, lst[0][0]
        pts = []
        while True:
            lst = edges[k]
            j = 0
            if len(lst) > 1:  # two outlines touch at a corner: turn right (keep diagonal cells apart)
                want = [(d + 1) % 4, d, (d + 3) % 4]
                j = min(range(len(lst)), key=lambda q: want.index(lst[q][0]) if lst[q][0] in want else 9)
            d, cr, cc = lst.pop(j)
            if not lst:
                del edges[k]
            a = f[cr, cc]
            o = f[cr + nb[d][0], cc + nb[d][1]]
            t = a / (a - o)  # 0..1 from this cell's centre to the neighbour's
            pts.append((cc + nb[d][1] * t - 1, cr + nb[d][0] * t - 1))
            k += step[d]
            if k == k0:
                break
        if len(pts) >= 4:
            out.append(np.asarray(pts))
    return out


def tidy(xy: np.ndarray, tol: float, smooth: float = 32.0) -> np.ndarray:
    """A dense outline as straight runs and smooth curves: simplified to within `tol`, each run refitted to all the
    points it stands for, then gentle turns (under `smooth` degrees) rounded, real corners left sharp."""
    n = len(xy)
    ring = np.vstack([xy, xy[:1]])
    # start at a far corner so the seam is a real vertex
    c = xy.mean(0)
    k0 = int(np.argmax(((xy - c) ** 2).sum(1)))
    ring = np.vstack([xy[k0:], xy[:k0], xy[k0:k0 + 1]])
    keep = np.zeros(n + 1, bool)
    half = n // 2
    stack = [(0, half), (half, n)]
    keep[[0, half, n]] = True
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        p, q = ring[a], ring[b]
        d = q - p
        ln = np.hypot(*d)
        seg = ring[a + 1:b] - p
        e = np.abs(seg[:, 0] * d[1] - seg[:, 1] * d[0]) / ln if ln > 1e-9 else np.hypot(seg[:, 0], seg[:, 1])
        j = int(np.argmax(e))
        if e[j] > tol:
            m = a + 1 + j
            keep[m] = True
            stack += [(a, m), (m, b)]
    idx = np.nonzero(keep)[0]
    if len(idx) < 4:
        return xy
    v = ring[idx]
    m = len(idx) - 1
    # line through all the points of each run
    cen, dr, good = np.zeros((m, 2)), np.zeros((m, 2)), np.zeros(m, bool)
    for i in range(m):
        a, b = idx[i], idx[i + 1]
        d = v[i + 1] - v[i]
        ln = np.hypot(*d)
        dr[i] = d / max(ln, 1e-9)
        cen[i] = (v[i] + v[i + 1]) / 2
        t = max(1, (b - a) // 10)  # the rounded ends of a run say little about its line
        pts = ring[a + t:b - t + 1]
        if ln > 2.0 and len(pts) >= 4:
            q = pts - pts.mean(0)
            _, _, vt = np.linalg.svd(q, full_matrices=False)
            u = vt[0] * np.sign(vt[0] @ dr[i])
            cen[i], dr[i], good[i] = pts.mean(0), u, True
    new = v[:-1].copy()
    for i in range(m):
        h = (i - 1) % m
        if not (good[h] and good[i]):
            j = i if good[i] else h if good[h] else -1
            if j >= 0:
                new[i] = cen[j] + dr[j] * ((v[i] - cen[j]) @ dr[j])
            continue
        cr = dr[h][0] * dr[i][1] - dr[h][1] * dr[i][0]
        if abs(cr) > 0.17:
            w = cen[i] - cen[h]
            s = (w[0] * dr[i][1] - w[1] * dr[i][0]) / cr
            q = cen[h] + dr[h] * s
        else:
            q = (cen[h] + dr[h] * ((v[i] - cen[h]) @ dr[h]) + cen[i] + dr[i] * ((v[i] - cen[i]) @ dr[i])) / 2
        if np.hypot(*(q - v[i])) < 1.2:
            new[i] = q
    for _ in range(2):
        m = len(new)
        prv, nxt = np.roll(new, 1, 0), np.roll(new, -1, 0)
        a, b = new - prv, nxt - new
        ang = np.degrees(np.abs(np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1))))
        out = []
        for i in range(m):
            if ang[i] < smooth and ang[i] > 2:
                la, lb = np.hypot(*a[i]), np.hypot(*b[i])
                out += [new[i] - a[i] * min(0.25, 2.5 / max(la, 1e-9)), new[i] + b[i] * min(0.25, 2.5 / max(lb, 1e-9))]
            else:
                out.append(new[i])
        new = np.asarray(out)
    return new


def outlines(field: np.ndarray, grid, level: float = 0.0, tol: float = 0.3, min_area: float = 1.5) -> list[Polygon]:
    """Polygons (world metres, holes included) of the region field > level, with tidied outlines."""
    import shapely

    shells, holes = [], []
    for ring in trace(field, level):
        xy = np.c_[grid.x0 + ring[:, 0] * grid.cell, grid.z0 + ring[:, 1] * grid.cell]
        signed = 0.5 * np.sum(xy[:, 0] * np.roll(xy[:, 1], -1) - np.roll(xy[:, 0], -1) * xy[:, 1])
        if abs(signed) < min_area:
            continue
        p = Polygon(tidy(xy, tol))
        if not p.is_valid:
            p = p.buffer(0)
            if p.is_empty:
                continue
        (shells if signed > 0 else holes).append(p)
    if not shells:
        return []
    tree = shapely.STRtree(holes) if holes else None
    res = []
    for s in shells:
        if tree is not None:
            inner = [holes[i] for i in tree.query(s, predicate="intersects")]
            inner = [h for h in inner if s.contains(h.representative_point())]
            if inner:
                s = s.difference(shapely.union_all(inner))
        res += [q for q in getattr(s, "geoms", [s]) if isinstance(q, Polygon) and q.area >= min_area]
    return res


# ------------------------------------------------------------------------------------------------
# Mapped ways as a soft shape


def strip_field(items, grid, reach: float = 4.0) -> np.ndarray:
    """max over the (line, width) items of (width / 2 - distance to the line), metres, down to -reach."""
    out = np.full(grid.shape, -reach, np.float32)
    c = grid.cell
    for ln, w in items:
        xy = np.asarray(ln.coords)[:, :2]
        r = w / 2 + reach
        for (x0, z0), (x1, z1) in zip(xy[:-1], xy[1:]):
            # long runs in pieces, so a diagonal doesn't cost its whole bounding box
            k = max(1, int(np.ceil(np.hypot(x1 - x0, z1 - z0) / 24)))
            for j in range(k):
                ax, az = x0 + (x1 - x0) * j / k, z0 + (z1 - z0) * j / k
                bx, bz = x0 + (x1 - x0) * (j + 1) / k, z0 + (z1 - z0) * (j + 1) / k
                i0 = max(0, int((min(ax, bx) - r - grid.x0) / c))
                i1 = min(grid.nx, int((max(ax, bx) + r - grid.x0) / c) + 2)
                j0 = max(0, int((min(az, bz) - r - grid.z0) / c))
                j1 = min(grid.nz, int((max(az, bz) + r - grid.z0) / c) + 2)
                if i1 <= i0 or j1 <= j0:
                    continue
                X = grid.x0 + np.arange(i0, i1) * c - ax
                Z = (grid.z0 + np.arange(j0, j1) * c - az)[:, None]
                dx, dz = bx - ax, bz - az
                l2 = dx * dx + dz * dz
                t = np.clip((X * dx + Z * dz) / l2, 0, 1) if l2 > 0 else 0.0
                d = w / 2 - np.hypot(X - dx * t, Z - dz * t)
                v = out[j0:j1, i0:i1]
                np.maximum(v, d, out=v)
    return out


# ------------------------------------------------------------------------------------------------
# Paved or not


def paved_field(L, seen, bm, paths, lots=None) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(F, c, phi): F > 0 where the ground is paved, c how sure the sources are there (1 plain view, 0 nothing seen), phi
    the raw evidence per cell. bm: building footprints. paths: (line, width, kind)."""
    g = ndimage.gaussian_filter
    grid = paths["grid"]
    walks = strip_field([(p["line"], p["width"]) for p in paths["list"] if p["kind"] in ("footway", "cycleway", "steps")], grid)
    serv = strip_field([(p["line"], p["width"]) for p in paths["list"] if p["kind"] == "service"], grid)
    road = strip_field([(p["line"], p["width"]) for p in paths["list"] if p["kind"] in ("road", "major")], grid)
    phi = np.clip(np.logaddexp.reduce(L[HARD], 0) - np.logaddexp.reduce(L[SOFT], 0), -5, 5)
    c = np.clip(g(seen, 1.0) * 1.3 - 0.15, 0, 1)
    # the strip beside a wall is roof edge or shadow in the photo and a wall in the lidar: take the nearest open ground
    near = ndimage.binary_dilation(bm, iterations=5)
    src = (seen > 0.5) & ~near
    iz, ix = ndimage.distance_transform_edt(~src, return_distances=False, return_indices=True)
    fill = near & (seen < 0.5)
    phi = np.where(fill, phi[iz, ix] * 0.7, phi * np.minimum(seen, 1))
    c = np.where(fill, np.maximum(c, 0.6), c)
    S = np.maximum(np.maximum(np.clip(walks / 0.6, -2, 2), np.clip(serv / 0.6, -2, 2)), np.clip(road / 0.5, -2, 3) * 1.3)
    if lots is not None:
        S = np.where(lots, np.maximum(S, 1.3), S)
    big = g(phi, 4) / np.maximum(g(seen, 4), 0.05)
    F = g(phi, 0.8) * c + (1 - c) * (g(phi, 2.0) + 0.3 * np.clip(big, -3, 3) + 1.6 * S - 0.5) + c * 0.35 * S
    F = np.clip(F, -4, 4)
    F = g(F, 0.7) * c + g(F, 1.8) * (1 - c)
    F = np.where(road > 0, np.maximum(F, 1), F)
    m = despeckle(F > 0, 28, 20)
    return np.where(m, np.maximum(F, 0.05), np.minimum(F, -0.05)).astype(np.float32), c.astype(np.float32), phi.astype(np.float32)


# ------------------------------------------------------------------------------------------------
# Ways measured in the photo


def resample(line, step: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(points, unit tangents, arc length) about every `step` metres along a line, tangents averaged over a few metres."""
    L = line.length
    n = max(2, int(round(L / step)) + 1)
    s = np.linspace(0, L, n)
    import shapely

    p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    h = np.minimum(np.minimum(s, L - s) + 0.3, 2.0)
    a = shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(s - h, 0)))
    b = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s + h, L)))
    t = b - a
    t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-6)[:, None]
    return p, t, s


def fill_smooth(v: np.ndarray, w: np.ndarray, default: float, half: int, sigma: float) -> np.ndarray:
    """Running weighted median then Gaussian of a value along a way, known where w > 0."""
    n = len(v)
    med, wt = np.full(n, default, float), np.zeros(n)
    for i in range(n):
        a, b = max(0, i - half), min(n, i + half + 1)
        ww = w[a:b]
        tot = ww.sum()
        if tot > 1.0:
            o = np.argsort(v[a:b])
            cs = np.cumsum(ww[o])
            med[i] = v[a:b][o][min(np.searchsorted(cs, tot / 2), b - a - 1)]
            wt[i] = min(tot, 4.0)
    wt = wt + 0.25  # the default speaks where nothing was measured
    pad = int(3 * sigma) + 1
    num = ndimage.gaussian_filter1d(np.pad(med * wt, pad, mode="edge"), sigma)[pad:-pad]
    den = ndimage.gaussian_filter1d(np.pad(wt, pad, mode="edge"), sigma)[pad:-pad]
    return num / den


def measure_way(p: dict, F, c, grid, step: float = 1.0) -> dict | None:
    """Left and right edge of a mapped way from where the paving ends on either side of it. `open` marks stations
    that lie in a wider paved area (a plaza, a junction), where the way itself has no edge."""
    nominal = p["width"] / 2
    pts, t, s = resample(p["line"], step)
    n = np.c_[-t[:, 1], t[:, 0]]
    reach = max(2.2 * nominal, nominal + 1.8)
    off = np.arange(-reach - 1.5, reach + 1.5 + 1e-6, 0.25)
    X = pts[:, None, :] + n[:, None, :] * off[None, :, None]
    ci = (X[..., 1] - grid.z0) / grid.cell, (X[..., 0] - grid.x0) / grid.cell
    f = ndimage.map_coordinates(F, ci, order=1, mode="nearest")
    cc = ndimage.map_coordinates(c, ci, order=1, mode="nearest")
    m = len(pts)
    l, r, wl, wr = np.zeros(m), np.zeros(m), np.zeros(m), np.zeros(m)
    opened = np.zeros(m, bool)
    absent = np.zeros(m, bool)
    mid = len(off) // 2
    win = int(1.5 / 0.25)
    for i in range(m):
        # start from paving within 1.5 m of the mapped line (OSM lines sit up to about a metre off the photo)
        k = np.arange(mid - win, mid + win + 1)
        good = f[i, k] > 0
        if not good.any():
            absent[i] = cc[i, k].mean() > 0.6
            continue
        st = k[good][np.argmin(np.abs(k[good] - mid))]
        a = st
        while a > 0 and f[i, a - 1] > 0:
            a -= 1
        b = st
        while b < len(off) - 1 and f[i, b + 1] > 0:
            b += 1
        la = off[a] - (0.25 * f[i, a] / (f[i, a] - f[i, a - 1]) if a > 0 else 0)
        rb = off[b] + (0.25 * f[i, b] / (f[i, b] - f[i, b + 1]) if b < len(off) - 1 else 0)
        lo, ro = a == 0, b == len(off) - 1
        if rb - la > 2.3 * 2 * nominal + 0.8:
            lo, ro = lo or la < -1.6 * nominal - 0.5, ro or rb > 1.6 * nominal + 0.5
        opened[i] = lo and ro
        if not lo and not ro and rb - la < 0.8:
            continue
        if not lo:
            l[i], wl[i] = la, 0.05 + cc[i, max(a - 1, 0)]
        if not ro:
            r[i], wr[i] = rb, 0.05 + cc[i, min(b + 1, len(off) - 1)]
    # a side seen alone places the other by the usual width of this way
    both = (wl > 0.4) & (wr > 0.4)
    width = float(np.median((r - l)[both])) if both.sum() >= 4 else 2 * nominal
    width = float(np.clip(width, 0.5 * 2 * nominal, 2.2 * 2 * nominal + 0.5))
    centre = np.where(both, (l + r) / 2, np.where(wl > wr, l + width / 2, r - width / 2))
    wc = np.where(both, np.minimum(wl, wr), np.maximum(wl, wr) * 0.5)
    half = 5
    ctr = fill_smooth(centre, wc, 0.0, half, 3.0)
    wd = fill_smooth(np.where(both, r - l, width), np.where(both, np.minimum(wl, wr), 0.0), width, half + 3, 4.0)
    return {"pts": pts, "t": t, "n": n, "s": s, "centre": ctr, "width": wd, "open": opened, "absent": absent,
            "sure": float(both.mean()), "w": width}


def edge_polygon(m: dict, i0: int = 0, i1: int | None = None, grow: float = 0.0) -> Polygon | None:
    """The strip between a measured way's two edges, stations i0 .. i1."""
    i1 = len(m["pts"]) - 1 if i1 is None else i1
    if i1 <= i0:
        return None
    sl = slice(i0, i1 + 1)
    a = m["pts"][sl] + m["n"][sl] * (m["centre"][sl] - m["width"][sl] / 2 - grow)[:, None]
    b = m["pts"][sl] + m["n"][sl] * (m["centre"][sl] + m["width"][sl] / 2 + grow)[:, None]
    from shapely.geometry import LineString

    a, b = (np.asarray(LineString(q).simplify(0.04).coords) for q in (a, b))
    p = Polygon(np.vstack([a, b[::-1]]))
    if not p.is_valid:
        p = p.buffer(0)
    return p if not p.is_empty else None


def runs(mask: np.ndarray, longest_gap: int = 0, shortest: int = 1) -> list[tuple[int, int]]:
    """(first, last) index of each run of True, bridging gaps up to `longest_gap`, dropping runs under `shortest`."""
    idx = np.nonzero(mask)[0]
    if not len(idx):
        return []
    cut = np.nonzero(np.diff(idx) > longest_gap + 1)[0]
    a, b = np.r_[idx[0], idx[cut + 1]], np.r_[idx[cut], idx[-1]]
    return [(int(i), int(j)) for i, j in zip(a, b) if j - i + 1 >= shortest]


# What an OSM surface tag says about the material
TAG = {"asphalt": "asphalt", "concrete": "concrete", "concrete:plates": "concrete", "concrete:lanes": "concrete",
       "bricks": "brick", "brick": "brick", "paving_stones": "slab", "sett": "stone", "cobblestone": "stone",
       "unhewn_cobblestone": "stone", "gravel": "gravel", "fine_gravel": "gravel", "compacted": "gravel",
       "pebblestone": "gravel", "dirt": "dirt", "ground": "dirt", "earth": "dirt", "unpaved": "dirt", "grass": "lawn",
       "wood": "concrete", "metal": "concrete", "woodchips": "mulch", "sand": "sand", "mud": "dirt", "tiles": "tile"}


def way_material(p: dict, m: dict, L, grid) -> list[str]:
    """Material per station of a measured way: the evidence inside it, smoothed along it, with the mapped surface as a
    vote among others (mapped surfaces are right about nine times in ten here)."""
    k = len(m["pts"])
    sc = np.zeros((3, k))
    for fr in (-0.25, 0.0, 0.25):
        q = m["pts"] + m["n"] * (m["centre"] + fr * m["width"])[:, None]
        ci = [(q[:, 1] - grid.z0) / grid.cell, (q[:, 0] - grid.x0) / grid.cell]
        for j in HARD:
            sc[j] += ndimage.map_coordinates(L[j], ci, order=1, mode="nearest") / 3
    sc[2] -= 3.0  # brick is rare, and bark and bare soil look like it: hardly ever without a tag
    sc = ndimage.gaussian_filter1d(sc, 7.0, axis=1, mode="nearest")
    tag = TAG.get(p["tags"].get("surface"))
    if p["tags"].get("surface") is None and p["tags"].get("footway") in ("sidewalk", "crossing"):
        sc[1] += 0.8
    if tag == "brick":
        sc[2] += 2.0
    if tag in ("asphalt", "concrete", "brick"):
        sc[("asphalt", "concrete", "brick").index(tag)] += 1.6
    mat = np.array(["asphalt", "concrete", "brick"], object)[sc.argmax(0)]
    if tag and tag not in ("asphalt", "concrete", "brick"):
        mat[:] = tag
    # no scraps shorter than 14 m
    out = mat.copy()
    i = 0
    while i < k:
        j = i
        while j < k and mat[j] == mat[i]:
            j += 1
        if j - i < 14 and j - i < k:
            out[i:j] = out[i - 1] if i > 0 else mat[min(j, k - 1)]
        i = j
    return list(out)


# ------------------------------------------------------------------------------------------------
# Materials by area


def hard_labels(L, F, c, seen) -> np.ndarray:
    """0 asphalt, 1 concrete, 2 brick for every cell, judged on paving well away from its edges."""
    g = ndimage.gaussian_filter
    d = ndimage.distance_transform_edt(F > 0) * 0.5
    inner = (d > 0.9) & (seen > 0.2)
    sc = vote(L[HARD], inner, 1.6)
    sc[2] -= 0.8 + 2.0 * (1 - np.clip(g((seen > 0.95).astype(np.float32), 2.0) * 1.5, 0, 1))  # brick only in plain view
    lab = sc.argmax(0)
    ok = g(inner.astype(np.float32), 1.6) > 0.15
    lab = spread(lab, ok)
    # majority over about 3 m
    v = np.stack([g((lab == k).astype(np.float32), 2.2) for k in range(3)])
    return v.argmax(0).astype(np.uint8)


MULCH, DRY, LAWN, IVY, HID = range(5)


def soft_labels(L, F, seen, tall) -> np.ndarray:
    """MULCH (bare soil, bark, litter), DRY grass, LAWN, IVY (dark planting) or HID (under trees with nothing else to go
    by) for every cell of unpaved ground."""
    g = ndimage.gaussian_filter
    d = ndimage.distance_transform_edt(F <= 0) * 0.5
    inner = (d > 0.4) & (seen > 0.95)
    sc = vote(L[SOFT], inner, 2.0)
    w = g(inner.astype(np.float32), 2.0)
    lab = sc.argmax(0)
    v = np.stack([g(np.where(w > 0.2, lab == k, 0).astype(np.float32), 2.4) for k in range(4)])
    lab = v.argmax(0)
    ok = w > 0.2
    # under a crown: what shows round it, if one thing does
    near = np.stack([g(((lab == k) & ok & (F <= 0)).astype(np.float32), 9.0) for k in range(4)])
    tot = near.sum(0)
    best = near.argmax(0)
    share = near.max(0) / np.maximum(tot, 1e-6)
    guess = np.where((tot > 0.12) & (share > 0.55), best, HID)
    # grass grows thin under dense crowns: only where most of what is round about is lawn
    return np.where(ok, lab, guess).astype(np.uint8)


def clean_labels(lab: np.ndarray, n: int, least: int) -> np.ndarray:
    """Patches smaller than `least` cells take the label of the nearest larger patch."""
    bad = np.zeros(lab.shape, bool)
    for k in range(n):
        cc, m = ndimage.label(lab == k)
        if m:
            small = np.bincount(cc.ravel()) < least
            small[0] = False
            bad |= small[cc]
    return spread(lab, ~bad)


def _raster_share(p: Polygon, m: np.ndarray, grid) -> float:
    """Share of a polygon's cells that are set in m."""
    from PIL import Image, ImageDraw

    x0, z0, x1, z1 = p.bounds
    i0, j0 = max(0, int((x0 - grid.x0) / grid.cell)), max(0, int((z0 - grid.z0) / grid.cell))
    i1, j1 = min(grid.nx, int((x1 - grid.x0) / grid.cell) + 2), min(grid.nz, int((z1 - grid.z0) / grid.cell) + 2)
    if i1 <= i0 or j1 <= j0:
        return 0.0
    im = Image.new("1", (i1 - i0, j1 - j0))
    ImageDraw.Draw(im).polygon([((x - grid.x0) / grid.cell - i0, (z - grid.z0) / grid.cell - j0) for x, z in p.exterior.coords], fill=1)
    a = np.asarray(im)
    return float(m[j0:j1, i0:i1][a].mean()) if a.any() else 0.0


def _raster_mask_of(p: Polygon, grid, sl) -> np.ndarray:
    """A polygon on the cells `sl` (rows, columns) of a grid."""
    from .groundmap import _raster_mask

    return _raster_mask([p], type(grid)(grid.x0 + sl[1].start * grid.cell, grid.z0 + sl[0].start * grid.cell, grid.cell, sl[1].stop - sl[1].start, sl[0].stop - sl[0].start))


def main_direction(p: Polygon, default: float) -> float:
    """Degrees (0..180, from +x toward +z) of the edges most of an outline runs along."""
    xy = np.asarray(p.exterior.coords)
    d = np.diff(xy, axis=0)
    ln = np.hypot(d[:, 0], d[:, 1])
    if ln.sum() < 4:
        return default
    a = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 90
    h = np.bincount((a / 2).astype(int) % 45, ln, 45)
    h = ndimage.gaussian_filter1d(h, 1.0, mode="wrap")
    k = int(h.argmax())
    if h[k] < 0.12 * ln.sum():
        return default
    near = np.abs((a - (2 * k + 1) + 45) % 90 - 45) < 5
    off = ((a[near] - (2 * k + 1) + 45) % 90 - 45)
    base = (2 * k + 1 + np.average(off, weights=ln[near])) % 90
    # of the two, the one the longer sides follow
    full = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 180
    e0 = ln[np.abs((full - base + 90) % 180 - 90) < 12].sum()
    e1 = ln[np.abs((full - base - 90 + 90) % 180 - 90) < 12].sum()
    return float(base if e0 >= e1 else base + 90)


def _polys(g):
    return [q for q in getattr(g, "geoms", [g]) if isinstance(q, Polygon) and not q.is_empty]


CAMPUS_GRID = 166.0  # the campus axis (Campanile Way): degrees from +x toward +z


class Layers:
    """Painted layers, bottom first: (class id, polygons, direction in degrees or None for each polygon)."""

    def __init__(self):
        self.items: list[tuple[int, list[Polygon], list[float]]] = []
        # built paving: the layers first .. last - 1 are drawn only inside these outlines (None: no such layers)
        self.paving: tuple[int, int, list[Polygon]] | None = None

    def add(self, cls: str, polys, direction=None):
        ps, ds = [], []
        for p in polys:
            for q in _polys(p):
                ps.append(q)
                ds.append(direction if isinstance(direction, (int, float)) else main_direction(q, CAMPUS_GRID))
        if ps:
            self.items.append((ID[cls], ps, ds))


def brick_ground(osm, paths, bm, dtm, camp, grid) -> np.ndarray:
    """Where there can be brick paving: on campus and in front of buildings, or where the map has a paved square or a brick
    path; never on the hills or on a slope, where the same colour is bare earth."""
    from .groundmap import _raster_mask

    g = ndimage.gaussian_filter
    mapped = [p["line"].buffer(p["width"] / 2 + 3) for p in paths if p["hw"] == "pedestrian" or TAG.get(p["tags"].get("surface")) in ("brick", "slab", "stone")]
    mapped += [q for ft in osm.areas(lambda t: t.get("highway") == "pedestrian" or t.get("place") == "square") for q in _polys(ft.geom)]
    h = g(dtm, 3.0)
    gz, gx = np.gradient(h, grid.cell)
    near = ndimage.distance_transform_edt(~bm) * grid.cell < np.where(camp, 40.0, 12.0)
    return (near & (np.hypot(gx, gz) < 0.16) & (h < 165)) | _raster_mask(mapped, grid)


def bare_earth(L: np.ndarray, may: np.ndarray, camp: np.ndarray, dtm: np.ndarray, wild: np.ndarray) -> None:
    """Ground with the colour of brick where no brick can be is bare earth, and no sign of paving: the dry slope over the car
    park of the Lawrence Hall of Science (aerial of May 2022) was paved for it. Not on the campus below the hills, which is
    measured path by path (its outline takes in the university's land in the hills). And a hillside away from every way, car
    park and building of the map (`wild`) is not paved, whatever its colour."""
    L[HARD[2]][~may & ~(camp & (dtm < 165))] = -60.0
    L[np.array(HARD)[:, None], wild] = -60.0


def hillside(dtm: np.ndarray, bm: np.ndarray, mapped, grid) -> np.ndarray:
    """Ground in the hills that is steep over 10 m and more each way (the foot of a retaining wall beside a yard is not), more than
    20 m from a building (the laboratory's yards are not on the map) and outside the polygons `mapped`."""
    from .groundmap import _raster_mask

    gz, gx = np.gradient(ndimage.gaussian_filter(dtm, 3.0), grid.cell)
    core = ndimage.distance_transform_edt(np.hypot(gx, gz) > 0.18) * grid.cell > 5
    steep = ndimage.distance_transform_edt(~core) * grid.cell < 5
    return (dtm > 165) & steep & (ndimage.distance_transform_edt(~bm) * grid.cell > 20) & ~_raster_mask(mapped, grid)


def build(osm, paths, buildings, grid, evidence: dict, campus, log=print, streets=None) -> tuple[np.ndarray, Layers, dict]:
    """(label raster of the natural ground on `grid`, the layers painted over it, stats).
    evidence: {"rgbn", "inten", "count", "chm", "dtm"} on `grid`. streets: {"bed": roadways, "aisles": side aisles}, polygons."""
    import shapely

    from . import built
    from .groundmap import _raster_mask, area_layers

    g = ndimage.gaussian_filter
    bm = _raster_mask([b.poly for b in buildings], grid)
    walls = _raster_mask([b.poly.buffer(1.2) for b in buildings], grid)
    chm = evidence["chm"]
    tall = ndimage.binary_dilation(ndimage.binary_opening(chm > 2.0), iterations=1)
    L, seen = unary(evidence["rgbn"], evidence["inten"], np.where(bm, 0, evidence["count"]), tall | walls)
    # dark planting stands a hand or more above the soil; shaded or well watered turf does not
    # (judged clear of the crowns, whose rims and shadows look like dark planting)
    rim = ndimage.binary_dilation(tall, iterations=3)
    clear = g((~rim).astype(np.float32), 2.0)
    low = g(np.where(rim, 0, np.clip(chm, 0, 1.5)), 2.0) / np.maximum(clear, 0.02)
    low = np.where(clear > 0.05, low, 0.0)
    L[SOFT[IVY]] -= 3.0 * np.clip((0.22 - low) / 0.15, 0, 1)
    L[SOFT[LAWN]] -= 2.0 * np.clip((low - 0.35) / 0.3, 0, 1)
    seen = np.where(rim & ~tall, seen * 0.5, seen)
    osm_areas = dict(area_layers(osm))
    park = [q for q in osm_areas["parking"] if q.area > 30]
    paved_areas = _raster_mask(park + [ft for ft in osm_areas["plaza"]], grid)
    camp = _raster_mask(_polys(campus), grid) if campus is not None else np.zeros(grid.shape, bool)
    may = brick_ground(osm, paths, bm, evidence["dtm"], camp, grid)
    mapped = [p["line"].buffer(p["width"] / 2 + 4) for p in paths] + [q.buffer(4) for q in park] + [q.buffer(4) for q in osm_areas["plaza"]]
    bare_earth(L, may, camp, evidence["dtm"], hillside(evidence["dtm"], bm, mapped, grid))
    F, c, _ = paved_field(L, seen, bm, {"grid": grid, "list": paths}, paved_areas)
    log("  paving found")

    resid = _raster_mask(osm_areas["yard"], grid) & ~camp
    wood = _raster_mask(osm_areas["woodland"], grid)
    hills = (g((evidence["dtm"] > 165).astype(np.float32), 16) > 0.5) & ~camp

    out = Layers()
    # ---- natural ground
    soft = clean_labels(soft_labels(L, F, seen, tall), 5, 100)
    # a small parched patch is a worn bit of lawn if lawn is round it (the tint map shows that), bare bed otherwise
    lawnish = g((soft == LAWN).astype(np.float32), 6.0) > 0.35
    cc, k = ndimage.label(soft == DRY)
    few = np.bincount(cc.ravel()) < 600
    few[0] = False
    soft = np.where(few[cc] & ~hills, np.where(lawnish, LAWN, MULCH), soft)
    soft = clean_labels(soft, 5, 120)
    grass = _raster_mask(osm_areas["lawn"], grid) & ~_raster_mask(osm_areas["bare"], grid)
    soft = np.where((soft == HID) & grass & ~wood, LAWN, soft)
    lut = np.full((5, 3), 0, np.uint8)  # columns: campus and streets, gardens, hills
    lut[MULCH] = ID["mulch"], ID["mulch"], ID["dirt"]
    lut[DRY] = ID["dry"], ID["dry"], ID["dry"]
    lut[LAWN] = ID["lawn"], ID["lawn"], ID["lawn"]
    lut[IVY] = ID["ivy"], ID["planting"], ID["scrub"]
    lut[HID] = ID["woodland"], ID["yard"], ID["woodland"]
    zone = np.where(hills, 2, np.where(resid, 1, 0))
    nat = lut[soft, zone]
    # grass that the photo of May shows dry is green in the game's December, but for the wild slopes over the campus
    nat[(nat == ID["dry"]) & (g(evidence["dtm"], 8.0) < 125)] = ID["lawn"]
    nat[wood & np.isin(soft, (HID, MULCH, IVY))] = ID["woodland"]
    log("  natural ground sorted")

    # ---- paving that is not along a mapped way
    for p in paths:
        if p["kind"] in ("road", "major") or p["tags"].get("footway") == "crossing":
            continue
        m = measure_way(p, F, c, grid)
        tag = TAG.get(p["tags"].get("surface"))
        p["trail"] = p["kind"] == "path" or tag in ("dirt", "mulch", "lawn", "sand")
        p["measured"], p["mat"] = m, [tag or "dirt"] * len(m["pts"]) if p["trail"] else way_material(p, m, L, grid)
    log("  ways measured")
    hard = clean_labels(hard_labels(L, F, c, seen), 3, 160)
    bed = streets["bed"] if streets is not None else []
    if streets is not None:
        from .streetside import pavement

        drives = strip_field([(p["line"], p["width"]) for p in paths if p["kind"] == "service"], grid) > -0.8
        keep = drives | _raster_mask(park + streets["aisles"], grid)
        hard = np.where(pavement(grid, bm, _raster_mask(bed, grid), keep, camp, _raster_mask(streets["corners"], grid)) & (hard == 0), 1, hard)
    laid = built.lay(out, paths, [q for b in buildings for q in _polys(b.poly.buffer(0))], bed, park, F, c, seen, hard, may, bm, grid, log)
    stats = {**laid["stats"], "pavedShare": round(float((F > 0)[~bm].mean()), 3)}
    return nat, out, {"stats": stats, "F": F, "seen": seen, "camp": camp, "resid": resid, "hills": hills, "tall": tall, "park": park, "hard": hard, "soft": soft, "pavedAll": laid["paved"]}


# ------------------------------------------------------------------------------------------------
# Drawing


def axes(layers: Layers, k: int = 32) -> np.ndarray:
    """The k directions (degrees, 0..180) that stand for all the paving directions: area-weighted k-means on the half
    circle, so that the campus and street grids themselves are met to a fraction of a degree."""
    a, w = [], []
    for cls, ps, ds in layers.items:
        if CLASSES[cls] in PAVED or CLASSES[cls] in ("turf", "lawn"):
            for p, d in zip(ps, ds):
                a.append(d % 180)
                w.append(max(p.area, 1.0) ** 0.75)
    if not a:
        return np.arange(k) * 180.0 / k
    a, w = np.asarray(a), np.asarray(w)
    c = (np.arange(k) + 0.5) * 180 / k
    for _ in range(40):
        d = (a[:, None] - c[None] + 90) % 180 - 90
        j = np.abs(d).argmin(1)
        for q in range(k):
            m = j == q
            if m.any():
                c[q] = (c[q] + np.average(d[m, q], weights=w[m])) % 180
    return np.sort(np.round(c, 2))


class ClassCanvas:
    """Class and direction of one tile, drawn `ss` times finer than its texels."""

    def __init__(self, nat: np.ndarray, grid, x0: float, z0: float, size: float, px: int, ss: int):
        from PIL import Image

        self.x0, self.z0, self.n, self.scale = x0, z0, px * ss, px * ss / size
        left = (x0 - (grid.x0 - grid.cell / 2)) / grid.cell
        top = (z0 - (grid.z0 - grid.cell / 2)) / grid.cell
        span = size / grid.cell
        # outside the grid: the nearest label inside it
        ix = np.clip(np.floor(left + (np.arange(self.n) + 0.5) * span / self.n).astype(int), 0, grid.nx - 1)
        iz = np.clip(np.floor(top + (np.arange(self.n) + 0.5) * span / self.n).astype(int), 0, grid.nz - 1)
        a = nat[np.ix_(iz, ix)]
        # outside the surveyed box: gardens
        fx = left + (np.arange(self.n) + 0.5) * span / self.n
        fz = top + (np.arange(self.n) + 0.5) * span / self.n
        a[(fz < 0) | (fz >= grid.nz)] = ID["yard"]
        a[:, (fx < 0) | (fx >= grid.nx)] = ID["yard"]
        self.cls = Image.fromarray(a)
        self.dir = Image.new("L", (self.n, self.n), 0)
        self.box = (x0 - 1, z0 - 1, x0 + size + 1, z0 + size + 1)

    def layers(self, out: Layers, pick):
        """Draws all layers, the paving inside its outlines. pick(degrees): number of a direction."""
        from PIL import Image

        first, last, outline = out.paving or (-1, -1, [])
        for i, (cls, ps, ds) in enumerate(out.items):
            if i == first:
                under = self.cls.copy(), self.dir.copy()
            for p, d in zip(ps, ds):
                self.poly(p, cls, pick(d))
            if i == last - 1:
                # what lies outside the outlines is natural ground again
                keep, kd = self.cls, self.dir
                self.cls, self.dir = Image.new("L", keep.size, 0), Image.new("L", keep.size, 0)
                for p in outline:
                    self.poly(p, 1, 0)
                m = self.cls.point(lambda v: 255 * v)
                self.cls, self.dir = under
                self.cls.paste(keep, (0, 0), m)
                self.dir.paste(kd, (0, 0), m)

    def poly(self, p: Polygon, cls: int, d: int):
        from PIL import Image, ImageDraw

        b = p.bounds
        if b[2] < self.box[0] or b[0] > self.box[2] or b[3] < self.box[1] or b[1] > self.box[3]:
            return
        xy = (np.asarray(p.exterior.coords)[:, :2] - (self.x0, self.z0)) * self.scale - 0.5
        if not p.interiors:
            ImageDraw.Draw(self.cls).polygon(list(map(tuple, xy)), fill=cls)
            ImageDraw.Draw(self.dir).polygon(list(map(tuple, xy)), fill=d)
            return
        lo = np.maximum(np.floor(xy.min(0)) - 1, 0).astype(int)
        hi = np.minimum(np.ceil(xy.max(0)) + 2, self.n).astype(int)
        if (hi <= lo).any():
            return
        m = Image.new("L", tuple(hi - lo), 0)
        dr = ImageDraw.Draw(m)
        dr.polygon(list(map(tuple, xy - lo)), fill=255)
        for h in p.interiors:
            dr.polygon(list(map(tuple, (np.asarray(h.coords)[:, :2] - (self.x0, self.z0)) * self.scale - 0.5 - lo)), fill=0)
        self.cls.paste(cls, tuple(lo), m)
        self.dir.paste(d, tuple(lo), m)


# Laid or built to a line: their corners stay as drawn.
SHARP = ("brick", "tile", "slab", "stone", "steps", "court", "track", "turf", "aqua", "pool")


def smooth_classes(c: np.ndarray, sigma: float) -> np.ndarray:
    """Evens out the edges between surfaces (bends of the size of `sigma` pixels, slivers, stair steps): every pixel
    takes the surface with the most weight round it. SHARP surfaces keep every pixel they have."""
    from PIL import Image, ImageFilter

    best, out = np.zeros(c.shape, np.uint8), c.copy()
    for k in np.unique(c):
        w = np.asarray(Image.fromarray(np.where(c == k, 255, 0).astype(np.uint8)).filter(ImageFilter.GaussianBlur(sigma)))
        up = w > best
        best[up], out[up] = w[up], k
    keep = np.isin(c, [ID[k] for k in SHARP])
    out[keep] = c[keep]
    return out


def natural_polygons(nat: np.ndarray, grid) -> list[tuple[int, list[Polygon]]]:
    """The natural ground's patches with smooth outlines (the label raster itself stays underneath)."""
    g = ndimage.gaussian_filter
    out = []
    for k in np.unique(nat):
        f = g((nat == k).astype(np.float32), 1.3) - 0.5
        out.append((int(k), outlines(f, grid, tol=0.3, min_area=4)))
    return out


# ------------------------------------------------------------------------------------------------
# Things a map knows better, and places corrected by hand


HARD_SPORTS = {"tennis", "basketball", "volleyball", "four_square", "handball", "tetherball", "funnel_ball", "netball",
               "pickleball", "racquetball", "skateboard", "chess"}


def rect_of(p) -> tuple[np.ndarray, np.ndarray, np.ndarray, float, float]:
    """(centre, long axis, short axis, half length, half width) of the tightest rectangle round a polygon."""
    r = np.asarray(p.minimum_rotated_rectangle.exterior.coords)[:4]
    a, b = r[1] - r[0], r[2] - r[1]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    la, lb = np.hypot(*a), np.hypot(*b)
    return r.mean(0), a / la, b / lb, la / 2, lb / 2


def box_at(c, u, v, hl, hw) -> Polygon:
    return Polygon([c + u * hl * s + v * hw * t for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1))])


def round_basin(p) -> bool:
    """A small round pool is a fountain with a stone rim: round its water one sees its floor, not the blue edge of a pond."""
    return p.area < 120 and p.area > 0.97 * p.length ** 2 / (4 * np.pi)


def specials(osm, out: Layers, rgbn: np.ndarray, grid, pools, water, creek_list, clip, gone=None) -> list[dict]:
    """Sports surfaces, pools, building sites and creeks from OpenStreetMap, on top of the measured ground. Returns the
    courts and fields (for their painted lines). gone: where something newer stands (no courts there)."""
    from .osm import polygons_of

    def A(pred):
        return [q for ft in osm.areas(pred) for q in polygons_of(ft.geom) if q.intersects(clip)]

    marks = []
    out.add("bare", A(lambda t: t.get("landuse") in ("construction", "brownfield", "greenfield")))
    out.add("mulch", A(lambda t: t.get("leisure") == "playground"))
    tennis, fields = [], []
    for ft in osm.areas(lambda t: t.get("leisure") == "pitch"):
        t = ft.tags
        sport = set((t.get("sport") or "").split(";"))
        for q in polygons_of(ft.geom):
            if not q.intersects(clip) or q.area < 12 or (gone is not None and gone.contains(q.representative_point())):
                continue
            if "beachvolleyball" in sport or t.get("surface") == "sand":
                out.add("sand", [q])
            elif sport & HARD_SPORTS or t.get("surface") in ("asphalt", "concrete", "paved", "acrylic"):
                (tennis if "tennis" in sport else fields).append((q, t, sport))
            else:
                fields.append((q, t, sport))
    if tennis:
        import shapely

        pads = []
        for q, _, _ in tennis:
            c, u, v, hl, hw = rect_of(q)
            pads.append(box_at(c, u, v, hl + 5.0, hw + 2.8))
        out.add("courtEdge", _polys(shapely.union_all(pads).buffer(1.0, join_style="mitre").buffer(-1.0, join_style="mitre")))
        for q, _, _ in tennis:
            c, u, v, hl, hw = rect_of(q)
            out.add("court", [q], float(np.degrees(np.arctan2(u[1], u[0])) % 180))
            marks.append({"sport": "tennis", "c": c, "u": u, "v": v, "hl": hl, "hw": hw})
    for q, t, sport in fields:
        c, u, v, hl, hw = rect_of(q)
        d = float(np.degrees(np.arctan2(u[1], u[0])) % 180)
        if sport & HARD_SPORTS or t.get("surface") in ("asphalt", "concrete", "paved", "acrylic"):
            out.add("asphalt" if t.get("surface") == "asphalt" else "court", [q], d)
            if "basketball" in sport:
                marks.append({"sport": "basketball", "c": c, "u": u, "v": v, "hl": hl, "hw": hw})
            continue
        r = q.representative_point()
        ix, iz = grid.index(r.x, r.y)
        w = rgbn[max(0, iz - 20):iz + 21, max(0, ix - 20):ix + 21].reshape(-1, 4)
        r, gr, b, n = np.median(w, 0) if len(w) else (90, 120, 80, 160)
        # synthetic turf is dark in the near infrared; the hockey pitch on Underhill is blue-green
        out.add("aqua" if b > 0.85 * gr and r < 0.7 * gr else "turf" if n - r < 0.03 * (n + r) else "field", [q], d)
        marks.append({"sport": next(iter(sorted(sport)), ""), "c": c, "u": u, "v": v, "hl": hl, "hw": hw, "poly": q})
    for ft in osm.areas(lambda t: t.get("leisure") == "track"):
        for q in polygons_of(ft.geom):
            if q.intersects(clip) and ft.tags.get("surface") != "asphalt":
                out.add("track", [q])
                marks.append({"sport": "track", "poly": q})
    out.add("creekBank", [c["line"].buffer((c["width"] + 3.0) / 2) for c in creek_list])
    out.add("creekBed", [c["line"].buffer((c["width"] + 1.0) / 2) for c in creek_list])
    out.add("pond", [p for p in water if not round_basin(p)])
    out.add("concrete", [p for p in water if round_basin(p)])
    out.add("concrete", [p.buffer(3.0, join_style="mitre") for p in pools if p.area > 100])
    out.add("pool", [p for p in pools])
    return marks


def culverts(out: Layers, paths, creek_list, dtm: np.ndarray, grid) -> int:
    """Paints the ways that cross a creek on solid ground over the creek again (it runs in a pipe there). Where the
    ground really dips between the banks the way is a bridge, and the creek shows under it."""
    from shapely.geometry import LineString

    n = 0
    for p in paths:
        m = p.get("measured")
        if m is None:
            continue
        pts = m["pts"]
        line = LineString(pts)
        for c in creek_list:
            if not line.intersects(c["line"]):
                continue
            near = np.array([c["line"].distance(LineString([a, a + 1e-3])) for a in pts]) < (c["width"] + 3) / 2 + 0.6
            h = grid.sample(dtm, pts[:, 0], pts[:, 1])
            for a, b in runs(near, 2, 1):
                i0, i1 = max(a - 7, 0), min(b + 6, len(pts) - 1)
                if h[a:b].min() < min(h[i0], h[i1]) - 0.9:
                    continue
                q = edge_polygon(m, max(a - 1, 0), min(b, len(pts) - 1))
                if q is not None:
                    d = pts[min(b, len(pts) - 1)] - pts[max(a - 1, 0)]
                    out.add(str(p["mat"][min(a, len(p["mat"]) - 1)]), [q], float(np.degrees(np.arctan2(d[1], d[0])) % 180))
                    n += 1
    return n


def beside(p, paving) -> Polygon:
    """A bed or lawn drawn by hand from the aerial, made to end where the paving next to it begins: it loses what reaches
    less than 3 m over the paving and fills a gap of up to 1.5 m before it."""
    over = p.intersection(paving)
    if over.area > 0.6 * p.area:
        return p
    deep = over.buffer(-1.5).buffer(1.8).intersection(p)
    near = paving.buffer(1.5).intersection(p.buffer(1.5))
    q = shapely.union_all([shapely.union_all([p, near]).difference(paving), deep]).buffer(-0.15).buffer(0.15)
    return shapely.union_all([g for g in _polys(q) if g.area > 1.5])


# Laid to a line, as paving is: what the aerial takes for paving on them (clay, worn grass) does not cut their edges.
SPORT = {"field", "clay", "track", "turf", "court", "courtEdge"}


def by_hand(out: Layers) -> list[dict]:
    """pipeline/surfaces.json: places drawn from the aerial and photos, in world metres. Each entry has `class`, one of
    `ring` (outline), `line` + `width` (a path) or `circle` [x, z, radius], optional `dir` (degrees) and `holes`; `whole` for
    a lawn that lies over what is there instead of ending where paving begins; `under` for ground that is seen inside a
    building's outline (a covered walk). The places come back with those as `under`."""
    import json

    from shapely.geometry import LineString, Point

    from . import config

    f = config.PIPELINE / "surfaces.json"
    if not f.exists():
        return []
    data = json.loads(f.read_text())
    built = out.paving[2] if out.paving else []
    tree = shapely.STRtree(built) if built else None
    for group in data["places"]:
        laid = []  # paving drawn by hand in this place: what is drawn on top of it was traced together with it
        for e in group.get("shapes", []):
            cls = e["class"]
            if "ring" in e:
                p = Polygon(e["ring"], e.get("holes", []))
            elif "line" in e:
                ln = LineString(e["line"])
                if e.get("curve"):
                    ln = LineString(curve(np.asarray(e["line"], float)))
                p = ln.buffer(e["width"] / 2, cap_style="flat" if not e.get("round") else "round", join_style="round", quad_segs=6)
            elif "circle" in e:
                x, z, r = e["circle"]
                p = Point(x, z).buffer(r, quad_segs=24)
                if "inner" in e:
                    p = p.difference(Point(x, z).buffer(e["inner"], quad_segs=24))
            else:
                raise ValueError(f"surfaces.json: {group['place']}: no shape in {e}")
            if not p.is_valid:
                p = p.buffer(0)
            d = e.get("dir")
            if d is None and "line" in e:
                a, b = np.asarray(e["line"][0], float), np.asarray(e["line"][-1], float)
                d = float(np.degrees(np.arctan2(b[1] - a[1], b[0] - a[0])) % 180)
            if cls not in PAVED and cls != "none" and cls not in SPORT and tree is not None and not e.get("whole"):
                near = [built[int(i)] for i in tree.query(p.buffer(2), predicate="intersects")]
                if near:
                    p = beside(p, shapely.union_all(near).intersection(p.buffer(6)).difference(shapely.union_all(laid)))
            elif cls in PAVED:
                laid.append(p)
            out.add(cls, [p], None if d is None else float(d))
            if e.get("under"):
                group.setdefault("under", []).append(p)
    return data["places"]


KERB = {"color": "b5afa3", "width": 0.17}  # cast concrete


def edging(places: list[dict], layers: "Layers", paving, labels: np.ndarray, x0: float, z0: float, cell: float) -> list[dict]:
    """Courses along the edges of the paving, as `bands`: concrete kerbs where the drives on campus end at anything but asphalt
    (photos of every one of them show them; the paths over the lawns have none), and the `edging` of surfaces.json: `color`
    and `width` of the course that runs along all paving inside its `ring` where that meets planting. paving: groundmap.Pavement."""
    from shapely.geometry import LineString

    soft = [ID[k] for k in ("none", "asphalt", "road", "steps", "court", "track")]
    paved = [ID[k] for k in (*PAVED, "none")]

    def under(p) -> np.ndarray:
        i, j = np.floor((p[:, 0] - x0) / cell).astype(int), np.floor((p[:, 1] - z0) / cell).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < labels.shape[1]) & (j < labels.shape[0])
        return np.where(ok, labels[np.clip(j, 0, labels.shape[0] - 1), np.clip(i, 0, labels.shape[1] - 1)], ID["none"])

    def along(area, e, stop, within=None, inside=paved) -> list:
        """The outline of `area`, half a width in, where the ground beyond it is none of `stop` and that within it one of `inside`,
        in runs of 4 m and more."""
        out, w = [], e["width"]
        for ring in (r for q in _polys(area.buffer(-w / 2, join_style="mitre")) for r in (q.exterior, *q.interiors)):
            if within is not None and not within.intersects(ring):
                continue
            p = shapely.get_coordinates(shapely.segmentize(ring.simplify(0.015), 1.5))
            d = np.diff(p, axis=0)
            n = np.maximum(np.hypot(*d.T), 1e-6)
            side = np.c_[d[:, 1], -d[:, 0]] / n[:, None]
            m = (p[1:] + p[:-1]) / 2
            if area.contains(shapely.Point(m[0] + side[0] * (w / 2 + 0.05))):
                side = -side
            ok = ~np.isin(under(m + side * (w / 2 + 0.7)), stop) & np.isin(under(m - side * 0.4), inside)
            if within is not None:
                ok &= shapely.contains_xy(within, *m.T)
            s = np.r_[0, np.cumsum(n)]
            for a, b in runs(ok, 1, 2):
                if s[b + 1] - s[a] >= 4:
                    out.append(list(LineString(p[a:b + 2]).simplify(0.015).coords))
        return out

    out: dict[tuple, list] = {}

    def put(e, rows):
        out.setdefault((int(e["color"], 16), e["width"]), []).extend(x for r in rows for (ax, az), (bx, bz) in zip(r[:-1], r[1:])
                                                                    for x in (round(ax, 2), round(az, 2), round(bx, 2), round(bz, 2), e["width"]))

    if getattr(layers, "drives", None) is not None:
        # (not across a sidewalk drawn by hand over the end of a drive)
        put(KERB, along(layers.drives, KERB, soft, inside=soft))
    for g in places:
        for e in g.get("edging", []):
            ring = Polygon(e["ring"])
            put(e, along(paving.within(ring.buffer(5)), e, paved, ring))
    return [{"color": c, "laid": True, "lines": v} for (c, _), v in out.items() if v]


def bands(places: list[dict]) -> list[dict]:
    """The courses of another brick or stone laid through paving (`bands` of a place in surfaces.json), narrower than the
    surface tiles can hold, as GroundDetail.paint. Each has `color`, `width` and a `line`, or a `ring` with the bands that
    cross it: parallel to `dir` (degrees) every `every`[0] m to the side, and square to them every `every`[1] m (0: none),
    counted from the point `from`; they stop at the beds in `holes` (rings)."""
    from shapely.geometry import LineString

    out: dict[int, list] = {}
    for group in places:
        for e in group.get("bands", []):
            lines = []
            if "line" in e:
                lines += [LineString(p) for p in zip(e["line"][:-1], e["line"][1:])]
            else:
                ring, o = Polygon(e["ring"]), np.asarray(e["from"], float)
                a = np.radians(e["dir"])
                u, v = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])
                q = shapely.get_coordinates(ring) - o
                for hole in e.get("holes", []):
                    ring = ring.difference(Polygon(hole))
                for along, side, step in ((u, v, e["every"][0]), (v, u, e["every"][1])):
                    if not step:
                        continue
                    t, w = q @ along, q @ side
                    for k in range(int(np.ceil(w.min() / step)), int(np.floor(w.max() / step)) + 1):
                        c = LineString([o + side * k * step + along * (t.min() - 1), o + side * k * step + along * (t.max() + 1)]).intersection(ring)
                        lines += [g for g in getattr(c, "geoms", [c]) if g.length > e["width"]]
            for ln in lines:
                (x0, z0), (x1, z1) = ln.coords[0], ln.coords[-1]
                out.setdefault(int(e["color"], 16), []).extend(round(float(t), 2) for t in (x0, z0, x1, z1, e["width"]))
    return [{"color": c, "lines": v, "laid": True} for c, v in out.items()]


def curve(p: np.ndarray, n: int = 8) -> np.ndarray:
    """Catmull-Rom through the points."""
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack([*out, p[-1:]])


# ------------------------------------------------------------------------------------------------
# The lines people walk


def _offsets(p: dict) -> np.ndarray | None:
    """How far each station of a measured way moves to the middle of the paving (0 where nothing was seen)."""
    m = p.get("measured")
    if m is None or len(m["pts"]) < 3:
        return None
    if "from" in m:  # fitted (built.fit_ways): onto the middle of the way as it is drawn
        d = m["pts"] - m["from"]
        return d * np.minimum(1.0, 2.2 / np.maximum(np.hypot(*d.T), 1e-9))[:, None]
    ok = ~m["open"] & ~m["absent"]
    w = ndimage.gaussian_filter1d(ok.astype(float), 2.0, mode="nearest")
    off = ndimage.gaussian_filter1d(np.where(ok, np.clip(m["centre"], -1.8, 1.8), 0.0), 2.0, mode="nearest") / np.maximum(w, 0.05)
    return m["n"] * (off * np.clip(w * 1.5, 0, 1))[:, None]


def centre_ways(paths, nodes: np.ndarray | None = None) -> tuple[np.ndarray | None, dict]:
    """Moves mapped ways onto the paving the photo shows (their `line` and `width`), and with them the walking graph's
    nodes (n x 2 array of x, z; returned moved). Where several ways meet, the node goes where they agree on average."""
    from scipy.spatial import cKDTree
    from shapely.geometry import LineString

    P, V, K = [], [], []
    moved = 0
    for k, p in enumerate(paths):
        d = _offsets(p)
        if d is None:
            continue
        P.append(p["measured"].get("from", p["measured"]["pts"])); V.append(d); K.append(np.full(len(d), k))
    if not P:
        return nodes, {}
    P, V, K = np.vstack(P), np.vstack(V), np.concatenate(K)
    tree = cKDTree(P)

    def shift(q: np.ndarray) -> np.ndarray:
        out = np.zeros_like(q)
        for i, near in enumerate(tree.query_ball_point(q, 0.8)):
            if near:
                near = np.asarray(near)
                d2 = ((P[near] - q[i]) ** 2).sum(1)
                best = [V[near[K[near] == k][d2[K[near] == k].argmin()]] for k in np.unique(K[near])]
                out[i] = np.mean(best, 0)
        return out

    for p in paths:
        if p.get("measured") is None or p["kind"] in ("road", "major"):
            continue
        q = np.asarray(p["line"].segmentize(6.0).coords)[:, :2]
        ln = LineString(q + shift(q)).simplify(0.08)
        if ln.length > 0.5 * p["line"].length:
            p["line"], p["width"] = ln, float(np.clip(p["measured"]["w"], 1.2, 14.0))
            moved += 1
    rep = {"waysMoved": moved}
    if nodes is not None and len(nodes):
        d = shift(np.asarray(nodes, float))
        far = np.hypot(d[:, 0], d[:, 1])
        rep.update(nodesMoved=int((far > 0.15).sum()), nodeShiftP90=round(float(np.percentile(far, 90)), 2))
        nodes = nodes + d
    return nodes, rep


def walk_on_paving(paths, traffic: dict, footprints, height) -> dict:
    """centre_ways for the ways and the walking graph of bake_traffic. Nodes at crossings stay where they are, and a node
    goes back if moving it would take its paths through a building. height(x, z): ground."""
    import shapely
    from scipy.spatial import cKDTree

    ped = traffic["ped"]
    pn = np.asarray(ped["nodes"], np.float64).reshape(-1, 3)
    old = pn[:, [0, 2]]
    new, rep = centre_ways(paths, old)
    if new is None or not len(new):
        return rep
    cr = np.array([(c["x"], c["z"]) for c in traffic["crossings"]], float).reshape(-1, 2)
    if len(cr):
        fixed = cKDTree(cr).query(old)[0] < 0.3
        new[fixed] = old[fixed]
    e = np.asarray(ped["edges"], np.int64).reshape(-1, 2)
    tree = shapely.STRtree(list(footprints))
    for _ in range(6):
        touched = e[(np.abs(new - old).max(1) > 0)[e].any(1)]
        was = set(tree.query(shapely.linestrings(old[touched]), predicate="intersects")[0].tolist())
        hit = sorted(set(tree.query(shapely.linestrings(new[touched]), predicate="intersects")[0].tolist()) - was)
        if not hit:
            break
        back = np.unique(touched[hit])
        new[back] = old[back]
    rep["nodesKeptForWalls"] = len(hit)
    y = pn[:, 1] + np.asarray(height(new[:, 0], new[:, 1])) - np.asarray(height(old[:, 0], old[:, 1]))
    ped["nodes"] = np.stack([new[:, 0], y, new[:, 1]], 1).astype(np.float32).ravel()
    return rep
