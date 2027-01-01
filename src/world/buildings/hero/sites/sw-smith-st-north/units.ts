// The twelve units, authored one by one from the 2026 photographs (older photos fill gaps).
import type { HeroRoom } from '../../api';
import { corbel, cornice, octPanel, uplight } from './facade';
import type { Cornice, Pilaster, Win } from './facade';
import { WALK } from './ground';
import type { Shop } from './ground';
import { ALL, carved, joinery, lamp, lit, M, paint, plaster, S, TERRACOTTA } from './kit';
import type { Hex, Pen } from './kit';
import { aframe, bench, cart, fascia, hanger, lantern, lectern, plant, poster, rack, roller, standee, table, wallFan, wrap } from './props';
import type { Blade } from './props';

export interface Storey { h: number; n: number; ww: number; wh: number; sill: number; win: Win; lit?: number[]; margin?: number; balcony?: { depth: number; rail: Hex; bal: Hex; fret?: Hex; kind?: 'turned' | 'bars' | 'solid' } }
export type Crown = 'eave';
export interface Unit {
  no: number; s0: number; s1: number; gf: number; wall: Hex; trim: Hex; storeys: Storey[];
  pil?: Pilaster; pilCol?: Hex; capCol?: Hex; band?: Cornice; bandCol?: Hex; crown: Crown; eave: number; pitch: number;
  pipe?: Hex; pipeAt?: number; gutter?: Hex; room?: HeroRoom; kelvin?: number; rear: number; span?: number;
  /** Strength of the baked light on the first-floor wall. */
  wash?: number;
  shop: Shop; blades: Blade[]; dress: (k: Pen, u: Unit) => void; upper?: (k: Pen, u: Unit) => void;
  fascia: (k: Pen, u: Unit) => void;
}

const tile = (c: Hex) => S('paving', c, { scale: 0.9, wear: 0.25 });
const quarry = (c: Hex) => S('terracotta-floor', c, { wear: 0.25 });
const base: Shop = { front: 'open', fit: 'dining', pier: 'square', pierCol: '#d6d2c8', way: 2.3, floor: tile('#8e8a84'), ceil: '#cfcac0', frame: '#3a3430', wall: '#d8ccb8', wall2: '#6a4a34', inFloor: '#8a7a68', inCeil: '#d8d0c4', top: '#8a5e3c', seat: '#4a3428', light: '#ffd2a0', power: 1 };
const shop = (o: Partial<Shop>): Shop => ({ ...base, ...o });
const st = (o: Partial<Storey> & { win: Win }): Storey => ({ h: 3.7, n: 3, ww: 1.05, wh: 2.3, sill: 0.55, ...o });
const two = (a: Partial<Storey> & { win: Win }, l0: number[], l1: number[], b: Partial<Storey> = {}) => [st({ ...a, lit: l0 }), st({ ...a, lit: l1, ...b })];
/** Script lettering painted straight onto the beam. */
const painted = (k: Pen, u: Unit, tile: string, w: number, h0: number, h1: number) => { k.use(carved(tile, u.shop.pierCol, { glow: 0.06, glowColor: '#ffdcb8' })); k.rect((k.w - w) / 2, u.gf + h0, (k.w + w) / 2, u.gf + h1, 0.012); };
const SILVER = paint('#c8cacc', { rough: 0.4 });

const RED = '#8a3a36';
const redWin: Win = { kind: 'grid', frame: '#e2ded6', bars: [3, 4], recess: 0.25, sill: 0.06, glaze: ['g_red0', 'g_red1', 'g_red2'] };
const redShop = shop({ front: 'open', fit: 'hotpot', look: 'hunan', pier: 'square', pierCol: RED, way: 2.0, floor: quarry('#5e4a44'), ceil: '#4a2a26', frame: '#3a2220', light: '#ffb070', power: 1.0 });
/** Uplight positions along the red front, shared with the baked wall tile. */
export const redSpots = (W: number) => [0, 1, 2, 3].map((i) => 0.8 + (i * (W - 1.6)) / 3);
function redFascia(k: Pen, u: Unit) {
  const W = k.w;
  fascia(k, 0.25, W - 0.25, u.gf - 0.7, u.gf + 0.22, u.no === 8 ? 'f_xiang8' : 'f_xiang', { glow: 0.9, bg: '#4a1c1a' });
  if (k.lod) return;
  k.use(lamp('#ffb060', 1.0)); k.rect(0.25, u.gf + 0.22, W - 0.25, u.gf + 0.25, 0.15); k.rect(0.25, u.gf - 0.73, W - 0.25, u.gf - 0.7, 0.15);
  for (const x of redSpots(W)) uplight(k, x, u.gf + 0.32, '#ffa060', 0.2);
  for (const x of [1.2, 2.0, W - 2.0, W - 1.2]) lantern(k, x, u.gf - 0.3, -0.7, 'drum', '#e8301e', 0.24, 0.5);
}
const redUpper = (k: Pen, u: Unit) => { const t = top(u); corbel(k, 0.2, t - 0.5, '#d8d0c8'); corbel(k, k.w - 0.2, t - 0.5, '#d8d0c8'); };

