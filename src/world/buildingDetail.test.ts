import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MAT, PART, ROOF, type Building, type MeshChunk } from '../data/types';
import { makeStubWorld } from '../data/stub';
import { CLASSIC_SHARE,
  BAND, BAND_HYST, bandWanted, createBuildingDetail, bayWidth, blankColumn, buildingPieces, chooseDoorSpots, distToBox, extractWalls,
  BRUTALIST_STYLE, facadeDepthGlsl, FACADE_STYLES, facadeParams, facadeStyleGlsl, GLASS_DEPTH, isBrutalist, LAYERS, PagePool, placeDoor, ringGeometry, runForEntrance,
  runPoint, runWindows, SegmentGrid, shaderHash12, splitSpan, STRIDE, wallRunRanges, type WallRun,
} from './buildingDetail';
import { facadeMaterial } from './buildings';
import { buildingSeed, floorHeight, windowHash } from './shellFilter';
import type { SharedUniforms } from './uniforms';

// ---------------------------------------------------------------------------------------------------------
// A tiny baker that writes walls exactly as pipeline/bake/roofs.py does: per ring edge a quad
// a(base)-b(base)-b(top)-a(top), u running on along the ring, v = metres above the base, outward normals.

function building(index: number, ring: [number, number][], opts: Partial<Building> = {}): Building {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  return {
    index, id: `w${1000 + index}`, mat: MAT.stucco, roof: ROOF.flat, roofColor: 0x888888, wallColor: 0xddccbb,
    base: 10, eave: 22, top: 22, levels: 4, footprint: ring, holes: [],
    center: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2], ...opts,
  };
}

/** Bakes wall quads (and optionally split edges into colinear pieces) into one chunk; v carries a small offset like the packs. */
function bake(bs: Building[], { split = 1, vNoise = 0.004 } = {}): MeshChunk {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], bid: number[] = [], idx: number[] = [];
  for (const b of bs) {
    let u = 0;
    const ring = b.footprint;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const out = [(c[1] - a[1]) / len, 0, -(c[0] - a[0]) / len];
      for (let k = 0; k < split; k++) {
        const t0 = k / split, t1 = (k + 1) / split;
        const p = [a[0] + (c[0] - a[0]) * t0, a[1] + (c[1] - a[1]) * t0], q = [a[0] + (c[0] - a[0]) * t1, a[1] + (c[1] - a[1]) * t1];
        const u0 = u + len * t0, u1 = u + len * t1, h = b.eave - b.base;
        const i0 = pos.length / 3;
        for (const [x, z, uu, vv] of [[p[0], p[1], u0, vNoise], [q[0], q[1], u1, -vNoise], [q[0], q[1], u1, h], [p[0], p[1], u0, h]]) {
          pos.push(x, b.base + vv, z); nor.push(...out); uv.push(uu, vv); part.push(PART.wall); bid.push(b.index);
        }
        idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      }
      u += len;
    }
  }
  return {
    min: [0, 0, 0], max: [0, 0, 0], position: Float32Array.from(pos), normal: Float32Array.from(nor), uv: Float32Array.from(uv),
    mat: new Uint8Array(bid.length), part: Uint8Array.from(part), bid: Uint16Array.from(bid), index: Uint32Array.from(idx),
  };
}

/**
 * Direct transcription of the facade shader's window test (buildings.ts FACADE_FRAG) at (u, v): painted glass?
 * `seg`: the wall stretch's u range (aSeg), which drops windows that would wrap a corner.
 */
function shaderWindowAt(b: Building, u: number, v: number, seg?: [number, number]): boolean {
  const seed = Math.fround(buildingSeed(b)), fh = Math.fround(floorHeight(b)), wh = Math.fround(Math.max(0.5, b.eave - b.base));
  const st = FACADE_STYLES[b.mat];
  const bay = bayWidth(b.mat, seed);
  const fu = u / bay, fv = v / fh;
  const cu = Math.floor(fu), cv = Math.floor(fv), xu = fu - cu, yv = fv - cv;
  const hw = st.ww * 0.5;
  const inX = xu > 0.5 - hw && xu < 0.5 + hw;
  const inY = yv > st.wb && yv < st.wt;
  const zone = cv * fh + st.wb * fh >= st.plinth + 0.15 && cv * fh + st.wt * fh <= wh - st.corn - 0.05;
  const blank = (b.mat === MAT.stucco || b.mat > MAT.modern) && shaderHash12(cu, Math.fround(seed * 71)) >= 0.84;
  const fits = !seg || (seg[0] + st.edge <= (cu + 0.5 - hw) * bay && (cu + 0.5 + hw) * bay <= seg[1] - st.edge);
  return inX && inY && zone && !blank && fits;
}

