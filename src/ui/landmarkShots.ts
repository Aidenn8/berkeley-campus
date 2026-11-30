/**
 * Title-flyover shots from the landmarks' own hand-picked views (the angles of well-known photos): a slow
 * push-in with a slight sideways drift. Each shot is labelled with the matching place.
 */
import type { Place, World } from '../data/types';
import type { Landmark, LandmarkView } from '../landmarks/types';
import type { CamPose, Shot } from './flyover';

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
