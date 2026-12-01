/**
 * Campus props at player height: litter bins (the data's, plus some beside benches and doors where the data is
 * sparse), bikes parked in the racks (varied colours; some racks full, some empty, fewer at night), club tables
 * along Upper Sproul on weekday daytimes (folding tables with plain cloths and generic banners, no names or
 * logos; packed away at night and at weekends), café tables and chairs on the Golden Bear Café and Free Speech
 * Movement Café terraces, flyer columns and newspaper boxes on Sproul, and public art (OSM artwork points) as
 * simple abstract sculptures on plinths.
 *
 * Everything is one BatchedMesh (one draw, one shadow draw): instances are shown by distance (small things
 * within the tier's smallPropFar, bigger ones a little further), view and time of day, and shrink away at the
 * edge of their radius. Bins, tables, kiosks and sculptures get colliders; bikes are left walk-through.
 * Placement happens on the first update, after the landmarks have registered their colliders, so nothing lands
 * inside landmark geometry.
 */
import * as THREE from 'three';
import type { Building, Details, PathLine, Points, Traffic } from '../data/types';
import type { Collider } from '../engine/types';
import { berkeleyDate } from '../engine/time';
import { hash1, NOISE_GLSL } from './glsl';
import { pointInPolygon } from './grove';
import { pathIndex } from './suburbs';
import { frustumHalfAngle, makeCone, setCone, sphereInCone } from './cull';
import { LAMP_EMIT, PAINT_COLOR_VERTEX, siteIndex, SPROUL, sproulX, sproulZ } from './plants';
import type { SharedUniforms } from './uniforms';
import type { WorldTier } from './settings';

// ---------------------------------------------------------------------------------------------------------
// Time rules (pure)

let dayCache = { at: -Infinity, weekday: 1, day: 0 };
/** Today's weekday (0 = Sunday) and day number in Berkeley (re-read every 30 s). */
export function berkeleyToday(nowMs = Date.now()): { weekday: number; day: number } {
  if (Math.abs(nowMs - dayCache.at) > 30_000) {
    const d = berkeleyDate(new Date(nowMs));
    dayCache = { at: nowMs, weekday: weekdayOf(d.y, d.m, d.d), day: Math.floor(Date.UTC(d.y, d.m - 1, d.d) / 86_400_000) };
  }
  return dayCache;
}

