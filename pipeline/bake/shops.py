"""Shops for World.shops: named businesses on the ground floors of the commercial streets, each on the wall it
fronts, with its category, sign colours and opening hours.

- Businesses: OSM shop=*, and amenity=cafe / restaurant / fast_food / bar / pub / bank / pharmacy / ice_cream /
  cinema / post_office (nodes, or areas taken at a point inside them), named, on the ground floor (no level, or
  level 0 or 1 since both are used for the street floor here), deduplicated by name within 25 m.
- Wall: the building containing the business (or the nearest one within 10 m); its outline is merged into
  straight faces and the face kept is the street-facing one (a road within reach in front of it, no other
  building right in front) nearest the business, preferring the street its address names.
- Frontage: shops on one face share it, each centred on its own point where it can be, with a category width,
  split midway between neighbours; the face's shop front runs from the first shop to the last (and on to a
  corner a few metres away). The game fills gaps inside a front with plain units.
- Colours: a signature colour for well-known chains (from their public branding, as plain colours: no logos),
  otherwise a palette per category with per-shop variation. Names are drawn as plain text by the game.
- Hours: OSM opening_hours parsed to one span per weekday (hours, close may pass 24); null when unparsed.
- Corrections (fronts.json): shops that opened, closed or changed name since the map was drawn, by address, each with
  its source; and faces described from photos, with their units in order (fronts.py expands what stands on the wall).
- Empty units: OSM's disused:shop, disused:amenity and shop=vacant become units marked empty. Units nobody has mapped
  stay unnamed: the game draws a closed, quiet front there, never an invented shop.
"""
import math
import re
import unicodedata
from collections import defaultdict

import shapely
from shapely.geometry import LineString, Point

from . import fronts as F
from .buildings import footprint_ccw_from_above
from .osm import polygons_of

AMENITY_CAT = {
    "cafe": "cafe", "restaurant": "restaurant", "fast_food": "fastfood", "bar": "bar", "pub": "bar",
    "nightclub": "bar", "bank": "bank", "pharmacy": "pharmacy", "ice_cream": "sweets", "cinema": "cinema",
    "post_office": "service", "food_court": "restaurant", "bureau_de_change": "service",
    "theatre": "cinema", "music_venue": "cinema",
}
SHOP_CAT = {
    "bakery": "sweets", "pastry": "sweets", "confectionery": "sweets", "ice_cream": "sweets", "chocolate": "sweets",
    "coffee": "cafe", "tea": "tea", "beverages": "tea",
    "books": "books", "music": "music", "games": "gift", "art": "gift", "art_supplies": "gift", "art_suplies": "gift",
    "clothes": "clothes", "shoes": "clothes", "bag": "clothes", "second_hand": "clothes", "charity": "clothes",
    "fabric": "clothes", "jewelry": "gift", "outdoor": "clothes", "boutique": "clothes",
    "convenience": "grocery", "supermarket": "grocery", "butcher": "grocery", "wine": "grocery", "general": "grocery",
    "department_store": "grocery", "greengrocer": "grocery", "deli": "grocery", "alcohol": "grocery",
    "hairdresser": "beauty", "beauty": "beauty", "massage": "beauty", "tattoo": "beauty", "cosmetics": "beauty",
    "mobile_phone": "phone", "electronics": "phone", "computer": "phone",
    "gift": "gift", "tobacco": "gift", "headshop": "gift", "cannabis": "gift", "collector": "gift",
    "florist": "gift", "interior_decoration": "gift", "frame": "gift", "herbalist": "gift", "window_blind": "gift",
    "copyshop": "service", "shipping": "service", "dry_cleaning": "service", "laundry": "service",
    "optician": "service", "travel_agency": "service", "repair": "service", "packaging": "service",
    "hardware": "service", "bicycle": "service", "car": "service", "car_repair": "service", "ticket": "service",
    "estate_agent": "service", "mall": "restaurant", "yes": "service",
}
# Tags that give each category back, for businesses that come from fronts.json.
CAT_TAG = {"cafe": {"amenity": "cafe"}, "tea": {"shop": "tea"}, "restaurant": {"amenity": "restaurant"}, "fastfood": {"amenity": "fast_food"},
           "bar": {"amenity": "bar"}, "sweets": {"amenity": "ice_cream"}, "bank": {"amenity": "bank"}, "pharmacy": {"amenity": "pharmacy"},
           "books": {"shop": "books"}, "music": {"shop": "music"}, "clothes": {"shop": "clothes"}, "grocery": {"shop": "convenience"},
           "beauty": {"shop": "beauty"}, "phone": {"shop": "mobile_phone"}, "gift": {"shop": "gift"}, "service": {"shop": "yes"},
           "cinema": {"amenity": "theatre"}}
# Assessor's use codes (lots.py) of lots where people live and nothing is sold.
HOMES = {"11", "12", "15", "16", "17", "21", "22", "23", "24", "25", "26", "27", "28", "72", "73", "74", "76", "77", "79"}
CATEGORIES = ("cafe", "tea", "restaurant", "fastfood", "bar", "sweets", "bank", "pharmacy", "books", "music",
              "clothes", "grocery", "beauty", "phone", "gift", "service", "cinema")

# Kinds of unit without a business on a front (World.shops.fronts[].units).
EMPTY, LOBBY, QUIET, WALL = 1, 2, 3, 4
VACANT_WIDTH = 6.0

# Frontage each category wants (m).
WIDTH = {"cafe": 6.0, "tea": 5.0, "restaurant": 8.0, "fastfood": 7.0, "bar": 7.0, "sweets": 5.0, "bank": 10.0,
         "pharmacy": 16.0, "books": 8.0, "music": 14.0, "clothes": 7.0, "grocery": 9.0, "beauty": 5.0,
         "phone": 6.0, "gift": 5.0, "service": 6.0, "cinema": 14.0}
