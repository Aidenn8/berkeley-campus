import gzip
import json
import math

import numpy as np
import pytest
from pyproj import Geod
from shapely.geometry import Point, Polygon

from bake import config
from bake.buildings import Bldg, classify_roof, collect, footprint_ccw_from_above, measure
from bake.geo import Frame, lonlat_to_merc
from bake.pack import Pack, TYPES, decode_grid, encode_grid
from bake.roofs import Mesh, hipped_roof, max_inset, walls
from bake.terrain import choose_offset, datum_offset, push_pull_fill

GEOD = Geod(ellps="WGS84")


def find_building(osm, frame, name):
    from bake.grids import core_bounds

    for b in collect(osm, core_bounds(frame)):
        if b.name == name:
            return b
    raise LookupError(name)


# ------------------------------------------------------------------ projection

def test_projection_origin(osm, frame):
    from bake.origin import campanile_way

    wid = campanile_way(osm)
    poly = osm.way_polygon(wid)
    c = poly.centroid
    assert abs(c.x) < 0.01 and abs(c.y) < 0.01
    # and the origin really is the Campanile (about 37.8721 N, 122.2578 W)
    assert abs(frame.lat0 - 37.8721) < 0.0005 and abs(frame.lon0 + 122.2578) < 0.0005


def test_axes_east_and_south(frame):
    x, z = frame.lonlat_to_xz(frame.lon0 + 0.001, frame.lat0)
    assert x > 80 and abs(z) < 1.5  # east is +x
    x, z = frame.lonlat_to_xz(frame.lon0, frame.lat0 + 0.001)
    assert z < -100 and abs(x) < 1.5  # north is -z


def test_epsg3857_scale(frame):
    """Two points 100 m apart on the ground are 100 m apart in the world, not ~127 m (the Mercator scale)."""
    lon0, lat0 = frame.lon0, frame.lat0
    lon1, lat1, _ = GEOD.fwd(lon0, lat0, 63.0, 100.0)  # 100 m toward ENE
    (mx0, my0), (mx1, my1) = lonlat_to_merc(lon0, lat0), lonlat_to_merc(lon1, lat1)
    merc_dist = math.hypot(mx1 - mx0, my1 - my0)
    assert 120 < merc_dist < 135  # the raw EPT coordinates are NOT metres
    x0, z0 = frame.merc_to_xz(mx0, my0)
    x1, z1 = frame.merc_to_xz(mx1, my1)
    assert abs(math.hypot(x1 - x0, z1 - z0) - 100.0) < 0.5


