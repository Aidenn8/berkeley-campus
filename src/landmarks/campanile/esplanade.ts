/**
 * The Campanile Esplanade around the tower: the granite balustrade along the raised terrace's west edge,
 * the brick steps down to Campanile Way between their cheek walls, and the low walls at the east corners.
 * Lines are the OSM barrier=wall ways 235955411/413/414/415/416/418 and the steps way (world metres, same
 * projection as the baked world); heights come from the lidar ground at build time.
 */
import type { Collider } from '../../engine/types';
import type { MeshBuilder, V3 } from './geo';
import { hash } from './geo';

type P = [number, number];

export const ESPLANADE = {
  /** Terrace edge north and south of the steps; the outside (lower) side is found from the ground. */
  edges: [
    [[-17.97, 1.35], [-21.98, -11.43], [-17.11, -12.96]],
    [[-15.74, 8.75], [-12.07, 21.8], [-6.9, 20.36]],
    // west edge of the plaza across South Hall Road, either side of its steps (lidar; Commons "UC-Berkeley-001-campanile-way-view-west", 2015)
    [[-69.16, 11.76], [-70.6, 6.98]],
    [[-64.05, 28.6], [-62.6, 33.39]],
  ] as P[][],
  /** Brick steps at the west edge of that plaza: the middle of the top and of the bottom, and their width. */
  plazaSteps: { top: [-65.27, 19.78] as P, bottom: [-67.18, 20.36] as P, width: 17.4 },
  /** Brick steps up to the lawns north of the tower from the path on their west side (Openverse 41330fdf, looking down from the tower; lidar). */
  lawnSteps: { top: [-26.95, -39.7] as P, bottom: [-33.15, -37.7] as P, width: 6, walls: true },
  /** Steps way, top (by the tower) to bottom (Campanile Way). */
  steps: { top: [-11.4, 3.0] as P, bottom: [-22.3, 6.5] as P },
  /** Cheek walls either side of the steps. */
  cheeks: [
    [[-12.42, -0.32], [-21.71, 2.49]],
    [[-10.22, 6.99], [-19.31, 9.88]],
  ] as P[][],
  /** Low walls at the east corners. */
  low: [
    [[6.23, -20.73], [11.64, -22.42], [15.66, -9.13]],
    [[18.35, -0.84], [21.94, 11.03], [16.76, 12.72]],
  ] as P[][],
} as const;

export interface EsplanadeEnv {
  /** World ground height. */
  ground(x: number, z: number): number;
  /** World (x, y, z) → tower-local. */
  local(x: number, y: number, z: number): V3;
  stone: number;
}

/** A frame along a world segment: s along it, t to its left, y up (right-handed like x, y, z). */
function frame(a: P, b: P) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  const nx = -dz, nz = dx;
  return {
    L, dx, dz, nx, nz,
    /** World point at (s, t). */
    at: (s: number, t: number): P => [a[0] + dx * s + nx * t, a[1] + dz * s + nz * t],
    /** three.js rotation.y that maps a box's local +x onto the segment direction. */
    yaw: Math.atan2(-dz, dx),
  };
}

/** Oriented box in a segment frame (s along, t across, y up), written in tower-local coordinates. */
function obox(b: MeshBuilder, env: EsplanadeEnv, f: ReturnType<typeof frame>, s0: number, s1: number, y0: number, y1: number, t0: number, t1: number, skip = '', top?: () => void): void {
  const q = (s: number, y: number, t: number) => {
    const [x, z] = f.at(s, t);
    return env.local(x, y, z);
  };
  // same face pattern as MeshBuilder.box with x→s, z→t (s, y, t is right-handed)
  if (!skip.includes('pt')) b.quad(q(s0, y0, t1), q(s1, y0, t1), q(s1, y1, t1), q(s0, y1, t1));
  if (!skip.includes('nt')) b.quad(q(s1, y0, t0), q(s0, y0, t0), q(s0, y1, t0), q(s1, y1, t0));
  if (!skip.includes('ps')) b.quad(q(s1, y0, t1), q(s1, y0, t0), q(s1, y1, t0), q(s1, y1, t1));
  if (!skip.includes('ns')) b.quad(q(s0, y0, t0), q(s0, y0, t1), q(s0, y1, t1), q(s0, y1, t0));
  top?.();
  if (!skip.includes('py')) b.quad(q(s0, y1, t1), q(s1, y1, t1), q(s1, y1, t0), q(s0, y1, t0));
}

