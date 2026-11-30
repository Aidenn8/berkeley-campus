/**
 * Stable instance slots: which items (trees, lamps…) an InstancedMesh draws, kept so that an item stays in
 * its slot while it stays visible. When the camera moves or turns only the slots that changed are rewritten
 * and uploaded (a few merged ranges), instead of rebuilding and re-uploading the whole buffer, and nothing is
 * allocated per update. Pure (no WebGL) so it can be unit-tested.
 *
 * Use: each update, stamp the wanted items (`want[item] = stamp`) and list them, then call sync(stamp, …).
 */

export class SlotList {
  /** Slot → item. */
  readonly items: Uint32Array;
  /** Item → slot, or -1. */
  readonly slotOf: Int32Array;
  /** Items drawn (slots 0 … count-1). */
  count = 0;
  /** Slots rewritten by the last sync (some may be ≥ count; skip those). */
  readonly dirty: Uint32Array;
  dirtyCount = 0;

  constructor(nItems: number, capacity = nItems) {
    this.items = new Uint32Array(Math.max(1, capacity));
    this.slotOf = new Int32Array(Math.max(1, nItems)).fill(-1);
    this.dirty = new Uint32Array(Math.max(1, capacity) * 2);
  }

  /**
   * Keeps exactly the items with want[item] === stamp. `cand` lists them (cand[0 … candCount-1], any order,
   * no repeats). Leaving items swap the last slot into their place; new items go on the end.
   */
  sync(stamp: number, want: Uint32Array, cand: Uint32Array, candCount: number): void {
    this.dirtyCount = 0;
    const items = this.items, slotOf = this.slotOf;
    for (let s = this.count - 1; s >= 0; s--) {
      const it = items[s];
      if (want[it] === stamp) continue;
      const last = --this.count;
      slotOf[it] = -1;
      if (s !== last) {
        const moved = items[last];
        items[s] = moved;
        slotOf[moved] = s;
        this.mark(s);
      }
    }
    for (let k = 0; k < candCount; k++) {
      const it = cand[k];
      if (slotOf[it] >= 0) continue;
      if (this.count >= items.length) break;
      const s = this.count++;
      items[s] = it;
      slotOf[it] = s;
      this.mark(s);
    }
  }

  /** Empties the list (every slot dirty, nothing drawn). */
  clear(): void {
    for (let s = 0; s < this.count; s++) this.slotOf[this.items[s]] = -1;
    this.count = 0;
    this.dirtyCount = 0;
  }

  private mark(s: number) {
    if (this.dirtyCount < this.dirty.length) this.dirty[this.dirtyCount++] = s;
  }
}

/**
 * Merges dirty slots (< count) into at most maxRanges [start, length] pairs written to out (flat). Slots
 * closer than `gap` share a range. Returns the number of ranges. Sorts `slots` in place.
 */
export function mergeRanges(slots: Uint32Array, n: number, count: number, out: number[], gap = 16, maxRanges = 12): number {
  out.length = 0;
  if (n <= 0) return 0;
  const view = slots.subarray(0, n);
  view.sort();
  let start = -1, end = -1, ranges = 0;
  for (let i = 0; i < n; i++) {
    const s = view[i];
    if (s >= count) break;
    if (start < 0) { start = s; end = s; continue; }
    if (s - end <= gap) { end = s; continue; }
    out.push(start, end - start + 1);
    ranges++;
    start = s; end = s;
  }
  if (start >= 0) { out.push(start, end - start + 1); ranges++; }
  if (ranges > maxRanges) {
    // Too many little uploads: one range over all of them.
    const a = out[0], b = out[out.length - 2] + out[out.length - 1];
    out.length = 0;
    out.push(a, b - a);
    ranges = 1;
  }
  return ranges;
}

/** Minimal shape of a three.js BufferAttribute this needs (kept structural so tests need no WebGL). */
export interface UploadTarget {
  array: ArrayLike<number> & { [i: number]: number };
  needsUpdate: boolean;
  /** Ranges queued since the last upload (three.js empties it when it uploads). */
  updateRanges: { start: number; count: number }[];
  clearUpdateRanges(): void;
  addUpdateRange(start: number, count: number): void;
}

/** Queued ranges beyond this (e.g. a mesh hidden for a while, so never uploaded) collapse into one. */
const MAX_QUEUED = 48;
const rangeScratch: number[] = [];

/**
 * Writes the dirty slots of `list` from per-item source data (stride floats per item) into the attribute
 * and queues just those ranges for upload (added to any still waiting from an earlier update this frame).
 */
export function uploadSlots(list: SlotList, src: Float32Array, stride: number, attr: UploadTarget): void {
  if (list.dirtyCount === 0) return;
  const dst = attr.array;
  const n = mergeRanges(list.dirty, list.dirtyCount, list.count, rangeScratch);
  if (n === 0) return;
  const collapse = attr.updateRanges.length + n > MAX_QUEUED;
  for (let r = 0; r < n; r++) {
    const start = rangeScratch[r * 2], len = rangeScratch[r * 2 + 1];
    for (let s = start; s < start + len; s++) {
      const so = list.items[s] * stride, d = s * stride;
      for (let j = 0; j < stride; j++) dst[d + j] = src[so + j];
    }
    if (!collapse) attr.addUpdateRange(start * stride, len * stride);
  }
  if (collapse) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, list.count * stride);
  }
  attr.needsUpdate = true;
}
