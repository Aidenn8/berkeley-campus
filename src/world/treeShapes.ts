/**
 * Stylised tree models, one per species and level of detail, in unit space: base at y = 0, top at y = 1, crown
 * radius 1 in x/z. Instances scale them by (crown radius, height, crown radius).
 *
 * Foliage is built the way painterly games build it: a dark inner shell (a few soft ellipsoids, the shaded
 * inside of the crown) covered in camera-facing leaf cards, alpha-tested sprays of leaves cut from a small
 * generated atlas. Every card's normal is bent outward from the crown centre, so the whole crown shades as one
 * soft mass (lit top, darker underside) while the cards break its silhouette into leaves and let the sky
 * through. Close and near levels carry cards; the far level is only the shell, grown to the crown's outline.
 *
 * Shapes are laid out in metres-like proportions using each species' typical height/crown-radius ratio, so a
 * lump that should be round is round on a typical tree, not squashed by the instance's tall y scale.
 *
 * Attributes: position (a card's centre for cards), normal, color (linear RGB), aLeaf (2 leaf card, 1 foliage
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

export type TreeLod = 'close' | 'near' | 'far';

/** Leaf-card atlas cells (4 x 2): leaf sprays in the bottom row, whole-crown impostors in the top row. */
export const LEAF_CELL = { broad: 0, plane: 1, gum: 2, needle: 3, crownRound: 4, crownPlane: 5, crownGum: 6, crownSpire: 7 } as const;
/** Atlas size in texels and cell layout. */
export const ATLAS_W = 1024, ATLAS_H = 512, ATLAS_COLS = 4, ATLAS_ROWS = 2;
/** Atlas uv rectangle of a cell: [u0, v0, du, dv]. */
export function cellRect(cell: number): [number, number, number, number] {
  return [(cell % ATLAS_COLS) / ATLAS_COLS, Math.floor(cell / ATLAS_COLS) / ATLAS_ROWS, 1 / ATLAS_COLS, 1 / ATLAS_ROWS];
}
type Cell = (typeof LEAF_CELL)[keyof typeof LEAF_CELL];

/** Typical height / crown radius per species (median of the data), for round-in-metres shapes. */
export const ASPECT: Record<number, number> = {
  [SPECIES.oak]: 3.0, [SPECIES.redwood]: 6.5, [SPECIES.eucalyptus]: 6.0, [SPECIES.palm]: 7.2,
  [SPECIES.plane]: 2.6, [SPECIES.pine]: 3.2, [SPECIES.broadleaf]: 2.85,
};

// ---------------------------------------------------------------------------------------------------------
// Leaf atlas

/**
 * The leaf-card atlas: ATLAS_W x ATLAS_H RGBA in square cells: four leaf sprays (broad leaves, plane leaves,
 * hanging gum leaves, conifer needles) and four whole-crown impostors for the far level (round, plane, gum,
 * spire) whose brightness is lit from above; row 0 at the bottom (v = 0). R: leaf brightness (darker leaves behind, lighter in front, a darker
 * midrib), G: per-leaf random (for colour accents), B: 255, A: coverage. Pure, deterministic.
 */
