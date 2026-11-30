"""Projections. World frame: x = east, y = up, z = south, in UTM 10N metres minus the origin."""
import numpy as np
from pyproj import Transformer

_ll_to_utm = Transformer.from_crs(4326, 32610, always_xy=True)
_utm_to_ll = Transformer.from_crs(32610, 4326, always_xy=True)
# EPT lidar is Web Mercator: reproject, never use its coordinates as metres (scale ~1.27x here).
_merc_to_utm = Transformer.from_crs(3857, 32610, always_xy=True)
_ll_to_merc = Transformer.from_crs(4326, 3857, always_xy=True)


class Frame:
    """World frame anchored at an origin given in UTM 10N (easting, northing)."""

    def __init__(self, e0: float, n0: float):
        self.e0 = float(e0)
        self.n0 = float(n0)
        lon, lat = _utm_to_ll.transform(self.e0, self.n0)
        self.lon0, self.lat0 = float(lon), float(lat)

    @classmethod
    def from_lonlat(cls, lon: float, lat: float) -> "Frame":
        e, n = _ll_to_utm.transform(lon, lat)
        return cls(e, n)

    def lonlat_to_xz(self, lon, lat):
        e, n = _ll_to_utm.transform(np.asarray(lon, dtype=np.float64), np.asarray(lat, dtype=np.float64))
        return e - self.e0, -(n - self.n0)

    def xz_to_lonlat(self, x, z):
        lon, lat = _utm_to_ll.transform(np.asarray(x, dtype=np.float64) + self.e0, self.n0 - np.asarray(z, dtype=np.float64))
        return lon, lat

    def merc_to_xz(self, mx, my):
        e, n = _merc_to_utm.transform(np.asarray(mx, dtype=np.float64), np.asarray(my, dtype=np.float64))
        return e - self.e0, -(n - self.n0)

    def xz_to_merc(self, x, z):
        lon, lat = self.xz_to_lonlat(x, z)
        return _ll_to_merc.transform(lon, lat)


def lonlat_to_merc(lon, lat):
    return _ll_to_merc.transform(lon, lat)


def utm_of_lonlat(lon, lat):
    return _ll_to_utm.transform(lon, lat)
