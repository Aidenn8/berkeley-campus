/**
 * The sculptures and memorials that stand outdoors on campus, by their names in OpenStreetMap. Old works in the public
 * domain (The Football Players, the Mitchell Monument, the Macchi Bears) are modelled simply. Newer works are not copied:
 * each has a plain stand-in of about the right size, material and base. A name that is not listed here gets nothing, so
 * no invented sculpture stands anywhere. (Landmarks model some themselves: Lincoln at the Campanile, The Last Dryad by the
 * Faculty Club, the Golden Bear of Lower Sproul.)
 *
 * Sizes and materials: OSM tags; Smithsonian Art Inventories as quoted on waymarking.com (the pelican "with open beak and
 * outspread wings placed directly on the ground", Interior Force of volcanic stone on two granite uprights, Voyage of
 * metal on granite and concrete); UC Berkeley Library, "A Walk to Remembear"; BAMPFA (Within, painted steel, 128 x 102 x
 * 135 in); UC Berkeley News 2013 (Beasley's rings, about 12 by 15 feet, held at the water line by struts) and 2014 (the
 * Mitchell Monument, a granite pillar with a drinking fountain, 1905); photos on Flickr.
 */
import * as THREE from 'three';

export const ART_KINDS = [
  'artPlayers', 'artPillar', 'artBird', 'artFigure', 'artPiano', 'artBall', 'artRings', 'artUprights', 'artSweep', 'artTubes', 'artReeds',
  'artPost', 'artHoop', 'artSlab', 'artBear', 'artBearRock', 'artBearsLying', 'artBearsSitting', 'artLantern',
] as const;
export type ArtKind = (typeof ART_KINDS)[number];

export interface ArtSpec {
  kind: ArtKind;
  /** Colour (sRGB) of the painted parts. */
  color: number;
  /** The way its front (+z of the model) faces, radians: 0 = south, a quarter turn = east. */
  yaw: number;
  /** Half sizes of its collider: x, y, z. */
  box: [number, number, number];
  /** It stands in a pool, its foot this high over the ground. */
  afloat?: number;
}

const BRONZE = 0x655f48, OLD_BRONZE = 0x687b6c, STEEL = 0x73797d;

/** What stands where, by OSM name. */
export const ART: Record<string, ArtSpec> = {
  'The Football Players': { kind: 'artPlayers', color: OLD_BRONZE, yaw: 2.9, box: [1.1, 1.1, 1.1] },
  'Mitchell Monument': { kind: 'artPillar', color: 0xd8d2c2, yaw: 0.286, box: [0.36, 0.9, 0.3] },
  'The Pelican': { kind: 'artBird', color: 0x7d7a64, yaw: 0.3, box: [0.5, 1, 0.5] },
  'Pappy Waldorf': { kind: 'artFigure', color: 0x82684a, yaw: 0.9, box: [0.45, 0.75, 0.45] },
  'Student Union Piano': { kind: 'artPiano', color: 0x2f5f8c, yaw: 1.857, box: [0.78, 0.62, 0.34] },
  'Rotante Dal Foro Centrale': { kind: 'artBall', color: 0xa8713c, yaw: 0, box: [0.8, 1, 0.8] },
  'Rondo II': { kind: 'artRings', color: STEEL, yaw: 0.15, box: [0.1, 0.1, 0.1], afloat: 0.28 },
  'Interior Forge': { kind: 'artUprights', color: 0x5a5550, yaw: 0.286, box: [0.7, 1, 0.45] },
  Voyage: { kind: 'artSweep', color: BRONZE, yaw: 0.6, box: [0.8, 0.35, 0.8] },
  Within: { kind: 'artTubes', color: 0xc9501f, yaw: 0.4, box: [1.3, 1.5, 0.9] },
  'Earth Song Tuning Fork': { kind: 'artPost', color: 0xa83226, yaw: 0, box: [0.35, 1.6, 0.35] },
  'Folded Circle Trio': { kind: 'artHoop', color: STEEL, yaw: 0.7, box: [0.6, 0.5, 0.5] },
  'The Play 1982': { kind: 'artSlab', color: BRONZE, yaw: 0.3, box: [0.9, 0.9, 0.4] },
  'Grizzly Bear': { kind: 'artBearRock', color: 0x77787a, yaw: -0.5, box: [1, 0.5, 0.7] },
  'California Golden Bear': { kind: 'artBear', color: 0x5f4a30, yaw: 0.3, box: [0.95, 0.3, 0.5] },
  Smilodon: { kind: 'artBear', color: 0x54483a, yaw: 0.3, box: [0.95, 0.3, 0.5] },
  'Macchi Bears': { kind: 'artBearsLying', color: 0xa9a294, yaw: 0.286, box: [1.6, 0.6, 0.5] },
  'Les Bears': { kind: 'artBearsSitting', color: 0x5f4a30, yaw: 0.3, box: [0.7, 0.8, 0.5] },
  'Japanese Lanterns': { kind: 'artLantern', color: 0xffffff, yaw: 0, box: [0.4, 0.95, 0.4] },
};

