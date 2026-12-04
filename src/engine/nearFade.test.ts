import { describe, expect, it } from 'vitest';
import { injectNearFade, NEAR_FADE, nearFadeUniform, setNearFade } from './nearFade';
import { AIM_UP, viewPitch } from './camera';

describe('near-camera foliage fade', () => {
  it('shrinks leaf cards whole and leaves no pattern of single pixels in the depth', () => {
    for (const leaf of ['vLeaf', 'vLeafP']) {
      const s = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>\n', fragmentShader: `varying float ${leaf};\n#include <common>\n#include <clipping_planes_fragment>\n` };
      injectNearFade(s);
      expect(s.vertexShader).toContain('mvPosition.xyz = mix(nfC, mvPosition.xyz, nfK)');
      expect(s.fragmentShader).toContain(`#define NF_LEAF ${leaf}\n`);
      expect(s.fragmentShader).not.toContain('gl_FragCoord');
    }
  });
  it('sets the band per camera mode, short and near the lens', () => {
    for (const mode of ['follow', 'free', 'scripted'] as const) {
      setNearFade(mode);
      expect(nearFadeUniform.value.x).toBe(NEAR_FADE[mode][0]);
      expect(nearFadeUniform.value.y).toBe(NEAR_FADE[mode][1]);
      expect(NEAR_FADE[mode][1]).toBeLessThanOrEqual(2.5);
    }
  });
});

describe('follow camera framing', () => {
  it('aims above the player at normal pitches and straight at it looking steeply down', () => {
    expect(viewPitch(0.18)).toBeCloseTo(0.18 - AIM_UP, 6);
    expect(viewPitch(1.2)).toBeCloseTo(1.2, 6);
    expect(viewPitch(0.85)).toBeGreaterThan(0.85 - AIM_UP);
  });
});

import { OCC_KEEP, occluderSolid, occluderUniform, setOccluder } from './nearFade';

describe('foliage between the follow camera and the player', () => {
  const P = { x: 0, y: -0.5, z: -6 };
  it('dissolves leaves on the line to the player and keeps those off to the side, behind or right at the player', () => {
    expect(occluderSolid({ x: 0, y: -0.25, z: -3 }, P)).toBe(0);
    expect(occluderSolid({ x: 3, y: 0, z: -3 }, P)).toBe(1);
    expect(occluderSolid({ x: 0, y: -0.5, z: -8 }, P)).toBe(1);
    expect(occluderSolid({ x: 0, y: -0.5, z: -6 + OCC_KEEP / 2 }, P)).toBe(1);
    expect(occluderSolid({ x: 0, y: 0, z: 2 }, P)).toBe(1);
  });
  it('turns off outside follow mode and for a target too close', () => {
    setOccluder(P);
    expect(occluderUniform.value.w).toBe(1);
    setNearFade('free');
    expect(occluderUniform.value.w).toBe(0);
    setOccluder({ x: 0, y: 0, z: -0.5 });
    expect(occluderUniform.value.w).toBe(0);
  });
});
