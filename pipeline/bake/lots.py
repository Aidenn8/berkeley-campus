"""What kind of building stands on a lot: the blocks of flats between the houses, by type.

OpenStreetMap says "apartments" and little more. The city knows the rest, in two public lists:

- the assessor's parcels (City of Berkeley open data, TaxParcel2017): a use code per lot, which tells a house from a block of
  flats, a fraternity house, a shop or an office;
- the inventory of soft, weak or open front buildings (softstory.json): wood-frame blocks of five flats or more, permitted
  before 1978, with an open ground floor. That is the stucco block over parking of the 1950s to 70s, by address.

North of campus the year of every building is known too: the map of the 1923 fire by UC Berkeley's Archaeological Research
Facility carries it (the whole Northside burned in that year and was rebuilt, mostly in stucco). The game dresses the houses
there by their year (src/world/houses.ts).

Other blocks of flats get a type from their height and roof (a tiled roof is a Mediterranean block of the 1910s to 30s; more
than five storeys in a wood-frame district is recent) and, where those say nothing, a steady pick per address in shares like
those of the streets south of campus. The type sets the windows and finishes (a kit of styles.json) and a
believable wall colour where the aerial photo does not show the wall, and the game adds what belongs to it: carports and
balconies, tiled copings, bays.
"""
import json
import re
from collections import Counter

import shapely
from shapely.geometry import shape
from shapely.ops import transform
from shapely.validation import make_valid

from . import config
from .buildings import _hash01
from .fetch import cached

PARCELS = ("https://data.cityofberkeley.info/resource/rax9-nuvx.json?$select=use_code,situs_addre,the_geom&$limit=50000"
           "&$where=within_box(the_geom,{n},{w},{s},{e})")

YEARS = "https://arf-berkeley.github.io/1923-Fire/map/data/Structures_4.js"

# Alameda County use codes, by their first two figures.
HOUSES = {"11", "12", "15", "16", "17", "21", "22", "23", "24", "25", "26", "27", "28"}
FLATS = {"72", "73", "74", "77", "79"}
FRATS = {"76"}
SHOPS = {"31", "32", "33", "34", "35", "36", "37", "38", "39", "94", "95"}

# Wall colours by type: what such blocks are painted around campus (seen on the Commons photos listed in styles.json).
WALLS = {
    "dingbat": [0xE6DDC8, 0xD9CDB2, 0xEDE9DF, 0xCDBB9C, 0xD8D3C6, 0xC7B79E, 0xE2D3B4, 0xBFC3BC, 0xD6C2A6],
    "fifties": [0xE9E0CB, 0xDDD2BB, 0xEFECE4, 0xD3C3A4, 0xCFCBC0, 0xB9AE98, 0xE4D8BE],
    "prewar": [0xE7DECB, 0xD9C9A9, 0xEDE8DC, 0xCBBDA4, 0xD8C1A0, 0xC9C6BB, 0xE3CFB0, 0xB8B09C],
    "medit": [0xEFE4CC, 0xE7D3AE, 0xF1EBDD, 0xE2C6A0, 0xDDB894, 0xEAD9BC],
    "revival": [0xEDE8DA, 0xE3DCC6, 0xD8D5C8, 0xCFC7AE, 0xE9DFC3, 0xB9BFB9],
    "infill": [0xE9E8E3, 0xC9CCCB, 0xD8D2C4, 0x8E9594, 0xB98F63, 0xD9C9A4, 0x9A4B36, 0xA9B4B0],
}
TRIMS = {
    "dingbat": ["#e8e3d6", "#5b4a39", "#8a7f6d"], "fifties": ["#e6e0d2", "#6a5c49", "#b9b1a0"],
    "prewar": ["#efe9da", "#cfc3aa", "#6b4a33"], "medit": ["#f0e8d6", "#7a5236"], "revival": ["#f4f0e6", "#e8e2d2"],
    "infill": ["#d9d8d3", "#4a4e50", "#8b8f8f"],
}
KITS = {"dingbat": "flats-parking", "fifties": "flats-fifties", "prewar": "flats-prewar", "medit": "flats-tiled",
        "revival": "flats-revival", "infill": "flats-infill"}
