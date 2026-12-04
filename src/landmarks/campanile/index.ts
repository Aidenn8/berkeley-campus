/**
 * Sather Tower (the Campanile), UC Berkeley. John Galen Howard, completed 1914; 307 ft (93.6 m) of Sierra
 * white granite after St Mark's Campanile in Venice. Facts, dimensions and their sources are in dims.ts:
 *   shaft 33 ft square tapering to 30 ft 6 in at 189 ft 6 in (Engineering News 1914 via PCAD), observation
 *   deck 200 ft (Wikipedia; lidar shows the floor at 60.1–60.3 m), 17 ft clock dials with bronze numerals
 *   (visit.berkeley.edu), three arches per side, pyramid, lantern and pinnacles from Commons photos and the
 *   USGS 3DEP lidar profile of the tower.
 *
 * Built in tower-local coordinates (origin on the axis at the footprint base, faces normal to ±x/±z) and
 * placed with one rotation, so the shaft follows the real footprint's orientation (about 15.7° off grid,
 * the campus axis that points at the Golden Gate). Walkable observation deck inside the arcade, parapets you
 * can jump onto, climbable walls all the way to the lantern, bells in the belfry, live clock hands, night
 * floodlighting and a lit lantern.
 */
import * as THREE from 'three';
import type { Landmark, LandmarkCtx, LandmarkView } from '../types';
import type { Collider } from '../../engine/types';
import type { Building } from '../../data/types';
import { B, H, PYR, SHAFT_HW0, shaftHw } from './dims';
import { F, MeshBuilder } from './geo';
import { buildTower, BUST, HEDGE, hedgeSegments } from './tower';
import { buildDial, createHands } from './clock';
import { buildEsplanade } from './esplanade';

export const OSM_NAME = 'The Campanile (Sather Tower)';

/** Placement of the tower from its OSM footprint: centre, base height and yaw (three.js rotation.y). */
export interface Placement {
  cx: number;
  cz: number;
  base: number;
  yaw: number;
  /** Local face index whose outward normal points closest to north (-z): the entrance. */
  north: number;
  south: number;
}

export function placement(b: Building): Placement {
  // Orientation: mean edge direction folded into [0°, 90°), weighted by edge length.
  let sx = 0, sy = 0;
  const f = b.footprint;
  for (let i = 0; i < f.length; i++) {
    const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length];
    const a = Math.atan2(bz - az, bx - ax), l = Math.hypot(bx - ax, bz - az);
    sx += l * Math.cos(4 * a);
    sy += l * Math.sin(4 * a);
  }
  // edge angle θ in world xz (atan2(dz, dx)); local +x must map to that direction: rotation.y = -θ
  const theta = Math.atan2(sy, sx) / 4;
  const yaw = -theta;
  // face k outward normal in world: rotate local F(k, 0, 0, 1)
  const faceDir = (k: number) => {
    const [x, , z] = F(k, 0, 0, 1);
    return [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)] as const;
  };
  let north = 0, south = 0;
  for (let k = 0; k < 4; k++) {
    if (faceDir(k)[1] < faceDir(north)[1]) north = k;
    if (faceDir(k)[1] > faceDir(south)[1]) south = k;
  }
  return { cx: b.center[0], cz: b.center[1], base: b.base, yaw, north, south };
}

/** World (x, y, z) → tower-local. */
export function toLocal(p: Placement, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.cx, dz = z - p.cz;
  return [dx * c - dz * s, y - p.base, dx * s + dz * c];
}

/** Tower-local (x, y, z) → world. */
export function toWorld(p: Placement, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [p.cx + x * c + z * s, p.base + y, p.cz - x * s + z * c];
}

const FLOOD = new THREE.Color(1.0, 0.86, 0.66);
/** Bottom of the balcony ledge collider (top of the frieze band below the cove). */
const LEDGE_Y0 = 58.3;

/** Granite with vertex colour and a night floodlight term weighted by the per-vertex aGlow attribute. */
function stoneMaterial(ctx: LandmarkCtx, flood: { value: number }): THREE.MeshStandardMaterial {
  const base = ctx.mats.granite as THREE.MeshStandardMaterial;
  const m = base.clone();
  m.color.set(0xffffff);
  m.vertexColors = true;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFlood = flood;
    shader.uniforms.uFloodColor = { value: FLOOD };
    shader.vertexShader = 'attribute float aGlow;\nvarying float vGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
    shader.fragmentShader = 'uniform float uFlood;\nuniform vec3 uFloodColor;\nvarying float vGlow;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uFloodColor * (uFlood * vGlow);',
    );
  };
  m.customProgramCacheKey = () => 'campanile-stone-flood';
  return m;
}

