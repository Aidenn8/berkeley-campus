"""
How well do the drawn tree crowns cover what the real trees cover? Per 50 m cell, compares the canopy measured by the
survey (lidar surface over 3 m above the ground, plant-like in the near-infrared or splitting the laser pulse, off
buildings) with the crowns of a bake, drawn as discs of their crown radius.

  uv run python -m audit.canopy [--data ../.bake/trees] [--top 25]

  cell error   mean |drawn - real| cover per cell, weighted equally, over cells with a tree in either
  overlap      area both / area either (intersection over union) at 1 m

Then the kinds, against every tree a source names: the city's street-tree inventory (2013), OpenStreetMap, agreed iNaturalist
observations and the curated campus trees (pipeline/trees.json). Found: a trunk drawn within 3 m (or 0.6 crown radii). A bake
since the city inventory went in uses these same sources, so its score says the data arrived, not how good a guess is: for
that see "guess" in report.json, trees held out by 60 m blocks.
"""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np

from bake import config
from bake.geo import Frame
from bake.grids import core_grid

CELL = 50


def read_trees(folder: Path) -> tuple[dict, dict]:
    w = json.loads((folder / "world.json").read_text())
    t, p = w["trees"], w["packs"]["trees"]
    raw = gzip.decompress((folder / p["file"]).read_bytes())
    ty = {"u8": np.uint8, "i8": np.int8, "u16": np.uint16, "i16": np.int16, "u32": np.uint32, "f32": np.float32}
    a = {k: np.frombuffer(raw, ty[d["type"]], d["length"], d["offset"]) for k, d in p["arrays"].items()}
    return w, dict(
        x=t["x0"] + a["x"] * (t["x1"] - t["x0"]) / 65535, z=t["z0"] + a["z"] * (t["z1"] - t["z0"]) / 65535,
        y=t["yBase"] + a["y"] / 100, h=a["height"] / 100, r=a["radius"] / 10, sp=a["species"],
    )


def draw(g, x, z, r) -> np.ndarray:
    """Union of discs on the grid."""
    m = np.zeros(g.shape, bool)
    for a, b, c in zip(x, z, r):
        x0, x1 = max(0, int(np.ceil((a - c - g.x0) / g.cell))), min(g.nx - 1, int((a + c - g.x0) / g.cell))
        z0, z1 = max(0, int(np.ceil((b - c - g.z0) / g.cell))), min(g.nz - 1, int((b + c - g.z0) / g.cell))
        if x1 < x0 or z1 < z0:
            continue
        dx = g.x0 + np.arange(x0, x1 + 1) * g.cell - a
        dz = g.z0 + np.arange(z0, z1 + 1) * g.cell - b
        m[z0:z1 + 1, x0:x1 + 1] |= dx[None] ** 2 + dz[:, None] ** 2 <= c * c
    return m


