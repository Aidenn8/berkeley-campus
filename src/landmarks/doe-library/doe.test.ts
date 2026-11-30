import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import doe from './index';
import { allFinite, buildWith, hasRealWorld, loadRealWorld, standAt } from './testctx';
import { findBuilding } from '../registry';
import { toWorld } from './kit';

describe.skipIf(!hasRealWorld())('Doe Library on the shipped world', async () => {
  const world = await loadRealWorld();
  const b = await buildWith(world, doe);
  const bld = world.buildings[findBuilding(world, 'Doe Memorial Library')];

  it('replaces resolve to real OSM buildings', () => {
    for (const k of doe.replaces) expect(findBuilding(world, k), k).toBeGreaterThanOrEqual(0);
  });

  it('is finite, within the triangle and draw-call budget', () => {
    expect(allFinite(b.obj)).toBe(true);
    process.stderr.write(`doe: ${b.triangles} triangles [${b.obj.children.map((c) => c.name + " " + ((c as THREE.Mesh).geometry.getAttribute("position").count / 3)).join(", ")}], ${b.meshes} meshes, ${b.colliders.length} colliders, levels ${JSON.stringify(b.obj.userData.levels)}\n`);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.meshes).toBeLessThanOrEqual(12);
  });

  it('sits on the real footprint and the ground', () => {
    const lv = b.obj.userData.levels as { T: number };
    // the model's bounds match the replaced footprints (library + stacks roof garden; the stair and
    // terrace reach about 28 m north of the library, onto the glade)
    const pts = doe.replaces.flatMap((k) => world.buildings[findBuilding(world, k)].footprint);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const fc = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
    const mc = b.box.getCenter(new THREE.Vector3());
    expect(Math.abs(mc.x - fc[0])).toBeLessThan(5);
    expect(Math.abs(mc.z - fc[1])).toBeLessThan(5);
    expect(b.box.max.x - b.box.min.x).toBeLessThan(Math.max(...xs) - Math.min(...xs) + 8);
    const [cx, cz] = bld.center;
    expect(cx).toBeGreaterThan(b.box.min.x);
    expect(cz).toBeLessThan(b.box.max.z);
    // the north facade centre sits on the terrace, which sits on the ground (within 0.5 m)
    const g = world.heightAt(-158.5, -52.5);
    expect(Math.abs(lv.T - g)).toBeLessThan(0.5);
    // nothing floats: the lowest point is at or below the lowest ground under the footprint
    const lo = Math.min(...bld.footprint.map(([x, z]) => world.heightAt(x, z)));
    expect(b.box.min.y).toBeLessThanOrEqual(lo + 0.01);
    // the roof reaches the lidar heights (ridge 112.2, core pyramid ~117.8)
    expect(b.box.max.y).toBeGreaterThan(116.5);
    expect(b.box.max.y).toBeLessThan(120.5);
  });

  it('adds colliders, and the terrace, stair and roof are standable at the right heights', () => {
    expect(b.colliders.length).toBeGreaterThan(20);
    const lv = b.obj.userData.levels as { T: number; LND: number; APR: number; P: number };
    const f = { ox: -157.96, oz: -50.93, yaw: 0.295 };
    const at = (u: number, v: number, from = 1e9) => { const [x, z] = toWorld(f, u, v); return standAt(b, x, z, from); };
    expect(at(20, -6, lv.T + 1)).toBeCloseTo(lv.T, 2); // terrace
    expect(at(10, -15, lv.T + 1)).toBeCloseTo(lv.LND, 2); // landing
    expect(at(0, -25, lv.T + 1)).toBeCloseTo(lv.APR, 2); // apron
    expect(at(66, 0, lv.P + 1)).toBeCloseTo(lv.P, 1); // stacks roof garden
    const ridge = at(0, 10.2);
    expect(ridge).toBeGreaterThan(111.5);
    expect(ridge).toBeLessThan(113);
    // stair risers are walkable (<= 0.4 m)
    let prev = at(0, -9, lv.T + 1);
    for (let v = -9.5; v > -27; v -= 0.25) {
      const h = at(0, v, prev + 0.45);
      expect(prev - h, `at v=${v}`).toBeLessThan(0.4);
      prev = h;
    }
  });

  it('has views that look at the library', () => {
    expect(doe.views!.length).toBeGreaterThanOrEqual(2);
    for (const v of doe.views!) {
      const d = new THREE.Vector3(...v.target).sub(new THREE.Vector3(...v.pos));
      expect(d.length()).toBeGreaterThan(10);
    }
  });
});
