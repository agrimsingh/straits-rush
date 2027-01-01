// Palette, surfaces and tenants of Clarke Quay Block E.
import { Rng, mixHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroRoom, HeroSurface, HeroWindow } from '../../api';

export const mute = (c: Hex, k = 0.15): Hex => {
  const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, y = Math.round(0.3 * r + 0.59 * g + 0.11 * b);
  return mixHex(c, `#${((1 << 24) + (y << 16) + (y << 8) + y).toString(16).slice(1)}`, k);
};
export const dark = (c: Hex, k = 0.8) => shadeHex(c, k);
export const plaster = (tint: Hex, wear = 0.3): HeroSurface => ({ mat: 'plaster-rough', tint, wear: +(wear * 0.6).toFixed(2), detail: 0.35 });
export const paint = (tint: Hex, rough = 0.6): HeroSurface => ({ mat: 'paint', tint, rough, wear: 0.2 });
export const wood = (tint: Hex, wear = 0.25): HeroSurface => ({ mat: 'timber-painted', tint, wear, detail: 0.45 });
export const trimOf = (c: Hex): HeroSurface => ({ mat: 'plaster', tint: mixHex(c, '#f4f0e6', 0.15), wear: 0.25 });
export const worn = (s: HeroSurface, wear = 0.6): HeroSurface => ({ ...s, wear });
/** Artwork from the site atlas. */
export const art = (region: string, glow = 0, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: region, rough: 0.6, wear: 0.05, ...(glow ? { glow, glowColor: '#ffffff' } : {}), ...o });
export const inner = (mat: HeroMat, tint: Hex, glow = 0.1, glowColor: Hex = '#ffc890'): HeroSurface => ({ mat, tint, indoor: 0.45, glow, glowColor, wear: 0.1 });
export const bulb = (c: Hex, glow = 2.2): HeroSurface => ({ mat: 'emissive', tint: '#f4e8d4', glow, glowColor: c, indoor: 0.7 });

const ROOFS = ['#6e4a40', '#7a5448', '#7e584c', '#8a6a60', '#8c6e64'];
export const clay = (i: number): HeroSurface => ({ mat: 'clay-roof', tint: ROOFS[i % ROOFS.length], wear: 0.4 + (i % 3) * 0.08 });
/** Weathered slope from the atlas; the western bays are the darkest. */
export const slopeArt = (i: number): HeroSurface => ({ mat: 'clay-roof', atlas: { region: `roof${i < 2 ? 0 : i < 4 || i === 8 ? 1 : 2}`, mix: 0.8, scan: 0.6 }, tint: ['#ffffff', '#f4ece8', '#faf4f0', '#f0e8e4'][i % 4] });
export const RIDGE_T: HeroSurface = { mat: 'plaster-rough', tint: '#6e4c42', wear: 0.45 };
export const GABLE: HeroSurface = plaster('#c4bc8c', 0.4);
export const FIN: HeroSurface = plaster('#cfcbc2', 0.45);
export const WHITE: HeroSurface = { mat: 'plaster', tint: '#e4e0d8', wear: 0.25 };
export const DARK_WOOD: HeroSurface = { mat: 'timber', tint: '#4a3426', wear: 0.3 };
export const DECK: HeroSurface = { mat: 'timber', tint: '#7a6048', wear: 0.3 };
export const STEEL: HeroSurface = { mat: 'steel-dark', tint: '#2c2d30' };
export const ALU: HeroSurface = { mat: 'aluminium', tint: '#b4b6b6', rough: 0.5 };
export const FLOOR: HeroSurface = { mat: 'granite', tint: '#6e6c68', wear: 0.4 };
export const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#c4d0d2', rough: 0.06 };

export const hash = (a: number, b = 0, c = 0) => new Rng((Math.imul(a + 17, 73856093) ^ Math.imul(b + 5, 19349663) ^ Math.imul(c + 3, 83492791)) >>> 0);

