/**
 * Named places: entry detection for captions (polygon or centre + radius, with hysteresis so walking along
 * an edge doesn't flicker), the list of places the player has found (saved), and fast travel to them.
 */
import type { Place, XZ } from '../data/types';
import type { Store } from './save';

/** The same place is not captioned twice within this many milliseconds. */
export const CAPTION_REPEAT_MS = 60_000;
/** You leave a place only once you are this far outside its edge (metres). */
export const EXIT_MARGIN = 6;

export function pointInPolygon(x: number, z: number, poly: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(x: number, z: number, a: XZ, b: XZ): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2)) : 0;
  return Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz));
}

/** Signed distance to the place's edge: negative inside, positive outside (metres). */
export function placeDistance(p: Place, x: number, z: number): number {
  const poly = p.polygon;
  if (poly && poly.length >= 3) {
    let d = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(x, z, poly[j], poly[i]));
    return pointInPolygon(x, z, poly) ? -d : d;
  }
  return Math.hypot(x - p.center[0], z - p.center[1]) - p.radius;
}

/** Area in m², used to prefer the most specific place when areas overlap. */
export function placeArea(p: Place): number {
  const poly = p.polygon;
  if (poly && poly.length >= 3) {
    let a = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    return Math.abs(a) / 2;
  }
  return Math.PI * p.radius * p.radius;
}

export interface TrackerOptions {
  exitMargin?: number;
  repeatMs?: number;
}

export interface TrackerUpdate {
  /** The place to caption now, or null. */
  caption: Place | null;
  /** Every place entered on this update (for "found"). */
  entered: Place[];
}

export class PlaceTracker {
  private readonly inside = new Set<string>();
  private readonly lastCaption = new Map<string, number>();
  private readonly areas: Map<string, number>;
  private readonly margin: number;
  private readonly repeatMs: number;
  private cur: Place | null = null;

  constructor(private readonly places: readonly Place[], opts: TrackerOptions = {}) {
    this.margin = opts.exitMargin ?? EXIT_MARGIN;
    this.repeatMs = opts.repeatMs ?? CAPTION_REPEAT_MS;
    this.areas = new Map(places.map((p) => [p.id, placeArea(p)]));
  }

  /** The innermost place the player is in, or null. */
  get current(): Place | null { return this.cur; }

  /** Records a caption shown some other way (arriving by fast travel), so the repeat rule covers it. */
  markCaptioned(id: string, nowMs: number): void {
    this.lastCaption.set(id, nowMs);
  }

  update(x: number, z: number, nowMs: number): TrackerUpdate {
    const entered: Place[] = [];
    for (const p of this.places) {
      const d = placeDistance(p, x, z);
      const was = this.inside.has(p.id);
      if (!was && d <= 0) { this.inside.add(p.id); entered.push(p); }
      else if (was && d > this.margin) this.inside.delete(p.id);
    }
    const smallest = (list: Iterable<Place>) => {
      let best: Place | null = null;
      for (const p of list) if (!best || this.areas.get(p.id)! < this.areas.get(best.id)!) best = p;
      return best;
    };
    this.cur = smallest(this.places.filter((p) => this.inside.has(p.id)));
    let caption: Place | null = null;
    const pick = smallest(entered);
    if (pick) {
      const last = this.lastCaption.get(pick.id);
      if (last === undefined || nowMs - last >= this.repeatMs) {
        caption = pick;
        this.lastCaption.set(pick.id, nowMs);
      }
    }
    return { caption, entered };
  }
}

export interface FoundPlaces {
  has(id: string): boolean;
  /** Marks a place found; true when it was new. */
  add(id: string): boolean;
  /** Found places in world order. */
  list(): Place[];
  readonly count: number;
  readonly total: number;
  /** Called after a new place is found. Returns an unsubscribe. */
  onChange(fn: (id: string) => void): () => void;
}

export function createFoundPlaces(store: Store<string[]>, places: readonly Place[]): FoundPlaces {
  const known = new Set(places.map((p) => p.id));
  const ids = new Set(store.value.filter((id) => known.has(id)));
  const fns = new Set<(id: string) => void>();
  return {
    has: (id) => ids.has(id),
    add(id) {
      if (ids.has(id) || !known.has(id)) return false;
      ids.add(id);
      // Keep ids saved by other builds of the world (unknown here) so they aren't lost.
      store.set([...new Set([...store.value, id])]);
      for (const fn of [...fns]) fn(id);
      return true;
    },
    list: () => places.filter((p) => ids.has(p.id)),
    get count() { return ids.size; },
    get total() { return places.length; },
    onChange(fn) { fns.add(fn); return () => { fns.delete(fn); }; },
  };
}

export function canFastTravel(found: Pick<FoundPlaces, 'has'>, placeId: string): boolean {
  return found.has(placeId);
}

interface Traveller {
  readonly position: { x: number; z: number };
  yaw: number;
  teleport(x: number, z: number, yaw?: number): void;
}

/** Where fast travel lands: the middle of open spaces; for buildings, just outside on the side you came from. */
export function travelPoint(place: Place, from: { x: number; z: number }): [number, number] {
  const [cx, cz] = place.center;
  if (place.kind === 'open' || place.kind === 'nature' || place.kind === 'street') return [cx, cz];
  let dx = from.x - cx, dz = from.z - cz;
  const len = Math.hypot(dx, dz);
  if (len < 1) { dx = 0; dz = 1; } else { dx /= len; dz /= len; }
  const r = place.radius + 14;
  return [cx + dx * r, cz + dz * r];
}

/**
 * Teleports the player to a found place (the engine resolves the landing to free ground nearby) and turns
 * them to face the place's centre, so the building fills the view rather than a wall. Returns false and
 * does nothing for places not yet found.
 */
export function fastTravel(player: Traveller, place: Place, found: Pick<FoundPlaces, 'has'>): boolean {
  if (!canFastTravel(found, place.id)) return false;
  const [cx, cz] = place.center;
  const [tx, tz] = travelPoint(place, player.position);
  player.teleport(tx, tz, player.yaw);
  const dx = cx - player.position.x, dz = cz - player.position.z;
  // Forward = (-sin yaw, -cos yaw): face the centre.
  if (Math.hypot(dx, dz) > 3) player.teleport(player.position.x, player.position.z, Math.atan2(-dx, -dz));
  return true;
}
