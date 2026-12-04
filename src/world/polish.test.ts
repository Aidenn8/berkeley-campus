import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { XZ } from '../data/types';
import { SPECIES } from '../data/types';
import type { Engine } from '../engine/types';
import { creekLevels, ribbonGeometry } from './water';
import { distToPolygonEdge, groveTrees, pointInPolygon, polygonMask } from './grove';
import { tuftCandidates } from './grass';
import { splatLamps } from './lampLight';
import { createSharedUniforms } from './uniforms';
import { ATLAS_COLS, ATLAS_H, ATLAS_W, cellBox, cellRect, farGeometry, farLook, instanceTint, LEAF_CELL, leafAtlas, MODEL, MODEL_IDS, modelOf, treeModels } from './treeShapes';
import { treeColliders } from './colliders';

/** A creek profile: stations every 1.5 m, falling 2 cm per metre, with a road fill across it. */
function profile(n: number, fill?: { from: number; to: number; height: number }) {
  const dist: number[] = [], ground: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = i * 1.5;
    dist.push(d);
    let g = 80 - 0.02 * d;
    if (fill && i >= fill.from && i <= fill.to) g += fill.height;
    ground.push(g);
  }
  return { dist, ground };
}

describe('creek water levels', () => {
  it('never climb over a road fill: the level is a running minimum downstream and the fill is covered', () => {
    const { dist, ground } = profile(60, { from: 25, to: 32, height: 2.2 });
    const { level, covered } = creekLevels(ground, dist);
    let min = Infinity;
    for (let i = 0; i < ground.length; i++) {
      min = Math.min(min, ground[i]);
      // Never above the lowest bed upstream, give or take the slow creep across the fill (and the filter window
      // either side of it): a fraction of the 2.2 m the old ribbon climbed.
      expect(level[i] - min).toBeLessThanOrEqual(0.03 * 1.5 * (8 + 6) + 1e-9);
    }
    for (let i = 25; i <= 32; i++) expect(covered[i]).toBe(1);
    expect(covered[10]).toBe(0);
    expect(covered[50]).toBe(0);
    // Away from the fill the water sits on the bed.
    expect(level[10]).toBeCloseTo(ground[10], 6);
    expect(level[50]).toBeCloseTo(ground[50], 6);
  });

  it('detects the flow direction from the ends (a line drawn upstream works the same)', () => {
    const { dist, ground } = profile(60, { from: 25, to: 32, height: 2.2 });
    const fwd = creekLevels(ground, dist);
    const rg = [...ground].reverse();
    const rd = dist.map((d) => dist[dist.length - 1] - d).reverse();
    const back = creekLevels(rg, rd);
    for (let i = 0; i < ground.length; i++) {
      expect(back.level[ground.length - 1 - i]).toBeCloseTo(fwd.level[i], 6);
      expect(back.covered[ground.length - 1 - i]).toBe(fwd.covered[i]);
    }
  });

  it('ignores a one-sample lidar dip instead of holding the water low after it', () => {
    const { dist, ground } = profile(40);
    ground[10] -= 1.5;
    const { level, covered } = creekLevels(ground, dist);
    for (let i = 12; i < 40; i++) {
      expect(covered[i]).toBe(0);
      expect(Math.abs(level[i] - ground[i])).toBeLessThan(0.1);
    }
  });

  it('builds a creek ribbon with no triangles over the fill and no vertex above the upstream bed', () => {
    // A straight creek running east, with a 2 m fill between x = 30 and x = 40.
    const pts: [number, number][] = [[0, 0], [90, 0]];
    const h = (x: number) => 80 - 0.02 * x + (x >= 30 && x <= 40 ? 2 : 0);
    const flat = ribbonGeometry(pts, 2.5, (x) => h(x), 0.15)!;
    const clamped = ribbonGeometry(pts, 2.5, (x) => h(x), 0.15, {})!;
    expect(clamped.index!.count).toBeLessThan(flat.index!.count);
    const P = clamped.getAttribute('position');
    const idx = clamped.index!.array;
    for (let t = 0; t < idx.length; t++) {
      const x = P.getX(idx[t]), y = P.getY(idx[t]);
      expect(x <= 28.6 || x >= 40.4).toBe(true);
      expect(y).toBeLessThanOrEqual(80 - 0.02 * Math.min(x, 29) + 0.15 + 0.3);
    }
    // The unclamped ribbon still climbs (the old behaviour, kept for non-creek uses).
    let maxFlat = -Infinity;
    for (let i = 0; i < flat.getAttribute('position').count; i++) maxFlat = Math.max(maxFlat, flat.getAttribute('position').getY(i));
    expect(maxFlat).toBeGreaterThan(81);
  });
});