export interface Bay { wall: Hex; shutter: Hex; fin: Hex; arch: boolean; louvre: boolean; lit: number; t: number; sign: boolean }
const bay = (wall: Hex, shutter: Hex, fin: Hex, arch: boolean, louvre: boolean, lit: number, t: number, sign = false): Bay => ({ wall: mute(wall), shutter: mute(shutter, 0.1), fin, arch, louvre, lit, t, sign });
/** West to east, from the November 2023 riverfront photographs. */
export const BAYS: Bay[] = [
  bay('#84bcae', '#e8e6e0', '#b8c4c8', false, true, 0, 0, true),
  bay('#dcc064', '#c89a98', '#c4c8cc', false, true, 0.4, 0),
  bay('#7098c8', '#c8a0a4', '#7c9ccc', true, false, 0, 1),
  bay('#cc9cb0', '#e6e2d8', '#c8c4c0', false, true, 0, 1, true),
  bay('#b4c8a0', '#dcc070', '#b8b4ac', false, true, 0, 1),
  bay('#dcc070', '#6a8cc4', '#d8d0c0', true, false, 0.4, 2, true),
  bay('#d49aae', '#e6dcc8', '#d8c4c8', true, false, 0, 2),
  bay('#e2dccb', '#a8cfc0', '#d8d0c0', true, false, 0, 2),
  bay('#5f86c8', '#dcc070', '#c4c8cc', false, true, 0, 3, true),
];
export const WING_Y = mute('#e0cc84'), WING_Y_SH = mute('#a8c8d8'), DECO: Hex = '#6a6662', DECO_SH = mute('#d8a0b0', 0.1), WING_W: Hex = '#dcdad4', WING_W_SH: Hex = '#7a5236';

export interface Tenant { key: string; menu: string; board: Hex; joinery: Hex; wall: Hex; wallMat: HeroMat; floor: Hex; floorMat: HeroMat; seat: Hex; warm: Hex; accent: Hex; bar: string; art: string; room: HeroRoom; front: 'open' | 'glass' | 'half' }
export const TENANTS: Tenant[] = [
  { key: 'chup', menu: 'm0', board: '#76aa9c', joinery: '#26262c', wall: '#4a5478', wallMat: 'plaster', floor: '#6a6460', floorMat: 'concrete', seat: '#3a3a40', warm: '#ffc890', accent: '#c070ff', bar: 'bar2', art: 'mchup', room: 'cafe', front: 'open' },
  { key: 'ls', menu: 'm1', board: '#3a2218', joinery: '#4a2c1c', wall: '#c8b090', wallMat: 'plaster-rough', floor: '#9a6a52', floorMat: 'terracotta-floor', seat: '#5a3824', warm: '#ffb870', accent: '#ff7040', bar: 'bar1', art: 'art0', room: 'restaurant', front: 'open' },
  { key: 'cl', menu: 'm2', board: '#16141e', joinery: '#2a2220', wall: '#a87a58', wallMat: 'brick', floor: '#6a4a34', floorMat: 'timber', seat: '#7a2a24', warm: '#ffb080', accent: '#d060d0', bar: 'bar1', art: 'art2', room: 'restaurant', front: 'open' },
  { key: 'gb', menu: 'm3', board: '#141414', joinery: '#1e1e1e', wall: '#6a5a60', wallMat: 'plaster', floor: '#4a403c', floorMat: 'granite-polished', seat: '#8a6a2a', warm: '#ffb070', accent: '#ff5040', bar: 'bar3', art: 'art1', room: 'restaurant', front: 'glass' },
  { key: 'oc', menu: 'm4', board: '#2c1e1a', joinery: '#2a2420', wall: '#c0a888', wallMat: 'plaster-rough', floor: '#8a5a44', floorMat: 'terracotta-floor', seat: '#6a4a30', warm: '#ffc080', accent: '#ff9060', bar: 'bar1', art: 'art2', room: 'restaurant', front: 'half' },
];

export function win(r: Rng, lit: number, room: HeroRoom = 'restaurant', seed = r.int(1, 9999)): HeroWindow {
  return { room, lit: lit > 0 ? +(lit * r.range(0.7, 1.1)).toFixed(2) : 0, kelvin: r.pick([2500, 2700, 3000, 3400]), blind: r.chance(0.3) ? +r.range(0.15, 0.6).toFixed(2) : 0, seed, reflect: 0.55, depth: 5, tint: '#a4b0b4' };
}
