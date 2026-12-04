"""What has changed on the ground since the 2021 lidar and the 2022 aerial: pipeline/changes.json.

Each entry says what to do with one building or site, so the game shows the campus of `asOf`:

  add      not in the OSM outlines the bake uses (or skipped by them): build it from `parts`
  replace  the lidar shows something else on this outline (older building, hole, car park): ignore the lidar and
           build `parts` instead of the outlines in `osm`
  alter    keep the measured shape, but with the colours / roof / fields given here
  remove   gone, or under the ground: draw nothing for the outlines in `osm`
  rename   only the name changes (every other action may carry a new `name` too; null = leave the name alone)

`status` is complete, construction (parts = what stands now; `site` = the fenced ground round it) or demolished.

Heights are metres above `ground`, the world height (y, NAVD88 metres, the same zero as the lidar) of the level the
drawings measure from. A part runs from `min` to `height`; `min` > 0 is something overhead (an overhang, the storeys
over a passage, a roof terrace building), `min` <= 0 stands on the ground and should go down to the terrain.
Outlines are lon/lat rings. `approx` = traced from drawings or photos instead of taken from OSM.

A `site` is the closed ground round a building site: `fence` (screened, plain, chainlink, containers), the colour of its
screens (`screen`), what the ground is (`surface`, read by the ground map and the trees) and tower cranes (lon, lat,
height of the top, colours in `craneColors`, compass heading, length and slope of the jib in `craneJibs`). `uv run python -m bake.changes --sites` writes them to
src/world/sitesData.ts, which the game draws (src/world/sites.ts).
"""
import json
import re
import sys
from dataclasses import dataclass, field

import numpy as np
import shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union

from . import config

PATH = config.PIPELINE / "changes.json"
ACTIONS = {"add", "replace", "alter", "remove", "rename"}
STATUS = {"complete", "construction", "demolished"}
CONFIDENCE = {"high", "medium", "low"}
MATS = {"granite", "brick", "concrete", "stucco", "modern", "wood", "generic"}
ROOFS = {"flat", "hipped", "gabled", "dome", "mansard", "skillion", "pyramid"}
SURFACES = {"dirt", "gravel", "asphalt", "concrete", "paving", "sand", "grass"}
ROOF_KINDS = {"membrane", "gravel", "copper", "metal", "solar", "glass", "garden", "paving"}
_HEX = re.compile(r"#[0-9a-f]{6}$")
_OSM = re.compile(r"[wr]\d+$")
_ENTRY = {"id", "action", "osm", "name", "was", "status", "built", "visible", "ground", "mat", "wall", "trim", "roof",
          "roofColor", "parts", "site", "confidence", "sources", "note"}
_PART = {"what", "outline", "holes", "min", "height", "floors", "roof", "mat", "wall", "trim", "roofColor", "roofKind",
         "approx", "open"}
_SITE = {"outline", "fence", "screen", "surface", "depth", "cranes", "craneColors", "craneJibs", "approx", "what"}
FENCES = {"screened", "plain", "chainlink", "containers"}


@dataclass
class Part:
    what: str
    poly: Polygon  # world (x, z) when loaded with a frame, else lon/lat
    lo: float
    hi: float
    floors: int
    roof: str
    mat: str
    wall: str
    trim: str | None
    roof_color: str
    approx: bool
    open: bool  # posts and a roof, no walls (canopy, open deck)
    roof_kind: str = ""  # its covering (bake/colours.KINDS) where that is known and not the building's usual one


@dataclass
class Site:
    poly: Polygon
    fence: str  # one of FENCES, or "" for none
    surface: str
    depth: float  # excavated this far below the surrounding ground
    cranes: list  # (x, z, hook height above the ground)
    what: str
    screen: str = "#39453c"
    crane_colors: list = field(default_factory=list)
    crane_jibs: list = field(default_factory=list)  # [compass heading, length, degrees above level]


@dataclass
class Change:
    id: str
    action: str
    osm: list[str]
    name: str | None
    status: str
    ground: float | None
    parts: list[Part]
    site: Site | None
    raw: dict = field(repr=False, default_factory=dict)

    @property
    def footprint(self):
        """Everything that covers the ground or hangs over it."""
        return unary_union([p.poly for p in self.parts])

    @property
    def on_ground(self):
        return unary_union([p.poly for p in self.parts if p.lo <= 0.5])


def _need(ok, where, msg):
    if not ok:
        raise ValueError(f"changes.json: {where}: {msg}")


def _poly(rings, where, frame):
    ext, holes = rings[0], rings[1:]
    for r in rings:
        _need(len(r) >= 3 and all(len(c) == 2 for c in r), where, "a ring needs three or more lon/lat pairs")
        for lon, lat in r:
            _need(config.WEST - 0.002 < lon < config.EAST + 0.002 and config.SOUTH - 0.002 < lat < config.NORTH + 0.002,
                  where, f"{lon}, {lat} is outside the box")
    if frame is not None:
        def tr(r):
            x, z = frame.lonlat_to_xz(np.array([c[0] for c in r]), np.array([c[1] for c in r]))
            return list(zip(x.tolist(), z.tolist()))
        ext, holes = tr(ext), [tr(h) for h in holes]
    p = Polygon(ext, holes)
    _need(p.is_valid and p.area > 0, where, "bad polygon")
    return p


