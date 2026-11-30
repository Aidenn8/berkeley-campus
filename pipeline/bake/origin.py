"""World origin: centroid of the OSM footprint of The Campanile (Sather Tower), in UTM 10N."""
from shapely.geometry import Polygon

from . import config
from .geo import Frame, utm_of_lonlat
from .osm import OSM


def campanile_way(osm: OSM) -> int:
    for wid, (nds, tags) in osm.ways.items():
        if "building" in tags and config.ORIGIN_NAME in tags.get("name", ""):
            return wid
    raise LookupError("Campanile footprint not found in OSM")


def campanile_utm_polygon(osm: OSM) -> Polygon:
    ll = osm.way_lonlat(campanile_way(osm))
    e, n = utm_of_lonlat([p[0] for p in ll], [p[1] for p in ll])
    return Polygon(list(zip(e, n)))


def make_frame(osm: OSM) -> Frame:
    c = campanile_utm_polygon(osm).centroid
    return Frame(c.x, c.y)
