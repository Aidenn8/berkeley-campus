"""What kind each tree is.

Three sources, best first:
  surveyed   the City of Berkeley street-tree inventory (2013) and trees tagged in OSM: species and trunk position
  curated    pipeline/trees.json: campus stands and single trees with a published source each
  guessed    everything else, from how the crown looks in the aerial (four bands) and the lidar (height, width, profile,
             how pulses split): a linear discriminant trained on the surveyed and curated trees, plus a prior by place

Kinds are the game's tree models and foliage colours (SPECIES in src/data/types.ts), not botany: `maple` is every tree that
turns red or orange, `ginkgo` every one that turns yellow.
"""
import json
import struct
import zipfile
from collections import Counter

import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import Point, Polygon

from . import config
from .fetch import cached
from .geo import Frame

KINDS = ["oak", "redwood", "eucalyptus", "palm", "plane", "pine", "broadleaf", "cedar", "stonePine", "fanPalm",
         "evergreen", "sweetgum", "ginkgo", "maple", "dawnRedwood", "poplar"]
ID = {k: i for i, k in enumerate(KINDS)}
STREET_PLANE = len(KINDS)  # SPECIES.streetPlane: how a plane outside the campus is written, where they are not cut back every winter
PATH = config.PIPELINE / "trees.json"

# Genus (or genus + species, which wins) -> kind.
GENUS = {
    "Quercus": "broadleaf", "Quercus agrifolia": "oak", "Quercus ilex": "oak", "Quercus suber": "oak", "Quercus virginiana": "oak",
    "Quercus wislizeni": "oak", "Quercus chrysolepis": "oak",
    "Sequoia": "redwood", "Sequoiadendron": "redwood", "Calocedrus": "redwood", "Chamaecyparis": "redwood", "Thuja": "redwood",
    "Abies": "redwood", "Picea": "redwood", "Pseudotsuga": "redwood", "Cryptomeria": "redwood", "Araucaria": "redwood",
    "Metasequoia": "dawnRedwood", "Taxodium": "dawnRedwood",
    "Cedrus": "cedar", "Pinus": "pine", "Pinus pinea": "stonePine",
    "Cupressus": "pine", "Hesperocyparis": "pine", "Juniperus": "pine", "Casuarina": "pine",
    "Eucalyptus": "eucalyptus", "Corymbia": "eucalyptus",
    "Phoenix": "palm", "Syagrus": "palm", "Butia": "palm", "Archontophoenix": "palm", "Jubaea": "palm",
    "Washingtonia": "fanPalm", "Trachycarpus": "fanPalm", "Brahea": "fanPalm", "Livistona": "fanPalm", "Cordyline": "fanPalm",
    "Platanus": "plane",
    "Liquidambar": "sweetgum", "Ginkgo": "ginkgo", "Betula": "ginkgo", "Liriodendron": "ginkgo", "Populus": "broadleaf", "Populus nigra": "poplar",
    # yellow too, but not for long: taken as dull or half bare on the game's day, like the other deciduous trees
    "Gleditsia": "broadleaf", "Celtis": "broadleaf", "Koelreuteria": "broadleaf", "Robinia": "broadleaf", "Morus": "broadleaf", "Salix": "broadleaf",
    "Pistacia": "maple", "Acer": "maple", "Pyrus": "maple", "Pyrus kawakamii": "evergreen", "Triadica": "maple", "Sapium": "maple", "Lagerstroemia": "maple", "Nyssa": "maple",
    "Parrotia": "maple", "Cotinus": "maple", "Rhus": "maple", "Rhus lancea": "evergreen", "Fagus": "maple",
    "Ulmus parvifolia": "evergreen",  # keeps its leaves until midwinter (rhs.org.uk, plant 21508)
    "Fraxinus": "broadleaf", "Ulmus": "broadleaf", "Zelkova": "broadleaf", "Tilia": "broadleaf", "Prunus": "broadleaf", "Juglans": "broadleaf",
    "Malus": "broadleaf", "Crataegus": "broadleaf", "Aesculus": "broadleaf", "Catalpa": "broadleaf", "Jacaranda": "broadleaf", "Carya": "broadleaf",
    "Alnus": "broadleaf", "Paulownia": "broadleaf", "Ailanthus": "broadleaf", "Cercis": "broadleaf", "Tipuana": "broadleaf", "Albizia": "broadleaf",
    "Cinnamomum": "evergreen", "Magnolia": "evergreen", "Pittosporum": "evergreen", "Olea": "evergreen", "Umbellularia": "evergreen", "Laurus": "evergreen",
    "Ligustrum": "evergreen", "Podocarpus": "evergreen", "Afrocarpus": "evergreen", "Arbutus": "evergreen", "Acacia": "evergreen", "Schinus": "evergreen",
    "Eriobotrya": "evergreen", "Ficus": "evergreen", "Melaleuca": "evergreen", "Callistemon": "evergreen", "Tristaniopsis": "evergreen", "Lophostemon": "evergreen",
    "Tristania": "evergreen", "Maytenus": "evergreen", "Photinia": "evergreen", "Prunus ilicifolia": "evergreen", "Prunus caroliniana": "evergreen",
    "Magnolia x": "broadleaf", "Grevillea": "evergreen", "Metrosideros": "evergreen", "Citrus": "evergreen", "Ceratonia": "evergreen", "Crinodendron": "evergreen",
    "Geijera": "evergreen", "Brachychiton": "evergreen", "Michelia": "evergreen", "Dodonaea": "evergreen", "Arecaceae": "palm", "Persea": "evergreen",
}
ENGLISH = {"plane": "plane", "sycamore": "plane", "live oak": "oak", "redwood": "redwood", "sequoia": "redwood", "cypress": "pine", "cedar": "cedar",
           "pine": "pine", "palm": "palm", "ginkgo": "ginkgo", "eucalyptus": "eucalyptus", "blue gum": "eucalyptus", "bay": "evergreen", "olive": "evergreen",
           "magnolia": "evergreen", "maple": "maple", "beech": "maple", "buckeye": "broadleaf", "oak": "oak", "elm": "broadleaf"}


