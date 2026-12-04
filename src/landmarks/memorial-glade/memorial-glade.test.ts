import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import glade from './index';
import { allFinite, buildWith, hasRealWorld, loadRealWorld, standAt } from '../doe-library/testctx';

describe.skipIf(!hasRealWorld())('Memorial Glade on the shipped world', async () => {
  const world = await loadRealWorld();
  const b = await buildWith(world, glade);

  it('replaces no building and builds a small, finite model', () => {
    expect(glade.replaces).toEqual([]);
    expect(allFinite(b.obj)).toBe(true);
    const lod = b.obj.children[0] as THREE.LOD, near = lod.levels.map((l) => l.object.userData.triangles as number);
    if (process.env.HALL_STATS) console.log('memorial-glade', near.join(' | '), 'tris', lod.levels[0].object.children.length + 1, 'draws', b.colliders.length, 'colliders', JSON.stringify(b.obj.userData.levels));
    expect(near[0]).toBeLessThanOrEqual(25_000);
    expect(near[2]).toBeLessThanOrEqual(4_000);
    expect(lod.levels[0].object.children.length).toBeLessThanOrEqual(4);
  });

  it('the pool sits on the OSM pool and on the ground', () => {
    const water = new THREE.Box3().setFromObject(b.obj.getObjectByName('memorial pool water')!, true).getCenter(new THREE.Vector3());
    expect(Math.hypot(water.x + 210.6, water.z + 110.2)).toBeLessThan(0.5);
    const g = world.heightAt(-210.6, -110.2);
    const lv = b.obj.userData.levels as { rim: number; level: number };
    expect(lv.rim - g).toBeGreaterThan(0.15);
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
