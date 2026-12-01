import * as THREE from 'three';
import type { CharacterLook, CharacterRig, CharacterState } from './types';
import { BONES, BONE_COUNT, B, DIM } from './skeleton';
import { buildBody, SLOT, SLOT_COUNT, type BodyGeometry } from './body';
import { buildBike, pedalPositions, type BikeModel } from './bike';
import { Animator, type AnimConfig } from './anim';
import { sanitizeLook } from './look';
import { applyCharacterNightLight } from './nightLight';

/** The rig plus a few extras for the engine and the dev page. */
export interface StudentRig extends CharacterRig {
  /** Triangle counts: whole body geometry, the part shown for the current look, and the bike. */
  triangles(): { visible: number; allVariants: number; bike: number };
  /** Override controller assumptions (wall distance when climbing, waterline when swimming, mantle timing). */
  configure(cfg: Partial<AnimConfig>): void;
  readonly skeleton: THREE.Skeleton;
  readonly animator: Animator;
  readonly look: CharacterLook;
}

/** Under a hat, hair is squashed a little and the hat grows a little, per style, so nothing pokes through. */
const HAT_FIT: Record<CharacterLook['hairStyle'], { hat: number; hair: number }> = {
  short: { hat: 1, hair: 0.96 },
  buzz: { hat: 0.98, hair: 1 },
  long: { hat: 1.01, hair: 0.97 },
  bun: { hat: 1, hair: 0.98 },
  curly: { hat: 1.05, hair: 0.92 },
};

