import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../data/stub';
import type { Traffic } from '../data/types';
import { pointInPolygon } from './grove';
import {
  bannerLamp, bikeParked, bikeTimeFactor, clubTableOut, planCampusProps, propModels, propShown, rackFill, TELEGRAPH_VENDORS, vendorOut, weekdayOf, type PropItem,
} from './campusProps';
import { sproulX, sproulZ } from './plants';
import { ART, ART_KINDS, artModels } from './sculptures';

describe('club tables on Sproul', () => {
  const hashes = Array.from({ length: 400 }, (_, i) => (i * 0.618034) % 1);
  const out = (wd: number, h: number) => hashes.filter((k) => clubTableOut(wd, h, k)).length;

  it('are out on weekday middays', () => {
    for (const wd of [1, 2, 3, 4, 5]) expect(out(wd, 12.5)).toBeGreaterThan(hashes.length * 0.6);
  });
  it('are never out at weekends', () => {
    for (const h of [10, 12, 14]) { expect(out(0, h)).toBe(0); expect(out(6, h)).toBe(0); }
  });
  it('are never out at night or early morning', () => {
    for (const h of [0, 3, 7, 8.9, 17, 19, 21.5, 23.9]) expect(out(3, h)).toBe(0);
  });
  it('set up and pack away gradually', () => {
    expect(out(2, 9.8)).toBeGreaterThan(0);
    expect(out(2, 9.8)).toBeLessThan(out(2, 12));
    expect(out(2, 16)).toBeLessThan(out(2, 12));
  });
  it('vary from day to day', () => {
    const a = hashes.map((k) => clubTableOut(2, 12, k, 100));
    const b = hashes.map((k) => clubTableOut(2, 12, k, 101));
    expect(a).not.toEqual(b);
  });
});

describe('bikes in racks', () => {
  it('leave some racks empty and fill some', () => {
    const fills = Array.from({ length: 200 }, (_, i) => rackFill((i + 0.5) / 200));
    expect(fills.filter((f) => f === 0).length).toBeGreaterThan(10);
    expect(fills.filter((f) => f === 1).length).toBeGreaterThan(10);
  });
  it('are fewer at night', () => {
    expect(bikeTimeFactor(2)).toBeLessThan(0.5);
    expect(bikeTimeFactor(12)).toBe(1);
    let day = 0, night = 0;
    for (let r = 0; r < 300; r++) for (let s = 0; s < 3; s++) {
      if (bikeParked((r + 0.5) / 300, s, 12)) day++;
      if (bikeParked((r + 0.5) / 300, s, 23)) night++;
    }
    expect(night).toBeLessThan(day * 0.6);
    expect(night).toBeGreaterThan(0);
  });
});

describe('public art', () => {
  const art = (name?: string) => planCampusProps({ buildings: [], paths: [], points: { lamps: [], benches: [], bikeRacks: [], fountains: [] } as never, details: { artwork: [{ x: 0, z: 0, name }] } as never }, { heightAt: () => 5 })
    .filter((it) => it.kind.startsWith('art'));
  it('stands only where a known work stands, each with its own model', () => {
    expect(art('The Football Players')[0]).toMatchObject({ kind: 'artPlayers', y: 5 });
    expect(art('Mitchell Monument')[0].kind).toBe('artPillar');
    expect(art('Student Union Piano')[0].kind).toBe('artPiano');
    expect(art('Grizzly Bear')[0].kind).toBe('artBearRock');
    expect(art('Nobody knows this one')).toEqual([]);
    expect(art()).toEqual([]);
  });
  it('is on the ground, of a believable size and light', () => {
    for (const [kind, g] of Object.entries(artModels())) {
      const b = g.boundingBox!;
      expect(b.min.y, kind).toBeLessThan(0.12);
      expect(b.max.y, kind).toBeGreaterThan(1.2);
      expect(b.max.y, kind).toBeLessThan(5.5);
      expect(g.getAttribute('position').count / 3, kind).toBeLessThan(3000);
      g.dispose();
    }
    for (const a of Object.values(ART)) expect(ART_KINDS).toContain(a.kind);
  });
});

describe('calendar', () => {
  it('knows the weekday', () => {
    expect(weekdayOf(2026, 11, 30)).toBe(1); // Monday
    expect(weekdayOf(2026, 11, 28)).toBe(6); // Saturday
  });
});

