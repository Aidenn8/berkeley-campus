import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { decodeWorld, gunzip, type WorldFile } from '../../data/load';
import type { World } from '../../data/types';
import type { Collider } from '../../engine/types';
import { createPhysics, PlayerController, type ControlInput } from '../../engine/physics';
import { findBuilding, markReplaced } from '../registry';
import type { LandmarkCtx, SharedMaterials } from '../types';
import campanile, { OSM_NAME, placement, toWorld } from './index';
import { B, DECK_SOURCED, H, shaftHw } from './dims';
import { F } from './geo';
import { ESPLANADE } from './esplanade';

const real = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'data');
let hasReal = false;
try { readFileSync(join(real, 'world.json')); hasReal = true; } catch { /* not built yet */ }
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function loadReal(): Promise<World> {
  const rj = JSON.parse(readFileSync(join(real, 'world.json')).toString()) as WorldFile;
  const packs: Record<string, ArrayBuffer> = {};
  for (const [name, p] of Object.entries(rj.packs)) packs[name] = await gunzip(ab(readFileSync(join(real, p.file))));
  return decodeWorld(rj, packs, 'https://example.org/data/');
}

function mats(): SharedMaterials {
  const m = () => new THREE.MeshStandardMaterial();
  return {
    granite: new THREE.MeshStandardMaterial({ color: 0xd9d3c5 }), graniteDark: m(), redTile: m(), brick: m(), concrete: m(), stucco: m(),
    bronze: m(), copper: m(), glass: m(), wood: m(), gold: m(), paintWhite: m(), metalDark: m(), grass: m(), water: m(), lampGlow: m(),
  };
}

interface Built { world: World; obj: THREE.Object3D; colliders: Collider[]; lamps: number; env: { hours: number; night: number } }

async function build(world: World): Promise<Built> {
  const colliders: Collider[] = [];
  let lamps = 0;
  const env = { hours: 10.5, night: 0 } as unknown as LandmarkCtx['env'];
  const ctx: LandmarkCtx = {
    THREE, world, env,
    heightAt: (x, z) => world.heightAt(x, z),
    building: (k) => {
      const i = findBuilding(world, k);
      return i >= 0 ? world.buildings[i] : undefined;
    },
    mats: mats(),
    addCollider: (c) => { colliders.push(c); },
    addWalkable: () => {},
    addLamp: () => { lamps++; },
  };
  const obj = await campanile.build(ctx);
  obj.updateMatrixWorld(true);
  return { world, obj, colliders, lamps, env: env as unknown as Built['env'] };
}

function stats(obj: THREE.Object3D) {
  let tris = 0, meshes = 0, nan = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    meshes++;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    const a = g.attributes.position.array as ArrayLike<number>;
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) nan++;
  });
  return { tris, meshes, nan };
}

