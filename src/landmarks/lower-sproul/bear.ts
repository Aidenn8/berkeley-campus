/**
 * The golden bear on its column at the north end of the plaza stage, walking toward the Student Union: an old gilt bronze about 2.9 m from the
 * stretched hind foot to the nose and 1.4 m high, measured against the slab on photos (the campus's bear tour; Flickr and Commons, all four sides).
 * An own plain model in that pose, not a copy of the sculptor's surface.
 */
import * as THREE from 'three';
import { figure, type Limb } from '../halls/figure';
import type { Model, Solids } from '../south/model';

/** Height of the column with its slab. */
export const COLUMN = 7.2;
const PLATE = 0.08;

// x forward, y up from the plate, z to the bear's right
const L = (a: Limb['a'], ra: number, b: Limb['b'], rb: number, soft?: number): Limb => ({ a, b, ra, rb, soft });
const LIMBS: Limb[] = [
  L([-0.62, 1.06, 0], 0.34, [0.4, 1.08, 0], 0.33), L([-0.15, 0.99, 0], 0.3, [0.3, 0.97, 0], 0.29), L([0.2, 1.3, 0], 0.16, [0.48, 1.26, 0], 0.2, 0.16), // trunk, belly, hump
  L([0.58, 1.13, 0], 0.29, [1.06, 1.0, 0.02], 0.2, 0.14), L([1.12, 1.01, 0.03], 0.19, [1.26, 0.99, 0.05], 0.16), // neck, head
  L([1.28, 0.99, 0.05], 0.115, [1.58, 0.99, 0.09], 0.068, 0.06), L([1.26, 0.88, 0.05], 0.07, [1.5, 0.85, 0.08], 0.042, 0.02), // muzzle, jaw
  L([1.05, 1.15, 0.13], 0.06, [1.03, 1.26, 0.16], 0.045, 0.03), L([1.06, 1.15, -0.1], 0.06, [1.04, 1.26, -0.13], 0.045, 0.03), L([-0.94, 1.12, 0], 0.07, [-1.02, 0.92, 0], 0.045, 0.05), // ears, tail
  L([-0.62, 1.0, 0.18], 0.27, [-0.5, 0.56, 0.25], 0.18), L([-0.5, 0.56, 0.25], 0.18, [-0.46, 0.14, 0.25], 0.11), L([-0.44, 0.08, 0.25], 0.085, [-0.22, 0.07, 0.25], 0.085, 0.05), // right hind leg, under the body
  L([-0.68, 0.98, -0.18], 0.27, [-0.86, 0.54, -0.24], 0.17), L([-0.86, 0.54, -0.24], 0.17, [-1.2, 0.26, -0.24], 0.09), L([-1.22, 0.24, -0.24], 0.085, [-1.06, 0.07, -0.24], 0.08, 0.05), // left one, stretched back
  L([0.46, 1.04, -0.19], 0.23, [0.4, 0.6, -0.25], 0.16), L([0.4, 0.6, -0.25], 0.16, [0.46, 0.14, -0.25], 0.1), L([0.48, 0.08, -0.25], 0.085, [0.7, 0.07, -0.25], 0.08, 0.05), // left foreleg, upright
  L([0.5, 1.04, 0.19], 0.23, [0.74, 0.6, 0.27], 0.16), L([0.74, 0.6, 0.27], 0.16, [1.18, 0.3, 0.27], 0.1), L([1.2, 0.27, 0.27], 0.092, [1.42, 0.09, 0.27], 0.078, 0.05), // right one, reaching out past the slab
];
/** Tips of the paws and the way their claws point. */
const CLAWS: [number, number, number, number][] = [[-0.16, 0.06, 0.25, -0.03], [0.76, 0.06, -0.25, -0.03], [1.46, 0.05, 0.27, -0.07]];

const GILT = new THREE.Color(0xae8a52), WORN = new THREE.Color(0x776651), FUR = new THREE.Color(0x2b241c);

/** Gilding worn brown on the back. */
function shade(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), patch = 0.5 + 0.28 * Math.sin(x * 5.3 + z * 4 + Math.sin(y * 7)) + 0.22 * Math.sin(x * 11 - y * 9 + z * 6);
    t.copy(GILT).lerp(WORN, THREE.MathUtils.clamp((y - 0.75) * 1.3, 0, 0.75) * patch + 0.2 * patch);
    if (x > 1.6 || (x > 1.3 && y > 0.89 && y < 0.925)) t.copy(FUR); // nose, open mouth
    t.toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Notches of fur down the legs, the shoulders and the neck: dark slivers on the surface, pointing down and back. */
