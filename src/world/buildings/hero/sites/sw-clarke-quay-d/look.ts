// Palette, surfaces and tenants of Clarke Quay Block D.
import { Rng, mixHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroRoom, HeroSurface, HeroWindow } from '../../api';

/** Heritage surfaces. */
export const CLAY_ROOF: HeroSurface = { mat: 'clay-roof', tint: '#96604c', wear: 0.4 };
export const CLAY_ROOF_DARK: HeroSurface = { mat: 'clay-roof', tint: '#8a5a48', wear: 0.5 };
export const RIDGE: HeroSurface = { mat: 'plaster-rough', tint: '#7e5446', wear: 0.45 };
export const GLAZED_TILE: HeroSurface = { mat: 'paint', tint: '#223c34', rough: 0.5, wear: 0.25, detail: 0.4 };
export const GLAZED_TILE_EDGE: HeroSurface = { mat: 'paint', tint: '#2a453c', rough: 0.5, wear: 0.25, detail: 0.4 };
export const TERRACOTTA: HeroSurface = { mat: 'terracotta-floor', tint: '#9c6a52', wear: 0.35 };

/** Pull a colour toward its own grey. */
export const mute = (c: Hex, k = 0.18): Hex => {
  const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, y = Math.round(0.3 * r + 0.59 * g + 0.11 * b);
  return mixHex(c, `#${((1 << 24) + (y << 16) + (y << 8) + y).toString(16).slice(1)}`, k);
};
export const plaster = (tint: Hex, wear = 0.3): HeroSurface => ({ mat: 'plaster-rough', tint, wear, detail: 0.6 });
export const paint = (tint: Hex, rough = 0.55): HeroSurface => ({ mat: 'paint', tint, rough, wear: 0.2 });
/** Painted joinery. */
export const wood = (tint: Hex, wear = 0.25): HeroSurface => ({ mat: 'timber-painted', tint, wear, detail: 0.45 });
export const trimOf = (c: Hex): HeroSurface => ({ mat: 'plaster', tint: mixHex(c, '#f4f0e6', 0.18), wear: 0.25 });
export const worn = (s: HeroSurface, wear = 0.6): HeroSurface => ({ ...s, wear });

