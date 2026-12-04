/** The stage of 1903: platform, high back wall with engaged Doric columns, two side wings and square end piers. Heights over the sea. */
import type { Collider } from '../../engine/types';
import type { HallKit, V3 } from '../halls/kit';
import type { P2 } from '../memorial-stadium/kit';

export const O: P2 = [306.1, -179.3];
export const U: P2 = [0.6145, 0.789]; // along the stage wall, toward the south-east wing
export const V: P2 = [0.789, -0.6145]; // toward the audience (north-east)
const YAW = Math.atan2(U[1], U[0]);
export const CLEAR = 0.12;

const C = { wall: 0xa9a191, wallShade: 0x988f7e, column: 0xcfc8b8, trim: 0xc9c2b2, dark: 0x2b2b2d, stage: 0x8f887c };

/** World point from stage coordinates (u along the wall, y up, v toward the seats). */
const W = (u: number, y: number, v: number): V3 => [O[0] + u * U[0] + v * V[0], y, O[1] + u * U[1] + v * V[1]];
export const W2 = (u: number, v: number): P2 => [O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1]];

/** Boxes and cylinders in world coordinates for the kit. */
class Pen {
  constructor(readonly k: HallKit) {}
  box(x: number, z: number, y0: number, y1: number, hx: number, hz: number, _yaw: number, color: number, _skip = true, top = color): void {
    const { frame } = this.k, [u, v] = frame.uv(x, z), b = frame.base;
    this.k.box('stone', u - hx, u + hx, y0 - b, y1 - b, v - hz, v + hz, color, 'bt');
    this.k.upPoly('stone', [[u - hx, y1 - b, v - hz], [u - hx, y1 - b, v + hz], [u + hx, y1 - b, v + hz], [u + hx, y1 - b, v - hz]], top);
  }
  cylinder(x: number, z: number, y0: number, y1: number, r: number, seg: number, color: number, _cap = true, r1 = r): void {
    const { frame } = this.k, [u, v] = frame.uv(x, z);
    this.k.column('stone', u, v, y0 - frame.base, y1 - frame.base, r, r1, color, seg);
  }
}