/** Works that are not in the map data, each in a pool that is. */
export const MORE_ART: { pool: string; x: number; z: number; spec: ArtSpec }[] = [
  // a thicket of metal reeds in the Law School's pool ("Reflections on a still fountain near UC Berkeley's law school", Commons, 2022)
  { pool: 'Class of 1914 Fountain', x: 282.1, z: 281.5, spec: { kind: 'artReeds', color: 0x8d9090, yaw: 0, box: [0.1, 0.1, 0.1], afloat: 0.2 } },
];

export const artSpec = (name: string | undefined): ArtSpec | null => (name && ART[name]) || null;

// ---------------------------------------------------------------------------------------------------------
// Models: merged parts with the attributes the props' batch wants (position, normal, color, aPaint)

type V3 = [number, number, number];

export class Parts {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private paint: number[] = [];
  private c = new THREE.Color();

  /** Adds a geometry with the normals it has. `hex` null: painted with the instance's colour. */
  add(g0: THREE.BufferGeometry, hex: number | null = null, shade = 1): this {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    if (hex === null) this.c.setRGB(shade, shade, shade);
    else this.c.setHex(hex);
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i));
      this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.paint.push(hex === null ? 1 : 0);
    }
    if (g !== g0) g.dispose();
    g0.dispose();
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number | null = null, turn: V3 = [0, 0, 0]): this {
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateX(turn[0]).rotateZ(turn[2]).rotateY(turn[1]).translate(x, y + h / 2, z);
    return this.add(g, hex);
  }
  /** An upright cylinder or cone on (x, y, z). */
  drum(r0: number, r1: number, h: number, x: number, y: number, z: number, n = 16, hex: number | null = null): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z), hex);
  }
  /** A round limb from a to b. */
  limb(a: V3, b: V3, r0: number, r1 = r0, n = 7, hex: number | null = null): this {
    const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, n, 1, true).translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a);
    return this.add(g, hex);
  }
  /** An ellipsoid; `turn` about x, then z, then y. */
  blob(rx: number, ry: number, rz: number, x: number, y: number, z: number, detail = 1, hex: number | null = null, turn: V3 = [0, 0, 0]): this {
    const g = new THREE.IcosahedronGeometry(1, detail).scale(rx, ry, rz);
    g.rotateX(turn[0]).rotateZ(turn[2]).rotateY(turn[1]).translate(x, y, z);
    return this.add(g, hex);
  }
  /** A limb of several bones with round joints. */
  chain(pts: V3[], radii: number[], n = 7): this {
    for (let i = 1; i < pts.length; i++) {
      this.limb(pts[i - 1], pts[i], radii[i - 1], radii[i], n);
      this.blob(radii[i], radii[i], radii[i], ...pts[i], 1);
    }
    return this;
  }
  done(): THREE.BufferGeometry {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    out.setAttribute('aPaint', new THREE.Float32BufferAttribute(this.paint, 1));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  }
}

