/**
 * People bench: the crowd on the real campus (or the stub world with ?stub), with the world view, the player
 * character, viewpoints, time / density / quality controls and live costs.
 *   /dev/people.html?vp=sproul&t=10.87&q=high[&stub][&lm]
 * Lineup mode (side-by-side with the player, walk-cycle strips): __people.lineup({ mode: 'walk', count: 8 }).
 * From automation: await __people.shot('sproul', 10.87) → stats after the frame settles.
 */
import * as THREE from 'three';
import { createEngine } from '../src/engine';
import type { Quality } from '../src/engine/types';
import type { World } from '../src/data/types';
import { makeStubWorld } from '../src/data/stub';
import { dataBase } from '../src/data/base';
import { loadWorld } from '../src/data/load';
import { digCreekBeds } from '../src/world/creekBed';
import { buildWorld } from '../src/world';
import { createSharedMaterials } from '../src/landmarks/materials';
import { createSharedUniforms } from '../src/world/uniforms';
import { startTraffic } from '../src/traffic';
import { NO_SIGNALS } from '../src/traffic/signals';
import type { PeopleView } from '../src/traffic/people';
import { PeopleSim, KIND, ST } from '../src/traffic/people/sim';
import { CrowdRenderer } from '../src/traffic/people/render';
import { randomAppearance, STYLE } from '../src/traffic/people/appearance';
import { mulberry32 } from '../src/traffic/people/rng';
import type { CharacterLook, CharacterRig } from '../src/character/types';

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface ViewDef { pos: [number, number, number]; target: [number, number, number]; player?: [number, number]; yaw?: number }

/** Camera viewpoints (y above the ground at that spot). */
const REAL_VIEWS: Record<string, ViewDef> = {
  sproul: { pos: [-124, 2.3, 292], target: [-144, 1.2, 222], player: [-126, 287] },
  sproulHigh: { pos: [-95, 26, 318], target: [-140, 0, 250], player: [-128, 280] },
  upperSproul: { pos: [-145, 2.0, 214], target: [-131, 1.2, 285], player: [-144, 220] },
  gate: { pos: [-140, 1.9, 240], target: [-146, 2.5, 200], player: [-141, 235] },
  top: { pos: [-130, 140, 330], target: [-131, 0, 270], player: [-128, 270] },
  glade: { pos: [-150, 2.2, -175], target: [-140, 2, -70], player: [-150, -168] },
  doe: { pos: [-128, 2.0, -98], target: [-146, 3, -45], player: [-130, -93] },
  closeup: { pos: [-121.5, 1.6, 318.5], target: [-130, 1.1, 305], player: [-123.2, 315.6] },
  crossing: { pos: [0, 0, 0], target: [0, 0, 0] },
};
const STUB_VIEWS: Record<string, ViewDef> = {
  plaza: { pos: [0, 3, 58], target: [0, 0, 20], player: [2, 52] },
  ring: { pos: [-20, 2, 45], target: [20, 0.5, 31], player: [-16, 43] },
  crossing: { pos: [-30, 2.5, -55], target: [-36, 0, -40], player: [-30, -52] },
  high: { pos: [70, 60, 110], target: [0, 0, 0], player: [0, 40] },
};

async function character(): Promise<CharacterRig | null> {
  const mods = import.meta.glob('../src/character/index.ts');
  const load = mods['../src/character/index.ts'];
  if (!load) return null;
  const m = (await load()) as { createCharacter: (l: CharacterLook) => CharacterRig; loadLook: () => CharacterLook };
  return m.createCharacter(m.loadLook());
}

