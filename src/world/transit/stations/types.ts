import type { Atlas } from '../kit/atlas';
import type { Build, Esc } from '../kit/build';
import type { V3 } from '../kit/mesh';
import type { Network, NetStation } from '../network';
import type { Rect } from '../walk';
import type { Dressing } from '../runtime/dress';
import type { ProbeSite } from '../runtime/probe';

export interface StationDef {
  /** Station id. */ id: string; build: Build;
  /** Ordered from the top down. */
  levels: { name: string; y: number; ceil: number }[];
  /** Bounds of the walkable interior. */
  bounds: Rect;
  /** Openings at street level; each has its own chunk of interior. */
  mouths: { chunk: string; r: Rect; lobby: Rect }[];
  /** True where the outdoor city cannot be seen. */
  enclosed: (x: number, y: number, z: number) => boolean;
  enclosure: (x: number, y: number, z: number) => number;
  chunkVisible: (chunk: string, y: number, z: number) => boolean;
  /** Whether a crowd group tagged `level` shows with the camera at height y. */
  crowdVisible?: (level: string, y: number) => boolean;
  /** Escalators belonging to a mouth chunk, by index into build.escs. */
  escChunk: (e: Esc) => string;
  spawn: { p: V3; h: number };
  views: Record<string, { p: V3; t: V3; fov?: number }>;
  /** Half length of the modelled tunnel. At least 260 for three cars, 320 for six. */
  tunnel: number;
  probes?: ProbeSite[];
}

/** `door(i)` reports how far the doors of face i (in the order `B.psd` was called) are open. */
export type InteriorBuilder = (A: Atlas, net: Network, ground: number, door: (i: number) => number) => Generator<void, StationDef>;
/** Geometry goes in chunk 'exterior'. */
export type ExteriorBuilder = (A: Atlas, st: NetStation, ground: number) => { B: Build; lamps: V3[] };
export type PartBuilders = Record<string, { interior: InteriorBuilder; exterior?: ExteriorBuilder; dress?: Dressing; dressExterior?: Dressing }>;
