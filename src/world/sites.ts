/**
 * Building sites: the fences round them (posts and screens, chain link, or the double stack of shipping containers
 * round People's Park) and their tower cranes, as they stand in December 2026. What stands behind the fences is in
 * the building data; where the sites are comes from pipeline/changes.json (with sources) through sitesData.ts.
 *
 * Everything of one site is one mesh in one shared vertex-colour material, drawn within FENCE_FAR, or from
 * anywhere if it has a crane. Fences follow the ground in short panels, leave out stretches where a building already
 * closes the site, and can be climbed over.
 */
import * as THREE from 'three';
import type { Building, XZ } from '../data/types';
import type { Collider } from '../engine/types';
import { hash1, linearRGB } from './glsl';
import { pointInPolygon } from './grove';
import { SITES, type BuildingSite } from './sitesData';

/** Fences are drawn within this distance of the camera (metres from the site's middle, beyond its radius). */
export const FENCE_FAR = 450;
const PANEL = 2.6;
const FENCE_H = 2.1;
/** ISO containers: 2.44 m wide, 2.59 m high, 12.19 or 6.06 m long. */
const BOX_W = 2.44, BOX_H = 2.59, BOX_LONG = 12.19, BOX_SHORT = 6.06;

const GALV = 0x8d9296, CONCRETE = 0xa7a39a, STEEL = 0x4a4d50, GLASS = 0x2c3840;
/** Paint of the containers round People's Park: weathered ochre, some tan and brown (aerial photos, October 2026). */
const BOX_PAINT = [0xa97f45, 0xa97f45, 0xb39473, 0xa97f45, 0x7d4f3a];
/** Towards the streets they are all painted dark brown (Berkeleyside's photo from Dwight and Bowditch, September 2026). */
const BOX_STREET = 0x75645a;

type V3 = readonly [number, number, number];

/** Grows one triangle soup of skewed boxes. */
export class Boxes {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];

  /** Box round `c` with half axes a, b, d (they may be skewed); without its two a-ends if `open`. */
  add(c: V3, a: V3, b: V3, d: V3, hex: number, shade = 1, open = false, /** Other paint on the faces that do not look up or along `in`. */ outer?: { in: V3; hex: number }): void {
    if (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0]) < 0) [b, d] = [d, b];
    const paint = linearRGB(hex), other = outer ? linearRGB(outer.hex) : paint;
    const face = (n: V3, u: V3, v: V3) => {
      const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
      const l = Math.hypot(nx, ny, nz) || 1;
      const [r, g, bl] = outer && ny < 0.5 * l && nx * outer.in[0] + nz * outer.in[2] < 0.5 * l ? other : paint;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        this.pos.push(c[0] + n[0] + u[0] * s + v[0] * t, c[1] + n[1] + u[1] * s + v[1] * t, c[2] + n[2] + u[2] * s + v[2] * t);
        this.nor.push(nx / l, ny / l, nz / l);
        this.col.push(r * shade, g * shade, bl * shade);
      }
    };
    const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
    if (!open) { face(a, b, d); face(neg(a), d, b); }
    face(b, d, a); face(neg(b), a, d);
    face(d, a, b); face(neg(d), b, a);
  }

  /** Square bar of half width w from p to q (no end caps). */
  bar(p: V3, q: V3, w: number, hex: number, shade = 1): void {
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-3) return;
    // u across and level, v = u x axis
    const flat = Math.hypot(dx, dz);
    const u: V3 = flat < 1e-3 * l ? [w, 0, 0] : [(dz / flat) * w, 0, (-dx / flat) * w];
    const ax: V3 = [dx / 2, dy / 2, dz / 2];
    const k = 1 / (l / 2);
    const v: V3 = [(ax[1] * u[2] - ax[2] * u[1]) * k, (ax[2] * u[0] - ax[0] * u[2]) * k, (ax[0] * u[1] - ax[1] * u[0]) * k];
    this.add([p[0] + dx / 2, p[1] + dy / 2, p[2] + dz / 2], ax, u, v, hex, shade, true);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Stretches of a closed ring, `step` long at most, that `free` leaves over. */
export function fenceRuns(ring: readonly (readonly [number, number])[], step: number, free: (x: number, z: number) => boolean): [XZ, XZ][] {
  const out: [XZ, XZ][] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / step - 0.05));
    if (len < 0.2) return;
    for (let k = 0; k < n; k++) {
      const at = (t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const m = at((k + 0.5) / n);
      if (free(m[0], m[1])) out.push([at(k / n), at((k + 1) / n)]);
    }
  });
  return out;
}

/** +1 when the inside of a ring lies on the (-dz, dx) side of its edges, else -1. */
function insideSign(ring: readonly (readonly [number, number])[]): number {
  let s = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; s += a[0] * b[1] - b[0] * a[1]; });
  return Math.sign(s) || 1;
}

