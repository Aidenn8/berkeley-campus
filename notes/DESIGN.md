# Berkeley — a walkable campus in the browser

Design, 2026-11-29. Working title "Berkeley" (repo `berkeley-campus`); the name can change.

## Intent

A browser game of the real UC Berkeley campus at true scale, in a stylised (not photoreal) look: walk, run,
bike and climb around campus, go up the Campanile, see the Bay from the hill. It will be posted publicly, so it has to look
good in a short clip, load fast from a link, and work on a phone.

Same genre as other campus-simulator games (stanfordsimulator.com, which is the bar for quality),
but everything here is original: our own code, look, title screen, UI and minigame. Nothing is copied from that
site.

## Goals

- The whole campus core at 1:1: real ground shape, every OSM building footprint at its lidar height with a fitting
  roof, real tree positions and heights, real paths, lawns, plazas, Strawberry Creek.
- Hand-modelled landmarks people recognise in a clip: Sather Tower (Campanile), Sather Gate, Doe Library, South
  Hall, Wheeler Hall, Sproul Hall + Sproul Plaza, Memorial Glade, Hearst Mining, Memorial Stadium, the Big C,
  Hearst Greek Theatre, Strawberry Creek bridges / Eucalyptus Grove.
- Lighting tied to the real time in Berkeley (sun position from date/time), with a time slider; nights with lit
  windows and lamps; Bay fog; the Bay, Bay Bridge, SF skyline and Golden Gate on the horizon.
- Third-person character: walk, sprint, jump, climb any wall, swim, ride a bike. Character customiser.
- Place captions when you enter a named area, minimap + big map with fast travel to places you've found, settings, photo mode
  (hide UI, free camera, time slider) for making clips.
- One original Berkeley minigame: **Berkeley Time** — a class starts at a random real building in 10 game-minutes;
  get there before the bell. Best times stored locally.
- Desktop (keyboard + mouse) and phone (touch joystick + drag to look).

## Non-goals (this version)

