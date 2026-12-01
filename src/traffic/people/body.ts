/**
 * The crowd character: a low-poly student in the player's proportions (src/character/skeleton.ts) with the
 * same friendly big head, built once as two levels of detail (~560 triangles near, ~140 far) and drawn
 * instanced. Each vertex carries a body part (which joint turns it), a weight (how much of that joint's turn
 * it takes, for soft knees, elbows and waist) and a colour slot that the shader fills from the person's
 * colours; optional pieces (long hair, bun, backpack, cap brim) collapse to nothing when someone lacks them.
 * The bicycle is a separate small mesh with wheels and cranks that turn.
 */
import * as THREE from 'three';
import { DIM } from '../../character/skeleton';
import { BIKE } from './anim';

export const PART = {
  pelvis: 0, torso: 1, head: 2, upperArmL: 3, forearmL: 4, upperArmR: 5, forearmR: 6,
  thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, pack: 13, count: 14,
} as const;

/** Colour slots (see the shader in material.ts for how each resolves). */
export const SLOT = {
  skin: 0, hair: 1, top: 2, bottoms: 3, shoes: 4, pack: 5, eye: 6, sole: 7, sleeve: 8, legLower: 9,
  hairLong: 10, bun: 11, strap: 12, hairCap: 13, brim: 14, mouth: 15, count: 16,
} as const;

export const BIKE_PART = { frame: 0, frontWheel: 1, rearWheel: 2, crank: 3 } as const;

export type Lod = 'near' | 'far';

class Builder {
  pos: number[] = []; nor: number[] = []; slot: number[] = []; part: number[] = []; w: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, slot: number, part: number, w = 1): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z); this.nor.push(nx / l, ny / l, nz / l); this.slot.push(slot); this.part.push(part); this.w.push(w);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    // Colour slot, body part and joint weight in one attribute (WebGL allows 16 vertex attributes in all).
    const rig = new Float32Array(this.slot.length * 3);
    for (let i = 0; i < this.slot.length; i++) { rig[i * 3] = this.slot[i]; rig[i * 3 + 1] = this.part[i]; rig[i * 3 + 2] = this.w[i]; }
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

interface Ring {
  y: number;
  rx: number;
  rz: number;
  slot: number;
  /** Joint weight for this ring. */
  w?: number;
  /** Ring centre offset. */
  cx?: number;
  cz?: number;
  /** Body part override for this ring. */
  part?: number;
}

/** A tube through rings stacked down y (top first), smooth normals, optional end caps. */
function tube(b: Builder, rings: Ring[], segs: number, part: number, cx: number, cz: number, capTop: boolean, capBottom: boolean, phase = 0): void {
  const ids: number[][] = [];
  rings.forEach((r, k) => {
    const prev = rings[Math.max(0, k - 1)], next = rings[Math.min(rings.length - 1, k + 1)];
    const dy = prev.y - next.y || 1;
    const slope = ((next.rx + next.rz) - (prev.rx + prev.rz)) / 2 / dy; // radius change per metre down
    const row: number[] = [];
    for (let s = 0; s < segs; s++) {
      const a = phase + (s / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = cx + (r.cx ?? 0) + ca * r.rx, z = cz + (r.cz ?? 0) + sa * r.rz;
      row.push(b.vert(x, r.y, z, ca / Math.max(r.rx, 1e-3), slope * 0.6, sa / Math.max(r.rz, 1e-3), r.slot, r.part ?? part, r.w ?? 1));
    }
    ids.push(row);
  });
  for (let k = 0; k + 1 < ids.length; k++) {
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      // Rings go top to bottom; wind counter-clockwise seen from outside.
      b.quad(ids[k][s], ids[k][s2], ids[k + 1][s2], ids[k + 1][s]);
    }
  }
  const cap = (k: number, up: boolean) => {
    const r = rings[k];
    const c = b.vert(cx + (r.cx ?? 0), r.y + (up ? 0.004 : -0.004), cz + (r.cz ?? 0), 0, up ? 1 : -1, 0, r.slot, r.part ?? part, r.w ?? 1);
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      if (up) b.tri(c, ids[k][s2], ids[k][s]); else b.tri(c, ids[k][s], ids[k][s2]);
    }
  };
  if (capTop) cap(0, true);
  if (capBottom) cap(rings.length - 1, false);
}