NOT_FLATS = {"university", "college", "school", "church", "chapel", "cathedral", "parking", "hospital", "civic", "government",
             "public", "fire_station", "service", "garage", "garages", "shed", "roof", "hut", "kiosk", "stadium", "grandstand",
             "train_station", "library", "greenhouse", "sports_hall", "religious", "hotel", "office", "dormitory"}


def streets_key(s: str) -> str:
    s = re.sub(r"\s+BERKELEY(\s+\d+)?\s*$", "", s.upper())
    return re.sub(r"[^A-Z0-9]", "", re.sub(r"\b(AVENUE|AVE|STREET|ST|WAY|ROAD|RD|PLACE|PL|COURT|CT|DRIVE|DR|LANE|LN|BOULEVARD|BLVD)\b\.?", "", s))


def addresses(s: str) -> list[tuple[str, int, int]]:
    """(street, first number, last number) of each address in text like '2325-2331 BLAKE ST (2503 DANA ST)'."""
    out = []
    for part in re.split(r"[()/&;]", s or ""):
        m = re.match(r"\s*(\d+)[A-Z]?(?:\s*-\s*(\d+))?\s+([A-Za-z][A-Za-z .']+)", part)
        if not m:
            continue
        a = int(m.group(1))
        b = int(m.group(2)) if m.group(2) else a
        if b < a:  # 3179-85
            b = int(str(a)[: len(str(a)) - len(str(b))] + str(b))
        out.append((streets_key(m.group(3)), a, b))
    return out


def load_parcels(frame) -> list[tuple]:
    """(use code, address, polygon in world metres) of the lots on the map."""
    m = 0.0005
    url = PARCELS.format(n=config.NORTH + m, w=config.WEST - m, s=config.SOUTH - m, e=config.EAST + m)
    out = []
    for p in json.loads(cached(url, "city/parcels.json").read_text()):
        if not p.get("the_geom"):
            continue
        g = transform(lambda lon, lat: frame.lonlat_to_xz(lon, lat), shape(p["the_geom"]))
        out.append((p.get("use_code", ""), p.get("situs_addre", ""), g if g.is_valid else make_valid(g)))
    return out


def load_years(frame) -> list[tuple]:
    """(year built, polygon in world metres) of the buildings on the map of the 1923 fire: the streets north of campus."""
    text = cached(YEARS, "city/years.js").read_text()
    out = []
    for f in json.loads(text[text.index("{"):])["features"]:
        y = f["properties"].get("YearBltStr") or ""
        if not (y.isdigit() and 1860 < int(y) < 2030) or not f.get("geometry"):
            continue
        g = transform(lambda lon, lat: frame.lonlat_to_xz(lon, lat), shape(f["geometry"]))
        out.append((int(y), g if g.is_valid else make_valid(g)))
    return out


def soft_addresses() -> list[tuple[str, int, int]]:
    return [a for s in json.loads((config.PIPELINE / "softstory.json").read_text())["addresses"] for a in addresses(s)]


def flats_type(levels: int, height: float, pitched: bool, tiled: bool, soft: bool, r: float, year: int = 0) -> str:
    """Type of a block of flats. `soft`: on the city's list; `year`: built, if known; `r`: 0..1, steady per building, where
    nothing else tells."""
    if soft and not pitched and not 0 < year < 1936:
        return "dingbat"
    if year:
        if year >= 1980:
            return "infill"
        if year >= 1936:
            return "fifties" if levels >= 5 or year < 1953 or r < 0.5 else "dingbat"
        if tiled or 1923 < year and not pitched and r < 0.4:  # (what the fire had burned was rebuilt in plaster and tile)
            return "medit"
        return "revival" if pitched else "prewar"
    if tiled:
        return "medit"
    if pitched:
        return "revival"
    if levels >= 6 or height > 18.5:
        return "infill"
    if levels >= 4 and height > 12:
        return "prewar" if r < 0.38 else "fifties" if r < 0.66 else "infill"
    return "prewar" if r < 0.42 else "fifties" if r < 0.84 else "infill"


