"""Paths (minimap lines), street furniture points, creeks and ponds from OSM."""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union

from .osm import OSM, polygons_of

ROAD_KIND = {
    "motorway": "major", "trunk": "major", "primary": "major", "secondary": "major",
    "primary_link": "major", "secondary_link": "major", "trunk_link": "major",
    "tertiary": "road", "tertiary_link": "road", "residential": "road", "unclassified": "road",
    "living_street": "road", "service": "service", "track": "path",
    "footway": "footway", "pedestrian": "footway", "path": "path", "bridleway": "path",
    "cycleway": "cycleway", "steps": "steps",
}
DEFAULT_WIDTH = {"major": 14.0, "road": 10.0, "service": 5.0, "footway": 2.5, "path": 1.6, "cycleway": 2.5, "steps": 2.5}
UNPAVED = {"dirt", "ground", "unpaved", "gravel", "fine_gravel", "earth", "grass", "mud", "sand", "woodchips", "compacted"}


def _width(t: dict, kind: str) -> float:
    for k in ("width", "est_width"):
        v = t.get(k)
        if v:
            try:
                w = float(str(v).split()[0].replace(",", "."))
                if 0.5 <= w <= 40:
                    return w
            except ValueError:
                pass
    if kind in ("road", "major"):
        lanes = t.get("lanes")
        try:
            if lanes:
                return max(DEFAULT_WIDTH[kind], int(lanes) * 3.3 + 3.0)
        except ValueError:
            pass
    return DEFAULT_WIDTH[kind]


def path_lines(osm: OSM, clip) -> list[dict]:
    """Ways for the minimap and the ground map, clipped to the box. kind per the contract."""
    out = []
    for wid, (nds, t) in osm.ways.items():
        hw = t.get("highway")
        if hw not in ROAD_KIND or t.get("area") == "yes" or t.get("indoor") == "yes":
            continue
        if t.get("tunnel") in ("yes", "building_passage") and hw not in ("footway", "path", "steps"):
            continue
        try:
            if int(t.get("layer", "0")) < 0:
                continue
        except ValueError:
            pass
        kind = ROAD_KIND[hw]
        if kind == "footway" and t.get("surface") in UNPAVED:
            kind = "path"
        if kind == "path" and t.get("surface") in ("asphalt", "paved", "concrete", "paving_stones", "bricks"):
            kind = "footway"
        line = osm.way_line(wid)
        if line is None:
            continue
        g = line.intersection(clip)
        for part in getattr(g, "geoms", [g]):
            if isinstance(part, LineString) and part.length > 0.5:
                out.append({
                    "id": f"w{wid}", "kind": kind, "width": _width(t, kind), "line": part,
                    "name": t.get("name"), "surface": t.get("surface"), "hw": hw, "tags": t,
                })
    return out


def _yaw_from_direction(deg: float) -> float:
    # compass degrees clockwise from north -> three.js rotation.y (0 faces -z, positive turns toward -x)
    return -math.radians(deg)


def _yaw_facing(dx: float, dz: float) -> float:
    # forward = (-sin yaw, -cos yaw) == (dx, dz)/|.|
    return math.atan2(-dx, -dz)


def _nearest_dir(pt: Point, lines_index, lines) -> tuple[float, float, float] | None:
    """Unit direction from pt to the nearest path, and the path tangent there."""
    if not lines:
        return None
    i = lines_index.nearest(pt)
    ln = lines[int(i)]
    s = ln.project(pt)
    q = ln.interpolate(s)
    q2 = ln.interpolate(min(ln.length, s + 0.5))
    q1 = ln.interpolate(max(0.0, s - 0.5))
    tx, tz = q2.x - q1.x, q2.y - q1.y
    return q.x - pt.x, q.y - pt.y, math.atan2(-tx, -tz)


def _direction(t: dict) -> float | None:
    v = t.get("direction")
    if v is None:
        return None
    try:
        return float(v)
    except ValueError:
        card = {"N": 0, "NE": 45, "E": 90, "SE": 135, "S": 180, "SW": 225, "W": 270, "NW": 315}
        return card.get(str(v).upper())


