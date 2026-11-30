import { describe, expect, it, vi } from 'vitest';
import type { Place, XZ } from '../data/types';
import { createStore } from './save';
import {
  CAPTION_REPEAT_MS, PlaceTracker, createFoundPlaces, fastTravel, placeDistance, pointInPolygon, travelPoint,
} from './places';
import { foundStore } from './save';

function place(id: string, center: XZ, radius: number, polygon?: XZ[]): Place {
  return { id, name: id, caption: `${id} fact`, kind: 'building', center, radius, polygon, berkeleyTime: false, source: 'test' };
}

const square: XZ[] = [[-10, 10], [10, 10], [10, -10], [-10, -10]];

describe('geometry', () => {
  it('point in polygon', () => {
    expect(pointInPolygon(0, 0, square)).toBe(true);
    expect(pointInPolygon(11, 0, square)).toBe(false);
    expect(pointInPolygon(-9.9, 9.9, square)).toBe(true);
  });

  it('placeDistance is negative inside and the edge distance outside', () => {
    const poly = place('p', [0, 0], 5, square);
    expect(placeDistance(poly, 0, 0)).toBeLessThan(0);
    expect(placeDistance(poly, 15, 0)).toBeCloseTo(5);
    const circle = place('c', [100, 0], 20);
    expect(placeDistance(circle, 100, 0)).toBeCloseTo(-20);
    expect(placeDistance(circle, 130, 0)).toBeCloseTo(10);
  });
});

describe('PlaceTracker', () => {
  it('emits one caption per entry, and none while walking around inside', () => {
    const t = new PlaceTracker([place('quad', [0, 0], 30)]);
    expect(t.update(-60, 0, 0).caption).toBeNull();
    const first = t.update(-29, 0, 1000);
    expect(first.caption?.id).toBe('quad');
    expect(first.entered.map((p) => p.id)).toEqual(['quad']);
    for (let i = 0; i < 50; i++) expect(t.update(-29 + i, 0, 1100 + i * 100).caption).toBeNull();
    expect(t.current?.id).toBe('quad');
  });

  it('has hysteresis: jitter across the edge does not re-enter', () => {
    const t = new PlaceTracker([place('quad', [0, 0], 30)], { repeatMs: 0 });
    let captions = 0;
    for (let i = 0; i < 40; i++) {
      const x = 29.5 + (i % 2 ? 1 : -1) * 1.5; // in and out by 1.5 m
      if (t.update(x, 0, i * 100).caption) captions++;
    }
    expect(captions).toBe(1);
  });

  it('does not repeat the same place within 60 s, but does after', () => {
    const t = new PlaceTracker([place('quad', [0, 0], 30)]);
    expect(t.update(0, 0, 0).caption?.id).toBe('quad');
    expect(t.update(200, 0, 10_000).caption).toBeNull(); // leave
    const back = t.update(0, 0, 20_000); // re-enter after 20 s
    expect(back.caption).toBeNull();
    expect(back.entered.map((p) => p.id)).toEqual(['quad']);
    t.update(200, 0, 30_000);
    expect(t.update(0, 0, CAPTION_REPEAT_MS + 1).caption?.id).toBe('quad');
  });

  it('captions the innermost place when areas overlap', () => {
    const glade = place('glade', [0, 0], 0, [[-100, 100], [100, 100], [100, -100], [-100, -100]]);
    const hall = place('hall', [50, 0], 12);
    const t = new PlaceTracker([glade, hall]);
    expect(t.update(0, 0, 0).caption?.id).toBe('glade');
    expect(t.update(50, 0, 1000).caption?.id).toBe('hall');
    expect(t.current?.id).toBe('hall');
    // Leaving the hall but still on the glade: no new caption, current falls back to the glade.
    expect(t.update(0, 0, 2000).caption).toBeNull();
    expect(t.current?.id).toBe('glade');
  });

  it('entering two places at once captions the smaller and reports both as entered', () => {
    const t = new PlaceTracker([place('big', [0, 0], 80), place('small', [0, 0], 10)]);
    const r = t.update(0, 0, 0);
    expect(r.caption?.id).toBe('small');
    expect(r.entered.map((p) => p.id).sort()).toEqual(['big', 'small']);
  });
});

function memory(fail = false): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear() { map.clear(); },
    key: () => null,
    getItem(k) { if (fail) throw new Error('blocked'); return map.get(k) ?? null; },
    setItem(k, v) { if (fail) throw new Error('blocked'); map.set(k, v); },
    removeItem(k) { map.delete(k); },
  };
}

describe('found places', () => {
  const places = [place('a', [0, 0], 10), place('b', [100, 0], 10), place('c', [200, 0], 10)];

  it('persists across sessions', () => {
    const s = memory();
    const f = createFoundPlaces(foundStore(s), places);
    expect(f.count).toBe(0);
    expect(f.add('a')).toBe(true);
    expect(f.add('a')).toBe(false);
    f.add('c');
    const again = createFoundPlaces(foundStore(s), places);
    expect(again.has('a')).toBe(true);
    expect(again.has('b')).toBe(false);
    expect(again.count).toBe(2);
    expect(again.total).toBe(3);
  });

  it('works in memory when storage throws', () => {
    const f = createFoundPlaces(foundStore(memory(true)), places);
    expect(() => f.add('b')).not.toThrow();
    expect(f.has('b')).toBe(true);
  });

  it('ignores saved ids that are not places in this world', () => {
    const store = createStore({ key: 'x', version: 1, defaults: () => [] as string[], sanitize: (r) => (Array.isArray(r) ? r.map(String) : []) }, memory());
    store.set(['a', 'gone']);
    const f = createFoundPlaces(store, places);
    expect(f.count).toBe(1);
    expect(f.list().map((p) => p.id)).toEqual(['a']);
  });

  it('fast travel only goes to found places', () => {
    const f = createFoundPlaces(foundStore(memory()), places);
    f.add('a');
    const player = { position: { x: 0, y: 0, z: 0 }, yaw: 0, teleport: vi.fn() };
    expect(fastTravel(player, places[1], f)).toBe(false);
    expect(player.teleport).not.toHaveBeenCalled();
    expect(fastTravel(player, places[0], f)).toBe(true);
    expect(player.teleport).toHaveBeenCalled();
    const [x, z] = player.teleport.mock.calls[0];
    expect(Math.hypot(x - 0, z - 0)).toBeLessThan(30);
  });

  it('lands outside a building on the side you came from, and in the middle of open spaces', () => {
    const hall = place('hall', [100, 0], 20);
    const [x, z] = travelPoint(hall, { x: 0, z: 0 });
    expect(Math.hypot(x - 100, z)).toBeGreaterThan(20);
    expect(x).toBeLessThan(100); // the west side, toward the player
    const glade: Place = { ...place('glade', [5, 5], 40), kind: 'open' };
    expect(travelPoint(glade, { x: 300, z: 300 })).toEqual([5, 5]);
  });

  it('a caption shown on arrival counts for the repeat rule', () => {
    const t = new PlaceTracker([place('quad', [0, 0], 30)]);
    t.markCaptioned('quad', 0);
    expect(t.update(0, 0, 1000).caption).toBeNull();
    t.update(200, 0, 2000);
    expect(t.update(0, 0, CAPTION_REPEAT_MS + 5).caption?.id).toBe('quad');
  });
});
