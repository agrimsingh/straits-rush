// Shared drawing state for the podium pieces.
import type { FacadeSpec } from '../../../core/facade';
import { clamp, mixHex, shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import type { RoomSet } from '../../../core/scans';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP } from '../../../core/sink';
import type { Frame, PaneOpts, Sink } from '../../../core/sink';
import type { Hex, Interior, Material, Params, Part } from '../../../core/types';
import { roomInfo, roomSetOf } from '../../../rooms/catalog';
import { fitRoom, roomsLive } from '../../../rooms/pin';
import type { RoomId, RoomPin } from '../../../rooms/catalog';
import type { Budget } from '../util';
import type { Col, Glazing, Podium, Role } from './types';

export const FACE3 = F_FRONT | F_LEFT | F_RIGHT;
export const LIP = F_FRONT | F_TOP | F_BOTTOM;
export const SHELL5 = F_FRONT | F_LEFT | F_RIGHT | F_TOP | F_BOTTOM;

export interface Pen {
  ctx: BuildCtx; g: Sink; near: boolean; rich: boolean; bud: Budget;
  P: Podium; p: Params; part: Part; pal: Record<Role, Hex>;
  /** roof height above ground */
  top: number;
  texts: number;
}

export const col = (k: Pen, c: Col | undefined, d: Role = 'wall'): Hex => (c === undefined ? k.pal[d] : k.pal[c as Role] ?? c);

/** Plain surface; the wall material takes the podium's scanned finish. */
export function paint(k: Pen, c: Col | undefined, mat?: Material, glow = 0, ao = 1) {
  const m = mat ?? k.P.finish.mat;
  k.g.surf({ mat: m, color: col(k, c), glow, ao, scan: m === k.P.finish.mat ? k.P.finish.scan : undefined });
}

const wash = (k: Pen): Partial<FacadeSpec> => {
  const p = k.p;
  if (p.glowMode !== 'wash') return { glowMode: 'none' };
  return { glowMode: 'wash', glow: shadeHex(p.glow, 0.85), groundY: k.ctx.b.groundY + Math.round(k.P.ground.h), height: 30 };
};

/** Second material for sills, ledges and surrounds, so trim reads apart from the wall. */
export function ledge(k: Pen, c?: Col, ao = 1) {
  const L = k.P.finish.ledge, m = L?.mat ?? (k.P.finish.mat === 'metal' || k.P.finish.mat === 'paint' ? 'metal' : 'stone');
  const scan = L?.scan ?? (m === 'metal' ? 'steel-brushed' : m === 'stone' ? 'limestone' : undefined);
  k.g.surf({ mat: m, scan, color: col(k, c ?? L?.col, 'trim'), ao, rough: m === 'metal' ? -0.3 : 0.2 });
}

/** Jointed solid cladding. */
export function solidSlot(k: Pen, c?: Col, mat?: Material): number {
  const m = mat ?? k.P.finish.mat, [w, h] = k.P.finish.panel ?? [3, 1.5];
  return k.ctx.spec(k.p, { ...wash(k), pattern: 'blank', mat: m, wall: col(k, c), trim: col(k, c), bay: w, floor: h, scan: m === k.P.finish.mat ? k.P.finish.scan : undefined, autoRelief: false, wear: Math.max(k.p.wear, 0.25), relief: 1.4 });
}

export const glazing = (k: Pen, o?: Glazing): Glazing => (o ? { ...k.P.glaze, ...o } : k.P.glaze);

/** Continuous glazing divided into storeys and bays. */
export function glassSlot(k: Pen, o?: Glazing): number {
  const z = glazing(k, o), open = clamp(z.open ?? 0.94, 0.3, 0.95);
  return k.ctx.spec(k.p, {
    pattern: 'grid', mat: 'metal', bay: z.bay ?? 3, floor: z.floor ?? 4.2, win: [0.95, open], sill: (1 - open) / 2, recess: 0, split: z.split ?? [2, 1], group: 1,
    wall: col(k, z.spandrel ?? z.frame, 'frame'), trim: col(k, z.spandrel ?? z.frame, 'frame'), frame: col(k, z.frame, 'frame'), glass: col(k, z.col, 'glass'),
    reflect: z.reflect ?? 1.2, interior: z.interior ?? 'office', rooms: z.rooms, lit: z.lit ?? 0.5, emit: z.emit ?? 0.7, warm: z.warm ?? 0.5,
    glowMode: 'none', zone: 4, floorRun: 1, panelVar: 0.25, wobble: 0.15, blinds: 0.1, depth: 9, frameW: 1.2, continuous: true, autoRelief: false, structure: 0,
  });
}

