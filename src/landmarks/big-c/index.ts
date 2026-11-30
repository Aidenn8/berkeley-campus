/**
 * The Big C on Charter Hill.
 *
 * Facts:
 * - https://en.wikipedia.org/wiki/The_Big_%22C%22 : a large concrete letter "C" built into Charter Hill by the
 *   freshman and sophomore classes (the plaque credits the classes of 1907 and 1908), finished on Charter Day,
 *   23 March 1905, and painted gold; it overlooks the campus from above the Greek Theatre and Memorial Stadium.
 * - https://news.ucr.edu/articles/2025/12/03/tale-two-campuses-and-big-c : UC Riverside's C "initially used UC
 *   Berkeley's dimensions — 26 feet wide and 60 feet tall" (7.9 m x 18.3 m, measured along the slope).
 *
 * Placement from data: centre = OSM node 2582763312 (man_made=geoglyph "The Big C", also the 'big-c' place centre),
 * which matches the letter in Esri World Imagery: the spine runs straight up the fall line (uphill toward the
 * north-east, ~22 deg) and the opening faces south-east, so it reads as a C from campus below. Stroke proportions
 * and the cut outer corners from photos (Wikimedia Commons "Big C Berkeley Hills.jpg"): the letter is stretched
 * along the slope so it looks right foreshortened from below. The slab follows the lidar ground.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Mesher, WalkBuilder, ringArea, type P2, type V3 } from '../memorial-stadium/kit';

const NODE: P2 = [720.26, -285.28];
const H = 18.3; // along the slope
const WID = 7.9;
const SPINE = 1.6;
const BAR = 3.4;
const THICK = 0.32;

/** The letter in (a across, b along the slope), centred; b = +H/2 is the uphill end. */
export function letterOutline(): P2[] {
  const a0 = -WID / 2, a1 = WID / 2, b0 = -H / 2, b1 = H / 2;
  const ca = 1.3, cb = 3.2; // outer corner cuts
  const ia = 0.8, ib = 1.9; // inner corner cuts
  return [
    [a1, b0], [a1, b0 + BAR], [a0 + SPINE + ia, b0 + BAR], [a0 + SPINE, b0 + BAR + ib], [a0 + SPINE, b1 - BAR - ib],
    [a0 + SPINE + ia, b1 - BAR], [a1, b1 - BAR], [a1, b1], [a0 + ca, b1], [a0, b1 - cb], [a0, b0 + cb], [a0 + ca, b0],
  ];
}