describe('Eucalyptus Grove fill', () => {
  // ~4,800 m² irregular polygon, like the OSM grove.
  const poly: XZ[] = [[-588, 78], [-583, 95], [-574, 110], [-549, 116], [-525, 110], [-500, 104], [-511, 85], [-516, 32], [-538, 27], [-556, 37], [-586, 51], [-592, 62]];
  const area = (() => { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; return Math.abs(a) / 2; })();
  const ground = () => 70;

  it('fills the polygon on 6–8 m spacing with tall blue gums, inside and apart', () => {
    const t = groveTrees(poly, ground, () => false, []);
    // About one trunk per 7 m x 7 m cell.
    expect(t.length).toBeGreaterThan(area / 64 * 0.75);
    expect(t.length).toBeLessThan(area / 36);
    for (const a of t) {
      expect(pointInPolygon(a.x, a.z, poly)).toBe(true);
      expect(distToPolygonEdge(a.x, a.z, poly)).toBeGreaterThanOrEqual(1.2);
      expect(a.h).toBeGreaterThanOrEqual(45);
      expect(a.h).toBeLessThanOrEqual(62);
      expect(a.species).toBe(SPECIES.eucalyptus);
      for (const b of t) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(4.6);
    }
    // Deterministic.
    expect(groveTrees(poly, ground, () => false, [])).toEqual(t);
  });

  it('keeps off blocked ground (paths, the creek) and away from trees already in the data', () => {
    const path = (x: number, _z: number) => Math.abs(x + 550) < 3;
    const existing = [{ x: -530, z: 60 }];
    const t = groveTrees(poly, ground, path, existing);
    for (const a of t) {
      expect(Math.abs(a.x + 550)).toBeGreaterThanOrEqual(3);
      expect(Math.hypot(a.x + 530, a.z - 60)).toBeGreaterThanOrEqual(4.6);
    }
  });

  it('gives every new trunk a collider', () => {
    const t = groveTrees(poly, ground, () => false, []);
    const c = treeColliders(t);
    expect(c.length).toBe(t.length);
    for (const k of c) {
      expect(k.kind).toBe('cylinder');
      if (k.kind === 'cylinder') { expect(k.radius).toBeGreaterThan(0.3); expect(k.yMax).toBeGreaterThan(90); }
    }
  });

  it('masks the litter floor: solid inside, clear outside', () => {
    const m = polygonMask(poly, 0.5, 3);
    const at = (x: number, z: number) => {
      const i = Math.floor((x - m.rect[0]) / 0.5), j = Math.floor((z - m.rect[1]) / 0.5);
      return m.data[j * m.w + i];
    };
    expect(at(-550, 70)).toBe(255);
    expect(at(m.rect[0] + 0.5, m.rect[1] + 0.5)).toBe(0);
  });
});

describe('grass tufts', () => {
  it('are world-anchored: the same cell gives the same tuft from any camera position', () => {
    const a = tuftCandidates(10, 10, 6), b = tuftCandidates(12.3, 9.1, 6);
    const key = (t: { x: number; z: number }) => `${t.x.toFixed(4)},${t.z.toFixed(4)}`;
    const sa = new Set(a.map(key));
    const shared = b.filter((t) => sa.has(key(t)));
    expect(shared.length).toBeGreaterThan(a.length * 0.4);
    for (const t of a) expect(Math.hypot(t.x - 10, t.z - 10)).toBeLessThanOrEqual(6);
  });
});

describe('lamp map heights and shared uniforms', () => {
  it('records the ground height of the lamps lighting each texel', () => {
    const w = 40, h = 40;
    const buf = new Float32Array(w * h), yw = new Float32Array(w * h);
    splatLamps(buf, w, h, { minX: 0, minZ: 0, maxX: 40, maxZ: 40 }, [{ x: 10, z: 10, radius: 6 }, { x: 30, z: 30, radius: 6 }], { yw, ys: [85, 120] });
    const y = (i: number, j: number) => yw[j * w + i] / buf[j * w + i];
    expect(y(10, 10)).toBeCloseTo(85, 3);
    expect(y(30, 30)).toBeCloseTo(120, 3);
  });

  it('are one object per engine, so landmark materials see the world lamp map', () => {
    const env = {
      uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
      uAmbient: { value: new THREE.Color() }, uFogColor: { value: new THREE.Color() }, uFogNear: { value: 30 },
      uFogFar: { value: 10000 }, uNight: { value: 0 }, uWind: { value: new THREE.Vector2() },
    };
    const engine = { env: { uniforms: env } } as unknown as Engine;
    const other = { env: { uniforms: env } } as unknown as Engine;
    expect(createSharedUniforms(engine)).toBe(createSharedUniforms(engine));
    expect(createSharedUniforms(engine)).not.toBe(createSharedUniforms(other));
  });
});

