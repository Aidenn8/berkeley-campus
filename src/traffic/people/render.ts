/**
 * Draws the crowd: four instanced meshes (near and far bodies, near and far bikes), at most four draw calls
 * plus the near meshes in the shadow pass. Each frame the people in view are packed into the instance
 * buffers: transform, 16 joint values from anim.ts and the packed colours. Near people (within an adaptive
 * radius, capped) get the detailed body and cast shadows; everyone else the light body.
 */
import * as THREE from 'three';
import type { Quality } from '../../engine/types';
import type { SharedUniforms } from '../../world/uniforms';
import { MODE, makePoseInput, writePose } from './anim';
import { STYLE } from './appearance';
import { buildBikeGeometry, buildCrowdGeometry, triangleCount } from './body';
import { bikeDepthMaterial, bikeMaterial, crowdDepthMaterial, crowdMaterial } from './material';
import { KIND, ST, type PeopleSim } from './sim';

const STRIDE = 24; // floats per body instance: iA iB iC iD iCol0 iCol1
const BSTRIDE = 4; // per bike instance: iBike

interface Pool {
  mesh: THREE.InstancedMesh;
  data: Float32Array;
  buf: THREE.InstancedInterleavedBuffer;
  cap: number;
  count: number;
}

function bodyPool(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, name: string): Pool {
  const g = geo.clone();
  const data = new Float32Array(cap * STRIDE);
  const buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  buf.setUsage(THREE.DynamicDrawUsage);
  const names = ['iA', 'iB', 'iC', 'iD', 'iCol0', 'iCol1'];
  names.forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, k * 4)));
  const mesh = new THREE.InstancedMesh(g, mat, cap);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  return { mesh, data, buf, cap, count: 0 };
}

function bikePool(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, name: string): Pool {
  const g = geo.clone();
  const data = new Float32Array(cap * BSTRIDE);
  const buf = new THREE.InstancedInterleavedBuffer(data, BSTRIDE, 1);
  buf.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iBike', new THREE.InterleavedBufferAttribute(buf, 4, 0));
  const mesh = new THREE.InstancedMesh(g, mat, cap);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  return { mesh, data, buf, cap, count: 0 };
}

function commit(p: Pool, stride: number): void {
  p.mesh.count = p.count;
  p.mesh.visible = p.count > 0;
  if (!p.count) return;
  p.buf.clearUpdateRanges();
  p.buf.addUpdateRange(0, p.count * stride);
  p.buf.needsUpdate = true;
  p.mesh.instanceMatrix.clearUpdateRanges();
  p.mesh.instanceMatrix.addUpdateRange(0, p.count * 16);
  p.mesh.instanceMatrix.needsUpdate = true;
}

/** Tier settings: near radius, near cap, shadows. */
const TIER: Record<Quality, { near: number; nearCap: number; shadows: boolean; far: number }> = {
  high: { near: 34, nearCap: 170, shadows: true, far: 320 },
  medium: { near: 26, nearCap: 110, shadows: true, far: 280 },
  low: { near: 18, nearCap: 55, shadows: false, far: 220 },
};

export interface CrowdStats {
  near: number;
  far: number;
  bikes: number;
  triangles: number;
  drawCalls: number;
}

export class CrowdRenderer {
  readonly group = new THREE.Group();
  readonly stats: CrowdStats = { near: 0, far: 0, bikes: 0, triangles: 0, drawCalls: 0 };
  /** Camera frustum of the last update, for the simulation's "is this seen" question. */
  readonly frustum = new THREE.Frustum();
  private readonly near: Pool;
  private readonly far: Pool;
  private readonly bikeNear: Pool;
  private readonly bikeFar: Pool;
  private readonly tris: { near: number; far: number; bikeNear: number; bikeFar: number };
  private readonly mats: THREE.Material[];
  private readonly geos: THREE.BufferGeometry[];
  private readonly inp = makePoseInput();
  private readonly m4 = new THREE.Matrix4();
  private nearDist = TIER.high.near;
  private readonly camPos = new THREE.Vector3();
  private readonly sphere = new THREE.Sphere();