describe.skipIf(!hasReal)('Sather Tower on the real world data', async () => {
  const world = await loadReal();
  const b = world.buildings[findBuilding(world, OSM_NAME)];
  const built = await build(world);
  /** The tower alone (the Esplanade walls and steps around it reach down to Campanile Way). */
  const box = new THREE.Box3();
  built.obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !/plaza|steps/.test(o.name)) box.expandByObject(o, true);
  });
  const whole = new THREE.Box3().setFromObject(built.obj, true);
  const p = placement(b);

  it('replaces the OSM Campanile, which resolves', () => {
    const missing = markReplaced(world, [campanile]);
    expect(missing.size).toBe(0);
    expect(b.landmark).toBe('campanile');
  });

  it('has no NaN positions and stays within the triangle and draw-call budget', () => {
    const s = stats(built.obj);
    expect(s.nan).toBe(0);
    expect(s.tris).toBeGreaterThan(5000);
    expect(s.tris).toBeLessThanOrEqual(60000);
    expect(s.meshes).toBeLessThanOrEqual(12);
  });

  it('sits on the footprint: centred on it, base on the ground, aligned with its edges', () => {
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    expect(Math.hypot(cx - b.center[0], cz - b.center[1])).toBeLessThan(2);
    // the terrace, the steps up to the lawns and the plaza across South Hall Road, and nothing beyond them
    const drawn = [...ESPLANADE.edges, ...ESPLANADE.low].flat();
    expect(whole.min.x).toBeGreaterThan(Math.min(...drawn.map((q) => q[0])) - 3);
    expect(whole.max.x).toBeLessThan(Math.max(...drawn.map((q) => q[0])) + 3);
    expect(whole.min.z).toBeGreaterThan(ESPLANADE.lawnSteps.top[1] - ESPLANADE.lawnSteps.width);
    expect(whole.max.z).toBeLessThan(Math.max(...drawn.map((q) => q[1])) + 3);
    // footing hides below grade; the base moulding meets the ground within half a metre at every corner
    const g = Math.min(...b.footprint.map(([x, z]) => world.heightAt(x, z)));
    expect(Math.abs(p.base - g)).toBeLessThan(0.5);
    expect(box.min.y).toBeLessThan(g);
    expect(box.min.y).toBeGreaterThan(g - 2);
    // the shaft corners lie on the footprint corners (OSM outline is 10.2–10.6 m; the tower is 33 ft = 10.06 m)
    for (const [x, z] of b.footprint) {
      const d = Math.min(...[[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sx, sz]) => {
        const w = toWorld(p, sx * shaftHw(0), 0, sz * shaftHw(0));
        return Math.hypot(w[0] - x, w[2] - z);
      }));
      expect(d).toBeLessThan(0.9);
    }
  });

  it('reaches 307 ft: apex within 1.5 m of 93.6 m above the base', () => {
    expect(Math.abs(box.max.y - p.base - 93.6)).toBeLessThan(1.5);
    expect(Math.abs(box.max.y - b.top)).toBeLessThan(1.5); // the lidar-measured top
  });

  it('puts the walkable observation deck at the sourced height (200 ft above the base)', () => {
    const ph = createPhysics(world);
    for (const c of built.colliders) ph.addCollider(c);
    // a point in the gallery between the bells and the arcade, on every side
    for (let k = 0; k < 4; k++) {
      const [x, , z] = F(k, 0.6, 0, 2.6);
      const w = toWorld(p, x, 0, z);
      const y = ph.groundAt(w[0], w[2], p.base + 64);
      expect(Math.abs(y - (p.base + DECK_SOURCED))).toBeLessThan(1);
      expect(Math.abs(y - (p.base + H.deck))).toBeLessThan(0.01);
    }
  });

  it('adds colliders and floodlight lamps', () => {
    expect(built.colliders.length).toBeGreaterThan(20);
    expect(built.lamps).toBeGreaterThan(0);
  });

  it('clock hands follow Berkeley time', () => {
    const hands = built.obj.getObjectByName('campanile-hands') as THREE.Mesh;
    expect(hands).toBeDefined();
    const snap = () => Array.from(hands.geometry.attributes.position.array as Float32Array);
    built.env.hours = 3.0;
    hands.onBeforeRender(undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never);
    const at3 = snap();
    built.env.hours = 9.5;
    hands.onBeforeRender(undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, undefined as never);
    const at930 = snap();
    expect(at3.some((v, i) => Math.abs(v - at930[i]) > 0.1)).toBe(true);
    expect(at930.every(Number.isFinite)).toBe(true);
  });

  describe('climbing and the deck (real player controller)', () => {
    const DT = 1 / 60;
    const inp = (q: Partial<ControlInput> = {}): ControlInput => ({ moveX: 0, moveY: 0, sprint: false, jumpHeld: false, jumpPressed: false, camYaw: 0, ...q });
    const setup = () => {
      const ph = createPhysics(world);
      for (const c of built.colliders) ph.addCollider(c);
      return { ph, pc: new PlayerController(ph) };
    };
    /** camera yaw that makes "forward" point along world direction (dx, dz) */
    const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);

    it('climbs the shaft from the planting bed and steps onto the deck through an arch', () => {
      const { pc } = setup();
      // west face (local face 3 when north is 2), in front of the middle arch
      const k = (p.north + 1) % 4;
      const [x, , z] = F(k, 0, 0, shaftHw(0) + 1.0);
      const w = toWorld(p, x, 0, z);
      const [ix, , iz] = F(k, 0, 0, -1);
      const dir = toWorld({ ...p, cx: 0, cz: 0, base: 0 }, ix, 0, iz);
      const cam = yawToward(dir[0], dir[2]);
      pc.teleport(w[0], w[2], cam);
      for (let i = 0; i < 30; i++) pc.step(DT, inp());
      let climbed = false, maxY = -Infinity;
      for (let i = 0; i < 60 * 60; i++) {
        pc.step(DT, inp({ moveY: 1, camYaw: cam, jumpPressed: i % 20 === 0 && pc.state.mode !== 'climb', jumpHeld: true }));
        if (pc.state.mode === 'climb') climbed = true;
        maxY = Math.max(maxY, pc.position.y);
        if (pc.state.grounded && pc.position.y > p.base + H.deck - 0.2) break;
      }
      expect(climbed).toBe(true);
      // on the parapet sill or already down on the deck
      expect(pc.position.y).toBeGreaterThan(p.base + H.deck - 0.05);
      expect(pc.position.y).toBeLessThan(p.base + H.parapetTop + 0.05);
      // keep walking in: drop off the sill onto the deck floor
      for (let i = 0; i < 60; i++) pc.step(DT, inp({ moveY: 1, camYaw: cam }));
      for (let i = 0; i < 30; i++) pc.step(DT, inp());
      expect(pc.state.grounded).toBe(true);
      expect(Math.abs(pc.position.y - (p.base + H.deck))).toBeLessThan(0.05);
    });

    it('does not walk out through an opening, but can hop onto the parapet', () => {
      const { pc } = setup();
      const k = p.south;
      const [x, , z] = F(k, B.bay, 0, 2.5);
      const w = toWorld(p, x, 0, z);
      const [ox, , oz] = F(k, 0, 0, 1);
      const dir = toWorld({ ...p, cx: 0, cz: 0, base: 0 }, ox, 0, oz);
      const cam = yawToward(dir[0], dir[2]);
      pc.teleport(w[0], w[2], cam);
      // teleport only resolves to ground-level spots, so stand the player on the deck directly
      pc.position.set(w[0], p.base + H.deck, w[2]);
      for (let i = 0; i < 10; i++) pc.step(DT, inp({ camYaw: cam }));
      expect(Math.abs(pc.position.y - (p.base + H.deck))).toBeLessThan(0.05);
      for (let i = 0; i < 180; i++) pc.step(DT, inp({ moveY: 1, camYaw: cam }));
      expect(Math.abs(pc.position.y - (p.base + H.deck))).toBeLessThan(0.05);
      const r = Math.hypot(pc.position.x - p.cx, pc.position.z - p.cz);
      expect(r).toBeLessThan(B.innerHw * Math.SQRT2);
      // jump with a short push: lands on the sill
      for (let i = 0; i < 24; i++) pc.step(DT, inp({ moveY: 1, camYaw: cam, jumpPressed: i === 0, jumpHeld: i < 20 }));
      for (let i = 0; i < 60; i++) pc.step(DT, inp({ camYaw: cam }));
      expect(pc.state.grounded).toBe(true);
      expect(Math.abs(pc.position.y - (p.base + H.parapetTop))).toBeLessThan(0.05);
      // and from there a step forward is a long way down
      for (let i = 0; i < 90; i++) pc.step(DT, inp({ moveY: 1, camYaw: cam }));
      expect(pc.position.y).toBeLessThan(p.base + H.deck - 1);
    });

    it('walks up the Esplanade steps from Campanile Way to the terrace', () => {
      const { pc } = setup();
      const { top, bottom } = ESPLANADE.steps;
      const dx = top[0] - bottom[0], dz = top[1] - bottom[1], l = Math.hypot(dx, dz);
      const start: [number, number] = [bottom[0] - (dx / l) * 2.5, bottom[1] - (dz / l) * 2.5];
      const cam = yawToward(dx, dz);
      pc.teleport(start[0], start[1], cam);
      const y0 = pc.position.y;
      for (let i = 0; i < 4 * 60; i++) pc.step(DT, inp({ moveY: 1, camYaw: cam }));
      expect(y0).toBeLessThan(96.5);
      expect(pc.position.y).toBeGreaterThan(98);
      // reached the top of the flight by the tower's planting bed
      expect(Math.hypot(pc.position.x - top[0], pc.position.z - top[1])).toBeLessThan(4);
    });

    it('climbs a column of the arcade past the cornice onto the roof terrace at the foot of the spire', () => {
      const { pc } = setup();
      const k = p.south;
      const [x, , z] = F(k, B.bay / 2, 0, shaftHw(0) + 1.0);
      const w = toWorld(p, x, 0, z);
      const [ix, , iz] = F(k, 0, 0, -1);
      const dir = toWorld({ ...p, cx: 0, cz: 0, base: 0 }, ix, 0, iz);
      const cam = yawToward(dir[0], dir[2]);
      pc.teleport(w[0], w[2], cam);
      for (let i = 0; i < 70 * 60; i++) {
        pc.step(DT, inp({ moveY: 1, camYaw: cam, jumpPressed: i % 20 === 0 && pc.state.mode !== 'climb', jumpHeld: true }));
        if (pc.state.grounded && pc.position.y > p.base + H.atticTop - 0.1) break;
      }
      expect(pc.state.grounded).toBe(true);
      expect(Math.abs(pc.position.y - (p.base + H.atticTop))).toBeLessThan(0.05);
    });
  });
});

