import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { makeStubWorld } from '../data/stub';
import { PART, ROOF } from '../data/types';
import { distToBox, pickLod, chunkVertexCount, TERRAIN_STEPS } from './lod';
import { gridRect, makeRenderHeights, outerHeight } from './heights';
import { chunkGeometry, conservativeHeight, quadChunkGeometry, ringGeometry, ringLines } from './terrainGeometry';
import { buildingSeed, floorHeight, splitShell, windowHash, windowLit } from './shellFilter';
import { pointsOutsideLandmarks, registerColliders, worldColliders } from './colliders';
import { poolFalloff, splatLamps } from './lampLight';
import { litFraction } from './uniforms';
import { bayFogAmount } from './fogbank';
import { createHorizon, fillerTowers } from './horizon';
import { createBuildings, rooftopUnits, wallColorFor } from './buildings';
import { createTrees } from './trees';
import { createSharedUniforms } from './uniforms';
import type { Engine } from '../engine/types';
import { WORLD_TIERS } from './settings';
import { generateSuburbs, pathIndex, suburbGeometry } from './suburbs';

function fakeShared() {
  const env = {
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() }, uAmbient: { value: new THREE.Color() }, uFogColor: { value: new THREE.Color() },
    uFogNear: { value: 30 }, uFogFar: { value: 10000 }, uNight: { value: 0 }, uWind: { value: new THREE.Vector2() },
  };
  return createSharedUniforms({ env: { uniforms: env } } as unknown as Engine);
}

describe('LOD selection', () => {
  it('distance to a box is zero inside and Euclidean outside', () => {
    expect(distToBox(5, 5, 5, 0, 0, 0, 10, 10, 10)).toBe(0);
    expect(distToBox(13, 5, 14, 0, 0, 0, 10, 10, 10)).toBeCloseTo(5);
  });

  it('picks the level by distance limits', () => {
    const limits = [100, 300, 800];
    expect(pickLod(0, limits)).toBe(0);
    expect(pickLod(150, limits)).toBe(1);
    expect(pickLod(500, limits)).toBe(2);
    expect(pickLod(5000, limits)).toBe(3);
  });

  it('hysteresis keeps the current level near a boundary and switches once clearly past it', () => {
    const limits = [100, 300, 800];
    expect(pickLod(110, limits, 0, 25)).toBe(0); // just past the edge: stay fine
    expect(pickLod(130, limits, 0, 25)).toBe(1); // clearly past: coarser
    expect(pickLod(90, limits, 1, 25)).toBe(1); // just inside: stay coarse
    expect(pickLod(60, limits, 1, 25)).toBe(0); // clearly inside: finer
  });

  it('every terrain step divides the 256 m chunk', () => {
    for (const s of TERRAIN_STEPS) expect(256 % s).toBe(0);
    expect(chunkVertexCount(256, 16)).toBe(17 * 17 + 4 * 17);
  });

  it('tiers get coarser from high to low', () => {
    expect(WORLD_TIERS.low.treeNear).toBeLessThan(WORLD_TIERS.medium.treeNear);
    expect(WORLD_TIERS.medium.treeNear).toBeLessThan(WORLD_TIERS.high.treeNear);
    expect(WORLD_TIERS.low.terrainLimits[1]).toBeLessThan(WORLD_TIERS.high.terrainLimits[1]);
  });
});

describe('render heights', () => {
  const w = makeStubWorld();
  const h = makeRenderHeights(w, 40);
  const core = gridRect(w.terrain);

  it('match world.heightAt on the playable core', () => {
    for (const [x, z] of [[0, 0], [core.minX + 1, core.minZ + 1], [core.maxX - 0.5, core.maxZ - 0.5]]) {
      expect(h.at(x, z)).toBeCloseTo(w.heightAt(x, z), 5);
    }
  });

  it('meet the core edge without a step and fade to the outer grid', () => {
    const z = (core.minZ + core.maxZ) / 2;
    const inside = h.at(core.maxX, z), outside = h.at(core.maxX + 0.01, z);
    expect(Math.abs(inside - outside)).toBeLessThan(0.05);
    const far = core.maxX + 60;
    expect(h.at(far, z)).toBeCloseTo(outerHeight(w, far, z), 5);
  });

  it('lowers ground under the Bay so the water plane covers the shore', () => {
    const fake = { outer: { x0: 0, z0: 0, cell: 10, nx: 2, nz: 2, data: new Float32Array([-1, -1, -1, -1]) } };
    expect(outerHeight(fake, 5, 5)).toBeLessThan(-2);
  });
});