export function leafAtlas(): Uint8Array {
  const size = ATLAS_W;
  const data = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  const cs = ATLAS_W / ATLAS_COLS;
  const r = rng(0x1eaf);
  // A leaf: base (x, y) in cell units 0..1, direction a, length L, half width W. Pointed at the tip.
  const leaf = (cell: number, x: number, y: number, a: number, L: number, W: number, bright: number, tag: number, rib = true) => {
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
        data[k + 2] = 255;
        data[k + 3] = Math.round(a2 * 255);
      }
    }
  };
  // Broad (live oak, generic broadleaf): a rounded spray of small ovate leaves pointing outward.
  for (let i = 0; i < 70; i++) {
    const t = i / 70;
    const d = Math.sqrt(r()) * 0.3;
    const ang = r() * Math.PI * 2;
    const x = 0.5 + Math.cos(ang) * d, y = 0.5 + Math.sin(ang) * d;
    const a = ang + (r() - 0.5) * 1.2;
    leaf(LEAF_CELL.broad, x, y, a, 0.11 + r() * 0.06, 0.04 + r() * 0.012, 0.55 + 0.45 * t + (r() - 0.5) * 0.12, r());
  }
  // Plane: big three-lobed leaves on a looser spray.
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const d = Math.sqrt(r()) * 0.24;
    const ang = r() * Math.PI * 2;
    const x = 0.5 + Math.cos(ang) * d, y = 0.5 + Math.sin(ang) * d;
    const a = ang + (r() - 0.5) * 1.0;
    const L = 0.13 + r() * 0.05, br = 0.55 + 0.45 * t + (r() - 0.5) * 0.1, tag = r();
    for (const da of [-0.75, 0, 0.75]) leaf(LEAF_CELL.plane, x, y, a + da, L * (da ? 0.78 : 1), 0.055, br * (da ? 0.95 : 1), tag, !da);
  }
  // Blue gum: thin stems hanging from the top, long narrow sickle leaves drooping off them.
  for (let s = 0; s < 7; s++) {
    let x = 0.22 + s * 0.093 + (r() - 0.5) * 0.05, y = 0.9 - r() * 0.08;
    let a = -Math.PI / 2 + (r() - 0.5) * 0.5;
    const n = 6 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const step = 0.08 + r() * 0.03;
      leaf(LEAF_CELL.gum, x, y, a, step * 1.1, 0.006, 0.4, 0, false);
      const side = k % 2 ? 1 : -1;
      const la = -Math.PI / 2 + side * (0.35 + r() * 0.35);
      leaf(LEAF_CELL.gum, x, y, la, 0.15 + r() * 0.07, 0.022 + r() * 0.008, 0.6 + 0.4 * r(), r(), false);
      x += Math.cos(a) * step; y += Math.sin(a) * step;
      a += (r() - 0.5) * 0.25;
      if (y < 0.1) break;
    }
  }
  // Needles (redwood, pine): a few flat sprays, a twig with short needles each side.
  for (let s = 0; s < 9; s++) {
    const ang = (s / 9) * Math.PI * 2 + r() * 0.5;
    const x = 0.5 + Math.cos(ang) * 0.05, y = 0.5 + Math.sin(ang) * 0.05;
    const L = 0.3 + r() * 0.1, br = 0.5 + 0.5 * r(), tag = r();
    leaf(LEAF_CELL.needle, x, y, ang, L, 0.008, br * 0.7, tag, false);
    for (let k = 1; k < 12; k++) {
      const u = k / 12;
      const bx = x + Math.cos(ang) * L * u, by = y + Math.sin(ang) * L * u;
      for (const sd of [-1, 1]) leaf(LEAF_CELL.needle, bx, by, ang + sd * 0.9, 0.07 * (1 - u * 0.5), 0.011, br * (0.85 + 0.3 * r()), tag, false);
    }
  }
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
  const crownCell = (cell: number, inside: (x: number, y: number) => boolean, puffs: number, rad: number, n: number, leafL: number, leafW: number, yLo: number, yHi: number) => {
    const pts: [number, number][] = [];
    for (let k = 0; k < puffs * 40 && pts.length < puffs; k++) {
      const x = 0.06 + r() * 0.88, y = yLo + r() * (yHi - yLo);
      if (inside(x, y)) pts.push([x, y]);
    }
    // Back to front: low puffs first (darker), top puffs last (lighter).
    pts.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) puff(cell, x, y, rad, n, 0.55 + 0.5 * (y - yLo) / (yHi - yLo), leafL, leafW);
  };
  const ell = (cx: number, cy: number, rx: number, ry: number) => (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
  crownCell(LEAF_CELL.crownRound, ell(0.5, 0.52, 0.36, 0.32), 44, 0.1, 16, 0.06, 0.025, 0.18, 0.86);
  crownCell(LEAF_CELL.crownPlane, (x, y) => ell(0.5, 0.52, 0.36, 0.3)(x, y) && !(ell(0.5, 0.36, 0.08, 0.1)(x, y)), 30, 0.11, 14, 0.07, 0.03, 0.2, 0.84);
  crownCell(LEAF_CELL.crownGum, (x, y) => ell(0.3, 0.62, 0.16, 0.22)(x, y) || ell(0.68, 0.6, 0.18, 0.24)(x, y) || ell(0.5, 0.8, 0.16, 0.12)(x, y), 26, 0.09, 16, 0.07, 0.016, 0.36, 0.92);
  crownCell(LEAF_CELL.crownSpire, (x, y) => y > 0.08 && y < 0.95 && Math.abs(x - 0.5) < 0.36 * (0.95 - y) / 0.87, 60, 0.06, 14, 0.04, 0.008, 0.08, 0.95);
  return data;
}


