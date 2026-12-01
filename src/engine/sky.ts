/**
 * Sky dome: gradient sky that follows the sun, sun disc + glow, moon with its phase, a slowly turning star
 * field, and a stylised soft cloud layer. Colours come from the time-of-day palette in env.ts.
 * Drawn last among opaque objects at the far plane, so only uncovered pixels pay for it.
 */
import * as THREE from 'three';

export interface SkyUniforms {
  [k: string]: THREE.IUniform;
  uSunDir: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uZenith: { value: THREE.Color };
  uHorizonSun: { value: THREE.Color };
  uHorizonAway: { value: THREE.Color };
  uGround: { value: THREE.Color };
  uGlow: { value: THREE.Color };
  uSunDisc: { value: THREE.Color };
  uMoonColor: { value: THREE.Color };
  uCloudLit: { value: THREE.Color };
  uCloudShade: { value: THREE.Color };
  /** Orange city light-pollution glow low in the sky (and on cloud bellies) at night; black by day. */
  uCityGlow: { value: THREE.Color };
  uHorizonExp: { value: number };
  uStars: { value: number };
  uMoonVis: { value: number };
  uSunVis: { value: number };
  uCloudCover: { value: number };
  uCloudOffset: { value: THREE.Vector2 };
  uStarRot: { value: THREE.Matrix3 };
  uTime: { value: number };
  uDither: { value: number };
}

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // on the far plane
}
`;

const fragment = /* glsl */ `
uniform vec3 uSunDir, uMoonDir;
uniform vec3 uZenith, uHorizonSun, uHorizonAway, uGround, uGlow, uSunDisc, uMoonColor, uCloudLit, uCloudShade, uCityGlow;
uniform float uHorizonExp, uStars, uMoonVis, uSunVis, uCloudCover, uTime, uDither;
uniform vec2 uCloudOffset;
uniform mat3 uStarRot;
varying vec3 vDir;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < CLOUD_OCTAVES; i++) { s += a * vnoise(p); p = r * p * 2.03 + 17.1; a *= 0.5; }
  return s;
}

// Mix in a gamma-like space: blue to orange passes through a pale warm white, as real skies do, instead
// of the pink-grey a linear blend gives.
vec3 gmix(vec3 a, vec3 b, float t) {
  vec3 m = mix(sqrt(max(a, 0.0)), sqrt(max(b, 0.0)), t);
  return m * m;
}

// Rounded cloud puffs: metaballs at hashed spots on the cloud plane (two sizes), gathered into clusters by
// a slow field, edges eroded by fine noise.
float puffs(vec2 p, float seed) {
  vec2 c = floor(p), f = fract(p);
  float acc = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec3 h = hash32(c + g + seed);
      vec2 d = f - (g + 0.15 + 0.7 * h.xy);
      float r = 0.42 + 0.5 * h.z;
      float q = clamp(1.0 - dot(d, d) / (r * r), 0.0, 1.0);
      acc += q * q;
    }
  }
  return acc;
}
float cloudDensity(vec2 p) {
  float cluster = vnoise(p * 0.16 + 7.3);
  float d = puffs(p, 0.0) + 0.55 * puffs(p * 2.1 + 3.1, 19.0);
  d *= smoothstep(0.5, 0.82, cluster + uCloudCover * 0.5 - 0.2);
  d += (fbm(p * 2.6) - 0.5) * 0.45;
  return d;
}
/**
 * The same density where it can reach the cloud threshold (0.42), else 0: outside a cluster only the noise term
 * is left, and it never gets above 0.45 x 0.5. Clear sky then skips the puffs and the noise (same picture).
 */
float cloudCoverAt(vec2 p) {
  float k = smoothstep(0.5, 0.82, vnoise(p * 0.16 + 7.3) + uCloudCover * 0.5 - 0.2);
  if (k <= 0.0) return 0.0;
  return cloudDensity(p);
}

