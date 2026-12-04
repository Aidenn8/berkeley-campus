import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import southHall from './index';
import { allFinite, buildWith, hasRealWorld, loadRealWorld, standAt } from '../doe-library/testctx';
import { findBuilding } from '../registry';

describe.skipIf(!hasRealWorld())('South Hall on the shipped world', async () => {
  const world = await loadRealWorld();
  const b = await buildWith(world, southHall);
  const bld = world.buildings[findBuilding(world, 'South Hall')];

  it('replaces resolve to real OSM buildings', () => {
    for (const k of southHall.replaces) expect(findBuilding(world, k), k).toBeGreaterThanOrEqual(0);
  });

  it('is finite, within the triangle and draw-call budget', () => {
    expect(allFinite(b.obj)).toBe(true);
    process.stderr.write(`south hall: ${b.triangles} triangles, ${b.meshes} meshes, ${b.colliders.length} colliders, G ${(b.obj.userData.levels as { G: number }).G.toFixed(2)}\n`);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.meshes).toBeLessThanOrEqual(12);
  });

  it('sits on the real footprint and the ground', () => {
    // the body (without the east stair, which projects ~3.5 m) is centred on the footprint
    const c = b.box.getCenter(new THREE.Vector3());
    expect(Math.hypot(c.x - bld.center[0], c.z - bld.center[1])).toBeLessThan(3);
    const lo = Math.min(...bld.footprint.map(([x, z]) => world.heightAt(x, z)));
    expect(b.box.min.y).toBeLessThanOrEqual(lo + 0.01);
    const G = (b.obj.userData.levels as { G: number }).G;
    expect(Math.abs(G - world.heightAt(bld.center[0], bld.center[1]))).toBeLessThan(0.5);
    // lidar: cornice 107.3 m, centre roof ~113 m, chimneys ~114.9 m
    expect(b.box.max.y).toBeGreaterThan(113);
    expect(b.box.max.y).toBeLessThan(116.5);
  });

  it('adds colliders; the roof and the porch landing are standable', () => {
    expect(b.colliders.length).toBeGreaterThan(10);
    const top = standAt(b, bld.center[0], bld.center[1]);
    expect(top).toBeGreaterThan(110);
    expect(top).toBeLessThan(114.5);
  });

  it('has views', () => {
    expect(southHall.views!.length).toBeGreaterThanOrEqual(1);
  });
});

describe.skipIf(!hasRealWorld())('South Hall clears only the false trees on its porch', async () => {
  const world = await loadRealWorld();
  it('each clearTrees circle holds at most the one false tree before the east porch (newer bakes have none)', () => {
    for (const c of southHall.clearTrees ?? []) {
      let n = 0;
      for (let i = 0; i < world.trees.count; i++) if (Math.hypot(world.trees.x[i] - c.x, world.trees.z[i] - c.z) <= c.r) n++;
      expect(n).toBeLessThanOrEqual(1);
    }
  });
});