let leafTex: THREE.DataTexture | null = null;
/** The leaf-card atlas as a mipmapped texture, shared by trees, shrubs and their shadow materials. */
export function leafTexture(): THREE.DataTexture {
  if (leafTex) return leafTex;
  const t = new THREE.DataTexture(leafAtlas(), ATLAS_W, ATLAS_H, THREE.RGBAFormat);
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
  constructor(readonly lod: TreeLod, readonly aspect: number, seed: number) { this.r = rng(seed); this.rd = rng(seed ^ 0x9e3779b9); }
  get close() { return this.lod === 'close'; }
  get far() { return this.lod === 'far'; }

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
   * cell `cell`, shading normal `n`, colour `col`. leafCode 3: a whole-crown impostor (`sy` in unit-space height,
   * which the shader scales by the tree's height when seen from the side).
   */
  addCard(c: THREE.Vector3, n: THREE.Vector3, col: THREE.Color, cell: Cell, s: number, sy: number, rot: number, leafCode = 2) {
    const [u0, v0, du, dv] = cellRect(cell);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const corner = (x: number, y: number) => {
      const ox = x * s, oy = y * sy;
      this.vert(c, n, col, leafCode, ox * cr - oy * sr, ox * sr + oy * cr, u0 + (x * 0.5 + 0.5) * du, v0 + (y * 0.5 + 0.5) * dv);
    };
    // Counter-clockwise as seen from the camera (front faces).
    corner(-1, -1); corner(1, -1); corner(1, 1);
    corner(-1, -1); corner(1, 1); corner(-1, 1);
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
function ellipsoid(c: THREE.Vector3, rx: number, ry: number, rz: number, detail: number, bump: number, ph: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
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

/** Trunk sides by level: rounder close up, cheap far away. */
const sides = (b: Builder, near: number) => (b.close ? Math.round(near * 1.5) : b.far ? 3 : near);

/**
 * A trunk with a flared, buttressed base: radius r0 at the top of the flare, `flare` times wider at the ground
 * (over the lowest `flareH` of the tree), tapering to r1 at `top`.
 */
export function flaredTrunk(top: THREE.Vector3, r0: number, r1: number, flare: number, flareH: number, sidesN: number, rings: number, ph: number): THREE.BufferGeometry {
  // One ring (the far level, 230 m and more away): a plain taper. The root flare there is a fraction of a pixel,
  // and without the extra ring a far tree is about half as many vertices (14k of them in a view over campus).
  if (rings <= 1) { rings = 1; flare = 1; }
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

/** Smooth normals of a limb from a to b: away from its axis (no facets on a few sides). */
const limbNormal = (a: THREE.Vector3, b: THREE.Vector3) => {
  const ab = b.clone().sub(a), n = new THREE.Vector3();
  const l2 = Math.max(ab.lengthSq(), 1e-9);
  return (p: THREE.Vector3) => {
    const t = Math.max(0, Math.min(1, n.copy(p).sub(a).dot(ab) / l2));
    n.copy(p).sub(a).addScaledVector(ab, -t);
    return n.lengthSq() > 1e-12 ? n.normalize() : n.set(0, 1, 0);
  };
};

/** Smooth normals of a lump centred on c with radii (rx, ry, rz). */
const lumpNormal = (c: THREE.Vector3, rx: number, ry: number, rz: number) => {
  const n = new THREE.Vector3();
  return (p: THREE.Vector3) => n.set((p.x - c.x) / (rx * rx), (p.y - c.y) / (ry * ry), (p.z - c.z) / (rz * rz)).normalize();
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
  /** Lobes are cones (centre, base radius rx/rz, half height ry) instead of ellipsoids. */
  cone?: boolean;
  /** Far level: the impostor cell. */
  farCell?: Cell;
  /** Far level: groups of lobes, each drawn as one impostor (default: the whole crown as one). */
  farLobes?: (lobes: Lobe[]) => Lobe[][];
}

/** A cone shell for a conifer lobe: base radius rx at c.y - ry, tip at c.y + ry, with a drooping ragged rim. */
function coneShell(l: Lobe, segs: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(l.rx, l.ry * 2, segs, 3, false);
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
  if (b.far) {
    // Far: one camera-facing impostor card per crown (or a few, for open crowns), the crown's outline drawn as
    // leaves in the atlas. Two triangles a crown.
    const groups = style.farLobes ? style.farLobes(lobes) : [lobes];
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color().copy(style.base).multiplyScalar(0.95);
    for (const gl of groups) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const l of gl) {
        x0 = Math.min(x0, l.c.x - l.rx); x1 = Math.max(x1, l.c.x + l.rx);
        y0 = Math.min(y0, l.c.y - l.ry); y1 = Math.max(y1, l.c.y + l.ry);
        z0 = Math.min(z0, l.c.z - l.rz); z1 = Math.max(z1, l.c.z + l.rz);
      }
      // The drawn crown fills ~72% of its cell across and ~66% up.
      const hx = Math.max(x1 - x0, z1 - z0) / 2 / 0.72, hy = (y1 - y0) / 2 / 0.66;
      const c = V((x0 + x1) / 2, (y0 + y1) / 2 + hy * 0.04, (z0 + z1) / 2);
      b.addCard(c, up, col, style.farCell ?? LEAF_CELL.crownRound, hx, hy, 0, 3);
    }
    return;
  }
  lobes.forEach((l, i) => {
    const k = style.shell;
    if (k <= 0) return;
    const g = style.cone ? coneShell({ ...l, rx: l.rx * k, rz: l.rz * k }, b.close ? 14 : 9) : ellipsoid(l.c, l.rx * k, l.ry * k, l.rz * k, 1, 0.12, phs[i]);
    const n = new THREE.Vector3();
    b.add(g, 1, (p) => shellC.copy(style.base).multiplyScalar(ao(p) * style.shellDark), (p) => bentNormal(p, l, n));
  });

  // Cards over each lobe's surface, more on top and outside, fewer underneath.
  const n = new THREE.Vector3(), d = new THREE.Vector3(), p = new THREE.Vector3(), out = new THREE.Vector3();
  const cardC = new THREE.Color();
  const keep = b.close ? 1 : 0.55;
  const sizeK = b.close ? 1 : 1.18;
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
      if (!style.cone && d.y < -0.35 && rr < 0.55) continue;
      if (!style.cone && inward > 0.5 && rr < 0.5) continue;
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
      k *= 1;
      cardC.multiplyScalar(k);
      const spin = style.spin ?? Math.PI;
      const sz = style.size * sizeK * (0.85 + cv * 0.3);
      b.addCard(p, n, cardC, style.cell, sz, sz * (style.tall ?? 1), (rot * 2 - 1) * spin);
    }
  }
}

/** Lobe with a round-in-metres shape: horizontal radius rh (crown radii), vertical rh * squash. */
function lobe(b: Builder, x: number, y: number, z: number, rh: number, squash = 1): Lobe {
  return { c: V(x, y, z), rx: rh, ry: (rh * squash) / b.aspect, rz: rh };
}

// ---------------------------------------------------------------------------------------------------------
// Species

export interface TreeModels { close: THREE.BufferGeometry; near: THREE.BufferGeometry; far: THREE.BufferGeometry }

/** Coast live oak: a dense, dark, rounded dome on a short trunk with crooked limbs. */
function oak(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.oak], seed);
  const r = b.r;
  const wood = lin(0x3f342a);
  const top = V(0.02, 0.3, 0);
  b.add(flaredTrunk(top, 0.085, 0.06, 1.6, 0.03, sides(b, 7), b.far ? 1 : 5, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  if (!b.far) {
    for (const [x, y, z] of [[0.45, 0.52, 0.12], [-0.4, 0.5, -0.25], [-0.05, 0.56, 0.42], [0.12, 0.6, -0.4]]) {
      const mid = V(x * 0.45, 0.36 + (y - 0.3) * 0.3, z * 0.45);
      b.add(limb(top, mid, 0.055, 0.04, sides(b, 5)), 0, woodColour(wood, r));
      b.add(limb(mid, V(x, y, z), 0.04, 0.018, sides(b, 4)), 0, woodColour(wood, r));
    }
  }
  const lobes: Lobe[] = [lobe(b, 0, 0.66, 0, 0.62, 0.95), lobe(b, 0.05, 0.86, -0.04, 0.42, 0.9)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    const dd = 0.52 + r() * 0.1;
    lobes.push(lobe(b, Math.cos(a) * dd, 0.56 + r() * 0.12, Math.sin(a) * dd, 0.38 + r() * 0.07, 0.85));
  }
  crown(b, lobes, { base: lin(0x3d5a2c), cell: LEAF_CELL.broad, density: 42, size: 0.17, shell: 0.72, shellDark: 0.5, bend: 0.75, farCell: LEAF_CELL.crownRound });
  return b.build();
}

/** Generic broadleaf street tree: mid green, rounded, looser than the oak. */
function broadleaf(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.broadleaf], seed);
  const r = b.r;
  const wood = lin(0x4f4233);
  const top = V(0, 0.42, 0);
  b.add(flaredTrunk(top, 0.07, 0.045, 1.5, 0.03, sides(b, 6), b.far ? 1 : 5, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  if (!b.far) {
    for (const [x, y, z] of [[0.35, 0.62, 0.1], [-0.3, 0.6, -0.22], [-0.05, 0.7, 0.32]]) {
      b.add(limb(V(0, 0.38, 0), V(x, y, z), 0.04, 0.015, sides(b, 4)), 0, woodColour(wood, r));
    }
  }
  const lobes: Lobe[] = [lobe(b, 0, 0.68, 0, 0.58, 0.95), lobe(b, 0.15, 0.86, 0.05, 0.4)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r() * 0.8;
    const dd = 0.45 + r() * 0.12;
    lobes.push(lobe(b, Math.cos(a) * dd, 0.62 + r() * 0.14, Math.sin(a) * dd, 0.36 + r() * 0.08));
  }
  crown(b, lobes, { base: lin(0x4c7231), cell: LEAF_CELL.broad, density: 36, size: 0.19, shell: 0.7, shellDark: 0.52, farCell: LEAF_CELL.crownRound });
  return b.build();
}

/**
 * London plane, pollarded (as on Sproul): a mottled grey trunk, a few thick limbs rising to knobby knuckles, and
 * airy light-green clumps of big leaves on the shoots above them, with sky between the clumps. A few late-autumn
 * leaves as accents only.
 */
function plane(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.plane], seed);
  const r = b.r;
  const bark = lin(0x9c9a88);
  const top = V(0, 0.4, 0);
  // Close up the trunk and limbs get many more sides with smooth normals (they read as round, not as
  // grey prisms); the near and far levels keep their counts.
  const tSides = b.close ? 16 : sides(b, 7), lSides = b.close ? 12 : sides(b, 5);
  b.add(flaredTrunk(top, 0.075, 0.06, 1.45, 0.03, tSides, b.far ? 1 : b.close ? 10 : 6, r() * 6), -2, woodColour(bark, r, 0.05), trunkNormal(top));
  const knuckles: THREE.Vector3[] = [];
  const nk = 5;
  const ph = r() * 6.283;
  for (let i = 0; i < nk; i++) {
    const a = ph + (i / nk) * Math.PI * 2 + (r() - 0.5) * 0.6;
    const d = 0.42 + r() * 0.16;
    knuckles.push(V(Math.cos(a) * d, 0.6 + r() * 0.08, Math.sin(a) * d));
  }
  const lobes: Lobe[] = [];
  for (const k of knuckles) {
    if (!b.far) {
      const mid = V(k.x * 0.45, 0.47 + (k.y - 0.4) * 0.35, k.z * 0.45);
      const base = V(0, 0.37, 0);
      b.add(limb(base, mid, 0.05, 0.038, lSides), -2, woodColour(bark, r, 0.05), limbNormal(base, mid));
      b.add(limb(mid, k, 0.038, 0.03, lSides), -2, woodColour(bark, r, 0.05), limbNormal(mid, k));
      // The knuckle (pollard head): a knobbly fist, wider than the limb, of a few fused lumps where the
      // shoots are cut back each winter, then a couple of shoots up into the foliage.
      const rd = b.rd;
      const kr = 0.055, ky = kr / b.aspect * 1.4;
      b.add(ellipsoid(k, kr, ky, kr, b.close ? 2 : 0, b.close ? 0.22 : 0.15, rd() * 6), -2, woodColour(bark, r, 0.05), lumpNormal(k, kr, ky, kr));
      if (!b.far) {
        for (let j = 0; j < (b.close ? 4 : 2); j++) {
          const a = rd() * Math.PI * 2;
          const c = V(k.x + Math.cos(a) * kr * 0.75, k.y + (0.2 + rd() * 0.6) * ky, k.z + Math.sin(a) * kr * 0.75);
          const lr = kr * (0.4 + rd() * 0.25), ly = lr / b.aspect * 1.4;
          b.add(ellipsoid(c, lr, ly, lr, b.close ? 1 : 0, 0.15, rd() * 6), -2, woodColour(bark, r, 0.05), lumpNormal(c, lr, ly, lr));
        }
      }
      for (let s = 0; s < 2; s++) {
        const tip = V(k.x * (1.15 + rd() * 0.15) + (rd() - 0.5) * 0.12, k.y + 0.1 + rd() * 0.05, k.z * (1.15 + rd() * 0.15) + (rd() - 0.5) * 0.12);
        b.add(limb(k, tip, 0.016, 0.006, b.close ? 5 : 3), -2, woodColour(bark, r, 0.05), limbNormal(k, tip));
      }
    }
    lobes.push(lobe(b, k.x * 1.12, k.y + 0.11, k.z * 1.12, 0.34 + r() * 0.06, 1.0));
  }
  lobes.push(lobe(b, 0, 0.84, 0, 0.36, 0.9));
  crown(b, lobes, {
    base: lin(0x6f8a48), cell: LEAF_CELL.plane, density: 40, size: 0.2, shell: 0, shellDark: 0.55, bend: 0.6, farCell: LEAF_CELL.crownPlane,
    accent: 0.12, accentCol: new THREE.Color(1.5, 1.08, 0.42),
  });
  return b.build();
}

