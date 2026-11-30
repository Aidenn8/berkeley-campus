import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { XZ } from '../../data/types';
import { createPhysics } from './world';
import { flatSource, rect } from './testWorld';
import { PlayerController, type ControlInput } from './controller';
import { PLAYER_RADIUS as R } from './constants';

describe('physics world', () => {
  it('pushes a capsule out of a prism wall it overlaps', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'prism', polygon: rect(0, -5, 10, 5), yMin: -1, yMax: 10 });
    const p = new THREE.Vector3(-R + 0.2, 0, 0); // 0.2 m into the wall at x = 0
    expect(ph.pushOut(p, R, 1.75)).toBe(true);
    expect(-p.x).toBeGreaterThanOrEqual(R - 1e-3);
    expect(p.z).toBeCloseTo(0, 6);
  });

  it('pushes a point inside a prism out through the nearest edge (either winding)', () => {
    for (const poly of [rect(0, -5, 10, 5), rect(0, -5, 10, 5).reverse()]) {
      const ph = createPhysics(flatSource());
      ph.addCollider({ kind: 'prism', polygon: poly, yMin: -1, yMax: 10 });
      const p = new THREE.Vector3(1, 0, 0.5);
      ph.pushOut(p, R, 1.75);
      expect(p.x).toBeCloseTo(-R, 2);
      expect(p.z).toBeCloseTo(0.5, 6);
      expect(ph.capsuleFree(p.x, p.y, p.z)).toBe(true);
    }
  });

  it('handles rotated boxes and cylinders', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'box', center: [0, 2, 0], half: [4, 2, 1], yaw: Math.PI / 2 }); // long side along z now
    const p = new THREE.Vector3(0.5, 0, 2);
    ph.pushOut(p, R, 1.75);
    expect(p.x).toBeCloseTo(1 + R, 2);
    expect(ph.capsuleFree(0, 0, 3.5)).toBe(false);
    expect(ph.capsuleFree(0, 0, 4.5)).toBe(true);
    ph.addCollider({ kind: 'cylinder', center: [20, 0], radius: 2, yMin: 0, yMax: 5 });
    const q = new THREE.Vector3(21, 0, 0);
    ph.pushOut(q, R, 1.75);
    expect(q.x).toBeCloseTo(22 + R, 3);
  });

  it('ignores colliders entirely above the head or below the feet', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'prism', polygon: rect(-5, -5, 5, 5), yMin: 3, yMax: 4 }); // overpass
    ph.addCollider({ kind: 'prism', polygon: rect(20, -5, 30, 5), yMin: -3, yMax: -1 }); // buried
    expect(ph.capsuleFree(0, 0, 0)).toBe(true);
    expect(ph.capsuleFree(25, 0, 0)).toBe(true);
    expect(ph.capsuleFree(0, 2, 0)).toBe(false);
  });

  it('groundAt finds terrain, walkable prism tops and walkable meshes', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'prism', polygon: rect(0, -5, 10, 5), yMin: -1, yMax: 3, walkableTop: true });
    ph.addCollider({ kind: 'prism', polygon: rect(40, -5, 50, 5), yMin: -1, yMax: 3 }); // not walkable
    expect(ph.groundAt(5, 0, 10)).toBe(3);
    expect(ph.groundAt(5, 0, 2)).toBe(0);
    expect(ph.groundAt(45, 0, 10)).toBe(0);
    expect(ph.groundAt(-5, 0, 10)).toBe(0);

    const roof = new THREE.Mesh(new THREE.PlaneGeometry(10, 10));
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(30, 5, 0);
    ph.addWalkable(roof);
    expect(ph.groundAt(30, 0, 10)).toBeCloseTo(5, 5);
    expect(ph.groundAt(30, 0, 4)).toBe(0);
    expect(ph.groundAt(36, 0, 10)).toBe(0);

    // A 30° pitched roof is standable; a vertical sheet is not.
    const pitched = new THREE.Mesh(new THREE.PlaneGeometry(10, 10));
    pitched.rotation.x = -Math.PI / 2 + Math.PI / 6;
    pitched.position.set(-30, 5, 0);
    ph.addWalkable(pitched);
    expect(ph.groundAt(-30, 0, 20)).toBeCloseTo(5, 3);
    expect(ph.groundAt(-30, -2, 20)).toBeCloseTo(5 + 2 * Math.tan(Math.PI / 6), 3);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(10, 10));
    sheet.position.set(-60, 5, 0);
    ph.addWalkable(sheet);
    expect(ph.groundAt(-60, 0, 20)).toBe(0);
  });

  it('waterAt reports ponds and creeks', () => {
    const ph = createPhysics(flatSource({
      ponds: [{ ring: rect(90, -10, 110, 10), level: -0.2 }],
      creeks: [{ points: [[-100, 50], [100, 50]], width: 4 }],
    }));
    expect(ph.waterAt(100, 0)).toBe(-0.2);
    expect(ph.waterAt(0, 51)).toBeCloseTo(0.15, 6);
    expect(ph.waterAt(0, 53)).toBeNull();
    expect(ph.waterAt(0, 0)).toBeNull();
  });

  it('raycast hits walls, caps and terrain at the right distance', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'prism', polygon: rect(10, -5, 20, 5), yMin: 0, yMax: 8 });
    expect(ph.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 50)).toBeCloseTo(10, 5);
    expect(ph.raycast(new THREE.Vector3(0, 9, 0), new THREE.Vector3(1, 0, 0), 50)).toBeNull();
    expect(ph.raycast(new THREE.Vector3(15, 20, 0), new THREE.Vector3(0, -1, 0), 50)).toBeCloseTo(12, 5);
    const d = new THREE.Vector3(1, -1, 0).normalize();
    expect(ph.raycast(new THREE.Vector3(0, 2, 0), d, 50)).toBeCloseTo(2 * Math.SQRT2, 2);
    expect(ph.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 5)).toBeNull();
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(10, 10));
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(-30, 5, 0);
    ph.addWalkable(roof);
    expect(ph.raycast(new THREE.Vector3(-30, 10, 0), new THREE.Vector3(0, -1, 0), 20)).toBeCloseTo(5, 4);
  });

  it('resolveTeleport from inside a building lands outside on free ground', () => {
    const ph = createPhysics(flatSource());
    ph.addCollider({ kind: 'prism', polygon: rect(-20, -15, 20, 15), yMin: -2, yMax: 12, walkableTop: true });
    const p = ph.resolveTeleport(0, 0);
    const outside = Math.abs(p.x) >= 20 + R - 1e-3 || Math.abs(p.z) >= 15 + R - 1e-3;
    expect(outside).toBe(true);
    expect(p.y).toBe(0);
    expect(ph.capsuleFree(p.x, p.y, p.z)).toBe(true);
    // Free spot: stays put.
    const q = ph.resolveTeleport(40, 40);
    expect([q.x, q.y, q.z]).toEqual([40, 0, 40]);
    // Outside the bounds: clamped in.
    const b = ph.resolveTeleport(9999, 0);
    expect(b.x).toBeLessThanOrEqual(500 - R);
  });

  it('removeCollider removes it from every query', () => {
    const ph = createPhysics(flatSource());
    const h = ph.addCollider({ kind: 'prism', polygon: rect(-5, -5, 5, 5), yMin: 0, yMax: 4, walkableTop: true });
    expect(ph.colliderCount()).toBe(1);
    expect(ph.capsuleFree(0, 0, 0)).toBe(false);
    expect(ph.groundAt(0, 0, 10)).toBe(4);
    ph.removeCollider(h);
    expect(ph.colliderCount()).toBe(0);
    expect(ph.capsuleFree(0, 0, 0)).toBe(true);
    expect(ph.groundAt(0, 0, 10)).toBe(0);
    ph.removeCollider(h); // twice is harmless
  });

  it('runs 600 controller steps among 2,100 twelve-edge buildings in well under a second', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const src = flatSource();
    src.meta.bounds = { minX: -1300, maxX: 1300, minZ: -950, maxZ: 950 };
    const ph = createPhysics(src);
    for (let i = 0; i < 2100; i++) {
      const cx = (rnd() - 0.5) * 2600, cz = (rnd() - 0.5) * 1900, rad = 5 + rnd() * 15;
      const poly: XZ[] = [];
      for (let k = 0; k < 12; k++) {
        const a = (-k / 12) * Math.PI * 2;
        poly.push([cx + Math.cos(a) * rad * (0.8 + 0.2 * rnd()), cz + Math.sin(a) * rad]);
      }
      ph.addCollider({ kind: 'prism', polygon: poly, yMin: -2, yMax: 5 + rnd() * 30, walkableTop: true });
    }
    const pc = new PlayerController(ph);
    const input: ControlInput = { moveX: 0, moveY: 1, sprint: true, jumpHeld: false, jumpPressed: false, camYaw: 0 };
    const t0 = performance.now();
    for (let i = 0; i < 600; i++) {
      input.camYaw = i * 0.01;
      input.jumpPressed = i % 90 === 0;
      pc.step(1 / 60, input);
    }
    const ms = performance.now() - t0;
    const t1 = performance.now();
    for (let i = 0; i < 10000; i++) ph.groundAt((rnd() - 0.5) * 2600, (rnd() - 0.5) * 1900, 100);
    const groundMs = performance.now() - t1;
    console.log(`600 steps: ${ms.toFixed(1)} ms; 10k groundAt: ${groundMs.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1000);
    expect(Number.isFinite(pc.position.x + pc.position.y + pc.position.z)).toBe(true);
  });
});