/** Day of the week (0 = Sunday) of a calendar date. */
export function weekdayOf(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Is a Sproul club table out? Weekdays only, set up through the morning (from ~9:20, staggered by the
 * table's hash `h`) and packed away through the afternoon (by ~16:40); never at night or at weekends.
 * `day` varies which spots are used from day to day.
 */
export function clubTableOut(weekday: number, hours: number, h: number, day = 0): boolean {
  if (weekday < 1 || weekday > 5) return false;
  if (hash1(Math.floor(h * 1e6) ^ (day * 7919)) > 0.84) return false;
  const start = 9.3 + 1.3 * h;
  const end = 15.4 + 1.25 * hash1(Math.floor(h * 1e6) + 17);
  return hours >= start && hours < end;
}

/** Share of a rack's slots in use by day (0 empty … 1 full), from its hash. */
export function rackFill(h: number): number {
  if (h < 0.16) return 0;
  if (h > 0.78) return 1;
  return 0.2 + ((h - 0.16) / 0.62) * 0.7;
}

/** Bikes left overnight vs by day: 1 through the day, ~0.3 late at night, smooth in between. */
export function bikeTimeFactor(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  const keys: [number, number][] = [[0, 0.32], [5.5, 0.3], [8, 0.65], [10, 1], [16, 1], [19, 0.7], [22, 0.42], [24, 0.32]];
  for (let i = 0; i < keys.length - 1; i++) {
    const [h0, v0] = keys[i], [h1, v1] = keys[i + 1];
    if (h >= h0 && h <= h1) return v0 + ((v1 - v0) * (h - h0)) / (h1 - h0);
  }
  return 1;
}

/** Is slot `slot` (0…) of a rack with hash `rack` taken at this hour? */
export function bikeParked(rack: number, slot: number, hours: number): boolean {
  const sh = hash1(Math.floor(rack * 1e6) * 31 + slot * 7 + 3);
  return sh < rackFill(rack) * bikeTimeFactor(hours);
}

// ---------------------------------------------------------------------------------------------------------
// Placement (pure)

export type PropKind =
  | 'bin' | 'binTrio' | 'bike' | 'clubA' | 'clubB' | 'clubC' | 'cafeRound' | 'cafeUmbrella' | 'cafeSquare'
  | 'kiosk' | 'newsBoxes' | 'artStack' | 'artRing' | 'artTwist' | 'artOrb' | 'artBear' | 'artLantern'
  | 'vendorA' | 'vendorB' | 'banner';

export type PropRule = 'always' | 'club' | 'bike' | 'vendor';

export interface PropItem {
  kind: PropKind;
  x: number; y: number; z: number; yaw: number;
  /** Instance colour (sRGB hex) for the painted parts. */
  color: number;
  /** Drawn within smallPropFar (small) or 1.6x it (big). */
  big: boolean;
  rule: PropRule;
  /** Rule hash (table stagger) or rack hash; slot for bikes. */
  h: number;
  slot: number;
  collider?: Collider;
}

export interface PropEnv {
  heightAt(x: number, z: number): number;
  /** Something solid stands within r of (x, z). */
  blocked?(x: number, z: number, r: number): boolean;
}

export interface PropSource {
  buildings: readonly Building[];
  paths: readonly PathLine[];
  points: Points;
  details?: Details;
  traffic?: Pick<Traffic, 'entrances'>;
}

const spX = sproulX, spZ = sproulZ;
/** three.js yaw whose local +z points along Sproul's +u. */
const YAW_U = Math.atan2(Math.cos(SPROUL.th), -Math.sin(SPROUL.th));

/**
 * Café terraces: the OSM café node (amenity=cafe / fast_food with outdoor seating) the tables gather round, in
 * front of the nearest wall that faces the open side (`face`: a point out on the terrace side).
 */
export const CAFES = [
  { name: 'Golden Bear Cafe', x: -162.6, z: 248.6, face: [-148, 250] as const, rows: 2, perRow: 4 },
  { name: 'Free Speech Movement Cafe', x: -280.2, z: -37.8, face: [-276, -10] as const, rows: 2, perRow: 4 },
] as const;

export const BIN_COLORS = [0x2f4a35, 0x26302b, 0x37403a];
export const BIKE_COLORS = [0x1d1f22, 0x1d1f22, 0xe8e6e0, 0xa7adb3, 0xb3261e, 0x2952a3, 0x1f7a7a, 0x3f7a35, 0xe0b53a, 0xd8662a, 0x23345e, 0x6b6d45, 0x8c2f5a];
export const BANNER_COLORS = [0x1d4f91, 0xc8102e, 0x2e8540, 0xf2b705, 0x6a2c91, 0xe36c0a, 0x00838f, 0xd63384, 0x111111, 0x4a7f2c];
export const UMBRELLA_COLORS = [0xe9e1cc, 0x2f5d3a, 0x8f2d2a];
/** Telegraph street-vendor umbrellas: faded market colours (no names or logos). */
export const VENDOR_COLORS = [0x2f6db0, 0xc8402e, 0xe0b53a, 0x2e8a6a, 0x7a3d8f, 0xe8e2d0, 0xd8662a];
/** Lamp-post banner colours: Berkeley blue and gold, alternating by post (plain cloth, no lettering). */
export const LAMP_BANNER_COLORS = [0x23407a, 0xe0a91c];

/**
 * Telegraph Avenue's east sidewalk, Bancroft to Dwight: the shop front line (OSM building edge) the vendor
 * stalls stand off, kerb side. Point a and the unit direction along it, normal toward the street.
 */
export const TELEGRAPH_VENDORS = { ax: -105.95, az: 380.58, dx: 0.1688, dz: 0.9856, nx: -0.9856, nz: 0.1692, s0: 6, s1: 150, step: 6.5, out: 3.4 } as const;

/** Is a street vendor out? Daytime most days (set up ~10:00 to 11:00, packed away ~17:30 to 19:00), fewer on Mondays. */
export function vendorOut(weekday: number, hours: number, h: number): boolean {
  if (weekday === 1 && h > 0.6) return false;
  return hours >= 10 + h && hours < 17.5 + 1.5 * hash1(Math.floor(h * 1e6) + 3);
}

/** Lamps that carry banners: on campus (not the city streets), every other post or so. */
export function bannerLamp(x: number, z: number, i: number): boolean {
  return x > -420 && x < 560 && z > -330 && z < 300 && hash1(i * 613 + 7) < 0.55;
}
export const ART_COLORS: Record<ArtKind, number[]> = {
  artBear: [0x6e5232, 0x5f4a30],
  artLantern: [0xffffff],
  artStack: [0x7a5a3a, 0x6b4a30],
  artRing: [0xb7bcc1, 0x8a5a3c],
  artTwist: [0xa8382a, 0x2d2d2d, 0xd8a21e],
  artOrb: [0x7a5a3a, 0xb7bcc1],
};

export function planCampusProps(src: PropSource, env: PropEnv): PropItem[] {
  const sites = siteIndex(src.buildings, 0);
  const nearPath = pathIndex(src.paths as unknown as { width: number; points: [number, number][] }[], 24);
  const items: PropItem[] = [];
  const blocked = (x: number, z: number, r: number) => env.blocked?.(x, z, r) ?? false;
  const box = (x: number, y: number, z: number, yaw: number, hx: number, hy: number, hz: number, walkableTop = true): Collider =>
    ({ kind: 'box', center: [x, y + hy, z], half: [hx, hy, hz], yaw, climbable: true, walkableTop });
  const cyl = (x: number, y: number, z: number, r: number, h: number, walkableTop = true): Collider =>
    ({ kind: 'cylinder', center: [x, z], radius: r, yMin: y - 0.3, yMax: y + h, climbable: true, walkableTop });
  /** Free spot of radius r near (x, z): the spot itself or a small nudge; null if none. */
  const spot = (x: number, z: number, r: number, wall = 0.2): [number, number] | null => {
    for (const [dx, dz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.9, 0.9], [-0.9, -0.9]]) {
      const px = x + dx, pz = z + dz;
      if (sites.inBuilding(px, pz, r + wall) || blocked(px, pz, r)) continue;
      return [px, pz];
    }
    return null;
  };

  // ---- bins ------------------------------------------------------------------------------------------------
  const bins: [number, number][] = [];
  const addBin = (x: number, z: number, yaw: number, seed: number): boolean => {
    const trio = hash1(seed * 13 + 1) < 0.22;
    const r = trio ? 0.75 : 0.3;
    const s = spot(x, z, r);
    if (!s) return false;
    const [px, pz] = s;
    const y = env.heightAt(px, pz);
    items.push({
      kind: trio ? 'binTrio' : 'bin', x: px, y, z: pz, yaw, color: BIN_COLORS[Math.floor(hash1(seed * 13 + 2) * BIN_COLORS.length)],
      big: false, rule: 'always', h: 0, slot: 0,
      collider: trio ? box(px, y, pz, yaw, 0.82, 0.5, 0.3) : cyl(px, y, pz, 0.3, 0.98),
    });
    bins.push([px, pz]);
    return true;
  };
  const binNear = (x: number, z: number, r: number) => bins.some(([bx, bz]) => (bx - x) ** 2 + (bz - z) ** 2 < r * r);
  (src.details?.trashCans ?? []).forEach(([x, z], i) => { addBin(x, z, hash1(i * 7 + 3) * Math.PI * 2, i); });
  // Where the data has no bin nearby: one at the end of some benches, and beside a few main doors.
  src.points.benches.forEach((b, i) => {
    if (hash1(i * 101 + 9) > 0.4 || binNear(b.x, b.z, 30)) return;
    const side = hash1(i * 101 + 11) < 0.5 ? -1 : 1;
    const ax = Math.cos(b.yaw), az = -Math.sin(b.yaw);
    // Bench local +z is its back: the bin stands at one end, a little forward.
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
    const x = b.x + ax * 1.3 * side + fx * 0.1, z = b.z + az * 1.3 * side + fz * 0.1;
    if (nearPath(x, z, -0.35)) return;
    addBin(x, z, b.yaw, 5000 + i);
  });
  for (const [i, d] of (src.traffic?.entrances ?? []).entries()) {
    if (!d.main || hash1(i * 37 + 5) > 0.25 || binNear(d.x, d.z, 25)) continue;
    // Entrance yaw faces out of the building: outward (-sin, -cos), along the wall (cos, -sin).
    const ox = -Math.sin(d.yaw), oz = -Math.cos(d.yaw);
    const sx = Math.cos(d.yaw), sz = -Math.sin(d.yaw);
    const side = hash1(i * 37 + 6) < 0.5 ? -1 : 1;
    addBin(d.x + ox * 1.4 + sx * 2.3 * side, d.z + oz * 1.4 + sz * 2.3 * side, d.yaw, 9000 + i);
  }

  // ---- bikes in the racks ----------------------------------------------------------------------------------
  src.points.bikeRacks.forEach((r, ri) => {
    const rh = hash1(ri * 7349 + 1);
    if (rackFill(rh) === 0) return;
    const ax = Math.cos(r.yaw), az = -Math.sin(r.yaw);
    const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
    for (let s = 0; s < 3; s++) {
      // Front wheel through hoop s; neighbours come in from opposite sides so their bars don't clash.
      const dir = s % 2 === 0 ? 1 : -1;
      const off = (s - 1) * 0.85 + (hash1(ri * 31 + s) - 0.5) * 0.12;
      const x = r.x + ax * off - fx * 0.5 * dir, z = r.z + az * off - fz * 0.5 * dir;
      items.push({
        kind: 'bike', x, y: env.heightAt(x, z), z, yaw: r.yaw + (dir > 0 ? 0 : Math.PI) + (hash1(ri * 17 + s) - 0.5) * 0.12,
        color: BIKE_COLORS[Math.floor(hash1(ri * 53 + s * 5 + 2) * BIKE_COLORS.length)], big: false, rule: 'bike', h: rh, slot: s,
      });
    }
  });

  // ---- Sproul: club tables, flyer columns, newspaper boxes --------------------------------------------------
  const sproulSlots: [number, number, number][] = [];
  for (let v = -72; v <= -20; v += 2.7) {
    sproulSlots.push([-36.6, v, YAW_U]);
    sproulSlots.push([-27.4, v + 1.3, YAW_U + Math.PI]);
  }
  sproulSlots.forEach(([u, v, yaw], i) => {
    const x = spX(u, v), z = spZ(u, v);
    const ax = Math.cos(yaw), az = -Math.sin(yaw);
    // The table and its chairs behind it need a clear 2 x 1.8 m spot (plane trees, lamps, benches).
    const bx = x - Math.sin(yaw) * 0.6, bz = z - Math.cos(yaw) * 0.6;
    for (const [px, pz] of [[x, z], [x + ax * 0.8, z + az * 0.8], [x - ax * 0.8, z - az * 0.8], [bx, bz]]) {
      if (blocked(px, pz, 0.55) || sites.inBuilding(px, pz, 0.4)) return;
    }
    const h = hash1(i * 977 + 13);
    const k = hash1(i * 977 + 17);
    const kind: PropKind = k < 0.4 ? 'clubA' : k < 0.72 ? 'clubB' : 'clubC';
    const y = env.heightAt(x, z);
    items.push({
      kind, x, y, z, yaw, color: BANNER_COLORS[Math.floor(hash1(i * 977 + 19) * BANNER_COLORS.length)], big: true, rule: 'club', h, slot: i,
      // Up to the top of the tri-fold board, so the follow camera never noses into it.
      collider: box(x, y, z, yaw, 0.95, kind === 'clubB' ? 0.7 : 0.39, 0.45, false),
    });
  });
  for (const [u, v, kind] of [[-46.5, -66, 'kiosk'], [-20.8, -33, 'kiosk'], [-47.5, -77.5, 'newsBoxes']] as const) {
    const s = spot(spX(u, v), spZ(u, v), kind === 'kiosk' ? 0.5 : 0.7);
    if (!s) continue;
    const y = env.heightAt(s[0], s[1]);
    const yaw = kind === 'newsBoxes' ? YAW_U : hash1(u * 7 + v) * Math.PI * 2;
    items.push({
      kind, x: s[0], y, z: s[1], yaw, color: 0xffffff, big: kind === 'kiosk', rule: 'always', h: 0, slot: 0,
      collider: kind === 'kiosk' ? cyl(s[0], y, s[1], 0.48, 2.7, false) : box(s[0], y, s[1], yaw, 0.9, 0.55, 0.25),
    });
  }

  // ---- café terraces -----------------------------------------------------------------------------------------
  for (const [ci, cafe] of CAFES.entries()) {
    // The wall nearest the café node; tables stand in rows in front of it.
    let best: { ax: number; az: number; tx: number; tz: number; nx: number; nz: number; t: number; d: number } | null = null;
    for (const b of src.buildings) {
      if (b.footprint.length < 3) continue;
      const f = b.footprint;
      for (let e = 0; e < f.length; e++) {
        const [ax, az] = f[e], [bx, bz] = f[(e + 1) % f.length];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 4) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len;
        const t = Math.max(0, Math.min(len, (cafe.x - ax) * tx + (cafe.z - az) * tz));
        const d = Math.hypot(cafe.x - ax - tx * t, cafe.z - az - tz * t);
        if (best && d >= best.d) continue;
        let nx = -tz, nz = tx;
        if (pointInPolygon(ax + tx * t + nx * 0.3, az + tz * t + nz * 0.3, f)) { nx = -nx; nz = -nz; }
        const px = ax + tx * t, pz = az + tz * t;
        const fx = cafe.face[0] - px, fz = cafe.face[1] - pz, fl = Math.hypot(fx, fz) || 1;
        if ((fx * nx + fz * nz) / fl < 0.5) continue;
        best = { ax: px, az: pz, tx, tz, nx, nz, t, d };
      }
    }
    if (!best || best.d > 25) continue;
    for (let row = 0; row < cafe.rows; row++) {
      for (let k = 0; k < cafe.perRow; k++) {
        const along = (k - (cafe.perRow - 1) / 2) * 2.7 + (row % 2) * 1.2;
        const out = 2.4 + row * 2.6;
        const x = best.ax + best.tx * along + best.nx * out, z = best.az + best.tz * along + best.nz * out;
        if (sites.inBuilding(x, z, 1.0) || blocked(x, z, 0.95)) continue;
        const hh = hash1(ci * 131 + row * 17 + k);
        const kind: PropKind = hh < 0.3 ? 'cafeUmbrella' : hh < 0.7 ? 'cafeRound' : 'cafeSquare';
        const y = env.heightAt(x, z);
        items.push({
          kind, x, y, z, yaw: hash1(ci * 131 + row * 17 + k + 5) * Math.PI * 2,
          color: UMBRELLA_COLORS[Math.floor(hash1(ci * 7 + 1) * UMBRELLA_COLORS.length)], big: true, rule: 'always', h: 0, slot: 0,
          collider: cyl(x, y, z, 0.42, 0.75, false),
        });
      }
    }
  }

  // ---- Telegraph street vendors: stalls with market umbrellas along the kerb ----------------------------------
  {
    const T = TELEGRAPH_VENDORS;
    for (let s = T.s0, i = 0; s <= T.s1; s += T.step, i++) {
      const h = hash1(i * 4241 + 77);
      if (h < 0.3) continue;
      const x0 = T.ax + T.dx * s + T.nx * T.out, z0 = T.az + T.dz * s + T.nz * T.out;
      const sp = spot(x0, z0, 1.0, 0.6);
      if (!sp) continue;
      const [x, z] = sp;
      const y = env.heightAt(x, z);
      // Facing the shop fronts, so shoppers stand between the table and the windows.
      const yaw = Math.atan2(-T.nx, -T.nz);
      items.push({
        kind: hash1(i * 4241 + 79) < 0.5 ? 'vendorA' : 'vendorB', x, y, z, yaw,
        color: VENDOR_COLORS[Math.floor(hash1(i * 4241 + 81) * VENDOR_COLORS.length)], big: true, rule: 'vendor', h: hash1(i * 4241 + 83), slot: i,
        collider: box(x, y, z, yaw, 0.95, 0.4, 0.45, false),
      });
    }
  }

  // ---- banners on campus lamp posts ---------------------------------------------------------------------------
  src.points.lamps.forEach(([x, z], i) => {
    if (!bannerLamp(x, z, i)) return;
    items.push({
      kind: 'banner', x, y: env.heightAt(x, z) - 0.05, z, yaw: hash1(i * 613 + 9) * Math.PI * 2,
      color: LAMP_BANNER_COLORS[Math.floor(hash1(i * 613 + 11) * 2)], big: true, rule: 'always', h: 0, slot: 0,
    });
  });

  // ---- public art ----------------------------------------------------------------------------------------------
  // Named animal sculptures (the campus has many bears) get a generic bronze animal; stone lanterns a lantern;
  // everything else a generic abstract piece. None copies a particular work's form.
  (src.details?.artwork ?? []).forEach((a, i) => {
    // Points at a wall are murals or reliefs, not free-standing pieces; skip them and anything already modelled.
    if (sites.inBuilding(a.x, a.z, 1.6) || blocked(a.x, a.z, 0.8)) return;
    const kind = artKind(a.name, i);
    const cols = ART_COLORS[kind];
    const y = env.heightAt(a.x, a.z);
    const yaw = hash1(i * 389 + 2) * Math.PI * 2;
    items.push({
      kind, x: a.x, y, z: a.z, yaw, color: cols[Math.floor(hash1(i * 389 + 3) * cols.length)], big: true, rule: 'always', h: 0, slot: 0,
      collider: kind === 'artTwist' ? cyl(a.x, y, a.z, 0.75, 0.4) : kind === 'artLantern' ? cyl(a.x, y, a.z, 0.4, 1.9, false)
        : kind === 'artBear' ? box(a.x, y, a.z, yaw, 0.95, 0.3, 0.5) : box(a.x, y, a.z, yaw, 0.65, 0.5, 0.65),
    });
  });

  return items;
}

