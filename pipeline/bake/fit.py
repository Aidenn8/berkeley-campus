"""Built outlines as what they were set out with: straight runs, true arcs and clean corners.

A kerb or the edge of a path traced from a photo wanders by half a metre, above all under trees. `pieces` finds the few
lines and arcs that explain a traced line within that noise (least cost over all ways to cut it up: squared distances
plus a price per piece), and `outline` joins them up again.
"""
import math

import numpy as np

SIGMA = 0.38  # m: how far a traced edge strays from the real one
CORR = 3.0  # m: ... and over what length it strays the same way
LINE, ARC = 8.5, 13.0  # price of a piece
TIGHT = 11.0  # added for an arc of two metres' radius or less that turns by more than 130 degrees
LONGEST = 220  # points in one piece
RMIN, RMAX = 0.9, 350.0


def even(xy: np.ndarray, step: float, closed: bool) -> np.ndarray:
    """Points about every `step` metres along a line (or round a ring, without the repeated first point)."""
    p = np.vstack([xy, xy[:1]]) if closed else np.asarray(xy, float)
    d = np.hypot(*np.diff(p, axis=0).T)
    p = p[np.r_[True, d > 1e-9]]
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    n = max(2, int(round(s[-1] / step)))
    t = np.linspace(0, s[-1], n + 1)[: n if closed else n + 1]
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]


def _moments(P: np.ndarray, w: np.ndarray, j: np.ndarray, k: int):
    """Weighted moments of the points j - q .. j about point j, for q = 0 .. k (cumulative over q)."""
    i = np.clip(j[:, None] - np.arange(k + 1)[None], 0, None)
    x, y = P[i, 0] - P[j, None, 0], P[i, 1] - P[j, None, 1]
    ww = np.where(j[:, None] - np.arange(k + 1)[None] >= 0, w[i], 0.0)
    z = x * x + y * y
    c = lambda a: np.cumsum(ww * a, 1)  # noqa: E731
    return np.cumsum(ww, 1), c(x), c(y), c(x * x), c(y * y), c(x * y), c(x * z), c(y * z), c(z * z)


def _centre(m):
    """Central moments per unit of weight: (weight, mean x, mean y, xx, yy, xy, xz, yz, zz), z = the squared distance from the mean."""
    W, sx, sy, sxx, syy, sxy, sxz, syz, szz = m
    W = np.maximum(W, 1e-12)
    a, b = sx / W, sy / W
    xx, yy, xy = sxx / W - a * a, syy / W - b * b, sxy / W - a * b
    ez = (sxx + syy) / W
    q = a * a + b * b
    # z' = |p - mean|^2 = z - 2 a x - 2 b y + q
    xz = (sxz / W - 2 * a * sxx / W - 2 * b * sxy / W + q * a) - a * (ez - q)
    yz = (syz / W - 2 * a * sxy / W - 2 * b * syy / W + q * b) - b * (ez - q)
    zz = (szz / W + 4 * a * a * sxx / W + 4 * b * b * syy / W + q * q + 8 * a * b * sxy / W
          - 4 * a * sxz / W - 4 * b * syz / W + 2 * q * ez - 4 * q * (a * a + b * b))
    return W, a, b, np.maximum(xx, 0), np.maximum(yy, 0), xy, xz, yz, np.maximum(zz, 0)