describe('terrain geometry', () => {
  const f = (x: number, z: number) => Math.sin(x * 0.05) * 3 + Math.cos(z * 0.07) * 2;

  it('builds a chunk with skirts and the expected vertex count', () => {
    const g = chunkGeometry(f, 0, 0, 64, 4, 3);
    expect(g.getAttribute('position').count).toBe(chunkVertexCount(64, 4));
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getY(i))).toBe(true);
  });

  it('neighbouring chunks at the same step share their edge exactly', () => {
    const a = chunkGeometry(f, 0, 0, 64, 4, 3);
    const b = chunkGeometry(f, 64, 0, 64, 4, 3);
    const pa = a.getAttribute('position'), pb = b.getAttribute('position');
    const n = 64 / 4;
    for (let j = 0; j <= n; j++) {
      expect(pa.getY(j * (n + 1) + n)).toBeCloseTo(pb.getY(j * (n + 1)), 5);
      expect(pa.getX(j * (n + 1) + n)).toBeCloseTo(pb.getX(j * (n + 1)), 5);
    }
  });

  it('a mixed-step chunk is its four quadrants, each with its own step and skirt', () => {
    const g = quadChunkGeometry(f, 0, 0, 64, [1, 2, 2, 2]);
    expect(g.getAttribute('position').count).toBe(chunkVertexCount(32, 1) + 3 * chunkVertexCount(32, 2));
    // The fine quadrant matches a plain 1 m chunk of the same square vertex for vertex.
    const q = chunkGeometry(f, 0, 0, 32, 1, 2);
    const a = g.getAttribute('position'), b = q.getAttribute('position');
    for (let v = 0; v < b.count; v += 37) {
      expect(a.getX(v)).toBeCloseTo(b.getX(v), 5);
      expect(a.getY(v)).toBeCloseTo(b.getY(v), 5);
    }
    // Far fewer triangles than the whole chunk at 1 m.
    expect(g.getIndex()!.count).toBeLessThan(chunkGeometry(f, 0, 0, 64, 1, 2).getIndex()!.count * 0.5);
    const box = g.boundingBox!;
    expect(box.min.x).toBe(0);
    expect(box.max.x).toBe(64);
  });

  it('coarse levels never rise above the fine ground (stadium bowls, hill cuts)', () => {
    const bowl = (x: number, z: number) => 0.02 * ((x - 32) ** 2 + (z - 32) ** 2); // concave everywhere
    for (const step of [2, 4, 8, 16]) {
      const g = chunkGeometry(bowl, 0, 0, 64, step, 3);
      const p = g.getAttribute('position');
      const n = 64 / step;
      for (let v = 0; v < (n + 1) * (n + 1); v++) expect(p.getY(v)).toBeLessThanOrEqual(bowl(p.getX(v), p.getZ(v)) + 1e-6);
      // Mid-points of grid edges (where interpolation is worst) stay at or below the fine ground too.
      for (let i = 0; i < n; i++) {
        const y = (p.getY(i) + p.getY(i + 1)) / 2, x = (p.getX(i) + p.getX(i + 1)) / 2;
        expect(y).toBeLessThanOrEqual(bowl(x, 0) + 0.02 * step * step);
      }
    }
    expect(conservativeHeight(bowl, 32, 32, 8)).toBeLessThanOrEqual(bowl(32, 32));
  });

  it('ring lines include the hole edges and the outer limits, in order', () => {
    const lines = ringLines(-1000, -100, 100, 1000, [[300, 50], [Infinity, 200]]);
    expect(lines[0]).toBe(-1000);
    expect(lines[lines.length - 1]).toBe(1000);
    expect(lines).toContain(-100);
    expect(lines).toContain(100);
    for (let i = 1; i < lines.length; i++) expect(lines[i]).toBeGreaterThan(lines[i - 1]);
  });

  it('the outer ring leaves the core hole empty', () => {
    const g = ringGeometry(() => 0, { minX: -1000, minZ: -1000, maxX: 1000, maxZ: 1000 }, { minX: -100, minZ: -100, maxX: 100, maxZ: 100 }, [[300, 50], [Infinity, 200]]);
    const pos = g.getAttribute('position'), idx = g.getIndex()!;
    for (let t = 0; t < idx.count; t += 3) {
      let cx = 0, cz = 0;
      for (let k = 0; k < 3; k++) { cx += pos.getX(idx.getX(t + k)) / 3; cz += pos.getZ(idx.getX(t + k)) / 3; }
      expect(Math.abs(cx) < 99 && Math.abs(cz) < 99).toBe(false);
    }
  });
});

