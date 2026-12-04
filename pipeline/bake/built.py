"""Paving as it was built: the paved ground that surfaces.py reads off the photo and the lidar, redrawn in straight runs, true
arcs and square cuts (fit.py).

Ways that run on into one another are fitted as one line with a few widths. The open areas beside them keep their own
shape. The outline of all of it together is then fitted ring by ring, its straight runs turned onto the walls and ways
they run beside, and the corners of planting between two paths rounded. What the paving is made of changes along ways
and straight cuts inside that outline.
"""
import math

import numpy as np
import shapely
import shapely.affinity
import shapely.ops
from scipy import ndimage
from shapely.geometry import LineString, Polygon

from . import fit

TURN = 32.0  # degrees: ways that meet more sharply do not run on into one another


def polys(g) -> list[Polygon]:
    return [q for q in getattr(g, "geoms", [g]) if isinstance(q, Polygon) and not q.is_empty]


def solid(p) -> Polygon:
    return p if p.is_valid else p.buffer(0)


# ------------------------------------------------------------------------------------------------
# Ways


def chains(ways: list[dict]) -> list[list[tuple[int, bool]]]:
    """Measured ways strung together where one runs on into the next: lists of (index, reversed)."""
    ends: dict[tuple, list] = {}
    for i, p in enumerate(ways):
        m = p["measured"]
        for e in (0, 1):
            q = p["line"].coords[0 if e == 0 else -1]
            t = m["t"][0] if e == 0 else -m["t"][-1]  # into the way
            ends.setdefault((round(q[0], 2), round(q[1], 2)), []).append((i, e, t))
    link: dict[tuple[int, int], tuple[int, int]] = {}
    for lst in ends.values():
        pairs = []
        for a in range(len(lst)):
            for b in range(a + 1, len(lst)):
                i, ei, ti = lst[a]
                j, ej, tj = lst[b]
                if i == j or group(ways[i]) != group(ways[j]):
                    continue
                turn = math.degrees(math.acos(np.clip(-(ti @ tj), -1, 1)))
                wi, wj = ways[i]["measured"]["w"], ways[j]["measured"]["w"]
                if turn < TURN and max(wi, wj) / min(wi, wj) < 1.8:
                    pairs.append((turn + 12 * abs(math.log(wi / wj)), (i, ei), (j, ej)))
        for _, a, b in sorted(pairs, key=lambda q: q[0]):
            if a not in link and b not in link:
                link[a], link[b] = b, a
    used, out = set(), []
    order = [i for i in range(len(ways)) if ((i, 0) in link) != ((i, 1) in link)] + list(range(len(ways)))
    for i in order:
        if i in used:
            continue
        rev = (i, 0) in link and (i, 1) not in link
        c, k, r = [], i, rev
        while k not in used:
            used.add(k)
            c.append((k, r))
            nxt = link.get((k, 0 if r else 1))
            if nxt is None:
                break
            k, r = nxt[0], nxt[1] == 1
        out.append(c)
    return out


def group(p: dict) -> str:
    return "steps" if p["kind"] == "steps" else "drive" if p["kind"] == "service" else "trail" if p.get("trail") else "walk"


def steady(v: np.ndarray, w: np.ndarray, step: float = 1.0, sigma: float = 0.4, price: float = 16.0, least: int = 9) -> np.ndarray:
    """A measured width along a way as a few constant ones (least squares, each change at a price)."""
    n = len(v)
    W, S, Q = (np.r_[0, np.cumsum(a)] for a in (w, w * v, w * v * v))
    g = step / fit.CORR / sigma ** 2
    best, prev = np.full(n + 1, np.inf), np.zeros(n + 1, int)
    best[0] = 0
    for j in range(1, n + 1):
        i = np.arange(0, max(j - least, 0) + 1) if j < n else np.arange(0, max(n - least, 0) + 1)
        a = np.maximum(W[j] - W[i], 1e-9)
        e = Q[j] - Q[i] - (S[j] - S[i]) ** 2 / a
        t = best[i] + e * g + price
        k = int(t.argmin())
        best[j], prev[j] = t[k], i[k]
    out, j = np.zeros(n), n
    while j > 0:
        i = prev[j]
        out[i:j] = (S[j] - S[i]) / max(W[j] - W[i], 1e-9)
        j = i
    return out