// Stars on cube faces: one candidate per cell, kept well inside it so none are clipped.
float starLayer(vec3 d, float cells, float density, float size, out vec3 tint) {
  vec3 a = abs(d);
  vec2 uv; float face;
  if (a.x >= a.y && a.x >= a.z) { uv = d.yz / a.x; face = sign(d.x); }
  else if (a.y >= a.z) { uv = d.xz / a.y; face = 2.0 + sign(d.y); }
  else { uv = d.xy / a.z; face = 4.0 + sign(d.z); }
  vec2 g = uv * cells;
  vec2 cell = floor(g);
  vec3 h = hash32(cell + face * 131.7);
  tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.7), h.z);
  if (h.x > density) return 0.0;
  vec2 c = cell + 0.25 + 0.5 * hash32(cell + face * 71.3 + 9.1).xy;
  float dist = length(g - c) / cells;
  float b = smoothstep(size, size * 0.25, dist);
  float tw = 0.88 + 0.12 * sin(uTime * (0.6 + 1.2 * h.y) + h.z * 6.283);
  return b * (0.35 + 0.65 * h.y * h.y) * tw;
}

void main() {
  vec3 v = normalize(vDir);
  vec3 s = uSunDir;
  float up = max(v.y, 0.0);

  // Horizon colour turns toward the sun's azimuth (warm side vs. the cool side opposite).
  vec2 vh = normalize(v.xz + vec2(1e-5, 0.0));
  vec2 sh = normalize(s.xz + vec2(1e-5, 0.0));
  float az = dot(vh, sh) * 0.5 + 0.5;
  vec3 horizon = gmix(uHorizonAway, uHorizonSun, az * az * (3.0 - 2.0 * az) * az);
  float hw = pow(1.0 - up, uHorizonExp);
  vec3 col = gmix(uZenith, horizon, hw);
  // Low sun: the half of the sky away from the sun loses its saturation (dusty blue above, pale pink-lavender
  // toward the horizon) instead of staying the same cobalt in every direction.
  float lowA = smoothstep(0.30, 0.04, s.y) * smoothstep(-0.2, -0.02, s.y);
  float anti = lowA * (1.0 - az) * (1.0 - az);
  vec3 dusty = vec3(dot(col, vec3(0.3, 0.5, 0.2))) * mix(vec3(0.98, 0.99, 1.06), vec3(1.08, 0.97, 1.02), pow(1.0 - up, 4.0));
  col = gmix(col, dusty, clamp(anti * (0.12 + 0.3 * pow(1.0 - up, 3.0)), 0.0, 0.42));
  // City light pollution: an orange-brown glow hugging the horizon at night, strongest over the flats (west).
  float cityK = clamp(uCityGlow.r * 18.0, 0.0, 1.0) * (0.75 + 0.25 * clamp(-v.x, -1.0, 1.0));
  col = gmix(col, uCityGlow * 3.2, clamp(cityK * 0.85 * pow(1.0 - up, 6.0), 0.0, 0.85));
  // Below the horizon: a short fade into ground haze (normally hidden by terrain).
  col = gmix(col, uGround, smoothstep(0.0, -0.25, v.y));

  // Sun glow. Low sun: a wide warm wash blended into the sky (blended, not added, so it never turns the
  // blue lavender) and spread along the horizon. High sun: only a small bright halo.
  float cs = max(dot(v, s), 0.0);
  float low = smoothstep(0.5, 0.0, s.y);
  vec3 haze = mix(uGlow, vec3(dot(uGlow, vec3(0.3, 0.45, 0.25))) * 1.15, 0.5);
  // Once the sun is down, twilight hugs the horizon in layers instead of a dome around the sun.
  float below = smoothstep(0.03, -0.05, s.y);
  float wide = mix((0.05 + 0.75 * low) * pow(cs, mix(9.0, 2.0, low)), low * pow(az, 2.0) * pow(1.0 - up, 7.0), below);
  col = gmix(col, haze, clamp(wide, 0.0, 0.85) * uSunVis);
  // Twilight band: a pale yellow layer above the orange horizon on the sun side (no mauve in between).
  vec3 bandCol = mix(uGlow, vec3(1.0, 0.9, 0.66) * dot(uGlow, vec3(0.34)) * 1.7, 0.6);
  float band = low * pow(az, 2.5) * exp(-pow((up - 0.07) / 0.09, 2.0));
  col = gmix(col, bandCol, clamp(band * 0.7, 0.0, 0.7) * uSunVis);
  float near = low * ((1.0 - below) * 0.75 * pow(cs, 14.0) + 0.6 * pow(az, 6.0) * pow(hw, mix(3.0, 7.0, below)));
  col = gmix(col, uGlow, clamp(near, 0.0, 0.9) * uSunVis);
  float halo = 0.28 * pow(cs, 40.0) + 1.3 * pow(cs, 1100.0);

  // Stars (turn with the sidereal angle). A city sky: a few hundred, lost in the skyglow low down.
  if (uStars > 0.001) {
    vec3 sd = uStarRot * v;
    vec3 t1, t2;
    float st = starLayer(sd, 46.0, 0.016, 0.0032, t1);
    float st2 = starLayer(sd, 110.0, 0.006, 0.0019, t2);
    col += (t1 * st * 1.3 + t2 * st2 * 0.4) * uStars * smoothstep(0.12, 0.7, v.y);
  }

  // Moon with its phase lit from the real sun direction.
  float md = dot(v, uMoonDir);
  const float moonR = 0.021;
  if (uMoonVis > 0.001 && md > 0.995) {
    vec3 mr = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
    vec3 mu = cross(mr, uMoonDir);
    vec2 q = vec2(dot(v, mr), dot(v, mu)) / moonR;
    float r = length(q);
    if (r < 1.06) {
      float disc = smoothstep(1.0, 0.94, r);
      vec3 n = normalize(q.x * mr + q.y * mu - sqrt(max(0.0, 1.0 - r * r)) * uMoonDir);
      float lit = smoothstep(-0.06, 0.14, dot(n, s));
      float maria = 0.78 + 0.22 * vnoise(q * 2.3 + 4.0) - 0.1 * smoothstep(0.55, 0.7, vnoise(q * 1.3 + 9.0));
      vec3 mc = uMoonColor * (lit * maria + 0.035);
      col = mix(col, mc, disc * uMoonVis);
    }
  }
  col += uMoonColor * uMoonVis * (0.06 * pow(max(md, 0.0), 300.0) + 0.02 * pow(max(md, 0.0), 30.0));

  // Sun disc.
  float disc = smoothstep(0.99985, 0.99992, dot(v, s)) * smoothstep(-0.004, 0.006, v.y);
  col = mix(col, uSunDisc, disc * uSunVis);

  // High cirrus: thin streaks well above the cumulus, drawn first so the puffs pass in front. They catch the
  // low sun first (pink-orange at golden hour) and vanish at night.
  if (v.y > 0.0) {
    vec2 pc = v.xz / (v.y + 0.06) * 0.55 + uCloudOffset * 0.35;
    vec2 ps = mat2(0.94, 0.34, -0.34, 0.94) * pc;
    float ci = fbm(ps * vec2(0.6, 4.2) + 3.7) * vnoise(ps * 0.35 + 11.0);
    // Only in scattered patches, never a sky-wide fan of streaks.
    ci *= smoothstep(0.62, 0.9, vnoise(pc * 0.45 + 5.0));
    float ca = smoothstep(0.26, 0.48, ci) * smoothstep(0.02, 0.22, v.y) * smoothstep(0.15, 0.45, uCloudCover);
    if (ca > 0.001) {
      vec3 cirr = mix(uCloudLit, uGlow * 1.25 + uCloudLit * 0.25, low * 0.85) + uGlow * 0.5 * pow(cs, 4.0) * uSunVis;
      col = mix(col, cirr, ca * 0.22);
    }
  }

  // Clouds: rounded puffs on a plane above the campus, seen from below. Thin edges are translucent and glow
  // toward the sun; thick middles are grey-lilac bellies, underlit pink-orange when the sun is low; faces turned
  // toward the sun are brighter. At night only a faint orange city glow from below shows them.
  if (v.y > 0.0) {
    vec2 p = v.xz / (v.y + 0.18) * 1.7 + uCloudOffset;
    float dens = cloudCoverAt(p);
    float a = smoothstep(0.44, 0.6, dens);
    if (a > 0.001) {
      float thick = smoothstep(0.46, 1.4, dens);
      float toward = cloudDensity(p + sh * 0.14);
      float sunlit = clamp(0.5 + (dens - toward) * 2.6, 0.0, 1.0);
      float belly = clamp(thick * (1.25 - 0.85 * sunlit), 0.0, 1.0);
      // Shaded middles: the palette's shade, a little greyer the thicker the cloud (no saturated lilac pools).
      vec3 shadeC = mix(uCloudShade, vec3(dot(uCloudShade, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.0, 0.99, 1.02), 0.45 * thick);
      vec3 cc = gmix(uCloudLit, shadeC, belly * 0.9);
      // Golden hour: the shaded underside takes warm light bounced from the horizon glow, but only toward the
      // cloud's edges (a soft peach band); the thick core stays grey-lilac instead of turning into a pink blotch.
      float warmBand = belly * (1.0 - smoothstep(0.3, 0.75, thick));
      cc = gmix(cc, uGlow * vec3(1.0, 0.88, 0.8) * 0.9 + uCloudShade * 0.35, clamp(low * low * warmBand * 0.55, 0.0, 0.45) * uSunVis);
      // Silver lining: thin edges in front of the sun glow.
      cc += uCloudLit * (1.0 - thick) * 0.55 * pow(cs, 8.0) * uSunVis;
      cc += uGlow * (1.0 - thick) * (0.6 * pow(cs, 6.0) * (0.25 + 0.75 * low) + 0.12 * low) * uSunVis;
      cc += uCityGlow * 1.4 * (0.4 + 0.6 * thick);
      float fade = smoothstep(0.0, 0.16, v.y);
      col = mix(col, cc, a * (0.78 + 0.2 * smoothstep(0.0, 0.5, thick)) * fade);
    }
  }

  col += uGlow * halo * uSunVis;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * uDither / 255.0;
}
`;

export interface Sky {
  mesh: THREE.Mesh;
  uniforms: SkyUniforms;
  setOctaves(n: number): void;
  dispose(): void;
}

export function createSky(): Sky {
  const uniforms: SkyUniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uZenith: { value: new THREE.Color() },
    uHorizonSun: { value: new THREE.Color() },
    uHorizonAway: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uSunDisc: { value: new THREE.Color() },
    uMoonColor: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() },
    uCloudShade: { value: new THREE.Color() },
    uCityGlow: { value: new THREE.Color() },
    uHorizonExp: { value: 4 },
    uStars: { value: 0 },
    uMoonVis: { value: 0 },
    uSunVis: { value: 1 },
    uCloudCover: { value: 0.3 },
    uCloudOffset: { value: new THREE.Vector2() },
    uStarRot: { value: new THREE.Matrix3() },
    uTime: { value: 0 },
    uDither: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'Sky',
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    defines: { CLOUD_OCTAVES: 4 },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1_000_000; // after all opaque geometry: early-z skips covered pixels
  mesh.matrixAutoUpdate = true;
  return {
    mesh,
    uniforms,
    setOctaves(n) {
      if (material.defines.CLOUD_OCTAVES !== n) { material.defines.CLOUD_OCTAVES = n; material.needsUpdate = true; }
    },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}
