"""Street and garden detail for World.details: hedges, planting beds, bins, signs and public art.

Signs: Berkeley has almost no traffic_sign nodes in OSM, so the regulatory ones are generated from the road
graph (a stop / yield sign at each controlled approach on the right kerb, street-name signs at junctions,
one-way signs on the corners where a one-way street leaves a junction and do-not-enter signs facing traffic
at its exit end, speed-limit signs on long tagged blocks); OSM information boards and maps become 'info'.

Sign yaw: three.js rotation.y of the sign face, so the face looks along (-sin yaw, -cos yaw), toward the
people meant to read it. One-way signs carry text 'left' / 'right': the arrow direction as seen by them.
"""
import math
from collections import defaultdict

import shapely
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

from .buildings import footprint_ccw_from_above
from .osm import polygons_of
from .roads import RANK, RoadGraph

LANDMARK_ART = {"The Last Dryad", "The Big C"}  # modelled by src/landmarks (faculty-club, big-c)
INDOOR_ART = {"painting", "mural", "mosaic", "poem", "graffiti", "relief", "seal"}
BED_KIND = {"flowerbed": "flowers", "shrubbery": "shrubs", "scrub": "scrub"}


def _r(v, d=2):
    return round(float(v), d)


def _yaw(dx, dz):
    return math.atan2(-dx, -dz)


def _height(v, default):
    try:
        h = float(str(v).split()[0])
        return h if 0.3 <= h <= 6 else default
    except (TypeError, ValueError):
        return default


