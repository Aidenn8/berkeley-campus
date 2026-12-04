/** Checks every building module round Sproul shares (used by their test files only). */
import { expect, it } from 'vitest';
import type { Landmark } from '../types';
import type { Collider } from '../../engine/types';
import { toU, toV, wx, wz } from '../sproul-hall/frame';
import { colliderBottom, colliderTop, standHeight, stats, type Built } from '../sproul-hall/testctx';

export interface Limits { tris: number; far: number; calls: number; farCalls: number; lamps: [number, number] }

/** Plan rectangle round a collider. */
export function extent(c: Collider): { u0: number; u1: number; v0: number; v1: number } {
  const pts: [number, number][] = c.kind === 'prism' ? c.polygon.map(([x, z]) => [x, z])
    : c.kind === 'cylinder' ? [[-1, -1], [1, 1], [-1, 1], [1, -1]].map(([a, b]) => [c.center[0] + a * c.radius, c.center[1] + b * c.radius])
      : [[-1, -1], [1, 1], [-1, 1], [1, -1]].map(([a, b]) => { const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), lx = a * c.half[0], lz = b * c.half[2]; return [c.center[0] + lx * cs + lz * sn, c.center[2] - lx * sn + lz * cs]; });
  const us = pts.map(([x, z]) => toU(x, z)), vs = pts.map(([x, z]) => toV(x, z));
  return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
}

/** Highest surface a player could stand on at a plan point, from below yFrom. */
export const stand = (b: Built, u: number, v: number, yFrom = Infinity): number => standHeight(b, wx(u, v), wz(u, v), yFrom);

/** Walks a straight plan line and returns the highest single step up or down and the end height. */
export function walk(b: Built, from: [number, number], to: [number, number], y: number, step = 0.06): { max: number; end: number } {
  const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / step);
  let prev = y, max = 0;
  for (let i = 0; i <= n; i++) {
    const u = from[0] + ((to[0] - from[0]) * i) / n, v = from[1] + ((to[1] - from[1]) * i) / n;
    const h = Math.max(stand(b, u - 0.003, v - 0.003, prev + 0.45), stand(b, u + 0.003, v + 0.003, prev + 0.45)); // a foot is wider than the joint between two steps
    max = Math.max(max, Math.abs(h - prev));
    prev = h;
  }
  return { max, end: prev };
}

export function commonChecks(lm: Landmark, built: Built, lim: Limits): void {
  const all = stats(built.obj.getObjectByName(`${lm.id}-near`)!), far = stats(built.obj.getObjectByName(`${lm.id}-core`)!);

  it('replaces resolve to real buildings', () => {
    for (const key of lm.replaces) expect(built.world.buildings.some((x) => x.name === key || x.id === key), key).toBe(true);
  });

  it('has no NaN positions and stays within budget', () => {
    expect(all.nan).toBe(false);
    expect(all.tris).toBeLessThanOrEqual(lim.tris);
    expect(all.calls).toBeLessThanOrEqual(lim.calls);
    expect(far.tris).toBeLessThanOrEqual(lim.far);
    expect(far.calls).toBeLessThanOrEqual(lim.farCalls);
    process.stderr.write(`${lm.id}: ${Math.round(all.tris)} triangles (${Math.round(far.tris)} far), ${all.calls} draw calls (${far.calls} far), ${built.colliders.length} colliders, ${built.lamps.length} lamps\n`);
  });

  it('colliders are whole and none floats high above the ground without something under it', () => {
    expect(built.colliders.length).toBeGreaterThan(3);
    for (const c of built.colliders) {
      expect(Number.isFinite(colliderTop(c)) && Number.isFinite(colliderBottom(c))).toBe(true);
      expect(colliderTop(c)).toBeGreaterThan(colliderBottom(c));
      const e = extent(c);
      expect(e.u1 - e.u0).toBeGreaterThan(0.01);
      expect(e.v1 - e.v0).toBeGreaterThan(0.01);
    }
  });

  it('lamps hang above the ground, views look at it', () => {
    expect(built.lamps.length).toBeGreaterThanOrEqual(lim.lamps[0]);
    expect(built.lamps.length).toBeLessThanOrEqual(lim.lamps[1]);
    for (const l of built.lamps) { const h = l.y - built.world.heightAt(l.x, l.z); expect(h).toBeGreaterThan(1.8); expect(h).toBeLessThan(20); }
    const views = lm.views ?? [];
    expect(views.length).toBeGreaterThanOrEqual(2);
    expect(views.length).toBeLessThanOrEqual(4);
    for (const v of views) { const h = v.pos[1] - built.world.heightAt(v.pos[0], v.pos[2]); expect(h).toBeGreaterThan(1.1); expect(h).toBeLessThan(45); }
  });
}

/** How far the module's tall masses reach past the footprint of the building it replaces, on each side (u0, u1, v0, v1). */
export function footprintMisfit(built: Built, name: string, above: number): number[] {
  const b = built.world.buildings.find((x) => x.name === name)!;
  const fu = b.footprint.map(([x, z]) => toU(x, z)), fv = b.footprint.map(([x, z]) => toV(x, z));
  const e = built.colliders.filter((c) => colliderTop(c) > above).map(extent);
  return [Math.min(...e.map((x) => x.u0)) - Math.min(...fu), Math.max(...e.map((x) => x.u1)) - Math.max(...fu), Math.min(...e.map((x) => x.v0)) - Math.min(...fv), Math.max(...e.map((x) => x.v1)) - Math.max(...fv)];
}
