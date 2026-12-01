"""Writes public/data: the gzip packs and world.json (shared by run.py and the test fixture)."""
import datetime
import json
import math

import numpy as np
from shapely.geometry.polygon import orient

from .buildings import MAT, ROOF, footprint_ccw_from_above
from .pack import Pack, encode_grid, normal_i8, quantize_unit


def r2(v, d=2):
    return round(float(v), d)


def line_pts(ln, tol=0.3, d=1):
    ln = ln.simplify(tol)
    return [[round(x, d), round(z, d)] for x, z in ln.coords]


def _dm(v):
    """Metres -> int16 decimetres (+-3276 m around the origin)."""
    q = np.round(np.asarray(v, np.float64) * 10)
    if len(q) and (q.min() < -32768 or q.max() > 32767):
        raise ValueError("coordinate outside the int16 decimetre range")
    return q.astype(np.int16)


CONTROL_ID = {"none": 0, "signal": 1, "stop": 2, "yield": 3}
ROAD_KIND_ID = {"major": 0, "road": 1, "service": 2}


def pack_traffic(traffic: dict, pk: Pack) -> dict:
    """Adds the traffic arrays to `pk`; returns the world.json "traffic" section (small lists inline).

    Arrays (all little-endian): road nodes rnX/rnZ (i16 dm), rnY (u16 cm above yBase), rnC (u8 control);
    edges reA/reB (u32), reP (u32 point offsets, edges + 1), rpX/rpZ (i16 dm polyline points), reL (u8 lanesAB |
    lanesBA << 4), reS (u8 speed, 0.1 m/s), reK (u8 kind), reW (u16 width, cm), reN (u16 name index + 1, 0 none),
    reF (u8 bit 0 parkingAB, bit 1 parkingBA); crossings cX/cZ (i16 dm), cE (u32 edge), cT (u16 t * 65535),
    cS (u8 signal), cW (u8 width, dm); walking graph pnX/pnZ (i16 dm), pnY (u16 cm above yBase), peA (u32 delta
    of the first node from the previous edge's), peD (u32 second node minus first), peK (u8 kind); doors
    enX/enZ (i16 dm), enB (u16 building), enY (i16 yaw * 10000), enM (u8 main)."""
    nodes, edges = traffic["nodes"], traffic["edges"]
    ped = traffic["ped"]
    pn = np.asarray(ped["nodes"], np.float64).reshape(-1, 3)
    ys = [n["y"] for n in nodes] + list(pn[:, 1])
    ybase = float(math.floor(min(ys))) if ys else 0.0

    def cm(v):
        return np.clip(np.round((np.asarray(v, np.float64) - ybase) * 100), 0, 65535).astype(np.uint16)

    pk.add("rnX", _dm([n["x"] for n in nodes]))
    pk.add("rnZ", _dm([n["z"] for n in nodes]))
    pk.add("rnY", cm([n["y"] for n in nodes]))
    pk.add("rnC", np.array([CONTROL_ID[n["control"]] for n in nodes], np.uint8))
    names = sorted({e["name"] for e in edges if e.get("name")})
    name_id = {n: i + 1 for i, n in enumerate(names)}
    offs = np.cumsum([0] + [len(e["points"]) for e in edges]).astype(np.uint32)
    pts = np.array([p for e in edges for p in e["points"]], np.float64).reshape(-1, 2)
    pk.add("reA", np.array([e["a"] for e in edges], np.uint32))
    pk.add("reB", np.array([e["b"] for e in edges], np.uint32))
    pk.add("reP", offs)
    pk.add("rpX", _dm(pts[:, 0]))
    pk.add("rpZ", _dm(pts[:, 1]))
    pk.add("reL", np.array([min(e["lanesAB"], 15) | (min(e["lanesBA"], 15) << 4) for e in edges], np.uint8))
    pk.add("reS", np.array([min(255, round(e["speed"] * 10)) for e in edges], np.uint8))
    pk.add("reK", np.array([ROAD_KIND_ID[e["kind"]] for e in edges], np.uint8))
    pk.add("reW", np.array([min(65535, round(e["width"] * 100)) for e in edges], np.uint16))
    pk.add("reN", np.array([name_id.get(e.get("name"), 0) for e in edges], np.uint16))
    pk.add("reF", np.array([int(e["parkingAB"]) | (int(e["parkingBA"]) << 1) for e in edges], np.uint8))
    cr = traffic["crossings"]
    pk.add("cX", _dm([c["x"] for c in cr]))
    pk.add("cZ", _dm([c["z"] for c in cr]))
    pk.add("cE", np.array([c["edge"] for c in cr], np.uint32))
    pk.add("cT", np.array([round(min(max(c["t"], 0.0), 1.0) * 65535) for c in cr], np.uint16))
    pk.add("cS", np.array([int(c["signal"]) for c in cr], np.uint8))
    pk.add("cW", np.array([min(255, round(c["width"] * 10)) for c in cr], np.uint8))
    pe = np.asarray(ped["edges"], np.int64).reshape(-1, 2)
    if len(pe):
        lo, hi = pe.min(1), pe.max(1)
        order = np.lexsort((hi, lo))
        lo, hi = lo[order], hi[order]
        kind = np.asarray(ped["kind"], np.uint8)[order]
    else:
        lo = hi = np.zeros(0, np.int64)
        kind = np.zeros(0, np.uint8)
    pk.add("pnX", _dm(pn[:, 0]))
    pk.add("pnZ", _dm(pn[:, 2]))
    pk.add("pnY", cm(pn[:, 1]))
    pk.add("peA", np.diff(lo, prepend=0).astype(np.uint32))
    pk.add("peD", (hi - lo).astype(np.uint32))
    pk.add("peK", kind)
    en = traffic["entrances"]
    pk.add("enX", _dm([d["x"] for d in en]))
    pk.add("enZ", _dm([d["z"] for d in en]))
    pk.add("enB", np.array([d["building"] for d in en], np.uint16))
    pk.add("enY", np.array([round(d["yaw"] * 10000) for d in en], np.int16))
    pk.add("enM", np.array([int(d["main"]) for d in en], np.uint8))
    stops = []
    for st in traffic["busStops"]:
        e = {"x": r2(st["x"]), "z": r2(st["z"]), "edge": int(st["edge"]), "t": round(float(st["t"]), 5)}
        if st.get("name"):
            e["name"] = st["name"]
        stops.append(e)
    routes = [{"ref": r["ref"], "edges": [int(v) for v in r["edges"]], "reversed": [int(bool(v)) for v in r["reversed"]],
               "stops": [int(v) for v in r["stops"]]} for r in traffic["busRoutes"]]
    return {"pack": "traffic", "yBase": ybase, "nodes": len(nodes), "edges": len(edges), "points": int(len(pts)),
            "crossings": len(cr), "names": names, "busStops": stops, "busRoutes": routes,
            "ped": {"nodes": int(len(pn)), "edges": int(len(lo))}, "entrances": len(en),
            # [road node, edge, "stop" | "yield"]: the approaches OSM marks with a sign (two-way vs all-way stops)
            "approaches": [[int(n), int(e), c] for n, e, c in traffic.get("approaches", [])]}


