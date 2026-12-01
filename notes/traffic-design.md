# Traffic and street detail

Design, 2026-11-30. Extends notes/DESIGN.md.

## What

- Cars, vans, trucks and buses on the real streets around campus, keeping to lanes, following each other
  smoothly, obeying traffic lights (real signalised junctions from OSM), stop and yield signs, and yielding to
  people on crosswalks and to the player. Buses run real route numbers between real stops, with no operator
  branding. Headlights and taillights at night. Fewer cars at night, more at commute hours (Berkeley time).
- People walking the real campus paths and sidewalks between building doors, crossing at crosswalks on the
  walk signal; crowds pour out of buildings at the class changes (:50 to :10 past the hour, "Berkeley Time"),
  thin out at night. Cyclists on roads and campus paths. They step aside for the player; nothing is violent.
- Street detail: lane lines, crosswalks, stop lines, kerbs and sidewalks, signs, working traffic lights,
  parked cars. Building detail up close: doors, window frames and sills, ledges. Plants: hedges, shrubs,
  flower beds, foundation planting. Campus props: bins, bikes in the racks, club tables on Sproul Plaza,
  public art.

## How

- Data: the pipeline adds `World.traffic` (road graph with lanes/one-way/speed/parking, junction control,
  crossings, bus routes and stops, walking graph incl. sidewalks and crossings, building entrances) and
  `World.details` (hedges, beds, bins, signs, art) from the cached OSM. Contract: src/data/types.ts.
- Simulation: src/traffic/ (contracts in types.ts). Vehicles own the signals; walkers and vehicles share
  crossing use through TrafficShared. Agents are simulated near the player (vehicles within ~600 m, people
  within ~300 m) and drawn with instanced, LOD'd meshes. Density scales with the quality tier.
- Player contact: vehicles brake for the player and push out of the player's way; walkers sidestep.
- Budgets: the game must still hold 60 fps on the default tier on the M2 Air and 30 fps on phones; the
  traffic and detail layers together add at most ~40 draw calls and ~500k triangles on high.