def kind_of(name: str) -> str | None:
    """Kind of a botanical name ('Quercus agrifolia', 'Platanus x hispanica'), or None."""
    w = name.replace("×", "x").split()
    if not w:
        return None
    g = w[0].capitalize()
    return GENUS.get(f"{g} {w[1].lower()}") if len(w) > 1 and f"{g} {w[1].lower()}" in GENUS else GENUS.get(g)


def osm_kind(tags: dict) -> str | None:
    for k in ("species", "taxon", "genus"):
        if tags.get(k):
            s = kind_of(str(tags[k]))
            if s:
                return s
    s = " ".join(str(tags.get(k, "")) for k in ("species:en", "taxon:en", "genus:en", "name", "species", "taxon")).lower()
    return next((v for k, v in ENGLISH.items() if k in s), None)


# City of Berkeley street trees, surveyed 2013 by Arborwell for the city (CAL FIRE grant); public copy at the UC Berkeley Library.
CITY_URL = "https://spatial.lib.berkeley.edu/maps/berkeley-ark28722-s7gq2s/data/original/data.zip"


def city_inventory(frame: Frame, box) -> list[dict]:
    """Living street trees in box (x0, x1, z0, z1): x, z, kind, name, dbh (m). [] when the download is not available."""
    try:
        p = cached(CITY_URL, "city_trees_2013/data.zip")
        z = zipfile.ZipFile(p)
        b = z.read(next(n for n in z.namelist() if n.lower().endswith(".dbf")))
    except (RuntimeError, FileNotFoundError, StopIteration, zipfile.BadZipFile) as e:
        print(f"  city tree inventory not available ({e}): species will be guessed on the streets")
        return []
    n, head, rec = struct.unpack("<IHH", b[4:12])
    cols, off, at = {}, 1, 32
    while b[at] != 0x0D:
        cols[b[at:at + 11].split(b"\0")[0].decode()] = (off, b[at + 16])
        off += b[at + 16]
        at += 32
    out = []
    for i in range(n):
        r = b[head + i * rec:head + (i + 1) * rec]
        g = lambda k: r[cols[k][0]:cols[k][0] + cols[k][1]].decode("latin1").strip()  # noqa: B023
        if r[:1] == b"*" or g("ICON_TYPE") != "T":
            continue
        try:
            lat, lon = float(g("Latitude")), float(g("Longitude"))
        except ValueError:
            continue
        if not (config.SOUTH - 0.003 < lat < config.NORTH + 0.003 and config.WEST - 0.003 < lon < config.EAST + 0.003):
            continue
        x, zz = (float(v) for v in frame.lonlat_to_xz(lon, lat))
        if not (box[0] <= x <= box[1] and box[2] <= zz <= box[3]):
            continue
        try:
            dbh = float(g("DBH_IN")) * 0.0254
        except ValueError:
            dbh = 0.0
        out.append({"x": x, "z": zz, "kind": kind_of(g("SPECIES")), "name": g("SPECIES"), "dbh": dbh, "src": "city"})
    return out