def _style(d, where, parent=None):
    out = {}
    for k in ("mat", "wall", "trim", "roof", "roofColor"):
        v = d.get(k, (parent or {}).get(k))
        if v is not None:
            if k in ("wall", "trim", "roofColor"):
                _need(_HEX.match(v), where, f"{k} {v!r} is not #rrggbb")
            elif k == "mat":
                _need(v in MATS, where, f"mat {v!r}")
            else:
                _need(v in ROOFS, where, f"roof {v!r}")
        out[k] = v
    return out


def parse(data: dict, frame=None) -> list[Change]:
    """Validated changes; polygons in the world frame when `frame` is given."""
    _need(re.match(r"\d{4}-\d\d-\d\d$", data.get("asOf", "")), "top level", "asOf date missing")
    out, ids, owner = [], set(), {}
    for e in data["changes"]:
        w = e.get("id", "?")
        _need(re.match(r"[a-z0-9-]+$", w) and w not in ids, w, "id missing, odd or used twice")
        ids.add(w)
        _need(not set(e) - _ENTRY, w, f"unknown fields {sorted(set(e) - _ENTRY)}")
        a = e.get("action")
        _need(a in ACTIONS, w, f"action {a!r}")
        _need(e.get("status") in STATUS, w, f"status {e.get('status')!r}")
        _need(e.get("confidence") in CONFIDENCE, w, "confidence missing")
        _need(e.get("sources") and all(s.startswith("http") for s in e["sources"]), w, "sources missing")
        osm = e.get("osm", [])
        for o in osm:
            _need(_OSM.match(o), w, f"OSM id {o!r}")
            _need(o not in owner, w, f"{o} already belongs to {owner.get(o)}")
            owner[o] = w
        _need(osm or a == "add", w, f"{a} needs OSM ids")
        _need((e["status"] == "demolished") <= (a == "remove"), w, "demolished needs the action remove")
        _need(a != "rename" or e.get("name"), w, "rename needs a name")
        st = _style(e, w)
        ground = e.get("ground")
        parts = []
        for k, p in enumerate(e.get("parts", [])):
            pw = f"{w} part {k} ({p.get('what', '')})"
            _need(not set(p) - _PART, pw, f"unknown fields {sorted(set(p) - _PART)}")
            s = _style(p, pw, st)
            _need(all(s[f] for f in ("mat", "wall", "roof", "roofColor")), pw, "mat, wall, roof or roofColor missing")
            _need(p.get("roofKind", "") in ROOF_KINDS | {""}, pw, f"roofKind {p.get('roofKind')!r}")
            lo, hi = float(p.get("min", 0)), float(p["height"])
            _need(-30 <= lo < hi <= 110, pw, f"heights {lo} to {hi}")
            fl = int(p.get("floors", 0))
            if fl:
                _need(2.3 <= (hi - max(lo, 0)) / fl <= 9.5, pw, f"{fl} floors in {hi - max(lo, 0):.1f} m")
            parts.append(Part(p.get("what", ""), _poly([p["outline"], *p.get("holes", [])], pw, frame), lo, hi, fl,
                              s["roof"], s["mat"], s["wall"], s["trim"], s["roofColor"], bool(p.get("approx")),
                              bool(p.get("open")), p.get("roofKind", "")))
        _need(bool(parts) <= (a in ("add", "replace")), w, f"{a} takes no parts")
        _need(not parts or (ground is not None and 40 < ground < 400), w, "parts need a ground level")
        site = None
        if e.get("site"):
            s = e["site"]
            _need(not set(s) - _SITE, w, f"unknown site fields {sorted(set(s) - _SITE)}")
            _need(s.get("surface") in SURFACES, w, f"site surface {s.get('surface')!r}")
            _need(s.get("fence", "") in FENCES | {""}, w, f"site fence {s.get('fence')!r}")
            cc = s.get("craneColors", [])
            _need(all(_HEX.match(c) for c in [*cc, s.get("screen", "#000000")]), w, "site colours")
            _need(not cc or len(cc) == len(s.get("cranes", [])), w, "one colour per crane")
            jibs = s.get("craneJibs", [])
            _need(not jibs or len(jibs) == len(s.get("cranes", [])), w, "one jib per crane")
            _need(all(0 <= a < 360 and 15 <= n <= 80 and 0 <= p <= 80 for a, n, p in jibs), w, "crane jibs")
            cr = []
            for lon, lat, h in s.get("cranes", []):
                x, z = frame.lonlat_to_xz(lon, lat) if frame is not None else (lon, lat)
                _need(15 <= h <= 130, w, "crane height")
                cr.append((float(x), float(z), float(h)))
            site = Site(_poly([s["outline"]], f"{w} site", frame), s.get("fence", ""), s["surface"],
                        float(s.get("depth", 0)), cr, s.get("what", ""), s.get("screen", Site.screen), cc, jibs)
        _need(parts or site or a not in ("add", "replace"), w, f"{a} needs parts or a site")
        out.append(Change(w, a, osm, e.get("name"), e["status"], ground, parts, site, e))
    return out


