// The thirteen units as they stood in 2025–26, after the refurbishment of nos. 11–29.
import type { HeroRoom } from '../../api';
import { rise } from './facade';
import type { Cornice, Pilaster, Win } from './facade';
import { BEAM, opening, PINK, WALK } from './ground';
import type { Shop } from './ground';
import { glow, lamp, paint, S, shadeHex, TERRACOTTA } from './kit';
import type { Hex, Pen } from './kit';
import { cafeTable, cctv, chair, fasciaBoard, lantern, letters, plate } from './props';
import type { Blade } from './props';

/** Ornament around the windows of one storey. */
export interface Deco {
  /** Raised strips framing each bay. */
  grid?: Hex;
  /** Panel above each window. */
  over?: Hex; overKind?: 'fret';
  /** Patterned frieze behind the panels over the windows. */
  frieze?: boolean;
  /** Panel below each window. */
  under?: Hex; underEdge?: Hex; underKind?: 'cloud' | 'notch' | 'rect' | 'trio';
}
export interface Storey {
  h: number; n: number; ww: number; wh: number; sill: number; win: Win; lit?: number[]; margin?: number;
  /** Height of the French door in the middle bay, measured from the floor. */
  door?: number; doorWin?: Partial<Win>;
  deco?: Deco;
  /** Per-window overrides. */
  each?: (Partial<Win> | undefined)[];
  /** Wall colour when it differs from the unit's. */
  wall?: Hex;
}
export interface Unit {
  no: number; s0: number; s1: number; gf: number; wall: Hex; trim: Hex; storeys: Storey[];
  pil?: Pilaster; pilCol?: Hex; capCol?: Hex; band?: Cornice; bandCol?: Hex; eave: number; pitch: number;
  /** Moulding under the eave and the colour of the brackets that carry it. */
  head?: Cornice; bracket?: Hex;
  pipe?: Hex; pipeAt?: number; gutter?: Hex; room?: HeroRoom; kelvin?: number; rear: number; span?: number; flank?: Hex;
  /** Shared cantilevered verandah on the top floor. */
  verandah?: boolean;
  shop: Shop; blades: Blade[]; dress: (k: Pen, u: Unit) => void;
  fascia: (k: Pen, u: Unit) => void;
}

export const top = (u: Unit) => u.gf + u.storeys.reduce((a, s) => a + s.h, 0);
export const floorAt = (u: Unit, f: number) => u.gf + u.storeys.slice(0, f).reduce((a, s) => a + s.h, 0);
export const bayX = (W: number, s: Storey, i: number) => { const mg = s.margin ?? 0.62; return mg + (i * (W - 2 * mg)) / s.n; };

export interface Hole { o: number[]; win: Win; lit: number; door: boolean; ry: number }
export function holes(W: number, s: Storey, y: number): Hole[] {
  return Array.from({ length: s.n }, (_, i) => {
    const c = bayX(W, s, i + 0.5), door = s.door !== undefined && i === Math.floor(s.n / 2);
    const win = { ...s.win, ...(door ? s.doorWin : {}), ...s.each?.[i] };
    return { o: [c - s.ww / 2, y + (door ? s.door! : s.sill), c + s.ww / 2, y + s.sill + s.wh], win, lit: s.lit?.[i] ?? 0, door, ry: rise(win, s.ww) };
  });
}