def fit_ways(paths: list[dict], sure: np.ndarray, grid, log=print) -> list[dict]:
    """Fits every measured way: adds p["fit"] = {"pts", "width", "t"} per station (as in `measured`), the middle of the built
    way and its width there, and returns the chains as {"line", "width", "kind", "ways"}."""
    ways = [p for p in paths if p.get("measured") is not None and len(p["measured"]["pts"]) >= 2]
    out = []
    for c in chains(ways):
        P, W, K, own = [], [], [], []
        for k, (i, rev) in enumerate(c):
            m = ways[i]["measured"]
            q = m["pts"] + m["n"] * m["centre"][:, None]
            s = np.arange(len(q))
            s = s[::-1] if rev else s
            ok = ~m["open"] & ~m["absent"]
            ci = [(q[:, 1] - grid.z0) / grid.cell, (q[:, 0] - grid.x0) / grid.cell]
            w = (0.15 + 0.85 * ndimage.map_coordinates(sure, ci, order=1, mode="nearest")) * np.where(ok, 1.0, 0.2)
            P.append(q[s]); W.append(w[s]); K.append(m["width"][s]); own.append(np.c_[np.full(len(s), i), s])
        P, W, K, own = np.vstack(P), np.concatenate(W), np.concatenate(K), np.vstack(own)
        # the two ends of neighbouring ways are one place
        d = np.hypot(*np.diff(P, axis=0).T)
        s = np.r_[0, np.cumsum(np.maximum(d, 1e-3))]
        n = max(2, int(round(s[-1])))
        t = np.linspace(0, s[-1], n + 1)
        E = np.c_[np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])]
        step = s[-1] / n
        line = fit.outline(E, closed=False, step=step, w=np.interp(t, s, W), sigma=0.42) if n >= 4 and s[-1] > 4 else E[[0, -1]]
        ln = LineString(line)
        kind = group(ways[c[0][0]])
        wid = np.round(steady(K, W), 1) if kind != "steps" else K
        at = shapely.line_locate_point(ln, shapely.points(P))
        at = np.maximum.accumulate(at)
        for i, _ in c:
            m = ways[i]["measured"]
            ways[i]["fit"] = {"pts": np.zeros_like(m["pts"]), "t": np.zeros_like(m["pts"]), "width": np.zeros(len(m["pts"])), "s": np.zeros(len(m["pts"])), "chain": len(out)}
        on = lambda q: shapely.get_coordinates(shapely.line_interpolate_point(ln, np.clip(q, 0, ln.length)))  # noqa: E731
        q, tt = on(at), on(at + 0.6) - on(at - 0.6)
        tt /= np.maximum(np.hypot(*tt.T), 1e-9)[:, None]
        for k, (i, s_) in enumerate(own):
            f = ways[i]["fit"]
            f["pts"][s_], f["width"][s_], f["s"][s_], f["t"][s_] = q[k], wid[k], at[k], tt[k]
        for i, rev in c:  # from here on the way is measured where it was built
            m, f = ways[i]["measured"], ways[i]["fit"]
            t = -f["t"] if rev else f["t"]
            m.update({"from": m["pts"], "pts": f["pts"], "t": t, "n": np.c_[-t[:, 1], t[:, 0]], "centre": np.zeros(len(t)), "width": f["width"],
                      "w": float(np.median(f["width"]))})
        out.append({"line": ln, "kind": kind, "ways": [i for i, _ in c]})
    log(f"  {len(ways)} ways fitted as {len(out)}")
    return out


def strip(ln: LineString, s0: float, s1: float, width: float, grow: float = 0.0, over: float = 0.0) -> Polygon | None:
    """The piece s0 .. s1 of a way."""
    a, b = sorted((s0, s1))
    q = shapely.ops.substring(ln, max(a - over, 0), min(b + over, ln.length))
    if q.geom_type != "LineString" or q.length < 0.05:
        return None
    return solid(q.buffer(width / 2 + grow, cap_style="flat", join_style="mitre", mitre_limit=2))


# ------------------------------------------------------------------------------------------------
# Open areas and the outline of everything


def tiled(fn, layers: list[list], bounds, size: float = 110.0, margin: float = 8.0) -> list[Polygon]:
    """fn(the polygons of each layer near a tile, the tile with its margin) for every tile, cut to the tiles and joined again:
    the same as on the whole map, many times faster."""
    trees = [shapely.STRtree(g) if len(g) else None for g in layers]
    x0, z0, x1, z1 = bounds
    out = []
    for ix in range(int(math.ceil((x1 - x0) / size))):
        for iz in range(int(math.ceil((z1 - z0) / size))):
            t = shapely.box(x0 + ix * size, z0 + iz * size, x0 + (ix + 1) * size, z0 + (iz + 1) * size)
            w = t.buffer(margin, join_style="mitre")
            near = [[g[int(i)] for i in tr.query(w, predicate="intersects")] if tr is not None else [] for tr, g in zip(trees, layers)]
            if not any(near):
                continue
            r = fn(*[shapely.union_all(shapely.intersection(np.array(n, object), w)) if n else Polygon() for n in near], w)
            out += polys((r if r.is_valid else shapely.make_valid(r)).intersection(t))
    return polys(shapely.union_all(out).buffer(0))


