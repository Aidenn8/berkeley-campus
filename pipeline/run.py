"""Rebuilds public/data from cached sources (downloads them on the first run).

    cd pipeline && uv run python run.py

Stages: OSM -> world frame -> lidar survey (aligned, datum-checked) -> DTM -> buildings + shells -> trees ->
paths/points/creeks/ponds -> ground colour map -> outer DEM -> places -> traffic + street detail -> shops ->
packs + world.json.
"""
import json
import math
import shutil
import sys
import time
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))

from bake import config  # noqa: E402
from bake.buildings import MAT, collect, load_styles, measure, rectangularity, style  # noqa: E402
from bake.features import box_polygon, campus_area, creeks, path_lines, ponds, street_points  # noqa: E402
from bake.grids import core_bounds, core_grid  # noqa: E402
from bake.groundmap import render as render_ground  # noqa: E402
from bake.osm import OSM, fetch_osm, polygons_of  # noqa: E402
from bake.origin import make_frame  # noqa: E402
from bake.places import resolve as resolve_places  # noqa: E402
from bake.world import write_world  # noqa: E402
from bake.shells import bake_all  # noqa: E402
from bake.terrain import build_dtm, build_outer, core_dem, outer_grid, survey  # noqa: E402
from bake import trees as T  # noqa: E402
from bake.traffic import bake_traffic  # noqa: E402
from bake.shops import bake_shops  # noqa: E402

T0 = time.time()


def log(msg):
    print(f"[{time.time() - T0:6.1f}s] {msg}", flush=True)


def r2(v, d=2):
    return round(float(v), d)


