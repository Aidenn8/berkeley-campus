"""Street fronts described from photos (fronts.json): how one wall of one building is put together.

An entry of fronts.json names a building (OSM id), the photos and pages it was read from, and its faces by the street they
look at. A face has

- `store`: how the shop fronts at its foot are built (pier, frame, bulkhead and fascia colours, height, transom lights);
- `units`: shops in order along it, when their places are known better than from the map;
- `parts`: what stands on the wall, as a short list of pieces ("k"): bands, piers, shaped parapets, tiled eaves, arches,
  bays, balconies, marquees, signs in plain letters. No logos and no copies of murals.

Lengths are metres. `s` runs along the face from the left end as seen from the street; heights are above the sidewalk, or
from the top of the wall when written "e-1.2" / "e+0.5" ("e" is the top of the wall there). The pieces are expanded here into
boxes, flat shapes, sloped faces and signs for World.shops.facades, which the game merges into the buildings it already draws.
"""
import json
import math

from . import config

EAVE = 1000.0  # heights above 500 count from the top of the wall: 1000 - 1.2 is "e-1.2"


def load_fronts() -> dict:
    p = config.PIPELINE / "fronts.json"
    return json.loads(p.read_text()) if p.exists() else {"buildings": {}, "tenants": []}


def hex_(c) -> int:
    return c if isinstance(c, int) else int(c.lstrip("#"), 16)


def height(v) -> float:
    if isinstance(v, str):
        if not v.startswith("e"):
            raise ValueError(f"fronts.json: height {v!r}")
        return EAVE + float(v[1:] or 0)
    return float(v)


def shade(c: int, f: float) -> int:
    return sum(min(255, int(((c >> s) & 255) * f)) << s for s in (16, 8, 0))


# Outlines of a parapet or gable over a unit base (x -1..1, y 0..1), left to right.
def outline(shape: str) -> list[tuple[float, float]]:
    if shape == "mission":  # the curved gable of the Missions: shoulders, a hollow, a round top
        left = [(-1.0, 0.0), (-1.0, 0.2)]
        left += [(-1.0 + 0.34 * math.sin(t * math.pi / 2), 0.2 + 0.3 * (1 - math.cos(t * math.pi / 2))) for t in (0.25, 0.5, 0.75, 1.0)]
        left += [(-0.58, 0.5), (-0.58, 0.62)]
        left += [(-0.58 * math.cos(t * math.pi / 2), 0.62 + 0.38 * math.sin(t * math.pi / 2)) for t in (0.2, 0.4, 0.6, 0.8)]
        return left + [(0.0, 1.0)] + [(-x, y) for x, y in reversed(left)]
    if shape == "arch":
        return [(-math.cos(t * math.pi / 14), math.sin(t * math.pi / 14)) for t in range(15)]
    if shape == "segment":  # a flat arch that does not come down to its springing upright
        a = 0.98
        r = [(math.sin(t / 7 * a), math.cos(t / 7 * a)) for t in range(-7, 8)]
        y0, x1 = r[0][1], r[-1][0]
        return [(x / x1, (y - y0) / (1 - y0)) for x, y in r]
    if shape == "gable":
        return [(-1.0, 0.0), (0.0, 1.0), (1.0, 0.0)]
    if shape == "step":
        return [(-1.0, 0.0), (-1.0, 0.45), (-0.6, 0.45), (-0.6, 1.0), (0.6, 1.0), (0.6, 0.45), (1.0, 0.45), (1.0, 0.0)]
    if shape == "scallop":  # three lobes, the middle one highest
        out = [(-1.0, 0.0)]
        for x0, x1, y0, h in ((-1.0, -0.4, 0.3, 0.3), (-0.4, 0.4, 0.6, 0.4), (0.4, 1.0, 0.3, 0.3)):
            out += [((x0 + x1) / 2 - (x1 - x0) / 2 * math.cos(t * math.pi / 6), y0 + h * math.sin(t * math.pi / 6)) for t in range(7)]
        return out + [(1.0, 0.0)]
    if shape == "flare":  # hollow shoulders up to a narrow head
        left = [(-1.0, 0.0), (-0.72, 0.1), (-0.5, 0.26), (-0.34, 0.5), (-0.25, 0.8), (-0.22, 1.0)]
        return left + [(-x, y) for x, y in reversed(left)]
    if shape == "ogee":  # pointed arch
        return [(-1.0, 0.0), (-0.96, 0.22), (-0.84, 0.45), (-0.62, 0.68), (-0.34, 0.87), (0.0, 1.0), (0.34, 0.87), (0.62, 0.68), (0.84, 0.45), (0.96, 0.22), (1.0, 0.0)]
    raise ValueError(f"fronts.json: shape {shape!r}")


