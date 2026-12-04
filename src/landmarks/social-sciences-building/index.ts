/**
 * Social Sciences Building (1964; called Barrows Hall until 2020): a long slab of eight floors under a wide flat roof on square piers,
 * with a red roof floor set back behind a terrace, pale gridded bays in the middle and dark panelled ends, and two low wings with a
 * roofed gateway between them to the north.
 *
 * Sources, all looked at:
 * - Openverse (Flickr) pictures from the Campanile: the north side bay by bay, red roof floor, holes in the roof over the terrace.
 * - Openverse (Flickr) pictures of the north-west corner (end windows), of the terrace, and of the hall before the dark panels.
 * - Campus access page (dac.berkeley.edu): the gateway, the wings' splayed windows, blue canopies and door frames. The old name that
 *   the lintel carries there is gone, and no picture shows what replaced it, so the lintel is left plain.
 * - Roof 35.2 with two rows of nine holes, roof floor 36.8, terrace 30.6, wings 7.5, gateway 9.15: USGS lidar 2021.
 * The south side has no photograph: it repeats the north side.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { DIR, Frame, HallKit, Solids, buildLevels, centres, hallMaterials, wallAB, type UV, type WallRef } from '../halls/kit';
import { edges, plant, rail, roofDeck } from '../north/flat';
import { Face, rect, tint } from '../north/parts';

const BASE = 86.82;
const F = new Frame(-10.7218, 213.6791, (-9.136 * Math.PI) / 180, BASE);
const at = (u: number, h: number, v: number): [number, number, number] => [F.x(u, v), BASE + h, F.z(u, v)];

const PALE = 0xc6c3b9, PIER = 0xcfccc2, DARK = 0x67625d, RED = 0x9c4a3f, CREAM = 0xbdb29d, SASH = 0x3f464c, ROOF = 0xc9c7c0, EDGE = 0xa3b0bd, UNDER = 0x5b6c80, RAIL = 0x7d858a;
const W = -44, E = 43.3, N = -1.1, S = 20.1, P = (E - W) / 13, G = 2.5, H = 3.5, TERR = 30.5, SLAB: [number, number] = [34.55, 35.2], R = { u0: -46.5, u1: 45.8, v0: -3.5, v1: 22.5 };
const floorY = (i: number): number => G + H * i;
const HOLES: UV[][] = [1.25, 17.85].flatMap((v) => centres(9, -0.35, 6.69).map((u) => rect(u - 2.15, u + 2.15, v - 1.05, v + 1.05)));
const WINGS: UV[][] = [
  [[-30.6, N], [-17.3, N], [-17.3, -14.3], [-11.65, -14.3], [-11.65, -21.6], [-30.6, -21.6]],
  [[2.9, N], [16.7, N], [16.7, -21.8], [-3.1, -21.8], [-3.1, -14.7], [2.9, -14.7]],
];
const GATE = { u0: -11.5, u1: -2.8, v0: -26.6, v1: -12.2, top: 9.15 };

/** A long side: `d0` bays of dark panels from the left, then the pale grid, then `d1` dark bays. */
function side(k: HallKit, p0: UV, dir: UV, d0: number, d1: number, door: boolean): void {
  const L = E - W, part = (s0: number, s1: number, dark: boolean): void => {
    const w: WallRef = { p0: [p0[0] + dir[0] * s0, p0[1] + dir[1] * s0], dir }, n = Math.round((s1 - s0) / P), f = new Face(k, w, s1 - s0, [{ y0: 0.5, y1: TERR, color: dark ? DARK : PALE, joints: dark ? { pitch: H / 2, dark: 0.82 } : undefined }], { frame: SASH, depth: 0.28, blinds: 0.25 });
    for (let i = 0; i < 8; i++) for (let b = 0; b < n; b++) for (const q of [0.27, 0.73]) {
      const s = (b + q) * P, y = floorY(i);
      if (i === 0 && door && !dark && b === 4) f.group(s, 1, 1.5, 0, y + 0.05, y + 2.6, { t: 0, fill: 'door', doorColor: 0x46688f }); else f.group(s, 1, 1.55, 0, y + 0.95, y + 2.95, { t: 0, panes: [2, 1] });
    }
    f.then(() => {
      if (dark) return;
      for (let i = 4; i <= 8; i++) k.wbox('stone', w, 0, s1 - s0, floorY(i) - 0.4, floorY(i) + 0.15, 0, 0.38, PIER, 'k');
      if (k.detail < 2) for (let b = 0; b <= n; b++) k.wbox('stone', w, b * P - 0.3, b * P + 0.3, 1.2, TERR, 0, 0.4, PIER, 'kb');
    });
    f.done();
  };
  part(0, d0 * P, true); part(d0 * P, L - d1 * P, false); part(L - d1 * P, L, true);
}