type Ground = (x: number, z: number) => number;

function fence(site: BuildingSite, out: Boxes, cols: Collider[], y: Ground, free: (x: number, z: number) => boolean): void {
  const screened = site.fence === 'screened';
  const runs = fenceRuns(site.outline, PANEL, free);
  let last: XZ | null = null;
  runs.forEach(([a, b], i) => {
    const ya = y(a[0], a[1]), yb = y(b[0], b[1]);
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const post = (p: XZ, py: number) => out.bar([p[0], py - 0.1, p[1]], [p[0], py + FENCE_H + 0.12, p[1]], 0.03, GALV);
    if (!last || Math.hypot(last[0] - a[0], last[1] - a[1]) > 0.1) post(a, ya);
    post(b, yb);
    last = b;
    // the feet of temporary fence panels
    if (!screened) out.add([b[0], yb + 0.06, b[1]], [0.3, 0, 0], [0, 0.07, 0], [0, 0, 0.12], CONCRETE);
    const rail = (h: number, w: number) => out.bar([a[0], ya + h, a[1]], [b[0], yb + h, b[1]], w, GALV);
    rail(FENCE_H, 0.022);
    if (screened) {
      const mid = (ya + yb) / 2 + 0.08 + (FENCE_H - 0.14) / 2;
      // each screen hangs a little differently
      out.add([(a[0] + b[0]) / 2, mid, (a[1] + b[1]) / 2], [dx / 2, (yb - ya) / 2, dz / 2], [0, (FENCE_H - 0.14) / 2, 0],
        [(-dz / len) * 0.012, 0, (dx / len) * 0.012], site.screen, 0.86 + 0.28 * hash1(i * 13 + Math.round(a[0])));
    } else {
      rail(0.1, 0.018);
      for (const h of [0.5, 0.9, 1.3, 1.7]) rail(h, 0.006);
      for (let t = 1 / 6; t < 0.99; t += 1 / 6) {
        const x = a[0] + dx * t, z = a[1] + dz * t, h = ya + (yb - ya) * t;
        out.bar([x, h + 0.1, z], [x, h + FENCE_H, z], 0.006, GALV);
      }
    }
    const lo = Math.min(ya, yb) - 0.4, hi = Math.max(ya, yb) + FENCE_H;
    cols.push({ kind: 'box', center: [(a[0] + b[0]) / 2, (lo + hi) / 2, (a[1] + b[1]) / 2], half: [len / 2, (hi - lo) / 2, 0.1],
      yaw: Math.atan2(-dz, dx), climbable: true });
  });
}

