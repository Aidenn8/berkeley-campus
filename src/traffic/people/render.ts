/**
 * Draws the crowd: four instanced meshes (near, mid and far bodies, and bikes), at most four draw calls plus
 * the near and mid bodies and the bikes in the shadow pass. Each frame the people in view are packed into the
 * instance buffers: transform, 16 joint values from anim.ts and the packed colours. Near people (within an
 * adaptive radius, capped) get the detailed body with faces and hands, the next ring the mid body (both cast
 * shadows), everyone else the light far body.
 */
import * as THREE from 'three';
import type { Quality } from '../../engine/types';
import type { SharedUniforms } from '../../world/uniforms';
import { MODE, makePoseInput, writePose } from './anim';
import { BAG, STYLE } from './appearance';
import { buildBikeGeometry, buildCrowdGeometry, triangleCount } from './body';
import { bikeDepthMaterial, bikeMaterial, crowdDepthMaterial, crowdMaterial } from './material';
import { KIND, ST, type PeopleSim } from './sim';
import { KP, knockAt, knockBody, knockPose, pointOver, type KnockBody, type KnockSample } from './knock';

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

/** Tier settings: near and mid radii and caps, shadows, drawing distance. */
const TIER: Record<Quality, { near: number; nearCap: number; mid: number; midCap: number; shadows: boolean; far: number }> = {
  high: { near: 18, nearCap: 60, mid: 50, midCap: 190, shadows: true, far: 320 },
  medium: { near: 13, nearCap: 40, mid: 38, midCap: 130, shadows: true, far: 280 },
  low: { near: 9, nearCap: 18, mid: 26, midCap: 70, shadows: false, far: 220 },
};

export interface CrowdStats {
  near: number;
  mid: number;
  far: number;
  bikes: number;
  triangles: number;
  drawCalls: number;
}

export class CrowdRenderer {
  readonly group = new THREE.Group();
  readonly stats: CrowdStats = { near: 0, mid: 0, far: 0, bikes: 0, triangles: 0, drawCalls: 0 };
  /** Camera frustum of the last update, for the simulation's "is this seen" question. */
  readonly frustum = new THREE.Frustum();
  private readonly near: Pool;
  private readonly mid: Pool;
  private readonly far: Pool;
  private readonly bikes: Pool;
  private readonly tris: { near: number; mid: number; far: number; bike: number };
  private readonly mats: THREE.Material[];
  private readonly geos: THREE.BufferGeometry[];
  private readonly inp = makePoseInput();
  private readonly m4 = new THREE.Matrix4();
  private nearDist = TIER.high.near;
  private midDist = TIER.high.mid;
  private readonly camPos = new THREE.Vector3();
  private readonly sphere = new THREE.Sphere();
  // Knockdowns (Scooter Chaos): the whole body tilts on the instance transform.
  private readonly ks: KnockSample = { phase: KP.done, u: 1, t: 0 };
  private readonly kb: KnockBody = { tilt: 0, roll: 0, air: 0, spin: 0 };
  private readonly mA = new THREE.Matrix4();
  private readonly mB = new THREE.Matrix4();

