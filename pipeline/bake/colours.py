"""
Real roof colours from the aerial photo (imagery.py).

    photo = RoofPhoto(frame, grid)
    look = photo.sample(poly, height, pitched)        # RoofLook(color, kind, conf) of one roof zone
    parts = photo.segment(poly, height, pitched)      # [(polygon, RoofLook)]: a big roof cut into its real areas
    tints = paint_roofs(chunks, buildings, photo, ...) # both of the above on the baked shells: per-vertex tint
    paint_walls(buildings, photo, styles)             # walls of unnamed buildings the photo shows from the side
    looks = resolve_looks(buildings, styles, kits)    # the curated facades of styles.json

`poly` is the roof outline in world metres (x, z); `height` is the roof's height above the ground, which matters
because the photo is not a true orthophoto: tops of buildings lean east, more so toward the east of the box (see LEAN).

Photo -> game colour. The photo is a low-contrast stretch with blue haze. Surfaces whose real colour is known fix it:
white membrane roofs (Evans, Cory, Moffitt, Social Sciences read 210 213 218; real about #e8e8e4), sunlit asphalt
(median of every street 145 152 158; real about #77746e) and dark composition shingle (120 131 145; real about
#4c4c4c). One straight line per channel goes through all three, and puts the Howard-era clay tile at #a44e2e, close to
the #ab5c40 taken from photographs of the same roofs.
"""
import json
from dataclasses import dataclass

import numpy as np
import shapely
from scipy import ndimage
from scipy.cluster.vq import kmeans2
from shapely import affinity
from shapely.geometry import Polygon

from . import config, imagery
from .grids import Grid
from .osm import polygons_of

# Photo value that maps to black, and the gain above it, per channel.
BLACK = np.array([76.0, 91.0, 109.0])
GAIN = np.array([1.73, 1.90, 2.11])
# How far east (m) a roof appears per metre of height: LEAN[0] + LEAN[1] * x. Measured 2026-12 by sliding the outlines
# of 252 flat roofs over the photo's edges: 0.01 at the western edge of the box, 0.22 at x = 300; no lean north-south.
LEAN = (0.165, 1.55e-4)
LEAN_MAX = 0.30

KINDS = ("plain", "tile", "shingle", "membrane", "gravel", "copper", "metal", "solar", "glass", "garden", "paving")
KIND_ID = {k: i for i, k in enumerate(KINDS)}

CELL = 0.5  # m, segmentation cells
SEGMENT_MIN = 180.0  # m2: smaller roofs get one colour
PATCH_MIN = 40.0  # m2: smaller areas join their surroundings
MAX_COLOURS = 5


@dataclass(frozen=True)
class RoofLook:
    color: int  # 0xRRGGBB
    kind: str  # one of KINDS
    conf: float  # 0 (nothing usable in the photo) .. 1


def to_surface(rgb) -> np.ndarray:
    """Photo values (0-255) to surface colour as the game paints it (sRGB, 0-255)."""
    return np.clip((np.asarray(rgb, np.float64)[..., :3] - BLACK) * GAIN, 0, 255)


def luma(c) -> np.ndarray:
    return np.asarray(c, np.float64) @ np.array([0.2126, 0.7152, 0.0722])


def pack_rgb(c) -> int:
    r, g, b = (int(round(float(v))) for v in np.clip(c, 0, 255))
    return (r << 16) | (g << 8) | b


def lab(c) -> np.ndarray:
    """sRGB (0-255) to CIE Lab (D65)."""
    v = np.asarray(c, np.float64) / 255
    v = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    x = v @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def classify(c, pitched: bool) -> str:
    """Roof covering from its surface colour (sRGB 0-255)."""
    L, a, b = lab(c)
    chroma = float(np.hypot(a, b))
    if a > 13 and b > 8:
        return "tile" if pitched else "gravel"  # flat: red cap sheet or coated felt
    if a < -7 and chroma > 9 and L > 38:
        return "copper"
    if pitched:
        return "metal" if L > 74 and chroma < 14 else "shingle"
    if L > 80 and chroma < 13:
        return "membrane"
    return "gravel" if L > 40 else "membrane"