def build_details(osm, bounds, g: RoadGraph, footprints, walk_lines, bus_stops, closed=None, hand=None) -> tuple[dict, dict]:
    """footprints: building polygons; walk_lines: LineStrings of the walking network (for 'near a path'); closed: ground behind
    the fences of building sites (no bins there); hand: furniture.json."""
    minx, maxx, minz, maxz = bounds
    clip = box(minx, minz, maxx, maxz)
    fp_tree = shapely.STRtree(footprints)
    walk_tree = shapely.STRtree(walk_lines) if walk_lines else None
    rep = {}

    def indoors(p: Point, pad=0.0) -> bool:
        return len(fp_tree.query(p.buffer(pad) if pad else p, predicate="intersects")) > 0

    # hedges, but for those a landmark draws itself
    own = unary_union([Polygon(e["poly"]) for e in hand["hedges"]["none"]]) if hand else Polygon()
    hedges = []
    for wid, (nds, t) in osm.ways.items():
        if not t or t.get("barrier") != "hedge":
            continue
        ln = osm.way_line(wid)
        if ln is None:
            continue
        g_ = ln.intersection(clip)
        for part in getattr(g_, "geoms", [g_]):
            if part.is_empty or part.geom_type != "LineString" or part.length < 1.0 or own.contains(part):
                continue
            pts = [[_r(x, 1), _r(z, 1)] for x, z in part.simplify(0.3).coords]
            hedges.append({"points": pts, "height": _r(_height(t.get("height"), 1.2), 2)})
    for ft in osm.areas(lambda t: t.get("barrier") == "hedge"):
        for p in polygons_of(ft.geom.intersection(clip)):
            if own.contains(p):
                continue
            pts = [[_r(x, 1), _r(z, 1)] for x, z in p.exterior.simplify(0.3).coords]
            hedges.append({"points": pts, "height": _r(_height(ft.tags.get("height"), 1.2), 2)})

    # planting beds
    beds = []
    for ft in osm.areas(lambda t: t.get("landuse") == "flowerbed" or t.get("natural") in ("scrub", "shrubbery")):
        kind = BED_KIND.get(ft.tags.get("landuse")) or BED_KIND[ft.tags["natural"]]
        for p in polygons_of(ft.geom.intersection(clip)):
            if p.area < 2.0:
                continue
            tol = 0.3 if p.area < 2000 else 1.0
            q = p.simplify(tol)
            if q.is_empty or q.geom_type != "Polygon":
                continue
            ring, _ = footprint_ccw_from_above(q)
            if len(ring) >= 3:
                beds.append({"ring": [[_r(x, 1), _r(z, 1)] for x, z in ring], "kind": kind})

    # bins: OSM litter bins outdoors near a path, plus one at each bus stop without one
    bins = []
    for ft in osm.points(lambda t: t.get("amenity") in ("waste_basket", "waste_disposal")):
        p = ft.geom
        if not clip.contains(p) or indoors(p) or (closed is not None and closed.contains(p)):
            continue
        if walk_tree is not None and walk_lines[int(walk_tree.nearest(p))].distance(p) > 25.0:
            continue
        bins.append([_r(p.x), _r(p.y)])
    osm_bins = len(bins)
    for st in bus_stops:
        p = Point(st["x"], st["z"])
        if not clip.contains(p) or any(math.hypot(b[0] - p.x, b[1] - p.y) < 15 for b in bins):
            continue
        e = g.edges[st["edge"]]
        c = e.line.interpolate(st["t"], normalized=True)
        ox, oz = p.x - c.x, p.y - c.y
        n = math.hypot(ox, oz) or 1.0
        q = Point(p.x + ox / n * 0.9, p.y + oz / n * 0.9)
        if not indoors(q, 0.3):
            bins.append([_r(q.x), _r(q.y)])
    rep["bins"] = {"osm": osm_bins, "atBusStops": len(bins) - osm_bins}

    signs = _road_signs(g, clip, indoors, rep)
    for ft in osm.points(lambda t: t.get("tourism") == "information"
                         and t.get("information") in ("board", "map", "guidepost", "terminal;map")):
        p = ft.geom
        if not clip.contains(p) or indoors(p):
            continue
        yaw = 0.0
        if walk_tree is not None:
            ln = walk_lines[int(walk_tree.nearest(p))]
            q = ln.interpolate(ln.project(p))
            if q.distance(p) > 0.1:
                yaw = _yaw(q.x - p.x, q.y - p.y)
        s = {"x": _r(p.x), "z": _r(p.y), "yaw": _r(yaw, 3), "kind": "info"}
        if ft.tags.get("name"):
            s["text"] = ft.tags["name"]
        signs.append(s)

    # public art outdoors that no landmark models
    art = []
    feats = osm.points(lambda t: t.get("tourism") == "artwork")
    feats += [type(f)(f.id, f.tags, f.geom.representative_point()) for f in osm.areas(lambda t: t.get("tourism") == "artwork")]
    skipped = defaultdict(int)
    for ft in feats:
        p, t = ft.geom, ft.tags
        if not clip.contains(p):
            continue
        if t.get("name") in LANDMARK_ART:
            skipped["landmark"] += 1
            continue
        if t.get("artwork_type") in INDOOR_ART:
            skipped["wallOrIndoorType"] += 1
            continue
        if indoors(p, 0.3):
            skipped["indoors"] += 1
            continue
        a = {"x": _r(p.x), "z": _r(p.y)}
        if t.get("name"):
            a["name"] = t["name"]
        art.append(a)
    rep["artSkipped"] = dict(skipped)
    details = {"hedges": hedges, "beds": beds, "trashCans": bins, "signs": signs, "artwork": art}
    rep.update({"hedges": len(hedges), "beds": len(beds), "trashCans": len(bins), "signs": len(signs), "artwork": len(art)})
    kinds = defaultdict(int)
    for s in signs:
        kinds[s["kind"]] += 1
    rep["signKinds"] = dict(kinds)
    return details, rep


