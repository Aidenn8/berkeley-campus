"""Lamp posts: where they stand and what they look like.

The survey of 2021 sees a lamp post that stands clear: one or two half-metre cells four to ten metres above the ground
with nothing round them. On campus the heights of such posts bunch at 4.5 to 5.2 m, which is the cast-iron lantern;
along the city's streets at 9.4 m, the steel mast whose arm reaches over the road (photos: Bancroft Way at Telegraph
and at the Law Building, Durant Avenue, Oxford Street). So posts are placed where the lidar has them, and the map's own
lamps are kept; the raw points also show lanterns between and under trees (bake/posts.py). Only where no post was found for a
good stretch and crowns or a roof hide the ground, lamps are made up at the usual spacing, beside the paving as the
ground map draws it. `furniture.json` lists, with sources, the places where photos say otherwise.
"""
import json
import math

import numpy as np
import shapely
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

from . import config
from . import posts as raw
from .grids import Grid

PATH = config.PIPELINE / "furniture.json"
LANTERN = (4.3, 5.45)
MAST = (8.6, 10.7)
WALK_GAP, STREET_GAP = 27.0, 40.0
AVENUE = "University Avenue"  # low lamps with globes between the tall masts (Commons: University Avenue at night, January 2013)


def heights(dsm, dtm, grid: Grid, polys) -> tuple[np.ndarray, Grid]:
    """Half-metre heights above the ground, 0 over buildings and where the survey saw nothing."""
    k = dsm.shape[0] // grid.nz
    fine = Grid(grid.x0 - grid.cell / 2 + grid.cell / k / 2, grid.z0 - grid.cell / 2 + grid.cell / k / 2, grid.cell / k, dsm.shape[1], dsm.shape[0])
    h = np.nan_to_num(dsm - np.repeat(np.repeat(dtm, k, 0), k, 1), nan=0.0)
    im = Image.new("1", (fine.nx, fine.nz))
    d = ImageDraw.Draw(im)
    for p in polys:
        for q in getattr(p.buffer(0.6), "geoms", [p.buffer(0.6)]):
            d.polygon([((x - fine.x0) / fine.cell, (z - fine.z0) / fine.cell) for x, z in q.exterior.coords], fill=1)
    h[np.asarray(im)] = 0.0
    return h, fine


def _share(mask, r0, r1, cell):
    """Share of the cells between r0 and r1 metres away that are set; with r0 < 0 their count."""
    n = int(math.ceil(r1 / cell))
    y, x = np.mgrid[-n:n + 1, -n:n + 1] * cell
    d = np.hypot(x, y)
    k = ((d >= r0) & (d <= r1)).astype(np.float32)
    return ndimage.convolve(mask.astype(np.float32), k, mode="constant") / (k.sum() if r0 >= 0 else 1.0)


