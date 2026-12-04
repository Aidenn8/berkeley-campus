"""
How far are the drawn buildings from the lidar surface? Rasters the baked roofs on the 0.5 m lidar grid and compares them
cell by cell inside every footprint (1 m in from its edge), then ranks buildings by wrong volume.

  uv run python -m audit.geometry [--data ../public/data] [--outlines ../public/data] [--top 45]

Two measures, both the share of roof area more than 2.5 m off:
  roofs  the drawn roof surface against the lidar, the strict one;
  range  lidar outside the drawn height range (eave..top of the building, or of its zone), which forgives every height a
         pitched roof passes through. It is the measure this audit started with.
Both are against the raw surface, trees over roofs included; "clear of trees" leaves out cells within 1 m of anything green
in the 2022 aerial. Buildings a landmark replaces (src/landmarks) and buildings newer than the 2021 survey
(changes.json, styles.json postLidar) are listed apart: judge those by eye, against drawings and photos.

--outlines takes the footprints from another bake, to score a bake that trims outlines on the same ground as one that
does not: where it draws no roof its surface is the ground.
"""
import argparse
import gzip
import json
import re
from pathlib import Path

import numpy as np
from scipy import ndimage
from shapely import contains_xy
from shapely.geometry import Polygon

from bake import config, imagery
from bake.grids import core_grid
from bake.origin import make_frame
from bake.osm import OSM, fetch_osm

TOL = 2.5  # m
ROOF_PART = 1
DT = {"u8": np.uint8, "i8": np.int8, "u16": np.uint16, "i16": np.int16, "u32": np.uint32, "f32": np.float32}


def load_shells(data: Path, world: dict) -> list[dict]:
    """Chunks with positions (m), triangles, part, building and zone per vertex."""
    buf = gzip.decompress((data / world["packs"]["shells"]["file"]).read_bytes())
    arrays = world["packs"]["shells"]["arrays"]
    get = lambda n: np.frombuffer(buf, DT[arrays[n]["type"]], arrays[n]["length"], arrays[n]["offset"])  # noqa: E731
    out = []
    for c in world["shells"]["chunks"]:
        lo, hi = np.array(c["min"]), np.array(c["max"])
        pos = lo + get(c["position"]).reshape(-1, 3) / 65535.0 * (hi - lo)
        out.append({"pos": pos, "tri": get(c["index"]).reshape(-1, 3).astype(np.int64), "part": get(c["part"]), "bid": get(c["bid"]),
                    "zone": get(c["zone"]) if "zone" in c else np.zeros(len(pos), np.uint8)})
    return out


def drawn(chunks: list[dict], nb: int, shape, x0: float, z0: float, cell: float = 0.5) -> np.ndarray:
    """Highest baked roof per cell centre (NaN = none)."""
    H = np.full(shape, -np.inf, np.float32)
    for c in chunks:
        T = c["tri"][c["part"][c["tri"][:, 0]] == ROOF_PART]
        for a, b, d in c["pos"][T]:
            i0, i1 = int(np.ceil((min(a[0], b[0], d[0]) - x0) / cell - 0.5)), int(np.floor((max(a[0], b[0], d[0]) - x0) / cell - 0.5))
            j0, j1 = int(np.ceil((min(a[2], b[2], d[2]) - z0) / cell - 0.5)), int(np.floor((max(a[2], b[2], d[2]) - z0) / cell - 0.5))
            i0, j0, i1, j1 = max(i0, 0), max(j0, 0), min(i1, shape[1] - 1), min(j1, shape[0] - 1)
            if i1 < i0 or j1 < j0:
                continue
            det = (b[2] - d[2]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[2] - d[2])
            if abs(det) < 1e-9:
                continue
            X = x0 + (np.arange(i0, i1 + 1) + 0.5) * cell - d[0]
            Z = (z0 + (np.arange(j0, j1 + 1) + 0.5) * cell - d[2])[:, None]
            u = ((b[2] - d[2]) * X + (d[0] - b[0]) * Z) / det
            v = ((d[2] - a[2]) * X + (a[0] - d[0]) * Z) / det
            y = np.where((u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6), u * a[1] + v * b[1] + (1 - u - v) * d[1], -np.inf)
            w = H[j0:j1 + 1, i0:i1 + 1]
            np.maximum(w, y.astype(np.float32), out=w)
    H[~np.isfinite(H)] = np.nan
    return H


