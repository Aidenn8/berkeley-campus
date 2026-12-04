import { describe, expect, it } from 'vitest';
import type { Details, XZ } from '../data/types';
import { aisleKerb, bayLines, isleKerb, islandKerb, medianLookup, outerStreets, planChains } from './streetsSides';
import { generateSuburbs, overEdge, pathIndex } from './suburbs';
import { dividedTraffic } from '../traffic/vehicles/testNets';
import { pointInPoly, startKerb } from './streetsPlan';

const ring: XZ[] = [[0, 0], [10, 0], [10, 40], [0, 40]];
const flat = () => 0;

describe('planted medians', () => {
  it('finds the median with something on it, not the plain concrete ones', () => {
    const at = medianLookup([{ ring, kind: 'lawn' }, { ring: [[20, 0], [24, 0], [24, 40], [20, 40]] }]);
    expect(at(5, 20)?.kind).toBe('lawn');
    expect(at(22, 20)).toBeNull();
    expect(at(15, 20)).toBeNull();
  });

  it('runs posts and chains round the edge, inside it, whichever way the outline goes', () => {
    for (const r of [ring, [...ring].reverse()]) {
      const c = planChains([{ ring: r, kind: 'lawn', chain: true }], flat, () => false);
      expect(c.posts.length).toBeGreaterThan(30);
      expect(c.links.length).toBe(c.posts.length); // closed
      for (const p of c.posts) expect(pointInPoly(p.x, p.z, ring)).toBe(true);
    }
    expect(planChains([{ ring, kind: 'lawn' }], flat, () => false).posts).toHaveLength(0);
  });

  it('runs one closed kerb round an island, with the island on its right', () => {
    for (const r of [ring, [...ring].reverse()]) {
      const k = isleKerb(r);
      expect(k[0]).toEqual(k[k.length - 1]);
      expect(Math.abs(k[0][0] - 5)).toBe(5); // starts in the middle of a long side
      expect(k[0][1]).toBe(20);
      for (let i = 1; i < k.length; i++) {
        const [dx, dz] = [k[i][0] - k[i - 1][0], k[i][1] - k[i - 1][1]], l = Math.hypot(dx, dz);
        expect(pointInPoly((k[i][0] + k[i - 1][0]) / 2 - dz / l, (k[i][1] + k[i - 1][1]) / 2 + dx / l, ring)).toBe(true);
      }
    }
  });

  it('leaves a gap where people cross', () => {
    const c = planChains([{ ring, kind: 'lawn', chain: true }], flat, (_, z) => Math.abs(z - 20) < 2);
    expect(c.posts.some((p) => Math.abs(p.z - 20) < 2)).toBe(false);
    expect(c.links.some((l) => Math.min(l.z0, l.z1) < 18 && Math.max(l.z0, l.z1) > 22)).toBe(false);
  });
});

describe('side aisles', () => {
  const yaw = Math.PI / 4;
  const aisle: NonNullable<Details['aisles']>[number] = {
    way: [[0, 0], [0, -30]], line: [[0, -4], [0, -26]], side: 1, gap: 4.6, kerb: [[7, -4], [7, -26]],
    bays: [[4.4, -6, yaw], [4.4, -9.6, yaw], [4.4, -13.2, yaw]],
  };
  it('paints a line on either side of every bay, along the cars', () => {
    const lines = bayLines(aisle);
    expect(lines).toHaveLength(4);
    for (const [[x0, z0], [x1, z1]] of lines) {
      expect(Math.hypot(x1 - x0, z1 - z0)).toBeCloseTo(5.2);
      expect((x1 - x0) / (z1 - z0)).toBeCloseTo(Math.tan(yaw));
    }
    expect((lines[0][0][1] + lines[1][0][1]) / 2).toBeCloseTo(lines[0][0][1] - 1.8);
  });
  it('puts a kerb round the strip with the trees, on its right', () => {
    for (const side of [1, -1]) {
      const k = islandKerb({ ...aisle, side }, 1.75);
      expect(k).toHaveLength(4);
      const [, [x0, z0], [x1, z1]] = k;
      expect(x0).toBeCloseTo(-side * 1.75); // away from the bays
      expect(x1).toBeCloseTo(x0);
      const mid = [x0 - (z1 - z0) / Math.abs(z1 - z0), (z0 + z1) / 2]; // a metre to the right of travel
      expect(Math.abs(mid[0])).toBeCloseTo(2.75);
      for (const q of [k[0], k[3]]) expect(q[0]).toBeCloseTo(-side * 4.4); // and over to the street
    }
  });
  it('starts the kerb on the street side where the strip starts, not at the next point of the kerb line', () => {
    const run = () => ({ pts: [[0, 0], [4, 0], [8, 0], [12, 0]], cum: [0, 4, 8, 12], kerb: Uint8Array.from([0, 0, 1, 1]), walk: new Float32Array([0, 0, 0.7, 0.7]) }) as never as Parameters<typeof startKerb>[0];
    const a = run();
    startKerb(a, 5.5, 1);
    expect(a.pts).toEqual([[0, 0], [4, 0], [5.5, 0], [8, 0], [12, 0]]);
    expect([...a.kerb]).toEqual([0, 0, 1, 1, 1]);
    expect(a.walk[2]).toBeCloseTo(0.7); // as wide as further on
    const b = run();
    startKerb(b, 9, -1); // back to the point before
    expect([...b.kerb]).toEqual([0, 0, 1, 1, 1]);
  });
  it('turns the kerb so that the sidewalk is on its right', () => {
    for (const side of [1, -1]) {
      const [[, z0], [, z1]] = aisleKerb({ ...aisle, side });
      expect(Math.sign(z0 - z1)).toBe(side); // northward: the right is east
    }
  });
});