/**
 * Tasmanian blue gum: a tall straight bole with a flared base and peeling bark, forking into leaders and
 * branches that stay visible; an open crown of drooping blue-grey-green sprays over the upper ~40%.
 */
function eucalyptus(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.eucalyptus], seed);
  const r = b.r;
  const wood = lin(0xc4b8a0);
  const barkC = new THREE.Color();
  const bark = (p: THREE.Vector3) => barkC.copy(wood).multiplyScalar(0.72 + 0.28 * Math.min(1, p.y * 3));
  const ph = r() * 6.283;
  const trunkTop = V(0.03, 0.64, 0);
  // ~1.8 m across at the ground on a grove tree (crown radius ~7 m), ~0.9 m at chest height.
  b.add(flaredTrunk(trunkTop, 0.072, 0.034, 1.75, 0.022, sides(b, 8), b.close ? 12 : b.far ? 1 : 6, ph), -1, bark, trunkNormal(trunkTop));
  const leaders: THREE.Vector3[] = [];
  for (let i = 0; i < 3; i++) {
    const a = ph + (i / 3) * Math.PI * 2 + (r() - 0.5) * 0.8;
    const out = 0.2 + r() * 0.14;
    leaders.push(V(trunkTop.x + Math.cos(a) * out, 0.88 + r() * 0.08, Math.sin(a) * out));
  }
  const lobes: Lobe[] = [];
  for (const l of leaders) {
    const mid = V((trunkTop.x + l.x) / 2, (trunkTop.y + l.y) / 2 - 0.02, (trunkTop.z + l.z) / 2);
    if (!b.far) {
      b.add(limb(trunkTop, mid, 0.032, 0.024, sides(b, 5)), -1, bark);
      b.add(limb(mid, l, 0.024, 0.01, sides(b, 4)), -1, bark);
      // A side branch off each leader, reaching out to its own spray.
      const sa = Math.atan2(l.z, l.x) + (r() - 0.5) * 1.6;
      const sTip = V(mid.x + Math.cos(sa) * 0.32, mid.y + 0.05, mid.z + Math.sin(sa) * 0.32);
      b.add(limb(mid, sTip, 0.016, 0.006, 3), -1, bark);
      lobes.push(lobe(b, sTip.x, sTip.y - 0.01, sTip.z, 0.2 + r() * 0.05, 1.3));
    } else {
      r(); r();
      lobes.push(lobe(b, mid.x * 1.6, mid.y + 0.04, mid.z * 1.6, 0.22, 1.3));
    }
    lobes.push(lobe(b, l.x, l.y, l.z, 0.27 + r() * 0.06, 1.35));
    lobes.push(lobe(b, l.x * 1.25, l.y - 0.07, l.z * 1.25, 0.19 + r() * 0.04, 1.4));
  }
  if (b.far) b.add(limb(trunkTop, V(0.03, 0.9, 0), 0.034, 0.015, 4), -1, bark);
  lobes.push(lobe(b, 0.02, 0.97, 0, 0.2, 1.2));
  crown(b, lobes, {
    base: lin(0x6c8a78), cell: LEAF_CELL.gum, density: 40, size: 0.16, tall: 1.35, spin: 0.25,
    shell: 0, shellDark: 0.5, bend: 0.55, accent: 0.15, accentCol: new THREE.Color(1.12, 1.05, 0.8),
    // Far: a mass per leader and the top (the crown stays open).
    farCell: LEAF_CELL.crownGum, farLobes: (l) => [l],
  });
  return b.build();
}

