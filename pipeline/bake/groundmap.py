"""Ground map: what every half metre is made of (surfaces.py), drawn as tiles the client can read.

Per tile a lossless image with the surface class, the distance to the next surface and the paving direction (near
views), and a small colour image in the palette's colours (far views, small devices), toned by how the photo differs
from a surface's usual look. Tile top row is the northern edge (z0). Colours: pipeline/palette.json.
"""
import json
import math

import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box

from . import config
from .osm import OSM, polygons_of


def load_palette() -> dict[str, tuple[int, int, int]]:
    raw = json.loads((config.PIPELINE / "palette.json").read_text())
    return {k: tuple(int(v.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)) for k, v in raw.items()}


HARD_SPORTS = {"tennis", "basketball", "volleyball", "four_square", "handball", "tetherball", "funnel_ball",
               "netball", "pickleball", "racquetball", "skateboard"}
HARD_SURF = {"asphalt", "concrete", "paved", "acrylic", "tartan", "rubber", "clay"}


def area_layers(osm: OSM) -> list[tuple[str, list]]:
    """Ordered (palette key, [polygons]) from OSM areas, bottom first."""
    def A(pred):
        out = []
        for ft in osm.areas(pred):
            out += polygons_of(ft.geom)
        return out

    def pitch_kind(t):
        sport = set((t.get("sport") or "").split(";"))
        if t.get("surface") in HARD_SURF or sport & HARD_SPORTS:
            return "court"
        return "field"

    pitches = [ft for ft in osm.areas(lambda t: t.get("leisure") == "pitch")]
    parking_ok = lambda t: t.get("parking") not in ("multi-storey", "underground", "rooftop")
    layers = [
        ("yard", A(lambda t: t.get("landuse") == "residential")),
        ("bare", A(lambda t: t.get("landuse") in ("construction", "brownfield", "greenfield") or t.get("natural") == "bare_rock")),
        ("dryGrass", A(lambda t: t.get("natural") in ("grassland", "heath") or t.get("landuse") == "meadow")),
        ("scrub", A(lambda t: t.get("natural") == "scrub")),
        ("woodland", A(lambda t: t.get("natural") == "wood" or t.get("landuse") == "forest")),
        ("lawn", A(lambda t: t.get("landuse") in ("grass", "village_green") or t.get("leisure") in ("park", "garden", "common", "dog_park")
                   or (t.get("surface") == "grass" and "building" not in t) or t.get("natural") == "wetland")),
        ("planting", A(lambda t: t.get("natural") == "shrubbery" or t.get("man_made") in ("planter", "bioswale") or t.get("landuse") == "flowerbed")),
        ("parking", A(lambda t: (t.get("amenity") in ("parking", "parking_space", "motorcycle_parking") and parking_ok(t))
                      or t.get("landuse") == "garages")),
        ("plaza", A(lambda t: (t.get("highway") == "pedestrian" and t.get("area") == "yes") or t.get("place") == "square"
                    or t.get("man_made") == "courtyard" or "area:highway" in t or t.get("amenity") == "marketplace"
                    or (t.get("leisure") == "outdoor_seating" and t.get("surface") != "grass")
                    or (t.get("surface") in ("paving_stones", "concrete", "paved", "brick", "bricks", "sett") and len(t) <= 3))),
        ("court", [p for ft in pitches if pitch_kind(ft.tags) == "court" for p in polygons_of(ft.geom)]),
        ("field", [p for ft in pitches if pitch_kind(ft.tags) == "field" for p in polygons_of(ft.geom)]),
        ("track", A(lambda t: t.get("leisure") == "track" and t.get("area") != "no")),
        ("sand", A(lambda t: t.get("leisure") == "playground" or t.get("sport") == "beachvolleyball" or t.get("surface") == "sand")),
    ]
    return layers


def _raster_mask(polys, grid, ss=1) -> np.ndarray:
    """Boolean mask of polygons on a Grid (cell centres)."""
    n_x, n_z = grid.nx * ss, grid.nz * ss
    img = Image.new("L", (n_x, n_z), 0)
    d = ImageDraw.Draw(img)
    sc = ss / grid.cell
    ox, oz = grid.x0 - grid.cell / 2, grid.z0 - grid.cell / 2
    for p in polys:
        d.polygon([((x - ox) * sc, (z - oz) * sc) for x, z in p.exterior.coords], fill=255)
        for h in p.interiors:
            d.polygon([((x - ox) * sc, (z - oz) * sc) for x, z in h.coords], fill=0)
    a = np.asarray(img) > 127
    return a