/** Sculpture model for an OSM artwork: generic animal for bears and big cats, a stone lantern, or abstract. */
export type ArtKind = 'artStack' | 'artRing' | 'artTwist' | 'artOrb' | 'artBear' | 'artLantern';
export function artKind(name: string | undefined, i: number): ArtKind {
  if (name && /bear|grizzl|smilodon|lion|tiger/i.test(name)) return 'artBear';
  if (name && /lantern/i.test(name)) return 'artLantern';
  const kinds = ['artStack', 'artRing', 'artTwist', 'artOrb'] as const;
  return kinds[Math.floor(hash1(i * 389 + 1) * kinds.length)];
}

/** Is a prop shown at this time? */
export function propShown(it: Pick<PropItem, 'rule' | 'h' | 'slot'>, weekday: number, hours: number, day = 0): boolean {
  if (it.rule === 'club') return clubTableOut(weekday, hours, it.h, day);
  if (it.rule === 'bike') return bikeParked(it.h, it.slot, hours);
  if (it.rule === 'vendor') return vendorOut(weekday, hours, it.h);
  return true;
}

// ---------------------------------------------------------------------------------------------------------
// Models (non-indexed, attributes: position, normal, color, aPaint)

type Part = [THREE.BufferGeometry, number, number?];

const lin = (hex: number) => new THREE.Color().setHex(hex);

