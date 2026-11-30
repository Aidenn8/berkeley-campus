import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_LOOK, createCharacter, loadLook, saveLook } from './index';
import { LOOK_STORAGE_KEY } from './look';
import { BIKE, pedalPositions } from './bike';
import type { CharacterState, MoveMode } from './types';

const MODES: MoveMode[] = ['idle', 'walk', 'run', 'jump', 'fall', 'climb', 'mantle', 'swim', 'bike'];

function state(mode: MoveMode, t: number): CharacterState {
  // Varied inputs: speeds sweep up and down, lean and turn rate wobble, vertical speed changes sign.
  const sp = { idle: 0, walk: 4.5, run: 8.5, jump: 4, fall: 3, climb: 0, mantle: 1, swim: 1.6, bike: 12 }[mode];
  return {
    mode,
    speed: Math.max(0, sp * (0.5 + 0.5 * Math.sin(t * 0.7))),
    vy: mode === 'jump' ? 6 - 9.8 * (t % 1.2) : mode === 'fall' ? -2 - 3 * t : 0,
    grounded: mode === 'idle' || mode === 'walk' || mode === 'run',
    climbSpeed: mode === 'climb' ? 2 * Math.sin(t * 0.9) : 0,
    lean: 0.5 * Math.sin(t * 1.3),
    turnRate: 1.5 * Math.sin(t * 0.8),
  };
}

function allFinite(root: THREE.Object3D): boolean {
  root.updateMatrixWorld(true);
  let ok = true;
  root.traverse((o) => {
    for (const v of o.matrixWorld.elements) if (!Number.isFinite(v)) ok = false;
  });
  return ok;
}

function bone(rig: ReturnType<typeof createCharacter>, name: string): THREE.Bone {
  const b = rig.skeleton.bones.find((x) => x.name === name);
  if (!b) throw new Error('no bone ' + name);
  return b;
}

