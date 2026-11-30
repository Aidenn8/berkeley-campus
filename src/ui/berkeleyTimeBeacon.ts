/**
 * Berkeley Time beacon: a soft gold column of light rising over the class building, so you can find it
 * across campus. Brightest at its foot and fading upward, soft at its edges, with faint bands drifting up
 * slowly (well under once a second, low contrast: nothing flashes). It ignores fog so it reads from far
 * away, widens with distance so it never thins to a hairline, and fades out as you walk up to it.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/types';
import type { Place, World } from '../data/types';

const HEIGHT = 260;
const RADIUS = 4;
const OPACITY = 0.92;

const vertex = /* glsl */ `
  uniform float uHeight;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vH;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vH = clamp(position.y / uHeight, 0.0, 1.0);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  uniform vec3 uBase;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vH;
  void main() {
    vec2 n = normalize(vNormalW.xz + 1e-5);
    vec2 v = normalize(cameraPosition.xz - vWorld.xz + 1e-5);
    float core = smoothstep(0.0, 0.75, abs(dot(n, v))); // soft edges, a solid middle
    float up = 1.0 - smoothstep(0.22, 1.0, vH);     // dense low down, fading out over the upper part
    float foot = smoothstep(0.0, 0.05, vH);          // no hard line at the ground
    float drift = 0.9 + 0.1 * sin(vWorld.y * 0.09 - uTime * 0.7); // slow, faint rising bands
    float d = length(cameraPosition.xz - uBase.xz);
    float near = mix(0.12, 1.0, smoothstep(18.0, 70.0, d));     // stand-at-the-door: almost gone
    float a = uOpacity * core * up * foot * drift * near;
    gl_FragColor = vec4(uColor * (1.0 + 0.3 * core), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface Beacon {
  readonly object: THREE.Mesh;
  /** Shows the beacon over a place (fading in), or fades it out with null. */
  show(place: Place | null): void;
  update(dt: number): void;
  dispose(): void;
}

export function createBeacon(engine: Engine, world: World): Beacon {
  const geo = new THREE.CylinderGeometry(RADIUS, RADIUS, HEIGHT, 28, 1, true);
  geo.translate(0, HEIGHT / 2, 0);
  const uniforms = {
    uColor: { value: new THREE.Color('#f3b53e') },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uHeight: { value: HEIGHT },
    uBase: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'berkeley-time-beacon',
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'berkeley-time-beacon';
  mesh.renderOrder = 20;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  mesh.matrixAutoUpdate = true;
  engine.scene.add(mesh);

  let target = 0;
  let time = 0;

  return {
    object: mesh,
    show(place) {
      if (!place) { target = 0; return; }
      const [x, z] = place.center;
      const g = world.heightAt(x, z);
      mesh.position.set(x, (Number.isFinite(g) ? g : 0) - 3, z);
      uniforms.uBase.value.set(x, mesh.position.y, z);
      target = OPACITY;
      mesh.visible = true;
    },
    update(dt) {
      time += dt;
      uniforms.uTime.value = time;
      const o = uniforms.uOpacity.value;
      // About a second to fade either way.
      const next = o + Math.sign(target - o) * Math.min(Math.abs(target - o), dt * 0.6);
      uniforms.uOpacity.value = next;
      if (next <= 0.001 && target === 0) { mesh.visible = false; return; }
      // Keep a readable width from afar: wider with distance, up to three times.
      const cam = engine.camera.position;
      const d = Math.hypot(cam.x - mesh.position.x, cam.z - mesh.position.z);
      const k = Math.min(3.5, Math.max(1, d / 200));
      mesh.scale.set(k, 1, k);
    },
    dispose() {
      engine.scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