/** Merges parts (geometry, sRGB colour, paint share) into one non-indexed geometry. */
function model(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], paint: number[] = [];
  for (const [g0, hex, pt] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    const c = lin(hex);
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      col.push(c.r, c.g, c.b);
      paint.push(pt ?? 0);
    }
    if (g !== g0) g.dispose();
    g0.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
};
const cylAt = (r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 8, open = false) => {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
  g.translate(x, y + h / 2, z);
  return g;
};
/** A thin rod from a to b. */
const rod = (a: [number, number, number], b: [number, number, number], r: number, seg = 5) => {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
  g.translate(a[0], a[1], a[2]);
  return g;
};

function binModel(): THREE.BufferGeometry {
  // Round slatted steel bin: alternating slat shades, a domed lid with a dark opening band.
  const parts: Part[] = [];
  const slats = 12;
  for (let i = 0; i < slats; i++) {
    const a = (i / slats) * Math.PI * 2;
    const g = boxAt(0.115, 0.82, 0.03, 0, 0.47, 0.285, 0, 0, 0);
    g.rotateY(a);
    parts.push([g, i % 2 ? 0xffffff : 0xdcdcdc, 1]);
  }
  parts.push([cylAt(0.27, 0.27, 0.06, 0, 0.0, 0, 10), 0x202020]);
  parts.push([cylAt(0.3, 0.3, 0.05, 0, 0.88, 0, 12), 0xe8e8e8, 1]);
  parts.push([cylAt(0.3, 0.22, 0.08, 0, 0.93, 0, 12), 0x1a1a1a]);
  const lid = new THREE.SphereGeometry(0.24, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  lid.scale(1, 0.4, 1);
  lid.translate(0, 1.0, 0);
  parts.push([lid, 0xe8e8e8, 1]);
  return model(parts);
}

function binTrioModel(): THREE.BufferGeometry {
  // A sorting station: landfill (dark grey), recycling (blue), compost (green), each with a lighter lid band.
  const parts: Part[] = [];
  const cols = [0x2b2d30, 0x2d5c9e, 0x3d7a3a];
  cols.forEach((c, i) => {
    const x = (i - 1) * 0.54;
    parts.push([boxAt(0.5, 0.92, 0.52, x, 0.46, 0), c]);
    parts.push([boxAt(0.52, 0.08, 0.54, x, 0.96, 0), c]);
    parts.push([boxAt(0.3, 0.03, 0.02, x, 0.86, 0.27), 0x111111]);
    parts.push([boxAt(0.16, 0.16, 0.01, x, 0.62, 0.265), 0xe8e8e0]);
  });
  return model(parts);
}

function bikeModel(): THREE.BufferGeometry {
  // Wheels along local z (front at +z), frame painted, tyres black, saddle and grips dark, rims grey.
  const parts: Part[] = [];
  const R = 0.34, wb = 0.53;
  for (const z of [-wb, wb]) {
    const tyre = new THREE.TorusGeometry(R, 0.025, 3, 14);
    tyre.rotateY(Math.PI / 2);
    tyre.translate(0, R, z);
    parts.push([tyre, 0x151515]);
    const rim = new THREE.TorusGeometry(R - 0.04, 0.008, 3, 10);
    rim.rotateY(Math.PI / 2);
    rim.translate(0, R, z);
    parts.push([rim, 0x9a9da0]);
    // A few spokes (crossed bars), and the hub.
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI;
      parts.push([rod([0, R + Math.cos(a) * (R - 0.04), z + Math.sin(a) * (R - 0.04)], [0, R - Math.cos(a) * (R - 0.04), z - Math.sin(a) * (R - 0.04)], 0.004, 3), 0xb0b3b6]);
    }
  }
  const bb: [number, number, number] = [0, 0.3, -0.05];
  const seat: [number, number, number] = [0, 0.82, -0.2];
  const head: [number, number, number] = [0, 0.86, 0.36];
  const rear: [number, number, number] = [0, R, -wb];
  const front: [number, number, number] = [0, R, wb];
  for (const [a, b] of [[bb, seat], [bb, head], [seat, head], [bb, rear], [seat, rear]] as [[number, number, number], [number, number, number]][]) {
    parts.push([rod(a, b, 0.02), 0xffffff, 1]);
  }
  parts.push([rod(head, front, 0.016), 0xffffff, 1]);
  parts.push([rod(head, [0, 1.0, 0.33], 0.014), 0x2a2a2a]);
  parts.push([rod([-0.27, 1.0, 0.33], [0.27, 1.0, 0.33], 0.013), 0x2a2a2a]);
  parts.push([rod([0, 0.82, -0.2], [0, 0.9, -0.23], 0.013), 0x9a9da0]);
  parts.push([boxAt(0.13, 0.05, 0.24, 0, 0.92, -0.22), 0x1a1a1a]);
  // Mudguard-free rear rack on some bikes would need a variant; a chainring disc reads at a distance.
  const ring = new THREE.CylinderGeometry(0.09, 0.09, 0.012, 10);
  ring.rotateZ(Math.PI / 2);
  ring.translate(0.04, 0.3, -0.05);
  parts.push([ring, 0x3a3a3a]);
  return model(parts);
}

