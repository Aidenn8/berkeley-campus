/**
 * A small fake campus that satisfies the World contract, for development before the real packs exist
 * (and for tests). Open any dev page with `?stub` to use it.
 */
import {
  MAT, PART, ROOF, SPECIES,
  type Building, type Details, type HeightGrid, type MeshChunk, type Place, type RoadEdge, type RoadNode,
  type Traffic, type World, type XZ,
} from './types';

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hill(x: number, z: number): number {
  // Ground rises to the east like the real campus (about 60 m at the stadium end).
  return 80 + 0.06 * x + 6 * Math.exp(-((x - 150) ** 2 + (z + 80) ** 2) / 8000);
}

function makeGrid(x0: number, z0: number, cell: number, nx: number, nz: number, f: (x: number, z: number) => number): HeightGrid {
  const data = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) data[iz * nx + ix] = f(x0 + ix * cell, z0 + iz * cell);
  return { x0, z0, cell, nx, nz, data };
}

export function sampleGrid(g: HeightGrid, x: number, z: number): number {
  const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
  if (fx < 0 || fz < 0 || fx > g.nx - 1 || fz > g.nz - 1) return NaN;
  const ix = Math.min(Math.floor(fx), g.nx - 2), iz = Math.min(Math.floor(fz), g.nz - 2);
  const tx = fx - ix, tz = fz - iz;
  const d = g.data, i = iz * g.nx + ix;
  const a = d[i] * (1 - tx) + d[i + 1] * tx;
  const b = d[i + g.nx] * (1 - tx) + d[i + g.nx + 1] * tx;
  return a * (1 - tz) + b * tz;
}

/** Extrudes rectangular buildings into one shell chunk (walls + flat roofs). */
function bakeShells(buildings: Building[]): MeshChunk {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], mat: number[] = [], part: number[] = [], bid: number[] = [], idx: number[] = [];
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const v = (x: number, y: number, z: number, n: number[], u: number, w: number, b: Building, p: number) => {
    pos.push(x, y, z); nor.push(...n); uv.push(u, w); mat.push(b.mat); part.push(p); bid.push(b.index);
    min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
    max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
    return pos.length / 3 - 1;
  };
  for (const b of buildings) {
    const f = b.footprint;
    let along = 0;
    for (let i = 0; i < f.length; i++) {
      const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length];
      const len = Math.hypot(bx - ax, bz - az);
      // CCW seen from above (+y) with z pointing south: outward normal is (-dz, 0, dx) / len.
      const n = [-(bz - az) / len, 0, (bx - ax) / len];
      const h = b.eave - b.base;
      const a0 = v(ax, b.base, az, n, along, 0, b, PART.wall), a1 = v(bx, b.base, bz, n, along + len, 0, b, PART.wall);
      const a2 = v(bx, b.eave, bz, n, along + len, h, b, PART.wall), a3 = v(ax, b.eave, az, n, along, h, b, PART.wall);
      idx.push(a0, a1, a2, a0, a2, a3);
      along += len;
    }
    const r = f.map(([x, z]) => v(x, b.eave, z, [0, 1, 0], x, z, b, PART.roof));
    for (let i = 1; i < r.length - 1; i++) idx.push(r[0], r[i], r[i + 1]);
  }
  return {
    min, max,
    position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv),
    mat: new Uint8Array(mat), part: new Uint8Array(part), bid: new Uint16Array(bid), index: new Uint32Array(idx),
  };
}

/**
 * A small road grid between the stub buildings: streets at x, z = ±40, ±120 (+ x = 200), signals at the four
 * inner junctions, stop signs elsewhere, a bus loop round the inner block, sidewalks and crossings.
 */