def curated(path=PATH) -> dict:
    """pipeline/trees.json, checked: every entry names a known kind and a listed source."""
    d = json.loads(path.read_text())
    src = d["sources"]
    for part in ("stands", "trees", "removed", "planted"):
        for e in d.get(part, []):
            if part != "removed" and e["kind"] not in ID:
                raise ValueError(f"trees.json: {part}: unknown kind {e['kind']}")
            for s in e["src"].split():
                if s not in src:
                    raise ValueError(f"trees.json: {part}: unknown source {s}")
    if set(d.get("observed", {})) - set(ID):
        raise ValueError("trees.json: observed: unknown kind")
    return d


def area_of(e: dict):
    """The ground an entry covers: `poly` (ring of x, z) or `at` + `r`."""
    return Polygon(e["poly"]) if "poly" in e else Point(e["at"]).buffer(e.get("r", 4))


def stand_kinds(x, z, h, blue, stands: list[dict]) -> np.ndarray:
    """Kind id per tree from the curated stands, -1 where none applies; later stands win. `only: blue` takes just the
    pale blue-grey conifers of a stand (Atlas cedars stand out in the aerial)."""
    out = np.full(len(x), -1, np.int16)
    for s in stands:
        m = shapely.contains_xy(area_of(s), x, z) & (h >= s.get("min", 0)) & (h <= s.get("max", 99))
        if s.get("only") == "blue":
            m &= blue
        out[m] = ID[s["kind"]]
    return out


# ---------------------------------------------------------------------------------------------------------------------
# Crown measurements

FEATURES = ["red", "green", "blue", "nir", "ndvi", "g/r", "b/g", "n/g", "texture", "texture nir", "log h", "log r", "h/r",
            "top", "middle", "edge", "low share", "under share", "mid share", "top share", "split share", "intensity", "roughness"]


def owners(shape, c, r, R, mask) -> tuple[np.ndarray, np.ndarray]:
    """Which crown each 0.5 m cell belongs to (index + 1, 0 = none) and how far out in it the cell is (1 = the edge)."""
    best = np.full(shape, 9.0, np.float32)
    own = np.zeros(shape, np.int32)
    for i, (a, b, q) in enumerate(zip(c, r, R * 2)):
        s = q * 1.15
        c0, c1 = max(0, int(a - s)), min(shape[1], int(a + s) + 2)
        r0, r1 = max(0, int(b - s)), min(shape[0], int(b + s) + 2)
        if c1 <= c0 or r1 <= r0:
            continue
        d = np.hypot((np.arange(c0, c1) - a)[None], (np.arange(r0, r1) - b)[:, None]) / q
        w = best[r0:r1, c0:c1]
        m = (d < w) & (d < 1.15)
        w[m] = d[m]
        own[r0:r1, c0:c1][m] = i + 1
    own[~mask] = 0
    return own, best


