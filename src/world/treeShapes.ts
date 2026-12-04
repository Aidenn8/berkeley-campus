/**
 * Stylised tree models in unit space: base at y = 0, top at y = 1, crown radius 1 in x/z. Instances scale them by
 * (crown radius, height, crown radius), both measured by the lidar, so a crown covers the ground the real one covers.
 * Several species can share a model and differ by tint (modelOf, instanceTint): evergreen street trees are oaks in a
 * glossier green, maples and ginkgos are round deciduous trees in their December colours.
 *
 * Foliage is built the way painterly games build it: a dark inner shell (a few soft ellipsoids, the shaded
 * inside of the crown) covered in camera-facing leaf cards, alpha-tested sprays of leaves cut from a small
 * generated atlas. Every card's normal is bent outward from the crown centre, so the whole crown shades as one
 * soft mass (lit top, darker underside) while the cards break its silhouette into leaves and let the sky
 * through. Close and near levels carry cards; far away a tree is one card with the whole crown drawn on it and one
 * for the trunk, the same two quads for every species (farLook), so all far trees are one draw.
 *
 * Shapes are laid out in metres-like proportions using each species' typical height/crown-radius ratio, so a
 * lump that should be round is round on a typical tree, not squashed by the instance's tall y scale.
 *
 * Attributes: position (a card's centre for cards), normal, color (linear RGB), aLeaf (2 leaf card, 2.5 leaf card of a dense crown, 1 foliage
 * shell, 0 wood, -1 peeling eucalyptus bark, -2 mottled plane bark), aCard (card corner offset in crown radii
 * xy, atlas uv zw; zero for everything else).
 */
import * as THREE from 'three';
import { SPECIES } from '../data/types';

