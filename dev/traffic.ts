/**
 * Traffic bench: vehicles on the stub world (?stub, or when the real data has no road graph yet) or the real
 * campus, with the world view around them. Time and density sliders, camera presets, a top-view map of lanes,
 * signals and vehicles, and optional stand-in walkers that use the crosswalks (to see cars yield).
 *   /dev/traffic.html?stub&vp=junction&t=17.5&q=high[&lm][&people][&walkers][&map]
 * From automation: await __shot('junction', 17.5) → stats after the frame settles; __veh is the debug handle.
 */
import * as THREE from 'three';
import { createEngine } from '../src/engine';
import type { Engine, Quality } from '../src/engine/types';
import type { World } from '../src/data/types';
import { makeStubWorld } from '../src/data/stub';
import { dataBase } from '../src/data/base';
import { loadWorld } from '../src/data/load';
import { digCreekBeds } from '../src/world/creekBed';
import { buildWorld } from '../src/world';
import { createSharedMaterials } from '../src/landmarks/materials';
import { makeRoadCyclists, type TrafficShared } from '../src/traffic/types';
import { NO_SIGNALS } from '../src/traffic/signals';
import { startVehicles, type VehicleDebug } from '../src/traffic/vehicles';
import type { Vehicle } from '../src/traffic/vehicles/sim';

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function getWorld(): Promise<{ world: World; stub: boolean }> {
  if (params.has('stub')) return { world: makeStubWorld(), stub: true };
  const world = await loadWorld(dataBase('/data/'), (f) => { $('stats').textContent = `loading ${(f * 100) | 0}%`; });
  digCreekBeds(world);
  if (world.traffic && world.traffic.edges.length) return { world, stub: false };
  console.warn('The real data has no road graph yet: using the stub world.');
  return { world: makeStubWorld(), stub: true };
}

interface View { pos: THREE.Vector3; target: THREE.Vector3 }

