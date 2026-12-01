/**
 * Title-screen flyover: a few slow, cinematic camera moves planned from the world data (places, building
 * heights, terrain), so it works on the stub world and on the real campus alike. Every shot is lifted as a
 * whole until it clears the ground and the rooftops under its whole path, so the camera never clips.
 *
 * Shots: a slow orbit of the place at the origin (the Campanile), a low drift over the biggest open space,
 * partial orbits of other landmarks spread across campus, and a high establishing pass toward the hills.
 */
import type { Engine } from '../engine/types';
import type { Place, World } from '../data/types';

export interface CamPose {
  pos: [number, number, number];
  look: [number, number, number];
}

export interface Shot {
  /** The place this shot shows (for the on-screen label), if any. */
  place?: Place;
  /** Seconds. */
  duration: number;
  pose(t: number, out: CamPose): void;
}

const CLEARANCE = 14;
const CELL = 20;

/** Max building or tree top per 20 m cell (footprint boxes grown by 8 m), for cheap clearance checks. */
function roofGrid(world: World) {
  const b = world.meta.bounds;
  const pad = 400;
  const x0 = b.minX - pad, z0 = b.minZ - pad;
  const nx = Math.ceil((b.maxX - b.minX + 2 * pad) / CELL) + 1;
  const nz = Math.ceil((b.maxZ - b.minZ + 2 * pad) / CELL) + 1;
  const top = new Float32Array(nx * nz).fill(-Infinity);
  for (const bd of world.buildings) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of bd.footprint) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const i0 = Math.max(0, Math.floor((minX - 8 - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((maxX + 8 - x0) / CELL));
    const j0 = Math.max(0, Math.floor((minZ - 8 - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((maxZ + 8 - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) top[j * nx + i] = Math.max(top[j * nx + i], bd.top);
  }
  // Tree crowns count too (eucalyptus and redwoods stand 30–60 m tall).
  const t = world.trees;
  for (let k = 0; k < t.count; k++) {
    const r = t.radius[k] + 4;
    const i0 = Math.max(0, Math.floor((t.x[k] - r - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((t.x[k] + r - x0) / CELL));
    const j0 = Math.max(0, Math.floor((t.z[k] - r - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((t.z[k] + r - z0) / CELL));
    const y = t.y[k] + t.height[k];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) top[j * nx + i] = Math.max(top[j * nx + i], y);
  }
  return (x: number, z: number): number => {
    const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return -Infinity;
    return top[j * nx + i];
  };
}

export type Path = (t: number, out: CamPose) => void;

/** Height (m) a camera must clear at (x, z): ground, roofs and tree crowns. */
export function clearanceMap(world: World): (x: number, z: number) => number {
  const roofs = roofGrid(world);
  return (x, z) => Math.max(world.heightAt(x, z), roofs(x, z));
}

/** Raises a whole path by one constant so every sampled camera position clears ground and roofs. */
export function lifted(path: Path, duration: number, clearAt: (x: number, z: number) => number, clearance = CLEARANCE): Path {
  const p: CamPose = { pos: [0, 0, 0], look: [0, 0, 0] };
  let lift = 0;
  const n = 96;
  for (let i = 0; i <= n; i++) {
    path((duration * i) / n, p);
    lift = Math.max(lift, clearAt(p.pos[0], p.pos[2]) + clearance - p.pos[1]);
  }
  return (t, out) => {
    path(t, out);
    out.pos[1] += lift;
  };
}

/**
 * Like `lifted`, but each moment is raised only as much as the ground and roofs near it in time need (eased in
 * and out at `rate` m/s), so a low move stays low where it can (over a lawn) and rises over a roofline.
 */
export function liftedLocal(path: Path, duration: number, clearAt: (x: number, z: number) => number, clearance = CLEARANCE, rate = 5): Path {
  const p: CamPose = { pos: [0, 0, 0], look: [0, 0, 0] };
  const n = 160;
  const need = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    path((duration * i) / n, p);
    need[i] = Math.max(0, clearAt(p.pos[0], p.pos[2]) + clearance - p.pos[1]);
  }
  // Dilate with a cone: a later or earlier obstacle starts lifting the camera ahead of time.
  const lift = new Float32Array(n + 1);
  const dt = duration / n;
  for (let i = 0; i <= n; i++) {
    let m = 0;
    for (let j = 0; j <= n; j++) m = Math.max(m, need[j] - rate * Math.abs(i - j) * dt);
    lift[i] = m;
  }
  return (t, out) => {
    path(t, out);
    const f = Math.min(n, Math.max(0, (t / duration) * n));
    const i = Math.min(n - 1, Math.floor(f)), k = f - i;
    out.pos[1] += lift[i] + (lift[i + 1] - lift[i]) * k;
  };
}

function tallestNear(world: World, x: number, z: number, r: number, ids?: number[]): number {
  let top = -Infinity;
  const consider = ids && ids.length ? ids.map((i) => world.buildings[i]).filter(Boolean) : world.buildings;
  for (const b of consider) {
    if (!ids && Math.hypot(b.center[0] - x, b.center[1] - z) > r) continue;
    top = Math.max(top, b.top);
  }
  return top;
}

const KIND_RANK: Record<string, number> = { landmark: 0, open: 1, nature: 1, building: 2, sport: 3, residence: 4, street: 5 };

export function planFlyover(world: World, opts: { maxShots?: number } = {}): Shot[] {
  const maxShots = opts.maxShots ?? 5;
  const roofs = roofGrid(world);
  const clearAt = (x: number, z: number) => Math.max(world.heightAt(x, z), roofs(x, z));
  const b = world.meta.bounds;
  const inBounds = (p: Place) => p.center[0] > b.minX - 50 && p.center[0] < b.maxX + 50 && p.center[1] > b.minZ - 50 && p.center[1] < b.maxZ + 50;
  const places = world.places.filter((p) => inBounds(p) && Number.isFinite(p.center[0]) && Number.isFinite(p.center[1]));
  const shots: Shot[] = [];
  const used: [number, number][] = [];
  const farFromUsed = (x: number, z: number, d: number) => used.every(([ux, uz]) => Math.hypot(ux - x, uz - z) >= d);

  // 1. Orbit the origin (the Campanile's footprint centre), labelled with the place there.
  const anchor = places
    .map((p) => ({ p, d: Math.hypot(p.center[0], p.center[1]) }))
    .filter((e) => e.d < 60)
    .sort((a, c) => a.d - c.d)[0]?.p;
  const ax = anchor ? anchor.center[0] : 0, az = anchor ? anchor.center[1] : 0;
  const aGround = world.heightAt(ax, az);
  const aTop = Math.max(aGround + 12, tallestNear(world, ax, az, 30, anchor?.buildings));
  const aHeight = aTop - aGround;
  const aLook: [number, number, number] = [ax, aGround + Math.max(8, aHeight * 0.55), az];
  {
    const R = Math.min(220, Math.max(110, 3.4 * Math.max(anchor?.radius ?? 25, 25), aHeight * 2.1));
    const camH = Math.max(34, aHeight * 0.62);
    const th0 = Math.PI * 0.72, w = 0.034, dur = 20;
    const path: Path = (t, out) => {
      const th = th0 + w * t;
      const x = ax + R * Math.cos(th), z = az + R * Math.sin(th);
      out.pos[0] = x; out.pos[1] = aGround + camH; out.pos[2] = z;
      out.look[0] = aLook[0]; out.look[1] = aLook[1]; out.look[2] = aLook[2];
    };
    shots.push({ place: anchor, duration: dur, pose: lifted(path, dur, clearAt) });
    used.push([ax, az]);
  }

  // 2. A low drift across the biggest open space, looking back toward the anchor.
  // Lawns and plazas first, then natural areas; very large areas (a creek running across campus) make a
  // poor single subject.
  const open = places
    .filter((p) => (p.kind === 'open' || p.kind === 'nature') && p.radius >= 25 && p.radius <= 150 && p !== anchor
      && farFromUsed(p.center[0], p.center[1], 120))
    .sort((a, c) => (a.kind === 'open' ? 0 : 1) - (c.kind === 'open' ? 0 : 1) || c.radius - a.radius)[0];
  if (open) {
    const [cx, cz] = open.center;
    const toA = Math.atan2(az - cz, ax - cx);
    const dist = Math.hypot(ax - cx, az - cz);
    const lookAtAnchor = dist < 700;
    const back = Math.min(open.radius * 0.6, 60);
    const ox = cx - Math.cos(toA) * back, oz = cz - Math.sin(toA) * back;
    const half = Math.min(80, Math.max(30, open.radius * 0.8));
    const px = -Math.sin(toA), pz = Math.cos(toA);
    const g = world.heightAt(cx, cz);
    const dur = 18;
    const path: Path = (t, out) => {
      const s = -1 + (2 * t) / dur;
      const x = ox + px * half * s, z = oz + pz * half * s;
      out.pos[0] = x; out.pos[1] = world.heightAt(x, z) * 0.3 + g * 0.7 + 20; out.pos[2] = z;
      if (lookAtAnchor) { out.look[0] = aLook[0]; out.look[1] = aLook[1]; out.look[2] = aLook[2]; }
      else { out.look[0] = cx + Math.cos(toA) * 80; out.look[1] = g + 4; out.look[2] = cz + Math.sin(toA) * 80; }
    };
    shots.push({ place: open, duration: dur, pose: lifted(path, dur, clearAt) });
    used.push([cx, cz]);
  }

  // 3. Partial orbits of other landmarks and buildings, spread out.
  // Only places with buildings to look at (an orbit of bare ground says nothing).
  const ranked = places
    .filter((p) => p !== anchor && p !== open && p.kind !== 'street' && (p.buildings?.length ?? 0) > 0)
    // Within a kind, keep the data's own order: the curated list puts the best-known places first.
    .sort((a, c) => (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[c.kind] ?? 9) || places.indexOf(a) - places.indexOf(c));
  for (const p of ranked) {
    if (shots.length >= maxShots - 1) break;
    const [cx, cz] = p.center;
    if (!farFromUsed(cx, cz, 150)) continue;
    const g = world.heightAt(cx, cz);
    const top = Math.max(g + 10, tallestNear(world, cx, cz, Math.max(20, p.radius), p.buildings));
    const R = Math.min(180, Math.max(95, 2.8 * p.radius, (top - g) * 2.6));
    const th0 = Math.atan2(az - cz, ax - cx) + Math.PI * 0.85; // seen from the side away from the tower
    const w = (shots.length % 2 ? -1 : 1) * 0.028, dur = 16;
    const look: [number, number, number] = [cx, g + (top - g) * 0.5, cz];
    const path: Path = (t, out) => {
      const th = th0 + w * t;
      out.pos[0] = cx + R * Math.cos(th); out.pos[1] = top + 20; out.pos[2] = cz + R * Math.sin(th);
      out.look[0] = look[0]; out.look[1] = look[1]; out.look[2] = look[2];
    };
    shots.push({ place: p, duration: dur, pose: lifted(path, dur, clearAt) });
    used.push([cx, cz]);
  }

  // 4. A high establishing pass from the west, drifting toward the hills (east).
  {
    const mx = (b.minX + b.maxX) / 2, mz = (b.minZ + b.maxZ) / 2;
    const w = b.maxX - b.minX;
    const sx = mx - w * 0.42, sz = mz + (b.maxZ - b.minZ) * 0.18;
    const ex = mx - w * 0.18, ez = mz + (b.maxZ - b.minZ) * 0.08;
    const g = world.heightAt(mx, mz);
    const dur = 20;
    const path: Path = (t, out) => {
      const s = t / dur;
      const x = sx + (ex - sx) * s, z = sz + (ez - sz) * s;
      out.pos[0] = x; out.pos[1] = g + 120 + 20 * s; out.pos[2] = z;
      // Aimed north of the tower so it sits right of centre, clear of the title placard on the left.
      out.look[0] = ax + 0.2 * w; out.look[1] = aGround + 20; out.look[2] = az - 0.2 * w;
    };
    shots.push({ duration: dur, pose: lifted(path, dur, clearAt) });
  }
  return shots;
}

export interface FlyoverHooks {
  /** Ink veil over the scene, 0–1, for the slow dip between shots. */
  veil(alpha: number): void;
  onShot(shot: Shot, index: number): void;
}

const FADE_OUT = 0.9;
const FADE_IN = 1.3;

/**
 * Drives engine.cameraRig.scripted through the shots, looping. The first shot starts clear unless
 * fadeInFirst (then it rises out of the ink veil like every later cut). Returns a stop function.
 */
export function runFlyover(engine: Engine, shots: Shot[], hooks: FlyoverHooks, fadeInFirst = false): () => void {
  if (!shots.length) return () => {};
  const total = shots.reduce((s, sh) => s + sh.duration, 0);
  const pose: CamPose = { pos: [0, 0, 0], look: [0, 0, 0] };
  let current = -1;
  let stopped = false;
  engine.cameraRig.scripted((t, cam) => {
    if (stopped) return;
    let local = t % total;
    let i = 0;
    while (i < shots.length - 1 && local >= shots[i].duration) { local -= shots[i].duration; i++; }
    const shot = shots[i];
    if (i !== current) { current = i; hooks.onShot(shot, i); }
    shot.pose(local, pose);
    cam.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    cam.lookAt(pose.look[0], pose.look[1], pose.look[2]);
    // Portrait screens: tilt down so the subject sits in the upper part, above the title placard.
    if (cam.aspect < 1) cam.rotateX(-Math.atan(0.34 * Math.tan((cam.fov * Math.PI) / 360)));
    // Dip to ink at each cut. The very first shot starts clear (the loading screen fades over it).
    const first = !fadeInFirst && t < shot.duration && i === 0;
    const inA = first ? 0 : Math.max(0, 1 - local / FADE_IN);
    const outA = Math.max(0, 1 - (shot.duration - local) / FADE_OUT);
    const a = Math.max(inA, outA);
    hooks.veil(a * a * (3 - 2 * a));
  });
  return () => { stopped = true; };
}
