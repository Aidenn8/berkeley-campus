/**
 * Small memorials people pass on campus: the white marble benches of 1910 (Benjamin Ide Wheeler, by the Football Players)
 * and of Dean Hunt by Hilgard Hall, and five plaques one can walk up to and read. Places, directions, materials, colours
 * and inscriptions: OpenStreetMap; the landmark plate in the lawn west of the Campanile (its first and last lines) from
 * a photo on Wikimedia Commons of 2023. The stones under the plaques are plain (their true shapes are not on the map).
 */
import * as THREE from 'three';
import { GLYPHS } from '../landmarks/south/parts';
import { Parts } from './sculptures';

export const MEMO_KINDS = ['memoBench', 'memoBacon', 'memoLeConte', 'memoCherry', 'memoNathan', 'memoLandmark'] as const;
export type MemoKind = (typeof MEMO_KINDS)[number];

/** Marble benches: they take the place of the plain bench the map data has there. */
const BENCHES: [number, number][] = [[-433.8, 153.2], [-422.2, -66.3]];
export const marbleBench = (x: number, z: number): boolean => BENCHES.some(([a, b]) => Math.hypot(a - x, b - z) < 0.6);

/** `facing`: compass degrees the plaque looks to. */
export const PLAQUES: { kind: MemoKind; x: number; z: number; facing: number }[] = [
  { kind: 'memoBacon', x: 33.4, z: -30.4, facing: 254 },
  { kind: 'memoLeConte', x: -511.4, z: 121.9, facing: 165 },
  { kind: 'memoCherry', x: -596.2, z: 23, facing: 253 }, // (a step in front of the tree that the data has at its place)
  { kind: 'memoNathan', x: -310.2, z: -207.4, facing: 87 },
  { kind: 'memoLandmark', x: -59.5, z: 19.4, facing: 270 },
];
/** A thing of the real campus, so that the plaques stay out of made-up test worlds. */
export const REAL_MARK = 'Class of 1914 Fountain';
/** The model's front is +z (south): the turn that makes it look to a compass bearing. */
export const yawOf = (facing: number): number => Math.PI - (facing * Math.PI) / 180;

const TEXT: Record<Exclude<MemoKind, 'memoBench'>, string[]> = {
  memoBacon: ['SITE OF BACON HALL', 'A GIFT OF HENRY D. BACON', 'ERECTED 1881 AS A UNIVERSITY', 'LIBRARY AND ART GALLERY', 'RAZED 1961'],
  memoLeConte: ['DEDICATED TO', 'JOHN LE CONTE AND', 'JOSEPH LE CONTE', "BY THE CLASS OF '98", 'MAY 14, 1898'],
  memoCherry: ['THIS GROVE OF CHERRY TREES', 'STANDS AS A LEGACY TO THE', 'GRADUATES OF JAPANESE ANCESTRY'],
  memoNathan: ['THE NATHAN GROVE', 'A PLACE TO LEARN FROM EACH OTHER', 'EDWARD A. NATHAN', '1919-2010'],
  memoLandmark: ['UNIVERSITY OF CALIFORNIA', 'BERKELEY CAMPUS', '', 'CALIFORNIA REGISTERED', 'HISTORICAL LANDMARK NO. 946', 'MARCH 1985'],
};

