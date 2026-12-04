"""Bakes building shells (walls + roofs + parapet trim) into mesh chunks of ~250 m tiles."""
import numpy as np

import shapely

from .roofs import Mesh, _polys, _rings, edge_profile, gable_axis, gable_height, gabled_roof, hipped_roof, offset, parapet, walls

WALL, ROOF, TRIM = 0, 1, 2
CHUNK = 250.0


def bake_building(b) -> Mesh:
    m = Mesh()
    poly = b.poly
    if b.roof != "flat" and len(poly.exterior.coords) > 24:
        # many tiny edges make a busy skeleton: pitched roofs use a coarser outline (walls follow it)
        p2 = poly.simplify(0.75, preserve_topology=True)
        if p2.is_valid and not p2.is_empty and abs(p2.area - poly.area) < 0.05 * poly.area:
            poly = p2
    if b.roof == "gabled" and not poly.interiors:
        c, _al, ac, w = gable_axis(poly)
        walls(m, poly, b.base, lambda p: gable_height(p, c, ac, w, b.eave, b.slope), ridge=(c, ac), part=WALL)
        gabled_roof(m, poly, b.eave, b.slope, part=ROOF)
    elif b.roof in ("hipped", "pyramid"):
        walls(m, poly, b.base, lambda p: np.full(len(p), b.eave), part=WALL)
        inner = poly
        if b.inset > 0:
            inner = offset(poly, b.inset)
            ledge = poly.difference(inner)
            m.add_flat(ledge, b.eave, ROOF)
        if inner.is_empty:
            m.add_flat(poly, b.eave, ROOF)
        else:
            hipped_roof(m, inner, b.eave, b.slope, top=b.top, part=ROOF)
    else:
        walls(m, poly, b.base, lambda p: np.full(len(p), b.eave), part=WALL)
        m.add_flat(poly, b.eave, ROOF)
        h = b.eave - b.base
        if h > 3.5 and poly.area > 40:
            parapet(m, poly, b.eave, 0.6 if h < 12 else 0.9, inset=0.3, part=TRIM)
    return m


# ---------------------------------------------------------------- buildings of several zones (zones.py)

SAME = 0.3  # m: neighbours closer in height than this share one roof edge, without a parapet


def _visible(prof, lo, others):
    """Wall of one solid along an edge, less what its neighbours cover. `prof`: [(t, y)] its roof edge; `lo`: where it
    starts; `others`: [(lo, prof)]. Returns [(t0, t1, low0, low1, high0, high1)]."""
    def at(pr, t, side):
        # value just after (side 1) or before (side -1) t: profiles may jump
        for i in range(len(pr) - 1):
            (t0, y0), (t1, y1) = pr[i], pr[i + 1]
            if t1 - t0 < 1e-9:
                continue
            if (side > 0 and t0 - 1e-9 <= t < t1 - 1e-9) or (side < 0 and t0 + 1e-9 < t <= t1 + 1e-9):
                return y0 + (y1 - y0) * (t - t0) / (t1 - t0)
        return pr[-1][1] if t >= 0.5 else pr[0][1]

    ts = {0.0, 1.0}
    for pr in [prof] + [p for _, p in others]:
        ts.update(min(max(t, 0.0), 1.0) for t, _ in pr)
    ts = sorted(ts)
    for pr in [p for _, p in others]:  # where the two roof edges cross
        add = []
        for a, b in zip(ts[:-1], ts[1:]):
            d0, d1 = at(prof, a, 1) - at(pr, a, 1), at(prof, b, -1) - at(pr, b, -1)
            if d0 * d1 < 0 and min(abs(d0), abs(d1)) > 0.02:
                add.append(a + (b - a) * d0 / (d0 - d1))
        ts = sorted(set(ts) | set(add))
    out = []
    for a, b in zip(ts[:-1], ts[1:]):
        if b - a < 1e-6:
            continue
        spans = [((lo, lo), (at(prof, a, 1), at(prof, b, -1)))]
        for l2, pr in others:
            h = (at(pr, a, 1), at(pr, b, -1))
            nxt = []
            for low, high in spans:
                if l2 > low[0] + 0.02:  # the neighbour starts higher up: what is under it shows
                    nxt.append((low, (min(high[0], l2), min(high[1], l2))))
                nxt.append(((max(low[0], h[0]), max(low[1], h[1])), high))
            spans = nxt
        for low, high in spans:
            low = (min(low[0], high[0]), min(low[1], high[1]))
            if max(high[0] - low[0], high[1] - low[1]) > 0.03:
                out.append((a, b, low[0], low[1], high[0], high[1]))
    return out


