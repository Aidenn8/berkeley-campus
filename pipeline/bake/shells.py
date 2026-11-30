"""Bakes building shells (walls + roofs + parapet trim) into mesh chunks of ~250 m tiles."""
import numpy as np

from .roofs import Mesh, gable_axis, gable_height, gabled_roof, hipped_roof, offset, parapet, walls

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


def dedup(pos, nor, uv, part):
    """Merges identical vertices (same position, normal, uv, part)."""
    key = np.concatenate([np.round(pos * 1000), np.round(nor * 1000), np.round(uv * 1000), part[:, None]], axis=1)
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
            m = bake_building(b)
        except Exception as e:  # never lose a building to a geometry corner case: fall back to flat
            log(f"  roof fallback for {b.id}: {e}")
            b.roof, b.slope, b.inset, b.top = "flat", 0.0, 0.0, b.eave
            m = bake_building(b)
        if not m.tri:
            continue
        pos = np.asarray(m.pos, np.float64)
        nor = np.asarray(m.nor, np.float64)
        uv = np.asarray(m.uv, np.float64)
        part = np.asarray(m.part, np.uint8)
        tri = np.asarray(m.tri, np.int64)
        sel, remap = dedup(pos, nor, uv, part)
        pos, nor, uv, part = pos[sel], nor[sel], uv[sel], part[sel]
        tri = remap[tri]
        tops[b.index] = float(pos[:, 1].max())
        c = b.poly.centroid
        key = (int(np.floor(c.x / CHUNK)), int(np.floor(c.y / CHUNK)))
        groups.setdefault(key, []).append((b, pos, nor, uv, part, tri))
    chunks = []
    for key in sorted(groups):
        P, N, U, PT, B, M, T = [], [], [], [], [], [], []
        nv = 0
        for b, pos, nor, uv, part, tri in groups[key]:
            P.append(pos)
            N.append(nor)
            U.append(uv)
            PT.append(part)
            B.append(np.full(len(pos), b.index, np.uint16))
            M.append(np.full(len(pos), mat_ids[b.mat], np.uint8))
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
            "index": np.concatenate(T).reshape(-1).astype(np.uint32),
            "min": pos.min(axis=0),
            "max": pos.max(axis=0),
        })
    return chunks, tops
