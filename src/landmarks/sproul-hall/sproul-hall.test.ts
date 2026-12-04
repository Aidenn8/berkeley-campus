import { describe, expect, it } from 'vitest';
import lm from './index';
import { CB, CB_RIDGE, EL, EL_TOP, F, NW, SW, W_RIDGE, wx, wz, toU, toV, FOUNTAIN } from './frame';
import type { Collider } from '../../engine/types';
import { buildForTest, colliderBottom, colliderTop, hasRealData, stats, standHeight, walkableHeight } from './testctx';

describe.skipIf(!hasRealData)('Sproul Hall on the shipped data', async () => {
  const built = await buildForTest(lm);
  const world = built.world;
  const b = world.buildings.find((x) => x.name === 'Sproul Hall')!;
  const all = stats(built.obj.getObjectByName('sproul-hall-near')!);
  const core = stats(built.obj.getObjectByName('sproul-hall-core')!);
  /** The hall's own wall masses (the plaza adds small prisms of its own). */
  const masses = built.colliders.filter((c): c is Extract<Collider, { kind: 'prism' }> => c.kind === 'prism' && c.yMax > 91);

  it('replaces resolve to the real OSM building', () => {
    expect(lm.replaces).toEqual(['Sproul Hall']);
    for (const key of lm.replaces) expect(world.buildings.some((x) => x.name === key || x.id === key)).toBe(true);
    expect(b.id).toBe('w24025028');
  });

  it('has no NaN positions and stays within budget', () => {
    expect(all.nan).toBe(false);
    expect(all.tris).toBeLessThanOrEqual(50000);
    expect(core.tris).toBeLessThanOrEqual(30000); // what is left of it beyond the detail distance
    expect(core.calls).toBeLessThanOrEqual(12);
    expect(all.calls).toBeLessThanOrEqual(14);
    process.stderr.write(`sproul-hall: ${all.tris} triangles (${core.tris} far), ${all.calls} draw calls, ${built.lamps.length} lamps\n`);
  });

  it('the wall masses sit on the OSM footprint', () => {
    // footprint extent in the building frame vs. the hall's own wall prisms
    const fu = b.footprint.map(([x, z]) => toU(x, z)), fv = b.footprint.map(([x, z]) => toV(x, z));
    expect(masses.length).toBeGreaterThanOrEqual(4);
    const pu = masses.flatMap((c) => c.polygon.map(([x, z]) => toU(x, z)));
    const pv = masses.flatMap((c) => c.polygon.map(([x, z]) => toV(x, z)));
    expect(Math.abs(Math.min(...pu) - Math.min(...fu))).toBeLessThan(1);
    expect(Math.abs(Math.max(...pu) - Math.max(...fu))).toBeLessThan(1);
    expect(Math.abs(Math.min(...pv) - Math.min(...fv))).toBeLessThan(1);
    expect(Math.abs(Math.max(...pv) - Math.max(...fv))).toBeLessThan(1);
  });

  it('meets the ground: bases just below it, never floating', () => {
    for (const c of masses) {
      const lows = c.polygon.map(([x, z]) => world.heightAt(x, z));
      expect(colliderBottom(c)).toBeLessThan(Math.min(...lows));
      expect(Math.min(...lows) - colliderBottom(c)).toBeLessThan(0.85 + (Math.max(...lows) - Math.min(...lows)));
    }
  });

  it('roofs are walkable at the lidar heights', () => {
    const ridge = walkableHeight(built.walkables, wx((CB.u0 + CB.u1) / 2, 0), wz((CB.u0 + CB.u1) / 2, 0))!;
    expect(Math.abs(ridge - CB_RIDGE)).toBeLessThan(0.15);
    const wing = walkableHeight(built.walkables, wx(12, (NW.v0 + NW.v1) / 2), wz(12, (NW.v0 + NW.v1) / 2))!;
    expect(Math.abs(wing - W_RIDGE)).toBeLessThan(0.15);
    const sw = walkableHeight(built.walkables, wx(12, (SW.v0 + SW.v1) / 2), wz(12, (SW.v0 + SW.v1) / 2))!;
    expect(Math.abs(sw - W_RIDGE)).toBeLessThan(0.15);
    // east range: flat walkable top
    expect(masses.some((c) => c.walkableTop && Math.abs(colliderTop(c) - EL_TOP) < 0.1)).toBe(true);
    expect(EL.u1).toBeGreaterThan(CB.u1);
  });

  it('the Savio Steps climb from the plaza to the portico in risers of at most 0.4 m', () => {
    for (const v of [-9, 0, 9]) {
      let prev = standHeight(built, wx(-27, v), wz(-27, v), 90);
      expect(Math.abs(prev - 83.2)).toBeLessThan(0.25);
      for (let u = -27; u <= 2.5; u += 0.05) {
        const h = standHeight(built, wx(u, v), wz(u, v), prev + 0.45);
        expect(h - prev).toBeLessThanOrEqual(0.41);
        expect(prev - h).toBeLessThanOrEqual(0.41);
        prev = h;
      }
      expect(Math.abs(prev - F)).toBeLessThan(0.05);
    }
  });

  it("Ludwig's Fountain sits at the OSM fountain with a rim at seat height", () => {
    const f = world.points.fountains.find((p) => p.name === "Ludwig's Fountain")!;
    expect(Math.hypot(f.x - FOUNTAIN.x, f.z - FOUNTAIN.z)).toBeLessThan(1.5);
    const rimTop = standHeight(built, FOUNTAIN.x + 3.3, FOUNTAIN.z, 90);
    expect(rimTop - world.heightAt(FOUNTAIN.x + 3.3, FOUNTAIN.z)).toBeGreaterThan(0.3);
    expect(rimTop - world.heightAt(FOUNTAIN.x + 3.3, FOUNTAIN.z)).toBeLessThan(0.6);
  });

  it('has the portico columns, plaza lamps and colliders', () => {
    expect(built.colliders.filter((c) => c.kind === 'cylinder' && c.radius > 0.7).length).toBe(4);
    expect(built.lamps.length).toBeGreaterThanOrEqual(6);
    for (const l of built.lamps) expect(l.y - world.heightAt(l.x, l.z)).toBeGreaterThan(3);
    expect((lm.views ?? []).length).toBeGreaterThanOrEqual(2);
    expect((lm.views ?? []).length).toBeLessThanOrEqual(4);
  });
});