type RNG = () => number;
export function rng(seed: number): RNG {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lin = (hex: number) => new THREE.Color().setHex(hex);

export type TreeLod = 'close' | 'near';

/** Leaf-card atlas cells (4 x 4): leaf sprays in the bottom row (the plane's: shoots with their leaves), whole-crown impostors above, finer sprays on top. */
export const LEAF_CELL = {
  broad: 0, plane: 1, gum: 2, needle: 3, crownRound: 4, crownPlane: 5, crownGum: 6, crownSpire: 7,
  crownTier: 8, crownUmbrella: 9, crownPalm: 10, crownFan: 11, broadFine: 12, planeFine: 13, gumFine: 14, needleFine: 15,
} as const;
/** Atlas size in texels and cell layout. */
export const ATLAS_W = 1024, ATLAS_H = 1024, ATLAS_COLS = 4, ATLAS_ROWS = 4;
/** Atlas uv rectangle of a cell: [u0, v0, du, dv]. */
export function cellRect(cell: number): [number, number, number, number] {
  return [(cell % ATLAS_COLS) / ATLAS_COLS, Math.floor(cell / ATLAS_COLS) / ATLAS_ROWS, 1 / ATLAS_COLS, 1 / ATLAS_ROWS];
}
type Cell = (typeof LEAF_CELL)[keyof typeof LEAF_CELL];

/** Tree models: several species can share one. */
export const MODEL = { oak: 0, redwood: 1, eucalyptus: 2, palm: 3, plane: 4, pine: 5, broadleaf: 6, cedar: 7, stonePine: 8, fanPalm: 9 } as const;
export const MODEL_IDS: readonly number[] = Object.values(MODEL);

/** Model of a tree. Pollarded planes are low; a tall plane has grown out into an ordinary round crown. */
export function modelOf(species: number, height: number): number {
  switch (species) {
    case SPECIES.plane: return height > 11.5 ? MODEL.broadleaf : MODEL.plane;
    case SPECIES.evergreen: return MODEL.oak;
    case SPECIES.sweetgum: case SPECIES.ginkgo: case SPECIES.maple: case SPECIES.streetPlane: return MODEL.broadleaf;
    case SPECIES.dawnRedwood: case SPECIES.poplar: return MODEL.redwood;
    case SPECIES.pine: return height < 7.5 ? MODEL.cedar : MODEL.pine; // young pines and junipers are green to the ground
    default: return species < MODEL_IDS.length ? species : MODEL.oak;
  }
}

/** Radius a pollard is drawn with: cut back every winter, its limbs are 0.65 to 0.95 times as wide as tall, whatever the lidar saw. */
export function pollardRadius(height: number, radius: number): number {
  return Math.min(Math.max(radius, height / 3.4), height / 2.75);
}

/** Typical height / crown radius per model (median of the data), for round-in-metres shapes. */
export const ASPECT: Record<number, number> = {
  [MODEL.oak]: 2.5, [MODEL.redwood]: 5.5, [MODEL.eucalyptus]: 4.6, [MODEL.palm]: 5.5, [MODEL.plane]: 3.0, [MODEL.pine]: 4.0,
  [MODEL.broadleaf]: 3.2, [MODEL.cedar]: 3.4, [MODEL.stonePine]: 2.4, [MODEL.fanPalm]: 4.6,
};

// ---------------------------------------------------------------------------------------------------------
// Leaf atlas

/**
 * The leaf-card atlas: ATLAS_W x ATLAS_H RGBA in square cells: four leaf sprays (broad leaves, plane leaves,
 * hanging gum leaves, conifer needles) and eight whole-crown impostors for the far level (round, plane, gum,
 * spire, cedar tiers, umbrella, feather palm, fan palm) whose brightness is lit from above, and the sprays again at about
 * half the leaf size, for wide crowns; row 0 at the bottom (v = 0). R: leaf brightness (darker leaves behind, lighter in front, a darker
 * midrib), G: per-leaf random (for colour accents), B: 255, 0 on twigs, A: coverage. Pure, deterministic.
 */
export function leafAtlas(): Uint8Array {
  const size = ATLAS_W;
  const data = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  const cs = ATLAS_W / ATLAS_COLS;
  const r = rng(0x1eaf);
  // A leaf: base (x, y) in cell units 0..1, direction a, length L, half width W. Pointed at the tip.
  const leaf = (cell: number, x: number, y: number, a: number, L: number, W: number, bright: number, tag: number, rib = true, wood = false) => {
    const ox = (cell % ATLAS_COLS) * cs, oy = Math.floor(cell / ATLAS_COLS) * cs;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pad = 2;
    const ex = [x, x + ca * L], ey = [y, y + sa * L];
    const x0 = Math.max(pad, Math.floor((Math.min(...ex) - W) * cs)), x1 = Math.min(cs - pad - 1, Math.ceil((Math.max(...ex) + W) * cs));
    const y0 = Math.max(pad, Math.floor((Math.min(...ey) - W) * cs)), y1 = Math.min(cs - pad - 1, Math.ceil((Math.max(...ey) + W) * cs));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const fx = (px + 0.5) / cs - x, fy = (py + 0.5) / cs - y;
        const u = (fx * ca + fy * sa) / L, v = -fx * sa + fy * ca;
        if (u < 0 || u > 1) continue;
        const w = W * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.05)), 0.75);
        const edge = (w - Math.abs(v)) * cs; // pixels inside the edge
        if (edge <= -0.5) continue;
        const cov = Math.min(1, edge + 0.5);
        const k = ((oy + py) * size + ox + px) * 4;
        // Lit along one side of the midrib, a touch darker at the base.
        let b = bright * (0.86 + 0.14 * u) * (v > 0 ? 1.06 : 0.94);
        if (rib && Math.abs(v) * cs < 0.7 && u < 0.9) b *= 0.8;
        const old = data[k + 3] / 255;
        const a2 = cov + old * (1 - cov);
        const mix = (o: number, n: number) => Math.round((n * cov + o * old * (1 - cov)) / Math.max(a2, 1e-3));
        data[k] = mix(data[k], Math.min(255, b * 255));
        data[k + 1] = mix(data[k + 1], tag * 255);
        data[k + 2] = mix(data[k + 2], wood ? 0 : 255);
        data[k + 3] = Math.round(a2 * 255);
      }
    }
  };
  // Broad (live oak, generic broadleaf): a rounded spray of small ovate leaves pointing outward.
  for (let i = 0; i < 18; i++) {
    const a = r() * 6.283, d = 0.12 * Math.sqrt(r());
    leaf(LEAF_CELL.broad, 0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, a + (r() - 0.5) * 2.4, 0.1 + r() * 0.05, 0.04, 0.5 + 0.2 * r(), r());
  }
  for (let i = 0; i < 70; i++) {
    const t = i / 70;
    const d = Math.sqrt(r()) * 0.3;
    const ang = r() * Math.PI * 2;
    const x = 0.5 + Math.cos(ang) * d, y = 0.5 + Math.sin(ang) * d;
    const a = ang + (r() - 0.5) * 1.2;
    leaf(LEAF_CELL.broad, x, y, a, 0.11 + r() * 0.06, 0.04 + r() * 0.012, 0.55 + 0.45 * t + (r() - 0.5) * 0.12, r());
  }
  // A twig of wood from (x, y): slim pieces end to end, bending by `bend` over its length. Returns the points along it.
  const twig = (cell: number, x: number, y: number, a: number, L: number, w0: number, w1: number, bend: number, bright: number, n = 7): [number, number, number][] => {
    const out: [number, number, number][] = [];
    for (let k = 0; k < n; k++) {
      const st = L / n, w = w0 + (w1 - w0) * (k / n);
      leaf(cell, x - Math.cos(a) * st * 0.35, y - Math.sin(a) * st * 0.35, a, st * 1.75, w, bright, 0.5, false, true);
      x += Math.cos(a) * st; y += Math.sin(a) * st; a += bend / n;
      out.push([x, y, a]);
    }
    return out;
  };
  // Pollarded plane in early December: the year's straight shoots standing up from the pruned head at the foot of the cell,
  // a few big lobed leaves still on them. (For wide crowns: more and finer shoots.)
  const lobed = (cell: number, x: number, y: number, a: number, L: number, br: number, tag: number) => {
    for (const da of [-0.8, 0, 0.8]) leaf(cell, x, y, a + da, L * (da ? 0.78 : 1), L * 0.4, br * (da ? 0.93 : 1), tag, !da);
  };
  const shoots = (cell: number, n: number, w: number, leaves: number, L: number) => {
    const at: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5, a = Math.PI / 2 - t * 2.5 + (r() - 0.5) * 0.14;
      const len = (0.9 - 0.75 * t * t) * (0.72 + 0.28 * r());
      at.push(...twig(cell, 0.5 + t * 0.14, 0.05, a, Math.min(len, 0.44 / Math.max(0.1, Math.abs(Math.cos(a)))), w, w * 0.6, t * 0.5, 0.3 + 0.3 * r()).slice(1));
    }
    for (let i = 0; i < leaves; i++) {
      const [x, y, a] = at[Math.floor(r() * at.length)], side = r() < 0.5 ? -1 : 1;
      const px = Math.min(0.86, Math.max(0.14, x)), py = Math.min(0.86, Math.max(0.16, y));
      // most of them hang by now
      const dir = r() < 0.65 ? -Math.PI / 2 + side * r() * 0.9 : a + side * (0.7 + r());
      lobed(cell, px, py, dir, L * (0.75 + 0.5 * r()), 0.5 + 0.5 * (i / leaves) + (r() - 0.5) * 0.1, r());
    }
  };
  shoots(LEAF_CELL.plane, 13, 0.0066, 13, 0.088);
  // Blue gum: a rounded tuft of long narrow sickle leaves, all hanging.
  const hang = (cell: number, n: number, spread: number, L: number, W: number) => {
    const pts = Array.from({ length: n }, (_, i) => {
      const d = spread * Math.sqrt((i + 0.5) / n), a = i * 2.39996 + 0.5 * r();
      return [0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d * 0.85 + L * 0.45] as const;
    }).sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) {
      const br = 0.5 + 0.35 * r() + 0.2 * (y - 0.5);
      for (let k = 0; k < 4; k++) leaf(cell, x, y, -Math.PI / 2 + (k - 1.5) * 0.42 + (r() - 0.5) * 0.3, L * (0.75 + 0.5 * r()), W, br + 0.12 * r(), r(), false);
    }
  };
  hang(LEAF_CELL.gum, 34, 0.33, 0.14, 0.019);
  // Needles (redwood, cedar, pine): hanging sprigs, a twig with short needles down both sides; the ones in front lighter.
  const sprigs = (cell: number, n: number, spread: number, L: number, needle: number, w: number, side: number) => {
    const pts = Array.from({ length: n }, (_, i) => {
      const d = spread * Math.sqrt((i + 0.5) / n), a = i * 2.39996 + 0.6 * r();
      return [0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d * 0.8 + L * 0.35] as const;
    }).sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) {
      // out to the side it grows on, then down
      const a0 = -Math.PI / 2 + (x - 0.5) * 3.4 + (r() - 0.5) * 0.7, br = 0.5 + 0.42 * r(), tag = r(), l = L * (0.8 + 0.4 * r());
      leaf(cell, x, y, a0, l, w * 0.8, br * 0.7, tag, false);
      for (let k = 1; k <= side; k++) {
        const u = k / (side + 1), sz = needle * (1.05 - 0.6 * u);
        for (const sd of [-1, 1]) leaf(cell, x + Math.cos(a0) * l * u, y + Math.sin(a0) * l * u, a0 + sd * 0.75, sz, w, br * (0.85 + 0.3 * r()), tag, false);
      }
    }
  };
  sprigs(LEAF_CELL.needle, 17, 0.3, 0.24, 0.085, 0.011, 8);
  // The same sprays for wide crowns, whose cards are bigger: leaves at half the size, in tufts so the card stays ragged.
  const tufts = (n: number, spread: number, draw: (x: number, y: number, t: number) => void) => {
    for (let i = 0; i < n; i++) {
      const d = spread * Math.sqrt((i + 0.5) / n), a = i * 2.39996 + 0.4 * r();
      draw(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, r());
    }
  };
  tufts(22, 0.35, (x, y, t) => {
    for (let k = 0; k < 11; k++) {
      const a = r() * 6.283, d = 0.045 * Math.sqrt(r());
      leaf(LEAF_CELL.broadFine, x + Math.cos(a) * d, y + Math.sin(a) * d, a + (r() - 0.5), 0.06 + r() * 0.025, 0.022, 0.5 + 0.3 * t + 0.2 * (k / 11) + (r() - 0.5) * 0.1, r(), false);
    }
  });
  shoots(LEAF_CELL.planeFine, 18, 0.0056, 22, 0.07);
  hang(LEAF_CELL.gumFine, 95, 0.37, 0.085, 0.0115);
  sprigs(LEAF_CELL.needleFine, 42, 0.36, 0.15, 0.055, 0.0085, 6);
  // Crown impostors: many small sprays inside a crown outline, brighter toward the top and the lit side of each
  // puff, darker low down and inside; ragged edges and a few gaps.
  const puff = (cell: number, x: number, y: number, rad: number, n: number, light: number, leafL: number, leafW: number) => {
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const d = Math.sqrt(r()) * rad;
      const ang = r() * Math.PI * 2;
      const lx = x + Math.cos(ang) * d, ly = y + Math.sin(ang) * d;
      // Later leaves (in front) and leaves on the puff's upper side are lighter.
      const b = light * (0.6 + 0.3 * t + 0.25 * Math.sin(ang) * (d / rad)) + (r() - 0.5) * 0.08;
      leaf(cell, lx, ly, ang + (r() - 0.5) * 1.4, leafL * (0.8 + r() * 0.4), leafW, Math.max(0.25, Math.min(1, b)), r(), false);
    }
  };
  /** Puffs of leaves filling a shape evenly. */
  const crownCell = (cell: number, inside: (x: number, y: number) => boolean, rad: number, n: number, leafL: number, leafW: number, yLo: number, yHi: number) => {
    const step = rad * 1.05;
    // Back to front: low puffs first (darker), top puffs last (lighter).
    for (let y = yLo, row = 0; y <= yHi; y += step, row++) {
      for (let x = 0.05 + (row % 2) * step * 0.5; x < 0.95; x += step) {
        const px = x + (r() - 0.5) * step * 0.8, py = y + (r() - 0.5) * step * 0.8;
        if (inside(px, py)) puff(cell, px, py, rad, n, 0.55 + 0.4 * (py - yLo) / (yHi - yLo) + 0.12 * (r() - 0.5), leafL, leafW);
      }
    }
  };
  const ell = (cx: number, cy: number, rx: number, ry: number) => (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
  crownCell(LEAF_CELL.crownRound, ell(0.5, 0.5, 0.36, 0.35), 0.07, 12, 0.052, 0.021, 0.12, 0.88);
  // The whole pollard: limbs fanning out and up from the top of the trunk, fists at their ends, shoots with the last leaves.
  const heads: [number, number][] = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10 - 0.5, out = Math.sin(t * 3.0) * 0.33, up = 0.36 + 0.3 * Math.cos(t * 2.6) + (i % 2 ? -0.05 : 0.03);
    const a = Math.atan2(up - 0.16, out * 0.75), q = twig(LEAF_CELL.crownPlane, 0.5, 0.11, a, Math.hypot(out, up - 0.11) * 0.97, 0.018, 0.011, (Math.PI / 2 - a) * 0.5, 0.4);
    const [hx, hy] = q[q.length - 1];
    twig(LEAF_CELL.crownPlane, hx, hy, Math.PI / 2 - t * 0.8, 0.075, 0.02, 0.023, 0, 0.3, 2);
    heads.push([hx, hy + 0.05]);
  }
  for (const [hx, hy] of heads) {
    for (let k = 0; k < 7; k++) {
      const a = Math.PI / 2 - (hx - 0.5) * 1.6 + (k - 3) * 0.3 + (r() - 0.5) * 0.2;
      for (const [x, y, b2] of twig(LEAF_CELL.crownPlane, hx, hy, a, Math.min(0.19 + 0.06 * r(), (0.9 - hy) / Math.max(0.2, Math.sin(a))), 0.0042, 0.003, 0, 0.5, 4)) {
        if (r() < 0.4) leaf(LEAF_CELL.crownPlane, Math.min(0.88, Math.max(0.12, x)), Math.min(0.88, y), b2 + (r() - 0.5) * 3.4, 0.046 + 0.02 * r(), 0.019, 0.55 + 0.4 * r(), r(), false);
      }
    }
  }
  // Blue gum: billowing masses from the middle of the tree up, with sky between them.
  const gumLobes = [ell(0.5, 0.77, 0.16, 0.09), ell(0.33, 0.63, 0.19, 0.12), ell(0.68, 0.65, 0.18, 0.12), ell(0.24, 0.4, 0.15, 0.13), ell(0.55, 0.45, 0.17, 0.14), ell(0.8, 0.4, 0.12, 0.12), ell(0.42, 0.2, 0.14, 0.09)];
  crownCell(LEAF_CELL.crownGum, (x, y) => gumLobes.some((l) => l(x, y)), 0.055, 14, 0.052, 0.013, 0.12, 0.86);
  // Conifers row by row from the ground up, so the narrow top is as full as the skirt.
  const rows = (cell: number, n: number, half: (t: number) => number, rad: number, per: number, L: number, W: number) => {
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1), y = 0.1 + 0.82 * t, w = half(t);
      const m = Math.max(1, Math.round((2 * w) / (rad * 1.15)));
      for (let i = 0; i < m; i++) {
        const x = 0.5 + (m > 1 ? (i / (m - 1)) * 2 - 1 : 0) * Math.max(0, w - rad * 0.4) + (r() - 0.5) * 0.02;
        puff(cell, x, y + (r() - 0.5) * 0.02 - 0.1 * Math.abs(x - 0.5) * (1 - t), rad * (1 - 0.35 * t), per, 0.5 + 0.35 * t + 0.16 * r(), L, W);
      }
    }
  };
  rows(LEAF_CELL.crownSpire, 22, (t) => 0.4 * Math.pow(1 - t, 0.85) * (0.9 + 0.1 * Math.sin(t * 60)), 0.052, 12, 0.042, 0.009);
  // Deodar: level tiers stepping out toward the ground, gaps of sky between them, drooping ends.
  rows(LEAF_CELL.crownTier, 22, (t) => {
    const f = (t * 7.3) % 1;
    return 0.43 * Math.pow(1 - t * 0.98, 0.8) * (f < 0.45 ? 1 : 0.6);
  }, 0.046, 12, 0.042, 0.009);
  crownCell(LEAF_CELL.crownUmbrella, (x, y) => ell(0.5, 0.46, 0.41, 0.2)(x, y) && y > 0.4 + 0.04 * Math.sin(x * 23), 0.05, 13, 0.04, 0.01, 0.36, 0.68);
  // Feather palm: fronds arching out of the middle and hanging at their ends, leaflets down both sides.
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26, side = i % 2 ? 1 : -1;
    const up = 1.45 - 2.3 * ((i * 0.618) % 1);
    let x = 0.5, y = 0.52, a = Math.PI / 2 - side * (Math.PI / 2 - up);
    const L = 0.4 + r() * 0.05, n = 9, br = 0.5 + 0.35 * t + 0.1 * r(), tag = r();
    for (let k = 0; k < n; k++) {
      const st = L / n;
      leaf(LEAF_CELL.crownPalm, x, y, a, st * 1.3, 0.008, br * 0.8, tag, false);
      for (const sd of [-1, 1]) leaf(LEAF_CELL.crownPalm, x, y, a + sd * 0.8, 0.1 * (1 - (k / n) * 0.6), 0.011, br * (0.9 + 0.2 * r()), tag, false);
      x += Math.cos(a) * st; y += Math.sin(a) * st;
      // gravity turns the frond toward straight down
      a += Math.atan2(Math.sin(-Math.PI / 2 - a), Math.cos(-Math.PI / 2 - a)) * 0.11;
    }
  }
  // Fan palm: a ball of fans on stalks.
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26, d = 0.28 * Math.sqrt(1 - t), ang = i * 2.39996;
    const x = 0.5 + Math.cos(ang) * d, y = 0.54 + Math.sin(ang) * d;
    const br = 0.5 + 0.4 * t + 0.12 * (y - 0.5), tag = r();
    for (let k = 0; k < 7; k++) leaf(LEAF_CELL.crownFan, x, y, ang + (k - 3) * 0.3, 0.14, 0.014, br * (0.88 + 0.24 * r()), tag, false);
  }
  return data;
}


