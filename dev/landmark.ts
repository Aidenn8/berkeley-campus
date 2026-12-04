/**
 * Landmark bench: the real world + every registered landmark, framed on one of them.
 *   /dev/landmark.html?id=<landmark id>&view=<view name or index>&t=<Berkeley hour>&q=high
 * Without a view, the player stands near the landmark (walk around, climb, etc.).
 * Scripted shots from the console / automation:
 *   await __view('campanile', 'from Memorial Glade', 10.5)   // sets time + camera, waits for the frame
 *   __free()  // fly camera;  __follow()  // back to the player
 */
import * as THREE from 'three';
import { createEngine } from '../src/engine';
import type { Engine } from '../src/engine/types';
import type { World } from '../src/data/types';
import { dataBase } from '../src/data/base';
import { loadWorld } from '../src/data/load';
import { digCreekBeds } from '../src/world/creekBed';
import { buildDebugWorld } from '../src/world/debug';
import { LANDMARKS, markReplaced, buildLandmarks } from '../src/landmarks/registry';
import { createSharedMaterials } from '../src/landmarks/materials';
import type { SharedMaterials } from '../src/landmarks/types';
import type { CharacterRig, CharacterLook } from '../src/character/types';

const params = new URLSearchParams(location.search);
const $ = (id: string) => document.getElementById(id)!;

type WorldBuilder = (engine: Engine, world: World, mats?: SharedMaterials) => unknown;

async function worldBuilder(): Promise<WorldBuilder> {
  // Use the real world renderer once src/world/index.ts exists, else the debug view.
  const mods = import.meta.glob('../src/world/index.ts');
  const load = mods['../src/world/index.ts'];
  if (load) {
    const m = (await load()) as { buildWorld?: WorldBuilder };
    if (m.buildWorld) return m.buildWorld;
  }
  return (engine, world) => buildDebugWorld(engine, world);
}

async function character(): Promise<CharacterRig | null> {
  const mods = import.meta.glob('../src/character/index.ts');
  const load = mods['../src/character/index.ts'];
  if (!load) return null;
  const m = (await load()) as { createCharacter: (l: CharacterLook) => CharacterRig; loadLook: () => CharacterLook };
  return m.createCharacter(m.loadLook());
}

async function main() {
  const world = await loadWorld(dataBase('/data/'), (f) => { $('stats').textContent = `loading ${(f * 100) | 0}%`; });
  digCreekBeds(world);
  const missing = markReplaced(world);
  const q = params.get('q');
  const engine = await createEngine($('view') as HTMLCanvasElement, world, {
    quality: q === 'low' || q === 'medium' || q === 'high' ? q : 'high',
  });
  const mats = createSharedMaterials(engine);
  await (await worldBuilder())(engine, world, mats);
  const lms = await buildLandmarks(engine, world, mats);
  const rig = await character();
  if (rig) engine.setCharacter(rig);

  const id = params.get('id') ?? LANDMARKS[0]?.id;
  const lm = LANDMARKS.find((l) => l.id === id);
  const t = params.get('t');
  if (t !== null) engine.time.setHours(Number(t));

  // Stand the player near the landmark: 25 m south of the first replaced building, or at its first view.
  if (lm) {
    const b = lm.replaces.map((k) => world.buildings.find((x) => x.name === k || x.id === k)).find(Boolean);
    const v = lm.views?.[0];
    const [x, z] = b ? [b.center[0], b.center[1] + 25] : v ? [v.pos[0], v.pos[2]] : [world.meta.spawn.x, world.meta.spawn.z];
    engine.player.teleport(x, z, 0);
  }
  engine.start();
  $('view').addEventListener('click', () => { engine.setPaused(false); engine.input.requestPointerLock(); });

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const view = async (lmId: string, name: string | number, hours?: number) => {
    const L = LANDMARKS.find((l) => l.id === lmId);
    const v = typeof name === 'number' ? L?.views?.[name] : L?.views?.find((x) => x.name === name);
    if (!v) throw new Error(`no view ${name} on ${lmId}`);
    $('hud').style.display = 'none';
    engine.setPaused(false);
    if (hours !== undefined) engine.time.setHours(hours);
    const target = new THREE.Vector3(...v.target);
    engine.cameraRig.scripted((_t, cam) => { cam.position.set(...v.pos); cam.lookAt(target); });
    await wait(900);
    const s = engine.stats();
    return { fps: Math.round(s.fps), calls: s.drawCalls, tris: s.triangles, hours: engine.env.hours };
  };
  const free = () => { engine.cameraRig.free(); engine.player.enabled = false; };
  const follow = () => { $('hud').style.display = ''; engine.cameraRig.follow(); engine.player.enabled = true; };

  const vp = params.get('view');
  if (lm && vp !== null) await view(lm.id, Number.isFinite(Number(vp)) ? Number(vp) : vp);

  $('views').innerHTML = (lm?.views ?? []).map((v, i) => `<button data-i="${i}">${v.name}</button>`).join(' ');
  $('views').onclick = (e) => {
    const i = (e.target as HTMLElement).dataset.i;
    if (lm && i !== undefined) void view(lm.id, Number(i));
  };
  let acc = 0;
  engine.onUpdate((dt) => {
    acc += dt;
    if (acc < 0.3) return;
    acc = 0;
    const s = engine.stats();
    const p = engine.player.position;
    $('stats').textContent = `${lm?.name ?? 'no landmark'} · ${s.fps.toFixed(0)} fps · ${s.drawCalls} calls · ${(s.triangles / 1e3) | 0}k tris · built ${lms.built.join(', ') || 'none'}${lms.failed.length ? ' · FAILED ' + lms.failed.map((f) => f.id).join(', ') : ''}${missing.size ? ' · unmatched replaces' : ''} · pos ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
  });
  Object.assign(window, { __engine: engine, __world: world, __landmarks: lms, __view: view, __free: free, __follow: follow });
}

main().catch((err) => { $('stats').textContent = String(err); console.error(err); });