export const CREAM: HeroSurface = plaster('#e2d8b8', 0.35);
export const CREAM_TRIM: HeroSurface = { mat: 'plaster', tint: '#e2d3a0', wear: 0.3 };
export const WHITE: HeroSurface = { mat: 'plaster', tint: '#ece9e2', wear: 0.2 };
export const FIN: HeroSurface = plaster('#d6d2c8', 0.45);
export const DARK_WOOD: HeroSurface = { mat: 'timber', tint: '#4a3426', wear: 0.3 };
export const SOFFIT: HeroSurface = { mat: 'timber', tint: '#5a4636', wear: 0.3 };
export const RAFTER_DECK: HeroSurface = { mat: 'timber', tint: '#8a6a50', wear: 0.3 };
export const STEEL: HeroSurface = { mat: 'steel-dark', tint: '#2c2d30' };
export const FLOOR: HeroSurface = { mat: 'granite', tint: '#8d8a84', wear: 0.4 };
export const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#c9d6d8', rough: 0.08 };
export const VENT: HeroSurface = { mat: 'perforated', tint: '#46665c', scale: 2.2 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#fff0d8', glow: 2.0, glowColor: '#ffcf90' };
export const DECK: HeroSurface = { mat: 'corrugated', tint: '#8a8a86', metal: 0.3, wear: 0.5 };

export const hash = (a: number, b = 0, c = 0) => new Rng((Math.imul(a + 17, 73856093) ^ Math.imul(b + 5, 19349663) ^ Math.imul(c + 3, 83492791)) >>> 0);

export interface Bay { wall: Hex; shutter: Hex; accent: Hex; lit: number; wash: Hex }
// West to east, read from the November 2023 and 2015 riverfront photographs.
const RAW_BAYS: Bay[] = [
  { wall: '#e3cf86', shutter: '#4f78c4', accent: '#f0dc98', lit: 0, wash: '#ffb46a' },
  { wall: '#dfa3ae', shutter: '#e6dcc0', accent: '#e8b8c0', lit: 0, wash: '#ff8fb0' },
  { wall: '#e6dcc0', shutter: '#4fb3a0', accent: '#efe6cc', lit: 0, wash: '#ffc27a' },
  { wall: '#dc9cb6', shutter: '#6f8fd0', accent: '#e6b0c6', lit: 0.7, wash: '#c58cff' },
  { wall: '#7fa6dc', shutter: '#e3a9b6', accent: '#94b4e2', lit: 0.8, wash: '#7fa8ff' },
  { wall: '#e6cf6e', shutter: '#a9cfc4', accent: '#eedb8c', lit: 0, wash: '#ffb860' },
  { wall: '#e3a9a6', shutter: '#5d82c8', accent: '#eabcb8', lit: 0, wash: '#ff9a80' },
  { wall: '#a9d6c4', shutter: '#ead27a', accent: '#bde0d0', lit: 0, wash: '#ffc080' },
  { wall: '#dc98b4', shutter: '#58b8a4', accent: '#e6aec4', lit: 0.6, wash: '#ff7fb8' },
  { wall: '#e8dfc4', shutter: '#e8b4bc', accent: '#f0e8d2', lit: 0, wash: '#ffc27a' },
  { wall: '#7cc8bc', shutter: '#e2a2b0', accent: '#96d4c8', lit: 0.5, wash: '#80e0c8' },
  { wall: '#e5d07c', shutter: '#e0a6b4', accent: '#ecdc96', lit: 0, wash: '#ffb46a' },
  { wall: '#5a8fd6', shutter: '#e0a0b2', accent: '#6c9cdc', lit: 0.65, wash: '#6f9cff' },
];
export const BAYS: Bay[] = RAW_BAYS.map((b) => ({ ...b, wall: mute(b.wall), shutter: mute(b.shutter, 0.15), accent: mute(b.accent), wash: mute(b.wash, 0.25) }));

export type Front = 'open' | 'glass' | 'fold' | 'timber';
export interface Tenant { name: string; board: Hex; ink: Hex; font: 'sans' | 'serif' | 'condensed'; front: Front; room: HeroRoom; inner: Hex; joinery: Hex; warm: Hex; awning?: Hex }
const T = (name: string, board: Hex, ink: Hex, font: Tenant['font'], front: Front, room: HeroRoom, inner: Hex, joinery: Hex, warm: Hex, awning?: Hex): Tenant => ({ name, board: mute(board, 0.15), ink, font, front, room, inner, joinery, warm, awning });

/** One tenant per riverfront bay, west to east. */
export const TENANTS: Tenant[] = [
  T('Chapters', '#1f2a24', '#e8c878', 'serif', 'timber', 'restaurant', '#7a4e34', '#24382c', '#ffb870'),
  T('Verve Pizza Bar', '#2a2522', '#f2e6d0', 'condensed', 'open', 'restaurant', '#a85a3c', '#2a2522', '#ffa860'),
  T('Wings Bar', '#b3261e', '#fff4e0', 'condensed', 'fold', 'cafe', '#c8a070', '#3a2a22', '#ffc080'),
  T('Ras the Essence of India', '#6e1f24', '#f0c870', 'serif', 'glass', 'restaurant', '#b8683c', '#5a2a1e', '#ffb068'),
  T('Haidilao', '#c8202a', '#ffffff', 'sans', 'glass', 'lobby', '#d8c8b0', '#2a2a2a', '#ffd8a8'),
  T('Renn Thai', '#3c2a4a', '#f0d080', 'serif', 'open', 'kopitiam', '#8a5a3a', '#4a3020', '#ffb070'),
  T('Grand Konak', '#1e3a5a', '#f0e0c0', 'serif', 'fold', 'restaurant', '#c09060', '#3a2a20', '#ffc088'),
  T('Drinks&Co.', '#18181c', '#ff6a8a', 'sans', 'open', 'cafe', '#4a3a44', '#18181c', '#ff9a90'),
  T('Shuffle Bistro Bar', '#24443a', '#f4ecd8', 'condensed', 'glass', 'cafe', '#b0a080', '#24443a', '#ffd0a0'),
  T('Il Clay Pizzeria', '#e8e0cc', '#8a2a1e', 'serif', 'open', 'restaurant', '#b86a48', '#3a4a30', '#ffb878'),
  T('Muchos', '#d8a020', '#3a1a10', 'condensed', 'fold', 'restaurant', '#c86a40', '#6a3020', '#ffb060'),
  T('Lil Dublin', '#14382a', '#f0d890', 'serif', 'timber', 'restaurant', '#6a4a30', '#14382a', '#ffa860'),
  T('Huone', '#b8743c', '#fff6e8', 'sans', 'timber', 'cafe', '#c07a44', '#6a3c20', '#ffc890'),
];
export const WEST_TENANTS: Tenant[] = [
  T('Hot Stones', '#26221f', '#f0b070', 'condensed', 'glass', 'restaurant', '#8a5a40', '#26221f', '#ffb070'),
  T('Rico Rico', '#7a1e1e', '#f6e6c8', 'serif', 'open', 'restaurant', '#c8a070', '#4a2a1a', '#ffb878'),
];
export const REAR_TENANTS: Tenant[] = [
  T("Harry's", '#1c1c1c', '#f2c230', 'sans', 'open', 'restaurant', '#7a5a3a', '#1c1c1c', '#ffc080'),
  T('Fu Lin', '#8a1c1c', '#f2d080', 'serif', 'glass', 'kopitiam', '#c8a880', '#5a1c14', '#ffc890'),
  T('iNCREDi Bowl', '#2a6a5a', '#ffffff', 'sans', 'glass', 'cafe', '#c8c0a8', '#2a4a40', '#ffe0b8'),
  T('Cocolato', '#4a2c20', '#f6e8d8', 'serif', 'glass', 'shop', '#d8c0a8', '#4a2c20', '#ffd0a0'),
];

const KELVIN = [2400, 2700, 2700, 3000, 3200, 3800];
export function win(r: Rng, lit: number, room: HeroRoom = 'restaurant', seed = r.int(1, 9999)): HeroWindow {
  return { room, lit: lit > 0 ? +(lit * r.range(0.6, 1.1)).toFixed(2) : 0, kelvin: r.pick(KELVIN), blind: r.chance(0.35) ? +r.range(0.15, 0.7).toFixed(2) : 0, seed, reflect: 0.5, depth: 5, tint: '#a8b4b8' };
}
export const inner = (mat: HeroSurface['mat'], tint: Hex, glow = 0.12, glowColor: Hex = '#ffc890'): HeroSurface => ({ mat, tint, indoor: 0.7, glow, glowColor, wear: 0.1 });
export const dark = (c: Hex, k = 0.8) => shadeHex(c, k);