/** Piece centre back to (run, u, v) on a building's runs. */
function onRun(runs: WallRun[], b: Building, x: number, y: number, z: number): { r: WallRun; u: number; v: number } | null {
  for (const r of runs) {
    const t = (x - r.x0) * r.dx + (z - r.z0) * r.dz;
    const off = (x - r.x0) * r.nx + (z - r.z0) * r.nz;
    const along = Math.abs((x - r.x0 - r.dx * t) - r.nx * off) + Math.abs((z - r.z0 - r.dz * t) - r.nz * off);
    if (t >= -0.01 && t <= r.u1 - r.u0 + 0.01 && off > -0.05 && off < 0.5 && along < 1e-3) return { r, u: r.u0 + t, v: y - b.base };
  }
  return null;
}

const flat = { heightAt: () => 10 };

// ---------------------------------------------------------------------------------------------------------

describe('facade style table and shader mirror', () => {
  it('generates the shader chain from the table (every class, every value)', () => {
    const g = facadeStyleGlsl();
    FACADE_STYLES.forEach((s, m) => {
      expect(g).toContain(`bay = ${s.bay}`.replace(/= (\d+)$/, '= $1.0'));
      expect(g).toContain(`wt = ${s.wt}`);
      if (m > 0 && m < FACADE_STYLES.length - 1) expect(g).toContain(`m < ${m}.5`);
    });
    expect(g.startsWith('if (m < 0.5)')).toBe(true);
    expect(g.trim().split('\n').pop()!.trim().startsWith('else {')).toBe(true);
  });

  it('the facade shader really uses the generated chain', () => {
    const v = (x: unknown) => ({ value: x });
    const shared = { env: { uNight: v(0) }, uHazeCap: v(0), uHazeCapSet: v(0), uHazeStretch: v(1), uLitFrac: v(0), uLampMap: v(null), uLampRect: v(null) } as unknown as SharedUniforms;
    const mat = facadeMaterial(shared);
    const s = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>' };
    mat.onBeforeCompile(s as never, undefined as never);
    expect(s.fragmentShader).toContain(facadeStyleGlsl());
  });

  it('float32 hash is the shader hash, rounded as the GPU rounds it', () => {
    // The hash multiplies numbers in the thousands, so float32 and double results differ by ~1e-3: the same
    // function, but only the float32 evaluation can decide a 0.84 threshold the way the GPU does.
    let far = 0, differ = 0;
    for (let s = 0.013; s < 1; s += 0.0731) {
      for (let col = 0; col < 40; col++) {
        const k = Math.fround(s * 113);
        const a = shaderHash12(Math.fround(col + k), Math.fround(3 + k));
        const b = windowHash(col, 3, s);
        const d = Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
        if (d > 0.02) far++;
        if (d > 1e-6) differ++;
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThan(1);
        expect(Math.fround(a)).toBe(a);
      }
    }
    expect(far).toBeLessThan(10);
    expect(differ).toBeGreaterThan(100);
  });

  it('bay stretch and blank columns follow the seed', () => {
    expect(bayWidth(MAT.stucco, 0)).toBeCloseTo(3.4 * 0.9, 4);
    expect(bayWidth(MAT.stucco, 0.5)).toBeCloseTo(3.4 * (0.9 + 0.22 * ((0.5 * 7.13) % 1)), 4);
    for (let c = 0; c < 20; c++) expect(blankColumn(MAT.concrete, c, 0.3)).toBe(false);
    let blanks = 0;
    for (let c = 0; c < 400; c++) if (blankColumn(MAT.stucco, c, 0.37)) blanks++;
    expect(blanks).toBeGreaterThan(20); // ~16 % of columns
    expect(blanks).toBeLessThan(110);
  });
});