def street_points(osm: OSM, clip, paths: list[dict], campus, lamp_spacing=27.0, road_lamp_spacing=36.0):
    """Lamps (OSM + generated along main paths and streets), benches, fountains, bike racks."""
    walk = [p["line"] for p in paths if p["kind"] in ("footway", "path", "cycleway", "steps")]
    tree = shapely.STRtree(walk) if walk else None

    def inside(g):
        return clip.contains(g)

    lamps = [ft.geom for ft in osm.points(lambda t: t.get("highway") == "street_lamp") if inside(ft.geom)]
    n_osm_lamps = len(lamps)
    lamp_tree = shapely.STRtree(lamps) if lamps else None

    def far_from_lamps(p: Point, r: float) -> bool:
        if lamp_tree is None:
            return True
        return len(lamp_tree.query(p.buffer(r))) == 0

    gen = []
    # main campus footways (paved, inside the campus) and pedestrian ways anywhere
    for p in paths:
        ln = p["line"]
        if p["kind"] not in ("footway", "cycleway") or ln.length < 30:
            continue
        if p["tags"].get("footway") in ("crossing", "sidewalk", "access_aisle", "traffic_island", "link"):
            continue
        on_campus = campus is not None and campus.intersects(ln)
        if not (on_campus or p["hw"] == "pedestrian"):
            continue
        n = int(ln.length // lamp_spacing)
        for k in range(n + 1):
            s = (k + 0.5) * ln.length / (n + 1)
            q = ln.interpolate(s)
            q2 = ln.interpolate(min(ln.length, s + 0.5))
            q1 = ln.interpolate(max(0.0, s - 0.5))
            tx, tz = q2.x - q1.x, q2.y - q1.y
            tl = math.hypot(tx, tz) or 1.0
            side = 1 if k % 2 == 0 else -1
            off = p["width"] / 2 + 0.6
            lp = Point(q.x - side * tz / tl * off, q.y + side * tx / tl * off)
            if far_from_lamps(lp, 12.0) and all(lp.distance(g) > 10.0 for g in gen[-6:]):
                gen.append(lp)
    # streets: alternate sides at the curb
    for p in paths:
        ln = p["line"]
        if p["kind"] not in ("road", "major") or ln.length < 40:
            continue
        n = int(ln.length // road_lamp_spacing)
        for k in range(n + 1):
            s = (k + 0.5) * ln.length / (n + 1)
            q = ln.interpolate(s)
            q2 = ln.interpolate(min(ln.length, s + 0.5))
            q1 = ln.interpolate(max(0.0, s - 0.5))
            tx, tz = q2.x - q1.x, q2.y - q1.y
            tl = math.hypot(tx, tz) or 1.0
            side = 1 if k % 2 == 0 else -1
            off = p["width"] / 2 + 0.8
            lp = Point(q.x - side * tz / tl * off, q.y + side * tx / tl * off)
            if far_from_lamps(lp, 15.0) and all(lp.distance(g) > 12.0 for g in gen[-6:]):
                gen.append(lp)
    gen = [g for g in gen if inside(g)]

    benches = []
    for ft in osm.points(lambda t: t.get("amenity") == "bench" or t.get("leisure") == "picnic_table"):
        if not inside(ft.geom):
            continue
        d = _direction(ft.tags)
        if d is not None:
            yaw = _yaw_from_direction(d)
        else:
            nd = _nearest_dir(ft.geom, tree, walk) if tree else None
            yaw = _yaw_facing(nd[0], nd[1]) if nd and (nd[0] or nd[1]) else 0.0
        benches.append({"x": round(ft.geom.x, 2), "z": round(ft.geom.y, 2), "yaw": round(yaw, 3)})

    racks = []
    rack_feats = osm.points(lambda t: t.get("amenity") == "bicycle_parking")
    rack_feats += [type(f)(f.id, f.tags, f.geom.centroid) for f in osm.areas(lambda t: t.get("amenity") == "bicycle_parking")]
    for ft in rack_feats:
        if not inside(ft.geom):
            continue
        nd = _nearest_dir(ft.geom, tree, walk) if tree else None
        yaw = nd[2] if nd else 0.0
        racks.append({"x": round(ft.geom.x, 2), "z": round(ft.geom.y, 2), "yaw": round(yaw, 3)})

    fountains = []
    for ft in osm.points(lambda t: t.get("amenity") == "fountain"):
        if inside(ft.geom):
            e = {"x": round(ft.geom.x, 2), "z": round(ft.geom.y, 2), "r": 2.0}
            if ft.tags.get("name"):
                e["name"] = ft.tags["name"]
            fountains.append(e)
    for ft in osm.areas(lambda t: t.get("amenity") == "fountain"):
        c = ft.geom.centroid
        if inside(c):
            e = {"x": round(c.x, 2), "z": round(c.y, 2), "r": round(max(1.0, math.sqrt(ft.geom.area / math.pi)), 2)}
            if ft.tags.get("name"):
                e["name"] = ft.tags["name"]
            # an area and a node for the same fountain: keep the area
            fountains = [f for f in fountains if math.hypot(f["x"] - c.x, f["z"] - c.y) > e["r"] + 3]
            fountains.append(e)

    lamps_all = [(round(p.x, 2), round(p.y, 2)) for p in lamps + gen]
    return {
        "lamps": lamps_all, "benches": benches, "fountains": fountains, "bikeRacks": racks,
        "stats": {"osmLamps": n_osm_lamps, "generatedLamps": len(gen)},
    }


def creeks(osm: OSM, clip) -> list[dict]:
    """Open creek sections only (culverts, tunnels and covered parts dropped)."""
    out = []
    for wid, (nds, t) in osm.ways.items():
        if t.get("waterway") not in ("stream", "river", "canal", "ditch"):
            continue
        if t.get("tunnel") or t.get("covered") == "yes" or t.get("location") == "underground":
            continue
        try:
            if int(t.get("layer", "0")) < 0:
                continue
        except ValueError:
            pass
        ln = osm.way_line(wid)
        if ln is None:
            continue
        g = ln.intersection(clip)
        w = 2.5
        try:
            w = float(t.get("width", w))
        except ValueError:
            pass
        for part in getattr(g, "geoms", [g]):
            if isinstance(part, LineString) and part.length > 3:
                out.append({"id": f"w{wid}", "name": t.get("name"), "line": part, "width": w})
    return out


def ponds(osm: OSM, clip, dtm, grid) -> list[dict]:
    """Ponds and outdoor swimming pools, with a water level from the ground around them."""
    out = []
    feats = osm.areas(lambda t: (t.get("natural") == "water" and t.get("water") not in ("river", "stream"))
                      or (t.get("leisure") == "swimming_pool" and t.get("indoor") != "yes"
                          and t.get("covered") != "yes" and t.get("location") not in ("indoor", "roof")))
    for ft in feats:
        for p in polygons_of(ft.geom):
            if not clip.contains(p.centroid) or p.area < 6:
                continue
            ring = np.asarray(p.exterior.coords)
            # sample the ground just outside the rim
            rim = np.asarray(p.buffer(1.0).exterior.coords)
            g = grid.sample(dtm, rim[:, 0], rim[:, 1])
            g = g[np.isfinite(g)]
            if not len(g):
                continue
            pool = ft.tags.get("leisure") == "swimming_pool"
            level = float(np.percentile(g, 30)) - (0.15 if pool else 0.3)
            out.append({"id": ft.id, "kind": "pool" if pool else "pond", "name": ft.tags.get("name"), "poly": p,
                        "level": level})
    return out


def campus_area(osm: OSM):
    polys = []
    for ft in osm.areas(lambda t: t.get("amenity") in ("university", "college") or t.get("landuse") == "education"):
        polys += polygons_of(ft.geom)
    return unary_union(polys) if polys else None


def box_polygon(bounds):
    minx, maxx, minz, maxz = bounds
    return box(minx, minz, maxx, maxz)