def write_world(out, *, frame, bounds, grid, dtm, og, outer, tiles, kept, chunks, tree_arrays, pts, creek_list,
                pond_list, plist, places, spawn, clip, version=None, traffic=None, details=None, shops=None) -> dict:
    """Returns {"files": {path: bytes}, "shells": {...}} and writes everything under `out`."""
    report = {}
    tx, tz, ty, th, tr, tsp = tree_arrays
    tp = Pack()
    lo, hi, base = encode_grid(dtm, 0.02)
    tp.add("coreLo", lo)
    tp.add("coreHi", hi)
    olo, ohi, obase = encode_grid(outer, 0.1)
    tp.add("outerLo", olo)
    tp.add("outerHi", ohi)
    terrain_bytes = tp.write(out / "terrain.bin.gz")

    sp = Pack()
    shell_desc = []
    for k, c in enumerate(chunks):
        mn, mx = c["min"].astype(np.float64), c["max"].astype(np.float64)
        q = np.stack([quantize_unit(c["position"][:, i], mn[i], mx[i]) for i in range(3)], 1)
        wall = c["part"] == 0
        umax = float(c["uv"][wall, 0].max()) if wall.any() else 0.0
        ustep = 0.02 if umax < 1300 else math.ceil(umax / 65535 * 1000) / 1000
        u = np.where(wall, np.round(c["uv"][:, 0] / ustep), 0).clip(0, 65535).astype(np.uint16)
        nv = len(c["position"])
        idx = c["index"].astype(np.uint16 if nv <= 65535 else np.uint32)
        d = {
            "min": [r2(v, 3) for v in mn], "max": [r2(v, 3) for v in mx], "vertices": nv, "indices": int(len(idx)),
            "uStep": ustep,
            "position": f"s{k}p", "normal": f"s{k}n", "u": f"s{k}u", "part": f"s{k}t", "bid": f"s{k}b", "index": f"s{k}i",
        }
        sp.add(d["position"], q)
        sp.add(d["normal"], normal_i8(c["normal"]))
        sp.add(d["u"], u)
        sp.add(d["part"], c["part"])
        sp.add(d["bid"], c["bid"])
        sp.add(d["index"], idx)
        shell_desc.append(d)
    shells_bytes = sp.write(out / "shells.bin.gz")
    report["shells"] = {"chunks": len(chunks), "vertices": int(sum(len(c["position"]) for c in chunks)),
                        "triangles": int(sum(len(c["index"]) for c in chunks) // 3)}

    trp = Pack()
    tb = {"x0": bounds[0], "x1": bounds[1], "z0": bounds[2], "z1": bounds[3], "yBase": r2(math.floor(ty.min()))}
    trp.add("x", quantize_unit(tx, tb["x0"], tb["x1"]))
    trp.add("z", quantize_unit(tz, tb["z0"], tb["z1"]))
    trp.add("y", np.round((ty - tb["yBase"]) * 100).clip(0, 65535).astype(np.uint16))
    trp.add("height", np.round(th * 100).clip(0, 65535).astype(np.uint16))
    trp.add("radius", np.round(tr * 10).clip(0, 255).astype(np.uint8))
    trp.add("species", tsp.astype(np.uint8))
    trees_bytes = trp.write(out / "trees.bin.gz")

    world = {
        "format": 1,
        "meta": {
            "version": version or f"1.0-{datetime.date.today().isoformat()}",
            "origin": {"lat": round(frame.lat0, 7), "lon": round(frame.lon0, 7)},
            "bounds": {"minX": bounds[0], "maxX": bounds[1], "minZ": bounds[2], "maxZ": bounds[3]},
            "spawn": spawn,
            "attributions": [
                "© OpenStreetMap contributors (ODbL)",
                "USGS 3D Elevation Program (3DEP) lidar, CA_AlamedaCo 2021",
                "AWS Terrain Tiles (Mapzen / Tilezen joerd): USGS 3DEP, SRTM, GMTED2010 and NOAA ETOPO1",
            ],
        },
        "terrain": {"x0": grid.x0, "z0": grid.z0, "cell": grid.cell, "nx": grid.nx, "nz": grid.nz,
                    "pack": "terrain", "lo": "coreLo", "hi": "coreHi", "base": base, "step": 0.02},
        "outer": {"x0": og.x0, "z0": og.z0, "cell": og.cell, "nx": og.nx, "nz": og.nz,
                  "pack": "terrain", "lo": "outerLo", "hi": "outerHi", "base": obase, "step": 0.1},
        "ground": [{"url": f"ground/{t['file']}", "x0": t["x0"], "z0": t["z0"], "x1": t["x1"], "z1": t["z1"]} for t in tiles],
        "buildings": [],
        "shells": {"pack": "shells", "chunks": shell_desc},
        "trees": {"pack": "trees", "count": int(len(tx)), **tb},
        "points": {k: pts[k] for k in ("lamps", "benches", "fountains", "bikeRacks")},
        "creeks": [{"points": line_pts(c["line"]), "width": c["width"], **({"name": c["name"]} if c["name"] else {})}
                   for c in creek_list if c["line"].intersects(clip)],
        "ponds": [{"ring": [[r2(x, 1), r2(z, 1)] for x, z in list(orient(p["poly"], -1.0).exterior.coords)[:-1]],
                   "level": r2(p["level"]), **({"name": p["name"]} if p["name"] else {})} for p in pond_list],
        "paths": [],
        "places": places,
    }
    for b in kept:
        fp, holes = footprint_ccw_from_above(b.poly)
        c = b.poly.centroid
        e = {"index": b.index, "id": b.id}
        if b.name:
            e["name"] = b.name
        e.update({"mat": MAT[b.mat], "roof": ROOF[b.roof], "roofColor": b.roof_color, "wallColor": b.wall,
                  "base": r2(b.base), "eave": r2(b.eave), "top": r2(b.top), "levels": int(b.levels),
                  "footprint": [list(p) for p in fp], "holes": [[list(p) for p in h] for h in holes],
                  "center": [r2(c.x), r2(c.y)]})
        world["buildings"].append(e)
    for p in plist:
        ln = p["line"].intersection(clip)
        for part in getattr(ln, "geoms", [ln]):
            if part.is_empty or part.geom_type != "LineString" or part.length < 1:
                continue
            e = {"kind": p["kind"], "width": r2(p["width"], 1), "points": line_pts(part)}
            if p["name"]:
                e["name"] = p["name"]
            world["paths"].append(e)
    world["packs"] = {
        "terrain": {"file": "terrain.bin.gz", "bytes": terrain_bytes, "arrays": tp.arrays},
        "shells": {"file": "shells.bin.gz", "bytes": shells_bytes, "arrays": sp.arrays},
        "trees": {"file": "trees.bin.gz", "bytes": trees_bytes, "arrays": trp.arrays},
    }
    if traffic is not None:
        xp = Pack()
        world["traffic"] = pack_traffic(traffic, xp)
        world["packs"]["traffic"] = {"file": "traffic.bin.gz", "bytes": xp.write(out / "traffic.bin.gz"), "arrays": xp.arrays}
    if details is not None:
        world["details"] = details
    if shops is not None:
        world["shops"] = shops
    files = [{"path": v["file"], "bytes": v["bytes"]} for v in world["packs"].values()]
    files += [{"path": g["url"], "bytes": (out / g["url"]).stat().st_size} for g in world["ground"]]
    world["files"] = files
    text = json.dumps(world, separators=(",", ":"), ensure_ascii=False)
    (out / "world.json").write_text(text)
    sizes = {"world.json": len(text.encode())}
    sizes.update({f["path"]: f["bytes"] for f in files})
    report["files"] = sizes
    return report
