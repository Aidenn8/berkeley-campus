"""
Index of geotagged Wikimedia Commons photos in the playable box, for comparing the game with the real campus.
Writes cache/audit/photos.json: title, lat, lon, x, z (world metres), heading (degrees clockwise from north, when
the camera recorded it), date, licence, author, page, thumb (1280 px wide). Photos are only looked at, never shipped.

  uv run python -m audit.photos
  uv run python -m audit.photos --near -150 218 80     # list photos within 80 m of a world position
"""
import argparse
import json
import math
import time
from fractions import Fraction

import requests
from pyproj import Transformer

from bake import config

API = "https://commons.wikimedia.org/w/api.php"
PATH = config.CACHE / "audit" / "photos.json"


def ask(s: requests.Session, **params) -> dict:
    """One API call at a polite pace, waiting as long as the server asks when it says to slow down."""
    for attempt in range(8):
        r = s.get(API, params=dict(params, format="json", maxlag=5), timeout=120)
        if r.ok and r.headers.get("content-type", "").startswith("application/json"):
            d = r.json()
            if "error" not in d:
                time.sleep(0.4)
                return d
        time.sleep(min(60, float(r.headers.get("retry-after") or 5 * (attempt + 1))))
    raise RuntimeError(f"Commons API keeps refusing: {r.status_code} {r.text[:200]}")


def number(v) -> float | None:
    """EXIF numbers arrive as 12.5 or "2503/20"."""
    try:
        return float(Fraction(str(v).strip()))
    except (ValueError, ZeroDivisionError):
        return None


def build() -> list[dict]:
    s = requests.Session()
    s.headers["User-Agent"] = "campus-map-build/0.1 (map accuracy check)"
    world = json.loads((config.REPO / "public" / "data" / "world.json").read_text())
    o = world["meta"]["origin"]
    tr = Transformer.from_crs(4326, 32610, always_xy=True)
    ox, oy = tr.transform(o["lon"], o["lat"])
    found: dict[int, dict] = {}
    lat = config.SOUTH
    while lat < config.NORTH + 0.003:
        lon = -122.2700
        while lon < -122.2400:
            r = ask(s, action="query", list="geosearch", gscoord=f"{lat:.5f}|{lon:.5f}", gsradius=350,
                    gsnamespace=6, gslimit=500, gsprimary="all")
            for g in r.get("query", {}).get("geosearch", []):
                found[g["pageid"]] = g
            lon += 0.0050
        lat += 0.0040
    ids, out = list(found), []
    for i in range(0, len(ids), 50):
        r = ask(s, action="query", pageids="|".join(map(str, ids[i:i + 50])), prop="imageinfo",
                iiprop="url|extmetadata|commonmetadata|size|mime", iiurlwidth=1280,
                iiextmetadatafilter="DateTimeOriginal|LicenseShortName|Artist")
        for pid, p in r["query"]["pages"].items():
            ii = (p.get("imageinfo") or [None])[0]
            if not ii or not ii.get("mime", "").startswith("image/"):
                continue
            g = found[int(pid)]
            X, Y = tr.transform(g["lon"], g["lat"])
            cm = {m["name"]: m["value"] for m in ii.get("commonmetadata") or []}
            ex = {k: v.get("value") for k, v in (ii.get("extmetadata") or {}).items()}
            heading = number(cm.get("GPSImgDirection"))
            out.append(dict(title=p["title"], lat=g["lat"], lon=g["lon"], x=round(X - ox, 1), z=round(oy - Y, 1), heading=heading,
                            date=str(ex.get("DateTimeOriginal") or cm.get("DateTimeOriginal") or "")[:40], licence=ex.get("LicenseShortName"),
                            focal35=cm.get("FocalLengthIn35mmFilm"), page=ii["descriptionurl"], thumb=ii["thumburl"], w=ii["width"], h=ii["height"]))
    PATH.parent.mkdir(parents=True, exist_ok=True)
    PATH.write_text(json.dumps(out, indent=1))
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--near", nargs=3, type=float, metavar=("X", "Z", "R"))
    o = ap.parse_args()
    P = json.loads(PATH.read_text()) if PATH.exists() else build()
    if o.near:
        x, z, rad = o.near
        for p in sorted((p for p in P if math.hypot(p["x"] - x, p["z"] - z) <= rad), key=lambda p: math.hypot(p["x"] - x, p["z"] - z)):
            print(f"{p['x']:8.0f} {p['z']:7.0f} hdg {p['heading'] if p['heading'] is None else round(p['heading'])!s:>5} {p['date'][:10]:10s} {p['title'][5:75]}  {p['thumb']}")
    else:
        print(len(P), "photos,", sum(p["heading"] is not None for p in P), "with a camera heading")