def test_epsg3857_scale_on_real_lidar(frame):
    """The same check on two real ground returns from one cached EPT node."""
    from bake.lidar import EPT, GROUND

    e = EPT(config.EPT_PRIMARY)
    nodes = sorted((config.CACHE / "ept" / config.EPT_PRIMARY / "data").glob("10-*.laz"))
    if not nodes:
        pytest.skip("no cached lidar nodes")
    x, z, y, cls, _ = e.read(nodes[len(nodes) // 2].stem, frame)
    g = cls == GROUND
    x, z = x[g], z[g]
    if len(x) < 100:
        pytest.skip("too few ground points in node")
    import laspy

    las = laspy.read(nodes[len(nodes) // 2])
    mx, my = np.asarray(las.x)[g], np.asarray(las.y)[g]
    i = 0
    d = np.hypot(x - x[i], z - z[i])
    j = int(np.argmin(np.abs(d - 100)))
    from pyproj import Transformer

    t = Transformer.from_crs(3857, 4326, always_xy=True)
    (lo0, la0), (lo1, la1) = t.transform(mx[i], my[i]), t.transform(mx[j], my[j])
    true = GEOD.inv(lo0, la0, lo1, la1)[2]
    assert abs(d[j] - true) < 0.5
    assert math.hypot(mx[j] - mx[i], my[j] - my[i]) > 1.2 * true


# ------------------------------------------------------------------ vertical datum

def test_datum_offset_detects_ellipsoidal_heights():
    """A lidar surface 32 m below the DEM (ellipsoidal vs orthometric) is detected and corrected."""
    rng = np.random.default_rng(1)
    zz, xx = np.mgrid[0:200, 0:200]
    dem = 80 + 0.002 * xx + 0.001 * zz
    lidar = dem - 32.2 + rng.normal(0, 0.05, dem.shape)
    lidar[rng.random(dem.shape) < 0.5] = np.nan  # only half the cells have ground returns
    off, n = datum_offset(lidar, dem)
    assert n > 1000 and abs(off - 32.2) < 0.05
    applied = choose_offset(off)
    assert abs(np.nanmedian(lidar + applied - dem)) < 0.05
    # a tiny difference (DEM noise) is not treated as a datum change
    assert choose_offset(0.3) == 0.0


OPEN_POINTS = {  # flat, open ground (lawns, fields, plaza)
    "Memorial Glade": (-122.2596, 37.8729),
    "Goldman Field": (-122.2647, 37.86907),
    "Levine-Fricke Field": (-122.24752, 37.87179),
    "Golden Bear Recreation field": (-122.2480, 37.8655),
    "Sproul Plaza": (-122.2590, 37.8693),
}


def test_datum(frame, survey):
    """Corrected lidar ground agrees with the terrain-tile DEM within 1.5 m at five open points."""
    from bake.terrain import ground_mean

    if not (config.CACHE / "dem15_core.npy").exists():
        pytest.skip("DEM cache missing")
    dem = np.load(config.CACHE / "dem15_core.npy")
    g = survey["grid"]
    gm = ground_mean(survey["gsum"], survey["gcnt"])
    report = json.loads((config.PIPELINE / "report.json").read_text())
    # the measured datum difference is recorded, and it is small for this survey (already NAVD88)
    assert abs(report["lidar"]["primary"]["datumMeasured"]) < 1.0
    for name, (lon, lat) in OPEN_POINTS.items():
        x, z = frame.lonlat_to_xz(lon, lat)
        ix, iz = g.index(x, z)
        win = gm[iz - 3:iz + 4, ix - 3:ix + 4]
        assert np.isfinite(win).sum() >= 5, name
        lidar = float(np.nanmedian(win))
        assert abs(lidar - float(dem[iz, ix])) < 1.5, (name, lidar, float(dem[iz, ix]))


# ------------------------------------------------------------------ buildings

def _measured(osm, frame, survey, name):
    b = find_building(osm, frame, name)
    ok = measure(b, survey["dtm"], survey["grid"], survey["dsm"], survey["fine"], survey["gcnt"])
    assert ok
    return b


def test_building_heights(osm, frame, survey):
    camp = _measured(osm, frame, survey, "The Campanile (Sather Tower)")
    assert 93.0 <= camp.top - camp.base <= 96.0, camp.top - camp.base  # 307 ft = 93.6 m
    doe = _measured(osm, frame, survey, "Doe Memorial Library")
    assert 15.0 <= doe.eave - doe.base <= 30.0, doe.eave - doe.base
    evans = _measured(osm, frame, survey, "Evans Hall")
    assert 40.0 <= evans.eave - evans.base <= 55.0  # 10-11 storeys on a slope


def test_roof_classes(osm, frame, survey):
    assert _measured(osm, frame, survey, "Evans Hall").roof == "flat"
    assert _measured(osm, frame, survey, "Cory Hall").roof == "flat"
    assert _measured(osm, frame, survey, "California Hall").roof == "hipped"
    assert _measured(osm, frame, survey, "Wellman Hall").roof == "hipped"


def _hip_points(poly, eave, slope, step=0.5, noise=0.05, seed=0):
    rng = np.random.default_rng(seed)
    x0, z0, x1, z1 = poly.bounds
    xs, zs = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step))
    pts = [(x, z) for x, z in zip(xs.ravel(), zs.ravel()) if poly.buffer(-0.5).contains(Point(x, z))]
    d = np.array([poly.boundary.distance(Point(p)) for p in pts])
    return d, eave + slope * d + rng.normal(0, noise, len(d))


def test_classify_roof_synthetic():
    rect = Polygon([(0, 0), (30, 0), (30, 14), (0, 14)])
    d, y = _hip_points(rect, 100.0, 0.55)
    r = classify_roof(y, d, None, max_inset(rect), None)
    assert r["roof"] == "hipped" and abs(r["slope"] - 0.55) < 0.08 and abs(r["eave"] - 100.0) < 0.4
    # flat roof with a penthouse in the middle stays flat
    y_flat = np.where(d > 4.5, 103.0, 100.0) + np.random.default_rng(2).normal(0, 0.05, len(d))
    assert classify_roof(y_flat, d, None, max_inset(rect), None)["roof"] == "flat"


# ------------------------------------------------------------------ geometry

def test_hipped_roof_geometry():
    poly = Polygon([(0, 0), (30, 0), (30, 10), (10, 10), (10, 30), (0, 30)])
    m = Mesh()
    top = hipped_roof(m, poly, 10.0, 0.5)
    P, T = np.array(m.pos), np.array(m.tri)
    a = P[T]
    area = 0.5 * np.abs((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 2] - a[:, 0, 2]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 2] - a[:, 0, 2])).sum()
    assert abs(area - poly.area) < 1e-6
    assert abs(top - 12.5) < 0.05 and P[:, 1].min() >= 10.0 - 1e-9
    # every roof vertex lies on eave + slope * (distance to the edge): exact straight-skeleton faces here
    for x, y, z in P:
        assert abs(y - (10.0 + 0.5 * poly.boundary.distance(Point(x, z)))) < 0.06
    assert (np.array(m.nor)[:, 1] > 0).all()


