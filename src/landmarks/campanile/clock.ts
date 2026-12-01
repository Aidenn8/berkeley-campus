/**
 * The four clock dials: cast bronze Roman numerals set radially into the granite panel (no painted dial,
 * as on the real tower) and two hands per face that follow Berkeley time.
 */
import * as THREE from 'three';
import { CLOCK, shaftHw } from './dims';
import { F, type MeshBuilder, type V3 } from './geo';

/** Surface of the recessed shaft panel at height y (distance out from the axis). */
export const panelD = (y: number) => shaftHw(y) - 0.11;

const NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const W = { I: 0.09, V: 0.34, X: 0.34 } as const;
const GAP = 0.06, STROKE = 0.072, RELIEF = 0.08;

/** A flat stroke in clock-plane coordinates (u, y), extruded out of the wall by RELIEF. */
function stroke(m: MeshBuilder, k: number, a: [number, number], b: [number, number], w: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  const px = (-dy / l) * (w / 2), py = (dx / l) * (w / 2);
  const c: [number, number][] = [[a[0] - px, a[1] - py], [b[0] - px, b[1] - py], [b[0] + px, b[1] + py], [a[0] + px, a[1] + py]];
  // keep the corners counter-clockwise in (u, y)
  const area = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[2][0] - c[0][0]) * (c[1][1] - c[0][1]);
  if (area < 0) c.reverse();
  const front = (q: [number, number]) => F(k, q[0], q[1], panelD(q[1]) + RELIEF);
  const back = (q: [number, number]) => F(k, q[0], q[1], panelD(q[1]) - 0.02);
  m.quad(front(c[0]), front(c[1]), front(c[2]), front(c[3]));
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4];
    m.quad(back(p), back(q), front(q), front(p));
  }
}

/** Numerals and the centre boss for face k. */
export function buildDial(m: MeshBuilder, k: number, uc = 0): void {
  m.color(0x485a4e, 1);
  const H = CLOCK.numeralH;
  NUMERALS.forEach((txt, i) => {
    const th = (i / 12) * Math.PI * 2;
    const ru = Math.sin(th), ry = Math.cos(th); // outward
    const tu = Math.cos(th), ty = -Math.sin(th); // to the right when read from outside the dial
    const widths = [...txt].map((ch) => W[ch as keyof typeof W]);
    const total = widths.reduce((a, b) => a + b, 0) + GAP * (txt.length - 1);
    const at = (p: number, q: number): [number, number] => [
      uc + ru * (CLOCK.numeralR + q) + tu * p,
      CLOCK.y + ry * (CLOCK.numeralR + q) + ty * p,
    ];
    let x = -total / 2;
    [...txt].forEach((ch, j) => {
      const w = widths[j], c = x + w / 2;
      if (ch === 'I') stroke(m, k, at(c, -H / 2), at(c, H / 2), STROKE);
      else if (ch === 'V') {
        stroke(m, k, at(c, -H / 2), at(c - w / 2 + 0.04, H / 2), STROKE * 0.95);
        stroke(m, k, at(c, -H / 2), at(c + w / 2 - 0.04, H / 2), STROKE * 0.7);
      } else {
        stroke(m, k, at(c - w / 2 + 0.03, -H / 2), at(c + w / 2 - 0.03, H / 2), STROKE * 0.95);
        stroke(m, k, at(c + w / 2 - 0.03, -H / 2), at(c - w / 2 + 0.03, H / 2), STROKE * 0.7);
      }
      x += w + GAP;
    });
    // serif bars top and bottom
    stroke(m, k, at(-total / 2 - 0.03, H / 2 - 0.025), at(total / 2 + 0.03, H / 2 - 0.025), 0.05);
    stroke(m, k, at(-total / 2 - 0.03, -H / 2 + 0.025), at(total / 2 + 0.03, -H / 2 + 0.025), 0.05);
  });
  // minute marks: short bronze dashes just inside the numerals' outer edge
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) continue;
    const th = (i / 60) * Math.PI * 2, r0 = CLOCK.numeralR + H / 2 - 0.08, r1 = r0 + 0.1;
    stroke(m, k, [uc + Math.sin(th) * r0, CLOCK.y + Math.cos(th) * r0], [uc + Math.sin(th) * r1, CLOCK.y + Math.cos(th) * r1], 0.035);
  }
  // centre boss
  m.color(0x2c3530, 1);
  const d = panelD(CLOCK.y);
  for (let i = 0; i < 10; i++) {
    const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2;
    const P = (r: number, a: number, dd: number) => F(k, uc + r * Math.cos(a), CLOCK.y + r * Math.sin(a), dd);
    m.tri(P(0, 0, d + 0.3), P(0.17, a0, d + 0.26), P(0.17, a1, d + 0.26));
    m.quad(P(0.17, a0, d + 0.26), P(0.17, a0, d - 0.01), P(0.17, a1, d - 0.01), P(0.17, a1, d + 0.26));
  }
}