def areas(traced: list[Polygon], strips: list[Polygon], bounds, seen: np.ndarray, grid, share) -> list[Polygon]:
    """The traced paving that is more than the ways: what is left beside them once slivers are gone. Narrow swellings of a way
    that nobody saw (tree crowns over the photo) are left out. share(polygon, mask): mean of a mask inside a polygon."""
    def rest(t, s, _):
        s = shapely.make_valid(s.buffer(0.35, join_style="mitre"))  # (mitred outlines can come out nested)
        r = t.difference(s).buffer(-1.15, join_style="mitre").buffer(1.2, join_style="mitre")
        return r

    out = []
    for q in tiled(rest, [[solid(p) for p in traced], strips], bounds, margin=12.0):
        if q.area < 7:
            continue
        deep = not q.buffer(-2.0).is_empty
        sight = share(q, seen > 0.5)
        if (not deep and (q.area < 16 or sight < 0.55)) or (q.area < 60 and sight < 0.3):
            continue
        out.append(q)
    return out


def together(strips: list[Polygon], rest: list[Polygon], walls: list[Polygon], bounds) -> list[Polygon]:
    """Ways and areas as one, running on under the walls they touch, with cracks and slits closed."""
    def join(s, r, w, _):
        u = s.union(r)
        u = u.union(w.intersection(u.buffer(0.9)))
        return u.buffer(0.5, join_style="mitre").buffer(-0.5, join_style="mitre")

    return polys(shapely.union_all(tiled(join, [strips, rest, walls], bounds)).simplify(0.05))


class Guides:
    """Directions of the walls and ways near a place, as unit vectors."""

    def __init__(self, walls: list[Polygon], lines: list[LineString]):
        seg, kind = [], []
        for g, k in [(p.exterior.simplify(0.25), 0) for p in walls] + [(ln, 1) for ln in lines]:
            xy = np.asarray(g.coords)[:, :2]
            a, b = xy[:-1], xy[1:]
            ok = np.hypot(*(b - a).T) > (3.0 if k == 0 else 6.0)
            seg.append(np.hstack([a, b])[ok]); kind.append(np.full(ok.sum(), k))
        self.seg = np.vstack(seg) if seg else np.zeros((0, 4))
        self.tree = shapely.STRtree(shapely.linestrings(self.seg.reshape(-1, 2, 2))) if len(self.seg) else None
        d = self.seg[:, 2:] - self.seg[:, :2]
        self.d = d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]

    def __call__(self, c: np.ndarray, d: np.ndarray) -> np.ndarray:
        if self.tree is None:
            return np.zeros((0, 2))
        i = self.tree.query(shapely.Point(c).buffer(14.0))
        u = self.d[i]
        return np.vstack([u, np.c_[-u[:, 1], u[:, 0]]]) if len(i) else np.zeros((0, 2))


def small(r: Polygon) -> Polygon | None:
    """A small bed or pad as the circle or the rectangle it nearly is."""
    c = r.minimum_rotated_rectangle
    o = r.centroid.buffer(math.sqrt(r.area / math.pi), quad_segs=10)
    best = None
    for q, least in ((c, 0.8), (o, 0.86)):
        if q.geom_type != "Polygon":
            continue
        if q is c:  # as big as the bed, not as its furthest points
            q = shapely.affinity.scale(q, *(2 * [math.sqrt(min(1.0, (r.area / c.area) ** 0.7))]))
        iou = r.intersection(q).area / max(r.union(q).area, 1e-9)
        if iou > least and (best is None or iou > best[0]):
            best = iou, q
    return best and best[1]