def _line(c):
    """Mean squared distance to the best line."""
    _, _, _, xx, yy, xy, *_ = c
    return np.maximum((xx + yy - np.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 2, 0)


def _circle(c):
    """(mean squared distance, centre x, centre y from the mean, radius) of the best circle (Taubin)."""
    _, _, _, xx, yy, xy, xz, yz, zz = c
    Mz = xx + yy
    cov = xx * yy - xy * xy
    var = zz - Mz * Mz
    A3, A2 = 4 * Mz, -3 * Mz * Mz - zz
    A1 = var * Mz + 4 * cov * Mz - xz * xz - yz * yz
    A0 = xz * (xz * yy - yz * xy) + yz * (yz * xx - xz * xy) - var * cov
    x = np.zeros_like(Mz)
    for _ in range(7):
        d = A1 + x * (2 * A2 + 3 * A3 * x)
        x = x - np.where(np.abs(d) > 1e-30, (A0 + x * (A1 + x * (A2 + x * A3))) / np.where(np.abs(d) > 1e-30, d, 1), 0)
    det = x * x - x * Mz + cov
    ok = np.abs(det) > 1e-9
    det = np.where(ok, det, 1)
    u = np.where(ok, (xz * (yy - x) - yz * xy) / det / 2, 1e6)
    v = np.where(ok, (yz * (xx - x) - xz * xy) / det / 2, 0)
    R2 = u * u + v * v + Mz
    e = var + 4 * u * u * xx + 4 * v * v * yy + 8 * u * v * xy - 4 * u * xz - 4 * v * yz
    return np.maximum(e, 0) / (4 * np.maximum(R2, 1e-9)), u, v, np.sqrt(R2)


def pieces(P: np.ndarray, step: float, w: np.ndarray | None = None, sigma: float = SIGMA, line: float = LINE, arc: float = ARC) -> list[dict]:
    """The lines and arcs that a run of evenly spaced points is made of: {"a", "b": first and last point, "c", "d"} with the
    middle and unit direction of a line, or {"a", "b", "o", "r"} with the centre and radius of an arc."""
    n = len(P)
    if n < 3:
        d = P[-1] - P[0]
        return [{"a": 0, "b": n - 1, "c": P.mean(0), "d": d / max(np.hypot(*d), 1e-9)}]
    w = np.ones(n) if w is None else np.asarray(w, float)
    k = min(n - 1, LONGEST)
    g = step / CORR / sigma ** 2
    cost = np.full((n, k + 1), np.inf)
    kind = np.zeros((n, k + 1), bool)
    for s in range(0, n, 512):
        j = np.arange(s, min(s + 512, n))
        c = _centre(_moments(P, w, j, k))
        el = _line(c) * c[0] * g + line
        ec, _, _, R = _circle(c)
        ec = ec * c[0] * g + arc
        q = np.arange(k + 1)[None] * step
        # a tight arc that goes far round is a bulge of the tracing more often than a thing built
        ec = ec + TIGHT * np.clip(q / np.maximum(R, 0.1) / 1.5 - 0.6, 0, 1) * np.clip((6.0 - R) / 4.0, 0, 1)
        ec = np.where((R > RMIN) & (R < RMAX) & (q > 1.6) & (q < 5.2 * R), ec, np.inf)
        el = np.where(np.arange(k + 1)[None] < 1, np.inf, el)
        m = np.where(ec < el, ec, el)
        m[j[:, None] < np.arange(k + 1)[None]] = np.inf
        cost[j], kind[j] = m, ec < el
    best = np.full(n, np.inf)
    best[0] = 0
    prev = np.zeros(n, int)
    for j in range(1, n):
        q = min(j, k)
        t = best[j - q:j][::-1] + cost[j, 1:q + 1]
        i = int(t.argmin())
        best[j], prev[j] = t[i], j - 1 - i
    out = []
    j = n - 1
    while j > 0:
        i = prev[j]
        out.append(_fit(P, w, int(i), int(j), bool(kind[j, j - i])))
        j = i
    return out[::-1]


def _fit(P, w, i: int, j: int, arc: bool) -> dict:
    q, ww = P[i:j + 1], w[i:j + 1] + 1e-9
    c = (q * ww[:, None]).sum(0) / ww.sum()
    if arc:
        m = _centre(tuple(a[:, -1:] for a in _moments(q, ww, np.array([len(q) - 1]), len(q) - 1)))
        _, u, v, R = _circle(m)
        o = q[-1] + np.array([m[1][0, 0] + u[0, 0], m[2][0, 0] + v[0, 0]])
        return {"a": i, "b": j, "o": o, "r": float(R[0, 0])}
    _, _, vt = np.linalg.svd((q - c) * np.sqrt(ww)[:, None], full_matrices=False)
    d = vt[0] * (1 if vt[0] @ (q[-1] - q[0]) >= 0 else -1)
    return {"a": i, "b": j, "c": c, "d": d}


def _on(p: dict, q: np.ndarray) -> np.ndarray:
    """The nearest point of a piece's line or circle."""
    if "r" in p:
        v = q - p["o"]
        return p["o"] + v * p["r"] / max(np.hypot(*v), 1e-9)
    return p["c"] + p["d"] * ((q - p["c"]) @ p["d"])


def _dir(p: dict, q: np.ndarray, ahead: np.ndarray) -> np.ndarray:
    """Unit direction of a piece at q, the way `ahead` points."""
    if "r" in p:
        v = q - p["o"]
        t = np.array([-v[1], v[0]]) / max(np.hypot(*v), 1e-9)
    else:
        t = p["d"]
    return t if t @ ahead >= 0 else -t


def _joint(p: dict, q: dict, at: np.ndarray, ahead: np.ndarray, reach: float) -> np.ndarray:
    """Where two neighbouring pieces meet, near the point `at`."""
    mid = (_on(p, at) + _on(q, at)) / 2
    a, b = _dir(p, at, ahead), _dir(q, at, ahead)
    if abs(a[0] * b[1] - a[1] * b[0]) < 0.16:
        return mid
    x = mid.copy()
    for _ in range(12):  # meet along the two tangents, again and again
        u, v = _on(p, x), _on(q, x)
        a, b = _dir(p, x, ahead), _dir(q, x, ahead)
        cr = a[0] * b[1] - a[1] * b[0]
        if abs(cr) < 0.05:
            return mid
        s = ((v - u)[0] * b[1] - (v - u)[1] * b[0]) / cr
        y = u + a * s
        if np.hypot(*(y - x)) < 1e-4:
            break
        x = y
    return x if np.hypot(*(x - at)) < reach else mid


def _arc(a: np.ndarray, m: np.ndarray, b: np.ndarray, sag: float = 0.012) -> np.ndarray:
    """Points along the arc from a over m to b, both ends included."""
    u, v = m - a, b - a
    cr = 2 * (u[0] * v[1] - u[1] * v[0])
    if abs(cr) < max(1e-4 * np.hypot(*v), 1e-7):
        return np.array([a, b])
    uu, vv = u @ u, v @ v
    o = a + np.array([v[1] * uu - u[1] * vv, u[0] * vv - v[0] * uu]) / cr
    r = np.hypot(*(a - o))
    if r > 2000:
        return np.array([a, b])
    t0, tm, t1 = (math.atan2(*(p - o)[::-1]) for p in (a, m, b))
    tau = 2 * math.pi
    if cr > 0:
        t1 = t0 + (t1 - t0) % tau
    else:
        t1 = t0 - (t0 - t1) % tau
    n = max(2, int(math.ceil(abs(t1 - t0) / (2 * math.acos(max(1 - sag / r, 0.2))))))
    t = np.linspace(t0, t1, n + 1)
    q = o + r * np.c_[np.cos(t), np.sin(t)]
    q[0], q[-1] = a, b
    return q


def snap(p: dict, length: float, dirs, weights=None, most: float = 5.0, shift: float = 0.45) -> None:
    """Turns a straight piece onto one of the directions given (unit vectors of walls, kerbs, the grid) if it is nearly there."""
    if "d" not in p or length < 2.5 or len(dirs) == 0:
        return
    c = np.abs(dirs @ p["d"])
    s = np.abs(dirs[:, 0] * p["d"][1] - dirs[:, 1] * p["d"][0])
    a = np.degrees(np.arctan2(s, c))
    ok = (a < most) & (s * length / 2 < shift)
    if not ok.any():
        return
    score = np.where(ok, a - (0 if weights is None else weights), np.inf)
    d = dirs[int(score.argmin())]
    p["d"] = d if d @ p["d"] >= 0 else -d


def outline(xy: np.ndarray, closed: bool = True, step: float = 0.5, w=None, dirs=None, sigma: float = SIGMA, line: float = LINE,
            arc: float = ARC, reach: float = 1.6) -> np.ndarray:
    """A traced ring (first point not repeated) or line, redrawn in straight runs and arcs. w: weight of each traced point, or a
    function of the points. dirs: function of a point and a direction giving the directions to snap to, as (n, 2)."""
    P = even(np.asarray(xy, float), step, closed)
    n = len(P)
    if closed:
        if n < 8:
            return np.asarray(xy, float)
        c = P.mean(0)
        r = np.hypot(*(P - c).T)
        if r.std() < 0.6 * sigma and r.mean() < 60:  # a round bed
            o = _fit(P, np.ones(n), 0, n - 1, True)
            t = np.linspace(0, 2 * math.pi, max(16, int(o["r"] * 8)), endpoint=False)
            return o["o"] + o["r"] * np.c_[np.cos(t), np.sin(t) * (1 if _area(P) > 0 else -1)]
        # start at the sharpest corner
        k = max(2, int(round(1.5 / step)))
        a, b = P - np.roll(P, k, 0), np.roll(P, -k, 0) - P
        turn = np.abs(np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1)))
        s = int(turn.argmax())
        P = np.vstack([np.roll(P, -s, 0), P[s:s + 1]])
    ww = np.ones(len(P)) if w is None else np.asarray(w(P) if callable(w) else w, float)
    if closed and w is not None and not callable(w):
        raise ValueError("weights of a ring are a function of its points")
    ps = pieces(P, step, ww, sigma, line, arc)
    if closed and len(ps) == 1:
        if "r" not in ps[0]:
            return np.asarray(xy, float)
        t = np.linspace(0, 2 * math.pi, max(16, int(ps[0]["r"] * 8)), endpoint=False)
        return ps[0]["o"] + ps[0]["r"] * np.c_[np.cos(t), np.sin(t) * (1 if _area(P) > 0 else -1)]
    if dirs is not None:
        for p in ps:
            L = np.hypot(*(P[p["b"]] - P[p["a"]]))
            if "d" in p:
                snap(p, L, dirs(P[p["a"]:p["b"] + 1].mean(0), p["d"]))
    m = len(ps)
    J = []
    for i in range(m + 1):
        if not closed and i in (0, m):
            p = ps[0] if i == 0 else ps[-1]
            J.append(_on(p, P[0] if i == 0 else P[-1]))
            continue
        p, q = ps[(i - 1) % m], ps[i % m]
        at = P[q["a"]] if i < m else P[ps[0]["a"]]
        u, v = P[max(p["b"] - 2, p["a"])], P[min(q["a"] + 2, q["b"])]
        if m == 1:
            J.append(at)
            continue
        J.append(_joint(p, q, at, v - u, reach))
    if closed:
        J[m] = J[0]
    out = []
    for i, p in enumerate(ps):
        a, b = J[i], J[i + 1]
        if "r" in p:
            mid = _on(p, P[(p["a"] + p["b"]) // 2])
            out.append(_arc(a, mid, b)[:-1])
        else:
            out.append(a[None])
    if not closed:
        out.append(J[-1][None])
    q = np.vstack(out)
    return ease(q, closed) if not closed or len(q) > 2 else np.asarray(xy, float)


def _area(p) -> float:
    return 0.5 * float(np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]))