def blocks(m: np.ndarray, ok: np.ndarray, k: int) -> tuple[np.ndarray, np.ndarray]:
    h, w = m.shape[0] // k * k, m.shape[1] // k * k
    f = lambda a: a[:h, :w].reshape(h // k, k, w // k, k).sum((1, 3))
    return f(m & ok), f(ok)


def score(real: np.ndarray, drawn: np.ndarray, ok: np.ndarray) -> dict:
    a, n = blocks(real, ok, CELL)
    b, _ = blocks(drawn, ok, CELL)
    use = (n > CELL * CELL * 0.2) & ((a + b) / np.maximum(n, 1) > 0.02)
    ca, cb = a / np.maximum(n, 1), b / np.maximum(n, 1)
    d = (cb - ca)[use]
    R, D = real & ok, drawn & ok
    return dict(cells=int(use.sum()), real=float(R.sum() / ok.sum()), drawn=float(D.sum() / ok.sum()), err=float(np.abs(d).mean()),
                bias=float(d.mean()), bad=float((np.abs(d) > 0.2).mean()), iou=float((R & D).sum() / max((R | D).sum(), 1)),
                missed=float((R & ~D).sum() / max(R.sum(), 1)), false=float((D & ~R).sum() / max(D.sum(), 1)), _diff=np.where(use, cb - ca, 0), _real=ca, _drawn=cb)


def region_report(name, m, real, drawn, ok):
    s = score(real, drawn, ok & m)
    print(f"{name:16s} cells {s['cells']:4d}  cover real {100 * s['real']:5.1f}%  drawn {100 * s['drawn']:5.1f}%  cell error {100 * s['err']:5.1f} pts (bias {100 * s['bias']:+5.1f})  "
          f"cells >20 pts off {100 * s['bad']:4.0f}%  overlap {s['iou']:.2f}  missed {100 * s['missed']:3.0f}%  false {100 * s['false']:3.0f}%")
    return s


def sourced(fr, g) -> list[tuple[float, float, str, str]]:
    """(x, z, kind, source) of every tree whose kind a source gives."""
    from bake import species as S
    from bake.osm import OSM, fetch_osm

    x1, z1 = g.x0 + (g.nx - 1) * g.cell, g.z0 + (g.nz - 1) * g.cell
    box = (g.x0 + 2, x1 - 2, g.z0 + 2, z1 - 2)
    osm = OSM(fetch_osm())
    osm.set_frame(fr)
    cur = S.curated()
    out = [(k["x"], k["z"], k["kind"], "city inventory") for k in S.city_inventory(fr, box) if k["kind"]]
    out += [(p.geom.x, p.geom.y, S.osm_kind(p.tags), "OpenStreetMap") for p in osm.points(lambda t: t.get("natural") == "tree")
            if S.osm_kind(p.tags) and box[0] < p.geom.x < box[1] and box[2] < p.geom.y < box[3]]
    out += [(x, z, k, "iNaturalist") for k, pts in cur.get("observed", {}).items() for x, z in pts]
    return out + [(*e["at"], e["kind"], "campus sources") for e in cur["trees"]]


def species_report(t: dict, trees: list) -> dict:
    from scipy.spatial import cKDTree

    from bake import species as S

    q, j = cKDTree(np.stack([t["x"], t["z"]], 1)).query(np.array([[a[0], a[1]] for a in trees]))
    found = q <= np.maximum(3.0, 0.6 * t["r"][j])
    same = np.array([int(t["sp"][b]) == S.ID[a[2]] for a, b in zip(trees, j)]) & found
    form = np.array([S.FORM[S.KINDS[int(t["sp"][b])] if int(t["sp"][b]) < len(S.KINDS) else "plane"] == S.FORM[a[2]] for a, b in zip(trees, j)]) & found
    src = np.array([a[3] for a in trees])
    out = {}
    for s in ["all", *dict.fromkeys(src)]:
        m = np.ones(len(src), bool) if s == "all" else src == s
        out[s] = dict(n=int(m.sum()), found=float(found[m].mean()), kind=float(same[m].sum() / max(found[m].sum(), 1)), form=float(form[m].sum() / max(found[m].sum(), 1)))
    return out


if __name__ == "__main__":
    from bake.trees import canopy_mask_from_cache

    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(config.REPO / "public" / "data"))
    ap.add_argument("--top", type=int, default=0)
    o = ap.parse_args()
    w, t = read_trees(Path(o.data))
    fr = Frame.from_lonlat(w["meta"]["origin"]["lon"], w["meta"]["origin"]["lat"])
    g = core_grid(fr)
    real, ok = canopy_mask_from_cache(fr, g)
    drawn = draw(g, t["x"], t["z"], t["r"])
    xs, zs = g.centers()
    X, Z = np.meshgrid(xs, zs)
    print(f"{len(t['x'])} trees; crown radius median {np.median(t['r']):.1f} m, mean {t['r'].mean():.1f} m")
    s = region_report("whole box", np.ones(g.shape, bool), real, drawn, ok)
    region_report("central campus", (X > -700) & (X < 330) & (Z > -420) & (Z < 300), real, drawn, ok)
    region_report("south side", (Z > 380) & (X < 600), real, drawn, ok)
    region_report("hills", (X > 520) & (Z < 700), real, drawn, ok)
    for k, v in species_report(t, sourced(fr, g)).items():
        print(f"{k:16s} {v['n']:4d} sourced trees  found {100 * v['found']:3.0f}%  right kind {100 * v['kind']:3.0f}%  right form {100 * v['form']:3.0f}% of those")
    if o.top:
        d = s["_diff"]
        for k in np.argsort(-np.abs(d).ravel())[: o.top]:
            i, j = np.unravel_index(k, d.shape)
            print(f"  cell at x {g.x0 + (j + .5) * CELL:6.0f} z {g.z0 + (i + .5) * CELL:6.0f}: real {100 * s['_real'][i, j]:3.0f}%  drawn {100 * s['_drawn'][i, j]:3.0f}%")