describe('building shells', () => {
  it('drops the triangles of landmark buildings and keeps the rest', () => {
    const w = makeStubWorld();
    const chunk = w.shells[0];
    const before = splitShell(w.buildings, chunk);
    expect(before.dropped).toBe(0);
    const victim = w.buildings[chunk.bid[chunk.index[0]]];
    victim.landmark = 'test';
    const after = splitShell(w.buildings, chunk);
    expect(after.dropped).toBeGreaterThan(0);
    expect(after.keep.length / 3 + after.dropped).toBe(chunk.index.length / 3);
    for (let i = 0; i < after.keep.length; i++) expect(chunk.bid[after.keep[i]]).not.toBe(victim.index);
  });

  it('collects only pitched-roof triangles for walkable roofs', () => {
    const w = makeStubWorld();
    for (const c of w.shells) {
      const s = splitShell(w.buildings, c);
      for (let i = 0; i < s.roofs.length; i++) {
        expect(c.part[s.roofs[i]]).toBe(PART.roof);
        expect(w.buildings[c.bid[s.roofs[i]]].roof).not.toBe(ROOF.flat);
      }
    }
  });

  it('seeds and window hashes are deterministic and spread over [0, 1)', () => {
    const w = makeStubWorld();
    const seeds = w.buildings.map(buildingSeed);
    expect(w.buildings.map(buildingSeed)).toEqual(seeds);
    for (const s of seeds) { expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThan(1); }
    expect(new Set(seeds.map((s) => s.toFixed(4))).size).toBeGreaterThan(seeds.length * 0.9);
    expect(windowHash(3, 2, 0.25)).toBe(windowHash(3, 2, 0.25));
    let lit = 0, n = 0;
    for (let c = 0; c < 40; c++) for (let f = 0; f < 10; f++) { n++; if (windowLit(c, f, 0.5, 0.4)) lit++; }
    // Activity at seed 0.5 is 0.6 + 0.8 * 0.85 = 1.28, so about 51% lit.
    expect(lit / n).toBeGreaterThan(0.35);
    expect(lit / n).toBeLessThan(0.67);
  });

  it('floor heights stay believable', () => {
    expect(floorHeight({ base: 0, eave: 12, levels: 3 })).toBeCloseTo(4);
    expect(floorHeight({ base: 0, eave: 30, levels: 1 })).toBeLessThanOrEqual(6.5);
    expect(floorHeight({ base: 0, eave: 3, levels: 4 })).toBeGreaterThanOrEqual(2.6);
  });

  it('paints only unnamed stucco/generic buildings from the residential palette', () => {
    const named = wallColorFor({ name: 'Doe Library', mat: 3, wallColor: 0x808080 }, 0.3);
    const brick = wallColorFor({ mat: 1, wallColor: 0x808080 }, 0.3);
    expect(named).toEqual(brick);
  });

  it('places rooftop units inside big flat roofs only, never on landmarks', () => {
    const w = makeStubWorld();
    const units = rooftopUnits(w.buildings);
    for (const u of units) {
      const b = w.buildings.find((x) => Math.abs(x.top - u.y) < 1e-6 && x.roof === ROOF.flat);
      expect(b).toBeTruthy();
    }
    w.buildings.forEach((b) => { b.landmark = 'all'; });
    expect(rooftopUnits(w.buildings)).toHaveLength(0);
  });
});

