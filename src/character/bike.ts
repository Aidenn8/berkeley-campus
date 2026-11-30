import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blob, pathTube, rod } from './shapes';

/** City bike geometry, in the rider's body space (ground y = 0, facing -z). */
export const BIKE = {
  wheelR: 0.335,
  rearAxle: new THREE.Vector3(0, 0.335, 0.52),
  frontAxle: new THREE.Vector3(0, 0.335, -0.5),
  bb: new THREE.Vector3(0, 0.285, 0.08),
  crank: 0.165,
  pedalX: 0.112,
  /** Top of the saddle and where the rider's hips sit. */
  saddle: new THREE.Vector3(0, 0.865, 0.3),
  /** Steering axis: bottom and top of the head tube. */
  headLo: new THREE.Vector3(0, 0.66, -0.405),
  headHi: new THREE.Vector3(0, 0.83, -0.36),
  /** Handlebar grips (centre of the hand). */
  grip: new THREE.Vector3(0.24, 0.98, -0.2),
  /** Crank turns per wheel turn (gear ratio). */
  gear: 3.0,
};

const COL = {
  frame: '#2f8f83',
  cream: '#efe6d3',
  tyre: '#28292d',
  metal: '#b7bcc4',
  dark: '#3a3c42',
  leather: '#6e4631',
};

function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(parts, false);
  if (!m) throw new Error('bike: merge failed');
  for (const g of parts) g.dispose();
  return m;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Fender arc around an axle; angles in degrees from straight ahead (-z) over the top (+y). */
function fender(axle: THREE.Vector3, a0: number, a1: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const R = BIKE.wheelR + 0.028;
  for (let i = 0; i <= 14; i++) {
    const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / 14);
    pts.push(v(axle.x, axle.y + R * Math.sin(a), axle.z - R * Math.cos(a)));
  }
  return pathTube(pts, 0.03, 0.007, 6, { up: v(1, 0, 0), caps: true });
}

function wheel(): THREE.BufferGeometry {
  const R = BIKE.wheelR;
  const parts: THREE.BufferGeometry[] = [];
  const tyre = new THREE.TorusGeometry(R - 0.022, 0.022, 6, 24);
  tyre.rotateY(Math.PI / 2);
  parts.push(paint(tyre, COL.tyre));
  const rim = new THREE.TorusGeometry(R - 0.048, 0.008, 4, 24);
  rim.rotateY(Math.PI / 2);
  parts.push(paint(rim, COL.metal));
  const hub = new THREE.CylinderGeometry(0.022, 0.022, 0.075, 8);
  hub.rotateZ(Math.PI / 2);
  parts.push(paint(hub, COL.metal));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const side = i % 2 ? 1 : -1;
    const s = rod(v(side * 0.03, 0, 0), v(0, Math.cos(a) * (R - 0.05), Math.sin(a) * (R - 0.05)), 0.0028, 3, false);
    parts.push(paint(s, COL.metal));
  }
  return merge(parts);
}

/** Frame (fixed), fork + bars (steer), wheels (spin), crank (turns) and pedals (stay level). */
export interface BikeModel {
  group: THREE.Group;
  steer: THREE.Group;
  frontWheel: THREE.Mesh;
  rearWheel: THREE.Mesh;
  crank: THREE.Group;
  pedalL: THREE.Mesh;
  pedalR: THREE.Mesh;
  /** Steering axis (unit, body space, through headLo). */
  steerAxis: THREE.Vector3;
  triangles: number;
  dispose(): void;
}

