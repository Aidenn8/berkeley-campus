import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { BusRoute, Traffic } from '../../data/types';
import { decodeWorld, gunzip, type WorldFile } from '../../data/load';
import { BUS_PACE, BusService, busesPerHour } from './service';
import { VehicleSim } from './sim';
import { rng } from './specs';

const line = (trips?: number[]): BusRoute => ({ ref: 'T', edges: [], reversed: [], stops: [], trips });
const day = Array.from({ length: 24 }, (_, h) => (h < 5 ? 0 : h === 13 ? 5 : 2));

describe('bus service by the timetable', () => {
  it('sends off as many buses an hour as the table says, evenly spaced', () => {
    const sv = new BusService([line(day)], [2000], rng(3));
    const left = new Set<number>();
    for (let t = 0; t < 4 * 3600; t++) {
      sv.update(t, 13.5, 1);
      for (const q of sv.trips[0]) left.add(q.at);
    }
    const at = [...left].filter((a) => a >= 0).sort((a, b) => a - b);
    expect(at.length / 4).toBeGreaterThan(4.5);
    expect(at.length / 4).toBeLessThan(5.5);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(720 * 0.8);
  });

  it('has no buses in hours without any, and as many under way as the run takes', () => {
    const sv = new BusService([line(day)], [2000], rng(5));
    let n = 0;
    for (let k = 0; k < 400; k++) { sv.update(k, k % 2 ? 3 : 13, 1); n += sv.trips[0].length; if (k % 2) expect(sv.trips[0]).toHaveLength(0); }
    expect(n / 200).toBeCloseTo((5 * 2000) / BUS_PACE / 3600, 0);
    expect(busesPerHour(line(day), 13.9)).toBe(5);
    expect(busesPerHour(line(), 12)).toBeGreaterThan(0); // a line without a table still runs by day
    expect(busesPerHour(line(), 3)).toBe(0);
  });

  it('forgets a trip when its bus is gone or it is through', () => {
    const sv = new BusService([line(day)], [400], rng(1));
    sv.update(0, 13, 1);
    let t = 0;
    while (!sv.trips[0].length) sv.update(++t, 13, 1);
    const q = sv.trips[0][0];
    q.onRoad = true;
    sv.update(q.at + 500, 13, 1);
    expect(sv.trips[0]).toContain(q); // late, but still driving
    q.onRoad = false;
    q.done = true;
    sv.update(q.at + 501, 13, 1);
    expect(sv.trips[0]).not.toContain(q);
  });
});

const DATA = 'public/data/';
const file = existsSync(DATA + 'world.json') ? (JSON.parse(readFileSync(DATA + 'world.json', 'utf8')) as WorldFile) : null;

describe('buses downtown', () => {
  // Needs a bake with the timetable's counts (BusRoute.trips).
  it.runIf(file?.traffic?.busRoutes.some((r) => r.trips))('are a few at Shattuck & Center at 13:00, not one of every line', async () => {
    const packs: Record<string, ArrayBuffer> = {};
    for (const [name, p] of Object.entries(file!.packs)) {
      const b = readFileSync(DATA + p.file);
      packs[name] = await gunzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    }
    const t = decodeWorld(file!, packs, 'https://example.org/data/').traffic as Traffic;
    const x = -893, z = 200;
    let sum = 0, n = 0;
    const ids = new Set<number>();
    const sim = new VehicleSim(t, { seed: 4, parkedShare: 0 });
    for (let k = 0; k < 600 * 15; k++) {
      sim.step({ dt: 1 / 15, hours: 13, density: 1, player: { x, y: 1e4, z, vx: 0, vz: 0, radius: 0.1 } });
      if (k % 15) continue;
      for (const v of sim.vehicles) if (v.bus && Math.hypot(v.x - x, v.z - z) < 95) { sum++; ids.add(v.id); }
      n++;
    }
    // The table has 45 an hour there: 7 or 8 in ten minutes. One of every line at all times made it about 45.
    expect(ids.size).toBeGreaterThan(2);
    expect(ids.size).toBeLessThan(16);
    expect(sum / n).toBeLessThan(3.5);
  }, 300_000);
});
