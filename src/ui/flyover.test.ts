import { describe, expect, it } from 'vitest';
import { makeStubWorld } from '../data/stub';
import type { Place, World } from '../data/types';
import { planFlyover, type CamPose } from './flyover';

function sample(world: World) {
  const shots = planFlyover(world);
  const pose: CamPose = { pos: [0, 0, 0], look: [0, 0, 0] };
  const all: CamPose[] = [];
  for (const s of shots) {
    for (let i = 0; i <= 20; i++) {
      s.pose((s.duration * i) / 20, pose);
      all.push({ pos: [...pose.pos], look: [...pose.look] });
    }
  }
  return { shots, all };
}

describe('planFlyover', () => {
  it('plans several shots from the world data, starting at the origin landmark', () => {
    const world = makeStubWorld();
    const { shots } = sample(world);
    expect(shots.length).toBeGreaterThanOrEqual(3);
    expect(shots.length).toBeLessThanOrEqual(6);
    expect(shots[0].place?.id).toBe('plaza');
    for (const s of shots) expect(s.duration).toBeGreaterThan(8);
  });

  it('keeps every camera position finite and clear of the ground, rooftops and tree crowns', () => {
    const world = makeStubWorld();
    const { all } = sample(world);
    for (const p of all) {
      for (const v of [...p.pos, ...p.look]) expect(Number.isFinite(v)).toBe(true);
      const [x, y, z] = p.pos;
      expect(y).toBeGreaterThan(world.heightAt(x, z) + 6);
      for (const b of world.buildings) {
        const inside = x > Math.min(...b.footprint.map((q) => q[0])) - 5 && x < Math.max(...b.footprint.map((q) => q[0])) + 5
          && z > Math.min(...b.footprint.map((q) => q[1])) - 5 && z < Math.max(...b.footprint.map((q) => q[1])) + 5;
        if (inside) expect(y).toBeGreaterThan(b.top + 5);
      }
      const t = world.trees;
      for (let k = 0; k < t.count; k++) {
        if (Math.hypot(t.x[k] - x, t.z[k] - z) < t.radius[k] + 3) expect(y).toBeGreaterThan(t.y[k] + t.height[k] + 5);
      }
    }
  });

  it('moves the camera smoothly (no jumps inside a shot)', () => {
    const world = makeStubWorld();
    const shots = planFlyover(world);
    const a: CamPose = { pos: [0, 0, 0], look: [0, 0, 0] };
    const b: CamPose = { pos: [0, 0, 0], look: [0, 0, 0] };
    for (const s of shots) {
      for (let t = 0; t < s.duration; t += 0.1) {
        s.pose(t, a);
        s.pose(t + 0.1, b);
        const step = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]);
        expect(step).toBeLessThan(3); // < 30 m/s
      }
    }
  });

  it('works without places and with places far outside the bounds', () => {
    const world = makeStubWorld();
    const far: Place = { ...world.places[0], id: 'far', center: [50_000, 0], radius: 10 };
    expect(planFlyover({ ...world, places: [] }).length).toBeGreaterThanOrEqual(2);
    const shots = planFlyover({ ...world, places: [far] });
    expect(shots.every((s) => s.place?.id !== 'far')).toBe(true);
  });
});