def measure(hag, rgbn, veg, own, rel, h, r) -> np.ndarray:
    """(trees, FEATURES). rgbn: 0.5 m, 4 bands. veg: canopy.vegetation()."""
    n = len(h) + 1
    s = np.nonzero(own.ravel())[0]
    k = own.ravel()[s]
    cnt = np.maximum(np.bincount(k, minlength=n), 1)

    def mean(v, w=k, c=cnt):
        return np.bincount(w, weights=v, minlength=n) / c

    P = rgbn.reshape(-1, 4)[s].astype(np.float64)
    br = P[:, :3].sum(1)
    mb = mean(br)
    lit = br >= mb[k]  # the sunlit half of the crown: shade depends on the hour, not on the tree
    kl = k[lit]
    cl = np.maximum(np.bincount(kl, minlength=n), 1)
    R, G, B, N = (mean(P[lit, j], kl, cl) for j in range(4))
    H, Rad = np.r_[1.0, h], np.r_[1.0, r]
    hh, rl = hag.ravel()[s] / H[k], rel.ravel()[s]
    ring = []
    for lo, hi in ((0, 0.35), (0.35, 0.65), (0.65, 1.2)):
        q = (rl >= lo) & (rl < hi)
        c = np.bincount(k[q], minlength=n)
        ring.append(np.where(c > 0, np.bincount(k[q], weights=hh[q], minlength=n) / np.maximum(c, 1), 1.0))
    W = own.shape[1]
    nz, nx = veg["multi"].shape
    cell = np.minimum(s // W // 2, nz - 1) * nx + np.minimum((s % W) // 2, nx - 1)
    bands = veg["bands"].reshape(-1, veg["bands"].shape[-1])[cell].astype(np.float64)
    up = np.array([0.1, 0.5, 1.0, 1.6, 2.5, 4.0, 6.5, 10.0, 15.0, 22.0, 32.0])[None] / H[k][:, None]
    tot = np.maximum(np.bincount(k, weights=bands.sum(1), minlength=n), 1)
    prof = [np.bincount(k, weights=(bands * ((up >= lo) & (up < hi))).sum(1), minlength=n) / tot
            for lo, hi in ((0, 0.12), (0.12, 0.35), (0.35, 0.6), (0.6, 9))]
    sd = lambda v: np.sqrt(np.maximum(mean(v * v) - mean(v) ** 2, 0))  # noqa: E731
    F = np.stack([R, G, B, N, (N - R) / np.maximum(N + R, 1), G / np.maximum(R, 1), B / np.maximum(G, 1), N / np.maximum(G, 1), sd(br) / 3, sd(P[:, 3]),
                  np.log(H), np.log(Rad), H / Rad, *ring, *prof, mean(veg["multi"].ravel()[cell]), mean(veg["inten"].ravel()[cell]) / 1e4, sd(hh)], 1)
    return F[1:].astype(np.float32)


def blue_grey(F: np.ndarray) -> np.ndarray:
    """Pale blue-grey conifers (Atlas cedar 'Glauca')."""
    r, g, b = F[:, 0], F[:, 1], F[:, 2]
    return (np.exp(F[:, 10]) > 12) & (b / np.maximum(g, 1) > 1.0) & (g / np.maximum(r, 1) > 1.02) & ((r + g + b) / 3 > 95)


# ---------------------------------------------------------------------------------------------------------------------
# The guess

class Discriminant:
    """Linear discriminant: one mean per kind, one shared (shrunk) covariance."""

    def __init__(self, F: np.ndarray, y: np.ndarray, shrink: float = 0.08):
        self.mu, self.sd = F.mean(0), F.std(0) + 1e-6
        Z = (F - self.mu) / self.sd
        self.kinds = np.unique(y)
        self.m = np.stack([Z[y == k].mean(0) for k in self.kinds])
        res = Z - self.m[np.searchsorted(self.kinds, y)]
        S = res.T @ res / max(len(Z) - len(self.kinds), 1)
        S = (1 - shrink) * S + shrink * np.eye(len(S)) * np.trace(S) / len(S)
        self.P = np.linalg.inv(S)
        self.n = np.array([(y == k).sum() for k in self.kinds])
        # rare kinds: pull the mean toward the overall mean (few samples say little)
        self.m *= (self.n / (self.n + 3.0))[:, None]

    def loglik(self, F: np.ndarray) -> np.ndarray:
        """(trees, kinds): how well each crown fits each kind, up to a constant per tree."""
        Z = (F - self.mu) / self.sd
        d = Z[:, None, :] - self.m[None]
        return -0.5 * np.einsum("nkf,fg,nkg->nk", d, self.P, d)


def held_out(F, y, x, z, prior, cell: float = 60.0, folds: int = 6) -> np.ndarray:
    """Cross-validated guesses: whole blocks of `cell` metres are left out together, as neighbours are alike."""
    g = (np.floor(x / cell).astype(int) * 7919 + np.floor(z / cell).astype(int) * 104729) % folds
    out = np.full(len(y), -1, np.int16)
    for f in range(folds):
        a, b = g != f, g == f
        if b.any():
            out[b] = guess(Discriminant(F[a], y[a]), F[b], prior[b])
    return out


def guess(d: Discriminant, F: np.ndarray, prior: np.ndarray) -> np.ndarray:
    """prior: (trees, len(KINDS)) log prior by place."""
    L = np.concatenate([d.loglik(F[i:i + 4000]) for i in range(0, len(F), 4000)]) if len(F) else np.zeros((0, len(d.kinds)))
    return d.kinds[np.argmax(L + prior[:, d.kinds], 1)].astype(np.int16) if len(F) else np.zeros(0, np.int16)


def place_prior(x, z, h, campus, hills, near_creek) -> np.ndarray:
    """Log prior per kind. Shares are rough counts of what grows where: the city inventory on the streets and in the yards,
    the book's species lists and the iNaturalist records on campus, oak and bay woodland with planted gums, pines and
    redwoods on the hill. In town 61 of the 2,723 surveyed trees are conifers; with a share of 9 % three of four conifers
    guessed among them were broad-leaved trees or palms."""
    base = {
        "town": dict(oak=14, redwood=1.3, eucalyptus=1.2, palm=0.5, plane=6, pine=0.8, broadleaf=24, cedar=0.3, stonePine=0.1, fanPalm=0.5, evergreen=22, sweetgum=6, ginkgo=3, maple=13, dawnRedwood=0.1, poplar=0.1),
        "campus": dict(oak=26, redwood=20, eucalyptus=4, palm=0.6, plane=5, pine=5, broadleaf=10, cedar=3.5, stonePine=0.4, fanPalm=0.2, evergreen=15, sweetgum=3, ginkgo=3, maple=5, dawnRedwood=0.4, poplar=0.05),
        "hills": dict(oak=42, redwood=10, eucalyptus=15, palm=0.05, plane=0.2, pine=9, broadleaf=3, cedar=0.6, stonePine=0.1, fanPalm=0.02, evergreen=19, sweetgum=0.3, ginkgo=0.3, maple=0.6, dawnRedwood=0.02, poplar=0.01),
    }
    L = np.zeros((len(x), len(KINDS)))
    for name, m in (("town", ~campus & ~hills), ("campus", campus & ~hills), ("hills", hills)):
        L[m] = np.log([base[name][k] for k in KINDS])
    i = ID
    # The few palms on campus are known; what the measurements take for one is the edge of a conifer.
    L[campus & ~hills, i["palm"]] -= 12
    L[campus & ~hills, i["fanPalm"]] -= 12
    L[near_creek, i["redwood"]] += 0.7
    L[near_creek, i["evergreen"]] += 0.3
    L[near_creek, i["maple"]] -= 1.0
    L[near_creek, i["plane"]] -= 1.0
    # Heights no local tree of the kind reaches, or never stays under.
    for k, lo, hi in (("oak", 0, 24), ("evergreen", 0, 26), ("maple", 0, 20), ("broadleaf", 0, 30), ("sweetgum", 4, 28), ("ginkgo", 0, 30), ("plane", 0, 30),
                      ("redwood", 8, 60), ("cedar", 10, 42), ("eucalyptus", 14, 99), ("pine", 6, 44), ("stonePine", 9, 22), ("dawnRedwood", 10, 34),
                      ("palm", 5, 22), ("fanPalm", 5, 32)):
        L[(h < lo) | (h > hi), i[k]] -= 12
    L[h >= 48, :] -= 30
    L[h >= 48, i["eucalyptus"]] += 60  # nothing else in the box is that tall
    return L


# Trees one would not tell apart from across the street.
FORM = {"oak": "evergreen", "evergreen": "evergreen", "redwood": "spire", "cedar": "spire", "dawnRedwood": "spire", "eucalyptus": "gum", "pine": "pine",
        "stonePine": "pine", "palm": "palm", "fanPalm": "palm", "plane": "plane", "broadleaf": "deciduous", "maple": "deciduous", "ginkgo": "deciduous",
        "sweetgum": "deciduous", "poplar": "spire"}


def report(y, p) -> dict:
    """Share right (exact kind, and form), overall and per kind, for the log and report.json."""
    c = Counter(KINDS[k] for k in y)
    form = np.array([FORM[k] for k in KINDS])
    return {"n": int(len(y)), "right": round(float((y == p).mean()), 3) if len(y) else 0, "form": round(float((form[y] == form[p]).mean()), 3) if len(y) else 0,
            "perKind": {k: round(float((p[y == ID[k]] == ID[k]).mean()), 2) for k in KINDS if c[k]}}


def nearest_tree(x, z, at) -> tuple[np.ndarray, np.ndarray]:
    return cKDTree(np.stack([x, z], 1)).query(np.asarray(at, np.float64))