/** Folding club table with a plain cloth, a banner on the front (painted), chairs behind and a few extras. */
function clubModel(cloth: number, variant: 'A' | 'B' | 'C'): THREE.BufferGeometry {
  const parts: Part[] = [];
  const W = 1.83, D = 0.76, H = 0.74;
  // Cloth over the top, falling to the ground at the front and to ~0.3 m at the sides and back.
  parts.push([boxAt(W + 0.04, 0.02, D + 0.04, 0, H + 0.01, 0), cloth]);
  parts.push([boxAt(W + 0.04, H - 0.02, 0.012, 0, (H - 0.02) / 2 + 0.01, D / 2 + 0.02), cloth]);
  for (const sx of [-1, 1]) parts.push([boxAt(0.012, 0.45, D + 0.04, sx * (W / 2 + 0.02), H - 0.225, 0), cloth]);
  parts.push([boxAt(W + 0.04, 0.4, 0.012, 0, H - 0.2, -D / 2 - 0.02), cloth]);
  // Legs showing under the back.
  for (const sx of [-1, 1]) parts.push([boxAt(0.03, H - 0.4, 0.03, sx * (W / 2 - 0.12), (H - 0.4) / 2, -D / 2 + 0.05), 0x6a6d70]);
  // Banner: painted panel on the front of the cloth with pale "lettering" blocks (no real text).
  const bw = variant === 'B' ? 1.5 : 1.7, bh = 0.5;
  parts.push([boxAt(bw, bh, 0.008, 0, H - 0.04 - bh / 2, D / 2 + 0.032), 0xffffff, 1]);
  const words = variant === 'A' ? [0.42, 0.3, 0.5] : variant === 'B' ? [0.5, 0.36] : [0.3, 0.46, 0.28];
  let x = -words.reduce((s, w) => s + w + 0.08, -0.08) / 2;
  for (const w of words) {
    parts.push([boxAt(w, 0.1, 0.006, x + w / 2, H - 0.04 - bh / 2 + 0.04, D / 2 + 0.038), 0xf4f1e8]);
    x += w + 0.08;
  }
  parts.push([boxAt(bw * 0.6, 0.04, 0.006, 0, H - 0.04 - bh / 2 - 0.12, D / 2 + 0.038), 0xf4f1e8]);
  // On the table: flyer piles, a clipboard, a tri-fold board (B), a bowl of sweets.
  parts.push([boxAt(0.22, 0.03, 0.28, -0.55, H + 0.035, 0.12), 0xf2f0ea]);
  parts.push([boxAt(0.22, 0.05, 0.28, -0.28, H + 0.045, 0.14), 0xe8d7a0]);
  parts.push([boxAt(0.24, 0.015, 0.32, 0.5, H + 0.03, 0.1, 0, 0.3), 0x8a6a44]);
  if (variant === 'B') {
    parts.push([boxAt(0.5, 0.6, 0.01, 0.1, H + 0.32, -0.15), 0xf4f1e8]);
    for (const sx of [-1, 1]) parts.push([boxAt(0.3, 0.6, 0.01, 0.1 + sx * 0.38, H + 0.32, -0.08, 0, -sx * 0.5), 0xffffff, 1]);
  } else {
    const bowl = new THREE.CylinderGeometry(0.11, 0.07, 0.07, 10);
    bowl.translate(0.15, H + 0.055, 0.15);
    parts.push([bowl, 0xffffff, 1]);
  }
  // Folding chairs behind (seat, back, legs).
  const chairs = variant === 'B' ? [-0.45, 0.45] : [0.2];
  for (const cx of chairs) {
    const cz = -D / 2 - 0.45;
    parts.push([boxAt(0.42, 0.03, 0.4, cx, 0.45, cz), 0x3a3d40]);
    parts.push([boxAt(0.42, 0.3, 0.025, cx, 0.72, cz - 0.21, -0.1), 0x3a3d40]);
    for (const sx of [-1, 1]) {
      parts.push([rod([cx + sx * 0.19, 0, cz + 0.18], [cx + sx * 0.19, 0.86, cz - 0.22], 0.012, 4), 0x8a8d90]);
      parts.push([rod([cx + sx * 0.19, 0, cz - 0.2], [cx + sx * 0.19, 0.45, cz + 0.12], 0.012, 4), 0x8a8d90]);
    }
  }
  if (variant === 'C') {
    // A-frame sign in front, painted to match the banner, with a pale panel.
    const ax = -0.7, az = D / 2 + 0.75;
    // Two boards leaning together at the top (an A seen from the side).
    for (const s of [-1, 1]) {
      parts.push([boxAt(0.5, 0.82, 0.02, ax, 0.4, az + s * 0.1, -s * 0.24), 0xffffff, 1]);
      parts.push([boxAt(0.36, 0.5, 0.01, ax, 0.44, az + s * 0.113, -s * 0.24), 0xf4f1e8]);
    }
  }
  return model(parts);
}

function cafeModel(kind: 'round' | 'umbrella' | 'square'): THREE.BufferGeometry {
  const parts: Part[] = [];
  const metal = 0x2c3a30;
  const H = 0.73;
  if (kind === 'square') {
    parts.push([boxAt(0.7, 0.03, 0.7, 0, H, 0), 0x8a8f8c]);
  } else {
    parts.push([cylAt(0.38, 0.38, 0.03, 0, H - 0.015, 0, 16), 0x9aa09c]);
  }
  parts.push([cylAt(0.03, 0.03, H - 0.02, 0, 0, 0, 6, true), metal]);
  parts.push([cylAt(0.26, 0.22, 0.03, 0, 0, 0, 10), metal]);
  const n = kind === 'square' ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (kind === 'square' ? Math.PI / 2 : 0.4);
    const r = 0.62;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    // Chair facing the table: seat, back on the far side, four thin legs.
    const yaw = Math.atan2(cx, cz);
    const seat = boxAt(0.42, 0.03, 0.42, 0, 0.46, 0);
    seat.rotateY(yaw); seat.translate(cx, 0, cz);
    parts.push([seat, metal]);
    const back = boxAt(0.42, 0.36, 0.03, 0, 0.66, 0.2, -0.12);
    back.rotateY(yaw); back.translate(cx, 0, cz);
    parts.push([back, metal]);
    for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      const leg = cylAt(0.012, 0.012, 0.46, lx, 0, lz, 4, true);
      leg.rotateY(yaw); leg.translate(cx, 0, cz);
      parts.push([leg, metal]);
    }
  }
  if (kind === 'umbrella') {
    parts.push([cylAt(0.022, 0.022, 2.2, 0, H, 0, 6, true), 0xd8d4c8]);
    const canopy = new THREE.ConeGeometry(1.15, 0.45, 8, 1, true);
    canopy.translate(0, H + 2.05, 0);
    parts.push([canopy, 0xffffff, 1]);
    const under = new THREE.ConeGeometry(1.15, 0.45, 8, 1, true);
    under.scale(-1, 1, 1);
    under.translate(0, H + 2.05, 0);
    parts.push([under, 0xd0d0d0, 1]);
  } else {
    // Cups on the table.
    parts.push([cylAt(0.04, 0.045, 0.1, 0.12, H + 0.015, 0.05, 8), 0xf2efe8]);
  }
  return model(parts);
}