describe('wall runs from baked shells', () => {
  const b = building(0, [[0, 0], [30, 0], [30, 12], [0, 12]]);

  it('one run per wall, outward normals, level tops, despite quantised bottoms', () => {
    const w = extractWalls([b], bake([b]));
    const runs = w.runs.get(0)!;
    expect(runs).toHaveLength(4);
    const south = runs.find((r) => Math.abs(r.u0) < 1e-6)!;
    expect(south.u1).toBeCloseTo(30, 4);
    expect([south.nx, south.nz]).toEqual([expect.closeTo(0, 5), expect.closeTo(-1, 5)]);
    for (const r of runs) {
      expect(r.level).toBe(true);
      expect(r.top).toBeCloseTo(12, 2);
      // the normal points out of the footprint
      const [mx, mz] = runPoint(r, (r.u0 + r.u1) / 2, 0.5);
      expect(mx < 0 || mx > 30 || mz < 0 || mz > 12).toBe(true);
    }
  });

  it('merges colinear quads of one wall into one run and keeps buildings and landmarks apart', () => {
    const c = building(1, [[50, 0], [70, 0], [70, 10], [50, 10]]);
    const lm = building(2, [[90, 0], [99, 0], [99, 9], [90, 9]], { landmark: 'x' });
    const w = extractWalls([b, c, lm], bake([b, c, lm], { split: 3 }));
    expect(w.runs.get(0)).toHaveLength(4);
    expect(w.runs.get(1)).toHaveLength(4);
    expect(w.runs.has(2)).toBe(false);
  });
});

describe('wall stretch ranges for the shader', () => {
  it('each wall vertex carries the u range of its straight wall; corners break, gentle bends do not', () => {
    const b = building(0, [[0, 0], [30, 0], [30, 12], [0, 12]]);
    const chunk = bake([b], { split: 3 });
    const r = wallRunRanges([b], chunk);
    for (let v = 0; v < chunk.position.length / 3; v++) {
      const u = chunk.uv[v * 2];
      expect(r[v * 3]).toBeLessThanOrEqual(u + 1e-4);
      expect(r[v * 3 + 1]).toBeGreaterThanOrEqual(u - 1e-4);
      expect(r[v * 3 + 1] - r[v * 3]).toBeLessThanOrEqual(30 + 1e-3); // never past a corner
      expect([12, 30]).toContain(Math.round(r[v * 3 + 1] - r[v * 3]));
      expect(r[v * 3 + 2]).toBe(0); // walls stand on the ground
    }
    // A 24-sided round building: one stretch round the whole ring (only the ring's u seam breaks it).
    const ring: [number, number][] = [];
    for (let i = 0; i < 24; i++) ring.push([100 + 10 * Math.cos((i / 24) * Math.PI * 2), 10 * Math.sin((i / 24) * Math.PI * 2)]);
    const c = building(1, ring);
    const rc = wallRunRanges([b, c], bake([c]));
    expect(rc[1] - rc[0]).toBeGreaterThan(2 * Math.PI * 10 * 0.95);
    // Landmarks and non-wall vertices: no range.
    const lm = building(2, [[0, 0], [5, 0], [5, 5], [0, 5]], { landmark: 'x' });
    expect(Math.max(...wallRunRanges([b, c, lm], bake([lm])))).toBe(0);
    expect(Math.max(...wallRunRanges([b, c, { ...lm, landmark: undefined }], bake([lm])))).toBeGreaterThan(4);
  });
});

