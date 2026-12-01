import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../data/stub';
import { pointInPolygon } from './grove';
import {
  artKind, bannerLamp, bikeParked, bikeTimeFactor, clubTableOut, planCampusProps, propModels, propShown, rackFill, vendorOut, weekdayOf, type PropItem,
} from './campusProps';
import { sproulX, sproulZ } from './plants';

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
  it('gives named bears a generic animal, lanterns a lantern, the rest an abstract piece', () => {
    expect(artKind('Grizzly Bear', 0)).toBe('artBear');
    expect(artKind('Macchi Bears', 3)).toBe('artBear');
    expect(artKind('Japanese Lanterns', 1)).toBe('artLantern');
    for (let i = 0; i < 20; i++) expect(['artStack', 'artRing', 'artTwist', 'artOrb']).toContain(artKind(i % 2 ? 'Standing Waves' : undefined, i));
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
    expect(of((it) => it.kind.startsWith('art')).length).toBe(world.details!.artwork.length);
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
    const details = { ...world.details!, artwork: [{ x: x0 + 0.5, z: z0, name: 'mural' }, { x: 0, z: 14 }] };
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
      expect(g.getAttribute('position').count / 3, k).toBeLessThan(1500);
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
  it('banners hang on campus lamps only, about half of them', () => {
    expect(bannerLamp(-150, 500, 1) || bannerLamp(-150, 500, 2) || bannerLamp(-150, 500, 3)).toBe(false);
    const n = Array.from({ length: 400 }, (_, i) => bannerLamp(0, 0, i)).filter(Boolean).length;
    expect(n).toBeGreaterThan(150);
    expect(n).toBeLessThan(290);
  });
  it('vendor and banner models exist', () => {
    const m = propModels();
    for (const k of ['vendorA', 'vendorB', 'banner'] as const) expect(m[k].getAttribute('position').count).toBeGreaterThan(30);
  });
});