def outline_of(U: list[Polygon], guides, near_wall, sure=None, sigma: float = fit.SIGMA) -> list[Polygon]:
    """The outline of the paving U redrawn ring by ring. near_wall(point): the planting's corner there stays sharp.
    sure(points): how well the edge was seen there (1 in plain view)."""
    out = []
    for p in U:
        rings = []
        for k, r in enumerate([p.exterior, *p.interiors]):
            xy = np.asarray(r.coords)[:-1, :2]
            area = Polygon(r).area
            if k and area < 1.2:
                continue
            plain = small(Polygon(r).buffer(0)) if k and area < 60 and Polygon(r).buffer(0).geom_type == "Polygon" else None
            if plain is not None:
                rings.append(plain)
                continue
            q = fit.outline(xy, dirs=guides, w=sure, sigma=sigma) if len(xy) >= 4 else xy
            if len(q) < 3:
                continue
            # corners of planting between two ways: the paving goes round them in an arc
            side = (1 if fit._area(q) > 0 else -1) * (-1 if k else 1)
            Q = q

            def radius(i, t, la, lb):
                if t * side > 0 or min(la, lb) < 1.5:  # a corner of the paving itself, or a short jog
                    return 0.0
                return 0.25 if near_wall(Q[i]) else 1.4

            g = solid(Polygon(fit.fillet(q, radius)))
            if g.is_empty or not 0.6 < g.area / max(area, 1e-6) < 1.7:
                g = solid(Polygon(r).simplify(0.3))
            rings.append(g)
        if rings:
            s = rings[0].difference(shapely.union_all(rings[1:])) if len(rings) > 1 else rings[0]
            out += [q for q in polys(s) if q.area > 1.5]
    return out


# ------------------------------------------------------------------------------------------------
# What it is made of


def pieces_of(p: dict, line: LineString) -> list[dict]:
    """A fitted way in pieces of one material and width that are about straight (joints run square across the way): "q" the strip,
    "wide" the same with a margin, "cls", "dir"."""
    from . import surfaces as S

    f, m, mat = p["fit"], p["measured"], p["mat"]
    ok = ~m["open"] & (~m["absent"] | p["trail"])
    out = []
    for a, b in S.runs(ok, 3, 3):
        i = a
        while i < b:
            j = i + 1
            while j < b and mat[j] == mat[i] and f["width"][j] == f["width"][i] and math.degrees(math.acos(np.clip(f["t"][j] @ f["t"][i], -1, 1))) < 9:
                j += 1
            q = strip(line, f["s"][i], f["s"][j], f["width"][i], over=0.15)
            if q is not None:
                d = f["pts"][j] - f["pts"][i]
                out.append({"q": q, "wide": strip(line, f["s"][i], f["s"][j], f["width"][i], grow=1.2, over=0.15), "w": float(f["width"][i]),
                            "cls": "steps" if p["kind"] == "steps" else mat[i], "dir": float(np.degrees(np.arctan2(d[1], d[0])) % 180)})
            i = j
    return out


def patches(R: list[Polygon], hard: np.ndarray, F: np.ndarray, may: np.ndarray, grid, guides) -> list[tuple[str, Polygon]]:
    """What the open areas are made of: each one thing, unless a good part of it is clearly something else; the cut between them
    runs straight."""
    from . import surfaces as S
    from .groundmap import _raster_mask

    names = ("asphalt", "concrete", "brick")
    is_ = [hard == k for k in range(3)]
    share = np.array([[S._raster_share(q, m, grid) for m in is_] for q in R])
    out, mixed = [], []
    for q, s in zip(R, share):
        k = int(s.argmax())
        if k == 2 and S._raster_share(q, may, grid) < 0.6:
            k = int(s[:2].argmax()) if s[:2].any() else 1
        out.append((names[k], q))
        mixed.append(s[k] < 0.85)
    M = [q for q, m in zip(R, mixed) if m]
    base = [n for (n, _), m in zip(out, mixed) if m]
    if not M:
        return out
    tree = shapely.STRtree(M)
    g = ndimage.gaussian_filter
    # only these areas count, not the streets and floors next to them, and every block by itself: what surrounds one is not in it
    on = _raster_mask(M, grid) & (F > -1.5)
    near_on = g(on.astype(np.float32), 2.0)
    for k, name in enumerate(names):
        f = np.where(near_on > 0.04, g((is_[k] & on).astype(np.float32), 2.0) / np.maximum(near_on, 0.04) - 0.5, -0.5)
        for q in S.outlines(f, grid, tol=0.4, min_area=40):
            near = tree.query(q, predicate="intersects")
            if not len(near):
                continue
            if k == 2 and (q.buffer(-1.6).area < 12 or S._raster_share(q, may, grid) < 0.6):
                continue  # a thin pink patch is bark or soil beside a path
            rings = [fit.outline(np.asarray(r.coords)[:-1], dirs=guides, sigma=0.8, line=12, arc=22)
                     for r in (q.exterior, *(r for r in q.interiors if Polygon(r).area > 25))]
            if len(rings[0]) < 3:
                continue
            e = solid(Polygon(rings[0])).difference(shapely.union_all([solid(Polygon(r)) for r in rings[1:] if len(r) > 2]))
            for i in near:
                if base[int(i)] != name:
                    x = e.intersection(M[int(i)]).buffer(-0.6, join_style="mitre").buffer(0.6, join_style="mitre")
                    out += [(name, y) for y in polys(x) if y.area >= 25]
    return out


