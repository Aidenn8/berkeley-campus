import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import lm from './index';
import { CB, CB_RIDGE, EL, F, NW, SW, W_RIDGE, wx, wz, toU, toV, FOUNTAIN } from './frame';
import { buildForTest, colliderBottom, colliderTop, hasRealData, stats, standHeight, walkableHeight } from './testctx';

describe.skipIf(!hasRealData)('Sproul Hall on the shipped data', async () => {
  const built = await buildForTest(lm);
  const world = built.world;
  const b = world.buildings.find((x) => x.name === 'Sproul Hall')!;
  const all = stats(built.obj);
  const hall = stats(built.obj.getObjectByName('sproul-hall-building')!);

  it('replaces resolve to the real OSM building', () => {
    expect(lm.replaces).toEqual(['Sproul Hall']);
    for (const key of lm.replaces) expect(world.buildings.some((x) => x.name === key || x.id === key)).toBe(true);
    expect(b.id).toBe('w24025028');
  });

  it('has no NaN positions and stays within budget', () => {
    expect(all.nan).toBe(false);
    expect(all.tris).toBeLessThanOrEqual(40000);
    expect(all.calls).toBeLessThanOrEqual(12);
    process.stderr.write(`sproul-hall: ${all.tris} triangles, ${all.calls} draw calls, ${built.lamps.length} lamps\n`);
  });

  it('the wall masses sit on the OSM footprint', () => {
    // footprint extent in the building frame vs. the hall's own wall prisms
    const fu = b.footprint.map(([x, z]) => toU(x, z)), fv = b.footprint.map(([x, z]) => toV(x, z));
    const prisms = built.colliders.filter((c) => c.kind === 'prism');
    expect(prisms.length).toBe(4);
    const pu = prisms.flatMap((c) => (c.kind === 'prism' ? c.polygon.map(([x, z]) => toU(x, z)) : []));
    const pv = prisms.flatMap((c) => (c.kind === 'prism' ? c.polygon.map(([x, z]) => toV(x, z)) : []));
    expect(Math.abs(Math.min(...pu) - Math.min(...fu))).toBeLessThan(1);
    expect(Math.abs(Math.max(...pu) - Math.max(...fu))).toBeLessThan(1);
    expect(Math.abs(Math.min(...pv) - Math.min(...fv))).toBeLessThan(1);
    expect(Math.abs(Math.max(...pv) - Math.max(...fv))).toBeLessThan(1);
    // the visible building (with the steps in front) is centred on the footprint north-south
    const c = hall.box.getCenter(new THREE.Vector3());
    expect(Math.abs(toV(c.x, c.z) - toV(b.center[0], b.center[1]))).toBeLessThan(3);
  });

  it('meets the ground: base within 0.5 m below it, never floating', () => {
    for (const c of built.colliders.filter((x) => x.kind === 'prism')) {
      const ring = c.kind === 'prism' ? c.polygon : [];
      const lows = ring.map(([x, z]) => world.heightAt(x, z));
      const bottom = colliderBottom(c);
      expect(bottom).toBeLessThan(Math.min(...lows));
      expect(Math.min(...lows) - bottom).toBeLessThan(0.55 + (Math.max(...lows) - Math.min(...lows)));
    }
    expect(Math.abs(hall.box.min.y - (b.base - 0.5))).toBeLessThan(0.5);
  });

  it('roofs are walkable at the lidar heights', () => {
    const ridge = walkableHeight(built.walkables, wx((CB.u0 + CB.u1) / 2, 0), wz((CB.u0 + CB.u1) / 2, 0))!;
    expect(Math.abs(ridge - CB_RIDGE)).toBeLessThan(0.15);
    const wing = walkableHeight(built.walkables, wx(12, (NW.v0 + NW.v1) / 2), wz(12, (NW.v0 + NW.v1) / 2))!;
    expect(Math.abs(wing - W_RIDGE)).toBeLessThan(0.15);
    const sw = walkableHeight(built.walkables, wx(12, (SW.v0 + SW.v1) / 2), wz(12, (SW.v0 + SW.v1) / 2))!;
    expect(Math.abs(sw - W_RIDGE)).toBeLessThan(0.15);
    // east range: flat walkable top
    const el = built.colliders.find((c) => c.kind === 'prism' && c.walkableTop)!;
    expect(colliderTop(el)).toBeCloseTo(91.8, 1);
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