function makeStubTraffic(buildings: Building[]): { traffic: Traffic; details: Details } {
  const xs = [-120, -40, 40, 120, 200], zs = [-120, -40, 40, 120];
  const nodes: RoadNode[] = [];
  const at = new Map<string, number>();
  for (const z of zs) for (const x of xs) {
    at.set(`${x},${z}`, nodes.length);
    const inner = Math.abs(x) === 40 && Math.abs(z) === 40;
    nodes.push({ x, z, y: hill(x, z), control: inner ? 'signal' : 'stop' });
  }
  const edges: RoadEdge[] = [];
  const road = (a: number, b: number, major: boolean): void => {
    const A = nodes[a], B = nodes[b];
    edges.push({
      a, b, points: [[A.x, A.z], [B.x, B.z]], lanesAB: major ? 2 : 1, lanesBA: major ? 2 : 1,
      speed: major ? 11.2 : 8.9, kind: major ? 'major' : 'road', width: major ? 14 : 9,
      name: major ? 'Stub Avenue' : 'Stub Street', parkingAB: !major, parkingBA: !major,
    });
  };
  for (const z of zs) for (let i = 0; i < xs.length - 1; i++) road(at.get(`${xs[i]},${z}`)!, at.get(`${xs[i + 1]},${z}`)!, z === 40);
  for (const x of xs) for (let i = 0; i < zs.length - 1; i++) road(at.get(`${x},${zs[i]}`)!, at.get(`${x},${zs[i + 1]}`)!, false);
  // Crossings 8 m before each signalised junction on every edge that touches it.
  const crossings: Traffic['crossings'] = [];
  edges.forEach((e, i) => {
    for (const end of [e.a, e.b]) {
      if (nodes[end].control !== 'signal') continue;
      const len = Math.hypot(nodes[e.b].x - nodes[e.a].x, nodes[e.b].z - nodes[e.a].z);
      const t = end === e.a ? 8 / len : 1 - 8 / len;
      crossings.push({ x: nodes[e.a].x + (nodes[e.b].x - nodes[e.a].x) * t, z: nodes[e.a].z + (nodes[e.b].z - nodes[e.a].z) * t, edge: i, t, signal: true, width: 4 });
    }
  });
  // Bus loop round the inner block (clockwise seen from above): (-40,-40) → (40,-40) → (40,40) → (-40,40) → back.
  const loop = [[-40, -40], [40, -40], [40, 40], [-40, 40], [-40, -40]];
  const route: Traffic['busRoutes'][number] = { ref: 'S1', edges: [], reversed: [], stops: [] };
  for (let i = 0; i < 4; i++) {
    const a = at.get(`${loop[i][0]},${loop[i][1]}`)!, b = at.get(`${loop[i + 1][0]},${loop[i + 1][1]}`)!;
    const ei = edges.findIndex((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    route.edges.push(ei); route.reversed.push(edges[ei].a !== a);
  }
  const busStops: Traffic['busStops'] = route.edges.map((ei, i) => {
    const e = edges[ei];
    return { x: (nodes[e.a].x + nodes[e.b].x) / 2, z: (nodes[e.a].z + nodes[e.b].z) / 2, edge: ei, t: 0.5, name: `Stub Stop ${i + 1}` };
  });
  route.stops = busStops.map((_, i) => i);
  // Sidewalks: a ring 9 m inside each street line of the inner block, joined to the crossings' ends.
  const pts: number[] = [], pe: number[] = [], kind: number[] = [];
  const node = (x: number, z: number) => { pts.push(x, hill(x, z), z); return pts.length / 3 - 1; };
  const ring = [[-31, -31], [31, -31], [31, 31], [-31, 31]].map(([x, z]) => node(x, z));
  for (let i = 0; i < 4; i++) { pe.push(ring[i], ring[(i + 1) % 4]); kind.push(5); }
  for (const c of crossings) {
    const e = edges[c.edge];
    const dx = nodes[e.b].x - nodes[e.a].x, dz = nodes[e.b].z - nodes[e.a].z, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len, h = e.width / 2 + 1;
    const p = node(c.x + nx * h, c.z + nz * h), q = node(c.x - nx * h, c.z - nz * h);
    pe.push(p, q); kind.push(4);
  }
  const entrances: Traffic['entrances'] = buildings.map((b) => {
    const f = b.footprint;
    return { x: (f[0][0] + f[1][0]) / 2, z: f[0][1] + 0.5, building: b.index, yaw: Math.PI, main: true };
  });
  return {
    traffic: {
      nodes, edges, crossings, busStops, busRoutes: [route],
      ped: { nodes: new Float32Array(pts), edges: new Uint32Array(pe), kind: new Uint8Array(kind) }, entrances,
    },
    details: {
      hedges: [{ points: [[-30, 60], [30, 60]], height: 1.1 }],
      beds: [{ ring: [[-10, -10], [10, -10], [10, -4], [-10, -4]], kind: 'flowers' }],
      trashCans: [[6, 6], [-6, 6], [32, -36]],
      signs: nodes.filter((n) => n.control === 'stop').map((n) => ({ x: n.x + 6, z: n.z + 6, yaw: 0, kind: 'stop' as const })),
      artwork: [{ x: 0, z: 14, name: 'Stub Sculpture' }],
    },
  };
}

export function makeStubWorld(seed = 1): World {
  const rnd = mulberry32(seed);
  const terrain = makeGrid(-300, -300, 2, 301, 301, hill);
  const outer = makeGrid(-6000, -6000, 60, 201, 201, (x, z) => (x < -2500 ? -5 : Math.max(0, hill(Math.min(x, 3000), z) - 20 + 0.08 * Math.max(0, x - 300))));
  const buildings: Building[] = [];
  const mats = [MAT.granite, MAT.brick, MAT.concrete, MAT.stucco, MAT.modern];
  for (let gx = -2; gx <= 3; gx++) for (let gz = -2; gz <= 2; gz++) {
    if (gx === 0 && gz === 0) continue; // plaza around the origin (tower site)
    const cx = gx * 80 + (rnd() - 0.5) * 16, cz = gz * 80 + (rnd() - 0.5) * 16;
    const w = 20 + rnd() * 30, d = 14 + rnd() * 20;
    const fp: XZ[] = [[cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz - d / 2]];
    const base = Math.min(...fp.map(([x, z]) => hill(x, z)));
    const levels = 2 + Math.floor(rnd() * 5);
    const index = buildings.length;
    buildings.push({
      index, id: `w${1000 + index}`, name: index % 3 === 0 ? `Stub Hall ${index}` : undefined,
      mat: mats[index % mats.length], roof: ROOF.flat, roofColor: 0x8a8378, wallColor: 0xd8d0c0,
      base, eave: base + levels * 4, top: base + levels * 4, levels, footprint: fp, holes: [], center: [cx, cz],
    });
  }
  const n = 400;
  const trees = {
    count: n, x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n),
    height: new Float32Array(n), radius: new Float32Array(n), species: new Uint8Array(n),
  };
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * 560, z = (rnd() - 0.5) * 560;
    trees.x[i] = x; trees.z[i] = z; trees.y[i] = hill(x, z);
    trees.height[i] = 6 + rnd() * 18; trees.radius[i] = 2 + rnd() * 5;
    trees.species[i] = [SPECIES.oak, SPECIES.redwood, SPECIES.eucalyptus, SPECIES.plane][i % 4];
  }
  const places: Place[] = [
    { id: 'plaza', name: 'Stub Plaza', caption: 'Development world', kind: 'open', center: [0, 0], radius: 30, berkeleyTime: false, source: 'stub' },
    ...buildings.filter((b) => b.name).map((b): Place => ({
      id: b.id, name: b.name!, caption: `${b.levels} floors`, kind: 'building', center: b.center, radius: 25,
      buildings: [b.index], berkeleyTime: true, source: 'stub',
    })),
  ];
  return {
    meta: {
      version: 'stub', origin: { lat: 37.87207, lon: -122.25779 },
      bounds: { minX: -300, maxX: 300, minZ: -300, maxZ: 300 }, spawn: { x: 0, z: 20, yaw: 0 },
      attributions: ['Stub data'],
    },
    ...makeStubTraffic(buildings),
    terrain, outer, ground: [], buildings, shells: [bakeShells(buildings)], trees,
    points: {
      lamps: Array.from({ length: 40 }, (_, i): XZ => [Math.cos(i) * 40 * (1 + (i % 3)), Math.sin(i) * 40 * (1 + (i % 3))]),
      benches: [{ x: 10, z: 10, yaw: 0 }], fountains: [{ x: 0, z: 0, r: 4, name: 'Stub Fountain' }], bikeRacks: [],
    },
    creeks: [{ points: [[-300, 120], [-100, 100], [100, 130], [300, 110]], width: 3 }],
    ponds: [], paths: [{ kind: 'footway', width: 4, points: [[-300, 0], [300, 0]] }],
    places,
    heightAt(x, z) {
      const h = sampleGrid(terrain, x, z);
      if (!Number.isNaN(h)) return h;
      const o = sampleGrid(outer, x, z);
      return Number.isNaN(o) ? 0 : o;
    },
  };
}
