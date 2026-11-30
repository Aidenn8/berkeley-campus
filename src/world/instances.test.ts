import { describe, expect, it } from 'vitest';
import { mergeRanges, SlotList, uploadSlots, type UploadTarget } from './instances';
import { distToRect, frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';

function want(list: SlotList, stamp: number, ids: number[], marks: Uint32Array) {
  const cand = Uint32Array.from(ids);
  for (const i of ids) marks[i] = stamp;
  list.sync(stamp, marks, cand, cand.length);
}

function fakeAttr(n: number): UploadTarget & { uploads: [number, number][] } {
  const a = {
    array: new Float32Array(n),
    needsUpdate: false,
    updateRanges: [] as { start: number; count: number }[],
    uploads: [] as [number, number][],
    clearUpdateRanges() { a.updateRanges.length = 0; },
    addUpdateRange(start: number, count: number) { a.updateRanges.push({ start, count }); a.uploads.push([start, count]); },
  };
  return a;
}

describe('stable instance slots', () => {
  it('keeps items in their slots while they stay; leavers are swapped out, newcomers appended', () => {
    const list = new SlotList(10);
    const marks = new Uint32Array(10);
    want(list, 1, [2, 4, 6, 8], marks);
    expect([...list.items.slice(0, list.count)]).toEqual([2, 4, 6, 8]);
    // 4 leaves, 9 arrives: 8 moves into 4's slot, 9 goes on the end; 2 and 6 never move.
    want(list, 2, [2, 6, 8, 9], marks);
    expect([...list.items.slice(0, list.count)]).toEqual([2, 8, 6, 9]);
    expect(list.slotOf[4]).toBe(-1);
    expect(list.slotOf[8]).toBe(1);
    const dirty = [...list.dirty.slice(0, list.dirtyCount)].sort();
    expect(dirty).toEqual([1, 3]);
    // Same set again: nothing to rewrite.
    want(list, 3, [9, 8, 6, 2], marks);
    expect(list.dirtyCount).toBe(0);
    want(list, 4, [], marks);
    expect(list.count).toBe(0);
  });

  it('writes and uploads only the changed slots, as merged ranges', () => {
    const n = 200;
    const list = new SlotList(n);
    const marks = new Uint32Array(n);
    const src = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { src[i * 2] = i; src[i * 2 + 1] = -i; }
    const attr = fakeAttr(n * 2);
    want(list, 1, [...Array(100).keys()], marks);
    uploadSlots(list, src, 2, attr);
    expect(attr.uploads).toEqual([[0, 200]]);
    attr.clearUpdateRanges(); attr.uploads.length = 0;
    // Replace item 50 by item 150: the last item moves into slot 50 and 150 goes on the end: two slots.
    const ids = [...Array(100).keys()].filter((i) => i !== 50);
    ids.push(150);
    want(list, 2, ids, marks);
    uploadSlots(list, src, 2, attr);
    expect(attr.uploads.length).toBeLessThanOrEqual(2);
    expect(attr.uploads.reduce((t, u) => t + u[1], 0)).toBe(4);
    for (let s = 0; s < list.count; s++) expect(attr.array[s * 2]).toBe(list.items[s]);
    expect(attr.needsUpdate).toBe(true);
  });

  it('collapses a long queue of ranges (mesh not drawn for a while) into one', () => {
    const n = 4000;
    const list = new SlotList(n);
    const marks = new Uint32Array(n);
    const src = new Float32Array(n);
    const attr = fakeAttr(n);
    let stamp = 1;
    want(list, stamp++, [...Array(2000).keys()], marks);
    for (let k = 0; k < 80; k++) {
      // Every other item swaps out: scattered changes.
      const ids = [...Array(2000).keys()].map((i) => (i % 97 === k % 97 ? 2000 + i : i));
      want(list, stamp++, ids, marks);
      uploadSlots(list, src, 1, attr);
    }
    expect(attr.updateRanges.length).toBeLessThanOrEqual(48);
  });

  it('merges nearby slots and caps the number of ranges', () => {
    const out: number[] = [];
    expect(mergeRanges(Uint32Array.from([9, 3, 4, 40, 41]), 5, 100, out, 5)).toBe(2);
    expect(out).toEqual([3, 7, 40, 2]);
    // Slots past the count are ignored.
    expect(mergeRanges(Uint32Array.from([5, 90]), 2, 50, out)).toBe(1);
    expect(out).toEqual([5, 1]);
    const many = Uint32Array.from([...Array(30).keys()].map((i) => i * 100));
    expect(mergeRanges(many, many.length, 10000, out, 4, 12)).toBe(1);
    expect(out).toEqual([0, 2901]);
  });
});

describe('view cone', () => {
  it('holds the frustum corners and drops what is behind', () => {
    const half = frustumHalfAngle(62, 16 / 9);
    expect(half).toBeGreaterThan((31 * Math.PI) / 180);
    const c = setCone(makeCone(), 0, 0, 0, 0, 0, -1, half);
    expect(sphereInCone(c, 0, 0, -100, 0)).toBe(true);
    expect(sphereInCone(c, 0, 0, 100, 1)).toBe(false);
    // A point just inside the top-right frustum corner.
    const t = Math.tan((31 * Math.PI) / 180) * 0.99;
    expect(sphereInCone(c, t * (16 / 9) * 100, t * 100, -100, 0)).toBe(true);
    // A sphere behind the camera but big enough to wrap it.
    expect(sphereInCone(c, 0, 0, 5, 10)).toBe(true);
    // Radius widens the test: just outside, with a radius reaching in.
    expect(sphereInCone(c, 0, 0, 1, 0)).toBe(false);
    const wide = setCone(makeCone(), 0, 0, 0, 0, 0, -1, Math.PI * 0.99);
    expect(sphereInCone(wide, 0, 0, 100, 0)).toBe(false);
    expect(sphereInCone(wide, 0, 3, 100, 20)).toBe(true);
  });

  it('measures distance to a rectangle', () => {
    expect(distToRect(5, 5, 0, 0, 10, 10)).toBe(0);
    expect(distToRect(13, 14, 0, 0, 10, 10)).toBe(5);
  });
});
