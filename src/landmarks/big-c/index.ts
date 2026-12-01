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
import { hashXZ } from '../../world/glsl';

const NODE: P2 = [720.26, -285.28];
const H = 18.3; // along the slope
const WID = 7.9;
const SPINE = 1.6;
const BAR = 3.4;
const THICK = 0.45;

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

/** Pale trodden dust (linear), a little lighter than the straw so the apron reads as worn, not muddy. */
const SOIL = [0.56, 0.45, 0.3];
/** The dark painted band at the foot of the letter. */
const EDGE = [0.07, 0.055, 0.04];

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
  // Vertex colours are multipliers on the material's gold.
  // Weathered paint on the top: broad patches a shade duller or chalkier, a few scuffed darker ones.
  const TOP = [0xffffff, 0xf6f1e4, 0xece2cc, 0xd8c8a8];
  const topTint = (x: number, z: number) => {
    const n = hashXZ(Math.floor(x / 2.6) * 2.6, Math.floor(z / 2.6) * 2.6) * 0.7 + hashXZ(Math.floor(x / 1.1), Math.floor(z / 1.1)) * 0.3;
    return TOP[n < 0.45 ? 0 : n < 0.72 ? 1 : n < 0.9 ? 2 : 3];
  };
  // Sides: a crisp dark painted edge (the letter is outlined so it reads from campus), soil at the very foot.
  const SIDE = 0x2c2218, SIDE_FOOT = 0x241c14;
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
        m.tri(p0, p1, p2, [0, 1, 0], topTint((p0[0] + p1[0] + p2[0]) / 3, (p0[2] + p1[2] + p2[2]) / 3));
        walk.tri(p0, p1, p2);
        if (ti + si + 1 < n) {
          const p3 = top(P((si + 1) / n, (ti + 1) / n));
          m.tri(p1, p3, p2, [0, 1, 0], topTint((p1[0] + p3[0] + p2[0]) / 3, (p1[2] + p3[2] + p2[2]) / 3));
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
      // A narrow gold lip (the top paint wraps the arris), then the dark painted face, then the foot.
      const lip = THICK - 0.035, foot = 0.1;
      m.quad([p[0], hp + lip, p[1]], [q[0], hq + lip, q[1]], [q[0], hq + THICK, q[1]], [p[0], hp + THICK, p[1]], hint, 0xe8dcc0);
      m.quad([p[0], hp + foot, p[1]], [q[0], hq + foot, q[1]], [q[0], hq + lip, q[1]], [p[0], hp + lip, p[1]], hint, SIDE);
      m.quad([p[0], hp - 0.25, p[1]], [q[0], hq - 0.25, q[1]], [q[0], hq + foot, q[1]], [p[0], hp + foot, p[1]], hint, SIDE_FOOT);
    }
  }
  // Round the letter: a crisp dark band at the concrete (the outline that keeps it legible from campus), then a
  // ragged apron of pale trodden dust 1-1.8 m wide fading into the straw (vertex alpha), plus a faint trail
  // trodden up to the foot of the C from the path below it.
  const apron = new Apron();
  const wobble = (x: number, z: number) => 1.0 + 0.8 * hashXZ(Math.round(x / 1.7) * 1.7, Math.round(z / 1.7) * 1.7);
  {
    // Outline resampled every ~1 m, each point pushed out along the mitred outward normal.
    const ring: { p: P2; o: P2 }[] = [];
    const nrm = (A: P2, B: P2): P2 => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]); const ea = (B[0] - A[0]) / l, eb = (B[1] - A[1]) / l; return ccw ? [eb, -ea] : [-eb, ea]; };
    for (let i = 0; i < outline.length; i++) {
      const Pv = outline[(i + outline.length - 1) % outline.length], A = outline[i], B = outline[(i + 1) % outline.length];
      const n0 = nrm(Pv, A), n1 = nrm(A, B);
      let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml; mz /= ml;
      const k = 1 / Math.max(0.5, mx * n1[0] + mz * n1[1]);
      ring.push({ p: A, o: [mx * k, mz * k] });
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const n = Math.max(1, Math.ceil(len / 1.0));
      for (let s2 = 1; s2 < n; s2++) ring.push({ p: [A[0] + (B[0] - A[0]) * (s2 / n), A[1] + (B[1] - A[1]) * (s2 / n)], o: n1 });
    }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const aw = toWorld(a.p), bw = toWorld(b.p);
      const wa = wobble(aw[0], aw[1]), wb = wobble(bw[0], bw[1]);
      const ai = toWorld([a.p[0] - a.o[0] * 0.05, a.p[1] - a.o[1] * 0.05]), bi = toWorld([b.p[0] - b.o[0] * 0.05, b.p[1] - b.o[1] * 0.05]);
      const am = toWorld([a.p[0] + a.o[0] * wa * 0.45, a.p[1] + a.o[1] * wa * 0.45]), bm = toWorld([b.p[0] + b.o[0] * wb * 0.45, b.p[1] + b.o[1] * wb * 0.45]);
      const ao = toWorld([a.p[0] + a.o[0] * wa, a.p[1] + a.o[1] * wa]), bo = toWorld([b.p[0] + b.o[0] * wb, b.p[1] + b.o[1] * wb]);
      // A crisp dark band hugging the concrete, then pale dust fading out into the straw.
      const ae = toWorld([a.p[0] + a.o[0] * 0.32, a.p[1] + a.o[1] * 0.32]), be = toWorld([b.p[0] + b.o[0] * 0.32, b.p[1] + b.o[1] * 0.32]);
      apron.strip([ai, bi], [ae, be], 0.92, 0.92, h, EDGE);
      apron.strip([ae, be], [am, bm], 0.55, 0.4, h);
      apron.strip([am, bm], [ao, bo], 0.4, 0, h);
    }
  }
  {
    // The spur: from the nearest point of the trail below to the middle of the bottom bar.
    const footC = toWorld([WID / 2 - BAR / 2 - 0.5, -H / 2 - 0.6]);
    let best: P2 | null = null, bd = 45;
    for (const pth of ctx.world.paths) {
      if (pth.kind !== 'path' && pth.kind !== 'footway') continue;
      for (let i = 0; i + 1 < pth.points.length; i++) {
        const [ax, az] = pth.points[i], [bx, bz] = pth.points[i + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((footC[0] - ax) * dx + (footC[1] - az) * dz) / l2));
        const qx = ax + dx * t, qz = az + dz * t;
        const d = Math.hypot(qx - footC[0], qz - footC[1]);
        if (d < bd && d > 2) { bd = d; best = [qx, qz]; }
      }
    }
    if (best) {
      const n = Math.max(2, Math.ceil(bd / 1.0));
      const dx = (footC[0] - best[0]) / bd, dz = (footC[1] - best[1]) / bd;
      const side: P2 = [-dz, dx];
      let prevL: P2 | null = null, prevR: P2 | null = null, prevLo: P2 | null = null, prevRo: P2 | null = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const bend = Math.sin(t * Math.PI) * 1.2;
        const cx = best[0] + (footC[0] - best[0]) * t + side[0] * bend, cz = best[1] + (footC[1] - best[1]) * t + side[1] * bend;
        const w = 0.25 + 0.1 * hashXZ(cx, cz);
        const L: P2 = [cx + side[0] * w, cz + side[1] * w], R: P2 = [cx - side[0] * w, cz - side[1] * w];
        const Lo: P2 = [cx + side[0] * (w + 0.35), cz + side[1] * (w + 0.35)], Ro: P2 = [cx - side[0] * (w + 0.35), cz - side[1] * (w + 0.35)];
        if (prevL && prevR && prevLo && prevRo) {
          // A faint trail: pale dust at a third strength, never darker than the apron.
          apron.strip([prevL, L], [prevR, R], 0.3, 0.3, h);
          apron.strip([prevL, L], [prevLo, Lo], 0.3, 0, h);
          apron.strip([prevR, R], [prevRo, Ro], 0.3, 0, h);
        }
        prevL = L; prevR = R; prevLo = Lo; prevRo = Ro;
      }
    }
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
  // Painted concrete: the shared gold, less metallic so it reads as paint in low sun.
  const shared = ctx.mats.gold as THREE.MeshStandardMaterial;
  const mat = shared.clone();
  // Brighter, matte paint (a shiny gold took the sky's blue and went dull from campus), with a touch of its own
  // light so it stays legible on the hill in shade.
  mat.color.set(0xf4c21c);
  mat.vertexColors = true;
  mat.metalness = 0;
  mat.roughness = 0.75;
  mat.emissive = new THREE.Color(0xf4c21c);
  mat.emissiveIntensity = 0.05;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'big C';
  const group = new THREE.Group();
  group.name = 'big-c';
  group.add(mesh, rimMesh);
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
