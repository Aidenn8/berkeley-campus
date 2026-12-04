import { describe, expect, it } from 'vitest';
import lm, { SATHER_GATE } from './index';
import { buildForTest, colliderBottom, colliderContains, colliderTop, hasRealData, stats, standHeight, walkableHeight } from '../sproul-hall/testctx';

const G = SATHER_GATE;
const c = Math.cos(G.bearing), s = Math.sin(G.bearing);
const wx = (x: number, z: number) => G.x + x * c + z * s;
const wz = (x: number, z: number) => G.z - x * s + z * c;

describe.skipIf(!hasRealData)('Sather Gate on the shipped data', async () => {
  const built = await buildForTest(lm);
  const world = built.world;
  const st = stats(built.obj);

  it('is not an OSM building, so it replaces nothing', () => {
    expect(lm.replaces).toEqual([]);
    expect(world.buildings.some((b) => b.name === 'Sather Gate')).toBe(false);
  });

  it('stands where OSM and the place list put Sather Gate', () => {
    // OSM node 288992419 "Sather Gate" (-145.9, 203.1); place "sather-gate"
    const place = world.places.find((p) => p.id === 'sather-gate')!;
    expect(Math.hypot(G.x - place.center[0], G.z - place.center[1])).toBeLessThan(1.5);
    // the Sproul Plaza way (OSM 428833984) runs from the gate node to (-143.7, 215.4): along the gate's axis
    const ax = -143.7 - -145.9, az = 215.4 - 203.1;
    expect(Math.abs(Math.atan2(ax, az) - G.bearing)).toBeLessThan((1.5 * Math.PI) / 180);
  });

  it('has no NaN positions and stays within budget', () => {
    expect(st.nan).toBe(false);
    expect(st.tris).toBeLessThanOrEqual(40000);
    expect(st.calls).toBeLessThanOrEqual(12);
    process.stderr.write(`sather-gate: ${st.tris} triangles, ${st.calls} draw calls, ${built.lamps.length} lamps\n`);
  });

  it('four solid granite piers on the ground, about 5.2 m tall', () => {
    const piers = built.colliders.filter((x) => x.kind === 'box' && x.walkableTop && x.half[0] > 0.55 && x.half[1] > 2);
    expect(piers.length).toBe(4);
    for (const p of piers) {
      if (p.kind !== 'box') continue;
      const gy = world.heightAt(p.center[0], p.center[2]);
      expect(colliderBottom(p)).toBeLessThan(gy);
      expect(gy - colliderBottom(p)).toBeLessThan(1.3);
      const top = colliderTop(p) - world.heightAt(G.x, G.z);
      expect(top).toBeGreaterThan(4.8);
      expect(top).toBeLessThan(5.4);
    }
  });

  it('the walkway passes through the central arch: clear between the bronze posts, blocked at the piers', () => {
    const solid = (x: number, z: number) => {
      const gy = world.heightAt(x, z);
      return built.colliders.some((k) => colliderContains(k, x, z) && colliderBottom(k) < gy + 1.7 && colliderTop(k) > gy + 0.5);
    };
    for (let x = -3.0; x <= 3.0; x += 0.25) expect(solid(wx(x, 0), wz(x, 0))).toBe(false);
    // the OSM node of the gate, on the walkway's centre line, lies inside the clear opening
    const lx = (-145.9 - G.x) * c - (203.1 - G.z) * s;
    expect(Math.abs(lx)).toBeLessThan(3);
    for (const x of [-9, -4.8, 4.8, 9]) expect(solid(wx(x, 0), wz(x, 0))).toBe(true);
    // the side openings are passable too
    for (const x of [-6.9, 6.9]) expect(solid(wx(x, 0), wz(x, 0))).toBe(false);
  });

  it('the bridge deck is walkable and meets the ground at both ends', () => {
    const atGate = walkableHeight(built.walkables, wx(0, -1), wz(0, -1))!;
    expect(Math.abs(atGate - world.heightAt(G.x, G.z))).toBeLessThan(0.2);
    const north = walkableHeight(built.walkables, wx(0, -G.deckLen + 0.2), wz(0, -G.deckLen + 0.2))!;
    expect(Math.abs(north - world.heightAt(wx(0, -G.deckLen), wz(0, -G.deckLen)))).toBeLessThan(0.15);
    // the deck spans the creek above the sagging lidar ground and never steps more than 0.4 m
    let prev = standHeight(built, wx(0, 2), wz(0, 2), 100);
    for (let z = 2; z >= -G.deckLen - 2; z -= 0.1) {
      const h = standHeight(built, wx(0, z), wz(0, z), prev + 0.45);
      expect(Math.abs(h - prev)).toBeLessThanOrEqual(0.41);
      prev = h;
    }
  });

  it('the side gates lead onto the bridge without a step or a hole', () => {
    for (const sx of [-1, 1]) {
      let prev = standHeight(built, wx(sx * 6.9, 2), wz(sx * 6.9, 2), 100);
      for (let z = 2; z >= -5; z -= 0.1) {
        const x = sx * (6.9 - Math.max(0, -z - 0.8) * 0.5), h = standHeight(built, wx(x, z), wz(x, z), prev + 0.45);
        expect(Math.abs(h - prev)).toBeLessThanOrEqual(0.3);
        prev = h;
      }
    }
  });

  it('four lamp globes about 6 m up', () => {
    expect(built.lamps.length).toBe(4);
    for (const l of built.lamps) {
      const h = l.y - world.heightAt(G.x, G.z);
      expect(h).toBeGreaterThan(5.6);
      expect(h).toBeLessThan(6.6);
    }
    expect((lm.views ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
