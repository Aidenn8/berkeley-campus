/**
 * Bones of the student, in bind pose. Body space: metres, feet on y = 0, facing -z, character's right = +x.
 * Arms and legs hang straight down in bind pose, so each limb bone points along its local -y axis.
 */
export const B = {
  hips: 0, spine: 1, chest: 2, neck: 3, head: 4, eyeL: 5, eyeR: 6, hat: 7, hairBack: 8, bun: 9,
  shoulderL: 10, upperArmL: 11, forearmL: 12, handL: 13,
  shoulderR: 14, upperArmR: 15, forearmR: 16, handR: 17,
  thighL: 18, shinL: 19, footL: 20, thighR: 21, shinR: 22, footR: 23,
  pack: 24, hide: 25, hair: 26,
} as const;

export const BONE_COUNT = 27;

/** Proportions. Total height about 1.75 m; head a little large for a friendly read at a distance. */
export const DIM = {
  hipsY: 0.885,
  hipX: 0.086,
  hipJointY: 0.845,
  thigh: 0.395,
  shin: 0.37,
  ankleY: 0.08,
  spineY: 0.99,
  chestY: 1.17,
  neckY: 1.385,
  headY: 1.455,
  /** Head centre and radii (x, y, z): about a sixth of the height, for a friendly read at a distance. */
  headC: [0, 1.594, 0.004] as const,
  headR: [0.135, 0.148, 0.137] as const,
  shoulderX: 0.05,
  shoulderY: 1.35,
  armX: 0.172,
  armY: 1.362,
  upperArm: 0.265,
  forearm: 0.235,
  hand: 0.1,
  height: 1.75,
};

/** Eye centre on the face (x = +-EYE_X). */
export const EYE_X = 0.05;
export const EYE_Y = -0.008;
export function eyeZ(): number {
  const [, , hz] = DIM.headC;
  const [rx, ry, rz] = DIM.headR;
  return hz - rz * Math.sqrt(1 - (EYE_X / rx) ** 2 - (EYE_Y / ry) ** 2);
}

interface BoneDef {
  name: string;
  parent: number;
  /** Bind-pose position in body space. */
  at: [number, number, number];
}

function sideDefs(side: 'L' | 'R', s: number): BoneDef[] {
  const sh = side === 'L' ? B.shoulderL : B.shoulderR;
  const ua = side === 'L' ? B.upperArmL : B.upperArmR;
  const fa = side === 'L' ? B.forearmL : B.forearmR;
  const th = side === 'L' ? B.thighL : B.thighR;
  const sn = side === 'L' ? B.shinL : B.shinR;
  return [
    { name: 'shoulder' + side, parent: B.chest, at: [s * DIM.shoulderX, DIM.shoulderY, 0] },
    { name: 'upperArm' + side, parent: sh, at: [s * DIM.armX, DIM.armY, 0] },
    { name: 'forearm' + side, parent: ua, at: [s * DIM.armX, DIM.armY - DIM.upperArm, 0] },
    { name: 'hand' + side, parent: fa, at: [s * DIM.armX, DIM.armY - DIM.upperArm - DIM.forearm, 0] },
    { name: 'thigh' + side, parent: B.hips, at: [s * DIM.hipX, DIM.hipJointY, 0] },
    { name: 'shin' + side, parent: th, at: [s * DIM.hipX, DIM.hipJointY - DIM.thigh, 0] },
    { name: 'foot' + side, parent: sn, at: [s * DIM.hipX, DIM.ankleY, 0] },
  ];
}

/** Bone table indexed by the B constants. */
export const BONES: BoneDef[] = (() => {
  const [hx, hy, hz] = DIM.headC;
  const defs: BoneDef[] = [
    { name: 'hips', parent: -1, at: [0, DIM.hipsY, 0] },
    { name: 'spine', parent: B.hips, at: [0, DIM.spineY, 0] },
    { name: 'chest', parent: B.spine, at: [0, DIM.chestY, 0] },
    { name: 'neck', parent: B.chest, at: [0, DIM.neckY, 0] },
    { name: 'head', parent: B.neck, at: [0, DIM.headY, 0] },
    { name: 'eyeL', parent: B.head, at: [-EYE_X, hy + EYE_Y, eyeZ()] },
    { name: 'eyeR', parent: B.head, at: [EYE_X, hy + EYE_Y, eyeZ()] },
    { name: 'hat', parent: B.head, at: [hx, hy, hz] },
    { name: 'hairBack', parent: B.head, at: [0, hy + 0.02, hz + 0.075] },
    { name: 'bun', parent: B.head, at: [0, hy + 0.11, hz + 0.075] },
  ];
  const l = sideDefs('L', -1);
  const r = sideDefs('R', 1);
  defs.push(l[0], l[1], l[2], l[3], r[0], r[1], r[2], r[3], l[4], l[5], l[6], r[4], r[5], r[6]);
  defs.push({ name: 'pack', parent: B.chest, at: [0, 1.31, 0.115] });
  defs.push({ name: 'hide', parent: B.hips, at: [0, DIM.hipsY, 0] });
  defs.push({ name: 'hair', parent: B.head, at: [hx, hy, hz] });
  return defs;
})();

/** Bone offset from its parent in bind pose (all bind rotations are identity). */
export function boneOffset(i: number): [number, number, number] {
  const d = BONES[i];
  if (d.parent < 0) return [...d.at];
  const p = BONES[d.parent].at;
  return [d.at[0] - p[0], d.at[1] - p[1], d.at[2] - p[2]];
}
