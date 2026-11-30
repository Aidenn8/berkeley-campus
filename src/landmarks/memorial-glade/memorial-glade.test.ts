import { describe, expect, it } from 'vitest';
import glade from './index';
import { allFinite, buildWith, hasRealWorld, loadRealWorld, standAt } from '../doe-library/testctx';

describe.skipIf(!hasRealWorld())('Memorial Glade on the shipped world', async () => {
  const world = await loadRealWorld();
  const b = await buildWith(world, glade);

  it('replaces no building and builds a small, finite model', () => {
    expect(glade.replaces).toEqual([]);
    expect(allFinite(b.obj)).toBe(true);
    process.stderr.write(`glade: ${b.triangles} triangles, ${b.meshes} meshes, ${b.colliders.length} colliders, levels ${JSON.stringify(b.obj.userData.levels)}; view ground ${glade.views!.map((v) => world.heightAt(v.pos[0], v.pos[2]).toFixed(2)).join(', ')}\n`);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.meshes).toBeLessThanOrEqual(12);
  });

  it('the pool sits on the OSM pool and on the ground', () => {
    const c = b.box.getCenter(new (b.box.min.constructor as typeof import('three').Vector3)());
    expect(Math.hypot(c.x + 210.6, c.z + 110.2)).toBeLessThan(1.5);
    const g = world.heightAt(-210.6, -110.2);
    const lv = b.obj.userData.levels as { rim: number; level: number };
    expect(lv.rim - g).toBeGreaterThan(0.2);
    expect(lv.rim - g).toBeLessThan(0.9);
    expect(b.box.min.y).toBeLessThan(g);
  });

  it('adds colliders: the pool coping and the benches are standable', () => {
    expect(b.colliders.length).toBeGreaterThan(5);
    const lv = b.obj.userData.levels as { rim: number };
    expect(standAt(b, -210.6 + 3.2, -110.2)).toBeCloseTo(lv.rim, 1);
    const bench = standAt(b, -210.6, -110.2 + 7.0);
    expect(bench - world.heightAt(-210.6, -103.2)).toBeGreaterThan(0.3);
  });

  it('views stand above the ground', () => {
    for (const v of glade.views!) expect(v.pos[1]).toBeGreaterThan(world.heightAt(v.pos[0], v.pos[2]) + 1);
  });
});
