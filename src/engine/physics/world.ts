/**
 * Collision world: vertical prisms / boxes / cylinders in a 2D spatial hash, walkable triangle meshes in BVHs,
 * terrain from the World height function, and water from ponds and creeks.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { World } from '../../data/types';
import type { Collider, Physics } from '../types';
import { SpatialHash, type HashItem } from './hash';
import { closestOnSegment, pointInPolygon, rayCircle2D, raySegment2D, signedArea, type ClosestOut } from './geom';
import { PLAYER_HEIGHT, PLAYER_RADIUS, STEP_UP } from './constants';

export type PhysicsSource = Pick<World, 'heightAt' | 'meta' | 'ponds' | 'creeks'>;

/** Deepest contact from the last pushOut call. */
export interface Contact {
  hit: boolean;
  /** Outward unit normal (x, z) of the surface pushed against. */
  nx: number;
  nz: number;
  depth: number;
  handle: number;
  climbable: boolean;
  walkableTop: boolean;
  yMin: number;
  yMax: number;
}

/** Nearest wall surface to a point (see PhysicsWorld.nearestWall). */
export interface WallHit {
  found: boolean;
  /** Signed horizontal distance from the point to the wall surface (negative when inside the collider). */
  dist: number;
  /** Outward unit normal (x, z) at the closest point. */
  nx: number;
  nz: number;
  /** Closest point on the wall (x, z). */
  px: number;
  pz: number;
  yMin: number;
  yMax: number;
  climbable: boolean;
  walkableTop: boolean;
  handle: number;
}

export function makeContact(): Contact {
  return { hit: false, nx: 0, nz: 0, depth: 0, handle: -1, climbable: false, walkableTop: false, yMin: 0, yMax: 0 };
}

export function makeWallHit(): WallHit {
  return { found: false, dist: Infinity, nx: 0, nz: 0, px: 0, pz: 0, yMin: 0, yMax: 0, climbable: false, walkableTop: false, handle: -1 };
}

export interface PhysicsWorld extends Physics {
  readonly source: PhysicsSource;
  /** Distance to the first hit along a unit ray (colliders incl. their top/bottom caps, walkable meshes, terrain), or null within maxDist. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number | null;
  /** True when a vertical capsule with feet at y overlaps no collider (horizontally within radius, vertically between y+0.05 and y+height). */
  capsuleFree(x: number, y: number, z: number, radius?: number, height?: number): boolean;
  /** Nearest free, standable spot to (x, z): never inside a collider, inside meta.bounds. Returns feet position. */
  resolveTeleport(x: number, z: number, radius?: number, height?: number): THREE.Vector3;
  colliderCount(): number;
  /**
   * Pushes a capsule (feet at pos.y) horizontally out of every blocking collider. Colliders whose walkable top is
   * within STEP_UP of the feet don't block (the player steps onto them). Returns true if pos moved.
   */
  pushOut(pos: THREE.Vector3, radius: number, height: number, contact?: Contact): boolean;
  /**
   * Nearest wall to (x, z) within `reach` among colliders overlapping the height band [yLo, yHi].
   * Returns false (and out.found = false) when there is none.
   */
  nearestWall(x: number, z: number, yLo: number, yHi: number, reach: number, climbableOnly: boolean, out: WallHit): boolean;
}

