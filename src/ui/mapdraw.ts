/**
 * Campus plan drawing, shared by the minimap and the big map. Drawn like a printed field-guide plan:
 * granite ground, faint terrain contours, sage tree crowns, pale paths, water in slate blue and buildings
 * as solid ink figures (gold once their place is found).
 *
 * Everything is batched into Path2D objects in world metres (x east, z south = down), so a view is just a
 * transform plus a handful of fill/stroke calls.
 */
import type { HeightGrid, PathKind, Place, World } from '../data/types';

export const MAP = {
  ground: '#d6d2c8',
  contour: 'rgba(92, 78, 52, 0.16)',
  contourIndex: 'rgba(92, 78, 52, 0.3)',
  tree: 'rgba(104, 122, 96, 0.34)',
  path: '#eeebe4',
  road: '#e6e2d9',
  roadEdge: 'rgba(24, 39, 64, 0.16)',
  water: '#8fa7b4',
  building: '#24324b',
  found: '#9c7b35',
  ink: '#182740',
  gold: '#a9873f',
  gold2: '#d2b26b',
  paper: '#f6f2e9',
  granite: '#dcd9d1',
} as const;

export interface View {
  /** World point at the canvas centre. */
  cx: number;
  cz: number;
  /** CSS pixels per metre. */
  scale: number;
  /** Map rotation, radians (clockwise on screen). 0 = north up. */
  rot: number;
  /** Canvas size in CSS pixels. */
  w: number;
  h: number;
}

const PATH_STYLE: Record<PathKind, { color: string; min: number; edge?: boolean; dash?: number[] }> = {
  major: { color: MAP.road, min: 2.6, edge: true },
  road: { color: MAP.road, min: 2.0, edge: true },
  service: { color: MAP.path, min: 1.4 },
  footway: { color: MAP.path, min: 1.1 },
  path: { color: MAP.path, min: 1.0 },
  cycleway: { color: MAP.path, min: 1.1 },
  steps: { color: MAP.path, min: 1.2, dash: [1.2, 0.8] },
};

interface PathGroup { kind: PathKind; width: number; path: Path2D }

export interface CampusMap {
  readonly world: World;
  /** Draws the plan for a view (buildings of found places in gold; see refreshFound). */
  draw(ctx: CanvasRenderingContext2D, view: View): void;
  /** Call after a place is found so its buildings turn gold. */
  refreshFound(found: ReadonlySet<string>): void;
}

/** Marching squares at a fixed interval over a (downsampled) height grid. */
function contours(g: HeightGrid, targetCell: number): { minor: Path2D; index: Path2D } {
  const minor = new Path2D(), index = new Path2D();
  const k = Math.max(1, Math.round(targetCell / g.cell));
  const nx = Math.floor((g.nx - 1) / k) + 1, nz = Math.floor((g.nz - 1) / k) + 1;
  const c = g.cell * k;
  const v = new Float32Array(nx * nz);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const h = g.data[j * k * g.nx + i * k];
    v[j * nx + i] = h;
    if (Number.isFinite(h)) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  }
  if (!(hi > lo)) return { minor, index };
  const step = hi - lo > 320 ? 20 : 10;
  const big = step * 5;
  const seg = (p: Path2D, x0: number, z0: number, x1: number, z1: number) => { p.moveTo(x0, z0); p.lineTo(x1, z1); };
  for (let L = Math.ceil(lo / step) * step; L <= hi; L += step) {
    const p = L % big === 0 ? index : minor;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = v[j * nx + i], b = v[j * nx + i + 1], d = v[(j + 1) * nx + i], cc = v[(j + 1) * nx + i + 1];
        if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(cc) && Number.isFinite(d))) continue;
        const code = (a >= L ? 8 : 0) | (b >= L ? 4 : 0) | (cc >= L ? 2 : 0) | (d >= L ? 1 : 0);
        if (code === 0 || code === 15) continue;
        const x = g.x0 + i * c, z = g.z0 + j * c;
        const t = (p0: number, p1: number) => (L - p0) / (p1 - p0);
        const top = (): [number, number] => [x + c * t(a, b), z];
        const right = (): [number, number] => [x + c, z + c * t(b, cc)];
        const bottom = (): [number, number] => [x + c * t(d, cc), z + c];
        const left = (): [number, number] => [x, z + c * t(a, d)];
        const line = (e0: [number, number], e1: [number, number]) => seg(p, e0[0], e0[1], e1[0], e1[1]);
        switch (code) {
          case 1: case 14: line(left(), bottom()); break;
          case 2: case 13: line(bottom(), right()); break;
          case 3: case 12: line(left(), right()); break;
          case 4: case 11: line(top(), right()); break;
          case 5: line(left(), top()); line(bottom(), right()); break;
          case 6: case 9: line(top(), bottom()); break;
          case 7: case 8: line(left(), top()); break;
          case 10: line(top(), right()); line(left(), bottom()); break;
        }
      }
    }
  }
  return { minor, index };
}

