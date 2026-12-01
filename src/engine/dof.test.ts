import { describe, expect, it } from 'vitest';
import { DOF_APERTURE, dofAvailable, dofCoc, dofOn, dofSetup, dofUniform, setDof } from './dof';

describe('photo depth of field', () => {
  it('is sharp at the focus and blurs toward the aperture far away and up close', () => {
    expect(dofCoc(50, 50)).toBe(0);
    expect(dofCoc(5000, 50)).toBeCloseTo(DOF_APERTURE * (4950 / 5000), 6);
    expect(dofCoc(25, 50)).toBeCloseTo(DOF_APERTURE, 6);
    expect(dofCoc(10, 50)).toBe(1);
    expect(dofCoc(0, 50)).toBe(0);
  });
  it('only turns on where the post chain has depth (high tier)', () => {
    dofSetup(false, 2, 100, 100);
    setDof(true);
    expect(dofAvailable()).toBe(false);
    expect(dofOn()).toBe(false);
    expect(dofUniform.value.x).toBe(0);
    dofSetup(true, 2, 100, 100);
    expect(dofOn()).toBe(true);
    expect(dofUniform.value.x).toBeGreaterThan(0);
    setDof(false);
    expect(dofUniform.value.x).toBe(0);
  });
});
