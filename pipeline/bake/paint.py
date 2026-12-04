"""Painted lines on the ground: parking stalls along the mapped aisles, tennis and basketball courts, pitches, track lanes.

Every line is (ax, az, bx, bz, width) in world metres; the client drapes them over the terrain."""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon

from .surfaces import box_at, rect_of

WHITE, YELLOW = 0xE8E6DF, 0xE2B43A
STALL_W, STALL_D, AISLE = 2.6, 5.0, 6.4  # US stall 8 ft 6 in x 16-18 ft, two-way aisle 21-24 ft


def _straight(line: LineString, most: float = 12.0) -> list[tuple[np.ndarray, np.ndarray]]:
    """(start, end) of the straight stretches of a line."""
    xy = np.asarray(line.simplify(0.3).coords)[:, :2]
    out, a = [], 0
    for i in range(1, len(xy)):
        if i + 1 < len(xy):
            u, v = xy[i] - xy[a], xy[i + 1] - xy[i]
            turn = abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v)))
            if turn < most:
                continue
        if np.hypot(*(xy[i] - xy[a])) > 2 * STALL_W:
            out.append((xy[a], xy[i]))
        a = i
    return out


def stalls(lots: list[Polygon], aisles: list[LineString], paved, blocked) -> tuple[list, list]:
    """Stall lines of the surface car parks: both sides of every aisle where a stall fits on the paving, backs on the edge
    of the lot where that is near. paved: what is asphalt; blocked: buildings. Returns (lines, stalls as the
    middle of a car and its yaw: 0 = north, nose in)."""
    lines, bays = [], []
    parts = [q for q in getattr(paved, "geoms", [paved]) if isinstance(q, Polygon)]
    pieces = shapely.STRtree(parts)
    walls = [q for q in getattr(blocked, "geoms", [blocked]) if isinstance(q, Polygon)]
    wall_tree = shapely.STRtree(walls)
    tree = shapely.STRtree(aisles) if aisles else None
    for lot in lots:
        lot = lot.buffer(0)
        if lot.area < 150:
            continue
        ground = shapely.union_all([lot.intersection(parts[int(i)]) for i in pieces.query(lot, predicate="intersects")])
        ground = ground.difference(shapely.union_all([walls[int(i)] for i in wall_tree.query(lot, predicate="intersects")])).buffer(0.4)
        if ground.area < 120:
            continue
        shapely.prepare(ground)
        segs = []
        if tree is not None:
            for i in tree.query(lot, predicate="intersects"):
                g = aisles[int(i)].intersection(lot)
                for part in getattr(g, "geoms", [g]):
                    if isinstance(part, LineString) and part.length > 4:
                        segs += _straight(part)
        if not segs:
            c, u, v, hl, hw = rect_of(lot)
            if hw * 2 < STALL_D + 3.0:
                continue
            # one aisle down the middle of a double row, along one edge of a single row
            off = 0.0 if hw * 2 > AISLE + 2 * STALL_D - 1.5 else hw - AISLE / 2
            segs = [(c - u * hl + v * off, c + u * hl + v * off)]
        corridors = shapely.union_all([LineString(s).buffer(AISLE / 2 - 0.35, cap_style="flat") for s in segs])
        taken = []
        for a, b in sorted(segs, key=lambda s: -np.hypot(*(s[1] - s[0]))):
            L = float(np.hypot(*(b - a)))
            u = (b - a) / L
            for side in (1, -1):
                v = np.array([-u[1], u[0]]) * side
                # distance from the aisle to the edge of the lot on this side
                d = []
                for s in np.linspace(0.15, 0.85, 7) * L:
                    hit = LineString([a + u * s + v * 0.5, a + u * s + v * 16]).intersection(lot.exterior)
                    if not hit.is_empty:
                        d.append(hit.distance(shapely.Point(a + u * s)))
                edge = float(np.median(d)) if len(d) >= 4 else 99.0
                mouth = min(max(edge - STALL_D - 0.1, 2.6), 4.6) if 7.2 < edge < AISLE / 2 + 1.6 * STALL_D else AISLE / 2
                n = int(L // STALL_W)
                s0 = (L - n * STALL_W) / 2
                ok = []
                for k in range(n):
                    c = a + u * (s0 + (k + 0.5) * STALL_W) + v * (mouth + STALL_D / 2)
                    r = box_at(c, u, v, STALL_W / 2 - 0.05, STALL_D / 2 - 0.1)
                    ok.append(ground.contains(r) and not r.intersects(corridors) and not any(r.intersects(t) for t in taken))
                k = 0
                while k < n:
                    if not ok[k]:
                        k += 1
                        continue
                    j = k
                    while j < n and ok[j]:
                        j += 1
                    if j - k >= 2:
                        for i in range(k, j + 1):
                            p = a + u * (s0 + i * STALL_W) + v * mouth
                            q = p + v * STALL_D
                            lines.append((*p, *q, 0.1))
                        taken.append(box_at(a + u * (s0 + (k + j) / 2 * STALL_W) + v * (mouth + STALL_D / 2), u, v,
                                            (j - k) * STALL_W / 2, STALL_D / 2))
                        for i in range(k, j):
                            bays.append((*(a + u * (s0 + (i + 0.5) * STALL_W) + v * (mouth + STALL_D / 2 + 0.1)), math.atan2(-v[0], -v[1])))
                    k = j
    return lines, bays


def _rect(c, u, v, hl, hw, w):
    k = [c + u * hl * s + v * hw * t for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    return [(*k[i], *k[(i + 1) % 4], w) for i in range(4)]


def _arc(c, r, w, a0=0.0, a1=2 * math.pi, n=24):
    t = np.linspace(a0, a1, max(4, int(n * (a1 - a0) / (2 * math.pi))) + 1)
    p = np.c_[c[0] + r * np.cos(t), c[1] + r * np.sin(t)]
    return [(*p[i], *p[i + 1], w) for i in range(len(p) - 1)]


def court_lines(m: dict) -> list:
    c, u, v = m["c"], m["u"], m["v"]
    out = []
    seg = lambda a, b, w=0.06: out.append((*a, *b, w))
    if m["sport"] == "tennis":
        out += _rect(c, u, v, 11.885, 5.485, 0.06)
        for s in (1, -1):
            seg(c + v * 4.115 * s - u * 11.885, c + v * 4.115 * s + u * 11.885)
            seg(c + u * 6.4 * s - v * 4.115, c + u * 6.4 * s + v * 4.115)
        seg(c - u * 6.4, c + u * 6.4)
    elif m["sport"] == "basketball":
        hl, hw = min(m["hl"] - 0.5, 14.3), min(m["hw"] - 0.5, 7.6)
        out += _rect(c, u, v, hl, hw, 0.06)
        seg(c - v * hw, c + v * hw)
        out += _arc(c, 1.8, 0.06)
        for s in (1, -1):
            f = c + u * (hl - 5.8) * s
            for t in (1, -1):
                seg(c + u * hl * s + v * 1.83 * t, f + v * 1.83 * t)
            seg(f - v * 1.83, f + v * 1.83)
            out += _arc(f, 1.8, 0.06)
    elif m["sport"] in ("soccer", "field_hockey", "lacrosse", "rugby"):
        hl, hw = m["hl"] - 4.0, m["hw"] - 3.0
        if hl < 25 or hw < 15:
            return []
        out += _rect(c, u, v, hl, hw, 0.12)
        seg(c - v * hw, c + v * hw, 0.12)
        if m["sport"] == "rugby":
            for s in (1, -1):
                seg(c + u * s * (hl - 22) - v * hw, c + u * s * (hl - 22) + v * hw, 0.1)
                seg(c + u * s * 10 - v * hw, c + u * s * 10 + v * hw, 0.1)
            return out
        k = min(1.0, hw / 32.0)
        out += _arc(c, 9.15 * k, 0.12, n=36)
        for s in (1, -1):
            for d, w in ((16.5 * k, 20.15 * k), (5.5 * k, 9.15 * k)):
                g = c + u * hl * s
                f = c + u * (hl - d) * s
                seg(g - v * w, f - v * w, 0.12)
                seg(f - v * w, f + v * w, 0.12)
                seg(f + v * w, g + v * w, 0.12)
    return out


def track_lines(p: Polygon, lanes: int = 8) -> list:
    """Lane lines of a running track given as a ring."""
    if not p.interiors:
        return []
    inner = Polygon(max(p.interiors, key=lambda r: Polygon(r).area))
    out = []
    for k in range(lanes + 1):
        ring = inner.buffer(0.2 + 1.22 * k, quad_segs=12).exterior.simplify(0.05)
        if not p.buffer(0.5).contains(ring):
            break
        xy = np.asarray(ring.coords)
        out += [(*xy[i], *xy[i + 1], 0.05) for i in range(len(xy) - 1)]
    return out


def flat(lines) -> list[float]:
    return [round(float(v), 2) for ln in lines for v in ln]


def by_hand(places: list[dict]) -> tuple[dict[int, list], list, list[Polygon]]:
    """What surfaces.json paints: `paint` lines (colour, width, line; `pair`: a second line that far to the right, as crosswalks on
    campus have them) and `stalls` (a row from .. to, its lines running by `line` = [dx, dz] every `pitch` m; `nose` -1: backed in).
    Returns (lines by colour, stalls, the ground of those rows)."""
    out: dict[int, list] = {}
    bays, ground = [], []
    for group in places:
        for e in group.get("paint", []):
            xy = np.asarray(e["line"], float)
            for off in (0.0, e["pair"]) if "pair" in e else (0.0,):
                d = xy[-1] - xy[0]
                q = xy + np.array([-d[1], d[0]]) / np.hypot(*d) * off
                out.setdefault(int(e.get("color", f"{WHITE:06x}"), 16), []).extend((*a, *b, e.get("width", 0.3)) for a, b in zip(q[:-1], q[1:]))
        for e in group.get("stalls", []):
            a, b, v = (np.asarray(e[k], float) for k in ("from", "to", "line"))
            n = max(1, int(round(np.hypot(*(b - a)) / e.get("pitch", STALL_W))))
            u, h = (b - a) / n, v / np.hypot(*v) * e.get("nose", 1)
            out.setdefault(WHITE, []).extend((*(a + u * k), *(a + u * k + v), 0.1) for k in range(n + 1))
            bays += [(*(a + u * (k + 0.5) + v / 2), math.atan2(-h[0], -h[1])) for k in range(n)]
            ground.append(Polygon([a, b, b + v, a + v]).buffer(0.3))
    return out, bays, ground


def paint(marks: list[dict], lots, aisles, paved, blocked, skip=(), places=()) -> tuple[list[dict], dict, list[float]]:
    """Everything, grouped by colour, with counts for the report, and the stalls as x, z, yaw in turn. skip: polygons where a
    landmark draws its own lines. places: surfaces.json."""
    hand, own, rows = by_hand(places)
    if rows:  # a lot with rows drawn by hand has those and no others
        tree = shapely.STRtree(rows)
        lots = [q for q in lots if not len(tree.query(q, predicate="intersects"))]
    white, bays = stalls(lots, aisles, paved, blocked)
    bays += own
    courts = []
    for m in marks:
        ref = m.get("poly")
        pt = ref.representative_point() if ref is not None else shapely.Point(m["c"])
        if any(s.contains(pt) for s in skip):
            continue
        courts += track_lines(m["poly"]) if m["sport"] == "track" else court_lines(m)
    out = [{"color": WHITE, "lines": flat(white + courts + hand.pop(WHITE, []))}] + [{"color": c, "lines": flat(v)} for c, v in hand.items()]
    return out, {"stalls": len(bays), "stallLines": len(white), "courtLines": len(courts)}, flat(bays)
