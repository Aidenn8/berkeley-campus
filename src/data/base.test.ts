import { describe, expect, it } from 'vitest';
import { dataBase } from './base';

describe('dataBase', () => {
  const page = 'http://127.0.0.1:5300/dev/x.html';
  it('uses the fallback, or ?data= in dev builds only', () => {
    expect(dataBase('/data/', page, true)).toBe('http://127.0.0.1:5300/data/');
    expect(dataBase('/data/', `${page}?data=/.bake/a`, true)).toBe('http://127.0.0.1:5300/.bake/a/');
    expect(dataBase('/data/', `${page}?data=/.bake/a`, false)).toBe('http://127.0.0.1:5300/data/');
  });
  it('never loads packs from another site', () => {
    expect(dataBase('/data/', `${page}?data=https://elsewhere.example/x/`, true)).toBe('http://127.0.0.1:5300/data/');
  });
});