describe('colliders', () => {
  it('registers buildings (minus landmarks), trunks, lamps, benches and fountains', () => {
    const w = makeStubWorld();
    w.buildings[0].landmark = 'x';
    const { list, counts } = worldColliders(w);
    expect(counts.buildings).toBe(w.buildings.filter((b) => !b.landmark).length);
    const pts = pointsOutsideLandmarks(w);
    expect(counts.lamps).toBe(pts.lamps.length);
    expect(counts.benches).toBe(pts.benches.length);
    expect(counts.fountains).toBe(pts.fountains.length);
    let tall = 0;
    for (let i = 0; i < w.trees.count; i++) if (w.trees.height[i] >= 3) tall++;
    expect(counts.trees).toBe(tall);
    expect(counts.total).toBe(list.length);
    const addCollider = vi.fn(() => 1);
    const reg = registerColliders(w, { addCollider });
    expect(addCollider).toHaveBeenCalledTimes(list.length);
    expect(reg.handles).toHaveLength(list.length);
  });

  it('drops street furniture inside the footprint of a replaced (landmark) building', () => {
    const w = makeStubWorld();
    const b = w.buildings[0];
    const [cx, cz] = b.center;
    w.points.lamps.push([cx, cz]);
    w.points.benches.push({ x: cx, z: cz, yaw: 0 });
    expect(pointsOutsideLandmarks(w).lamps).toContainEqual([cx, cz]);
    b.landmark = 'x';
    const pts = pointsOutsideLandmarks(w);
    expect(pts.lamps).not.toContainEqual([cx, cz]);
    expect(pts.benches.some((p) => p.x === cx && p.z === cz)).toBe(false);
    expect(pts.lamps.length).toBe(w.points.lamps.length - 1);
  });

  it('flat roofs are walkable, pitched ones are not; lamp posts are not climbable', () => {
    const w = makeStubWorld();
    const { list } = worldColliders(w);
    const prisms = list.filter((c) => c.kind === 'prism');
    const built = w.buildings.filter((b) => !b.landmark && b.footprint.length >= 3);
    prisms.forEach((p, i) => {
      expect(p.walkableTop).toBe(built[i].roof === ROOF.flat);
      expect(p.yMin).toBeLessThan(built[i].base);
    });
    const lamps = list.filter((c) => c.kind === 'cylinder' && c.climbable === false);
    expect(lamps).toHaveLength(w.points.lamps.length);
  });

  it('a lamp with an arm is a street mast: twice as tall to bump into', () => {
    const w = makeStubWorld(), tall = () => Math.max(...worldColliders(w).list.map((c) => (c.kind === 'cylinder' && c.climbable === false ? c.yMax - c.yMin : 0)));
    const before = tall(), [[x, z]] = w.points.lamps;
    w.points.lamps.push([x + 3, z, Math.PI / 2]);
    expect(before).toBeLessThan(6);
    expect(tall()).toBeGreaterThan(7.5);
  });
});

describe('lamp light pools', () => {
  it('fall off smoothly to zero at the radius', () => {
    expect(poolFalloff(0, 10)).toBe(1);
    expect(poolFalloff(5, 10)).toBeCloseTo(0.5625);
    expect(poolFalloff(10, 10)).toBe(0);
  });

  it('splat light around each lamp and nowhere else', () => {
    const w = 100, h = 100;
    const buf = new Float32Array(w * h);
    splatLamps(buf, w, h, { minX: 0, minZ: 0, maxX: 100, maxZ: 100 }, [{ x: 50, z: 20, radius: 8 }]);
    expect(buf[20 * w + 50]).toBeGreaterThan(0.9);
    expect(buf[80 * w + 50]).toBe(0);
    expect(buf[20 * w + 70]).toBe(0);
  });
});

