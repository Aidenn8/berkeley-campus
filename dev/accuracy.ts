/**
 * Accuracy bench: the shipped world (landmarks included, no people or traffic) from exactly where a real photo was
 * taken, or from straight above to lay over the aerial image.
 *   /dev/accuracy.html[?data=/.bake/<name>/]
 * From the console / automation (each resolves once the frame has settled):
 *   await __photo({ lat, lon, heading, t })          // or { x, z }; optional eye (m above ground, 1.65), pitch (deg up), fov (vertical deg, 50)
 *   await __top({ x, z, w })                         // straight down, north up, w metres across the window width, no haze
 *   __hide('trees', 'plants')  /  __show()           // hide scene objects whose name contains any word
 *   __names()                                        // names of the top-level scene objects
 */
import * as THREE from 'three';
import { createEngine } from '../src/engine';
import { dataBase } from '../src/data/base';
import { loadWorld } from '../src/data/load';
import { digCreekBeds } from '../src/world/creekBed';
import { buildWorld } from '../src/world';
import { createSharedMaterials } from '../src/landmarks/materials';
import { buildLandmarks, markReplaced } from '../src/landmarks/registry';

const stats = document.getElementById('stats')!;

/** lat/lon → world metres, linear about the origin (good to about 0.3 m over the campus box). */
function toWorld(origin: { lat: number; lon: number }, lat: number, lon: number): [number, number] {
  // UTM zone 10N grid metres per degree at the origin, including the 0.43° grid convergence there.
  const k = 0.99964, a = 6378137, e2 = 0.00669437999, la = (origin.lat * Math.PI) / 180;
  const s = Math.sin(la), w = Math.sqrt(1 - e2 * s * s);
  const north = (((lat - origin.lat) * Math.PI) / 180) * ((a * (1 - e2)) / w ** 3) * k;
  const east = (((lon - origin.lon) * Math.PI) / 180) * (a / w) * Math.cos(la) * k;
  const c = (origin.lon - -123) * (Math.PI / 180) * s;
  return [east * Math.cos(c) - north * Math.sin(c), -(north * Math.cos(c) + east * Math.sin(c))];
}

async function main() {
  const world = await loadWorld(dataBase('/data/'), (f) => { stats.textContent = `loading ${(f * 100) | 0}%`; });
  digCreekBeds(world);
  markReplaced(world);
  const engine = await createEngine(document.getElementById('view') as HTMLCanvasElement, world, { quality: 'high' });
  const mats = createSharedMaterials(engine);
  const view = await buildWorld(engine, world, mats);
  const lms = await buildLandmarks(engine, world, mats);
  view.addLightPools(lms.lamps.map((p) => ({ x: p.x, z: p.z })));
  engine.time.setHours(13);
  engine.player.enabled = false;
  engine.start();
  stats.style.display = 'none';

  const settle = (ms = 2500) => new Promise((r) => setTimeout(r, ms));
  let noHaze = false;
  const lens = (cam: THREE.PerspectiveCamera, fov: number) => {
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (noHaze) { engine.env.uniforms.uFogNear.value = 1e6; engine.env.uniforms.uFogFar.value = 2e6; const f = engine.scene.fog as THREE.Fog | null; if (f) { f.near = 1e6; f.far = 2e6; } }
  };
  const photo = async (o: { lat?: number; lon?: number; x?: number; z?: number; heading: number; t?: number; eye?: number; pitch?: number; fov?: number }) => {
    const [x, z] = o.x !== undefined && o.z !== undefined ? [o.x, o.z] : toWorld(world.meta.origin, o.lat!, o.lon!);
    noHaze = false;
    if (o.t !== undefined) engine.time.setHours(o.t);
    const y = world.heightAt(x, z) + (o.eye ?? 1.65);
    const h = (o.heading * Math.PI) / 180, p = ((o.pitch ?? 0) * Math.PI) / 180;
    const target = new THREE.Vector3(x + Math.sin(h) * Math.cos(p) * 50, y + Math.sin(p) * 50, z - Math.cos(h) * Math.cos(p) * 50);
    engine.cameraRig.scripted((_t, cam) => { lens(cam, o.fov ?? 50); cam.position.set(x, y, z); cam.lookAt(target); });
    await settle();
    return { x: +x.toFixed(1), z: +z.toFixed(1), ground: +(y - (o.eye ?? 1.65)).toFixed(1), hours: engine.env.hours };
  };
  const top = async (o: { x: number; z: number; w: number; t?: number }) => {
    noHaze = true;
    engine.time.setHours(o.t ?? 13);
    const fov = 6, aspect = innerWidth / innerHeight;
    const height = o.w / aspect / (2 * Math.tan((fov * Math.PI) / 360));
    const y = world.heightAt(o.x, o.z) + height;
    engine.cameraRig.scripted((_t, cam) => { lens(cam, fov); cam.position.set(o.x, y, o.z); cam.rotation.set(-Math.PI / 2, 0, 0); });
    await settle(3500);
    return { metresPerCssPixel: o.w / innerWidth, height: Math.round(height) };
  };
  const hidden: THREE.Object3D[] = [];
  const hide = (...words: string[]) => {
    engine.scene.traverse((ob) => { if (ob.visible && ob.name && words.some((w) => ob.name.toLowerCase().includes(w.toLowerCase()))) { ob.visible = false; hidden.push(ob); } });
    return hidden.map((h) => h.name);
  };
  const show = () => { for (const ob of hidden.splice(0)) ob.visible = true; };
  const names = () => { const out = new Set<string>(); engine.scene.traverse((ob) => { if (ob.name) out.add(ob.name); }); return [...out]; };
  Object.assign(window, { __engine: engine, __world: world, __photo: photo, __top: top, __hide: hide, __show: show, __names: names, __ready: true });
}

main().catch((err) => { stats.textContent = String(err); console.error(err); });