function polyPath(p: Path2D, ring: readonly [number, number][]) {
  if (ring.length < 2) return;
  p.moveTo(ring[0][0], ring[0][1]);
  for (let i = 1; i < ring.length; i++) p.lineTo(ring[i][0], ring[i][1]);
  p.closePath();
}

export function createCampusMap(world: World): CampusMap {
  const cont = contours(world.terrain, 6);

  const trees = new Path2D();
  const t = world.trees;
  for (let i = 0; i < t.count; i++) {
    const r = Math.max(1.5, t.radius[i]);
    trees.moveTo(t.x[i] + r, t.z[i]);
    trees.arc(t.x[i], t.z[i], r, 0, Math.PI * 2);
  }

  const water = new Path2D();
  for (const p of world.ponds) polyPath(water, p.ring);
  const creeks = world.creeks.map((c) => {
    const p = new Path2D();
    c.points.forEach(([x, z], i) => (i ? p.lineTo(x, z) : p.moveTo(x, z)));
    return { path: p, width: c.width };
  });

  const groups = new Map<string, PathGroup>();
  for (const line of world.paths) {
    const width = Math.round(Math.max(1, line.width) * 2) / 2;
    const key = `${line.kind}:${width}`;
    let g = groups.get(key);
    if (!g) { g = { kind: line.kind, width, path: new Path2D() }; groups.set(key, g); }
    line.points.forEach(([x, z], i) => (i ? g!.path.lineTo(x, z) : g!.path.moveTo(x, z)));
  }
  const order: PathKind[] = ['path', 'steps', 'footway', 'cycleway', 'service', 'road', 'major'];
  const pathGroups = [...groups.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

  const placeOfBuilding = new Map<number, string[]>();
  for (const p of world.places) for (const bi of p.buildings ?? []) {
    const list = placeOfBuilding.get(bi) ?? [];
    list.push(p.id);
    placeOfBuilding.set(bi, list);
  }
  // Buildings that belong to no place never turn gold: their outlines are built once. Finding a place only
  // rebuilds the few place buildings (rebuilding every outline cost a dropped frame on each discovery).
  const others = new Path2D();
  const placeBuildings: typeof world.buildings[number][] = [];
  for (const b of world.buildings) {
    if (placeOfBuilding.has(b.index)) { placeBuildings.push(b); continue; }
    polyPath(others, b.footprint);
    for (const hole of b.holes) polyPath(others, hole);
  }
  let plain = new Path2D(), gilded = new Path2D();
  const rebuild = (found: ReadonlySet<string>) => {
    plain = new Path2D(); gilded = new Path2D();
    for (const b of placeBuildings) {
      const gold = placeOfBuilding.get(b.index)!.some((id) => found.has(id));
      const p = gold ? gilded : plain;
      polyPath(p, b.footprint);
      for (const hole of b.holes) polyPath(p, hole);
    }
  };
  rebuild(new Set());

  return {
    world,
    refreshFound: rebuild,
    draw(ctx, view) {
      const s = view.scale;
      ctx.save();
      ctx.translate(view.w / 2, view.h / 2);
      ctx.rotate(view.rot);
      ctx.scale(s, s);
      ctx.translate(-view.cx, -view.cz);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const px = 1 / s;

      ctx.strokeStyle = MAP.contour;
      ctx.lineWidth = 0.9 * px;
      ctx.stroke(cont.minor);
      ctx.strokeStyle = MAP.contourIndex;
      ctx.lineWidth = 1.1 * px;
      ctx.stroke(cont.index);

      ctx.fillStyle = MAP.tree;
      ctx.fill(trees);

      ctx.fillStyle = MAP.water;
      ctx.fill(water, 'evenodd');
      ctx.strokeStyle = MAP.water;
      for (const c of creeks) { ctx.lineWidth = Math.max(c.width, 2.4 * px); ctx.stroke(c.path); }

      for (const g of pathGroups) {
        const st = PATH_STYLE[g.kind];
        const w = Math.max(g.width, st.min * px);
        if (st.edge) {
          ctx.strokeStyle = MAP.roadEdge;
          ctx.lineWidth = w + 1.4 * px;
          ctx.setLineDash([]);
          ctx.stroke(g.path);
        }
        ctx.strokeStyle = st.color;
        ctx.lineWidth = w;
        ctx.setLineDash(st.dash ? st.dash.map((d) => d) : []);
        ctx.stroke(g.path);
      }
      ctx.setLineDash([]);

      ctx.fillStyle = MAP.building;
      ctx.fill(others, 'evenodd');
      ctx.fill(plain, 'evenodd');
      ctx.fillStyle = MAP.found;
      ctx.fill(gilded, 'evenodd');
      ctx.restore();
    },
  };
}

/** World → canvas (CSS px) for a view. */
export function toScreen(view: View, x: number, z: number): [number, number] {
  const dx = (x - view.cx) * view.scale, dz = (z - view.cz) * view.scale;
  const c = Math.cos(view.rot), s = Math.sin(view.rot);
  return [view.w / 2 + dx * c - dz * s, view.h / 2 + dx * s + dz * c];
}

/** Canvas (CSS px) → world for a view. */
export function toWorld(view: View, sx: number, sy: number): [number, number] {
  const dx = sx - view.w / 2, dy = sy - view.h / 2;
  const c = Math.cos(-view.rot), s = Math.sin(-view.rot);
  return [view.cx + (dx * c - dy * s) / view.scale, view.cz + (dx * s + dy * c) / view.scale];
}

/** Player marker: an ink chevron with a paper rim and a soft gold view cone. Angles clockwise from up. */
export function drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, view: number | null, size: number) {
  ctx.save();
  ctx.translate(x, y);
  if (view !== null) {
    ctx.save();
    ctx.rotate(view);
    const r = size * 3.6;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(210, 178, 107, 0.55)');
    g.addColorStop(1, 'rgba(210, 178, 107, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.rotate(facing);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.72, size * 0.78);
  ctx.lineTo(0, size * 0.38);
  ctx.lineTo(-size * 0.72, size * 0.78);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size * 0.28);
  ctx.strokeStyle = MAP.paper;
  ctx.stroke();
  ctx.fillStyle = MAP.ink;
  ctx.fill();
  ctx.restore();
}

/** A found place's marker: gold dot with an ink ring. */
export function drawFoundDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hot = false) {
  ctx.beginPath();
  ctx.arc(x, y, hot ? r * 1.45 : r, 0, Math.PI * 2);
  ctx.fillStyle = MAP.gold2;
  ctx.fill();
  ctx.lineWidth = hot ? 2 : 1.4;
  ctx.strokeStyle = MAP.ink;
  ctx.stroke();
}

/** Clockwise-from-north heading of the camera's view (radians). */
export function cameraHeading(dirX: number, dirZ: number): number {
  return Math.atan2(dirX, -dirZ);
}

export function placeRank(p: Place): number {
  return ({ landmark: 0, open: 1, building: 2, nature: 2, sport: 3, residence: 4, street: 5 } as Record<string, number>)[p.kind] ?? 6;
}