  constructor(shared: SharedUniforms) {
    this.group.name = 'people';
    const body = crowdMaterial(shared), bike = bikeMaterial(shared);
    const nearGeo = buildCrowdGeometry('near'), midGeo = buildCrowdGeometry('mid'), farGeo = buildCrowdGeometry('far');
    const bGeo = buildBikeGeometry('near');
    this.tris = { near: triangleCount(nearGeo), mid: triangleCount(midGeo), far: triangleCount(farGeo), bike: triangleCount(bGeo) };
    this.near = bodyPool(nearGeo, body, 80, 'people-near');
    this.mid = bodyPool(midGeo, body, 240, 'people-mid');
    this.far = bodyPool(farGeo, body, 420, 'people-far');
    this.bikes = bikePool(bGeo, bike, 180, 'bikes');
    const depth = crowdDepthMaterial(), bdepth = bikeDepthMaterial();
    this.near.mesh.customDepthMaterial = depth;
    this.mid.mesh.customDepthMaterial = depth;
    this.bikes.mesh.customDepthMaterial = bdepth;
    this.group.add(this.near.mesh, this.mid.mesh, this.far.mesh, this.bikes.mesh);
    this.mats = [body, bike, depth, bdepth];
    this.geos = [nearGeo, midGeo, farGeo, bGeo, this.near.mesh.geometry, this.mid.mesh.geometry, this.far.mesh.geometry, this.bikes.mesh.geometry];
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
    const near = this.near, mid = this.mid, far = this.far, bp = this.bikes;
    near.count = mid.count = far.count = bp.count = 0;
    const cx = this.camPos.x, cy = this.camPos.y, cz = this.camPos.z;
    const nd2 = this.nearDist * this.nearDist, md2 = this.midDist * this.midDist, fd2 = tier.far * tier.far;
    const planes = this.frustum.planes;
    let nearWanted = 0, midWanted = 0;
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
      const isNear = d2 < nd2, isMid = !isNear && d2 < md2;
      if (isNear) nearWanted++;
      if (isMid) midWanted++;
      let pool = far;
      if (isNear && near.count < near.cap && nearWanted <= tier.nearCap) pool = near;
      else if ((isNear || isMid) && mid.count < mid.cap && midWanted <= tier.midCap) pool = mid;
      if (pool.count >= pool.cap) continue;
      const slot = pool.count++;
      // Pose.
      const st = sim.state[i], kind = sim.kind[i];
      const knocked = st === ST.knock;
      const bike = kind !== KIND.walker && !knocked;
      const spd = sim.speed[i];
      inp.mode = bike ? MODE.bike : st === ST.sit ? MODE.sit : st === ST.chat ? MODE.chat : spd > 0.3 ? MODE.walk : MODE.stand;
      inp.phase = sim.phase[i];
      inp.speed = spd;
      inp.walk = bike || st === ST.sit || st === ST.chat ? 0 : Math.min(1, Math.max(0, (spd - 0.12) / 0.45));
      inp.sit = st === ST.sit ? sim.sitK[i] : 0;
      inp.bike = bike ? 1 : 0;
      inp.crank = sim.crank[i];
      inp.talk = st === ST.chat ? sim.talk[i] : 0;
      // Hand props: none on a bike or in a tumble; the phone goes away to chat.
      let style = sim.style[i];
      if (bike || knocked) style &= ~STYLE.props;
      // A tote would swing into the wheel: riders carry theirs in a basket we don't draw.
      if (bike && ((style >> STYLE.bagShift) & 3) === BAG.tote) style &= ~(3 << STYLE.bagShift);
      else if (st === ST.chat) style &= ~STYLE.phone;
      inp.phone = style & STYLE.phone ? 1 : 0;
      inp.cup = style & STYLE.cup ? 1 : 0;
      inp.t = time + sim.seed[i] * 97;
      inp.seed = sim.seed[i];
      inp.headYaw = sim.headYaw[i];
      inp.headPitch = 0;
      const sT = sim.stagT[i];
      inp.stagger = sT > 0 ? Math.sin(Math.min(1, (0.9 - sT) / 0.2) * Math.PI / 2) * Math.min(1, sT / 0.45) : 0;
      inp.lean = sim.lean[i];
      inp.scale = sim.height[i];
      const o = slot * STRIDE;
      if (knocked) {
        knockAt(sim.kSev[i], sim.seed[i], sim.kT[i], this.ks);
        knockPose(pool.data, o, sim.kSev[i], sim.seed[i], this.ks, inp.t);
      } else {
        writePose(pool.data, o, inp);
        if (sim.pointT[i] > 0) pointOver(pool.data, o, Math.min(1, sim.pointT[i] * 2));
      }
      const D = pool.data;
      D[o + 16] = sim.cSkin[i]; D[o + 17] = sim.cHair[i]; D[o + 18] = sim.cTop[i]; D[o + 19] = sim.cBottom[i];
      D[o + 20] = sim.cShoes[i]; D[o + 21] = sim.cPack[i]; D[o + 22] = style; D[o + 23] = sim.cBike[i];
      // Transform: position, facing, height and build.
      const h = sim.height[i], w = sim.build[i] * (0.6 + 0.4 * h);
      const yaw = sim.yaw[i], c = Math.cos(yaw), s = Math.sin(yaw);
      const M = pool.mesh.instanceMatrix.array as Float32Array, m = slot * 16;
      M[m] = c * w; M[m + 1] = 0; M[m + 2] = -s * w; M[m + 3] = 0;
      M[m + 4] = 0; M[m + 5] = h; M[m + 6] = 0; M[m + 7] = 0;
      M[m + 8] = s * w; M[m + 9] = 0; M[m + 10] = c * w; M[m + 11] = 0;
      M[m + 12] = x; M[m + 13] = sim.y[i]; M[m + 14] = z; M[m + 15] = 1;
      if (knocked) this.knockMatrix(sim, i, w, h, M, m);
      if (knocked && kind !== KIND.walker) {
        // The bike lies where the rider came off it, and is lifted again as they get up.
        if (bp.count < bp.cap) {
          const b = bp.count++;
          const BM = bp.mesh.instanceMatrix.array as Float32Array;
          const by = sim.kbYaw[i], bc = Math.cos(by), bs = Math.sin(by);
          BM[b * 16] = bc * w; BM[b * 16 + 1] = 0; BM[b * 16 + 2] = -bs * w; BM[b * 16 + 3] = 0;
          BM[b * 16 + 4] = 0; BM[b * 16 + 5] = h; BM[b * 16 + 6] = 0; BM[b * 16 + 7] = 0;
          BM[b * 16 + 8] = bs * w; BM[b * 16 + 9] = 0; BM[b * 16 + 10] = bc * w; BM[b * 16 + 11] = 0;
          BM[b * 16 + 12] = sim.kbX[i]; BM[b * 16 + 13] = sim.y[i]; BM[b * 16 + 14] = sim.kbZ[i]; BM[b * 16 + 15] = 1;
          const ph = this.ks.phase;
          const down = ph < KP.rise ? Math.min(1, sim.kT[i] / 0.35) : ph === KP.rise ? 1 - this.ks.u : 0;
          const bo = b * BSTRIDE;
          bp.data[bo] = sim.crank[i]; bp.data[bo + 1] = sim.wheel[i]; bp.data[bo + 2] = 1.42 * down * (sim.seed[i] < 0.5 ? -1 : 1); bp.data[bo + 3] = sim.cBike[i];
        }
      } else if (bike) {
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
    if (nearWanted > tier.nearCap) this.nearDist = Math.max(6, this.nearDist * 0.97);
    else if (nearWanted < tier.nearCap * 0.75) this.nearDist = Math.min(tier.near, this.nearDist * 1.01 + 0.05);
    if (midWanted > tier.midCap) this.midDist = Math.max(this.nearDist + 4, this.midDist * 0.97);
    else if (midWanted < tier.midCap * 0.75) this.midDist = Math.min(tier.mid, this.midDist * 1.01 + 0.05);
    commit(near, STRIDE); commit(mid, STRIDE); commit(far, STRIDE); commit(bp, BSTRIDE);
    for (const m of [near.mesh, mid.mesh, bp.mesh]) { m.castShadow = tier.shadows; m.receiveShadow = tier.shadows; }
    const S = this.stats;
    S.near = near.count; S.mid = mid.count; S.far = far.count; S.bikes = bp.count;
    S.triangles = near.count * this.tris.near + mid.count * this.tris.mid + far.count * this.tris.far + bp.count * this.tris.bike;
    S.drawCalls = (near.count ? 1 : 0) + (mid.count ? 1 : 0) + (far.count ? 1 : 0) + (bp.count ? 1 : 0);
  }

  /**
   * A knocked-down person's transform: turned (yaw plus the spin), tilted about the hips (lying on the back at
   * a quarter turn, with the hips kept just off the ground) and lifted on the arc of a flight.
   */
  private knockMatrix(sim: PeopleSim, i: number, w: number, h: number, M: Float32Array, m: number): void {
    const b = knockBody(sim.kSev[i], sim.seed[i], this.ks, sim.kSpin[i], this.kb);
    const piv = 0.885 * h;
    const ct = Math.abs(Math.cos(b.tilt)), stt = Math.abs(Math.sin(b.tilt));
    const lift = piv * ct + 0.14 * h * stt;
    const A = this.mA, B = this.mB;
    A.makeTranslation(sim.x[i], sim.y[i] + b.air, sim.z[i]);
    A.multiply(B.makeRotationY(sim.yaw[i] + b.spin));
    A.multiply(B.makeTranslation(0, lift, 0));
    A.multiply(B.makeRotationX(b.tilt));
    if (b.roll !== 0) A.multiply(B.makeRotationZ(b.roll));
    A.multiply(B.makeTranslation(0, -piv, 0));
    // Squash and stretch along the body, width the other way (volume kept).
    const st = b.stretch ?? 1, sw = 1 / Math.sqrt(st);
    A.multiply(B.makeScale(w * sw, h * st, w * sw));
    const e = A.elements;
    for (let k = 0; k < 16; k++) M[m + k] = e[k];
  }

  /** Triangles per body mesh (all style variants) and per bike. */
  triangles(): { near: number; mid: number; far: number; bike: number } { return { ...this.tris }; }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    for (const p of [this.near, this.mid, this.far, this.bikes]) p.mesh.dispose();
  }
}