def _road_signs(g: RoadGraph, clip, indoors, rep) -> list:
    legs = defaultdict(list)
    for ei, e in enumerate(g.edges):
        legs[e.a].append((ei, "a"))
        legs[e.b].append((ei, "b"))
    crossings_on = defaultdict(list)
    for c in g.crossings:
        crossings_on[c["edge"]].append(c)

    def along(ei, end, d):
        """Point at distance d from `end` along the edge, and the unit direction leaving that end."""
        e = g.edges[ei]
        ln = e.line
        L = ln.length
        d = min(max(d, 0.0), L)
        s = d if end == "a" else L - d
        p = ln.interpolate(s)
        q = ln.interpolate(min(L, s + 0.5)) if end == "a" else ln.interpolate(max(0.0, s - 0.5))
        r = ln.interpolate(max(0.0, s - 0.5)) if end == "a" else ln.interpolate(min(L, s + 0.5))
        dx, dz = q.x - r.x, q.y - r.y
        n = math.hypot(dx, dz) or 1.0
        return (p.x, p.y), (dx / n, dz / n)

    def leave_dir(ei, end):
        return along(ei, end, min(8.0, g.edges[ei].line.length / 2))[1]

    def place(x, z, nx, nz, off, fallback):
        for o in (off, fallback):
            p = Point(x + nx * o, z + nz * o)
            if not indoors(p, 0.2):
                return p
        return None

    signs = []

    def add(p, yaw, kind, text=None):
        if p is None or not clip.contains(p):
            return
        s = {"x": _r(p.x), "z": _r(p.y), "yaw": _r(yaw, 3), "kind": kind}
        if text:
            s["text"] = text
        signs.append(s)

    def setback(n, ei, end):
        """Distance from the junction to the stop line of this approach."""
        others = [g.edges[ej].hw for ej, _ in legs[n] if ej != ei]
        d = (max(others) if others else 3.0) + 2.0
        L = g.edges[ei].line.length
        for c in crossings_on[ei]:
            dc = c["t"] * L if end == "a" else (1 - c["t"]) * L
            if dc <= d + 12:
                d = max(d, dc + c["width"] / 2 + 1.0)
        return min(d, max(1.0, L - 1.0))

    # stop / yield at each controlled approach: right kerb of the traffic arriving at the junction
    for (n, ei), kind in g.approaches.items():
        e = g.edges[ei]
        end = "a" if e.a == n else "b"
        (x, z), (dx, dz) = along(ei, end, setback(n, ei, end))
        # traffic arrives along -d; its right-hand side is the normal of -d: (dz, -dx)
        add(place(x, z, dz, -dx, e.hw + 0.6, e.hw + 0.2), _yaw(dx, dz), kind)

    # street names, one-way and do-not-enter at junctions
    for n, lg in legs.items():
        node = g.nodes[n]
        if node.portal or len(lg) < 3 or not clip.contains(Point(node.x, node.z)):
            continue
        order = sorted(lg, key=lambda le: math.atan2(leave_dir(*le)[1], leave_dir(*le)[0]))
        names = {}
        for ei, end in order:
            nm = g.edges[ei].attr.name
            if nm and (nm not in names or RANK[g.edges[ei].attr.kind] > names[nm]):
                names[nm] = RANK[g.edges[ei].attr.kind]
        if len(names) >= 2:
            top = sorted(names, key=lambda k: (-names[k], k))[:2]
            for i, (ei, end) in enumerate(order):
                ej, end2 = order[(i + 1) % len(order)]
                a, b = g.edges[ei].attr.name, g.edges[ej].attr.name
                if {a, b} == set(top):
                    (x, z), (dx, dz) = along(ei, end, g.edges[ej].hw + 1.2)
                    # the corner between leg i and the next leg: leg i's right-of-leaving side (-dz, dx)
                    p = place(x, z, -dz, dx, g.edges[ei].hw + 1.0, g.edges[ei].hw + 0.4)
                    add(p, _yaw(dx, dz), "street-name", f"{a} / {b}")
                    break
        for ei, end in lg:
            e = g.edges[ei]
            if e.attr.kind == "service" or e.line.length < 15:
                continue
            out_lanes = e.attr.fwd if end == "a" else e.attr.bwd
            in_lanes = e.attr.bwd if end == "a" else e.attr.fwd
            if out_lanes > 0 and in_lanes == 0:
                # one-way street leaving the junction: a sign on each corner, read by cross traffic
                (x, z), (dx, dz) = along(ei, end, setback(n, ei, end) * 0.5)
                rx, rz = -dz, dx
                add(place(x, z, rx, rz, e.hw + 0.6, e.hw + 0.2), _yaw(rx, rz), "one-way", "right")
                add(place(x, z, -rx, -rz, e.hw + 0.6, e.hw + 0.2), _yaw(-rx, -rz), "one-way", "left")
            elif in_lanes > 0 and out_lanes == 0:
                # its exit end: do not enter, facing anyone about to turn in, on their right
                (x, z), (dx, dz) = along(ei, end, setback(n, ei, end))
                add(place(x, z, -dz, dx, e.hw + 0.6, e.hw + 0.2), _yaw(-dx, -dz), "no-entry")

    # speed limits on long blocks with a tagged limit, a little after the start in each direction
    for ei, e in enumerate(g.edges):
        if e.attr.mph is None or e.attr.kind == "service" or e.line.length < 120:
            continue
        for end, lanes in (("a", e.attr.fwd), ("b", e.attr.bwd)):
            if not lanes:
                continue
            (x, z), (dx, dz) = along(ei, end, 25.0)
            # traffic travels along d here; its right is (-dz, dx); the face looks back at it
            add(place(x, z, -dz, dx, e.hw + 0.6, e.hw + 0.2), _yaw(-dx, -dz), "speed", str(e.attr.mph))
    return signs