BIG = {"supermarket": 22.0, "department_store": 24.0}

# Signature colours of chains (background, lettering), matched on the brand or the name.
BRANDS: dict[str, tuple[int, int]] = {
    "starbucks": (0x00704A, 0xFFFFFF),
    "peet's": (0x3B2314, 0xF1E6CF),
    "blue bottle": (0xF4F4F1, 0x1D6FB5),
    "sightglass": (0x1C1C1C, 0xF2F0EA),
    "chipotle": (0x451400, 0xEADCC6),
    "mcdonald's": (0xDA291C, 0xFFC72C),
    "subway": (0x008938, 0xFFC20E),
    "taco bell": (0x702082, 0xFFFFFF),
    "panda express": (0xC8102E, 0xFFFFFF),
    "shake shack": (0x1E1E1E, 0x7AB648),
    "sweetgreen": (0xF4F1E8, 0x0B4A36),
    "menchie's": (0xE4007C, 0xFFFFFF),
    "crumbl": (0xF6B6C8, 0x1D1D1D),
    "insomnia cookies": (0x1B2A4A, 0xF5C342),
    "walgreens": (0xE31837, 0xFFFFFF),
    "cvs": (0xCC0000, 0xFFFFFF),
    "chase": (0x117ACA, 0xFFFFFF),
    "bank of america": (0x012169, 0xFFFFFF),
    "wells fargo": (0xD71E28, 0xFFCD41),
    "citibank": (0x056DAE, 0xFFFFFF),
    "u.s. bank": (0x0C2074, 0xFFFFFF),
    "bmo": (0x0079C1, 0xFFFFFF),
    "target": (0xCC0000, 0xFFFFFF),
    "safeway": (0xF5F2EA, 0xD0262F),
    "at&t": (0x009FDB, 0xFFFFFF),
    "verizon": (0x111111, 0xFFFFFF),
    "t-mobile": (0xE20074, 0xFFFFFF),
    "cricket": (0x55B848, 0xFFFFFF),
    "fedex office": (0x4D148C, 0xFF6600),
    "the ups store": (0x351C15, 0xFFB500),
    "goodwill": (0x0053A0, 0xFFFFFF),
    "toyota": (0xEB0A1E, 0xFFFFFF),
    "united states post office": (0x333366, 0xFFFFFF),
    "cold stone": (0x5B2A1E, 0xF2C14E),
    "nick the greek": (0x0D4C92, 0xFFFFFF),
}

# Category palettes: (background, lettering) pairs; the shop's hash picks one and shades it a little.
PALETTE: dict[str, list[tuple[int, int]]] = {
    "cafe": [(0x3E2A1E, 0xF2E6CC), (0x1F3A2E, 0xF1E9D2), (0x14161A, 0xE9E2D0), (0xEFE6D2, 0x3A2A1E), (0x6B3A22, 0xF7EBD3)],
    "tea": [(0xF3C9D4, 0x5A2238), (0xC8E6D2, 0x1F4A33), (0xD9CDEB, 0x3D2A5C), (0xFAF4E6, 0x7A4B2A), (0x1C1C1C, 0xF4D7A1)],
    "restaurant": [(0x7A1F1F, 0xF4E2C0), (0x1B2638, 0xE8D49A), (0x161616, 0xE9D7A8), (0x3E4A2A, 0xF0E6CC), (0xA8462B, 0xFBEBD0), (0xEDE3CF, 0x6A1E1E)],
    "fastfood": [(0xD62B1E, 0xFFFFFF), (0xF2A51A, 0x2A1A0E), (0x0E7C7B, 0xFFFFFF), (0xF6D13B, 0xB0201A), (0x2B2B2B, 0xF6C343)],
    "bar": [(0x121212, 0xE7C77A), (0x4A0F17, 0xF0D9A6), (0x142235, 0xE9D7A3), (0x24301F, 0xE4D3A0)],
    "sweets": [(0xF6C1CF, 0x6B2440), (0xBFE6DF, 0x2C5A53), (0xFDE9A8, 0x8A4B10), (0xC9DDF3, 0x23446E), (0xFFFFFF, 0xD0457A)],
    "bank": [(0x0F2A4A, 0xFFFFFF), (0x1F5D8C, 0xFFFFFF), (0x23443A, 0xFFFFFF)],
    "pharmacy": [(0xC4202B, 0xFFFFFF), (0x1F6F4A, 0xFFFFFF)],
    "books": [(0x1F3A2A, 0xE8D9A8), (0x4A1C1C, 0xEFDDB0), (0x111111, 0xE9DFC4), (0x23304A, 0xE6D7A5)],
    "music": [(0xF2C230, 0x141414), (0x111111, 0xF04E37), (0x5B2C83, 0xFFFFFF)],
    "clothes": [(0x111111, 0xFFFFFF), (0xEDE7DB, 0x1A1A1A), (0x8E3B46, 0xFFFFFF), (0x2F4B5E, 0xF3E9D8)],
    "grocery": [(0x2F6B2F, 0xFFFFFF), (0xF2EEE3, 0x2F6B2F), (0xB8322A, 0xFFFFFF), (0x1D4E73, 0xFFFFFF)],
    "beauty": [(0xF4E1E4, 0x7A2E4A), (0x111111, 0xE8C7C8), (0xFFFFFF, 0x2A2A2A), (0x6C3B6E, 0xFFFFFF)],
    "phone": [(0xF1F1F1, 0x1F1F1F), (0x1E5BB8, 0xFFFFFF), (0x222222, 0x58C7F3)],
    "gift": [(0x6E2C6E, 0xF6D776), (0xD9662B, 0xFFFFFF), (0x1F5F5B, 0xF4E6C8), (0x8A1C2B, 0xF6E2B3), (0xF3E7C9, 0x6E2C2C)],
    "service": [(0xEDEDE8, 0x23324A), (0x23324A, 0xFFFFFF), (0x3A3A3A, 0xF0F0F0), (0xDDE7EE, 0x1C3D5A)],
    "cinema": [(0x8A1111, 0xFBE6A1), (0x111111, 0xF6D36B)],
}