describe('campus prop placement', () => {
  const world = makeStubWorld();
  world.points.bikeRacks = [{ x: 30, z: 30, yaw: 0.4 }, { x: -50, z: 140, yaw: 1.2 }, { x: 100, z: -150, yaw: 2 }, { x: 5, z: -60, yaw: 0 }];
  world.points.benches = Array.from({ length: 24 }, (_, i) => ({ x: -150 + i * 13, z: 20 + (i % 3) * 7, yaw: (i * 0.7) % 6.28 }));
  const env = { heightAt: (x: number, z: number) => world.heightAt(x, z) };
  const items = planCampusProps({ buildings: world.buildings, paths: world.paths, points: world.points, details: world.details, traffic: world.traffic }, env);
  const of = (k: (it: PropItem) => boolean) => items.filter(k);

  it('places the data bins, bikes at the racks and the art', () => {
    expect(of((it) => it.kind === 'bin' || it.kind === 'binTrio').length).toBeGreaterThanOrEqual(world.details!.trashCans.length);
    const bikes = of((it) => it.kind === 'bike');
    expect(bikes.length).toBeGreaterThan(0);
    for (const b of bikes) expect(world.points.bikeRacks.some((r) => Math.hypot(r.x - b.x, r.z - b.z) < 1.6)).toBe(true);
    expect(of((it) => it.kind.startsWith('art')).length).toBe(world.details!.artwork.filter((a) => ART[a.name ?? '']).length);
  });

  it('adds bins beside benches when the data has few', () => {
    const benchBins = of((it) => (it.kind === 'bin' || it.kind === 'binTrio') && world.points.benches.some((b) => Math.hypot(b.x - it.x, b.z - it.z) < 2));
    expect(benchBins.length).toBeGreaterThan(0);
  });

  it('keeps everything out of footprints', () => {
    const solid = items.filter((it) => it.kind !== 'bike');
    expect(solid.filter((it) => world.buildings.some((b) => pointInPolygon(it.x, it.z, b.footprint)))).toEqual([]);
  });

  it('gives solid props colliders and leaves bikes walk-through', () => {
    for (const it of items) {
      if (it.kind === 'bike' || it.kind === 'banner') expect(it.collider).toBeUndefined(); // banners hang on lamp posts (the post has its own)
      else expect(it.collider).toBeTruthy();
    }
  });

  it('puts club tables on Upper Sproul, timed by the club rule', () => {
    const tables = of((it) => it.rule === 'club');
    expect(tables.length).toBeGreaterThan(10);
    for (const t of tables) {
      // Inside the Upper Sproul rectangle of the Sproul frame.
      const u = (t.x - sproulX(0, 0)) * Math.cos((9.75 * Math.PI) / 180) - (t.z - sproulZ(0, 0)) * Math.sin((9.75 * Math.PI) / 180);
      expect(u).toBeGreaterThan(-40);
      expect(u).toBeLessThan(-25);
    }
    expect(tables.filter((t) => propShown(t, 3, 12)).length).toBeGreaterThan(tables.length * 0.5);
    expect(tables.filter((t) => propShown(t, 3, 21.5)).length).toBe(0);
    expect(tables.filter((t) => propShown(t, 0, 12)).length).toBe(0);
  });

  it('skips spots something solid already stands on', () => {
    const blocked = (x: number, z: number) => Math.hypot(x - 6, z - 6) < 3;
    const got = planCampusProps({ buildings: world.buildings, paths: world.paths, points: world.points, details: world.details }, { ...env, blocked });
    expect(got.some((it) => it.kind !== 'bike' && Math.hypot(it.x - 6, it.z - 6) < 2.5)).toBe(false);
  });

  it('keeps art off walls (murals) and out of footprints', () => {
    const b = world.buildings[0];
    const [x0, z0] = b.footprint[0];
    const details = { ...world.details!, artwork: [{ x: x0 + 0.5, z: z0, name: 'Voyage' }, { x: 0, z: 14, name: 'Voyage' }] };
    const got = planCampusProps({ buildings: world.buildings, paths: world.paths, points: world.points, details }, env);
    expect(got.filter((it) => it.kind.startsWith('art'))).toHaveLength(1);
  });
});

