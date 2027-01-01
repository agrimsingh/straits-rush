/** Source-neutral description of the street graph that adapters fill in. */
export const T_LEFT = 1, T_THRU = 2, T_RIGHT = 4, T_SLIGHT_L = 8, T_SLIGHT_R = 16, T_UTURN = 32;
/** Bus lane regimes. */
export const BUS_NONE = 0, BUS_PART = 1, BUS_FULL = 2;
export const RED = 0, AMBER = 1, GREEN = 2;

export const RANK: Record<string, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, minor: 1, residential: 1, unclassified: 1, road: 1, living_street: 0.5, service: 0 };
/** Vehicles per hour per lane at the morning peak (LTA-derived class means). */
export const CLASS_FLOW = [40, 70, 228, 302, 362, 488, 1000];

export interface SrcLane { /** + left of stored direction */ lat: number; turns: number; bus: number }
export interface SrcEdge {
  a: number; b: number;
  /** Flattened x, y, z. */
  pts: number[];
  width: number; laneW: number;
  fwd: SrcLane[]; bwd: SrcLane[];
  /** km/h */
  speed: number;
  rank: number; link: boolean; name: string;
  /** Vehicles per hour per lane in one direction at peak. */
  flow: number;
  /** Typical observed speed factor (0.6..1.1). */
  speedK: number;
  geo: string[]; ways: string[];
  trimA: number; trimB: number;
  /** Stop line, absolute s from a, for traffic leaving through b / a. -1 = default. */
  stopB: number; stopA: number;
  roundabout: boolean; covered: boolean; inner: boolean;
}
export interface SrcNode { x: number; y: number; z: number; j: number; boundary: boolean }
export interface SrcJunction { x: number; y: number; z: number; sig: number; box: boolean }
export interface SrcSignal {
  cycle: number;
  /** Phase group of a movement entering by edge -> optional exit. -1 = uncontrolled. */
  group(edge: number, turn: number): number;
  state(group: number, t: number): number;
}
/** Mid-block signalised stop. dir 1 = a->b. */
export interface SrcStop { edge: number; s: number; dir: 1 | -1; sig: number; group: number }
export interface SrcBusStop { code: string; edge: number; s: number; dir: number }
export interface Source {
  name: string;
  nodes: SrcNode[]; edges: SrcEdge[]; junctions: SrcJunction[]; signals: SrcSignal[];
  stops: SrcStop[];
  busStops: Map<string, SrcBusStop>;
  banned(from: number, to: number, j: number): boolean;
}

export function osmTurns(s: string): number {
  let m = 0;
  for (const t of s.split(';')) {
    if (t === 'through' || t === 'none' || t.startsWith('merge')) m |= T_THRU;
    else if (t === 'left' || t === 'sharp_left') m |= T_LEFT;
    else if (t === 'slight_left' || t === 'slightLeft') m |= T_SLIGHT_L;
    else if (t === 'right' || t === 'sharp_right') m |= T_RIGHT;
    else if (t === 'slight_right' || t === 'slightRight') m |= T_SLIGHT_R;
    else if (t === 'reverse' || t === 'uturn') m |= T_UTURN;
  }
  return m || T_THRU;
}

export function busActive(regime: number, clock: number) {
  if (!regime) return false;
  const h = clock / 3600;
  return regime === BUS_FULL ? h >= 7.5 && h < 23 : (h >= 7.5 && h < 9.5) || (h >= 17 && h < 20);
}