/** Coast redwood: a dark, narrow spire of drooping tiers on a red-brown flared trunk. */
function redwood(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.redwood], seed);
  const r = b.r;
  const wood = lin(0x6a3a26);
  const top = V(0, 0.95, 0);
  b.add(flaredTrunk(top, 0.13, 0.03, 1.5, 0.03, sides(b, 7), b.far ? 1 : 6, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  const base = lin(0x30503a);
  // Three overlapping cones: a narrow spire with a slightly ragged outline.
  const lobes: Lobe[] = [
    { c: V(0, 0.46, 0), rx: 0.82, ry: 0.28, rz: 0.82 },
    { c: V((r() - 0.5) * 0.05, 0.68, (r() - 0.5) * 0.05), rx: 0.6, ry: 0.24, rz: 0.6 },
    { c: V((r() - 0.5) * 0.04, 0.87, (r() - 0.5) * 0.04), rx: 0.36, ry: 0.14, rz: 0.36 },
  ];
  crown(b, lobes, { base, cell: LEAF_CELL.needle, density: 40, size: 0.15, shell: 0.82, shellDark: 0.6, bend: 0.5, cone: true, farCell: LEAF_CELL.crownSpire });
  return b.build();
}

/** Monterey pine: irregular dark pads of needles on a leaning trunk. */
function pine(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.pine], seed);
  const r = b.r;
  const wood = lin(0x5a4130);
  const top = V(0.05, 0.72, 0);
  b.add(flaredTrunk(top, 0.08, 0.035, 1.45, 0.03, sides(b, 6), b.far ? 1 : 5, r() * 6), 0, woodColour(wood, r), trunkNormal(top));
  const lobes: Lobe[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.8;
    const d = i === 0 ? 0 : 0.35 + r() * 0.3;
    const y = 0.55 + r() * 0.38;
    const rh = 0.4 + r() * 0.12;
    lobes.push({ c: V(Math.cos(a) * d, y, Math.sin(a) * d), rx: rh, ry: (0.36 * rh) / b.aspect * 2.2, rz: rh });
    if (!b.far && i > 0) b.add(limb(V(top.x * 0.8, y - 0.1, 0), V(Math.cos(a) * d * 0.8, y - 0.02, Math.sin(a) * d * 0.8), 0.025, 0.012, 4), 0, woodColour(wood, r));
  }
  crown(b, lobes, { base: lin(0x35512f), cell: LEAF_CELL.needle, density: 30, size: 0.17, shell: 0.72, shellDark: 0.52, farCell: LEAF_CELL.crownRound });
  return b.build();
}

