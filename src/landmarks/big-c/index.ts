/**
 * The Big C on Charter Hill.
 *
 * Facts:
 * - https://en.wikipedia.org/wiki/The_Big_%22C%22 : a large concrete letter "C" built into Charter Hill by the
 *   freshman and sophomore classes (the plaque credits the classes of 1907 and 1908), finished on Charter Day,
 *   23 March 1905, and painted gold; it overlooks the campus from above the Greek Theatre and Memorial Stadium.
 *
 * Outline: traced from the aerial photograph (USDA NAIP, 0.6 m, so about 0.3 m either way): thin back to the north-west, broad
 * bars at both ends, their tips turned in, the mouth open to the south-east so that it reads as a C from campus. The lidar of 2021
 * shows no step at its edges: it lies flat on the slope. Paint: bright yellow in the aerial with cream patches at three corners where it
 * has worn, pale and flaking on a photograph of July 2012 ("From the Big C to the bay", Wikimedia Commons).
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx } from '../types';
import { Mesher, WalkBuilder, ringArea, type P2, type V3 } from '../memorial-stadium/kit';
import { hashXZ } from '../../world/glsl';

const AT: P2 = [720.3, -285.3];
const THICK = 0.12;

/** The letter in plan: metres east and south of AT. */
export function letterOutline(): P2[] {
  return [
    [-8.1, 1.4], [-7.6, 0.4], [-6.9, -0.5], [-5.4, -2.1], [-3.4, -3.5], [-1.6, -4.6], [0.7, -6], [3.2, -6.9], [4.2, -7.4], [6, -7.4], [7.4, -6], [8.4, -4.2],
    [8, -3], [7.7, -1.8], [6.7, -0.4], [5.5, 0.6], [4.3, 1], [3.9, 0.4], [4, -0.3], [5.6, -1.2], [6.7, -2.2], [7, -3], [6.4, -3.9], [5.3, -5.1], [4.4, -5.9],
    [2.7, -5.5], [0.9, -4.6], [-1.2, -3.5], [-3.1, -2.3], [-5, -0.9], [-6.2, 0.2], [-5.9, 1.2], [-4.9, 2.9], [-3.9, 4.2],
    [-2.6, 4.3], [-1.3, 3.6], [0.1, 3.1], [0.7, 3.5], [0.3, 4.2], [-1, 4.9], [-3, 5.3], [-4.9, 5.5], [-5.7, 4.7], [-7.3, 2.9],
  ];
}
/** Where the paint has worn to cream: middle and reach. */
const WORN: [number, number, number][] = [[7.2, -5.2, 2.6], [5, 0.2, 2], [-4.3, 5, 1.9]];

/** Pale trodden dust (linear), a little lighter than the straw so the apron reads as worn, not muddy. */
const SOIL = [0.56, 0.45, 0.3];

/** Ground-hugging strips of worn earth with per-vertex alpha (fading into the grass). */
class Apron {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  /** Quad strip between two edges a = [a0, a1] and b = [b0, b1] (plan), alpha aA along a and aB along b. */
  strip(a: [P2, P2], b: [P2, P2], aA: number, aB: number, h: (x: number, z: number) => number, soil: readonly number[] = SOIL): void {
    // Normals from the ground slope, so the soil takes the same light as the hillside under it.
    const v = (p: P2, al: number) => {
      const e = 1.5, nx = -(h(p[0] + e, p[1]) - h(p[0] - e, p[1])) / (2 * e), nz = -(h(p[0], p[1] + e) - h(p[0], p[1] - e)) / (2 * e);
      const l = Math.hypot(nx, 1, nz);
      this.pos.push(p[0], h(p[0], p[1]) + 0.05, p[1]); this.nor.push(nx / l, 1 / l, nz / l); this.col.push(soil[0], soil[1], soil[2], al);
    };
    v(a[0], aA); v(b[0], aB); v(b[1], aB);
    v(a[0], aA); v(b[1], aB); v(a[1], aA);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.computeBoundingSphere();
    return g;
  }
}