def _line_u(b):
    """Distance along the footprint's rings for points on them: f(p, towards) -> u or None."""
    rings = []
    for r in _rings(b.poly):
        q = np.roll(r, -1, axis=0)
        ln = np.hypot(*(q - r).T)
        rings.append((r, q, ln, np.concatenate([[0], np.cumsum(ln)[:-1]])))

    def f(a, c):
        m = (a + c) / 2
        for r, q, ln, u0 in rings:
            d = (q - r) / np.maximum(ln, 1e-9)[:, None]
            t = ((m - r) * d).sum(1)
            off = np.abs((m - r)[:, 0] * d[:, 1] - (m - r)[:, 1] * d[:, 0])
            ok = np.flatnonzero((t > -0.01) & (t < ln + 0.01) & (off < 0.03))
            if len(ok):
                k = ok[np.argmin(off[ok])]
                return float(u0[k] + (a - r[k]) @ d[k])
        return None

    return f


def bake_zoned(b) -> Mesh:
    """Walls, roofs and parapets of a building made of zones. `b.zones` tile the footprint (or, for buildings built
    from drawings, stack over it); their rings share every corner (zones.weave)."""
    m = Mesh()
    Z = b.zones
    owner: dict = {}  # what stands on the inner side of an edge
    key = lambda p: (round(float(p[0]), 3), round(float(p[1]), 3))  # noqa: E731
    for poly, on in getattr(b, "cells", None) or [(z.poly, [i]) for i, z in enumerate(Z)]:
        for r in _rings(poly):
            for k in range(len(r)):
                owner.setdefault((key(r[k]), key(r[(k + 1) % len(r)])), []).extend(on)
    u_of = _line_u(b)
    prof_of: dict = {}

    def prof(i, a, c):
        k = (i, key(a), key(c))
        if k not in prof_of:
            prof_of[k] = edge_profile(Z[i].faces, a, c)
        return prof_of[k]

    for i, z in enumerate(Z):
        low_z = b.base if z.lo is None else z.lo
        # what else stands on this zone's plan (stacked parts): hides its roof, and walls never overlap
        for p, pl in z.faces:
            m.at = (i, 0.0)
            for q in _polys(p.difference(shapely.union_all(z.covered)) if z.covered else p):
                if q.area < 1e-3:
                    continue
                n = np.array([-pl[0], 1.0, -pl[1]])
                n /= np.linalg.norm(n)
                for t in shapely.constrained_delaunay_triangles(q).geoms:
                    c = np.asarray(t.exterior.coords)[:3]
                    y = pl[0] * c[:, 0] + pl[1] * c[:, 1] + pl[2]
                    m.add_tri((c[0, 0], y[0], c[0, 1]), (c[1, 0], y[1], c[1, 1]), (c[2, 0], y[2], c[2, 1]), ROOF, n)
        if z.lo is not None and z.lo > b.base + 0.5:
            m.add_flat(z.poly.difference(shapely.union_all(z.under)) if z.under else z.poly, z.lo, TRIM, up=False)
        rim: list[list] = []
        for r in _rings(z.poly):
            n = len(r)
            E = [(r[k], r[(k + 1) % n]) for k in range(n)]
            nb = [[j for j in owner.get((key(c), key(a)), []) if j != i] for a, c in E]
            us = [None if nb[k] else u_of(*E[k]) for k in range(n)]
            start = next((k for k in range(n) if us[k] is not None), 0)
            u = us[start] if us[start] is not None else 0.0
            flags = [False] * n
            for s in range(n):
                k = (start + s) % n
                a, c = E[k]
                d = c - a
                ln = float(np.hypot(*d))
                if us[k] is not None:
                    u = us[k]
                if ln < 1e-6:
                    continue
                out = np.array([d[1] / ln, 0.0, -d[0] / ln])
                pr = prof(i, a, c)
                oth = []
                for j in nb[k]:
                    q = prof(j, c, a)
                    oth.append((b.base if Z[j].lo is None else Z[j].lo, [(1 - t, y) for t, y in reversed(q)]))
                flags[k] = z.roof == "flat" and all(max(y for _, y in q) < z.eave + SAME for _, q in oth)
                if z.open:
                    h = min(0.45, z.eave - low_z)
                    spans = [(0.0, 1.0, z.eave - h, z.eave - h, z.eave, z.eave)] if not oth else []
                else:
                    spans = _visible(pr, low_z, oth)
                for t0, t1, l0, l1, h0, h1 in spans:
                    p, q = a + d * t0, a + d * t1
                    u0, u1 = u + ln * t0, u + ln * t1
                    m.at = (i, round(max(l0, l1) - b.base, 2))
                    m.add_quad((p[0], l0, p[1]), (q[0], l1, q[1]), (q[0], h1, q[1]), (p[0], h0, p[1]), WALL, out,
                               ((u0, l0 - b.base), (u1, l1 - b.base), (u1, h1 - b.base), (u0, h0 - b.base)))
                u += ln
            rim.append([r, flags])
        m.at = (i, 0.0)
        if z.parapet > 0:
            for r, flags in rim:
                _rim(m, r, flags, z.eave, z.parapet, 0.3 if z.poly.area > 60 else 0.2)
        if z.open:
            _posts(m, z.poly, low_z, z.eave - 0.2)
    m.at = (0, 0.0)
    return m