- No chat, no other players, no accounts, no server. Everything is static files on GitHub Pages.
- No building interiors (except the Campanile's top deck as a walkable space).
- No live weather or other runtime calls to outside services.

## Anti-goals (failure even if it works)

- Reads as a knockoff of Stanford Simulator (copied code, UI, title screen, palette, feature names).
- Wrong facts in captions. Every year, height or name shown must be checked against a source.
- Looks official: no university logos or seals. A visible "unofficial fan project, not affiliated with UC Berkeley".
- Too heavy for a phone, or a long blank screen while loading.
- Flashing effects (the user's clips must pass a flash check).

## Constraints

- Static hosting (GitHub Pages, project site under aidenn8.github.io). Gzip packs are decoded in the page with
  `DecompressionStream` because Pages won't send them with `Content-Encoding: gzip`.
- Data licences: OpenStreetMap (ODbL, "© OpenStreetMap contributors" shown), USGS 3DEP lidar (public domain),
  AWS Terrain Tiles (attribution list in credits).
- The data pipeline processes only the campus area, so it runs on a laptop.

## Approaches considered

1. **Real data + hand-built landmarks + three.js (chosen).** OSM footprints + lidar heights/roofs/trees + DEM,
   baked offline into compact packs; landmarks modelled in code; stylised shaders. Matches the bar, runs anywhere.
2. Google Photorealistic 3D Tiles. Looks real from the air but melts up close, needs a paid key, terms limit use
   in a game, and collision is poor. Rejected.
3. Gaussian-splat capture of campus. Needs a drone or a big on-foot capture plus a GPU, huge downloads, no
   collision, campus-only. Rejected for this version.

## Architecture

Vite + TypeScript + three.js (+ three-mesh-bvh for raycasts). Python 3 (uv) offline pipeline. Vitest and pytest.

### World coordinates

- Origin: the Campanile's base centre (taken from its OSM footprint). Projection: UTM zone 10N (EPSG:32610) minus
  the origin, so units are true metres.
- Engine axes: `x` = east, `y` = up (metres above sea level, NAVD88), `z` = south (north is `-z`).
- The lidar point cloud is stored in Web Mercator (EPSG:3857). Its coordinates must be reprojected, never used as
  metres. Its vertical datum must be checked against the DEM and corrected to orthometric heights.

### Data pipeline (`pipeline/`, Python, run offline, outputs to `public/data/`)

Inputs: Overpass API (OSM), USGS 3DEP EPT `CA_AlamedaCo_2_2021` (only the nodes inside the campus box), AWS
Terrain Tiles (terrarium PNG) for the outer ring.

- Playable box ≈ 2.6 km × 1.9 km around campus (Oxford St to Strawberry Canyon / the Big C, Hearst Ave to
  Dwight Way). Outer ring ≈ 30 km for horizon terrain and the Bay shoreline.
- Core DTM ~1 m from lidar ground points; outer DEM ~30 m from terrain tiles.
- Buildings: OSM footprints → base = DTM min under footprint; eave/roof heights from lidar points inside the
  footprint (robust percentiles); fall back to `height` / `building:levels` when the lidar predates the building.
  Roof shape from the lidar profile (flat / hipped / gabled / dome-ish), with straight-skeleton hipped roofs
  baked offline. Material class from a curated list (Beaux-Arts granite + red tile, brick, concrete, stucco,
  glass/modern) plus OSM tags.
- **Building shells are baked fully offline** (walls + roofs) into binary mesh chunks. Per-vertex: position,
  normal, facade UV (u = metres along the wall, v = metres above the wall base; roofs use world xz), material
  class, building index, part (wall / roof / trim). Landmark buildings are left out (the landmark modules
  replace them).
- Trees from the lidar canopy height model (local maxima → position, height, crown radius); species guessed
  by area and shape (Eucalyptus Grove → eucalyptus, redwood groves, coast live oak default, a few palms/planes).
- Ground map: a baked stylised colour raster (~1 m/px, tiled ≤2048 px) of lawns, paths, plazas, roads, creek,
  sports fields, made from OSM polygons/lines. The terrain shader samples it plus detail noise.
- Points: street lamps, benches, fountains, bike racks (OSM, plus generated lamps along main paths if OSM is
  sparse). Water: creek ribbons (open sections only; culverts dropped), fountain basins, Bay shoreline.
- Places: ~40–60 named areas with a short checked caption (name · one fact), each with a polygon or centre +
  radius, used for captions, the map and Berkeley Time.
- Output: `world.json` (metadata, places, building table, points) + gzip binary packs. A TypeScript decoder
  `src/data/` turns them into the `World` object (contract in `src/data/types.ts`).

### Engine (`src/engine/`)

Renderer with quality tiers (low/medium/high, DPR caps), time of day (sun/moon from real date + Berkeley
lat/lon), sky (gradient, sun, moon, stars, stylised clouds), fog/aerial perspective, one cascaded directional
shadow around the player, post (bloom, colour grade, vignette; nothing that flashes). Input: keyboard + mouse
(pointer lock), touch joystick + drag. Player controller: kinematic capsule against terrain height + building /
landmark colliders (vertical prisms with flat tops; wall segments in a spatial hash; walkable roofs via BVH
raycast), step-up 0.45 m, climb any wall, mantle onto tops, swim in deep water, bike mode. Third-person camera
with collision pull-in.

### World rendering (`src/world/`)

Terrain (core chunks + outer ring) with the ground map; building shells with a facade shader (windows per floor
by material class, lit at night by a per-window hash); instanced trees per species with wind sway; props (lamps
with night glow, benches); water (creek, fountains, Bay); horizon set (Bay Bridge, SF skyline, Golden Gate,
Mt Tam silhouette) as simple true-position geometry fading into haze.

### Landmarks (`src/landmarks/`)

One module per landmark: `{ id, replaces: string[] /* OSM ids or names */, build(ctx): THREE.Object3D }`.
`ctx` gives `THREE`, `heightAt(x, z)`, `building(nameOrId)` (footprint, base, heights), shared materials,
`addCollider(...)`, `addLamp(...)`. Each landmark is modelled against reference photos until it reads correctly
in a screenshot from the usual viewpoints.

### Character (`src/character/`)

Original procedural low-poly student with a code-built skeleton and procedural animation (idle, walk, run,
jump/fall, climb, swim, bike). Bike model included. Look = skin, hair style/colour, top style/colour, bottoms,
shoes, hat, backpack. Saved in localStorage.

### UI and gameplay (`src/ui/`, `src/game/`)

Title screen over a live flyover (own design: classical serif + Berkeley's granite/gold palette, "Play" and
"Character"), loading progress that never hangs silently, HUD (place caption, compass/minimap), big map
(M) with fast travel to places you've found, settings (quality, time live/fixed, sensitivity, invert,
sound), controls help, photo mode, Berkeley Time minigame, places list (found x / N), credits +
disclaimer. Optional Campanile bell on the hour (WebAudio, off until the player interacts).

## Budgets

- Download: < 20 MB total gzip; title flyover visible < 8 s on broadband.
- Desktop (M2 Air, ~1440p): 60 fps on high. iPhone 14: 30+ fps on low. < 300 draw calls typical.

## Testing

pytest for the pipeline (projection, datum, height extraction, roof classification, pack round-trip). Vitest for
decoders, sun position, collision, controller, minigame logic. Screenshot checks in real Chrome from fixed
viewpoints (Sproul, Sather Gate, Memorial Glade, Campanile top, Big C) compared with reference photos and with
the previous round before anything is called done.

## Deploy

`npm run build` → `docs/` (site output only; notes live in `notes/`) on `main` of public repo `Aidenn8/berkeley-campus`, GitHub Pages from `main /docs`.
Shared tab icon via root-absolute links (`/favicon.ico`, `/favicon.svg`, `/apple-touch-icon.png`).

## Left to the builders

Exact binary layouts, chunk sizes, shader details, tree models, roof-fitting thresholds, place list contents
(with sources), minimap style — within the contracts and budgets above.
