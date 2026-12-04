"""OpenStreetMap data for the box via Overpass, parsed into world-frame shapely geometries."""
import json
from dataclasses import dataclass, field

import numpy as np
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union
from shapely.validation import make_valid

from . import config
from .fetch import cached
from .geo import Frame


def overpass_query() -> str:
    m = config.OSM_MARGIN
    s, w, n, e = config.SOUTH - m, config.WEST - m, config.NORTH + m, config.EAST + m
    return (
        f"[out:json][timeout:240][bbox:{s},{w},{n},{e}];"
        "(node;way;relation[type=multipolygon];relation[type=building];);"
        "(._;>;);out body qt;"
    )


def fetch_osm() -> dict:
    path = cached(config.OVERPASS_URL, "osm/box.json", data={"data": overpass_query()})
    return json.loads(path.read_text())


@dataclass
class Feature:
    id: str  # "n123", "w123", "r123"
    tags: dict
    geom: object  # shapely geometry in world (x, z)
    lonlat: tuple | None = None  # representative (lon, lat)
    extra: dict = field(default_factory=dict)


class OSM:
    """Indexes raw Overpass JSON and builds geometries on demand (world frame)."""

    def __init__(self, raw: dict):
        self.nodes: dict[int, tuple[float, float, dict]] = {}
        self.ways: dict[int, tuple[list[int], dict]] = {}
        self.rels: dict[int, tuple[list[dict], dict]] = {}
        for el in raw["elements"]:
            t = el["type"]
            if t == "node":
                self.nodes[el["id"]] = (el["lon"], el["lat"], el.get("tags", {}))
            elif t == "way":
                self.ways[el["id"]] = (el.get("nodes", []), el.get("tags", {}))
            elif t == "relation":
                self.rels[el["id"]] = (el.get("members", []), el.get("tags", {}))
        self.frame: Frame | None = None
        self._nodexz: dict[int, tuple[float, float]] = {}
        # ways used as outer members of tagged multipolygons (so their own tags are not double counted)
        self.member_ways: set[int] = set()
        for _, (members, _tags) in self.rels.items():
            for m in members:
                if m["type"] == "way":
                    self.member_ways.add(m["ref"])

    def set_frame(self, frame: Frame):
        self.frame = frame
        ids = np.fromiter(self.nodes.keys(), dtype=np.int64)
        lon = np.array([self.nodes[i][0] for i in ids])
        lat = np.array([self.nodes[i][1] for i in ids])
        x, z = frame.lonlat_to_xz(lon, lat)
        self._nodexz = {int(i): (float(a), float(b)) for i, a, b in zip(ids, x, z)}
        for way in json.loads((config.PIPELINE / "streets.json").read_text())["nodes"]:  # stairs the lidar shows elsewhere
            self._nodexz.update({int(i): tuple(q) for i, q in way["at"].items() if int(i) in self._nodexz})

    def xz(self, nid: int) -> tuple[float, float]:
        return self._nodexz[nid]

    def way_coords(self, wid: int) -> list[tuple[float, float]] | None:
        nds, _ = self.ways[wid]
        try:
            return [self._nodexz[n] for n in nds]
        except KeyError:
            return None

    def way_lonlat(self, wid: int) -> list[tuple[float, float]]:
        nds, _ = self.ways[wid]
        return [(self.nodes[n][0], self.nodes[n][1]) for n in nds if n in self.nodes]

    def way_polygon(self, wid: int):
        nds, _ = self.ways[wid]
        if len(nds) < 4 or nds[0] != nds[-1]:
            return None
        c = self.way_coords(wid)
        if c is None:
            return None
        p = Polygon(c)
        if not p.is_valid:
            p = make_valid(p)
            polys = [g for g in getattr(p, "geoms", [p]) if isinstance(g, Polygon)]
            if not polys:
                return None
            p = max(polys, key=lambda g: g.area)
        return p if p.area > 0 else None

    def way_line(self, wid: int):
        c = self.way_coords(wid)
        if c is None or len(c) < 2:
            return None
        return LineString(c)

    def _rings(self, way_ids: list[int]) -> list[list[tuple[float, float]]]:
        """Joins member ways into closed rings by matching end nodes."""
        segs = []
        for w in way_ids:
            if w not in self.ways:
                continue
            nds = list(self.ways[w][0])
            if len(nds) >= 2:
                segs.append(nds)
        rings = []
        while segs:
            cur = segs.pop(0)
            changed = True
            while cur[0] != cur[-1] and changed:
                changed = False
                for i, s in enumerate(segs):
                    if s[0] == cur[-1]:
                        cur = cur + s[1:]
                    elif s[-1] == cur[-1]:
                        cur = cur + s[::-1][1:]
                    elif s[-1] == cur[0]:
                        cur = s + cur[1:]
                    elif s[0] == cur[0]:
                        cur = s[::-1] + cur[1:]
                    else:
                        continue
                    segs.pop(i)
                    changed = True
                    break
            if cur[0] == cur[-1] and len(cur) >= 4:
                try:
                    rings.append([self._nodexz[n] for n in cur])
                except KeyError:
                    pass
        return rings

    def relation_polygon(self, rid: int):
        members, _ = self.rels[rid]
        outer = [m["ref"] for m in members if m["type"] == "way" and m.get("role", "outer") in ("outer", "")]
        inner = [m["ref"] for m in members if m["type"] == "way" and m.get("role") == "inner"]
        outs = [Polygon(r) for r in self._rings(outer)]
        ins = [Polygon(r) for r in self._rings(inner)]
        outs = [make_valid(p) if not p.is_valid else p for p in outs]
        if not outs:
            return None
        g = unary_union(outs)
        if ins:
            g = g.difference(unary_union([make_valid(p) if not p.is_valid else p for p in ins]))
        if g.is_empty:
            return None
        return g

    def areas(self, pred) -> list[Feature]:
        """Closed ways and multipolygon relations whose tags satisfy pred."""
        out = []
        for wid, (nds, tags) in self.ways.items():
            if tags and pred(tags):
                p = self.way_polygon(wid)
                if p is not None:
                    out.append(Feature(f"w{wid}", tags, p))
        for rid, (_, tags) in self.rels.items():
            if tags.get("type") == "multipolygon" and pred(tags):
                p = self.relation_polygon(rid)
                if p is not None:
                    out.append(Feature(f"r{rid}", tags, p))
        return out

    def lines(self, pred) -> list[Feature]:
        out = []
        for wid, (nds, tags) in self.ways.items():
            if tags and pred(tags):
                ln = self.way_line(wid)
                if ln is not None:
                    out.append(Feature(f"w{wid}", tags, ln))
        return out

    def points(self, pred) -> list[Feature]:
        out = []
        for nid, (lon, lat, tags) in self.nodes.items():
            if tags and pred(tags):
                x, z = self._nodexz[nid]
                out.append(Feature(f"n{nid}", tags, Point(x, z), (lon, lat)))
        return out


def polygons_of(g) -> list[Polygon]:
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for p in getattr(g, "geoms", []) if isinstance(p, Polygon)]
