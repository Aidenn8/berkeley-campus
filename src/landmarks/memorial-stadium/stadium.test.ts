import { describe, expect, it } from 'vitest';
import { findBuilding } from '../registry';
import stadium from './index';
import { STADIUM_CONST } from './index';
import { buildWith, realWorld, walkHeight } from './testkit';

describe('memorial-stadium on the real world data', () => {
  it('replaces the baked stadium shell', async () => {
    const w = await realWorld();
    for (const k of stadium.replaces) expect(findBuilding(w, k)).toBeGreaterThanOrEqual(0);
  });

  it('builds within budget, on the footprint, with colliders and a walkable bowl', async () => {
    const w = await realWorld();
    const b = await buildWith(stadium, w);
    process.stderr.write(`stadium: ${b.triangles} triangles, ${b.visible.length} meshes, ${b.colliders.length} colliders, ${b.lamps.length} lamps\n`);
    expect(b.hasNaN).toBe(false);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.visible.length).toBeLessThanOrEqual(12);
    expect(b.colliders.length).toBeGreaterThan(0);
    expect(b.walkables.length).toBeGreaterThan(0);
    const shell = w.buildings[findBuilding(w, 'r1734979')];
    const cx = (b.box.min.x + b.box.max.x) / 2, cz = (b.box.min.z + b.box.max.z) / 2;
    expect(Math.hypot(cx - shell.center[0], cz - shell.center[1])).toBeLessThan(8);
    const ground = w.heightAt(STADIUM_CONST.FIELD_C[0], STADIUM_CONST.FIELD_C[1]);
    expect(Math.abs(b.box.min.y - ground)).toBeLessThan(0.5);
    // Rim walkway at the lidar rim height on the west (under no press box) and the east.
    const west = walkHeight(b.walkables, 520, 80);
    expect(west).not.toBeNull();
    expect(Math.abs(west! - STADIUM_CONST.RIM_Y)).toBeLessThan(0.6);
    // Mid-way up the east stands: between the first row and the rim, and above the lidar ground.
    const ex = 680, ez = 70;
    const mid = walkHeight(b.walkables, ex, ez)!;
    expect(mid).toBeGreaterThan(STADIUM_CONST.ROW0_Y);
    expect(mid).toBeLessThan(STADIUM_CONST.RIM_Y);
    expect(mid).toBeGreaterThan(w.heightAt(ex, ez) - 0.3);
    // The field is walkable at turf height.
    const field = b.colliders.find((c) => c.kind === 'prism' && c.polygon.length > 50);
    expect(field && field.kind === 'prism' ? field.yMax - ground : 0).toBeCloseTo(0.15, 2);
  });
});
