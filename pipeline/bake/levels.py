"""Raised decks, the steps up to them, footbridges, sunken courts and filled pits: ground the lidar's ground class has
wrong (pipeline/levels.json).

Two models come out. `ground` is the one-metre height grid the game draws as terrain: it stays low under the decks, whose
edges are walls a height grid cannot hold. `stand` has the decks and steps in it, for everything that asks how high the
ground is (trees, heights above ground, walks). The game lays the decks over the terrain (src/world/terraces.ts) from
GroundDetail.terraces, which `apply` also returns."""
import json
import warnings

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon

from . import config
from .grids import Grid
from .terrain import push_pull_fill, relax

LEVELS = config.PIPELINE / "levels.json"
CELL = 3.0  # spacing of a deck's level grid (m)
STEP = 2.5  # longest piece of wall (m)
DROP = 0.45  # smaller steps need no wall (m)


def load(path=LEVELS) -> dict:
    d = json.loads(path.read_text())
    for k in ("floors", "decks", "bridges", "fills"):
        for e in d[k]:
            e["poly"] = Polygon(e["ring"])
            if not e["poly"].is_valid:
                raise ValueError(f"levels.json: ring of {e['place']!r} crosses itself")
    for e in d.get("closed", []):
        e["poly"] = Polygon(e["ring"])
    for e in d["decks"]:
        e["poly"] = e["poly"].difference(shapely.union_all([f["poly"] for f in d["floors"]]))
        if e["poly"].geom_type != "Polygon" or e["poly"].interiors:
            raise ValueError(f"levels.json: a floor must cut {e['place']!r} from its edge, in one piece")
    return d


def window(poly, g: Grid, pad: float):
    """Index window of the grid round a polygon and its cell centres."""
    x0, z0, x1, z1 = poly.buffer(pad).bounds
    (i0, i1), (j0, j1) = g.index(np.array([x0, x1]), np.array([z0, z1]))
    i0, j0, i1, j1 = max(int(i0), 0), max(int(j0), 0), min(int(i1), g.nx - 1), min(int(j1), g.nz - 1)
    xs, zs = g.centers()
    return np.s_[j0:j1 + 1, i0:i1 + 1], *np.meshgrid(xs[i0:i1 + 1], zs[j0:j1 + 1])


