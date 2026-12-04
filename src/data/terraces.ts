/**
 * Heights of the raised decks and of the steps up to them (pipeline/bake/levels.py). The terrain grid runs under them,
 * because a wall does not fit into one height per metre; World.heightAt is the higher of the two.
 */
import type { Terraces, XZ } from './types';

type Deck = Terraces['decks'][number];
type Ramp = Terraces['ramps'][number];

const inRing = (x: number, z: number, ring: readonly XZ[]): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

/** Level of a deck at (x, z), whether inside its outline or not. */
export function deckLevel(d: Deck, x: number, z: number): number {
  const nz = d.y.length / d.nx;
  const fx = Math.min(d.nx - 1, Math.max(0, (x - d.x0) / d.cell)), fz = Math.min(nz - 1, Math.max(0, (z - d.z0) / d.cell));
  const ix = Math.min(Math.floor(fx), d.nx - 2), iz = Math.min(Math.floor(fz), nz - 2), tx = fx - ix, tz = fz - iz, i = iz * d.nx + ix;
  const a = d.y[i] * (1 - tx) + d.y[i + 1] * tx, b = d.y[i + d.nx] * (1 - tx) + d.y[i + d.nx + 1] * tx;
  return d.base + (a * (1 - tz) + b * tz) / 100;
}

/** Height of a flight of steps (a slope to walk on), NaN beside it. */
export function rampLevel(r: Ramp, x: number, z: number): number {
  let best = r.width / 2, y = NaN;
  for (let i = 1; i < r.pts.length; i++) {
    const [ax, az, ay] = r.pts[i - 1], [bx, bz, by] = r.pts[i], dx = bx - ax, dz = bz - az;
    const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
    if ((t < 0 && i === 1) || (t > 1 && i === r.pts.length - 1)) continue; // square ends
    const k = Math.min(1, Math.max(0, t)), d = Math.hypot(x - ax - dx * k, z - az - dz * k);
    if (d <= best) { best = d; y = ay + (by - ay) * k; }
  }
  return y;
}

const CELL = 32;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** (x, z) to the height of the deck or steps there, -Infinity where there is neither. */
export function terraceHeights(t: Terraces): (x: number, z: number) => number {
  const cells = new Map<number, ((x: number, z: number) => number)[]>();
  const put = (x: number[], z: number[], f: (x: number, z: number) => number) => {
    for (let j = Math.floor(Math.min(...z) / CELL); j <= Math.floor(Math.max(...z) / CELL); j++) {
      for (let i = Math.floor(Math.min(...x) / CELL); i <= Math.floor(Math.max(...x) / CELL); i++) {
        const k = key(i, j), l = cells.get(k);
        if (l) l.push(f); else cells.set(k, [f]);
      }
    }
  };
  for (const d of t.decks) put(d.ring.map((p) => p[0]), d.ring.map((p) => p[1]), (x, z) => (inRing(x, z, d.ring) ? deckLevel(d, x, z) : -Infinity));
  for (const r of t.ramps) {
    const w = r.width / 2;
    put(r.pts.flatMap((p) => [p[0] - w, p[0] + w]), r.pts.flatMap((p) => [p[1] - w, p[1] + w]), (x, z) => { const y = rampLevel(r, x, z); return Number.isNaN(y) ? -Infinity : y; });
  }
  return (x, z) => {
    const l = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    let y = -Infinity;
    if (l) for (const f of l) y = Math.max(y, f(x, z));
    return y;
  };
}