function palm(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const b = new Builder(lod, ASPECT[SPECIES.palm], seed);
  const r = b.r;
  const leafC = lin(0x5d7a32), wood = lin(0x7f6e52);
  b.add(limb(V(0, 0, 0), V(0.02, 0.86, 0), 0.16, 0.12, sides(b, 7)), 0, woodColour(wood, r, 0.2));
  const colOut = new THREE.Color();
  const col = (p: THREE.Vector3) => colOut.copy(leafC).multiplyScalar(0.6 + 0.5 * THREE.MathUtils.clamp((p.y - 0.72) / 0.23, 0, 1));
  if (b.far) {
    b.add(ellipsoid(V(0, 0.84, 0), 0.75, 0.1, 0.75, 0, 0.1, 1), 1, col, (p, n) => n.set(p.x, 0.6, p.z).normalize());
    return b.build();
  }
  b.add(ellipsoid(V(0, 0.87, 0), 0.18, 0.04, 0.18, 0, 0.1, 1), 1, col);
  const blades = 14;
  const pos: number[] = [];
  const segs = b.close ? 7 : 4;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + r() * 0.3;
    const up = 0.05 + r() * 0.06;
    const len = 0.85 + r() * 0.2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const w = 0.13;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const y0 = 0.87 + up * t0 * 2 - 0.16 * t0 * t0 * 2, y1 = 0.87 + up * t1 * 2 - 0.16 * t1 * t1 * 2;
      const w0 = w * Math.sin(Math.PI * Math.min(0.95, t0 + 0.08)), w1 = w * Math.sin(Math.PI * Math.min(0.95, t1 + 0.08));
      const p0 = [ca * len * t0, y0, sa * len * t0], p1 = [ca * len * t1, y1, sa * len * t1];
      const qa = [p0[0] - sa * w0, p0[1], p0[2] + ca * w0], qb = [p0[0] + sa * w0, p0[1], p0[2] - ca * w0];
      const qc = [p1[0] - sa * w1, p1[1], p1[2] + ca * w1], qd = [p1[0] + sa * w1, p1[1], p1[2] - ca * w1];
      // Both faces (fronds are seen from above and below).
      pos.push(...qa, ...qc, ...qb, ...qb, ...qc, ...qd);
      pos.push(...qa, ...qb, ...qc, ...qb, ...qd, ...qc);
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  b.add(fg, 1, col, (p, n) => n.set(p.x * 0.5, 1, p.z * 0.5).normalize());
  return b.build();
}

