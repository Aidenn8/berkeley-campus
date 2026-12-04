/**
 * Playing fields on garage roofs: Maxwell Field over the Stadium Parking Garage (a 90 yd football field with lacrosse
 * arcs) and the blue-green hockey pitch with its slate blue border over the Underhill garage.
 * Lines and colours measured on the 2022 NAIP aerial and a March 2026 satellite picture; the decks are level with the
 * walls' eaves there (lidar: 124.1 and 93.0 m). The mascot painted on Maxwell's centre circle is left out.
 */
import * as THREE from 'three';
import type { Building } from '../data/types';
import { SURFACE_COLORS } from './surface';

type ST = readonly [number, number];

interface FieldPlan {
  /** OSM id of the garage. */
  building: string;
  /** Centre of the markings, world x and z, and the direction of the long side (unit). */
  x: number; z: number; ux: number; uz: number;
  /** Surfaces, outermost first: [s, t] along and across the field, m. */
  areas: { color: number; ring: ST[] }[];
  /** Painted lines: polyline in [s, t], width. */
  lines: { color: number; pts: ST[]; w: number }[];
}

const WHITE = 0xe4e6dd, GOLD = 0xc7a64a, YD = 0.9144;
const rect = (a: number, b: number, c: number, d: number): ST[] => [[a, c], [b, c], [b, d], [a, d]];
const closed = (r: ST[]): ST[] => [...r, r[0]];
function arc(cs: number, ct: number, r: number, from: number, to: number): ST[] {
  const n = Math.max(6, Math.ceil((Math.abs(to - from) * r) / 1.2)), out: ST[] = [];
  for (let i = 0; i <= n; i++) { const a = from + ((to - from) * i) / n; out.push([cs + Math.cos(a) * r, ct + Math.sin(a) * r]); }
  return out;
}

/** Strokes of the digits 0-4 in a 1 x 2 box (seven-segment, the way yard numbers read from the side of the field). */
const DIGIT: Record<string, ST[][]> = {
  0: [closed([[0, 0], [1, 0], [1, 2], [0, 2]])], 1: [[[0.5, 0], [0.5, 2]]], 2: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [1, 2]]],
  3: [[[0, 0], [1, 0], [1, 2], [0, 2]], [[0.1, 1], [1, 1]]], 4: [[[0, 0], [0, 1], [1, 1]], [[1, 0], [1, 2]]],
};

function maxwell(): FieldPlan {
  const lines: FieldPlan['lines'] = [], half = 53.333 / 2 * YD, goal = 45 * YD, end = goal + 10 * YD;
  const line = (pts: ST[], w = 0.1, color = WHITE) => lines.push({ color, pts, w });
  line(closed(rect(-end, end, -half, half)), 0.12);
  for (let y = -45; y <= 45; y += 5) line([[y * YD, -half], [y * YD, half]], Math.abs(y) === 45 ? 0.2 : 0.1);
  for (let y = -44; y < 45; y++) if (y % 5) for (const t of [-half + 0.6, -6.6, 6.0, half - 1.2]) line([[y * YD, t], [y * YD, t + 0.6]]);
  // yard numbers 10 20 30 40 | 40 30 20 10, read from the nearer side line
  [10, 20, 30, 40, 40, 30, 20, 10].forEach((n, i) => {
    const s = (-35 + 10 * i) * YD;
    for (const side of [-1, 1]) [...String(n)].forEach((ch, k) => {
      const ox = (k ? 0.25 : -1.25) * 1.1;
      for (const st of DIGIT[ch]) line(st.map(([a, b]): ST => [s + side * (ox + a * 1.1), side * (16.8 + (b - 1) * 0.9)]), 0.28);
    });
  });
  line(arc(0, 0, 8.9, 0, 2 * Math.PI), 0.1, GOLD);
  for (const e of [-1, 1]) for (const r of [10.6, 14.3]) line(arc(e * goal, 0, r, e > 0 ? Math.PI / 2 : -Math.PI / 2, e > 0 ? 1.5 * Math.PI : Math.PI / 2), 0.1, GOLD);
  // Garage outline in field axes, 0.5 m inside its parapet.
  const ring: ST[] = [[-55.3, -27.2], [59.8, -27.6], [60.3, 27.2], [-57.1, 28.6], [-57.5, -21.9]];
  return { building: 'w1013176600', x: 438.4, z: -35.2, ux: 0.6452, uz: 0.764, areas: [{ color: SURFACE_COLORS.turf, ring }], lines };
}