interface ColliderRec extends HashItem {
  handle: number;
  round: boolean;
  n: number;
  xs: Float64Array;
  zs: Float64Array;
  /** Outward normal of edge i (vertex i to i + 1). */
  nx: Float64Array;
  nz: Float64Array;
  cx: number;
  cz: number;
  r: number;
  yMin: number;
  yMax: number;
  climbable: boolean;
  walkableTop: boolean;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

interface WalkRec extends HashItem {
  bvh: MeshBVH;
  geometry: THREE.BufferGeometry;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

interface CreekSeg extends HashItem {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  hw: number;
}

interface PondRec extends HashItem {
  xs: Float64Array;
  zs: Float64Array;
  n: number;
  level: number;
}

const CREEK_SURFACE = 0.15;
const WALKABLE_NORMAL_Y = 0.45;

function buildRec(c: Collider, handle: number): ColliderRec | null {
  const base = {
    handle, stamp: 0, cells: [] as number[],
    climbable: c.climbable !== false, walkableTop: c.walkableTop === true,
  };
  if (c.kind === 'cylinder') {
    const [cx, cz] = c.center;
    if (!(c.radius > 0) || !(c.yMax > c.yMin)) return null;
    return {
      ...base, round: true, n: 0,
      xs: new Float64Array(0), zs: new Float64Array(0), nx: new Float64Array(0), nz: new Float64Array(0),
      cx, cz, r: c.radius, yMin: c.yMin, yMax: c.yMax,
      minX: cx - c.radius, minZ: cz - c.radius, maxX: cx + c.radius, maxZ: cz + c.radius,
    };
  }
  let px: number[], pz: number[], yMin: number, yMax: number;
  if (c.kind === 'box') {
    const [cx, cy, cz] = c.center;
    const [hx, hy, hz] = c.half;
    const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
    // three.js rotation.y: local (lx, lz) -> world (lx cos + lz sin, -lx sin + lz cos).
    px = [];
    pz = [];
    for (const [lx, lz] of [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]) {
      px.push(cx + lx * cs + lz * sn);
      pz.push(cz - lx * sn + lz * cs);
    }
    yMin = cy - hy;
    yMax = cy + hy;
  } else {
    px = [];
    pz = [];
    for (const [x, z] of c.polygon) {
      const k = px.length;
      if (k > 0 && Math.abs(px[k - 1] - x) < 1e-6 && Math.abs(pz[k - 1] - z) < 1e-6) continue;
      px.push(x);
      pz.push(z);
    }
    while (px.length > 1 && Math.abs(px[0] - px[px.length - 1]) < 1e-6 && Math.abs(pz[0] - pz[pz.length - 1]) < 1e-6) {
      px.pop();
      pz.pop();
    }
    yMin = c.yMin;
    yMax = c.yMax;
  }
  const n = px.length;
  if (n < 3 || !(yMax > yMin)) return null;
  const xs = Float64Array.from(px), zs = Float64Array.from(pz);
  const area = signedArea(xs, zs, n);
  const nx = new Float64Array(n), nz = new Float64Array(n);
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = xs[j] - xs[i], dz = zs[j] - zs[i];
    const len = Math.hypot(dx, dz) || 1;
    // Positive area (CCW on paper with z up): outward is the right-hand side (dz, -dx).
    if (area > 0) {
      nx[i] = dz / len;
      nz[i] = -dx / len;
    } else {
      nx[i] = -dz / len;
      nz[i] = dx / len;
    }
    minX = Math.min(minX, xs[i]);
    maxX = Math.max(maxX, xs[i]);
    minZ = Math.min(minZ, zs[i]);
    maxZ = Math.max(maxZ, zs[i]);
  }
  return { ...base, round: false, n, xs, zs, nx, nz, cx: 0, cz: 0, r: 0, yMin, yMax, minX, minZ, maxX, maxZ };
}

export function createPhysics(src: PhysicsSource): PhysicsWorld {
  const hash = new SpatialHash<ColliderRec>(16);
  const walkHash = new SpatialHash<WalkRec>(32);
  const creekHash = new SpatialHash<CreekSeg>(32);
  const pondHash = new SpatialHash<PondRec>(32);
  const recs = new Map<number, ColliderRec>();
  let nextHandle = 1;

  // Scratch (no allocations in hot paths).
  const cand: ColliderRec[] = [];
  const cand2: ColliderRec[] = [];
  const walkCand: WalkRec[] = [];
  const creekCand: CreekSeg[] = [];
  const pondCand: PondRec[] = [];
  const cl: ClosestOut = { x: 0, z: 0, d2: 0, t: 0 };
  const ray = new THREE.Ray();
  const down = new THREE.Vector3(0, -1, 0);

  for (const p of src.ponds) {
    const n = p.ring.length;
    if (n < 3) continue;
    const xs = Float64Array.from(p.ring.map((q) => q[0])), zs = Float64Array.from(p.ring.map((q) => q[1]));
    const rec: PondRec = { stamp: 0, cells: [], xs, zs, n, level: p.level };
    pondHash.insert(rec, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
  }
  for (const c of src.creeks) {
    const hw = c.width / 2;
    for (let i = 0; i + 1 < c.points.length; i++) {
      const [ax, az] = c.points[i], [bx, bz] = c.points[i + 1];
      const seg: CreekSeg = { stamp: 0, cells: [], ax, az, bx, bz, hw };
      creekHash.insert(seg, Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw);
    }
  }

  function blocks(rec: ColliderRec, feetY: number, h: number): boolean {
    if (rec.yMin >= feetY + h || rec.yMax <= feetY + 0.05) return false;
    if (rec.walkableTop && rec.yMax <= feetY + STEP_UP + 1e-3) return false;
    return true;
  }

  function contains(rec: ColliderRec, x: number, z: number): boolean {
    if (x < rec.minX || x > rec.maxX || z < rec.minZ || z > rec.maxZ) return false;
    if (rec.round) return (x - rec.cx) ** 2 + (z - rec.cz) ** 2 <= rec.r * rec.r;
    return pointInPolygon(x, z, rec.xs, rec.zs, rec.n);
  }

  /** Nearest boundary point of a polygon record; fills cl and returns the edge index. */
  function nearestEdge(rec: ColliderRec, x: number, z: number): number {
    let best = Infinity, bi = 0, bx = 0, bz = 0;
    const { xs, zs, n } = rec;
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      closestOnSegment(x, z, xs[i], zs[i], xs[j], zs[j], cl);
      if (cl.d2 < best) {
        best = cl.d2;
        bi = i;
        bx = cl.x;
        bz = cl.z;
      }
    }
    cl.x = bx;
    cl.z = bz;
    cl.d2 = best;
    return bi;
  }

  function groundAt(x: number, z: number, yFrom: number): number {
    const lim = yFrom + 1e-3;
    const t = src.heightAt(x, z);
    let best = t <= lim ? t : -Infinity;
    const nc = hash.query(x, z, x, z, cand2);
    for (let i = 0; i < nc; i++) {
      const rec = cand2[i];
      if (!rec.walkableTop || rec.yMax > lim || rec.yMax <= best) continue;
      if (contains(rec, x, z)) best = rec.yMax;
    }
    const nw = walkHash.query(x, z, x, z, walkCand);
    for (let i = 0; i < nw; i++) {
      const w = walkCand[i];
      if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
      if (w.minY > lim || w.maxY <= best) continue;
      let oy = Math.min(lim + 0.01, w.maxY + 0.01);
      const floor = Math.max(best, w.minY - 0.01);
      for (let k = 0; k < 4 && oy > floor; k++) {
        ray.origin.set(x, oy, z);
        ray.direction.copy(down);
        const hit = w.bvh.raycastFirst(ray, THREE.DoubleSide, 0, oy - floor + 0.01);
        if (!hit) break;
        const ny = hit.face ? Math.abs(hit.face.normal.y) : 1;
        if (ny > WALKABLE_NORMAL_Y) {
          if (hit.point.y > best && hit.point.y <= lim + 0.01) best = hit.point.y;
          break;
        }
        oy = hit.point.y - 1e-3;
      }
    }
    return best === -Infinity ? t : best;
  }

  function waterAt(x: number, z: number): number | null {
    let level: number | null = null;
    const np = pondHash.query(x, z, x, z, pondCand);
    for (let i = 0; i < np; i++) {
      const p = pondCand[i];
      if (pointInPolygon(x, z, p.xs, p.zs, p.n) && (level === null || p.level > level)) level = p.level;
    }
    if (level !== null) return level;
    const nc = creekHash.query(x, z, x, z, creekCand);
    for (let i = 0; i < nc; i++) {
      const s = creekCand[i];
      closestOnSegment(x, z, s.ax, s.az, s.bx, s.bz, cl);
      if (cl.d2 <= s.hw * s.hw) return src.heightAt(x, z) + CREEK_SURFACE;
    }
    return null;
  }

  function pushOut(pos: THREE.Vector3, r: number, h: number, contact?: Contact): boolean {
    if (contact) {
      contact.hit = false;
      contact.depth = 0;
    }
    let movedAny = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      const x0 = pos.x, z0 = pos.z;
      const nc = hash.query(x0 - r - 0.01, z0 - r - 0.01, x0 + r + 0.01, z0 + r + 0.01, cand);
      for (let i = 0; i < nc; i++) {
        const rec = cand[i];
        if (!blocks(rec, pos.y, h)) continue;
        const x = pos.x, z = pos.z;
        if (x + r < rec.minX || x - r > rec.maxX || z + r < rec.minZ || z - r > rec.maxZ) continue;
        let nx = 0, nz = 0, depth = 0;
        if (rec.round) {
          let dx = x - rec.cx, dz = z - rec.cz;
          let d = Math.hypot(dx, dz);
          const R = rec.r + r;
          if (d >= R) continue;
          if (d < 1e-9) {
            dx = 1;
            dz = 0;
            d = 0;
          } else {
            dx /= d;
            dz /= d;
          }
          nx = dx;
          nz = dz;
          depth = R - d;
          pos.x = rec.cx + nx * R;
          pos.z = rec.cz + nz * R;
        } else {
          const inside = pointInPolygon(x, z, rec.xs, rec.zs, rec.n);
          const ei = nearestEdge(rec, x, z);
          const d = Math.sqrt(cl.d2);
          if (inside) {
            nx = rec.nx[ei];
            nz = rec.nz[ei];
            depth = d + r;
          } else {
            if (d >= r) continue;
            if (d > 1e-9) {
              nx = (x - cl.x) / d;
              nz = (z - cl.z) / d;
            } else {
              nx = rec.nx[ei];
              nz = rec.nz[ei];
            }
            depth = r - d;
          }
          pos.x = cl.x + nx * (r + 1e-4);
          pos.z = cl.z + nz * (r + 1e-4);
        }
        moved = true;
        if (contact && depth > contact.depth) {
          contact.hit = true;
          contact.depth = depth;
          contact.nx = nx;
          contact.nz = nz;
          contact.handle = rec.handle;
          contact.climbable = rec.climbable;
          contact.walkableTop = rec.walkableTop;
          contact.yMin = rec.yMin;
          contact.yMax = rec.yMax;
        }
      }
      if (!moved) break;
      movedAny = true;
    }
    return movedAny;
  }