function kioskModel(): THREE.BufferGeometry {
  // Flyer column: a drum papered with overlapping flyers in many colours, a dark cap and foot.
  const parts: Part[] = [];
  const flyer = [0xf2e8c8, 0xf2b9c4, 0xbfe0f2, 0xf5e26a, 0xc8f0b0, 0xffffff, 0xf0a868, 0xd8c8f0];
  parts.push([cylAt(0.46, 0.46, 2.3, 0, 0.12, 0, 16), 0x3c4a3e]);
  parts.push([cylAt(0.52, 0.52, 0.14, 0, 0, 0, 16), 0x2a2f2b]);
  const cap = new THREE.ConeGeometry(0.58, 0.32, 16);
  cap.translate(0, 2.58, 0);
  parts.push([cap, 0x2a2f2b]);
  parts.push([cylAt(0.56, 0.56, 0.08, 0, 2.38, 0, 16), 0x2a2f2b]);
  let k = 0;
  for (let row = 0; row < 6; row++) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + row * 0.37 + hash1(k * 3 + 1) * 0.2;
      const w = 0.2 + hash1(k * 3 + 2) * 0.12, h = 0.24 + hash1(k * 3 + 3) * 0.12;
      const g = boxAt(w, h, 0.006, 0, 0.35 + row * 0.33 + hash1(k + 9) * 0.06, 0.465);
      g.rotateY(a);
      parts.push([g, flyer[Math.floor(hash1(k * 7 + 5) * flyer.length)]]);
      k++;
    }
  }
  return model(parts);
}

function newsBoxesModel(): THREE.BufferGeometry {
  const parts: Part[] = [];
  const cols = [0xb03028, 0x2a5aa0, 0xe8e4da, 0xd9a92a];
  cols.forEach((c, i) => {
    const x = (i - 1.5) * 0.48;
    parts.push([boxAt(0.42, 0.62, 0.38, x, 0.55, 0), c]);
    parts.push([boxAt(0.32, 0.22, 0.01, x, 0.72, 0.195), 0xcfd8dc]);
    parts.push([boxAt(0.36, 0.24, 0.32, x, 0.12, 0), 0x2a2a2a]);
  });
  return model(parts);
}

/** Abstract sculptures on granite plinths. Generic forms (no real artwork's shape). */
function artModel(kind: 'artStack' | 'artRing' | 'artTwist' | 'artOrb'): THREE.BufferGeometry {
  const parts: Part[] = [];
  const granite = 0xb8b2a6;
  if (kind === 'artTwist') {
    parts.push([cylAt(0.75, 0.75, 0.4, 0, 0, 0, 16), granite]);
    for (let i = 0; i < 9; i++) {
      const g = boxAt(0.7 - i * 0.03, 0.26, 0.24, 0, 0.53 + i * 0.27, 0);
      g.rotateY(i * 0.24);
      parts.push([g, 0xffffff, 1]);
    }
    return model(parts);
  }
  parts.push([boxAt(1.2, 1.0, 1.2, 0, 0.5, 0), granite]);
  parts.push([boxAt(1.3, 0.06, 1.3, 0, 1.0, 0), 0xc8c2b6]);
  if (kind === 'artStack') {
    const blocks: [number, number, number, number, number, number][] = [[0.8, 0.45, 0.6, 0.05, 0, 0.1], [0.6, 0.4, 0.55, -0.12, 0.45, -0.05], [0.5, 0.55, 0.4, 0.1, 0.85, 0.08], [0.32, 0.3, 0.32, -0.05, 1.4, -0.02]];
    for (const [w, h, d, x, y, z] of blocks) {
      const g = boxAt(w, h, d, x, 1.03 + y + h / 2, z);
      g.rotateY(y * 0.6);
      parts.push([g, 0xffffff, 1]);
    }
  } else if (kind === 'artRing') {
    const ring = new THREE.TorusGeometry(0.75, 0.14, 8, 28);
    ring.translate(0, 1.03 + 0.75 + 0.12, 0);
    parts.push([ring, 0xffffff, 1]);
    parts.push([boxAt(0.3, 0.14, 0.3, 0, 1.1, 0), 0xffffff, 1]);
  } else {
    parts.push([cylAt(0.12, 0.08, 0.9, 0, 1.03, 0, 10), 0xffffff, 1]);
    const orb = new THREE.IcosahedronGeometry(0.42, 2);
    orb.translate(0, 1.03 + 0.9 + 0.38, 0);
    parts.push([orb, 0xffffff, 1]);
  }
  return model(parts);
}

/** A generic standing four-legged animal in bronze (painted) on a low granite plinth, ~1.5 m long. */
function bearModel(): THREE.BufferGeometry {
  const parts: Part[] = [];
  const P = 0.55;
  parts.push([boxAt(1.9, P, 1.0, 0, P / 2, 0), 0xb8b2a6]);
  parts.push([boxAt(2.0, 0.05, 1.1, 0, P, 0), 0xc8c2b6]);
  const blob = (rx: number, ry: number, rz: number, x: number, y: number, z: number, d = 1) => {
    const g = new THREE.IcosahedronGeometry(1, d);
    g.scale(rx, ry, rz);
    g.translate(x, y, z);
    return g;
  };
  const y0 = P + 0.05;
  // Body (heavier at the shoulder hump), head, snout, ears, four legs.
  parts.push([blob(0.68, 0.38, 0.34, 0, y0 + 0.72, 0), 0xffffff, 1]);
  parts.push([blob(0.32, 0.3, 0.3, 0.32, y0 + 0.86, 0), 0xffffff, 1]);
  parts.push([blob(0.2, 0.19, 0.18, 0.82, y0 + 0.78, 0), 0xffffff, 1]);
  parts.push([blob(0.12, 0.08, 0.08, 1.0, y0 + 0.73, 0, 0), 0xffffff, 1]);
  for (const s of [-1, 1]) parts.push([blob(0.06, 0.07, 0.04, 0.78, y0 + 0.97, s * 0.11, 0), 0xffffff, 1]);
  for (const [x, z] of [[0.42, 0.17], [0.42, -0.17], [-0.42, 0.17], [-0.42, -0.17]]) {
    parts.push([cylAt(0.1, 0.12, 0.62, x, y0, z, 7), 0xffffff, 1]);
    parts.push([blob(0.13, 0.05, 0.11, x + 0.04, y0 + 0.03, z, 0), 0xffffff, 1]);
  }
  return model(parts);
}

/** A stone garden lantern: base, post, light box with openings, wide cap and finial (granite grey). */
function lanternModel(): THREE.BufferGeometry {
  const parts: Part[] = [];
  const stone = 0x9d978c, dark = 0x2e2b27;
  parts.push([cylAt(0.42, 0.38, 0.22, 0, 0, 0, 6), stone]);
  parts.push([cylAt(0.13, 0.13, 0.75, 0, 0.22, 0, 6), stone]);
  parts.push([cylAt(0.3, 0.36, 0.16, 0, 0.97, 0, 6), stone]);
  parts.push([cylAt(0.26, 0.26, 0.36, 0, 1.13, 0, 6), stone]);
  for (let k = 0; k < 3; k++) {
    const g = boxAt(0.16, 0.2, 0.03, 0, 1.31, 0.255);
    g.rotateY((k / 3) * Math.PI * 2);
    parts.push([g, dark]);
  }
  const cap = new THREE.ConeGeometry(0.55, 0.32, 6);
  cap.translate(0, 1.65, 0);
  parts.push([cap, stone]);
  parts.push([cylAt(0.06, 0.06, 0.12, 0, 1.81, 0, 6), stone]);
  const top = new THREE.SphereGeometry(0.09, 6, 4);
  top.translate(0, 1.98, 0);
  parts.push([top, stone]);
  return model(parts);
}

/**
 * Street-vendor stall: a folding table under a market umbrella (painted), with goods (A: jewellery trays and a
 * rack of tie-dye shirts; B: stacked prints and stickers on a board), a stool and a crate behind.
 */