/** Ellipsoid (or a band of one between latitudes v0..v1, 0 = top pole, 1 = bottom pole). */
function ellipsoid(b: Builder, c: [number, number, number], r: [number, number, number], segs: number, rows: number,
  part: number, slotAt: (x: number, y: number, z: number) => number, opts: { v0?: number; v1?: (az: number) => number; w?: number } = {}): void {
  const v0 = opts.v0 ?? 0;
  const ids: number[][] = [];
  let top = -1;
  if (v0 === 0) top = b.vert(c[0], c[1] + r[1], c[2], 0, 1, 0, slotAt(0, 1, 0), part, opts.w ?? 1);
  for (let k = 1; k <= rows; k++) {
    const row: number[] = [];
    for (let s = 0; s < segs; s++) {
      const az = (s / segs) * Math.PI * 2;
      const v1 = opts.v1 ? opts.v1(az) : 1;
      const v = v0 + (v1 - v0) * (k / rows);
      const th = v * Math.PI;
      // Azimuth 0 points to -z (the face), increasing toward +x.
      const nx = Math.sin(th) * Math.sin(az), ny = Math.cos(th), nz = -Math.sin(th) * Math.cos(az);
      const x = c[0] + nx * r[0], y = c[1] + ny * r[1], z = c[2] + nz * r[2];
      row.push(b.vert(x, y, z, nx / r[0], ny / r[1], nz / r[2], slotAt(nx, ny, nz), part, opts.w ?? 1));
    }
    ids.push(row);
  }
  if (top >= 0) for (let s = 0; s < segs; s++) b.tri(top, ids[0][(s + 1) % segs], ids[0][s]);
  for (let k = 0; k + 1 < ids.length; k++) {
    for (let s = 0; s < segs; s++) {
      const s2 = (s + 1) % segs;
      b.quad(ids[k][s], ids[k][s2], ids[k + 1][s2], ids[k + 1][s]);
    }
  }
  if (!opts.v1 && v0 === 0 && rows > 0) {
    // Closed: bottom pole.
    const last = ids[ids.length - 1];
    const bot = b.vert(c[0], c[1] - r[1], c[2], 0, -1, 0, slotAt(0, -1, 0), part, opts.w ?? 1);
    for (let s = 0; s < segs; s++) b.tri(bot, last[s], last[(s + 1) % segs]);
  }
}

/** Axis-aligned box with flat faces; slotBottom for the underside. */
function box(b: Builder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, slot: number, part: number,
  opts: { slotBottom?: number; skipBottom?: boolean; skipTop?: boolean; topFrontDrop?: number; w?: number } = {}): void {
  const w = opts.w ?? 1;
  const drop = opts.topFrontDrop ?? 0;
  const P = (x: number, y: number, z: number) => [x, y - (y === y1 && z === z0 ? drop : 0), z] as const;
  const face = (pts: (readonly [number, number, number])[], n: [number, number, number], s: number) => {
    const i = pts.map((p) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], s, part, w));
    b.quad(i[3], i[2], i[1], i[0]);
  };
  face([P(x0, y1, z1), P(x1, y1, z1), P(x1, y0, z1), P(x0, y0, z1)], [0, 0, 1], slot); // back (+z)
  face([P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z0), P(x1, y0, z0)], [0, drop > 0 ? 0.3 : 0, -1], slot); // front (-z)
  face([P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1), P(x0, y0, z0)], [-1, 0, 0], slot);
  face([P(x1, y1, z1), P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1)], [1, 0, 0], slot);
  if (!opts.skipTop) face([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], [0, 1, drop > 0 ? -0.25 : 0], slot);
  if (!opts.skipBottom) face([P(x0, y0, z1), P(x1, y0, z1), P(x1, y0, z0), P(x0, y0, z0)], [0, -1, 0], opts.slotBottom ?? slot);
}

/** Small diamond (octahedron): hands, buns. */
function diamond(b: Builder, c: [number, number, number], r: [number, number, number], slot: number, part: number, w = 1): void {
  const [cx, cy, cz] = c, [rx, ry, rz] = r;
  const t = b.vert(cx, cy + ry, cz, 0, 1, 0, slot, part, w), bo = b.vert(cx, cy - ry, cz, 0, -1, 0, slot, part, w);
  const ring = [
    b.vert(cx + rx, cy, cz, 1, 0, 0, slot, part, w), b.vert(cx, cy, cz - rz, 0, 0, -1, slot, part, w),
    b.vert(cx - rx, cy, cz, -1, 0, 0, slot, part, w), b.vert(cx, cy, cz + rz, 0, 0, 1, slot, part, w),
  ];
  for (let i = 0; i < 4; i++) {
    const a = ring[i], n = ring[(i + 1) % 4];
    b.tri(t, a, n);
    b.tri(bo, n, a);
  }
}