def lay(out, paths, walls, bed, lots, F, c, seen, hard, may, bm, grid, log=print) -> dict:
    """Adds all paving to the layers `out`, with its outlines as out.paving. walls: footprints; bed: the streets between their
    kerbs; lots: car parks; may: where there can be brick. Returns {"paved": everything paved, "stats"}."""
    from . import surfaces as S

    g = ndimage.gaussian_filter
    bounds = (grid.x0, grid.z0, grid.x0 + grid.nx * grid.cell, grid.z0 + grid.nz * grid.cell)
    found = fit_ways(paths, c, grid, log)
    parts = [(p, e) for p in paths if p.get("fit") is not None for e in pieces_of(p, found[p["fit"]["chain"]]["line"])]
    for p, e in parts:
        tag = S.TAG.get(p["tags"].get("surface"))
        if e["cls"] == "brick" and tag != "brick" and S._raster_share(e["q"], may, grid) < 0.6:
            e["cls"] = "asphalt" if p["kind"] == "service" else "concrete"
    trails = [e for p, e in parts if p["trail"] and e["cls"] != "lawn"]
    strips = sorted((e for p, e in parts if not p["trail"]), key=lambda e: e["w"])
    log(f"  {len(strips)} strips along mapped ways")

    bed = [q for b in bed for q in polys(b)]
    traced = S.outlines(g(np.clip(F, -3, 3), 1.6), grid, tol=0.4, min_area=4)
    solid_ = [e["q"] for e in strips] + bed
    R = areas(traced, solid_, bounds, seen, grid, lambda q, m: S._raster_share(q, m, grid))
    U = together(solid_, R, walls, bounds)
    log(f"  {len(R)} paved areas beside them, {sum(len(q.interiors) + 1 for q in U)} outlines")
    guides = Guides(walls, [f["line"] for f in found] + [b.exterior for b in bed])
    wt = shapely.STRtree(walls) if walls else None
    sm = g(seen.astype(np.float32), 2.0)

    def sure(q):
        ci = [(q[:, 1] - grid.z0) / grid.cell, (q[:, 0] - grid.x0) / grid.cell]
        return 0.1 + 0.9 * np.clip(ndimage.map_coordinates(sm, ci, order=1, mode="nearest") * 1.4 - 0.3, 0, 1)

    O = outline_of(U, guides, lambda q: wt is not None and len(wt.query(shapely.Point(q).buffer(2.5), predicate="intersects")) > 0, sure)
    log("  outlines drawn")

    for e in sorted(trails, key=lambda e: e["w"]):
        out.add(e["cls"], [e["q"]], e["dir"])
    first = len(out.items)
    for e in strips:  # up to the outline, wherever that runs a little outside
        if e["wide"] is not None:
            out.add(e["cls"], [e["wide"]], e["dir"])
    for name, q in patches(R, hard, F, may, grid, guides):
        out.add(name, [q.buffer(0.7, join_style="mitre")])
    # a car park is one surface, whatever the cars on it look like
    for q in lots:
        a, b = grid.index(q.bounds[0], q.bounds[1]), grid.index(q.bounds[2], q.bounds[3])
        sl = (slice(max(a[1], 0), min(b[1] + 1, grid.nz)), slice(max(a[0], 0), min(b[0] + 1, grid.nx)))
        if sl[0].stop - sl[0].start < 2 or sl[1].stop - sl[1].start < 2:
            continue
        inside = S._raster_mask_of(q, grid, sl) & (F[sl] > 0) & ~bm[sl]
        if inside.sum() < 40:
            continue
        mix = np.bincount(hard[sl][inside], minlength=3)
        out.add("concrete" if mix[1] > 0.75 * mix.sum() else "road", [q.buffer(0)], S.main_direction(q, S.CAMPUS_GRID))
    # narrow ways first, so that the wider one runs through where two meet
    for e in strips:
        out.add(e["cls"], [e["q"]], e["dir"])
    out.add("road", bed)
    out.paving = (first, len(out.items), O)
    out.drives = shapely.union_all([e["q"] for p, e in parts if p["kind"] == "service" and p["tags"].get("service") != "parking_aisle" and e["w"] > 4.2 and e["cls"] in ("road", "asphalt")])
    return {"paved": shapely.union_all(O), "stats": {"ways": len(found), "strips": len(strips), "areas": len(R), "outlines": len(O)}}