describe('time-of-day helpers', () => {
  it('lit-window share is smooth, in range, higher in the evening than before dawn', () => {
    let prev = litFraction(0);
    for (let t = 0; t <= 24; t += 0.05) {
      const v = litFraction(t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.02);
      prev = v;
    }
    expect(litFraction(19)).toBeGreaterThan(litFraction(4));
    expect(litFraction(24)).toBeCloseTo(litFraction(0));
  });

  it('Bay fog is thin at midday and full at night', () => {
    expect(bayFogAmount(13)).toBeLessThan(0.4);
    expect(bayFogAmount(22)).toBeGreaterThan(0.9);
    expect(bayFogAmount(3)).toBe(1);
  });
});

describe('horizon set', () => {
  it('generated skyline buildings are deterministic and stand on land', () => {
    const land = (x: number) => (x < -11300 ? 8 : 0); // water east of x = -11300 (SF waterfront, roughly)
    const a = fillerTowers(land), b = fillerTowers(land);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(50);
    for (const t of a) {
      expect(land(t.x)).toBeGreaterThan(2.5);
      expect(t.h).toBeGreaterThan(0);
    }
  });

  it('builds skyline, bridges and lights with finite positions', () => {
    const w = makeStubWorld();
    const hz = createHorizon(w, fakeShared());
    expect(hz.towers).toBeGreaterThanOrEqual(29); // named towers; the stub has no land out there for fillers
    hz.group.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (!g) return;
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite((p.array as Float32Array)[i])).toBe(true);
    });
    hz.dispose();
  });
});