def load(frame=None, path=PATH) -> list[Change]:
    return parse(json.loads(path.read_text()), frame)


def gone(changes) -> set[str]:
    """OSM ids whose own outline and lidar must not be used (removed, or rebuilt from parts)."""
    return {o for c in changes if c.action in ("remove", "replace") or c.action == "add" and c.parts for o in c.osm}


def names(changes) -> dict[str, str]:
    """OSM id -> current name."""
    return {o: c.name for c in changes if c.name and c.action != "remove" for o in c.osm}


def tint_roofs(chunks, buildings, changes, tints: list[dict]) -> int:
    """Colour and covering of the roofs of parts with a `roofKind` (a paved terrace, solar panels): entries in the table of
    roof tints, set on the shells' roof vertices. Runs after colours.paint_roofs, which leaves these buildings alone
    because the photo is older. Returns how many triangles it painted."""
    from .colours import KIND_ID

    by = {c.osm[0] if c.osm else c.id: c for c in changes if any(p.roof_kind for p in c.parts)}
    n = 0
    for b in buildings:
        if b.id not in by:
            continue
        for z in b.zones:
            p = by[b.id].parts[z.fit["part"]]
            if not p.roof_kind:
                continue
            tints.append({"color": int(p.roof_color.lstrip("#"), 16), "kind": KIND_ID[p.roof_kind]})
            near = z.poly.buffer(0.05)
            shapely.prepare(near)
            for c in chunks:
                tri = c["index"].reshape(-1, 3)
                tri = tri[(c["bid"][tri[:, 0]] == b.index) & (c["part"][tri[:, 0]] == 1)]
                m = c["position"][tri].mean(1)
                tri = tri[(m[:, 1] > z.eave - 0.1) & (m[:, 1] < z.top + 0.1) & shapely.contains_xy(near, m[:, 0], m[:, 2])]
                c["tint"][tri] = len(tints) - 1
                n += len(tri)
    return n


SITES_TS = config.PIPELINE.parent / "src" / "world" / "sitesData.ts"


def sites_ts(changes) -> str:
    """The building sites as a TypeScript table in world metres."""
    out = ["/** Building sites open in December 2026. Written by `uv run python -m bake.changes --sites` from pipeline/changes.json",
           " *  (sources are there): do not edit by hand. Outlines and cranes in world metres (x east, z south). */",
           "export interface BuildingSite {", "  id: string;", "  fence: 'screened' | 'plain' | 'chainlink' | 'containers';",
           "  /** Colour of the screens on the fence. */", "  screen: number;", "  outline: readonly (readonly [number, number])[];",
           "  cranes: readonly {", "    x: number; z: number; color: number;", "    /** Height of the top above the ground. */",
           "    h: number;", "    /** Compass heading, length, degrees above level (0: a hammerhead crane). */",
           "    jib: readonly [number, number, number];", "  }[];", "}", "",
           "export const SITES: readonly BuildingSite[] = ["]
    for c in changes:
        s = c.site
        if s is None or not s.fence:
            continue
        ring = ", ".join(f"[{x:.1f}, {z:.1f}]" for x, z in list(s.poly.exterior.coords)[:-1])
        cols = s.crane_colors or ["#c9a13a"] * len(s.cranes)
        # a luffing crane with its jib up where no picture shows the jib
        jibs = s.crane_jibs or [[(i * 137 + 40) % 360, round(0.62 * h), 53] for i, (_, _, h) in enumerate(s.cranes)]
        cr = ", ".join(f"{{ x: {x:.1f}, z: {z:.1f}, h: {h:g}, color: 0x{k[1:]}, jib: [{a}, {n}, {p}] }}"
                       for (x, z, h), k, (a, n, p) in zip(s.cranes, cols, jibs))
        out += [f"  {{ id: '{c.id}', fence: '{s.fence}', screen: 0x{s.screen[1:]}, cranes: [{cr}],", f"    outline: [{ring}] }},"]
    return "\n".join([*out, "];", ""])


if __name__ == "__main__":
    if "--sites" in sys.argv:
        from .origin import make_frame
        from .osm import OSM, fetch_osm

        SITES_TS.write_text(sites_ts(load(make_frame(OSM(fetch_osm())))))
        sys.exit()
    for c in load():
        print(f"{c.action:8s}{c.status:13s}{c.raw['confidence']:8s}{len(c.parts):3d} parts  {c.name or c.raw.get('was')}")
