import { describe, expect, it } from 'vitest';
import { findBuilding } from '../registry';
import greek from './index';
import { buildWith, realWorld, walkHeight } from '../memorial-stadium/testkit';

// Orchestra centre and stage frame (see index.ts).
const O = [306.1, -179.3];
const V = [0.789, -0.6145];

describe('greek-theatre on the real world data', () => {
  it('replaces nothing it cannot find', async () => {
    const w = await realWorld();
    for (const k of greek.replaces) expect(findBuilding(w, k)).toBeGreaterThanOrEqual(0);
  });

  it('builds within budget, on the OSM outline, with colliders and walkable seats', async () => {
    const w = await realWorld();
    const b = await buildWith(greek, w);
    process.stderr.write(`greek-theatre: ${b.triangles} triangles, ${b.visible.length} meshes, ${b.colliders.length} colliders\n`);
    expect(b.hasNaN).toBe(false);
    expect(b.triangles).toBeLessThanOrEqual(40000);
    expect(b.visible.length).toBeLessThanOrEqual(12);
    expect(b.colliders.length).toBeGreaterThan(0);
    // Centred on the OSM theatre outline (place polygon centre), base at the orchestra floor.
    const place = w.places.find((p) => p.id === 'greek-theatre')!;
    const cx = (b.box.min.x + b.box.max.x) / 2, cz = (b.box.min.z + b.box.max.z) / 2;
    expect(Math.hypot(cx - place.center[0], cz - place.center[1])).toBeLessThan(15);
    const orchestra = w.heightAt(O[0], O[1]);
    expect(Math.abs(b.box.min.y - orchestra)).toBeLessThan(2.5); // backstage ground sits a little lower
    // Seats: a point 30 m up the axis is on the 19 rows (lidar 128.2 m), never under the ground.
    const x = O[0] + V[0] * 30, z = O[1] + V[1] * 30;
    const y = walkHeight(b.walkables, x, z)!;
    expect(y).toBeGreaterThan(127.4);
    expect(y).toBeLessThan(129.4);
    expect(y).toBeGreaterThan(w.heightAt(x, z));
    // Stage deck is walkable at the lidar stage height (122.8 m).
    const stage = b.colliders.find((c) => c.kind === 'prism' && c.walkableTop && Math.abs(c.yMax - 122.9) < 0.2);
    expect(stage).toBeTruthy();
  });
});