def surface_in(e, first: np.ndarray, g: Grid) -> tuple[Grid, np.ndarray]:
    """Level of a deck or court on a coarse grid: the lidar's first surface where it lies in the given span, filled in between."""
    s, X, Z = window(e["poly"], g, 2 * CELL)
    h = first[s]
    if e["y"][0] == e["y"][1]:
        h = np.full_like(h, e["y"][0])  # the level is known
    ok = shapely.contains_xy(e["poly"].buffer(0.3), X, Z) & np.isfinite(h) & (h >= e["y"][0]) & (h <= e["y"][1])
    if ok.sum() < 4:
        raise ValueError(f"levels.json: no lidar surface between {e['y'][0]} and {e['y'][1]} m at {e['place']!r}")
    mid = float(np.median(h[ok]))  # far from any sample the level is the middle one
    lev = mid + relax(push_pull_fill(np.where(ok, np.nan_to_num(h) - mid, 0.0), ok), ok, iters=40)
    lev = ndimage.uniform_filter(ndimage.median_filter(np.clip(lev, *e["y"]), 5, mode="nearest"), 3, mode="nearest")
    w = Grid(float(X[0, 0]), float(Z[0, 0]), g.cell, X.shape[1], X.shape[0])
    c = Grid(w.x0, w.z0, CELL, int((w.nx - 1) * w.cell // CELL) + 1, int((w.nz - 1) * w.cell // CELL) + 1)
    return c, np.round(c_sample(w, lev, c), 2)


def c_sample(w: Grid, lev: np.ndarray, c: Grid) -> np.ndarray:
    xs, zs = c.centers()
    return w.sample(lev, *np.meshgrid(xs, zs))


def slope(line: LineString, r: dict, x, z):
    """Height of a flight of steps beside the points."""
    at = [line.project(Point(*q[:2])) for q in r["pts"]]
    return np.interp(shapely.line_locate_point(line, shapely.points(x, z)), at, [q[2] for q in r["pts"]])


def flight(line: LineString, r: dict) -> Polygon:
    return line.buffer(r["width"] / 2, cap_style="flat")


def treads(levels: dict) -> list[tuple[Polygon, float]]:
    """Where the flights of levels.json have steps (not on their landings), and which way they go up (degrees)."""
    out = []
    for r in levels["ramps"]:
        for (ax, az, ay), (bx, bz, by) in zip(r["pts"][:-1], r["pts"][1:]):
            run = float(np.hypot(bx - ax, bz - az))
            if abs(by - ay) > 0.15 * run:
                out.append((LineString([(ax, az), (bx, bz)]).buffer(r["width"] / 2, cap_style="flat"), float(np.degrees(np.arctan2(bz - az, bx - ax)) % 180)))
    return out


class Levels:
    def __init__(self, dtm: np.ndarray, dsm: np.ndarray, grid: Grid, footprints, levels: dict | None = None):
        """dsm: first surface on the grid twice as fine. footprints: buildings (a deck has no wall of its own there)."""
        L = self.src = load() if levels is None else levels
        self.grid = grid
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            first = np.nanmedian(dsm[: 2 * grid.nz, : 2 * grid.nx].reshape(grid.nz, 2, grid.nx, 2), axis=(1, 3))
        self.decks = [(e, *surface_in(e, first, grid)) for e in L["decks"]]
        self.ramps = [(LineString([p[:2] for p in r["pts"]]), r) for r in L["ramps"]]
        g = self.ground = dtm.astype(np.float32).copy()
        self.report = {"deckArea": round(sum(e["poly"].area for e in L["decks"])), "filled": 0}

        for e in L["fills"]:
            s, X, Z = window(e["poly"], grid, 12)
            hole = shapely.contains_xy(e["poly"], X, Z)
            v = np.full_like(g[s], e["y"]) if "y" in e else relax(push_pull_fill(np.where(hole, 0.0, g[s]), ~hole), ~hole, iters=200)
            self.report["filled"] += int((hole & (np.abs(v - g[s]) > 0.3)).sum())
            g[s] = np.where(hole, v, g[s])
        for e in L["floors"]:  # the slope at their edges lies under the deck round them, more than a cell's diagonal away
            c, lev = surface_in(e, first, grid)
            s, X, Z = window(e["poly"], grid, 3)
            g[s] = np.where(shapely.contains_xy(e["poly"].buffer(1.5), X, Z), c.sample(lev, X, Z), g[s])
        for e, c, lev in self.decks:
            s, X, Z = window(e["poly"], grid, 2)
            deck, y = shapely.contains_xy(e["poly"], X, Z), c.sample(lev, X, Z) - 0.03
            # where the ground outside is level with the deck it must not fall off towards the low ground under it
            near = lambda m: ndimage.maximum_filter(m, 3)  # noqa: E731
            rim = deck & near(~deck) & ~near(~deck & ~(g[s] > y - DROP))
            g[s] = np.where(rim, y, np.where(deck, np.minimum(g[s], y), g[s]))  # and nothing sticks out of it
        for _, r in self.ramps:  # steps start and end level with what they lead to
            for i in (0, -1):
                x, z, y = r["pts"][i]
                h = [float(c.sample(lev, x, z)) for e, c, lev in self.decks if e["poly"].distance(Point(x, z)) < 0.5] + [float(grid.sample(g, x, z))]
                near = min(h, key=lambda v: abs(v - y))
                if abs(near - y) < 0.8:
                    r["pts"][i] = [x, z, round(near, 2)]
        self.stand = g.copy()
        for e in [d[0] for d in self.decks] + [{"poly": flight(ln, r)} for ln, r in self.ramps]:
            s, X, Z = window(e["poly"], grid, 1)
            self.stand[s] = self.at(X.ravel(), Z.ravel()).reshape(X.shape)
        self.tree = shapely.STRtree(list(footprints))
        self.walls = self._walls()

    def at(self, x, z) -> np.ndarray:
        """Height of what one stands on at any points: decks, steps, or the ground."""
        x, z = np.atleast_1d(np.asarray(x, np.float64)), np.atleast_1d(np.asarray(z, np.float64))
        y = np.asarray(self.grid.sample(self.ground, x, z), np.float64).copy()
        for e, c, lev in self.decks:
            m = shapely.contains_xy(e["poly"], x, z)
            if m.any():
                y[m] = np.fmax(y[m], c.sample(lev, x[m], z[m]))
        for line, r in self.ramps:
            m = shapely.contains_xy(flight(line, r), x, z)
            if m.any():
                y[m] = np.fmax(y[m], slope(line, r, x[m], z[m]))
        return y

    def _piece(self, p, q, out, level, parapet, walls, step, built, slots=0.0):
        """Adds the wall under one stretch of edge, in pieces; `out` points away from the deck, to the right of p-q in (x, z)."""
        n = max(1, int(np.ceil(np.hypot(*(q - p)) / step)))
        for k in range(n):
            a, b = p + (q - p) * k / n, p + (q - p) * (k + 1) / n
            m = (a + b) / 2
            ya, yb, ym = level(a), level(b), level(m)
            o = np.array([m + out * r for r in (0.15, 0.7, 1.4)])
            if len(self.tree.query(Point(*(m + out * 0.8)), predicate="within")):
                continue  # a house stands there
            h = self.at(o[:, 0], o[:, 1])
            if ym - h[0] < DROP:
                continue  # goes on as another deck, as steps or as ground
            bridge = any(b_["poly"].distance(Point(*m)) < 0.4 for b_ in self.src["bridges"])
            foot = min(float(h.min()), float(self.at(*(a + out * 0.15))[0]), float(self.at(*(b + out * 0.15))[0]))
            walls.append([*a, *b, ya, yb, foot, 0.0 if bridge else parapet])
            self.unseen.append(built)
            self.slots.append(0.0 if bridge else slots)

    def _walls(self) -> list:
        walls: list = []
        self.unseen: list[bool] = []  # drawn by a landmark
        self.slots: list[float] = []
        for e, c, lev in self.decks:
            r = np.asarray(shapely.get_coordinates(shapely.orient_polygons(e["poly"]).exterior))  # anticlockwise in (x, z)
            for p, q in zip(r[:-1], r[1:]):
                d = (q - p) / max(np.hypot(*(q - p)), 1e-9)
                self._piece(p, q, np.array([d[1], -d[0]]), lambda t, c=c, lev=lev: float(c.sample(lev, *t)), e.get("parapet", 1.0), walls, STEP, "built" in e, e.get("slots", 0.0))
        for line, r in self.ramps:
            pts, w = np.array(r["pts"], float), r["width"] / 2
            for p, q in zip(pts[:-1], pts[1:]):
                d = (q[:2] - p[:2]) / np.hypot(*(q[:2] - p[:2]))
                for a, b, out in ((p, q, np.array([d[1], -d[0]])), (q, p, np.array([-d[1], d[0]]))):
                    self._piece(a[:2] + out * w, b[:2] + out * w, out, lambda t, line=line, r=r: float(slope(line, r, *t)), r.get("parapet", 0.9), walls, 1.5, "built" in r)
        return walls

    def barriers(self) -> list:
        """Outlines nobody can walk through: the walls, but not where a bridge leads off, and what is closed (walk.Obstacles takes 0.5 m off)."""
        return [LineString([w[:2], w[2:4]]).buffer(0.6, cap_style="flat") for w in self.walls if w[7] > 0] + [e["poly"].buffer(0.5) for e in self.src.get("closed", [])]

    def cut_paths(self, traffic: dict) -> int:
        """Takes the walking edges out that go through a wall: paths mapped across one, or steps too steep to stand here."""
        ped = traffic["ped"]
        xz = np.asarray(ped["nodes"], np.float64).reshape(-1, 3)[:, [0, 2]]
        e = np.asarray(ped["edges"]).reshape(-1, 2)
        wall = shapely.STRtree([LineString([w[:2], w[2:4]]) for w in self.walls if w[7] > 0] + [e["poly"] for e in self.src.get("closed", [])])
        keep = np.ones(len(e), bool)
        keep[wall.query(shapely.linestrings(xz[e]), predicate="intersects")[0]] = False
        ped["edges"], ped["kind"] = e[keep].ravel(), np.asarray(ped["kind"])[keep]
        return int((~keep).sum())

    def draw(self) -> dict:
        """GroundDetail.terraces."""
        rnd = lambda v: round(float(v), 2)  # noqa: E731
        built = lambda e: {"built": e["built"]} if "built" in e else {}  # noqa: E731
        return {
            "decks": [{"ring": [[rnd(v) for v in p] for p in e["poly"].exterior.coords[:-1]], "x0": rnd(c.x0), "z0": rnd(c.z0), "cell": c.cell, "nx": c.nx,
                       "base": rnd(lev.min()), "y": [int(round((v - rnd(lev.min())) * 100)) for v in lev.ravel()], **built(e)} for e, c, lev in self.decks],
            "ramps": [{"width": r["width"], "pts": r["pts"], **built(r)} for _, r in self.ramps],
            "walls": [[rnd(v) for v in w] for w, b in zip(self.walls, self.unseen) if not b],
            **({"slots": [s for s, b in zip(self.slots, self.unseen) if not b]} if any(self.slots) else {}),
            "bridges": [{"ring": b["ring"], "y": b["y"]} for b in self.src["bridges"] if "built" not in b],
        }
