/** Small road networks for the traffic tests. */
import type { RoadEdge, RoadNode, Traffic } from '../../data/types';

/** A plus-shaped junction at the origin with arms of `arm` metres; edges run outward from the centre (a = centre). */
export function crossTraffic(opts: { arm?: number; control?: RoadNode['control']; lanes?: number; major?: boolean[]; oneWayEast?: boolean } = {}): Traffic {
  const arm = opts.arm ?? 100;
  const nodes: RoadNode[] = [
    { x: 0, z: 0, y: 0, control: opts.control ?? 'signal' },
    { x: 0, z: -arm, y: 0, control: 'none' }, // north
    { x: arm, z: 0, y: 0, control: 'none' }, // east
    { x: 0, z: arm, y: 0, control: 'none' }, // south
    { x: -arm, z: 0, y: 0, control: 'none' }, // west
  ];
  const lanes = opts.lanes ?? 1;
  const edges: RoadEdge[] = [1, 2, 3, 4].map((b, i) => {
    const major = opts.major?.[i] ?? false;
    const oneWay = opts.oneWayEast && b === 2;
    return {
      a: 0, b, points: [[0, 0], [nodes[b].x, nodes[b].z]], lanesAB: lanes, lanesBA: oneWay ? 0 : lanes,
      speed: 11, kind: major ? 'major' : 'road', width: lanes * 7 + 4, parkingAB: true, parkingBA: true,
    };
  });
  return {
    nodes, edges,
    crossings: [1, 2, 3, 4].map((b, i) => ({ x: Math.sign(nodes[b].x) * 12, z: Math.sign(nodes[b].z) * 12, edge: i, t: 12 / arm, signal: true, width: 4 })),
    busStops: [], busRoutes: [], ped: { nodes: new Float32Array(0), edges: new Uint32Array(0), kind: new Uint8Array(0) }, entrances: [],
  };
}

/**
 * A divided road (two one-way carriageways 14 m apart, northbound on the east side) crossing a two-way street
 * at two signalised nodes joined by a short median link.
 */
export function dividedTraffic(arm = 200): Traffic {
  const nodes: RoadNode[] = [
    { x: -7, z: 0, y: 0, control: 'signal' }, // 0: west carriageway (southbound) at the street
    { x: 7, z: 0, y: 0, control: 'signal' }, // 1: east carriageway (northbound) at the street
    { x: -7, z: -arm, y: 0, control: 'none' }, { x: -7, z: arm, y: 0, control: 'none' },
    { x: 7, z: -arm, y: 0, control: 'none' }, { x: 7, z: arm, y: 0, control: 'none' },
    { x: -arm, z: 0, y: 0, control: 'none' }, { x: arm, z: 0, y: 0, control: 'none' },
  ];
  const road = (a: number, b: number, lanesAB: number, lanesBA: number, kind: RoadEdge['kind'], width: number): RoadEdge => ({
    a, b, points: [[nodes[a].x, nodes[a].z], [nodes[b].x, nodes[b].z]], lanesAB, lanesBA, speed: 11, kind, width, parkingAB: false, parkingBA: false,
  });
  const edges: RoadEdge[] = [
    road(2, 0, 2, 0, 'major', 8), road(0, 3, 2, 0, 'major', 8), // southbound
    road(5, 1, 2, 0, 'major', 8), road(1, 4, 2, 0, 'major', 8), // northbound
    road(6, 0, 1, 1, 'road', 10), road(0, 1, 1, 1, 'road', 10), road(1, 7, 1, 1, 'road', 10), // the street, median link in the middle
  ];
  return {
    nodes, edges, crossings: [], busStops: [], busRoutes: [],
    ped: { nodes: new Float32Array(0), edges: new Uint32Array(0), kind: new Uint8Array(0) }, entrances: [],
  };
}

/** A one-way road of three lanes going north that forks: two lanes bear left, one bears right. */
export function forkTraffic(arm = 200): Traffic {
  const d = arm * 0.3;
  const nodes: RoadNode[] = [
    { x: 0, z: 0, y: 0, control: 'none' }, { x: 0, z: arm, y: 0, control: 'none' },
    { x: -d, z: -arm, y: 0, control: 'none' }, { x: d, z: -arm, y: 0, control: 'none' },
  ];
  const road = (a: number, b: number, lanesAB: number): RoadEdge => ({
    a, b, points: [[nodes[a].x, nodes[a].z], [nodes[b].x, nodes[b].z]], lanesAB, lanesBA: 0, speed: 11, kind: 'major', width: lanesAB * 3.4, parkingAB: false, parkingBA: false,
  });
  return {
    nodes, edges: [road(1, 0, 3), road(0, 2, 2), road(0, 3, 1)], crossings: [], busStops: [], busRoutes: [],
    ped: { nodes: new Float32Array(0), edges: new Uint32Array(0), kind: new Uint8Array(0) }, entrances: [],
  };
}