def test_walls_outward_and_footprint_ccw():
    poly = Polygon([(0, 0), (0, 8), (12, 8), (12, 0)])
    m = Mesh()
    walls(m, poly, 0.0, lambda p: np.full(len(p), 6.0))
    P, N = np.array(m.pos), np.array(m.nor)
    c = np.array([6.0, 4.0])
    assert ((P[:, [0, 2]] - c) * N[:, [0, 2]]).sum(axis=1).min() > 0
    fp, _ = footprint_ccw_from_above(poly)
    area = sum(ax * bz - bx * az for (ax, az), (bx, bz) in zip(fp, fp[1:] + fp[:1]))
    assert area < 0  # counter-clockwise seen from above with z pointing south


# ------------------------------------------------------------------ packs

def test_pack_roundtrip(tmp_path):
    rng = np.random.default_rng(3)
    h = (60 + np.cumsum(rng.normal(0, 0.3, (40, 55)), axis=1)).astype(np.float32)
    h[5, 5] = 300.0  # a big jump survives the 16-bit residual wrap
    lo, hi, base = encode_grid(h, 0.02)
    back = decode_grid(lo, hi, 55, 40, base, 0.02)
    assert np.abs(back - h).max() <= 0.0101
    p = Pack()
    arrays = {
        "a": np.arange(7, dtype=np.uint8), "b": np.array([-3, 2, 1000], np.int16), "c": rng.random(5).astype(np.float32),
        "d": np.array([1, 70000], np.uint32), "e": np.array([-1, 1], np.int8), "lo": lo,
    }
    for k, v in arrays.items():
        p.add(k, v)
    n = p.write(tmp_path / "x.bin.gz")
    raw = gzip.decompress((tmp_path / "x.bin.gz").read_bytes())
    assert n == (tmp_path / "x.bin.gz").stat().st_size
    rev = {v: k for k, v in TYPES.items()}
    for k, v in arrays.items():
        d = p.arrays[k]
        assert d["offset"] % 4 == 0
        got = np.frombuffer(raw, dtype=np.dtype(rev[d["type"]]).newbyteorder("<"), count=d["length"], offset=d["offset"])
        assert np.array_equal(got, v.ravel())


def test_push_pull_fill_keeps_data_and_fills_gaps():
    zz, xx = np.mgrid[0:64, 0:80]
    v = 10 + 0.1 * xx + 0.05 * zz
    valid = np.ones_like(v, bool)
    valid[20:40, 30:60] = False
    out = push_pull_fill(np.where(valid, v, np.nan), valid)
    assert np.array_equal(out[valid], v[valid])
    assert np.isfinite(out).all() and np.abs(out - v).max() < 1.5


def test_frame_roundtrip():
    f = Frame(565273.88, 4191879.51)
    x, z = f.lonlat_to_xz(-122.25, 37.87)
    lon, lat = f.xz_to_lonlat(x, z)
    assert abs(lon + 122.25) < 1e-9 and abs(lat - 37.87) < 1e-9


# ------------------------------------------------------------------ outputs

def test_world_json_budget_and_shape():
    path = config.OUT / "world.json"
    if not path.exists():
        pytest.skip("no build output yet")
    w = json.loads(path.read_text())
    total = path.stat().st_size + sum(f["bytes"] for f in w["files"])
    assert total < 20_000_000
    for f in w["files"]:
        assert (config.OUT / f["path"]).stat().st_size == f["bytes"]
    assert any("OpenStreetMap" in a for a in w["meta"]["attributions"])
    assert any("3D Elevation Program" in a for a in w["meta"]["attributions"])
    assert any("Terrain Tiles" in a for a in w["meta"]["attributions"])
    names = {b.get("name") for b in w["buildings"]}
    assert "The Campanile (Sather Tower)" in names
    for old in ("Barrows Hall", "Boalt Hall", "Kroeber Hall", "Moses Hall", "Wurster Hall", "LeConte Hall"):
        assert old not in names
    assert 40 <= len(w["places"]) <= 60
    for p in w["places"]:
        assert p["source"].startswith("https://") and p["caption"]
