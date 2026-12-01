/**
 * Sather Gate and its bridge over Strawberry Creek: the south entrance to central campus, seen first from
 * Sproul Plaza.
 *
 * Facts
 * - Completed 1910 (start_date 1910 in OSM), designed by John Galen Howard, gift of Jane K. Sather in memory
 *   of Peder Sather. Four granite piers topped by glass globes held in bronze bands; ornamental bronze arches
 *   between the piers: a segmental central arch and flat arches at each side; the crown carries a star with
 *   "Fiat Lux". Eight marble bas-relief panels by Earl Cummings are set into the piers (four men: law,
 *   letters, medicine, mining; four women: agriculture, architecture, art, electricity); removed after 1910,
 *   reinstalled by 1979. NRHP 82004649, "Sather Gate and Bridge" (1982). Restored 2008-09 (bronze over a
 *   steel core).
 *   https://en.wikipedia.org/wiki/Sather_Gate
 *   https://newsarchive.berkeley.edu/news/media/releases/2008/10/06_sathergate.shtml
 * - Inscriptions read off photos (Wikimedia Commons, Category:Sather_Gate): west central pier
 *   "ERECTED BY JANE K SATHER MDCCCCVIII", east central pier "IN MEMORY OF PEDER SATHER 1810-1886";
 *   lettering "SATHER GATE" on the arch; grey granite urns at the north ends of the bridge balustrades.
 *
 * Position and size (no published drawings found; measured from data, rounded)
 * - Centre (-145.5, 202.4) and gate-line bearing 10.0 deg, from the USGS 3DEP 2021 lidar surface (0.5 m
 *   cells): the four globes stand 6.8-7.0 m above the walk, the central globes 9.6 m apart, the outer ones
 *   4.2-4.5 m beyond, the medallion top at 7.5 m. OSM node 288992419 "Sather Gate" and the Sather Road
 *   bridge way (188434142, bearing 10.2 deg) agree within 0.8 m.
 * - Piers 1.4 m square and 5.1 m to the top of the cap (frontal photos: pier height 3.6-3.9 x its width;
 *   central opening 5.7 x the pier width); central opening 8.2 m between piers, side openings 2.8 m.
 * - Bridge deck about 13.8 m wide; the lidar surface rises 1.6 m over 27 m from the gate to the north end.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { Kit, trs, extrude, arc, soup, type XY } from './kit';

// ---- frame -------------------------------------------------------------------------------------------------
const GX = -145.5;
const GZ = 202.4;
/** Gate-line bearing: local +x runs east along the gate, local +z runs south toward Sproul Plaza. */
const TH = (10.0 * Math.PI) / 180;
const COS = Math.cos(TH);
const SIN = Math.sin(TH);
const wx = (x: number, z: number) => GX + x * COS + z * SIN;
const wz = (x: number, z: number) => GZ - x * SIN + z * COS;
/** Walk level at the gate (lidar), only used for the static camera views. */
const G_Y = 82.6;

// ---- dimensions (local metres, y above the walk at the gate centre) ----------------------------------------
const PIER = 1.4;
const PIER_TOP = 5.1;
const CX = 4.8; // central pier centres at ±CX
const OX = 9.0; // outer pier centres at ±OX
const IN_C = CX - PIER / 2; // 4.1: central pier inner face
const POST_C = 0.45; // central bronze post width
const SPRING = 3.75; // springing of the central arch
const ARCH_YC = -1.755; // centre of the arch circles (intrados through (±3.65, 3.75) and (0, 4.85))
const ARCH_RI = 6.605;
const ARCH_RO = 7.455; // extrados crown 5.70
const SIDE_IN = CX + PIER / 2; // 5.5
const SIDE_OUT = OX - PIER / 2; // 8.3
const LINTEL_Y0 = 3.25;
const GLOBE_Y = 6.1;
const GLOBE_R = 0.37;
const DECK_HALF = 6.9;
const DECK_LEN = 27;

// ---- tints (linear multipliers on the material colour) -----------------------------------------------------
const g = (v: number) => new THREE.Color(v, v, v);
const LIGHT = new THREE.Color(1.18, 1.22, 1.16);
const MID = new THREE.Color(0.86, 0.9, 0.88);
const DARK = new THREE.Color(0.34, 0.42, 0.4);
const MARBLE = new THREE.Color(1.12, 1.11, 1.1);
const BRICK = new THREE.Color(0xc48a79);
const BAND = new THREE.Color(0xb3aea4);
const CONC_DARK = new THREE.Color(0x6f6c67);
const DISK = new THREE.Color(0xa5a39d);

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Recessed ground of the relief panels: a shade under the marble, so the raised figures read. */
const RELIEF_GROUND = new THREE.Color(0.8, 0.79, 0.77);

/**
 * Relief figure silhouettes (panel-local metres, base at y = 0, 0.8 m tall): robed figures in four poses (with a
 * staff, holding up a book, an arm raised with a torch, seated with a tablet on the knee). Each is a few extruded
 * shapes 2 cm deep.
 */