const MAKERS: Record<number, (seed: number, lod: TreeLod) => THREE.BufferGeometry> = {
  [SPECIES.oak]: oak,
  [SPECIES.redwood]: redwood,
  [SPECIES.eucalyptus]: eucalyptus,
  [SPECIES.palm]: palm,
  [SPECIES.plane]: plane,
  [SPECIES.pine]: pine,
  [SPECIES.broadleaf]: broadleaf,
};

export const SPECIES_IDS = Object.keys(MAKERS).map(Number);

export function treeModels(species: number): TreeModels {
  const make = MAKERS[species] ?? oak;
  // All levels share a seed: the same layout, with less detail further out.
  const s = 1000 + species * 7;
  return { close: make(s, 'close'), near: make(s, 'near'), far: make(s, 'far') };
}

/**
 * Per-instance colour variation by species (multiplies the vertex colour): small brightness/hue shifts, plus
 * a little autumn colour on some deciduous street trees.
 */
export function instanceTint(species: number, h: number, h2: number, out: THREE.Color): THREE.Color {
  const k = 0.9 + 0.2 * h;
  out.setRGB(k, k, k);
  if (species === SPECIES.plane) {
    // Fresh to slightly yellower green, never mustard.
    out.r *= 0.96 + 0.1 * h2; out.b *= 0.92 + 0.08 * h2;
  } else if (species === SPECIES.broadleaf) {
    if (h2 > 0.9) out.setRGB(1.3 * k, 1.0 * k, 0.6 * k); // turning gold
    else if (h2 > 0.85) out.setRGB(1.35 * k, 0.8 * k, 0.55 * k); // turning red
    else out.g *= 0.96 + 0.08 * h2;
  } else if (species === SPECIES.eucalyptus) {
    out.b *= 1.0 + 0.1 * h2;
  } else {
    out.g *= 0.96 + 0.08 * h2;
  }
  return out;
}
