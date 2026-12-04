"""Roof and wall geometry for one footprint (pure geometry, no data access).

Coordinates are world (x, z) in the plane and y up. Polygons are shapely polygons in (x, z).

Hipped roofs: height = eave + slope * d, where d is the straight-skeleton distance from the footprint edge.
The level sets of that surface are the inward mitre offsets of the footprint (the straight-skeleton
wavefront), so the roof is built by stitching offset rings: between topology events every edge sweeps a
planar trapezoid, which is emitted as two exact triangles (ridges and hips come out crisp). Across an event
(an edge collapsing or the ring splitting) a very thin band is triangulated with constrained Delaunay.
"""
import math

import numpy as np
import shapely
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient


def _polys(g) -> list[Polygon]:
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for p in getattr(g, "geoms", []) if isinstance(p, Polygon) and not p.is_empty]


def _rings(p: Polygon) -> list[np.ndarray]:
    """Rings with the interior on the left (exterior CCW in math orientation, holes CW); no closing point."""
    p = orient(p, 1.0)
    out = [np.asarray(p.exterior.coords)[:-1]]
    out += [np.asarray(r.coords)[:-1] for r in p.interiors]
    return out


def offset(poly, d: float):
    if d <= 0:
        return poly
    return poly.buffer(-d, join_style="mitre", mitre_limit=1e3)


def _velocity(ring: np.ndarray) -> np.ndarray:
    """Velocity of each ring vertex under inward offsetting (interior on the left)."""
    prev = np.roll(ring, 1, axis=0)
    nxt = np.roll(ring, -1, axis=0)
    e1 = ring - prev
    e2 = nxt - ring
    e1 /= np.maximum(np.linalg.norm(e1, axis=1, keepdims=True), 1e-12)
    e2 /= np.maximum(np.linalg.norm(e2, axis=1, keepdims=True), 1e-12)
    n1 = np.stack([-e1[:, 1], e1[:, 0]], axis=1)
    n2 = np.stack([-e2[:, 1], e2[:, 0]], axis=1)
    denom = 1.0 + np.sum(n1 * n2, axis=1, keepdims=True)
    return (n1 + n2) / np.maximum(denom, 1e-9)


def _match(pa, da, pb, db, tol=0.02):
    """If offset geometry pb (at db) is pa (at da) moved without topology change, returns the list of
    (ring_a, ring_b) vertex arrays with ring_b[i] the image of ring_a[i]; otherwise None."""
    A, B = _polys(pa), _polys(pb)
    if len(A) != len(B):
        return None
    ra = [r for p in A for r in _rings(p)]
    rb = [r for p in B for r in _rings(p)]
    if len(ra) != len(rb):
        return None
    used = [False] * len(rb)
    out = []
    for r in ra:
        pred = r + (db - da) * _velocity(r)
        found = None
        for j, s in enumerate(rb):
            if used[j] or len(s) != len(r):
                continue
            dist = np.linalg.norm(s - pred[0], axis=1)
            k = int(np.argmin(dist))
            if dist[k] > tol:
                continue
            rolled = np.roll(s, -k, axis=0)
            if np.max(np.linalg.norm(rolled - pred, axis=1)) <= tol:
                found = j
                out.append((r, rolled))
                break
        if found is None:
            return None
        used[found] = True
    return out


def max_inset(poly) -> float:
    """Largest d with a non-empty inward offset (half the inscribed width)."""
    lo, hi = 0.0, math.sqrt(poly.area) + 1.0
    for _ in range(30):
        mid = 0.5 * (lo + hi)
        if offset(poly, mid).area > 1e-6:
            lo = mid
        else:
            hi = mid
    return lo


