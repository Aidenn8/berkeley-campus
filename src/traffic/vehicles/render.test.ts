import { describe, expect, it } from 'vitest';
import { signDestination } from './render';

describe('bus destination signs', () => {
  it('takes the first street of the last stop, without the street type', () => {
    expect(signDestination('Shattuck Avenue & Dwight Way')).toBe('SHATTUCK');
    expect(signDestination('College Avenue & Parker Street')).toBe('COLLEGE');
    expect(signDestination('Hearst Mining Circle')).toBe('HEARST MINING');
  });
  it('falls back to the city and keeps names short', () => {
    expect(signDestination(undefined)).toBe('BERKELEY');
    expect(signDestination('Strawberry Canyon Recreational Area').length).toBeLessThanOrEqual(14);
  });
});
