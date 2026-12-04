"""Which streets have wooden poles with wires, and on which side.

A wire is too thin to fill the half-metre cells of the 2021 lidar survey, but it leaves a dotted line of lone high cells
(5.5 to 14.5 m up) at one distance from the kerb along the whole block; the edges of tree crowns are scattered over many
distances. Photos agree where there are any: wires along Durant Avenue, Haste Street, Dwight Way, Warring Street and the
west side of Piedmont Avenue, none along Telegraph Avenue, Bancroft Way west of Piedmont, Center Street or downtown
Shattuck Avenue.
"""
import numpy as np
import shapely
from scipy import ndimage
from scipy.spatial import cKDTree

from .lamps import heights

LOW, HIGH = 5.5, 14.5
SURE, LIKELY = 0.55, 0.36  # share of the block's 4 m pieces with a lone high cell in the line


def lone_cells(dsm, dtm, grid, polys) -> np.ndarray:
    """(x, z) of the cells with something high and thin in them."""
    h, fine = heights(dsm, dtm, grid, polys)
    thin = (h > LOW) & (h < HIGH) & ~ndimage.binary_opening(h > 4.0, np.ones((3, 3)))
    j, i = np.nonzero(thin)
    return np.c_[fine.x0 + i * fine.cell, fine.z0 + j * fine.cell]


def line_share(e, pts, tree, trim=8.0, bit=4.0) -> tuple[float, float]:
    """How unbroken the best line of lone cells along the (left, right) kerb of a road edge is, 0 to 1."""
    L = e.line.length
    at = shapely.get_coordinates(shapely.line_interpolate_point(e.line, np.arange(0, L + 3, 6.0)))
    idx = np.unique(np.concatenate([np.asarray(k, int) for k in tree.query_ball_point(at, e.hw + 8)]))
    if L < 2 * trim + 2 * bit or not len(idx):
        return 0.0, 0.0
    p = pts[idx]
    s = shapely.line_locate_point(e.line, shapely.points(p))
    on = lambda v: shapely.get_coordinates(shapely.line_interpolate_point(e.line, np.clip(v, 0, L)))  # noqa: E731
    t = on(s + 0.5) - on(s - 0.5)
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    d = p - on(s)
    off = -d[:, 0] * t[:, 1] + d[:, 1] * t[:, 0]
    ok = (s > trim) & (s < L - trim)
    n = int((L - 2 * trim) / bit)
    out = []
    for side in (-1, 1):
        shares = [len(np.unique(((s[ok & m] - trim) / bit).astype(int))) / n for o in np.arange(e.hw - 2.0, e.hw + 2.6, 0.25)
                  for m in [np.abs(off * side - o) < 0.75]]
        out.append(min(1.0, max(shares)))
    return out[0], out[1]


def sides(g, dsm, dtm, grid, polys, none=()) -> list[int]:
    """Per edge of the road graph: 1 = poles on the right of a -> b, -1 = on the left, 0 = none. none: streets known to have none."""
    from .kerbs import heading

    pts = lone_cells(dsm, dtm, grid, polys)
    out = [0] * len(g.edges)
    if not len(pts):
        return out
    tree = cKDTree(pts)
    share = {i: line_share(e, pts, tree) for i, e in enumerate(g.edges) if e.attr.kind != "service" and not e.attr.ring and e.attr.name and e.attr.name not in none}
    for i, (l, r) in share.items():
        if max(l, r) >= SURE and abs(l - r) > 0.12:
            out[i] = 1 if r > l else -1
    # a line goes on through blocks where trees hide it
    for _ in range(2):
        for i, (l, r) in share.items():
            if out[i]:
                continue
            e = g.edges[i]
            for n in (e.a, e.b):
                for j, o in enumerate(g.edges):
                    if j != i and out[j] and o.attr.name == e.attr.name and n in (o.a, o.b) and o.attr.fwd + o.attr.bwd:
                        side = out[j] * heading(o) * heading(e)
                        if (r if side > 0 else l) >= (LIKELY if e.line.length > 45 else 0.2):
                            out[i] = side
    return out