describe('main streets past the edge of the map', () => {
  const t = dividedTraffic();
  t.edges.forEach((e) => { if (e.kind === 'major') e.name = e.name ?? 'Long Avenue'; });
  const out = outerStreets(t, 500);

  it('go straight on where a main street leaves the map, both carriageways as one', () => {
    expect(out.length).toBeGreaterThan(0);
    for (const o of out) {
      expect(Math.hypot(o.dx, o.dz)).toBeCloseTo(1);
      const ends = t.nodes.filter((_, i) => t.edges.filter((e) => e.a === i || e.b === i).length === 1);
      expect(ends.some((n) => Math.hypot(n.x - o.a[0], n.z - o.a[1]) < 30)).toBe(true);
      // Away from the middle of the map.
      const cx = t.nodes.reduce((a, n) => a + n.x, 0) / t.nodes.length, cz = t.nodes.reduce((a, n) => a + n.z, 0) / t.nodes.length;
      expect((o.a[0] - cx) * o.dx + (o.a[1] - cz) * o.dz).toBeGreaterThan(0);
    }
  });

  it('keep the houses and trees of the suburbs off their way', () => {
    const map = { minX: -300, maxX: 300, minZ: -300, maxZ: 300 };
    const avenue = pathIndex([{ width: 30, points: [[300, 10], [1400, 10]] }]);
    const { houses, trees } = generateSuburbs(() => 40, map, 1000, map, () => false, avenue);
    const free = generateSuburbs(() => 40, map, 1000, map);
    expect(free.houses.filter((h) => h.x > 320 && Math.abs(h.z - 10) < h.d / 2 + 15).length).toBeGreaterThan(5);
    expect(houses.filter((h) => h.x > 320 && Math.abs(h.z - 10) < h.d / 2 + 15)).toEqual([]);
    expect(trees.filter((h) => h.x > 320 && Math.abs(h.z - 10) < 15)).toEqual([]);
  });

  it('real buildings over the edge of the map have no made-up house in them', () => {
    const map = { minX: -300, maxX: 300, minZ: -300, maxZ: 300 };
    const hall: [number, number][] = [[280, -60], [380, -60], [380, 60], [280, 60]], shed: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const taken = overEdge([hall, shed], map);
    expect(taken(330, 0, 1)).toBe(true);
    expect(taken(385, 0, 6)).toBe(true);
    expect(taken(400, 0, 6)).toBe(false);
    expect(taken(5, 5, 1)).toBe(false); // inside the map: there are no suburbs
    const inHall = (h: { x: number; z: number; w: number; d: number }) => h.x + h.w / 2 > 280 && h.x - h.w / 2 < 380 && Math.abs(h.z) < 60 + h.d / 2;
    expect(generateSuburbs(() => 40, map, 1000, map).houses.filter(inHall).length).toBeGreaterThan(3);
    expect(generateSuburbs(() => 40, map, 1000, map, () => false, taken).houses.filter(inHall)).toEqual([]);
  });
});