def _rim(m: Mesh, r, flags, y0: float, h: float, inset: float):
    """Parapet on the marked edges of a ring: outer face, top and inner face. It ends square against walls."""
    n = len(r)
    if not any(flags):
        return
    D = np.roll(r, -1, axis=0) - r
    L = np.maximum(np.hypot(*D.T), 1e-9)
    D = D / L[:, None]
    N = np.stack([-D[:, 1], D[:, 0]], 1)  # inward
    P = np.zeros((n, 2, 2))  # inner corner at the start and end of each edge
    for k in range(n):
        if not flags[k]:
            continue
        for e, (v, o) in enumerate(((k, (k - 1) % n), ((k + 1) % n, (k + 1) % n))):
            w = inset if flags[o] else 0.0
            cr = D[k, 0] * D[o, 1] - D[k, 1] * D[o, 0]
            if abs(cr) < 0.15:
                P[k, e] = r[v] + N[k] * inset
                continue
            # where the two inner lines meet
            a, b = r[v] + N[k] * inset, r[v] + N[o] * w
            t = ((b[0] - a[0]) * D[o, 1] - (b[1] - a[1]) * D[o, 0]) / cr
            t = float(np.clip(t, -3 * inset, 3 * inset))
            P[k, e] = a + D[k] * t
    y1 = y0 + h
    for k in range(n):
        if not flags[k] or L[k] < 0.05:
            continue
        a, b, pa, pb = r[k], r[(k + 1) % n], P[k, 0], P[k, 1]
        if (pb - pa) @ D[k] < 0.02:
            pa = pb = (pa + pb) / 2
        out = np.array([-N[k, 0], 0.0, -N[k, 1]])
        q = lambda v, y: (v[0], y, v[1])  # noqa: E731
        uv = lambda *v: tuple((w[0], w[1]) for w in v)  # noqa: E731
        m.add_quad(q(a, y0), q(b, y0), q(b, y1), q(a, y1), TRIM, out, uv(a, b, b, a))
        m.add_quad(q(a, y1), q(b, y1), q(pb, y1), q(pa, y1), TRIM, (0.0, 1.0, 0.0), uv(a, b, pb, pa))
        m.add_quad(q(pa, y0), q(pb, y0), q(pb, y1), q(pa, y1), TRIM, -out, uv(pa, pb, pb, pa))
        for e, (v, pv, o) in enumerate(((a, pa, (k - 1) % n), (b, pb, (k + 1) % n))):
            if not flags[o] and abs(D[k, 0] * D[o, 1] - D[k, 1] * D[o, 0]) < 0.15:  # runs out along a straight edge
                s = -1.0 if e == 0 else 1.0
                m.add_quad(q(v, y0), q(pv, y0), q(pv, y1), q(v, y1), TRIM, (s * D[k, 0], 0.0, s * D[k, 1]), uv(v, pv, pv, v))