function vendorModel(variant: 'A' | 'B'): THREE.BufferGeometry {
  const parts: Part[] = [];
  const W = 1.8, D = 0.75, H = 0.74;
  const cloth = variant === 'A' ? 0x2b2b30 : 0x6b2f2a;
  parts.push([boxAt(W + 0.04, 0.02, D + 0.04, 0, H + 0.01, 0), cloth]);
  parts.push([boxAt(W + 0.04, H - 0.1, 0.012, 0, (H - 0.1) / 2 + 0.1, D / 2 + 0.02), cloth]);
  for (const sx of [-1, 1]) parts.push([boxAt(0.03, H, 0.03, sx * (W / 2 - 0.08), H / 2, -D / 2 + 0.06), 0x6a6d70]);
  const goods = [0xd8662a, 0x2f6db0, 0xe0b53a, 0x2e8a6a, 0xc8402e, 0x7a3d8f, 0xf2efe8, 0x23345e];
  if (variant === 'A') {
    // Jewellery trays: dark velvet with bright dots of beads.
    for (let t = 0; t < 3; t++) {
      const tx = -0.6 + t * 0.6;
      parts.push([boxAt(0.5, 0.04, 0.4, tx, H + 0.04, 0.12), 0x1d1f3a]);
      for (let k = 0; k < 6; k++) parts.push([boxAt(0.05, 0.02, 0.05, tx - 0.18 + (k % 3) * 0.18, H + 0.07, 0.02 + Math.floor(k / 3) * 0.2), goods[(t * 3 + k) % goods.length]]);
    }
    // Tie-dye shirts on a rack at the side: hanging panels in bright mixes.
    const rx = W / 2 + 0.45;
    for (const sz of [-1, 1]) parts.push([rod([rx, 0, sz * 0.4], [rx, 1.75, sz * 0.4], 0.015, 4), 0x8a8d90]);
    parts.push([rod([rx, 1.75, -0.42], [rx, 1.75, 0.42], 0.015, 4), 0x8a8d90]);
    for (let k = 0; k < 5; k++) {
      const z = -0.32 + k * 0.16;
      parts.push([boxAt(0.5, 0.62, 0.02, rx, 1.38, z, 0, Math.PI / 2), goods[(k * 3 + 1) % goods.length]]);
      parts.push([boxAt(0.3, 0.2, 0.022, rx, 1.42, z, 0, Math.PI / 2), goods[(k * 5 + 4) % goods.length]]);
    }
  } else {
    // Prints in a browse bin, a tilted board of stickers and badges.
    parts.push([boxAt(0.7, 0.22, 0.45, -0.45, H + 0.12, 0.05), 0x8a6a44]);
    for (let k = 0; k < 5; k++) parts.push([boxAt(0.62, 0.3, 0.01, -0.45, H + 0.2, -0.1 + k * 0.07, -0.25), goods[k % goods.length]]);
    parts.push([boxAt(0.8, 0.55, 0.03, 0.45, H + 0.3, -0.05, -0.5), 0xe8e4da]);
    for (let k = 0; k < 12; k++) parts.push([boxAt(0.1, 0.1, 0.01, 0.2 + (k % 4) * 0.17, H + 0.18 + Math.floor(k / 4) * 0.12, 0.0 + Math.floor(k / 4) * 0.055, -0.5), goods[(k * 7) % goods.length]]);
  }
  // Umbrella: a pole through the table and a wide eight-panel canopy (painted).
  parts.push([cylAt(0.025, 0.025, 2.4, -0.1, 0, -0.1, 6, true), 0xd8d4c8]);
  const canopy = new THREE.ConeGeometry(1.35, 0.5, 8, 1, true);
  canopy.translate(-0.1, 2.35, -0.1);
  parts.push([canopy, 0xffffff, 1]);
  const under = new THREE.ConeGeometry(1.35, 0.5, 8, 1, true);
  under.scale(-1, 1, 1);
  under.translate(-0.1, 2.35, -0.1);
  parts.push([under, 0xc8c8c8, 1]);
  // Stool and a crate behind the table.
  parts.push([cylAt(0.17, 0.17, 0.04, 0.3, 0.6, -D / 2 - 0.45, 10), 0x3a3d40]);
  parts.push([cylAt(0.02, 0.02, 0.6, 0.3, 0, -D / 2 - 0.45, 4, true), 0x8a8d90]);
  parts.push([boxAt(0.5, 0.32, 0.36, -0.5, 0.16, -D / 2 - 0.4), 0x2a5aa0]);
  return model(parts);
}

/** A pair of plain cloth banners on brackets either side of a lamp post (painted Berkeley blue or gold). */
function bannerModel(): THREE.BufferGeometry {
  const parts: Part[] = [];
  const y0 = 2.35, y1 = 3.55;
  for (const sx of [-1, 1]) {
    parts.push([rod([sx * 0.06, y1 + 0.05, 0], [sx * 0.62, y1 + 0.05, 0], 0.014, 4), 0x1e2124]);
    parts.push([rod([sx * 0.06, y0 + 0.05, 0], [sx * 0.62, y0 + 0.05, 0], 0.014, 4), 0x1e2124]);
    // The cloth, a hair off the brackets, with a pale band near the foot (no lettering).
    parts.push([boxAt(0.52, y1 - y0, 0.012, sx * 0.36, (y0 + y1) / 2, 0), 0xffffff, 1]);
    parts.push([boxAt(0.52, 0.07, 0.014, sx * 0.36, y0 + 0.2, 0), 0xf1ece0]);
  }
  return model(parts);
}