describe('frames line up with the painted windows', () => {
  for (const mat of [MAT.granite, MAT.brick, MAT.concrete, MAT.stucco, MAT.wood, MAT.generic]) {
    it(`class ${mat}: every frame ring sits on a painted window, every whole window gets its pieces`, () => {
      const b = building(0, [[0, 0], [41, 0], [41, 15], [0, 15]], { mat, eave: 10 + 17, top: 27, levels: 5 });
      const runs = extractWalls([b], bake([b])).runs.get(0)!;
      const p = facadeParams(b, buildingSeed(b));
      const pieces = buildingPieces({ b, p, wall: [0.5, 0.5, 0.5], parapet: 0 }, runs, [], flat);
      // Ring layers hold the window frames / surrounds: their centres and openings must be painted windows.
      let rings = 0;
      for (const li of [2, 3]) {
        const L = pieces.layers[li], d = L.data;
        for (let i = 0; i < L.n; i++) {
          const o = i * STRIDE;
          const hit = onRun(runs, b, d[o], d[o + 1], d[o + 2]);
          expect(hit).not.toBeNull();
          const bar = d[o + 7];
          const w = d[o + 4] - 2 * bar, h = d[o + 5] - 2 * bar;
          // the opening's centre and points just inside its corners are painted glass
          expect(shaderWindowAt(b, hit!.u, hit!.v)).toBe(true);
          for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            expect(shaderWindowAt(b, hit!.u + su * (w / 2 - 0.08), hit!.v + sv * (h / 2 - 0.08))).toBe(true);
          }
          rings++;
        }
      }
      // And every window wholly inside a wall (with room for its frame) is framed.
      const cells = runs.flatMap((r) => runWindows(r, p, FACADE_STYLES[mat].edge));
      expect(cells.length).toBeGreaterThan(0);
      expect(pieces.windows).toBe(cells.length);
      // Sash frames are painted on the inset glass now; stone architraves and wood casings stay as rings.
      if (mat === MAT.granite || mat === MAT.wood) expect(rings).toBeGreaterThanOrEqual(cells.length);
      for (const c of cells) {
        expect(shaderWindowAt(b, c.uc, (c.v0 + c.v1) / 2)).toBe(true);
        expect(c.w).toBeCloseTo(FACADE_STYLES[mat].ww * p.bay, 4);
      }
      // With the corner rule the shader paints exactly the windows that get frames: scan every wall.
      for (const r of runs) {
        for (let u = r.u0 + 0.05; u < r.u1; u += 0.1) {
          for (const f of p.floors) {
            const v = (f.v0 + f.v1) / 2;
            const framed = cells.some((c) => c.floor === f.floor && Math.abs(u - c.uc) < c.w / 2 - 0.02);
            const painted = shaderWindowAt(b, u, v, [r.u0, r.u1]);
            const nearEdge = cells.some((c) => c.floor === f.floor && Math.abs(Math.abs(u - c.uc) - c.w / 2) <= 0.02);
            if (!nearEdge) expect(painted).toBe(framed);
          }
        }
      }
    });
  }

  it('curtain walls get a mullion at every bay line, inside the run', () => {
    const b = building(0, [[0, 0], [31, 0], [31, 9], [0, 9]], { mat: MAT.modern, eave: 26, top: 26, levels: 4 });
    const runs = extractWalls([b], bake([b])).runs.get(0)!;
    const p = facadeParams(b, buildingSeed(b));
    const pieces = buildingPieces({ b, p, wall: [0.5, 0.5, 0.5], parapet: 0 }, runs, [], flat);
    const L = pieces.layers[1], d = L.data;
    let verticals = 0;
    for (let i = 0; i < L.n; i++) {
      const o = i * STRIDE;
      if (d[o + 5] < 2) continue; // horizontals
      const hit = onRun(runs, b, d[o], d[o + 1], d[o + 2])!;
      expect(Math.abs(hit.u / p.bay - Math.round(hit.u / p.bay))).toBeLessThan(1e-3);
      verticals++;
    }
    expect(verticals).toBeGreaterThan(20);
  });
});