# Awning fabric per category (striped or plain is chosen at runtime).
AWNING: dict[str, list[int]] = {
    "cafe": [0x2E4A3A, 0x6B2A20, 0x2A2A2A, 0xB9A27A], "tea": [0xE59AB0, 0x7FBFA0, 0xF2EBDC],
    "restaurant": [0x7A1F1F, 0x1E3A2E, 0x2A3550, 0xB04A2A, 0x3A3A3A], "fastfood": [0xC8281E, 0xE89B1A, 0x1E7C6E],
    "bar": [0x1A1A1A, 0x4A1820, 0x1E2A40], "sweets": [0xF0A8BE, 0x9FD8CF, 0xF7D978], "books": [0x23402E, 0x5A1E1E],
    "grocery": [0x2F6B2F, 0xB8322A, 0x1D4E73], "clothes": [0x1A1A1A, 0x6E2A35], "gift": [0x6E2C6E, 0xC75B25, 0x1F5F5B],
}

# Campus and stadium buildings: their businesses count only with a street address.
CAMPUS_TYPES = {"university", "college", "school", "stadium", "grandstand", "dormitory"}

# Unnamed fronts: streets with at least this many mapped shops, walls at most PLAIN_GAP m from the kerb,
# within PLAIN_REACH m of a mapped shop on the same street.
PLAZA = 45.0  # a front may look at its street over a square this deep
COMMERCIAL_MIN = 12
PLAIN_GAP = 7.0
PLAIN_REACH = 90.0
NO_FRONT_TYPES = {"house", "detached", "semidetached_house", "bungalow", "church", "chapel", "garage", "garages",
                  "parking", "shed", "hospital", "civic", "government", "public", "train_station", "service", "roof",
                  "religious", "fire_station", "kiosk"}

DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]


def _r(v, d=2):
    return round(float(v), d)


