/**
 * Local frame for Sproul Hall and Upper Sproul Plaza: u runs east across the building (toward Barrow Lane),
 * v runs south along its west front (toward Bancroft Way), y is absolute height (m above sea level).
 * The building and Telegraph's axis are turned 9.75 deg clockwise from grid north (OSM footprint w24025028).
 */
import * as THREE from 'three';

export const O_X = -97.3;
export const O_Z = 277.2;
export const TH = (9.75 * Math.PI) / 180;
export const COS = Math.cos(TH);
export const SIN = Math.sin(TH);

export const wx = (u: number, v: number) => O_X + u * COS + v * SIN;
export const wz = (u: number, v: number) => O_Z - u * SIN + v * COS;
export const toU = (x: number, z: number) => (x - O_X) * COS - (z - O_Z) * SIN;
export const toV = (x: number, z: number) => (x - O_X) * SIN + (z - O_Z) * COS;

export function frameMatrix(): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(O_X, 0, O_Z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), TH),
    new THREE.Vector3(1, 1, 1),
  );
}

/** World xz polygon (counter-clockwise seen from above) of a local u/v rectangle. */
export function rectPoly(u0: number, u1: number, v0: number, v1: number): [number, number][] {
  // CCW seen from above (+y) in world x/z with z south means clockwise in (x, z) maths terms.
  return [[wx(u0, v0), wz(u0, v0)], [wx(u0, v1), wz(u0, v1)], [wx(u1, v1), wz(u1, v1)], [wx(u1, v0), wz(u1, v0)]];
}

// ---- building plan (local metres), from the OSM footprint and the 2021 lidar surface ---------------------
/** Centre block: west face, east face (it rises straight out of the low range there), north and south ends. */
export const CB = { u0: 3.3, u1: 23.3, v0: -26.2, v1: 25.4 };
/** North and south wings, projecting west of the centre block, each with a courtyard side set back from it. */
export const NW = { u0: -6.1, u1: 32.1, v0: -41.9, v1: -28.3 };
export const SW = { u0: -6.1, u1: 32.1, v0: 27.5, v1: 41.1 };
/** Lower flat-roofed range along the east side. */
export const EL = { u0: 23.3, u1: 33.1, v0: -26.4, v1: 26.6 };
/** Attic storey set back behind the main cornice: plan and eave height (lidar: 104.6 at the tile edge). */
export const ATTIC = { u0: 5.0, u1: 23.3, v0: -23.9, v1: 23.1, eave: 104.6 };
/** Portico pavilion with four Ionic columns in antis. */
export const PORTICO = { u0: 0.4, u1: 3.4, v0: -7.5, v1: 7.5 };

// ---- heights (m above sea level) ------------------------------------------------------------------------
/** Main floor = top landing / portico floor (lidar ground at the top of the Savio Steps, 86.5-86.6). */
export const F = 86.6;
/** Centre block cornice / eave and hipped-roof ridge (lidar surface 102.4-102.6 and 109.0-109.1). */
export const CB_EAVE = 102.3;
export const CB_RIDGE = 109.0;
/** Wing cornice / eave and ridge (lidar 97.3-97.5 and 100.0-100.4). */
export const W_EAVE = 97.4;
export const W_RIDGE = 100.3;
/** Flat roof of the east range (lidar 91.8). */
export const EL_TOP = 91.8;
/** Column capital top / architrave bottom, pediment apex (lidar 104.1-104.2 over the portico). */
export const COL_TOP = 98.7;
export const PED_APEX = 104.3;

// ---- Savio Steps (lidar ground: plaza 83.2, landings 83.85 and 84.7, top 86.6) ---------------------------
export const STEPS = {
  vMin: -15.5,
  vMax: 14.5,
  /** flight 1 (4 risers), landing 1, flight 2 (5 risers), landing 2, main flight (12 risers), top landing */
  f1: [-24.3, -22.0] as const,
  f2: [-15.6, -13.85] as const,
  main: [-6.2, -0.2] as const,
  mainV: 10.0,
  levels: [83.2, 83.88, 84.75, F] as const,
};

/** Ludwig's Fountain centre (lidar rim ring, 0.5 m cells) in world x/z, outer radius and rim height. */
export const FOUNTAIN = { x: -144.4, z: 277.3, r: 3.6, rim: 0.45 };