/** Containers two high, long side to the street, standing just inside the outline. */
function containers(site: BuildingSite, out: Boxes, cols: Collider[], y: Ground, free: (x: number, z: number) => boolean): void {
  const sign = insideSign(site.outline);
  site.outline.forEach((a, i) => {
    const b = site.outline[(i + 1) % site.outline.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    const nx = -uz * sign, nz = ux * sign;
    let s = BOX_W + 0.3;
    for (let k = 0; s + BOX_SHORT < len; k++) {
      const L = s + BOX_LONG < len ? BOX_LONG : BOX_SHORT;
      const m = s + L / 2;
      s += L + 0.12;
      const x = a[0] + ux * m + nx * BOX_W / 2, z = a[1] + uz * m + nz * BOX_W / 2;
      if (![-0.5, 0, 0.5].every((t) => free(x + ux * L * t, z + uz * L * t) && free(x + ux * L * t + nx * 1.6, z + uz * L * t + nz * 1.6))) continue;
      const e = [-0.5, 0.5].map((t) => y(x + ux * L * t, z + uz * L * t));
      const base = Math.max(...e) - 0.05;
      for (let lv = 0; lv < 2; lv++) {
        const y0 = base + lv * BOX_H, paint = BOX_PAINT[Math.floor(hash1(i * 53 + k * 11 + lv * 5 + 1) * BOX_PAINT.length)], shade = 0.85 + 0.25 * hash1(i * 97 + k * 7 + lv + 3);
        const at = (u: number, h: number, v: number): V3 => [x + ux * u + nx * v, y0 + h, z + uz * u + nz * v];
        // the body in slices of two shades: at a few metres that reads as corrugated steel
        const street = { in: [nx, 0, nz] as V3, hex: BOX_STREET }, n = Math.round(L / 0.31), hu = (L / 2 - 0.06) / n;
        for (let q = 0; q < n; q++) {
          out.add(at((2 * q + 1 - n) * hu, BOX_H / 2, 0), [ux * hu, 0, uz * hu], [0, BOX_H / 2 - 0.03, 0],
            [nx * (BOX_W / 2 - 0.05), 0, nz * (BOX_W / 2 - 0.05)], paint, shade * (q % 2 ? 0.8 : 1), q > 0 && q < n - 1, street);
        }
        for (const v of [-1, 1]) {
          for (const h of [0.08, BOX_H - 0.07]) out.bar(at(-L / 2, h, v * (BOX_W / 2 - 0.04)), at(L / 2, h, v * (BOX_W / 2 - 0.04)), 0.07, v < 0 ? BOX_STREET : paint, shade * 0.8);
          for (const u of [-1, 1]) out.bar(at(u * (L / 2 - 0.07), 0, v * (BOX_W / 2 - 0.05)), at(u * (L / 2 - 0.07), BOX_H, v * (BOX_W / 2 - 0.05)), 0.08, v < 0 ? BOX_STREET : paint, shade * 0.8);
        }
      }
      const lo = Math.min(...e) - 0.4, hi = base + 2 * BOX_H;
      cols.push({ kind: 'box', center: [x, (lo + hi) / 2, z], half: [L / 2, (hi - lo) / 2, BOX_W / 2], yaw: Math.atan2(-uz, ux),
        climbable: true, walkableTop: true });
    }
  });
}

/** Tower crane: lattice mast, turntable with cab and counterweights, lattice jib (raised, or level on a hammerhead), hook. */
function crane(c: BuildingSite['cranes'][number], out: Boxes, cols: Collider[], y: Ground): void {
  const { x: cx, z: cz, h: top, color: hex } = c;
  const g = y(cx, cz);
  const [heading, jib, slope] = c.jib;
  const yaw = ((heading - 90) * Math.PI) / 180;
  const f: V3 = [Math.cos(yaw), 0, Math.sin(yaw)], r: V3 = [-f[2], 0, f[0]];
  const up = Math.sin((slope * Math.PI) / 180), along = Math.cos((slope * Math.PI) / 180);
  const level = slope < 10;
  const deck = g + top - (level ? 6.5 : jib * up + 1.2);
  const at = (u: number, h: number, v: number): V3 => [cx + f[0] * u + r[0] * v, h, cz + f[2] * u + r[2] * v];
  const w = 0.95;
  // mast
  out.add([cx, g + 0.3, cz], [2.6, 0, 0], [0, 0.5, 0], [0, 0, 2.6], CONCRETE);
  for (const [a, b] of [[-w, -w], [w, -w], [w, w], [-w, w]]) out.bar(at(a, g, b), at(a, deck, b), 0.1, hex);
  const n = Math.max(3, Math.round((deck - g) / 2));
  for (let k = 0; k < n; k++) {
    const h0 = g + ((deck - g) * k) / n, h1 = g + ((deck - g) * (k + 1)) / n, s = k % 2 ? 1 : -1;
    for (const v of [-w, w]) {
      out.bar(at(-w, h1, v), at(w, h1, v), 0.05, hex);
      out.bar(at(v, h1, -w), at(v, h1, w), 0.05, hex);
      out.bar(at(-w * s, h0, v), at(w * s, h1, v), 0.045, hex);
      out.bar(at(v, h0, -w * s), at(v, h1, w * s), 0.045, hex);
    }
  }
  // turntable, machinery deck, ballast, cab, A-frame
  const box = (u: number, h: number, v: number, hu: number, hh: number, hv: number, c: number, shade = 1) =>
    out.add(at(u, h, v), [f[0] * hu, 0, f[2] * hu], [0, hh, 0], [r[0] * hv, 0, r[2] * hv], c, shade);
  box(0, deck + 0.3, 0, 1.3, 0.35, 1.3, STEEL);
  const back = level ? 13 : 6.2; // the counter-jib is long on a hammerhead
  box((2 - back - 1) / 2, deck + 0.8, 0, (back + 3) / 2, 0.18, 1.2, hex, 0.9);
  box(-back + 2.8, deck + 1.7, 0, 1.5, 0.75, 0.9, STEEL);
  box(-back, deck + 0.9, 0, 0.9, 1.5, 1.35, CONCRETE);
  box(1.2, deck + 1.9, 1.9, 0.95, 1.05, 0.7, hex);
  box(1.75, deck + 2.15, 1.9, 0.45, 0.6, 0.72, GLASS);
  const peak = deck + (level ? 6.5 : 8.2), head = level ? 0 : -2.2;
  for (const v of [-0.8, 0.8]) {
    out.bar(at(0.9, deck + 0.9, v), at(head, peak, v * 0.4), 0.1, hex);
    out.bar(at(-back, deck + 0.9, v), at(head, peak, v * 0.4), 0.07, hex);
  }
  // jib: three chords, laced
  const J = (s: number, h: number, v: number): V3 => at(1.4 + s * along - h * up, deck + 1.2 + s * up + h * along, v);
  const m = Math.round(jib / 2.2);
  for (let k = 0; k < m; k++) {
    const s0 = (jib * k) / m, s1 = (jib * (k + 1)) / m;
    const th = (s: number) => 1.25 * Math.min(1, 0.25 + s / 4, 0.3 + (jib - s) / 5), wd = (s: number) => 0.6 * Math.min(1, 0.6 + (jib - s) / 8);
    for (const v of [-1, 1]) {
      out.bar(J(s0, 0, v * wd(s0)), J(s1, 0, v * wd(s1)), 0.07, hex);
      out.bar(J(s0, 0, v * wd(s0)), J((s0 + s1) / 2, th((s0 + s1) / 2), 0), 0.04, hex);
      out.bar(J((s0 + s1) / 2, th((s0 + s1) / 2), 0), J(s1, 0, v * wd(s1)), 0.04, hex);
    }
    out.bar(J(s0, 0, -wd(s0)), J(s0, 0, wd(s0)), 0.04, hex);
    if (k + 1 < m) out.bar(J((s0 + s1) / 2, th((s0 + s1) / 2), 0), J(s1 + (s1 - s0) / 2, th(s1 + (s1 - s0) / 2), 0), 0.07, hex);
  }
  // ropes that hold the jib, hook
  const tip = J(level ? jib * 0.7 : jib, 0, 0);
  for (const v of [-0.3, 0.3]) for (const q of level ? [0.4, 0.8] : [0.9]) out.bar(at(head, peak, v), J(jib * q, 1, v), level ? 0.05 : 0.025, STEEL);
  const hook = g + (tip[1] - g) * 0.45;
  for (const v of [-0.15, 0.15]) out.bar([tip[0] + r[0] * v, tip[1], tip[2] + r[2] * v], [tip[0] + r[0] * v, hook, tip[2] + r[2] * v], 0.02, STEEL);
  out.add([tip[0], hook - 0.5, tip[2]], [0.3, 0, 0], [0, 0.5, 0], [0, 0, 0.2], hex);
  cols.push({ kind: 'box', center: [cx, (g + deck) / 2, cz], half: [w + 0.1, (deck - g) / 2 + 0.3, w + 0.1], yaw: -yaw, climbable: true, walkableTop: true });
}

export interface SitesView {
  group: THREE.Group;
  colliders: Collider[];
  update(camera: THREE.Camera): void;
  dispose(): void;
}

/** Is (x, z) clear of every building (0.4 m to spare)? Only the buildings near `ring` are looked at. */
function clearOf(ring: readonly (readonly [number, number])[], buildings: readonly Building[]): (x: number, z: number) => boolean {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2, z0 = Math.min(...zs) - 2, z1 = Math.max(...zs) + 2;
  const near = buildings.map((b) => b.footprint).filter((f) => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const [x, z] of f) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); }
    return a < x1 && b > x0 && c < z1 && d > z0;
  });
  const o = 0.4;
  return (x, z) => !near.some((f) => pointInPolygon(x, z, f) || pointInPolygon(x + o, z, f) || pointInPolygon(x - o, z, f)
    || pointInPolygon(x, z + o, f) || pointInPolygon(x, z - o, f));
}