/** Two men in bronze on a round plate and a stone pedestal: one stands with the ball under his arm and a hand on the other, who kneels and binds his leg. */
function players(): THREE.BufferGeometry {
  const p = new Parts(), tan = 0xa3967c, rose = 0x9a8776;
  p.box(2.5, 0.72, 2.5, 0, -0.5, 0, rose).box(2.15, 0.2, 2.15, 0, 0.22, 0, tan).box(1.75, 1.2, 1.75, 0, 0.42, 0, tan);
  p.box(2.05, 0.16, 2.05, 0, 1.62, 0, rose).box(1.55, 0.32, 1.55, 0, 1.78, 0, tan);
  p.drum(0.78, 0.72, 0.16, 0, 2.1, 0, 24);
  const y = 2.26, x = -0.22;
  const at = (a: number, b: number, c: number): V3 => [x + a * 1.08, y + b * 1.08, c * 1.08];
  // The standing man.
  p.chain([at(-0.09, 0.93, 0), at(-0.11, 0.5, 0.04), at(-0.12, 0.08, -0.02)], [0.1, 0.068, 0.045]).chain([at(0.1, 0.93, 0), at(0.15, 0.5, 0.1), at(0.16, 0.08, 0.06)], [0.1, 0.068, 0.045]);
  p.box(0.11, 0.08, 0.28, x - 0.13, y, 0.04).box(0.11, 0.08, 0.28, x + 0.17, y, 0.13);
  p.blob(0.18, 0.15, 0.135, ...at(0, 0.95, 0)).blob(0.16, 0.24, 0.12, ...at(0, 1.12, 0)).blob(0.215, 0.22, 0.135, ...at(0, 1.33, 0));
  p.chain([at(0, 1.45, 0), at(0, 1.58, 0.02)], [0.065, 0.06]).blob(0.1, 0.13, 0.115, ...at(0, 1.7, 0.03));
  p.blob(0.085, 0.085, 0.085, ...at(-0.22, 1.43, 0)).blob(0.085, 0.085, 0.085, ...at(0.22, 1.43, 0));
  p.chain([at(-0.23, 1.43, 0), at(-0.37, 1.17, -0.04), at(-0.3, 0.98, 0.14)], [0.065, 0.052, 0.042]);
  p.blob(0.11, 0.11, 0.17, ...at(-0.29, 1.1, 0.1), 1, null, [0.5, 0, 0]); // the ball
  p.chain([at(0.23, 1.43, 0), at(0.36, 1.18, 0.06), at(0.5, 1.0, 0.12)], [0.065, 0.052, 0.042]);
  // The kneeling man, at his left.
  const k = (a: number, b: number, c: number): V3 => [0.3 + a, y + b, c];
  p.chain([k(0, 0.42, -0.08), k(0.02, 0.1, 0.28), k(0.0, 0.08, -0.22)], [0.11, 0.075, 0.05]); // on one knee
  p.chain([k(0.12, 0.42, -0.06), k(0.3, 0.5, 0.26), k(0.3, 0.07, 0.2)], [0.11, 0.075, 0.05]).box(0.11, 0.07, 0.27, 0.6, y, 0.27);
  p.blob(0.18, 0.16, 0.15, ...k(0.06, 0.44, -0.08)).blob(0.17, 0.24, 0.14, ...k(0.08, 0.62, 0.02), 1, null, [0.5, 0, 0]).blob(0.21, 0.2, 0.15, ...k(0.1, 0.8, 0.12), 1, null, [0.5, 0, 0]);
  p.chain([k(0.1, 0.9, 0.18), k(0.11, 0.98, 0.26)], [0.06, 0.058]).blob(0.1, 0.12, 0.12, ...k(0.11, 1.03, 0.3));
  p.chain([k(-0.1, 0.86, 0.14), k(-0.16, 0.58, 0.28), k(0.02, 0.42, 0.4)], [0.065, 0.052, 0.04]).chain([k(0.3, 0.86, 0.14), k(0.42, 0.6, 0.3), k(0.24, 0.42, 0.42)], [0.065, 0.052, 0.04]);
  return p.done();
}

/** A granite pillar, a little wider at the foot, with a ball on top and a bronze basin in front. */
function pillar(): THREE.BufferGeometry {
  const p = new Parts();
  p.add(new THREE.CylinderGeometry(0.41, 0.46, 1.22, 4, 1).rotateY(Math.PI / 4).toNonIndexed().scale(1, 1, 0.72).translate(0, 0.61, 0));
  p.box(0.74, 0.1, 0.56, 0, 0, 0);
  p.blob(0.29, 0.29, 0.29, 0, 1.49, 0, 3).drum(0.2, 0.17, 0.05, 0, 1.2, 0, 16);
  p.add(new THREE.SphereGeometry(0.24, 14, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.55, 0.8).translate(0, 0.98, 0.25), 0x3d4a40);
  p.drum(0.24, 0.24, 0.025, 0, 0.965, 0.25, 14, 0x3d4a40).limb([0, 1.0, 0.2], [0, 1.09, 0.28], 0.02, 0.015, 6, 0x3d4a40);
  return p.done();
}

