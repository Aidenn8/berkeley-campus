/**
 * Stylised tree models, one per species and level of detail, in unit space: base at y = 0, top at y = 1, crown
 * radius 1 in x/z. Instances scale them by (crown radius, height, crown radius). Crowns are clusters of
 * jittered icosahedra with soft, rounded normals (from the crown centre) and baked ambient occlusion in the
 * vertex colour, so they shade like painted foliage rather than facets.
 *
 * Levels: `close` (the few trees next to the camera: finer lumps with smooth bumps and small satellite clusters
 * that break the silhouette, rounder trunks), `near` and `far` (cheap). Every level of a species uses the same
 * layout, so switching level changes detail, not shape.
 *
 * Attributes: position, normal, color (linear RGB), aLeaf (1 foliage, 0 wood, -1 peeling eucalyptus bark).
 */
import * as THREE from 'three';
import { SPECIES } from '../data/types';

type RNG = () => number;
function rng(seed: number): RNG {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seed from a lump's centre, so its own jitter never shifts the layout RNG. */
function seedOf(x: number, y: number, z: number): number {
  return (Math.round(x * 997) * 73856093) ^ (Math.round(y * 991) * 19349663) ^ (Math.round(z * 983) * 83492791);
}

const lin = (hex: number) => new THREE.Color().setHex(hex);

export type TreeLod = 'close' | 'near' | 'far';

type Colour = (p: THREE.Vector3, n: THREE.Vector3, ud: LumpInfo) => THREE.Color;
type Normal = (p: THREE.Vector3, n: THREE.Vector3, ud: LumpInfo) => THREE.Vector3;

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  leaf: number[] = [];
  constructor(readonly lod: TreeLod) {}
  get close() { return this.lod === 'close'; }
  get far() { return this.lod === 'far'; }

  /** Adds a non-indexed geometry; colour(p, n) gives the vertex colour. */
  add(geo: THREE.BufferGeometry, leaf: number, colour: Colour, normal?: Normal) {
    const ud = geo.userData as LumpInfo;
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i);
      const nn = normal ? normal(p, n, ud) : n;
      const c = colour(p, nn, ud);
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(nn.x, nn.y, nn.z);
      this.col.push(c.r, c.g, c.b);
      this.leaf.push(leaf);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  /**
   * A foliage lump. Close up: one icosahedron level finer, smooth bumps instead of random corner jitter, and
   * `sat` small clusters on its upper/outer surface (cauliflower silhouette). The layout RNG is used exactly
   * once per call at every level.
   */
  crown(r: RNG, c: [number, number, number], rad: [number, number, number], detail: number, jit: number,
    colour: Colour, normal?: Normal, opts: { droop?: number; sat?: number; centre?: THREE.Vector3 } = {}) {
    const k = 0.9 + r() * 0.2;
    const [cx, cy, cz] = c, [rx, ry, rz] = rad;
    if (!this.close) {
      this.add(lump(cx, cy, cz, rx, ry, rz, detail, jit, k, opts.droop ?? 0), 1, colour, normal);
      return;
    }
    this.add(lump(cx, cy, cz, rx, ry, rz, Math.min(2, detail + 1), jit, k, opts.droop ?? 0, true), 1, colour, normal);
    const sat = opts.sat ?? 2;
    const lr = rng(seedOf(cx, cy, cz) ^ 0x5bd1e995);
    const o = opts.centre ?? new THREE.Vector3(0, cy - ry, 0);
    for (let i = 0; i < sat; i++) {
      // Outward from the crown centre, tilted up, with a random spread.
      const d = new THREE.Vector3(cx - o.x, (cy - o.y) * 0.6 + 0.4 * ry, cz - o.z);
      if (d.lengthSq() < 1e-6) d.set(1, 0.5, 0);
      d.normalize();
      d.x += (lr() - 0.5) * 1.6; d.y += lr() * 0.7; d.z += (lr() - 0.5) * 1.6;
      d.normalize();
      const s = 0.36 + lr() * 0.12;
      this.add(lump(cx + d.x * rx * 0.78, cy + d.y * ry * 0.72, cz + d.z * rz * 0.78, rx * s, ry * s * 1.1, rz * s, 1, jit, k * (0.96 + lr() * 0.1), opts.droop ?? 0, true), 1, colour, normal);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Centre, radii and brightness of a crown lump (geometry userData), for soft normals and colour. */
interface LumpInfo { cx?: number; cy?: number; cz?: number; rx?: number; ry?: number; rz?: number; k?: number }

/** Smooth bumps on the unit sphere (a few sines), -1..1-ish. Stable per lump through `ph`. */
function bumps(x: number, y: number, z: number, ph: number): number {
  return 0.55 * Math.sin(3.1 * x + ph) * Math.sin(2.7 * y + ph * 1.7) * Math.sin(3.3 * z + ph * 0.6)
    + 0.45 * Math.sin(6.2 * x + 2.3 * y + ph * 2.1) * Math.sin(5.7 * z - 1.9 * y + ph * 1.3);
}

/**
 * A jittered ellipsoid lump. `smooth`: smooth bumps (close-up models) instead of per-corner random jitter.
 * `droop`: the lower half hangs further down (eucalyptus foliage).
 */
function lump(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, detail: number, jit: number, k: number, droop = 0, smooth = false): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const P = g.getAttribute('position') as THREE.BufferAttribute;
  g.userData = { cx, cy, cz, rx, ry, rz, k } satisfies LumpInfo;
  const r = rng(seedOf(cx, cy, cz));
  const ph = r() * 6.283;
  // Jitter shared corners consistently: key by rounded direction (integers, so -0 and 0 match).
  const offs = new Map<string, number>();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const key = `${Math.round(x * 1e3)},${Math.round(y * 1e3)},${Math.round(z * 1e3)}`;
    let s = offs.get(key);
    if (s === undefined) {
      s = smooth ? 1 + jit * 0.85 * bumps(x, y, z, ph) + (r() - 0.5) * jit * 0.3 : 1 + (r() - 0.5) * 2 * jit;
      offs.set(key, s);
    }
    const yy = y < 0 ? y * (1 + droop) : y;
    P.setXYZ(i, cx + x * rx * s, cy + yy * ry * s, cz + z * rz * s);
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
const sides = (b: Builder, near: number) => (b.close ? Math.round(near * 1.6) : b.far ? 4 : near);

/**
 * A trunk with a flared, buttressed base: radius r0 at the top of the flare, `flare` times wider at the ground
 * (over the lowest `flareH` of the tree), tapering to r1 at `top`.
 */
function flaredTrunk(top: THREE.Vector3, r0: number, r1: number, flare: number, flareH: number, sidesN: number, rings: number, ph: number): THREE.BufferGeometry {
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
const trunkNormal = (n: THREE.Vector3) => (p: THREE.Vector3) => n.set(p.x, 0.15, p.z).normalize();

/**
 * Soft crown normals: a blend of the direction from the crown centre (the whole tree shades as one soft
 * mass) and from the lump's own centre (each lump reads as a puff). No facet normals.
 */
function crownNormal(c: THREE.Vector3, rx: number, ry: number, blend = 0.6) {
  const out = new THREE.Vector3(), l = new THREE.Vector3();
  return (p: THREE.Vector3, n: THREE.Vector3, ud: LumpInfo) => {
    out.set((p.x - c.x) / rx, (p.y - c.y) / ry, (p.z - c.z) / rx).normalize();
    if (ud.cx !== undefined) l.set((p.x - ud.cx) / ud.rx!, (p.y - ud.cy!) / ud.ry!, (p.z - ud.cz!) / ud.rz!).normalize();
    else l.copy(n);
    return out.multiplyScalar(blend).addScaledVector(l, 1 - blend).normalize();
  };
}

/** Foliage colour with occlusion: darker low and inside the crown, lighter at the top/outside. */
function crownColour(base: THREE.Color, c: THREE.Vector3, rx: number, _ry: number, lo: number, hi: number, _r: RNG, vary = 0.08) {
  const out = new THREE.Color();
  return (p: THREE.Vector3, _n: THREE.Vector3, ud: LumpInfo) => {
    const t = THREE.MathUtils.clamp((p.y - lo) / Math.max(hi - lo, 1e-3), 0, 1);
    const radial = Math.min(1, Math.hypot((p.x - c.x) / rx, (p.z - c.z) / rx));
    // Lump-local occlusion: the underside and the inner side of each puff are darker.
    let local = 1;
    if (ud.cx !== undefined) {
      const ly = (p.y - ud.cy!) / ud.ry!;
      local = 0.86 + 0.14 * THREE.MathUtils.clamp(ly * 0.5 + 0.5, 0, 1);
    }
    const ao = (0.62 + 0.3 * t + 0.14 * radial) * local;
    const k = ao * (1 + ((ud.k ?? 1) - 1) * vary * 10);
    return out.copy(base).multiplyScalar(k);
  };
}

function woodColour(base: THREE.Color, r: RNG, vary = 0.12) {
  const out = new THREE.Color();
  return (p: THREE.Vector3) => out.copy(base).multiplyScalar((0.75 + 0.25 * Math.min(1, p.y * 3)) * (1 + (r() - 0.5) * vary));
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface TreeModels { close: THREE.BufferGeometry; near: THREE.BufferGeometry; far: THREE.BufferGeometry }

function oak(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  const leafC = lin(0x4e6230), wood = lin(0x4a3b2c);
  const c = V(0, 0.6, 0);
  const nrm = crownNormal(c, 0.95, 0.38);
  const col = crownColour(leafC, c, 0.95, 0.38, 0.26, 1.0, r);
  if (b.far) {
    b.crown(r, [0, 0.62, 0], [0.95, 0.36, 0.95], 0, 0.1, col, nrm);
    b.add(limb(V(0, 0, 0), V(0, 0.32, 0), 0.08, 0.06, 4), 0, woodColour(wood, r));
    return b.build();
  }
  b.add(limb(V(0, 0, 0), V(0.02, 0.34, 0), 0.085, 0.065, sides(b, 7)), 0, woodColour(wood, r));
  b.add(limb(V(0.02, 0.28, 0), V(0.42, 0.5, 0.1), 0.05, 0.028, sides(b, 5)), 0, woodColour(wood, r));
  b.add(limb(V(0.0, 0.27, 0), V(-0.36, 0.5, -0.22), 0.05, 0.028, sides(b, 5)), 0, woodColour(wood, r));
  b.add(limb(V(0.0, 0.3, 0), V(-0.05, 0.6, 0.38), 0.045, 0.025, sides(b, 5)), 0, woodColour(wood, r));
  b.crown(r, [0, 0.6, 0], [0.74, 0.3, 0.74], 1, 0.12, col, nrm, { sat: 3, centre: c });
  b.crown(r, [0.08, 0.82, -0.05], [0.5, 0.18, 0.5], 1, 0.12, col, nrm, { sat: 3, centre: c });
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.6;
    const d = 0.5 + r() * 0.12;
    b.crown(r, [Math.cos(a) * d, 0.5 + r() * 0.16, Math.sin(a) * d], [0.42 + r() * 0.06, 0.2 + r() * 0.05, 0.42 + r() * 0.06], 1, 0.12, col, nrm, { centre: c });
  }
  return b.build();
}

function redwood(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  const leafC = lin(0x31503a), wood = lin(0x6a3a26);
  const c = V(0, 0.55, 0);
  const nrm = crownNormal(c, 0.7, 0.5, 0.45);
  const col = crownColour(leafC, c, 0.7, 0.5, 0.1, 1.0, r, 0.1);
  b.add(limb(V(0, 0, 0), V(0, b.far ? 0.2 : 0.95, 0), 0.15, 0.03, sides(b, 7)), 0, woodColour(wood, r));
  if (b.far) {
    const g = new THREE.ConeGeometry(0.8, 0.9, 6, 1, true);
    g.translate(0, 0.55, 0);
    b.add(g, 1, col, nrm);
    return b.build();
  }
  const tiers = 8;
  const segs = b.close ? 14 : 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = 0.14 + t * 0.8;
    const rad = (1 - t) * 0.85 + 0.12;
    const h = 0.17 - t * 0.04;
    const g = new THREE.ConeGeometry(rad * (0.9 + r() * 0.2), h, segs, 1, false);
    g.rotateY(r() * Math.PI);
    // Droop the rim a little; close up, a ragged rim of hanging sprays.
    const P = g.getAttribute('position') as THREE.BufferAttribute;
    const lr = rng(seed * 31 + i);
    for (let k = 0; k < P.count; k++) {
      const py = P.getY(k);
      const px = P.getX(k), pz = P.getZ(k);
      if (py < 0) {
        const ang = Math.atan2(pz, px);
        const rag = b.close ? 0.025 * Math.sin(ang * 7 + i) + 0.012 * Math.sin(ang * 13 + i * 2) : 0;
        P.setY(k, py - 0.02 * Math.hypot(px, pz) / Math.max(rad, 0.1) + (lr() - 0.5) * 0.015 - Math.abs(rag));
      }
    }
    g.translate((r() - 0.5) * 0.06, y + h / 2, (r() - 0.5) * 0.06);
    b.add(g, 1, col, nrm);
  }
  return b.build();
}

/**
 * Tasmanian blue gum: a tall straight bole with a flared, buttressed base and peeling grey/tan bark, forking
 * into a few leaders; an open crown of hanging grey-green clumps over the upper ~40%.
 */
function eucalyptus(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  const leafC = lin(0x6c7c57), wood = lin(0xc9b08e);
  const c = V(0, 0.8, 0);
  const nrm = crownNormal(c, 0.75, 0.3, 0.5);
  const col = crownColour(leafC, c, 0.75, 0.3, 0.55, 1.0, r, 0.14);
  const barkC = new THREE.Color();
  const bark = (p: THREE.Vector3) => barkC.copy(wood).multiplyScalar(0.72 + 0.28 * Math.min(1, p.y * 3));
  const ph = r() * 6.283;
  const trunkTop = V(0.03, 0.64, 0);
  const tn = new THREE.Vector3();
  // ~1.8 m across at the ground on a grove tree (crown radius ~7 m), ~0.9 m at chest height.
  b.add(flaredTrunk(trunkTop, 0.072, 0.034, 1.75, 0.022, sides(b, 8), b.close ? 12 : b.far ? 3 : 6, ph), -1, bark, trunkNormal(tn));
  // Leaders: two or three, forking out of the bole.
  const leaders: THREE.Vector3[] = [];
  const nl = 3;
  for (let i = 0; i < nl; i++) {
    const a = ph + (i / nl) * Math.PI * 2 + (r() - 0.5) * 0.8;
    const out = 0.16 + r() * 0.14;
    leaders.push(V(trunkTop.x + Math.cos(a) * out, 0.86 + r() * 0.1, Math.sin(a) * out));
  }
  if (!b.far) {
    for (const l of leaders) {
      const mid = V((trunkTop.x + l.x) / 2, (trunkTop.y + l.y) / 2 - 0.02, (trunkTop.z + l.z) / 2);
      b.add(limb(trunkTop, mid, 0.032, 0.024, sides(b, 5)), -1, bark);
      b.add(limb(mid, l, 0.024, 0.012, sides(b, 4)), -1, bark);
    }
  } else {
    b.add(limb(trunkTop, V(0.03, 0.9, 0), 0.034, 0.015, 4), -1, bark);
  }
  // Foliage clumps (round in metres: a grove tree is ~8x taller than its crown radius, so unit-space clumps are
  // flat): at each leader tip, one hanging below it, one part way along it, a few side sprays and a top.
  const clumps: [number, number, number, number, number][] = [];
  for (const l of leaders) {
    clumps.push([l.x, l.y + 0.015, l.z, 0.27 + r() * 0.07, 0.05 + r() * 0.012]);
    clumps.push([l.x * 1.3, l.y - 0.055 - r() * 0.03, l.z * 1.3, 0.19 + r() * 0.05, 0.042 + r() * 0.01]);
    const t = 0.5 + r() * 0.25;
    const ox = (r() - 0.5) * 0.3, oz = (r() - 0.5) * 0.3;
    clumps.push([trunkTop.x + (l.x - trunkTop.x) * t + ox, trunkTop.y + (l.y - trunkTop.y) * t, trunkTop.z + (l.z - trunkTop.z) * t + oz, 0.22 + r() * 0.06, 0.045 + r() * 0.01]);
  }
  for (let i = 0; i < 3; i++) {
    const a = ph + 0.9 + i * 2.1 + (r() - 0.5);
    const d = 0.26 + r() * 0.16;
    clumps.push([Math.cos(a) * d, 0.69 + r() * 0.08, Math.sin(a) * d, 0.18 + r() * 0.06, 0.038 + r() * 0.01]);
  }
  clumps.push([0.02, 0.985, 0.0, 0.2, 0.035]);
  // Far away: the three leader-tip clumps and the top, enlarged to cover the rest.
  const use = b.far ? clumps.filter((_, i) => (i < 9 && i % 3 === 0) || i === clumps.length - 1) : clumps;
  for (const [x, y, z, rx, ry] of use) {
    const s = b.far ? 1.45 : 1;
    b.crown(r, [x, y, z], [rx * s, ry * s, rx * (0.85 + r() * 0.3) * s], 0, 0.2, col, nrm, { droop: 0.25, sat: 2, centre: c });
  }
  return b.build();
}

function palm(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  const leafC = lin(0x5d7a32), wood = lin(0x7f6e52);
  b.add(limb(V(0, 0, 0), V(0.02, 0.86, 0), 0.16, 0.13, sides(b, 7)), 0, woodColour(wood, r, 0.2));
  const c = V(0, 0.86, 0);
  const col = crownColour(leafC, c, 1, 0.15, 0.72, 0.95, r);
  if (b.far) {
    b.crown(r, [0, 0.84, 0], [0.75, 0.1, 0.75], 0, 0.3, col);
    return b.build();
  }
  b.crown(r, [0, 0.87, 0], [0.18, 0.04, 0.18], 0, 0.1, col, undefined, { sat: 0 });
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

function plane(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  // Late November: London planes are turning tawny.
  const leafC = lin(0x8a8442), wood = lin(0xa39a84);
  const c = V(0, 0.7, 0);
  const nrm = crownNormal(c, 0.95, 0.32);
  const col = crownColour(leafC, c, 0.95, 0.32, 0.4, 1.0, r, 0.18);
  b.add(limb(V(0, 0, 0), V(0, b.far ? 0.45 : 0.5, 0), 0.07, 0.05, sides(b, 6)), 0, woodColour(wood, r, 0.3));
  if (b.far) {
    b.crown(r, [0, 0.7, 0], [0.92, 0.3, 0.92], 0, 0.12, col, nrm);
    return b.build();
  }
  b.crown(r, [0, 0.7, 0], [0.86, 0.29, 0.86], 1, 0.18, col, nrm, { sat: 4, centre: c });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r();
    b.crown(r, [Math.cos(a) * 0.42, 0.66 + r() * 0.14, Math.sin(a) * 0.42], [0.5, 0.22, 0.5], 1, 0.12, col, nrm, { centre: c });
  }
  return b.build();
}

function pine(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  const leafC = lin(0x3b5531), wood = lin(0x5a4130);
  const c = V(0, 0.74, 0);
  const nrm = crownNormal(c, 0.9, 0.28, 0.55);
  const col = crownColour(leafC, c, 0.9, 0.28, 0.45, 1.0, r, 0.12);
  b.add(limb(V(0, 0, 0), V(0.05, b.far ? 0.6 : 0.78, 0), 0.08, 0.035, sides(b, 6)), 0, woodColour(wood, r));
  if (b.far) {
    b.crown(r, [0, 0.75, 0], [0.85, 0.22, 0.85], 0, 0.22, col, nrm);
    return b.build();
  }
  const pads = 7;
  for (let i = 0; i < pads; i++) {
    const a = (i / pads) * Math.PI * 2 + r() * 0.8;
    const d = i === 0 ? 0 : 0.35 + r() * 0.3;
    const y = 0.55 + r() * 0.4;
    b.crown(r, [Math.cos(a) * d, y, Math.sin(a) * d], [0.42 + r() * 0.12, 0.11 + r() * 0.04, 0.42 + r() * 0.12], 1, 0.2, col, nrm, { centre: c });
  }
  return b.build();
}

function broadleaf(seed: number, lod: TreeLod): THREE.BufferGeometry {
  const r = rng(seed);
  const b = new Builder(lod);
  const leafC = lin(0x587634), wood = lin(0x55442f);
  const c = V(0, 0.66, 0);
  const nrm = crownNormal(c, 0.92, 0.34);
  const col = crownColour(leafC, c, 0.92, 0.34, 0.32, 1.0, r, 0.1);
  b.add(limb(V(0, 0, 0), V(0, 0.4, 0), 0.07, 0.05, sides(b, 6)), 0, woodColour(wood, r));
  if (b.far) {
    b.crown(r, [0, 0.66, 0], [0.9, 0.33, 0.9], 0, 0.12, col, nrm);
    return b.build();
  }
  b.crown(r, [0, 0.64, 0], [0.88, 0.32, 0.88], 1, 0.18, col, nrm, { sat: 4, centre: c });
  b.crown(r, [0.2, 0.84, 0.1], [0.5, 0.17, 0.5], 1, 0.12, col, nrm, { sat: 3, centre: c });
  b.crown(r, [-0.34, 0.6, -0.25], [0.5, 0.22, 0.5], 1, 0.12, col, nrm, { centre: c });
  b.crown(r, [0.38, 0.58, -0.2], [0.46, 0.2, 0.46], 0, 0.15, col, nrm, { centre: c });
  b.crown(r, [-0.1, 0.58, 0.42], [0.46, 0.2, 0.46], 0, 0.15, col, nrm, { centre: c });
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
  // Close and near share a seed (same layout); far keeps its own simpler shape.
  const s = 1000 + species * 7;
  return { close: make(s, 'close'), near: make(s, 'near'), far: make(2000 + species * 7, 'far') };
}

/**
 * Per-instance colour variation by species (multiplies the vertex colour): small brightness/hue shifts, plus
 * autumn colour on some deciduous trees.
 */
export function instanceTint(species: number, h: number, h2: number, out: THREE.Color): THREE.Color {
  const k = 0.86 + 0.28 * h;
  out.setRGB(k, k, k);
  if (species === SPECIES.plane) {
    out.r *= 0.95 + 0.25 * h2; out.b *= 0.85;
  } else if (species === SPECIES.broadleaf) {
    if (h2 > 0.82) out.setRGB(1.4 * k, 1.0 * k, 0.55 * k); // golden
    else if (h2 > 0.74) out.setRGB(1.45 * k, 0.78 * k, 0.5 * k); // orange-red
    else out.g *= 0.95 + 0.1 * h2;
  } else if (species === SPECIES.eucalyptus) {
    out.b *= 1.0 + 0.12 * h2;
  } else {
    out.g *= 0.96 + 0.08 * h2;
  }
  return out;
}