  function capsuleFree(x: number, y: number, z: number, r = PLAYER_RADIUS, h = PLAYER_HEIGHT): boolean {
    const nc = hash.query(x - r, z - r, x + r, z + r, cand);
    for (let i = 0; i < nc; i++) {
      const rec = cand[i];
      if (rec.yMin >= y + h || rec.yMax <= y + 0.05) continue;
      if (x + r < rec.minX || x - r > rec.maxX || z + r < rec.minZ || z - r > rec.maxZ) continue;
      if (rec.round) {
        if (Math.hypot(x - rec.cx, z - rec.cz) < rec.r + r - 1e-4) return false;
        continue;
      }
      if (pointInPolygon(x, z, rec.xs, rec.zs, rec.n)) return false;
      nearestEdge(rec, x, z);
      if (cl.d2 < (r - 1e-4) * (r - 1e-4)) return false;
    }
    return true;
  }

  function nearestWall(x: number, z: number, yLo: number, yHi: number, reach: number, climbableOnly: boolean, out: WallHit): boolean {
    out.found = false;
    out.dist = Infinity;
    const nc = hash.query(x - reach, z - reach, x + reach, z + reach, cand);
    for (let i = 0; i < nc; i++) {
      const rec = cand[i];
      if (climbableOnly && !rec.climbable) continue;
      if (rec.yMin >= yHi || rec.yMax <= yLo) continue;
      if (x + reach < rec.minX || x - reach > rec.maxX || z + reach < rec.minZ || z - reach > rec.maxZ) continue;
      let d: number, nx: number, nz: number, px: number, pz: number;
      if (rec.round) {
        const dx = x - rec.cx, dz = z - rec.cz;
        const len = Math.hypot(dx, dz);
        nx = len > 1e-9 ? dx / len : 1;
        nz = len > 1e-9 ? dz / len : 0;
        d = len - rec.r;
        px = rec.cx + nx * rec.r;
        pz = rec.cz + nz * rec.r;
      } else {
        const ei = nearestEdge(rec, x, z);
        const dist = Math.sqrt(cl.d2);
        px = cl.x;
        pz = cl.z;
        if (pointInPolygon(x, z, rec.xs, rec.zs, rec.n)) {
          d = -dist;
          nx = rec.nx[ei];
          nz = rec.nz[ei];
        } else {
          d = dist;
          if (dist > 1e-9) {
            nx = (x - px) / dist;
            nz = (z - pz) / dist;
          } else {
            nx = rec.nx[ei];
            nz = rec.nz[ei];
          }
        }
      }
      if (d > reach || d >= out.dist) continue;
      out.found = true;
      out.dist = d;
      out.nx = nx;
      out.nz = nz;
      out.px = px;
      out.pz = pz;
      out.yMin = rec.yMin;
      out.yMax = rec.yMax;
      out.climbable = rec.climbable;
      out.walkableTop = rec.walkableTop;
      out.handle = rec.handle;
    }
    return out.found;
  }