function buildC(ctx: LandmarkCtx): THREE.Object3D {
  const place = ctx.world.places.find((p) => p.id === 'big-c');
  const c: P2 = place && Math.hypot(place.center[0] - NODE[0], place.center[1] - NODE[1]) < 5 ? place.center : NODE;
  const h = (x: number, z: number) => ctx.heightAt(x, z);
  // Fall line from the lidar ground around the letter.
  let gx = 0, gz = 0;
  for (const r of [4, 8]) {
    gx += (h(c[0] + r, c[1]) - h(c[0] - r, c[1])) / (2 * r);
    gz += (h(c[0], c[1] + r) - h(c[0], c[1] - r)) / (2 * r);
  }
  gx /= 2; gz /= 2;
  const g = Math.hypot(gx, gz) || 1;
  const up: P2 = [gx / g, gz / g]; // uphill, in plan
  const right: P2 = [-up[1], up[0]]; // the letter's right (south-east here)
  const cosS = Math.cos(Math.atan(g));
  const toWorld = ([a, b]: P2): P2 => [c[0] + right[0] * a + up[0] * b * cosS, c[1] + right[1] * a + up[1] * b * cosS];

  const outline = letterOutline();
  const ccw = ringArea(outline) > 0;
  const m = new Mesher();
  const walk = new WalkBuilder();
  const GOLD = 0xffffff; // tinted by the material
  // Top: triangulate in letter space, subdivide so the slab hugs the ground.
  const tris = THREE.ShapeUtils.triangulateShape(outline.map(([a, b]) => new THREE.Vector2(a, b)), []);
  const top = (p: P2): V3 => { const w = toWorld(p); return [w[0], h(w[0], w[1]) + THICK, w[1]]; };
  for (const [i, j, k] of tris) {
    const A = outline[i], B = outline[j], Cc = outline[k];
    const longest = Math.max(Math.hypot(A[0] - B[0], A[1] - B[1]), Math.hypot(B[0] - Cc[0], B[1] - Cc[1]), Math.hypot(Cc[0] - A[0], Cc[1] - A[1]));
    const n = Math.max(1, Math.ceil(longest / 1.2));
    const P = (s: number, t: number): P2 => [A[0] + (B[0] - A[0]) * s + (Cc[0] - A[0]) * t, A[1] + (B[1] - A[1]) * s + (Cc[1] - A[1]) * t];
    for (let si = 0; si < n; si++) {
      for (let ti = 0; ti < n - si; ti++) {
        const p0 = top(P(si / n, ti / n)), p1 = top(P((si + 1) / n, ti / n)), p2 = top(P(si / n, (ti + 1) / n));
        m.tri(p0, p1, p2, [0, 1, 0], GOLD);
        walk.tri(p0, p1, p2);
        if (ti + si + 1 < n) {
          const p3 = top(P((si + 1) / n, (ti + 1) / n));
          m.tri(p1, p3, p2, [0, 1, 0], GOLD);
          walk.tri(p1, p3, p2);
        }
      }
    }
  }
  // Edges: from just below the ground to the top, in ~1 m pieces.
  for (let i = 0; i < outline.length; i++) {
    const A = outline[i], B = outline[(i + 1) % outline.length];
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const n = Math.max(1, Math.ceil(len / 1.0));
    // Outward in letter space: right of the edge for a clockwise ring, left for counter-clockwise.
    const ea = (B[0] - A[0]) / len, eb = (B[1] - A[1]) / len;
    const out: P2 = ccw ? [eb, -ea] : [-eb, ea];
    const ow = toWorld([out[0], out[1]]);
    const hint: V3 = [ow[0] - c[0], 0, ow[1] - c[1]];
    for (let k = 0; k < n; k++) {
      const p = toWorld([A[0] + (B[0] - A[0]) * (k / n), A[1] + (B[1] - A[1]) * (k / n)]);
      const q = toWorld([A[0] + (B[0] - A[0]) * ((k + 1) / n), A[1] + (B[1] - A[1]) * ((k + 1) / n)]);
      const hp = h(p[0], p[1]), hq = h(q[0], q[1]);
      m.quad([p[0], hp - 0.25, p[1]], [q[0], hq - 0.25, q[1]], [q[0], hq + THICK, q[1]], [p[0], hp + THICK, p[1]], hint, GOLD);
    }
  }
  const geo = m.geometry();
  geo.deleteAttribute('color');
  // Smooth shading on the top: the ground's own normal, so the 1 m lidar bumps don't facet the paint.
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const nv = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (nor.getY(i) < 0.6) continue;
    const x = pos.getX(i), z = pos.getZ(i), e = 1.5;
    nv.set(-(h(x + e, z) - h(x - e, z)) / (2 * e), 1, -(h(x, z + e) - h(x, z - e)) / (2 * e)).normalize();
    nor.setXYZ(i, nv.x, nv.y, nv.z);
  }
  // Painted concrete: the shared gold, less metallic so it reads as paint in low sun.
  const shared = ctx.mats.gold as THREE.MeshStandardMaterial;
  const mat = shared.clone();
  mat.metalness = 0.15;
  mat.roughness = 0.55;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'big C';
  const group = new THREE.Group();
  group.name = 'big-c';
  group.add(mesh);
  const wm = walk.mesh();
  group.add(wm);
  ctx.addWalkable(wm);
  // A low marker so the letter has a solid footprint for the player (its top is the walkable slab).
  const foot = outline.map(toWorld);
  const ymin = Math.min(...foot.map(([x, z]) => h(x, z)));
  ctx.addCollider({ kind: 'prism', polygon: [toWorld([-WID / 2, -H / 2]), toWorld([-WID / 2 + SPINE, -H / 2]), toWorld([-WID / 2 + SPINE, -H / 2 + 0.6]), toWorld([-WID / 2, -H / 2 + 0.6])], yMin: ymin - 1, yMax: h(...toWorld([-WID / 2 + SPINE / 2, -H / 2])) + THICK, walkableTop: true });
  return group;
}

const bigC: Landmark = {
  id: 'big-c',
  name: 'The Big C',
  replaces: [],
  views: [
    // Looking west from just below the C, with the letter behind the camera: from uphill it reads mirrored
    // (it is laid out to be read from campus).
    { name: 'from the Big C looking west over campus to the Bay and SF at golden hour', pos: [672, 248.2, -268], target: [420, 210.2, -175] },
    { name: 'Big C from the slope below', pos: [679.0, 250.0, -255.0], target: [722.0, 254.5, -287.0] },
  ],
  build: buildC,
};

export default bigC;