describe('prop models', () => {
  it('share one attribute layout (one batched draw) and stay light', () => {
    const models = propModels();
    for (const [k, g] of Object.entries(models)) {
      expect(g.index, k).toBeNull();
      expect(Object.keys(g.attributes).sort(), k).toEqual(['aPaint', 'color', 'normal', 'position']);
      expect(g.getAttribute('position').count / 3, k).toBeLessThan(k.startsWith('art') ? 3000 : 1500);
    }
    // No zero or broken normals (a NaN in the shader would smear black through the bloom).
    for (const [k, g] of Object.entries(models)) {
      const n = g.getAttribute('normal');
      let bad = 0;
      for (let i = 0; i < n.count; i++) { const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)); if (!(l > 0.9 && l < 1.1)) bad++; }
      expect(bad, k).toBe(0);
    }
    expect(models.bike.getAttribute('position').count / 3).toBeLessThan(500);
    expect(models.bin.getAttribute('position').count / 3).toBeLessThan(400);
  });
});

describe('Telegraph street vendors and lamp banners', () => {
  it('the row of stalls leaves the side streets and their crosswalks free', () => {
    const T = TELEGRAPH_VENDORS, src = makeStubWorld();
    const at = (s: number, out: number): [number, number] => [T.ax + T.dx * s + T.nx * out, T.az + T.dz * s + T.nz * out];
    // A street through the row at s = 85, 10 m wide, with a crosswalk across the avenue on either side of it.
    const edge = { ...src.traffic!.edges[0], kind: 'road' as const, width: 10, points: [at(85, -60), at(85, 60)] };
    const along = { ...edge, width: 12, points: [at(-50, 10.5), at(200, 10.5)] };
    const cross = [76, 94].map((s) => { const [x, z] = at(s, 10.5); return { ...src.traffic!.crossings[0], x, z, edge: 1, width: 4 }; });
    const plan = (traffic?: Pick<Traffic, 'entrances' | 'edges' | 'crossings'>) => planCampusProps({ buildings: [], paths: [], points: { ...src.points, lamps: [] }, traffic }, { heightAt: () => 0 })
      .filter((i) => i.rule === 'vendor').map((i) => (i.x - T.ax) * T.dx + (i.z - T.az) * T.dz);
    const all = plan(), left = plan({ entrances: [], edges: [edge, along], crossings: cross });
    expect(all.some((s) => Math.abs(s - 85) < 11)).toBe(true);
    expect(left.length).toBeGreaterThan(6);
    for (const s of left) expect(Math.abs(s - 85) > 11.5).toBe(true);
  });

  const hashes = Array.from({ length: 200 }, (_, i) => (i * 0.618034) % 1);
  it('vendors are out through the afternoon and gone at night', () => {
    const at = (wd: number, h: number) => hashes.filter((k) => vendorOut(wd, h, k)).length;
    expect(at(3, 14)).toBeGreaterThan(hashes.length * 0.9);
    expect(at(6, 14)).toBeGreaterThan(hashes.length * 0.9);
    for (const h of [0, 6, 9.5, 19.5, 22]) expect(at(3, h)).toBe(0);
    expect(at(1, 14)).toBeLessThan(at(3, 14));
  });
  it('the vendor rule drives propShown', () => {
    expect(propShown({ rule: 'vendor', h: 0.2, slot: 0 }, 3, 14)).toBe(true);
    expect(propShown({ rule: 'vendor', h: 0.2, slot: 0 }, 3, 22)).toBe(false);
  });
  it('banners hang on street masts of the shopping streets, about half of them, not on campus lanterns as a rule', () => {
    expect([0, 1, 2, 3].some((i) => bannerLamp(-150, 500, i, false))).toBe(false);
    expect([0, 1, 2, 3].some((i) => bannerLamp(0, 0, i, true))).toBe(false);
    const n = Array.from({ length: 400 }, (_, i) => bannerLamp(-150, 500, i, true)).filter(Boolean).length;
    expect(n).toBeGreaterThan(160);
    expect(n).toBeLessThan(280);
  });

  it('vendor and banner models exist', () => {
    const m = propModels();
    for (const k of ['vendorA', 'vendorB', 'banner'] as const) expect(m[k].getAttribute('position').count).toBeGreaterThan(30);
  });
});