def ease(p: np.ndarray, closed: bool, most: float = 30.0, cut: float = 3.0) -> np.ndarray:
    """Slight bends (3 to `most` degrees) as short arcs that leave and meet the straight runs along them."""
    n = len(p)
    if n < 3:
        return p
    out = []
    for i in range(n):
        if not closed and i in (0, n - 1):
            out.append(p[i:i + 1])
            continue
        a, b = p[i] - p[i - 1], p[(i + 1) % n] - p[i]
        la, lb = np.hypot(*a), np.hypot(*b)
        t = math.degrees(abs(math.atan2(a[0] * b[1] - a[1] * b[0], a @ b)))
        if not 3 < t < most or min(la, lb) < 0.4:
            out.append(p[i:i + 1])
            continue
        c = min(cut, 0.45 * la, 0.45 * lb)
        out.append(bend(p[i] - a / la * c, p[i], p[i] + b / lb * c))
    return np.vstack(out)


def bend(a: np.ndarray, v: np.ndarray, b: np.ndarray, sag: float = 0.012) -> np.ndarray:
    """The arc that touches the corner a - v - b at a and b (equally far from v)."""
    u, w = a - v, b - v
    l = np.hypot(*u)
    half = math.acos(np.clip((u @ w) / max(l * np.hypot(*w), 1e-12), -1, 1)) / 2
    r = l * math.tan(half)
    if half < 0.02 or l < 1e-6:
        return np.array([a, v, b])
    h = (u + w) / 2
    o = v + h / max(np.hypot(*h), 1e-12) * (l / math.cos(half)) if half < math.pi / 2 - 1e-3 else None
    if o is None:
        return np.array([a, b])
    m = o + (v - o) / max(np.hypot(*(v - o)), 1e-12) * r
    return _arc(a, m, b, sag)


def fillet(p: np.ndarray, radius, least: float = 30.0) -> np.ndarray:
    """A ring with its corners rounded. radius(i, turn, la, lb): metres for the corner at point i (turn in degrees, signed as the
    ring runs; la, lb the lengths of its sides), 0 to leave it."""
    n = len(p)
    out = []
    for i in range(n):
        a, b = p[i] - p[i - 1], p[(i + 1) % n] - p[i]
        la, lb = np.hypot(*a), np.hypot(*b)
        if min(la, lb) < 1e-6:
            continue
        t = math.degrees(math.atan2(a[0] * b[1] - a[1] * b[0], a @ b))
        r = radius(i, t, la, lb) if least < abs(t) < 165 else 0
        if r <= 0:
            out.append(p[i:i + 1])
            continue
        c = min(r * math.tan(math.radians(abs(t)) / 2), 0.45 * la, 0.45 * lb)
        out.append(bend(p[i] - a / la * c, p[i], p[i] + b / lb * c))
    return np.vstack(out) if out else p