/** Rounded hand: a six-sided double cone with a waist (24 triangles). */
function mitten(b: Builder, c: [number, number, number], r: [number, number, number], slot: number, part: number): void {
  const [cx, cy, cz] = c, [rx, ry, rz] = r;
  const top = b.vert(cx, cy + ry, cz, 0, 1, 0, slot, part), bot = b.vert(cx, cy - ry, cz, 0, -1, 0, slot, part);
  const rows = [0.45, -0.4].map((t) => {
    const k = Math.sqrt(1 - t * t);
    const row: number[] = [];
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const nx = Math.cos(a) * k, nz = Math.sin(a) * k;
      row.push(b.vert(cx + nx * rx, cy + t * ry, cz + nz * rz, nx / rx, t / ry, nz / rz, slot, part));
    }
    return row;
  });
  for (let s = 0; s < 6; s++) {
    const s2 = (s + 1) % 6;
    b.tri(top, rows[0][s2], rows[0][s]);
    b.quad(rows[0][s], rows[0][s2], rows[1][s2], rows[1][s]);
    b.tri(bot, rows[1][s], rows[1][s2]);
  }
}

const [HX, HY, HZ] = DIM.headC;
const [HRX, HRY, HRZ] = DIM.headR;
/** Hair shell size relative to the head (the shader shrinks it for buzz cuts). */
export const HAIR_SCALE = 1.075;
export const HEAD_CENTER: readonly [number, number, number] = [HX, HY, HZ];

function legs(b: Builder, lod: Lod): void {
  for (const s of [-1, 1] as const) {
    const x = s * (DIM.hipX + 0.004);
    const thigh = s < 0 ? PART.thighL : PART.thighR, shin = s < 0 ? PART.shinL : PART.shinR, foot = s < 0 ? PART.footL : PART.footR;
    const kneeY = DIM.hipJointY - DIM.thigh, ankY = DIM.ankleY;
    if (lod === 'near') {
      tube(b, [
        { y: 0.86, rx: 0.086, rz: 0.088, slot: SLOT.bottoms },
        { y: 0.6, rx: 0.077, rz: 0.08, slot: SLOT.bottoms },
        { y: 0.598, rx: 0.07, rz: 0.072, slot: SLOT.legLower },
        { y: kneeY, rx: 0.062, rz: 0.065, slot: SLOT.legLower },
      ], 6, thigh, x, 0, false, false);
      tube(b, [
        { y: kneeY + 0.02, rx: 0.063, rz: 0.066, slot: SLOT.legLower, w: 0.5 },
        { y: 0.3, rx: 0.059, rz: 0.063, slot: SLOT.legLower, cz: 0.004 },
        { y: ankY + 0.05, rx: 0.052, rz: 0.055, slot: SLOT.legLower },
      ], 6, shin, x, 0, false, false);
      // Shoe: low and long like the player's, toe forward (-z), sole underneath.
      box(b, x - 0.056, 0, -0.17, x + 0.056, ankY + 0.035, 0.085, SLOT.shoes, foot, { slotBottom: SLOT.sole, topFrontDrop: 0.055 });
    } else {
      tube(b, [
        { y: 0.86, rx: 0.085, rz: 0.088, slot: SLOT.bottoms },
        { y: kneeY, rx: 0.063, rz: 0.066, slot: SLOT.legLower },
      ], 4, thigh, x, 0, false, false, Math.PI / 4);
      tube(b, [
        { y: kneeY + 0.02, rx: 0.063, rz: 0.066, slot: SLOT.legLower, w: 0.5 },
        { y: 0.0, rx: 0.055, rz: 0.11, slot: SLOT.shoes, cz: -0.045 },
      ], 4, shin, x, 0, false, true, Math.PI / 4);
    }
  }
}

