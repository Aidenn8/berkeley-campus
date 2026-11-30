/**
 * Uniform 2D spatial hash over (x, z). Items are stored in every cell their AABB touches; queries dedupe with
 * a stamp counter so a query allocates nothing once the output array has grown.
 */
export interface HashItem {
  /** Internal: last query stamp that returned this item. */
  stamp: number;
  /** Internal: cell keys this item was inserted into. */
  cells: number[];
}

const OFF = 32768;

export class SpatialHash<T extends HashItem> {
  private readonly map = new Map<number, T[]>();
  private stamp = 0;

  constructor(readonly cell = 16) {}

  private key(ix: number, iz: number): number {
    return (ix + OFF) * 65536 + (iz + OFF);
  }

  insert(item: T, minX: number, minZ: number, maxX: number, maxZ: number): void {
    const c = this.cell;
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c);
    const z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c);
    item.cells.length = 0;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = this.key(ix, iz);
        let list = this.map.get(k);
        if (!list) {
          list = [];
          this.map.set(k, list);
        }
        list.push(item);
        item.cells.push(k);
      }
    }
  }

  remove(item: T): void {
    for (const k of item.cells) {
      const list = this.map.get(k);
      if (!list) continue;
      const i = list.indexOf(item);
      if (i >= 0) {
        list[i] = list[list.length - 1];
        list.pop();
      }
      if (list.length === 0) this.map.delete(k);
    }
    item.cells.length = 0;
  }

  /** Fills `out` with the items whose cells overlap the box; returns the count. */
  query(minX: number, minZ: number, maxX: number, maxZ: number, out: T[]): number {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c);
    const z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c);
    // Very large boxes (long rays): bail to a full scan of the occupied cells instead of walking empty ones.
    const stamp = ++this.stamp;
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > this.map.size * 2) {
      for (const list of this.map.values()) {
        for (const it of list) {
          if (it.stamp !== stamp) {
            it.stamp = stamp;
            out.push(it);
          }
        }
      }
      return out.length;
    }
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.map.get(this.key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          if (it.stamp !== stamp) {
            it.stamp = stamp;
            out.push(it);
          }
        }
      }
    }
    return out.length;
  }

  clear(): void {
    this.map.clear();
  }
}