async function main() {
  const stub = params.has('stub');
  const world: World = stub ? makeStubWorld() : await loadWorld(dataBase('/data/'), (f) => { $('stats').textContent = `loading ${(f * 100) | 0}%`; });
  digCreekBeds(world);
  if (!world.traffic) throw new Error('This world has no traffic data (walking graph) yet.');
  const registry = params.has('lm') && !stub ? await import('../src/landmarks/registry') : null;
  registry?.markReplaced(world);
  const q = params.get('q') as Quality | null;
  const engine = await createEngine($('view') as HTMLCanvasElement, world, { quality: q === 'low' || q === 'medium' || q === 'high' ? q : 'high' });
  const mats = createSharedMaterials(engine);
  const view = await buildWorld(engine, world, mats);
  const lms = registry ? await registry.buildLandmarks(engine, world, mats) : null;
  if (lms?.lamps.length) view.addLightPools(lms.lamps.map((p) => ({ x: p.x, z: p.z })));
  const rig = await character();
  if (rig) engine.setCharacter(rig);
  const t0 = performance.now();
  const traffic = startTraffic(engine, world)!;
  const startMs = performance.now() - t0;
  const people = traffic.people as PeopleView;
  // Without the vehicle simulation's signals, cycle the walk signals so waiting can be seen.
  if (traffic.shared.signals === NO_SIGNALS) {
    traffic.shared.signals = {
      nodes: [],
      vehicleLight: () => 'green',
      walk: (c) => ((engine.env.uniforms.uTime.value + c * 7.3) % 40) < 16,
    };
  }
  engine.start();

  const VIEWS: Record<string, ViewDef> = stub ? STUB_VIEWS : REAL_VIEWS;
  if (!stub) {
    // A signalised crossing near Telegraph and Bancroft.
    const cs = world.traffic.crossings;
    let best = -1, bd = Infinity;
    cs.forEach((c, k) => { if (!c.signal) return; const d = Math.hypot(c.x + 74, c.z - 395); if (d < bd) { bd = d; best = k; } });
    if (best >= 0) {
      const c = cs[best], e = world.traffic.edges[c.edge];
      const [ax, az] = e.points[0], [bx, bz] = e.points[e.points.length - 1];
      const L = Math.hypot(bx - ax, bz - az) || 1;
      // Look along the road at the crossing from the kerb, a little back.
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
      VIEWS.crossing = {
        pos: [c.x + ux * 14 + nx * (e.width / 2 + 3), 2.3, c.z + uz * 14 + nz * (e.width / 2 + 3)],
        target: [c.x, 0.8, c.z],
        player: [c.x + ux * 12 + nx * (e.width / 2 + 4), c.z + uz * 12 + nz * (e.width / 2 + 4)],
      };
    }
  }

  const target = new THREE.Vector3(), pos = new THREE.Vector3();
  const setView = (name: string) => {
    const v = VIEWS[name];
    if (!v) throw new Error(`no view ${name}`);
    pos.set(v.pos[0], v.pos[1] + world.heightAt(v.pos[0], v.pos[2]), v.pos[2]);
    target.set(v.target[0], v.target[1] + world.heightAt(v.target[0], v.target[2]), v.target[2]);
    const p = v.player ?? [v.pos[0], v.pos[2]];
    engine.player.enabled = false;
    engine.player.teleport(p[0], p[1], v.yaw ?? Math.atan2(-(target.x - p[0]), -(target.z - p[1])));
    engine.cameraRig.scripted((_t, cam) => { cam.position.copy(pos); cam.lookAt(target); });
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const stats = () => {
    const s = engine.stats(), v = people.view.stats, sim = people.sim;
    return {
      fps: Math.round(s.fps), calls: s.drawCalls, tris: s.triangles, hours: +engine.env.hours.toFixed(2),
      people: sim.n, target: sim.stats.target, near: v.near, far: v.far, bikes: v.bikes, peopleTris: v.triangles, peopleCalls: v.drawCalls,
      simMs: +people.simMs().toFixed(3), waiting: sim.stats.waiting, searches: sim.stats.searches,
    };
  };
  const shot = async (name: string, hours?: number, settleMs = 2500) => {
    $('hud').style.display = 'none';
    if (hours !== undefined) engine.time.setHours(hours);
    setView(name);
    await wait(settleMs);
    return stats();
  };
  /** Draw calls and triangles with the crowd shown minus hidden (same view). */
  const cost = async () => {
    await wait(400);
    const a = engine.stats();
    people.group.visible = false;
    await wait(400);
    const b = engine.stats();
    people.group.visible = true;
    return { calls: a.drawCalls - b.drawCalls, tris: a.triangles - b.triangles, fpsWith: Math.round(a.fps), fpsWithout: Math.round(b.fps) };
  };

  // ------------------------------------------------------------------------------------------------------
  // Lineup: crowd people in a row beside the player, posed by hand.
  let line: { sim: PeopleSim; view: CrowdRenderer; mode: string; frozen: boolean; phase: number } | null = null;
  const lineup = (o: { mode?: string; count?: number; spacing?: number; seed?: number; frozen?: boolean; phase?: number; side?: boolean; at?: [number, number]; facing?: number } = {}) => {
    const count = o.count ?? 6, spacing = o.spacing ?? 0.9, mode = o.mode ?? 'idle';
    if (!line) {
      const sim = new PeopleSim(world, traffic.shared, { auto: false, seed: o.seed ?? 3 });
      const v = new CrowdRenderer(createSharedUniforms(engine));
      engine.scene.add(v.group);
      line = { sim, view: v, mode, frozen: false, phase: 0 };
      engine.onUpdate((dt, t) => {
        if (!line) return;
        const L = line;
        if (!L.frozen) {
          for (let i = 0; i < L.sim.n; i++) {
            L.sim.phase[i] = (L.sim.phase[i] + dt * (L.sim.speed[i] > 2 ? 1.35 : 0.97)) % 1;
            L.sim.crank[i] = (L.sim.crank[i] + dt * 5.2) % (Math.PI * 2);
            L.sim.wheel[i] = (L.sim.wheel[i] + dt * 13) % (Math.PI * 2);
          }
        }
        L.view.updateView(engine.camera);
        L.view.update(L.sim, engine.quality, L.frozen ? 0 : t);
      });
    }
    const L = line;
    L.mode = mode; L.frozen = o.frozen ?? false;
    people.group.visible = false;
    const sim = L.sim;
    const rnd = mulberry32(o.seed ?? 3);
    const pp = engine.player.position;
    const [ax, az] = o.at ?? [pp.x + 1.0, pp.z];
    const facing = o.facing ?? 0;
    sim.n = count;
    for (let i = 0; i < count; i++) {
      const ap = randomAppearance(rnd);
      const m = mode === 'mixed' ? ['walk', 'idle', 'run', 'chat', 'sit', 'bike', 'phone'][i % 7] : mode;
      const x = ax + i * spacing * Math.cos(facing), z = az - i * spacing * Math.sin(facing);
      sim.x[i] = x; sim.z[i] = z; sim.y[i] = world.heightAt(x, z) + (m === 'sit' ? 0 : 0);
      sim.yaw[i] = facing + (o.side ? -Math.PI / 2 : 0);
      sim.state[i] = m === 'sit' ? ST.sit : m === 'chat' ? ST.chat : ST.walk;
      sim.kind[i] = m === 'bike' ? KIND.pathBike : KIND.walker;
      sim.speed[i] = m === 'walk' ? 1.4 : m === 'run' ? 3.2 : m === 'bike' ? 4.5 : 0;
      sim.phase[i] = o.phase !== undefined ? (o.phase + (o.side ? i / count : 0)) % 1 : rnd();
      sim.sitK[i] = m === 'sit' ? 1 : 0;
      sim.talk[i] = m === 'chat' ? (i % 2 ? 1 : 0.2) : 0;
      sim.crank[i] = rnd() * 6; sim.wheel[i] = 0; sim.lean[i] = 0;
      sim.seed[i] = rnd(); sim.headYaw[i] = 0; sim.stagT[i] = 0;
      sim.height[i] = ap.height; sim.build[i] = ap.build;
      sim.cSkin[i] = ap.skin; sim.cHair[i] = ap.hair; sim.cTop[i] = ap.top; sim.cBottom[i] = ap.bottom;
      sim.cShoes[i] = ap.shoes; sim.cPack[i] = ap.pack; sim.cBike[i] = ap.bike;
      sim.style[i] = m === 'phone' ? ap.style | STYLE.phone : ap.style & ~STYLE.phone;
    }
    return { count, tris: L.view.triangles() };
  };
  const endLineup = () => { if (line) { line.sim.n = 0; } people.group.visible = true; };
  /** Frames the camera on a point from a direction (yaw: where the camera sits, three.js convention), distance and height. */
  const frame = (x: number, z: number, yawFrom: number, dist: number, h: number, lookH = 1.0) => {
    const y0 = world.heightAt(x, z);
    pos.set(x - Math.sin(yawFrom) * dist, y0 + h, z - Math.cos(yawFrom) * dist);
    target.set(x, y0 + lookH, z);
    engine.cameraRig.scripted((_t, cam) => { cam.position.copy(pos); cam.lookAt(target); });
  };

  /** Walking graph edges near a point, coloured by kind (crossings red, sidewalks blue, links yellow). */
  let graphLines: THREE.LineSegments | null = null;
  const showGraph = (on = true, radius = 160) => {
    if (graphLines) { graphLines.removeFromParent(); graphLines.geometry.dispose(); graphLines = null; }
    if (!on) return 0;
    const g = people.sim.graph, pp = engine.player.position;
    const pos: number[] = [], col: number[] = [];
    const C = [[0.95, 0.95, 0.95], [0.6, 0.9, 0.5], [0.3, 0.9, 0.9], [0.8, 0.5, 0.9], [1, 0.2, 0.2], [0.3, 0.5, 1], [1, 0.9, 0.2]];
    for (let e = 0; e < g.edgeCount; e++) {
      const a = g.ea[e], b = g.eb[e];
      if (Math.hypot(g.x[a] - pp.x, g.z[a] - pp.z) > radius) continue;
      pos.push(g.x[a], world.heightAt(g.x[a], g.z[a]) + 0.15, g.z[a], g.x[b], world.heightAt(g.x[b], g.z[b]) + 0.15, g.z[b]);
      const c = C[g.ekind[e]] ?? [1, 1, 1];
      col.push(...c, ...c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    graphLines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
    graphLines.renderOrder = 10;
    engine.scene.add(graphLines);
    return pos.length / 6;
  };

  // ------------------------------------------------------------------------------------------------------
  const vpSel = $<HTMLSelectElement>('vp');
  vpSel.innerHTML = Object.keys(VIEWS).map((k) => `<option>${k}</option>`).join('');
  vpSel.onchange = () => setView(vpSel.value);
  const timeEl = $<HTMLInputElement>('time');
  timeEl.oninput = () => engine.time.setHours(Number(timeEl.value));
  const dEl = $<HTMLInputElement>('density');
  dEl.oninput = () => traffic.setDensity(Number(dEl.value));
  const qEl = $<HTMLSelectElement>('quality');
  qEl.value = engine.quality;
  qEl.onchange = () => engine.setQuality(qEl.value as Quality);
  $('free').onclick = () => { engine.cameraRig.free(); };
  const tParam = params.get('t');
  engine.time.setHours(tParam !== null ? Number(tParam) : 10.87);
  timeEl.value = String(engine.time.getHours());
  setView(params.get('vp') ?? Object.keys(VIEWS)[0]);
  vpSel.value = params.get('vp') ?? Object.keys(VIEWS)[0];

  let acc = 0;
  engine.onUpdate((dt) => {
    acc += dt;
    if (acc < 0.4) return;
    acc = 0;
    const s = stats();
    $('stats').textContent = `${s.fps} fps · ${s.calls} calls · ${(s.tris / 1e3) | 0}k tris · ${s.hours} h · people ${s.people}/${s.target} (near ${s.near}, far ${s.far}, bikes ${s.bikes}) · crowd ${(s.peopleTris / 1e3).toFixed(1)}k tris ${s.peopleCalls} calls · sim ${s.simMs} ms · waiting ${s.waiting} · start ${startMs | 0} ms`;
  });
  Object.assign(window, { __people: { engine, world, traffic, people, setView, shot, stats, cost, lineup, endLineup, frame, showGraph, VIEWS } });
}

main().catch((e) => { console.error(e); $('stats').textContent = String(e); });