describe('character animation', () => {
  it.each(MODES)('%s animates for 10 s at 60 fps without NaN', (mode) => {
    const rig = createCharacter(DEFAULT_LOOK);
    const dt = 1 / 60;
    for (let i = 0; i < 600; i++) {
      const t = i * dt;
      if (mode === 'climb') rig.root.position.y += state(mode, t).climbSpeed * dt;
      if (mode === 'mantle') rig.root.position.y = Math.min(1.6, t * 3);
      rig.update(dt, state(mode, t));
      if (i % 30 === 0) expect(allFinite(rig.root)).toBe(true);
    }
    expect(allFinite(rig.root)).toBe(true);
    rig.dispose();
  });

  it('switching modes every 0.5 s stays finite (and survives odd input)', () => {
    const rig = createCharacter(DEFAULT_LOOK);
    const dt = 1 / 60;
    let k = 7;
    for (let i = 0; i < 1800; i++) {
      const t = i * dt;
      if (i % 30 === 0) k = (k * 5 + 3) % MODES.length;
      const s = state(MODES[k], t);
      if (i % 97 === 0) s.speed = NaN;
      if (i % 131 === 0) s.lean = Infinity;
      rig.update(i % 211 === 0 ? 0.5 : i % 173 === 0 ? 0 : dt, s);
      if (i % 15 === 0) expect(allFinite(rig.root)).toBe(true);
    }
    rig.dispose();
  });

  it.each([
    ['walk', 1.4],
    ['walk', 4.5],
    ['run', 6.5],
    ['run', 8.5],
  ] as const)('%s at %s m/s: planted foot speed matches body speed within 15 percent', (mode, v) => {
    const rig = createCharacter(DEFAULT_LOOK);
    const dt = 1 / 120;
    const foot = bone(rig, 'footL');
    const prev = new THREE.Vector3();
    const cur = new THREE.Vector3();
    let prevStance = false;
    let rel = 0;
    let world = 0;
    let n = 0;
    for (let i = 0; i < 1200; i++) {
      rig.root.position.z -= v * dt;
      rig.update(dt, { mode, speed: v, vy: 0, grounded: true, climbSpeed: 0, lean: 0, turnRate: 0 });
      rig.root.updateMatrixWorld(true);
      foot.getWorldPosition(cur);
      const stance = cur.y < 0.0815;
      if (i > 240 && stance && prevStance) {
        const dz = cur.z - prev.z;
        const dx = cur.x - prev.x;
        world += Math.hypot(dx, dz) / dt;
        rel += Math.hypot(dx, dz + v * dt) / dt;
        n++;
      }
      prev.copy(cur);
      prevStance = stance;
    }
    expect(n).toBeGreaterThan(20);
    expect(rel / n).toBeGreaterThan(0.85 * v);
    expect(rel / n).toBeLessThan(1.15 * v);
    expect(world / n).toBeLessThan(0.15 * v);
    rig.dispose();
  });

  it('feet follow the pedals on the bike', () => {
    const rig = createCharacter(DEFAULT_LOOK);
    const dt = 1 / 60;
    for (let i = 0; i < 120; i++) rig.update(dt, { mode: 'bike', speed: 8, vy: 0, grounded: true, climbSpeed: 0, lean: 0.2, turnRate: 0 });
    rig.root.updateMatrixWorld(true);
    const pl = new THREE.Vector3();
    const pr = new THREE.Vector3();
    pedalPositions(rig.animator.crank, pl, pr);
    const body = rig.root.getObjectByName('student-body')!;
    body.localToWorld(pl);
    body.localToWorld(pr);
    const fl = bone(rig, 'footL').getWorldPosition(new THREE.Vector3());
    const fr = bone(rig, 'footR').getWorldPosition(new THREE.Vector3());
    // The ankle sits about 0.1 m behind and 0.08 m above the pedal spindle.
    expect(fl.distanceTo(pl)).toBeLessThan(0.16);
    expect(fr.distanceTo(pr)).toBeLessThan(0.16);
    expect(rig.root.getObjectByName('bike')!.visible).toBe(true);
    expect(BIKE.wheelR).toBeGreaterThan(0.3);
    for (let i = 0; i < 30; i++) rig.update(dt, { mode: 'idle', speed: 0, vy: 0, grounded: true, climbSpeed: 0, lean: 0, turnRate: 0 });
    expect(rig.root.getObjectByName('bike')!.visible).toBe(false);
    rig.dispose();
  });

  it('mode changes blend without pops', () => {
    const rig = createCharacter(DEFAULT_LOOK);
    const dt = 1 / 60;
    const head = bone(rig, 'head');
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const seq: MoveMode[] = ['idle', 'walk', 'run', 'jump', 'fall', 'idle', 'bike', 'walk', 'swim', 'idle', 'climb', 'mantle', 'idle'];
    let maxStep = 0;
    for (const m of seq) {
      for (let i = 0; i < 45; i++) {
        // Root moves as a controller would: up the wall while climbing, over the ledge while mantling.
        if (m === 'climb') rig.root.position.y += dt;
        if (m === 'mantle') rig.root.position.y += (1.6 / 0.55) * dt * (i < 33 ? 1 : 0);
        rig.update(dt, { ...state(m, i * dt), speed: m === 'idle' ? 0 : 3, climbSpeed: m === 'climb' ? 1 : 0 });
        rig.root.updateMatrixWorld(true);
        rig.root.worldToLocal(head.getWorldPosition(q));
        if (p.lengthSq() > 0) maxStep = Math.max(maxStep, q.distanceTo(p));
        p.copy(q);
      }
    }
    // Relative to the root, the head never jumps more than a few cm in one frame.
    expect(maxStep).toBeLessThan(0.07);
    rig.dispose();
  });
});

