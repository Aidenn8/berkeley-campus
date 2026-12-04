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
 * - Piers 1.08 m square and 5.2 m to the top, the arch soffit 5.29 m at the crown, jambs 0.58 m wide: from a camera
 *   solved on a photo taken from the bridge, which puts the globes, the medallion, the galleries and the pier tops
 *   within 0.1 m of the lidar surface (see bronze.ts).
 * - Bridge deck 13.8 m wide behind the gate, opening to about 18 m at the north end (aerial, lidar ground at deck
 *   level there); the lidar surface rises 1.6 m over 27 m from the gate to the north end.
 * - Urns of 2 m on pedestals close the balustrades: at the north end 9.1 m either side of the axis and 28.5 m from the
 *   gate, and south of the gate where a wing runs out from each outer pier, 12.7 m either side and 6.3 m before the
 *   gate line (aerial, lidar). Their form: Flickr "Classical Campus" (urn, "1909" on the pedestal) and Commons
 *   "Kiwibot food delivery robots at UC Berkeley" (the south-west wing).
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import { GLYPHS } from '../south/parts';
import { GATE, buildBronze } from './bronze';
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
const { CX, OX, PIER_TOP, GLOBE_Y, SIDE_IN, SIDE_OUT, SIDE_W, LINTEL, JAMB_IN, JAMB_OUT, SPRING } = GATE;
const HW = GATE.PIER / 2; // half width of a pier shaft
const DECK_HALF = 6.9;
const DECK_LEN = 27;
/** Half width of the deck: it opens from behind the gate to the north end. */
const DECK_WIDE = 8.9, Z_WIDE = -19, Z_FLARE = -4.2;
const deckHalf = (z: number) => DECK_HALF + (DECK_WIDE - DECK_HALF) * Math.min(1, Math.max(0, (Z_FLARE - z) / (Z_FLARE - Z_WIDE)));

