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
from shapely.geometry import Point
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))

from bake import config  # noqa: E402
from bake import changes as C  # noqa: E402
from bake import imagery, kerbs, lamps, roads, streetside, wires  # noqa: E402
from bake.buildings import MAT, collect, load_styles, measure, rectangularity, style  # noqa: E402
from bake.features import box_polygon, campus_area, creeks, path_lines, ponds, street_points  # noqa: E402
from bake.grids import core_bounds, core_grid  # noqa: E402
from bake.massing import alter, newer, shape_all  # noqa: E402
from bake.groundmap import render as render_ground  # noqa: E402
from bake.osm import OSM, fetch_osm  # noqa: E402
from bake.origin import make_frame  # noqa: E402
from bake.surfaces import ID, PAVED, walk_on_paving  # noqa: E402
from bake.places import resolve as resolve_places  # noqa: E402
from bake.world import write_world  # noqa: E402
from bake.shells import bake_all  # noqa: E402
from bake.colours import RoofPhoto, load_kits, paint_roofs, paint_walls, resolve_looks  # noqa: E402
from bake.grades import regrade  # noqa: E402
from bake.lots import assign_types, load_parcels, load_years, soft_addresses  # noqa: E402
from bake.levels import Levels  # noqa: E402
from bake.terrain import build_dtm, build_outer, close_shafts, core_dem, outer_grid, survey  # noqa: E402
from bake import trees as T  # noqa: E402
from bake.canopy import vegetation  # noqa: E402
from bake.zones import Survey  # noqa: E402
from bake.traffic import bake_traffic, blocks  # noqa: E402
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
    # Raised decks and the steps to them: part of `dtm`, but not of the height grid the game draws (levels.ground).
    bare = close_shafts(build_dtm(sv["gsum"], sv["gcnt"], 0.0), sv["dsm"], log=log)
    levels = Levels(regrade(bare, grid), sv["dsm"], grid, [b.poly for b in buildings])
    dtm = levels.stand
    report["dtm"] = {"min": r2(dtm.min()), "max": r2(dtm.max())}
    report["levels"] = levels.report
    np.save(config.CACHE / "dtm.npy", dtm)
    np.savez(config.CACHE / "survey.npz", gsum=sv["gsum"], gcnt=sv["gcnt"], dsm=sv["dsm"])
    np.save(config.CACHE / "dem15_core.npy", dem)

    log("buildings")
    styles = load_styles()
    changes = C.load(frame)
    gone, renamed = C.gone(changes), C.names(changes)
    new = {b.id: b for b in newer(changes, {b.id: b for b in buildings}, dtm, grid)}
    kept = []
    for b in buildings:
        if b.id in gone:
            if b.id in new:
                kept.append(new[b.id])
            continue
        b.name = renamed.get(b.id, b.name)
        st = styles.get(b.id)
        if measure(b, dtm, grid, sv["dsm"], fine, sv["gcnt"], override=st):
            kept.append(b)
    kept += [b for b in new.values() if all(b is not k for k in kept)]
    for i, b in enumerate(kept):
        b.index = i
        if b.id in new:
            continue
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
    altered = {o: c for c in changes if c.action == "alter" for o in c.osm}
    for b in kept:
        if b.id in altered:
            alter(b, altered[b.id])
    nd = imagery.ndvi(np.asarray(imagery.load(frame, grid)[0])).astype(np.float32).reshape(fine.nz, 2, fine.nx, 2).mean((1, 3))
    report["zones"] = shape_all(kept, Survey(sv["dsm"], fine, dtm, grid, sv["gcnt"], nd), osm, cache=config.CACHE / "zones.pkl", log=log)
    del nd
    log(f"  {report['zones']}")
    chunks, tops = bake_all(kept, MAT, log=log)
    for b in kept:
        b.top = max(b.eave, tops.get(b.index, b.top))
        if not b.zones and b.roof == "hipped" and b.poly.minimum_rotated_rectangle.area > 0:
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

    log("roof colours and facades")
    photo = RoofPhoto(frame, grid)
    newer_ids = {o for c in changes if c.action != "rename" for o in c.osm} | set(new)  # not standing when the photo was flown
    roof_tints = paint_roofs(chunks, kept, photo, styles, grid, dtm, fine, sv["dsm"], newer_ids, log=log)
    C.tint_roofs(chunks, kept, changes, roof_tints)
    walls = paint_walls(kept, photo, styles, newer_ids)
    report["flats"] = assign_types(kept, load_parcels(frame), soft_addresses(), styles, newer_ids, log, load_years(frame))
    looks = resolve_looks(kept, styles, load_kits(), changes)
    report["looks"] = {"facades": len(looks), "wallsFromPhoto": walls, "buildings": sum(getattr(b, "look", None) is not None for b in kept),
                       "roofsFromPhoto": sum(getattr(b, "roof_kind", None) is not None for b in kept)}

    plist = path_lines(osm, clip.buffer(150))
    pond_list = ponds(osm, clip, dtm, grid)

    log("streets")
    graph = roads.build_graph(osm, bounds, kerbs=kerbs.load())
    graph.report["kerbs"]["paths"] = kerbs.fit_paths(plist, graph)
    bed = kerbs.roadbed(graph)
    drawn = bed + kerbs.junctions(graph)  # with the corners of the junctions as the game rounds them
    drawn += kerbs.islands(graph, drawn)[1]
    streets = {"bed": drawn, "medians": streetside.medians(graph, bed, campus=campus_area(osm)), "aisles": streetside.aisles(osm, graph),
               "arms": [e["line"] for e in streetside.load()["arms"]],
               "wires": wires.sides(graph, sv["dsm"], dtm, grid, [b.poly for b in kept], [e["street"] for e in streetside.load()["underground"]])}
    log(f"  {graph.report['kerbs']}; {len(streets['medians'])} medians, {len(streets['aisles'])} side aisles, "
        f"{sum(e.line.length for e, w in zip(graph.edges, streets['wires']) if w) / 1000:.1f} km of streets with overhead wires")

    log("paths, points, creeks, ponds")
    campus = campus_area(osm)
    pts = street_points(osm, clip, plist)
    closed = unary_union([c.site.poly for c in changes if c.site is not None and c.site.fence])
    guessed = []
    pts["lamps"], lamp_stats = lamps.place(pts["lamps"], plist, campus, clip, sv["dsm"], levels.stand, grid, [b.poly for b in kept], closed, made=guessed)
    pts["lamps"], off = kerbs.off_road(pts["lamps"], drawn + [a["area"] for a in streets["aisles"]])
    lamp_stats.update({"backToTheKerb": off["back"], "inTheRoad": off["gone"]})
    for k in ("benches", "bikeRacks", "fountains"):  # nothing stands behind the fences of a building site
        pts[k] = [e for e in pts[k] if not closed.contains(Point(e["x"], e["z"]))]
    report["points"] = {"lamps": len(pts["lamps"]), **lamp_stats, "benches": len(pts["benches"]),
                        "fountains": len(pts["fountains"]), "bikeRacks": len(pts["bikeRacks"])}
    creek_list = creeks(osm, clip.buffer(150))

    log("ground colour map")
    gdir = out / "ground"
    if gdir.exists():
        shutil.rmtree(gdir)
    preview = config.CACHE / "ground_preview.png"
    surface = render_ground(osm, plist, creek_list, pond_list, kept, bounds, mpp=0.5, tile_px=1024, outdir=gdir,
                            log=lambda m: None, preview=str(preview), changes=changes,
                            lidar={"dtm": dtm, "dsm": sv["dsm"], "grid": grid, "campus": campus}, streets=streets)
    tiles = surface["tiles"]
    report["ground"] = surface["stats"]
    pts["lamps"], report["points"]["lampsOffPaving"] = lamps.beside_paving(pts["lamps"], guessed, surface["labels"], surface["origin"], 0.5, [ID[k] for k in PAVED])
    report["points"]["lamps"] = len(pts["lamps"])
    log(f"  {surface['stats']}")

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
        y = levels.at(x, z)
        bad = ~np.isfinite(y)
        if bad.any():
            y[bad] = og.sample(outer, np.asarray(x, np.float64)[bad], np.asarray(z, np.float64)[bad])
        return np.nan_to_num(y, nan=0.0)

    # skybridges and similar overhead structures don't block people walking underneath
    walk_blds = [{"index": b.index, "poly": b.poly, "name": b.name,
                  "blocks": blocks(b.tags, [z.open or z.lo is not None for z in b.zones])} for b in kept]
    barriers = levels.barriers()
    traffic, details, report["traffic"] = bake_traffic(osm, bounds, walk_blds, ground, campus=campus, closed=barriers, graph=graph, streets=streets, log=log)

    report["ground"]["walks"] = walk_on_paving(plist, traffic, [b["poly"] for b in walk_blds if b["blocks"]] + barriers, ground)
    log(f"  {report['ground']['walks']}")
    report["levels"]["pathsCut"] = levels.cut_paths(traffic)

    # After the ground and the walks: those move paths to where the photo shows them, and trunks keep off all paths.
    log("trees")
    veg = vegetation(frame, grid, dtm, sv["info"], log=log)
    tw = T.bake(osm, frame, grid, dsm=sv["dsm"], dtm=dtm, veg=veg, footprints=[b.poly for b in kept], plist=plist, pond_list=pond_list,
                creek_list=creek_list, campus=campus, changes=changes, ground=(surface["labels"], surface["origin"]),
                roadway=drawn + [a["area"] for a in streets["aisles"]], log=log)
    report["trees"] = tw["report"]
    log(f"  {report['trees']}")

    log("shops")
    shops, report["shops"] = bake_shops(osm, bounds, kept, plist, log=log)

    log("packs")
    wr = write_world(out, frame=frame, bounds=bounds, grid=grid, dtm=levels.ground, og=og, outer=outer, tiles=tiles, kept=kept,
                     chunks=chunks, tree_arrays=(tw["x"], tw["z"], tw["y"], tw["h"], tw["r"], tw["kind"]), under=tw["under"], pts=pts, creek_list=creek_list,
                     pond_list=pond_list, plist=plist, places=places, spawn=spawn, clip=clip, traffic=traffic,
                     details=details, shops=shops, roof_tints=roof_tints, looks=looks,
                     ground_detail={**{k: surface[k] for k in ("axes", "tint", "paint", "bays")}, "terraces": levels.draw()})
    sizes = wr["files"]
    report["shells"] = wr["shells"]
    report["files"] = sizes
    report["totalBytes"] = sum(sizes.values())
    report["spawn"] = spawn
    (config.PIPELINE / "report.json").write_text(json.dumps(report, indent=2))
    log(f"done: total {report['totalBytes'] / 1e6:.2f} MB")
    for k, v in sorted(sizes.items(), key=lambda kv: -kv[1])[:12]:
        log(f"  {k:28s} {v / 1024:9.1f} KB")


if __name__ == "__main__":
    main()
