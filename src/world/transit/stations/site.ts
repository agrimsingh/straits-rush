/** Pure siting data for built stations, loaded eagerly for masks and colliders. */
import type { Frame, Rect } from '../walk';

/** Solid street-level volume [x0, z0, x1, z1, height] in the part's frame. */
export type Mass = [number, number, number, number, number];

export interface SurfaceExit {
  station: string; id: string; frame: Frame;
  /** Footprint cleared of props and vegetation. */ shell: Rect;
  /** Opening cut in the ground. */ mouth: Rect;
  /** Street arrival point and outward heading, in `frame`. */ arrive: [number, number]; arriveH: number;
  /** Geo id of a building this entrance replaces. */ replace?: string;
  /** Extra areas cleared of props or vegetation. */ clear?: { r: Rect; of: string[] }[];
}

/** One independently framed piece of a station. Most stations have one; interchanges on crossing axes may have several. */
export interface Part {
  /** Station id, e.g. 'chinatown'. */ station: string;
  /** Unique key; equals `station` for the main part. */ key: string;
  x: number; z: number; h: number;
  exits(frame: Frame): SurfaceExit[];
  masses: Mass[];
}

export interface Site { id: string; name: string; parts: Part[] }