describe('doors', () => {
  const b = building(0, [[0, 0], [24, 0], [24, 12], [0, 12]], { mat: MAT.stucco, eave: 19, top: 19, levels: 3 });
  const runs = extractWalls([b], bake([b])).runs.get(0)!;
  const south = runs.find((r) => r.nz < -0.9)!;
  const p = facadeParams(b, buildingSeed(b));

  it('fit inside the wall, stand on the ground and never cut a window they do not cover', () => {
    for (const main of [true, false]) {
      for (let u = 2; u < 22; u += 1.3) {
        const d = placeDoor(south, u, p, main, () => 0.4);
        if (!d) continue;
        expect(d.u - d.w / 2 - d.frame).toBeGreaterThanOrEqual(south.u0);
        expect(d.u + d.w / 2 + d.frame).toBeLessThanOrEqual(south.u1);
        expect(d.sill).toBeCloseTo(0.4 + d.steps * 0.16, 5);
        expect(Math.abs(d.u - u)).toBeLessThan(p.bay * 1.6);
        for (const wn of runWindows(south, p, 0)) {
          if (wn === d.covers || (d.covers && wn.col === d.covers.col && wn.floor === d.covers.floor)) continue;
          const sideBySide = d.u + d.w / 2 + d.frame <= wn.uc - wn.w / 2 || d.u - d.w / 2 - d.frame >= wn.uc + wn.w / 2;
          const apart = d.sill + d.h + d.frame <= wn.v0 || d.sill >= wn.v1;
          expect(sideBySide || apart).toBe(true);
        }
        if (d.covers) {
          expect(d.w).toBeGreaterThanOrEqual(d.covers.w);
          expect(d.sill + d.h).toBeGreaterThanOrEqual(d.covers.v1);
        }
      }
    }
  });

  it('fit under the next window up on low floors and sloping ground, as a single door if need be', () => {
    const g = building(5, [[0, 0], [60, 0], [60, 20], [0, 20]], { mat: MAT.concrete, eave: 10 + 7.8, top: 17.8, levels: 3 });
    const runsG = extractWalls([b, b, b, b, b, g], bake([g])).runs.get(5)!;
    const pg = facadeParams(g, buildingSeed(g));
    expect(pg.fh).toBeCloseTo(2.6, 3);
    const southG = runsG.find((r) => r.nz < -0.9)!;
    for (const ground of [0, 0.3, 2.9]) {
      const d = placeDoor(southG, 30, pg, true, () => ground);
      expect(d).not.toBeNull();
      expect(d!.h).toBeGreaterThanOrEqual(2.05);
      for (const wn of runWindows(southG, pg, 0)) {
        if (d!.covers && wn.col === d!.covers.col && wn.floor === d!.covers.floor) continue;
        const sideBySide = d!.u + d!.w / 2 + d!.frame <= wn.uc - wn.w / 2 || d!.u - d!.w / 2 - d!.frame >= wn.uc + wn.w / 2;
        const apart = d!.sill + d!.h + d!.frame <= wn.v0 || d!.sill >= wn.v1 - 0.05;
        expect(sideBySide || apart).toBe(true);
      }
    }
  });

  it('a covered window loses its frame; the door brings steps', () => {
    const d = placeDoor(south, 12, p, true, () => 0)!;
    expect(d).not.toBeNull();
    const pieces = buildingPieces({ b, p, wall: [0.5, 0.5, 0.5], parapet: 0 }, runs, [{ run: south, u: 12, main: true }], flat);
    expect(pieces.doors).toHaveLength(1);
    const cells = runs.flatMap((r) => runWindows(r, p, FACADE_STYLES[MAT.stucco].edge));
    expect(pieces.windows).toBe(cells.length - (pieces.doors[0].covers ? 1 : 0));
    // steps go to the far layer, below the threshold and out in front of the door
    const far = pieces.layers[4];
    let steps = 0;
    for (let i = 0; i < far.n; i++) {
      const o = i * STRIDE;
      const top = far.data[o + 1] + far.data[o + 5] / 2;
      if (Math.abs(top - (b.base + pieces.doors[0].sill)) < 0.01) steps++;
    }
    expect(steps).toBe(1);
  });

  it('face the nearest path, skip spots that open into a neighbour, and follow mapped entrances', () => {
    // A path runs east-west 10 m north of the building (z = -10).
    const paths = new SegmentGrid([{ points: [[-20, -10], [40, -10]], width: 3 }]);
    const spots = chooseDoorSpots(runs, paths, () => false, 72);
    expect(spots[0].run).toBe(south);
    expect(spots[0].main).toBe(true);
    // With a neighbour right against the south wall, the door goes elsewhere.
    const blocked = (_x: number, z: number) => z < 0 && z > -5;
    expect(chooseDoorSpots(runs, paths, blocked, 72)[0].run).not.toBe(south);
    const hit = runForEntrance(runs, { x: 24.4, z: 6 })!;
    expect(hit.run.nx).toBeCloseTo(1, 5);
    expect(hit.u).toBeCloseTo(hit.run.u0 + 6, 3);
    expect(runForEntrance(runs, { x: 60, z: 6 })).toBeNull();
    expect(paths.nearest(0, -6, 20)).toBeCloseTo(2.5, 5);
  });
});

