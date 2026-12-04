/**
 * World view bench: the real campus with the world renderer (and any landmarks), fixed viewpoints for
 * screenshots, time and quality controls.
 *   /dev/world.html?vp=aerial&t=16.3&q=high[&lm]
 * Landmarks are opt-in (&lm): loading the registry pulls every landmark module into this page, so it would
 * reload whenever a landmark file changes.
 * From automation: await __shot('glade', 22) → { fps, calls, tris } after the frame settles.
 */
import * as THREE from 'three';
import { createEngine } from '../src/engine';
import type { Quality } from '../src/engine/types';
import { dataBase } from '../src/data/base';
import { loadWorld } from '../src/data/load';
import { buildWorld } from '../src/world';
import { createSharedMaterials } from '../src/landmarks/materials';
import type { CharacterRig, CharacterLook } from '../src/character/types';

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Viewpoints: camera position (y relative to the ground when `rel`) and target. */
const VIEWS: Record<string, { pos: [number, number, number]; target: [number, number, number]; rel?: boolean }> = {
  aerial: { pos: [-950, 330, 420], target: [250, 120, -180] },
  aerialHigh: { pos: [-1600, 900, 1400], target: [300, 100, -300] },
  sproul: { pos: [-122, 1.8, 292], target: [-146, 8, 205], rel: true },
  spawn: { pos: [-150, 1.8, 240], target: [0, 30, 0], rel: true },
  glade: { pos: [-160, 1.8, -185], target: [-110, 14, -20], rel: true },
  bigC: { pos: [700, 30, -262], target: [-14000, -250, 7400], rel: true },
  bigCtele: { pos: [700, 30, -262], target: [-12500, 120, 8800], rel: true },
  creek: { pos: [-470, 2.5, 95], target: [-400, 0, 60], rel: true },
  telegraph: { pos: [-74, 1.8, 760], target: [-80, 10, 400], rel: true },
  stadium: { pos: [400, 160, 400], target: [640, 110, 100] },
};

async function character(): Promise<CharacterRig | null> {
  const mods = import.meta.glob('../src/character/index.ts');
  const load = mods['../src/character/index.ts'];
  if (!load) return null;
  const m = (await load()) as { createCharacter: (l: CharacterLook) => CharacterRig; loadLook: () => CharacterLook };
  return m.createCharacter(m.loadLook());
}

async function main() {
  const world = await loadWorld(dataBase('/data/'), (f) => { $('stats').textContent = `loading ${(f * 100) | 0}%`; });
  const registry = params.has('lm') ? await import('../src/landmarks/registry') : null;
  registry?.markReplaced(world);
  const q = params.get('q') as Quality | null;
  const engine = await createEngine($('view') as HTMLCanvasElement, world, { quality: q === 'low' || q === 'medium' || q === 'high' ? q : 'high' });
  const mats = createSharedMaterials(engine);
  const t0 = performance.now();
  const view = await buildWorld(engine, world, mats);
  const buildMs = performance.now() - t0;
  const lms = registry ? await registry.buildLandmarks(engine, world, mats) : null;
  if (lms?.lamps.length) view.addLightPools(lms.lamps.map((p) => ({ x: p.x, z: p.z })));
  const rig = await character();
  if (rig) engine.setCharacter(rig);
  engine.start();

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const target = new THREE.Vector3();
  const setView = (name: string) => {
    const v = VIEWS[name];
    if (!v) throw new Error(`no view ${name}`);
    const y0 = v.rel ? world.heightAt(v.pos[0], v.pos[2]) : 0;
    const ty0 = v.rel && Math.abs(v.target[0]) < 3000 ? world.heightAt(v.target[0], v.target[2]) : 0;
    target.set(v.target[0], v.target[1] + ty0, v.target[2]);
    const pos = new THREE.Vector3(v.pos[0], v.pos[1] + y0, v.pos[2]);
    engine.player.teleport(v.pos[0], v.pos[2]);
    engine.cameraRig.scripted((_t, cam) => { cam.position.copy(pos); cam.lookAt(target); });
  };
  const shot = async (name: string, hours?: number, settleMs = 1600) => {
    $('hud').style.display = 'none';
    engine.setPaused(false);
    if (hours !== undefined) engine.time.setHours(hours);
    setView(name);
    await wait(settleMs);
    const s = engine.stats();
    return { fps: Math.round(s.fps), calls: s.drawCalls, tris: s.triangles, hours: +engine.env.hours.toFixed(2), night: +engine.env.night.toFixed(2), world: view.stats() };
  };

  const vpSel = $<HTMLSelectElement>('vp');
  vpSel.innerHTML = Object.keys(VIEWS).map((k) => `<option>${k}</option>`).join('');
  vpSel.onchange = () => setView(vpSel.value);
  const timeEl = $<HTMLInputElement>('time');
  timeEl.oninput = () => engine.time.setHours(Number(timeEl.value));
  const qEl = $<HTMLSelectElement>('quality');
  qEl.value = engine.quality;
  qEl.onchange = () => engine.setQuality(qEl.value as Quality);
  $('free').onclick = () => { engine.cameraRig.free(); engine.player.enabled = false; };

  const t = params.get('t');
  if (t !== null) { engine.time.setHours(Number(t)); timeEl.value = t; }
  const vp = params.get('vp');
  if (vp) { vpSel.value = vp; setView(vp); }

  let acc = 0;
  engine.onUpdate((dt) => {
    acc += dt;
    if (acc < 0.4) return;
    acc = 0;
    const s = engine.stats();
    const w = view.stats();
    $('stats').textContent = `${s.fps.toFixed(0)} fps · ${s.drawCalls} calls · ${(s.triangles / 1e3) | 0}k tris · ${engine.quality} · ${engine.env.hours.toFixed(2)} h · build ${buildMs | 0} ms · trees ${w.treesNear}/${w.treesFar} · terrain ${w.terrainLevels.join('/')} · colliders ${view.colliders}`;
  });
  /** Average GPU time per frame (ms) over n frames, from EXT_disjoint_timer_query_webgl2 (null if unavailable). */
  const gpu = async (n = 40): Promise<{ gpuMs: number; frames: number } | null> => {
    const gl = engine.renderer.getContext() as WebGL2RenderingContext;
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    if (!ext) return null;
    const done: number[] = [];
    const pending: WebGLQuery[] = [];
    let open: WebGLQuery | null = null;
    let frames = 0;
    await new Promise<void>((resolve) => {
      const off = engine.onUpdate(() => {
        if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(open); open = null; }
        for (let i = pending.length - 1; i >= 0; i--) {
          const q = pending[i];
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
            if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) done.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(q);
            pending.splice(i, 1);
          }
        }
        if (++frames > n + 10 || done.length >= n) { off(); resolve(); return; }
        open = gl.createQuery();
        if (open) gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
      });
    });
    done.sort((a, b) => a - b);
    return { gpuMs: +(done[Math.floor(done.length / 2)] ?? NaN).toFixed(2), frames: done.length };
  };

  Object.assign(window, { __gpu: gpu, __engine: engine, __world: world, __view: view, __shot: shot, __setView: setView, __VIEWS: VIEWS, THREE });
}

main().catch((err) => { $('stats').textContent = String(err?.stack ?? err); console.error(err); });