export function buildBike(material: THREE.Material): BikeModel {
  const { bb, rearAxle: ra, frontAxle: fa, headLo, headHi } = BIKE;
  const group = new THREE.Group();
  group.name = 'bike';
  const seatTop = v(0, 0.76, 0.245);
  const frame: THREE.BufferGeometry[] = [
    paint(rod(bb, seatTop, 0.019, 7), COL.frame),
    paint(rod(v(0, 0.745, 0.24), headHi.clone().add(v(0, -0.03, 0.008)), 0.018, 7), COL.frame),
    paint(rod(bb, headLo.clone().add(v(0, 0.03, -0.008)), 0.021, 7), COL.frame),
    paint(rod(headLo, headHi, 0.024, 8), COL.frame),
    paint(rod(seatTop, BIKE.saddle.clone().add(v(0, -0.03, -0.012)), 0.012, 6), COL.metal),
    paint(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 10).rotateZ(Math.PI / 2).translate(bb.x, bb.y, bb.z), COL.frame),
  ];
  for (const s of [-1, 1]) {
    frame.push(paint(rod(bb.clone().add(v(s * 0.02, 0, 0)), ra.clone().add(v(s * 0.05, 0, 0)), 0.011, 6), COL.frame));
    frame.push(paint(rod(v(s * 0.012, 0.73, 0.235), ra.clone().add(v(s * 0.05, 0, 0)), 0.01, 6), COL.frame));
  }
  // Saddle: wider at the back.
  frame.push(
    paint(
      blob([0, BIKE.saddle.y - 0.018, BIKE.saddle.z + 0.01], [0.075, 0.026, 0.125], {
        seg: [10, 6],
        power: 0.75,
        shape: (p) => {
          p.x *= 0.55 + 0.45 * Math.min(1, Math.max(0, (p.z + 1) / 1.4));
        },
      }),
      COL.leather,
    ),
  );
  // Rear fender and rack, chain, rear cog.
  frame.push(paint(fender(ra, 40, 195), COL.cream));
  const rackY = 0.73;
  frame.push(paint(new THREE.BoxGeometry(0.13, 0.016, 0.3).translate(0, rackY, ra.z - 0.02), COL.dark));
  for (const s of [-1, 1]) frame.push(paint(rod(v(s * 0.055, rackY, ra.z + 0.1), ra.clone().add(v(s * 0.055, 0, 0)), 0.007, 4), COL.dark));
  frame.push(paint(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 12).rotateZ(Math.PI / 2).translate(0.055, ra.y, ra.z), COL.dark));
  for (const dy of [0.09, -0.09]) {
    const k = dy > 0 ? 0.04 : -0.04;
    frame.push(paint(rod(v(0.062, bb.y + dy, bb.z), v(0.058, ra.y + k, ra.z), 0.0055, 4, false), COL.dark));
  }
  const frameMesh = new THREE.Mesh(merge(frame), material);
  group.add(frameMesh);

  // Steering assembly rotates about the head tube axis.
  const steerAxis = new THREE.Vector3().subVectors(headHi, headLo).normalize();
  const steer = new THREE.Group();
  steer.position.copy(headLo);
  group.add(steer);
  const rel = (p: THREE.Vector3) => p.clone().sub(headLo);
  const g = BIKE.grip;
  const sp: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    sp.push(paint(rod(rel(v(s * 0.035, headLo.y + 0.02, headLo.z)), rel(fa.clone().add(v(s * 0.045, 0, 0))), 0.012, 6), COL.frame));
  }
  sp.push(paint(rod(rel(headLo.clone().add(v(0, 0.03, 0))), rel(headLo.clone().add(v(-0.035, 0.03, 0))), 0.02, 6), COL.frame));
  sp.push(paint(rod(rel(headLo.clone().add(v(0, 0.03, 0))), rel(headLo.clone().add(v(0.035, 0.03, 0))), 0.02, 6), COL.frame));
  const stemTop = v(0, 0.97, -0.37);
  sp.push(paint(rod(rel(headHi), rel(stemTop), 0.014, 6), COL.metal));
  // Swept-back city bars.
  const bar = [
    v(-g.x - 0.03, g.y, g.z + 0.02),
    v(-g.x + 0.02, g.y + 0.002, g.z - 0.03),
    v(-0.17, g.y - 0.01, -0.33),
    v(-0.06, stemTop.y + 0.01, -0.385),
    v(0.06, stemTop.y + 0.01, -0.385),
    v(0.17, g.y - 0.01, -0.33),
    v(g.x - 0.02, g.y + 0.002, g.z - 0.03),
    v(g.x + 0.03, g.y, g.z + 0.02),
  ].map(rel);
  sp.push(paint(pathTube(bar, 0.011, 0.011, 6, { caps: true }), COL.metal));
  for (const s of [-1, 1]) {
    const a = v(s * (g.x - 0.045), g.y + 0.001, g.z - 0.012);
    const b = v(s * (g.x + 0.04), g.y, g.z + 0.022);
    sp.push(paint(rod(rel(a), rel(b), 0.018, 7), COL.leather));
  }
  sp.push(paint(fender(rel(fa), 12, 150), COL.cream));
  // Small bell and a front lamp.
  sp.push(paint(blob([-0.13 - headLo.x, g.y + 0.025 - headLo.y, -0.335 - headLo.z], [0.016, 0.012, 0.016], { seg: [8, 5] }), COL.metal));
  sp.push(paint(blob([0, 0.77 - headLo.y, -0.43 - headLo.z], [0.03, 0.03, 0.034], { seg: [8, 6] }), COL.cream));
  const steerMesh = new THREE.Mesh(merge(sp), material);
  steer.add(steerMesh);

  const wheelGeo = wheel();
  const rearWheel = new THREE.Mesh(wheelGeo, material);
  rearWheel.position.copy(ra);
  group.add(rearWheel);
  const frontWheel = new THREE.Mesh(wheelGeo, material);
  frontWheel.position.copy(rel(fa));
  steer.add(frontWheel);

  // Crank with chainring; pedals are separate so they stay level.
  const crank = new THREE.Group();
  crank.position.copy(bb);
  group.add(crank);
  const L = BIKE.crank;
  const cg: THREE.BufferGeometry[] = [
    paint(new THREE.TorusGeometry(0.09, 0.008, 4, 20).rotateY(Math.PI / 2).translate(0.062, 0, 0), COL.metal),
    paint(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 12).rotateZ(Math.PI / 2).translate(0.062, 0, 0), COL.dark),
    paint(new THREE.BoxGeometry(0.014, L + 0.03, 0.026).translate(0.075, L / 2, 0), COL.metal),
    paint(new THREE.BoxGeometry(0.014, L + 0.03, 0.026).translate(-0.075, -L / 2, 0), COL.metal),
  ];
  crank.add(new THREE.Mesh(merge(cg), material));
  const pedalGeo = paint(new THREE.BoxGeometry(0.085, 0.02, 0.06), COL.dark);
  const pedalR = new THREE.Mesh(pedalGeo, material);
  const pedalL = new THREE.Mesh(pedalGeo, material);
  group.add(pedalL, pedalR);

  const meshes = [frameMesh, steerMesh, rearWheel, frontWheel, pedalL, pedalR, crank.children[0] as THREE.Mesh];
  let triangles = 0;
  for (const m of meshes) {
    m.castShadow = true;
    m.receiveShadow = true;
    const geo = m.geometry;
    triangles += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  }
  return {
    group,
    steer,
    frontWheel,
    rearWheel,
    crank,
    pedalL,
    pedalR,
    steerAxis,
    triangles,
    dispose() {
      const seen = new Set<THREE.BufferGeometry>();
      for (const m of meshes) if (!seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    },
  };
}

/** Pedal spindle centres in body space for a crank angle (right pedal up at angle 0, turning forward). */
export function pedalPositions(angle: number, outL: THREE.Vector3, outR: THREE.Vector3): void {
  const { bb, crank: L, pedalX } = BIKE;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  outR.set(pedalX, bb.y + L * c, bb.z - L * s);
  outL.set(-pedalX, bb.y - L * c, bb.z + L * s);
}
