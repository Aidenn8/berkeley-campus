import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FAR_SHADOW_FROM, FOG_POWER, farShadowStale, fogFactor, makePalette, paletteAt, patchFarShadowChunk } from './env';
import { AO_RADIUS, AO_THICK_FAR, AO_THICK_NEAR, aoPixelRadius, aoThicknessWeight } from './ao';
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
