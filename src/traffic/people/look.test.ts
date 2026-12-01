import { describe, expect, it } from 'vitest';
import { mulberry32 } from './rng';
import { BIKE_PART, PART, SLOT, VAR, buildBikeGeometry, buildCrowdGeometry, triangleCount, visibleTriangles } from './body';
import { IDLE, MODE, POSE, ankleOf, idleAt, makePoseInput, writePose } from './anim';
import { BAG, STYLE, packStyle, randomAppearance, saturation, unpackRGB, unpackStyle } from './appearance';

describe('crowd body', () => {
  it('fits the triangle budgets', () => {
    const near = buildCrowdGeometry('near'), mid = buildCrowdGeometry('mid'), far = buildCrowdGeometry('far');
    // Drawn for a typical student (short hair, hoodie, backpack): the shared pieces plus their own.
    const typical = (v: number) => v <= VAR.tuft || v === VAR.hood || v === VAR.backpack;
    // Every variant at once (the most any one person could need).
    const busiest = (v: number) => v === VAR.always || v === VAR.hairShell || v === VAR.longHair || v === VAR.cap || v === VAR.hood || v === VAR.backpack || v === VAR.cup;
    expect(visibleTriangles(near, typical)).toBeGreaterThanOrEqual(1000);
    expect(visibleTriangles(near, typical)).toBeLessThanOrEqual(1700);
    expect(visibleTriangles(near, busiest)).toBeLessThanOrEqual(2000);
    expect(visibleTriangles(mid, typical)).toBeLessThanOrEqual(700);
    expect(triangleCount(near)).toBeLessThanOrEqual(2800);
    expect(triangleCount(mid)).toBeLessThanOrEqual(1150);
    expect(triangleCount(far)).toBeLessThanOrEqual(150);
    expect(triangleCount(buildBikeGeometry('near'))).toBeLessThanOrEqual(260);
    expect(triangleCount(buildBikeGeometry('far'))).toBeLessThanOrEqual(70);
  });

  it('tags every vertex with a body part and a colour slot', () => {
    for (const lod of ['near', 'mid', 'far'] as const) {
      const g = buildCrowdGeometry(lod);
      // aRig: colour slot, body part, joint weight.
      const rig = g.getAttribute('aRig');
      const parts = new Set<number>();
      for (let i = 0; i < rig.count; i++) {
        expect(rig.getY(i)).toBeGreaterThanOrEqual(0);
        expect(rig.getY(i)).toBeLessThan(PART.count);
        expect(rig.getX(i)).toBeGreaterThanOrEqual(0);
        expect(rig.getX(i) % 32).toBeLessThan(SLOT.count);
        expect(Math.floor(rig.getX(i) / 32)).toBeLessThanOrEqual(VAR.cup);
        expect(rig.getZ(i)).toBeGreaterThanOrEqual(0);
        expect(rig.getZ(i)).toBeLessThanOrEqual(1);
        parts.add(rig.getY(i));
      }
      // Both arms and both legs move separately.
      for (const p of [PART.thighL, PART.shinL, PART.thighR, PART.shinR, PART.upperArmL, PART.forearmL, PART.upperArmR, PART.forearmR, PART.head]) {
        expect(parts.has(p)).toBe(true);
      }
      // Feet on the ground, about the player's 1.75 m.
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeGreaterThan(-0.02);
      expect(g.boundingBox!.max.y).toBeGreaterThan(1.7);
      expect(g.boundingBox!.max.y).toBeLessThan(1.85);
    }
    const bike = buildBikeGeometry('near').getAttribute('aPart');
    const bp = new Set<number>();
    for (let i = 0; i < bike.count; i++) bp.add(bike.getX(i));
    expect(bp.has(BIKE_PART.frontWheel) && bp.has(BIKE_PART.rearWheel) && bp.has(BIKE_PART.crank)).toBe(true);
  });
});