function body(b: Builder, lod: Lod): void {
  const near = lod === 'near';
  if (!near) {
    tube(b, [
      { y: 1.43, rx: 0.05, rz: 0.04, slot: SLOT.top, w: 1, part: PART.torso },
      { y: 1.34, rx: 0.155, rz: 0.1, slot: SLOT.top, w: 1, part: PART.torso },
      { y: 0.97, rx: 0.148, rz: 0.106, slot: SLOT.top, w: 0.2, part: PART.torso },
      { y: 0.8, rx: 0.13, rz: 0.095, slot: SLOT.bottoms, part: PART.pelvis },
    ], 5, PART.torso, 0, 0.004, false, false, Math.PI / 2);
    return;
  }
  // Pelvis (trousers / shorts top).
  tube(b, [
    { y: 0.985, rx: 0.138, rz: 0.1, slot: SLOT.bottoms },
    { y: 0.88, rx: 0.152, rz: 0.112, slot: SLOT.bottoms },
    { y: 0.8, rx: 0.115, rz: 0.088, slot: SLOT.bottoms },
  ], 8, PART.pelvis, 0, 0.005, false, true);
  // Torso: the shirt hangs a little over the waistband; weights bend it softly at the waist.
  tube(b, [
    { y: 1.41, rx: 0.085, rz: 0.065, slot: SLOT.top, w: 1 },
    { y: 1.37, rx: 0.152, rz: 0.098, slot: SLOT.top, w: 1 },
    { y: 1.25, rx: 0.16, rz: 0.106, slot: SLOT.top, w: 1, cz: 0.004 },
    { y: 1.1, rx: 0.146, rz: 0.102, slot: SLOT.top, w: 0.6 },
    { y: 0.95, rx: 0.147, rz: 0.106, slot: SLOT.top, w: 0.15 },
  ], 8, PART.torso, 0, 0.004, true, false);
  // Neck.
  tube(b, [
    { y: 1.5, rx: 0.045, rz: 0.043, slot: SLOT.skin, w: 1 },
    { y: 1.39, rx: 0.05, rz: 0.047, slot: SLOT.skin, w: 1 },
  ], 6, PART.head, 0, 0.012, false, false);
}

function arms(b: Builder, lod: Lod): void {
  const near = lod === 'near';
  for (const s of [-1, 1] as const) {
    const x = s * DIM.armX;
    const ua = s < 0 ? PART.upperArmL : PART.upperArmR, fa = s < 0 ? PART.forearmL : PART.forearmR;
    const shY = DIM.armY, elY = shY - DIM.upperArm, wrY = elY - DIM.forearm;
    if (near) {
      tube(b, [
        { y: shY - 0.005, rx: 0.036, rz: 0.035, slot: SLOT.top },
        { y: shY - 0.045, rx: 0.057, rz: 0.055, slot: SLOT.top },
        { y: elY + 0.01, rx: 0.051, rz: 0.05, slot: SLOT.top },
      ], 6, ua, x, 0, false, false);
      tube(b, [
        { y: elY + 0.03, rx: 0.05, rz: 0.049, slot: SLOT.sleeve, w: 0.5 },
        { y: wrY + 0.07, rx: 0.046, rz: 0.045, slot: SLOT.sleeve },
        { y: wrY + 0.01, rx: 0.036, rz: 0.035, slot: SLOT.sleeve },
      ], 6, fa, x, 0, false, false);
      mitten(b, [x - s * 0.002, wrY - 0.052, -0.004], [0.029, 0.058, 0.046], SLOT.skin, fa);
    } else {
      tube(b, [
        { y: shY + 0.03, rx: 0.05, rz: 0.05, slot: SLOT.top },
        { y: elY, rx: 0.044, rz: 0.046, slot: SLOT.top },
      ], 4, ua, x, 0, false, false, Math.PI / 4);
      tube(b, [
        { y: elY + 0.02, rx: 0.042, rz: 0.044, slot: SLOT.sleeve, w: 0.5 },
        { y: wrY - 0.07, rx: 0.03, rz: 0.035, slot: SLOT.skin },
      ], 4, fa, x, 0, false, false, Math.PI / 4);
    }
  }
}