/** A large plain bird in bronze, standing on the ground with raised wings and an open bill. */
function bird(): THREE.BufferGeometry {
  const p = new Parts();
  for (const s of [-1, 1]) p.chain([[s * 0.13, 0.42, 0], [s * 0.14, 0.06, 0.04]], [0.07, 0.05]).box(0.2, 0.05, 0.3, s * 0.15, 0, 0.1);
  p.blob(0.34, 0.5, 0.4, 0, 0.78, -0.05, 2, null, [0.35, 0, 0]);
  p.chain([[0, 1.08, 0.12], [0, 1.35, 0.1], [0, 1.6, 0.2]], [0.17, 0.11, 0.1]).blob(0.12, 0.12, 0.16, 0, 1.66, 0.26);
  p.limb([0, 1.68, 0.34], [0, 1.62, 0.98], 0.065, 0.02, 6).limb([0, 1.58, 0.32], [0, 1.36, 0.86], 0.075, 0.02, 6);
  p.box(0.3, 0.06, 0.4, 0, 0.45, -0.5, null, [-0.5, 0, 0]);
  for (const s of [-1, 1]) {
    // The wing: one long blade, thick at the shoulder.
    const g = new THREE.BoxGeometry(0.09, 1.5, 0.62, 1, 3, 1), P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      const t = (P.getY(i) + 0.75) / 1.5;
      P.setXYZ(i, P.getX(i) * (1 - 0.7 * t), P.getY(i), P.getZ(i) * (1 - 0.72 * t * t) - 0.2 * t);
    }
    g.rotateY(s * 1.05).rotateZ(-s * 0.32);
    g.computeVertexNormals();
    p.add(g.translate(s * 0.5, 1.42, -0.12));
  }
  return p.done();
}

/** A plain seated half-figure in bronze on a round concrete disc, with a low tablet in front. */
function figure(): THREE.BufferGeometry {
  const p = new Parts(), concrete = 0xb9ae9c;
  p.drum(1.35, 1.35, 0.44, 0, -0.3, 0, 32, concrete);
  p.box(0.62, 0.05, 0.36, 0.1, 0.14, 0.86, 0x3a342b);
  p.box(0.66, 0.42, 0.6, 0, 0.14, -0.1).blob(0.31, 0.2, 0.28, 0, 0.6, -0.08, 2);
  p.blob(0.28, 0.4, 0.2, 0, 0.88, -0.1, 2).blob(0.31, 0.17, 0.18, 0, 1.1, -0.1, 2);
  for (const s of [-1, 1]) p.chain([[s * 0.3, 1.1, -0.1], [s * 0.36, 0.78, -0.04], [s * 0.2, 0.62, 0.2]], [0.095, 0.08, 0.06]);
  p.limb([0, 1.18, -0.09], [0, 1.32, -0.07], 0.08, 0.075).blob(0.115, 0.15, 0.13, 0, 1.43, -0.05, 2);
  return p.done();
}

/** An upright piano and its bench, painted in one plain colour. */
function piano(): THREE.BufferGeometry {
  const p = new Parts();
  p.box(1.5, 1.2, 0.34, 0, 0.04, -0.14).box(1.56, 0.04, 0.4, 0, 1.24, -0.13).box(1.5, 0.16, 0.32, 0, 0.6, 0.17);
  for (const s of [-1, 1]) p.box(0.07, 0.6, 0.07, s * 0.69, 0, 0.27).box(0.05, 0.1, 0.3, s * 0.725, 0.76, 0.17);
  p.box(1.38, 0.025, 0.15, 0, 0.765, 0.24, 0xf0ece0);
  for (let i = 0; i < 36; i++) if (![2, 6].includes(i % 7)) p.box(0.02, 0.016, 0.09, -0.66 + (i + 0.5) * 0.0377, 0.79, 0.21, 0x17171a);
  p.box(1.2, 0.3, 0.02, 0, 0.86, 0.04, 0x20262c);
  p.box(0.8, 0.06, 0.34, 0, 0.44, 0.72, 0x3a2c20);
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(0.05, 0.44, 0.05, a * 0.36, 0, 0.72 + b * 0.13, 0x3a2c20);
  return p.done();
}

/** Plain steel rings through one another, about 4.5 m across, their feet on struts at the water line. */
function rings(): THREE.BufferGeometry {
  const p = new Parts(), r = 0.065;
  const ring = (R: number, x: number, y: number, z: number, yaw: number, tilt: number) =>
    p.add(new THREE.TorusGeometry(R, r, 6, 40).rotateX(tilt).rotateY(yaw).translate(x, y, z));
  ring(1.3, -0.95, 1.36, 0, 0.35, 0.1);
  ring(1.3, 0.95, 1.36, 0.1, -0.35, 0.1);
  ring(1.35, 0, 2.45, 0, 1.2, 0.15);
  for (const x of [-0.95, 0.95]) p.limb([x, -0.6, 0], [x, 0.1, 0], 0.03, 0.03, 6);
  return p.done();
}