function buildC(ctx: LandmarkCtx): THREE.Object3D {
  const h = (x: number, z: number) => ctx.heightAt(x, z), toWorld = ([a, b]: P2): P2 => [AT[0] + a, AT[1] + b];
  const outline = letterOutline(), ccw = ringArea(outline) > 0, m = new Mesher(), walk = new WalkBuilder();
  // vertex colours are multipliers on the material's white
  const YELLOW = [0xe9d95c, 0xe4d14e, 0xece07c, 0xd9c768], CREAM = [0xebe3ba, 0xe2d8a6, 0xd6cba4];
  const paint = (x: number, z: number): number => {
    const n = hashXZ(Math.floor(x / 0.9), Math.floor(z / 0.9)) * 0.6 + hashXZ(Math.floor(x / 2.4) * 2.4, Math.floor(z / 2.4) * 2.4) * 0.4;
    const w = Math.max(...WORN.map(([a, b, r]) => 1 - Math.hypot(x - AT[0] - a, z - AT[1] - b) / r));
    return w + 0.5 * (n - 0.5) > 0.2 ? CREAM[Math.floor(n * 2.99)] : YELLOW[Math.floor(n * 3.99)];
  };
  // top: triangulated in plan and cut small, so that the slab follows the ground
  const top = ([a, b]: P2): V3 => { const [x, z] = toWorld([a, b]); return [x, h(x, z) + THICK, z]; };
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outline.map(([a, b]) => new THREE.Vector2(a, b)), [])) {
    const A = outline[i], B = outline[j], C = outline[k], d = (p: P2, q: P2) => Math.hypot(p[0] - q[0], p[1] - q[1]), n = Math.max(1, Math.ceil(Math.max(d(A, B), d(B, C), d(A, C)) / 0.8));
    const P = (s: number, t: number): P2 => [A[0] + ((B[0] - A[0]) * s + (C[0] - A[0]) * t) / n, A[1] + ((B[1] - A[1]) * s + (C[1] - A[1]) * t) / n];
    const put = (a: V3, b: V3, c: V3) => { m.tri(a, b, c, [0, 1, 0], paint((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3)); walk.tri(a, b, c); };
    for (let s = 0; s < n; s++) for (let t = 0; t < n - s; t++) { const b = top(P(s + 1, t)), c = top(P(s, t + 1)); put(top(P(s, t)), b, c); if (s + t + 1 < n) put(b, top(P(s + 1, t + 1)), c); }
  }
  // edges, and round them a ragged strip of trodden earth that fades into the straw
  const apron = new Apron(), wobble = (x: number, z: number) => 0.7 + 0.8 * hashXZ(Math.round(x / 1.7) * 1.7, Math.round(z / 1.7) * 1.7), N = outline.length;
  const normal = (A: P2, B: P2): P2 => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]), x = (B[0] - A[0]) / l, y = (B[1] - A[1]) / l; return ccw ? [y, -x] : [-y, x]; };
  const out = outline.map((p, i): P2 => { const a = normal(outline[(i + N - 1) % N], p), b = normal(p, outline[(i + 1) % N]), x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
  for (let i = 0; i < N; i++) {
    const A = outline[i], B = outline[(i + 1) % N], p = toWorld(A), q = toWorld(B), o = normal(A, B), hp = h(...p), hq = h(...q), j = (i + 1) % N;
    m.quad([p[0], hp - 0.25, p[1]], [q[0], hq - 0.25, q[1]], [q[0], hq + THICK, q[1]], [p[0], hp + THICK, p[1]], [o[0], 0, o[1]], 0xc9bc8c);
    const off = (n: number, e: number): P2 => toWorld([outline[n][0] + out[n][0] * e, outline[n][1] + out[n][1] * e]), wp = wobble(...p), wq = wobble(...q);
    apron.strip([off(i, -0.05), off(j, -0.05)], [off(i, wp * 0.45), off(j, wq * 0.45)], 0.5, 0.35, h); apron.strip([off(i, wp * 0.45), off(j, wq * 0.45)], [off(i, wp), off(j, wq)], 0.35, 0, h);
  }
  const rimGeo = apron.geometry();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.name = 'big C worn earth';
  rimMesh.receiveShadow = true;

  const geo = m.geometry();
  // Smooth shading on the top: the ground's own normal, so the 1 m lidar bumps don't facet the paint.
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const nv = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (nor.getY(i) < 0.6) continue;
    const x = pos.getX(i), z = pos.getZ(i), e = 1.5;
    nv.set(-(h(x + e, z) - h(x - e, z)) / (2 * e), 1, -(h(x, z + e) - h(x, z - e)) / (2 * e)).normalize();
    nor.setXYZ(i, nv.x, nv.y, nv.z);
  }
  // painted concrete, matt, with a touch of its own light so that it stays legible on the hill in shade
  const mat = (ctx.mats.gold as THREE.MeshStandardMaterial).clone();
  mat.color.set(0xffffff); mat.vertexColors = true; mat.metalness = 0; mat.roughness = 0.85; mat.emissive = new THREE.Color(0xe6d460); mat.emissiveIntensity = 0.04;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'big C';
  const group = new THREE.Group(), wm = walk.mesh();
  group.name = 'big-c';
  group.add(mesh, rimMesh, wm);
  ctx.addWalkable(wm);
  return group;
}

/**
 * Trees on Tightwad Hill and the slope below it that the lidar of 2021 still has and the aerial of 18 May 2022 does not: bare ground under their
 * crowns there, cut logs on photographs of September 2025 from the hill ("Field from Tightwad Hill", Wikimedia Commons). The last one
 * stands, but as a slim pine beside the view.
 */
const FELLED: P2[] = [
  [655.4, -73.9], [662.5, -57.1], [654.2, -62.8], [605.1, -57.6], [622.7, -56.9], [641.1, -56.3], [631.3, -50.7], [674.9, -54.4], [670.4, -45.4], [678.8, -45.5], [640.7, -41.1], [649, -41],
  [646.2, -35.3], [686.2, -39.2], [662.4, -42.2], [655, -37.3], [668, -26.8], [656.4, -27.8], [690.5, -26.9], [734.7, -20], [675.1, -9.3], [685.4, -8.6], [740.1, -11.9], [761.3, -11.1],
  [702.4, 3.6], [671.6, 8.5], [705.1, 26.9], [713, 27.2], [715, 31.8], [701.2, -70.8], [646.5, -50.4], [651.5, -52.6], [651.9, -46.6], [715.1, -32.3], [721.1, -30.6], [690.2, 8.2],
];

const bigC: Landmark = {
  id: 'big-c',
  name: 'The Big C',
  replaces: [],
  clearTrees: FELLED.map(([x, z]) => ({ x, z, r: 1.3 })),
  views: [
    // Looking west from just below the C, with the letter behind the camera: from uphill it reads mirrored
    // (it is laid out to be read from campus).
    { name: 'from the Big C looking west over campus to the Bay and SF at golden hour', pos: [640, 258, -240], target: [200, 180, -60] },
    { name: 'Big C from the slope below', pos: [679.0, 250.0, -255.0], target: [722.0, 254.5, -287.0] },
  ],
  build: buildC,
};

export default bigC;