SS = 4  # painted this much finer than the texels
REACH = 0.945  # distances to the nearest surface edge are kept up to here (m), in 63 steps of 15 mm
MARGIN = 8  # texels painted round each tile
EDGE_SIGMA = 0.3  # m: bends and slivers about this size are evened out of the surfaces' edges


def edge_distance(cls: np.ndarray, px: int, cell: float) -> np.ndarray:
    """Distance (m, up to REACH) from each texel's centre to the nearest place where the class changes. cls is SS times
    finer than the texels."""
    h = cell / SS
    best = np.full((px, px), REACH, np.float32)
    r = int(math.ceil(REACH / h)) + 1
    P = np.pad(cls, r + SS, mode="edge")
    across = P[:, 1:] != P[:, :-1]  # edge between column i and i + 1: at i + 1, row centre j + 0.5
    down = P[1:, :] != P[:-1, :]
    o = r + SS + SS // 2  # texel centre, in padded subpixel edges
    n = px * SS
    for a, vert in ((across, True), (down, False)):
        for dj in range(-r, r):
            for di in range(-r, r):
                # crack (j, i) relative to the texel centre, in subpixels
                y, x = (dj + 0.5, di) if vert else (dj, di + 0.5)
                d = math.hypot(x, y) * h
                if d >= REACH:
                    continue
                j0, i0 = (o + dj, o + di - 1) if vert else (o + dj - 1, o + di)
                hit = a[j0:j0 + n:SS, i0:i0 + n:SS][:px, :px]
                np.minimum(best, np.where(hit, np.float32(d), REACH), out=best)
    return best


class Outlines:
    """The drawn outlines of the surfaces, to measure distances from instead of from the steps of the painted pixels."""

    def __init__(self, layers):
        rings = [r for _, ps, _ in layers.items for p in ps for r in (p.exterior, *p.interiors)]
        rings += [r for p in (layers.paving[2] if layers.paving else []) for r in (p.exterior, *p.interiors)]
        xy, i = shapely.get_coordinates(rings, return_index=True)
        same = i[1:] == i[:-1]
        self.a, self.b = xy[:-1][same], xy[1:][same]
        self.tree = shapely.STRtree(shapely.linestrings(np.stack([self.a, self.b], 1)))

    def refine(self, d: np.ndarray, x0: float, z0: float, cell: float, slack: float = 0.1) -> np.ndarray:
        """Distances of a tile's texels (first centre at x0, z0) to the nearest change of surface, as measured on the pixels, replaced by
        the distance to the outline that made the change there."""
        out = d.copy()
        j, i = np.nonzero(d < REACH - 0.02)
        for s in range(0, len(j), 60000):
            jj, ii = j[s:s + 60000], i[s:s + 60000]
            p = np.c_[x0 + ii * cell, z0 + jj * cell]
            e = d[jj, ii]
            k, q = self.tree.query(shapely.points(p), predicate="dwithin", distance=e + slack)
            if not len(k):
                continue
            a, v = self.a[q], self.b[q] - self.a[q]
            t = np.clip(((p[k] - a) * v).sum(1) / np.maximum((v * v).sum(1), 1e-12), 0, 1)
            r = np.hypot(*(p[k] - a - v * t[:, None]).T)
            off = np.abs(r - e[k])
            o = np.lexsort((off, k))
            k, r, off = k[o], r[o], off[o]
            first = np.r_[True, k[1:] != k[:-1]] & (off < slack)
            out[jj[k[first]], ii[k[first]]] = np.minimum(r[first], REACH)
        return out