class Mesh:
    """Triangle soup with per-vertex attributes; vertices are shared within each emitted polygon."""

    def __init__(self):
        self.pos: list[tuple] = []
        self.nor: list[tuple] = []
        self.uv: list[tuple] = []
        self.part: list[int] = []
        self.tri: list[tuple] = []
        # per vertex, from `at` when it was added: the building's zone, and a key that keeps quads with different
        # bottoms from sharing vertices
        self.at: tuple[int, float] = (0, 0.0)
        self.mark: list[tuple[int, float]] = []

    def add_tri(self, a, b, c, part: int, facing=None, uvs=None):
        """Adds a triangle wound so its front faces `facing`; the stored normal is the true face normal."""
        a, b, c = np.asarray(a, float), np.asarray(b, float), np.asarray(c, float)
        n = np.cross(b - a, c - a)
        ln = np.linalg.norm(n)
        if ln < 1e-9:
            return
        n = n / ln
        if facing is not None and np.dot(n, facing) < 0:
            b, c = c, b
            if uvs is not None:
                uvs = (uvs[0], uvs[2], uvs[1])
            n = -n
        nn = n
        if uvs is None:
            uvs = ((a[0], a[2]), (b[0], b[2]), (c[0], c[2]))
        i0 = len(self.pos)
        for p, t in zip((a, b, c), uvs):
            self.pos.append(tuple(p))
            self.nor.append(tuple(nn))
            self.uv.append(tuple(t))
            self.part.append(part)
            self.mark.append(self.at)
        self.tri.append((i0, i0 + 1, i0 + 2))

    def add_quad(self, a, b, c, d, part, normal, uvs):
        """Quad a-b-c-d (in order around its edge), one shared normal, 4 shared vertices."""
        pts = [np.asarray(p, float) for p in (a, b, c, d)]
        n = np.asarray(normal, float)
        i0 = len(self.pos)
        for p, t in zip(pts, uvs):
            self.pos.append(tuple(p))
            self.nor.append(tuple(n))
            self.uv.append(tuple(t))
            self.part.append(part)
            self.mark.append(self.at)
        for tri in ((0, 1, 2), (0, 2, 3)):
            p0, p1, p2 = (pts[k] for k in tri)
            cr = np.cross(p1 - p0, p2 - p0)
            if np.linalg.norm(cr) < 1e-9:
                continue
            if np.dot(cr, n) < 0:
                tri = (tri[0], tri[2], tri[1])
            self.tri.append(tuple(i0 + k for k in tri))

    def add_flat(self, poly, y: float, part: int, up: bool = True):
        """Horizontal polygon (with holes) at height y, constrained Delaunay triangulated."""
        n = (0.0, 1.0 if up else -1.0, 0.0)
        for p in _polys(poly):
            if p.area < 1e-4:
                continue
            for t in shapely.constrained_delaunay_triangles(p).geoms:
                c = np.asarray(t.exterior.coords)[:3]
                self.add_tri((c[0, 0], y, c[0, 1]), (c[1, 0], y, c[1, 1]), (c[2, 0], y, c[2, 1]), part, n)


def _band(mesh: Mesh, pa, ya: float, pb, yb: float, part: int):
    """Thin band between two offset levels: triangulate (pa - pb); vertices on pb's rings get yb."""
    band = pa.difference(pb) if pb is not None and not pb.is_empty else pa
    inner = set()
    for p in _polys(pb):
        for r in _rings(p):
            inner.update((round(x, 6), round(z, 6)) for x, z in r)
    for p in _polys(band):
        if p.area < 1e-6:
            continue
        for t in shapely.constrained_delaunay_triangles(p).geoms:
            c = np.asarray(t.exterior.coords)[:3]
            v = [(x, yb if (round(x, 6), round(z, 6)) in inner else ya, z) for x, z in c]
            mesh.add_tri(v[0], v[1], v[2], part, (0.0, 1.0, 0.0))


def hipped_roof(mesh: Mesh, poly: Polygon, eave: float, slope: float, top: float | None = None, part: int = 1) -> float:
    """Adds a hipped (straight-skeleton) roof; caps it flat at `top` if given. Returns the highest y."""
    dmax = max_inset(poly)
    dcap = dmax - 0.02
    capped = False
    if top is not None and slope > 0 and (top - eave) / slope < dcap:
        dcap = (top - eave) / slope
        capped = True
    h = lambda d: eave + slope * d
    da, pa = 0.0, poly
    guard = 0
    while da < dcap - 1e-4 and guard < 200:
        guard += 1
        db = dcap
        pb = offset(poly, db)
        m = _match(pa, da, pb, db)
        if m is None:
            lo, hi = da, dcap
            for _ in range(16):
                mid = 0.5 * (lo + hi)
                if _match(pa, da, offset(poly, mid), mid) is not None:
                    lo = mid
                else:
                    hi = mid
            if lo > da + 1e-4:
                db = lo
                pb = offset(poly, db)
                m = _match(pa, da, pb, db)
        if m is not None:
            for ra, rb in m:
                n = len(ra)
                for i in range(n):
                    j = (i + 1) % n
                    a0 = (ra[i, 0], h(da), ra[i, 1])
                    a1 = (ra[j, 0], h(da), ra[j, 1])
                    b1 = (rb[j, 0], h(db), rb[j, 1])
                    b0 = (rb[i, 0], h(db), rb[i, 1])
                    mesh.add_tri(a0, a1, b1, part, (0.0, 1.0, 0.0))
                    mesh.add_tri(a0, b1, b0, part, (0.0, 1.0, 0.0))
            da, pa = db, pb
            continue
        # an event right after da: bridge with a thin triangulated band
        db = min(da + max(1e-3, 0.002 * dmax), dcap)
        pb = offset(poly, db)
        _band(mesh, pa, h(da), pb, h(db), part)
        da, pa = db, pb
    # what is left: the flat cap, or the ridge sliver
    if pa is not None and not pa.is_empty:
        mesh.add_flat(pa, h(da), part)
    return h(da) if not capped else top