describe('crowd animation', () => {
  it('plants the stance foot: no sliding at walking speed', () => {
    const out = new Float32Array(POSE);
    const inp = makePoseInput();
    inp.mode = MODE.walk;
    inp.speed = 1.4;
    inp.walk = 1;
    // Follow the left ankle through a cycle; while it is on the ground it moves back at the walking speed.
    const samples: { y: number; z: number; t: number }[] = [];
    const cycle = 2 / 1.92; // about 1.9 steps per second at 1.4 m/s
    for (let k = 0; k < 120; k++) {
      inp.phase = k / 120;
      writePose(out, 0, inp);
      const a = ankleOf(out, 0, -1);
      samples.push({ ...a, t: (k / 120) * cycle });
    }
    const ground = samples.filter((s) => s.y < 0.083);
    expect(ground.length).toBeGreaterThan(25);
    expect(ground.length).toBeLessThan(90);
    // Ground contact z rises (moves back, +z) at about the walking speed.
    let speeds = 0, n = 0;
    for (let k = 1; k < samples.length; k++) {
      if (samples[k].y < 0.083 && samples[k - 1].y < 0.083) {
        speeds += (samples[k].z - samples[k - 1].z) / (samples[k].t - samples[k - 1].t);
        n++;
      }
    }
    expect(speeds / n).toBeGreaterThan(1.2);
    expect(speeds / n).toBeLessThan(1.6);
  });

  it('mirrors the legs half a cycle apart', () => {
    const a = new Float32Array(POSE), b = new Float32Array(POSE);
    const inp = makePoseInput();
    inp.mode = MODE.walk; inp.speed = 1.3; inp.walk = 1;
    inp.phase = 0.1; writePose(a, 0, inp);
    inp.phase = 0.6; writePose(b, 0, inp);
    expect(a[0]).toBeCloseTo(b[2], 4); // hipL(t) = hipR(t + 1/2)
    expect(a[1]).toBeCloseTo(b[3], 4);
  });

  it('sits with the thighs level and the body lowered onto the seat', () => {
    const out = new Float32Array(POSE);
    const inp = makePoseInput();
    inp.mode = MODE.sit; inp.sit = 1;
    writePose(out, 0, inp);
    expect(out[0]).toBeGreaterThan(1.3);
    expect(out[0]).toBeLessThan(1.8);
    expect(out[12]).toBeLessThan(-0.2); // dy
  });

  it('reaches the pedals on a bike', () => {
    const out = new Float32Array(POSE);
    const inp = makePoseInput();
    inp.mode = MODE.bike; inp.bike = 1; inp.speed = 5;
    for (const crank of [0, 1.5, 3, 4.5]) {
      inp.crank = crank;
      writePose(out, 0, inp);
      for (const v of out) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('appearance', () => {
  it('varies skin, hair, clothes and build across a crowd', () => {
    const rnd = mulberry32(12);
    const skins = new Set<number>(), tops = new Set<number>(), styles = new Set<number>();
    let packs = 0;
    for (let i = 0; i < 300; i++) {
      const a = randomAppearance(rnd);
      skins.add(a.skin); tops.add(a.top); styles.add(a.style);
      if (unpackStyle(a.style).bag === BAG.backpack) packs++;
      // Shoes are everyday trainers, never a saturated colour.
      expect(saturation(a.shoes)).toBeLessThan(0.5);
      expect(a.height).toBeGreaterThanOrEqual(0.86);
      expect(a.height).toBeLessThanOrEqual(1.12);
      const [r, g, b] = unpackRGB(a.top);
      expect(Math.max(r, g, b)).toBeLessThanOrEqual(1);
    }
    expect(skins.size).toBeGreaterThanOrEqual(5);
    expect(tops.size).toBeGreaterThanOrEqual(10);
    expect(styles.size).toBeGreaterThanOrEqual(8);
    expect(packs).toBeGreaterThan(100); // students carry backpacks
  });

  it('packs and unpacks the style word', () => {
    const s = { hair: 5, hat: 2, top: 3, bottom: 1, bag: 2, phone: true, cup: false };
    expect(unpackStyle(packStyle(s))).toEqual(s);
    expect(packStyle(s) & STYLE.phone).toBeTruthy();
    expect(packStyle({ ...s, phone: false, cup: true }) & STYLE.props).toBe(STYLE.cup);
  });
});

describe('crowd idle and secondary motion', () => {
  it('standing people do different small things over a minute, and stay in a sane pose', () => {
    const kinds = new Set<number>();
    const inp = makePoseInput(), out = new Float32Array(POSE);
    inp.mode = MODE.stand;
    for (let seed = 0.05; seed < 1; seed += 0.1) {
      inp.seed = seed;
      for (let t = 0; t < 60; t += 0.25) {
        const g = idleAt(t, seed);
        if (g.k > 0.5) kinds.add(g.kind);
        inp.t = t;
        writePose(out, 0, inp);
        for (let k = 0; k < POSE; k++) { expect(Number.isFinite(out[k])).toBe(true); expect(Math.abs(out[k])).toBeLessThan(2.2); }
      }
    }
    for (const k of [IDLE.lookRound, IDLE.watch, IDLE.straps, IDLE.pockets]) expect(kinds.has(k)).toBe(true);
  });

  it('walkers swing their arms opposite their legs, a little behind them', () => {
    const inp = makePoseInput(), out = new Float32Array(POSE);
    inp.mode = MODE.walk; inp.walk = 1; inp.speed = 1.4;
    inp.phase = 0.5; // right heel strike, left foot back: left arm forward
    writePose(out, 0, inp);
    expect(out[4]).toBeGreaterThan(0.25);
    expect(out[6]).toBeLessThan(-0.25);
  });
});
