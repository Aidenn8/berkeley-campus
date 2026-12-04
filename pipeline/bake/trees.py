"""Trees and the understorey, from the 2021 lidar and the 2022 aerial.

Canopy = lidar surface over 3 m above the ground that is leaves (near-infrared, or pulses that split), off buildings. It is
cut into crowns (crowns.py); each crown gets a trunk that stands on soil, a radius that covers what the real crown covers,
its measured height and a kind (species.py). Surveyed street trees keep their surveyed trunk. Low growth (0.3-3 m) becomes
a 2 m height map the game plants shrubs from. Trees gone or planted since the surveys: pipeline/trees.json, and nothing
stands inside the new buildings and sites of changes.json.
"""
import math

import numpy as np
import shapely
from scipy import ndimage
from scipy.spatial import cKDTree

from . import config, crowns, imagery
from . import species as S
from . import surfaces as SF
from .buildings import cells_in
from .geo import Frame
from .grids import Grid
from .osm import polygons_of

UNDER_CELL = 2.0
# Trunks keep this far from doors (m).
DOOR = 1.9
CARRIAGEWAY = {"major", "road", "service"}
KERB = 1.0  # width of the pavement strip along a kerb that trees may stand in (m)
PAVED_LANDUSE = {"parking", "parking_space", "bicycle_parking", "fuel", "loading_dock"}


def paint_polys(polys, f: Grid, pad: float = 0.0) -> np.ndarray:
    m = np.zeros(f.shape, bool)
    for p in polys:
        q = p.buffer(pad) if pad else p
        for part in polygons_of(q) if not q.is_empty else []:
            if part.area > 0:
                iz, ix, _, _ = cells_in(part, f)
                m[iz, ix] = True
    return m


