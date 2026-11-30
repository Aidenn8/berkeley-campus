/**
 * California Hall (opened August 1905, John Galen Howard; Beaux-Arts, granite over a steel frame).
 *
 * Sources and the numbers used:
 * - Wikipedia "California Hall (UC Berkeley)": construction 1903-1905, Howard's "free study of modified
 *   classic forms without recourse to ... columnar orders"; granite from the Raymond quarries; roof of
 *   concrete-sheathed steel covered in Spanish mission tiles; skylights studded with copper finials; main
 *   entrance on the WEST side; lecture room at the north end.
 * - Photos on Wikimedia Commons ("California Hall.JPG", "California Hall (Berkeley, CA).JPG", the 1910
 *   postcard): two storeys over a low granite base, 11 bays on the long fronts (5 + entrance bay + 5, the
 *   entrance bay wider), rectangular windows (hooded on the ground floor, plain above, dark sash), a door in
 *   an inscribed surround ("CALIFORNIA HALL") under a triplet of narrow windows, frieze with roundels under
 *   a modillioned cornice, red tile hip roof with a long copper-framed glass lantern on the ridge lined with
 *   small copper finials and larger finials at the ends; the short ends have a window, a central triplet and
 *   a window. The ground-floor windows are flat-headed, not arched.
 * - Placement from the OSM footprint w24024512 (63.1 x 22.7 m, axis -17.3 deg); heights from the USGS 3DEP
 *   2021 lidar surface: cornice/eave +13.0 m over the footprint base, hip roof at ~28 deg to the ridge at
 *   +19.2 m (+20.2 with cresting), glass lantern on the upper ~4.4 m of each slope along a ~41 m ridge,
 *   entrance steps rising to the west door.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import type { XZ } from '../../data/types';
import { Arch, DIR, Frame, Kit, PAL, fitFrame, kitMaterials, type Opening, type WallRef } from '../wheeler-hall/kit';

const HU = 11.3, HV = 31.4; // wall half-sizes (u across, v along)
const BASE_TOP = 1.5;
const CORNICE = 13.0;
const EAVE_OUT = 0.75;
const SLOPE = 0.52;
const LANTERN = 4.4; // horizontal run of the glazed band below the ridge
const G = 0xdad5c8;
const GD = 0xbdb6a7;
const SASH = 0x66736a;

const F0 = new Frame(-222.85, 21.315, (-17.262 * Math.PI) / 180, 82.06);
const at = (u: number, h: number, v: number): [number, number, number] => [F0.x(u, v), F0.base + h, F0.z(u, v)];

const views: LandmarkView[] = [
  { name: 'California Hall from the west', pos: at(-60, -2.2, -3), target: at(-8, 9.5, 0) },
  { name: 'California Hall from the southwest', pos: at(-34, -0.5, 52), target: at(-2, 9, 6) },
  { name: 'golden hour on the west front', pos: at(-56, -2.35, 10), target: at(-6, 9, -4) },
];

/** Long-front bay centres (s from the north end of a 2*HV front): 5 bays, wide entrance bay, 5 bays. */
function longBays(): number[] {
  const out: number[] = [];
  for (let k = 0; k < 5; k++) { out.push(HV - (5.6 + k * 4.8)); out.push(HV + 5.6 + k * 4.8); }
  return out.sort((a, b) => a - b);
}