describe('distance selection and pools', () => {
  it('bands take buildings inside their radius and let go only past the hysteresis', () => {
    expect(bandWanted(50, 55, false)).toBe(true);
    expect(bandWanted(60, 55, false)).toBe(false);
    expect(bandWanted(60, 55, true)).toBe(true);
    expect(bandWanted(55 + BAND_HYST + 0.1, 55, true)).toBe(false);
    expect(bandWanted(1, 0, true)).toBe(false);
    expect(distToBox(5, 1, 5, [0, 0, 0, 10, 10, 10])).toBe(0);
    expect(distToBox(13, 1, 14, [0, 0, 0, 10, 10, 10])).toBeCloseTo(5, 6);
  });

  it('frames fade first, cornices last', () => {
    const bands = LAYERS.map((l) => l.band);
    expect(bands).toContain(BAND.frame);
    expect(LAYERS.filter((l) => l.mesh === 2).every((l) => l.band === BAND.run)).toBe(true);
  });

  it('page pool hands out the lowest pages and shrinks its drawn prefix', () => {
    const pool = new PagePool(8);
    const a = pool.alloc(3)!, b = pool.alloc(2)!;
    expect(a).toEqual([0, 1, 2]);
    expect(b).toEqual([3, 4]);
    expect(pool.top).toBe(5);
    pool.free(a);
    expect(pool.top).toBe(5);
    expect(pool.alloc(1)).toEqual([0]);
    pool.free(b);
    expect(pool.top).toBe(1);
    expect(pool.alloc(9)).toBeNull();
    expect(pool.usedCount()).toBe(1);
  });

  it('page pool moves its highest pages down into holes until the prefix is tight', () => {
    const pool = new PagePool(10);
    const a = pool.alloc(4)!, b = pool.alloc(4)!;
    pool.free(a.slice(0, 3)); // holes at 0, 1, 2; pages 3 .. 7 in use
    expect(pool.top).toBe(8);
    const moves: [number, number][] = [];
    for (let m = pool.relocate(); m; m = pool.relocate()) moves.push(m);
    expect(moves).toEqual([[7, 0], [6, 1], [5, 2]]);
    expect(pool.top).toBe(5);
    expect(pool.usedCount()).toBe(5);
    expect(Array.from(pool.used.slice(0, 6))).toEqual([1, 1, 1, 1, 1, 0]);
    expect(b).toHaveLength(4);
  });

  it('spans split round door holes', () => {
    expect(splitSpan(0, 10, [[2, 3], [9, 12]])).toEqual([[0, 2], [3, 9]]);
    expect(splitSpan(0, 10, [])).toEqual([[0, 10]]);
  });
});

describe('frame ring geometry', () => {
  it('every face winds toward its normal once the opening is inset', () => {
    const g = ringGeometry();
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.getAttribute('aIn'), idx = g.getIndex()!;
    expect(idx.count / 3).toBe(24);
    const at = (i: number) => new THREE.Vector3(P.getX(i) * 2 - I.getX(i) * 0.3, P.getY(i) * 1.5 - I.getY(i) * 0.3, P.getZ(i) * 0.1);
    for (let t = 0; t < idx.count; t += 3) {
      const a = at(idx.getX(t)), b = at(idx.getX(t + 1)), c = at(idx.getX(t + 2));
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      const nv = new THREE.Vector3(N.getX(idx.getX(t)), N.getY(idx.getX(t)), N.getZ(idx.getX(t)));
      expect(n.dot(nv)).toBeGreaterThan(0);
    }
  });
});

