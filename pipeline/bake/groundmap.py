"""Stylised ground colour map baked from OSM areas and lines (palette in pipeline/palette.json).

Rendered per tile at 2x supersampling with one mask per layer, then downsampled (antialiased) and saved as
WebP. Tile top row is the northern edge (z0).
"""
import json
import math

import numpy as np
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


def field_stripes(fields: list[Polygon], width: float = 5.0) -> list[Polygon]:
    """Alternate mowing stripes across each playing field's long axis."""
    out = []
    for p in fields:
        r = np.asarray(p.minimum_rotated_rectangle.exterior.coords)[:4]
        e0, e1 = r[1] - r[0], r[2] - r[1]
        along = e0 if np.linalg.norm(e0) >= np.linalg.norm(e1) else e1
        L = np.linalg.norm(along)
        if L < 20:
            continue
        u = along / L
        v = np.array([-u[1], u[0]])
        c = r.mean(axis=0)
        n = int(L // width)
        big = 1e3
        for k in range(-n, n + 1, 2):
            a = c + u * (k * width)
            band = Polygon([a - v * big, a + u * width - v * big, a + u * width + v * big, a + v * big])
            g = p.intersection(band)
            out += polygons_of(g)
    return out


class Canvas:
    """One tile being drawn at supersampled resolution."""

    def __init__(self, x0, z0, size_m, px, ss, bg):
        self.x0, self.z0, self.size_m = x0, z0, size_m
        self.n = px * ss
        self.scale = self.n / size_m
        self.img = Image.new("RGB", (self.n, self.n), bg)
        self.bbox = box(x0 - 30, z0 - 30, x0 + size_m + 30, z0 + size_m + 30)

    def _xy(self, coords):
        a = np.asarray(coords, dtype=np.float64)
        return [((x - self.x0) * self.scale, (z - self.z0) * self.scale) for x, z in a[:, :2]]

    def fill_polys(self, polys, color):
        mask = Image.new("L", (self.n, self.n), 0)
        d = ImageDraw.Draw(mask)
        any_ = False
        for p in polys:
            if not p.intersects(self.bbox):
                continue
            any_ = True
            d.polygon(self._xy(p.exterior.coords), fill=255)
            for h in p.interiors:
                d.polygon(self._xy(h.coords), fill=0)
        if any_:
            self.img.paste(color, (0, 0), mask)

    def stroke_lines(self, lines, width_m, color):
        """lines: list of (LineString, width) or LineString with a fixed width_m."""
        mask = Image.new("L", (self.n, self.n), 0)
        d = ImageDraw.Draw(mask)
        any_ = False
        for item in lines:
            ln, w = item if isinstance(item, tuple) else (item, width_m)
            if not ln.intersects(self.bbox):
                continue
            any_ = True
            pts = self._xy(ln.coords)
            wpx = max(1, int(round(w * self.scale)))
            d.line(pts, fill=255, width=wpx, joint="curve")
            r = w * self.scale / 2
            for (x, y) in (pts[0], pts[-1]):
                d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        if any_:
            self.img.paste(color, (0, 0), mask)

    def finish(self, px):
        return self.img.resize((px, px), Image.Resampling.BOX)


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


def lidar_base(lidar: dict, residential, pal) -> np.ndarray:
    """Base colour (RGB float, 1 m grid) for ground that OSM does not tag: lidar ground intensity separates
    grass (bright at 1064 nm) from paving; canopy cover marks planted, shaded ground."""
    from scipy import ndimage

    from .terrain import push_pull_fill

    g = lidar["grid"]
    cnt = lidar["gcnt"]
    inten = np.where(cnt > 0, lidar["isum"] / np.maximum(cnt, 1), np.nan)
    valid = np.isfinite(inten)
    filled = push_pull_fill(np.nan_to_num(inten), valid)
    sm = ndimage.gaussian_filter(filled, 1.6)
    canopy = ndimage.binary_opening(lidar["chm"] > 2.5, iterations=1)
    canopy = ndimage.gaussian_filter(canopy.astype(np.float32), 1.5)
    grassiness = np.clip((sm - 44000.0) / 9000.0, 0, 1)  # 0 = paving, 1 = grass
    grassiness = ndimage.gaussian_filter(grassiness, 1.0)
    campus = _raster_mask(polygons_of(lidar["campus"]), g) if lidar.get("campus") is not None else np.zeros(g.shape, bool)
    resid = _raster_mask(residential, g)
    hills = ndimage.gaussian_filter((lidar["dtm"] > 165).astype(np.float32), 8) * (~campus)
    col = lambda k: np.array(pal[k], np.float32)
    hard = np.where(campus[..., None], col("plaza"), col("default"))
    grass = np.where(resid[..., None], col("yard"), col("lawn"))
    grass = grass * (1 - hills[..., None]) + col("dryGrass") * hills[..., None]
    shade = np.where(resid[..., None], col("yard") * 0.92, col("planting"))
    shade = shade * (1 - hills[..., None]) + col("woodland") * hills[..., None]
    base = hard * (1 - grassiness[..., None]) + grass * grassiness[..., None]
    base = base * (1 - canopy[..., None]) + shade * canopy[..., None]
    return np.clip(base, 0, 255)


def render(osm: OSM, paths, creek_list, pond_list, buildings, bounds, mpp: float, tile_px: int, outdir, log=print,
           preview: str | None = None, lidar: dict | None = None):
    """Renders tiles over bounds = (minx, maxx, minz, maxz). Returns [{'file', 'x0','z0','x1','z1'}]."""
    pal = load_palette()
    layers = area_layers(osm)
    fields = dict(layers)["field"]
    base_img = None
    if lidar is not None:
        residential = dict(layers)["yard"]
        layers = [(k, v) for k, v in layers if k != "yard"]  # the lidar base already colours yards
        base = lidar_base(lidar, residential, pal)
        base_img = Image.fromarray(base.astype(np.uint8), "RGB")
        lg = lidar["grid"]
    stripes = field_stripes(fields)
    size_m = tile_px * mpp
    minx, maxx, minz, maxz = bounds
    ntx = int(math.ceil((maxx - minx) / size_m))
    ntz = int(math.ceil((maxz - minz) / size_m))
    # centre the tile grid on the box
    gx0 = minx - (ntx * size_m - (maxx - minx)) / 2
    gz0 = minz - (ntz * size_m - (maxz - minz)) / 2
    walk = [p for p in paths if p["kind"] in ("footway", "cycleway", "steps")]
    dirt = [p for p in paths if p["kind"] == "path"]
    service = [p for p in paths if p["kind"] == "service"]
    roads = [p for p in paths if p["kind"] in ("road", "major")]
    crossings = [p for p in walk if p["tags"].get("footway") == "crossing"]
    walk_main = [p for p in walk if p["tags"].get("footway") != "crossing"]
    bpolys = [b.poly for b in buildings]
    water = [p["poly"] for p in pond_list if p["kind"] == "pond"]
    pools = [p["poly"] for p in pond_list if p["kind"] == "pool"]
    tiles = []
    outdir.mkdir(parents=True, exist_ok=True)
    full = None
    if preview:
        full = Image.new("RGB", (ntx * tile_px, ntz * tile_px))
    for tz in range(ntz):
        for tx in range(ntx):
            x0, z0 = gx0 + tx * size_m, gz0 + tz * size_m
            cv = Canvas(x0, z0, size_m, tile_px, 2, pal["default"])
            if base_img is not None:
                # crop of the 1 m base under this tile (cell edges at x0 - cell/2), smoothly upsampled
                left = (x0 - (lg.x0 - lg.cell / 2)) / lg.cell
                top = (z0 - (lg.z0 - lg.cell / 2)) / lg.cell
                span = size_m / lg.cell
                im = base_img.transform((cv.n, cv.n), Image.Transform.EXTENT, (left, top, left + span, top + span),
                                        resample=Image.Resampling.BILINEAR, fillcolor=pal["default"])
                cv.img = im
            for key, polys in layers:
                cv.fill_polys(polys, pal[key])
            cv.fill_polys(stripes, pal["fieldStripe"])
            cv.stroke_lines([(c["line"], c["width"] + 3.0) for c in creek_list], 0, pal["creekBank"])
            cv.stroke_lines([(c["line"], c["width"] + 1.0) for c in creek_list], 0, pal["creekBed"])
            cv.fill_polys(water, pal["water"])
            cv.fill_polys(pools, pal["pool"])
            cv.stroke_lines([(p["line"], p["width"]) for p in service], 0, pal["road"])
            cv.stroke_lines([(p["line"], p["width"] + 1.0) for p in roads], 0, pal["roadEdge"])
            cv.stroke_lines([(p["line"], p["width"]) for p in roads], 0, pal["road"])
            cv.stroke_lines([(p["line"], p["width"]) for p in dirt], 0, pal["dirt"])
            cv.stroke_lines([(p["line"], p["width"] + 0.7) for p in walk_main], 0, pal["footwayEdge"])
            cv.stroke_lines([(p["line"], p["width"]) for p in walk_main + crossings], 0, pal["footway"])
            cv.fill_polys([p.buffer(0.4, join_style="mitre") for p in bpolys if p.intersects(cv.bbox)], pal["building"])
            im = cv.finish(tile_px)
            name = f"ground_{tx}_{tz}.webp"
            im.save(outdir / name, "WEBP", quality=82, method=6)
            tiles.append({"file": name, "x0": round(x0, 3), "z0": round(z0, 3), "x1": round(x0 + size_m, 3), "z1": round(z0 + size_m, 3)})
            if full is not None:
                full.paste(im, (tx * tile_px, tz * tile_px))
            log(f"  ground tile {tx},{tz}")
    if full is not None:
        full.save(preview)
    return tiles
