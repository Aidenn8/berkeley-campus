import { describe, expect, it } from 'vitest';
import { isDryTexel, isLawnTexel } from './grass';

const hex = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

describe('tuft ground tests', () => {
  it('puts straw tufts on dry grass only, not on dirt paths, paving or lawns', () => {
    expect(isDryTexel(...hex(0xcdb36a))).toBe(true); // dryGrass
    expect(isDryTexel(...hex(0xb99a6c))).toBe(false); // dirt
    expect(isDryTexel(...hex(0xe6dccb))).toBe(false); // footway
    expect(isDryTexel(...hex(0xddd3c1))).toBe(false); // plaza
    expect(isDryTexel(...hex(0x86b552))).toBe(false); // lawn
    expect(isLawnTexel(...hex(0xcdb36a))).toBe(false);
    expect(isLawnTexel(...hex(0x86b552))).toBe(true);
  });
});