function underhill(): FieldPlan {
  const lines: FieldPlan['lines'] = [], L = 44.8, W = 27.7;
  const line = (pts: ST[]) => lines.push({ color: WHITE, pts, w: 0.1 });
  line(closed(rect(-L, L, -W, W)));
  for (const s of [-22.4, 0, 22.4]) line([[s, -W], [s, W]]);
  // Shooting circles: quarter circles of 14.63 m round the goal posts, joined by a straight line.
  for (const e of [-1, 1]) {
    const q = arc(0, 0, 14.63, 0, Math.PI / 2).map(([a, b]): ST => [e * (L - a), 1.83 + b]);
    line([...q].reverse().concat(q.map(([a, b]): ST => [a, -b])));
  }
  return {
    building: 'w109192577', x: 262.6, z: 568.2, ux: 0.9854, uz: -0.1703,
    areas: [{ color: 0x47536b, ring: rect(-47.6, 46.4, -33.4, 30.0) }, { color: SURFACE_COLORS.aqua, ring: rect(-L, L, -W, W) }], lines,
  };
}

export const ROOF_FIELDS: readonly FieldPlan[] = [maxwell(), underhill()];

const toWorld = (f: FieldPlan, [s, t]: ST): [number, number] => [f.x + s * f.ux - t * f.uz, f.z + s * f.uz + t * f.ux];

/** The field's outline in world x, z. */
export const fieldOutline = (f: FieldPlan): [number, number][] => f.areas[0].ring.map((p) => toWorld(f, p));

/** On one of the fields (within `grow` metres of its outermost surface)? Roof plant from the survey there is people and goals. */
export function onRoofField(x: number, z: number, grow = 0.5): boolean {
  return ROOF_FIELDS.some((f) => {
    const dx = x - f.x, dz = z - f.z, s = dx * f.ux + dz * f.uz, t = -dx * f.uz + dz * f.ux;
    const r = f.areas[0].ring;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const [a, b] of r) { s0 = Math.min(s0, a); s1 = Math.max(s1, a); t0 = Math.min(t0, b); t1 = Math.max(t1, b); }
    return s > s0 - grow && s < s1 + grow && t > t0 - grow && t < t1 + grow;
  });
}

/**
 * One mesh with both fields laid on their garages' roofs; null when the data has neither garage. Takes the survey's roof
 * units that stand on them out of `world`.
 */
export function createRoofFields(world: { buildings: readonly Building[]; roofUnits?: { x: number; z: number }[] }): THREE.Mesh | null {
  const { buildings } = world;
  if (world.roofUnits) world.roofUnits = world.roofUnits.filter((u) => !onRoofField(u.x, u.z));
  // Three layers a few millimetres apart (feet stand on the roof itself), kept apart at a distance by polygon offset.
  const pos: number[] = [], col: number[] = [], layers: number[][] = [[], [], []], c = new THREE.Color();
  const vert = (f: FieldPlan, p: ST, y: number) => { const [x, z] = toWorld(f, p); pos.push(x, y, z); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  for (const f of ROOF_FIELDS) {
    const b = buildings.find((q) => q.id === f.building);
    if (!b) continue;
    f.areas.forEach((a, i) => {
      c.setHex(a.color);
      const at = pos.length / 3, y = b.eave + 0.015 + 0.005 * i, index = layers[i];
      for (const p of a.ring) vert(f, p, y);
      // up-facing: x east, z south, so the ring as listed runs clockwise seen from above
      for (const [i0, i1, i2] of THREE.ShapeUtils.triangulateShape(a.ring.map(([s, t]) => new THREE.Vector2(s, t)), [])) index.push(at + i0, at + i2, at + i1);
    });
    const y = b.eave + 0.025, index = layers[2];
    for (const l of f.lines) {
      c.setHex(l.color);
      const n = l.pts.length, loop = n > 2 && Math.hypot(l.pts[0][0] - l.pts[n - 1][0], l.pts[0][1] - l.pts[n - 1][1]) < 1e-6;
      const at = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const prev = l.pts[i > 0 ? i - 1 : loop ? n - 2 : 0], next = l.pts[i < n - 1 ? i + 1 : loop ? 1 : n - 1], p = l.pts[i];
        const d = (u: ST, v: ST): ST => { const k = Math.hypot(v[0] - u[0], v[1] - u[1]); return k > 1e-9 ? [(v[0] - u[0]) / k, (v[1] - u[1]) / k] : [0, 0]; };
        const d0 = d(prev, p), d1 = d(p, next), m = [d0[0] + d1[0], d0[1] + d1[1]], k = Math.hypot(m[0], m[1]) || 1;
        const nx = -m[1] / k, ny = m[0] / k, e = d1[0] || d1[1] ? d1 : d0, w = l.w / 2 / Math.max(0.5, Math.abs(nx * -e[1] + ny * e[0]));
        vert(f, [p[0] - nx * w, p[1] - ny * w], y); vert(f, [p[0] + nx * w, p[1] + ny * w], y);
        if (i) { const q = at + 2 * i; index.push(q - 2, q - 1, q, q - 1, q + 1, q); }
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(layers.flat());
  let at = 0;
  layers.forEach((l, i) => { g.addGroup(at, l.length, i); at += l.length; });
  const mesh = new THREE.Mesh(g, layers.map((_, i) => new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -2 - 2 * i,
  })));
  mesh.name = 'roof fields';
  mesh.receiveShadow = true;
  return mesh;
}