const tile = (c: Hex) => S('paving', c, { scale: 0.9, wear: 0.3 });
const base: Shop = { front: 'glass', pier: 'square', pierCol: '#d4cfc4', way: 2.3, floor: tile('#8e8a84'), ceil: '#cfcac0', frame: '#3a3430', wall: '#d8ccb8', light: '#ffd2a0', power: 1 };
const shop = (o: Partial<Shop>): Shop => ({ ...base, ...o });
/** Shopfront of the 2025 refurbishment. */
const cba = (o: Partial<Shop>): Shop => shop({ way: 1.9, pier: 'scallop', pierCol: '#f0eadf', floor: S('terracotta-floor', '#a8603e', { wear: 0.25, scale: 0.8 }), ceil: '#e4ded2', stair: 'yellow', ...o });
const st = (o: Partial<Storey> & { win: Win }): Storey => ({ h: 3.9, n: 3, ww: 1.0, wh: 1.95, sill: 0.95, ...o });
const two = (a: Partial<Storey> & { win: Win }, l0: number[], l1: number[], b: Partial<Storey> = {}) => [st({ ...a, lit: l0 }), st({ ...a, lit: l1, ...b })];
const sh = (col: Hex, infill: Hex, o: Partial<Win> = {}): Win => ({ kind: 'shutter', leaf: 'panel', col, infill, frame: col, open: 0, sill: 0, recess: 0.18, bars: [2, 2], ...o });
const none = () => {};
const mid = (k: Pen, u: Unit) => { const [a, b] = opening(k.w, u.shop); return (a + b) / 2; };
const globes = (k: Pen, u: Unit) => { for (const x of [1.15, k.w - 1.15]) lantern(k, x, u.gf - 0.25, -0.6, 'globe', '#e4e8f0', 0.26, 0.6); };

const CREAM = '#e4ded2', CHAR = '#34343a', BROWN = '#46362e';
const GF = 3.9;
const btk = cba({ front: 'door', label: ['文東記', '文東記'], ceil: '#4a4440', frame: '#c09a70', surround: '#3e3028', bars: '#f0ece4', kick: 0.04, jamb: 0.75, wall: '#e0d6c4', light: '#e4ecff', strip: '#e8f0ff', power: 1.1, head: 2.6 });
const pale = '#e8dccf', pale2 = '#e4d8ca';
const whisk = cba({ pier: 'clad', front: 'door', stair: 'white', frame: '#b08a60', band: '#24388c', kick: 0.35, kickCol: '#24388c', wall: '#e4e2dc', light: '#ffe4c4', strip: '#f4f4ff', power: 1.05, halo: true, head: 2.7 });
const dark = { pil: 'key' as Pilaster, pilCol: '#48484e', capCol: '#e0ded8', bracket: '#48484e', gutter: '#44444a', pipe: PINK, pipeAt: 0.1, band: 'band' as Cornice, bandCol: BEAM, pitch: 0.52, gf: GF };
/** Nos. 23–29: cream walls with coloured louvres and fret pilasters. */
const cream = (no: number, s0: number, s1: number, wall: Hex, louv: Hex, pil: Hex, l0: number[], l1: number[], o: Partial<Unit> & Pick<Unit, 'shop'>, b: Partial<Storey> = {}): Unit => ({
  no, s0, s1, gf: GF, wall, trim: '#f0eade', pil: 'key', pilCol: pil, capCol: '#f0eade', band: 'step', bandCol: '#eee8dc', head: 'thin', eave: 1.0, pitch: 0.52, bracket: pil, gutter: '#6a625e', pipe: PINK, pipeAt: 0.1, rear: 8.4, room: 'hotel', kelvin: 2900,
  storeys: two({ h: 4.0, ww: 0.98, sill: 1.0, wh: 2.0, door: 0.3, win: sh(louv, shadeHex(louv, 0.96), { leaf: 'louvre' }), doorWin: { leaf: 'door' }, deco: { over: shadeHex(wall, 0.97), under: shadeHex(wall, 0.95), underEdge: '#faf4ea', underKind: 'cloud', frieze: true } }, l0, l1, b),
  blades: [], fascia: none, dress: none, ...o,
});