/** Dark stone, roughly carved, across two granite uprights on a concrete slab. */
function uprights(): THREE.BufferGeometry {
  const p = new Parts();
  p.box(1.5, 0.72, 1.0, 0, -0.5, 0, 0xaca595);
  for (const s of [-1, 1]) p.box(0.28, 1.15, 0.5, s * 0.3, 0.22, 0, 0xa7a39b);
  p.blob(0.62, 0.42, 0.36, 0, 1.72, 0, 1).blob(0.36, 0.4, 0.3, 0.2, 2.02, 0.02, 1);
  return p.done();
}

/** Thin metal rods standing close together in shallow water, most upright, some leaning. */
function reeds(): THREE.BufferGeometry {
  const p = new Parts();
  const n = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };
  for (let i = 0; i < 70; i++) {
    const a = n(i) * Math.PI * 2, r = Math.sqrt(n(i + 100)) * 0.75, x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r * 0.7, h = 0.7 + n(i + 200) * 0.75;
    const lean = n(i + 300) > 0.82 ? 0.6 : 0.12;
    p.limb([x, -0.1, z], [x + (n(i + 400) - 0.5) * 2 * lean, h, z + (n(i + 500) - 0.5) * 2 * lean], 0.014, 0.012, 4);
  }
  return p.done();
}

/** A bent bronze band standing on a round base of granite and concrete. */
function sweep(): THREE.BufferGeometry {
  const p = new Parts();
  p.drum(0.95, 0.95, 0.65, 0, -0.3, 0, 20, 0xa9a397).drum(0.5, 0.45, 0.3, 0, 0.35, 0, 12, 0x8f8b85);
  const pts = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return new THREE.Vector3(Math.sin(t * 4.2) * 0.55, 0.6 + t * 1.5, Math.cos(t * 4.2) * 0.3 - 0.2); });
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.13, 7));
  p.blob(0.13, 0.13, 0.13, pts[8].x, pts[8].y, pts[8].z);
  return p.done();
}

/** Painted steel: two upright drums and a disc between them, 3.2 m tall. */
function tubes(): THREE.BufferGeometry {
  const p = new Parts();
  p.drum(0.62, 0.62, 3.2, -0.8, 0, 0, 24).drum(0.5, 0.5, 2.1, 0.85, 0, 0.35, 22);
  p.add(new THREE.CylinderGeometry(0.95, 0.95, 0.05, 28).rotateX(1.2).rotateY(0.6).translate(0.15, 1.5, 0.75));
  return p.done();
}

const HALF_BEAR = (p: Parts, y0: number, s = 1) => {
  const b = (rx: number, ry: number, rz: number, x: number, y: number, z: number, d = 1) => p.blob(rx * s, ry * s, rz * s, z * s, y0 + y * s, x * s, d);
  // Seen along +z: body, the hump of the shoulders, head, muzzle, ears, four legs.
  p.blob(0.34 * s, 0.39 * s, 0.7 * s, 0, y0 + 0.74 * s, 0, 2);
  b(0.31, 0.31, 0.34, 0.34, 0.88, 0, 2);
  b(0.185, 0.19, 0.22, 0.84, 0.82, 0, 2);
  b(0.09, 0.09, 0.15, 1.04, 0.76, 0);
  for (const e of [-1, 1]) b(0.07, 0.07, 0.045, 0.8, 1.01, e * 0.12);
  for (const [x, z, lean] of [[0.44, 0.18, 0.1], [0.36, -0.18, -0.06], [-0.46, 0.19, -0.05], [-0.36, -0.19, 0.08]] as const) {
    p.limb([z * s, y0 + 0.6 * s, x * s], [z * s, y0 + 0.08 * s, (x + lean) * s], 0.15 * s, 0.1 * s, 8);
    b(0.11, 0.07, 0.15, x + lean + 0.05, 0.06, z);
  }
};

/** A bear on all fours: on a low granite plinth or on a rough boulder. */
function bear(on: 'plinth' | 'rock'): THREE.BufferGeometry {
  const p = new Parts();
  if (on === 'plinth') p.box(1.0, 0.85, 1.9, 0, -0.3, 0, 0xb8b2a6).box(1.1, 0.05, 2.0, 0, 0.55, 0, 0xc8c2b6);
  else p.blob(0.95, 0.62, 1.25, 0, 0.2, 0, 1, 0x97876f).box(0.62, 0.12, 1.5, 0, 0.76, 0);
  HALF_BEAR(p, on === 'plinth' ? 0.6 : 0.88, on === 'rock' ? 0.75 : 1);
  return p.done();
}