/** One window per opening, with the interior of the glazing spec. */
export function windowSlot(k: Pen, o?: Glazing): number {
  const z = glazing(k, o);
  return k.ctx.spec(k.p, {
    pattern: 'grid', mat: 'metal', bay: 3, floor: 4, win: [0.9, 0.9], sill: 0.05, recess: 0, split: z.split ?? [2, 1], group: 1,
    frame: col(k, z.frame, 'frame'), glass: col(k, z.col, 'glass'), reflect: z.reflect ?? 1.2, interior: z.interior ?? 'office', rooms: z.rooms,
    lit: z.lit ?? 0.5, emit: z.emit ?? 0.7, warm: z.warm ?? 0.5, glowMode: 'none', blinds: 0.1, depth: 8, frameW: 1.3, panelVar: 0.25,
  });
}

const SET: Partial<Record<RoomSet, [Interior, number, number, number]>> = {
  shop: ['shop', 0.6, 8, 0.7], cafe: ['food', 0.8, 8, 0.72], restaurant: ['food', 0.85, 9, 0.7], kopitiam: ['food', 0.5, 9, 0.72],
  lobby: ['lobby', 0.65, 14, 0.8], office: ['shop', 0.3, 8, 0.65], 'office-open': ['shop', 0.3, 8, 0.65], plant: ['lobby', 0.3, 6, 0.3], dark: ['dark', 0.5, 6, 0.2],
};
/** Facade slot that stands in for a pinned room until the room library is loaded. */
export function roomSlot(k: Pen, id: RoomId, cool = false): number {
  let set = roomSetOf(id);
  if (!SET[set]) set = 'shop';
  const [interior, warm, depth, emit] = SET[set]!;
  const light = k.P.ground.light ?? 1;
  // The fallback's shop shading is far brighter by day than photographed fronts. `civic` keeps the same images with the dimmer shading.
  const dim = !roomsLive() && interior !== 'dark';
  return k.ctx.spec(k.p, {
    interior: dim ? 'civic' : interior, rooms: set, warm: cool ? 0.25 : warm, depth, emit: Math.round(emit * light * (dim ? 0.9 : 0.85) * 20) / 20, lit: 1, blinds: 0,
    glass: mixHex('#4a5052', k.pal.glass, 0.3), reflect: 0.8, split: [1, 1], frame: '#2e3032', frameW: 1.2, glowMode: 'none',
  });
}

/** Glazing onto one pinned room. Without the room library the fallback is tiled to keep the room's proportions. */
export function roomPanes(k: Pen, f: Frame, slot: number, pin: RoomId, s0: number, h0: number, s1: number, h1: number, d: number, seed: number, o: RoomPin = {}) {
  const r = roomInfo(pin), w = s1 - s0, h = h1 - h0;
  if (w < 0.1 || h < 0.1) return;
  if (roomsLive()) { k.g.pane(f, slot, s0, h0, s1, h1, d, { flip: (seed & 8) !== 0, room: fitRoom(pin, s0, h0, s1, h1), ...o, pin, seed: seed % 256 }); return; }
  const n = Math.max(1, Math.round(w / ((h * r.width) / r.height))), tw = w / n;
  for (let i = 0; i < n; i++) {
    const opts: PaneOpts & RoomPin = { ...o, pin, seed: (seed + i * 37) % 256, flip: ((seed >> 3) + i) % 2 === 1 };
    k.g.pane(f, slot, s0 + i * tw, h0, s0 + (i + 1) * tw, h1, d, opts);
  }
}