function head(b: Builder, lod: Lod): void {
  const near = lod === 'near';
  const c: [number, number, number] = [HX, HY, HZ];
  const r: [number, number, number] = [HRX, HRY, HRZ];
  if (near) {
    ellipsoid(b, c, r, 8, 5, PART.head, () => SLOT.skin);
    // Hair shell over the top and back; the hairline is low at the back, a fringe in front.
    const hr: [number, number, number] = [HRX * HAIR_SCALE, HRY * HAIR_SCALE, HRZ * HAIR_SCALE];
    ellipsoid(b, c, hr, 8, 3, PART.head, (_x, y) => (y > 0.55 ? SLOT.hairCap : SLOT.hair), {
      v1: (az) => {
        const front = Math.max(0, Math.cos(az)); // 1 at the face
        return 0.36 + 0.3 * (1 - front) ** 1.3 - 0.02 * front;
      },
    });
    // Long hair: a curtain wrapping round the back of the head, falling to the shoulders.
    const cols = 5;
    const rowsY = [HY + 0.01, HY - 0.13, HY - 0.25];
    const rowsR = [1.1, 1.14, 1.12];
    const grid: number[][] = rowsY.map((y, k) => {
      const row: number[] = [];
      for (let i = 0; i < cols; i++) {
        const th = (i / (cols - 1) - 0.5) * 2.5; // around the back, +z
        const sx = Math.sin(th), sz = Math.cos(th);
        const R = rowsR[k];
        row.push(b.vert(HX + sx * HRX * R, y, HZ + sz * HRZ * R + (k === 2 ? 0.015 : 0), sx, k === 0 ? 0.3 : 0, sz, SLOT.hairLong, PART.head));
      }
      return row;
    });
    for (let k = 0; k < 2; k++) for (let i = 0; i < cols - 1; i++) b.quad(grid[k][i], grid[k + 1][i], grid[k + 1][i + 1], grid[k][i + 1]);
    diamond(b, [0, HY + HRY * 0.86, HZ + HRZ * 0.62], [0.06, 0.055, 0.06], SLOT.bun, PART.head);
    // Cap brim.
    const by = HY + HRY * 0.42, bz = HZ - HRZ * 1.02;
    const br = [
      b.vert(-0.1, by, bz + 0.03, 0, 1, 0, SLOT.brim, PART.head), b.vert(0.1, by, bz + 0.03, 0, 1, 0, SLOT.brim, PART.head),
      b.vert(0.085, by - 0.02, bz - 0.09, 0, 1, -0.2, SLOT.brim, PART.head), b.vert(-0.085, by - 0.02, bz - 0.09, 0, 1, -0.2, SLOT.brim, PART.head),
    ];
    b.quad(br[0], br[1], br[2], br[3]);
    const bu = br.map((i) => b.vert(b.pos[i * 3], b.pos[i * 3 + 1] - 0.004, b.pos[i * 3 + 2], 0, -1, 0, SLOT.brim, PART.head));
    b.quad(bu[0], bu[3], bu[2], bu[1]);
    // Eyes and a small mouth, so faces read up close.
    for (const sx of [-1, 1]) {
      const ex = sx * 0.05, ey = HY - 0.008;
      const ez = HZ - HRZ * Math.sqrt(Math.max(0, 1 - (ex / HRX) ** 2 - ((ey - HY) / HRY) ** 2)) - 0.003;
      const q = [
        b.vert(ex - 0.011, ey + 0.017, ez, 0, 0, -1, SLOT.eye, PART.head), b.vert(ex + 0.011, ey + 0.017, ez, 0, 0, -1, SLOT.eye, PART.head),
        b.vert(ex + 0.011, ey - 0.017, ez, 0, 0, -1, SLOT.eye, PART.head), b.vert(ex - 0.011, ey - 0.017, ez, 0, 0, -1, SLOT.eye, PART.head),
      ];
      b.quad(q[0], q[1], q[2], q[3]);
    }
    const my = HY - 0.075, mz = HZ - HRZ * Math.sqrt(Math.max(0, 1 - ((my - HY) / HRY) ** 2)) + 0.004;
    const m = [
      b.vert(-0.022, my + 0.006, mz, 0, 0, -1, SLOT.mouth, PART.head), b.vert(0.022, my + 0.006, mz, 0, 0, -1, SLOT.mouth, PART.head),
      b.vert(0.016, my - 0.006, mz + 0.002, 0, 0, -1, SLOT.mouth, PART.head), b.vert(-0.016, my - 0.006, mz + 0.002, 0, 0, -1, SLOT.mouth, PART.head),
    ];
    b.quad(m[0], m[1], m[2], m[3]);
  } else {
    // One ellipsoid; the upper back is hair by slot.
    ellipsoid(b, c, [HRX * 1.04, HRY * 1.04, HRZ * 1.04], 5, 3, PART.head, (_x, y, z) => (y > 0.25 || (z > 0.3 && y > -0.35) ? SLOT.hair : SLOT.skin));
  }
}