def gable_axis(poly: Polygon):
    """Centre, unit vector along the ridge, unit vector across, half width (from the min rotated rectangle)."""
    r = np.asarray(poly.minimum_rotated_rectangle.exterior.coords)[:4]
    e0, e1 = r[1] - r[0], r[2] - r[1]
    if np.linalg.norm(e0) >= np.linalg.norm(e1):
        along, across = e0, e1
    else:
        along, across = e1, e0
    w = np.linalg.norm(across) / 2
    return r.mean(axis=0), along / np.linalg.norm(along), across / np.linalg.norm(across), w


def gable_height(pts: np.ndarray, center, across, w, eave, slope):
    t = np.abs((pts - center) @ across)
    return eave + slope * np.clip(w - t, 0, None)


def gabled_roof(mesh: Mesh, poly: Polygon, eave: float, slope: float, part: int = 1) -> float:
    """Two planes meeting at a ridge along the long axis; gable ends are closed by the walls."""
    c, along, across, w = gable_axis(poly)
    big = 1e4
    for sgn in (1.0, -1.0):
        hp = Polygon([c + sgn * across * 0 + along * big, c + along * big + sgn * across * big,
                      c - along * big + sgn * across * big, c - along * big])
        half = poly.intersection(hp)
        normal = np.array([-sgn * across[0] * slope, 1.0, -sgn * across[1] * slope])
        normal /= np.linalg.norm(normal)
        for p in _polys(half):
            if p.area < 1e-4:
                continue
            for t in shapely.constrained_delaunay_triangles(p).geoms:
                q = np.asarray(t.exterior.coords)[:3]
                y = gable_height(q, c, across, w, eave, slope)
                mesh.add_tri((q[0, 0], y[0], q[0, 1]), (q[1, 0], y[1], q[1, 1]), (q[2, 0], y[2], q[2, 1]), part, normal)
    return eave + slope * w


def walls(mesh: Mesh, poly: Polygon, base: float, top_fn, ridge=None, part: int = 0):
    """Walls from `base` up to top_fn(points) along every ring edge (outward normals).
    ridge = (center, across) splits edges where they cross a gable ridge line."""
    for ring in _rings(poly):
        # interior on the left => outward normal is on the right: (dz, -dx)
        n = len(ring)
        u = 0.0
        for i in range(n):
            a, b = ring[i], ring[(i + 1) % n]
            d = b - a
            ln = float(np.hypot(*d))
            if ln < 1e-6:
                continue
            out = np.array([d[1] / ln, 0.0, -d[0] / ln])
            pts = [a, b]
            if ridge is not None:
                c, across = ridge
                sa, sb = (a - c) @ across, (b - c) @ across
                if sa * sb < 0:
                    t = sa / (sa - sb)
                    pts = [a, a + t * d, b]
            pts = np.asarray(pts)
            tops = top_fn(pts)
            us = [u + float(np.hypot(*(p - a))) for p in pts]
            if len(pts) == 2:
                mesh.add_quad((a[0], base, a[1]), (b[0], base, b[1]), (b[0], tops[1], b[1]), (a[0], tops[0], a[1]),
                              part, out, ((us[0], 0.0), (us[1], 0.0), (us[1], tops[1] - base), (us[0], tops[0] - base)))
            else:
                # pentagon: quad a-m plus quad m-b
                for k in range(2):
                    p, q = pts[k], pts[k + 1]
                    mesh.add_quad((p[0], base, p[1]), (q[0], base, q[1]), (q[0], tops[k + 1], q[1]), (p[0], tops[k], p[1]),
                                  part, out, ((us[k], 0.0), (us[k + 1], 0.0), (us[k + 1], tops[k + 1] - base), (us[k], tops[k] - base)))
            u += ln