def aerial_half(frame: Frame, g: Grid) -> np.ndarray:
    """The aerial averaged to 0.5 m: (nz * 2, nx * 2, 4) float32."""
    a, _ = imagery.load(frame, g)
    h, w = g.nz * 2, g.nx * 2
    out = np.empty((h, w, 4), np.float32)
    for r in range(0, h, 512):
        b = np.asarray(a[r * 2:(r + 512) * 2, : w * 2], np.float32)
        out[r:r + 512] = b.reshape(b.shape[0] // 2, 2, w, 2, 4).mean((1, 3))
    return out


def ndvi(a: np.ndarray) -> np.ndarray:
    return (a[..., 3] - a[..., 0]) / np.maximum(a[..., 3] + a[..., 0], 1)


def trunk_space(f: Grid, footprints, plist, pond_list, creek_list, doors=(), roadway=None) -> np.ndarray:
    """Cells where a trunk may not stand: walls and a step round them, doorways, streets, paths, water. The metre of pavement
    along a kerb is free, because that is where street trees have their wells, except where a crossing meets the kerb.
    roadway: the streets between their measured kerbs (kerbs.roadbed), which then count instead of the mapped lines."""
    strip = lambda p, pad: p["line"].buffer(p["width"] / 2 + pad, cap_style="flat")  # noqa: E731
    solid = paint_polys(footprints, f, 0.9) | paint_polys([p["poly"] for p in pond_list], f, 0.4)
    solid |= paint_polys([c["line"].buffer(c["width"] / 2 + 0.2) for c in creek_list] + [p.buffer(DOOR) for p in doors], f)
    cars = [p for p in plist if p["kind"] in CARRIAGEWAY]
    kerbed = [p for p in cars if p["kind"] != "service"]
    feet = [p for p in plist if p["kind"] not in CARRIAGEWAY]
    walks = [p for p in feet if p["kind"] == "footway"]
    kerb = paint_polys([strip(p, 0.35 + KERB) for p in kerbed], f) & ~paint_polys(crossings(walks, kerbed), f)
    walk = paint_polys([strip(p, 0.35) for p in walks], f) & ~kerb
    if roadway is not None:
        solid |= paint_polys(roadway, f, 0.45)
        cars = [p for p in cars if p["kind"] == "service"]
    return solid | walk | paint_polys([strip(p, 0.35) for p in cars + [p for p in feet if p["kind"] != "footway"]], f)


def crossings(walks: list, streets: list) -> list:
    """The parts of footways that cross a street, reaching one step past either kerb."""
    road = shapely.STRtree([p["line"].buffer(p["width"] / 2 + KERB + 0.6, cap_style="flat") for p in streets])
    out = []
    for w in walks:
        for k in road.query(w["line"], predicate="intersects"):
            for part in shapely.get_parts(w["line"].intersection(road.geometries[k])):
                if part.distance(streets[k]["line"]) < 0.5:
                    out.append(part.buffer(w["width"] / 2 + 0.35, cap_style="flat"))
    return out


def spires(wide: np.ndarray, own: np.ndarray, hag: np.ndarray, r: np.ndarray, h: np.ndarray) -> tuple[list, np.ndarray]:
    """Redwoods grow in rings and clumps whose crowns merge into one region: cuts such a region (index in `wide`) into its
    separate tops. Returns [(index, row, column, radius m, height)] and which indices were cut."""
    sm = ndimage.gaussian_filter(hag, 1.3)
    top = sm >= ndimage.maximum_filter(sm, size=5) - 1e-6
    box = ndimage.find_objects(own)
    out, cut = [], np.zeros(len(r), bool)
    for i in wide:
        if i >= len(box) or box[i] is None:
            continue
        a, b = box[i]
        mine = own[a, b] == i + 1
        pr, pc = np.nonzero(top[a, b] & mine & (sm[a, b] > 0.55 * h[i]))
        hh = sm[a, b][pr, pc]
        gap = 2 * max(2.6, 0.11 * h[i])  # cells
        most = int(np.clip(round((r[i] / 4.0) ** 2), 2, 6))
        got: list[int] = []
        for j in np.argsort(-hh):
            if all((pr[j] - pr[q]) ** 2 + (pc[j] - pc[q]) ** 2 >= gap * gap for q in got):
                got.append(j)
            if len(got) == most:
                break
        if len(got) < 2:
            continue
        rr, cc = np.nonzero(mine)
        near = ((rr[:, None] - pr[got]) ** 2 + (cc[:, None] - pc[got]) ** 2).argmin(1)
        for q, j in enumerate(got):
            m = near == q
            if m.sum() < 12:
                continue
            # between the top and the middle of its share: the trunk stands under both
            y, x = 0.5 * (pr[j] + rr[m].mean()), 0.5 * (pc[j] + cc[m].mean())
            out.append((i, a.start + y, b.start + x, 1.1 * math.sqrt(m.sum() / 4 / math.pi), float(hag[a, b][rr[m], cc[m]].max())))
        cut[i] = True
    return out, cut


def settle(x, z, r, blocked: np.ndarray, f: Grid, fixed) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Moves trunks off blocked cells to the nearest free one, within the crown. Returns x, z and whether it worked.
    Surveyed trunks (`fixed`) by the kerb may stand on our street, drawn a little wide: they may move further."""
    ri, ci = ndimage.distance_transform_edt(blocked, return_distances=False, return_indices=True)
    ix, iz = f.index(x, z)
    ix, iz = np.clip(ix, 0, f.nx - 1), np.clip(iz, 0, f.nz - 1)
    bad = blocked[iz, ix]
    nx, nz = f.x0 + ci[iz, ix] * f.cell, f.z0 + ri[iz, ix] * f.cell
    d = np.hypot(nx - x, nz - z)
    can = bad & (d <= np.maximum(0.85 * r, np.where(fixed, 3.5, 1.5)))
    return np.where(can, nx, x), np.where(can, nz, z), ~bad | can


def onto_soil(x, z, r, blocked: np.ndarray, paved: np.ndarray, f: Grid, move) -> tuple[np.ndarray, np.ndarray]:
    """A crown's middle may lie over a walk that its trunk stands beside: trunks of the wider crowns (those in `move`) go from
    paving to the nearest soil within 0.7 of the crown or 3 m. Trees in paved squares, with no soil that near, stay."""
    dist, (ri, ci) = ndimage.distance_transform_edt(blocked | paved, return_indices=True)
    ix, iz = f.index(x, z)
    ix, iz = np.clip(ix, 0, f.nx - 1), np.clip(iz, 0, f.nz - 1)
    go = move & (r > 2.3) & paved[iz, ix] & (dist[iz, ix] * f.cell <= np.maximum(0.7 * r, 3.0))
    return np.where(go, f.x0 + ci[iz, ix] * f.cell, x), np.where(go, f.z0 + ri[iz, ix] * f.cell, z)


def wall_limit(x, z, h, r, hag, built: np.ndarray, f: Grid) -> np.ndarray:
    """Crowns stop at walls that reach into them (equal-area discs of lopsided crowns would poke through)."""
    ix, iz = f.index(x, z)
    ix, iz = np.clip(ix, 0, f.nx - 1), np.clip(iz, 0, f.nz - 1)
    out = r.copy()
    for lo, hi in ((0, 9), (9, 16), (16, 99)):
        wall = built & (hag > max(3.0, lo * 0.55))
        d = ndimage.distance_transform_edt(~wall)[iz, ix] * f.cell
        m = (h >= lo) & (h < hi)
        out[m] = np.minimum(r[m], np.maximum(1.18 * d[m] + 0.5, 0.55 * r[m]))
    return out


def understorey(veg, hag, v, built, f: Grid, g: Grid, hard: np.ndarray, removed: np.ndarray) -> np.ndarray:
    """Height (dm, 0 = none) of shrubs, hedges and ivy banks on UNDER_CELL cells: lidar returns 0.3-3 m up among plants.

    Cars and kerb-side clutter give such returns too: cells on streets, car parks and courts (`hard`) are left out, and in
    the open the aerial has to be green. Under trees, where the aerial only sees the crown, the returns decide.
    """
    b = veg["bands"].astype(np.float32)
    low, ground = b[..., 1:5].sum(-1), b[..., 0]  # 0.3-3 m; below 0.3 m
    h, w = g.nz * 2, g.nx * 2
    cell = lambda a, how: how(a[:h, :w].reshape(g.nz, 2, g.nx, 2), (1, 3))  # noqa: E731
    green = cell(v, np.mean)
    top = cell(hag, np.max)
    canopy = top > 3.2
    share = ndimage.uniform_filter(low, 3) / np.maximum(ndimage.uniform_filter(low + ground, 3), 1e-3)
    n = ndimage.uniform_filter(low, 3) * 9
    # A low crown over a lawn also returns at 2-3 m, with nothing below it: a shrub under a tree has leaves down to its foot.
    foot = ndimage.uniform_filter(b[..., 1:3].sum(-1), 3)
    rooted = foot / np.maximum(foot + ndimage.uniform_filter(ground, 3), 1e-3)
    m = (n >= 4) & np.where(canopy, (share > 0.34) & (rooted > 0.22), (share > 0.3) & (green > 0.11) & (top > 0.45))
    m &= ~cell(built | hard | removed, np.max)
    # mean height of the low returns, a little above the middle of their band
    mid = np.array([0.5, 1.0, 1.7, 2.5], np.float32)
    hh = ndimage.uniform_filter((b[..., 1:5] * mid).sum(-1), 3) / np.maximum(ndimage.uniform_filter(low, 3), 1e-3)
    hh = np.where(canopy, hh, np.clip(ndimage.uniform_filter(top, 3), 0.4, 3.0)) * 1.1
    k = int(UNDER_CELL / g.cell)
    H, W = g.nz // k * k, g.nx // k * k
    B = lambda a: a[:H, :W].reshape(H // k, k, W // k, k)  # noqa: E731
    cover = B(m.astype(np.float32)).mean((1, 3))
    height = (B(hh * m).sum((1, 3))) / np.maximum(B(m.astype(np.float32)).sum((1, 3)), 1)
    out = np.where(cover >= 0.5, np.clip(np.round(height * 10), 3, 30), 0)
    return out.astype(np.uint8)


def mapped_stands(out: dict, stands: list[dict], K: np.ndarray, osm: np.ndarray, tall: np.ndarray) -> dict:
    """Stands whose every trunk is on the map (`mapped`: least and greatest height): no other trees there, all of the same
    build, because the lidar runs neighbouring pollards into one crown, or cuts one in two. K: known trunks (x, z), `osm`
    which of them are OSM's, `tall` the canopy's height at each."""
    for e in (e for e in stands if e.get("mapped")):
        area = S.area_of(e)
        rest = ~shapely.contains_xy(area, out["x"], out["z"])
        at = shapely.contains_xy(area, K[:, 0], K[:, 1]) & osm
        h = np.clip(np.where(tall > 1.9, tall, 5.0), *e["mapped"])[at]
        new = {"x": K[at, 0], "z": K[at, 1], "h": h, "r": h / 3, "kind": np.full(len(h), S.ID[e["kind"]]), "src": np.full(len(h), 3)}
        out = {k: np.concatenate([a[rest], new[k]]) for k, a in out.items()}
    return out


def clear_under(under: np.ndarray, removed: list[dict], g: Grid) -> None:
    """Entries with `under`: no shrubs lower than that many metres there (the trees stay). In place, decimetres."""
    j, i = np.mgrid[0:under.shape[0], 0:under.shape[1]]
    for e in (e for e in removed if "under" in e):
        under[shapely.contains_xy(S.area_of(e), g.x0 + 0.5 + i * UNDER_CELL, g.z0 + 0.5 + j * UNDER_CELL) & (under < e["under"] * 10)] = 0


def canopy_inputs(frame, g, dsm, dtm, footprints, changed, cur):
    f = g.sub(2)
    hag = crowns.half_metre_surface(dsm, dtm, g)
    a = aerial_half(frame, g)
    v = ndvi(a)
    built, near_wall = paint_polys(footprints, f, 0.3), paint_polys(footprints, f, 2.0)
    gone = paint_polys(changed, f)
    for e in (e for e in cur.get("removed", []) if "under" not in e):  # only what is at least `min` tall
        gone |= paint_polys([S.area_of(e)], f) & (ndimage.maximum_filter(hag, size=9) >= e.get("min", 0))
    return f, hag, a, v, built, near_wall, gone


def changed_ground(changes, osm=None) -> list:
    """New buildings (and a step round them), fenced sites and OSM's construction sites of today: no tree from before."""
    out = [p for a in osm.areas(lambda t: t.get("landuse") == "construction") for p in polygons_of(a.geom)] if osm is not None else []
    for c in changes:
        if c.parts:
            out.append(c.footprint.buffer(1.5))
        if c.site is not None:
            out.append(c.site.poly)
    return out


def bake(osm, frame: Frame, g: Grid, *, dsm, dtm, veg, footprints, plist, pond_list, creek_list, campus, changes=(), ground=None, roadway=None, log=print) -> dict:
    """x, z, y, h, r, kind per tree; `under`: the understorey map; `report`. `ground`: the surface class of every half metre and
    the place of its first cell, when the ground has been drawn. `roadway`: see trunk_space."""
    cur = S.curated()
    changed = changed_ground(changes, osm)
    f, hag, rgbn, v, built, near_wall, gone = canopy_inputs(frame, g, dsm, dtm, footprints, changed, cur)
    x1, z1 = g.x0 + (g.nx - 1) * g.cell, g.z0 + (g.nz - 1) * g.cell
    box = (g.x0 + 2, x1 - 2, g.z0 + 2, z1 - 2)

    # Surveyed trunks: city inventory, then OSM, then curated single trees; one per 1.3 m.
    known = S.city_inventory(frame, box)
    n_city = len(known)
    known += [{"x": p.geom.x, "z": p.geom.y, "kind": S.osm_kind(p.tags), "name": "", "dbh": 0.0, "src": "osm"}
              for p in osm.points(lambda t: t.get("natural") == "tree") if box[0] < p.geom.x < box[1] and box[2] < p.geom.y < box[3]]
    n_osm = len(known) - n_city
    known += [{"x": e["at"][0], "z": e["at"][1], "kind": e["kind"], "name": "", "dbh": 0.0, "src": "curated"} for e in cur["trees"] if e.get("trunk")]
    K = np.array([[k["x"], k["z"]] for k in known])
    kx, kz = f.index(K[:, 0], K[:, 1])
    spot = np.zeros(f.shape, bool)
    spot[kz, kx] = True
    near_known = ndimage.distance_transform_edt(~spot) < 4.4  # 2.2 m

    mask = crowns.plant_mask(hag, v, veg["multi"], near_wall, near_known) & ~built & ~gone
    local = ndimage.maximum_filter(np.where(built | gone, 0, hag), size=5)[kz, kx]
    top = ndimage.maximum_filter(np.where(mask, hag, 0), size=3)[kz, kx]
    drop = set()
    for i, j in sorted(cKDTree(K).query_pairs(1.3)):
        drop.add(j)
    alive = np.array([i not in drop for i in range(len(known))]) & (local > 1.9) & ~gone[kz, kx]
    seed = alive & (top > 2.5)
    si = np.nonzero(seed)[0]
    log(f"  canopy {100 * mask.mean():.1f}% of the box; {seed.sum()} of {len(known)} surveyed trees have a crown ({n_city} city, {n_osm} OSM)")

    lab = crowns.regions(hag, mask, np.stack([kz[si], kx[si]], 1))
    d = crowns.discs(lab, hag)
    tree = cKDTree(np.stack([kx[si], kz[si]], 1))

    def is_known(q):
        return tree.query(np.stack([q["c"], q["r"]], 1))[0] < 2 * np.maximum(1.2, 0.5 * q["R"])

    d = crowns.prune(mask, d, is_known(d))
    d = crowns.fit(mask, d, 4)
    d = crowns.fill_gaps(mask, hag, d, 2.0, 2)
    d = crowns.fit(mask, d, 4)
    d = crowns.prune(mask, d, is_known(d))
    d = crowns.fit(mask, d, 2)

    # Which disc belongs to which surveyed trunk (nearest pair first, one each).
    X, Z, R, H = f.x0 + d["c"] * f.cell, f.z0 + d["r"] * f.cell, d["R"].copy(), d["h"].copy()
    n = len(X)
    owner = np.full(n, -1, int)
    taken = np.zeros(len(known), bool)
    T = cKDTree(np.stack([X, Z], 1))
    pairs = []
    for i in si:
        for j in T.query_ball_point(K[i], 5.0):
            q = math.hypot(X[j] - K[i, 0], Z[j] - K[i, 1])
            if q <= max(1.6, 0.6 * R[j]):
                pairs.append((q / max(R[j], 1.5), i, j))
    for _, i, j in sorted(pairs):
        if not taken[i] and owner[j] < 0:
            owner[j], taken[i] = i, True
    has = owner >= 0

    # Slivers without a surveyed trunk are hedges and tall shrubs, not trees: the understorey draws those.
    slim = ~has & (R < 0.95 * crowns.least_radius(H)) | ~has & (H < 4.0) & (R < 1.5)
    own, rel = S.owners(f.shape, d["c"], d["r"], R, mask)
    F = S.measure(hag, rgbn, veg, own, rel, H, R)
    blue = S.blue_grey(F)

    # Kinds: surveyed, curated, guessed.
    kind = np.full(n, -1, np.int16)
    src = np.zeros(n, np.uint8)  # 0 guessed, 1 curated stand, 2 curated tree, 3 surveyed
    st = S.stand_kinds(X, Z, H, blue, cur["stands"])
    kind[st >= 0], src[st >= 0] = st[st >= 0], 1
    for k, pts in cur.get("observed", {}).items():
        dist, at = T.query(np.array(pts, np.float64))
        for j in at[dist <= np.maximum(2.0, 0.6 * R[at])]:
            if src[j] == 0:
                kind[j], src[j] = S.ID[k], 1
    for e in cur["trees"]:
        dist, j = T.query(e["at"])
        if dist <= max(2.5, 0.8 * R[j]) and e.get("min", 0) <= H[j]:
            kind[j], src[j] = S.ID[e["kind"]], 2
            H[j], R[j] = min(H[j], e.get("max", 99)), min(R[j], e.get("wide", 99))  # what leans over it or stands under it is more
    for j in np.nonzero(has)[0]:
        k = known[owner[j]]
        if k["kind"] is not None and not (src[j] == 2 and k["src"] == "city"):
            kind[j], src[j] = S.ID[k["kind"]], 3
    hills = X > 560
    on_campus = shapely.contains_xy(campus, X, Z) if campus is not None and not campus.is_empty else np.zeros(n, bool)
    creek = shapely.union_all([c["line"] for c in creek_list]) if creek_list else None
    near_creek = shapely.dwithin(creek, shapely.points(X, Z), 25.0) if creek is not None else np.zeros(n, bool)
    prior = S.place_prior(X, Z, H, on_campus, hills, near_creek)
    learn = (kind >= 0) & ~slim & (H > 3.5)
    model = S.Discriminant(F[learn], kind[learn])
    test = S.held_out(F[learn], kind[learn], X[learn], Z[learn], prior[learn])
    score = S.report(kind[learn], test)
    todo = kind < 0
    kind[todo] = S.guess(model, F[todo], prior[todo])
    log(f"  kinds: {int((src == 3).sum())} surveyed, {int(((src == 1) | (src == 2)).sum())} curated, {int(todo.sum())} guessed "
        f"(held-out blocks: {100 * score['right']:.0f}% right of {score['n']})")

    # Clumps of redwoods, cut into their spires.
    parts, cut = spires(np.nonzero((kind == S.ID["redwood"]) & (R > 5.0) & ~slim)[0], own, hag, R, H)
    if parts:
        a = np.array(parts)
        i = a[:, 0].astype(int)
        X, Z = np.r_[X, f.x0 + a[:, 2] * f.cell], np.r_[Z, f.z0 + a[:, 1] * f.cell]
        R, H, kind, src = np.r_[R, a[:, 3]], np.r_[H, a[:, 4]], np.r_[kind, kind[i]], np.r_[src, src[i]]
        has, owner, slim = np.r_[has & ~cut, i < 0], np.r_[owner, np.full(len(i), -1)], np.r_[slim | cut, i < 0]
    # The lidar sees little of a palm's thin fronds.
    R = np.where(kind == S.ID["palm"], np.maximum(R, np.minimum(2.8, 0.45 * H)), R)

    # Trunks.
    blocked = trunk_space(f, footprints, plist, pond_list, creek_list, [p.geom for p in osm.points(lambda t: "entrance" in t or "door" in t)], roadway)
    px = np.where(has, K[np.maximum(owner, 0), 0], X)
    pz = np.where(has, K[np.maximum(owner, 0), 1], Z)
    px, pz, ok = settle(px, pz, R, blocked, f, has)
    if ground is not None:
        labels, (lx, lz) = ground
        row = np.clip(np.round((f.z0 + np.arange(f.nz) * f.cell - lz) / 0.5).astype(int), 0, labels.shape[0] - 1)
        col = np.clip(np.round((f.x0 + np.arange(f.nx) * f.cell - lx) / 0.5).astype(int), 0, labels.shape[1] - 1)
        paved = np.isin(labels[row][:, col], [SF.ID[k] for k in SF.PAVED])
        px, pz = onto_soil(px, pz, R, blocked, paved, f, shapely.contains_xy(campus, px, pz) & ~has)
    R = wall_limit(px, pz, H, R, hag, built, f)
    keep = ok & ~slim
    out = {"x": px[keep], "z": pz[keep], "h": H[keep], "r": R[keep], "kind": kind[keep], "src": src[keep]}

    # Young or thin surveyed trees the canopy mask misses.
    add = [i for i in np.nonzero(alive & ~taken)[0] if known[i]["src"] != "curated"]
    if add and len(out["x"]):
        q, j = cKDTree(np.stack([out["x"], out["z"]], 1)).query(K[add])
        add = [i for i, a, b in zip(add, q, j) if a > max(1.8, 0.55 * out["r"][b])]
    young = []
    for i in add:
        h = float(local[i])
        if h > 9:  # a wire, sign or neighbouring crown overhead
            h = 5.0
        k = known[i]["kind"] or "broadleaf"
        young.append((K[i, 0], K[i, 1], max(h, 2.6), min(1.9, 0.75 + 0.16 * h), S.ID[k], 3))
    for e in cur.get("planted", []):
        young.append((*e["at"], e["h"], e["r"], S.ID[e["kind"]], 2))
    if young:
        a = np.array(young, np.float64)
        ax, az = f.index(a[:, 0], a[:, 1])
        a = a[~built[np.clip(az, 0, f.nz - 1), np.clip(ax, 0, f.nx - 1)]]
        a[:, 0], a[:, 1], ok = settle(a[:, 0], a[:, 1], a[:, 3], blocked, f, a[:, 5] == 3)
        a = a[ok]
        out = {k: np.concatenate([out[k], a[:, i]]) for i, k in enumerate(("x", "z", "h", "r", "kind", "src"))}

    out = mapped_stands(out, cur["stands"], K, np.array([k["src"] == "osm" for k in known], bool), local)

    # One trunk per metre: the bigger crown stays.
    order = np.argsort(-out["r"] - 5 * (out["src"] == 3))
    pts = np.stack([out["x"], out["z"]], 1)[order]
    dead = np.zeros(len(order), bool)
    for i, j in sorted(cKDTree(pts).query_pairs(1.2)):
        if not dead[i]:
            dead[j] = True
    sel = np.sort(order[~dead])
    out = {k: v_[sel] for k, v_ in out.items()}
    inb = (out["x"] > box[0] - 1) & (out["x"] < box[1] + 1) & (out["z"] > box[2] - 1) & (out["z"] < box[3] + 1)
    out = {k: v_[inb] for k, v_ in out.items()}
    ix, iz = g.index(out["x"], out["z"])
    out["y"] = dtm[iz, ix]
    if campus is not None and not campus.is_empty:
        out["kind"] = np.where((out["kind"] == S.ID["plane"]) & ~shapely.contains_xy(campus, out["x"], out["z"]), S.STREET_PLANE, out["kind"])

    hard = paint_polys([p["line"].buffer(p["width"] / 2 + 0.3, cap_style="flat") for p in plist], f)
    flat = osm.areas(lambda t: t.get("amenity") in PAVED_LANDUSE or t.get("leisure") in ("pitch", "track", "swimming_pool", "stadium")
                     or t.get("highway") in ("pedestrian", "footway", "service") or t.get("place") == "square")
    hard |= paint_polys([p for a_ in flat for p in polygons_of(a_.geom)], f) | paint_polys([p["poly"] for p in pond_list], f)
    out["under"] = under = understorey(veg, hag, v, built, f, g, hard, gone)
    clear_under(under, cur.get("removed", []), g)
    out["report"] = {
        "count": int(len(out["x"])), "species": {k: int((out["kind"] == i).sum()) for i, k in enumerate([*S.KINDS, "streetPlane"])},
        "surveyed": int((out["src"] == 3).sum()), "curated": int(((out["src"] == 1) | (out["src"] == 2)).sum()), "guess": score,
        "heightMedian": round(float(np.median(out["h"])), 1), "heightMax": round(float(out["h"].max()), 1),
        "radiusMedian": round(float(np.median(out["r"])), 1), "canopy": round(float(mask.mean()), 4), "understorey": round(float((under > 0).mean()), 4),
    }
    return out


def canopy_mask_from_cache(frame: Frame, g: Grid) -> tuple[np.ndarray, np.ndarray]:
    """For the audit: (canopy, usable) at 1 m. Canopy here is the plain definition, not the bake's tuned mask: lidar over
    3 m above the ground that is green in the aerial or splits most pulses, off buildings, 2 m or more across. Usable leaves out buildings,
    ponds and ground changed since the surveys."""
    from . import changes as C
    from .features import box_polygon, ponds
    from .grids import core_bounds
    from .osm import OSM, fetch_osm

    osm = OSM(fetch_osm())
    osm.set_frame(frame)
    from .buildings import collect

    b = core_bounds(frame)
    foot = [q.poly for q in collect(osm, b)]
    dsm, dtm = np.load(config.CACHE / "survey.npz")["dsm"], np.load(config.CACHE / "dtm.npy")
    multi = np.load(config.CACHE / "vegetation.npz")["multi"]
    changed = changed_ground(C.load(frame), osm)
    f, hag, _, v, built, _, gone = canopy_inputs(frame, g, dsm, dtm, foot, changed, S.curated())
    m2 = np.repeat(np.repeat(multi, 2, 0), 2, 1)
    real = (hag > 3) & ((ndimage.gaussian_filter(v, 1.0) > 0.1) | (m2 > 0.55)) & ~built
    real = ndimage.binary_opening(real, np.ones((4, 4), bool))  # overhead wires and wall edges are thinner than any crown
    ok = ~built & ~gone & ~paint_polys([p["poly"] for p in ponds(osm, box_polygon(b), dtm, g)], f)
    half = lambda a: a.reshape(g.nz, 2, g.nx, 2).mean((1, 3)) >= 0.5  # noqa: E731
    return half(real), half(ok)