describe('look', () => {
  it('setLook keeps the same skeleton and bones', () => {
    const rig = createCharacter(DEFAULT_LOOK);
    const skel = rig.skeleton;
    const bones = [...skel.bones];
    const mesh = rig.root.getObjectByName('student-mesh') as THREE.SkinnedMesh;
    rig.setLook({ ...DEFAULT_LOOK, hairStyle: 'curly', top: 'jacket', bottoms: 'shorts', hat: 'cap', backpack: false, topColor: '#d6573f' });
    expect(rig.skeleton).toBe(skel);
    expect(mesh.skeleton).toBe(skel);
    expect(rig.skeleton.bones).toEqual(bones);
    rig.skeleton.bones.forEach((b, i) => expect(b).toBe(bones[i]));
    expect(rig.root.getObjectByName('student-mesh')).toBe(mesh);
    rig.dispose();
  });

  it('stays within the triangle budget for every look', () => {
    const rig = createCharacter(DEFAULT_LOOK);
    let max = 0;
    let min = Infinity;
    for (const hairStyle of ['short', 'buzz', 'long', 'bun', 'curly'] as const)
      for (const top of ['tee', 'hoodie', 'jacket'] as const)
        for (const hat of ['none', 'cap', 'beanie'] as const) {
          rig.setLook({ ...DEFAULT_LOOK, hairStyle, top, hat, backpack: true });
          const t = rig.triangles().visible;
          max = Math.max(max, t);
          min = Math.min(min, t);
        }
    expect(min).toBeGreaterThan(1500);
    expect(max).toBeLessThan(4000);
    rig.dispose();
  });
});

describe('look storage', () => {
  const g = globalThis as { localStorage?: unknown };
  afterEach(() => {
    delete g.localStorage;
    vi.restoreAllMocks();
  });
  function fakeStorage(init: Record<string, string> = {}) {
    const m = new Map(Object.entries(init));
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      map: m,
    };
  }

  it('returns the default when localStorage is missing', () => {
    expect(loadLook()).toEqual(DEFAULT_LOOK);
    expect(() => saveLook(DEFAULT_LOOK)).not.toThrow();
  });

  it('returns the default when localStorage throws', () => {
    Object.defineProperty(g, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    expect(loadLook()).toEqual(DEFAULT_LOOK);
    expect(() => saveLook({ ...DEFAULT_LOOK, skin: '#5a3826' })).not.toThrow();
  });

  it('returns the default when getItem/setItem throw', () => {
    g.localStorage = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('QuotaExceeded'); },
    };
    expect(loadLook()).toEqual(DEFAULT_LOOK);
    expect(() => saveLook(DEFAULT_LOOK)).not.toThrow();
  });

  it('returns the default for broken JSON, empty objects and junk', () => {
    for (const raw of ['{not json', '', 'null', '[]', '42', '{}', '"hello"']) {
      g.localStorage = fakeStorage({ [LOOK_STORAGE_KEY]: raw });
      expect(loadLook()).toEqual(DEFAULT_LOOK);
    }
  });

  it('fills missing or invalid fields from the default and keeps valid ones', () => {
    g.localStorage = fakeStorage({ [LOOK_STORAGE_KEY]: JSON.stringify({ skin: '#5A3826', hairStyle: 'mohawk', topColor: 'red', backpack: false }) });
    expect(loadLook()).toEqual({ ...DEFAULT_LOOK, skin: '#5a3826', backpack: false });
  });

  it('round-trips a saved look and never hands out the shared default object', () => {
    const s = fakeStorage();
    g.localStorage = s;
    const look = { ...DEFAULT_LOOK, hairStyle: 'bun' as const, hat: 'beanie' as const, hatColor: '#d6573f' };
    saveLook(look);
    expect(loadLook()).toEqual(look);
    delete g.localStorage;
    const a = loadLook();
    a.skin = '#000000';
    expect(loadLook()).toEqual(DEFAULT_LOOK);
  });
});