class Pavement:
    """Where the ground is paved once every layer lies on it, as shapes: kerbs and path edges are put exactly where these end, not
    where the painted pixels happen to change. only: the same for these kinds of paving, where they meet the others (`beside`)."""

    def __init__(self, layers, only=None, beside=None):
        from .surfaces import CLASSES, PAVED

        paved = PAVED | {"none"}
        self.hard = np.array([k in (only or paved) for k in CLASSES])
        self.rest = np.array([k in (beside or paved) - only if only else k not in paved for k in CLASSES])
        first, last, outlines = layers.paving or (0, 0, [])
        steps = [(True, [] if only else list(outlines))]
        for cls, ps, _ in layers.items[first if only else last:]:
            if steps[-1][0] != self.hard[cls]:
                steps.append((self.hard[cls], []))
            steps[-1][1].extend(ps)
        self.steps = [h for h, _ in steps]
        self.polys = [q for _, ps in steps for q in ps]
        self.step = np.repeat(np.arange(len(steps)), [len(ps) for _, ps in steps])
        self.tree = shapely.STRtree(self.polys)

    def within(self, area):
        """The paving inside `area`."""
        i = np.sort(self.tree.query(area, predicate="intersects"))
        out = shapely.Polygon()
        for s in np.unique(self.step[i]):
            q = shapely.union_all(shapely.make_valid([self.polys[int(k)] for k in i[self.step[i] == s]])).intersection(area)
            out = out.union(q) if self.steps[s] else out.difference(q)
        return out

    def settle(self, cls, way, dist, raw, raw_way, x0: float, z0: float, cell: float, margin: int, ss: int) -> None:
        """Corrects a tile's texels (first centre at x0, z0) beside such an edge: on which side of it they lie, and how far from
        it. raw, raw_way: class and direction as painted, ss times finer and with `margin` texels round them."""
        n = cls.shape[0]
        area = shapely.box(x0 - 3, z0 - 3, x0 + n * cell + 3, z0 + n * cell + 3)
        shape = self.within(area)
        if shape.is_empty:
            return
        xy, ring = shapely.get_coordinates(shapely.get_parts(shapely.boundary(shapely.get_parts(shape))), return_index=True)
        same = ring[1:] == ring[:-1]
        a, v = xy[:-1][same], np.diff(xy, axis=0)[same]
        tree = shapely.STRtree(shapely.linestrings(np.stack([a, a + v], 1)))
        shapely.prepare(shape)
        j, i = np.nonzero(dist < REACH - 0.001)
        p = np.c_[x0 + i * cell, z0 + j * cell]
        k, q = tree.query_nearest(shapely.points(p), max_distance=REACH + 0.2, all_matches=False)
        j, i, p = j[k], i[k], p[k]
        t = np.clip(((p - a[q]) * v[q]).sum(1) / np.maximum((v[q] ** 2).sum(1), 1e-12), 0, 1)
        foot = a[q] + v[q] * t[:, None]
        r = np.hypot(*(p - foot).T)
        inside = shapely.contains_xy(shape, p)
        to = np.where(inside, 1, -1)[:, None] * (p - foot) / np.maximum(r, 1e-6)[:, None]
        flat = r < 0.02  # on the edge itself: square to it
        nv = np.c_[v[q][:, 1], -v[q][:, 0]] / np.maximum(np.hypot(*v[q].T), 1e-6)[:, None]
        to[flat] = nv[flat] * np.where(shapely.contains_xy(shape, foot + nv * 0.05), 1, -1)[flat][:, None]
        h = cell / ss
        o = np.array([x0, z0]) - (margin + 0.5) * cell

        def at(a_, w):
            c = np.clip(np.floor((w - o) / h).astype(int), 0, a_.shape[0] - 1)
            return a_[c[:, 1], c[:, 0]]

        on, off = foot + to * 0.25, foot - to * 0.25
        c_on, c_off = at(raw, on), at(raw, off)
        real = self.hard[c_on] & self.rest[c_off]
        now = cls[j, i]
        wrong = real & np.where(inside, self.rest[now], self.hard[now]) & (r < 0.45)
        cls[j[wrong], i[wrong]] = np.where(inside, c_on, c_off)[wrong]
        way[j[wrong], i[wrong]] = np.where(inside, at(raw_way, on), at(raw_way, off))[wrong]
        use = real & (dist[j, i] > r - 0.24)  # (the painted edge is up to two fine pixels off)
        dist[j[use], i[use]] = np.minimum(r[use], REACH)