// ---------------------------------------------------------------------------------------------- hands

/** Triangles in hand space: a = along the hand from the centre, b = to its right, t = out of the wall. */
interface HandTris { pos: number[]; nor: number[] }

function extrude(out: HandTris, poly: [number, number][], t0: number, t1: number): void {
  const push = (p: V3, n: V3) => {
    out.pos.push(...p);
    out.nor.push(...n);
  };
  // front (fan; polygons are convex and counter-clockwise in (b, a))
  for (let i = 1; i + 1 < poly.length; i++) {
    for (const q of [poly[0], poly[i], poly[i + 1]]) push([q[0], q[1], t1], [0, 0, 1]);
  }
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey) || 1;
    const n: V3 = [ey / l, -ex / l, 0];
    for (const v of [[p, t0], [q, t0], [q, t1], [p, t0], [q, t1], [p, t1]] as const) push([v[0][0], v[0][1], v[1]], n);
  }
}

function disc(cx: number, cy: number, r: number, n = 10): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  });
}

/** (b, a) polygons for each hand, counter-clockwise. */
function handShapes(kind: 'minute' | 'hour'): [number, number][][] {
  if (kind === 'minute') {
    return [
      [[-0.055, -0.5], [0.055, -0.5], [0.045, 2.0], [-0.045, 2.0]],
      [[-0.085, 2.0], [0.085, 2.0], [0, 2.42]],
      disc(0, -0.45, 0.15),
    ];
  }
  return [
    [[-0.075, -0.38], [0.075, -0.38], [0.065, 1.2], [-0.065, 1.2]],
    disc(0, 1.2, 0.19),
    [[-0.09, 1.33], [0.09, 1.33], [0, 1.66]],
    disc(0, -0.34, 0.14),
  ];
}

export interface Hands {
  mesh: THREE.Mesh;
  /** Sets the hands for a Berkeley local time in hours [0, 24). */
  set(hours: number): void;
}

export function createHands(material: THREE.Material, faces: number[], uc = 0): Hands {
  const tmpl: Record<'minute' | 'hour', HandTris> = { minute: { pos: [], nor: [] }, hour: { pos: [], nor: [] } };
  for (const p of handShapes('minute')) extrude(tmpl.minute, p, 0.17, 0.23);
  for (const p of handShapes('hour')) extrude(tmpl.hour, p, 0.1, 0.16);
  const perFace = (tmpl.minute.pos.length + tmpl.hour.pos.length) / 3;
  const n = perFace * faces.length;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), glow = new Float32Array(n);
  const c = new THREE.Color(0x3a473f);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  const geo = new THREE.BufferGeometry();
  // Rewritten whenever the hands move.
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'campanile-hands';
  const d0 = panelD(CLOCK.y);
  let last = NaN;

  const set = (hours: number) => {
    const h = ((hours % 24) + 24) % 24;
    if (Math.abs(h - last) < 1 / 3600) return; // once a second is plenty
    last = h;
    const ang = { hour: ((h % 12) / 12) * Math.PI * 2, minute: ((h * 60) % 60) / 60 * Math.PI * 2 };
    let o = 0;
    for (const k of faces) {
      for (const kind of ['hour', 'minute'] as const) {
        const t = tmpl[kind], s = Math.sin(ang[kind]), co = Math.cos(ang[kind]);
        for (let i = 0; i < t.pos.length; i += 3) {
          const b = t.pos[i], a = t.pos[i + 1], tt = t.pos[i + 2];
          const u = uc + a * s + b * co, y = CLOCK.y + a * co - b * s;
          const P = F(k, u, y, d0 + tt);
          pos[o] = P[0]; pos[o + 1] = P[1]; pos[o + 2] = P[2];
          const nb = t.nor[i], na = t.nor[i + 1], nt = t.nor[i + 2];
          const N = F(k, na * s + nb * co, na * co - nb * s, nt);
          nor[o] = N[0]; nor[o + 1] = N[1]; nor[o + 2] = N[2];
          o += 3;
        }
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    geo.computeBoundingSphere();
  };
  set(10 + 10 / 60);
  return { mesh, set };
}
