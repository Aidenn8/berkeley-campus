// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dprFor, pickQuality, requireWebGL2, NO_WEBGL2_MESSAGE } from './quality';
import { createEngine } from './index';
import { makeStubWorld } from '../data/stub';

describe('quality tiers', () => {
  it('caps the pixel ratio per tier', () => {
    expect(dprFor('low', 3)).toBe(1);
    expect(dprFor('medium', 3)).toBe(1.5);
    expect(dprFor('medium', 1)).toBe(1);
    expect(dprFor('high', 3)).toBe(2);
    expect(dprFor('high', 1.25)).toBe(1.25);
    expect(dprFor('high', Number.NaN)).toBe(1);
  });

  it('auto-picks low on phones, small screens and low memory', () => {
    const desktop = { coarsePointer: false, screenW: 1512, screenH: 982, deviceMemory: 8, cores: 8, dpr: 2 };
    expect(pickQuality(desktop)).toBe('high');
    expect(pickQuality({ ...desktop, coarsePointer: true })).toBe('low');
    expect(pickQuality({ ...desktop, screenW: 390, screenH: 844 })).toBe('low');
    expect(pickQuality({ ...desktop, deviceMemory: 2 })).toBe('low');
    expect(pickQuality({ ...desktop, deviceMemory: 4 })).toBe('medium');
    expect(pickQuality({ ...desktop, cores: 4 })).toBe('medium');
    expect(pickQuality({ ...desktop, deviceMemory: undefined })).toBe('high'); // Safari/Firefox hide deviceMemory
  });
});

describe('WebGL2 requirement', () => {
  it('throws a clear error when the browser has no WebGL2', () => {
    const canvas = document.createElement('canvas');
    (canvas as unknown as { getContext: () => null }).getContext = () => null;
    expect(() => requireWebGL2(canvas, {})).toThrow(/WebGL2 is not available/);
  });

  it('createEngine rejects with that message instead of hanging', async () => {
    const canvas = document.createElement('canvas');
    (canvas as unknown as { getContext: () => null }).getContext = () => null;
    await expect(createEngine(canvas, makeStubWorld())).rejects.toThrow(NO_WEBGL2_MESSAGE);
  });
});
