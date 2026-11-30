"""Curated places (pipeline/places.json) resolved against OSM: polygon, centre, building indices."""
import json
import math

from shapely.geometry import Point
from shapely.ops import unary_union

from . import config
from .osm import OSM, polygons_of


def _ring(p, digits=1):
    p = p.simplify(1.0, preserve_topology=True)
    from shapely.geometry.polygon import orient

    p = orient(p, -1.0)
    return [[round(x, digits), round(z, digits)] for x, z in list(p.exterior.coords)[:-1]]


def resolve(osm: OSM, frame, buildings, clip, log=print) -> list[dict]:
    data = json.loads((config.PIPELINE / "places.json").read_text())
    by_id = {b.id: b for b in buildings}
    out = []
    for e in data["places"]:
        geoms = []
        bidx = []
        for oid in e.get("osm", []):
            t, n = oid[0], int(oid[1:])
            g = None
            if t == "w" and n in osm.ways:
                g = osm.way_polygon(n) or osm.way_line(n)
            elif t == "r" and n in osm.rels:
                g = osm.relation_polygon(n)
            elif t == "n" and n in osm.nodes:
                g = Point(*osm.xz(n))
            if g is not None:
                geoms.append(g)
            if oid in by_id:
                bidx.append(by_id[oid].index)
        # building parts and areas that contain a baked building (e.g. a campus area with several halls)
        polys = [p for g in geoms for p in polygons_of(g)]
        if polys:
            u = unary_union(polys)
            for b in buildings:
                if b.index not in bidx and u.contains(b.poly.representative_point()) and b.poly.area > 0.5 * u.intersection(b.poly).area:
                    if e["kind"] in ("building", "landmark", "residence", "sport"):
                        bidx.append(b.index)
        # building parts (e.g. Physics South is a part of one OSM building): link the baked building holding them
        if e["kind"] in ("building", "landmark", "residence", "sport"):
            for p in polys:
                rp = p.representative_point()
                for b in buildings:
                    if b.index not in bidx and b.poly.contains(rp):
                        bidx.append(b.index)
        # streets: corridor along the named ways
        if e["kind"] == "street" and not polys:
            lines = [osm.way_line(w) for w, (nds, t) in osm.ways.items() if t.get("name") == e["name"] and "highway" in t]
            lines = [ln.intersection(clip) for ln in lines if ln is not None]
            lines = [ln for ln in lines if not ln.is_empty]
            if lines:
                polys = polygons_of(unary_union([ln.buffer(14, cap_style="flat") for ln in lines]))
        if e["id"] == "strawberry-creek" and not polys:
            lines = [osm.way_line(w) for w, (nds, t) in osm.ways.items() if t.get("waterway") and "Strawberry" in t.get("name", "")]
            lines = [ln.intersection(clip) for ln in lines if ln is not None]
            if lines:
                polys = polygons_of(unary_union([ln.buffer(18) for ln in lines if not ln.is_empty]))
        place = {"id": e["id"], "name": e["name"], "caption": e["caption"], "kind": e["kind"]}
        if polys:
            u = unary_union(polys)
            if e["kind"] in ("building", "landmark", "residence", "sport") and u.area < 20000:
                u = u.buffer(6.0)  # you "arrive" when you reach the building, not only inside it
            u = u.intersection(clip)
            ps = polygons_of(u)
            if ps:
                main = max(ps, key=lambda p: p.area)
                c = main.representative_point() if not main.centroid.within(main) else main.centroid
                place["center"] = [round(c.x, 1), round(c.y, 1)]
                place["radius"] = round(max(8.0, math.sqrt(u.area / math.pi)), 1)
                place["polygon"] = _ring(main)
        if "center" not in place:
            lon, lat = e["lonlat"]
            x, z = frame.lonlat_to_xz(lon, lat)
            place["center"] = [round(float(x), 1), round(float(z), 1)]
            place["radius"] = float(e.get("radius", 30))
        if bidx:
            place["buildings"] = sorted(set(bidx))
        place["berkeleyTime"] = bool(e.get("berkeleyTime", False))
        place["source"] = e["source"]
        out.append(place)
    return out
