/**
 * Wall patterns too fine for geometry (glazed tiles in mixed shades, board-marked concrete), drawn in the shader over the
 * shared stone in the building's own axes: `ps` metres along the wall, `py` metres over its base, `px` the size of a pixel.
 * `pr` is the direction a mirror there would look in, `patGlow` the share of the colour that shines by itself (a screen).
 */
import * as THREE from 'three';
import type { LandmarkCtx } from '../types';
import { hallMaterials, type Frame, type HallMats } from '../halls/kit';

/** The hall materials with `glsl` run over the 'stucco' slot (one more draw). The snippet scales `diffuseColor.rgb`. */
export function patterned(ctx: LandmarkCtx, f: Frame, key: string, glsl: string, roughness?: number): HallMats {
  const base = hallMaterials(ctx), src = base.stone as THREE.MeshStandardMaterial, m = src.clone();
  const before = src.onBeforeCompile, uni = { value: new THREE.Vector4(f.cx, f.cz, f.c, f.s) }, uniY = { value: f.base };
  m.vertexColors = true;
  m.name = `landmark ${key}`;
  if (roughness !== undefined) m.roughness = roughness;
  m.onBeforeCompile = function (this: THREE.Material, s, r) {
    before.call(this, s, r);
    s.uniforms.uPatFrame = uni;
    s.uniforms.uPatBase = uniY;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uPatFrame;\nuniform float uPatBase;\nfloat patGlow = 0.0;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * patGlow;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 pd = vLmPos.xz - uPatFrame.xy, pn = normalize(vLmNormal).xz;
          vec2 pl = vec2(dot(pd, uPatFrame.zw), dot(pd, vec2(-uPatFrame.w, uPatFrame.z)));
          vec2 nl = vec2(dot(pn, uPatFrame.zw), dot(pn, vec2(-uPatFrame.w, uPatFrame.z)));
          float ps = abs(nl.y) > abs(nl.x) ? pl.x : pl.y + 40.0, py = vLmPos.y - uPatBase;
          float px = max(length(fwidth(vLmPos)) * 0.7, 1e-4);
          vec3 pr = reflect(normalize(vLmPos - cameraPosition), normalize(vLmNormal));
          ${glsl}
        }`);
  };
  m.customProgramCacheKey = () => `${src.customProgramCacheKey()}-${key}`;
  return { ...base, stucco: m };
}
