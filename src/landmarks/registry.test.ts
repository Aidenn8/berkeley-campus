import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { makeStubWorld } from '../data/stub';
import { findBuilding, markReplaced, buildLandmarks, clearTrees, clearProps, clearShops } from './registry';
import type { Landmark, SharedMaterials } from './types';
import type { Engine } from '../engine/types';

const fakeEngine = () => ({
  scene: new THREE.Scene(),
  env: { night: 0 },
  physics: { addCollider: vi.fn(() => 1), addWalkable: vi.fn() },
  onUpdate: vi.fn(),
}) as unknown as Engine;

describe('landmark registry', () => {
  it('finds buildings by id, exact name and case-insensitive name', () => {
    const w = makeStubWorld();
    const named = w.buildings.find((b) => b.name)!;
    expect(findBuilding(w, named.id)).toBe(named.index);
    expect(findBuilding(w, named.name!)).toBe(named.index);
    expect(findBuilding(w, named.name!.toUpperCase())).toBe(named.index);
    expect(findBuilding(w, 'No Such Hall')).toBe(-1);
  });

  it('marks replaced buildings and reports unknown names', () => {
    const w = makeStubWorld();
    const named = w.buildings.find((b) => b.name)!;
    const lm: Landmark = { id: 'x', name: 'X', replaces: [named.name!, 'Missing Hall'], build: () => new THREE.Group() };
    const missing = markReplaced(w, [lm]);
    expect(w.buildings[named.index].landmark).toBe('x');
    expect(missing.get('x')).toEqual(['Missing Hall']);
  });

  it('a landmark that throws is skipped and the others still build', async () => {
    const w = makeStubWorld();
    const ok: Landmark = { id: 'ok', name: 'OK', replaces: [], build: (ctx) => { ctx.addLamp(0, 90, 0); return new THREE.Group(); } };
    const bad: Landmark = { id: 'bad', name: 'Bad', replaces: [], build: () => { throw new Error('boom'); } };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await buildLandmarks(fakeEngine(), w, {} as SharedMaterials, [bad, ok]);
    err.mockRestore();
    expect(res.built).toEqual(['ok']);
    expect(res.failed.map((f) => f.id)).toEqual(['bad']);
    expect(res.lamps).toHaveLength(1);
  });

  it('clears trees inside landmark circles and keeps the rest in order', () => {
    const w = makeStubWorld();
    const n = w.trees.count;
    const [x0, z0] = [w.trees.x[0], w.trees.z[0]];
    const keepX = w.trees.x[1];
    expect(clearTrees(w, [{ x: x0, z: z0, r: 0.01 }])).toBe(1);
    expect(w.trees.count).toBe(n - 1);
    expect(w.trees.x.length).toBe(n - 1);
    expect(w.trees.x[0]).toBe(keepX);
    const lm: Landmark = { id: 'c', name: 'C', replaces: [], clearTrees: [{ x: w.trees.x[0], z: w.trees.z[0], r: 0.01 }], build: () => new THREE.Group() };
    markReplaced(w, [lm]);
    expect(w.trees.count).toBe(n - 2);
  });

  it('takes the shop fronts off a replaced building and keeps the others in step', () => {
    const w = makeStubWorld(), front = (building: number) => ({ building, a: [0, 0], c: [1, 0], n: [0, 1], street: 'x' }) as never, shop = (name: string, f: number) => ({ name, front: f }) as never;
    w.shops = { fronts: [front(0), front(1), front(0)], list: [shop('a', 0), shop('b', 1), shop('c', 2)] };
    w.buildings[1].landmark = 'x';
    expect(clearShops(w, new Set(['y']))).toBe(0);
    expect(clearShops(w, new Set(['x']))).toBe(1);
    expect(w.shops.fronts).toHaveLength(2);
    expect(w.shops.list.map((s) => [s.name, s.front])).toEqual([['a', 0], ['c', 1]]);
    // walls described from photos go with their building, the others stay
    w.shops.facades = [front(0), front(1)];
    clearShops(w, new Set(['x']));
    expect(w.shops.facades).toHaveLength(1);
  });

  it('clears props inside circles', () => {
    const w = makeStubWorld();
    const nl = w.points.lamps.length;
    const [lx, lz] = w.points.lamps[0];
    const f = w.points.fountains[0];
    expect(clearProps(w, [{ x: lx, z: lz, r: 0.01 }, { x: f.x, z: f.z, r: 0.5 }])).toBe(2);
    expect(w.points.lamps.length).toBe(nl - 1);
    expect(w.points.fountains.length).toBe(0);
  });
});