/** Stage, the high back wall with engaged Doric columns, the two side wings and the square end piers. */
export function buildStage(k: HallKit, collide: ((c: Collider) => void) | null, hUV: (u: number, v: number) => number): void {
  const m = new Pen(k), yo = hUV(0, 0);
  const ys = Math.max(122.82, hUV(0, -13) + CLEAR); // stage floor
  const TOPY = ys + 12.7; // entablature top (lidar 135.5 m)
  const PIERY = TOPY + 0.6;
  const VF = -17.6, VB = -22.5; // back wall front / back faces
  const UI = 19.75, UO = 23.75; // wing inner / outer faces
  const VSTAGE = -9.1; // stage front
  const VPIER0 = -10.4, VPIER1 = -7.8;
  const DADO = ys + 2.0, CAP = ys + 9.45, ARCH0 = ys + 9.75;
  const box = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, color: number, top = color) => {
    const c = W((u0 + u1) / 2, 0, (v0 + v1) / 2);
    m.box(c[0], c[2], y0, y1, Math.abs(u1 - u0) / 2, Math.abs(v1 - v0) / 2, YAW, color, true, top);
  };
  const back = (u: number) => hUV(u, VB - 1) - 0.3;
  const gMin = Math.min(back(-UO), back(0), back(UO), yo) - 0.3;

  // Stage platform and its front wall.
  box(-UI, UI, VF, VSTAGE, yo - 0.3, ys, C.wallShade, C.stage);
  collide?.({ kind: 'prism', polygon: [W2(-UI, VF), W2(UI, VF), W2(UI, VSTAGE), W2(-UI, VSTAGE)], yMin: yo - 1, yMax: ys, walkableTop: true });
  // Back wall (solid), wings, end piers with a low attic.
  box(-UO, UO, VB, VF, gMin, TOPY, C.wall, C.wallShade);
  for (const s of [-1, 1]) {
    box(s * UI, s * UO, VF, VPIER0, gMin, TOPY, C.wall, C.wallShade);
    box(s * (UI - 0.4), s * (UO + 0.3), VPIER0, VPIER1, gMin, PIERY, C.wall, C.wallShade);
    box(s * (UI - 0.6), s * (UO + 0.5), VPIER0 - 0.2, VPIER1 + 0.2, TOPY - 2.2, TOPY - 1.5, C.trim); // pier cap band
  }
  const prism = (u0: number, u1: number, v0: number, v1: number, y1: number) =>
    collide?.({ kind: 'prism', polygon: [W2(u0, v0), W2(u1, v0), W2(u1, v1), W2(u0, v1)], yMin: gMin - 1, yMax: y1, walkableTop: true });
  prism(-UO, UO, VB, VF, TOPY);
  for (const s of [-1, 1]) {
    prism(Math.min(s * UI, s * UO), Math.max(s * UI, s * UO), VF, VPIER0, TOPY);
    prism(Math.min(s * (UI - 0.4), s * (UO + 0.3)), Math.max(s * (UI - 0.4), s * (UO + 0.3)), VPIER0, VPIER1, PIERY);
  }

  // Dado (tall plinth) along the three stage walls.
  box(-UI, UI, VF, VF + 0.35, ys, DADO, C.wallShade, C.trim);
  for (const s of [-1, 1]) box(s * UI, s * (UI - 0.35), VF + 0.35, VPIER0, ys, DADO, C.wallShade, C.trim);

  // Engaged Doric columns: back wall 6 per side of the central door plus a corner column, two on each wing.
  const column = (u: number, v: number) => {
    const p = W(u, 0, v);
    m.cylinder(p[0], p[2], DADO, CAP, 0.56, k.detail ? 6 : 12, C.column, false, 0.48);
    m.cylinder(p[0], p[2], CAP, CAP + 0.28, 0.5, k.detail ? 6 : 12, C.trim, false, 0.68); // echinus
    m.box(p[0], p[2], CAP + 0.28, ARCH0, 0.72, 0.72, YAW, C.trim); // abacus
  };
  const us = [2.6, 5.64, 8.68, 11.72, 14.76, 17.8, 19.15];
  for (const s of [-1, 1]) for (const u of us) column(s * u, VF + 0.05);
  for (const s of [-1, 1]) for (const v of [-15.0, -12.6]) column(s * (UI - 0.05), v);

  // Entablature: architrave, frieze with roundels, projecting cornice — on the back wall and both wings.
  const ent = (u0: number, u1: number, v0: number, v1: number, outU: number, outV: number) => {
    // (outU, outV) is the direction the face looks (toward the stage).
    const grow = (d: number) => [u0 + Math.min(0, outU * d), u1 + Math.max(0, outU * d), v0 + Math.min(0, outV * d), v1 + Math.max(0, outV * d)] as const;
    const [a0, a1, b0, b1] = grow(0.6);
    box(a0, a1, b0, b1, ARCH0, ARCH0 + 1.1, C.trim);
    const [c0, c1, d0, d1] = grow(0.35);
    box(c0, c1, d0, d1, ARCH0 + 1.1, ARCH0 + 2.15, C.wall);
    const [e0, e1, f0, f1] = grow(1.1);
    box(e0, e1, f0, f1, ARCH0 + 2.15, TOPY, C.trim);
  };
  ent(-UI, UI, VF - 0.01, VF, 0, 1);
  for (const s of [-1, 1]) ent(Math.min(s * UI, s * (UI + 0.01)), Math.max(s * UI, s * (UI + 0.01)), VF, VPIER0, -s, 0);
  // Roundels in the frieze, one over each column bay.
  if (k.detail < 2) for (const s of [-1, 1]) {
    for (let k = 0; k < us.length - 1; k++) {
      const u = s * (us[k] + us[k + 1]) / 2;
      const p = W(u, 0, VF + 0.4);
      m.cylinder(p[0], p[2], ARCH0 + 1.25, ARCH0 + 2.0, 0.36, 8, C.wallShade, true);
    }
  }

  // Central doorway in an aedicule, side doors.
  box(-1.3, 1.3, VF - 0.3, VF + 0.06, ys, ys + 5.4, C.dark);
  box(-2.1, -1.3, VF, VF + 0.5, ys, ys + 6.2, C.trim);
  box(1.3, 2.1, VF, VF + 0.5, ys, ys + 6.2, C.trim);
  box(-2.5, 2.5, VF, VF + 0.85, ys + 6.2, ys + 6.9, C.trim);
  box(-2.8, 2.8, VF, VF + 1.0, ys + 6.9, ys + 7.25, C.trim);
  for (const s of [-1, 1]) {
    const u = s * 10.2;
    box(u - 0.75, u + 0.75, VF + 0.3, VF + 0.42, ys, DADO + 1.3, C.dark);
    box(u - 1.0, u + 1.0, VF + 0.3, VF + 0.55, DADO + 1.3, DADO + 1.6, C.trim);
  }
  // Steps from the orchestra up to the stage at the centre.
  const nSteps = Math.max(2, Math.round((ys - yo) / 0.32));
  for (let k = 0; k < nSteps; k++) {
    const y1 = yo + ((ys - yo) * (k + 1)) / nSteps;
    const v1 = VSTAGE + 0.35 * (nSteps - k);
    box(-3.5, 3.5, VSTAGE, v1, yo - 0.2, y1, C.stage);
    collide?.({ kind: 'prism', polygon: [W2(-3.5, VSTAGE), W2(3.5, VSTAGE), W2(3.5, v1), W2(-3.5, v1)], yMin: yo - 1, yMax: y1, walkableTop: true });
  }
}