def parapet(mesh: Mesh, poly: Polygon, eave: float, height: float, inset: float = 0.3, part: int = 2):
    """Thin parapet on a flat roof: outer face above the eave, top cap and inner face (trim part)."""
    y1 = eave + height
    for ring in _rings(poly):
        n = len(ring)
        for i in range(n):
            a, b = ring[i], ring[(i + 1) % n]
            d = b - a
            ln = float(np.hypot(*d))
            if ln < 1e-6:
                continue
            out = np.array([d[1] / ln, 0.0, -d[0] / ln])
            mesh.add_quad((a[0], eave, a[1]), (b[0], eave, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1]), part, out,
                          ((a[0], a[1]), (b[0], b[1]), (b[0], b[1]), (a[0], a[1])))
    inner = offset(poly, inset)
    m = _match(poly, 0.0, inner, inset) if not inner.is_empty else None
    if m is None:
        return
    for ra, rb in m:
        n = len(ra)
        for i in range(n):
            j = (i + 1) % n
            # top cap
            mesh.add_quad((ra[i, 0], y1, ra[i, 1]), (ra[j, 0], y1, ra[j, 1]), (rb[j, 0], y1, rb[j, 1]), (rb[i, 0], y1, rb[i, 1]),
                          part, (0.0, 1.0, 0.0), ((ra[i, 0], ra[i, 1]), (ra[j, 0], ra[j, 1]), (rb[j, 0], rb[j, 1]), (rb[i, 0], rb[i, 1])))
            # inner face looks inward (toward the roof)
            d = rb[j] - rb[i]
            ln = float(np.hypot(*d))
            if ln < 1e-6:
                continue
            inward = np.array([-d[1] / ln, 0.0, d[0] / ln])
            mesh.add_quad((rb[i, 0], eave, rb[i, 1]), (rb[j, 0], eave, rb[j, 1]), (rb[j, 0], y1, rb[j, 1]), (rb[i, 0], y1, rb[i, 1]),
                          part, inward, ((rb[i, 0], rb[i, 1]), (rb[j, 0], rb[j, 1]), (rb[j, 0], rb[j, 1]), (rb[i, 0], rb[i, 1])))


# ---------------------------------------------------------------- pitched roofs as faces
#
# A face is (polygon, (a, b, c)): the roof plane y = a x + b z + c over that polygon. Faces of one roof tile its plan.

def ring_edges(poly: Polygon) -> list[tuple[np.ndarray, np.ndarray]]:
    """Every edge of the polygon, interior on the left, rings in order (exterior first)."""
    return [(r[i], r[(i + 1) % len(r)]) for r in _rings(poly) for i in range(len(r))]


def open_ends(poly: Polygon, eaves, reach: float) -> Polygon:
    """The outline a pitched roof is computed on: edges that are not eaves (gable ends, ends that run into a taller
    wall) are pushed `reach` metres out along the eaves next to them, so the ridge runs level through them."""
    eaves = set(eaves)
    add = []
    k = 0
    for r in _rings(poly):
        n = len(r)
        E = [(r[i], r[(i + 1) % n]) for i in range(n)]
        D = [(b - a) / max(float(np.hypot(*(b - a))), 1e-9) for a, b in E]
        N = [np.array([d[1], -d[0]]) for d in D]  # outward
        is_open = [k + i not in eaves for i in range(n)]
        for i in range(n):
            if not is_open[i]:
                continue
            a, b = E[i]
            p, q = (i - 1) % n, (i + 1) % n

            def push(v, d, nb_open):
                if nb_open:
                    return v + N[i] * reach
                c = float(d @ N[i])
                return v + d * (reach / c) if c > 0.35 else v + N[i] * reach

            pa, pb = push(a, D[p], is_open[p]), push(b, -D[q], is_open[q])
            add.append(Polygon([a, b, pb, pa]).buffer(0))
            if is_open[q]:  # the corner between two open edges
                add.append(shapely.MultiPoint([b, b + N[i] * reach, b + (N[i] + N[q]) * reach, b + N[q] * reach]).convex_hull)
        k += n
    if not add:
        return poly
    g = shapely.union_all([poly.buffer(1e-4, join_style="mitre")] + [a.buffer(1e-4, join_style="mitre") for a in add if a.area > 1e-6])
    g = max(_polys(g), key=lambda p: p.area)
    return g.simplify(0.01)


