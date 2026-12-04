import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FAR_SHADOW_FROM, FOG_POWER, farShadowStale, fogFactor, makePalette, paletteAt, patchFarShadowChunk, patchShadowTaps } from './env';
import { AO_RADIUS, AO_THICK_FAR, AO_THICK_NEAR, aoPixelRadius, aoReach, aoThicknessWeight } from './ao';
import { nightRim } from '../character/nightLight';
import { TIERS } from './quality';
import { BLOOM_SCRUB_TO } from './post';

describe('far shadow cascade', () => {
  it('finds the directional shadow lookup in the installed three.js chunk and patches it', () => {
    const before = THREE.ShaderChunk.lights_fragment_begin;
    expect(before.includes(FAR_SHADOW_FROM) || before.includes('inNear')).toBe(true);
    expect(patchFarShadowChunk()).toBe(true);
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain('inNear');
    // The single-light path is kept verbatim for medium.
    expect(THREE.ShaderChunk.lights_fragment_begin).toContain('getShadow( directionalShadowMap[ i ]');
    // The far cascade's black light skips its BRDF: in the directional loop, the branch for light 1 has no RE_Direct.
    const chunk = THREE.ShaderChunk.lights_fragment_begin;
    const b1 = chunk.indexOf('UNROLLED_LOOP_INDEX == 1');
    const next = chunk.indexOf('#elif', b1);
    expect(b1).toBeGreaterThan(0);
    expect(chunk.slice(b1, next)).not.toContain('RE_Direct');
    // every other directional light still gets exactly one
    const loop = chunk.slice(chunk.indexOf('for ( int i = 0; i < NUM_DIR_LIGHTS'), chunk.indexOf('#pragma unroll_loop_end', b1));
    expect(loop.split('RE_Direct(').length - 1).toBe(3);
  });

  it('soft shadow taps: the same five Vogel disk points as three, turned by one cos/sin pair', () => {
    expect(patchShadowTaps()).toBe(true);
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    expect(chunk).not.toContain('vogelDiskSample( 0, 5, phi )');
    const pts = [...chunk.matchAll(/vgR \* vec2\(([-\d.]+), ([-\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(pts.length).toBe(5);
    // three's vogelDiskSample(i, 5, 0)
    pts.forEach(([x, y], i) => {
      const r = Math.sqrt((i + 0.5) / 5), t = i * 2.399963229728653;
      expect(x).toBeCloseTo(Math.cos(t) * r, 6);
      expect(y).toBeCloseTo(Math.sin(t) * r, 6);
    });
  });

  it('re-renders only after a real move or a turn of the light', () => {
    const last = { x: 0, z: 0, dx: 0, dy: 1, dz: 0 };
    const up = { x: 0, y: 1, z: 0 };
    expect(farShadowStale(last, 50, 50, up, 1800)).toBe(false);
    expect(farShadowStale(last, 200, 0, up, 1800)).toBe(true);
    const turned = { x: Math.sin(0.01), y: Math.cos(0.01), z: 0 }; // ~0.57°
    expect(farShadowStale(last, 0, 0, turned, 1800)).toBe(true);
    const nudged = { x: Math.sin(0.001), y: Math.cos(0.001), z: 0 };
    expect(farShadowStale(last, 0, 0, nudged, 1800)).toBe(false);
  });

  it('is on the high tier only', () => {
    expect(TIERS.high.farShadowMapSize).toBeGreaterThan(0);
    expect(TIERS.medium.farShadowMapSize).toBe(0);
    expect(TIERS.low.farShadowMapSize).toBe(0);
  });
});

describe('ambient occlusion', () => {
  it('is on the high tier only', () => {
    expect(TIERS.high.ao).toBe(true);
    expect(TIERS.medium.ao).toBe(false);
    expect(TIERS.low.ao).toBe(false);
  });

  it('projects its world radius to pixels, clamped', () => {
    const p11 = 1 / Math.tan((62 / 2) * Math.PI / 180);
    const atMid = aoPixelRadius(30, p11, 600);
    expect(atMid).toBeCloseTo((AO_RADIUS * p11 * 0.5 * 600) / 30, 5);
    expect(aoPixelRadius(60, p11, 600)).toBeCloseTo(atMid / 2, 5);
    expect(aoPixelRadius(0.3, p11, 600)).toBe(40);
    expect(aoPixelRadius(5000, p11, 600)).toBe(1.5);
  });

  it('darkens the foot of a wall no more from close by than from across the street', () => {
    const p11 = 1.73, h = 450;
    for (const z of [15, 40, 90]) expect(aoReach(z, p11, h)).toBeCloseTo(AO_RADIUS, 6);
    for (const z of [1.5, 3, 8, 14]) expect((aoReach(z, p11, h) * p11 * 0.5 * h) / z).toBeCloseTo(aoPixelRadius(z, p11, h), 6); // falls to nothing at the last pixel searched
    // a floor point in the same place of the search radius beside a wall, samples spread over the radius: the same shade at any distance
    const shade = (z: number) => {
      const r = aoReach(z, p11, h), x = 0.3 * r;
      let o = 0;
      for (let i = 1; i <= 50; i++) { const y = (r * i) / 50, vv = x * x + y * y; o += (Math.max(0, 1 - vv / (r * r)) * y) / (vv + 1e-6); }
      return (r * o) / 50;
    };
    expect(shade(3)).toBeCloseTo(shade(30), 3);
    for (const z of [1.5, 8, 40]) expect(aoReach(z, p11, h, 1)).toBeCloseTo(AO_RADIUS, 6); // nights as they were
  });

  it('treats occluders far in front of a close point as thin (no halo behind a person), not far ones', () => {
    expect(aoThicknessWeight(0)).toBe(1);
    expect(aoThicknessWeight(AO_THICK_NEAR)).toBe(1);
    expect(aoThicknessWeight(AO_THICK_FAR)).toBe(0);
    // A person ~1 m in front of a wall 5 m away: almost no occlusion on the wall.
    expect(aoThicknessWeight(1.0, 5)).toBeLessThan(0.05);
    // A column 1 m in front of a wall 30 m away still darkens it (colonnades read at a distance).
    expect(aoThicknessWeight(1.0, 30)).toBeGreaterThan(0.4);
    for (let dz = 0; dz < 2; dz += 0.1) expect(aoThicknessWeight(dz + 0.1, 3)).toBeLessThanOrEqual(aoThicknessWeight(dz, 3));
  });
});

describe('fog curve', () => {
  it('eases in: thinner haze over the first kilometres, the same 95% at fogFar', () => {
    expect(FOG_POWER).toBeGreaterThan(1);
    expect(fogFactor(30, 30, 19000)).toBe(0);
    expect(fogFactor(19000, 30, 19000)).toBeCloseTo(1 - Math.exp(-3), 6);
    const linear = (d: number) => 1 - Math.exp(-3 * (d - 30) / (19000 - 30));
    expect(fogFactor(1000, 30, 19000)).toBeLessThan(linear(1000) * 0.6);
    expect(fogFactor(6000, 30, 19000)).toBeLessThan(linear(6000));
    expect(fogFactor(6000, 30, 19000)).toBeGreaterThan(0.35);
  });
});

describe('character night rim', () => {
  it('is zero facing the camera, strongest at the silhouette, and monotone', () => {
    expect(nightRim(0)).toBe(0);
    expect(nightRim(1)).toBeCloseTo(1, 6);
    for (let r = 0; r < 1; r += 0.05) expect(nightRim(r + 0.05)).toBeGreaterThanOrEqual(nightRim(r));
  });
});

describe('palette', () => {
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  it('lets the sun carry the day: key light several times the sky light', () => {
    const p = paletteAt(35, makePalette());
    expect(p.lightI * lum(p.light)).toBeGreaterThan(3 * p.hemiI * lum(p.hemiSky));
  });
  it('keeps shade near neutral (sky light not strongly blue)', () => {
    for (const e of [3, 8, 20, 60]) {
      const p = paletteAt(e, makePalette());
      const hsl = { h: 0, s: 0, l: 0 };
      p.hemiSky.clone().convertLinearToSRGB().getHSL(hsl);
      expect(hsl.s).toBeLessThan(0.35);
    }
  });
});

describe('bloom input', () => {
  it('caps very bright sources before the blur', () => {
    expect(BLOOM_SCRUB_TO).toContain('3.5 /');
  });
});