async function main() {
  const { world, stub } = await getWorld();
  const t = world.traffic!;
  const registry = params.has('lm') && !stub ? await import('../src/landmarks/registry') : null;
  registry?.markReplaced(world);
  const q = params.get('q') as Quality | null;
  const engine: Engine = await createEngine($('view') as HTMLCanvasElement, world, { quality: q === 'low' || q === 'medium' || q === 'high' ? q : 'high' });
  const mats = createSharedMaterials(engine);
  await buildWorld(engine, world, mats);
  if (registry) await registry.buildLandmarks(engine, world, mats);

  const shared: TrafficShared = {
    signals: NO_SIGNALS,
    crossingUse: new Uint16Array(t.crossings.length),
    crossingTraffic: new Uint16Array(t.crossings.length),
    roadCyclists: makeRoadCyclists(),
  };
  const density = Number(params.get('density') ?? 1);
  const vehicles = startVehicles(engine, world, shared, density) as ReturnType<typeof startVehicles> & { debug: VehicleDebug };
  const dbg = vehicles.debug;
  const sim = dbg.sim;
  if (params.has('people')) {
    const { startPeople } = await import('../src/traffic/people');
    startPeople(engine, world, shared, density);
  }
  engine.start();

  // Camera presets from the network: a signalised junction, an all-way stop, a street, a bus.
  const g = sim.graph;
  const spawn = world.meta.spawn;
  const byDist = (x: number, z: number) => Math.hypot(x - spawn.x, z - spawn.z);
  const sigNode = [...sim.signals.nodes].sort((a, b) => byDist(t.nodes[a].x, t.nodes[a].z) - byDist(t.nodes[b].x, t.nodes[b].z))[0] ?? 0;
  const stopNode = g.junctions.filter((j) => j.allWay).map((j) => j.node).sort((a, b) => byDist(t.nodes[a].x, t.nodes[a].z) - byDist(t.nodes[b].x, t.nodes[b].z))[0] ?? 0;
  const twoWay = g.junctions.filter((j) => !j.allWay && t.nodes[j.node].control === 'stop').map((j) => j.node)[0] ?? stopNode;
  const h = (x: number, z: number) => world.heightAt(x, z);
  const nodeView = (n: number, dist: number, height: number, yawDeg: number): View => {
    const N = t.nodes[n];
    const a = (yawDeg * Math.PI) / 180;
    const x = N.x + Math.sin(a) * dist, z = N.z + Math.cos(a) * dist;
    return { pos: new THREE.Vector3(x, h(x, z) + height, z), target: new THREE.Vector3(N.x, h(N.x, N.z) + 1, N.z) };
  };
  const streetView = (): View => {
    // Kerb-side eye height on an approach to the signal, looking along the lane towards the junction.
    const app = g.approaches.find((a) => a.node === sigNode)!;
    const lane = g.lanes[app.lanes[0]];
    const k = Math.max(0, lane.cum.length - 8);
    const x0 = lane.pts[k * 2], z0 = lane.pts[k * 2 + 1];
    const rx = -app.dz, rz = app.dx;
    const x = x0 + rx * (lane.width / 2 + 3.5), z = z0 + rz * (lane.width / 2 + 3.5);
    return { pos: new THREE.Vector3(x, h(x, z) + 1.65, z), target: new THREE.Vector3(app.x - rx * 2, h(app.x, app.z) + 1.2, app.z - rz * 2) };
  };
  const VIEWS: Record<string, () => View | 'follow' | 'bus' | 'player'> = {
    junction: () => nodeView(sigNode, 42, 16, 35),
    top: () => nodeView(sigNode, 1, 140, 0),
    street: streetView,
    stop: () => nodeView(stopNode, 34, 11, 210),
    twoWay: () => nodeView(twoWay, 34, 11, 120),
    aerial: () => nodeView(sigNode, 260, 150, 30),
    follow: () => 'follow',
    bus: () => 'bus',
    player: () => 'player',
  };

  let chase: Vehicle | null = null;
  const chasePos = new THREE.Vector3(), chaseLook = new THREE.Vector3();
  const setView = (name: string) => {
    const v = VIEWS[name]?.();
    if (!v) throw new Error(`no view ${name}`);
    chase = null;
    if (v === 'player') { engine.cameraRig.follow(); engine.player.enabled = true; return; }
    if (v === 'follow' || v === 'bus') {
      const pool = sim.vehicles.filter((x) => (v === 'bus' ? !!x.bus : !x.bus));
      chase = pool.sort((a, b) => byDist(a.x, a.z) - byDist(b.x, b.z))[0] ?? null;
      if (chase) engine.player.teleport(chase.x, chase.z);
      engine.cameraRig.scripted((_t, cam) => {
        if (!chase || !sim.vehicles.includes(chase)) { cam.lookAt(chaseLook); return; }
        const back = chase.spec.length * 0.5 + 7;
        const fx = -Math.sin(chase.yaw), fz = -Math.cos(chase.yaw);
        chasePos.set(chase.x - fx * back + fz * 2.5, chase.y + 3.2, chase.z - fz * back - fx * 2.5);
        cam.position.lerp(chasePos, 0.12);
        chaseLook.set(chase.x + fx * 6, chase.y + 1.2, chase.z + fz * 6);
        cam.lookAt(chaseLook);
        engine.player.position.set(chase.x - fx * 40, chase.y, chase.z - fz * 40);
      });
      return;
    }
    // Park the player at the kerb nearby so the simulation centres here.
    engine.player.teleport(v.target.x + 12, v.target.z + 12);
    engine.cameraRig.scripted((_t, cam) => { cam.position.copy(v.pos); cam.lookAt(v.target); });
  };

  const vpSel = $<HTMLSelectElement>('vp');
  vpSel.innerHTML = Object.keys(VIEWS).map((k) => `<option>${k}</option>`).join('');
  vpSel.onchange = () => setView(vpSel.value);
  const timeEl = $<HTMLInputElement>('time');
  timeEl.oninput = () => engine.time.setHours(Number(timeEl.value));
  const densEl = $<HTMLInputElement>('density');
  densEl.value = String(density);
  densEl.oninput = () => vehicles.setDensity(Number(densEl.value));
  const qEl = $<HTMLSelectElement>('quality');
  qEl.value = engine.quality;
  qEl.onchange = () => engine.setQuality(qEl.value as Quality);
  $('free').onclick = () => { engine.cameraRig.free(); engine.player.enabled = false; };
  $('play').onclick = () => setView('player');
  const walkersEl = $<HTMLInputElement>('walkers');
  walkersEl.checked = params.has('walkers');
  const mapEl = $<HTMLInputElement>('mapOn');
  mapEl.checked = params.has('map');

  const hours = params.get('t') ?? '17.5';
  engine.time.setHours(Number(hours));
  timeEl.value = hours;
  setView(params.get('vp') ?? 'junction');
  vpSel.value = params.get('vp') ?? 'junction';

  // Stand-in walkers: crosswalks get used for a while when their walk light is on.
  const useLeft = new Float32Array(t.crossings.length);
  let walkTimer = 0;
  engine.onUpdate((dt) => {
    if (!walkersEl.checked) { shared.crossingUse.fill(0); return; }
    walkTimer -= dt;
    for (let i = 0; i < useLeft.length; i++) {
      useLeft[i] = Math.max(0, useLeft[i] - dt);
      shared.crossingUse[i] = useLeft[i] > 0 ? 1 : 0;
    }
    if (walkTimer > 0) return;
    walkTimer = 2;
    t.crossings.forEach((c, i) => {
      if (useLeft[i] > 0) return;
      const ok = c.signal ? shared.signals.walk(i) : shared.crossingTraffic[i] === 0;
      if (ok && Math.random() < 0.25) useLeft[i] = 6 + Math.random() * 4;
    });
  });

  // Top-view map.
  const map = $<HTMLCanvasElement>('map');
  const ctx = map.getContext('2d')!;
  const drawMap = () => {
    map.style.display = mapEl.checked ? 'block' : 'none';
    if (!mapEl.checked) return;
    const W = map.width, H = map.height;
    ctx.clearRect(0, 0, W, H);
    const cam = engine.camera.position;
    const scale = W / 260;
    const X = (x: number) => (x - cam.x) * scale + W / 2, Y = (z: number) => (z - cam.z) * scale + H / 2;
    ctx.lineWidth = 1;
    for (const L of g.lanes) {
      ctx.strokeStyle = L.kind === 'edge' ? 'rgba(150,160,170,.6)' : 'rgba(110,120,130,.35)';
      ctx.beginPath();
      for (let i = 0; i < L.cum.length; i++) {
        const x = X(L.pts[i * 2]), y = Y(L.pts[i * 2 + 1]);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (const a of g.approaches) {
      const light = a.control === 'signal' ? sim.signals.approachLight(a.id, a.node) : null;
      ctx.strokeStyle = light === 'green' ? '#3c3' : light === 'yellow' ? '#fc3' : light === 'red' ? '#f33' : a.control === 'stop' ? '#c6f' : a.control === 'yield' ? '#6cf' : 'rgba(0,0,0,0)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(X(a.left[0]), Y(a.left[1]));
      ctx.lineTo(X(a.right[0]), Y(a.right[1]));
      ctx.stroke();
    }
    t.crossings.forEach((c, i) => {
      ctx.fillStyle = shared.crossingUse[i] ? '#fff' : shared.signals.walk(i) ? 'rgba(255,255,255,.35)' : 'rgba(255,80,80,.35)';
      ctx.fillRect(X(c.x) - 3, Y(c.z) - 3, 6, 6);
    });
    for (const v of sim.vehicles) {
      ctx.save();
      ctx.translate(X(v.x), Y(v.z));
      ctx.rotate(-v.yaw);
      ctx.fillStyle = v.bus ? '#2f7a4c' : v.brake > 0.5 ? '#e55' : '#ddd';
      ctx.fillRect((-v.spec.width / 2) * scale, (-v.spec.length / 2) * scale, v.spec.width * scale, v.spec.length * scale);
      ctx.restore();
    }
    const p = engine.player.position;
    ctx.fillStyle = '#4af';
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.z), 4, 0, Math.PI * 2);
    ctx.fill();
  };

  let acc = 0;
  engine.onUpdate((dt) => {
    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    const s = engine.stats();
    const r = dbg.renderer.stats();
    $('stats').textContent = `${stub ? 'stub' : 'real'} · ${s.fps.toFixed(0)} fps · ${s.drawCalls} calls · ${(s.triangles / 1e3) | 0}k tris · ${engine.env.hours.toFixed(2)} h · `
      + `vehicles ${sim.count()}/${sim.target} · parked ${sim.parked.length} · sim ${dbg.simMs.toFixed(2)} ms · near ${r.near} (${(r.nearTris / 1e3) | 0}k) far ${r.far} (${(r.farTris / 1e3) | 0}k)`;
    drawMap();
  });

  const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
  /** Hides the HUD, sets the view and hour, waits, returns stats. */
  const shot = async (name: string, hrs?: number, settleMs = 1500) => {
    $('hud').style.display = 'none';
    engine.setPaused(false);
    if (hrs !== undefined) engine.time.setHours(hrs);
    setView(name);
    await wait(settleMs);
    const s = engine.stats();
    const r = dbg.renderer.stats();
    return { fps: Math.round(s.fps), calls: s.drawCalls, tris: s.triangles, vehicles: sim.count(), target: sim.target, parked: sim.parked.length, simMs: +dbg.simMs.toFixed(3), ...r };
  };
  /** Draw calls and triangles of the vehicles alone: the main pass, then the shadow pass on its own. */
  const vehicleCost = () => {
    const hidden: THREE.Object3D[] = [];
    for (const o of engine.scene.children) if (o !== vehicles.group && o.visible && !(o as THREE.Light).isLight) { o.visible = false; hidden.push(o); }
    const info = engine.renderer.info;
    const sm = engine.renderer.shadowMap;
    const auto = sm.autoUpdate;
    sm.autoUpdate = false;
    info.reset();
    engine.renderer.render(engine.scene, engine.camera);
    const main = { calls: info.render.calls, tris: info.render.triangles };
    sm.autoUpdate = auto;
    sm.needsUpdate = true;
    info.reset();
    engine.renderer.render(engine.scene, engine.camera);
    const withShadow = { calls: info.render.calls, tris: info.render.triangles };
    for (const o of hidden) o.visible = true;
    const meshes = vehicles.group.children.filter((m) => (m as THREE.InstancedMesh).count > 0 && m.visible).map((m) => `${m.name}:${(m as THREE.InstancedMesh).count}`);
    return { calls: main.calls, tris: main.tris, shadowCalls: withShadow.calls - main.calls, shadowTris: withShadow.tris - main.tris, meshes };
  };
  Object.assign(window, { __engine: engine, __world: world, __veh: dbg, __shot: shot, __setView: setView, __vehicleCost: vehicleCost, __shared: shared, THREE });
  $('hud').style.display = params.has('nohud') ? 'none' : 'block';
}

main().catch((err) => { $('stats').textContent = String(err?.stack ?? err); console.error(err); });