def _merge_faces(tris, planes):
    out = []
    groups: dict[int, list] = {}
    for t, i in tris:
        groups.setdefault(i, []).append(t)
    for i, ts in groups.items():
        g = shapely.union_all([t.buffer(0) for t in ts], grid_size=1e-5)
        out.append((g, planes[i]))
    return out


def pitched_faces(poly: Polygon, outline: Polygon, eaves, eave: float, slope: float, cap: float, reach: float):
    """Faces of a pitched roof over `poly`: it rises from the eave edges of `outline` at `slope` (rise per metre) and
    is cut flat at `cap`."""
    ext = open_ends(outline, eaves, reach)
    m = Mesh()
    hipped_roof(m, ext, eave, slope, top=cap if math.isfinite(cap) else None)
    planes, keys = [], {}
    for a, b in ring_edges(ext):
        d = b - a
        ln = float(np.hypot(*d))
        if ln < 1e-6:
            continue
        nin = np.array([-d[1], d[0]]) / ln  # inward
        p = (slope * nin[0], slope * nin[1], eave - slope * float(a @ nin))
        key = tuple(round(v, 3) for v in p[:2]) + (round(p[2], 2),)
        if key in keys:
            continue
        keys[key] = len(planes)
        planes.append(p)
    if math.isfinite(cap):
        planes.append((0.0, 0.0, cap))
    A = np.array(planes)
    P = np.asarray(m.pos)
    tris = []
    for t in m.tri:
        v = P[list(t)]
        err = np.abs(A[:, :1] * v[:, 0] + A[:, 1:2] * v[:, 2] + A[:, 2:] - v[:, 1]).max(1)
        g = Polygon(v[:, [0, 2]])
        if g.area > 1e-9:
            tris.append((g, int(err.argmin())))
    out = []
    left = poly
    for g, pl in _merge_faces(tris, planes):
        for p in _polys(g.simplify(2e-3).intersection(poly)):
            if p.area > 1e-3:
                out.append((p, pl))
    if out:
        left = poly.difference(shapely.union_all([p.buffer(1e-4, join_style="mitre") for p, _ in out]))
        for p in _polys(left):
            if p.area > 0.02:
                out.append((p, (0.0, 0.0, eave)))
    return out or [(poly, (0.0, 0.0, eave))]


def plane_at(pl, x, z):
    return pl[0] * x + pl[1] * z + pl[2]


def edge_profile(faces, a, b) -> list[tuple[float, float]]:
    """Roof height along the segment a-b: [(t in 0..1, y)], straight in between."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    if len(faces) == 1:
        pl = faces[0][1]
        return [(0.0, plane_at(pl, *a)), (1.0, plane_at(pl, *b))]
    d = b - a
    ln = float(np.hypot(*d))
    # a hair inside the zone (interior on the left), so the faces that own the edge are found
    nin = np.array([-d[1], d[0]]) / ln
    seg = shapely.LineString([a + nin * 0.004, b + nin * 0.004])
    spans = []
    for p, pl in faces:
        g = seg.intersection(p)
        for part in getattr(g, "geoms", [g]):
            if part.geom_type != "LineString" or part.length < 0.01:
                continue
            c = np.asarray(part.coords)
            t = np.clip((c[[0, -1]] - a) @ d / (ln * ln), 0, 1)
            spans.append((float(t.min()), float(t.max()), pl))
    if not spans:
        p = min(faces, key=lambda f: f[0].distance(shapely.Point((a + b) / 2)))[1]
        return [(0.0, plane_at(p, *a)), (1.0, plane_at(p, *b))]
    spans.sort(key=lambda s: s[0])
    out = []
    for i, (t0, t1, pl) in enumerate(spans):
        t0 = 0.0 if i == 0 else t0
        t1 = 1.0 if i == len(spans) - 1 else t1
        y0, y1 = plane_at(pl, *(a + d * t0)), plane_at(pl, *(a + d * t1))
        if out and t0 - out[-1][0] < 0.002:
            if abs(out[-1][1] - y0) < 0.05:
                out[-1] = (out[-1][0], max(out[-1][1], y0))
            else:
                out.append((out[-1][0], y0))
        else:
            out.append((t0, y0))
        out.append((t1, y1))
    # drop points that lie on the line between their neighbours
    i = 1
    while i < len(out) - 1:
        (t0, y0), (t1, y1), (t2, y2) = out[i - 1:i + 2]
        if t2 - t0 > 1e-9 and t1 > t0 and t2 > t1 and abs(y0 + (y2 - y0) * (t1 - t0) / (t2 - t0) - y1) < 0.02:
            out.pop(i)
        else:
            i += 1
    return out