function end(k: HallKit, p0: UV, dir: UV): void {
  const L = S - N, w: WallRef = { p0, dir }, f = new Face(k, w, L, [{ y0: -1.5, y1: TERR, color: DARK, joints: { pitch: H / 2, dark: 0.82 } }], { frame: SASH, depth: 0.28, blinds: 0.2 });
  for (let i = 0; i < 8; i++) { const y = floorY(i); f.group(L / 2, 1, 2.9, 0, y + 0.8, y + 2.95, { t: 0, panes: [2, 1] }); if (i > 3) for (const s of [4.6, L - 4.6]) f.group(s, 1, 1.4, 0, y + 1.1, y + 2.85, { t: 0, panes: [1, 1] }); }
  f.done();
}

function top(k: HallKit): void {
  const ring: UV[] = [[W, S], [E, S], [E, N], [W, N]];
  k.hpoly('stone', ring, [], TERR, 0xa9a69e);
  // square piers round the terrace carry the roof
  const pier = (u: number, v: number): void => k.box('stone', u - 0.33, u + 0.33, TERR - 0.2, SLAB[0], v - 0.33, v + 0.33, PIER, 'bt');
  for (let i = 0; i <= 13; i++) { pier(W + 0.1 + (i * (E - W - 0.2)) / 13, N + 0.1); pier(W + 0.1 + (i * (E - W - 0.2)) / 13, S - 0.1); }
  for (const v of [N + 7, S - 7]) { pier(W + 0.1, v); pier(E - 0.1, v); }
  for (const { w, len } of edges(ring)) rail(k, w, 0, len, TERR, 1.05, -0.35, RAIL, 5);
  // red roof floor: pierced panels, three glazed bays in the middle
  const r = { u0: -40.6, u1: 39.9, v0: 2.45, v1: 16.75 };
  for (const { w, len } of edges([[r.u0, r.v1], [r.u1, r.v1], [r.u1, r.v0], [r.u0, r.v0]])) {
    const f = new Face(k, w, len, [{ y0: TERR, y1: SLAB[0], color: RED }], { frame: 0x343a3e, depth: 0.1 }), long = len > 20;
    if (long) { for (const c of centres(3, len / 2, 6.69)) f.group(c, 1, 3.6, 0, TERR + 0.2, SLAB[0] - 0.3, { t: 0, panes: [4, 2] }); for (const c of [4.4, len - 4.4]) f.group(c, 1, 1.8, 0, TERR + 0.1, TERR + 3.2, { t: 0, panes: [2, 2] }); } else f.group(len / 2, 1, 2.2, 0, TERR + 0.1, TERR + 2.6, { t: 0, panes: [2, 1] });
    f.then(() => { if (k.detail || !long) return; for (const c of centres(11, len / 2, 6.69)) if (Math.abs(c - len / 2) > 8 && c > 8 && c < len - 8) for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 || Math.abs(i - 2) < 2) k.panel('stone', w, c - 1.1 + i * 0.5, c - 0.94 + i * 0.5, TERR + 1.2 + j * 0.55, TERR + 1.6 + j * 0.55, 0.012, 0x3f2320); });
    f.done();
  }
  // roof slab with its two rows of holes
  const o: UV[] = [[R.u0, R.v1], [R.u1, R.v1], [R.u1, R.v0], [R.u0, R.v0]], holes = k.detail < 2 ? HOLES : [];
  k.hpoly('stone', o, holes, SLAB[1], ROOF); k.hpoly('stone', o, holes, SLAB[0], UNDER, true);
  for (const { w, len } of edges(o)) k.panel('stone', w, 0, len, SLAB[0], SLAB[1], 0, EDGE);
  for (const h of holes) for (let i = 0; i < 4; i++) { const { w, len } = wallAB(h[i], h[(i + 1) % 4]); k.panel('stone', w, 0, len, SLAB[0], SLAB[1], 0, EDGE, 0.9); }
  // the roof floor rises through it
  for (const [a, b, c, d, y] of [[-33.6, 32.6, 2.45, 16.75, 36.8], [28, 33, 6, 12.6, 38.7], [16.9, 19.9, 12, 15.6, 38.5], [-9.5, -6.6, 8.6, 11.6, 37.7]]) { k.box('stone', a, b, SLAB[1], y, c, d, RED, 'bt'); k.hpoly('stone', rect(a, b, c, d), [], y, 0xc3bfb4); }
  if (k.detail < 2) { plant(k, -29, -25.5, 11, 15.8, 36.8, 37.9, 0xa5a8a8); plant(k, -24.5, -20.5, 12.5, 15.8, 36.8, 38.3, 0xb0b2b0); k.lathe('metal', 21, 36.8, 9, [[0.1, 0], [0.1, 1.2], [0.2, 1.2], [1.4, 1.9], [1.45, 1.95], [0.2, 1.5], [0, 1.45]], 0xb9bcbc, 10); }
}