function pack(b: Builder, lod: Lod): void {
  if (lod === 'near') {
    box(b, -0.125, 1.02, 0.1, 0.125, 1.36, 0.265, SLOT.pack, PART.pack, { topFrontDrop: 0 });
    // Straps over the shoulders.
    for (const sx of [-1, 1]) {
      const x = sx * 0.085;
      const a = [
        b.vert(x - 0.02, 1.425, 0.07, 0, 1, 0, SLOT.strap, PART.pack), b.vert(x + 0.02, 1.425, 0.07, 0, 1, 0, SLOT.strap, PART.pack),
        b.vert(x + 0.02, 1.385, -0.1, 0, 0.4, -1, SLOT.strap, PART.pack), b.vert(x - 0.02, 1.385, -0.1, 0, 0.4, -1, SLOT.strap, PART.pack),
        b.vert(x + 0.025, 1.18, -0.116, 0, 0, -1, SLOT.strap, PART.pack), b.vert(x - 0.025, 1.18, -0.116, 0, 0, -1, SLOT.strap, PART.pack),
      ];
      b.quad(a[0], a[1], a[2], a[3]);
      b.quad(a[3], a[2], a[4], a[5]);
    }
  } else {
    box(b, -0.12, 1.03, 0.1, 0.12, 1.35, 0.25, SLOT.pack, PART.pack, { skipBottom: true });
  }
}

/** Crowd body geometry for a level of detail, in body space (feet at y = 0, facing -z). */
export function buildCrowdGeometry(lod: Lod): THREE.BufferGeometry {
  const b = new Builder();
  legs(b, lod);
  body(b, lod);
  arms(b, lod);
  head(b, lod);
  pack(b, lod);
  const g = b.build();
  g.name = `crowd-${lod}`;
  return g;
}

// ---------------------------------------------------------------------------------------------------------
// Bicycle