def posts(h, fine: Grid) -> tuple[np.ndarray, np.ndarray]:
    """(lanterns, masts) as (n, 2) world positions."""
    top = h >= ndimage.maximum_filter(h, 5)
    lantern = top & (h >= LANTERN[0]) & (h <= LANTERN[1]) & (_share(h > 1.5, 1.2, 2.3, fine.cell) <= 0.12) \
        & (_share(h > 2.2, -1, 1.01, fine.cell) <= 8)
    mast = h >= ndimage.maximum_filter(h, 9)
    mast &= (h >= MAST[0]) & (h <= MAST[1]) & (_share(h > 5, 2.8, 3.8, fine.cell) <= 0.06) & (_share(h > 5, -1, 2.7, fine.cell) <= 18)
    out = []
    for m in (lantern, mast):
        j, i = np.nonzero(m)
        p = np.c_[fine.x0 + i * fine.cell, fine.z0 + j * fine.cell]
        keep = []
        for q in p:  # two cells of one post
            if all((q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2 > 4 for a in keep[-8:]):
                keep.append(q)
        out.append(np.array(keep).reshape(-1, 2))
    return out[0], out[1]


def curated(path=PATH) -> dict:
    """furniture.json, checked: every entry names a listed source."""
    d = json.loads(path.read_text())
    for e in d["lamps"]["none"] + d["lamps"]["add"] + d["hedges"]["none"]:
        for s in e["src"].split():
            if s not in d["sources"]:
                raise ValueError(f"furniture.json: unknown source {s}")
    return d


def _made(walks, streets):
    """Made-up lamps every 27 m along the walks and 36 m along the streets, on alternate sides: (x, z, path, gap)."""
    for lines, spacing, shortest, out, gap in ((walks, 27.0, 30.0, 0.6, WALK_GAP), (streets, 36.0, 40.0, 0.8, STREET_GAP)):
        for p in lines:
            ln = p["line"]
            if ln.length < shortest:
                continue
            n = int(ln.length // spacing)
            for k in range(n + 1):
                s = (k + 0.5) * ln.length / (n + 1)
                a, b, q = ln.interpolate(max(0.0, s - 0.5)), ln.interpolate(min(ln.length, s + 0.5)), ln.interpolate(s)
                tx, tz = b.x - a.x, b.y - a.y
                off = (p["width"] / 2 + out) * (1 if k % 2 == 0 else -1) / (math.hypot(tx, tz) or 1.0)
                yield q.x - tz * off, q.y + tx * off, gap


def place(osm_lamps, plist, campus, clip, dsm, dtm, grid: Grid, polys, closed=None, hand=None, seen=None, made=None) -> tuple[list, dict]:
    """Every lamp as (x, z), or (x, z, yaw) for a street mast with its arm towards `yaw` (0 = north, like every yaw here).

    osm_lamps: the map's, as points. plist: features.path_lines. closed: ground behind building fences. seen: posts in the raw
    points (posts.json). made: a list that gets the lamps that are only guessed."""
    hand = (curated() if hand is None else hand)["lamps"]
    h, fine = heights(dsm, dtm, grid, polys)
    lanterns, masts = posts(h, fine)
    seen = raw.load() if seen is None else seen
    if len(seen):  # the points place a post better than the half-metre cells
        far = np.array([np.hypot(*(seen - q).T).min() > 1.6 for q in lanterns], bool) if len(lanterns) else np.zeros(0, bool)
        lanterns = np.vstack([seen, lanterns[far]])
    uc = campus if campus is not None else Polygon()
    shapely.prepare(uc)
    blds = shapely.STRtree(polys) if polys else None
    none = [Polygon(e["poly"]) if "poly" in e else Point(e["at"]).buffer(e["r"], 4) for e in hand["none"]]
    if closed is not None and not closed.is_empty:
        none.append(closed)
    none = unary_union(none) if none else Polygon()
    shapely.prepare(none)
    over = ndimage.maximum_filter(h, int(2 * 1.5 / fine.cell) + 1)  # crowns within 1.5 m

    def hidden(x, z) -> bool:
        i, j = fine.index(x, z)
        return not (0 <= i < fine.nx and 0 <= j < fine.nz) or over[j, i] > 3.5

    def walk(p):
        return p["kind"] in ("footway", "cycleway") and p["tags"].get("footway") not in (
            "crossing", "sidewalk", "access_aisle", "traffic_island", "link") and (uc.intersects(p["line"]) or p["hw"] == "pedestrian")
    paths = [p for p in plist if p["line"].length > 0]
    tree = shapely.STRtree([p["line"] for p in paths])
    roads = [p for p in paths if p["kind"] in ("road", "major")]
    rtree = shapely.STRtree([p["line"] for p in roads]) if roads else None

    def kerb(x, z):
        """(nearest street, distance from its kerb, the unit vector to its centre line)."""
        if rtree is None:
            return None, math.inf, (0.0, 0.0)
        q = Point(x, z)
        p = roads[int(rtree.nearest(q))]
        c = p["line"].interpolate(p["line"].project(q))
        d = c.distance(q) or 1e-9
        return p, d - p["width"] / 2, ((c.x - x) / d, (c.y - z) / d)

    out, grid_of = [], {}

    def near(x, z, r) -> bool:
        n, a, b = int(math.ceil(r / 10)), int(x // 10), int(z // 10)
        return any(math.hypot(x - u, z - v) < r for i in range(a - n, a + n + 1) for j in range(b - n, b + n + 1) for u, v in grid_of.get((i, j), ()))

    def add(x, z, mast, push=False) -> bool:
        q = Point(x, z)
        yaw = None
        if mast:
            _, d, (dx, dz) = kerb(x, z)
            if push and d < 0.4:  # the post stands beside the street as the game draws it
                x, z = x - dx * (0.4 - d), z - dz * (0.4 - d)
                q = Point(x, z)
            yaw = round(math.atan2(-dx, -dz), 2)
        if not clip.contains(q) or none.intersects(q) or (blds is not None and len(blds.query(q.buffer(0.25), predicate="intersects"))):
            return False
        out.append((round(x, 2), round(z, 2)) + (() if yaw is None else (yaw,)))
        grid_of.setdefault((int(x // 10), int(z // 10)), []).append((x, z))
        return True

    def city(x, z) -> bool:
        return not uc.intersects(Point(x, z))

    def wild(x, z) -> bool:
        """Up in the hills, away from any building: fire trails and roads without lamps."""
        i, j = grid.index(x, z)
        high = dtm[min(max(int(j), 0), grid.nz - 1), min(max(int(i), 0), grid.nx - 1)] > 140
        return bool(high) and (blds is None or not len(blds.query(Point(x, z).buffer(45), predicate="intersects")))

    stats = {"osmLamps": 0, "lidarLanterns": 0, "lidarMasts": 0, "byHand": 0, "generatedLamps": 0, "avenueLamps": 0}
    for e in hand["add"]:
        stats["byHand"] += add(*e["at"], bool(e.get("mast")))
    for p in osm_lamps:
        x, z, mast = p.x, p.y, city(p.x, p.y) and kerb(p.x, p.y)[1] < 4
        for posts_, is_mast in ((lanterns, False), (masts, True)):
            if len(posts_):
                d = np.hypot(posts_[:, 0] - x, posts_[:, 1] - z)
                if d.min() < 2.2:
                    x, z, mast = *map(float, posts_[d.argmin()]), is_mast
                    break
        stats["osmLamps"] += add(x, z, mast)
    for x, z in masts:
        p, d, _ = kerb(x, z)
        if -3 < d < 4 and not near(x, z, 10):
            stats["lidarMasts"] += add(x, z, True, True)
    for x, z in lanterns:
        p, d, _ = kerb(x, z)
        if p is not None and p.get("name") == AVENUE and 0.2 < d < 3.5 and not near(x, z, 8):
            stats["avenueLamps"] += add(x, z, False)  # low lamps with a globe among the tall masts
        if not uc.intersects(Point(x, z)) or near(x, z, 3.5) or (np.hypot(lanterns[:, 0] - x, lanterns[:, 1] - z) < 7).sum() > 3:
            continue
        if any(paths[i]["line"].distance(Point(x, z)) < paths[i]["width"] / 2 + 6 for i in tree.query(Point(x, z).buffer(14))):
            stats["lidarLanterns"] += add(x, z, False)
    for x, z, gap in _made([p for p in paths if walk(p)], roads):
        street = gap == STREET_GAP
        mast = street and city(x, z)
        # where the survey sees the ground, it would have seen a lamp; the city's often hang on the poles of its wires
        if near(x, z, (0.65 if street else 1.0) * gap) or (not mast and not hidden(x, z)):
            continue
        if wild(x, z):
            continue
        if any(paths[i]["line"].distance(Point(x, z)) < paths[i]["width"] / 2 + 0.2 for i in tree.query(Point(x, z).buffer(9))):
            continue
        if add(x, z, mast):
            stats["generatedLamps"] += 1
            if made is not None:
                made.append(out[-1])
    return out, stats


def beside_paving(lamps: list, made: list, labels, origin, cell: float, paved, reach: float = 4.0) -> tuple[list, int]:
    """Guessed lamps (`made`) that stand on paving as it was drawn (labels, first centre at origin) go half a metre off it, or away
    when there is no planting within `reach`. Street masts stay. Returns (lamps, how many went)."""
    made, n = set(made), int(math.ceil(reach / cell)) + 1
    y, x = np.mgrid[-n:n + 1, -n:n + 1]
    out, gone = [], 0
    for q in lamps:
        if q not in made or len(q) > 2:
            out.append(q)
            continue
        i, j = int(round((q[0] - origin[0]) / cell)), int(round((q[1] - origin[1]) / cell))
        if not (n <= i < labels.shape[1] - n and n <= j < labels.shape[0] - n):
            out.append(q)
            continue
        hard = np.isin(labels[j - n:j + n + 1, i - n:i + n + 1], paved)
        clear = ~ndimage.binary_dilation(hard, iterations=1)  # half a metre from the edge
        d = np.where(clear, np.hypot(x, y) * cell, np.inf)
        k = np.unravel_index(int(d.argmin()), d.shape)
        if d[k] > reach:
            gone += 1
        else:
            out.append(q if d[k] == 0 else (round(origin[0] + (i + int(x[k])) * cell, 2), round(origin[1] + (j + int(y[k])) * cell, 2)))
    return out, gone