const hsl = { h: 0, s: 0, l: 0 };
function shade(hex: string, amount = 0.12): THREE.Color {
  const c = new THREE.Color(hex);
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const l = hsl.l > 0.3 ? hsl.l - amount : hsl.l + amount * 1.2;
  return c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, l)), THREE.SRGBColorSpace);
}
function lum(hex: string): number {
  const c = new THREE.Color(hex);
  c.getHSL(hsl, THREE.SRGBColorSpace);
  return hsl.l;
}
function mix(a: string, b: string, t: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

function slotColors(look: CharacterLook): THREE.Color[] {
  const c: THREE.Color[] = new Array(SLOT_COUNT);
  const S = SLOT;
  const white = '#f4f1ea';
  c[S.skin] = new THREE.Color(look.skin);
  c[S.blush] = mix(look.skin, '#ff6b6b', 0.3);
  c[S.mouth] = mix(look.skin, '#4a1c1c', 0.72);
  c[S.eye] = new THREE.Color('#231915');
  c[S.eyeHi] = new THREE.Color('#ffffff');
  c[S.brow] = shade(look.hairColor, 0.1);
  c[S.hair] = new THREE.Color(look.hairColor);
  c[S.hairTie] = new THREE.Color(look.topColor);
  c[S.top] = new THREE.Color(look.topColor);
  c[S.topAccent] = shade(look.topColor, 0.1);
  c[S.topInner] = new THREE.Color(lum(look.topColor) > 0.75 ? '#2c2e34' : white);
  c[S.zip] = shade(look.topColor, 0.2);
  c[S.string] = new THREE.Color(lum(look.topColor) > 0.75 ? '#9a9da3' : white);
  c[S.bottoms] = new THREE.Color(look.bottomsColor);
  c[S.bottomsAccent] = shade(look.bottomsColor, 0.1);
  c[S.sock] = new THREE.Color(white);
  c[S.shoe] = new THREE.Color(look.shoesColor);
  c[S.sole] = new THREE.Color(lum(look.shoesColor) > 0.8 ? '#ddd5c6' : '#f2eee6');
  c[S.lace] = lum(look.shoesColor) > 0.8 ? shade(look.shoesColor, 0.08) : new THREE.Color(white);
  c[S.hat] = new THREE.Color(look.hatColor);
  c[S.hatAccent] = shade(look.hatColor, 0.1);
  c[S.pack] = new THREE.Color(look.backpackColor);
  c[S.packAccent] = shade(look.backpackColor, 0.13);
  return c;
}

function visibleParts(look: CharacterLook): Set<string> {
  const v = new Set<string>(['head', 'hands', 'shoes']);
  v.add('torso_' + look.top);
  v.add(look.top === 'tee' ? 'arms_short' : look.top === 'hoodie' ? 'arms_long' : 'arms_jacket');
  v.add('legs_' + look.bottoms);
  v.add('hair_' + look.hairStyle);
  if (look.hairStyle === 'bun' && look.hat !== 'beanie') v.add('bun');
  if (look.hairStyle === 'short' && look.hat === 'none') v.add('tuft');
  if (look.hat !== 'none') v.add('hat_' + look.hat);
  if (look.backpack) v.add('backpack');
  return v;
}

/** Builds the student: one skinned, vertex-coloured mesh on a code-built skeleton, plus a bike. */
export function createStudent(lookIn: CharacterLook): StudentRig {
  const root = new THREE.Group();
  root.name = 'student';
  const body = new THREE.Group();
  body.name = 'student-body';
  root.add(body);

  // Skeleton in bind pose (all rotations identity).
  const bones: THREE.Bone[] = BONES.map((d) => {
    const b = new THREE.Bone();
    b.name = d.name;
    return b;
  });
  BONES.forEach((d, i) => {
    const p = d.parent < 0 ? [0, 0, 0] : BONES[d.parent].at;
    bones[i].position.set(d.at[0] - p[0], d.at[1] - p[1], d.at[2] - p[2]);
    if (d.parent < 0) body.add(bones[i]);
    else bones[d.parent].add(bones[i]);
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const bindPos = bones.map((b) => b.position.clone());

  const bg: BodyGeometry = buildBody();
  const geo = bg.geometry;
  const baseIndex = (geo.getAttribute('skinIndex').array as Uint16Array).slice();
  const baseWeight = (geo.getAttribute('skinWeight').array as Float32Array).slice();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
  material.name = 'student';
  // Soft rim: lifts the ambient (sky) light at grazing angles so the silhouette reads against busy or dark
  // backgrounds. It scales with the scene's ambient light, so it fades out at night like everything else.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        float rimF = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
        reflectedLight.indirectDiffuse *= 1.0 + 0.9 * rimF * rimF * rimF;
      }`,
    );
    // Night: street-lamp pools and a soft cool rim (nightLight.ts).
    applyCharacterNightLight(shader);
  };
  material.customProgramCacheKey = () => 'student-rim-2';
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = 'student-mesh';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  body.add(mesh);
  mesh.bind(skeleton, new THREE.Matrix4());
  // Hidden parts collapse onto this bone.
  bones[B.hide].scale.setScalar(1e-5);

  const bikeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 });
  bikeMaterial.name = 'student-bike';
  const bike: BikeModel = buildBike(bikeMaterial);
  bike.group.visible = false;
  body.add(bike.group);

  const anim = new Animator();
  let look: CharacterLook = sanitizeLook(lookIn);
  let visibleTris = 0;

  function setLook(lk: CharacterLook): void {
    look = sanitizeLook(lk);
    // Colours.
    const cols = slotColors(look);
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const arr = col.array as Float32Array;
    for (let i = 0; i < bg.slots.length; i++) {
      const c = cols[bg.slots[i]];
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    col.needsUpdate = true;
    // Visibility: hidden parts are weighted fully to the zero-scale bone.
    const vis = visibleParts(look);
    const si = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sw = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
    const ia = si.array as Uint16Array;
    const wa = sw.array as Float32Array;
    visibleTris = 0;
    for (const [name, ranges] of bg.parts) {
      const on = vis.has(name);
      if (on) visibleTris += bg.tris.get(name) ?? 0;
      for (const [start, count] of ranges) {
        if (on) {
          ia.set(baseIndex.subarray(start * 4, (start + count) * 4), start * 4);
          wa.set(baseWeight.subarray(start * 4, (start + count) * 4), start * 4);
        } else {
          for (let v = start; v < start + count; v++) {
            ia[v * 4] = B.hide; ia[v * 4 + 1] = 0; ia[v * 4 + 2] = 0; ia[v * 4 + 3] = 0;
            wa[v * 4] = 1; wa[v * 4 + 1] = 0; wa[v * 4 + 2] = 0; wa[v * 4 + 3] = 0;
          }
        }
      }
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
    // Hat sits over the hair; a bun pokes out of a cap's back opening.
    const fit = look.hat === 'none' ? { hat: 1, hair: 1 } : HAT_FIT[look.hairStyle];
    bones[B.hat].scale.setScalar(fit.hat);
    // A hat flattens the top of the hair a bit more than the sides.
    bones[B.hair].scale.set(fit.hair, fit.hair === 1 ? 1 : fit.hair * 0.96, fit.hair);
    bones[B.bun].position.copy(bindPos[B.bun]);
    if (look.hat === 'cap') bones[B.bun].position.add(new THREE.Vector3(0, -0.105, 0.05));
  }

  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const pl = new THREE.Vector3();
  const pr = new THREE.Vector3();

  function update(dt: number, state: CharacterState): void {
    anim.update(dt, state, root);
    const P = anim.out;
    for (let i = 0; i < BONE_COUNT; i++) if (i !== B.hide) bones[i].quaternion.copy(P.q[i]);
    bones[B.hips].position.copy(P.hips);
    body.position.copy(P.bodyPos);
    body.quaternion.copy(P.bodyQ);
    // Secondary motion and blinks.
    bones[B.pack].quaternion.multiply(qTmp.setFromEuler(eTmp.set(anim.pack.a, 0, 0)));
    bones[B.hairBack].quaternion.multiply(qTmp.setFromEuler(eTmp.set(anim.hair.a, anim.hair.yaw, 0)));
    const eye = anim.eyeOpen;
    bones[B.eyeL].scale.set(1, eye, 1);
    bones[B.eyeR].scale.set(1, eye, 1);
    // Bike: shown only while riding; pops in and out.
    const wb = anim.weights.bike;
    bike.group.visible = wb > 0.01;
    if (bike.group.visible) {
      const t = Math.min(1, wb * 1.4);
      const k = 1.70158;
      const s = 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2);
      bike.group.scale.setScalar(Math.max(0.01, s));
      bike.rearWheel.rotation.x = -anim.wheel;
      bike.frontWheel.rotation.x = -anim.wheel;
      bike.crank.rotation.x = -anim.crank;
      pedalPositions(anim.crank, pl, pr);
      bike.pedalL.position.copy(pl);
      bike.pedalR.position.copy(pr);
      bike.steer.quaternion.setFromAxisAngle(bike.steerAxis, anim.steer);
    }
  }

  setLook(look);
  update(0, { mode: 'idle', speed: 0, vy: 0, grounded: true, climbSpeed: 0, lean: 0, turnRate: 0 });

  const bodyTrisAll = (geo.index ? geo.index.count : 0) / 3;
  return {
    root,
    height: DIM.height,
    setLook,
    update,
    skeleton,
    animator: anim,
    get look() {
      return { ...look };
    },
    triangles: () => ({ visible: visibleTris, allVariants: bodyTrisAll, bike: bike.triangles }),
    configure(cfg) {
      Object.assign(anim.cfg, cfg);
    },
    dispose() {
      root.removeFromParent();
      geo.dispose();
      material.dispose();
      bike.dispose();
      bikeMaterial.dispose();
      skeleton.dispose();
    },
  };
}
