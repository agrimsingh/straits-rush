// Fixed layout of the hall's texture sheet, shared by the painter and the model.
import type { Rect } from '../../stretch/dress/geo';
import type { Stall } from '../../../interiors/venues/maxwell/layout';

export const SHEET = 2048, SHEET_H = 1280;
const PAD = 4;

/** Pixel boxes [x, y, w, h] from the top left. */
export type Box = [number, number, number, number];
export const BOXES: Record<string, Box> = {};
let cx = 0, cy = 0, row = 0;
function put(name: string, w: number, h: number) {
  if (cx + w + PAD * 2 > SHEET) { cx = 0; cy += row; row = 0; }
  BOXES[name] = [cx + PAD, cy + PAD, w, h];
  cx += w + PAD * 2; row = Math.max(row, h + PAD * 2);
}

export const KITCHENS = ['chicken', 'wok', 'noodle', 'curry', 'drinks', 'dessert'];
/** Counter line and hood edge in each kitchen picture, as in the venue. */
export const LINES: Record<string, [number, number]> = { chicken: [0.3, 0.85], wok: [0.28, 0.82], noodle: [0.27, 0.85], curry: [0.3, 0.88], drinks: [0.33, 1], dessert: [0.32, 1] };
export const ROOFS = 2, HEADS = 24, MENUS = 6, BOARDS = 4, FAR = 3;

for (let i = 0; i < ROOFS; i++) put(`roof${i}`, 1016, 200);
put('truss', 1016, 184); put('gable', 504, 184); put('wall', 504, 184);
for (const k of KITCHENS) put(k, 248, 200);
put('shelfA', 248, 200); put('shelfB', 248, 200);
for (let i = 0; i < FAR; i++) put(`far${i}`, 504, 120);
put('shut', 248, 120); put('rack', 248, 120);
for (let i = 0; i < HEADS; i++) put(`head${i}`, 248, 64);
put('main', 504, 88); put('glass', 248, 88); put('louvre', 248, 88); put('under', 248, 88); put('ad0', 248, 88); put('ad1', 248, 88); put('tray2', 248, 56);
for (let i = 0; i < MENUS; i++) put(`menu${i}`, 248, 56);
put('tray0', 248, 56); put('tray1', 248, 56);
for (let i = 0; i < BOARDS; i++) put(`board${i}`, 120, 120);
put('chillA', 56, 120); put('chillB', 56, 120); put('tray3', 248, 56); put('clutter', 248, 120); put('letters', 504, 88);

export const SHEET_USED = cy + row;

export function cell(name: string): Rect {
  const [x, y, w, h] = BOXES[name];
  return [(x + 1) / SHEET, 1 - (y + h - 1) / SHEET_H, (x + w - 1) / SHEET, 1 - (y + 1) / SHEET_H];
}
/** Part of a cell, in shares from its bottom left. */
export function sub(r: Rect, u0: number, v0: number, u1: number, v1: number): Rect {
  const w = r[2] - r[0], h = r[3] - r[1];
  return [r[0] + w * u0, r[1] + h * v0, r[0] + w * u1, r[1] + h * v1];
}

const KITCHEN: Record<string, string> = { chicken: 'chicken', rice: 'wok', noodle: 'noodle', soup: 'noodle', porridge: 'noodle', spice: 'curry', snack: 'wok', drink: 'drinks', dessert: 'dessert' };
const OWN_KITCHEN: Record<number, string> = { 4: 'curry', 31: 'dessert', 43: 'chicken', 71: 'chicken', 93: 'chicken', 41: 'wok', 87: 'wok', 99: 'curry', 48: 'dessert', 16: 'dessert', 62: 'noodle', 72: 'noodle', 46: 'wok' };
export const kitchenOf = (s: Stall) => OWN_KITCHEN[s.n] ?? KITCHEN[s.kind] ?? 'wok';

/** Sign heads by trade, each a run of the generic heads. */
const HEAD_RUN: Record<string, [number, number]> = { chicken: [0, 3], wok: [3, 6], noodle: [9, 5], curry: [14, 4], drinks: [18, 3], dessert: [21, 3] };
export function headOf(s: Stall) { const [a, n] = HEAD_RUN[kitchenOf(s)]; return a + ((s.n * 7) % n); }