export const top = (u: Unit) => u.gf + u.storeys.reduce((a, s) => a + s.h, 0);

const RED_LEAF = '#9a3434';
const endWin: Win = { kind: 'shutter', leaf: 'louvre', col: RED_LEAF, open: 1.35, frame: '#d8d8d4', trim: '#e0e0dc', head: 'chamfer', trimW: 0.13, apron: RED_LEAF, bars: [2, 2], deep: 'u_up' };
const inner: Win = { kind: 'shutter', leaf: 'louvre', col: '#5a4030', open: 1.6, frame: '#5a4030', sill: 0, deep: 'u_up' };
const veranda = (rail: Hex, bal: Hex, fret: Hex, l0: number[], l1: number[]) => two({ h: 4.0, n: 2, ww: 1.4, wh: 2.5, sill: 0.3, margin: 0.9, win: inner, balcony: { depth: 1.6, rail, bal, fret } }, l0, l1);

export const UNITS: Unit[] = [
  {
    no: 30, s0: 0, s1: 5.56, gf: 4.1, wall: '#b9bcbc', trim: '#e0e0dc', pil: 'panelled', pilCol: '#c4c6c6', capCol: '#e0e0dc', band: 'step', crown: 'eave', eave: 1.0, pitch: 0.55, pipe: '#c8c8c4', pipeAt: 0.55, rear: 8.2, span: 11,
    storeys: two({ h: 3.9, win: endWin, sill: 0.85, wh: 2.2 }, [0, 0.6, 0], [0, 0, 0]),
    shop: shop({ front: 'open', fit: 'dining', look: 'bbq', pierCol: '#5e6264', floor: tile('#9a9894'), ceil: '#8a8c8c', frame: '#2e3032', light: '#ffc890', power: 1.1, live: true }),
    blades: [{ s: 0.35, h: 8.3, w: 0.8, t: 2.3, tile: 'b_kao', shape: 'round', edge: '#e8e4dc' }, { s: 5.2, h: 4.9, w: 0.75, t: 2.5, tile: 'b_yu', bg: '#3e1a18' }],
    fascia: (k, u) => fascia(k, 0.2, k.w - 0.2, u.gf - 0.55, u.gf + 0.25, 'f_yu', { bg: '#c8b48a', edge: '#6a4a2a' }),
    dress: (k) => {
      poster(k.sub(0.3, -0.7, 0.3, -1.6), 0, 0.9, 0.9, 3.1, 0.06, 'p_hot');
      standee(k, 3.9, WALK, -0.8, 'm_hot', -1.0, 0.95, 1.6, 0.1);
      for (let i = 0; i < 6; i++) lantern(k, 0.9 + i * 0.75, 3.8, -0.6, 'round', '#e02a20', 0.17, 0.35);
    },
  },
  {
    no: 28, s0: 5.56, s1: 11.06, gf: 4.1, wall: '#c9c8c4', trim: '#e4e2dc', pil: 'twin', pilCol: '#d4d4d0', band: 'step', crown: 'eave', eave: 0.9, pitch: 0.5, rear: 7.6, span: 11, room: 'home',
    storeys: two({ h: 3.9, win: { ...endWin, leaf: 'panel', open: [1.2, 1.5], apron: '#c0c0bc' }, sill: 0.85, wh: 2.2 }, [0.5, 0.5, 0], [0, 0, 0.4], { win: { ...endWin, head: 'hood', apron: undefined, open: 1.4 } }),
    shop: shop({ front: 'half', fit: 'dining', look: 'dining', pier: 'classic', pierCol: '#6e7072', floor: quarry('#7a6a62'), ceil: '#9a9a98', frame: '#2a2a2a', light: '#ffc088', power: 1.0 }),
    blades: [{ s: 5.2, h: 5.0, w: 0.85, t: 2.6, tile: 'b_gu', shape: 'arch', edge: '#d8c8a0', bg: '#4a1a1e' }],
    fascia: (k, u) => fascia(k, 0.15, k.w - 0.15, u.gf - 0.55, u.gf + 0.32, 'f_gu', { bg: '#343436' }),
    dress: (k) => {
      wrap(k, k.w - 0.7, 1.0, 2.95, 0.8, 'p_bbq');
      bench(k, 0.9, 2.5, WALK, -2.0);
      aframe(k, 3.0, WALK, -1.0, 'm_gu');
      for (let i = 0; i < 2; i++) lantern(k, 1.8 + i * 2.0, 3.8, -1.2, 'drum', '#f0a040', 0.2, 0.4);
    },
  },
  {
    no: 26, s0: 11.06, s1: 16.57, gf: 4.0, wall: '#d6a4a6', trim: '#e2bcbc', pil: 'banded', pilCol: '#d6a4a6', capCol: '#e0b4b4', band: 'lines', crown: 'eave', eave: 0.8, pitch: 0.58, pipe: '#c89898', pipeAt: 0.5, gutter: '#b88a8a', rear: 8.6, room: 'home', kelvin: 3200,
    storeys: two({ h: 3.75, win: { kind: 'shutter', leaf: 'panel', col: '#c88e94', open: 0, frame: '#c88e94', trim: '#e4c0c0', head: 'key', trimW: 0.1 }, sill: 0.6, wh: 2.4 }, [0, 0, 0], [0, 0.5, 0], { win: { kind: 'shutter', leaf: 'panel', col: '#c88e94', open: [0, 0], frame: '#c88e94', trim: '#e4c0c0', head: 'seg', trimW: 0.1 }, wh: 2.2 }),
    shop: shop({ front: 'open', fit: 'gift', look: 'gift', pier: 'curve', pierCol: '#d2a0a2', floor: tile('#a8a098'), ceil: '#d8c0c0', frame: '#6a4a4a', light: '#fff0dc', power: 1.0, stair: true }),
    blades: [{ s: 5.25, h: 4.8, w: 0.9, t: 2.5, tile: 'b_gift', bg: '#2a1e20' }],
    fascia: (k, u) => {
      if (k.lod) return;
      k.use(plaster(u.trim)); k.border(0.7, u.gf - 0.45, k.w - 0.7, u.gf - 0.08, 0.06, 0, 0.05);
      for (let i = 0; i < 3; i++) k.box(0.02, u.gf + 0.05 + i * 0.14, 0, k.w - 0.02, u.gf + 0.12 + i * 0.14, 0.07, 61);
    },
    dress: (k) => {
      cart(k, 1.9, WALK, -0.4);
      rack(k, 3.6, WALK, -1.4, 'r_gift', [0.6, 0.05, 0.85, 0.6], 1.0, 1.3, -0.9);
      rack(k, 4.6, WALK, -1.8, 'r_gift', [0.35, 0.4, 0.55, 0.95], 0.8, 1.6, -1.3);
    },
  },
  {
    no: 24, s0: 16.57, s1: 22.08, gf: 4.2, wall: '#8e9aa8', trim: '#c8ccd0', pil: 'fluted', pilCol: '#a4aeb8', capCol: '#d0d2d4', band: 'heavy', crown: 'eave', eave: 0.9, pitch: 0.52, pipe: '#7a8088', pipeAt: 5.0, rear: 8.0, room: 'cafe', kelvin: 2700,
    storeys: two({ h: 3.8, win: { kind: 'shutter', leaf: 'panel', col: '#d4d6d6', open: [1.5, 1.1], frame: '#6a7480', trim: '#c8ccd0', head: 'flat', bars: [2, 3], deep: 'u_tea' }, sill: 0.7 }, [0.6, 0.7, 0], [0, 0.4, 0], { win: { kind: 'shutter', leaf: 'louvre', col: '#c4c8cc', open: 1.4, frame: '#6a7480', trim: '#c8ccd0', head: 'hood', transom: 0.45 }, wh: 2.5, sill: 0.5 }),
    shop: shop({ front: 'open', fit: 'gift', look: 'shelf', pier: 'curve', pierCol: '#7c8896', floor: quarry('#7a5c50'), ceil: '#5a504a', frame: '#4a3428', light: '#ffcc98', power: 1.05 }),
    blades: [{ s: 5.2, h: 7.6, w: 1.0, t: 1.9, tile: 'b_tang', shape: 'round', bg: '#dcd8d0', edge: '#2a2420', glow: 0.8 }],
    fascia: (k, u) => fascia(k, 0.1, k.w - 0.1, u.gf - 0.65, u.gf + 0.32, 'f_tang', { bg: '#4a3226', edge: '#3a281e' }),
    dress: (k) => {
      lectern(k, 1.9, WALK, -1.5, '#5a3e2e');
      standee(k, 4.5, WALK, -1.1, 'p_tea', -0.8, 0.8, 2.0, 0.3);
      aframe(k, 2.8, WALK, -0.8, 'm_tea', -1.0, 0.65, 1.15, SILVER);
      rack(k, 3.3, WALK, -1.6, 'r_shelf', [0.05, 0.1, 0.3, 0.8], 0.9, 1.6, -1.2);
    },
  },
  {
    no: 22, s0: 22.08, s1: 27.59, gf: 4.1, wall: '#d8cfc0', trim: '#e6e2da', pil: 'panelled', pilCol: '#dcd4c6', capCol: '#e6e2da', band: 'dentil', crown: 'eave', eave: 0.9, pitch: 0.5, pipe: '#d8d4cc', pipeAt: 0.55, rear: 9.0, room: 'restaurant', kelvin: 2600,
    storeys: two({ h: 3.85, win: { kind: 'shutter', leaf: 'panel', col: '#e2e0dc', open: 1.3, frame: '#b8b4ac', trim: '#e8e4dc', head: 'seg', apron: '#d8cfc0', deep: 'u_up' }, sill: 0.85, wh: 2.1 }, [0.6, 0, 0.5], [0, 0, 0], { win: { kind: 'shutter', leaf: 'louvre', col: '#dcdad6', open: [1.0, 1.6], frame: '#b8b4ac', trim: '#e8e4dc', head: 'flat', vent: true }, sill: 0.6, wh: 2.2 }),
    shop: shop({ front: 'half', fit: 'hotpot', look: 'hotpot', pier: 'classic', pierCol: '#dcd4c6', floor: TERRACOTTA, frame: '#2a2624', light: '#ffb878', power: 1.15, live: true }),
    blades: [
      { s: 0.4, h: 6.9, w: 1.0, t: 3.8, gap: 0.7, tile: 'b_tea', bg: '#c0282a', glow: 0.8 },
      { s: 5.15, h: 7.4, w: 1.1, t: 2.3, gap: 0.6, tile: 'b_xlk', bg: '#a81c22', edge: '#e8e8e8', glow: 0.8 },
      { s: 0.4, h: 4.95, w: 1.2, t: 1.5, gap: 0.6, tile: 'b_eye', shape: 'eye', bg: '#24388a' },
    ],
    fascia: (k, u) => painted(k, u, 'f_noodle', 4.4, -0.55, 0),
    dress: (k) => {
      standee(k, 3.6, WALK, -0.6, 'm_xlk', -1.0, 1.0, 1.7, 0.15);
      wrap(k, 0.0, 0.7, 3.1, 0.8, 'p_noodle');
      bench(k, 1.7, 2.9, WALK, -1.95, '#4a3024');
    },
  },
  {
    no: 20, s0: 27.59, s1: 33.14, gf: 4.3, wall: '#dcd8d0', trim: '#e8e4dc', pil: 'corinth', pilCol: '#e0dcd4', capCol: '#e8e4dc', band: 'heavy', crown: 'eave', eave: 0.85, pitch: 0.55, pipe: '#d8d8d4', pipeAt: 0.6, rear: 8.4, room: 'restaurant', kelvin: 2800,
    storeys: two({ h: 4.0, win: { kind: 'shutter', leaf: 'glazed', col: '#5a2228', open: 1.3, frame: '#5a2228', trim: '#e8e4dc', head: 'arch', trimW: 0.11, recess: 0.3, bars: [2, 3], ornate: true, deep: 'u_up' }, sill: 0.6, wh: 2.05, ww: 0.95 }, [0, 0.5, 0], [0, 0, 0]),
    upper: (k, u) => cornice(k, 0, k.w, u.gf + 0.52, 'heavy', u.trim),
    shop: shop({ front: 'arch', fit: 'dining', look: 'chengdu', pier: 'classic', pierCol: '#dcd8d0', floor: TERRACOTTA, ceil: '#6a6460', frame: '#7a2a30', light: '#ffc890', power: 1.0 }),
    blades: [{ s: 5.3, h: 8.6, w: 0.55, t: 2.6, tile: 'b_chengdu', bg: '#a8202a', glow: 0.8 }],
    fascia: (k, u) => painted(k, u, 'f_chengdu', 3.6, -0.56, -0.11),
    dress: (k, u) => {
      roller(k, 0.6, k.w - 0.6, u.gf - 0.58);
      wrap(k, -0.05, 0.95, 3.25, 1.0, 'p_chengdu', 0.6);
      for (let i = 0; i < 4; i++) lantern(k, 1.5 + i * 0.85, 4.0, -1.0, 'diamond', '#e8c860', 0.27, 0.45);
      lectern(k, 1.6, WALK, -0.6); bench(k, 3.6, 4.8, WALK, -1.8, '#5a3a28');
    },
  },
  {
    no: 18, s0: 33.14, s1: 38.65, gf: 4.2, wall: '#d8a44a', trim: '#e8e2d4', pil: 'corinth', pilCol: '#d8a44a', capCol: '#dcae58', band: 'thin', crown: 'eave', eave: 0.95, pitch: 0.55, pipe: '#d8d4cc', pipeAt: 0.5, rear: 8.8, room: 'restaurant', kelvin: 3000,
    storeys: two({ h: 3.9, win: { kind: 'shutter', leaf: 'louvre', col: '#6e5458', open: [0, 0], frame: '#6e5458', trim: '#e8e2d4', head: 'flat', trimW: 0.1, sill: 0, deep: 'u_up' }, sill: 1.15, wh: 2.3 }, [0, 0, 0], [0, 0, 0], { win: { kind: 'shutter', leaf: 'louvre', col: '#6e5458', open: 0, frame: '#6e5458', trim: '#e8e2d4', trimW: 0.1, sill: 0 }, sill: 0.95, wh: 2.2 }),
    upper: (k, u) => {
      let y = u.gf;
      for (const s of u.storeys) { for (let i = 0; i < 3; i++) { const c = 0.7 + ((i + 0.5) * (k.w - 1.4)) / 3; octPanel(k, c - 0.6, y + (y > u.gf ? 0.2 : 0.5), c + 0.6, y + s.sill - 0.06, u.wall); } y += s.h; }
    },
    shop: shop({ front: 'bays', fit: 'dining', look: 'coco', pier: 'classic', pierCol: '#e0dcd2', floor: quarry('#66705e'), frame: '#3a3a36', light: '#ffe0b0', power: 1.0 }),
    blades: [{ s: 0.3, h: 6.4, w: 0.95, t: 2.9, tile: 'b_durian', bg: '#1f7a3c', edge: '#e0c060', glow: 0.8 }, { s: 5.25, h: 5.6, w: 1.0, t: 2.8, tile: 'b_art', bg: '#16161a' }, { s: 5.3, h: 4.7, w: 0.7, t: 0.7, gap: 0.3, tile: 'b_hein', shape: 'disc', bg: '#1f6a34' }],
    fascia: (k, u) => fascia(k, 0.3, k.w - 0.1, u.gf - 0.6, u.gf + 0.38, 'f_bafu', { glow: 0.7, bg: '#1f7a3c', edge: '#d8d8d0' }),
    dress: (k) => {
      wrap(k, 0.0, 0.75, 3.05, 0.94, 'p_bafu');
      poster(k, 1.7, 0.6, 2.65, 2.95, -2.22, 'p_bafu2');
      poster(k, 2.85, 3.0, 5.1, 3.84, -2.22, 'p_bafu3');
      aframe(k, 1.0, WALK, -0.5, 'm_bafu2', -0.9, 0.6, 1.4); aframe(k, 1.5, WALK, -1.1, 'm_bafu', -0.9, 0.6, 1.4);
      aframe(k, 4.0, WALK, -0.8, 'm_grid', -1.0, 1.2, 0.95);
      wallFan(k, 1.8, 3.9, -1.2); wallFan(k, 3.9, 3.9, -1.0);
      table(k, 2.6, WALK, -1.5, '#c8b090');
      k.use(M.steel); k.box(2.9, WALK + 0.12, -2.0, 3.8, WALK + 1.0, -1.4, ALL); k.box(2.87, WALK + 1.0, -2.03, 3.83, WALK + 1.12, -1.37, ALL);
      k.use(M.iron); for (const x of [3.0, 3.7]) k.box(x - 0.04, WALK, -1.5, x + 0.04, WALK + 0.12, -1.42, 15);
    },
  },
  {
    no: 16, s0: 38.65, s1: 44.16, gf: 4.1, wall: '#d4d2cc', trim: '#e2e0da', pil: 'plain', pilCol: '#d8d6d0', capCol: '#e4e2dc', band: 'step', crown: 'eave', eave: 1.2, pitch: 0.5, pipe: '#b8b8b4', pipeAt: 5.3, rear: 7.8, room: 'restaurant', kelvin: 3000,
    storeys: veranda('#e0ded8', '#e6e4de', '#d8d4ca', [0.6, 0.5], [0, 0]),
    shop: shop({ front: 'half', fit: 'cafe', look: 'buffet', pier: 'square', pierCol: '#d0cec8', floor: tile('#a09a90'), frame: '#2e2c2a', light: '#ffe0bc', power: 1.0 }),
    blades: [{ s: 5.2, h: 5.9, w: 0.85, t: 2.6, tile: 'b_xie', bg: '#d8d6d0', edge: '#2a2a40' }, { s: 5.2, h: 4.6, w: 1.0, t: 1.0, tile: 'b_cafe', shape: 'disc', bg: '#d8d6d0', edge: '#3a3a3a' }],
    fascia: (k, u) => fascia(k, 0.35, k.w - 0.35, u.gf - 0.6, u.gf + 0.15, 'f_xie', { bg: '#d4d0c8', edge: '#8a847a' }),
    dress: (k) => {
      wrap(k, 0.0, 1.0, 2.9, 0.8, 'p_crab');
      hanger(k, 1.6, 3.8, -1.3, 'm_hang');
      plant(k, 4.8, WALK, -1.9, 1.1);
    },
  },
  {
    no: 14, s0: 44.16, s1: 49.66, gf: 4.2, wall: '#d8c070', trim: '#a83a30', pil: 'plain', pilCol: '#d8c070', capCol: '#e0d8c0', band: 'step', crown: 'eave', eave: 1.3, pitch: 0.55, pipe: '#d8c060', pipeAt: 5.3, rear: 8.0, span: 12, room: 'restaurant',
    storeys: [st({ h: 4.0, n: 1, ww: 3.6, wh: 2.9, sill: 0.4, margin: 0.9, win: { kind: 'grid', frame: '#3a2c26', bars: [5, 3], trim: '#a83a30', head: 'hood', recess: 0.4, sill: 0.15, glaze: ['g_ju'] }, lit: [0.4] }), veranda('#a83a30', '#e4e0d6', '#c8b8a0', [], [0, 0.4])[1]],
    shop: shop({ front: 'open', fit: 'noodle', look: 'loklok', pier: 'square', pierCol: '#d4bc6c', floor: quarry('#8a7060'), frame: '#3e2624', light: '#ffc890', power: 1.0 }),
    blades: [{ s: 0.3, h: 5.2, w: 0.85, t: 2.6, tile: 'b_ju', bg: '#1a1616' }],
    fascia: (k, u) => fascia(k, 0.55, k.w - 0.55, u.gf - 0.55, u.gf + 0.15, 'f_ju', { bg: '#d4d0c6', edge: '#a8a090' }),
    dress: (k) => {
      k.use(paint('#5a5650')); k.box(0.3, 3.55, -2.3, k.w - 0.3, 3.9, -2.0, 41);
      hanger(k, 1.1, 3.9, -1.4, 'm_hang2', 1.0, 0.5);
      aframe(k, 4.0, WALK, -1.0, 'm_bbq'); plant(k, 4.9, WALK, -1.9, 1.2);
    },
  },
  {
    no: 12, s0: 49.66, s1: 55.22, gf: 4.0, wall: '#dcdad4', trim: '#e4e2dc', band: 'thin', crown: 'eave', eave: 0.8, pitch: 0.5, gutter: '#8a8a88', pipe: '#c8c8c4', pipeAt: 0.25, rear: 4.2, span: 10,
    storeys: [st({ h: 4.0, n: 2, ww: 1.2, wh: 2.1, sill: 0.8, margin: 0.9, win: { kind: 'shutter', leaf: 'louvre', col: '#6a5040', open: 0, frame: '#6a5040', recess: 0.15 }, lit: [0, 0] })],
    upper: (k, u) => { corbel(k, 0.3, top(u) - 0.35, '#e4e2dc', 0.6); corbel(k, k.w - 0.3, top(u) - 0.35, '#e4e2dc', 0.6); },
    shop: shop({ front: 'open', fit: 'bar', look: 'izakaya', pier: 'square', pierCol: '#d8d6d0', floor: quarry('#86604e'), ceil: '#4a4644', frame: '#24201e', light: '#ffc890', power: 1.0, live: true }),
    blades: [{ s: 0.35, h: 4.7, w: 0.95, t: 2.3, tile: 'b_chuan', bg: '#1c1818' }],
    fascia: (k, u) => fascia(k, 0.4, k.w - 0.4, u.gf - 0.58, u.gf + 0.23, 'f_chuan', { bg: '#221c1a' }),
    dress: (k) => {
      wrap(k, 0.0, 0.8, 3.1, 0.72, 'p_chuan');
      for (let i = 0; i < 2; i++) lantern(k, 2.0 + i * 1.8, 3.7, -1.2, 'globe', '#ffb060', 0.18, 0.4);
    },
  },
  {
    no: 10, s0: 55.22, s1: 60.64, gf: 4.3, wall: RED, trim: RED, pil: 'plain', pilCol: '#82362f', band: 'thin', crown: 'eave', eave: 0.9, pitch: 0.52, gutter: '#7a3430', pipe: '#7a3430', pipeAt: 0.2, rear: 7.5, span: 12, room: 'restaurant', kelvin: 2700, wash: 1.1,
    storeys: [st({ h: 5.0, n: 2, ww: 1.75, wh: 3.0, sill: 1.15, margin: 0.55, win: redWin, lit: [0.35, 0.3] })], upper: redUpper,
    shop: redShop,
    blades: [{ s: 5.42, h: 5.0, w: 0.9, t: 2.2, gap: 0.6, tile: 'b_xiang', bg: '#34302f', edge: '#2c2828' }],
    fascia: redFascia,
    dress: (k) => { lectern(k, 1.4, WALK, -0.7, '#4a2a22'); standee(k, 3.8, WALK, -0.8, 'm_xiang'); },
  },
  {
    no: 8, s0: 60.64, s1: 65.52, gf: 4.3, wall: RED, trim: RED, pil: 'plain', pilCol: '#82362f', band: 'thin', crown: 'eave', eave: 0.9, pitch: 0.52, gutter: '#7a3430', pipe: '#7a3430', pipeAt: 4.7, rear: 7.5, span: 12, room: 'restaurant', kelvin: 2700, wash: 1.1,
    storeys: [st({ h: 5.0, n: 2, ww: 1.6, wh: 3.0, sill: 1.15, margin: 0.5, win: redWin, lit: [0.15, 0.3] })], upper: redUpper,
    shop: { ...redShop, fit: 'dining', look: 'xiang' },
    blades: [],
    fascia: redFascia,
    dress: (k) => {
      wrap(k, -0.15, 0.85, 2.95, 0.86, 'p_xiang', 0.55);
      // red kiosk in the walkway
      const F = k.rot(2.1, -0.5, -1.1, 1.1, WALK);
      F.use(joinery('#a8322a')); F.box(0, 0, -0.7, 1.1, 1.9, 0, 62);
      F.use(lit('kiosk2', 0.5)); F.wallq(1.105, 0, 1.105, -0.7, 0, 1.9);
      F.use(lit('kiosk', 0.6)); F.rect(0, 0, 1.1, 1.9, 0.005);
      F.use(joinery('#8a2620')); F.mould(-0.1, 1.2, [[-0.8, 2.0], [0.25, 1.95], [0.25, 2.0], [-0.35, 2.3], [-0.8, 2.05]]);
      F.use(M.iron); F.box(0, 1.9, -0.7, 1.1, 2.0, 0, 15);
    },
  },
];
