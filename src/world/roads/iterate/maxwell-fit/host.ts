// What the Maxwell streetscape lends to the layer fitted over it.
import type { WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import type { Trackside } from '../../../trackside/types';
import type { Frame, Geo, V } from '../maxwell-photo/geo';
import type { Station } from '../maxwell-photo/plants';

export type XZ = [number, number];
type Num = number | ((s: number) => number);
export interface Spot { s: number; side: number; o: number }

export interface Host {
  ctx: WorldContext; t: Track; ts: Trackside; y0: number; rich: boolean; railed: boolean;
  out(s: number, side: number, o: number, h?: number): V;
  outDir(s: number, side: number): V;
  fwd(s: number): V;
  locate(x: number, z: number): (Spot & { y: number }) | null;
  ground(x: number, z: number): number;
  solid(x: number, z: number, r?: number, h?: number): boolean;
  offBranch(x: number, z: number): number;
  kindAt(x: number, z: number): string;
  blocked(x: number, z: number, r: number): boolean;
  crowdAt(s: number, side: number, reach?: number): number;
  both(s: number, f: Frame | null, draw: (g: Geo, far: boolean) => void): void;
  stations(a: number, b: number, side: number, o: number, w: Num, h: Num, st: number, y: Num): Station[];
  room(s: number, side: number, o: number, max: number, overRoad: boolean, things?: boolean): number;
  level(s: number, side: number, o: number): number;
  seat(s: number, side: number, o: number): V;
  strip(a: number, b: number, side: number, o0: number, o1: Num): XZ[];
  unplant(ring: XZ[]): void;
  mask(ring: XZ[]): void;
  fans: Spot[];
  cues: { s: number; side: number }[];
  trunks: [number, number, number][];
  fixed: [number, number, number][];
  laid: { s0: number; s1: number; side: number; o0: number; o1: number; y: number; bed: boolean }[];
  holes: { s0: number; s1: number; side: number }[];
  placed: string[];
  undo: (() => void)[];
}