describe('tree models', () => {
  it('the close level is richer than the near one and stays modest, and every crown fills its measured box', () => {
    for (const id of MODEL_IDS) {
      const m = treeModels(id);
      const tris = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;
      expect(tris(m.close)).toBeGreaterThan(tris(m.near));
      expect(tris(m.close)).toBeLessThan(6000);
      for (const g of [m.close, m.near]) {
        const P = g.getAttribute('position'), L = g.getAttribute('aLeaf');
        let wide = 0, high = 0;
        for (let i = 0; i < P.count; i++) {
          for (const v of [P.getX(i), P.getY(i), P.getZ(i)]) expect(Number.isFinite(v)).toBe(true);
          if (L.getX(i) > 0) { wide = Math.max(wide, Math.hypot(P.getX(i), P.getZ(i))); high = Math.max(high, P.getY(i)); }
        }
        // crown radius and height come from the lidar: the model has to reach them, and not much more
        expect(wide).toBeGreaterThan(0.85);
        expect(wide).toBeLessThan(1.25);
        expect(high).toBeGreaterThan(0.88);
        expect(high).toBeLessThan(1.12);
        g.dispose();
      }
    }
  });

  it('every species has a model and a colour; a tall plane is a grown-out round tree, a low one a pollard', () => {
    const c = new THREE.Color();
    for (const sp of Object.values(SPECIES)) {
      const m = modelOf(sp, 9);
      expect(MODEL_IDS).toContain(m);
      for (const h of [0, 0.5, 1]) {
        instanceTint(sp, m, h, h, c);
        for (const v of [c.r, c.g, c.b]) { expect(v).toBeGreaterThan(0.05); expect(v).toBeLessThan(20); }
      }
    }
    expect(modelOf(SPECIES.plane, 7)).toBe(MODEL.plane);
    expect(modelOf(SPECIES.plane, 18)).toBe(MODEL.broadleaf);
    expect(modelOf(SPECIES.streetPlane, 7)).toBe(MODEL.broadleaf); // only the campus cuts its planes back
  });

  it('a far tree is two cards for any species, placed over the real crown', () => {
    const g = farGeometry();
    expect(g.index!.count / 3).toBe(4);
    for (const id of MODEL_IDS) {
      const f = farLook(id);
      const [x0, y0, x1, y1] = cellBox(f.cell);
      expect((x1 - x0) * f.hx).toBeCloseTo(1, 5); // drawn half width = the crown radius
      const top = f.cy - f.hy + 2 * f.hy * y1, bottom = f.cy - f.hy + 2 * f.hy * y0;
      expect(top).toBeGreaterThan(0.9);
      expect(top).toBeLessThan(1.1);
      expect(bottom).toBeGreaterThan(0.05);
      expect(bottom).toBeLessThan(0.75);
    }
  });

  it('the blue gum flares at the base and carries peeling-bark wood', () => {
    const m = treeModels(SPECIES.eucalyptus);
    const P = m.near.getAttribute('position'), L = m.near.getAttribute('aLeaf');
    let base = 0, chest = 0;
    for (let i = 0; i < P.count; i++) {
      if (L.getX(i) !== -1) continue;
      const r = Math.hypot(P.getX(i), P.getZ(i));
      if (P.getY(i) < 1e-4) base = Math.max(base, r);
      else if (Math.abs(P.getY(i) - 0.64 * (2 / 6) ** 2) < 0.01) chest = Math.max(chest, r);
    }
    expect(base).toBeGreaterThan(0.11);
    expect(base).toBeGreaterThan(chest * 1.3);
  });
});

describe('leaf cards', () => {
  it('the atlas is deterministic, every cell is partly covered, and cell borders stay empty (no bleeding)', () => {
    const a = leafAtlas(), b = leafAtlas();
    expect(a.length).toBe(ATLAS_W * ATLAS_H * 4);
    expect(a).toEqual(b);
    const cs = ATLAS_W / ATLAS_COLS;
    for (const cell of Object.values(LEAF_CELL)) {
      const [u0, v0] = cellRect(cell);
      const ox = u0 * ATLAS_W, oy = v0 * ATLAS_H;
      let covered = 0, border = 0;
      for (let y = 0; y < cs; y++) {
        for (let x = 0; x < cs; x++) {
          const al = a[((oy + y) * ATLAS_W + ox + x) * 4 + 3];
          if (al > 127) covered++;
          if ((x < 2 || y < 2 || x >= cs - 2 || y >= cs - 2) && al > 0) border++;
        }
      }
      const share = covered / (cs * cs);
      expect(share).toBeGreaterThan(0.08);
      expect(share).toBeLessThan(0.85);
      expect(border).toBe(0);
    }
  });

  it('near and close crowns are leaf cards over a shell', () => {
    for (const id of MODEL_IDS) {
      if (id === MODEL.palm || id === MODEL.fanPalm) continue; // fronds
      const m = treeModels(id);
      const cards = (g: THREE.BufferGeometry) => {
        const L = g.getAttribute('aLeaf'), P = g.getAttribute('position'), C = g.getAttribute('aCard');
        let n = 0;
        for (let i = 0; i < L.count; i += 3) {
          if (L.getX(i) < 1.5) continue;
          n++;
          // A card's corners all sit at its centre; the corner offsets and uvs live in aCard.
          if (i % 6 === 0) for (let k = 1; k < 6; k++) expect(P.getX(i + k)).toBe(P.getX(i));
          expect(Math.hypot(C.getX(i), C.getY(i))).toBeGreaterThan(0);
        }
        return n / 2;
      };
      expect(cards(m.close)).toBeGreaterThan(cards(m.near));
      expect(cards(m.near)).toBeGreaterThan(id === MODEL.plane ? 20 : 40); // a pollard is wood and a few shoots
      for (const g of [m.close, m.near]) g.dispose();
    }
  });
});