  constructor(shared: SharedUniforms) {
    this.group.name = 'people';
    const body = crowdMaterial(shared), bike = bikeMaterial(shared);
    const nearGeo = buildCrowdGeometry('near'), farGeo = buildCrowdGeometry('far');
    const bnGeo = buildBikeGeometry('near'), bfGeo = buildBikeGeometry('far');
    this.tris = { near: triangleCount(nearGeo), far: triangleCount(farGeo), bikeNear: triangleCount(bnGeo), bikeFar: triangleCount(bfGeo) };
    this.near = bodyPool(nearGeo, body, 200, 'people-near');
    this.far = bodyPool(farGeo, body, 420, 'people-far');
    this.bikeNear = bikePool(bnGeo, bike, 60, 'bikes-near');
    this.bikeFar = bikePool(bfGeo, bike, 120, 'bikes-far');
    const depth = crowdDepthMaterial(), bdepth = bikeDepthMaterial();
    this.near.mesh.customDepthMaterial = depth;
    this.bikeNear.mesh.customDepthMaterial = bdepth;
    this.near.mesh.receiveShadow = true;
    this.bikeNear.mesh.receiveShadow = true;
    this.group.add(this.near.mesh, this.far.mesh, this.bikeNear.mesh, this.bikeFar.mesh);
    this.mats = [body, bike, depth, bdepth];
    this.geos = [nearGeo, farGeo, bnGeo, bfGeo, this.near.mesh.geometry, this.far.mesh.geometry, this.bikeNear.mesh.geometry, this.bikeFar.mesh.geometry];
  }

  /** Whether a point is inside the last frame's view (within the drawing distance). */
  inView(x: number, y: number, z: number, maxDist = 230): boolean {
    const dx = x - this.camPos.x, dy = y - this.camPos.y, dz = z - this.camPos.z;
    if (dx * dx + dy * dy + dz * dz > maxDist * maxDist) return false;
    this.sphere.center.set(x, y, z);
    this.sphere.radius = 1.4;
    return this.frustum.intersectsSphere(this.sphere);
  }