def zone_rings(b: dict):
    """(polygon, eave, top) of every zone, or of the whole building."""
    if not b.get("zones"):
        return [(Polygon(b["footprint"], b.get("holes") or []), b["eave"], b["top"])]
    cx, cz = b["center"]
    ring = lambda r: [(cx + r[i] / 100, cz + r[i + 1] / 100) for i in range(0, len(r), 2)]  # noqa: E731
    return [(Polygon(ring(z[7][0]), [ring(h) for h in z[7][1:]]), z[1], z[2]) for z in b["zones"]]


def replaced_by_landmarks(root: Path) -> set[str]:
    """Names and ids in the `replaces` lists of the hand-built landmarks."""
    out: set[str] = set()
    for f in (root / "src" / "landmarks").glob("**/*.ts"):
        if f.name.endswith(".test.ts"):
            continue
        src = f.read_text()
        for m in re.finditer(r"replaces:\s*\[([^\]]*)\]", src):
            for lit, name in re.findall(r"'([^']+)'|\b([A-Z][A-Z_0-9]+)\b", m.group(1)):
                if name:
                    k = re.search(rf"const {name}\s*=\s*'([^']+)'", src)
                    lit = k.group(1) if k else ""
                if lit:
                    out.add(lit)
    return out


def newer_than_survey() -> set[str]:
    out = set()
    for c in json.loads((config.PIPELINE / "changes.json").read_text())["changes"]:
        if c.get("action") in ("add", "replace", "remove"):
            out.update(c.get("osm") or [])
    for v in json.loads((config.PIPELINE / "styles.json").read_text())["buildings"]:
        if v.get("postLidar"):
            out.update(v.get("osm") or [])
    return out


def leaves(shape) -> np.ndarray:
    """Cells of the 0.5 m grid that are green in the 2022 aerial, or within 1 m of it: crowns over roofs, planted roofs."""
    osm = OSM(fetch_osm())
    frame = make_frame(osm)
    core = core_grid(frame)
    nd = imagery.ndvi(np.asarray(imagery.load(frame, core)[0])).astype(np.float32).reshape(shape[0], 2, shape[1], 2).mean((1, 3))
    return ndimage.binary_dilation(nd > 0.12, iterations=2)


def audit(world: dict, dsm: np.ndarray, data: Path | None = None, outlines: dict | None = None, dtm: np.ndarray | None = None,
          green: np.ndarray | None = None) -> list[dict]:
    x0, z0 = world["meta"]["bounds"]["minX"] - 0.5, world["meta"]["bounds"]["minZ"] - 0.5
    H = drawn(load_shells(data, world), len(world["buildings"]), dsm.shape, x0, z0) if data else None
    if H is not None and dtm is not None:
        g = np.repeat(np.repeat(dtm, 2, 0), 2, 1)[:H.shape[0], :H.shape[1]]
        H = np.where(np.isfinite(H), H, g)
    mine = {b["id"]: b for b in world["buildings"]}
    rows = []
    for ref in (outlines or world)["buildings"]:
        b = mine.get(ref["id"])
        if b is None:
            continue
        p = Polygon(ref["footprint"], ref.get("holes") or []).buffer(-1.0)
        if p.is_empty or p.area < 60:
            continue
        a, c, d, e = p.bounds
        X, Z = np.meshgrid(np.arange(np.floor(a * 2) / 2 + 0.25, d, 0.5), np.arange(np.floor(c * 2) / 2 + 0.25, e, 0.5))
        m = contains_xy(p, X, Z)
        ix, iz = ((X[m] - x0) * 2).astype(int), ((Z[m] - z0) * 2).astype(int)
        ok = (ix >= 0) & (iz >= 0) & (ix < dsm.shape[1]) & (iz < dsm.shape[0])
        ix, iz, xs, zs = ix[ok], iz[ok], X[m][ok], Z[m][ok]
        y = dsm[iz, ix]
        ok = np.isfinite(y)
        ix, iz, xs, zs, y = ix[ok], iz[ok], xs[ok], zs[ok], y[ok]
        if len(y) < 100:
            continue
        lo, hi = np.full(len(y), np.inf), np.full(len(y), -np.inf)
        for q, eave, top in zone_rings(b):
            at = contains_xy(q.buffer(0.02), xs, zs)
            lo[at], hi[at] = np.minimum(lo[at], eave), np.maximum(hi[at], top)
        bare = ~np.isfinite(lo)
        if bare.any():
            gy = H[iz, ix][bare] if H is not None else b["base"]
            lo[bare] = hi[bare] = gy
        below, above = np.clip(lo - y, 0, None), np.clip(y - hi, 0, None)
        r = dict(
            name=ref.get("name") or ref["id"], id=ref["id"], area=p.area, height=b["top"] - b["base"], zones=len(b.get("zones") or [0]),
            bad=float(((below > TOL) | (above > TOL)).mean()), below=float((below > TOL).mean()),
            above=float((above > TOL).mean()), err=float((below + above).mean()),
        )
        if H is not None:
            off = np.abs(H[iz, ix] - y)
            r["roof"], r["roofErr"] = float((off > TOL).mean()), float(np.nan_to_num(off).mean())
            if green is not None:
                k = ~green[iz, ix]
                r["clearArea"] = p.area * float(k.mean())
                r["roofClear"] = float((off[k] > TOL).mean()) if k.any() else 0.0
        rows.append(r)
    return rows