def _posts(m: Mesh, poly, y0: float, y1: float, gap: float = 7.0, w: float = 0.3):
    """Posts under a canopy: at its corners and along its edges."""
    inner = offset(poly, 0.45)
    for p in _polys(inner):
        pts: list = []
        for r in _rings(p):
            for a, b in zip(r, np.roll(r, -1, axis=0)):
                ln = float(np.hypot(*(b - a)))
                k = max(1, int(round(ln / gap)))
                pts += [a + (b - a) * t / k for t in range(k)]
        kept: list = []
        for v in pts:
            if all(np.hypot(*(v - o)) > 2.5 for o in kept):
                kept.append(v)
        for v in kept[:60]:
            c = [(v[0] - w / 2, v[1] - w / 2), (v[0] + w / 2, v[1] - w / 2), (v[0] + w / 2, v[1] + w / 2), (v[0] - w / 2, v[1] + w / 2)]
            for k in range(4):
                a, b = c[k], c[(k + 1) % 4]
                d = np.array(b) - np.array(a)
                m.add_quad((a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1]), TRIM,
                           (d[1] / w, 0.0, -d[0] / w), (a, b, b, a))


def dedup(pos, nor, uv, part, mark):
    """Merges identical vertices (same position, normal, uv, part, zone and wall bottom)."""
    key = np.concatenate([np.round(pos * 1000), np.round(nor * 1000), np.round(uv * 1000), part[:, None], np.round(mark * 100)], axis=1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)  # keep original order (better index locality)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order))
    sel = first[order]
    return sel, remap[inv.reshape(-1)]


def bake_all(buildings, mat_ids: dict, log=print):
    """Returns (chunks, per-building top) where each chunk is a dict of numpy arrays."""
    groups: dict[tuple[int, int], list] = {}
    tops = {}
    for b in buildings:
        try:
            m = bake_zoned(b) if b.zones else bake_building(b)
        except Exception as e:  # never lose a building to a geometry corner case: fall back to flat
            log(f"  roof fallback for {b.id}: {e}")
            b.roof, b.slope, b.inset, b.top, b.zones = "flat", 0.0, 0.0, b.eave, []
            m = bake_building(b)
        if not m.tri:
            continue
        pos = np.asarray(m.pos, np.float64)
        nor = np.asarray(m.nor, np.float64)
        uv = np.asarray(m.uv, np.float64)
        part = np.asarray(m.part, np.uint8)
        tri = np.asarray(m.tri, np.int64)
        mark = np.asarray(m.mark, np.float64)
        sel, remap = dedup(pos, nor, uv, part, mark)
        pos, nor, uv, part, zone = pos[sel], nor[sel], uv[sel], part[sel], mark[sel, 0].astype(np.uint8)
        tri = remap[tri]
        tops[b.index] = float(pos[:, 1].max())
        c = b.poly.centroid
        key = (int(np.floor(c.x / CHUNK)), int(np.floor(c.y / CHUNK)))
        groups.setdefault(key, []).append((b, pos, nor, uv, part, zone, tri))
    chunks = []
    for key in sorted(groups):
        P, N, U, PT, B, M, ZN, T = [], [], [], [], [], [], [], []
        nv = 0
        for b, pos, nor, uv, part, zone, tri in groups[key]:
            P.append(pos)
            N.append(nor)
            U.append(uv)
            PT.append(part)
            B.append(np.full(len(pos), b.index, np.uint16))
            ZN.append(zone)
            mats = np.array([mat_ids[z.mat or b.mat] for z in b.zones] or [mat_ids[b.mat]], np.uint8)
            M.append(mats[zone])
            T.append(tri + nv)
            nv += len(pos)
        pos = np.concatenate(P)
        chunks.append({
            "key": key,
            "position": pos.astype(np.float32),
            "normal": np.concatenate(N).astype(np.float32),
            "uv": np.concatenate(U).astype(np.float32),
            "part": np.concatenate(PT),
            "bid": np.concatenate(B),
            "mat": np.concatenate(M),
            "zone": np.concatenate(ZN),
            "index": np.concatenate(T).reshape(-1).astype(np.uint32),
            "min": pos.min(axis=0),
            "max": pos.max(axis=0),
        })
    return chunks, tops