def tint_map(rgbn, seen, labels, tall, grid, step: int = 4) -> np.ndarray:
    """(nz / step, nx / step, 3) uint8: how the photo differs from a surface's usual look there. R brightness (128 = as
    usual), G how parched the plants are (128 = as usual), B how much tree crown hangs over."""
    from scipy import ndimage

    from .surfaces import CLASSES, ID

    g = ndimage.gaussian_filter
    v = rgbn[..., :3].mean(-1)
    exg = 2 * rgbn[..., 1] - rgbn[..., 0] - rgbn[..., 2]
    shade = (v < 118) & (exg < 12)
    ok = (seen > 0.9) & ~shade
    med_v, med_g = np.ones(256, np.float32) * 150, np.ones(256, np.float32) * 20
    for k in range(len(CLASSES)):
        m = ok & (labels == k)
        if m.sum() > 400:
            med_v[k], med_g[k] = np.median(v[m]), np.median(exg[m])
    plant = np.isin(labels, [ID[k] for k in ("lawn", "field", "dry", "yard", "planting", "ivy", "scrub")])
    ratio = np.clip(v / med_v[labels], 0.6, 1.5)
    parched = np.where(plant, np.clip((med_g[labels] - exg) / 45, -1, 1), 0)
    w = g(ok.astype(np.float32), 3.0)
    def smooth(a, rest):
        s = g(np.where(ok, a - rest, 0).astype(np.float32), 3.0) / np.maximum(w, 0.05)
        return s * np.clip(w * 2.5, 0, 1)
    r = 128 * (1 + np.clip(smooth(ratio, 1.0), -0.3, 0.3))
    p = 128 + 110 * np.clip(smooth(parched, 0.0), -1, 1)
    t = 255 * g(tall.astype(np.float32), 2.0)
    a = np.stack([r, p, t], -1)
    nz, nx = grid.nz // step, grid.nx // step
    a = a[:nz * step, :nx * step].reshape(nz, step, nx, step, 3).mean((1, 3))
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def render(osm: OSM, paths, creek_list, pond_list, buildings, bounds, mpp: float, tile_px: int, outdir, log=print,
           preview: str | None = None, lidar: dict | None = None, changes=(), streets: dict | None = None):
    """Draws the ground over bounds = (minx, maxx, minz, maxz). Returns {"tiles": [{'file', 'surface', 'x0', 'z0', 'x1',
    'z1'}], "axes", "tint", "paint", "stats"}. Each tile is a colour image (far views, small devices) and a lossless
    surface image: red = class (surfaces.CLASSES), green = distance to the nearest other class (0..63 over REACH m),
    blue = number of the paving direction in `axes`. changes: building sites newer than the photo (bake/changes.py).
    streets: {"bed": roadways, "medians", "aisles"} of streetside.py."""
    from scipy import ndimage

    from . import levels
    from . import surfaces as S
    from .paint import paint
    from .ground_evidence import lidar_brightness, photo

    core = lidar["grid"]
    fine = core.sub(2)
    iz, ix = np.mgrid[0:fine.nz, 0:fine.nx].astype(np.float32)
    dtm = ndimage.map_coordinates(lidar["dtm"], [(iz - 0.5) / 2, (ix - 0.5) / 2], order=1, mode="nearest").astype(np.float32)
    del iz, ix
    chm = np.nan_to_num(lidar["dsm"] - dtm, nan=0).astype(np.float32)
    mean, n = lidar_brightness(osm.frame, fine, log=log)
    rgbn = photo(osm.frame, core)
    ev = {"rgbn": rgbn, "inten": mean, "count": n, "chm": chm, "dtm": dtm}
    nat, layers, info = S.build(osm, paths, buildings, fine, ev, lidar.get("campus"), log=log,
                                streets=streets and {"bed": streets["bed"], "aisles": [q for a in streets["aisles"] for q in S._polys(a["area"])],
                                                     "corners": [q for a in streets["aisles"] for q in a["corners"]]})
    clip = box(bounds[0], bounds[2], bounds[1], bounds[3])
    new = [q.buffer(3) for c in changes for q in ([p.poly for p in c.parts] + ([c.site.poly] if c.site is not None else []))]
    marks = S.specials(osm, layers, rgbn, fine, [p["poly"] for p in pond_list if p["kind"] == "pool"],
                       [p["poly"] for p in pond_list if p["kind"] == "pond"], creek_list, clip, shapely.union_all(new) if new else None)
    info["stats"]["culverts"] = S.culverts(layers, paths, creek_list, dtm, fine)
    for m in streets["medians"] if streets else ():
        if m["kind"]:
            layers.add(m["kind"], [m["poly"]])
    for a in streets["aisles"] if streets else ():
        layers.add("road", S._polys(a["area"]))
        layers.add("concrete", a["corners"])  # the pavement beside its way in and out
        layers.add("planting", a["island"])
    for c in changes:
        if c.site is not None:
            # raw concrete on a building site has no joints: "none" draws plain rough grey, "concrete" scored pavement
            cls = "none" if c.site.surface == "concrete" else c.site.surface
            # (the map draws sites to the middle of the street)
            layers.add(cls if cls in S.ID else "dirt", S._polys(c.site.poly.difference(shapely.union_all([q for q in streets["bed"] if q.intersects(c.site.poly)]))) if streets else S._polys(c.site.poly))
    by_hand = S.by_hand(layers)
    raised = levels.load()
    for poly, d in levels.treads(raised):
        layers.add("steps", [poly], d)
    newer = shapely.union_all(new) if new else shapely.Point()
    # some pitches lie on the roof of a garage that is level with the ground round it: they stay
    pitches = shapely.union_all([m["poly"] if "poly" in m else S.box_at(m["c"], m["u"], m["v"], m["hl"], m["hw"]) for m in marks])
    inside = shapely.union_all([b.poly.buffer(-0.6) for b in buildings]).difference(pitches.buffer(6.0))
    inside = inside.difference(shapely.union_all([d["poly"] for d in raised["decks"]]))
    inside = inside.difference(shapely.union_all([p for g in by_hand for p in g.get("under", [])]))
    layers.add("concrete", S._polys(inside))  # never seen; keeps the tiles small
    natural = S.natural_polygons(nat, fine)
    service = [p["line"] for p in paths if p["kind"] == "service"]
    lines, painted, bays = paint(marks, [q for q in info["park"] if not q.intersects(newer)], service, info["pavedAll"], shapely.union_all([b.poly for b in buildings]),
                           skip=[b.poly for b in buildings if b.poly.area > 400], places=by_hand)
    lines += S.bands(by_hand)
    log(f"  {painted}")
    ax = S.axes(layers)
    pick = lambda d: int(np.abs((ax - d + 90) % 180 - 90).argmin())
    log(f"  {len(layers.items)} painted layers")

    pal = load_palette()
    lut = np.zeros((256, 3), np.float32)
    for k, c in enumerate(S.CLASSES):
        lut[k] = pal[c]
    drawn, paving = Outlines(layers), Pavement(layers)
    joints = Pavement(layers, {"asphalt", "road"}), Pavement(layers, {"road"}, {"asphalt"}), Pavement(layers, {"brick", "tile", "slab"})
    size_m = tile_px * mpp
    minx, maxx, minz, maxz = bounds
    ntx = int(math.ceil((maxx - minx) / size_m))
    ntz = int(math.ceil((maxz - minz) / size_m))
    # centre the tile grid on the box
    gx0 = minx - (ntx * size_m - (maxx - minx)) / 2
    gz0 = minz - (ntz * size_m - (maxz - minz)) / 2
    outdir.mkdir(parents=True, exist_ok=True)
    labels = np.zeros((ntz * tile_px, ntx * tile_px), np.uint8)
    dist = np.zeros_like(labels)
    dirs = np.zeros_like(labels)
    cover = np.zeros((ntz * tile_px, ntx * tile_px, 3), np.float32)
    for tz in range(ntz):
        for tx in range(ntx):
            x0, z0 = gx0 + tx * size_m, gz0 + tz * size_m
            # drawn with a margin, so that edges and distances run on across tiles
            cv = S.ClassCanvas(nat, fine, x0 - MARGIN * mpp, z0 - MARGIN * mpp, size_m + 2 * MARGIN * mpp, tile_px + 2 * MARGIN, SS)
            for k, ps in natural:
                for p in ps:
                    cv.poly(p, k, 0)
            cv.layers(layers, pick)
            raw, raw_way = np.asarray(cv.cls), np.asarray(cv.dir)
            c = S.smooth_classes(raw, EDGE_SIGMA * SS / mpp)
            m = MARGIN * SS
            de = edge_distance(c, tile_px + 2 * MARGIN, mpp)[MARGIN:-MARGIN, MARGIN:-MARGIN]
            de = drawn.refine(de, x0 + mpp / 2, z0 + mpp / 2, mpp)
            c, cd = c[m:-m, m:-m], raw_way[m:-m, m:-m]
            sl = slice(tz * tile_px, (tz + 1) * tile_px), slice(tx * tile_px, (tx + 1) * tile_px)
            h = SS // 2
            at, way = c[h::SS, h::SS].copy(), cd[h::SS, h::SS].copy()
            for q in (*joints, paving):
                q.settle(at, way, de, raw, raw_way, x0 + mpp / 2, z0 + mpp / 2, mpp, MARGIN, SS)
            labels[sl] = at
            dirs[sl] = way
            dist[sl] = np.round(de / REACH * 63)
            for q in range(3):
                cover[sl + (q,)] = lut[c, q].reshape(tile_px, SS, tile_px, SS).mean((1, 3))
            log(f"  ground tile {tx},{tz}")

    lines += S.edging(by_hand, layers, paving, labels, gx0, gz0, mpp)

    # how the photo differs from each surface's usual look, on the box's own grid, then under every tile
    jx = np.clip(np.round((gx0 + mpp / 2 - fine.x0) / fine.cell).astype(int) + np.arange(labels.shape[1]), 0, fine.nx - 1)
    jz = np.clip(np.round((gz0 + mpp / 2 - fine.z0) / fine.cell).astype(int) + np.arange(labels.shape[0]), 0, fine.nz - 1)
    ox, oz = int(round((fine.x0 - gx0 - mpp / 2) / mpp)), int(round((fine.z0 - gz0 - mpp / 2) / mpp))
    tint = tint_map(rgbn, info["seen"], labels[oz:oz + fine.nz, ox:ox + fine.nx], info["tall"], fine)
    Image.fromarray(tint, "RGB").save(outdir / "tint.webp", "WEBP", quality=88, method=6)
    e = fine.cell
    tint_rect = {"url": "tint.webp", "x0": fine.x0 - e / 2, "z0": fine.z0 - e / 2,
                 "x1": fine.x0 - e / 2 + tint.shape[1] * 4 * e, "z1": fine.z0 - e / 2 + tint.shape[0] * 4 * e}
    big = np.asarray(Image.fromarray(tint, "RGB").resize((tint.shape[1] * 4, tint.shape[0] * 4), Image.Resampling.BILINEAR), np.float32)
    big = big[np.clip(jz, 0, big.shape[0] - 1)][:, np.clip(jx, 0, big.shape[1] - 1)]
    parched = np.clip((big[..., 1:2] - 128) / 110, 0, 1) * np.isin(labels, [S.ID[k] for k in ("lawn", "field")])[..., None]
    # (what was parched in May is green in December: the game's month)
    colour = cover + (lut[S.ID["dry"]] - cover) * 0.22 * parched
    colour *= 1 + (big[..., :1] / 128 - 1) * 0.8
    colour = np.clip(np.round(colour), 0, 255).astype(np.uint8)
    tiles = []
    for tz in range(ntz):
        for tx in range(ntx):
            sl = slice(tz * tile_px, (tz + 1) * tile_px), slice(tx * tile_px, (tx + 1) * tile_px)
            x0, z0 = gx0 + tx * size_m, gz0 + tz * size_m
            name, sname = f"ground_{tx}_{tz}.webp", f"surface_{tx}_{tz}.webp"
            Image.fromarray(colour[sl], "RGB").save(outdir / name, "WEBP", quality=82, method=6)
            Image.fromarray(np.stack([labels[sl], dist[sl], dirs[sl]], -1), "RGB").save(
                outdir / sname, "WEBP", lossless=True, quality=90, method=6, exact=True)
            tiles.append({"file": name, "surface": sname, "x0": round(x0, 3), "z0": round(z0, 3),
                          "x1": round(x0 + size_m, 3), "z1": round(z0 + size_m, 3)})
    if preview:
        Image.fromarray(colour, "RGB").save(preview)
    return {"tiles": tiles, "axes": [float(a) for a in ax], "tint": tint_rect, "paint": lines, "bays": bays, "stats": {**info["stats"], **painted},
            "labels": labels, "origin": (gx0 + mpp / 2, gz0 + mpp / 2)}