class Face:
    """Collects the pieces of one face of length `L`."""

    def __init__(self, L: float):
        self.L = L
        self.boxes, self.fine, self.polys, self.quads, self.signs = [], [], [], [], []

    # ---- primitives
    def box(self, s, y0, y1, w, o0, o1, c, fine=False, glass=False):
        (self.fine if fine else self.boxes).append([round(s, 2), round(y0, 2), round(y1, 2), round(w, 2), round(o0, 2), round(o1, 2), hex_(c) + (1 << 24 if glass else 0)])

    def poly(self, pts, o0, o1, c, glass=False):
        self.polys.append({"p": [round(v, 2) for p in pts for v in p], "o": [round(o0, 2), round(o1, 2)], "c": hex_(c) + (1 << 24 if glass else 0)})

    def quad(self, pts, c, kind=0):
        """Four corners (s, y, out). kind 0 paint, 1 clay tiles, 2 glass, 3 shingles."""
        self.quads.append([round(v, 2) for p in pts for v in p] + [hex_(c) + (kind << 24)])

    def sign(self, s, y, o, w, h, text, bg, fg, mode=0, side=0):
        """mode 0 board, 2 letters alone; side 1: a blade sign seen from along the wall."""
        self.signs.append({"s": round(s, 2), "y": round(y, 2), "o": round(o, 2), "w": round(w, 2), "h": round(h, 2), "t": text,
                           "bg": hex_(bg), "fg": hex_(fg), **({"m": mode} if mode else {}), **({"d": 1} if side else {})})

    # ---- helpers
    def span(self, e) -> tuple[float, float]:
        s = e.get("s")
        if s is None:
            return 0.0, self.L
        a, b = (self.at(v) for v in s)
        if b < a:
            raise ValueError(f"fronts.json: the span {s} runs backwards on a face of {self.L:.1f} m; write a start left of the face as text")
        return a, b

    def at(self, v) -> float:
        """Negative positions count from the right end; a position written as text is taken as it is ("-3.4": left of the face)."""
        if isinstance(v, str):
            return float(v)
        return v if v >= 0 else self.L + v

    def spots(self, e) -> list[float]:
        """Centres of a repeated piece: a list, or `n` of them spread over a span."""
        if "at" in e:
            return [self.at(v) for v in (e["at"] if isinstance(e["at"], list) else [e["at"]])]
        a, b = self.span(e)
        n = e["n"]
        return [a + (b - a) * (i + 0.5) / n for i in range(n)]

    # ---- pieces
    def add(self, e: dict):
        fn = getattr(self, "k_" + e["k"], None)
        if fn is None:
            raise ValueError(f"fronts.json: piece {e['k']!r}")
        fn(e)

    def k_box(self, e):
        (y0, y1), (o0, o1) = map(height, e["y"]), e.get("o", [0, 0.1])
        for s in self.spots(e) if ("at" in e or "n" in e) else [None]:
            a, b = (s - e["w"] / 2, s + e["w"] / 2) if s is not None else self.span(e)
            self.box((a + b) / 2, y0, y1, b - a, o0, o1, e["c"], e.get("fine", False), e.get("glass", False))

    def k_band(self, e):
        """A moulding along the face, running round the corners by its own depth."""
        a, b = self.span(e)
        y, d = height(e["y"]), e.get("o", 0.12)
        self.box((a + b) / 2, y, y + e["h"], b - a + (2 * d if "s" not in e else 0), -0.02, d, e["c"])
        if e.get("dentils"):
            n = max(2, round((b - a) / e.get("step", 0.5)))
            for i in range(n + 1):
                self.box(a + (b - a) * i / n, y - e["dentils"], y, e.get("dw", 0.18), 0, d * 0.75, e["c"], fine=True)

    def k_piers(self, e):
        y0, y1 = map(height, e["y"])
        w, o, c = e.get("w", 0.6), e.get("o", 0.16), hex_(e["c"])
        for s in self.spots(e):
            s = min(max(s, w / 2), self.L - w / 2)
            self.box(s, y0, y1, w, 0, o, c)
            if e.get("cap"):
                self.box(s, y1 - 0.45, y1, w + 0.16, 0, o + 0.07, e["cap"])
                self.box(s, y1 - 0.62, y1 - 0.52, w + 0.06, 0, o + 0.03, e["cap"], fine=True)
            if e.get("foot"):
                self.box(s, y0 - 0.2, y0 + 0.4, w + 0.08, 0, o + 0.04, e["foot"])
            for i in range(e.get("flutes", 0)):
                n = e["flutes"]
                self.box(s - w / 2 + w * (i + 0.5) / n, y0, y1, w / n * 0.5, 0, o + 0.05, e.get("c2", shade(c, 1.1)))

    def k_quoins(self, e):
        """Corner blocks, long and short by turns, up the ends of the face (or at the given places)."""
        y0, y1 = map(height, e["y"])
        n = max(2, round(self._rise(y0, y1) / e.get("h", 0.34)))
        for s, side in ((0.0, 1), (self.L, -1)) if "at" not in e else [(self.at(v), 1 if self.at(v) < 0.5 else -1 if self.at(v) > self.L - 0.5 else 0) for v in e["at"]]:
            for i in range(n):
                w = 0.62 if i % 2 else 0.38
                a = y0 + (y1 - y0) * i / n if not self._mixed(y0, y1) else y1 - self._rise(y0, y1) * (n - i) / n
                self.box(s + side * w / 2, a + 0.015, a + self._rise(y0, y1) / n - 0.015, w, -0.02, 0.07, e["c"], fine=True)

    @staticmethod
    def _mixed(y0, y1):
        return (y0 > 500) != (y1 > 500)

    def _rise(self, y0, y1):
        return y1 - y0 if not self._mixed(y0, y1) else self.H + (y1 - EAVE) - y0

    def k_shape(self, e):
        """A shaped parapet or gable standing on the wall (or on it, flat): outline, colour, coping."""
        pts = outline(e["shape"])
        y, h, t = height(e["y"]), e["h"], e.get("t", 0.35)
        o1 = e.get("o", 0.06)
        for s in self.spots(e):
            w = e["w"] / 2
            P = [(s + px * w, y + py * h) for px, py in pts]
            self.poly(P, o1 - t, o1, e["c"])
            if e.get("coping"):
                k = e.get("cw", 0.16)
                inner = [(s + px * (w - k), y + max(0.0, py * (h + k) - k)) for px, py in pts]
                for i in range(len(P) - 1):
                    q = [P[i], P[i + 1], inner[i + 1], inner[i]]
                    if math.dist(P[i], P[i + 1]) > 0.02:
                        self.poly(q, o1 - t - 0.05, o1 + e.get("co", 0.08), e["coping"])

    def k_rainbow(self, e):
        """A flat arch of plain coloured bands."""
        pts = outline(e.get("shape", "segment"))
        y, h, w = height(e["y"]), e["h"], e["w"] / 2
        s = self.at(e["at"])
        k = e.get("band", 0.16)
        for j, c in enumerate(e["c"]):
            a, b = j * k, (j + 1) * k
            for i in range(len(pts) - 1):
                (x0, y0), (x1, y1) = pts[i], pts[i + 1]
                q = [(s + x * (w - d), y + yy * (h - d)) for x, yy, d in ((x0, y0, a), (x1, y1, a), (x1, y1, b), (x0, y0, b))]
                self.poly(q, e.get("o", [0, 0.2])[0], e.get("o", [0, 0.2])[1], c)

    def k_disc(self, e):
        """A round boss, medallion or clock."""
        r, y = e["r"], height(e["y"])
        for s in self.spots(e):
            self.poly([(s + r * math.cos(t * math.pi / 8), y + r * math.sin(t * math.pi / 8)) for t in range(16)], 0, e.get("o", 0.12), e["c"])

    def k_patches(self, e):
        """A painted wall seen from too far to read: muted fields of colour, nobody's picture."""
        self.k_rock({**e, "depth": 0.0, "flat": 1})

    def k_tile(self, e):
        """A pent roof of clay tiles along the wall: slope, soffit, lip, brackets."""
        a, b = self.span(e)
        y, d, dr = height(e["y"]), e.get("d", 0.9), e.get("drop", 0.45)
        c = e.get("c", "#a8553a")
        ov = e.get("ends", d * 0.6 if "s" not in e else 0.1)
        back = e.get("back", 0.0)  # the slope goes on over the wall top this far; `hip`: ends where it turns a corner
        hl, hr = (back if h else 0.0 for h in e.get("hip", (0, 0)))
        self.quad([(a - ov, y - dr, d), (b + ov, y - dr, d), (b - hr, y + back * dr / d, -back), (a + hl, y + back * dr / d, -back)], c, 1)
        self.quad([(a - ov, y - dr - 0.06, d), (b + ov, y - dr - 0.06, d), (b + ov * 0.2, y - dr - 0.06, 0), (a - ov * 0.2, y - dr - 0.06, 0)], e.get("soffit", "#6b4a33"))
        self.quad([(a - ov, y - dr - 0.1, d + 0.02), (b + ov, y - dr - 0.1, d + 0.02), (b + ov, y - dr + 0.05, d + 0.02), (a - ov, y - dr + 0.05, d + 0.02)], shade(hex_(c), 0.8))
        for s, sg in ((a, -1), (b, 1)):
            self.quad([(s, y - dr - 0.06, 0), (s + sg * ov, y - dr - 0.06, d), (s + sg * ov, y - dr, d), (s, y, 0)], e.get("soffit", "#6b4a33"))
        if e.get("brackets"):
            n = max(2, round((b - a) / e.get("step", 0.9)))
            for i in range(n + 1):
                self.box(a + 0.1 + (b - a - 0.2) * i / n, y - dr - 0.28, y - dr - 0.06, 0.12, 0, d * 0.82, e["brackets"], fine=True)

    def k_awning(self, e):
        for s in self.spots(e) if ("at" in e or "n" in e) else [None]:
            a, b = (s - e["w"] / 2, s + e["w"] / 2) if s is not None else self.span(e)
            y, d, dr = height(e["y"]), e.get("d", 1.2), e.get("drop", 0.7)
            c, c2 = e["c"], e.get("c2")
            n = max(1, round((b - a) / e.get("stripe", 0.34))) if c2 else 1
            for i in range(n):
                p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                k = c2 if c2 and i % 2 else c
                self.quad([(p, y - dr, d), (q, y - dr, d), (q, y, 0.02), (p, y, 0.02)], k)
                self.quad([(p, y - dr - 0.25, d), (q, y - dr - 0.25, d), (q, y - dr, d), (p, y - dr, d)], k)
            for x in (a, b):
                self.quad([(x, y - dr - 0.02, 0.02), (x, y - dr - 0.02, d), (x, y - dr, d), (x, y, 0.02)], c)
            if e.get("t"):
                ang = e.get("tw", min(b - a - 0.4, 0.42 * len(e["t"])))
                self.sign((a + b) / 2, y - dr - 0.125, d + 0.01, ang, 0.2, e["t"], c, e.get("fg", "#ffffff"))

    def k_arches(self, e):
        """Openings with a round (or pointed, or flat) head: dark glass or a plain void, and a ring of another colour."""
        y0, ys = height(e["y"]), height(e["spring"])
        w, r = e["w"] / 2, e.get("rise", e["w"] / 2)
        head = outline(e.get("shape", "arch"))
        o = e.get("o", 0.03)
        for s in self.spots(e):
            pts = [(s - w, y0)] + [(s + x * w, ys + y * r) for x, y in head] + [(s + w, y0)]
            if not e.get("open"):
                self.poly(pts, 0, o, e.get("c", "#1b2126"), glass=e.get("glass", True))
            if e.get("ring"):
                k = e.get("rw", 0.2)
                ro = e.get("ro", o + 0.08)
                for i in range(len(head) - 1):
                    (x0, a), (x1, b) = head[i], head[i + 1]
                    self.poly([(s + x0 * w, ys + a * r), (s + x1 * w, ys + b * r), (s + x1 * (w + k), ys + b * (r + k)), (s + x0 * (w + k), ys + a * (r + k))], 0, ro, e["ring"])
                for sg in (-1, 1) if e.get("jambs") else ():
                    self.box(s + sg * (w + k / 2), y0, ys, k, 0, ro, e["ring"])
            for i in range(1, e.get("bars", 1)):
                self.box(s - w + 2 * w * i / e["bars"], y0, ys + r * 0.8, 0.05, 0, o + 0.03, e.get("frame", "#2a2d2f"), fine=True)
            if e.get("sill"):
                self.box(s, ys - 0.05, ys + 0.05, 2 * w, 0, o + 0.05, e["sill"], fine=True)

    def k_spandrel(self, e):
        """Wall over an arched shop front: the panel above the opening, cut to the arch."""
        y0, y1 = height(e["spring"]), height(e["top"])
        w = e["w"] / 2
        r = e.get("rise", w)
        head = outline(e.get("shape", "arch"))
        pad = e.get("pad", 0.0)
        for s in self.spots(e):
            for sg in (-1, 1):
                half = [(x, y) for x, y in head if x * sg <= 1e-9]
                half = half if sg == 1 else half[::-1]
                half = [(s + x * w, y0 + y * r) for x, y in half]
                edge = s - sg * (w + pad)
                self.poly([(edge, y0), *half, (s, y1), (edge, y1)], 0, e.get("o", 0.16), e["c"])

    def k_windows(self, e):
        """A row of windows drawn on the wall where the building's own grid does not have them."""
        y0, y1 = map(height, e["y"])
        w = e["w"]
        f, o = e.get("frame", "#e8e4da"), e.get("o", 0.0)
        for s in self.spots(e):
            self.box(s, y0, y1, w, o, o + 0.03, e.get("glass", "#20272d"), glass=True)
            bars = e.get("bars", 2)
            for i in range(bars + 1):
                self.box(s - w / 2 + w * i / bars, y0, y1, 0.07, o, o + 0.07, f, fine=True)
            for t in (0.0, e.get("transom", 0.5), 1.0):
                if t is not None:
                    self.box(s, y0 + (y1 - y0) * t - 0.035, y0 + (y1 - y0) * t + 0.035, w, o, o + 0.07, f, fine=True)
            if e.get("sill"):
                self.box(s, y0 - 0.16, y0 - 0.03, w + 0.3, o, o + 0.16, e["sill"])
            if e.get("hood"):
                self.box(s, y1 + 0.05, y1 + 0.22, w + 0.4, o, o + 0.18, e["hood"])
            if e.get("shutters"):
                for sg in (-1, 1):
                    self.box(s + sg * (w / 2 + 0.24), y0, y1, 0.42, o, o + 0.06, e["shutters"])
            if e.get("head"):  # a round head over the window
                self.poly([(s + x * (w / 2 + 0.12), y1 + 0.02 + y * w * 0.42) for x, y in outline("arch")], o, o + 0.1, e["head"])

    def k_bay(self, e):
        """A bay that stands out of the wall through several floors: canted or square, with a window in each face per floor."""
        y0, y1 = map(height, e["y"])
        w, d, c = e["w"], e.get("d", 0.8), hex_(e["c"])
        cant = e.get("cant", 0.0)
        fl = e["floors"]
        H = self._rise(y0, y1)
        yy = (lambda t: y0 + (y1 - y0) * t) if not self._mixed(y0, y1) else (lambda t: y1 - H * (1 - t))
        gl, fr = e.get("glass", "#3f4a56"), e.get("frame", "#e8e4da")
        for s in self.spots(e):
            a, b, p, q = s - w / 2, s + w / 2, s - w / 2 + cant, s + w / 2 - cant
            for (s0, o0), (s1, o1), front in (((a, 0), (p, d), 0), ((p, d), (q, d), 1), ((q, d), (b, 0), 0)):
                self.quad([(s0, yy(0), o0), (s1, yy(0), o1), (s1, yy(1), o1), (s0, yy(1), o0)], c)
                ln = math.dist((s0, o0), (s1, o1))
                if ln < 0.7:
                    continue
                nx, no = (o0 - o1) / ln, (s1 - s0) / ln  # outward of this face, in (s, out)
                for i in range(fl):
                    v0, v1 = (i + e.get("wb", 0.26)) / fl, (i + e.get("wt", 0.8)) / fl
                    m = min(0.28, ln * 0.16)
                    if front and e.get("lights", 1) > 1:
                        parts = [(m + (ln - 2 * m) * j / e["lights"] + 0.05, m + (ln - 2 * m) * (j + 1) / e["lights"] - 0.05) for j in range(e["lights"])]
                    else:
                        parts = [(m, ln - m)]
                    for t0, t1 in [(m - 0.09, ln - m + 0.09)]:
                        k = 0.02
                        P = [(s0 + (s1 - s0) * t / ln + nx * k, o0 + (o1 - o0) * t / ln + no * k) for t in (t0, t1)]
                        self.quad([(P[0][0], yy(v0) - 0.09, P[0][1]), (P[1][0], yy(v0) - 0.09, P[1][1]), (P[1][0], yy(v1) + 0.09, P[1][1]), (P[0][0], yy(v1) + 0.09, P[0][1])], fr)
                    for t0, t1 in parts:
                        k = 0.035
                        P = [(s0 + (s1 - s0) * t / ln + nx * k, o0 + (o1 - o0) * t / ln + no * k) for t in (t0, t1)]
                        self.quad([(P[0][0], yy(v0), P[0][1]), (P[1][0], yy(v0), P[1][1]), (P[1][0], yy(v1), P[1][1]), (P[0][0], yy(v1), P[0][1])], gl, 2)
                        if e.get("sash"):  # the meeting rail of a sash window
                            m0, m1 = ((v0 + v1) / 2 + d * 0.035 / (H / fl) / fl for d in (-1, 1))
                            R = [(x + nx * 0.015, o + no * 0.015) for x, o in P]
                            self.quad([(R[0][0], yy(m0), R[0][1]), (R[1][0], yy(m0), R[1][1]), (R[1][0], yy(m1), R[1][1]), (R[0][0], yy(m1), R[0][1])], fr)
            top = e.get("roof", shade(c, 0.9))
            self.quad([(a - 0.1, yy(1), 0), (p - 0.1, yy(1), d + 0.1), (q + 0.1, yy(1), d + 0.1), (b + 0.1, yy(1), 0)], top)
            self.box(s, yy(1) - 0.12, yy(1), q - p + 0.2, d - 0.05, d + 0.1, e.get("cap", shade(c, 1.06)))
            self.quad([(a, yy(0), 0), (b, yy(0), 0), (q, yy(0), d), (p, yy(0), d)], shade(c, 0.75))

    def k_balcony(self, e):
        d, w = e.get("d", 1.1), e["w"]
        c, rail = e["c"], e.get("rail", "#1d1e20")
        for y in e["y"]:
            y = height(y)
            for s in self.spots(e):
                self.box(s, y - 0.16, y, w, 0, d, c)
                if e.get("solid"):
                    self.box(s, y, y + 0.95, w, d - 0.08, d, rail)
                    for sg in (-1, 1):
                        self.box(s + sg * (w / 2 - 0.04), y, y + 0.95, 0.08, 0, d, rail)
                else:
                    self.box(s, y + 0.93, y + 1.0, w, d - 0.06, d, rail)
                    for sg in (-1, 1):
                        self.box(s + sg * (w / 2 - 0.03), y, y + 1.0, 0.05, 0, d, rail, fine=True)
                    n = max(2, round(w / 0.16))
                    for i in range(1, n):
                        self.box(s - w / 2 + w * i / n, y, y + 0.93, 0.025, d - 0.045, d - 0.02, rail, fine=True)

    def k_quad(self, e):
        """One sloped or skewed plane: four corners [s, height, out]."""
        self.quad([(self.at(p[0]) if isinstance(p[0], str) else p[0], height(p[1]), p[2]) for p in e["pts"]], e["c"], e.get("finish", 0))

    def k_escape(self, e):
        """A fire escape: a platform per floor and the stair between them."""
        w, d, c = e.get("w", 3.2), e.get("d", 1.1), e.get("c", "#17181a")
        s = self.at(e["at"])
        ys = [height(y) for y in e["y"]]
        for i, y in enumerate(ys):
            self.box(s, y - 0.06, y, w, 0, d, c)
            self.box(s, y + 0.95, y + 1.0, w, d - 0.05, d, c)
            for j in range(0, 9):
                self.box(s - w / 2 + w * j / 8, y, y + 0.95, 0.03, d - 0.04, d - 0.01, c, fine=True)
            for sg in (-1, 1):
                self.box(s + sg * (w / 2 - 0.02), y + 0.45, y + 1.0, 0.04, 0, d, c, fine=True)
            if i:
                n, rise = 8, ys[i] - ys[i - 1]
                for j in range(n):
                    t = (j + 0.5) / n
                    self.box(s - w / 2 + 0.4 + (w - 0.9) * t, y - rise + rise * t - 0.03, y - rise + rise * t, 0.34, 0.3, d - 0.1, c, fine=True)

    def k_marquee(self, e):
        """A wedge over the sidewalk (cinema marquee): two angled faces that meet out in front, a letter board on each."""
        s, w, d = self.at(e["at"]), e["w"], e["d"]
        y0, y1 = map(height, e["y"])
        c = e["c"]
        fw = e.get("front", 0.0)
        A, B, P, Q = (s - w / 2, 0.05), (s + w / 2, 0.05), (s - fw / 2, d), (s + fw / 2, d)
        sides = [(A, P), (P, Q), (Q, B)] if fw else [(A, P), (P, B)]
        for p, q in sides:
            self.quad([(*_sy(p, y0),), (*_sy(q, y0),), (*_sy(q, y1),), (*_sy(p, y1),)], c)
            ln = math.dist(p, q)
            nx, no = (p[1] - q[1]) / ln, (q[0] - p[0]) / ln
            if e.get("board") and ln > 1:
                for (t0, t1, v0, v1, col) in ((0.08, 0.92, 0.12, 0.56, e["board"]), (0.0, 1.0, 0.62, 0.94, e.get("band", c)), (0.0, 1.0, 0.94, 1.0, e.get("edge", c)), (0.0, 1.0, 0.0, 0.06, e.get("edge", c))):
                    P2 = [(p[0] + (q[0] - p[0]) * t + nx * 0.03, p[1] + (q[1] - p[1]) * t + no * 0.03) for t in (t0, t1)]
                    self.quad([_sy(P2[0], y0 + (y1 - y0) * v0), _sy(P2[1], y0 + (y1 - y0) * v0), _sy(P2[1], y0 + (y1 - y0) * v1), _sy(P2[0], y0 + (y1 - y0) * v1)], col)
        top = [A, P, Q, B] if fw else [A, P, P, B]
        self.quad([_sy(p, y1) for p in top], shade(hex_(c), 0.8))
        self.quad([_sy(p, y0) for p in reversed(top)], e.get("soffit", "#d9d4c8"))

    def k_sign(self, e):
        for s in self.spots(e):
            h = e["h"]
            w = e.get("w") or min(self.L, 0.62 * h * len(e["t"]) + 0.2)
            self.sign(s, height(e["y"]), e.get("o", 0.2), w, h, e["t"], e.get("bg", "#202020"), e.get("fg", "#ffffff"), 0 if "bg" in e else 2)
            if "bg" in e:
                y = height(e["y"])
                self.box(s, y - h / 2 - 0.04, y + h / 2 + 0.04, w + 0.08, 0, e.get("o", 0.2) - 0.02, shade(hex_(e["bg"]), 0.7))

    def k_blade(self, e):
        """A sign standing out from the wall, read from along the street; `stack` sets the letters one under another."""
        s, y, w, h = self.at(e["at"]), height(e["y"]), e["w"], e["h"]
        o = e.get("o", 0.35) + w / 2
        self.box(s, y - h / 2, y + h / 2, 0.09, o - w / 2, o + w / 2, e["bg"])
        if e.get("stack"):
            n = len(e["t"])
            for i, ch in enumerate(e["t"]):
                self.sign(s, y + h / 2 - h * (i + 0.5) / n, o, w * 0.9, h / n * 0.94, ch, e["bg"], e["fg"], 0, 1)
        else:
            self.sign(s, y, o, w * 0.96, h * 0.9, e["t"], e["bg"], e["fg"], 0, 1)

    def k_panel(self, e):
        """A flat field of another colour or finish on the wall (tiles, boards, a painted strip), with joints."""
        a, b = self.span(e)
        y0, y1 = map(height, e["y"])
        o = e.get("o", 0.05)
        self.box((a + b) / 2, y0, y1, b - a, 0, o, e["c"])
        if e.get("grid"):
            gx, gy = e["grid"]
            j = e.get("joint", shade(hex_(e["c"]), 0.72))
            H = self._rise(y0, y1)
            for i in range(1, round((b - a) / gx)):
                self.box(a + gx * i, y0, y1, 0.03, 0, o + 0.004, j, fine=True)
            for i in range(1, round(H / gy)):
                v = (y0 if not self._mixed(y0, y1) else y1 - H) + gy * i
                self.box((a + b) / 2, v - 0.015, v + 0.015, b - a, 0, o + 0.004, j, fine=True)

    def k_tower(self, e):
        """A square turret on the wall's corner or face: a box through the roof with a flared or tiled cap."""
        s, w, d = self.at(e["at"]), e["w"], e.get("d", 3.0)
        y0, y1 = map(height, e["y"])
        o = e.get("o", 0.25)
        self.box(s, y0, y1, w, o - d, o, e["c"])
        for k, (dy, g) in enumerate(((0.0, 0.18), (0.22, 0.36), (0.44, 0.55))):
            self.box(s, y1 + dy, y1 + dy + 0.22, w + 2 * g, o - d - g, o + g, e.get("cap", e["c"]))
        if e.get("pyramid"):
            h, g = e["pyramid"], 0.5
            A, B, C, D = (s - w / 2 - g, o + g), (s + w / 2 + g, o + g), (s + w / 2 + g, o - d - g), (s - w / 2 - g, o - d - g)
            apex = (s, y1 + 0.66 + h, o - d / 2)
            for p, q in ((A, B), (B, C), (C, D), (D, A)):
                self.quad([_sy(p, y1 + 0.66), _sy(q, y1 + 0.66), apex, apex], e.get("roof", "#a8553a"), 1)
        if e.get("win"):
            wy0, wy1 = map(height, e["win"])
            self.poly([(s - 0.5, wy0), (s + 0.5, wy0)] + [(s - x * 0.5, wy1 + y * 0.5) for x, y in outline("arch")], o, o + 0.03, e.get("glass", "#20272d"), glass=True)

    def k_turret(self, e):
        """A round bay on a street corner: centre (`at`, `o` out of this face), radius, the arc it shows in degrees (0 straight out, + to the right)."""
        s, oc, r = self.at(e["at"]), e.get("o", 0.0), e["r"]
        y0, y1 = map(height, e["y"])
        (a0, a1), n, c = e["arc"], e.get("n", 9), hex_(e["c"])
        fr, gl = e.get("frame", "#e8e4da"), e.get("glass", "#3f4a56")
        H = self._rise(y0, y1)

        def p(t, rr):
            a = math.radians(a0 + (a1 - a0) * t / n)
            return s + rr * math.sin(a), oc + rr * math.cos(a)

        def strip(i, j, ya, yb, ra, rb, col, kind=0):
            self.quad([_sy(p(i, ra), ya), _sy(p(j, ra), ya), _sy(p(j, rb), yb), _sy(p(i, rb), yb)], col, kind)

        def up(h):
            return y0 + h if not self._mixed(y0, y1) else y1 - H + h

        for i in range(n):
            strip(i, i + 1, y0, y1, r, r, c)
            strip(i, i + 1, y0, y0, max(0.0, r - e.get("under", 0.9)), r, shade(c, 0.7))
            if i in e.get("win", []):
                for lo, hi in e["floors"]:
                    strip(i + 0.06, i + 0.94, up(lo) - 0.1, up(hi) + 0.1, r + 0.03, r + 0.03, fr)
                    strip(i + 0.17, i + 0.83, up(lo), up(hi), r + 0.05, r + 0.05, gl, 2)
                    strip(i + 0.12, i + 0.88, up((lo + hi) / 2) - 0.03, up((lo + hi) / 2) + 0.03, r + 0.07, r + 0.07, fr)
            if e.get("cone"):  # its pointed roof: [foot, rise, overhang, colour]
                y, up_, o, col = e["cone"]
                strip(i, i + 1, height(y), height(y) + up_, r + o, 0.04, col, 3)
            for ya, yb, o, col in e.get("rings", []):  # mouldings round it: [from, to, out, colour]
                ya, yb = height(ya), height(yb)
                strip(i, i + 1, ya, yb, r + o, r + o, col)
                strip(i, i + 1, ya, ya, r, r + o, shade(hex_(col), 0.8))
                strip(i, i + 1, yb, yb, r + o, max(0.0, r - 1.2), shade(hex_(col), 0.9))

    def k_rock(self, e):
        """A lumpy face of sculpted plaster rock, left open where the arches and windows are."""
        a, b = self.span(e)
        y0, y1 = map(height, e["y"])
        cs = [hex_(c) for c in e["c"]]
        cell, H = e.get("cell", 1.5), self._rise(y0, y1)
        nx, ny = max(1, round((b - a) / cell)), max(1, round(H / cell))
        holes = [tuple(h) for h in e.get("holes", [])]

        def rnd(i, j, k):
            v = math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
            return v - math.floor(v)

        def big(u, v, k):  # slow swell over a few metres
            i, j = math.floor(u), math.floor(v)
            s, t = (w * w * (3 - 2 * w) for w in (u - i, v - j))
            return sum(rnd(i + p, j + q, k) * (s if p else 1 - s) * (t if q else 1 - t) for p in (0, 1) for q in (0, 1))

        def node(i, j):
            jx = 0.35 * (rnd(i, j, 1) - 0.5) if 0 < i < nx else 0
            jy = 0.35 * (rnd(i, j, 2) - 0.5) if 0 < j < ny else 0.5 * (rnd(i, 99, 2) - 0.3) if j == ny else 0
            t = (j + jy) / ny  # between the sidewalk and the wall top heights count from the top
            return a + (b - a) * (i + jx) / nx, y1 - H * (1 - t) if self._mixed(y0, y1) else y0 + (y1 - y0) * t, (0.03 if e.get("flat") else 0.12) + e.get("depth", 0.5) * (0.62 * big(i / 2.6, j / 2.6, 7) + 0.38 * rnd(i, j, 3)) * (0.4 if j == 0 else 1)

        for i in range(nx):
            for j in range(ny):
                P = [node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1)]
                cx, cy = sum(p[0] for p in P) / 4, sum(p[1] for p in P) / 4
                if any(h[0] - 0.2 < cx < h[1] + 0.2 and h[2] - 0.2 < cy < h[3] + 0.2 for h in holes):
                    continue
                k = rnd(i, j, 5) if e.get("flat") else 0.75 * big(i / 3.4, j / 2.2, 11) + 0.25 * rnd(i, j, 5)  # strata and stains
                self.quad(P, shade(cs[int(k * len(cs)) % len(cs)], 0.9 + 0.16 * rnd(i, j, 6)))


def _sy(p, y):
    return (p[0], y, p[1])


def build_face(L: float, H: float, parts: list[dict]) -> dict:
    """World.shops.facades entry (without its place): the pieces of a face of length L under a wall H metres high."""
    f = Face(L)
    f.H = H
    for e in parts:
        f.add(e)
    out = {}
    for k in ("boxes", "fine", "quads"):
        v = getattr(f, k)
        if v:
            out[k] = [n for row in v for n in row]
    if f.polys:
        out["polys"] = f.polys
    if f.signs:
        out["signs"] = f.signs
    return out


STORE = {"pier", "frame", "base", "band", "cornice", "h", "transom", "letters", "sign", "pw", "glaze", "bays"}


def store_style(e: dict) -> dict:
    """The shop-front fields of a face, colours as numbers. `h` is the height of the shop fronts, `glaze` the top of the glass."""
    bad = set(e) - STORE
    if bad:
        raise ValueError(f"fronts.json: shop front fields {sorted(bad)}")
    return {k: hex_(v) if k in ("pier", "frame", "base", "band", "cornice") and v is not None else v for k, v in e.items()}