describe('world meshes (no WebGL needed)', () => {
  it('building groups carry facade attributes and skip landmark triangles', () => {
    const w = makeStubWorld();
    const all = createBuildings(w, fakeShared(), { rooftops: true });
    w.buildings[0].landmark = 'x';
    const less = createBuildings(w, fakeShared(), { rooftops: true });
    expect(less.triangles).toBeLessThan(all.triangles);
    const mesh = less.group.children.find((c) => (c as THREE.Mesh).isMesh && !(c as THREE.InstancedMesh).isInstancedMesh) as THREE.Mesh;
    for (const a of ['position', 'normal', 'aFacade', 'aInfo', 'color']) expect(mesh.geometry.getAttribute(a)).toBeTruthy();
    all.dispose(); less.dispose();
  });

  it('trees split into close, near and far instances by camera distance', () => {
    const w = makeStubWorld();
    const trees = createTrees(w.trees, fakeShared(), WORLD_TIERS.high);
    const cam = new THREE.PerspectiveCamera(62, 1.6);
    // High above, looking straight down: every tree is in view.
    cam.position.set(0, 1500, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    trees.update(cam, WORLD_TIERS.high, true);
    const s = trees.stats();
    expect(s.close + s.near + s.far).toBe(w.trees.count);
    cam.position.set(0, 100, 0);
    cam.lookAt(0, 0, 1);
    cam.updateMatrixWorld();
    trees.update(cam, WORLD_TIERS.high, true);
    expect(trees.stats().near).toBeGreaterThan(0);
    // Close-up models only within the close distance (horizontal), none at all on the low tier. Close trees are
    // drawn whichever way the camera looks (they cast shadows into view).
    let within = 0;
    const c = WORLD_TIERS.high.treeClose;
    const camY = w.heightAt(0, 0) + 2;
    cam.position.set(0, camY, 0);
    cam.lookAt(0, camY, -1);
    cam.updateMatrixWorld();
    trees.update(cam, WORLD_TIERS.high, true);
    for (let i = 0; i < w.trees.count; i++) {
      const hd = Math.hypot(w.trees.x[i], w.trees.z[i]), dy = w.trees.y[i] + w.trees.height[i] * 0.5 - camY;
      if (hd < c && Math.hypot(hd, dy) < c * 1.5) within++;
    }
    expect(within).toBeGreaterThan(0);
    expect(trees.stats().close).toBe(within);
    trees.update(cam, WORLD_TIERS.low, true);
    expect(trees.stats().close).toBe(0);
    cam.position.set(100000, 100, 0);
    cam.updateMatrixWorld();
    trees.update(cam, WORLD_TIERS.high, true);
    expect(trees.stats().close + trees.stats().near + trees.stats().far).toBe(0);
    trees.dispose();
  });

  it('trees behind the camera are left out, except shadow casters close by; turning re-culls', () => {
    const w = makeStubWorld();
    const trees = createTrees(w.trees, fakeShared(), WORLD_TIERS.high);
    const cam = new THREE.PerspectiveCamera(62, 1.6);
    const camY = w.heightAt(0, 0) + 2;
    cam.position.set(0, camY, 0);
    cam.lookAt(0, camY, -1); // north
    cam.updateMatrixWorld();
    trees.update(cam, WORLD_TIERS.high, true);
    const drawn = () => {
      const out: [number, number][] = [];
      for (const o of trees.group.children) {
        const im = o as THREE.InstancedMesh;
        const a = im.instanceMatrix.array;
        for (let k = 0; k < im.count; k++) out.push([a[k * 16 + 12], a[k * 16 + 14]]);
      }
      return out;
    };
    let pts = drawn();
    expect(pts.length).toBeLessThan(w.trees.count);
    // Nothing well behind (south of) the camera unless close enough to cast a shadow into view (culling works
    // on ~100 m cells, so trees just behind the side edges may stay)…
    for (const [x, z] of pts) if (z > 100) expect(Math.hypot(x, z)).toBeLessThan(131);
    // …and every tree straight ahead is there.
    const ahead = (x: number, z: number) => z < -5 && Math.abs(x) < -z * 0.3;
    const want = [...Array(w.trees.count).keys()].filter((i) => ahead(w.trees.x[i], w.trees.z[i])).length;
    expect(want).toBeGreaterThan(0);
    expect(pts.filter(([x, z]) => ahead(x, z)).length).toBe(want);
    // Turn round to face south: the trees ahead now are the southern ones.
    cam.lookAt(0, camY, 1);
    cam.updateMatrixWorld();
    trees.update(cam, WORLD_TIERS.high);
    pts = drawn();
    for (const [x, z] of pts) if (z < -100) expect(Math.hypot(x, z)).toBeLessThan(131);
    expect(pts.some(([, z]) => z > 131)).toBe(true);
    trees.dispose();
  });
});

describe('suburbs', () => {
  const core = { minX: -500, minZ: -400, maxX: 500, maxZ: 400 };
  const map = { minX: -560, minZ: -560, maxX: 560, maxZ: 560 };
  const ground = (x: number) => (x < -1400 ? 0 : 20); // the Bay west of x = -1400
  const road = { width: 10, points: [[-700, -480], [700, -480]] as [number, number][] };

  it('places houses deterministically, outside the lidar core, off the water and off real roads in the map margin', () => {
    const a = generateSuburbs(ground, map, 1000, core, pathIndex([road]));
    const b = generateSuburbs(ground, map, 1000, core, pathIndex([road]));
    expect(a.houses.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
    for (const h of a.houses) {
      const inCore = h.x > core.minX && h.x < core.maxX && h.z > core.minZ && h.z < core.maxZ;
      expect(inCore).toBe(false);
      expect(ground(h.x - h.w / 2)).toBeGreaterThan(1.5);
      if (Math.abs(h.x) < 560 && Math.abs(h.z) < 560) expect(Math.abs(h.z - -480)).toBeGreaterThan(5 + Math.min(h.w, h.d) / 2 - 1);
    }
    // Some houses reach into the margin (between the core and the map edge).
    expect(a.houses.some((h) => Math.abs(h.z) > 400 && Math.abs(h.z) < 560 && Math.abs(h.x) < 560)).toBe(true);
  });

  it('builds one quad per wall, gables and a roof per house, eaves with soffits, porches and chimneys', () => {
    const { houses } = generateSuburbs(ground, map, 400, core);
    const some = houses.slice(0, 10);
    const g = suburbGeometry(some);
    let tris = 0;
    for (const h of some) {
      tris += 8 + (h.rise > 0 ? 6 + ((h.overhang ?? 0) > 0 ? 4 : 0) : 2);
      if (h.porch) tris += 4 * 10; // deck, roof slab, two posts
      if (h.chimney && h.rise > 0) tris += 10;
    }
    expect(g.getAttribute('position').count).toBe(tris * 3);
    expect(houses.some((h) => h.porch)).toBe(true);
  });
});
