import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeStubWorld } from '../data/stub';
import type { Landmark } from '../landmarks/types';
import { landmarkShots, viewShot } from './landmarkShots';

const lm = (id: string, name: string, views: Landmark['views']): Landmark => ({ id, name, replaces: [], views, build: () => new THREE.Group() });

describe('landmark title shots', () => {
  it('follows the sequence and skips missing landmarks or views', () => {
    const w = makeStubWorld();
    const a = lm('a', 'Stub Plaza', [{ name: 'v', pos: [0, 100, 50], target: [0, 90, 0] }]);
    const shots = landmarkShots(w, [a], [['a', 'v'], ['missing', 'v'], ['a', 'nope']]);
    expect(shots).toHaveLength(1);
    expect(shots[0].place?.name).toBe('Stub Plaza');
  });
  it('starts at the view, pushes in toward the target and always looks at it', () => {
    const s = viewShot({ name: 'v', pos: [0, 100, 100], target: [0, 90, 0] }, 9);
    const p = { pos: [0, 0, 0] as [number, number, number], look: [0, 0, 0] as [number, number, number] };
    s.pose(0, p);
    const d0 = Math.hypot(p.pos[0], p.pos[2] - 0);
    expect(p.look).toEqual([0, 90, 0]);
    s.pose(9, p);
    const d1 = Math.hypot(p.pos[0], p.pos[2]);
    expect(d1).toBeLessThan(d0);
    for (const v of [...p.pos, ...p.look]) expect(Number.isFinite(v)).toBe(true);
  });
});
