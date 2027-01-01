import type { Geo } from './geo';
import type { V3 } from './util';

export interface Inst { sp: string; x: number; y: number; z: number; s: number; rot: number; w: number; tint: V3; /** Angle toward its uplight plus 10. */ lit?: number; /** Brightness of its leaves. */ tone?: number }
export interface Lamp { x: number; y: number; z: number; r: number; c: V3; i: number; up: number }
export interface Spot { x: number; y: number; z: number; dx: number; dz: number; pose: string }
export interface Sign { text: string; sub?: string; bg: string; fg: string; quads: [Geo, number][] }

export interface World {
  ground: Geo; hard: Geo; detail: Geo;
  inst: Inst[]; lamps: Lamp[]; spots: Spot[]; signs: Sign[];
}