def assign_types(kept, parcels, soft, styles, newer=frozenset(), log=print, years=()) -> dict:
    """
    Sets b.type (and the wall colour, unless seen) on the blocks of flats that neither styles.json nor the list of newer
    buildings covers, and b.year where it is known. Entries of styles.json may name the type themselves ("flats", with "parts":
    words that flats.ts knows) or the kind of house ("house").
    """
    tree = shapely.STRtree([p[2] for p in parcels])
    built = shapely.STRtree([y[1] for y in years]) if years else None
    by_street: dict[str, list[tuple[int, int]]] = {}
    for st, a, b in soft:
        by_street.setdefault(st, []).append((a, b))

    def on_list(text: str) -> bool:
        return any(a <= hi and lo <= b for st, lo, hi in addresses(text) for a, b in by_street.get(st, ()) if (a - lo) % 2 == 0)

    counts: Counter = Counter()
    for b in kept:
        t = b.tags
        pt = b.poly.representative_point()
        lots = [parcels[i] for i in tree.query(pt, predicate="intersects")]
        use = lots[0][0][:2] if lots else ""
        b.use = use
        if built is not None:
            best = max(((years[i][1].intersection(b.poly).area, years[i][0]) for i in built.query(b.poly, predicate="intersects")), default=(0, 0))
            if best[0] > 0.4 * b.poly.area:
                b.year = best[1]
        e = styles.get(b.id)
        if e:
            b.type, b.parts, b.house = e.get("flats"), e.get("parts"), e.get("house")
            b.wall_seen = getattr(b, "wall_seen", False) or bool(b.house or e.get("wall"))  # a colour from a photo is not painted over
            counts["fromPhotos"] += bool(b.type or b.house)
        if e or b.id in newer or b.name and t.get("building") not in ("apartments", "residential") or t.get("building") in NOT_FLATS:
            continue
        area, h = b.poly.area, b.eave - b.base
        if area < 110 or b.levels < 2 or h < 5:
            continue
        own = f"{t.get('addr:housenumber', '')} {t.get('addr:street', '')}"
        soft_here = on_list(own) or any(on_list(p[1]) for p in lots)
        flats = use in FLATS or t.get("building") == "apartments" or soft_here
        if not flats and not (use in FRATS and area > 260):
            continue
        pitched = b.roof not in ("flat", "skillion")
        tiled = getattr(b, "roof_kind", None) == 1
        if pitched and area <= 430 and b.levels <= 3 and not soft_here and use not in FRATS:
            continue  # a house cut into flats looks like a house
        ty = flats_type(b.levels, h, pitched, tiled, soft_here, _hash01(b.id, "type"), getattr(b, "year", 0))
        b.type, b.soft = ty, soft_here
        counts[ty] += 1
        if not getattr(b, "wall_seen", False):
            pal = WALLS[ty]
            b.wall = pal[int(_hash01(b.id, "wall") * len(pal)) % len(pal)]
        b.mat = "stucco"
        tr = TRIMS[ty]
        # (the base course in coarse steps, so that blocks of nearly the same colour share a row of the look table)
        base = sum(min(255, round(((b.wall >> s) & 255) * 0.88 / 20) * 20) << s for s in (16, 8, 0))
        b.auto_look = {"name": b.id, "kit": KITS[ty], "base": f"#{base:06x}", "trim": tr[int(_hash01(b.id, "trim") * len(tr)) % len(tr)]}
    counts["onCityList"] = sum(getattr(b, "soft", False) for b in kept)
    counts["yearKnown"] = sum(hasattr(b, "year") for b in kept)
    log(f"  blocks of flats by type: {dict(counts)}")
    return dict(counts)