/** Two bears lying on stone pedestals on either side of a walk. */
function bearsLying(): THREE.BufferGeometry {
  const p = new Parts();
  for (const s of [-1, 1]) {
    const x = s * 1.1;
    p.box(0.7, 0.75, 1.3, x, 0, 0, 0xb5ad9d).box(0.78, 0.07, 1.38, x, 0.75, 0, 0xbfb8a8);
    p.blob(0.27, 0.22, 0.52, x, 1.02, -0.08, 2).blob(0.16, 0.16, 0.18, x, 1.16, 0.45, 2).blob(0.08, 0.07, 0.12, x, 1.1, 0.6);
    for (const e of [-1, 1]) p.blob(0.055, 0.055, 0.04, x + e * 0.1, 1.3, 0.42).limb([x + e * 0.18, 0.9, 0.2], [x + e * 0.16, 0.87, 0.55], 0.08, 0.07, 7);
  }
  return p.done();
}

/** Two bears sitting back to back. */
function bearsSitting(): THREE.BufferGeometry {
  const p = new Parts();
  p.box(1.5, 0.45, 0.9, 0, 0, 0, 0xb8b2a6);
  for (const s of [-1, 1]) {
    p.blob(0.32, 0.45, 0.33, s * 0.3, 0.85, 0, 2).blob(0.2, 0.19, 0.19, s * 0.36, 1.38, 0, 2).blob(0.12, 0.08, 0.09, s * 0.54, 1.33, 0);
    for (const e of [-1, 1]) p.blob(0.05, 0.065, 0.05, s * 0.32, 1.55, e * 0.13).limb([s * 0.4, 0.58, e * 0.2], [s * 0.68, 0.54, e * 0.22], 0.12, 0.1, 7).limb([s * 0.4, 1.05, e * 0.22], [s * 0.62, 0.8, e * 0.16], 0.09, 0.07, 7);
  }
  return p.done();
}

/** A stone garden lantern: base, post, light box with openings, wide cap and finial. */
function lantern(): THREE.BufferGeometry {
  const p = new Parts(), stone = 0x9d978c;
  const six = (r0: number, r1: number, h: number, y: number) => p.add(new THREE.CylinderGeometry(r1, r0, h, 6).toNonIndexed().translate(0, y + h / 2, 0), stone);
  six(0.42, 0.38, 0.22, 0); six(0.13, 0.13, 0.75, 0.22); six(0.3, 0.36, 0.16, 0.97); six(0.26, 0.26, 0.36, 1.13);
  for (let k = 0; k < 3; k++) p.add(new THREE.BoxGeometry(0.16, 0.2, 0.03).translate(0, 1.31, 0.23).rotateY((k / 3) * Math.PI * 2 + Math.PI / 6), 0x2e2b27);
  six(0.55, 0.05, 0.32, 1.49); six(0.06, 0.06, 0.12, 1.81);
  p.blob(0.09, 0.09, 0.09, 0, 1.98, 0, 1, stone);
  return p.done();
}

export function artModels(): Record<ArtKind, THREE.BufferGeometry> {
  const granite = 0xb8b2a6;
  return {
    artPlayers: players(), artPillar: pillar(), artBird: bird(), artFigure: figure(), artPiano: piano(), artRings: rings(),
    artBall: new Parts().blob(1, 1, 1, 0, 0.97, 0, 3).done(),
    artUprights: uprights(), artSweep: sweep(), artTubes: tubes(), artReeds: reeds(),
    artPost: new Parts().drum(0.45, 0.45, 0.2, 0, 0, 0, 20, granite).drum(0.12, 0.12, 3.1, 0, 0.2, 0, 14).done(),
    artHoop: new Parts().box(1.2, 0.9, 1.0, 0, 0, 0, granite).add(new THREE.TorusGeometry(0.72, 0.12, 8, 32).translate(0, 1.72, 0)).done(),
    artSlab: new Parts().box(1.9, 0.5, 0.9, 0, 0, 0, granite).box(1.6, 1.3, 0.3, 0, 0.5, 0).done(),
    artBear: bear('plinth'), artBearRock: bear('rock'), artBearsLying: bearsLying(), artBearsSitting: bearsSitting(),
    artLantern: lantern(),
  };
}
