import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_LOOK, createCharacter } from './index';
import { turnRoll } from './anim';
import type { MoveMode } from './types';

type Rig = ReturnType<typeof createCharacter>;

function bone(rig: Rig, name: string): THREE.Bone {
  const b = rig.skeleton.bones.find((x) => x.name === name);
  if (!b) throw new Error('no bone ' + name);
  return b;
}

/**
 * Drives the rig root round a circle (speed v, turn rate w, positive = left) the way the engine does and
 * returns the mean and peak world speed of planted feet (foot bone at its lowest).
 */
function plantedSlip(mode: MoveMode, v: number, w: number, seconds = 6): { mean: number; max: number; n: number } {
  const rig = createCharacter(DEFAULT_LOOK);
  const dt = 1 / 120;
  const feet = [bone(rig, 'footL'), bone(rig, 'footR')];
  const prev = [new THREE.Vector3(), new THREE.Vector3()];
  const cur = new THREE.Vector3();
  const was = [false, false];
  let sum = 0, max = 0, n = 0;
  for (let i = 0; i < seconds / dt; i++) {
    const yaw = rig.root.rotation.y;
    rig.root.position.x += -Math.sin(yaw) * v * dt;
    rig.root.position.z += -Math.cos(yaw) * v * dt;
    rig.root.rotation.y = yaw + w * dt;
    rig.update(dt, { mode, speed: v, vy: 0, grounded: true, climbSpeed: 0, lean: 0, turnRate: w });
    rig.root.updateMatrixWorld(true);
    for (let k = 0; k < 2; k++) {
      feet[k].getWorldPosition(cur);
      const planted = cur.y < 0.0815;
      if (i * dt > 1.5 && planted && was[k]) {
        const s = Math.hypot(cur.x - prev[k].x, cur.z - prev[k].z) / dt;
        sum += s;
        max = Math.max(max, s);
        n++;
      }
      prev[k].copy(cur);
      was[k] = planted;
    }
  }
  rig.dispose();
  return { mean: sum / Math.max(1, n), max, n };
}

describe('turning while moving', () => {
  it.each([
    ['walk', 4.5, 2.5],
    ['run', 8.5, 2.5],
    ['run', 8.5, -4.5],
  ] as const)('%s at %s m/s turning at %s rad/s: planted feet stay put', (mode, v, w) => {
    const r = plantedSlip(mode, v, w);
    expect(r.n).toBeGreaterThan(20);
    // Feet pinned to the root (the old behaviour) skate at 0.27-0.48 m/s here.
    expect(r.mean).toBeLessThan(0.1);
  });

  it('leans into the turn, more with speed and turn rate, and never past ~14 degrees', () => {
    expect(turnRoll(8.5, 2)).toBeGreaterThan(0); // left turn, lean left
    expect(turnRoll(8.5, -2)).toBeLessThan(0);
    expect(turnRoll(8.5, 0)).toBe(0);
    expect(turnRoll(8.5, 2)).toBeGreaterThan(turnRoll(4.5, 2));
    expect(turnRoll(8.5, 4)).toBeGreaterThan(turnRoll(8.5, 2));
    expect(Math.abs(turnRoll(12, 12))).toBeLessThan(0.245);
    expect(turnRoll(1, 1)).toBeLessThan(0.02);
  });

  it('turning on the spot steps round instead of sliding the planted feet', () => {
    const rig = createCharacter(DEFAULT_LOOK);
    const dt = 1 / 120;
    const feet = [bone(rig, 'footL'), bone(rig, 'footR')];
    const prev = [new THREE.Vector3(), new THREE.Vector3()];
    const cur = new THREE.Vector3();
    const was = [false, false];
    const idle = (w: number) => ({ mode: 'idle' as const, speed: 0, vy: 0, grounded: true, climbSpeed: 0, lean: 0, turnRate: w });
    for (let i = 0; i < 120; i++) rig.update(dt, idle(0));
    let sum = 0, n = 0, lifted = 0;
    for (let i = 0; i < 0.6 / dt; i++) {
      rig.root.rotation.y += 3 * dt;
      rig.update(dt, idle(3));
      rig.root.updateMatrixWorld(true);
      for (let k = 0; k < 2; k++) {
        feet[k].getWorldPosition(cur);
        const planted = cur.y < 0.0815;
        if (!planted) lifted++;
        if (planted && was[k] && i > 0) {
          sum += Math.hypot(cur.x - prev[k].x, cur.z - prev[k].z) / dt;
          n++;
        }
        prev[k].copy(cur);
        was[k] = planted;
      }
    }
    expect(lifted).toBeGreaterThan(10); // it actually steps
    expect(sum / n).toBeLessThan(0.08); // feet pinned to the turning root slide at ~0.3 m/s
    // Once the turn stops the feet catch up and end square under the body again.
    for (let i = 0; i < 120; i++) rig.update(dt, idle(0));
    rig.root.updateMatrixWorld(true);
    const l = rig.root.worldToLocal(feet[0].getWorldPosition(new THREE.Vector3()));
    const r = rig.root.worldToLocal(feet[1].getWorldPosition(new THREE.Vector3()));
    expect(l.x).toBeLessThan(-0.05);
    expect(r.x).toBeGreaterThan(0.05);
    expect(Math.abs(l.z - r.z)).toBeLessThan(0.1);
    rig.dispose();
  });
});