function notches(m: Model, geo: THREE.BufferGeometry, at: THREE.Matrix4, count: number): void {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), P = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3();
  const q = (a: number, b: number, h: number): [number, number, number] => { V.copy(P).addScaledVector(D, a).addScaledVector(S, b).addScaledVector(N, h).applyMatrix4(at); return [V.x, V.y, V.z]; };
  for (let i = 0, done = 0; i < 4000 && done < count; i++) {
    const r = (k: number): number => { const t = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return t - Math.floor(t); }, j = Math.floor(r(0) * p.count);
    P.fromBufferAttribute(p, j); N.fromBufferAttribute(n, j);
    if (P.x > 1.05 || P.y < 0.2 || Math.abs(N.z) < 0.35 || P.y > (P.x > 0.2 ? 1.12 : P.x < -0.35 ? 1 : 0)) continue;
    D.set(-0.35 + 0.5 * (r(1) - 0.5), -1, 0); D.addScaledVector(N, -D.dot(N)).normalize(); S.crossVectors(N, D);
    const l = 0.05 + 0.06 * r(2), w = 0.009 + 0.007 * r(3);
    m.quad('gold', q(-l, 0, 0), q(0, w, 0.014), q(l, 0, 0), q(0, -w, 0.014), FUR); m.quad('gold', q(0, -w, 0.014), q(l, 0, 0), q(0, w, 0.014), q(-l, 0, 0), FUR);
    done++;
  }
}

/** The bear itself on a thin dark plate; g is the plaza at the foot of the column, cell the size of its facets. */
export function bear(m: Model, u: number, v: number, g: number, cell: number): void {
  const y = g + COLUMN, at = new THREE.Matrix4().makeTranslation(u, y + PLATE, v), geo = shade(figure(LIMBS, cell, cell < 0.06 ? 0.03 : 0));
  m.add('gold', geo, at); if (cell < 0.06) notches(m, geo, at, 230);
  geo.dispose();
  m.block('gold', u - 1.06, y, v - 0.5, u + 1.06, y + PLATE, v + 0.5, 0x3a3a38);
  if (cell > 0.06) return;
  for (const [x, h, z, d] of CLAWS) for (let i = -2; i <= 2; i++) { const s = z + i * 0.034; m.beam('gold', [u + x - 0.02, y + PLATE + h + 0.02, v + s], [u + x + 0.08, y + PLATE + h + d, v + s * 1.02], 0.02, 0.024, 0x2b2a29); }
  for (const z of [-0.085, 0.185]) m.beam('gold', [u + 1.3, y + PLATE + 1.06, v + z - 0.01], [u + 1.34, y + PLATE + 1.055, v + z + 0.01], 0.035, 0.035, 0x1b1815); // eyes
}

export function bearColumn(k: Model, sol: Solids, u: number, v: number, g: number): void {
  const pale = 0xcdb691, edge = 0xbfa680, brick = 0x9a5a48;
  const sq = (key: string, r0: number, r1: number, y0: number, y1: number, t: number, m = k) => {
    const c = (r: number, y: number) => [[u - r, y, v - r], [u - r, y, v + r], [u + r, y, v + r], [u + r, y, v - r]] as [number, number, number][];
    const a = c(r0, y0), b = c(r1, y1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(key, a[i], a[j], b[j], b[i], t); }
    m.quad(key, b[0], b[1], b[2], b[3], t);
  };
  // two slabs of tan concrete, a small brick inset round the foot of a plain shaft with cut corners
  sq('paint', 2.05, 2.05, g - 0.3, g + 0.38, pale); sq('paint', 1.42, 1.42, g + 0.38, g + 0.82, pale); sq('paint', 1.0, 1.0, g + 0.82, g + 0.832, brick);
  for (let i = 0; i < 8; i++) {
    const oct = (n: number, r: number, y: number): [number, number, number] => { const c = r * 0.6, q = [[r, c], [r, -c], [c, -r], [-c, -r], [-r, -c], [-r, c], [-c, r], [c, r]][n % 8]; return [u + q[0], y, v + q[1]]; };
    k.quad('paint', oct(i, 0.54, g + 0.82), oct(i + 1, 0.54, g + 0.82), oct(i + 1, 0.48, g + 6.5), oct(i, 0.48, g + 6.5), i % 2 ? edge : pale);
  }
  sq('paint', 0.48, 1.16, g + 6.5, g + 6.95, pale); k.quad('paint', [u - 0.48, g + 6.5, v - 0.48], [u + 0.48, g + 6.5, v - 0.48], [u + 0.48, g + 6.5, v + 0.48], [u - 0.48, g + 6.5, v + 0.48], edge); sq('paint', 1.16, 1.16, g + 6.95, g + 7.2, pale);
  sol.box(u - 2.05, u + 2.05, g - 0.3, g + 0.36, v - 2.05, v + 2.05); sol.box(u - 1.42, u + 1.42, g, g + 0.8, v - 1.42, v + 1.42); sol.box(u - 0.6, u + 0.6, g, g + 7.2, v - 0.6, v + 0.6, false);
}
