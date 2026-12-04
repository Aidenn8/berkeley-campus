import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createSharedMaterials } from './materials';
import type { Engine } from '../engine/types';

const fakeEngine = () => {
  const u = <T>(value: T) => ({ value });
  return {
    env: {
      night: 0,
      hours: 12,
      uniforms: {
        uTime: u(0), uSunDir: u(new THREE.Vector3(0, 1, 0)), uLightDir: u(new THREE.Vector3(0, 1, 0)),
        uSunColor: u(new THREE.Color()), uAmbient: u(new THREE.Color()), uFogColor: u(new THREE.Color()),
        uFogNear: u(0), uFogFar: u(1), uNight: u(0), uWind: u(new THREE.Vector2()),
      },
    },
    onUpdate: vi.fn(),
  } as unknown as Engine;
};

/** Runs a material's onBeforeCompile on a minimal standard-material shader and returns it. */
function compile(mat: THREE.Material) {
  const lib = THREE.ShaderLib.standard;
  const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
  mat.onBeforeCompile.call(mat, shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('landmark paving material', () => {
  it('lays the paving from each clone\'s own layout (bearing, slab size, circle)', () => {
    const mats = createSharedMaterials(fakeEngine());
    expect(mats.paving).toBeTruthy();
    const a = (mats.paving as THREE.MeshStandardMaterial).clone();
    a.userData.pave = { bearing: Math.PI / 2, slab: 0.6, circle: [10, 20, 5] };
    const b = (mats.paving as THREE.MeshStandardMaterial).clone();
    b.userData.pave = { bearing: 0 };
    const sa = compile(a), sb = compile(b);
    expect(sa.fragmentShader).toContain('uniform vec2 uPaveRot');
    expect(sa.fragmentShader).toContain('Herringbone');
    expect((sa.uniforms.uPaveRot.value as THREE.Vector2).x).toBeCloseTo(0);
    expect((sa.uniforms.uPaveRot.value as THREE.Vector2).y).toBeCloseTo(1);
    expect(sa.uniforms.uPaveSlab.value).toBe(0.6);
    expect((sa.uniforms.uPaveCircle.value as THREE.Vector4).toArray()).toEqual([10, 20, 5, 1.4]);
    // Defaults: 1.5 m slabs, no circle.
    expect(sb.uniforms.uPaveSlab.value).toBe(1.5);
    expect((sb.uniforms.uPaveCircle.value as THREE.Vector4).w).toBe(0);
    // Paving is drawn over the terrain with a polygon offset and keeps its vertex colours.
    expect(a.polygonOffset).toBe(true);
    expect(a.vertexColors).toBe(true);
  });

  it('only the paving kind declares the paving uniforms', () => {
    const mats = createSharedMaterials(fakeEngine());
    const s = compile(mats.granite);
    expect(s.fragmentShader).not.toContain('uPaveRot');
  });

  it('glass reflects the environment (sky) when the scene has one', () => {
    const mats = createSharedMaterials(fakeEngine());
    const s = compile(mats.glass);
    expect(s.fragmentShader).toContain('getIBLRadiance');
  });
});
