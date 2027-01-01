// Tower features shared by every level of detail: glazed roof bands, recessed slots and rhythmic piers.
import { clamp, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { Edge, Params, Part } from '../../core/types';
import { heroOf } from './heroes';

export const knob = (p: Params, k: string, hi: number) => { const v = p.x[k]; return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, hi) : 0; };

export const SIGN_COLORS: Record<string, string> = { red: '#d8402e', white: '#f0eee8', gold: '#c9a55e', yellow: '#f2c230', blue: '#4a86d8', green: '#48a868', dark: '#3a3d40' };

/** Crown fascia colour: the accent when `accentCrown` is set. */
export const crownColor = (ctx: BuildCtx, part: Part) => {
  if (part.p.x.accentCrown === true) return part.p.accent;
  const c = heroOf(ctx.b.id)?.cap; return c && knob(part.p, 'crown', 12) >= 8 ? c : part.p.wall;
};

/** Glazed observation band, tinted by the accent colour. */
export function bandSpec(ctx: BuildCtx, p: Params, floor: number) {
  return ctx.spec(p, { pattern: 'mullion', mat: 'metal', floor: Math.round(floor * 100) / 100, bay: 3, win: [0.96, 0.9], split: [2, 1], group: 1, wall: shadeHex(p.accent, 0.7), frame: p.frame, glass: p.accent, trim: shadeHex(p.accent, 0.8),
    recess: 0.1, blinds: 0, lit: Math.max(0.6, p.lit), warm: 0.5, reflect: 0.8, interior: 'lobby', emit: 0.6, continuous: true, glowMode: 'none' });
}

/** Layout of the optional tower features over `nf` storeys. */
export function strands(p: Params, nf: number, collar = 0) {
  const deck = nf >= 10 ? Math.min(Math.round(knob(p, 'deckBand', 6)), Math.floor(nf / 4)) : 0;
  const every = Math.round(knob(p, 'slots', 30)), slots: number[] = [];
  if (every >= 3 && nf >= every + 4) for (let k = every; k < nf - deck - 2; k += every) slots.push(k);
  const seg = knob(p, 'segments', 40);
  return { deck, collar: deck ? collar : 0, slots, piers: seg >= 5 && nf >= 3 ? seg : 0 };
}

/** Canted bay windows read as continuous dark strips from a distance. */
export const hoodFar = (ctx: BuildCtx, p: Params, floor: number) => ctx.spec(p, { pattern: 'ribbon', floor: Math.round(floor * 100) / 100, bay: 3, win: [0.97, 0.66], sill: 0.2, split: [2, 1], group: 1, wall: p.trim, mat: 'plaster', blinds: 0.3, reflect: 0.6, frameW: 1.5, recess: 0.5 });

/** The part that carries the roof name: the highest substantial mass of this kit. */
export function signHost(parts: Part[], id?: string): Part {
  const own = parts.filter((q) => q.p.kit === 'concrete');
  const pick = id ? own.find((q) => q.id === id) : undefined; if (pick) return pick;
  const big = own.filter((q) => q.area > 150 && q.top - q.base > 5);
  return (big.length ? big : own.length ? own : parts).reduce((a, q) => (q.top > a.top + 1 || (Math.abs(q.top - a.top) <= 1 && q.area > a.area) ? q : a));
}
export function signEdge(part: Part, bearing?: number): Edge {
  const front = part.edges.find((e) => e.front) ?? part.edges[0];
  if (bearing === undefined) return front.len > 12 ? front : part.edges.reduce((a, e) => (e.len > a.len && e.ctx.abut < part.top - 8 ? e : a), front);
  const off = (e: Edge) => Math.abs(((e.bearing - bearing + 540) % 360) - 180);
  return part.edges.filter((e) => e.len > 10).sort((a, c) => off(a) - off(c))[0] ?? front;
}