export const UNITS: Unit[] = [
  {
    no: 5, s0: 0, s1: 5.2, gf: GF, wall: '#8c4a48', trim: CREAM, pil: 'bond', pilCol: CHAR, capCol: CREAM, band: 'step', bandCol: '#cfc8bc', eave: 1.0, pitch: 0.52, bracket: CHAR, gutter: '#3e3c3c', pipe: '#c8c4bc', pipeAt: 0.62, rear: 8.0, room: 'restaurant', kelvin: 2700, flank: '#d8d2c6',
    storeys: two({ h: 4.0, ww: 0.98, sill: 1.0, wh: 2.0, door: 0.35, doorWin: { leaf: 'panel' }, win: sh('#d8d2c6', '#8a4c4a', { leaf: 'louvre', trim: '#d8d2c6', trimW: 0.06 }), deco: { grid: '#d4cec2', over: '#cfc6b8' } }, [0, 0.6, 0], [0, 0, 0],
      { wall: '#d8d2c6', win: sh('#8a4c4a', '#d4cec2', { leaf: 'louvre', trim: '#8a4c4a', trimW: 0.06 }), doorWin: { leaf: 'panel' }, deco: { grid: '#8a4c4a', over: '#cfc8ba' }, each: [undefined, undefined, { open: [0, 1.1] }] }),
    shop: shop({ front: 'arch', fit: 'opera', mapped: 'restaurant', door: '#6a3430', pier: 'classic', pierCol: '#e6d8bc', ceil: '#e0d4bc', floor: TERRACOTTA, frame: '#4a2a24', light: '#ffc488', power: 1.0, live: true }),
    blades: [{ s: 4.3, h: 4.6, w: 0.72, t: 3.6, gap: 0.75, bg: '#1e1c1c', fg: '#ece6da', text: '敦煌劇坊戲曲茶館', tile: 'b_opera', glow: 0.55 }],
    fascia: none,
    dress: (k) => { for (const x of [1.0, 4.6]) lantern(k, x, GF - 0.3, -0.8, 'round', '#b04a38', 0.18, 0.55); },
  },
  {
    no: 7, s0: 5.2, s1: 10.57, gf: GF, wall: '#6c6c76', trim: '#c8c8cc', pil: 'bond', pilCol: '#3a3a40', capCol: '#b8b8bc', band: 'step', bandCol: '#a8a8ae', head: 'band', eave: 0.9, pitch: 0.52, bracket: '#3a3a40', gutter: '#3e3c3c', pipe: '#c8c4bc', pipeAt: 0.62, rear: 8.4, room: 'office', kelvin: 3600, flank: '#b8b6b2',
    storeys: [
      st({ h: 4.0, ww: 1.0, sill: 1.15, wh: 1.75, door: 0.4, win: { kind: 'casement', frame: '#dcdcd8', bars: [2, 3], trim: '#c8c8cc', trimW: 0.05, sill: 0.05, recess: 0.16 }, doorWin: { bars: [2, 4], sill: 0 }, lit: [0.45, 0.45, 0], deco: { grid: '#c4c4c8', over: '#a8a8b0' } }),
      st({ h: 4.0, ww: 1.0, sill: 0.55, wh: 2.3, win: sh('#55555c', '#c4c4c4', { head: 'arch', trim: '#c8c8cc', trimW: 0.1 }), lit: [0, 0, 0.35], deco: { grid: '#c4c4c8' } }),
    ],
    shop: shop({ front: 'closed', pierCol: '#e6d8bc', ceil: '#e0d4bc', floor: tile('#9a968e'), frame: '#4a4440', light: '#ffc488', power: 1.1, spill: true, fit: 'hall' }),
    blades: [], fascia: none, dress: none,
  },
  {
    no: 9, s0: 10.57, s1: 16.21, gf: GF, wall: '#e4dccf', trim: '#ece4d6', band: 'thin', eave: 1.1, pitch: 0.55, gutter: '#5a5450', pipe: '#c8c4bc', pipeAt: 5.3, rear: 4.6, span: 10, room: 'office', kelvin: 3200,
    storeys: [st({ h: 4.3, n: 2, ww: 1.15, sill: 0.75, wh: 2.1, margin: 0.9, win: sh('#7a5a4c', '#e0d8ca', { head: 'arch', fan: true, trim: '#7a5a4c', trimW: 0.08, sill: 0 }), lit: [0, 0.45] })],
    shop: shop({ front: 'fold', fit: 'tea', way: 2.0, mapped: 'restaurant', pierCol: '#e6d8bc', ceil: '#e0d4bc', floor: S('terracotta-floor', '#86604e', { wear: 0.3 }), frame: '#4a3428', light: '#ffcc98', power: 1.0, spill: true }),
    blades: [], fascia: none, dress: none,
  },
  {
    no: 11, s0: 16.21, s1: 21.72, gf: GF, wall: pale, trim: BROWN, pil: 'brick', pilCol: '#3a3a3e', capCol: '#c8c4bc', eave: 1.9, pitch: 0.36, gutter: '#3e3a38', pipe: PINK, pipeAt: 0.1, rear: 8.6, span: 11.5, verandah: true, room: 'meeting', kelvin: 3000, flank: '#d8ccb8',
    storeys: [
      st({ h: 4.0, ww: 1.15, margin: 0.5, sill: 1.15, wh: 1.5, door: 0.35, doorWin: { leaf: 'panel' }, win: sh(BROWN, '#dcd0c2', { leaf: 'louvre', trim: BROWN, trimW: 0.06 }), lit: [0, 0, 0], deco: { over: '#b04a50', under: pale, underEdge: BROWN, underKind: 'trio', frieze: true } }),
      st({ h: 4.2, ww: 1.1, margin: 0.5, sill: 0.35, wh: 2.1, wall: '#e2d4c4', win: sh(BROWN, '#e2d8cc', { trim: BROWN, trimW: 0.06 }), lit: [0.4, 0, 0], deco: { over: BROWN, overKind: 'fret' } }),
    ],
    shop: { ...btk, front: 'open', fit: 'dining', mapped: 'restaurant', jamb: 0.3, head: 2.9, stair: undefined, plain: true, live: true, halo: true, ceil: '#cfcac2' },
    blades: [{ s: 0.1, h: 7.4, w: 0.86, t: 3.0, gap: 1.5, bg: '#8a9a84', fg: '#f0eadc', text: '新加坡平社', tile: 'b_ping', glow: 0.9, edge: '#2a2a2a' }],
    fascia: (k) => letters(k, GF, 'CHICKEN RICE', 4.0, '#ffd870', { halo: 'halo6', gc: '#fff0e0' }),
    dress: (k) => { for (let i = 0; i < 4; i++) lantern(k, 1.2 + i * 1.05, GF - 0.25, -0.58, 'round', '#c03a30', 0.17, 0.25); },
  },
  {
    no: 13, s0: 21.72, s1: 26.78, gf: GF, wall: pale2, trim: BROWN, pil: 'brick', pilCol: '#3a3a3e', capCol: '#c8c4bc', eave: 1.9, pitch: 0.36, gutter: '#3e3a38', pipe: PINK, pipeAt: 0.1, rear: 8.6, span: 11.5, verandah: true, room: 'meeting', kelvin: 3200, flank: '#d8ccb8',
    storeys: [
      st({ h: 4.0, ww: 0.98, sill: 0.35, wh: 2.3, margin: 0.6, win: sh(BROWN, '#d8ccbc', { head: 'arch', fan: true, trim: BROWN, trimW: 0.07 }), lit: [0, 0.5, 0] }),
      st({ h: 4.2, ww: 0.98, sill: 0.35, wh: 1.85, margin: 0.6, wall: '#e0d2c2', win: sh(BROWN, '#d8ccbc', { head: 'arch', fan: true, trim: BROWN, trimW: 0.07 }), lit: [0, 0, 0], deco: { over: BROWN, overKind: 'fret' } }),
    ],
    shop: { ...btk, fit: 'dining', spill: true },
    blades: [
      { s: 0.6, h: 4.6, w: 0.68, t: 2.7, gap: 0.6, bg: '#e6e2da', fg: '#8a2a24', text: '新聲詩社', tile: 'b_poet', glow: 0.5, edge: '#8a8884' },
      { s: 5.0, h: 8.3, w: 0.66, t: 2.8, gap: 1.5, bg: '#2a3a5a', fg: '#e8e4dc', text: '新加坡作家協會', tile: 'b_writer', glow: 0.9 },
    ],
    fascia: none,
    dress: (k, u) => {
      const [a, b, h, d] = opening(k.w, u.shop), c = mid(k, u), g = d - 0.15, W = k.sub(0, d, 1, d), da = k.w - 1.0, db = k.w - 0.25;
      plate(k, c - 1.2, h + 0.08, c + 1.2, h + 0.95, d + 0.06, 'btk', '#c8a050', 0.8, 0.08);
      plate(k, da, WALK + 2.6, db, WALK + 3.1, d, 'poets', '#8a2a24', 0.5, 0.06);
      for (let i = 0; i < 4; i++) lantern(k, 1.1 + i * 0.95, GF - 0.25, -0.58, 'round', '#e03028', 0.19, 0.3);
      k.use(lamp('#fff4e4', 1.2, { indoor: 1 })); for (const x of [1.35, 2.65]) for (const z of [-1.2, -1.9]) k.box(x, GF - 0.4, z, x + 1.1, GF - 0.35, z + 0.08, 47);
      k.light(c, h + 0.6, d + 0.9, '#ffb090', 0.35, 3, { spill: false });
      for (let i = 0; i < 3; i++) chair(k, a - 0.2 + i * 0.48, WALK, d + 0.4, Math.PI, '#5a4a40', 'soft', true);
      k.use(lamp('#ffd8a0', 1.0, { indoor: 0.8 })); k.box(a, WALK + 0.1, g - 0.02, c - 0.6, WALK + 0.13, g + 0.01, 17); k.box(c + 0.6, WALK + 0.1, g - 0.02, b, WALK + 0.13, g + 0.01, 17);
      plate(k, c + 0.65, WALK + 0.6, c + 0.95, WALK + 0.95, g, 'note2', '', 0.4, 0); plate(k, a + 0.1, WALK + 1.6, a + 0.6, WALK + 1.73, g, 'stickers', '', 0.3, 0);
      // notices on the glass, mailboxes and couplets on the stair door
      plate(k, a + 0.1, WALK + 1.15, a + 0.32, WALK + 1.44, g, 'note3', '', 0.4, 0);
      plate(k, a + 0.36, WALK + 1.15, a + 0.64, WALK + 1.52, g, 'note1', '', 0.4, 0);
      plate(k, a + 0.15, WALK + 0.55, a + 0.6, WALK + 1.1, g, 'note2', '', 0.4, 0);
      plate(k, c + 0.65, WALK + 1.0, c + 0.85, WALK + 1.26, g, 'note4', '', 0.4, 0);
      plate(k, c + 0.7, WALK + 0.3, c + 1.2, WALK + 0.43, g, 'stickers', '', 0.3, 0);
      plate(k, 0.3, WALK + 1.6, 0.58, WALK + 1.79, d, 'plaque', '#8a8a86', 0.3, 0.02);
      plate(k, 0.3, WALK + 1.2, 0.58, WALK + 1.54, d, 'mailbox', '#a8a8a4', 0.3, 0.1);
      plate(k, 0.3, WALK + 0.9, 0.54, WALK + 1.1, d, 'mailbox2', '#a02a24', 0.3, 0.1);
      plate(k, da + 0.08, WALK + 1.1, da + 0.28, WALK + 2.4, d - 0.12, 'cp1', '', 0.4, 0);
      plate(k, db - 0.28, WALK + 1.1, db - 0.08, WALK + 2.4, d - 0.12, 'cp2', '', 0.4, 0);
      plate(k, da + 0.28, WALK + 1.3, da + 0.5, WALK + 1.65, d - 0.12, 'note1', '', 0.3, 0);
      for (const x of [a + 0.05, b - 0.05]) { cctv(W, x, h + 0.85); k.use(paint('#c8c8c4', { indoor: 0.3 })); k.box(x - 0.015, h + 0.9, d, x + 0.015, GF - 0.25, d + 0.03, 13); }
      k.box(0.2, GF - 0.33, d, k.w - 0.2, GF - 0.3, d + 0.03, 33);
      // hand-sanitiser stand
      const sx = c + 0.85, sz = d + 0.4;
      k.use(paint('#e4e4e0', { indoor: 0.3, rough: 0.5 })); k.cyl(sx, sz, 0.14, WALK, WALK + 0.03, 12); k.cyl(sx, sz, 0.045, WALK, WALK + 1.05, 10, 0.04, false); k.lathe(sx, WALK + 1.02, sz, [[0.04, 0], [0.08, 0.05], [0.08, 0.24], [0.05, 0.29], [0, 0.3]], 12);
      k.use(paint('#3a5a90', { indoor: 0.3 })); k.rect(sx - 0.05, WALK + 0.75, sx + 0.05, WALK + 0.92, sz + 0.05);
    },
  },
  {
    ...dark, no: 15, s0: 26.78, s1: 31.93, wall: '#a8a6e4', trim: '#c8c2ec', eave: 0.95, rear: 8.0, kelvin: 2900,
    storeys: two({ h: 3.9, ww: 0.95, sill: 1.0, wh: 1.95, door: 0.3, win: sh('#cccaf2', '#a8a6e4', { leaf: 'louvre', trim: '#c8c2ec', trimW: 0.05 }), doorWin: { leaf: 'solid' }, deco: { grid: '#cccaf2', over: '#cccaf2', under: '#a8a6e4', underEdge: '#c8c2ec', underKind: 'notch', frieze: true } }, [0, 0, 0.45], [0, 0, 0]),
    shop: { ...whisk, front: 'open', fit: 'cafe', mapped: 'cafe', live: true, stair: undefined, power: 1.0, jamb: 0.3 },
    blades: [],
    fascia: (k) => letters(k, GF, 'WHISKDOM', 3.3, '#2e48b0', { h: 0.4, halo: 'halo1' }),
    dress: (k, u) => { globes(k, u); const [a, b, h, d] = opening(k.w, u.shop); plate(k, a, h + 0.06, b, h + 0.5, d + 0.04, 'wband', '', 0.6, 0); },
  },
  {
    ...dark, no: 17, s0: 31.93, s1: 36.99, wall: '#967e7c', trim: '#ece6da', eave: 1.0, rear: 8.8, room: 'restaurant', kelvin: 2800,
    storeys: two({ h: 3.95, ww: 0.95, sill: 1.0, wh: 1.95, door: 0.3, win: sh('#ece6da', '#8a7a7a', { leaf: 'louvre', trim: '#ece6da', trimW: 0.06 }), doorWin: { leaf: 'solid' }, deco: { grid: '#e8cc8c', over: '#e8cc8c', under: '#967e7c', underEdge: '#ece6da', underKind: 'notch', frieze: true } }, [0.5, 0, 0], [0, 0, 0],
      { wall: '#e6e0d4', win: sh('#7a6a68', '#e6e0d4', { trim: '#7a6a68', trimW: 0.06 }), deco: { grid: '#7a6a68', over: '#e4c88c', under: '#e4c88c', underEdge: '#7a6a68', underKind: 'notch', frieze: true } }),
    shop: { ...whisk, front: 'open', fit: 'cafe', spill: true, jamb: 0.3, stair: undefined },
    blades: [],
    fascia: (k) => letters(k, GF, '威敦', 1.5, '#2e48b0', { h: 0.44, halo: 'halo2', g: 0.35 }),
    dress: (k, u) => {
      globes(k, u);
      const [a, b, h, d] = opening(k.w, u.shop);
      plate(k, a, h + 0.06, b, h + 0.46, d + 0.04, 'wband', '', 0.6, 0);
    },
  },
  {
    ...dark, no: 19, s0: 36.99, s1: 42.05, wall: '#4c94ec', trim: '#eaecee', eave: 0.9, rear: 7.8, kelvin: 3100,
    storeys: two({ h: 3.85, ww: 0.95, sill: 1.0, wh: 1.9, door: 0.3, win: sh('#eef0f2', '#4c94ec', { leaf: 'louvre', trim: '#eaecee', trimW: 0.05 }), doorWin: { leaf: 'solid' }, deco: { grid: '#eef0f2', over: '#4488e0', under: '#4c94ec', underEdge: '#eaecee', underKind: 'notch', frieze: true } }, [0, 0.4, 0], [0.4, 0, 0]),
    shop: cba({ pier: 'clad', front: 'open', fit: 'durian', stair: undefined, passage: 1.0, frame: '#4a3a30', wall: '#e0dcd2', light: '#fff0dc', strip: '#f0f4ff', power: 1.1, spill: true, head: 2.7 }),
    blades: [],
    fascia: (k) => fasciaBoard(k, GF, 'f_durian', 4.2, '#5e6a5a', 0.55),
    dress: (k, u) => {
      const [a, b, h, d] = opening(k.w, u.shop);
      plate(k, mid(k, u) - 0.95, h + 0.1, mid(k, u) + 0.95, h + 0.75, d + 0.06, 'dusign', '#5a4020', 0.6, 0.06);
      for (const x of [1.2, b - 0.4]) lantern(k, x, GF - 0.25, -0.7, 'round', '#e02a24', 0.32, 0.3);
      cctv(k.sub(0, d, 1, d), a, h + 0.8);
    },
  },
  {
    ...dark, no: 21, s0: 42.05, s1: 46.97, wall: '#c0c060', trim: '#eeeee6', eave: 0.95, rear: 8.4, kelvin: 2900,
    storeys: two({ h: 3.9, ww: 0.95, sill: 1.0, wh: 1.95, door: 0.3, win: sh('#f4f4ec', '#c0c060', { leaf: 'louvre', trim: '#eeeee6', trimW: 0.05 }), doorWin: { leaf: 'door' }, deco: { grid: '#f4f4ec', over: '#f4f4ec', under: '#c0c060', underEdge: '#eeeee6', underKind: 'notch', frieze: true } }, [0, 0, 0], [0, 0.4, 0]),
    shop: cba({ front: 'open', fit: 'gelato', jamb: 0.3, stair: undefined, head: 2.95, plain: true, frame: '#d8d6d0', wall: '#d4d4d2', light: '#ffe8e0', power: 1.1, live: true, halo: true }),
    blades: [],
    fascia: (k) => letters(k, GF, 'Gelato Garden', 3.5, '#d048a4', { h: 0.36, halo: 'halo3', gc: '#fff0f8' }),
    dress: (k, u) => {
      const [a, , h, d] = opening(k.w, u.shop);
      plate(k, a + 0.1, h + 0.12, a + 1.0, h + 0.45, d, 'assoc', '#8a8a86', 0.3, 0.03);
    },
  },
  cream(23, 46.97, 52.12, '#f6f0e4', '#7a84d0', PINK, [0, 0.5, 0], [0, 0, 0.4], {
    rear: 8.2, kelvin: 2800,
    shop: cba({ pier: 'clad', front: 'open', fit: 'gift', jamb: 0.3, spill: true, stair: undefined, mapped: 'shop', frame: '#8a2a2a', band: '#a8242c', light: '#ffd8b0', strip: '#ffe0c0', power: 1.1, halo: true, head: 2.9 }),
    fascia: (k) => letters(k, GF, '衣韵南洋', 2.2, '#b8202c', { h: 0.4, halo: 'halo5', gc: '#fff0e0' }),
    blades: [{ s: 4.9, h: 4.6, w: 0.8, t: 2.4, gap: 0.5, bg: '#1c1830', fg: '#f0c060', text: 'SOUNDCLASH', tile: 'b_sound', glow: 0.65 }],
  }),
  cream(25, 52.12, 57.09, '#f6f0e2', '#b0a6e4', PINK, [0.45, 0, 0], [0, 0.4, 0], {
    rear: 8.8, kelvin: 3000,
    shop: cba({ pier: 'clad', front: 'open', fit: 'toys', mapped: 'shop', stair: undefined, jamb: 0.3, frame: '#b02c26', band: '#b02c26', surround: '#b02c26', bars: '#b02c26', kick: 0.4, label: ['三丽鸥', '新加坡'], light: '#fff0e8', power: 1.1, live: true, head: 2.75, halo: true }),
    fascia: (k) => letters(k, GF, 'Sanrio', 1.5, '#d8f0ff', { h: 0.4, halo: 'halo4', g: 0.5 }),
    dress: (k, u) => { const [, , h, d] = opening(k.w, u.shop); plate(k, mid(k, u) - 0.8, h + 0.1, mid(k, u) + 0.8, h + 0.72, d + 0.06, 'f_sanrio', '#8a2a26', 0.6, 0.06); },
  }, { each: [undefined, { leaf: 'half' }] }),
  cream(27, 57.09, 62.69, '#f6eee2', '#e0a0c0', PINK, [0, 0, 0.5], [0, 0.4, 0], {
    kelvin: 2700,
    shop: cba({ pier: 'clad', front: 'open', fit: 'bistro', jamb: 0.3, halo: true, stair: undefined, mapped: 'shop', frame: '#2a4a48', light: '#d8f0ff', strip: '#e0f4ff', power: 1.1, spill: true }),
    fascia: (k) => letters(k, GF, 'THE HAPPIEST CLAM', 4.2, '#e8f6ff', { halo: 'halo7' }),
    blades: [{ s: 5.35, h: 4.7, w: 0.8, t: 2.4, gap: 0.6, bg: '#1a3a5c', fg: '#f0e0b8', text: '海鮮', tile: 'b_clam', glow: 0.7 }],
  }),
  cream(29, 62.69, 67.84, '#f6f0e4', '#ecc0a4', PINK, [0.5, 0, 0], [0, 0.45, 0.4], {
    kelvin: 2900, flank: '#d8d0c4',
    shop: cba({ pier: 'clad', front: 'open', fit: 'kopi', jamb: 0.3, halo: true, mapped: 'kopitiam', frame: '#5e4434', band: '#5e4434', surround: '#5e4434', plain: true, kick: 0.7, kickCol: '#6e4c36', light: '#ffd09a', power: 1.15, spill: true, head: 2.6 }),
    fascia: (k) => letters(k, GF, 'KILLINEY KOPITIAM', 4.0, '#7a2c18', { halo: 'halo8', gc: '#fff0e0' }),
    dress: (k, u) => {
      const [a, , h, d] = opening(k.w, u.shop), c = mid(k, u), y = h + 0.3;
      k.use(paint('#a04a2c')); k.box(c - 1.15, y - 0.25, d + 0.06, c + 1.15, y + 0.6, d + 0.14, 60);
      k.use(glow('f_kopi', 0.55, '#fff4e4', { indoor: 0.3 })); k.rect(c - 1.1, y - 0.2, c + 1.1, y + 0.55, d + 0.14);
      for (const x of [3.9]) {
        cafeTable(k, x, WALK, -1.0);
        for (const o of [-0.5, 0.5]) for (const z of [-0.2, 0.2]) chair(k, x + o, WALK, -1.0 + z, 0, '#8a5a3a', 'stool', true);
      }
    },
  }),
];
