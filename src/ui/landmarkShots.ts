/**
 * Title-flyover shots from the landmarks' own hand-picked views (the angles of well-known photos): a slow
 * push-in with a slight sideways drift. Each shot is labelled with the matching place.
 */
import type { Place, World } from '../data/types';
import type { Landmark, LandmarkView } from '../landmarks/types';
import { clearanceMap, liftedLocal, type CamPose, type Path, type Shot } from './flyover';

/** The title sequence: [landmark id, view name]. Missing entries are skipped. */
export const TITLE_SEQUENCE: [string, string][] = [
  ['campanile', 'from Memorial Glade'],
  ['sather-gate', 'Sather Gate from Sproul Plaza'],
  ['wheeler-hall', 'Wheeler from the south plaza'],
  ['big-c', 'from the Big C looking west over campus to the Bay and SF at golden hour'],
  ['memorial-stadium', 'stadium from the hill above'],
  ['hearst-mining', 'Hearst Mining from Mining Circle'],
  ['doe-library', 'Memorial Glade looking south at Doe with the Campanile'],
  ['greek-theatre', 'Greek Theatre stage from the seats'],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The place a landmark shot should be labelled with: same name, else the nearest place to the view target. */
export function placeFor(world: World, lm: Landmark, view: LandmarkView): Place | undefined {
  const names = [lm.name, ...lm.replaces].map(norm);
  const byName = world.places.find((p) => names.some((n) => n && (norm(p.name) === n || norm(p.name).includes(n) || n.includes(norm(p.name)))));
  if (byName) return byName;
  const [tx, , tz] = view.target;
  let best: Place | undefined, bd = 90;
  for (const p of world.places) {
    const d = Math.hypot(p.center[0] - tx, p.center[1] - tz);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** A slow push-in (8% of the way toward the target) with a small sideways drift, eased. */
export function viewShot(view: LandmarkView, duration: number, place?: Place): Shot {
  const [px, py, pz] = view.pos, [tx, ty, tz] = view.target;
  const dx = tx - px, dz = tz - pz;
  const len = Math.hypot(dx, dz) || 1;
  const sx = -dz / len, sz = dx / len; // sideways, horizontal
  const drift = Math.min(6, len * 0.04);
  return {
    place,
    duration,
    pose(t: number, out: CamPose) {
      const u = Math.min(1, Math.max(0, t / duration));
      const e = u * u * (3 - 2 * u);
      const k = 0.08 * e, s = drift * (e - 0.5);
      out.pos[0] = px + (tx - px) * k + sx * s;
      out.pos[1] = py + (ty - py) * k;
      out.pos[2] = pz + (tz - pz) * k + sz * s;
      out.look[0] = tx; out.look[1] = ty; out.look[2] = tz;
    },
  };
}

export function landmarkShots(world: World, landmarks: Landmark[], sequence = TITLE_SEQUENCE, duration = 9): Shot[] {
  const shots: Shot[] = [];
  for (const [id, name] of sequence) {
    const lm = landmarks.find((l) => l.id === id);
    const view = lm?.views?.find((v) => v.name === name);
    if (!lm || !view) continue;
    shots.push(viewShot(view, duration, placeFor(world, lm, view)));
  }
  return shots;
}

// Golden-hour flyovers (photo mode) ---------------------------------------------------------------------

/** Golden hour in late autumn Berkeley: low warm sun over the Bay. */
export const GOLDEN_HOURS = 16 + 22 / 60;

export interface Flyover {
  id: 'glade-campanile' | 'bigc-bay';
  label: string;
  /** Time of day it is shot at. */
  hours: number;
  shot: Shot;
}

const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };

/**
 * Two camera moves made for clips, both at golden hour:
 * - Glade to Campanile: low over the lawn of Memorial Glade, rising toward the tower and tilting up to the
 *   belfry as it closes in.
 * - Big C to the Bay: from just over the Big C on Charter Hill, drifting out west over the hillside with the
 *   campus below and the Bay and the low sun ahead.
 * Each is lifted as a whole only as far as needed to clear the ground, roofs and crowns under its path.
 */
export function goldenFlyovers(world: World): Flyover[] {
  const clearAt = clearanceMap(world);
  const g = (x: number, z: number) => { const y = world.heightAt(x, z); return Number.isFinite(y) ? y : 0; };
  const out: Flyover[] = [];

  {
    const g0 = g(0, 0);
    const cx = -60, cz = -110;
    const l = Math.hypot(cx, cz), ux = cx / l, uz = cz / l;
    const sx = cx + ux * 55, sz = cz + uz * 55, ex = cx - ux * 10, ez = cz - uz * 10;
    const px = -uz, pz = ux; // sideways
    const dur = 15;
    const path: Path = (t, o: CamPose) => {
      const e = ease(t / dur);
      const side = 9 * Math.sin(Math.PI * e);
      const x = sx + (ex - sx) * e + px * side, z = sz + (ez - sz) * e + pz * side;
      o.pos[0] = x; o.pos[2] = z;
      o.pos[1] = g(x, z) * (1 - e) + g0 * e + 2.2 + 24 * e * e;
      o.look[0] = 0; o.look[2] = 0;
      o.look[1] = g0 + 34 + 30 * e;
    };
    out.push({ id: 'glade-campanile', label: 'Glade to Campanile', hours: GOLDEN_HOURS, shot: { duration: dur, pose: liftedLocal(path, dur, clearAt, 2.5) } });
  }

  {
    const bx = 720, bz = -285;
    const gb = g(bx, bz), gc = g(0, 0);
    const dur = 16;
    const path: Path = (t, o: CamPose) => {
      const e = ease(t / dur);
      const x = bx + 25 - 230 * e, z = bz + 4 + 40 * e;
      o.pos[0] = x; o.pos[2] = z;
      o.pos[1] = Math.max(gb + 7 + 10 * e, g(x, z) + 7);
      // Out over the campus to the Bay: the horizon a little above centre.
      o.look[0] = x - 3000; o.look[2] = z + 120;
      o.look[1] = gc - 150 + 40 * e;
    };
    out.push({ id: 'bigc-bay', label: 'Big C to the Bay', hours: GOLDEN_HOURS, shot: { duration: dur, pose: liftedLocal(path, dur, clearAt, 4) } });
  }
  return out;
}