function wings(k: HallKit): void {
  for (const ring of WINGS) {
    for (const { w, len, i } of edges(ring)) {
      if (i === 0) continue;
      const f = new Face(k, w, len, [{ y0: 0.6, y1: 7.6, color: CREAM }], { frame: 0x2f3437, depth: 0.45, blinds: 0.1 }), n = Math.max(1, Math.floor((len - 1.2) / 3.3)), c = centres(n, len / 2, 3.3);
      for (const s of c) f.group(s, 1, 1.75, 0, 2.95, 6.7, { t: 0, panes: [1, 3] });
      f.then(() => { if (k.detail === 2) return; for (let j = 0; j + 1 < n; j += 2) k.wbox('stone', w, (c[j] + c[j + 1]) / 2 - 0.25, (c[j] + c[j + 1]) / 2 + 0.25, 0.6, 7.25, 0, 0.14, tint(CREAM, 1.05), 'kb'); k.wbox('stone', w, -0.12, len + 0.12, 7.25, 7.62, 0, 0.12, tint(CREAM, 1.06), 'k'); });
      f.done();
    }
    roofDeck(k, ring, 7.45, 7.62, 0xbdbab1, tint(CREAM, 1.06), 0.3);
  }
  // gateway: slab on four pairs of piers, lintel, slatted sides
  const g = GATE; k.box('stone', g.u0, g.u1, 8.55, g.top, g.v0, g.v1, EDGE, 'bt'); k.hpoly('stone', rect(g.u0, g.u1, g.v0, g.v1), [], g.top, 0xb5b9bc); k.hpoly('stone', rect(g.u0, g.u1, g.v0, g.v1), [], 8.55, UNDER, true);
  for (const u of [-9.75, -4.55]) for (const v of [-22.4, -19, -15.6, -13]) k.box('stone', u - 0.42, u + 0.42, 1.2, 8.55, v - 0.42, v + 0.42, CREAM, 'bt');
  k.box('stone', -9.3, -5, 6.3, 7.2, -22.6, -22.2, CREAM); if (k.detail === 0) for (const u of [-9.75, -4.55]) for (const v of [-20.7, -17.3, -14.3]) for (let y = 3.2; y < 7.4; y += 0.5) k.box('stone', u - 0.04, u + 0.04, y, y + 0.12, v - 1.3, v + 1.3, 0x6d5f4f);
  k.box('stone', -10.3, -3.9, 6.05, 6.3, -3.2, N, EDGE);
}

const hall: Landmark = {
  id: 'social-sciences-building',
  name: 'Social Sciences Building',
  replaces: ['r11307389', 'w1034706054'],
  views: [{ name: 'Social Sciences Building from the north', pos: at(-7, 4.0, -47), target: at(-5, 12, 0) }],
  clearProps: [{ x: F.x(-7, -24), z: F.z(-7, -24), r: 2.5 }],
  build(ctx: LandmarkCtx) {
    const lod = buildLevels('social-sciences-building', F, 48, hallMaterials(ctx), (k) => { side(k, [E, N], DIR.N, 3, 2, true); side(k, [W, S], DIR.S, 2, 3, true); end(k, [W, N], DIR.W); end(k, [E, S], DIR.E); top(k); wings(k); }, 70, 230);
    const s = new Solids(ctx, new HallKit(F)), r = R;
    s.box(W, E, N, S, -2, TERR); s.box(r.u0, r.u1, r.v0, r.v1, SLAB[0], SLAB[1]); s.box(-40.6, 39.9, 2.45, 16.75, TERR, SLAB[0]); s.box(-33.6, 32.6, 2.45, 16.75, SLAB[1], 36.8); s.box(28, 33, 6, 12.6, 36.8, 38.7);
    for (const [a, b, c, d] of [[-30.6, -17.3, -21.6, N], [-17.3, -11.65, -21.6, -14.3], [2.9, 16.7, -21.8, N], [-3.1, 2.9, -21.8, -14.7]]) s.box(a, b, c, d, 0, 7.5);
    s.box(GATE.u0, GATE.u1, GATE.v0, GATE.v1, 8.55, GATE.top); for (const u of [-9.75, -4.55]) for (const v of [-22.4, -19, -15.6, -13]) s.box(u - 0.42, u + 0.42, v - 0.42, v + 0.42, 1, 8.55);
    ctx.addLamp(F.x(-7.1, -18), BASE + 8, F.z(-7.1, -18), { intensity: 0.8 }); ctx.addLamp(F.x(-7.1, -2.4), BASE + 5.8, F.z(-7.1, -2.4), { intensity: 0.5 });
    return lod as THREE.Object3D;
  },
};

export default hall;