const RELIEF_FIGURES: THREE.BufferGeometry[][] = (() => {
  const D = 0.022;
  const head = (x: number, y: number, r = 0.052) => extrude(arc(x, y, r, 0, Math.PI * 2, 12), D);
  const poly = (pts: XY[]) => extrude(pts, D);
  const bar = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
    return poly([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]]);
  };
  // standing robe: wide hem, drapery tucked at the waist, shoulders
  const robe = (lean: number): XY[] => [
    [-0.15, 0], [0.15, 0], [0.11 + lean, 0.3], [0.12 + lean, 0.52], [0.1 + lean, 0.6], [0.04 + lean, 0.63],
    [-0.04 + lean, 0.63], [-0.1 + lean, 0.6], [-0.12 + lean, 0.52], [-0.11 + lean, 0.3],
  ];
  const staff = [poly(robe(0)), head(0, 0.69), bar(0.1, 0.56, 0.19, 0.42, 0.045), bar(0.2, 0.0, 0.2, 0.8, 0.022)];
  const book = [poly(robe(-0.01)), head(-0.01, 0.69), bar(0.08, 0.57, 0.15, 0.6, 0.045), poly([[0.11, 0.58], [0.23, 0.6], [0.22, 0.72], [0.1, 0.7]])];
  const torch = [poly(robe(0.01)), head(0.01, 0.69), bar(-0.09, 0.58, -0.17, 0.79, 0.042), poly([[-0.21, 0.79], [-0.13, 0.79], [-0.15, 0.86], [-0.17, 0.88], [-0.19, 0.86]])];
  const seated = [
    poly([[-0.2, 0], [0.04, 0], [0.04, 0.24], [-0.2, 0.24]]), // the seat
    poly([[-0.14, 0.24], [0.16, 0.26], [0.17, 0.0], [0.24, 0.0], [0.23, 0.33], [0.0, 0.33], [-0.02, 0.52], [-0.07, 0.56], [-0.15, 0.55], [-0.17, 0.4]]),
    head(-0.09, 0.62), bar(-0.03, 0.5, 0.14, 0.38, 0.045), poly([[0.1, 0.33], [0.2, 0.33], [0.2, 0.47], [0.1, 0.47]]),
  ];
  return [staff, book, torch, seated];
})();
const ZN = V(0, 0, 1);