/**
 * The observation deck inside: Sierra granite with its salt-and-pepper grain (black biotite flecks, white
 * feldspar), ashlar courses on the walls and square slabs on the floor, and occlusion where floor meets wall,
 * in the corners and under the bell frame (computed from the tower-local position: the room is a box).
 */
function deckMaterial(ctx: LandmarkCtx, flood: { value: number }): THREE.MeshStandardMaterial {
  const m = stoneMaterial(ctx, flood);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.vertexShader = 'varying vec3 vDeckP;\nvarying vec3 vDeckN;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDeckP = position;\n  vDeckN = normal;');
    shader.fragmentShader = 'varying vec3 vDeckP;\nvarying vec3 vDeckN;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 P = vDeckP;
    vec3 N = normalize(vDeckN);
    float hw = ${B.innerHw.toFixed(3)}, deck = ${H.deck.toFixed(3)}, ceil = ${H.ceiling.toFixed(3)};
    bool floorF = N.y > 0.5, ceilF = N.y < -0.5;
    // along-surface coordinates: floor/ceiling use x,z; walls use the horizontal along the wall and y
    vec2 uv = (floorF || ceilF) ? P.xz : vec2(abs(N.x) > 0.5 ? P.z : P.x, P.y);
    float mpp = length(fwidth(uv));
    // granite grain: round biotite flecks and paler feldspar, a fleck or two per centimetre-scale cell; crisp
    // close up, averaged into the mean tone a few metres off (no shimmering squares)
    vec2 q = uv * 55.0;
    vec2 qi = floor(q);
    float h1 = fract(sin(dot(qi, vec2(12.9898, 78.233))) * 43758.5453);
    float h2 = fract(sin(dot(qi, vec2(39.3468, 11.135))) * 24634.6345);
    vec2 fo = vec2(h2, fract(h1 * 7.31)) * 0.5 + 0.25;
    float fr = 0.16 + 0.18 * fract(h1 * 3.7);
    float fw = mpp * 55.0;
    float dot1 = 1.0 - smoothstep(fr - fw, fr + fw, length(fract(q) - fo));
    float grainA = 1.0 - smoothstep(0.004, 0.012, mpp);
    float fleck = dot1 * (h1 > 0.72 ? -0.38 : (h1 < 0.3 ? 0.1 : 0.0)) * grainA;
    float mott = fract(sin(dot(floor(uv * 6.0), vec2(7.13, 3.71))) * 9137.1);
    float tone = 1.0 + fleck - 0.035 * (1.0 - grainA) + (mott - 0.5) * 0.05;
    // joints: ashlar courses 0.46 m high, blocks 0.92 m long staggered; floor slabs 0.92 m square
    vec2 cell = (floorF || ceilF) ? uv / 0.92 : vec2(uv.x / 0.92 + 0.5 * mod(floor(uv.y / 0.46), 2.0), uv.y / 0.46);
    vec2 jd = abs(fract(cell) - 0.5);
    vec2 jw = fwidth(cell);
    float joint = max(smoothstep(0.5 - jw.x * 1.2 - 0.008, 0.5, jd.x), smoothstep(0.5 - jw.y * 1.2 - 0.008, 0.5, jd.y));
    joint *= 1.0 - smoothstep(0.06, 0.2, max(jw.x, jw.y));
    float blockK = fract(sin(dot(floor(cell), vec2(5.17, 9.31))) * 7514.3);
    tone *= (1.0 - 0.3 * joint) * (0.95 + 0.1 * blockK);
    // occlusion: where floor meets the walls, in the vertical corners, under the ceiling, under the bells
    float dWall = hw - max(abs(P.x), abs(P.z));
    float dCorner = hw - min(abs(P.x), abs(P.z));
    float ao = 1.0;
    if (floorF) {
      ao *= 1.0 - 0.45 * exp(-dWall / 0.35);
      ao *= 1.0 - 0.3 * (1.0 - smoothstep(1.2, 2.2, max(abs(P.x), abs(P.z))));
    } else if (ceilF) {
      ao *= 1.0 - 0.5 * exp(-dWall / 0.5);
    } else {
      ao *= 1.0 - 0.45 * exp(-(P.y - deck) / 0.35);
      ao *= 1.0 - 0.35 * exp(-(ceil - P.y) / 0.45);
      ao *= 1.0 - 0.4 * exp(-dCorner / 0.35);
    }
    diffuseColor.rgb *= tone * ao;
  }`);
  };
  m.customProgramCacheKey = () => 'campanile-deck-granite';
  return m;
}

function colliders(ctx: LandmarkCtx, p: Placement): number {
  let n = 0;
  const add = (c: Collider) => {
    ctx.addCollider(c);
    n++;
  };
  const square = (hw: number, y0: number, y1: number, walkableTop = false, climbable = true) => {
    const poly = [[hw, hw], [hw, -hw], [-hw, -hw], [-hw, hw]].map(([x, z]) => {
      const w = toWorld(p, x, 0, z);
      return [w[0], w[2]] as [number, number];
    });
    add({ kind: 'prism', polygon: poly, yMin: p.base + y0, yMax: p.base + y1, walkableTop, climbable });
  };
  /** Box on face k in face coordinates. */
  const fbox = (k: number, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, walkableTop = false) => {
    const c = F(k, (u0 + u1) / 2, 0, (d0 + d1) / 2);
    const w = toWorld(p, c[0], (y0 + y1) / 2, c[2]);
    const horiz = k % 2 === 0; // faces 0/2: u along local x
    const hu = (u1 - u0) / 2, hd = (d1 - d0) / 2;
    add({ kind: 'box', center: w, half: [horiz ? hu : hd, (y1 - y0) / 2, horiz ? hd : hu], yaw: p.yaw, walkableTop });
  };

  // shaft, in three stacked prisms that follow the taper; its top is the observation deck floor
  square(SHAFT_HW0 + 0.02, H.footing - 0.4, 20);
  square(shaftHw(20) + 0.02, 20, 40);
  square(shaftHw(40) + 0.02, 40, LEDGE_Y0);
  // Balcony ledge, kept within a hand's reach (0.3 m) of the parapet face so a climber's grip passes from one
  // to the next; the deck floor is its own slab, so a climber's body is on the parapet wall (not the shaft)
  // when the hands reach the openings and the pull-up lands on the sill.
  square(4.82, LEDGE_Y0, H.ledgeTop, true);
  square(B.innerHw + 0.07, LEDGE_Y0, H.deck, true);
  // belfry: piers and columns, the wall above the arches, and parapets (walkable, jump onto them to lean out)
  const o = B.openHalf, cs = [-B.bay, 0, B.bay];
  for (let k = 0; k < 4; k++) {
    const segs: [number, number][] = [[-B.pierHw, cs[0] - o], [cs[0] + o, cs[1] - o], [cs[1] + o, cs[2] - o], [cs[2] + o, B.pierHw]];
    for (const [a, b] of segs) fbox(k, a, b, H.ledgeTop, H.dentilTop, B.innerHw, B.pierHw);
    fbox(k, -B.pierHw, B.pierHw, H.springing, H.dentilTop, B.innerHw, B.pierHw);
    for (const c of cs) fbox(k, c - o, c + o, H.ledgeTop, H.parapetTop, B.innerHw, 4.52, true);
  }
  // cornice (kept shallow so a climber reaches round it), attic and roof terrace
  square(4.75, H.dentilTop, H.corniceTop);
  square(B.atticHw, H.corniceTop, H.atticTop, true);
  // pinnacles
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const w = toWorld(p, sx * 3.87, 0, sz * 3.87);
    add({ kind: 'cylinder', center: [w[0], w[2]], radius: 0.6, yMin: p.base + H.atticTop, yMax: p.base + H.finialTop });
  }
  // spire: stepped prisms (each step small enough that a climber keeps hold), then collar and lantern
  square(PYR.hw0, H.atticTop, H.pyrBase);
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const y0 = H.pyrBase + ((H.pyrTop - H.pyrBase) * i) / steps, y1 = H.pyrBase + ((H.pyrTop - H.pyrBase) * (i + 1)) / steps;
    const t = (y0 - H.pyrBase) / (H.pyrTop - H.pyrBase);
    square(PYR.hw0 + (PYR.hw1 - PYR.hw0) * t, y0, y1);
  }
  square(0.8, H.pyrTop, H.lanternTop);
  // carillon frame in the middle of the deck (climbable, flat top)
  square(1.55, H.deck, 65.8, true);
  // hedge ring and the Lincoln post
  for (const [x0, z0, x1, z1] of hedgeSegments(p.north)) {
    const a = toWorld(p, x0, 0, z0), b = toWorld(p, x1, 0, z1);
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const g = Math.max(ctx.heightAt(a[0], a[2]), ctx.heightAt(b[0], b[2]));
    add({
      kind: 'box', center: [(a[0] + b[0]) / 2, g - 0.5 + (HEDGE.h + 0.5) / 2, (a[2] + b[2]) / 2],
      half: [HEDGE.half, (HEDGE.h + 0.5) / 2, len / 2], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), walkableTop: true,
    });
  }
  {
    const c = F(p.south, BUST.u, 0, BUST.d);
    const w = toWorld(p, c[0], 0, c[2]);
    const g = ctx.heightAt(w[0], w[2]);
    add({ kind: 'cylinder', center: [w[0], w[2]], radius: 0.45, yMin: g - 0.3, yMax: g + 2.9 });
  }
  return n;
}

/** Ground y around the tower (fallback when no building record exists, e.g. a stub world). */
function fallbackBuilding(ctx: LandmarkCtx): Building {
  const g = ctx.heightAt(0, 0);
  const h = 5.1;
  return {
    index: -1, id: 'campanile', name: OSM_NAME, mat: 0, roof: 6, roofColor: 0, wallColor: 0, base: g, eave: g + 72, top: g + 93.6,
    levels: 10, footprint: [[h, h], [h, -h], [-h, -h], [-h, h]], holes: [], center: [0, 0],
  };
}

const views: LandmarkView[] = [
  // the classic postcard: across Memorial Glade past Doe and Bancroft
  { name: 'from Memorial Glade', pos: [-176, 89.2, -104], target: [0, 132, 0] },
  // straight up the campus axis from the lawn below the Esplanade steps (the tower faces the Golden Gate)
  { name: 'up Campanile Way', pos: [-67.4, 94.8, 18.9], target: [0, 136, 0] },
  // under the pollarded planes of the Esplanade, looking up the north face
  { name: 'from the Esplanade', pos: [-22, 100.2, -40], target: [0, 150, 0] },
  { name: 'clock and belfry', pos: [-34, 152, -14], target: [0, 160.5, 0] },
];

const campanile: Landmark = {
  id: 'campanile',
  name: 'Sather Tower (the Campanile)',
  replaces: [OSM_NAME],
  views,
  build(ctx) {
    const bld = ctx.building(OSM_NAME) ?? fallbackBuilding(ctx);
    const p = placement(bld);
    const flood = { value: 0 };
    const stoneMat = stoneMaterial(ctx, flood);
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.25 });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95 });

    const parts = {
      stone: new MeshBuilder(), metal: new MeshBuilder(), bells: new MeshBuilder(), glass: new MeshBuilder(),
      hedge: new MeshBuilder(), copper: new MeshBuilder(), inner: new MeshBuilder(),
    };
    const stoneHex = (ctx.mats.granite as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0xd9d3c5;
    buildTower(parts, {
      stone: stoneHex,
      doorFace: p.north,
      bustFace: p.south,
      ground: (x, z) => {
        const w = toWorld(p, x, 0, z);
        return ctx.heightAt(w[0], w[2]) - p.base;
      },
    });
    for (let k = 0; k < 4; k++) buildDial(parts.metal, k);
    const brick = new MeshBuilder(), plaza = new MeshBuilder();
    const plazaColliders = buildEsplanade(plaza, brick, {
      ground: (x, z) => ctx.heightAt(x, z),
      local: (x, y, z) => toLocal(p, x, y, z),
      stone: stoneHex,
    });

    const group = new THREE.Group();
    group.name = 'campanile';
    group.position.set(p.cx, p.base, p.cz);
    group.rotation.y = p.yaw;
    const add = (b: MeshBuilder, mat: THREE.Material, name: string) => {
      if (b.triangles === 0) return null;
      const mesh = new THREE.Mesh(b.build(), mat);
      mesh.name = name;
      group.add(mesh);
      return mesh;
    };
    const stone = add(parts.stone, stoneMat, 'campanile-stone')!;
    add(parts.metal, metalMat, 'campanile-bronze');
    add(parts.inner, deckMaterial(ctx, flood), 'campanile-deck');
    // Cast bronze, warm and fairly glossy (the bells catch the light from the arches).
    const bellMat = new THREE.MeshStandardMaterial({ color: 0x9a7444, vertexColors: true, roughness: 0.38, metalness: 0.55 });
    bellMat.name = 'campanile bells';
    add(parts.bells, bellMat, 'campanile-bells');
    add(parts.glass, ctx.mats.glass, 'campanile-lantern');
    add(parts.hedge, hedgeMat, 'campanile-hedge');
    add(parts.copper, ctx.mats.copper, 'campanile-lincoln');
    add(plaza, stoneMat, 'campanile-plaza');
    add(brick, stoneMat, 'campanile-steps'); // (with vertex colours, unlike the shared granite)
    const hands = createHands(metalMat, [0, 1, 2, 3]);
    group.add(hands.mesh);

    // live state: the floodlights follow the night, the hands Berkeley time
    stone.onBeforeRender = () => {
      const n = ctx.env.night;
      flood.value = 0.55 * n * n * (3 - 2 * n);
    };
    hands.set(ctx.env.hours);
    hands.mesh.onBeforeRender = () => hands.set(ctx.env.hours);

    colliders(ctx, p);
    for (const c of plazaColliders) ctx.addCollider(c);
    // uplights hidden in the planting bed
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const w = toWorld(p, sx * 6.2, 0, sz * 6.2);
      ctx.addLamp(w[0], ctx.heightAt(w[0], w[2]) + 0.25, w[2], { intensity: 0.6 });
    }
    group.updateMatrixWorld(true);
    return group;
  },
};

export default campanile;