function boxCollider(f: ReturnType<typeof frame>, s0: number, s1: number, y0: number, y1: number, t0: number, t1: number, opts: { climbable?: boolean; walkableTop?: boolean }): Collider {
  const [cx, cz] = f.at((s0 + s1) / 2, (t0 + t1) / 2);
  return { kind: 'box', center: [cx, (y0 + y1) / 2, cz], half: [(s1 - s0) / 2, (y1 - y0) / 2, (t1 - t0) / 2], yaw: f.yaw, ...opts };
}

const RAIL = 0.18, PLINTH = 0.2, BAL_H = 1.05;

export function buildEsplanade(stone: MeshBuilder, brick: MeshBuilder, env: EsplanadeEnv): Collider[] {
  const cols: Collider[] = [];
  const g = env.ground;
  stone.glow = 0.14;

  // ---- terrace balustrades on retaining walls
  for (const line of ESPLANADE.edges) {
    for (let i = 0; i + 1 < line.length; i++) {
      const f = frame(line[i], line[i + 1]);
      // which side is the terrace? sample both sides along the segment
      let left = 0, right = 0, lowOut = Infinity, highIn = -Infinity;
      for (let k = 0; k <= 6; k++) {
        const s = (f.L * k) / 6;
        left += g(...f.at(s, 1.6));
        right += g(...f.at(s, -1.6));
      }
      const outSign = left < right ? 1 : -1; // +t is outside when the left side is lower
      for (let k = 0; k <= 6; k++) {
        const s = (f.L * k) / 6;
        lowOut = Math.min(lowOut, g(...f.at(s, outSign * 1.4)), g(...f.at(s, 0)));
        highIn = Math.max(highIn, g(...f.at(s, -outSign * 1.6)));
      }
      const terrace = Math.max(highIn, lowOut + 0.3);
      const base = lowOut - 0.4, plinth = terrace + PLINTH, top = terrace + BAL_H;
      stone.color(env.stone, 0.95);
      obox(stone, env, f, 0, f.L, base, plinth, -0.26, 0.26);
      // moulded band on the outside at terrace level
      stone.color(env.stone, 1.0);
      const tb = outSign > 0 ? [0.25, 0.33] : [-0.33, -0.25];
      obox(stone, env, f, 0, f.L, terrace - 0.12, terrace + 0.06, tb[0], tb[1], outSign > 0 ? 'nt' : 'pt');
      // pedestals at the ends and every ~3.5 m, balusters between, top rail
      const nb = Math.max(1, Math.round(f.L / 3.5));
      const posts = Array.from({ length: nb + 1 }, (_, j) => (f.L * j) / nb);
      stone.color(env.stone, 1.02);
      for (const s of posts) {
        const s0 = Math.max(0, s - 0.28), s1 = Math.min(f.L, s + 0.28);
        obox(stone, env, f, s0, s1, plinth, top + 0.06, -0.3, 0.3);
      }
      obox(stone, env, f, 0, f.L, top - RAIL, top, -0.25, 0.25);
      stone.color(env.stone, 1.0);
      for (let j = 0; j < nb; j++) {
        const s0 = posts[j] + 0.28, s1 = posts[j + 1] - 0.28, n = Math.max(1, Math.round((s1 - s0) / 0.3));
        for (let m = 0; m < n; m++) {
          const [x, z] = f.at(s0 + ((m + 0.5) * (s1 - s0)) / n, 0);
          const [lx, ly, lz] = env.local(x, plinth, z);
          const h = top - RAIL - plinth;
          stone.lathe([[0.07, ly], [0.1, ly + 0.12 * h], [0.115, ly + 0.36 * h], [0.075, ly + 0.62 * h], [0.055, ly + 0.8 * h], [0.08, ly + 0.92 * h], [0.08, ly + h]], 6, lx, lz);
        }
      }
      cols.push(boxCollider(f, 0, f.L, base, plinth, -0.26, 0.26, { climbable: true, walkableTop: true }));
      // the balustrade itself: on the outer half, so a climber can vault onto the terrace behind it
      const bt = outSign > 0 ? [0.06, 0.26] : [-0.26, -0.06];
      cols.push(boxCollider(f, 0, f.L, plinth, top, bt[0], bt[1], { climbable: false, walkableTop: false }));
    }
  }

  // ---- brick steps between the cheek walls
  const st = frame(ESPLANADE.steps.top, ESPLANADE.steps.bottom);
  // the stair runs between the two cheek walls: find their offsets across the stair
  const cross = (p: P) => (p[0] - ESPLANADE.steps.top[0]) * st.nx + (p[1] - ESPLANADE.steps.top[1]) * st.nz;
  const tA = cross(ESPLANADE.cheeks[0][0]), tB = cross(ESPLANADE.cheeks[1][0]);
  const tLo = Math.min(tA, tB) + 0.25, tHi = Math.max(tA, tB) - 0.25;
  const run = 10.6;
  const yTop = g(...st.at(0, (tLo + tHi) / 2)) + 0.04, yBot = g(...st.at(run, (tLo + tHi) / 2));
  const n = Math.max(3, Math.round((yTop - yBot) / 0.16));
  const tread = run / n;
  const ground0 = Math.min(yBot, g(...st.at(run, tLo)), g(...st.at(run, tHi))) - 0.5;
  let prev = Infinity;
  const surface: number[] = [];
  for (let k = 0; k < n; k++) {
    const s0 = k * tread, s1 = (k + 1) * tread;
    let y = yTop - ((yTop - yBot) * k) / n;
    // keep every tread clear of the lidar ramp beneath it
    for (const s of [s0, (s0 + s1) / 2, s1]) for (const t of [tLo, (tLo + tHi) / 2, tHi]) y = Math.max(y, g(...st.at(s, t)) + 0.03);
    y = Math.min(y, prev);
    prev = y;
    surface.push(y);
    const tone = 0.9 + hash(k, 17) * 0.18;
    // Brick steps (Commons "Berkeley (52812220937)", 2023): risers well in shade, a worn, paler nosing on each edge, so that the
    // flight reads as steps from across the street.
    brick.color(0x8a4f42, 0.7 * tone); // risers in shade
    obox(brick, env, st, s0, s1, ground0, y, tLo, tHi, k > 0 ? 'ns' : '', () => brick.color(0xb06e5f, tone));
    brick.color(0xc98f80, 1);
    obox(brick, env, st, s1 - 0.06, s1 + 0.02, y - 0.04, y + 0.01, tLo, tHi, 'pt nt');
    cols.push(boxCollider(st, s0, s1, ground0, y, tLo, tHi, { climbable: false, walkableTop: true }));
  }
  const stairY = (s: number) => surface[Math.min(n - 1, Math.max(0, Math.floor(s / tread)))];

  // ---- cheek walls: coping follows the steps, never lower than a kerb at terrace level near the top
  const terraceTop = yTop + 0.1;
  for (const line of ESPLANADE.cheeks) {
    const f = frame(line[0], line[1]);
    const pieces = Math.round(f.L / 0.9);
    for (let k = 0; k < pieces; k++) {
      const s0 = (f.L * k) / pieces, s1 = (f.L * (k + 1)) / pieces;
      const [mx, mz] = f.at((s0 + s1) / 2, 0);
      const along = (mx - ESPLANADE.steps.top[0]) * st.dx + (mz - ESPLANADE.steps.top[1]) * st.dz;
      const inTerrace = along < 5.8;
      const top = Math.max(stairY(along) + 0.95, inTerrace ? terraceTop + 0.15 : -Infinity);
      const bottom = Math.min(g(mx, mz), stairY(along)) - 0.6;
      stone.color(env.stone, 0.96 + hash(k, 23) * 0.04);
      obox(stone, env, f, s0, s1, bottom, top - 0.12, -0.25, 0.25);
      stone.color(env.stone, 1.03);
      obox(stone, env, f, s0 - 0.01, s1 + 0.01, top - 0.12, top, -0.3, 0.3);
      cols.push(boxCollider(f, s0, s1, bottom, top, -0.3, 0.3, { climbable: true, walkableTop: true }));
    }
  }

  // ---- steps at the west edge of the plaza, and up to the lawns
  for (const p of [ESPLANADE.plazaSteps, ESPLANADE.lawnSteps]) {
    const f = frame(p.top, p.bottom), w = p.width / 2;
    const hi = g(...f.at(-1.2, 0)), lo = g(...f.at(f.L + 1.0, 0)), n = Math.max(3, Math.round((hi - lo) / 0.15));
    const tops: number[] = [];
    for (let k = 0; k < n; k++) {
      const s0 = (f.L * k) / n, s1 = (f.L * (k + 1)) / n, tone = 0.95 + hash(k, 41) * 0.1;
      // clear of the lidar ramp beneath, as long as each step still goes down
      const ramp = Math.max(...[-0.8, 0, 0.8].flatMap((t) => [s0, s1].map((s) => g(...f.at(s, t * w))))) + 0.02;
      const y = Math.min(Math.max(hi + 0.02 - ((hi - lo) * k) / n, ramp), (tops[k - 1] ?? Infinity) - (k ? 0.04 : 0));
      tops.push(y);
      brick.color(0x8a4a3c, 0.85);
      obox(brick, env, f, s0, s1, lo - 0.4, y, -w, w, k > 0 ? 'ns' : '', () => brick.color(0xa3604e, tone));
      cols.push(boxCollider(f, s0, s1, lo - 0.4, y, -w, w, { climbable: false, walkableTop: true }));
    }
    if (!('walls' in p)) continue;
    // low white walls up both sides, from a block at the top
    for (const e of [-1, 1]) {
      const t = (d: number): [number, number] => (e < 0 ? [-w - d, -w + 0.02] : [w - 0.02, w + d]);
      stone.color(env.stone, 1);
      obox(stone, env, f, -0.5, 0.7, hi - 0.6, hi + 0.75, ...t(0.75));
      const pieces = Math.ceil(n / 2);
      for (let k = 0; k < pieces; k++) {
        const s0 = Math.max(0.7, (f.L * k) / pieces), s1 = (f.L * (k + 1)) / pieces + (k === pieces - 1 ? 0.3 : 0);
        const top = Math.max(tops[k * 2], g(...f.at((s0 + s1) / 2, e * (w + 0.6)))) + 0.3;
        obox(stone, env, f, s0, s1, lo - 0.5, top, ...t(0.42));
        cols.push(boxCollider(f, s0, s1, lo - 0.5, top, ...t(0.42), { climbable: true, walkableTop: true }));
      }
      cols.push(boxCollider(f, -0.5, 0.7, hi - 0.6, hi + 0.75, ...t(0.75), { climbable: true, walkableTop: true }));
    }
  }

  // ---- low walls at the east corners
  for (const line of ESPLANADE.low) {
    for (let i = 0; i + 1 < line.length; i++) {
      const f = frame(line[i], line[i + 1]);
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k <= 4; k++) {
        const y = g(...f.at((f.L * k) / 4, 0));
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      stone.color(env.stone, 0.95);
      obox(stone, env, f, -0.22, f.L + 0.22, lo - 0.3, hi + 0.4, -0.22, 0.22);
      stone.color(env.stone, 1.03);
      obox(stone, env, f, -0.25, f.L + 0.25, hi + 0.4, hi + 0.5, -0.27, 0.27);
      cols.push(boxCollider(f, -0.25, f.L + 0.25, lo - 0.3, hi + 0.5, -0.27, 0.27, { climbable: true, walkableTop: true }));
    }
  }
  return cols;
}