  updateView(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m4);
    camera.getWorldPosition(this.camPos);
  }

  update(sim: PeopleSim, quality: Quality, time: number): void {
    const tier = TIER[quality];
    const near = this.near, far = this.far, bn = this.bikeNear, bf = this.bikeFar;
    near.count = far.count = bn.count = bf.count = 0;
    const cx = this.camPos.x, cy = this.camPos.y, cz = this.camPos.z;
    const nd2 = this.nearDist * this.nearDist, fd2 = tier.far * tier.far;
    const planes = this.frustum.planes;
    let nearWanted = 0;
    const inp = this.inp;
    for (let i = 0; i < sim.n; i++) {
      const x = sim.x[i], y = sim.y[i] + 0.9, z = sim.z[i];
      if (!Number.isFinite(x + y + z + sim.yaw[i])) continue;
      const dx = x - cx, dy = y - cy, dz = z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > fd2) continue;
      let inside = true;
      for (let k = 0; k < 6; k++) {
        const pl = planes[k];
        if (pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant < -1.3) { inside = false; break; }
      }
      if (!inside) continue;
      const isNear = d2 < nd2;
      if (isNear) nearWanted++;
      const pool = isNear && near.count < near.cap && nearWanted <= tier.nearCap ? near : far;
      if (pool.count >= pool.cap) continue;
      const slot = pool.count++;
      // Pose.
      const st = sim.state[i], kind = sim.kind[i];
      const bike = kind !== KIND.walker;
      const spd = sim.speed[i];
      inp.mode = bike ? MODE.bike : st === ST.sit ? MODE.sit : st === ST.chat ? MODE.chat : spd > 0.3 ? MODE.walk : MODE.stand;
      inp.phase = sim.phase[i];
      inp.speed = spd;
      inp.walk = bike || st === ST.sit || st === ST.chat ? 0 : Math.min(1, Math.max(0, (spd - 0.12) / 0.45));
      inp.sit = st === ST.sit ? sim.sitK[i] : 0;
      inp.bike = bike ? 1 : 0;
      inp.crank = sim.crank[i];
      inp.talk = st === ST.chat ? sim.talk[i] : 0;
      inp.phone = !bike && st !== ST.chat && (sim.style[i] & STYLE.phone) ? 1 : 0;
      inp.t = time + sim.seed[i] * 97;
      inp.seed = sim.seed[i];
      inp.headYaw = sim.headYaw[i];
      inp.headPitch = 0;
      const sT = sim.stagT[i];
      inp.stagger = sT > 0 ? Math.sin(Math.min(1, (0.9 - sT) / 0.2) * Math.PI / 2) * Math.min(1, sT / 0.45) : 0;
      inp.lean = sim.lean[i];
      inp.scale = sim.height[i];
      const o = slot * STRIDE;
      writePose(pool.data, o, inp);
      const D = pool.data;
      D[o + 16] = sim.cSkin[i]; D[o + 17] = sim.cHair[i]; D[o + 18] = sim.cTop[i]; D[o + 19] = sim.cBottom[i];
      D[o + 20] = sim.cShoes[i]; D[o + 21] = sim.cPack[i]; D[o + 22] = sim.style[i]; D[o + 23] = sim.cBike[i];
      // Transform: position, facing, height and build.
      const h = sim.height[i], w = sim.build[i] * (0.6 + 0.4 * h);
      const yaw = sim.yaw[i], c = Math.cos(yaw), s = Math.sin(yaw);
      const M = pool.mesh.instanceMatrix.array as Float32Array, m = slot * 16;
      M[m] = c * w; M[m + 1] = 0; M[m + 2] = -s * w; M[m + 3] = 0;
      M[m + 4] = 0; M[m + 5] = h; M[m + 6] = 0; M[m + 7] = 0;
      M[m + 8] = s * w; M[m + 9] = 0; M[m + 10] = c * w; M[m + 11] = 0;
      M[m + 12] = x; M[m + 13] = sim.y[i]; M[m + 14] = z; M[m + 15] = 1;
      if (bike) {
        const bp = pool === near ? bn : bf;
        if (bp.count < bp.cap) {
          const b = bp.count++;
          const BM = bp.mesh.instanceMatrix.array as Float32Array;
          BM.set(M.subarray(m, m + 16), b * 16);
          const bo = b * BSTRIDE;
          bp.data[bo] = sim.crank[i]; bp.data[bo + 1] = sim.wheel[i]; bp.data[bo + 2] = sim.lean[i]; bp.data[bo + 3] = sim.cBike[i];
        }
      }
    }
    // Hold the near count under the cap by shrinking the near radius (and let it grow back when there's room).
    if (nearWanted > tier.nearCap) this.nearDist = Math.max(10, this.nearDist * 0.97);
    else if (nearWanted < tier.nearCap * 0.75) this.nearDist = Math.min(tier.near, this.nearDist * 1.01 + 0.05);
    commit(near, STRIDE); commit(far, STRIDE); commit(bn, BSTRIDE); commit(bf, BSTRIDE);
    near.mesh.castShadow = tier.shadows;
    bn.mesh.castShadow = tier.shadows;
    near.mesh.receiveShadow = tier.shadows;
    bn.mesh.receiveShadow = tier.shadows;
    const S = this.stats;
    S.near = near.count; S.far = far.count; S.bikes = bn.count + bf.count;
    S.triangles = near.count * this.tris.near + far.count * this.tris.far + bn.count * this.tris.bikeNear + bf.count * this.tris.bikeFar;
    S.drawCalls = (near.count ? 1 : 0) + (far.count ? 1 : 0) + (bn.count ? 1 : 0) + (bf.count ? 1 : 0);
  }

  /** Triangles per body / bike at each level of detail. */
  triangles(): { near: number; far: number; bikeNear: number; bikeFar: number } { return { ...this.tris }; }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    for (const p of [this.near, this.far, this.bikeNear, this.bikeFar]) p.mesh.dispose();
  }
}