export function createSites(buildings: readonly Building[], heightAt: Ground, sites: readonly BuildingSite[] = SITES): SitesView {
  const group = new THREE.Group();
  group.name = 'building sites';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
  mat.name = 'building sites';
  const colliders: Collider[] = [];
  const meshes: { mesh: THREE.Mesh; far: number }[] = [];
  const put = (b: Boxes, name: string, far: number) => {
    if (!b.pos.length) return;
    const mesh = new THREE.Mesh(b.geometry(), mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    meshes.push({ mesh, far });
  };
  for (const s of sites) {
    const round = new Boxes(), cranes = new Boxes();
    const free = clearOf(s.outline, buildings);
    if (s.fence === 'containers') containers(s, round, colliders, heightAt, free);
    else fence(s, round, colliders, heightAt, free);
    for (const c of s.cranes) crane(c, cranes, colliders, heightAt);
    put(round, `site ${s.id}`, FENCE_FAR);
    put(cranes, `cranes ${s.id}`, Infinity);
  }
  return {
    group,
    colliders,
    update(camera) {
      for (const { mesh, far } of meshes) {
        const s = mesh.geometry.boundingSphere!;
        mesh.visible = camera.position.distanceTo(s.center) < far + s.radius;
      }
    },
    dispose() {
      for (const { mesh } of meshes) mesh.geometry.dispose();
      mat.dispose();
    },
  };
}