export function propModels(): Record<PropKind, THREE.BufferGeometry> {
  return {
    bin: binModel(), binTrio: binTrioModel(), bike: bikeModel(),
    clubA: clubModel(0x1c1c1e, 'A'), clubB: clubModel(0x1f2f57, 'B'), clubC: clubModel(0xe9e6de, 'C'),
    cafeRound: cafeModel('round'), cafeUmbrella: cafeModel('umbrella'), cafeSquare: cafeModel('square'),
    kiosk: kioskModel(), newsBoxes: newsBoxesModel(),
    artStack: artModel('artStack'), artRing: artModel('artRing'), artTwist: artModel('artTwist'), artOrb: artModel('artOrb'),
    artBear: bearModel(), artLantern: lanternModel(),
    vendorA: vendorModel('A'), vendorB: vendorModel('B'), banner: bannerModel(),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Shader: paint, distance shrink (radius per instance in the batch colour's alpha), night lamp pools.

const VERT_PARS = /* glsl */ `
attribute float aPaint;
varying vec3 vWPosQ;
`;
const VERT = /* glsl */ `
#include <begin_vertex>
#ifdef USE_BATCHING
{
  vec3 ip = vec3(batchingMatrix[3][0], batchingMatrix[3][1], batchingMatrix[3][2]);
  float farQ = 60.0;
  #ifdef USE_BATCHING_COLOR
    farQ = getBatchingColor( getIndirectIndex( gl_DrawID ) ).a;
  #endif
  transformed *= 1.0 - smoothstep(farQ * 0.82, farQ, length(ip - cameraPosition));
}
#endif
`;
const VERT_END = /* glsl */ `
#include <project_vertex>
#ifdef USE_BATCHING
vWPosQ = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).xyz;
#else
vWPosQ = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
`;
const FRAG_PARS = /* glsl */ `
uniform sampler2D uLampMapQ;
uniform vec4 uLampRectQ;
uniform float uNightQ;
varying vec3 vWPosQ;
${NOISE_GLSL}
`;
const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
// A little grime and variation so painted surfaces don't read as flat plastic.
diffuseColor.rgb *= 0.93 + 0.1 * wNoise(vWPosQ.xz * 3.1 + vWPosQ.y * 2.3);
`;

function propMaterial(shared: SharedUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.12 });
  mat.name = 'campus props';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uLampMapQ = shared.uLampMap;
    s.uniforms.uLampRectQ = shared.uLampRect;
    s.uniforms.uNightQ = shared.env.uNight;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <color_vertex>', PAINT_COLOR_VERTEX)
      .replace('#include <begin_vertex>', VERT)
      .replace('#include <project_vertex>', VERT_END);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', LAMP_EMIT('Q', 'vWPosQ'));
  };
  mat.customProgramCacheKey = () => 'campus-props-v1';
  return mat;
}

// ---------------------------------------------------------------------------------------------------------
// Runtime

export interface CampusPropsView {
  group: THREE.Group;
  /** weekday: 0 = Sunday; day: a day number (varies which club spots are used). */
  update(camera: THREE.Camera, tier: WorldTier, hours: number, weekday: number, day?: number, force?: boolean): void;
  stats(): { items: number; shown: number; bins: number; bikes: number; clubTables: number; cafeSets: number; art: number; colliders: number };
  dispose(): void;
}

export interface CampusPropsOptions extends PropEnv {
  addCollider?(c: Collider): number;
  removeCollider?(handle: number): void;
}

const CONE_PAD = (14 * Math.PI) / 180;
const TURN_RECULL = Math.cos((7 * Math.PI) / 180);
/** Props this close are shown whichever way the camera looks (their shadows can fall into view). */
const SHADOW_REACH = 25;
/** Big props are drawn this much further than small ones. */
export const BIG_SHARE = 1.6;

export function createCampusProps(src: PropSource, shared: SharedUniforms, opts: CampusPropsOptions): CampusPropsView {
  const group = new THREE.Group();
  group.name = 'campus props';
  const geos = propModels();
  const material = propMaterial(shared);
  let mesh: THREE.BatchedMesh | null = null;
  let items: PropItem[] = [];
  let ids: number[] = [];
  let shown: Uint8Array = new Uint8Array(0);
  let timeOk: Uint8Array = new Uint8Array(0);
  const handles: (number | null)[] = [];
  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const lastFwd = new THREE.Vector3();
  const cone = makeCone();
  let lastKey = '';
  let lastFar = -1;
  let shownCount = 0;

  function build() {
    items = planCampusProps(src, opts);
    const kinds = Object.keys(geos) as PropKind[];
    let verts = 0;
    for (const k of kinds) verts += geos[k].getAttribute('position').count;
    mesh = new THREE.BatchedMesh(Math.max(1, items.length), verts, 0, material);
    mesh.name = 'campus props';
    mesh.frustumCulled = false;
    mesh.perObjectFrustumCulled = false;
    mesh.sortObjects = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const gid = {} as Record<PropKind, number>;
    for (const k of kinds) gid[k] = mesh.addGeometry(geos[k]);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const c4 = new THREE.Vector4();
    const col = new THREE.Color();
    ids = items.map((it) => {
      const id = mesh!.addInstance(gid[it.kind]);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, it.yaw);
      mesh!.setMatrixAt(id, m4.compose(p.set(it.x, it.y - 0.02, it.z), q, one));
      col.setHex(it.color);
      mesh!.setColorAt(id, c4.set(col.r, col.g, col.b, 60));
      mesh!.setVisibleAt(id, false);
      return id;
    });
    shown = new Uint8Array(items.length);
    timeOk = new Uint8Array(items.length);
    for (let i = 0; i < items.length; i++) handles.push(null);
    group.add(mesh);
  }

  /** Writes each instance's fade radius into its batch colour alpha. */
  function setRadii(t: WorldTier) {
    if (!mesh) return;
    const tex = (mesh as unknown as { _colorsTexture: THREE.DataTexture | null })._colorsTexture;
    if (!tex) return;
    const data = tex.image.data as Float32Array;
    items.forEach((it, i) => { data[ids[i] * 4 + 3] = it.big ? t.smallPropFar * BIG_SHARE : t.smallPropFar; });
    tex.needsUpdate = true;
  }

  return {
    group,
    update(camera, t, hours, weekday, day = 0, force = false) {
      if (!mesh) build();
      const m = mesh!;
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(fwd);
      if (t.smallPropFar !== lastFar) { setRadii(t); force = true; }
      // Time state: club tables and bikes change through the day (checked every few game minutes).
      const key = `${weekday}:${day}:${Math.floor(hours * 20)}`;
      if (key !== lastKey) {
        lastKey = key;
        force = true;
        items.forEach((it, i) => {
          const ok = propShown(it, weekday, hours, day) ? 1 : 0;
          timeOk[i] = ok;
          // Colliders follow the time rule (club tables come and go).
          if (it.collider && opts.addCollider) {
            if (ok && handles[i] === null) handles[i] = opts.addCollider(it.collider);
            else if (!ok && handles[i] !== null) { opts.removeCollider?.(handles[i]!); handles[i] = null; }
          }
        });
      }
      if (!force && camPos.distanceToSquared(last) < 8 * 8 && fwd.dot(lastFwd) > TURN_RECULL) return;
      last.copy(camPos);
      lastFwd.copy(fwd);
      lastFar = t.smallPropFar;
      const persp = camera as THREE.PerspectiveCamera;
      const half = persp.isPerspectiveCamera ? frustumHalfAngle(persp.fov, persp.aspect) : Math.PI / 2;
      setCone(cone, camPos.x, camPos.y, camPos.z, fwd.x, fwd.y, fwd.z, half + CONE_PAD);
      const small2 = t.smallPropFar ** 2, big2 = (t.smallPropFar * BIG_SHARE) ** 2, reach2 = SHADOW_REACH ** 2;
      shownCount = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        let want = timeOk[i] === 1;
        if (want) {
          const dx = it.x - camPos.x, dy = it.y - camPos.y, dz = it.z - camPos.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          want = d2 < (it.big ? big2 : small2) && (d2 < reach2 || sphereInCone(cone, it.x, it.y + 1, it.z, it.big ? 2.5 : 1.5));
        }
        if ((want ? 1 : 0) !== shown[i]) { shown[i] = want ? 1 : 0; m.setVisibleAt(ids[i], want); }
        if (want) shownCount++;
      }
      m.visible = shownCount > 0;
    },
    stats() {
      const count = (f: (it: PropItem) => boolean) => items.filter(f).length;
      return {
        items: items.length, shown: shownCount,
        bins: count((it) => it.kind === 'bin' || it.kind === 'binTrio'),
        bikes: count((it) => it.kind === 'bike'),
        clubTables: count((it) => it.rule === 'club'),
        cafeSets: count((it) => it.kind.startsWith('cafe')),
        art: count((it) => it.kind.startsWith('art')),
        colliders: handles.filter((h) => h !== null).length,
      };
    },
    dispose() {
      for (const h of handles) if (h !== null) opts.removeCollider?.(h);
      mesh?.dispose();
      for (const g of Object.values(geos)) g.dispose();
      material.dispose();
    },
  };
}