let atlasData: Uint8Array | null = null;
const atlas = () => (atlasData ??= leafAtlas());

/** Box of a cell that is drawn on, in cell units 0..1: [x0, y0, x1, y1]. */
export function cellBox(cell: number): [number, number, number, number] {
  const a = atlas(), cs = ATLAS_W / ATLAS_COLS;
  const ox = (cell % ATLAS_COLS) * cs, oy = Math.floor(cell / ATLAS_COLS) * cs;
  let x0 = cs, y0 = cs, x1 = 0, y1 = 0;
  for (let y = 0; y < cs; y++) {
    for (let x = 0; x < cs; x++) {
      if (a[((oy + y) * ATLAS_W + ox + x) * 4 + 3] < 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return [x0 / cs, y0 / cs, (x1 + 1) / cs, (y1 + 1) / cs];
}

let leafTex: THREE.DataTexture | null = null;
/** The leaf-card atlas as a mipmapped texture, shared by trees, shrubs and their shadow materials. */
export function leafTexture(): THREE.DataTexture {
  if (leafTex) return leafTex;
  const t = new THREE.DataTexture(atlas(), ATLAS_W, ATLAS_H, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  leafTex = t;
  return t;
}

/** Leaf-card coverage (GLSL): atlas alpha, kept up in the small mips (else distant cards thin out). */
export const CARD_ALPHA_GLSL = /* glsl */ `
float cardAlpha(vec4 lt, vec2 uv) {
  vec2 tx = uv * vec2(${ATLAS_W}.0, ${ATLAS_H}.0);
  float mip = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
  return lt.a * (1.0 + mip * 0.22);
}
`;

/**
 * Shadows on foliage (GLSL, after shadowmap_pars_fragment): two taps of the shadow map instead of five, a turned pair per
 * pixel. Leaves break up the edge of a shadow anyway, and foliage is the surface that covers most of a campus view.
 */
export const LEAF_SHADOW_GLSL = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
float leafShadow( sampler2DShadow m, vec2 size, float intensity, float bias, float radius, vec4 c ) {
  c.xyz /= c.w;
  #ifdef USE_REVERSED_DEPTH_BUFFER
    c.z -= bias;
  #else
    c.z += bias;
  #endif
  if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  vec2 o = vec2( cos( phi ), sin( phi ) ) * ( 0.65 * radius / size );
  return mix( 1.0, 0.5 * ( texture( m, vec3( c.xy + o, c.z ) ) + texture( m, vec3( c.xy - o, c.z ) ) ), intensity );
}
#define getShadow leafShadow
#endif
`;

// ---------------------------------------------------------------------------------------------------------
// Builder

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  leaf: number[] = [];
  card: number[] = [];
  /** Layout RNG (the same draws on every level) and a detail RNG for parts only some levels have. */
  readonly r: RNG;
  readonly rd: RNG;
  /** Far level: what the crown card shows (set by crown()). */
  far?: FarCrown;
  constructor(readonly lod: TreeLod, readonly aspect: number, seed: number) { this.r = rng(seed); this.rd = rng(seed ^ 0x9e3779b9); }
  get close() { return this.lod === 'close'; }

  private vert(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, leaf: number, cx = 0, cy = 0, u = 0, v = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.leaf.push(leaf);
    this.card.push(cx, cy, u, v);
  }

  /** Adds a geometry; colour(p) gives the vertex colour, normal(p, n) the shading normal (default: its own). */
  add(geo: THREE.BufferGeometry, leaf: number, colour: (p: THREE.Vector3) => THREE.Color, normal?: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Vector3) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i);
      const nn = normal ? normal(p, n) : n;
      this.vert(p, nn, colour(p), leaf);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  /**
   * A camera-facing leaf card at `c` (unit space): half size `s` (crown radii; `sy` tall), rotated `rot`, atlas
   * cell `cell`, shading normal `n`, colour `col`. `dense`: the crown is closed, so from afar its cards on the far side are left out.
   */
  addCard(c: THREE.Vector3, n: THREE.Vector3, col: THREE.Color, cell: Cell, s: number, sy: number, rot: number, dense = false) {
    const [u0, v0, du, dv] = cellRect(cell);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const corner = (x: number, y: number) => {
      const ox = x * s, oy = y * sy;
      this.vert(c, n, col, dense ? 2.5 : 2, ox * cr - oy * sr, ox * sr + oy * cr, u0 + (x * 0.5 + 0.5) * du, v0 + (y * 0.5 + 0.5) * dv);
    };
    // Counter-clockwise as seen from the camera (front faces).
    corner(-1, -1); corner(1, -1); corner(1, 1);
    corner(-1, -1); corner(1, 1); corner(-1, 1);
  }

  /**
   * A limb through `pts` (metres-like space: y × aspect), round in metres, its rings shared from section to section; a last
   * radius of 0 closes it. `rough`: how far the radius swings from corner to corner (knobbly wood). `colour(k)`: per ring.
   */
  tube(pts: THREE.Vector3[], radii: number[], sidesN: number, leaf: number, colour: (k: number) => THREE.Color, rough: (k: number) => number = () => 0, ph = 0) {
    const n = pts.length, A = this.aspect;
    const u = new THREE.Vector3(), v = new THREE.Vector3(), d = new THREE.Vector3();
    const P: THREE.Vector3[][] = [], N: THREE.Vector3[][] = [];
    for (let k = 0; k < n; k++) {
      d.subVectors(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
      if (k === 0) u.set(Math.abs(d.y) > 0.8 ? 1 : 0, Math.abs(d.y) > 0.8 ? 0 : 1, 0);
      u.addScaledVector(d, -u.dot(d)).normalize();
      v.crossVectors(d, u);
      P.push(Array.from({ length: sidesN }, (_, s) => {
        const a = (s / sidesN) * Math.PI * 2, w = rough(k);
        const rad = radii[k] * (1 + w * (0.6 * Math.sin(3 * a + k * 2.1 + ph) + 0.4 * Math.sin(2 * a - k * 3.3 + ph * 1.7)));
        return pts[k].clone().addScaledVector(u, Math.cos(a) * rad).addScaledVector(v, Math.sin(a) * rad);
      }));
    }
    const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      N.push(Array.from({ length: sidesN }, (_, s) => {
        if (radii[k] === 0) return new THREE.Vector3().subVectors(pts[k], pts[k - 1]).normalize().multiply(t1.set(1, A, 1)).normalize();
        t1.subVectors(P[k][(s + 1) % sidesN], P[k][(s + sidesN - 1) % sidesN]);
        t2.subVectors(P[Math.min(n - 1, k + 1)][s], P[Math.max(0, k - 1)][s]);
        // metric normal -> unit-space convention, as the crowns' normals
        return new THREE.Vector3().crossVectors(t1, t2).normalize().multiply(t1.set(1, A, 1)).normalize();
      }));
    }
    for (const ring of P) for (const q of ring) q.y /= A;
    for (let k = 0; k + 1 < n; k++) {
      const c0 = colour(k).clone(), c1 = colour(k + 1).clone();
      for (let s = 0; s < sidesN; s++) {
        const s2 = (s + 1) % sidesN;
        this.vert(P[k][s], N[k][s], c0, leaf); this.vert(P[k][s2], N[k][s2], c0, leaf); this.vert(P[k + 1][s], N[k + 1][s], c1, leaf);
        if (radii[k + 1] === 0) continue;
        this.vert(P[k][s2], N[k][s2], c0, leaf); this.vert(P[k + 1][s2], N[k + 1][s2], c1, leaf); this.vert(P[k + 1][s], N[k + 1][s], c1, leaf);
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 1));
    g.setAttribute('aCard', new THREE.Float32BufferAttribute(this.card, 4));
    g.computeBoundingSphere();
    // Cards stick out of the shell by up to a card size.
    if (g.boundingSphere) g.boundingSphere.radius += 0.4;
    return g;
  }
}

/** Smooth bumps on the unit sphere, roughly -1..1, stable per lump through `ph`. */
function bumps(x: number, y: number, z: number, ph: number): number {
  return 0.6 * Math.sin(2.6 * x + ph) * Math.sin(2.3 * y + ph * 1.7) * Math.sin(2.8 * z + ph * 0.6)
    + 0.4 * Math.sin(4.1 * x + 1.7 * y + ph * 2.1) * Math.sin(3.9 * z - 1.3 * y + ph * 1.3);
}

/** A softly bumped ellipsoid (radii in unit space). */
/** `from`: how far down it goes, as a share of its half height (open below that). */
function ellipsoid(c: THREE.Vector3, rx: number, ry: number, rz: number, detail: number, bump: number, ph: number, from = -2): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  if (from > -1) {
    const a = g.getAttribute('position').array, keep: number[] = [];
    for (let i = 0; i < a.length; i += 9) if ((a[i + 1] + a[i + 4] + a[i + 7]) / 3 > from) for (let k = 0; k < 9; k++) keep.push(a[i + k]);
    g.dispose();
    g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  }
  const P = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const s = 1 + bump * bumps(x, y, z, ph);
    P.setXYZ(i, c.x + x * rx * s, c.y + y * ry * s, c.z + z * rz * s);
  }
  return g;
}

/** Tapered cylinder from a to b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides = 6): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true);
  g.translate(0, len / 2, 0);
  const dir = b.clone().sub(a).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  g.translate(a.x, a.y, a.z);
  return g;
}

/** A level bough from a to b: round in metres (a plain limb gets as deep as the instance's tall y scale makes it). */
function bough(aspect: number, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  return limb(V(a.x, a.y * aspect, a.z), V(b.x, b.y * aspect, b.z), r0, r1, 4).scale(1, 1 / aspect, 1);
}

/** Trunk sides by level: rounder close up. */
const sides = (b: Builder, near: number) => (b.close ? Math.round(near * 1.5) : near);

/**
 * A trunk with a flared, buttressed base: radius r0 at the top of the flare, `flare` times wider at the ground
 * (over the lowest `flareH` of the tree), tapering to r1 at `top`.
 */
export function flaredTrunk(top: THREE.Vector3, r0: number, r1: number, flare: number, flareH: number, sidesN: number, rings: number, ph: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const ringAt = (t: number) => {
    // Rings packed toward the base, where the flare changes fastest.
    const y = top.y * t * t;
    const w = Math.exp(-y / flareH);
    const rad = (r0 + (r1 - r0) * Math.min(1, y / top.y)) * (1 + (flare - 1) * w);
    const pts: [number, number, number][] = [];
    for (let s = 0; s < sidesN; s++) {
      const a = (s / sidesN) * Math.PI * 2;
      const lobes = 1 + 0.16 * w * Math.sin(3 * a + ph) + 0.08 * w * Math.sin(5 * a + ph * 2.3);
      pts.push([top.x * (y / top.y) + Math.cos(a) * rad * lobes, y, top.z * (y / top.y) + Math.sin(a) * rad * lobes]);
    }
    return pts;
  };
  let prev = ringAt(0);
  for (let k = 1; k <= rings; k++) {
    const cur = ringAt(k / rings);
    for (let s = 0; s < sidesN; s++) {
      const s2 = (s + 1) % sidesN;
      const a = prev[s], b = prev[s2], c = cur[s], d = cur[s2];
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    prev = cur;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Normals of a vertical-ish trunk: horizontal from its axis (smooth round shading on few sides). */
const trunkNormal = (top: THREE.Vector3) => {
  const n = new THREE.Vector3();
  return (p: THREE.Vector3) => {
    const t = Math.min(1, p.y / Math.max(top.y, 1e-3));
    return n.set(p.x - top.x * t, 0.12, p.z - top.z * t).normalize();
  };
};

const woodColour = (base: THREE.Color, _r: RNG, vary = 0.1) => {
  // Its own RNG: vertex counts differ by level, and the layout RNG must not drift with them.
  const r = rng(0xb4a1c);
  const out = new THREE.Color();
  return (p: THREE.Vector3) => out.copy(base).multiplyScalar((0.72 + 0.28 * Math.min(1, p.y * 3)) * (1 + (r() - 0.5) * vary));
};

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------------------------------------
// Crowns

/** One foliage mass of a crown: centre and radii (x/z in crown radii, y in metres-like units: radius / aspect). */
interface Lobe { c: THREE.Vector3; rx: number; ry: number; rz: number }

interface CrownStyle {
  base: THREE.Color;
  cell: Cell;
  /** Cards per unit of lobe surface (lobes with radius 0.5 get ~density cards). */
  density: number;
  /** Card half size in crown radii. */
  size: number;
  /** Card height / width. */
  tall?: number;
  /** Rotation spread of cards (radians either way); full turn by default. */
  spin?: number;
  /** Inner shell scale (share of each lobe) and brightness. */
  shell: number;
  shellDark: number;
  /** Share of cards that take the accent colour, and the accent multiplier. */
  accent?: number;
  accentCol?: THREE.Color;
  /** How strongly card normals point away from the crown centre rather than the lobe's own centre. */
  bend?: number;
  /** Cards all round each lobe, its underside too (open crowns, where one sees every mass from below). */
  full?: boolean;
  /** One walks under this crown: its shells are open below and the underside has leaves all over, on the far side too. */
  under?: boolean;
  /** Lobes are cones (centre, base radius rx/rz, half height ry) instead of ellipsoids. */
  cone?: boolean;
  /** Lobes at the bottom of the crown without a shell: one looks up past them along the trunk. */
  open?: number;
  /** Far level: the atlas cell with the whole crown on it. */
  farCell: Cell;
}

/** A cone shell for a conifer lobe: base radius rx at c.y - ry, tip at c.y + ry, with a drooping ragged rim; open below, as under real branches. */
function coneShell(l: Lobe, segs: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(l.rx, l.ry * 2, segs, 2, true);
  const P = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const rr = Math.hypot(x, z) / l.rx;
    const a = Math.atan2(z, x);
    const k = 1 + 0.08 * Math.sin(a * 5 + y * 30) * rr;
    P.setXYZ(i, l.c.x + x * k, l.c.y + y - rr * rr * l.ry * 0.12, l.c.z + z * k);
  }
  return g;
}

/**
 * A crown: shell lumps + leaf cards over a set of lobes. Normals are computed in metres-like space (y scaled by
 * the aspect) and stored so the instance's non-uniform scale turns them back into round-crown normals.
 */
function crown(b: Builder, lobes: Lobe[], style: CrownStyle) {
  const A = b.aspect;
  const r = b.r;
  // Crown centre and extent (for the gradient and the bent normals).
  let lo = Infinity, hi = -Infinity;
  const cc = new THREE.Vector3();
  let wsum = 0;
  for (const l of lobes) {
    lo = Math.min(lo, l.c.y - l.ry); hi = Math.max(hi, l.c.y + l.ry);
    const w = l.rx * l.rz;
    cc.addScaledVector(l.c, w); wsum += w;
  }
  cc.multiplyScalar(1 / wsum);
  cc.y = lo + (hi - lo) * 0.42;
  const bend = style.bend ?? 0.7;
  const tmp = new THREE.Vector3(), lm = new THREE.Vector3();
  /** Bent normal at p (unit space) for lobe l, returned in unit-space normal convention. */
  const bentNormal = (p: THREE.Vector3, l: Lobe, out: THREE.Vector3) => {
    tmp.set(p.x - cc.x, (p.y - cc.y) * A, p.z - cc.z).normalize();
    lm.set((p.x - l.c.x) / l.rx, (p.y - l.c.y) / l.ry, (p.z - l.c.z) / l.rz).normalize();
    out.copy(tmp).multiplyScalar(bend).addScaledVector(lm, 1 - bend);
    out.y += 0.28;
    out.normalize();
    // Metric normal -> unit-space convention (the instance transform divides y by the aspect again).
    out.y *= A;
    return out.normalize();
  };
  /** Height-in-crown occlusion: darker low and deep inside, lighter on top and outside. */
  const ao = (p: THREE.Vector3) => {
    const t = THREE.MathUtils.clamp((p.y - lo) / Math.max(hi - lo, 1e-3), 0, 1);
    const radial = Math.min(1, Math.hypot(p.x - cc.x, p.z - cc.z) / 0.9);
    return 0.62 + 0.3 * t + 0.16 * radial;
  };

  const shellC = new THREE.Color();
  const phs = lobes.map(() => r() * 6.283);
  b.far = { cell: style.farCell, y0: lo, y1: hi, colour: style.base.clone().multiplyScalar(0.95) };
  lobes.forEach((l, i) => {
    const k = style.shell;
    if (k <= 0 || i < (style.open ?? 0)) return;
    // A cone's bare tip would stick out above the cards.
    const g = style.cone ? coneShell({ c: V(l.c.x, l.c.y - l.ry * 0.14, l.c.z), rx: l.rx * k, ry: l.ry * 0.86, rz: l.rz * k }, b.close ? 14 : 8) : ellipsoid(l.c, l.rx * k, l.ry * k, l.rz * k, 1, 0.12, phs[i], style.under ? -0.1 : -2);
    const n = new THREE.Vector3();
    b.add(g, 1, (p) => shellC.copy(style.base).multiplyScalar(ao(p) * style.shellDark), (p) => bentNormal(p, l, n));
  });

  // Cards over each lobe's surface, more on top and outside, fewer underneath.
  const n = new THREE.Vector3(), d = new THREE.Vector3(), p = new THREE.Vector3(), out = new THREE.Vector3();
  const cardC = new THREE.Color();
  const keep = b.close ? 0.82 : 0.43;
  const sizeK = b.close ? 1.06 : 1.25;
  for (const l of lobes) {
    const area = (l.rx * l.rz + l.rx * l.ry * A + l.rz * l.ry * A) / 3;
    const count = Math.max(6, Math.round(style.density * 1.4 * area / 0.25));
    for (let i = 0; i < count; i++) {
      // Every random draw happens on every level (same layout); near just skips some cards.
      const u0 = r(), v = r(), rr = r(), rot = r(), cv = r(), acc = r(), sk = r();
      // Stratified over the lobe (golden-angle spiral with jitter): even cover, no bare side.
      const u = (i + 0.15 + u0 * 0.7) / count;
      const z = 2 * u - 1, phi = i * 2.39996 + v * 0.6;
      const s = Math.sqrt(1 - z * z);
      d.set(s * Math.cos(phi), z, s * Math.sin(phi));
      // Fewer cards on the underside and on the side facing the crown centre.
      out.set(l.c.x - cc.x, 0, l.c.z - cc.z);
      const inward = out.lengthSq() > 1e-6 ? -d.dot(out.normalize()) : 0;
      if (!style.cone && !style.full && !style.under && d.y < -0.35 && rr < 0.28) continue;
      if (!style.cone && !style.full && inward > 0.5 && rr < 0.5) continue;
      if (sk > keep) continue;
      const depth = 0.92 + rr * 0.2;
      if (style.cone) {
        // On the cone's skirt: height share h (more near the bottom), radius shrinking to the tip.
        const h = 1 - Math.sqrt(1 - u * 0.97);
        const rad = (1 - h) * depth;
        p.set(l.c.x + Math.cos(phi) * l.rx * rad, l.c.y - l.ry + h * 2 * l.ry, l.c.z + Math.sin(phi) * l.rz * rad);
      } else p.set(l.c.x + d.x * l.rx * depth, l.c.y + d.y * l.ry * depth, l.c.z + d.z * l.rz * depth);
      bentNormal(p, l, n);
      let k = ao(p) * (0.9 + cv * 0.2);
      cardC.copy(style.base);
      if (style.accent && acc < style.accent && style.accentCol) cardC.multiply(style.accentCol);
      cardC.multiplyScalar(k);
      const spin = style.spin ?? Math.PI;
      const sz = style.size * sizeK * (0.85 + cv * 0.3);
      b.addCard(p, n, cardC, style.cell, sz, sz * (style.tall ?? 1), (rot * 2 - 1) * spin, style.shell > 0 && !style.full && !(style.under && d.y < 0.15));
    }
  }
}

/** Lobe with a round-in-metres shape: horizontal radius rh (crown radii), vertical rh * squash. */
function lobe(b: Builder, x: number, y: number, z: number, rh: number, squash = 1): Lobe {
  return { c: V(x, y, z), rx: rh, ry: (rh * squash) / b.aspect, rz: rh };
}

// ---------------------------------------------------------------------------------------------------------
// Models

export interface TreeModels { close: THREE.BufferGeometry; near: THREE.BufferGeometry }

/** What the far level needs to know of a crown: the atlas cell, the crown's bottom and top, its colour. */
interface FarCrown { cell: Cell; y0: number; y1: number; colour: THREE.Color }
/** Trunk as the far level draws it. */
interface FarTrunk { colour: THREE.Color; radius: number }
interface Made { b: Builder; trunk: FarTrunk }

const around = (n: number, r: RNG, jitter: number, f: (a: number, i: number) => void) => {
  const ph = r() * 6.283;
  for (let i = 0; i < n; i++) f(ph + (i / n) * Math.PI * 2 + (r() - 0.5) * jitter, i);
};

/**
 * Coast live oak: a short leaning trunk that forks a man's height up into long crooked limbs, two of them almost level, under a
 * wide, low, uneven dome of dark leaves (photos of the oaks of Faculty Glade and of the one by Hertz Hall).
 */
function oak(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.oak], seed);
  const r = b.r, A = b.aspect;
  const wood = lin(0x574c41);
  const M = (x: number, y: number, z: number) => V(x, y * A, z);
  const ring: THREE.Color[] = [0.7, 0.8, 0.9, 1].map((k) => wood.clone().multiplyScalar(k));
  const n = b.close ? 7 : 4, bend = M(-0.15, 0.17, -0.05), rough = () => 0.1;
  // The trunk goes on into the longest limb without a joint; the others come out of its side.
  b.tube(
    [M(0, -0.004, 0), M(0.01, 0.03, 0), M(0.045, 0.1, 0.01), M(0.11, 0.19, 0.03), M(0.21, 0.29, 0.08), M(0.3, 0.42, 0.15), M(0.52, 0.56, 0.2)],
    [0.125, 0.092, 0.08, 0.072, 0.056, 0.042, 0.008], b.close ? 10 : 6, 0, (k) => ring[Math.min(3, k)], (k) => (k ? 0.07 : 0.16), r() * 6,
  );
  b.tube([M(0.035, 0.08, 0), M(-0.06, 0.125, -0.02), bend, M(-0.26, 0.32, -0.02), M(-0.5, 0.5, -0.15)], [0.062, 0.06, 0.056, 0.042, 0.008], n, 0, (k) => ring[Math.min(3, k)], rough, 2);
  b.tube([M(0.09, 0.15, 0.02), M(0.04, 0.29, -0.13), M(0.12, 0.43, -0.28), M(0.02, 0.6, -0.46)], [0.056, 0.047, 0.036, 0.008], n, 0, (k) => ring[k], rough, 3);
  b.tube([M(-0.13, 0.155, -0.045), M(-0.18, 0.3, 0.17), M(-0.05, 0.5, 0.42)], [0.046, 0.036, 0.008], n, 0, (k) => ring[k + 1], rough, 4);
  const lobes: Lobe[] = [lobe(b, 0.04, 0.66, 0, 0.6, 0.74), lobe(b, 0.1, 0.83, -0.06, 0.46, 0.76)];
  around(6, r, 0.5, (a, i) => {
    const dd = 0.58 + r() * 0.08;
    lobes.push(lobe(b, Math.cos(a) * dd, [0.5, 0.58, 0.4, 0.56, 0.48, 0.6][i] + r() * 0.04, Math.sin(a) * dd, 0.4 + r() * 0.06, 0.74));
  });
  crown(b, lobes, { base: lin(LEAF_BASE[MODEL.oak]), cell: LEAF_CELL.broad, density: 32, size: 0.185, shell: 0.56, shellDark: 0.8, bend: 0.75, under: true, farCell: LEAF_CELL.crownRound });
  return { b, trunk: { colour: wood, radius: 0.08 } };
}

/** Round deciduous street tree (elm, ash, maple, ginkgo, sweetgum, grown-out plane): an oval crown on a clear stem. */
function broadleaf(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.broadleaf], seed);
  const r = b.r;
  const wood = lin(0x4f4233);
  const top = V(0, 0.4, 0);
  b.add(flaredTrunk(top, 0.07, 0.045, 1.5, 0.03, sides(b, 6), 5, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  for (const [x, y, z] of [[0.38, 0.6, 0.1], [-0.32, 0.58, -0.24], [-0.05, 0.7, 0.35]]) {
    b.add(limb(V(0, 0.34, 0), V(x, y, z), 0.04, 0.015, sides(b, 4)), 0, woodColour(wood, r));
  }
  const lobes: Lobe[] = [lobe(b, 0, 0.63, 0, 0.58, 1), lobe(b, 0.1, 0.84, 0.04, 0.42, 1.05)];
  around(5, r, 0.6, (a) => {
    const dd = 0.53 + r() * 0.09;
    lobes.push(lobe(b, Math.cos(a) * dd, 0.52 + r() * 0.17, Math.sin(a) * dd, 0.4 + r() * 0.06, 1.05));
  });
  crown(b, lobes, { base: lin(LEAF_BASE[MODEL.broadleaf]), cell: LEAF_CELL.broad, density: 28, size: 0.2, shell: 0.56, shellDark: 0.82, farCell: LEAF_CELL.crownRound });
  return { b, trunk: { colour: wood, radius: 0.065 } };
}

/**
 * London plane, pollarded (Sproul, Campanile Way, the Campanile's Esplanade): a stout wrinkled trunk, heavy crooked limbs
 * that fan out at twice a person's height and curl up, each ending in a knobbly fist where the shoots are cut back every
 * winter. The shoots of the year stand on the fists with their last leaves, sky between them.
 */
function plane(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.plane], seed);
  const r = b.r, A = b.aspect, close = b.close;
  // Vertex colours are factors on the mottled bark (aLeaf -2): the trunk as it is, limbs browner, fists dark.
  const pale = new THREE.Color(0.4, 0.4, 0.4), limbC = new THREE.Color(0.3, 0.25, 0.21), fistC = new THREE.Color(0.21, 0.16, 0.13);
  const fork = 1.0; // where the trunk ends, crown radii (metres-like space)
  const tr = 0.088;
  const ph = r() * 6.283;
  // Trunk: a spreading foot, slight swellings, wider again where the limbs leave.
  const rings = close ? [0, 0.04, 0.1, 0.2, 0.34, 0.48, 0.62, 0.76, 0.9, fork, fork + 0.1] : [0, 0.07, 0.3, 0.8, fork + 0.06];
  const lean = (y: number) => V(0.02 * Math.sin(y * 5 + ph), y, 0.02 * Math.cos(y * 4 + ph));
  const tR = (y: number) => tr * (1 + 0.75 * Math.exp(-y / 0.06) + 0.05 * Math.sin(y * 17 + ph) + 0.28 * Math.max(0, (y - fork * 0.75) / (fork * 0.25))) * (y > fork ? 0.8 : 1);
  b.tube(rings.map(lean), rings.map(tR), close ? 12 : 7, -2, () => pale, (k) => (rings[k] < 0.15 ? 0.16 : 0.05), ph);

  const heads: { at: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  /** A crooked limb from `from` by way of `by` to a fist that starts at `to` and points along `dir`. `pale0`: it springs from the trunk. */
  const arm = (from: THREE.Vector3, by: THREE.Vector3[], to: THREE.Vector3, dir: THREE.Vector3, r0: number, len: number, pale0: boolean) => {
    const p = [from, ...by, to], q = r() * 6.283;
    for (const w of by) w.add(V((r() - 0.5) * 0.11, (r() - 0.5) * 0.11, (r() - 0.5) * 0.11));
    const pts: THREE.Vector3[] = [], rad: number[] = [], cols: THREE.Color[] = [], knob: number[] = [];
    const cr = new THREE.CatmullRomCurve3(p, false, 'catmullrom', 0.35);
    const m = close ? (p.length - 1) * 2 + 1 : p.length - 1;
    for (let k = 0; k <= m; k++) {
      const t = k / m;
      pts.push(cr.getPoint(t)); rad.push(r0 + (0.032 - r0) * Math.pow(t, 0.7)); knob.push(0.1);
      cols.push(pale0 && t < 0.3 ? pale.clone().lerp(limbC, t / 0.3) : limbC);
    }
    // The fist: lump upon lump, year after year, thicker than the limb.
    const fist: [number, number][] = close ? [[0.1, 0.05], [0.24, 0.078], [0.4, 0.058], [0.56, 0.08], [0.7, 0.06], [0.86, 0.074], [1, 0]] : [[0.25, 0.074], [0.75, 0.078], [1, 0]];
    for (const [t, w] of fist) {
      pts.push(to.clone().addScaledVector(dir, t * len).add(V(0.018 * Math.sin(t * 9 + q), 0, 0.018 * Math.cos(t * 8 + q))));
      rad.push(w); knob.push(0.42); cols.push(fistC);
    }
    b.tube(pts, rad, close ? 7 : 4, -2, (k) => cols[k], (k) => knob[k], q);
    // stubs of cut shoots standing off it
    if (close) {
      for (let k = 0; k < 4; k++) {
        const a = q + k * 2.2, at = to.clone().addScaledVector(dir, len * (0.22 + 0.2 * k)), off = V(Math.cos(a), 0.45, Math.sin(a)).normalize();
        b.tube([at, at.clone().addScaledVector(off, 0.085), at.clone().addScaledVector(off, 0.125)], [0.042, 0.044, 0], 5, -2, () => fistC, () => 0.3, a);
      }
    }
    heads.push({ at: to.clone().addScaledVector(dir, len * 0.8), dir });
  };
  const polar = (a: number, d: number, y: number) => V(Math.cos(a) * d, y, Math.sin(a) * d);
  const up = (a: number, out: number) => V(Math.cos(a) * out, 1, Math.sin(a) * out).normalize();
  for (let i = 0; i < 5; i++) {
    const a = ph + (i / 5) * Math.PI * 2 + (r() - 0.5) * 0.4, rise = (r() - 0.5) * 0.3;
    const root = polar(a, 0.04, fork - 0.03), elbow = polar(a + 0.2, 0.3, fork + 0.16 + rise * 0.5), split = polar(a - 0.1, 0.5, fork + 0.24 + rise);
    // The long outer arm, low and then curling up, and one that leaves it halfway and stands steeper.
    const a1 = a - 0.3 - 0.2 * r(), a2 = a + 0.36 + 0.25 * r();
    arm(root, [elbow, split, polar(a1 + 0.15, 0.76, fork + 0.32 + rise)], polar(a1, 0.9 + 0.06 * r(), fork + 0.56 + rise), up(a1 + 0.5 * (r() - 0.5), 0.2 + 0.5 * r()), 0.058, 0.3 + 0.14 * r(), true);
    arm(elbow.clone().lerp(split, 0.5), [polar(a2 + 0.2, 0.52, fork + 0.48 + rise)], polar(a2, 0.6 + 0.1 * r(), fork + 0.82 + 0.22 * r()), up(a2, 0.4 * r()), 0.042, 0.32 + 0.12 * r(), false);
  }
  for (const s of [0, 1]) {
    const a = ph + 0.5 + s * Math.PI;
    arm(V(0, fork, 0), [polar(a, 0.14, fork + 0.42)], polar(a + 0.7, 0.22, fork + 0.98 + 0.14 * s), up(a, 0.2), 0.05, 0.38, true);
  }

  // Shoots: cards standing on the fists.
  const base = lin(LEAF_BASE[MODEL.plane]), col = new THREE.Color(), nrm = new THREE.Vector3(), at = new THREE.Vector3();
  const half = close ? 0.35 : 0.37, per = close ? 3 : 2;
  for (const h of heads) {
    for (let k = 0; k < per; k++) {
      const j1 = r(), j2 = r(), j3 = r(), j4 = r(), j5 = r();
      const size = half * (0.88 + 0.24 * j3);
      at.copy(h.at).add(nrm.set((j1 - 0.5) * 0.16, size * 0.82, (j2 - 0.5) * 0.16));
      nrm.set(at.x * 0.8, 0.5 + 0.5 * (at.y - fork), at.z * 0.8).normalize().multiply(V(1, A, 1)).normalize();
      col.copy(base).multiplyScalar(0.8 + 0.1 * at.y + 0.14 * (j4 - 0.5));
      if (j5 < 0.35) col.multiply(new THREE.Color(1.08, 0.84, 0.62));
      b.addCard(at.setY(at.y / A).clone(), nrm, col, LEAF_CELL.plane, size, size, (j4 - 0.5) * 0.9);
    }
  }
  b.far = { cell: LEAF_CELL.crownPlane, y0: (fork - 0.05) / A, y1: 1, colour: base.clone().multiplyScalar(0.95) };
  return { b, trunk: { colour: lin(0x6f6455), radius: 0.085 } };
}

/**
 * Tasmanian blue gum: a tall pale bole with a flared base and peeling bark, forking into leaders that stay visible
 * between billowing masses of drooping blue-grey-green foliage over the upper two thirds.
 */
function eucalyptus(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.eucalyptus], seed);
  const r = b.r;
  const wood = lin(0xc4b8a0);
  const barkC = new THREE.Color();
  const bark = (p: THREE.Vector3) => barkC.copy(wood).multiplyScalar(0.72 + 0.28 * Math.min(1, p.y * 3));
  const ph = r() * 6.283;
  const trunkTop = V(0.03, 0.64, 0);
  // On a grove tree (crown radius 9 m) ~1.5 m across at chest height, 2 m at the ground, as in photos from inside the grove.
  b.add(flaredTrunk(trunkTop, 0.084, 0.04, 1.4, 0.016, sides(b, 8), b.close ? 12 : 6, ph), -1, bark, trunkNormal(trunkTop));
  const lobes: Lobe[] = [lobe(b, 0.03, 0.91, 0, 0.3, 1.1)];
  for (let i = 0; i < 3; i++) {
    const a = ph + (i / 3) * Math.PI * 2 + (r() - 0.5) * 0.6;
    const out = 0.36 + r() * 0.12;
    const l = V(trunkTop.x + Math.cos(a) * out, 0.77 + r() * 0.07, Math.sin(a) * out);
    const mid = V((trunkTop.x + l.x) / 2, (trunkTop.y + l.y) / 2 - 0.02, (trunkTop.z + l.z) / 2);
    b.add(limb(trunkTop, mid, 0.032, 0.024, sides(b, 5)), -1, bark);
    b.add(limb(mid, l, 0.024, 0.01, sides(b, 4)), -1, bark);
    lobes.push(lobe(b, l.x, l.y, l.z, 0.37 + r() * 0.05, 1.1));
  }
  // Lower limbs reaching out, each with its own mass.
  for (let i = 0; i < 4; i++) {
    const a = ph + 0.9 + (i / 4) * Math.PI * 2 + (r() - 0.5) * 0.5;
    const y = 0.4 + ((i * 0.618) % 1) * 0.22, out = 0.56 + r() * 0.08;
    const from = V(trunkTop.x * y, y - 0.08, 0), to = V(Math.cos(a) * out, y + 0.02, Math.sin(a) * out);
    b.add(limb(from, to, 0.024, 0.009, sides(b, 4)), -1, bark);
    lobes.push(lobe(b, to.x, to.y + 0.02, to.z, 0.36 + r() * 0.06, 1.15));
  }
  crown(b, lobes, {
    base: lin(LEAF_BASE[MODEL.eucalyptus]), cell: LEAF_CELL.gum, density: 24, size: 0.22, tall: 1.1, spin: 0.3, full: true,
    shell: 0.42, shellDark: 0.8, bend: 0.55, accent: 0.15, accentCol: new THREE.Color(1.12, 1.05, 0.8), farCell: LEAF_CELL.crownGum,
  });
  return { b, trunk: { colour: wood.clone().multiplyScalar(0.7), radius: 0.06 } };
}

/**
 * Coast redwood: a tall spire of drooping boughs, nearly as wide halfway up as at the bottom, on a straight furrowed trunk
 * that shows between them; the lowest boughs start well over one's head.
 */
function redwood(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.redwood], seed);
  const r = b.r;
  const wood = lin(0x6b4a3a);
  const top = V(0, 0.95, 0);
  b.add(flaredTrunk(top, 0.085, 0.02, 1.45, 0.025, sides(b, 7), 6, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  // Boughs leave the trunk level and hang at their ends.
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + r() * 0.5, y = 0.19 + 0.045 * i, d = 0.8 - 0.035 * i;
    if (b.close || i < 4) b.add(bough(b.aspect, V(0, y, 0), V(Math.cos(a) * d, y - 0.02 - 0.02 * r(), Math.sin(a) * d), 0.026, 0.008), 0, woodColour(wood, r));
  }
  const lobes: Lobe[] = [];
  const base = [0.185, 0.33, 0.475, 0.615, 0.745, 0.86], wide = [0.92, 0.9, 0.78, 0.61, 0.43, 0.25];
  base.forEach((y, i) => {
    const h = i < 5 ? 0.15 - 0.012 * i : 0.068;
    lobes.push({ c: V((r() - 0.5) * 0.08, y + h, (r() - 0.5) * 0.08), rx: wide[i], ry: h, rz: wide[i] * (0.92 + 0.12 * r()) });
  });
  crown(b, lobes, { base: lin(LEAF_BASE[MODEL.redwood]), cell: LEAF_CELL.needle, density: 25, size: 0.2, tall: 0.9, spin: 0.45, shell: 0.6, shellDark: 0.68, bend: 0.5, cone: true, open: 1, farCell: LEAF_CELL.crownSpire });
  return { b, trunk: { colour: wood, radius: 0.075 } };
}

/** Deodar or Atlas cedar: a broad pyramid of level, drooping-ended tiers with gaps between them. */
function cedar(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.cedar], seed);
  const r = b.r;
  const wood = lin(0x54473a);
  const top = V(0, 0.93, 0);
  b.add(flaredTrunk(top, 0.085, 0.025, 1.4, 0.03, sides(b, 7), 6, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  const lobes: Lobe[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = 0.2 + 0.69 * Math.pow(t, 0.94), rx = (1 - t) * 0.98 + t * 0.2;
    // Each tier leans out a little to its own side: level shelves, not a stack of cones. They overlap, so a slender tree
    // (the instance's tall y scale pulls them apart) has no bare stem between them.
    const a = i * 2.4 + r() * 0.8, o = 0.1 * (1 - t);
    lobes.push({ c: V(Math.cos(a) * o, y + 0.035, Math.sin(a) * o), rx, ry: 0.1 - 0.025 * t, rz: rx * (0.88 + 0.12 * r()) });
    if (i < n - 1) for (const s of [0, 2.2, 4.3]) b.add(bough(b.aspect, V(0, y - 0.04, 0), V(Math.cos(a + s) * rx * 0.75, y - 0.02, Math.sin(a + s) * rx * 0.75), 0.03, 0.01), 0, woodColour(wood, r));
  }
  crown(b, lobes, { base: lin(LEAF_BASE[MODEL.cedar]), cell: LEAF_CELL.needle, density: 30, size: 0.19, tall: 0.75, spin: 0.5, shell: 0.6, shellDark: 0.68, bend: 0.4, cone: true, farCell: LEAF_CELL.crownTier });
  return { b, trunk: { colour: wood, radius: 0.07 } };
}

/** Monterey pine (and Canary Island pine): irregular dark pads of needles on a leaning trunk. */
function pine(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.pine], seed);
  const r = b.r;
  const wood = lin(0x5a4130);
  const top = V(0.05, 0.78, 0);
  b.add(flaredTrunk(top, 0.075, 0.03, 1.45, 0.03, sides(b, 6), 5, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  const lobes: Lobe[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + r() * 0.6;
    const t = i / 7, y = 0.45 + 0.46 * t;
    const d = t > 0.95 ? 0 : 0.36 + r() * 0.26 * (1 - 0.4 * t), rh = 0.5 - 0.14 * t + r() * 0.08;
    lobes.push({ c: V(Math.cos(a) * d, y, Math.sin(a) * d), rx: rh, ry: (0.85 * rh) / b.aspect, rz: rh });
    if (d > 0) b.add(bough(b.aspect, V(top.x * y, y - 0.09, 0), V(Math.cos(a) * d * 0.8, y - 0.02, Math.sin(a) * d * 0.8), 0.036, 0.014), 0, woodColour(wood, r));
  }
  crown(b, lobes, { base: lin(LEAF_BASE[MODEL.pine]), cell: LEAF_CELL.needle, density: 28, size: 0.19, full: true, shell: 0.5, shellDark: 0.72, farCell: LEAF_CELL.crownRound });
  return { b, trunk: { colour: wood, radius: 0.065 } };
}

/** Italian stone pine: a tall bare stem forking into a flat-bottomed umbrella. */
function stonePine(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.stonePine], seed);
  const r = b.r;
  const wood = lin(0x6a4a35);
  const top = V(0.03, 0.52, 0.01);
  b.add(flaredTrunk(top, 0.06, 0.045, 1.4, 0.03, sides(b, 7), 5, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  const lobes: Lobe[] = [lobe(b, 0, 0.86, 0, 0.62, 0.5)];
  around(7, r, 0.35, (a) => {
    const d = 0.6 + r() * 0.06, y = 0.77 + r() * 0.05;
    b.add(limb(top, V(Math.cos(a) * d * 0.8, y - 0.05, Math.sin(a) * d * 0.8), 0.03, 0.012, sides(b, 4)), 0, woodColour(wood, r));
    lobes.push(lobe(b, Math.cos(a) * d, y, Math.sin(a) * d, 0.39 + r() * 0.04, 0.5));
  });
  crown(b, lobes, { base: lin(LEAF_BASE[MODEL.stonePine]), cell: LEAF_CELL.needle, density: 42, size: 0.15, shell: 0.8, shellDark: 0.5, bend: 0.6, farCell: LEAF_CELL.crownUmbrella });
  return { b, trunk: { colour: wood, radius: 0.055 } };
}

/** Both faces of a strip through pairs of points (a, b) (fronds and fans are seen from above and below). */
function ribbon(pos: number[], rows: [number[], number[]][]) {
  for (let i = 0; i + 1 < rows.length; i++) {
    const [qa, qb] = rows[i], [qc, qd] = rows[i + 1];
    pos.push(...qa, ...qc, ...qb, ...qb, ...qc, ...qd);
    pos.push(...qa, ...qb, ...qc, ...qb, ...qd, ...qc);
  }
}

/** Canary Island date palm: a stout trunk under a full head of arching feather fronds. */
function palm(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.palm], seed);
  const r = b.r;
  const leafC = lin(LEAF_BASE[MODEL.palm]), wood = lin(0x7f6e52);
  b.add(limb(V(0, 0, 0), V(0.02, 0.84, 0), 0.15, 0.12, sides(b, 7)), 0, woodColour(wood, r, 0.2));
  // the swollen crown of cut frond bases
  b.add(ellipsoid(V(0.02, 0.83, 0), 0.19, 0.06, 0.19, 1, 0.1, 1), 0, woodColour(lin(0x8a6a40), r, 0.2));
  const colOut = new THREE.Color();
  const col = (p: THREE.Vector3) => colOut.copy(leafC).multiplyScalar(0.55 + 0.5 * THREE.MathUtils.clamp((p.y - 0.66) / 0.3, 0, 1));
  const pos: number[] = [];
  const segs = b.close ? 7 : 4, blades = 36;
  for (let i = 0; i < blades; i++) {
    const a = i * 2.39996 + r() * 0.25;
    // From nearly upright at the heart to hanging below the crown.
    const t = (i + 0.5) / blades;
    const up = 0.23 - 0.26 * t, len = 0.95 + r() * 0.12, ca = Math.cos(a), sa = Math.sin(a), w = 0.15;
    const rows: [number[], number[]][] = [];
    for (let s = 0; s <= segs; s++) {
      const u = s / segs, out = len * (u - 0.18 * u * u * (1 - t) * 1.2), y = 0.86 + up * u * 1.5 - 0.2 * u * u;
      const ww = w * Math.sin(Math.PI * Math.min(0.96, u * 0.9 + 0.08));
      rows.push([[ca * out - sa * ww, y - 0.012 * (ww / w), sa * out + ca * ww], [ca * out + sa * ww, y - 0.012 * (ww / w), sa * out - ca * ww]]);
    }
    ribbon(pos, rows);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = new THREE.Vector3();
  b.add(fg, 1, col, (p) => n.set(p.x * 0.5, 1, p.z * 0.5).normalize());
  b.far = { cell: LEAF_CELL.crownPalm, y0: 0.66, y1: 1, colour: leafC.clone().multiplyScalar(0.9) };
  return { b, trunk: { colour: wood, radius: 0.13 } };
}

/** Washingtonia and other fan palms: a slim trunk, a skirt of dead leaves, a round head of stiff fans. */
function fanPalm(seed: number, lod: TreeLod): Made {
  const b = new Builder(lod, ASPECT[MODEL.fanPalm], seed);
  const r = b.r;
  const leafC = lin(LEAF_BASE[MODEL.fanPalm]), wood = lin(0x85745c), dead = lin(0x9a7d4c);
  b.add(limb(V(0, 0, 0), V(0.02, 0.8, 0), 0.15, 0.1, sides(b, 7)), 0, woodColour(wood, r, 0.15));
  b.add(limb(V(0.02, 0.66, 0), V(0.02, 0.8, 0), 0.2, 0.34, sides(b, 7)), 0, woodColour(dead, r, 0.25));
  const col = new THREE.Color();
  const fans: number[] = [];
  const n = 26;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = i * 2.39996;
    const el = 1.45 - 2.1 * t, ce = Math.cos(el), se = Math.sin(el);
    const dir = V(Math.cos(a) * ce, se, Math.sin(a) * ce), side = V(-Math.sin(a), 0, Math.cos(a)), upv = new THREE.Vector3().crossVectors(side, dir);
    const at = (d: number, s: number, u: number): number[] => [
      0.02 + dir.x * d + side.x * s + upv.x * u, 0.83 + (dir.y * d + side.y * s + upv.y * u) / b.aspect, dir.z * d + side.z * s + upv.z * u];
    const R = 0.4 + r() * 0.05, rows: [number[], number[]][] = [];
    // A pleated disc round the end of its stalk, its tips bent down.
    for (let k = 0; k <= (b.close ? 6 : 4); k++) {
      const f = (k / (b.close ? 6 : 4) - 0.5) * 4.2;
      rows.push([at(0.62, 0, 0), at(0.62 + Math.cos(f) * R, Math.sin(f) * R, -0.1 - 0.06 * Math.abs(Math.sin(f)))]);
    }
    ribbon(fans, rows);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(fans, 3));
  const nn = new THREE.Vector3();
  b.add(g, 1, (p) => col.copy(leafC).multiplyScalar(0.6 + 0.45 * THREE.MathUtils.clamp((p.y - 0.66) / 0.3, 0, 1)), (p) => nn.set(p.x * 0.6, (p.y - 0.75) * 3 + 0.3, p.z * 0.6).normalize());
  b.far = { cell: LEAF_CELL.crownFan, y0: 0.66, y1: 1, colour: leafC.clone().multiplyScalar(0.9) };
  return { b, trunk: { colour: wood, radius: 0.11 } };
}

const MAKERS: Record<number, (seed: number, lod: TreeLod) => Made> = {
  [MODEL.oak]: oak, [MODEL.redwood]: redwood, [MODEL.eucalyptus]: eucalyptus, [MODEL.palm]: palm, [MODEL.plane]: plane,
  [MODEL.pine]: pine, [MODEL.broadleaf]: broadleaf, [MODEL.cedar]: cedar, [MODEL.stonePine]: stonePine, [MODEL.fanPalm]: fanPalm,
};

const seedOf = (model: number) => 1000 + model * 7;

export function treeModels(model: number): TreeModels {
  const make = MAKERS[model] ?? oak;
  // Both levels share a seed: the same layout, with less detail further out.
  return { close: make(seedOf(model), 'close').b.build(), near: make(seedOf(model), 'near').b.build() };
}

// ---------------------------------------------------------------------------------------------------------
// Far level

export interface FarLook {
  /** Crown card in unit space: centre height, half width (crown radii), half height; its atlas cell. */
  cy: number; hx: number; hy: number; cell: number;
  /** Half width of the round card shown from straight above. */
  top: number;
  crown: THREE.Color; trunk: THREE.Color;
  /** Trunk half width in crown radii (it reaches up to the crown's middle). */
  trunkR: number;
}

/** How a model looks from 230 m and further: the crown card placed so that what is drawn on it fills the real crown. */
export function farLook(model: number): FarLook {
  const { b, trunk } = (MAKERS[model] ?? oak)(seedOf(model), 'near');
  const f = b.far!;
  const [x0, y0, x1, y1] = cellBox(f.cell), [u0, , u1] = cellBox(LEAF_CELL.crownRound);
  const hy = (f.y1 - f.y0) / (2 * (y1 - y0));
  return { cy: f.y0 + hy * (1 - 2 * y0), hx: 1 / (x1 - x0), hy, cell: f.cell, top: 1 / (u1 - u0), crown: f.colour, trunk: trunk.colour.clone().multiplyScalar(0.7), trunkR: trunk.radius };
}

/**
 * The far tree: a crown card (aLeaf 3) and a trunk card (aLeaf -3), both turned to the camera by the shader, which reads
 * the rest from the tree's model. aCard: corner (-1..1), uv within the cell. Four triangles for any species.
 */
export function farGeometry(): THREE.BufferGeometry {
  const leaf: number[] = [], card: number[] = [];
  for (const code of [3, -3]) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      leaf.push(code);
      card.push(x, y, x * 0.5 + 0.5, y * 0.5 + 0.5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(24).fill(1), 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 1));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

// ---------------------------------------------------------------------------------------------------------
// Colours

/**
 * Leaf colours per species (sRGB), a tree takes a mix of two neighbours. The game's day is in early December: oaks, bays,
 * redwoods and gums are evergreen; planes have gone yellow-olive to tan, ginkgos gold, maples and pistaches orange and red,
 * sweetgums wine red, other deciduous trees dull yellow and brown (dated campus photos of 3 and 19 November 2022 show the
 * planes yellow and the maples round Memorial Glade orange; by 17 January 2023 both were bare; a sweetgum street of Berkeley
 * was in colour on 1 December 2014, naturalhistorywanderings.com). Some of every kind are still green, and full gold is for
 * the ginkgos alone. Trees that would already be bare keep their last, dull leaves here: a bare crown would need its own
 * twig model on every level.
 */
const LEAVES: Record<number, number[]> = {
  [SPECIES.oak]: [0x37522b, 0x3d5a2c, 0x47612f, 0x41592f],
  [SPECIES.evergreen]: [0x3a5e33, 0x44682f, 0x4c6f35, 0x566f45],
  [SPECIES.redwood]: [0x38573a, 0x40603a, 0x4a673c],
  [SPECIES.eucalyptus]: [0x5c6f4c, 0x687c58, 0x738666, 0x7a8a66],
  [SPECIES.palm]: [0x46602e, 0x506a34],
  [SPECIES.fanPalm]: [0x4c6a38, 0x58743e],
  [SPECIES.pine]: [0x32502f, 0x3b5a31, 0x43602f],
  [SPECIES.stonePine]: [0x45652f, 0x4d6c35],
  [SPECIES.cedar]: [0x43634a, 0x4b6b55, 0x5b7a6e],
  [SPECIES.plane]: [0x8f8840, 0xa28b42, 0x9e7c3a, 0x8a6a3c],
  [SPECIES.broadleaf]: [0x536d30, 0x607336, 0x737739, 0x7c6e3c, 0x695e3a],
  [SPECIES.sweetgum]: [0x71403e, 0x874e39, 0x917640, 0x6b773a, 0x587035],
  [SPECIES.ginkgo]: [0xa08c3c, 0xb5983f, 0xbda04a],
  [SPECIES.maple]: [0x5f7238, 0x7d7c3e, 0x96743e, 0x935f3c, 0x7a4a37],
  [SPECIES.dawnRedwood]: [0x87583a, 0x9c6a40],
  [SPECIES.poplar]: [0x55642f, 0x686f35],
  [SPECIES.streetPlane]: [0x747c3b, 0x87803e, 0x8a743c, 0x78623c],
};

/** The colour each model's vertices are painted in (instanceTint divides it out again). */
const LEAF_BASE: Record<number, number> = {
  [MODEL.oak]: 0x3d5a2c, [MODEL.redwood]: 0x40603a, [MODEL.eucalyptus]: 0x687c58, [MODEL.palm]: 0x4c6630, [MODEL.plane]: 0xa38a3e,
  [MODEL.pine]: 0x35512f, [MODEL.broadleaf]: 0x6f7d34, [MODEL.cedar]: 0x4b6b55, [MODEL.stonePine]: 0x45652f, [MODEL.fanPalm]: 0x527038,
};

const tintA = new THREE.Color(), tintB = new THREE.Color();
/** Per-tree leaf colour as a factor on the model's own: h, h2 (0..1) pick brightness and place in the species' palette. */
export function instanceTint(species: number, model: number, h: number, h2: number, out: THREE.Color): THREE.Color {
  const p = LEAVES[species] ?? LEAVES[SPECIES.oak];
  const t = Math.min(h2, 0.9999) * (p.length - 1), i = Math.floor(t);
  out.setHex(p[i]).lerp(tintB.setHex(p[i + 1]), t - i).multiplyScalar(0.9 + 0.2 * h);
  tintA.setHex(LEAF_BASE[model]);
  return out.setRGB(out.r / tintA.r, out.g / tintA.g, out.b / tintA.b);
}