const california: Landmark = {
  id: 'california-hall',
  name: 'California Hall',
  replaces: ['California Hall'],
  views,
  build(ctx: LandmarkCtx) {
    const b = ctx.building('California Hall');
    if (!b) throw new Error('California Hall footprint missing');
    const { frame } = fitFrame(b);
    const k = new Kit(frame);
    const A = new Arch(k);

    // walls, walked with the outside on the left: west front (faces -u) runs north -> south
    const fronts: { w: WallRef; len: number; kind: 'long' | 'end'; entrance: 'west' | 'east' | null }[] = [
      { w: { p0: [-HU, -HV], dir: DIR.W }, len: 2 * HV, kind: 'long', entrance: 'west' },
      { w: { p0: [HU, HV], dir: DIR.E }, len: 2 * HV, kind: 'long', entrance: 'east' },
      { w: { p0: [-HU, HV], dir: DIR.S }, len: 2 * HU, kind: 'end', entrance: null },
      { w: { p0: [HU, -HV], dir: DIR.N }, len: 2 * HU, kind: 'end', entrance: null },
    ];
    for (const f of fronts) {
      const { w, len } = f;
      const ops: Opening[] = [];
      const hoods: number[] = [];
      const add = (s: number, half: number, y0: number, y1: number, panes: [number, number], sill = true) => ops.push({ s0: s - half, s1: s + half, y0, y1, panes, sill });
      if (f.kind === 'long') {
        for (const s of longBays()) {
          add(s, 0.68, 2.4, 5.7, [2, 3]);
          add(s, 0.62, 7.9, 10.0, [2, 2]);
          add(s, 0.45, 0.45, 1.05, [2, 1], false);
          hoods.push(s);
        }
        const c = len / 2;
        // entrance: door with a lattice transom, triplet of narrow windows above
        ops.push({ s0: c - 1.05, s1: c + 1.05, y0: BASE_TOP + 0.05, y1: 4.55, fill: 'door', doorColor: 0x7a5232, depth: 0.55 });
        ops.push({ s0: c - 1.05, s1: c + 1.05, y0: 4.75, y1: 5.65, panes: [5, 2], depth: 0.55, lit: true });
        for (const ds of [-1.05, 0, 1.05]) add(c + ds, 0.34, 7.9, 10.0, [1, 2]);
      } else {
        const c = len / 2;
        for (const s of [c - 7.2, c + 7.2]) {
          add(s, 0.68, 2.4, 5.7, [2, 3]);
          add(s, 0.62, 7.9, 10.0, [2, 2]);
          add(s, 0.45, 0.45, 1.05, [2, 1], false);
          hoods.push(s);
        }
        add(c, 1.0, 2.4, 5.7, [3, 3]);
        hoods.push(c);
        for (const ds of [-1.05, 0, 1.05]) add(c + ds, 0.34, 7.9, 10.0, [1, 2]);
      }
      k.wall(w, len, -0.6, CORNICE, ops, { color: G, depth: 0.3, frameColor: SASH, litFraction: 0.35, groundShade: 0.92 });
      // base course, string course, frieze with roundels, cornice
      A.band(w, 0, len, -0.6, BASE_TOP, 0.09, GD);
      A.band(w, 0, len, BASE_TOP - 0.12, BASE_TOP + 0.05, 0.16, GD);
      A.band(w, 0, len, 6.85, 7.2, 0.1, G);
      A.band(w, 0, len, 10.55, 10.85, 0.06, G);
      A.cornice(w, 0, len, CORNICE, G, 0.95, 0.62);
      const nr = Math.round(len / 1.6);
      for (let i = 0; i < nr; i++) {
        const s = ((i + 0.5) * len) / nr;
        const [px, pz] = w.p0, [dx, dz] = w.dir, nx = -dz, nz = dx;
        const g = new THREE.CylinderGeometry(0.17, 0.17, 0.07, 10);
        const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(nx, 0, nz), new THREE.Vector3(0, -1, 0));
        m.setPosition(px + dx * s + nx * 0.03, 11.3, pz + dz * s + nz * 0.03);
        k.geom('stone', g, m, 0xcdc7b9);
        g.dispose();
      }
      // ground-floor window hoods on consoles, upper window surrounds
      for (const s of hoods) {
        const half = f.kind === 'end' && Math.abs(s - len / 2) < 0.1 ? 1.0 : 0.68;
        k.wbox('stone', w, s - half - 0.32, s + half + 0.32, 5.95, 6.15, 0, 0.2, G, 'k');
        k.wbox('stone', w, s - half - 0.42, s + half + 0.42, 6.15, 6.42, 0, 0.3, G, 'k');
        for (const e of [-1, 1]) k.wbox('stone', w, s + e * (half + 0.2) - 0.1, s + e * (half + 0.2) + 0.1, 5.25, 5.95, 0, 0.16, GD, 'k');
        k.wbox('stone', w, s - half - 0.12, s + half + 0.12, 5.7, 5.95, 0, 0.07, G, 'k');
      }
      // entrance surround: pilaster strips, inscribed frieze, cornice on consoles
      if (f.entrance) {
        const c = len / 2;
        for (const e of [-1, 1]) k.wbox('stone', w, c + e * 1.35 - 0.22, c + e * 1.35 + 0.22, BASE_TOP, 6.05, 0, 0.14, G, 'k');
        k.wbox('stone', w, c - 1.6, c + 1.6, 5.75, 6.3, 0, 0.16, G, 'k');
        if (f.entrance === 'west') k.wbox('stone', w, c - 1.0, c + 1.0, 5.86, 6.16, 0.16, 0.18, 0x9d968a, 'k');
        for (const e of [-1, 1]) k.wbox('stone', w, c + e * 1.45 - 0.13, c + e * 1.45 + 0.13, 5.8, 6.55, 0, 0.42, GD, 'k');
        k.wbox('stone', w, c - 1.85, c + 1.85, 6.55, 6.85, 0, 0.5, G, 'k');
      }
    }

    // ---------------- roof: tile hip, glass lantern, copper finials ---------------------------------------
    const ex = HU + EAVE_OUT, ez = HV + EAVE_OUT;
    const run = ex; // half the short side of the eave rectangle
    const tileRun = run - LANTERN;
    k.hipRoof(-ex, ex, -ez, ez, CORNICE, SLOPE, PAL.tile, { ridgeY: CORNICE + tileRun * SLOPE, openTop: true });
    const ys = CORNICE + tileRun * SLOPE;
    const lx = ex - tileRun, lz = ez - tileRun;
    const lift = 0.4;
    const { ridgeY } = k.glassHip(-lx, lx, -lz, lz, ys, SLOPE, 0.62, lift);
    // finials: a row along each long curb, larger ones at the ridge ends and a spire at the centre
    for (const side of [-1, 1]) {
      for (let v = -lz + 0.55; v <= lz - 0.55; v += 1.1) finial(k, side * (lx + 0.15), ys + lift + 0.08, v, 0.75);
    }
    for (const side of [-1, 1]) for (let u = -lx + 1.0; u <= lx - 1.0; u += 1.1) finial(k, u, ys + lift + 0.08, side * (lz + 0.15), 0.75);
    const rl = lz - lx;
    for (const v of [-rl, rl]) finial(k, 0, ridgeY + 0.1, v, 1.6);
    finial(k, 0, ridgeY + 0.1, 0, 1.2);

    // ---------------- west entrance steps with cheek walls and rails -------------------------------------------
    const gAt = (u: number, v: number) => ctx.heightAt(frame.x(u, v), frame.z(u, v)) - frame.base;
    let low = Infinity;
    for (const v of [-1.8, 0, 1.8]) low = Math.min(low, gAt(-HU - 3.0, v));
    const nSteps = Math.max(1, Math.round((BASE_TOP - low) / 0.17));
    const rise = (BASE_TOP - low) / nSteps, tread = 2.6 / nSteps;
    for (let i = 0; i < nSteps; i++) {
      const top = BASE_TOP - i * rise;
      const u1 = -HU - 0.3 - i * tread, u0 = u1 - tread;
      k.box('stone', u0, -HU + 0.05, low - 0.5, top, -1.7, 1.7, i % 2 ? 0xd3cdbf : 0xcbc5b7, 'b');
      ctx.addCollider({ kind: 'box', center: [frame.x((u0 - HU) / 2, 0), frame.base + (low - 0.5 + top) / 2, frame.z((u0 - HU) / 2, 0)], half: [(-HU - u0) / 2, (top - low + 0.5) / 2, 1.7], yaw: frame.yaw, walkableTop: true });
    }
    const cheekU0 = -HU - 0.3 - nSteps * tread;
    for (const side of [-1, 1]) {
      k.box('stone', cheekU0, -HU, low - 0.5, BASE_TOP + 0.35, side * 1.7, side * 2.25, GD, 'b');
      const rail = { p0: [cheekU0 + 0.2, side * 1.6] as [number, number], dir: [1, 0] as [number, number] };
      k.wbox('metal', rail, 0, -HU - cheekU0 - 0.2, BASE_TOP + 1.0, BASE_TOP + 1.05, -0.03, 0.03, 0x2e3236, 'k');
      for (const s of [0.1, (-HU - cheekU0) / 2, -HU - cheekU0 - 0.35]) k.wbox('metal', rail, s - 0.02, s + 0.02, BASE_TOP - (s < 0.5 ? 1.2 : 0.5), BASE_TOP + 1.0, -0.02, 0.02, 0x2e3236, 'kb');
    }

    const tris = k.triangles();
    const group = k.build(kitMaterials(ctx), 'california-hall');
    group.userData.triangles = tris;

    // ---------------- colliders: walls to the cornice, the roof as a walkable surface -------------------------
    const W = (pts: [number, number][]): XZ[] => pts.map(([u, v]) => frame.xz(u, v));
    ctx.addCollider({ kind: 'prism', polygon: W([[-HU, -HV], [HU, -HV], [HU, HV], [-HU, HV]]), yMin: frame.base - 1, yMax: frame.base + CORNICE, walkableTop: true });
    const wk = new Kit(frame);
    wk.hipRoof(-ex, ex, -ez, ez, CORNICE, SLOPE, 0xffffff, { pitch: 1e6 });
    const wg = wk.build({ tile: new THREE.MeshBasicMaterial({ visible: false }) } as never, 'california-walkable');
    const wm = wg.children[0] as THREE.Mesh;
    wm.removeFromParent();
    wm.visible = false;
    ctx.addWalkable(wm);
    return group;
  },
};

/** Copper finial: a small post, ball and point. */
function finial(k: Kit, x: number, y: number, z: number, h: number): void {
  const s = h;
  k.lathe('copper', x, y, z, [
    [0.09 * s, 0], [0.05 * s, 0.25 * s], [0.05 * s, 0.42 * s], [0.13 * s, 0.56 * s], [0.07 * s, 0.74 * s], [0.0, 1.0 * s],
  ], PAL.copper, 5);
}

export default california;