/** Strokes of a character; the shared letters lack a few. */
const EXTRA: Record<string, number[][]> = { "'": [[0.6, 6, 0.3, 4.6]], '7': [[0, 6, 4, 6, 1.4, 0]], '9': (GLYPHS['6'] ?? []).map((s) => s.map((v, i) => (i % 2 ? 6 - v : 4 - v))) };
const strokes = (c: string): number[][] => GLYPHS[c] ?? EXTRA[c] ?? [];
const advance = (c: string): number => (c === ' ' ? 2.8 : /[.,']/.test(c) ? 1.6 : c === 'I' || c === '1' ? 3.2 : 5.5);

/** Lines of plain capitals as flat strokes on the plane z = 0, centred, the widest `w` metres. */
function lettering(lines: string[], w: number, gap: number): THREE.BufferGeometry {
  const wide = lines.map((l) => [...l].reduce((s, c) => s + advance(c), -1.5));
  const e = Math.min(w / Math.max(...wide), 0.0085), pos: number[] = [];
  lines.forEach((line, n) => {
    let u = -wide[n] / 2;
    const y = ((lines.length - 1) / 2 - n) * gap - 3 * e;
    for (const c of line) {
      const o = u - (c === 'I' ? 1.15 : c === '1' ? 0.6 : 0); // narrow ones stand in the middle of their place
      for (const s of strokes(c)) for (let j = 0; j + 3 < s.length; j += 2) {
        const ax = (o + s[j]) * e, ay = y + s[j + 1] * e, bx = (o + s[j + 2]) * e, by = y + s[j + 3] * e;
        const l = Math.hypot(bx - ax, by - ay) || 1, px = (-(by - ay) / l) * 0.45 * e, py = ((bx - ax) / l) * 0.45 * e;
        pos.push(ax - px, ay - py, 0, bx - px, by - py, 0, bx + px, by + py, 0, ax - px, ay - py, 0, bx + px, by + py, 0, ax + px, ay + py, 0);
      }
      u += advance(c);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A low block of granite with a bronze plate on its sloping top. */
function plaque(lines: string[]): THREE.BufferGeometry {
  const p = new Parts(), gap = 0.07, w = 0.74, h = gap * lines.length + 0.06, tilt = 0.75;
  const stone = new THREE.Shape([[-0.24, -0.3], [0.24, -0.3], [0.24, 0.16], [-0.24, 0.16 + 0.48 * Math.tan(tilt)]].map(([a, b]) => new THREE.Vector2(a, b)));
  // (the profile's x runs to the front)
  p.add(new THREE.ExtrudeGeometry(stone, { depth: w + 0.14, bevelEnabled: false }).translate(0, 0, -(w + 0.14) / 2).rotateY(-Math.PI / 2), 0x8f8a80);
  const on = (g: THREE.BufferGeometry, lift: number) => g.translate(0, 0, lift).rotateX(tilt - Math.PI / 2).translate(0, 0.16 + 0.24 * Math.tan(tilt), 0);
  p.add(on(new THREE.BoxGeometry(w, h, 0.02), 0.01), 0x4d4334);
  return p.add(on(lettering(lines, w - 0.08, gap), 0.0215), 0xd8c08a).done();
}

/** A bronze plate with an arched top lying in a slab in the lawn, read from the front. */
function groundPlate(lines: string[]): THREE.BufferGeometry {
  const p = new Parts(), s = new THREE.Shape();
  s.moveTo(-0.6, -0.42); s.lineTo(0.6, -0.42); s.lineTo(0.6, 0.3); s.quadraticCurveTo(0.35, 0.32, 0.26, 0.4); s.quadraticCurveTo(0, 0.54, -0.26, 0.4); s.quadraticCurveTo(-0.35, 0.32, -0.6, 0.3); s.closePath();
  const flat = (g: THREE.BufferGeometry, y: number) => g.rotateX(-Math.PI / 2).translate(0, y, 0);
  p.box(1.5, 0.2, 1.2, 0, -0.14, 0, 0xa9a59b);
  p.add(flat(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 5 }), 0.06), 0x5c4a3b);
  return p.add(flat(lettering(lines, 1.06, 0.115), 0.092).translate(0, 0, 0.06), 0xb8a084).done();
}

/** A white marble bench with a back and solid arms. */
function bench(): THREE.BufferGeometry {
  const p = new Parts(), m = 0xdcd8ce, d = 0xcfcabf;
  p.box(2.7, 0.5, 0.95, 0, -0.42, 0, d).box(2.3, 0.1, 0.5, 0, 0.42, 0.04, m).box(2.2, 0.36, 0.34, 0, 0.08, -0.02, d).box(2.3, 0.58, 0.12, 0, 0.5, -0.26, m).box(2.5, 0.07, 0.18, 0, 1.06, -0.26, m);
  for (const s of [-1, 1]) {
    p.box(0.15, 0.58, 0.6, s * 1.16, 0.08, 0.0, m);
    p.add(new THREE.CylinderGeometry(0.09, 0.09, 0.17, 10).rotateZ(Math.PI / 2).translate(s * 1.16, 0.69, 0.22), m).box(0.17, 0.1, 0.42, s * 1.16, 0.64, -0.02, m);
  }
  return p.done();
}

export function memoModels(): Record<MemoKind, THREE.BufferGeometry> {
  return { memoBench: bench(), memoBacon: plaque(TEXT.memoBacon), memoLeConte: plaque(TEXT.memoLeConte), memoCherry: plaque(TEXT.memoCherry), memoNathan: plaque(TEXT.memoNathan), memoLandmark: groundPlate(TEXT.memoLandmark) };
}