describe('observation deck', () => {
  it('hangs the bells where a visitor on the deck sees them: above head height, under the ceiling', async () => {
    const { buildTower, BELL_BEAMS } = await import('./tower');
    const { MeshBuilder } = await import('./geo');
    const parts = {
      stone: new MeshBuilder(), metal: new MeshBuilder(), bells: new MeshBuilder(), glass: new MeshBuilder(),
      hedge: new MeshBuilder(), copper: new MeshBuilder(), inner: new MeshBuilder(),
    };
    buildTower(parts, { stone: 0xd9d3c5, doorFace: 0, bustFace: 2, ground: () => 0 });
    const g = parts.bells.build();
    const bb = g.boundingBox!;
    // the lowest lip clears a tall visitor (2 m) but sits within a normal field of view from the deck
    expect(bb.min.y).toBeGreaterThan(H.deck + 2.0);
    expect(bb.min.y).toBeLessThan(H.deck + 3.0);
    expect(bb.max.y).toBeLessThan(H.ceiling);
    for (const y of BELL_BEAMS) expect(y).toBeLessThan(H.ceiling);
    // the interior (floor, walls, ceiling) is its own mesh, with the deck floor in it
    const inner = parts.inner.build();
    expect(inner.boundingBox!.min.y).toBeCloseTo(H.deck, 3);
    expect(inner.boundingBox!.max.y).toBeCloseTo(H.ceiling, 3);
  });
});
