import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { checkHall, colliderTop } from '../halls/check';
import { Frame, HallKit, type UV } from '../halls/kit';
import { hasRealData, walkableHeight } from '../wheeler-hall/testkit';
import { drawField, wallLine } from './field';
import stadium, { STADIUM_CONST as C } from './index';
import { AISLES, PARAPET, PRESS, PRESS_BACK, rake, RIM, ROW0, TOP } from './plan';

const frame = new Frame(...C.FIELD_C, C.FIELD_ANGLE, 0);

describe('memorial-stadium', () => {
  it('has its plan in order: aisles clockwise round the field, rows that rise from the wall to the rim', () => {
    const turn = AISLES.map((a, i) => { const b = AISLES[(i + 1) % AISLES.length]; return a.i[0] * b.i[1] - a.i[1] * b.i[0]; });
    expect(turn.every((t) => t > 0)).toBe(true);
    expect([rake(0), rake(1)]).toEqual([ROW0, expect.closeTo(TOP, 6)]);
    expect(RIM).toBeLessThan(PARAPET);
    for (const [u, v] of PRESS) expect(PRESS_BACK(u) - v).toBeGreaterThan(14);
  });

  it('writes the field in figures and words, and leaves the far level without them', () => {
    const tris = ([0, 1, 2] as const).map((d) => { const k = new HallKit(new Frame(0, 0, 0, 0), d); drawField(k, wallLine()); return k.triangles(); });
    expect(tris[0]).toBeGreaterThan(tris[1] + 200);
    expect(tris[1]).toBeGreaterThan(tris[2] + 200);
    expect(tris[2]).toBeLessThan(250);
  });

  it.skipIf(!hasRealData)('stands on its outline within budget, and one can walk on the field, up the stands and round the rim', async () => {
    const b = await checkHall(stadium, ['r1734979', 'w1013176542'], { near: 40000, mid: 17500, far: 6500, draws: 3, shifted: 4 });
    const at = (u: number, v: number) => { const [x, z] = frame.xz(u, v), w = walkableHeight(b.walkables, x, z), c = colliderTop(b.colliders, x, z); return Math.max(w ?? -Infinity, c ?? -Infinity); };
    const turf = at(0, 0);
    expect(Math.abs(turf - 123.95)).toBeLessThan(0.3);
    for (const p of [[40, 20], [-60, -10], [66, 0]] as UV[]) expect(at(...p)).toBeCloseTo(turf, 2);
    // Half way up the stands on three sides, and the rim walk at its lidar height.
    for (const p of [[0, 60], [70, 52], [-70, 52]] as UV[]) { expect(at(...p)).toBeGreaterThan(turf + 6); expect(at(...p)).toBeLessThan(turf + 14); }
    expect(Math.abs(at(-113.6, -10.5) - C.RIM_Y)).toBeLessThan(0.7);
    // The way in from the north gate is open down to the field.
    const ray = new THREE.Raycaster();
    for (let u = -116; u < -72; u += 4) {
      const [x, z] = frame.xz(u, 0);
      ray.set(new THREE.Vector3(x, turf + 3.5, z), new THREE.Vector3(0, -1, 0));
      const y = ray.intersectObjects(b.walkables).at(0)?.point.y ?? turf;
      expect(y, `floor at u ${u}`).toBeLessThan(turf + 3);
      const blocked = b.colliders.some((c) => c.kind === 'box' && Math.abs(frame.uv(c.center[0], c.center[2])[0] - u) < c.half[0] && Math.abs(frame.uv(c.center[0], c.center[2])[1]) < c.half[2] && c.center[1] - c.half[1] < turf + 3.6 && c.center[1] + c.half[1] > turf + 2);
      expect(blocked, `open at u ${u}`).toBe(false);
    }
  });
});