def summary(rows: list[dict]) -> dict:
    A, bad = np.array([r["area"] for r in rows]), np.array([r["bad"] for r in rows])
    out = dict(n=len(rows), wrong_share=float((A * bad).sum() / A.sum()), over20=int((bad > 0.2).sum()), over40=int((bad > 0.4).sum()))
    if rows and "roof" in rows[0]:
        q = np.array([r["roof"] for r in rows])
        out.update(roof_share=float((A * q).sum() / A.sum()), roof20=int((q > 0.2).sum()), roof40=int((q > 0.4).sum()))
    if rows and "roofClear" in rows[0]:
        B, q = np.array([r["clearArea"] for r in rows]), np.array([r["roofClear"] for r in rows])
        out.update(roof_clear=float((B * q).sum() / B.sum()))
    return out


def say(title: str, rows: list[dict]) -> None:
    if not rows:
        return
    s = summary(rows)
    print(f"{title}: {s['n']} buildings. Roofs more than {TOL} m off: {100 * s['roof_share']:.1f}% of the area"
          + (f" ({100 * s['roof_clear']:.1f}% clear of trees)" if "roof_clear" in s else "")
          + f"; {s['roof20']} buildings over 20% wrong, {s['roof40']} over 40%. Outside the drawn height range: {100 * s['wrong_share']:.1f}% "
          f"({s['over20']} over 20%, {s['over40']} over 40%)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(config.REPO / "public" / "data"))
    ap.add_argument("--outlines", help="take the footprints from this bake")
    ap.add_argument("--top", type=int, default=45)
    o = ap.parse_args()
    data = Path(o.data)
    world = json.loads((data / "world.json").read_text())
    ref = json.loads((Path(o.outlines) / "world.json").read_text()) if o.outlines else None
    dsm, dtm = np.load(config.CACHE / "survey.npz")["dsm"], np.load(config.CACHE / "dtm.npy")
    green = leaves(dsm.shape)
    rows = audit(world, dsm, data, ref, dtm, green)
    hand, new = replaced_by_landmarks(config.REPO), newer_than_survey()
    A = [r for r in rows if r["id"] in new]
    B = [r for r in rows if r not in A and (r["id"] in hand or r["name"] in hand)]
    C = [r for r in rows if r not in A and r not in B]
    say("seen by the lidar and drawn from this bake", C)
    say("replaced by hand-built landmarks", B)
    say("newer than the survey", A)
    C.sort(key=lambda r: -r["area"] * r["roofErr"])
    print(f"{'worst by wrong volume':44s} {'m2':>7s} {'roof%':>5s} {'clear%':>6s} {'range%':>6s} {'zones':>5s} {'h':>5s}")
    for r in C[: o.top]:
        print(f"{r['name'][:44]:44s} {r['area']:7.0f} {100 * r['roof']:5.0f} {100 * r['roofClear']:6.0f} {100 * r['bad']:6.0f} {r['zones']:5d} {r['height']:5.1f}")