class BikeBuilder {
  pos: number[] = []; nor: number[] = []; part: number[] = []; tone: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, n: [number, number, number], part: number, tone: number): number {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(x, y, z); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.part.push(part); this.tone.push(tone);
    return this.pos.length / 3 - 1;
  }
  /** Thin prism along a-b with `sides` faces (no caps). tone: 0 frame colour, 1 black, 2 metal, 3 tyre. */
  rod(a: [number, number, number], c: [number, number, number], r: number, sides: number, part: number, tone: number): void {
    const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
    const u = Math.abs(d.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const p1 = new THREE.Vector3().crossVectors(d, u).normalize(), p2 = new THREE.Vector3().crossVectors(d, p1).normalize();
    const ia: number[] = [], ic: number[] = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const n = p1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(p2, Math.sin(ang));
      ia.push(this.vert(a[0] + n.x * r, a[1] + n.y * r, a[2] + n.z * r, [n.x, n.y, n.z], part, tone));
      ic.push(this.vert(c[0] + n.x * r, c[1] + n.y * r, c[2] + n.z * r, [n.x, n.y, n.z], part, tone));
    }
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      this.idx.push(ia[s], ic[s2], ic[s], ia[s], ia[s2], ic[s2]);
    }
  }
  /** Wheel: tyre as a short flat-sided ring around the x axis. */
  wheel(z: number, segs: number, part: number, sides: boolean): void {
    const R = BIKE.wheelR, y = BIKE.wheelR, t = 0.028, w = 0.022;
    const outer: number[][] = [];
    const rows = sides ? [[R, -w, 3], [R, w, 3], [R - t, w, 1], [R - t, -w, 1]] : [[R, 0, 3], [R - t * 1.4, 0, 1]];
    for (const [rr, xo] of rows) {
      const row: number[] = [];
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const cy = Math.cos(a), sz = Math.sin(a);
        const n: [number, number, number] = sides ? [xo > 0 && rr < R ? 1 : xo < 0 && rr < R ? -1 : 0, cy, sz] : [1, 0, 0];
        row.push(this.vert(xo, y + cy * rr, z + sz * rr, n, part, 3));
      }
      outer.push(row);
    }
    const strip = (r0: number[], r1: number[]) => {
      for (let s = 0; s < segs; s++) {
        const s2 = (s + 1) % segs;
        this.idx.push(r0[s], r0[s2], r1[s2], r0[s], r1[s2], r1[s]);
      }
    };
    if (sides) {
      strip(outer[0], outer[1]); // tread
      strip(outer[1], outer[2]); // right side
      strip(outer[3], outer[0]); // left side
    } else {
      strip(outer[0], outer[1]);
      strip(outer[1], outer[0]);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aTone', new THREE.Float32BufferAttribute(this.tone, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Bicycle in body space (wheels on y = 0, facing -z), parts tagged for the shader. */
export function buildBikeGeometry(lod: Lod): THREE.BufferGeometry {
  const b = new BikeBuilder();
  const F = BIKE_PART;
  const ax = BIKE.wheelR;
  const bb: [number, number, number] = [0, BIKE.bbY, BIKE.bbZ];
  const rear: [number, number, number] = [0, ax, BIKE.rearZ], front: [number, number, number] = [0, ax, BIKE.frontZ];
  const seatTop: [number, number, number] = [0, BIKE.saddleY - 0.07, BIKE.saddleZ - 0.02];
  const head: [number, number, number] = [0, 0.78, BIKE.frontZ + 0.12];
  if (lod === 'near') {
    b.wheel(BIKE.frontZ, 10, F.frontWheel, true);
    b.wheel(BIKE.rearZ, 10, F.rearWheel, true);
    // Two spokes per wheel so turning wheels read.
    for (const [z, part] of [[BIKE.frontZ, F.frontWheel], [BIKE.rearZ, F.rearWheel]] as const) {
      b.rod([0, ax + BIKE.wheelR - 0.03, z], [0, ax - BIKE.wheelR + 0.03, z], 0.006, 3, part, 2);
    }
    const r = 0.017;
    b.rod(bb, seatTop, r, 4, F.frame, 0); // seat tube
    b.rod(bb, head, r * 1.15, 4, F.frame, 0); // down tube
    b.rod(seatTop, [0, 0.74, head[2] + 0.02], r, 4, F.frame, 0); // top tube
    b.rod(bb, rear, r * 0.7, 3, F.frame, 0); // chain stay
    b.rod(seatTop, rear, r * 0.7, 3, F.frame, 0); // seat stay
    b.rod([0, 0.86, head[2]], front, r * 0.8, 4, F.frame, 0); // fork
    b.rod([0, BIKE.saddleY - 0.08, BIKE.saddleZ - 0.02], seatTop, 0.012, 3, F.frame, 2); // seat post
    b.rod([0, 0.86, head[2]], [0, BIKE.barY - 0.02, BIKE.barZ], 0.014, 3, F.frame, 1); // stem
    b.rod([-BIKE.barX, BIKE.barY, BIKE.barZ], [BIKE.barX, BIKE.barY, BIKE.barZ], 0.013, 4, F.frame, 1); // bars
    // Saddle.
    b.rod([0, BIKE.saddleY - 0.02, BIKE.saddleZ + 0.08], [0, BIKE.saddleY - 0.02, BIKE.saddleZ - 0.13], 0.045, 4, F.frame, 1);
    // Cranks and pedals (turn about the bottom bracket).
    // Left crank up, right crank down at crank angle 0 (as the rider pose in anim.ts).
    b.rod([-0.07, bb[1], bb[2]], [-0.07, bb[1] + BIKE.crank, bb[2]], 0.012, 3, F.crank, 2);
    b.rod([0.07, bb[1], bb[2]], [0.07, bb[1] - BIKE.crank, bb[2]], 0.012, 3, F.crank, 2);
    b.rod([-0.07, bb[1] + BIKE.crank, bb[2]], [-0.15, bb[1] + BIKE.crank, bb[2]], 0.02, 3, F.crank, 1);
    b.rod([0.07, bb[1] - BIKE.crank, bb[2]], [0.15, bb[1] - BIKE.crank, bb[2]], 0.02, 3, F.crank, 1);
  } else {
    b.wheel(BIKE.frontZ, 7, F.frontWheel, false);
    b.wheel(BIKE.rearZ, 7, F.rearWheel, false);
    b.rod(bb, head, 0.03, 2, F.frame, 0);
    b.rod(bb, [0, BIKE.saddleY, BIKE.saddleZ], 0.03, 2, F.frame, 0);
    b.rod([-BIKE.barX, BIKE.barY, BIKE.barZ], [BIKE.barX, BIKE.barY, BIKE.barZ], 0.02, 2, F.frame, 1);
  }
  const g = b.build();
  g.name = `crowd-bike-${lod}`;
  return g;
}

export function triangleCount(g: THREE.BufferGeometry): number {
  return g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
}