// ---- tints (linear multipliers on the material colour) -----------------------------------------------------
const g = (v: number) => new THREE.Color(v, v, v);
const MARBLE = new THREE.Color(1.12, 1.11, 1.1);
const BRICK = new THREE.Color(0xc48a79);
const BAND = new THREE.Color(0xb3aea4);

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
  const S = 'stone', PV = 'paving';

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
    const sq = (h: number, y0: number, y1: number, c: THREE.Color) => k.boxMM(S, x - h, y0, -h, x + h, y1, h, c);
    sq(HW + 0.035, bot, 0.3, g(0.8)); sq(HW, 0.3, 4.66, g(0.86));
    for (const y of [0.56, 1.13, 1.7, 2.27, 2.84, 3.41]) sq(HW + 0.003, y, y + 0.015, g(0.68));
    // cap: a carved band, three mouldings stepping out, a plain block under the lantern
    sq(HW + 0.025, 4.66, 4.7, g(0.96)); sq(HW + 0.01, 4.7, 4.78, g(0.74)); sq(HW + 0.05, 4.78, 4.83, g(0.95)); sq(HW + 0.1, 4.83, 4.88, g(0.98)); sq(HW + 0.165, 4.88, 5.0, g(1)); sq(HW - 0.025, 5.0, PIER_TOP, g(0.93));
    // Marble bas-relief panels (Cummings), one on each face toward the walk: eight in all.
    // (reliefN steps through the four poses so neighbouring panels differ)
    for (const sz of [-1, 1]) {
      const zf = sz * HW;
      k.boxMM(S, x - 0.33, 3.44, zf - 0.012, x + 0.33, 4.48, zf + 0.012, g(0.7));
      k.boxMM(S, x - 0.3, 3.47, zf - 0.02, x + 0.3, 4.45, zf + 0.02, RELIEF_GROUND);
      // Raised figures (Cummings's robed allegories), each in its own pose: silhouettes stand 2 cm proud.
      const fig = RELIEF_FIGURES[reliefN++ % RELIEF_FIGURES.length];
      const fz = zf + sz * 0.02;
      for (const part of fig) k.add(S, part, trs(x, 3.52, fz, 0, sz > 0 ? 0 : Math.PI, 0, 1.02, 1.04, 1), MARBLE);
    }
  }
  // Inscriptions cut into the south faces of the central piers, and the rounded stones under the central jambs.
  for (const [x, lines] of [[-CX, ['ERECTED BY', 'JANE K SATHER', 'MDCCCCVIII']], [CX, ['IN MEMORY OF', 'PEDER SATHER', '1810-1886']]] as [number, string[]][]) {
    lines.forEach((line, i) => {
      const h = i === 1 ? 0.085 : 0.06, e = h / 6, adv = [...line].map((c) => (c === ' ' ? 2.6 : c === 'I' || c === '1' ? 2.8 : 5.4)), w = adv.reduce((p, q) => p + q, -1.4) * e;
      let u = x - w / 2;
      [...line].forEach((c, n) => {
        for (const st of GLYPHS[c] ?? []) for (let j = 0; j + 3 < st.length; j += 2) {
          const off = c === 'I' || c === '1' ? -1.3 : 0, at = (a: number, b: number) => V(u + (a + off) * e, 2.0 - i * 0.14 + b * e, HW + 0.002);
          k.bar(S, at(st[j], st[j + 1]), at(st[j + 2], st[j + 3]), 0.006, 0.011, g(0.4), V(0, 0, 1));
        }
        u += adv[n] * e;
      });
    });
  }
  for (const s of [-1, 1]) {
    const bot = Math.min(ground(s * JAMB_IN, 0), 0) - 0.3;
    k.boxMM(S, s * 3.56, bot, -0.3, s * (CX - HW), 0.26, 0.3, g(0.88)); k.cyl(S, s * 3.56, 0, bot, 0.26, 0.3, 0.3, 14, g(0.88)); k.cyl(S, s * 3.56, 0, 0.26, GATE.FOOT, 0.3, 0.24, 14, g(0.94)); k.boxMM(S, s * 3.56, 0.26, -0.26, s * (CX - HW), GATE.FOOT, 0.26, g(0.94));
    for (const x of [SIDE_IN + SIDE_W / 2, SIDE_OUT - SIDE_W / 2]) k.boxMM(S, s * x - SIDE_W / 2 - 0.06, Math.min(ground(s * x, 0), 0) - 0.3, -0.26, s * x + SIDE_W / 2 + 0.06, GATE.FOOT, 0.26, g(0.88));
  }

  buildBronze(k);

  // ---- bridge over Strawberry Creek ----------------------------------------------------------------------------
  const z0 = -0.8, z1 = -DECK_LEN;
  // deck slab
  {
    const tris: THREE.Vector3[][] = [];
    for (const [zs, zn] of [[z0, Z_FLARE], [Z_FLARE, Z_WIDE], [Z_WIDE, z1]]) {
      const hs = deckHalf(zs) + 0.4, hn = deckHalf(zn) + 0.4;
      const a = [V(-hs, deckY(zs), zs), V(hs, deckY(zs), zs), V(hn, deckY(zn), zn), V(-hn, deckY(zn), zn)];
      const b = a.map((p) => V(p.x, p.y - 0.65, p.z));
      tris.push(
        [a[0], a[1], a[2]], [a[0], a[2], a[3]], [b[0], b[2], b[1]], [b[0], b[3], b[2]],
        [a[1], b[1], b[2]], [a[1], b[2], a[2]], [a[0], b[3], b[0]], [a[0], a[3], b[3]],
      );
    }
    k.add(S, soup(tris), undefined, g(0.8));
  }
  // the deck widens to the outer piers behind the side gates
  const zFlare = Z_FLARE, flare = (s: number, dy = 0) => [V(s * DECK_HALF, deckY(z0) + dy, z0), V(s * (OX - 0.1), deckY(z0) + dy, z0), V(s * (DECK_HALF + 0.35), deckY(zFlare) + dy, zFlare), V(s * DECK_HALF, deckY(zFlare) + dy, zFlare)];
  /** Triangles of the flare facing up. */
  const flareTop = (s: number, dy: number) => { const [a, b, c, d] = flare(s, dy); return s > 0 ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]]; };
  for (const s of [-1, 1]) {
    const [, b, c] = flare(s), lo = (p: THREE.Vector3) => V(p.x, -3.9, p.z), wall = [[b, lo(b), lo(c)], [b, lo(c), c]];
    k.add(S, soup([...flareTop(s, 0), ...(s > 0 ? wall : wall.map(([p, q, r]) => [p, r, q]))]), undefined, g(0.86));
    k.add(PV, soup(flareTop(s, 0.015)), undefined, BRICK);
  }
  // side walls with an arch over the creek (the creek crosses diagonally: east side further south)
  for (const s of [-1, 1]) {
    const sxc = s > 0 ? 8.5 : 15.5, half = 3.8, bot = -3.9;
    const crown = deckY(-sxc) - 1.05;
    /** The wall follows the opening edge of the deck. */
    const bent = (geo: THREE.BufferGeometry, x: number) => {
      geo.applyMatrix4(trs(x, 0, 0, 0, Math.PI / 2, 0));
      const P = geo.getAttribute('position');
      for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + s * (deckHalf(P.getZ(i)) - DECK_HALF));
      return geo;
    };
    const pts: XY[] = [0.8, 4.2, 9, 14, 19, DECK_LEN].map((z): XY => [z, deckY(-z) - 0.02]);
    pts.push([DECK_LEN, bot], [sxc + half, bot]);
    for (let i = 0; i <= 16; i++) {
      const p = (i / 16) * Math.PI;
      pts.push([sxc + half * Math.cos(p), bot + (crown - bot) * Math.sin(p)]);
    }
    pts.push([sxc - half, bot], [0.8, bot]);
    const xFace = s > 0 ? DECK_HALF : -DECK_HALF - 0.5;
    k.add(S, bent(extrude(pts, 0.5, [], 1), xFace), undefined, g(0.86));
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
    k.add(S, bent(extrude(ringPts, 0.56, [], 1), xFace - 0.03), undefined, g(0.95));
  }
  // balustrades
  const baluster = new THREE.LatheGeometry(
    [[0.075, 0], [0.115, 0.26], [0.055, 0.56], [0.08, 0.7]].map(([r, y]) => new THREE.Vector2(r, y)), 4,
  );
  // the urn: fluted foot, gadrooned bowl, tall bell with a laurel band, broad lip
  const urnGeo = new THREE.LatheGeometry(
    [[0.37, 0], [0.22, 0.2], [0.18, 0.42], [0.25, 0.48], [0.2, 0.55], [0.43, 0.7], [0.46, 0.85], [0.38, 0.98], [0.5, 1.55], [0.65, 1.66], [0.61, 1.77], [0, 1.7]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 12,
  );
  /** An urn 2 m tall at (x, z), its square plinth on y; `yaw` turns plinth and handles. */
  const urn = (x: number, y: number, z: number, yaw: number, tone: number) => {
    const part = (dx: number, dy: number, dz: number, sx: number, sy: number, sz: number, t: number) => {
      const c = Math.cos(yaw), q = Math.sin(yaw);
      k.box(S, x + dx * c + dz * q, y + dy, z - dx * q + dz * c, sx, sy, sz, g(t), yaw);
    };
    part(0, 0.1, 0, 0.94, 0.2, 0.94, tone * 1.1);
    k.add(S, urnGeo, trs(x, y + 0.2, z), g(tone));
    k.add(S, new THREE.TorusGeometry(0.475, 0.05, 3, 12), trs(x, y + 1.62, z, Math.PI / 2), g(tone * 0.88)); // laurel
    for (const sg of [-1, 1]) {
      part(0, 1.24, sg * 0.43, 0.26, 0.22, 0.06, tone * 0.9);
      part(0, 1.38, sg * 0.46, 0.36, 0.07, 0.1, tone);
    }
  };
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
  for (const s of [-1, 1]) {
    // flared mouth from the outer pier to the deck edge, then straight along the deck
    balustrade(s * (OX - 0.2), -HW, s * (DECK_HALF + 0.2), zFlare, deckY(-HW), deckY(zFlare), false);
    const edge = (z: number) => s * (deckHalf(z) + 0.2);
    balustrade(edge(zFlare), zFlare, edge(Z_WIDE), Z_WIDE, deckY(zFlare), deckY(Z_WIDE));
    balustrade(edge(Z_WIDE), Z_WIDE, edge(-28), -27.7, deckY(Z_WIDE), deckY(-27.7));
    // urn on a square pedestal at the north end
    const px = edge(-28.5), pz = -28.5, py = Math.min(deckY(pz), ground(px, pz));
    const slab = (h: number, y0: number, y1: number, t: number) => k.boxMM(S, px - h, py + y0, pz - h, px + h, py + y1, pz + h, g(t));
    slab(0.64, -0.4, 0.3, 0.82); slab(0.6, 0.3, 1.2, 1.12); slab(0.63, 1.2, 1.28, 1.08); slab(0.67, 1.28, 1.4, 1.1);
    urn(px, py + 1.4, pz, 0, 1.0);
    colliderBoxes.push({ c: V(px, py + 0.5, pz), h: [0.66, 0.9, 0.66], walk: true });
    if (s < 0) {
      const e = 0.024, w = 4 * 5.4 * e;
      [...'1909'].forEach((c, n) => {
        // (a nine is a six upside down)
        for (const st of GLYPHS[c === '9' ? '6' : c] ?? []) for (let j = 0; j + 3 < st.length; j += 2) {
          const at = (a: number, b: number) => V(px + w / 2 - (n * 5.4 + (c === '9' ? 4 - a : a)) * e, py + 0.82 + (c === '9' ? 6 - b : b) * e, pz - 0.602);
          const a = at(st[j], st[j + 1]), b = at(st[j + 2], st[j + 3]), l = a.distanceTo(b) || 1, nx = ((b.y - a.y) / l) * 0.008, ny = (-(b.x - a.x) / l) * 0.008;
          const q = [V(a.x - nx, a.y - ny, a.z), V(b.x - nx, b.y - ny, b.z), V(b.x + nx, b.y + ny, b.z), V(a.x + nx, a.y + ny, a.z)];
          k.add(S, soup([[q[0], q[1], q[2]], [q[0], q[2], q[3]], [q[0], q[2], q[1]], [q[0], q[3], q[2]]]), undefined, g(0.6));
        }
      });
    }
    // the wing south of the gate: a curved solid parapet from the outer pier, balusters, an urn on a round pedestal
    const way: XY[] = [[OX, HW - 0.05], [OX + 0.03, 1.5], [OX + 0.22, 2.4], [OX + 0.68, 3.2]];
    const base = (x: number, z: number) => Math.min(ground(s * x, z), 0.12);
    for (let i = 0; i + 1 < way.length; i++) {
      const [[ax, az], [bx, bz]] = [way[i], way[i + 1]], a = V(s * ax, base(ax, az), az), b = V(s * bx, base(bx, bz), bz);
      const at = (p: THREE.Vector3, dy: number) => V(p.x, p.y + dy, p.z), up = V(0, 1, 0);
      k.bar(S, at(a, 0.35), at(b, 0.35), 0.4, 1.1, g(1.06), up);
      k.bar(S, at(a, 0.96), at(b, 0.96), 0.5, 0.12, g(1.1), up);
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      colliderBoxes.push({ c: V((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.35, (a.z + b.z) / 2), h: [l / 2 + 0.1, 0.68, 0.25], yaw: Math.atan2(-(b.z - a.z), b.x - a.x) });
    }
    const ux = OX + 3.7, uz = 6.3, uy = base(ux, uz);
    balustrade(s * way[3][0], way[3][1], s * (ux - 0.35), uz - 0.35, base(way[3][0], way[3][1]), uy);
    k.cyl(S, s * ux, uz, uy - 0.5, uy + 0.2, 0.62, 0.62, 18, g(0.98));
    k.cyl(S, s * ux, uz, uy + 0.2, uy + 0.95, 0.55, 0.55, 18, g(1.1));
    k.cyl(S, s * ux, uz, uy + 0.95, uy + 1.08, 0.62, 0.62, 18, g(1.12));
    urn(s * ux, uy + 1.08, uz, s * 0.87, 1.12);
    colliderBoxes.push({ c: V(s * ux, uy + 0.35, uz), h: [0.56, 0.73, 0.56], walk: true });
  }

  // ---- paving -------------------------------------------------------------------------------------------------
  // Draped grid in the local frame, normals straight up.
  const drape = (cols: number, rows: number, at: (i: number, j: number) => [number, number], off: number, tint: (x: number, z: number) => THREE.Color, level = ground) => {
    const pos: number[] = [], col: number[] = [], nor: number[] = [];
    const P3 = (i: number, j: number) => {
      const [x, z] = at(i, j);
      return [x, level(x, z) + off, z];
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
  // The creek bank sags under the gate: the apron stays level with the walk there and meets the ground to the south.
  const apronY = (x: number, z: number) => { const h = ground(x, z), w = Math.min(1, Math.max(0, (3.4 - z) / 2.2)) * Math.min(1, Math.max(0, (11.2 - Math.abs(x)) / 1.6)); return h + Math.max(0, -0.06 - h) * w; };
  let apron: THREE.BufferGeometry | undefined;
  // One brick colour: the paving shader varies each brick (cell tints read as a checkerboard).
  const brickTint = () => BRICK;
  // brick apron under and in front of the gate, flaring out at both sides; the round paving south of it belongs to
  // the plaza (src/landmarks/sproul-hall)
  {
    const za = -0.8, zb = 3.6, rows = 6;
    const cols = 24;
    // (as far as the wings beside it)
    const wing = (z: number) => OX + 0.1 + Math.max(0, z - 1.6) * 0.5 + Math.max(0, z - 3.2) * 0.33;
    const grid = (i: number, j: number): [number, number] => { const z = za + ((zb - za) * j) / rows; return [wing(z) * ((2 * i) / cols - 1), z]; };
    k.add(PV, drape(cols, rows, grid, 0.1, brickTint, apronY));
    apron = drape(cols, rows, grid, 0.03, brickTint, apronY);
    for (const s of [-1, 1]) k.add(PV, drape(6, 5, (i, j) => { const z = zb - 0.02 + (j / 5) * 3.6, b = wing(Math.min(z, 6)) - Math.max(0, z - 6) * 0.9, a = 6.4 + (j / 5) * 3.4; return [s * (a + (i / 6) * (b - a)), z]; }, 0.104, brickTint));
  }
  // bridge deck: blue-grey panels of washed aggregate between thin brick lines, a pale band each side, brick outside it
  {
    const lift = (x: number, z: number, dy = 0.015) => V(x, deckY(z) + dy, z);
    const flat = (x0: number, x1: number, zs: number, zn: number, dy: number, t: THREE.Color) => k.add(PV, soup([[lift(x0, zs, dy), lift(x1, zs, dy), lift(x1, zn, dy)], [lift(x0, zs, dy), lift(x1, zn, dy), lift(x0, zn, dy)]]), undefined, t);
    const PANEL = new THREE.Color(0x8b8f90), LINE = new THREE.Color(0xb07362), IN = 4.6, zp = -2.6;
    flat(-DECK_HALF, DECK_HALF, z0, zp, 0.015, BRICK);
    // the brick beside the panels widens with the deck
    for (const s of [-1, 1]) for (const [zs, zn] of [[zp, Z_FLARE], [Z_FLARE, Z_WIDE], [Z_WIDE, z1]]) {
      const q = [lift(s * IN, zs), lift(s * deckHalf(zs), zs), lift(s * deckHalf(zn), zn), lift(s * IN, zn)];
      k.add(PV, soup(s > 0 ? [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] : [[q[0], q[2], q[1]], [q[0], q[3], q[2]]]), undefined, BRICK);
    }
    for (const s of [-1, 1]) { const [c, d] = [s * (IN - 0.05), s * (IN + 0.35)].sort((x, y) => x - y); flat(c, d, zp, z1, 0.03, BAND); }
    flat(-IN, IN, zp, z1, 0.015, PANEL);
    for (let i = -2; i <= 2; i++) flat(i * 1.84 - 0.1, i * 1.84 + 0.1, zp, z1, 0.028, LINE);
    for (let z = zp; z > z1; z -= 2.45) flat(-IN, IN, z, z - 0.2, 0.03, LINE);
  }

  // ---- materials & meshes ------------------------------------------------------------------------------------
  const stone = (ctx.mats.granite as THREE.MeshStandardMaterial).clone();
  stone.vertexColors = true;
  stone.color.set(0xb9b9b4); // weathered grey granite
  const patina = (ctx.mats.copper as THREE.MeshStandardMaterial).clone();
  patina.vertexColors = true;
  patina.color.set(0x587a76); // blue-green bronze (photos 2021-22)
  patina.metalness = 0.12;
  patina.roughness = 0.6;
  // clear glass round a pale inner lamp, as in the photos
  const globe = new THREE.MeshStandardMaterial({ color: 0xb9c4c6, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0 });
  const paving = (ctx.mats.paving as THREE.MeshStandardMaterial | undefined)?.clone()
    ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // Herringbone square to the gate; the deck's panels are washed aggregate (Commons "Sather gate berkeley", 2022).
  paving.userData.pave = { bearing: TH, slab: 2.45, pebbles: true };
  const group = new THREE.Group();
  group.name = 'sather-gate';
  for (const m of k.meshes({ stone, patina, globe, paving })) {
    if (m.material === globe) m.onBeforeRender = () => { globe.emissiveIntensity = 0.05 + 2.2 * ctx.env.night; };
    if (m.material === paving || m.material === globe) { m.castShadow = false; m.userData.castShadow = false; }
    group.add(m);
  }
  group.userData.tris = k.tris;

  // ---- colliders, walkable deck, lamps -----------------------------------------------------------------------
  [-OX, -CX, CX, OX].forEach((x, i) => {
    const bot = pierBottoms[i];
    const c = toWorld(x, (bot + PIER_TOP) / 2, 0);
    ctx.addCollider({ kind: 'box', center: [c.x, c.y, c.z], half: [HW + 0.06, (PIER_TOP - bot) / 2, HW + 0.06], yaw: TH, walkableTop: true });
  });
  for (const s of [-1, 1]) {
    const c = toWorld((s * (JAMB_IN + JAMB_OUT)) / 2, SPRING / 2, 0);
    ctx.addCollider({ kind: 'box', center: [c.x, c.y, c.z], half: [(JAMB_OUT - JAMB_IN) / 2 + 0.05, SPRING / 2 + 0.3, 0.27], yaw: TH });
    for (const xs of [SIDE_IN + SIDE_W / 2, SIDE_OUT - SIDE_W / 2]) {
      const p = toWorld(s * xs, LINTEL / 2, 0);
      ctx.addCollider({ kind: 'box', center: [p.x, p.y, p.z], half: [SIDE_W / 2 + 0.05, LINTEL / 2 + 0.3, 0.24], yaw: TH });
    }
  }
  for (const b of colliderBoxes) {
    const c = b.c.clone().applyMatrix4(frame);
    const yaw = TH + (b.yaw ?? 0);
    ctx.addCollider({ kind: 'box', center: [c.x, c.y, c.z], half: b.h, yaw, walkableTop: !!b.walk });
  }
  {
    const geo = soup([
      ...[[z0, Z_FLARE], [Z_FLARE, Z_WIDE], [Z_WIDE, z1]].flatMap(([zs, zn]) => {
        const a = V(-deckHalf(zs), deckY(zs), zs), b = V(deckHalf(zs), deckY(zs), zs), c = V(deckHalf(zn), deckY(zn), zn), d = V(-deckHalf(zn), deckY(zn), zn);
        return [[a, b, c], [a, c, d]];
      }),
      ...flareTop(-1, 0), ...flareTop(1, 0),
    ]);
    geo.applyMatrix4(frame);
    const deck = new THREE.Mesh(geo);
    deck.name = 'sather-bridge-deck';
    deck.userData.walkable = true;
    ctx.addWalkable(deck);
    group.userData.deck = deck;
    if (apron) {
      apron.applyMatrix4(frame);
      const mesh = new THREE.Mesh(apron);
      mesh.name = 'sather-apron'; mesh.userData.walkable = true;
      ctx.addWalkable(mesh);
    }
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