describe('building detail from inside a shell', () => {
  it('drops the pieces of the building the eye is inside (its walls are single-sided), keeps its neighbours', () => {
    const world = makeStubWorld();
    const b = world.buildings.find((x) => !x.landmark && Math.abs(x.center[0] - 80) < 20 && Math.abs(x.center[1]) < 20)!;
    const detail = createBuildingDetail({
      world, shared: {} as SharedUniforms, heightAt: (x, z) => world.heightAt(x, z),
      seed: () => 0.37, wallColor: () => [0.7, 0.68, 0.64],
    });
    const cam = new THREE.PerspectiveCamera();
    const [cx, cz] = b.center;
    const xs = b.footprint.map((p) => p[0]);
    const halfW = (Math.max(...xs) - Math.min(...xs)) / 2;
    /** Pieces standing within 1.5 m of the building's walls (none of the neighbours is that close). */
    const onWalls = () => {
      let n = 0;
      for (const mesh of detail.group.children as THREE.Mesh[]) {
        const a = mesh.geometry.getAttribute('iA') as THREE.InterleavedBufferAttribute;
        const count = (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;
        for (let i = 0; i < count; i++) {
          const x = a.getX(i), z = a.getZ(i);
          if (a.getY(i) === 0 && x === 0 && z === 0) continue;
          const f = b.footprint;
          let best = Infinity;
          for (let k = 0; k < f.length; k++) {
            const [ax, az] = f[k], [bx, bz] = f[(k + 1) % f.length];
            const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
            best = Math.min(best, Math.hypot(ax + t * dx - x, az + t * dz - z));
          }
          if (best < 1.5) n++;
        }
      }
      return n;
    };
    // Outside, a few metres off its east wall: its frames are there.
    cam.position.set(cx + halfW + 6, b.base + 1.6, cz);
    cam.updateMatrixWorld();
    for (let i = 0; i < 30; i++) detail.update(cam, { scale: 1, shadows: true }, true); // buildings fill in within a time budget
    const outside = onWalls();
    expect(outside).toBeGreaterThan(10);
    const total = detail.stats().buildings;
    // Inside the shell: its pieces go, the neighbours' stay.
    cam.position.set(cx, b.base + 4, cz);
    cam.updateMatrixWorld();
    detail.update(cam, { scale: 1, shadows: true }, true);
    expect(onWalls()).toBe(0);
    expect(detail.stats().buildings).toBeGreaterThan(0);
    expect(detail.stats().buildings).toBeLessThan(total + 3);
    // Out again: back.
    cam.position.set(cx + halfW + 6, b.base + 1.6, cz);
    cam.updateMatrixWorld();
    detail.update(cam, { scale: 1, shadows: true }, true);
    expect(onWalls()).toBe(outside);
    detail.dispose();
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('round 3 facades: brutalist towers, inset glass, cornices, fire escapes', () => {
  const ring: [number, number][] = [[0, 0], [30, 0], [30, 14], [0, 14]];

  it('tall concrete takes the brutalist grid, on the CPU as in the shader', () => {
    const tower = building(0, ring, { mat: MAT.concrete, eave: 10 + 40, top: 50, levels: 11 });
    const low = building(1, ring, { mat: MAT.concrete, eave: 10 + 12, top: 22, levels: 3 });
    const pt = facadeParams(tower, buildingSeed(tower)), pl = facadeParams(low, buildingSeed(low));
    expect(isBrutalist(pt.mat, pt.fh, pt.wh)).toBe(true);
    expect(pt.style).toBe(BRUTALIST_STYLE);
    expect(pt.bay).toBeCloseTo(bayWidth(MAT.concrete, pt.seed, BRUTALIST_STYLE), 6);
    expect(isBrutalist(pl.mat, pl.fh, pl.wh)).toBe(false);
    expect(pl.style).toBe(FACADE_STYLES[MAT.concrete]);
    expect(isBrutalist(MAT.stucco, 3, 40)).toBe(false);
    const g = facadeDepthGlsl();
    expect(g).toContain('step(5.5 * fh, wh)');
    expect(g).toContain(`bay = ${BRUTALIST_STYLE.bay}`);
    // One depth per class, curtain walls flush.
    expect(GLASS_DEPTH.length).toBe(FACADE_STYLES.length);
    expect(GLASS_DEPTH[MAT.modern]).toBe(0);
    for (let m = 0; m < GLASS_DEPTH.length - 1; m++) expect(g).toContain(`m < ${m}.5 ? `);
  });

  it('window frames on the tower line up with its brutalist windows', () => {
    const tower = building(0, ring, { mat: MAT.concrete, eave: 10 + 40, top: 50, levels: 11 });
    const runs = extractWalls([tower], bake([tower])).runs.get(0)!;
    const p = facadeParams(tower, buildingSeed(tower));
    const cells = runs.flatMap((r) => runWindows(r, p, p.style.edge));
    expect(cells.length).toBeGreaterThan(40);
    for (const c of cells) expect(c.w).toBeCloseTo(BRUTALIST_STYLE.ww * p.bay, 4);
  });

  const count = (pc: ReturnType<typeof buildingPieces>) => pc.layers.reduce((n, l) => n + l.n, 0);
  const near = (pc: ReturnType<typeof buildingPieces>, test: (y: number, sz: number, sy: number) => boolean) => {
    let n = 0;
    for (const L of pc.layers) for (let i = 0; i < L.n; i++) if (test(L.data[i * STRIDE + 1], L.data[i * STRIDE + 6], L.data[i * STRIDE + 5])) n++;
    return n;
  };

  const isMoulded = (b: Building) => (buildingSeed(b) * 3.9) % 1 < CLASSIC_SHARE;
  /** A painted block that carries classical mouldings, or one that does not. */
  const painted = (moulded: boolean) => {
    for (let i = 0; ; i++) {
      const b = building(0, ring, { id: `p${i}`, mat: MAT.stucco, eave: 10 + 13, top: 23, levels: 4 });
      if (isMoulded(b) === moulded) return b;
    }
  };

  it('about a third of the painted blocks carry classical mouldings, the others a thin coping', () => {
    let n = 0;
    for (let i = 0; i < 600; i++) if (isMoulded(building(0, ring, { id: `w${i * 7919}` }))) n++;
    expect(n / 600).toBeGreaterThan(0.27);
    expect(n / 600).toBeLessThan(0.41);
    const b = painted(false), runs = extractWalls([b], bake([b])).runs.get(0)!, p = facadeParams(b, buildingSeed(b));
    const pc = buildingPieces({ b, p, wall: [0.5, 0.3, 0.2], parapet: 0 }, runs, [], flat);
    expect(near(pc, (y, sz) => y > b.eave - 0.1 && y < b.eave + 0.15 && sz > 0.35)).toBe(0); // (higher up: the roof's vents)
    expect(near(pc, (y) => Math.abs(y - (b.base + p.fh - 0.06)) < 0.02)).toBe(0);
    expect(near(pc, (y) => y > b.eave - 0.2 && y < b.eave + 0.15)).toBeGreaterThanOrEqual(4);
  });

  it('moulded painted blocks get a projecting cornice and a string course; houses-style bare walls do not', () => {
    const b = painted(true);
    const runs = extractWalls([b], bake([b])).runs.get(0)!;
    const p = facadeParams(b, buildingSeed(b));
    const pc = buildingPieces({ b, p, wall: [0.5, 0.3, 0.2], parapet: 0 }, runs, [], flat);
    // Corona: projects 0.38 m at the top of the wall.
    expect(near(pc, (y, sz) => y > b.eave - 0.1 && y < b.eave + 0.15 && sz > 0.35)).toBeGreaterThanOrEqual(4);
    // String course at the first floor line.
    expect(near(pc, (y) => Math.abs(y - (b.base + p.fh - 0.06)) < 0.02)).toBeGreaterThanOrEqual(4);
    const named = building(0, ring, { mat: MAT.granite, eave: 10 + 13, top: 23, levels: 4, name: 'Hall' });
    const pn = buildingPieces({ b: named, p: facadeParams(named, buildingSeed(named)), wall: [0.5, 0.5, 0.5], parapet: 0 }, runs, [], flat);
    expect(near(pn, (y, sz) => y > named.eave - 0.1 && sz > 0.35 && sz < 0.4)).toBe(0);
  });

  it('leaves no ends of ledges at the corners of a wall that is described whole', () => {
    const b = painted(true), runs = extractWalls([b], bake([b])).runs.get(0)!, p = facadeParams(b, buildingSeed(b));
    const r = runs[0], own = new Map([[r, [{ u0: r.u0, u1: r.u1, top: 600 }]]]);
    const one = (holes?: typeof own) => buildingPieces({ b, p, wall: [0.5, 0.3, 0.2], parapet: 0 }, [r], [], flat, holes);
    const ledges = (pc: ReturnType<typeof buildingPieces>) => near(pc, (y, sz) => (y > b.eave - 0.1 && y < b.eave + 0.15 && sz > 0.35) || Math.abs(y - (b.base + p.fh - 0.06)) < 0.02);
    expect(ledges(one())).toBeGreaterThan(0);
    expect(ledges(one(own))).toBe(0);
  });

  it('unnamed brick blocks of three floors and up get a fire escape, named ones do not', () => {
    const b = building(0, ring, { mat: MAT.brick, eave: 10 + 13, top: 23, levels: 4 });
    const runs = extractWalls([b], bake([b])).runs.get(0)!;
    const p = facadeParams(b, buildingSeed(b));
    const with_ = buildingPieces({ b, p, wall: [0.4, 0.2, 0.15], parapet: 0 }, runs, [], flat);
    const named = { ...b, name: 'Old Hall' };
    const without = buildingPieces({ b: named, p, wall: [0.4, 0.2, 0.15], parapet: 0 }, runs, [], flat);
    // Platforms 1.15 m deep, one per upper floor.
    const platforms = (pc: ReturnType<typeof buildingPieces>) => near(pc, (_y, sz, sy) => Math.abs(sz - 1.18) < 0.01 && Math.abs(sy - 0.06) < 0.01);
    expect(platforms(with_)).toBe(p.floors.filter((f) => f.floor >= 1).length);
    expect(platforms(without)).toBe(0);
    expect(count(with_)).toBeGreaterThan(count(without) + 30);
  });
});