def norm_name(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", s)


def category(tags: dict) -> str | None:
    """Category of a business from its OSM tags, or None for things without a shop front."""
    if not tags.get("name") or tags.get("disused") == "yes":
        return None
    a = tags.get("amenity")
    if a in AMENITY_CAT:
        c = AMENITY_CAT[a]
        if c == "cafe" and re.search(r"\b(tea|boba|matcha|chicha|sharetea|heytea|yi fang|plentea|purple kow)\b", tags["name"].lower()):
            return "tea"
        return c
    s = tags.get("shop")
    if s:
        if s in ("vacant", "no"):
            return None
        return SHOP_CAT.get(s, "service")
    return None


def vacant(tags: dict) -> bool:
    """A shop or café that closed, with nothing in its place (OSM)."""
    if category(tags) is not None or tags.get("shop") not in (None, "vacant", "no"):
        return False
    return tags.get("shop") == "vacant" or "disused:shop" in tags or tags.get("disused:amenity") in AMENITY_CAT


def ground_floor(tags: dict) -> bool:
    lv = tags.get("level")
    if lv is None or lv == "":
        return True
    try:
        levels = [float(x) for x in re.split(r"[;,]", lv) if x.strip()]
    except ValueError:
        return False
    return any(0 <= v <= 1 for v in levels)


def colours(name: str, brand: str | None, cat: str, key: int) -> tuple[int, int, bool]:
    """(background, lettering, signature) for a shop."""
    for txt in (brand or "", name):
        low = txt.lower()
        for k, v in BRANDS.items():
            if k and k in low:
                return v[0], v[1], True
    pal = PALETTE.get(cat, PALETTE["service"])
    bg, fg = pal[key % len(pal)]
    # small per-shop shade so neighbours with the same pick still differ
    k = 0.9 + 0.2 * ((key >> 5) % 11) / 10
    r, g, b = (bg >> 16) & 255, (bg >> 8) & 255, bg & 255
    bg = (min(255, int(r * k)) << 16) | (min(255, int(g * k)) << 8) | min(255, int(b * k))
    return bg, fg, False


def stable_key(s: str) -> int:
    h = 2166136261
    for ch in s.encode():
        h = ((h ^ ch) * 16777619) & 0xFFFFFFFF
    return h


# ---------------------------------------------------------------- opening hours

_TIME = re.compile(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?")


def _day_set(spec: str) -> set[int]:
    out: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            if a not in DAYS or b not in DAYS:
                raise ValueError(part)
            i, j = DAYS.index(a), DAYS.index(b)
            k = i
            while True:
                out.add(k)
                if k == j:
                    break
                k = (k + 1) % 7
        elif part in DAYS:
            out.add(DAYS.index(part))
        elif part == "PH":
            continue
        else:
            raise ValueError(part)
    return out


def parse_hours(s: str | None) -> list | None:
    """OSM opening_hours -> 7 entries (Mo..Su) of [open, close] in hours (close may pass 24) or 0 for closed.
    Several spans on a day are joined into one from the earliest opening to the latest closing. None when the
    string uses something this does not read (months, week numbers, sunrise...)."""
    if not s:
        return None
    s = s.strip()
    if s == "24/7":
        return [[0.0, 24.0] for _ in range(7)]
    week: list = [0] * 7
    any_rule = False
    for rule in s.split(";"):
        rule = rule.strip()
        if not rule:
            continue
        m = re.match(r"^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)+)?(.*)$", rule)
        if not m:
            return None
        dspec = (m.group(1) or "").replace(" ", "").rstrip(",")
        rest = m.group(2).strip()
        try:
            days = _day_set(dspec) if dspec else set(range(7))
        except ValueError:
            return None
        if rest in ("off", "closed"):
            for d in days:
                week[d] = 0
            any_rule = True
            continue
        spans = []
        for t in rest.split(","):
            t = t.strip()
            if not t:
                continue
            mt = _TIME.fullmatch(t)
            if not mt:
                return None
            o = int(mt.group(1)) + int(mt.group(2)) / 60
            c = int(mt.group(3)) + int(mt.group(4)) / 60
            if c <= o:
                c += 24
            spans.append((o, c))
        if not spans:
            return None
        o, c = min(a for a, _ in spans), max(b for _, b in spans)
        for d in days:
            week[d] = [round(o, 2), round(c, 2)]
        any_rule = True
    return week if any_rule else None


# ---------------------------------------------------------------- walls

BOW = 0.35


def faces(ring: list[tuple[float, float]], tol_deg: float = 4.0) -> list[dict]:
    """Straight faces of a footprint ring (CCW seen from above): consecutive edges within tol_deg merged, as long as the
    merged line stays within BOW of the wall (a front that follows a bend of its street is several faces, or its shops
    would stand inside the wall).
    Each face: a, c (end points in ring order), length, unit direction d (a -> c) and outward normal n."""
    n = len(ring)
    if n < 3:
        return []
    edges = []
    for i in range(n):
        a, c = ring[i], ring[(i + 1) % n]
        L = math.hypot(c[0] - a[0], c[1] - a[1])
        if L > 1e-6:
            edges.append((a, c, (c[0] - a[0]) / L, (c[1] - a[1]) / L))
    if not edges:
        return []
    cosT = math.cos(math.radians(tol_deg))
    # start at an edge that turns from its predecessor, so a merged run never wraps across the start
    start = 0
    for i in range(len(edges)):
        p, e = edges[i - 1], edges[i]
        if p[2] * e[2] + p[3] * e[3] < cosT:
            start = i
            break
    order = edges[start:] + edges[:start]
    out = []
    cur = None
    for a, c, dx, dz in order:
        if cur is not None:
            cdx, cdz = c[0] - cur["a"][0], c[1] - cur["a"][1]
            cl = math.hypot(cdx, cdz)
            if cl > 1e-6 and dx * cur["d"][0] + dz * cur["d"][1] >= cosT and (cdx / cl) * dx + (cdz / cl) * dz >= cosT:
                ax, az = cur["a"]
                if all(abs((x - ax) * cdz - (z - az) * cdx) / cl <= BOW for x, z in [*cur["via"], a]):
                    cur["via"].append(a)
                    cur["c"] = c
                    continue
            out.append(cur)
        cur = {"a": a, "c": c, "d": (dx, dz), "via": []}
    if cur is not None:
        out.append(cur)
    for f in out:
        dx, dz = f["c"][0] - f["a"][0], f["c"][1] - f["a"][1]
        L = math.hypot(dx, dz)
        f["length"] = L
        f["d"] = (dx / L, dz / L)
        # CCW seen from above (x east, z south) is clockwise in plain (x, z) axes: the outside is on the
        # left of travel there, (-dz, dx)
        f["n"] = (-f["d"][1], f["d"][0])
    return out


def project(f: dict, x: float, z: float) -> tuple[float, float]:
    """(t along the face from a, signed distance in front of it) of a point."""
    px, pz = x - f["a"][0], z - f["a"][1]
    return px * f["d"][0] + pz * f["d"][1], px * f["n"][0] + pz * f["n"][1]


def partition(items: list[dict], length: float, margin: float = 0.35, min_w: float = 2.6) -> list[dict]:
    """Shares a face between the shops on it. items: {"t": position along the face, "w": wanted width, ...};
    returns the kept items with s0, s1 (metres from the face start), sorted along the face. Each shop keeps
    to the half-way points to its neighbours and to the face (less a margin at the corners); shops left with
    less than min_w are dropped; gaps under 1.2 m between neighbours are closed."""
    its = sorted(items, key=lambda it: it["t"])
    out = []
    for i, it in enumerate(its):
        lo = margin if i == 0 else max(margin, (its[i - 1]["t"] + it["t"]) / 2)
        hi = length - margin if i == len(its) - 1 else min(length - margin, (it["t"] + its[i + 1]["t"]) / 2)
        if hi - lo < min_w:
            continue
        w = min(it["w"], hi - lo)
        s0 = min(max(it["t"] - w / 2, lo), hi - w)
        out.append({**it, "s0": s0, "s1": s0 + w, "lo": lo, "hi": hi})
    # a dropped shop leaves room: let neighbours take their half-way limits again from the kept list
    for i in range(len(out) - 1):
        a, b = out[i], out[i + 1]
        gap = b["s0"] - a["s1"]
        if 0 < gap < 1.2:
            m = (a["s1"] + b["s0"]) / 2
            a["s1"] = m
            b["s0"] = m
    for it in out:
        it.pop("lo", None)
        it.pop("hi", None)
    return out


def front_range(shops: list[dict], length: float, margin: float = 0.35, reach: float = 5.0) -> tuple[float, float]:
    """The face's shop-front span: first shop to last, run on to a corner closer than `reach`."""
    s0 = min(s["s0"] for s in shops)
    s1 = max(s["s1"] for s in shops)
    if s0 - margin < reach:
        s0 = margin
    if length - margin - s1 < reach:
        s1 = length - margin
    return s0, s1


# ---------------------------------------------------------------- addresses

def number(s) -> int | None:
    m = re.match(r"\s*(\d+)", str(s or ""))
    return int(m.group(1)) if m else None


class Addresses:
    """Where a house number is: the mapped ones, and between two of them on the same side of the street."""

    def __init__(self, osm):
        self.at: dict[str, dict[int, tuple[float, float]]] = defaultdict(dict)
        pts = [(ft.tags, ft.geom) for ft in osm.points(lambda t: "addr:housenumber" in t and "addr:street" in t)]
        pts += [(ft.tags, ft.geom.representative_point()) for ft in osm.areas(lambda t: "addr:housenumber" in t and "addr:street" in t)]
        for t, g in pts:
            for part in re.split(r"[;,]", t["addr:housenumber"]):
                n = number(part)
                if n is not None:
                    self.at[t["addr:street"]].setdefault(n, (g.x, g.y))

    def find(self, street: str, no) -> tuple[float, float] | None:
        n, at = number(no), self.at.get(street, {})
        if n is None or not at:
            return None
        if n in at:
            return at[n]
        side = sorted(k for k in at if k % 2 == n % 2)
        lo, hi = [k for k in side if k < n], [k for k in side if k > n]
        if not lo or not hi or hi[0] - lo[-1] > 60:
            return None
        (ax, az), (bx, bz), t = at[lo[-1]], at[hi[0]], (n - lo[-1]) / (hi[0] - lo[-1])
        return ax + (bx - ax) * t, az + (bz - az) * t


# ---------------------------------------------------------------- bake

def bake_shops(osm, bounds, kept, plist, log=print, plan: dict | None = None) -> tuple[dict, dict]:
    """
    kept: baked buildings (index, poly); plist: path lines (kind, line, name); plan: fronts.json. Returns (shops json,
    report).
    """
    plan = F.load_fronts() if plan is None else plan
    minx, maxx, minz, maxz = bounds
    box = shapely.box(minx, minz, maxx, maxz)
    polys = [b.poly for b in kept]
    tree = shapely.STRtree(polys)
    roads = [p for p in plist if p["kind"] in ("road", "major")]
    peds = [p for p in plist if p["kind"] == "footway" and p.get("name") and p.get("hw") == "pedestrian"]
    road_tree = shapely.STRtree([p["line"] for p in roads])
    ped_tree = shapely.STRtree([p["line"] for p in peds]) if peds else None
    rep: dict = {"skipped": defaultdict(int)}

    feats = []
    wanted = lambda t: category(t) is not None or vacant(t)  # noqa: E731
    for ft in osm.points(wanted):
        feats.append((ft.id, ft.tags, ft.geom, None))
    for ft in osm.areas(wanted):
        bid = ft.id if "building" in ft.tags else None
        feats.append((ft.id, ft.tags, ft.geom.representative_point(), bid))
    by_id = {b.id: b for b in kept}
    feats = correct(feats, plan.get("tenants", []), osm, box, rep)

    face_cache: dict[int, list] = {}

    def faces_of(b):
        if b.index not in face_cache:
            ring, _ = footprint_ccw_from_above(b.poly)
            fs = []
            for f in faces(ring):
                if f["length"] < 3.0:
                    continue
                mx, mz = (f["a"][0] + f["c"][0]) / 2, (f["a"][1] + f["c"][1]) / 2
                q = Point(mx + f["n"][0] * 2.0, mz + f["n"][1] * 2.0)
                # another building right in front: a party wall or an alley, not a street front
                if any(i != b.index and kept[i].poly.distance(q) < 0.3 for i in tree.query(q.buffer(0.5))):
                    continue
                street = None
                gap = 99.0
                ri = int(road_tree.nearest(q))
                rl = roads[ri]["line"]
                d = rl.distance(q)
                if d <= 24.0:
                    p = rl.interpolate(rl.project(q))
                    vx, vz = p.x - mx, p.y - mz
                    vl = math.hypot(vx, vz) or 1.0
                    if (vx * f["n"][0] + vz * f["n"][1]) / vl > 0.35:
                        street = roads[ri].get("name") or "unnamed road"
                        gap = d + 2.0 - roads[ri].get("width", 10.0) / 2
                if street is None and ped_tree is not None:
                    pi = int(ped_tree.nearest(q))
                    if peds[pi]["line"].distance(q) <= 10.0:
                        street = peds[pi]["name"]
                        gap = peds[pi]["line"].distance(q) + 2.0
                if street is None and PLAZA >= d > 24.0:  # across a square, with nothing but a kiosk or a station entrance between
                    p = rl.interpolate(rl.project(q))
                    see = LineString([q, p])
                    if ((p.x - mx) * f["n"][0] + (p.y - mz) * f["n"][1]) / math.hypot(p.x - mx, p.y - mz) > 0.7 and not any(
                            i != b.index and kept[i].poly.area > 150.0 and kept[i].poly.intersects(see) for i in tree.query(see)):
                        street, gap = roads[ri].get("name") or "unnamed road", d
                if street is None:
                    continue
                fs.append({**f, "street": street, "gap": gap})
            face_cache[b.index] = fs
        return face_cache[b.index]

    cands = []
    for fid, tags, pt, bid in feats:
        if not box.contains(pt):
            continue
        cat = category(tags) or "vacant"
        if not ground_floor(tags):
            rep["skipped"]["upperFloor"] += 1
            continue
        host = by_id.get(bid) if bid else None
        if host is None:
            hits = [kept[i] for i in tree.query(pt, predicate="intersects")]
            if hits:
                host = min(hits, key=lambda b: b.poly.area)
            else:
                i = int(tree.nearest(pt))
                if kept[i].poly.distance(pt) <= 10.0:
                    host = kept[i]
        if host is None:
            rep["skipped"]["noBuilding"] += 1
            continue
        if host.tags.get("building") in CAMPUS_TYPES and (not tags.get("addr:street") or cat == "vacant" or tags.get("amenity") == "theatre"):
            # dining halls, stadium stands and campus cafés open onto plazas and concourses, not streets
            rep["skipped"]["campusBuilding"] += 1
            continue
        fs = faces_of(host)
        if not fs:
            rep["skipped"]["noStreetFace"] += 1
            continue
        want = (tags.get("addr:street") or "").lower()
        best, best_s = None, 1e9
        for k, f in enumerate(fs):
            t, off = project(f, pt.x, pt.y)
            tc = min(max(t, 0.0), f["length"])
            d = math.hypot(t - tc, off)
            s = d + (0.0 if want and f["street"].lower() == want else 12.0 if want else 0.0)
            if s < best_s:
                best, best_s = (k, tc, d), s
        k, tc, d = best
        if d > 26.0:
            rep["skipped"]["deepInside"] += 1
            continue
        w = VACANT_WIDTH if cat == "vacant" else tags.get("width_m") or BIG.get(tags.get("shop"), WIDTH[cat])
        cands.append({"id": fid, "tags": tags, "cat": cat, "b": host.index, "face": k, "t": tc, "w": w,
                      "x": pt.x, "z": pt.y})

    # duplicates: the same name within 25 m (a node and an area, or two mappings of one shop)
    cands.sort(key=lambda c: (c["cat"] == "vacant", "tnw".find(c["id"][0]), c["id"]))
    kept_c: list[dict] = []
    for c in cands:
        if c["cat"] == "vacant":  # an empty unit, unless something is mapped in it
            if any(o["b"] == c["b"] and o["face"] == c["face"] and abs(o["t"] - c["t"]) < 2.0 for o in kept_c):
                continue
            kept_c.append(c)
            continue
        nm = norm_name(c["tags"]["name"])
        if any(norm_name(o["tags"]["name"]) == nm and math.hypot(o["x"] - c["x"], o["z"] - c["z"]) < 25 for o in kept_c):
            rep["skipped"]["duplicate"] += 1
            continue
        kept_c.append(c)

    def face_ahead(b, key):
        """A face fronts.json names that is not on its street by the rule above (a corner lot, whose wall is nearer to
        the other street, or a wall seen over a side street): the longest that has that street ahead of it."""
        street, _, which = key.partition("|")
        if which.isdigit():
            return None
        ring, _ = footprint_ccw_from_above(b.poly)
        taken = {(f["a"], f["c"]) for f in faces_of(b)}
        lines = [p["line"] for p in roads if p.get("name") == street]
        found = []
        for f in faces(ring):
            if f["length"] < 3.0 or (f["a"], f["c"]) in taken:
                continue
            q = Point((f["a"][0] + f["c"][0]) / 2 + f["n"][0], (f["a"][1] + f["c"][1]) / 2 + f["n"][1])
            if any(i != b.index and kept[i].poly.distance(q) < 0.3 for i in tree.query(q.buffer(0.5))):
                continue  # a party wall; one seen past the house next door is close to it, and still seen
            for rl in lines:
                d = rl.distance(q)
                p = rl.interpolate(rl.project(q))
                if 0.0 < d <= PLAZA and ((p.x - q.x) * f["n"][0] + (p.y - q.y) * f["n"][1]) / d > 0.7:
                    found.append({**f, "street": street, "gap": d})
                    break
        k = pick_face(found, key)
        if k is None:
            return None
        faces_of(b).append(found[k])
        return len(faces_of(b)) - 1

    # Faces described in fronts.json: their units replace what the map has on them.
    described: dict[tuple[int, int], dict] = {}
    for bid, e in plan.get("buildings", {}).items():
        b = by_id.get(bid)
        if b is None:
            rep["skipped"]["describedMissing"] += 1
            continue
        for key, face in e.get("faces", {}).items():
            if key.startswith("|"):
                continue  # a wall no street runs past: pieces only, no shops
            k = pick_face(faces_of(b), key)
            if k is None:
                k = face_ahead(b, key)
            if k is None:
                log(f"  shops: fronts.json: {bid} has no face on {key}")
                continue
            described[(b.index, k)] = face

    groups = defaultdict(list)
    for c in kept_c:
        groups[(c["b"], c["face"])].append(c)
    fronts, shops = [], []
    known: dict[str, list] = defaultdict(list)  # everything mapped in a building, for the units of its described faces
    for c in kept_c:
        if c["cat"] != "vacant":
            known[c["b"]].append(c)
    per_street: dict[str, int] = defaultdict(int)
    mapped: dict[str, int] = defaultdict(int)
    for c in kept_c:
        if c["cat"] != "vacant" and c["id"][0] != "t":  # counted as the map has it: corrections do not make a shopping street
            mapped[faces_of(kept[c["b"]])[c["face"]]["street"]] += 1
    commercial = {st for st, n in mapped.items() if n >= COMMERCIAL_MIN}

    def add_shop(p, f, fi, s0):
        t = p["tags"]
        key = stable_key(p["id"])
        bg, fg, sig = colours(t["name"], t.get("brand"), p["cat"], key)
        aw = AWNING.get(p["cat"])
        e = {"name": t["name"], "cat": p["cat"], "f": fi, "s0": _r(p["s0"] - s0), "s1": _r(p["s1"] - s0),
             "bg": p.get("bg", bg), "fg": p.get("fg", fg), "key": key % 100000}
        if sig and "bg" not in p:
            e["brand"] = 1
        if p.get("awning") is not None:
            e["aw"], e["awn"] = p["awning"], 1
        elif aw:
            e["aw"] = bg if sig else aw[(key >> 3) % len(aw)]
        hrs = parse_hours(t.get("opening_hours"))
        if hrs is not None:
            e["hours"] = hrs
        elif t.get("opening_hours"):
            rep["skipped"]["hoursUnread"] += 1
        if t.get("outdoor_seating") == "yes":
            e["seats"] = 1
        shops.append(e)
        per_street[f["street"]] += 1

    sourced: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for (bi, k), face in sorted(described.items(), key=lambda kv: kv[0]):
        f = faces_of(kept[bi])[k]
        rep.setdefault("described", {})[f"{kept[bi].id} {f['street']}"] = _r(f["length"], 1)
        if not face.get("units"):
            continue
        want = sum(u["w"] for u in face["units"])
        s, at, store = 0.0, 0.0, object()
        for u in face["units"]:
            s0, s = s, s + u["w"] * f["length"] / want
            own = {**face.get("store", {}), **u.get("store", {})}
            if own != store:  # another way of building the shop fronts: another run of them
                at, store, fi = s0, own, len(fronts)
                fronts.append({"b": bi, "a": [_r(f["a"][i] + f["d"][i] * at) for i in (0, 1)], "c": None, "n": [_r(v, 4) for v in f["n"]],
                               "street": f["street"], **({"style": F.store_style(own)} if own else {})})
            fronts[fi]["c"] = [_r(f["a"][i] + f["d"][i] * s) for i in (0, 1)]
            s0, s1 = s0 - at, s - at
            if u.get("name") is None:
                kind = EMPTY if u.get("vacant") else LOBBY if u.get("lobby") else WALL if u.get("wall") else QUIET
                sourced[f["street"]][0] += s1 - s0 if kind != QUIET else 0
                fronts[fi].setdefault("units", []).append([_r(s0), _r(s1), kind])
                continue
            sourced[f["street"]][0] += s1 - s0
            nm = norm_name(u.get("was") or u["name"])
            hit = next((c for c in known[bi] if norm_name(c["tags"]["name"]) == nm), None)
            tags = {**(hit["tags"] if hit and not u.get("was") else {}), "name": u["name"]}
            cat = u.get("cat") or (hit["cat"] if hit else None)
            if cat not in CATEGORIES:
                raise ValueError(f"fronts.json: {kept[bi].id}: {u['name']}: category {cat!r}")
            p = {"id": hit["id"] if hit and not u.get("was") else f"t{kept[bi].id}{u['name']}", "tags": tags, "cat": cat, "s0": s0, "s1": s1}
            for q in ("bg", "fg", "awning"):
                if u.get(q) is not None:
                    p[q] = F.hex_(u[q])
            add_shop(p, f, fi, 0.0)
    taken = {norm_name(u["name"]) + str(bi) for (bi, _), face in described.items() for u in face.get("units", ()) if u.get("name")}
    taken |= {norm_name(u["was"]) + str(bi) for (bi, _), face in described.items() for u in face.get("units", ()) if u.get("was")}
    for (bi, k) in sorted(groups):
        if (bi, k) in described and described[(bi, k)].get("units"):
            continue
        groups[(bi, k)] = [c for c in groups[(bi, k)] if c["cat"] == "vacant" or norm_name(c["tags"]["name"]) + str(bi) not in taken]
        if not any(c["cat"] != "vacant" for c in groups[(bi, k)]) and faces_of(kept[bi])[k]["street"] not in commercial:
            continue  # an empty shop by itself on a street of houses
        f = faces_of(kept[bi])[k]
        parts = partition(groups[(bi, k)], f["length"])
        rep["skipped"]["crowded"] += len(groups[(bi, k)]) - len(parts)
        if not parts:
            continue
        # on a shopping street the whole ground floor of the wall is shop front (gaps become unnamed units)
        whole = f["street"] in commercial and f["gap"] <= PLAIN_GAP
        s0, s1 = front_range(parts, f["length"], reach=1e9 if whole else 5.0)
        fi = len(fronts)
        a, d = f["a"], f["d"]
        fronts.append({"b": bi, "a": [_r(a[0] + d[0] * s0), _r(a[1] + d[1] * s0)],
                       "c": [_r(a[0] + d[0] * s1), _r(a[1] + d[1] * s1)], "n": [_r(f["n"][0], 4), _r(f["n"][1], 4)],
                       "street": f["street"]})
        if (bi, k) in described and described[(bi, k)].get("store"):
            fronts[-1]["style"] = F.store_style(described[(bi, k)]["store"])
        for p in parts:
            sourced[f["street"]][0] += p["s1"] - p["s0"]
            if p["cat"] == "vacant":
                fronts[-1].setdefault("units", []).append([_r(p["s0"] - s0), _r(p["s1"] - s0), EMPTY])
            else:
                add_shop(p, f, fi, s0)
    # Unnamed fronts: OSM maps only part of the businesses on a shopping street. Street-facing walls close to the kerb
    # on a street with at least COMMERCIAL_MIN mapped shops, within reach of one of them, get a plain front (no name:
    # the game draws closed windows and lobby doors), unless the assessor's rolls say people live there.
    near: dict[str, list] = defaultdict(list)
    for c in kept_c:
        f = faces_of(kept[c["b"]])[c["face"]]
        if c["cat"] != "vacant":
            near[f["street"]].append((c["x"], c["z"]))
    plain = defaultdict(int)
    for b in kept:
        if b.tags.get("building") in NO_FRONT_TYPES or b.tags.get("building") in CAMPUS_TYPES:
            continue
        if b.tags.get("amenity") in ("place_of_worship", "school", "library", "parking"):
            continue
        if lived_in(b):
            rep["skipped"]["homes"] = rep["skipped"].get("homes", 0) + 1
            continue
        for k, f in enumerate(faces_of(b)):
            if (b.index, k) in groups or (b.index, k) in described or f["street"] not in commercial or f["length"] < 5.0 or f["gap"] > PLAIN_GAP:
                continue
            mx, mz = (f["a"][0] + f["c"][0]) / 2, (f["a"][1] + f["c"][1]) / 2
            if min((math.hypot(mx - x, mz - z) for x, z in near[f["street"]]), default=1e9) > PLAIN_REACH:
                continue
            a, d, m = f["a"], f["d"], 0.35
            fronts.append({"b": b.index, "a": [_r(a[0] + d[0] * m), _r(a[1] + d[1] * m)],
                           "c": [_r(f["c"][0] - d[0] * m), _r(f["c"][1] - d[1] * m)],
                           "n": [_r(f["n"][0], 4), _r(f["n"][1], 4)], "street": f["street"], "plain": 1})
            plain[f["street"]] += 1
    facades = []
    for bid, e in plan.get("buildings", {}).items():
        b = by_id.get(bid)
        for key, face in e.get("faces", {}).items() if b is not None else ():
            fs = faces_of(b) if not key.startswith("|") else [{**f, "street": ""} for f in faces(footprint_ccw_from_above(b.poly)[0])]
            k = pick_face(fs, key)
            if k is None or not face.get("parts"):
                if k is None and key.startswith("|"):
                    log(f"  shops: fronts.json: {bid} has no wall {key}")
                continue
            f = fs[k]
            facades.append({"b": b.index, "a": [_r(v) for v in f["a"]], "c": [_r(v) for v in f["c"]], "n": [_r(v, 4) for v in f["n"]],
                            **({"clear": 1} if face.get("clear") else {}), **F.build_face(f["length"], wall_height(b, f), face["parts"])})
    for f in fronts:
        sourced[f["street"]][1] += math.dist(f["a"], f["c"])
    rep["sourced"] = {st: [_r(a, 0), _r(b, 0)] for st, (a, b) in sorted(sourced.items(), key=lambda kv: -kv[1][1])}
    rep["facades"] = len(facades)
    rep["emptyUnits"] = sum(1 for f in fronts for u in f.get("units", ()) if u[2] == EMPTY)
    rep["plainFronts"] = dict(sorted(plain.items(), key=lambda kv: -kv[1]))
    rep["skipped"] = dict(rep["skipped"])
    rep["count"] = len(shops)
    rep["fronts"] = len(fronts)
    rep["withHours"] = sum(1 for s in shops if "hours" in s)
    rep["signature"] = sum(1 for s in shops if s.get("brand"))
    rep["perStreet"] = dict(sorted(per_street.items(), key=lambda kv: -kv[1]))
    rep["categories"] = dict(sorted(defaultdict(int, {c: sum(1 for s in shops if s["cat"] == c) for c in CATEGORIES}).items(), key=lambda kv: -kv[1]))
    log(f"  shops: {len(shops)} on {len(fronts)} fronts, {rep['emptyUnits']} empty units, {len(facades)} described walls; "
        f"{rep['perStreet']}; unnamed fronts {rep['plainFronts']}")
    return {"fronts": fronts, "list": shops, **({"facades": facades} if facades else {})}, rep


def lived_in(b) -> bool:
    """A building the assessor's rolls (lots.py) have as homes only, with no shop mapped in it."""
    return getattr(b, "use", "")[:2] in HOMES and b.tags.get("building") not in ("retail", "commercial", "supermarket", "kiosk")


def wall_height(b, f) -> float:
    """Height of the wall at a face: of the mass behind it, on a building of several."""
    q = Point((f["a"][0] + f["c"][0]) / 2 - f["n"][0] * 1.0, (f["a"][1] + f["c"][1]) / 2 - f["n"][1] * 1.0)
    for z in getattr(b, "zones", ()) or ():
        if z.poly.distance(q) < 0.1 and not getattr(z, "lo", None):
            return z.eave - b.base
    return b.eave - b.base


def pick_face(fs: list[dict], key: str) -> int | None:
    """The face of a building a fronts.json key names: the longest one on that street; 'Street|2' the second longest,
    'Street|n' / 's' / 'e' / 'w' the longest that looks that way ('|s2' the second longest). Without a street ('|s') the
    walls of a yard count too."""
    street, _, which = key.partition("|")
    ks = sorted((k for k, f in enumerate(fs) if f["street"] == street), key=lambda k: -fs[k]["length"])
    if which[:1] in ("n", "s", "e", "w"):
        d = {"n": (0, -1), "s": (0, 1), "e": (1, 0), "w": (-1, 0)}[which[0]]
        ks = [k for k in ks if fs[k]["n"][0] * d[0] + fs[k]["n"][1] * d[1] > 0.7][int(which[1:] or 1) - 1:]
    elif which:
        ks = ks[int(which) - 1:]
    return ks[0] if ks else None


def correct(feats: list, tenants: list[dict], osm, box, rep) -> list:
    """Puts the corrections of fronts.json to what the map has: an entry names an address and either who is there now
    (`name`, `cat`) or who is gone (`closed`); `was` is the name the map still has."""
    if not tenants:
        return feats
    adr = Addresses(osm)
    gone: dict[str, set] = defaultdict(set)
    out, added = [], 0
    for t in tenants:
        st, n = t["st"], number(t["no"])
        for k in ("closed", "was"):
            for nm in [t[k]] if isinstance(t.get(k), str) else t.get(k, []):
                gone[norm_name(nm)].add((st, n))
    for ft in feats:
        fid, tags, pt, _ = ft
        hits = gone.get(norm_name(tags.get("name", "")))
        if hits and category(tags) is not None:
            a = number(tags.get("addr:housenumber"))
            if any(a is None or (tags.get("addr:street") == st and abs(a - n) <= 12) for st, n in hits):
                rep["skipped"]["gone"] += 1
                # the unit stays, empty, until the entry says who came
                out.append((fid, {"disused:shop": "yes", "addr:street": tags.get("addr:street", "")}, pt, None))
                continue
        out.append(ft)
    here = {(norm_name(f[1].get("name", "")), f[1].get("addr:street")) for f in out}
    for t in tenants:
        if not t.get("name"):
            continue
        if (norm_name(t["name"]), t["st"]) in here:
            rep["skipped"]["alreadyMapped"] += 1
            continue
        at = t.get("at") or adr.find(t["st"], t["no"])
        if at is None or not box.contains(Point(*at)):
            rep["skipped"]["noAddress"] += 1
            continue
        kind = {"shop": "yes"} if t["cat"] not in CAT_TAG else CAT_TAG[t["cat"]]
        out.append((f"t{t['st']}{t['no']}{t['name']}", {**kind, "name": t["name"], "addr:street": t["st"], "addr:housenumber": str(t["no"]),
                                                        **({"width_m": t["w"]} if t.get("w") else {})}, Point(*at), None))
        added += 1
    rep["tenantsAdded"] = added
    return out
