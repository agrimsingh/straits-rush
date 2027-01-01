import { Rng } from '../../../../core/rng';
import { Batch } from '../../kit/batch';
import type { Pool } from './bake';
import { Colliders } from './collide';
import { decal, Kit, type Light, P, S } from './geo';
import { Art, type Label } from './art';

export interface Spot { x: number; y: number; z: number; dx: number; dz: number; pose: string; seat?: number; staff?: boolean; pin?: boolean }

export const M = {
  stone: S(0xb9b4aa, 0.85, P.ashlar), rust: S(0xb0aa9f, 0.85, P.rust), trim: S(0xc4bfb5, 0.8, P.plaster), trimD: S(0x9a958c, 0.85, P.plaster),
  lime: S(0xbdb3a2, 0.5, P.slab), limeM: S(0xc2b8a6, 0.7, P.slab),
  oak: S(0x9c7c64, 0.4, P.plank), parquet: S(0x8c5a3a, 0.36, P.parquet), teak: S(0x4a2616, 0.42, P.wood), veneer: S(0xc8a47c, 0.55, P.panel), wood: S(0x8c5a34, 0.5, P.wood),
  white: S(0xcac6be, 0.75, P.plaster), cream: S(0xd2c6ae, 0.7, P.plaster), paint: S(0xb8b6b0, 0.55, P.grain),
  steel: S(0xb9bcbd, 0.35, P.metal, 1), alu: S(0xa9a8a4, 0.45, P.metal, 0.6), gold: S(0xb39a6a, 0.45, P.metal, 0.8), brass: S(0xa8864c, 0.38, P.metal, 1),
  dark: S(0x2b2a29, 0.6, P.grain), black: S(0x1c1c1c, 0.5, P.metal, 0.5), frame: S(0xd0ccc4, 0.6, P.grain),
  win: S(0xffffff, 0.15, P.window, 0.1), day: S(0xe8eef5, 0.2, P.day), lamp: S(0xffdcb0, 0.5, 0, 0, 6), lampS: S(0xffd8a8, 0.5, 0, 0, 1.6),
  down: S(0xb8b4ac, 0.8, P.down), leather: S(0x6a2a1c, 0.5, P.leather),
  deco: S(0xffffff, 0.2, P.deco), slate: S(0x34363a, 0.35, P.marble),
};

export const lit = (ao = 1, add = 0, tint = 0, sky = 1): Light => [sky, ao, add, tint];

export class Ctx {
  col: Colliders; art: Art; r = new Rng('national-gallery');
  sign = new Batch(); sky = new Batch(); mask = new Batch();
  /** Atrium shell, its detail, and the rooms. */
  k = new Kit(new Batch(), new Batch(), new Batch(), this.sign);
  rooms = new Kit(new Batch(), new Batch(), new Batch(), this.sign);
  east = new Kit(new Batch(), new Batch(), new Batch(), this.sign);
  pools: Pool[] = []; spots: Spot[] = [];
  /** Escalator treads, slid along their incline each frame. */
  treads = new Batch();
  constructor(readonly hi: boolean, open?: boolean, sheet?: ImageBitmap | null) { this.col = new Colliders(open); this.art = new Art(sheet); }
  pool(x: number, y: number, z: number, r: number, k: number, cool = 0) { this.pools.push({ x, y, z, r, k, cool }); }
  spot(x: number, y: number, z: number, dx: number, dz: number, pose: string, o: Partial<Spot> = {}) { this.spots.push({ x, y, z, dx, dz, pose, ...o }); }
  n(a: number, b: number) { return this.hi ? a : b; }
}

/** Run f with an override light. */
export function L_(b: Batch, l: Light, f: () => void) { const o = b.light; b.light = l; f(); b.light = o; }

/** Cut-out lettering centred on x. */
export function text(c: Ctx, b: Batch, s: string, x: number, y: number, z: number, h: number, color = 0x2a2826, o: { max?: number; e?: number; serif?: boolean; m?: number } = {}) {
  const l = c.art.text(s, o.serif); let w = h * l.aspect;
  if (o.max && w > o.max) { h *= o.max / w; w = o.max; }
  b.use(S(color, 0.5, 31, o.m ?? 0, o.e ?? 0)); decal(b, l.rect, x, y, z, w, h);
}
export function card(b: Batch, l: Label, x: number, y: number, z: number, w: number, h = w / l.aspect, e = 0, art = false) {
  b.use(S(0xd8d8d8, 0.6, l.sheet ? 29 : art ? 30 : 0, 0, e)); decal(b, l.rect, x, y, z, w, h);
}