def main():
    out = config.OUT
    out.mkdir(parents=True, exist_ok=True)
    report: dict = {}

    log("OSM")
    osm = OSM(fetch_osm())
    frame = make_frame(osm)
    osm.set_frame(frame)
    grid = core_grid(frame)
    bounds = core_bounds(frame)
    clip = box_polygon(bounds)
    log(f"origin lon {frame.lon0:.7f} lat {frame.lat0:.7f}; core grid {grid.nx} x {grid.nz} @ {grid.cell} m")

    buildings = collect(osm, bounds)
    log(f"{len(buildings)} OSM building outlines in the box")

    log("lidar survey")
    dem = core_dem(frame, grid)
    sv = survey(frame, grid, dem, [b.poly for b in buildings], log=lambda m: log(m))
    report["lidar"] = sv["info"]
    fine = sv["fine"]
    dtm = build_dtm(sv["gsum"], sv["gcnt"], 0.0)
    report["dtm"] = {"min": r2(dtm.min()), "max": r2(dtm.max())}
    np.save(config.CACHE / "dtm.npy", dtm)
    np.savez(config.CACHE / "survey.npz", gsum=sv["gsum"], gcnt=sv["gcnt"], dsm=sv["dsm"])
    np.save(config.CACHE / "dem15_core.npy", dem)

    log("buildings")
    styles = load_styles()
    kept = []
    for b in buildings:
        st = styles.get(b.id)
        if measure(b, dtm, grid, sv["dsm"], fine, sv["gcnt"], override=st):
            kept.append(b)
    for i, b in enumerate(kept):
        b.index = i
        st = style(b, styles)
        # curated roof shape steers the lidar result where the lidar fit is ambiguous
        if st and st.get("roof") == "flat" and b.roof != "flat":
            b.roof, b.slope, b.inset, b.top = "flat", 0.0, 0.0, b.eave
        f = b.fit
        if st and b.roof == "flat" and b.source == "lidar":
            want = st.get("roof")
            if want == "gabled" and rectangularity(b.poly) > 0.8 and f.get("gabSlope", 0) >= 0.3:
                b.roof, b.slope, b.eave = "gabled", f["gabSlope"], f["gabEave"]
            elif want in ("hipped", "pyramid", "mansard", "gabled") and f.get("hipSlope", 0) >= 0.3 \
                    and f.get("inHip", 0) >= 0.8 * f.get("inFlat", 1) and f["hipTop"] - f["hipEave"] >= 1.0:
                b.roof, b.slope, b.top, b.eave = "hipped", f["hipSlope"], f["hipTop"], f["hipEave"]
    chunks, tops = bake_all(kept, MAT, log=log)
    for b in kept:
        b.top = max(b.eave, tops.get(b.index, b.top))
        if b.roof == "hipped" and b.poly.minimum_rotated_rectangle.area > 0:
            r = np.asarray(b.poly.minimum_rotated_rectangle.exterior.coords)[:4]
            a, c = np.linalg.norm(r[1] - r[0]), np.linalg.norm(r[2] - r[1])
            if max(a, c) / max(min(a, c), 1e-6) < 1.15 and b.poly.area / (a * c) > 0.9:
                b.roof = "pyramid"
    from collections import Counter
    report["buildings"] = {
        "count": len(kept), "skipped": len(buildings) - len(kept),
        "roofs": dict(Counter(b.roof for b in kept)), "heightSource": dict(Counter(b.source for b in kept)),
        "mats": dict(Counter(b.mat for b in kept)), "curated": sum(1 for b in kept if b.id in styles),
    }
    log(f"  {report['buildings']}")

    log("trees")
    chm = T.chm_grid(sv["dsm"], fine, dtm, grid)
    bmask = np.zeros(grid.shape, bool)
    from bake.buildings import cells_in
    for b in kept:
        iz, ix, _, _ = cells_in(b.poly.buffer(1.5), grid)
        bmask[iz, ix] = True
    plist = path_lines(osm, clip.buffer(150))
    pond_list = ponds(osm, clip, dtm, grid)
    for p in pond_list:
        iz, ix, _, _ = cells_in(p["poly"], grid)
        bmask[iz, ix] = True
    ix, iz, th, sm = T.find_trees(chm, grid, bmask)
    rough = ndimage_std(chm, 5)[iz, ix]
    keep = rough > 0.45  # flat-topped peaks are unmapped structures, not trees
    ix, iz, th = ix[keep], iz[keep], th[keep]
    tr = T.crown_radius(sm, ix, iz, th)
    tr = T.limit_crowns(ix * grid.cell, iz * grid.cell, th, tr)
    # tall, needle-thin peaks are poles, cranes or tower edges, not trees
    keep = (tr >= 1.2) & (tr >= 0.06 * th)
    ix, iz, th, tr = ix[keep], iz[keep], th[keep], tr[keep]
    tx = grid.x0 + ix * grid.cell
    tz = grid.z0 + iz * grid.cell
    ty = dtm[iz, ix]
    osm_trees = []
    for ft in osm.points(lambda t: t.get("natural") == "tree"):
        s = T.osm_tree_species(ft.tags)
        if s is not None:
            osm_trees.append((ft.geom.x, ft.geom.y, s))
    grove = None
    gpolys = []
    for ft in osm.areas(lambda t: "eucalyptus" in (t.get("name", "") + t.get("genus", "") + t.get("species", "")).lower()
                        or t.get("leaf_type") == "eucalyptus"):
        gpolys += polygons_of(ft.geom)
    if gpolys:
        grove = shapely.union_all(gpolys)
    else:
        # Eucalyptus Grove (west end of campus, by the West Circle): use the curated place centre
        pl = json.loads((config.PIPELINE / "places.json").read_text())["places"]
        g = next((p for p in pl if p["id"] == "eucalyptus-grove"), None)
        if g:
            gx, gz = frame.lonlat_to_xz(*g["lonlat"])
            grove = shapely.Point(float(gx), float(gz)).buffer(max(60.0, g.get("radius", 60)))
    streets = shapely.union_all([p["line"] for p in plist if p["kind"] in ("road", "major")])
    tsp = T.species(tx, tz, th, tr, ty, osm_trees, grove, hills_y=160.0, street_lines=streets)
    inside = (tx >= bounds[0]) & (tx <= bounds[1]) & (tz >= bounds[2]) & (tz <= bounds[3])
    tx, tz, ty, th, tr, tsp = tx[inside], tz[inside], ty[inside], th[inside], tr[inside], tsp[inside]
    report["trees"] = {"count": int(len(tx)), "species": {k: int((tsp == v).sum()) for k, v in
                       (("oak", 0), ("redwood", 1), ("eucalyptus", 2), ("palm", 3), ("plane", 4), ("pine", 5), ("broadleaf", 6))},
                       "heightMedian": r2(np.median(th), 1), "heightMax": r2(th.max(), 1)}
    log(f"  {report['trees']}")

    log("paths, points, creeks, ponds")
    campus = campus_area(osm)
    pts = street_points(osm, clip, plist, campus)
    report["points"] = {"lamps": len(pts["lamps"]), **pts["stats"], "benches": len(pts["benches"]),
                        "fountains": len(pts["fountains"]), "bikeRacks": len(pts["bikeRacks"])}
    creek_list = creeks(osm, clip.buffer(150))

    log("ground colour map")
    gdir = out / "ground"
    if gdir.exists():
        shutil.rmtree(gdir)
    preview = config.CACHE / "ground_preview.png"
    tiles = render_ground(osm, plist, creek_list, pond_list, kept, bounds, mpp=0.5, tile_px=1024, outdir=gdir,
                          log=lambda m: None, preview=str(preview), lidar={"isum": sv["isum"], "gcnt": sv["gcnt"],
                          "chm": chm, "dtm": dtm, "grid": grid, "campus": campus})

    log("outer DEM")
    og = outer_grid()
    outer = build_outer(frame, og, grid, dtm)

    log("places")
    places = resolve_places(osm, frame, kept, clip, log=log)
    report["places"] = {"count": len(places), "berkeleyTime": sum(p["berkeleyTime"] for p in places)}

    # spawn: Sproul Plaza just south of Sather Gate, facing the Campanile
    gate = next((p for p in places if p["id"] == "sather-gate"), None)
    gx, gz = gate["center"] if gate else (-160.0, 150.0)
    sx, sz = gx - 4.0, gz + 24.0
    spawn = {"x": r2(sx, 1), "z": r2(sz, 1), "yaw": round(math.atan2(sx, sz), 3)}

    log("traffic and street detail")

    def ground(x, z):
        y = grid.sample(dtm, x, z)
        bad = ~np.isfinite(y)
        if bad.any():
            y[bad] = og.sample(outer, np.asarray(x, np.float64)[bad], np.asarray(z, np.float64)[bad])
        return np.nan_to_num(y, nan=0.0)

    # skybridges and similar overhead structures don't block people walking underneath
    walk_blds = [{"index": b.index, "poly": b.poly, "name": b.name,
                  "blocks": b.tags.get("building") not in ("bridge", "roof", "canopy")} for b in kept]
    traffic, details, report["traffic"] = bake_traffic(osm, bounds, walk_blds, ground, campus=campus, log=log)

    log("shops")
    shops, report["shops"] = bake_shops(osm, bounds, kept, plist, log=log)

    log("packs")
    wr = write_world(out, frame=frame, bounds=bounds, grid=grid, dtm=dtm, og=og, outer=outer, tiles=tiles, kept=kept,
                     chunks=chunks, tree_arrays=(tx, tz, ty, th, tr, tsp), pts=pts, creek_list=creek_list,
                     pond_list=pond_list, plist=plist, places=places, spawn=spawn, clip=clip, traffic=traffic,
                     details=details, shops=shops)
    sizes = wr["files"]
    report["shells"] = wr["shells"]
    report["files"] = sizes
    report["totalBytes"] = sum(sizes.values())
    report["spawn"] = spawn
    (config.PIPELINE / "report.json").write_text(json.dumps(report, indent=2))
    log(f"done: total {report['totalBytes'] / 1e6:.2f} MB")
    for k, v in sorted(sizes.items(), key=lambda kv: -kv[1])[:12]:
        log(f"  {k:28s} {v / 1024:9.1f} KB")


def ndimage_std(a, size):
    from scipy import ndimage

    m = ndimage.uniform_filter(a.astype(np.float64), size)
    m2 = ndimage.uniform_filter(a.astype(np.float64) ** 2, size)
    return np.sqrt(np.maximum(m2 - m * m, 0))


if __name__ == "__main__":
    main()