/** Simple stroke letters on a 4 x 6 grid. */
const FONT: Record<string, number[][]> = {
  S: [[4, 6, 0, 6], [0, 6, 0, 3], [0, 3, 4, 3], [4, 3, 4, 0], [4, 0, 0, 0]],
  A: [[0, 0, 2, 6], [2, 6, 4, 0], [1, 2.4, 3, 2.4]],
  T: [[0, 6, 4, 6], [2, 6, 2, 0]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  E: [[4, 6, 0, 6], [0, 6, 0, 0], [0, 0, 4, 0], [0, 3, 3, 3]],
  R: [[0, 0, 0, 6], [0, 6, 4, 6], [4, 6, 4, 3], [4, 3, 0, 3], [1.5, 3, 4, 0]],
  G: [[4, 6, 0, 6], [0, 6, 0, 0], [0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 2, 3]],
};

const views: LandmarkView[] = (() => {
  // Spawn: world.json meta.spawn (-150, 227.1), yaw -0.584 (facing the Campanile); camera a little behind.
  const sx = -150, sz = 227.1, yaw = -0.584, gy = 82.52;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return [
    {
      name: 'spawn view toward Sather Gate and the Campanile',
      pos: [sx - fx * 4.5, gy + 2.3, sz - fz * 4.5],
      target: [-134.5, gy + 6.5, 186],
    },
    {
      // The classic photo: on the line from the Campanile through the gate, so the tower rises over the arch.
      name: 'Sather Gate from Sproul Plaza',
      pos: [-160.4, G_Y + 1.6, 223.0],
      target: [-145.5, G_Y + 6.2, 202.4],
    },
    {
      name: 'Sather Gate from the north',
      pos: [wx(2.5, -24), G_Y + 1.45 + 1.7, wz(2.5, -24)],
      target: [GX, G_Y + 3.6, GZ],
    },
  ];
})();

function build(ctx: LandmarkCtx): THREE.Object3D {
  const yG = ctx.heightAt(GX, GZ);
  const frame = new THREE.Matrix4().compose(
    V(GX, yG, GZ), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), TH), V(1, 1, 1),
  );
  const toWorld = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(frame);
  const ground = (x: number, z: number) => ctx.heightAt(wx(x, z), wz(x, z)) - yG;
  const k = new Kit(frame);
  const S = 'stone', P = 'patina', GL = 'globe', PV = 'paving';

  // Deck surface: rises from the walk at the gate line to the lidar ground at the north end.
  const yEnd = Math.max(0.3, Math.min(2.5, ground(0, -DECK_LEN)));
  const deckY = (z: number) => (z >= 0 ? 0 : (yEnd * -z) / DECK_LEN);

  // ---- granite piers ---------------------------------------------------------------------------------------
  const pierGround = (x: number) => Math.min(...[-0.7, 0.7].flatMap((dx) => [-0.7, 0.7].map((dz) => ground(x + dx, dz))));
  const pierBottoms: number[] = [];
  let reliefN = 0;
  for (const x of [-OX, -CX, CX, OX]) {
    const bot = Math.min(pierGround(x), 0) - 0.45;
    pierBottoms.push(bot);
    k.boxMM(S, x - 0.8, bot, -0.8, x + 0.8, 0.36, 0.8, g(0.8));
    k.boxMM(S, x - 0.76, 0.36, -0.76, x + 0.76, 0.52, 0.76, g(0.9));
    k.boxMM(S, x - 0.7, 0.52, -0.7, x + 0.7, 4.25, 0.7, g(0.86));
    for (const y of [1.17, 1.82, 2.47, 3.07, 4.1]) k.boxMM(S, x - 0.704, y, -0.704, x + 0.704, y + 0.02, 0.704, g(0.66));
    k.boxMM(S, x - 0.75, 4.25, -0.75, x + 0.75, 4.37, 0.75, g(0.96));
    k.boxMM(S, x - 0.7, 4.37, -0.7, x + 0.7, 4.56, 0.7, g(0.8));
    k.boxMM(S, x - 0.76, 4.56, -0.76, x + 0.76, 4.68, 0.76, g(0.95));
    k.boxMM(S, x - 0.81, 4.68, -0.81, x + 0.81, 4.88, 0.81);
    k.boxMM(S, x - 0.62, 4.88, -0.62, x + 0.62, PIER_TOP, 0.62, g(0.95));
    // Marble bas-relief panels (Cummings), one on each face toward the walk: eight in all.
    // (reliefN steps through the four poses so neighbouring panels differ)
    for (const sz of [-1, 1]) {
      const zf = sz * 0.7;
      k.boxMM(S, x - 0.37, 3.13, zf - 0.012, x + 0.37, 4.07, zf + 0.012, g(0.7));
      k.boxMM(S, x - 0.33, 3.17, zf - 0.02, x + 0.33, 4.03, zf + 0.02, RELIEF_GROUND);
      // Raised figures (Cummings's robed allegories), each in its own pose: silhouettes stand 2 cm proud.
      const fig = RELIEF_FIGURES[reliefN++ % RELIEF_FIGURES.length];
      const fz = zf + sz * 0.02;
      for (const part of fig) k.add(S, part, trs(x, 3.21, fz, 0, sz > 0 ? 0 : Math.PI, 0, 0.9, 0.9, 1), MARBLE);
    }
  }
  // Inscription plaques on the south faces of the central piers.
  for (const x of [-CX, CX]) {
    k.boxMM(S, x - 0.43, 1.52, 0.69, x + 0.43, 2.06, 0.712, g(0.9));
    const lines = x < 0 ? [0.36, 0.56, 0.42] : [0.44, 0.58, 0.34];
    lines.forEach((w, i) => k.boxMM(S, x - w / 2, 1.88 - i * 0.13, 0.7, x + w / 2, 1.92 - i * 0.13, 0.716, g(0.45)));
  }

  // ---- lamps: glass globes in bronze bands on the pier tops ------------------------------------------------
  const globeGeo = new THREE.SphereGeometry(GLOBE_R, 14, 9);
  const ringGeo = new THREE.TorusGeometry(GLOBE_R + 0.012, 0.022, 3, 20);
  const scrollGeo = new THREE.TorusGeometry(0.085, 0.022, 3, 7, Math.PI * 1.5);
  for (const x of [-OX, -CX, CX, OX]) {
    k.boxMM(P, x - 0.36, PIER_TOP, -0.36, x + 0.36, PIER_TOP + 0.08, 0.36, MID);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      k.add(P, scrollGeo, trs(x + Math.cos(a) * 0.25, PIER_TOP + 0.17, Math.sin(a) * 0.25, 0, -a + Math.PI / 2, 0), LIGHT);
    }
    k.cyl(P, x, 0, PIER_TOP + 0.08, GLOBE_Y - 0.3, 0.075, 0.075, 8, MID);
    k.cyl(P, x, 0, PIER_TOP + 0.3, PIER_TOP + 0.38, 0.13, 0.13, 10, LIGHT);
    k.cyl(P, x, 0, GLOBE_Y - 0.38, GLOBE_Y - 0.26, 0.1, 0.24, 12, LIGHT);
    k.add(GL, globeGeo, trs(x, GLOBE_Y, 0));
    k.add(P, ringGeo, trs(x, GLOBE_Y, 0), LIGHT);
    k.add(P, ringGeo, trs(x, GLOBE_Y, 0, 0, Math.PI / 2, 0), LIGHT);
    k.add(P, ringGeo, trs(x, GLOBE_Y, 0, Math.PI / 2, 0, 0), LIGHT);
    k.cyl(P, x, 0, GLOBE_Y + GLOBE_R - 0.05, GLOBE_Y + GLOBE_R + 0.07, 0.15, 0.07, 10, LIGHT);
    k.add(P, new THREE.SphereGeometry(0.06, 8, 6), trs(x, GLOBE_Y + GLOBE_R + 0.15, 0), LIGHT);
    k.cyl(P, x, 0, GLOBE_Y + GLOBE_R + 0.18, GLOBE_Y + GLOBE_R + 0.42, 0.03, 0.0, 6, LIGHT);
  }

  // ---- bronze posts with pierced scrollwork -----------------------------------------------------------------
  const cArc = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 3, 6, Math.PI);
  const ring = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 3, 10);
  const disc = (r: number, d: number) => new THREE.CylinderGeometry(r, r, d, 12);
  const post = (xc: number, w: number, d: number, y0: number, y1: number) => {
    const b = Math.min(0.06, w * 0.16);
    k.boxMM(P, xc - w / 2, y0, -d / 2, xc - w / 2 + b, y1, d / 2, LIGHT);
    k.boxMM(P, xc + w / 2 - b, y0, -d / 2, xc + w / 2, y1, d / 2, LIGHT);
    const rosY = y1 - 0.62;
    for (const y of [y0, y0 + 0.42, rosY - 0.06, y1 - 0.12]) k.boxMM(P, xc - w / 2, y, -d / 2, xc + w / 2, y + 0.06, d / 2, LIGHT);
    // shell at the foot
    k.add(P, new THREE.CylinderGeometry(w * 0.36, w * 0.36, 0.06, 10, 1, false, -Math.PI / 2, Math.PI), trs(xc, y0 + 0.08, 0, -Math.PI / 2, 0, 0), MID);
    for (let i = 0; i < 5; i++) {
      const a = (i / 4) * Math.PI;
      k.bar(P, V(xc, y0 + 0.08, 0), V(xc + Math.cos(a) * w * 0.36, y0 + 0.08 + Math.sin(a) * w * 0.36, 0), 0.07, 0.025, LIGHT, ZN);
    }
    // rosette square near the top
    k.add(P, disc(w * 0.24, 0.1), trs(xc, rosY + 0.24, 0, Math.PI / 2, 0, 0), LIGHT);
    k.add(P, ring(w * 0.33, 0.02), trs(xc, rosY + 0.24, 0), LIGHT);
    // stacked lyre scrolls over a dark web
    k.boxMM(P, xc - w / 2 + b, y0 + 0.06, -0.012, xc + w / 2 - b, y1 - 0.12, 0.012, DARK);
    const r = Math.max(0.075, (w - 2 * b) * 0.3);
    const unit = r * 2.6;
    const n = Math.max(1, Math.floor((rosY - 0.06 - (y0 + 0.48)) / unit));
    const start = y0 + 0.48 + (rosY - 0.06 - (y0 + 0.48) - n * unit) / 2;
    const ca = cArc(r, Math.max(0.016, r * 0.2));
    for (let i = 0; i < n; i++) {
      const yc = start + (i + 0.5) * unit;
      k.add(P, ca, trs(xc - r * 0.45, yc, 0, 0, 0, Math.PI / 2), LIGHT);
      k.add(P, ca, trs(xc + r * 0.45, yc, 0, 0, 0, -Math.PI / 2), LIGHT);
    }
  };
  for (const s of [-1, 1]) {
    const xc = s * (IN_C - POST_C / 2);
    k.boxMM(S, xc - 0.33, Math.min(ground(xc, 0), 0) - 0.3, -0.27, xc + 0.33, 0.3, 0.27, g(0.9));
    k.boxMM(S, xc - 0.29, 0.3, -0.22, xc + 0.29, 0.45, 0.22, g(0.95));
    post(xc, POST_C, 0.26, 0.45, SPRING);
    for (const xs of [SIDE_IN + 0.15, SIDE_OUT - 0.15]) {
      const x = s * xs;
      k.boxMM(S, x - 0.22, Math.min(ground(x, 0), 0) - 0.3, -0.2, x + 0.22, 0.3, 0.2, g(0.9));
      post(x, 0.3, 0.2, 0.3, LINTEL_Y0);
    }
  }

  // ---- central arch head --------------------------------------------------------------------------------------
  const sector = (r0: number, r1: number, depth: number, tint: THREE.Color, X = IN_C, seg = 48) => {
    const a1 = Math.acos(Math.min(1, X / r1));
    const a0 = Math.acos(Math.min(1, X / r0));
    const pts: XY[] = [...arc(0, ARCH_YC, r1, a1, Math.PI - a1, seg), ...arc(0, ARCH_YC, r0, Math.PI - a0, a0, seg)];
    k.add(P, extrude(pts, depth, [], 1), trs(0, 0, -depth / 2), tint);
  };
  const Ri = ARCH_RI;
  sector(Ri, Ri + 0.08, 0.28, LIGHT);
  sector(Ri + 0.08, Ri + 0.27, 0.025, DARK);
  sector(Ri + 0.61, Ri + 0.79, 0.025, DARK);
  sector(Ri + 0.29, Ri + 0.57, 0.12, MID);
  sector(Ri + 0.27, Ri + 0.31, 0.24, LIGHT);
  sector(Ri + 0.56, Ri + 0.61, 0.26, LIGHT);
  sector(Ri + 0.79, Ri + 0.85, 0.3, LIGHT);
  sector(Ri + 0.85, Ri + 0.89, 0.36, LIGHT);
  const onArc = (r: number, s: number): [number, number, number] => {
    const a = Math.PI / 2 - s / r;
    return [Math.cos(a) * r, ARCH_YC + Math.sin(a) * r, a];
  };
  const arcLen = (r: number) => 2 * r * Math.asin(IN_C / r);
  // lower band: pierced lyre scrolls
  {
    const r = Ri + 0.18, L = arcLen(r) - 0.5, step = 0.3, n = Math.floor(L / step);
    const ca = cArc(0.085, 0.02);
    for (let i = 0; i <= n; i++) {
      const s = -L / 2 + (i * L) / n;
      const [x, y, a] = onArc(r, s);
      k.add(P, ca, trs(x, y, 0, 0, 0, a - Math.PI / 2 + (i % 2 ? Math.PI : 0)), LIGHT);
    }
  }
  // upper band: row of pierced circles
  {
    const r = Ri + 0.7, L = arcLen(r) - 0.3, n = Math.floor(L / 0.235);
    const rg = ring(0.07, 0.017);
    for (let i = 0; i <= n; i++) {
      const [x, y] = onArc(r, -L / 2 + (i * L) / n);
      k.add(P, rg, trs(x, y, 0), LIGHT);
    }
  }
  // rosettes at the ends of the lettering band
  for (const s of [-1, 1]) {
    const [x, y] = onArc(Ri + 0.43, s * (arcLen(Ri + 0.43) / 2 - 0.3));
    k.add(P, disc(0.09, 0.2), trs(x, y, 0, Math.PI / 2, 0, 0), LIGHT);
    k.add(P, ring(0.12, 0.02), trs(x, y, 0), LIGHT);
  }
  // "SATHER GATE" in raised letters on both faces, with leaf sprigs either side
  {
    const text = 'SATHER GATE';
    const r = Ri + 0.43, pitch = 0.2, hgt = 0.19, u = hgt / 6, stroke = 0.03;
    for (const face of [1, -1]) {
      for (let i = 0; i < text.length; i++) {
        const strokes = FONT[text[i]];
        if (!strokes) continue;
        // south face reads west to east; north face reads east to west
        const s = face * (-((text.length - 1) * pitch) / 2 + i * pitch);
        const [cx, cy, a] = onArc(r, s);
        const rot = a - Math.PI / 2;
        const c = Math.cos(rot), sn = Math.sin(rot);
        const P2 = (lx: number, ly: number) => {
          const px = face * (lx - 2) * u, py = (ly - 3) * u;
          return V(cx + px * c - py * sn, cy + px * sn + py * c, face * 0.07);
        };
        for (const [ax, ay, bx, by] of strokes) k.bar(P, P2(ax, ay), P2(bx, by), stroke, 0.02, LIGHT, ZN);
      }
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const [x, y, a] = onArc(r, side * (1.3 + j * 0.13));
          k.add(P, new THREE.SphereGeometry(1, 6, 4), trs(x, y + (j % 2 ? 0.03 : -0.03), face * 0.07, 0, 0, a + (j % 2 ? 0.5 : -0.5), 0.07, 0.025, 0.015), LIGHT);
        }
      }
    }
  }
  // crown: oval medallion with the Fiat Lux star and rays, leaf sprays, crest
  {
    const my = 6.32;
    k.add(P, new THREE.TorusGeometry(0.5, 0.055, 6, 32), trs(0, my, 0, 0, 0, 0, 0.78, 1, 1), LIGHT);
    k.add(P, new THREE.TorusGeometry(0.43, 0.025, 4, 28), trs(0, my, 0, 0, 0, 0, 0.76, 1, 1), LIGHT);
    k.add(P, new THREE.CylinderGeometry(0.42, 0.42, 0.05, 24), trs(0, my, 0, Math.PI / 2, 0, 0, 0.76, 1, 1), DARK);
    const star: XY[] = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 0.065 : 0.16;
      star.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    k.add(P, extrude(star, 0.12), trs(0, my + 0.12, -0.06), LIGHT);
    for (let i = 0; i < 13; i++) {
      const a = -Math.PI / 2 + ((i - 6) / 6) * 1.25;
      k.bar(P, V(Math.cos(a) * 0.08, my + 0.12 + Math.sin(a) * 0.08, 0), V(Math.cos(a) * 0.37 * 0.76, my + 0.12 + Math.sin(a) * 0.4, 0), 0.03, 0.08, LIGHT, ZN);
    }
    const leaf = new THREE.SphereGeometry(1, 6, 4);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 11; j++) {
        const t = j / 10;
        const x = side * (0.42 + t * 1.25);
        const [, yArc] = onArc(ARCH_RO, x);
        const y = yArc + 0.12 + (1 - t) * 0.55 + (j % 2) * 0.08;
        const tilt = side * (0.6 + t * 0.6) + (j % 2 ? 0.35 : -0.25);
        k.add(P, leaf, trs(x, y, 0, 0, 0, Math.PI / 2 - tilt, 0.17 - t * 0.06, 0.05, 0.035), LIGHT);
        k.add(P, leaf, trs(x * 0.97, y - 0.14, 0, 0, 0, Math.PI / 2 - tilt * 1.4, 0.13 - t * 0.05, 0.045, 0.03), MID);
      }
      k.add(P, new THREE.TorusGeometry(0.14, 0.03, 4, 10, Math.PI * 1.4), trs(side * 0.55, 5.86, 0, 0, side < 0 ? Math.PI : 0, 0), LIGHT);
    }
    for (let j = 0; j < 5; j++) {
      const a = Math.PI / 2 + (j - 2) * 0.35;
      k.add(P, leaf, trs(Math.cos(a) * 0.14, my + 0.55 + Math.sin(a) * 0.16, 0, 0, 0, a, 0.16, 0.045, 0.035), LIGHT);
    }
    k.add(P, leaf, trs(0, my - 0.56, 0, 0, 0, 0, 0.3, 0.06, 0.05), LIGHT);
  }

  // ---- side gates: flat-topped bronze frames -----------------------------------------------------------------
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -SIDE_OUT : SIDE_IN, x1 = s < 0 ? -SIDE_IN : SIDE_OUT, xm = (x0 + x1) / 2, w = x1 - x0;
    const L = (y0: number, y1: number, d: number, t: THREE.Color) => k.boxMM(P, x0, y0, -d / 2, x1, y1, d / 2, t);
    L(LINTEL_Y0, LINTEL_Y0 + 0.07, 0.22, LIGHT);
    L(LINTEL_Y0 + 0.07, LINTEL_Y0 + 0.37, 0.1, MID);
    for (const f of [-1 / 3, 0, 1 / 3]) {
      k.add(P, disc(0.1, 0.18), trs(xm + f * w, LINTEL_Y0 + 0.22, 0, Math.PI / 2, 0, 0), LIGHT);
      k.add(P, ring(0.13, 0.018), trs(xm + f * w, LINTEL_Y0 + 0.22, 0), LIGHT);
    }
    L(LINTEL_Y0 + 0.37, LINTEL_Y0 + 0.43, 0.22, LIGHT);
    L(LINTEL_Y0 + 0.43, LINTEL_Y0 + 0.81, 0.025, DARK);
    const nr = 9, rg = ring(0.085, 0.018);
    for (let i = 0; i < nr; i++) k.add(P, rg, trs(x0 + 0.2 + (i * (w - 0.4)) / (nr - 1), LINTEL_Y0 + 0.62, 0), LIGHT);
    L(LINTEL_Y0 + 0.81, LINTEL_Y0 + 0.88, 0.24, LIGHT);
    L(LINTEL_Y0 + 0.88, LINTEL_Y0 + 0.98, 0.3, LIGHT);
    L(LINTEL_Y0 + 0.98, LINTEL_Y0 + 1.03, 0.34, LIGHT);
    for (const f of [0.08, 0.5, 0.92]) {
      const xs = x0 + f * w;
      k.add(P, cArc(0.09, 0.022), trs(xs - 0.07, LINTEL_Y0 + 1.1, 0, 0, 0, -Math.PI / 2), LIGHT);
      k.add(P, cArc(0.09, 0.022), trs(xs + 0.07, LINTEL_Y0 + 1.1, 0, 0, 0, Math.PI / 2), LIGHT);
    }
  }

  // ---- bridge over Strawberry Creek ----------------------------------------------------------------------------
  const z0 = -0.8, z1 = -DECK_LEN;
  const slope = yEnd / DECK_LEN;
  const nUp = V(0, 1, slope).normalize();
  // deck slab
  {
    const a = [V(-DECK_HALF - 0.4, deckY(z0), z0), V(DECK_HALF + 0.4, deckY(z0), z0), V(DECK_HALF + 0.4, deckY(z1), z1), V(-DECK_HALF - 0.4, deckY(z1), z1)];
    const b = a.map((p) => V(p.x, p.y - 0.65, p.z));
    k.add(S, soup([
      [a[0], a[1], a[2]], [a[0], a[2], a[3]],
      [b[0], b[2], b[1]], [b[0], b[3], b[2]],
      [a[1], b[1], b[2]], [a[1], b[2], a[2]],
      [a[0], b[3], b[0]], [a[0], a[3], b[3]],
    ]), undefined, g(0.8));
  }
  // side walls with an arch over the creek (the creek crosses diagonally: east side further south)
  for (const s of [-1, 1]) {
    const sxc = s > 0 ? 8.5 : 15.5, half = 3.8, bot = -3.9;
    const crown = deckY(-sxc) - 1.05;
    const pts: XY[] = [[0.8, deckY(-0.8) - 0.02], [DECK_LEN, deckY(-DECK_LEN) - 0.02], [DECK_LEN, bot], [sxc + half, bot]];
    for (let i = 0; i <= 16; i++) {
      const p = (i / 16) * Math.PI;
      pts.push([sxc + half * Math.cos(p), bot + (crown - bot) * Math.sin(p)]);
    }
    pts.push([sxc - half, bot], [0.8, bot]);
    const xFace = s > 0 ? DECK_HALF : -DECK_HALF - 0.5;
    k.add(S, extrude(pts, 0.5, [], 1), trs(xFace, 0, 0, 0, Math.PI / 2, 0), g(0.86));
    // arch ring stones
    const ringPts: XY[] = [];
    for (let i = 0; i <= 16; i++) {
      const p = (i / 16) * Math.PI;
      ringPts.push([sxc + (half + 0.35) * Math.cos(p), bot + (crown - bot + 0.35) * Math.sin(p)]);
    }
    for (let i = 16; i >= 0; i--) {
      const p = (i / 16) * Math.PI;
      ringPts.push([sxc + half * Math.cos(p), bot + (crown - bot) * Math.sin(p)]);
    }
    k.add(S, extrude(ringPts, 0.56, [], 1), trs(xFace - 0.03, 0, 0, 0, Math.PI / 2, 0), g(0.95));
  }
  // balustrades
  const baluster = new THREE.LatheGeometry(
    [[0.065, 0], [0.095, 0.2], [0.1, 0.3], [0.05, 0.56], [0.075, 0.7]].map(([r, y]) => new THREE.Vector2(r, y)), 5,
  );
  const urn = new THREE.LatheGeometry(
    [[0, 0], [0.2, 0], [0.2, 0.07], [0.11, 0.12], [0.1, 0.24], [0.18, 0.3], [0.3, 0.36], [0.35, 0.58], [0.4, 0.76], [0.42, 0.81], [0.34, 0.86], [0, 0.86]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 12,
  );
  const colliderBoxes: { c: THREE.Vector3; h: [number, number, number]; yaw?: number; walk?: boolean }[] = [];
  const balustrade = (ax: number, az: number, bx: number, bz: number, ya: number, yb: number, endPosts = true) => {
    const a = V(ax, ya, az), b = V(bx, yb, bz);
    const len = Math.hypot(bx - ax, bz - az);
    const up = V(0, 1, 0);
    const lift = (p: THREE.Vector3, dy: number) => V(p.x, p.y + dy, p.z);
    k.bar(S, lift(a, -0.2), lift(b, -0.2), 0.44, 0.5, g(0.84), up);
    k.bar(S, lift(a, 0.86), lift(b, 0.86), 0.42, 0.12, g(0.98), up);
    k.bar(S, lift(a, 0.96), lift(b, 0.96), 0.5, 0.08, g(1.0), up);
    const nPost = Math.max(1, Math.round(len / 2.7));
    const yawSeg = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i <= nPost; i++) {
      if (!endPosts && (i === 0 || i === nPost)) continue;
      const t = i / nPost;
      const p = a.clone().lerp(b, t);
      k.box(S, p.x, p.y + 0.4, p.z, 0.48, 1.2, 0.48, g(0.95), yawSeg);
    }
    const nb = Math.floor(len / 0.29);
    for (let i = 1; i < nb; i++) {
      const t = i / nb;
      if (Math.abs((t * nPost) - Math.round(t * nPost)) * (len / nPost) < 0.32) continue;
      const p = a.clone().lerp(b, t);
      k.add(S, baluster, trs(p.x, p.y + 0.05, p.z), g(0.97));
    }
    // colliders in pieces of at most 5 m so the flat tops stay close to the sloped rail
    const pieces = Math.max(1, Math.ceil(len / 5));
    for (let i = 0; i < pieces; i++) {
      const pa = a.clone().lerp(b, i / pieces), pb = a.clone().lerp(b, (i + 1) / pieces);
      const lo = Math.min(pa.y, pb.y) - 0.3, hi = Math.max(pa.y, pb.y) + 1.0;
      colliderBoxes.push({ c: V((pa.x + pb.x) / 2, (lo + hi) / 2, (pa.z + pb.z) / 2), h: [len / pieces / 2 + 0.05, (hi - lo) / 2, 0.25], yaw: yawSeg });
    }
  };
  const zFlare = -4.2;
  for (const s of [-1, 1]) {
    // flared mouth from the outer pier to the deck edge, then straight along the deck
    balustrade(s * (SIDE_OUT + 0.25), -0.75, s * (DECK_HALF + 0.2), zFlare, deckY(-0.75), deckY(zFlare), false);
    balustrade(s * (DECK_HALF + 0.2), zFlare, s * (DECK_HALF + 0.2), -24.5, deckY(zFlare), deckY(-24.5));
    // urn on a pedestal at the north end
    const pz = -25.1, py = deckY(pz);
    k.boxMM(S, s * (DECK_HALF + 0.2) - 0.42, py - 0.3, pz - 0.42, s * (DECK_HALF + 0.2) + 0.42, py + 1.15, pz + 0.42, g(0.93));
    k.boxMM(S, s * (DECK_HALF + 0.2) - 0.5, py + 1.15, pz - 0.5, s * (DECK_HALF + 0.2) + 0.5, py + 1.27, pz + 0.5, g(1));
    k.add(S, urn, trs(s * (DECK_HALF + 0.2), py + 1.27, pz), g(0.78));
    colliderBoxes.push({ c: V(s * (DECK_HALF + 0.2), py + 0.48, pz), h: [0.5, 0.8, 0.5], walk: true });
    // short runs along the creek bank from the outer piers
    const ya = ground(s * (OX + 0.85), 0), yb = ground(s * (OX + 4.6), 0);
    balustrade(s * (OX + 0.75), 0, s * (OX + 4.6), 0, Math.min(ya, 0), Math.min(yb, ya), true);
  }

  // ---- paving -------------------------------------------------------------------------------------------------
  // Draped grid in the local frame, normals straight up.
  const drape = (cols: number, rows: number, at: (i: number, j: number) => [number, number], off: number, tint: (x: number, z: number) => THREE.Color) => {
    const pos: number[] = [], col: number[] = [], nor: number[] = [];
    const P3 = (i: number, j: number) => {
      const [x, z] = at(i, j);
      return [x, ground(x, z) + off, z];
    };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = P3(i, j), b = P3(i + 1, j), c = P3(i + 1, j + 1), d = P3(i, j + 1);
      const cx = (a[0] + c[0]) / 2, cz = (a[2] + c[2]) / 2;
      const t = tint(cx, cz);
      const up = (c[2] - a[2]) * (b[0] - a[0]) - (c[0] - a[0]) * (b[2] - a[2]) > 0;
      for (const p of up ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) { pos.push(...p); nor.push(0, 1, 0); col.push(t.r, t.g, t.b); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  };
  // One brick colour: the paving shader varies each brick (cell tints read as a checkerboard).
  const brickTint = () => BRICK;
  // brick apron under and in front of the gate
  {
    const x0 = -12, x1 = 12, za = -0.8, zb = 6.5, cell = 1;
    const cols = Math.round((x1 - x0) / cell), rows = Math.round((zb - za) / cell);
    k.add(PV, drape(cols, rows, (i, j) => [x0 + i * cell, za + (j * (zb - za)) / rows], 0.06, brickTint));
  }
  // the large pale circle south of the gate, with a dark edge ring
  {
    const cz = 12.7, R = 11, rings = 11, sectors = 56;
    const at = (i: number, j: number): [number, number] => {
      const r = (R * j) / rings, a = (i / sectors) * Math.PI * 2;
      return [Math.cos(a) * r, cz + Math.sin(a) * r];
    };
    k.add(PV, drape(sectors, rings, at, 0.08, () => DISK));
    const edge = (i: number, j: number): [number, number] => {
      const r = R - 0.5 + 0.5 * j, a = (i / sectors) * Math.PI * 2;
      return [Math.cos(a) * r, cz + Math.sin(a) * r];
    };
    k.add(PV, drape(sectors, 1, edge, 0.095, () => CONC_DARK));
  }
  // bridge deck: brick with diagonal concrete bands and plain edge bands
  {
    const lift = (x: number, z: number, dy = 0.015) => V(x, deckY(z) + dy, z);
    k.add(PV, soup([[lift(-DECK_HALF, z0), lift(DECK_HALF, z0), lift(DECK_HALF, z1)], [lift(-DECK_HALF, z0), lift(DECK_HALF, z1), lift(-DECK_HALF, z1)]]), undefined, BRICK);
    const xs0 = -DECK_HALF + 0.6, xs1 = DECK_HALF - 0.6, za = z0 - 0.6, zb = z1 + 0.6;
    const clip = (px: number, pz: number, dx: number, dz: number): THREE.Vector3[] | null => {
      let t0 = -1e9, t1 = 1e9;
      for (const [p, d, lo, hi] of [[px, dx, xs0, xs1], [pz, dz, zb, za]] as const) {
        if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; continue; }
        const ta = (lo - p) / d, tb = (hi - p) / d;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      }
      if (t1 <= t0) return null;
      return [lift(px + dx * t0, pz + dz * t0, 0.03), lift(px + dx * t1, pz + dz * t1, 0.03)];
    };
    for (let c = -40; c <= 40; c += 3.6) {
      for (const d of [1, -1]) {
        const seg = clip(c, 0, 0.7071, d * 0.7071);
        if (seg) k.bar(PV, seg[0], seg[1], 0.3, 0.02, BAND, nUp);
      }
    }
    for (const x of [-DECK_HALF + 0.3, DECK_HALF - 0.3]) k.bar(PV, lift(x, z0, 0.03), lift(x, z1, 0.03), 0.6, 0.02, BAND, nUp);
    k.bar(PV, lift(-DECK_HALF, z0 - 0.3, 0.03), lift(DECK_HALF, z0 - 0.3, 0.03), 0.6, 0.02, BAND, nUp);
  }

  // ---- materials & meshes ------------------------------------------------------------------------------------
  const stone = (ctx.mats.granite as THREE.MeshStandardMaterial).clone();
  stone.vertexColors = true;
  const patina = (ctx.mats.copper as THREE.MeshStandardMaterial).clone();
  patina.vertexColors = true;
  patina.color.set(0x76ab95);
  patina.metalness = 0.3;
  patina.roughness = 0.5;
  const globe = new THREE.MeshStandardMaterial({ color: 0xdfe6e4, roughness: 0.12, metalness: 0.05, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0 });
  const paving = (ctx.mats.paving as THREE.MeshStandardMaterial | undefined)?.clone()
    ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // Herringbone and slab joints square to the gate; the circle south of it as rings and radial cuts.
  paving.userData.pave = { bearing: TH, slab: 1.5, circle: [wx(0, 12.7), wz(0, 12.7), 11] };
  const group = new THREE.Group();
  group.name = 'sather-gate';
  for (const m of k.meshes({ stone, patina, globe, paving })) {
    if (m.material === globe) m.onBeforeRender = () => { globe.emissiveIntensity = 0.05 + 2.2 * ctx.env.night; };
    if (m.material === paving) { m.castShadow = false; }
    group.add(m);
  }
  group.userData.tris = k.tris;

  // ---- colliders, walkable deck, lamps -----------------------------------------------------------------------
  [-OX, -CX, CX, OX].forEach((x, i) => {
    const bot = pierBottoms[i];
    const c = toWorld(x, (bot + PIER_TOP) / 2, 0);
    ctx.addCollider({ kind: 'box', center: [c.x, c.y, c.z], half: [0.86, (PIER_TOP - bot) / 2, 0.86], yaw: TH, walkableTop: true });
  });
  for (const s of [-1, 1]) {
    const c = toWorld(s * (IN_C - POST_C / 2), SPRING / 2, 0);
    ctx.addCollider({ kind: 'box', center: [c.x, c.y, c.z], half: [POST_C / 2 + 0.05, SPRING / 2 + 0.3, 0.27], yaw: TH });
    for (const xs of [SIDE_IN + 0.15, SIDE_OUT - 0.15]) {
      const p = toWorld(s * xs, LINTEL_Y0 / 2, 0);
      ctx.addCollider({ kind: 'box', center: [p.x, p.y, p.z], half: [0.2, LINTEL_Y0 / 2 + 0.3, 0.2], yaw: TH });
    }
  }
  for (const b of colliderBoxes) {
    const c = b.c.clone().applyMatrix4(frame);
    const yaw = TH + (b.yaw ?? 0);
    ctx.addCollider({ kind: 'box', center: [c.x, c.y, c.z], half: b.h, yaw, walkableTop: !!b.walk });
  }
  {
    const geo = soup([
      [V(-DECK_HALF, deckY(z0), z0), V(DECK_HALF, deckY(z0), z0), V(DECK_HALF, deckY(z1), z1)],
      [V(-DECK_HALF, deckY(z0), z0), V(DECK_HALF, deckY(z1), z1), V(-DECK_HALF, deckY(z1), z1)],
    ]);
    geo.applyMatrix4(frame);
    const deck = new THREE.Mesh(geo);
    deck.name = 'sather-bridge-deck';
    deck.userData.walkable = true;
    ctx.addWalkable(deck);
    group.userData.deck = deck;
  }
  for (const x of [-OX, -CX, CX, OX]) {
    const p = toWorld(x, GLOBE_Y, 0);
    ctx.addLamp(p.x, p.y, p.z, { intensity: 1.2 });
  }
  return group;
}

const satherGate: Landmark = {
  id: 'sather-gate',
  name: 'Sather Gate',
  // Not an OSM building: nothing to replace.
  replaces: [],
  // The lidar picked the gate's medallion up as a 7.7 m "tree" standing in the central opening.
  clearTrees: [{ x: -146.0, z: 202.0, r: 2.5 }],
  // Generated lamp right in front of the gate (the gate has its own four globes).
  clearProps: [{ x: -145.71, z: 214.89, r: 1.5 }],
  views,
  build,
};

export default satherGate;
export const SATHER_GATE = { x: GX, z: GZ, bearing: TH, deckHalf: DECK_HALF, deckLen: DECK_LEN };