  function raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number | null {
    const ox = origin.x, oy = origin.y, oz = origin.z;
    const dx = dir.x, dy = dir.y, dz = dir.z;
    let best = maxDist;
    let hit = false;
    const ex = ox + dx * maxDist, ey = oy + dy * maxDist, ez = oz + dz * maxDist;
    const sMinY = Math.min(oy, ey), sMaxY = Math.max(oy, ey);
    const nc = hash.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), cand);
    for (let i = 0; i < nc; i++) {
      const rec = cand[i];
      if (rec.yMin > sMaxY || rec.yMax < sMinY) continue;
      if (rec.round) {
        const t = rayCircle2D(ox, oz, dx, dz, rec.cx, rec.cz, rec.r);
        if (t >= 0 && t < best) {
          const y = oy + dy * t;
          if (y >= rec.yMin && y <= rec.yMax) {
            best = t;
            hit = true;
          }
        }
      } else {
        const { xs, zs, n } = rec;
        for (let k = 0; k < n; k++) {
          const j = k + 1 === n ? 0 : k + 1;
          const t = raySegment2D(ox, oz, dx, dz, xs[k], zs[k], xs[j], zs[j]);
          if (t < 0 || t >= best) continue;
          const y = oy + dy * t;
          if (y >= rec.yMin && y <= rec.yMax) {
            best = t;
            hit = true;
          }
        }
      }
      if (Math.abs(dy) > 1e-9) {
        for (let c = 0; c < 2; c++) {
          const capY = c === 0 ? rec.yMax : rec.yMin;
          const t = (capY - oy) / dy;
          if (t < 0 || t >= best) continue;
          if (contains(rec, ox + dx * t, oz + dz * t)) {
            best = t;
            hit = true;
          }
        }
      }
    }
    const nw = walkHash.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), walkCand);
    for (let i = 0; i < nw; i++) {
      const w = walkCand[i];
      if (w.minY > sMaxY || w.maxY < sMinY) continue;
      ray.origin.copy(origin);
      ray.direction.copy(dir);
      const h = w.bvh.raycastFirst(ray, THREE.DoubleSide, 0, best);
      if (h && h.distance < best) {
        best = h.distance;
        hit = true;
      }
    }
    // Terrain: march then bisect.
    const f0 = oy - src.heightAt(ox, oz);
    if (f0 < 0) return 0;
    const step = Math.min(5, Math.max(0.2, maxDist / 48));
    let tPrev = 0;
    for (let t = step; tPrev < best; t += step) {
      const tt = Math.min(t, best);
      const f = oy + dy * tt - src.heightAt(ox + dx * tt, oz + dz * tt);
      if (f < 0) {
        let a = tPrev, b = tt;
        for (let k = 0; k < 10; k++) {
          const m = (a + b) / 2;
          if (oy + dy * m - src.heightAt(ox + dx * m, oz + dz * m) < 0) b = m;
          else a = m;
        }
        if (a < best) {
          best = a;
          hit = true;
        }
        break;
      }
      tPrev = tt;
    }
    return hit ? best : null;
  }

  const teleportOut = new THREE.Vector3();
  function tryStand(x: number, z: number, r: number, h: number): number {
    const y = groundAt(x, z, src.heightAt(x, z) + 3);
    if (!Number.isFinite(y)) return NaN;
    return capsuleFree(x, y, z, r, h) ? y : NaN;
  }

  function resolveTeleport(x: number, z: number, r = PLAYER_RADIUS, h = PLAYER_HEIGHT): THREE.Vector3 {
    const b = src.meta.bounds;
    const loX = b.minX + r, hiX = b.maxX - r, loZ = b.minZ + r, hiZ = b.maxZ - r;
    const cx = Math.min(hiX, Math.max(loX, Number.isFinite(x) ? x : src.meta.spawn.x));
    const cz = Math.min(hiZ, Math.max(loZ, Number.isFinite(z) ? z : src.meta.spawn.z));
    let y = tryStand(cx, cz, r, h);
    if (!Number.isNaN(y)) return teleportOut.set(cx, y, cz).clone();
    for (let k = 1; k <= 300; k++) {
      const n = 8 + 2 * k;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const px = cx + Math.cos(a) * k, pz = cz + Math.sin(a) * k;
        if (px < loX || px > hiX || pz < loZ || pz > hiZ) continue;
        y = tryStand(px, pz, r, h);
        if (!Number.isNaN(y)) return new THREE.Vector3(px, y, pz);
      }
    }
    // Nothing free within 300 m: stand on whatever is highest here rather than inside it.
    return new THREE.Vector3(cx, groundAt(cx, cz, Infinity), cz);
  }

  const physics: PhysicsWorld = {
    source: src,
    addCollider(c: Collider): number {
      const handle = nextHandle++;
      const rec = buildRec(c, handle);
      if (rec) {
        recs.set(handle, rec);
        hash.insert(rec, rec.minX, rec.minZ, rec.maxX, rec.maxZ);
      }
      return handle;
    },
    removeCollider(handle: number): void {
      const rec = recs.get(handle);
      if (!rec) return;
      hash.remove(rec);
      recs.delete(handle);
    },
    addWalkable(mesh: THREE.Mesh): void {
      mesh.updateWorldMatrix(true, false);
      const geometry = mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrixWorld);
      geometry.computeBoundingBox();
      const bb = geometry.boundingBox!;
      const bvh = new MeshBVH(geometry);
      const rec: WalkRec = {
        stamp: 0, cells: [], bvh, geometry,
        minX: bb.min.x, minY: bb.min.y, minZ: bb.min.z, maxX: bb.max.x, maxY: bb.max.y, maxZ: bb.max.z,
      };
      walkHash.insert(rec, rec.minX, rec.minZ, rec.maxX, rec.maxZ);
    },
    groundAt,
    waterAt,
    raycast,
    capsuleFree,
    resolveTeleport,
    colliderCount: () => recs.size,
    pushOut,
    nearestWall,
  };
  return physics;
}