def tidy(c, kind: str) -> np.ndarray:
    """Keeps a measured colour inside what the game's light and grading render well: no burnt-out whites, no holes of
    black, and no more chroma than real roofing has."""
    c = np.asarray(c, np.float64)
    L = float(luma(c))
    if kind == "tile":
        # The sun stands high and south in the photo, so tile slopes read bright and orange; street photographs of the
        # same roofs agree on a narrow family around #ab5c40, darker and browner when old.
        c = c * 0.5 + np.array([168, 94, 68]) * 0.5
        L = float(luma(c))
        c = c * (np.clip(L, 80, 124) / max(L, 1))
        L = float(luma(c))
        return L + (c - L) * min(1.0, (178 - L) / max(c[0] - L, 1))
    grey = np.array([L, L, L])
    c = grey + (c - grey) * (0.8 if kind in ("copper", "paving") else 0.6)
    if kind == "membrane" and L > 150:
        c = c + np.array([2.0, 0.0, -7.0])  # dust is warm, and the game's sky light on a flat white roof is blue
    top = 208 if kind == "membrane" else 190  # white membranes are grey with dust within a year
    return np.clip(c * (np.clip(L, 62, top) / max(L, 1)), 0, 222)


class RoofPhoto:
    def __init__(self, frame, core: Grid, image=None):
        self.rgbn, self.g = image if image is not None else imagery.load(frame, core)

    # ------------------------------------------------------------ reading the photo

    @staticmethod
    def lean(x: float) -> float:
        return float(np.clip(LEAN[0] + LEAN[1] * x, 0.0, LEAN_MAX))

    def at(self, x, z, height: float = 0.0) -> np.ndarray:
        """Photo values (r, g, b, near-infrared) at world points that are `height` above the ground."""
        g = self.g
        x = np.asarray(x, np.float64)
        ix = np.clip(np.floor((x + self.lean(float(x.mean()) if x.size else 0.0) * height - g.x0) / g.cell + 0.5).astype(int), 0, g.nx - 1)
        iz = np.clip(np.floor((np.asarray(z) - g.z0) / g.cell + 0.5).astype(int), 0, g.nz - 1)
        if ix.size == 0:
            return np.zeros((*ix.shape, 4), np.uint8)
        i0, j0 = ix.min(), iz.min()
        return np.asarray(self.rgbn[j0:iz.max() + 1, i0:ix.max() + 1])[iz - j0, ix - i0]

    def _points(self, poly, step: float):
        x0, z0, x1, z1 = poly.bounds
        X, Z = np.meshgrid(np.arange(x0 + step / 2, x1, step), np.arange(z0 + step / 2, z1, step))
        m = shapely.contains_xy(poly, X, Z)
        return X[m], Z[m]

    # ------------------------------------------------------------ one colour per zone

    def sample(self, poly, height: float = 0.0, pitched: bool = False) -> RoofLook:
        """The covering of one roof zone. Edges (gutters, parapets, lean error), shade and tree crowns are left out."""
        inner = poly
        for d in (1.2, 0.8, 0.4):
            p = poly.buffer(-d)
            if not p.is_empty and p.area > max(6.0, 0.35 * poly.area):
                inner = p
                break
        x, z = self._points(inner, 0.5 if inner.area < 3000 else 1.0)
        if len(x) < 8:
            return RoofLook(0x8A8680, "plain", 0.0)
        raw = self.at(x, z, height)
        green = imagery.ndvi(raw) > 0.10
        c = to_surface(raw)
        shade = luma(c) < 36
        ok = ~green & ~shade
        share = float(ok.mean())
        if ok.sum() < 8 or share < 0.12:
            return RoofLook(0x8A8680, "plain", 0.0)
        c = c[ok]
        main = self._main(c)
        kind = classify(main, pitched)
        return RoofLook(pack_rgb(tidy(main, kind)), kind, round(min(1.0, share * 1.2), 2))

    @staticmethod
    def _main(c: np.ndarray) -> np.ndarray:
        """Colour of the largest like-coloured group (equipment, vents and stains fall out)."""
        if len(c) > 4000:
            c = c[:: len(c) // 4000 + 1]
        q = lab(c)
        if len(c) < 40 or np.ptp(q, axis=0).max() < 6:
            return np.median(c, 0)
        cen, lb = kmeans2(q, 3, minit="++", seed=7, iter=12)
        n = np.bincount(lb, minlength=3).astype(float)
        k = int(n.argmax())
        near = np.linalg.norm(cen - cen[k], axis=1) < 14
        return np.median(c[near[lb]], 0)

    # ------------------------------------------------------------ walls that show because the photo leans

    def wall(self, rings) -> RoofLook | None:
        """Colour of a building's west walls: the photo shows them as a strip beside the western outline, `lean * height`
        wide. `rings` = [(outline, height)] of its masses. None where the strip is too narrow (the western half of the
        box), hidden by trees, or mottled."""
        xs, zs = [], []
        whole = shapely.union_all([p for p, _ in rings])
        for poly, h in rings:
            c = np.asarray(poly.exterior.coords)
            for a, b in zip(c[:-1], c[1:]):
                d = b - a
                n = float(np.hypot(*d))
                if n < 4.0:
                    continue
                m = (a + b) / 2
                west = -abs(d[1]) / n  # x part of the normal that points west
                reach = self.lean(m[0]) * h
                if west > -0.75 or reach * -west < 1.4 or whole.contains(shapely.Point(m[0] - 0.6, m[1])):
                    continue
                if not whole.contains(shapely.Point(m[0] + 0.6, m[1])):
                    continue
                t = np.arange(1.0, n - 1.0, 0.5) / n
                for f in (0.35, 0.48, 0.6, 0.72, 0.84):
                    xs.append(a[0] + d[0] * t + reach * f)
                    zs.append(a[1] + d[1] * t)
        if not xs:
            return None
        raw = self.at(np.concatenate(xs), np.concatenate(zs))
        c = to_surface(raw)
        L = luma(c)
        ok = (imagery.ndvi(raw) < 0.04) & (L > 40)
        if ok.sum() < 40 or ok.mean() < 0.55:
            return None
        c, L = c[ok], L[ok]
        lo, hi = np.percentile(L, (45, 85))  # windows are darker than the wall, sills and glints brighter
        if hi - lo > 60:
            return None
        return RoofLook(pack_rgb(np.median(c[(L >= lo) & (L <= hi)], 0)), "wall", round(float(ok.mean()), 2))

    # ------------------------------------------------------------ a big roof cut into its areas

    def segment(self, poly, height: float = 0.0, pitched: bool = False, dsm=None, roof_y: float | None = None,
                solar: str = "auto") -> list[tuple[Polygon, RoofLook]]:
        """Cuts a roof into areas of one covering (white membrane beside grey gravel, a solar array, a skylight, a
        planted terrace), as a gap-free partition of `poly` along its own axes. `solar`: "auto" finds arrays by their
        blue; "dark" also takes plain dark blocks (for buildings known to carry arrays); "none" finds none."""
        whole = self.sample(poly, height, pitched)
        if poly.area < SEGMENT_MIN or whole.conf <= 0:
            return [(poly, whole)]
        ang, org = _axis(poly)
        local = affinity.rotate(poly, -ang, origin=org, use_radians=True)
        x0, z0, x1, z1 = local.bounds
        nx, nz = int(np.ceil((x1 - x0) / CELL)), int(np.ceil((z1 - z0) / CELL))
        if nx < 6 or nz < 6 or nx * nz > 400_000:
            return [(poly, whole)]
        U, V = np.meshgrid(x0 + (np.arange(nx) + 0.5) * CELL, z0 + (np.arange(nz) + 0.5) * CELL)
        ca, sa = np.cos(ang), np.sin(ang)
        X = org[0] + (U - org[0]) * ca - (V - org[1]) * sa
        Z = org[1] + (U - org[0]) * sa + (V - org[1]) * ca
        inside = shapely.contains_xy(local, U, V)
        core = shapely.contains_xy(local.buffer(-0.9), U, V)
        if core.sum() < 60:
            return [(poly, whole)]
        raw = self.at(X, Z, height).astype(np.float64)
        raw = ndimage.median_filter(raw, size=(3, 3, 1), mode="nearest")
        c = to_surface(raw)
        nd = imagery.ndvi(raw)
        L = luma(c)
        bluish = c[..., 2] - c[..., 0]
        # Coverings that have their own drawing.
        label = np.zeros((nz, nx), np.int32)  # 0 = not decided
        green_blue = c[..., 2] - c[..., 1]
        panels = np.zeros((nz, nx), bool)
        if solar != "none":
            panels = core & (nd < 0.02) & (L > 24) & (L < 135) & (bluish > 11) & (green_blue > 2)
            if solar == "dark":
                lit = L[core & (L > 40)]
                top = min(150.0, 0.72 * float(np.percentile(lit, 70))) if len(lit) else 110.0
                fine = ndimage.uniform_filter(np.where(core, L, 0.0), 5) / np.maximum(ndimage.uniform_filter(core.astype(float), 5), 1e-6)
                panels |= core & (nd < 0.03) & (L > 14) & (fine < top) & (np.abs(c[..., 0] - c[..., 1]) < 22) & (bluish > -14)
            panels = _solid(panels, 4 if solar == "dark" else 3, 4, 14.0 if solar == "dark" else 30.0)
        glass = core & (nd < 0.05) & (c[..., 1] - c[..., 0] > 15) & (green_blue < 14) & (green_blue > -22) & (L > 60)
        glass = _solid(glass & ~panels, 2, 3, 8.0)
        garden = core & (nd > 0.13)
        if dsm is not None and roof_y is not None:
            # A tree reaching over the roof is not a roof garden: the lidar's surface stands well above the roof there.
            y = dsm(X, Z)
            garden &= np.isfinite(y) & (np.abs(y - roof_y) < 1.6)
        elif pitched:
            garden[:] = False
        garden = _solid(garden, 3, 3, 25.0) if not pitched else np.zeros_like(garden)
        shade = L < 36
        special = panels | glass | garden
        free = core & ~special & ~shade & (nd < 0.10)
        if free.sum() < 40:
            return [(poly, whole)]
        # The rest by colour.
        q = lab(c[free])
        sub = q if len(q) < 5000 else q[:: len(q) // 5000 + 1]
        cen, _ = kmeans2(sub, min(MAX_COLOURS, max(2, len(sub) // 30)), minit="++", seed=3, iter=15)
        cen = _merge(cen[np.isfinite(cen).all(1)], q, 15.0 if not pitched else 24.0)
        d = np.linalg.norm(q[:, None] - cen[None], axis=2)
        label[free] = d.argmin(1) + 1
        S, G, P = len(cen) + 1, len(cen) + 2, len(cen) + 3
        label[panels], label[glass], label[garden] = S, G, P
        # Cells without a colour of their own (shade, edges, overhanging leaves) take their neighbours'.
        label = _fill(label, label > 0)
        label = _mode(label, len(cen) + 3, keep=special, inside=inside)
        label = _drop_small(label, inside, PATCH_MIN)
        label[~inside] = 0
        label = np.where(inside, label, _fill(label, label > 0))
        ids = np.unique(label[inside])
        if len(ids) == 1 and ids[0] <= len(cen):
            return [(poly, whole)]
        looks = {}
        for k in ids:
            m = (label == k) & core
            own = m & free if k <= len(cen) else m
            m = own if own.sum() > 8 else m
            if m.sum() == 0:
                looks[k] = whole
                continue
            col = np.median(c[m], 0)
            if k == S:
                looks[k] = RoofLook(0x2B3A52, "solar", 1.0)
            elif k == G:
                looks[k] = RoofLook(pack_rgb(np.clip(col * 0.85, 60, 200)), "glass", 1.0)
            elif k == P:
                looks[k] = RoofLook(pack_rgb(np.clip(col, 40, 170)), "garden", 1.0)
            else:
                kind = classify(col, pitched)
                looks[k] = RoofLook(pack_rgb(tidy(col, kind)), kind, whole.conf)
        back = lambda p: affinity.rotate(p, ang, origin=org, use_radians=True)  # noqa: E731
        return [(back(p), looks[k]) for k, p in _vectorize(label, inside, x0, z0, local)]


# ---------------------------------------------------------------- helpers (pure, tested)

def _axis(poly) -> tuple[float, tuple[float, float]]:
    """Direction (radians) of a footprint's main axis (length-weighted over its edges, modulo a right angle), and a pivot."""
    p = np.asarray(poly.exterior.coords)
    d = np.diff(p, axis=0)
    ln = np.hypot(d[:, 0], d[:, 1])
    a = np.arctan2(d[:, 1], d[:, 0]) * 4
    s = np.array([(ln**2 * np.sin(a)).sum(), (ln**2 * np.cos(a)).sum()])
    return float(np.arctan2(s[0], s[1]) / 4), (float(p[0, 0]), float(p[0, 1]))


def _solid(m: np.ndarray, close: int, opening: int, min_area: float) -> np.ndarray:
    """Closes gaps between panels, drops thin lines and crumbs, and squares up areas that nearly fill their box."""
    pad = close + 1
    m = np.pad(m, pad)
    m = ndimage.binary_closing(m, np.ones((close, close), bool))
    m = ndimage.binary_opening(m, np.ones((opening, opening), bool))[pad:-pad, pad:-pad]
    lb, n = ndimage.label(m)
    out = np.zeros(m.shape, bool)
    for i, sl in enumerate(ndimage.find_objects(lb)):
        part = lb[sl] == i + 1
        size = part.sum()
        if size * CELL * CELL < min_area:
            continue
        if size >= 0.72 * part.size:
            out[sl] = True
        else:
            out[sl] |= part
    return out


def _merge(cen: np.ndarray, q: np.ndarray, tol: float) -> np.ndarray:
    """Joins cluster centres closer than `tol` in Lab (weighted by how much of the roof they cover)."""
    cen = list(cen)
    while len(cen) > 1:
        C = np.array(cen)
        n = np.bincount(np.linalg.norm(q[:, None] - C[None], axis=2).argmin(1), minlength=len(C)).astype(float)
        D = np.linalg.norm(C[:, None] - C[None], axis=2) + np.eye(len(C)) * 1e9
        i, j = np.unravel_index(D.argmin(), D.shape)
        if D[i, j] >= tol:
            break
        w = max(n[i] + n[j], 1.0)
        new = (C[i] * n[i] + C[j] * n[j]) / w if n[i] + n[j] else C[i]
        cen = [c for k, c in enumerate(cen) if k not in (i, j)] + [new]
    return np.array(cen)


def _fill(label: np.ndarray, known: np.ndarray) -> np.ndarray:
    if known.all() or not known.any():
        return label
    idx = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    return label[tuple(idx)]


def _mode(label: np.ndarray, n: int, keep: np.ndarray, inside: np.ndarray) -> np.ndarray:
    """Majority label along each axis in turn (windows of 4.5 m, then 2.5 m): crumbs go, corners along the building's
    axes stay square. The marked special cells stay as they are."""
    for size in (9, 5):
        for axis in (0, 1):
            best, out = np.full(label.shape, 0.0), label.copy()
            for k in range(1, n + 1):
                f = ndimage.uniform_filter1d(((label == k) & inside).astype(np.float64), size, axis=axis)
                m = f > best + 1e-9
                best[m], out[m] = f[m], k
            label = np.where(keep, label, out)
    return label


def _drop_small(label: np.ndarray, inside: np.ndarray, min_area: float) -> np.ndarray:
    for _ in range(2):
        small = np.zeros(label.shape, bool)
        for k in np.unique(label[inside]):
            lb, n = ndimage.label((label == k) & inside)
            if n:
                size = ndimage.sum_labels(np.ones(label.shape), lb, np.arange(1, n + 1)) * CELL * CELL
                small |= np.isin(lb, np.flatnonzero(size < min_area) + 1)
        if not small.any() or (small | ~inside).all():
            break
        label = _fill(label, inside & ~small)
    return label


def _vectorize(label: np.ndarray, inside: np.ndarray, x0: float, z0: float, outline) -> list[tuple[int, Polygon]]:
    """Label areas as polygons that tile `outline` without gaps; small steps in their edges are straightened."""
    polys, ks = [], []
    for k in np.unique(label[inside]):
        m = np.pad(label == k, ((0, 0), (1, 1)))
        boxes = []
        for r in range(m.shape[0]):
            e = np.flatnonzero(np.diff(m[r].astype(np.int8)))
            for a, b in zip(e[::2], e[1::2]):
                boxes.append(shapely.box(x0 + a * CELL, z0 + r * CELL, x0 + b * CELL, z0 + (r + 1) * CELL))
        for p in polygons_of(shapely.union_all(boxes)):
            polys.append(p)
            ks.append(int(k))
    if len(polys) > 1:
        polys = list(shapely.coverage_simplify(polys, 0.75))
    out = []
    for k, p in zip(ks, polys):
        if not p.is_valid:
            p = p.buffer(0)
        for q in polygons_of(p.intersection(outline)):
            if q.area > 0.05:
                out.append((k, q))
    return out


# ---------------------------------------------------------------- the baked shells

def _components(tri: np.ndarray, pos: np.ndarray, nor: np.ndarray) -> list[np.ndarray]:
    """Groups one building's roof triangles into zones: flat roofs by height, slopes that touch each other."""
    ny = nor[tri[:, 0], 1]
    flat = ny > 0.985
    groups = []
    y = pos[tri].mean(1)[:, 1]
    fi = np.flatnonzero(flat)
    if len(fi):
        order = fi[np.argsort(y[fi])]
        cut = np.flatnonzero(np.diff(y[order]) > 0.35) + 1
        for g in np.split(order, cut):
            groups += _touching(tri[g], pos, g)
    si = np.flatnonzero(~flat)
    if len(si):
        groups += _touching(tri[si], pos, si)
    return groups


def _touching(tri: np.ndarray, pos: np.ndarray, ids: np.ndarray) -> list[np.ndarray]:
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    key = np.round(pos[tri].reshape(-1, 3) * 20).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    t = np.repeat(np.arange(len(tri)), 3)
    nt, nv = len(tri), int(inv.max()) + 1
    m = coo_matrix((np.ones(len(t)), (t, nt + inv)), shape=(nt + nv, nt + nv))
    _, lb = connected_components(m, directed=False)
    return [ids[lb[:nt] == k] for k in np.unique(lb[:nt])]


def paint_shells(chunks: list[dict], photo: RoofPhoto, ground, skip=lambda bid: False, dsm=None, solar=lambda bid: "auto",
                 known=lambda bid: None, log=lambda m: None) -> tuple[list[dict], dict[int, int]]:
    """
    Gives every roof vertex of the baked shells a tint: an index into the returned list of {"color", "kind"}, stored as
    chunk["tint"] (u16; 0 = the building's own roofColor). Big roofs are cut along the borders of their real areas.
    Also returns the tint that covers most of each building's roof.

    ground(x, z) -> ground height. skip(bid): buildings whose roof the photo does not show (built later, or curated).
    solar(bid): how to look for arrays on it (RoofPhoto.segment).
    known(bid): the RoofLook of a roof whose covering is curated (greenhouses), else None.
    dsm(X, Z) -> lidar surface height (NaN where unknown), to tell roof gardens from overhanging trees.
    """
    tints: list[dict] = [{"color": 0, "kind": 0}]
    seen: dict[tuple[int, int], int] = {}

    def tint(look: RoofLook) -> int:
        if look.conf <= 0:
            return 0
        # 5 bits a channel are plenty under the shader's own grain, and keep the table short.
        col = sum(min(255, ((look.color >> s) & 255) // 6 * 6 + 3) << s for s in (16, 8, 0))
        key = (col, KIND_ID[look.kind])
        if key not in seen:
            seen[key] = len(tints)
            tints.append({"color": key[0], "kind": key[1]})
        return seen[key]

    cover: dict[int, dict[int, float]] = {}
    stats = {"zones": 0, "cut": 0, "areas": 0, "blind": 0, "pastPhoto": 0}
    frame = shapely.box(photo.g.x0, photo.g.z0, photo.g.x0 + photo.g.nx * photo.g.cell, photo.g.z0 + photo.g.nz * photo.g.cell)
    for c in chunks:
        pos, nor, bid, part = c["position"].astype(np.float64), c["normal"].astype(np.float64), c["bid"], c["part"]
        tri = c["index"].reshape(-1, 3).astype(np.int64)
        vt = np.zeros(len(pos), np.uint16)
        roof = part[tri[:, 0]] == 1
        drop = np.zeros(len(tri), bool)
        add = []  # (positions, normal, vertex the rest is copied from, tint)
        past = []  # (building, triangles) of roofs that lie past the edge of the photo
        for b in np.unique(bid[tri[roof, 0]]):
            if skip(int(b)):
                continue
            mine = np.flatnonzero(roof & (bid[tri[:, 0]] == b))
            if (k := known(int(b))) is not None:
                vt[tri[mine]] = tint(k)
                cover.setdefault(int(b), {})[tint(k)] = 1.0
                continue
            for grp in _components(tri[mine], pos, nor):
                ids = mine[grp]
                P = pos[tri[ids]]
                plan = shapely.polygons(P[:, :, [0, 2]])
                poly = shapely.union_all(plan, grid_size=0.01)
                ps = polygons_of(poly)
                if not ps:
                    continue
                poly = max(ps, key=lambda p: p.area)
                cx, cz = P[:, :, 0].mean(), P[:, :, 2].mean()
                y = float(np.average(P[:, :, 1].mean(1), weights=np.maximum(shapely.area(plan), 1e-6)))
                h = max(0.0, y - float(ground(cx, cz)))
                pitched = bool((nor[tri[ids, 0], 1] < 0.985).mean() > 0.5)
                stats["zones"] += 1
                own = cover.setdefault(int(b), {})
                if frame.contains(poly):
                    areas = photo.segment(poly, h, pitched, dsm, y, solar(int(b)))
                else:
                    part = poly.intersection(frame)
                    if part.area < max(20.0, 0.4 * poly.area):
                        past.append((int(b), tri[ids]))
                        continue
                    areas = [(poly, photo.sample(max(polygons_of(part), key=lambda p: p.area), h, pitched))]
                for p, k in areas:
                    own[tint(k)] = own.get(tint(k), 0.0) + p.area
                if len(areas) == 1:
                    t = tint(areas[0][1])
                    stats["blind"] += t == 0
                    vt[tri[ids]] = t
                    continue
                stats["cut"] += 1
                stats["areas"] += len(areas)
                _cut(P, nor[tri[ids, 0]], plan, [(p, tint(k)) for p, k in areas], tri[ids, 0], add)
                drop[ids] = True
        for b, v in past:  # like the rest of the building
            rest = {t: area for t, area in cover[b].items() if t}
            vt[v] = max(rest, key=rest.get) if rest else 0
            stats["pastPhoto"] += 1
        c["tint"] = vt
        if add:
            _rebuild(c, tri[~drop], add)
    log(f"  roofs: {stats}, {len(tints)} tints")
    return tints, {b: max(o, key=o.get) for b, o in cover.items() if o}


def _cut(P, N, plan, areas, src, add) -> None:
    """Re-triangulates roof triangles (in plan) so that each piece lies in one area; heights stay on the old planes."""
    polys = np.array([p for p, _ in areas], object)
    shapely.prepare(polys)
    for T, n, pl, i0 in zip(P, N, plan, src):
        for k in np.flatnonzero(shapely.intersects(polys, pl)):
            piece = shapely.intersection(polys[k], pl)
            for p in polygons_of(piece):
                if p.area < 1e-3:
                    continue
                for t in shapely.constrained_delaunay_triangles(p).geoms:
                    q = np.asarray(t.exterior.coords)[:3]
                    y = T[0, 1] - ((q[:, 0] - T[0, 0]) * n[0] + (q[:, 1] - T[0, 2]) * n[2]) / n[1]
                    v = np.stack([q[:, 0], y, q[:, 1]], 1)
                    if np.cross(v[1] - v[0], v[2] - v[0]) @ n < 0:
                        v = v[[0, 2, 1]]
                    add.append((v, n, int(i0), areas[k][1]))


def _rebuild(c: dict, tri: np.ndarray, add: list) -> None:
    """Puts the new roof triangles in a chunk in place of the dropped ones, sharing equal vertices. Any other
    per-vertex array of the chunk is copied from the triangle a piece was cut from."""
    nv = len(c["position"])
    used, inv = np.unique(tri.reshape(-1), return_inverse=True)
    inv = inv.reshape(-1)
    v = np.concatenate([a[0] for a in add])
    nor, src, tn = (np.repeat(np.array([a[k] for a in add]), 3, axis=0) for k in (1, 2, 3))
    key = np.concatenate([np.round(v * 500), np.round(nor * 200), c["bid"][src][:, None], tn[:, None]], 1).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    back = back.reshape(-1)
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    sel = first[order]
    new = {"position": v[sel], "normal": nor[sel], "uv": np.stack([v[sel, 0], v[sel, 2]], 1), "tint": tn[sel]}
    for name, a in list(c.items()):
        if isinstance(a, np.ndarray) and a.ndim >= 1 and len(a) == nv and name != "index":
            c[name] = np.concatenate([a[used], new.get(name, a[src[sel]])]).astype(a.dtype)
    c["index"] = np.concatenate([inv, len(used) + rank[back]]).astype(np.uint32)
    c["min"], c["max"] = c["position"].min(axis=0), c["position"].max(axis=0)


# ---------------------------------------------------------------- for the bake

def paint_roofs(chunks, buildings, photo: RoofPhoto, styles: dict, grid: Grid, dtm, fine: Grid, dsm, newer=frozenset(),
                log=lambda m: None) -> list[dict]:
    """Colours the roofs of every building the photo shows as it stands now (not those in `newer`, the ids of
    changes.json: the photo was flown on 2022-05-18). Sets roof_color and roof_kind of each building to its main
    covering and returns the tint table for world.json."""
    by = {b.index: b for b in buildings}
    st = lambda b: styles.get(by[b].id) or {}  # noqa: E731

    def skip(b: int) -> bool:
        return by[b].source != "lidar" or by[b].id in newer or st(b).get("roofPhoto") is False

    def ground(x, z):
        return float(np.nan_to_num(grid.sample(dtm, np.array([x]), np.array([z]))[0], nan=by_base(x, z)))

    def by_base(x, z):
        return min((b.base for b in buildings), default=0.0)

    def surface(X, Z):
        ix, iz = fine.index(X, Z)
        ok = (ix >= 0) & (iz >= 0) & (ix < fine.nx) & (iz < fine.nz)
        out = np.full(X.shape, np.nan)
        out[ok] = dsm[iz[ok], ix[ok]]
        return out

    def known(b: int):
        e = st(b)
        return RoofLook(_rgb(e["roofColor"]), e["roofKind"], 1.0) if "roofKind" in e else None

    tints, main = paint_shells(chunks, photo, ground, skip, surface, lambda b: st(b).get("solar", "auto"), known, log)
    for i, t in main.items():
        if t:
            by[i].roof_color, by[i].roof_kind = tints[t]["color"], tints[t]["kind"]
    return tints


FINISH = {"plain": 1, "ashlar": 2, "board": 3, "panel": 4, "tile": 5, "brick": 6, "shingle": 7, "slate": 8, "metal": 9,
          "terracotta": 10, "siding": 11}
LOOK_KEYS = ("bay", "ww", "wb", "wt", "plinth", "corn", "edge", "depth", "panes", "transom", "surround", "cornice", "fins")
LOOK_COLOURS = ("trim", "base", "frame", "spandrel", "glass")


def load_kits() -> dict:
    """The facade parts of styles.json: `kits` (window layouts and finishes by type of building) and `newer` (which kit a
    building of changes.json has; its colours are in that file)."""
    d = json.loads((config.PIPELINE / "styles.json").read_text())
    return {"kits": d.get("kits", {}), "newer": d.get("newer", {})}


def _rgb(s: str) -> int:
    return int(s.lstrip("#"), 16)


def resolve_look(e: dict, kits: dict, wall: int | None = None) -> dict | None:
    """The FacadeLook (src/data/types.ts) of a styles.json entry: its kit, with the entry's own colours and `look` over it."""
    if not e.get("kit"):
        return None
    if e["kit"] not in kits:
        raise ValueError(f"styles.json: {e.get('name')}: unknown kit {e['kit']!r}")
    d = {**kits[e["kit"]], **e.get("look", {})}
    for k in LOOK_COLOURS:
        if e.get(k):
            d[k] = e[k]
    wall = _rgb(e["wall"]) if wall is None else wall
    shade = lambda f: sum(min(255, int(((wall >> s) & 255) * f)) << s for s in (16, 8, 0))  # noqa: E731
    out = {"finish": FINISH[d["finish"]]}
    for k in LOOK_KEYS:
        if k not in d:
            raise ValueError(f"styles.json: {e.get('name')}: {k} missing")
        out[k] = d[k]
    for k, f in (("trim", 1.05), ("base", 0.88)):  # unless given: a little paler and darker than the wall
        out[k] = _rgb(d[k]) if d.get(k) else shade(f)
    out["frame"] = _rgb(d["frame"])
    for k in ("spandrel", "glass"):
        if d.get(k):
            out[k] = _rgb(d[k])
    if d.get("ledges"):
        out["ledges"] = True
    unknown = set(d) - set(LOOK_KEYS) - set(LOOK_COLOURS) - {"finish", "ledges", "note"}
    if unknown:
        raise ValueError(f"styles.json: {e.get('name')}: unknown look fields {sorted(unknown)}")
    return out


def resolve_looks(buildings, styles: dict, kits: dict, changes=()) -> list[dict]:
    """Distinct looks for world.json; each building with one gets `look` = its index there."""
    trim = {c.osm[0] if c.osm else c.id: c.raw.get("trim") for c in changes}
    table: list[dict] = []
    for b in buildings:
        if b.id in kits["newer"]:
            k = resolve_look({"name": b.name, "trim": trim.get(b.id), **kits["newer"][b.id]}, kits["kits"], b.wall)
        elif b.id in styles:
            k = resolve_look(styles[b.id], kits["kits"])
        elif getattr(b, "auto_look", None):  # a block of flats known by its type (lots.py)
            k = resolve_look(b.auto_look, kits["kits"], b.wall)
        else:
            k = None
        if k is None:
            continue
        if k not in table:
            table.append(k)
        b.look = table.index(k)
    return table


def paint_walls(buildings, photo: RoofPhoto, styles: dict, newer=frozenset()) -> int:
    """West walls show in the leaning photo: unnamed buildings take their colour from there. Returns how many did."""
    n = 0
    for b in buildings:
        if b.id in styles or b.id in newer or b.source != "lidar" or b.eave - b.base < 5.5:
            continue
        rings = [(z.poly, z.eave - b.base) for z in getattr(b, "zones", ()) if z.lo is None and not z.blank] or [(b.poly, b.eave - b.base)]
        w = photo.wall(rings)
        if w is None:
            continue
        c = wall_paint(w.color)
        if c is None:
            continue
        b.wall, b.wall_seen = c, True
        n += 1
    return n


def wall_paint(color: int) -> int | None:
    """
    A measured wall colour as paint. West walls stood in haze and half shade when the photo was flown: against curated
    walls whose colour is known from street photographs (Wheeler, Doe, the Campanile, McLaughlin, Gilman ...) they read
    about a sixth too dark and a little blue. Chroma comes down, because the stretch exaggerates it. Dark grey, very dark
    or very saturated readings (a tree's shadow, a light well, a red car) count as not seen.
    """
    c = np.array([color >> 16 & 255, color >> 8 & 255, color & 255], float)
    L = float(luma(c))
    _, a, b = lab(c)
    chroma = float(np.hypot(a, b))
    warm = a > 3 and b > 8  # brown shingle, brick
    if not 70 <= L <= 250 or a < -12 or b < -14 or chroma > 48 or (L < 128 and not warm):
        return None
    c = L + (c - L) * 0.75 + np.array([4.0, 0.5, -6.0])
    top = np.clip(L * (1.04 if warm and L < 128 else 1.15), 84, 222)
    return pack_rgb(np.clip(c * (top / L), 0, 238))
