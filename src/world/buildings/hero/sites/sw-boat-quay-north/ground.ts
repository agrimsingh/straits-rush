// Five-foot way, shopfronts and furnished interiors.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroRoom, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { boards, inner, joinery, lamp, M, paint, S, weathered, wood } from './look';
import { across, awning, board, leaf, potted } from './parts';

export type Kind = 'lobby' | 'izakaya' | 'mexican' | 'seafood' | 'cafe' | 'tzechar' | 'club' | 'bar' | 'pub' | 'gym';
export interface Shop {
  kind: Kind; name: string; bg: Hex; fg: Hex; font?: 'sans' | 'serif' | 'condensed';
  /** Height of the arcade soffit and of the fascia top. */
  top: number; fascia: number; recess: number; depth: number;
  pier: HeroSurface; floor: Hex; wall: Hex; glow: Hex; kelvin: number; level?: number;
  front: 'open' | 'glass' | 'fold' | 'door';
  frame?: Hex; awn?: Hex; stripe?: Hex; live?: boolean; seed: number;
  /** Skip the sign on the fascia. */
  noSign?: boolean; terrace?: boolean; seat?: Hex;
  /** Projection of the promenade canopy. */
  reach?: number;
  /** Put a street-spilling fixture outside this shop. */
  spill?: boolean;
  /** Repeat the name on the canopy cheek that faces the approaching route. */
  cheek?: string;
}

const FL = 0.15;
const ROOM: Record<Kind, HeroRoom> = { lobby: 'lobby', izakaya: 'restaurant', mexican: 'restaurant', seafood: 'kopitiam', cafe: 'cafe', tzechar: 'kopitiam', club: 'restaurant', bar: 'restaurant', pub: 'cafe', gym: 'shop' };

export function table(k: Kit, f: HeroFrame, s: number, d: number, top: HeroSurface, seat: HeroSurface, leg: HeroSurface, round = false, h = FL) {
  k.use(top);
  if (round) k.post(f, s, d, 0.5, h + 0.72, h + 0.77, 10); else k.box(f, s - 0.4, h + 0.72, d - 0.4, s + 0.4, h + 0.77, d + 0.4, 63);
  k.use(leg); k.post(f, s, d, 0.04, h, h + 0.72, 4, 0.04, false); k.post(f, s, d, 0.22, h, h + 0.03, 6);
  k.use(top.indoor ? inner('paint', '#e8e4dc', 0.08) : paint('#e8e4dc'));
  for (const o of [-0.22, 0.22]) k.post(f, s + o, d, 0.12, h + 0.77, h + 0.79, 6);
  k.use(top.indoor ? inner('paint', '#6a8a4a', 0.08) : paint('#6a8a4a')); k.post(f, s, d + 0.15, 0.04, h + 0.77, h + 0.95, 5, 0.025);
  k.use(seat);
  for (const o of [-1, 1]) {
    const c = s + o * 0.72;
    k.box(f, c - 0.2, h + 0.42, d - 0.2, c + 0.2, h + 0.47, d + 0.2, 63);
    k.box(f, c + o * 0.19 - 0.025, h + 0.62, d - 0.2, c + o * 0.19 + 0.025, h + 0.88, d + 0.2, 63);
    for (const q of [-0.18, 0.18]) k.box(f, c + o * 0.19 - 0.02, h + 0.47, d + q - 0.02, c + o * 0.19 + 0.02, h + 0.62, d + q + 0.02, 15);
    k.box(f, c - 0.18, h, d - 0.18, c - 0.15, h + 0.42, d - 0.15, 13); k.box(f, c + 0.15, h, d - 0.18, c + 0.18, h + 0.42, d - 0.15, 13);
    k.box(f, c - 0.18, h, d + 0.15, c - 0.15, h + 0.42, d + 0.18, 13); k.box(f, c + 0.15, h, d + 0.15, c + 0.18, h + 0.42, d + 0.18, 13);
  }
}
function stool(k: Kit, f: HeroFrame, s: number, d: number, seat: HeroSurface, leg: HeroSurface, h = FL) {
  k.use(seat); k.post(f, s, d, 0.18, h + 0.72, h + 0.78, 8);
  k.use(leg); k.post(f, s, d, 0.03, h, h + 0.72, 4, 0.03, false);
}
function pendant(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex, r = 0.18) {
  k.use(M.iron); k.post(f, s, d, 0.012, ceil - drop, ceil, 3, 0.012, false);
  k.use(lamp(glow, 1.6)); k.post(f, s, d, r, ceil - drop - 0.22, ceil - drop, 8, r * 0.35);
  k.floor(f, s - r * 0.7, d - r * 0.7, s + r * 0.7, d + r * 0.7, ceil - drop - 0.215, true);
}
function lantern(k: Kit, f: HeroFrame, s: number, h: number, d: number, col: Hex, glow: Hex, r = 0.22) {
  k.use(lamp(glow, 1.1, col)); k.blob(k.p(f, s, h, d), r, r * 1.25, r, 8);
  k.use(M.iron); k.post(f, s, d, r * 0.5, h + r * 1.15, h + r * 1.4, 6); k.post(f, s, d, r * 0.5, h - r * 1.4, h - r * 1.15, 6, r * 0.5, false);
}

function bottles(k: Kit, f: HeroFrame, s0: number, s1: number, e: number, r: Rng, I: (m: HeroMat, c: Hex, g?: number) => HeroSurface, glow: Hex, rows = 3) {
  k.use(lamp(glow, 0.5, '#8a6a48')); k.rect(f, s0, FL + 1.2, s1, FL + 1.3 + rows * 0.5, e + 0.03);
  const cols: Hex[] = ['#7a2e22', '#2f5a3a', '#c9a060', '#e0d8c8', '#3a4a6a', '#a8642a'];
  for (let i = 0; i < rows; i++) {
    const h = FL + 1.25 + i * 0.5;
    k.use(I('timber', '#4a3222')); k.box(f, s0, h, e, s1, h + 0.05, e + 0.3, 49);
    for (let s = s0 + 0.12; s < s1 - 0.1; s += r.range(0.16, 0.3)) { k.use(I('paint', r.pick(cols), 0.12)); k.post(f, s, e + 0.16, 0.045, h + 0.05, h + r.range(0.28, 0.4), 5, 0.03); }
  }
}
function counter(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, body: HeroSurface, top: HeroSurface) {
  k.use(body); k.box(f, s0, FL, d - 0.6, s1, FL + 1.02, d, 13);
  k.use(top); k.box(f, s0 - 0.05, FL + 1.02, d - 0.65, s1 + 0.05, FL + 1.08, d + 0.12, 63);
}

function furnish(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, e: number, ceil: number, o: Shop) {
  const r = new Rng(o.seed * 31), c = (s0 + s1) / 2, W = s1 - s0, len = d - e;
  const I = (m: HeroMat, col: Hex, g = 0.06) => inner(m, col, g, o.glow);
  const top = I('timber', r.pick(['#9a7048', '#6c4a32', '#b08a60'])), seat = I('fabric', o.seat ?? '#7a3b2e'), leg = I('paint', '#2a2826');
  const rows = (a: number, b: number, round = false, gap = 2.1) => { for (let q = a; q > b; q -= gap) for (const s of W > 4 ? [s0 + 1.15, s1 - 1.15] : [c]) table(k, f, s, q + r.range(-0.1, 0.1), top, seat, leg, round); };
  const bar = (glow = o.glow) => { counter(k, f, s0 + 0.5, s1 - 1.1, e + 1.6, I('timber', '#5a3a26'), I('marble', '#cfc6b8')); bottles(k, f, s0 + 0.5, s1 - 1.1, e, r, I, glow); for (let s = s0 + 0.9; s < s1 - 1.3; s += 0.75) stool(k, f, s, e + 2.05, seat, leg); };
  switch (o.kind) {
    case 'lobby': {
      counter(k, f, c - 1.2, c + 1.2, e + 1.8, I('timber', '#3c3430'), I('marble', '#e0dcd4'));
      k.use(I('timber', '#6a5444')); for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.18) k.box(f, s, FL, e, s + 0.08, ceil, e + 0.08, 13);
      k.sign(f, c - 1.3, FL + 2.0, c + 1.3, FL + 2.4, e + 0.12, 'HERITAGE COLLECTION', '#f0dcb0', 1.2, 'serif');
      k.use(seat); k.box(f, s0 + 0.1, FL, d - 3.6, s0 + 0.9, FL + 0.45, d - 1.4, 31); k.box(f, s0 + 0.1, FL + 0.45, d - 3.6, s0 + 0.3, FL + 0.9, d - 1.4, 31);
      k.use(I('marble', '#d8d2c8')); k.post(f, s0 + 1.6, d - 2.5, 0.4, FL, FL + 0.42, 10);
      k.use(I('fabric', '#8a7a68')); k.floor(f, s0 + 0.6, d - 4, s1 - 1.2, d - 1, FL + 0.01);
      k.use(I('paint', '#2a2a2a')); k.post(f, s1 - 0.6, d - 1.2, 0.25, FL, FL + 0.6, 8, 0.3);
      k.use(I('foliage', '#4a6e2e')); for (let i = 0; i < 5; i++) k.blob(k.p(f, s1 - 0.6 + Math.cos(i * 2.4) * 0.18, FL + 0.9 + i * 0.17, d - 1.2 + Math.sin(i * 2.4) * 0.18), 0.28, 0.3, 0.28, 6, 0.5);
      for (const q of [d - 2, d - 4.2]) pendant(k, f, c, q, ceil, 0.6, o.glow, 0.35);
      break;
    }
    case 'izakaya': {
      // Long sushi counter along one wall.
      k.use(I('timber', '#b08a5c')); k.box(f, s0 + 1.1, FL, e + 0.8, s0 + 1.7, FL + 1.0, d - 1.5, 31);
      k.use(I('timber', '#d0b088')); k.box(f, s0 + 1.0, FL + 1.0, e + 0.75, s0 + 1.9, FL + 1.06, d - 1.45, 31);
      for (let q = d - 1.9; q > e + 1; q -= 0.7) stool(k, f, s0 + 2.25, q, seat, leg);
      k.use(lamp(o.glow, 0.4, '#c8b088')); k.side(f, s0 + 0.03, e + 0.8, d - 1.5, FL + 1.4, FL + 2.4, 1);
      for (let q = e + 1; q < d - 1.6; q += 0.35) { k.use(I('paint', r.pick(['#e8e0d0', '#3a5a40', '#8a5a30']), 0.1)); k.post(f, s0 + 0.2, q, 0.07, FL + 1.45, FL + 1.85, 5, 0.04); }
      k.use(I('timber', '#4a3222')); k.box(f, s0, FL + 1.4, e + 0.8, s0 + 0.35, FL + 1.45, d - 1.5, 57);
      for (let q = d - 1.6; q > e + 1.2; q -= 1.9) { table(k, f, s1 - 1.1, q, top, seat, leg); lantern(k, f, s1 - 1.1, ceil - 0.75, q, '#e8d8b8', o.glow); }
      k.use(I('fabric', '#2c3a5a')); for (let i = 0; i < 4; i++) k.rect(f, c - 1 + i * 0.5, FL + 1.5, c - 0.54 + i * 0.5, FL + 2.3, e + 0.05);
      k.use(I('paint', '#1e1a18')); k.rect(f, c - 1, FL, c + 1, FL + 2.3, e + 0.02);
      break;
    }
    case 'mexican': {
      bar(); rows(d - 1.3, e + 2.8);
      const cols: Hex[] = ['#d8402e', '#e8b030', '#2e8a6a', '#d0609a', '#3a70c0'];
      for (let q = d - 0.8; q > e + 2; q -= 1.6) for (let i = 0; i < 9; i++) {
        const s = s0 + 0.2 + ((W - 0.4) * i) / 9, sag = Math.sin((i / 8) * Math.PI) * 0.25;
        k.use(I('fabric', cols[i % 5], 0.15)); k.shape(f, [[s, ceil - 0.3 - sag], [s + 0.2, ceil - 0.65 - sag], [s + 0.4, ceil - 0.3 - sag]], q);
      }
      for (let q = d - 1.3; q > e + 2.8; q -= 2.1) pendant(k, f, c, q, ceil, 0.7, o.glow, 0.25);
      break;
    }
    case 'seafood': {
      // Live tanks just inside the front.
      for (const s of [s0 + 0.15, s1 - 1.55]) {
        k.use(I('paint', '#3a3c40')); k.box(f, s, FL, d - 1.0, s + 1.4, FL + 0.7, d - 0.35, 31);
        k.use(lamp('#60c8ff', 0.7, '#3a7aa8')); k.box(f, s + 0.03, FL + 0.7, d - 0.97, s + 1.37, FL + 1.35, d - 0.38, 31);
        k.use(lamp('#a0e0ff', 0.6, '#4a8ab0')); k.box(f, s + 0.03, FL + 1.45, d - 0.97, s + 1.37, FL + 2.0, d - 0.38, 31);
        for (let i = 0; i < 7; i++) {
          const x = s + r.range(0.2, 1.2), y = FL + (i < 4 ? r.range(0.8, 1.25) : r.range(1.55, 1.9)), q = d - (i < 4 ? 0.37 : 0.37);
          k.use(I('paint', r.pick(['#c8502a', '#d8d0c0', '#5a4a3a', '#e08a40']), 0.15));
          k.shape(f, [[x - 0.12, y], [x - 0.02, y - 0.05], [x + 0.1, y], [x - 0.02, y + 0.05]], q); k.shape(f, [[x + 0.08, y], [x + 0.16, y - 0.05], [x + 0.16, y + 0.05]], q);
        }
        k.use(I('paint', '#2a2c30')); k.box(f, s, FL + 1.35, d - 1.0, s + 1.4, FL + 1.45, d - 0.35, 63); k.box(f, s, FL + 2.0, d - 1.0, s + 1.4, FL + 2.1, d - 0.35, 63);
      }
      const cloth = I('fabric', '#e8e2d6');
      for (let q = d - 2.6; q > e + 1.4; q -= 2.4) for (const s of [s0 + 1.2, s1 - 1.2]) { table(k, f, s, q, cloth, seat, leg, true); lantern(k, f, s, ceil - 0.6, q, '#c83a2a', '#ff7040'); }
      k.use(I('paint', '#8a2a22', 0.1)); k.rect(f, s0 + 0.4, FL + 0.8, s1 - 0.4, ceil - 0.4, e + 0.03);
      k.use(lamp('#ffc060', 0.5, '#c8a050')); k.rect(f, c - 0.8, FL + 1.3, c + 0.8, FL + 2.3, e + 0.06);
      break;
    }
    case 'cafe': {
      counter(k, f, s0 + 0.4, c + 0.6, e + 2.2, I('timber-painted', '#cfc6b4'), I('timber', '#8a6444'));
      k.use(I('steel-brushed', '#b0b0b0')); k.box(f, s0 + 0.7, FL + 1.08, e + 1.7, s0 + 1.4, FL + 1.5, e + 2.1, 31);
      k.use(lamp(o.glow, 0.6, '#d8c8a8')); k.box(f, c - 0.5, FL + 1.08, e + 1.7, c + 0.5, FL + 1.5, e + 2.2, 31);
      k.use(I('paint', '#26282a')); k.rect(f, s0 + 0.5, FL + 1.8, c + 0.5, FL + 2.7, e + 0.03);
      k.sign(f, s0 + 0.7, FL + 2.05, c + 0.3, FL + 2.45, e + 0.06, 'COFFEE', '#f0e8d8', 0.8, 'serif');
      rows(d - 1.3, e + 3.2, true);
      for (let q = d - 1.3; q > e + 3; q -= 2.1) for (const s of [s0 + 1.15, s1 - 1.15]) pendant(k, f, s, q, ceil, 0.8, o.glow);
      break;
    }
    case 'tzechar': {
      rows(d - 1.3, e + 2.6, true, 2.3);
      counter(k, f, s0 + 0.3, s0 + 2.2, e + 1.5, I('tile', '#d8d8d0'), I('steel-brushed', '#b8b8b8'));
      k.use(lamp('#e8f4ff', 0.8, '#c8d0d8')); k.box(f, s1 - 1.4, FL, e, s1 - 0.3, FL + 2.0, e + 0.7, 13);
      for (let i = 0; i < 4; i++) { k.use(I('paint', r.pick(['#c83a2a', '#2e7a3a', '#e0a030']), 0.1)); k.rect(f, s1 - 1.3, FL + 0.3 + i * 0.42, s1 - 0.4, FL + 0.55 + i * 0.42, e + 0.72); }
      k.use(lamp('#fff0d0', 0.6, '#e8e0c8')); k.rect(f, s0 + 0.4, FL + 1.8, c + 0.6, FL + 2.6, e + 0.03);
      for (let q = d - 1.3; q > e + 1; q -= 2.3) { k.use(lamp(o.glow, 1.3)); k.box(f, c - 0.6, ceil - 0.08, q - 0.1, c + 0.6, ceil, q + 0.1, 45); }
      break;
    }
    case 'club': {
      const neon: Hex[] = ['#ff3aa8', '#8a4aff', '#3ac8ff'];
      for (let i = 0; i < 6; i++) { const q = d - 1 - (i * (len - 2)) / 5; k.use(lamp(neon[i % 3], 1.4, '#504060')); k.box(f, s0 + 0.2, ceil - 0.1, q - 0.05, s1 - 0.2, ceil - 0.04, q + 0.05, 45); }
      counter(k, f, s0 + 0.6, s1 - 0.6, e + 1.6, I('paint', '#2a2030'), I('granite-polished', '#403848'));
      bottles(k, f, s0 + 0.6, s1 - 0.6, e, r, I, '#c060ff');
      k.use(lamp('#ff3aa8', 1.2, '#803060')); k.rect(f, s0 + 0.6, FL + 0.9, s1 - 0.6, FL + 0.96, e + 1.62);
      for (let q = d - 2.2; q > e + 3; q -= 2.2) for (const side of [0, 1]) {
        const a = side ? s1 - 0.7 : s0 + 0.05;
        k.use(seat); k.box(f, a, FL, q - 0.8, a + 0.65, FL + 0.45, q + 0.8, 31); k.box(f, side ? a + 0.5 : a, FL + 0.45, q - 0.8, side ? a + 0.65 : a + 0.15, FL + 1.0, q + 0.8, 31);
        k.use(I('granite-polished', '#302838')); k.post(f, side ? a - 0.5 : a + 1.15, q, 0.35, FL, FL + 0.5, 8);
      }
      k.use(lamp('#8a4aff', 0.35, '#40305a')); k.floor(f, c - 0.8, e + 3, c + 0.8, d - 2, FL + 0.01);
      break;
    }
    case 'bar': case 'pub': {
      bar();
      for (let q = d - 1.2; q > e + 3; q -= 1.8) for (const s of [s0 + 0.9, s1 - 0.9]) {
        k.use(top); k.post(f, s, q, 0.35, FL + 1.02, FL + 1.07, 10); k.use(leg); k.post(f, s, q, 0.04, FL, FL + 1.02, 4, 0.04, false);
        stool(k, f, s - 0.5, q + 0.2, seat, leg); stool(k, f, s + 0.5, q - 0.2, seat, leg);
        pendant(k, f, s, q, ceil, 0.7, o.glow, 0.14);
      }
      for (let q = d - 2; q > e + 3; q -= 2.6) { k.use(lamp(o.kind === 'pub' ? '#90c0ff' : '#ffb060', 0.5, '#303438')); k.side(f, s0 + 0.06, q - 0.6, q + 0.6, FL + 1.9, FL + 2.6, 1); }
      break;
    }
    case 'gym': {
      for (let i = 0; i < 3; i++) {
        const s = s0 + 0.8 + i * 1.2, q = d - 1.3;
        k.use(I('paint', '#2a2c30')); k.box(f, s - 0.38, FL, q - 0.8, s + 0.38, FL + 0.2, q + 0.8, 31);
        for (const o2 of [-0.35, 0.35]) k.stick(f, [s + o2, FL + 0.2, q + 0.5], [s + o2, FL + 1.25, q + 0.65], 0.03, 4);
        k.box(f, s - 0.38, FL + 1.2, q + 0.5, s + 0.38, FL + 1.4, q + 0.8, 63);
      }
      counter(k, f, s1 - 2.6, s1 - 0.5, e + 1.3, I('paint', '#b82a2a', 0.1), I('paint', '#e8e8e8'));
      k.use(I('paint', '#262a34')); k.rect(f, s0 + 0.2, FL + 1.2, s1 - 0.2, ceil - 0.2, e + 0.02);
      k.sign(f, s0 + 0.8, FL + 1.9, s0 + 4.2, FL + 2.6, e + 0.06, 'FITLUC', '#f05040', 1.2);
      k.use(lamp('#ff5040', 0.8, '#a83030')); k.rect(f, s0 + 0.5, FL + 1.7, s1 - 0.5, FL + 1.78, e + 0.05);
      k.use(lamp('#f0f4ff', 1.2)); for (let s = s0 + 1; s < s1 - 0.5; s += 1.8) k.box(f, s - 0.4, ceil - 0.06, (d + e) / 2 - 0.4, s + 0.4, ceil, (d + e) / 2 + 0.4, 45);
      break;
    }
  }
}

/** Wainscot, pictures, shelves and a ceiling fan so side walls are not bare. */
function dress(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, e: number, ceil: number, o: Shop) {
  const r = new Rng(o.seed * 101), I = (m: HeroMat, col: Hex, g = 0.07) => inner(m, col, g, o.glow);
  if (o.kind === 'gym' || o.kind === 'club') return;
  const boards: Partial<Record<Kind, Hex>> = { mexican: '#5f7a68', cafe: '#8a9488', seafood: '#8a4a3c' };
  const dado = boards[o.kind] ? I('timber-painted', boards[o.kind]!) : I(o.kind === 'tzechar' ? 'tile' : 'timber', o.kind === 'tzechar' ? '#c8c8c0' : o.kind === 'lobby' ? '#5a5048' : '#5a3c28');
  const art: Hex[] = o.kind === 'mexican' ? ['#c8502a', '#2e7a6a', '#d8a030'] : o.kind === 'seafood' ? ['#a83a2a', '#c8a050', '#3a6a8a'] : ['#8a6a4a', '#4a6a7a', '#a85a3a', '#6a7a5a'];
  for (const [s, dir] of [[s0, 1], [s1, -1]]) {
    const X = (t: number) => s + dir * t, bx = (t0: number, t1: number, q0: number, y0: number, q1: number, y1: number) => k.box(f, Math.min(X(t0), X(t1)), y0, q0, Math.max(X(t0), X(t1)), y1, q1, 63);
    k.use(dado); k.side(f, X(0.015), e, d, FL, FL + 0.95, dir); bx(0, 0.04, e, FL + 0.95, d, FL + 1.0);
    if (o.kind === 'izakaya' && dir > 0) continue;
    for (let q = d - 1.3; q > e + 1.2; q -= 1.7) {
      if ((o.kind === 'bar' || o.kind === 'pub') && dir > 0) continue;
      const pick = r.next();
      if (pick < 0.6) {
        const w = r.range(0.3, 0.5), y = FL + r.range(1.35, 1.6), hh = r.range(0.5, 0.8);
        k.use(I('timber', '#3a2a20')); bx(0, 0.04, q - w, y, q + w, y + hh);
        k.use(I('paint', r.pick(art), 0.1)); k.side(f, X(0.05), q - w + 0.06, q + w - 0.06, y + 0.06, y + hh - 0.06, dir);
        k.use(I('paint', '#d8ccb0', 0.1)); k.side(f, X(0.06), q - w * 0.5, q + w * 0.3, y + hh * 0.3, y + hh * 0.6, dir);
      } else {
        k.use(I('timber', '#4a3222')); bx(0, 0.25, q - 0.6, FL + 1.6, q + 0.6, FL + 1.65);
        for (let t = q - 0.5; t < q + 0.5; t += r.range(0.14, 0.24)) { k.use(I('paint', r.pick(art), 0.1)); k.post(f, X(0.13), t, 0.05, FL + 1.65, FL + 1.65 + r.range(0.15, 0.32), 5, 0.035); }
      }
    }
  }
  if (o.kind !== 'lobby') {
    // Ceiling fan.
    const c = (s0 + s1) / 2, q = d - 2.6, y = ceil - 0.45;
    k.use(I('paint', '#3a3430')); k.post(f, c, q, 0.02, y, ceil, 4, 0.02, false); k.post(f, c, q, 0.1, y - 0.1, y, 8);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + o.seed, ca = Math.cos(a), sa = Math.sin(a);
      const P = (t: number, w: number): [number, number, number] => [c + ca * t - sa * w, y - 0.06, q + sa * t + ca * w];
      k.sheet(f, P(0.08, -0.07), P(0.7, -0.08), P(0.7, 0.08), P(0.08, 0.07));
    }
  }
}

/** Arcade, shopfront and interior across [s0, s1] of frame f. */
export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, o: Shop) {
  const d = -o.recess, e = d - o.depth, top = o.top, ceil = top - 0.1, pw = 0.22, lv = o.level ?? 1;
  const a = s0 + 0.15, b = s1 - 0.15, c = (s0 + s1) / 2;
  if (!k.near) {
    k.use(o.pier);
    const dd = k.far ? 0 : d;
    k.pane(f, s0, 0, s1, top, dd, { room: ROOM[o.kind], lit: 0.85 * lv, kelvin: o.kelvin, seed: o.seed, depth: o.depth, bars: [3, 1], frame: [0.12, 0.05], frameColor: o.pier.tint, reflect: o.front === 'glass' ? 0.35 : 0.15 });
    k.rect(f, s0, top, s1, o.fascia);
    if (!k.far) { k.floor(f, s0, d, s1, 0, top, true); for (const s of [s0, s1 - pw]) k.box(f, s, 0, -0.4, s + pw, top, 0, 13); }
  } else {
    // Arcade floor, soffit and piers.
    k.use(S(o.kind === 'lobby' || o.kind === 'cafe' || o.kind === 'gym' ? 'paving' : 'terracotta-floor', o.floor, { wear: 0.4 })); k.box(f, s0, -0.3, d, s1, FL, 0.05, 17);
    k.use(S('granite', '#8a8680', { wear: 0.45 })); k.box(f, s0, -0.3, 0.05, s1, FL - 0.01, 0.25, 17);
    k.use(paint('#d6d0c6', { wear: 0.2 })); k.floor(f, s0, d, s1, -0.3, top, true);
    k.use(o.pier);
    k.box(f, s0, top - 0.35, -0.3, s1, o.fascia, 0, 35);
    for (const s of [s0, s1 - pw]) {
      k.bevel(f, s, FL, -0.4, s + pw, top - 0.35, 0, 0.04, 13); k.box(f, s, FL, -0.4, s + pw, top - 0.35, 0, 2);
      k.use(weathered(o.pier, 0.45)); k.box(f, s, FL, -0.44, s + pw, FL + 0.4, 0.04, 31); k.use(o.pier);
      k.box(f, s, top - 0.5, -0.44, s + pw, top - 0.35, 0.04, 47);
    }
    // House number on the pier.
    if (o.seed !== 81) { k.use(paint('#2a3a5a')); k.rect(f, s0 + 0.03, 2.3, s0 + 0.19, 2.46, 0.01); k.sign(f, s0 + 0.04, 2.33, s0 + 0.18, 2.43, 0.02, String(o.seed), '#f0f0f0', 0.2); }
    // Downlights in the soffit.
    k.use(lamp(o.glow, 1.5));
    for (const s of [s0 + (s1 - s0) * 0.3, s0 + (s1 - s0) * 0.7]) k.post(f, s, d / 2 - 0.1, 0.1, top - 0.04, top, 8, 0.1, false), k.floor(f, s - 0.08, d / 2 - 0.18, s + 0.08, d / 2 - 0.02, top - 0.04, true);

    // Interior shell.
    const I = (m: HeroMat, col: Hex, g = 0.06) => inner(m, col, g * lv, o.glow);
    const wallMat: HeroMat = o.kind === 'pub' || o.kind === 'bar' ? 'timber' : o.kind === 'cafe' ? 'brick' : o.kind === 'mexican' || o.kind === 'izakaya' ? 'plaster-rough' : 'plaster';
    k.use(I(wallMat, o.wall, 0.08));
    k.rect(f, a, FL, b, ceil, e); k.side(f, a, e, d, FL, ceil, 1); k.side(f, b, e, d, FL, ceil, -1);
    k.use(I(o.kind === 'tzechar' || o.kind === 'mexican' ? 'terracotta-floor' : o.kind === 'seafood' ? 'granite' : o.kind === 'lobby' ? 'marble' : 'timber', o.kind === 'club' || o.kind === 'gym' ? '#2e2c30' : o.kind === 'seafood' ? '#a89c8c' : o.kind === 'tzechar' || o.kind === 'mexican' ? '#9a6650' : o.kind === 'lobby' ? '#b8b0a4' : '#7a5a40', 0.05));
    k.floor(f, a, e, b, d, FL);
    k.use(I('plaster', o.kind === 'club' || o.kind === 'pub' || o.kind === 'bar' ? '#3a3434' : '#b8ae9e', 0.05)); k.floor(f, a, e, b, d, ceil, true);
    if (o.kind !== 'club' && o.kind !== 'gym') { k.use(I('timber', '#4a3426')); for (let q = d - 1; q > e + 0.5; q -= 1.4) k.box(f, a, ceil - 0.18, q - 0.08, b, ceil, q + 0.08, 35); }
    dress(k, f, a, b, d, e, ceil, o);
    furnish(k, f, a, b, d, e, ceil, o);
    for (let q = d - 1.5; q > e + 0.5; q -= 3) k.light(k.p(f, c, ceil - 0.5, q), o.glow, 1.3 * lv, 7);

    // Shopfront.
    const fr = o.front === 'glass' ? paint(o.frame ?? '#2a2826', { rough: 0.4, metal: 0.3 }) : joinery(o.frame ?? '#2a2826'), hd = FL + 2.6;
    k.use(o.pier); k.rect(f, s0, ceil, s1, top, d); k.rect(f, s0, FL, a, ceil, d); k.rect(f, b, FL, s1, ceil, d);
    k.use(fr); k.box(f, a, hd, d - 0.06, b, hd + 0.12, d + 0.06, 49); k.box(f, a, ceil - 0.1, d - 0.06, b, ceil, d + 0.06, 33);
    if (o.front === 'open' || o.front === 'fold') {
      k.use(M.glass); k.rect(f, a, hd + 0.12, b, ceil - 0.1, d);
      k.use(fr); for (let s = a + 1; s < b - 0.5; s += 1.1) k.bar(f, s, hd + 0.12, s, ceil - 0.1, 0.05, d - 0.04, d + 0.04);
      if (o.front === 'fold') for (const [s, dir] of [[a + 0.12, 1], [b - 0.12, -1]]) for (let i = 0; i < 3; i++) {
        const g = across(f, s + dir * i * 0.08, d - 0.05, 0.6, dir); leaf(k, g, 0, FL, 0.6, hd, 0, fr, 0.16);
      }
      if (o.kind === 'izakaya') { k.use({ mat: 'fabric', tint: o.bg, scale: 2 }); for (let i = 0; i < 6; i++) { const w = (b - a) / 6; k.sheet(f, [a + i * w + 0.02, hd - 0.55, d + 0.08], [a + (i + 1) * w - 0.02, hd - 0.55, d + 0.08], [a + (i + 1) * w - 0.02, hd, d + 0.08], [a + i * w + 0.02, hd, d + 0.08], [f.n[0], 0, f.n[1]]); } }
    } else if (o.front === 'glass') {
      k.use(M.glass); k.rect(f, a, FL, b, ceil - 0.1, d);
      k.use(fr);
      const posts = [a + 0.04, c - 0.9, c, c + 0.9, b - 0.04];
      if (b - a > 6) posts.push(a + (c - 0.9 - a) / 2, b - (b - c - 0.9) / 2);
      for (const s of posts) k.box(f, s - 0.04, FL, d - 0.06, s + 0.04, ceil, d + 0.06, 13);
      k.box(f, a, FL, d - 0.06, b, FL + 0.15, d + 0.06, 17);
      k.use(M.steel); for (const q of [-0.12, 0.12]) k.post(f, c + q, d + 0.12, 0.02, FL + 0.8, FL + 1.6, 5);
    } else {
      // Mostly closed front with one doorway and side windows.
      k.use(paint(o.frame ?? '#3a3040'));
      k.wall(f, a, FL, b, ceil, d, [[c - 0.8, FL, c + 0.8, hd], [a + 0.3, FL + 1.0, c - 1.2, FL + 2.3], [c + 1.2, FL + 1.0, b - 0.3, FL + 2.3]]);
      k.reveal(f, c - 0.8, FL, c + 0.8, hd, d - 0.3, d);
      k.use({ mat: 'glass-clear', tint: '#6a5a78' });
      for (const [x0, x1] of [[a + 0.3, c - 1.2], [c + 1.2, b - 0.3]]) { k.use(paint(o.frame ?? '#3a3040')); k.reveal(f, x0, FL + 1.0, x1, FL + 2.3, d - 0.2, d); k.use({ mat: 'glass-clear', tint: '#8a7a98' }); k.rect(f, x0, FL + 1.0, x1, FL + 2.3, d - 0.15); }
      k.use(lamp(o.glow, 1.5, '#c0a0c0'));
      for (const s of [c - 0.9, c + 0.84]) k.box(f, s, FL, d, s + 0.06, hd + 0.1, d + 0.05, 13);
      k.box(f, c - 0.9, hd + 0.1, d, c + 0.9, hd + 0.16, d + 0.05, 49);
    }
    // Fittings in the five-foot way.
    const r = new Rng(o.seed * 7);
    if (o.terrace) table(k, f, a + 1.15, d + 0.95, wood('#8a6444'), paint(o.seat ?? '#5a4a3a'), M.iron, r.chance(0.5));
    if (o.kind !== 'club' && o.kind !== 'gym' && o.kind !== 'lobby') {
      // Menu stand.
      const s = b - 0.6, q = -0.75;
      k.use(M.iron); k.post(f, s, q, 0.03, FL, FL + 1.0, 4, 0.03, false);
      k.box(f, s - 0.3, FL + 1.0, q - 0.04, s + 0.3, FL + 1.8, q + 0.04, 63);
      k.use(lamp('#fff0d8', 0.6, '#d8d0c0')); k.rect(f, s - 0.25, FL + 1.05, s + 0.25, FL + 1.75, q + 0.05);
      for (let i = 0; i < 3; i++) { k.use(paint(r.pick(['#b8502a', '#d8a040', '#6a8a3a']))); k.rect(f, s - 0.2, FL + 1.12 + i * 0.2, s + 0.02, FL + 1.27 + i * 0.2, q + 0.06); }
    } else potted(k, f, b - 0.5, FL, -0.8, 1.1);
    if (o.kind === 'izakaya' || o.kind === 'seafood') for (const s of [a + 0.7, b - 0.7]) lantern(k, f, s, top - 0.75, -0.6, o.kind === 'seafood' ? '#c83a2a' : '#e8dcc0', o.kind === 'seafood' ? '#ff6040' : o.glow);
    k.light(k.p(f, c, top - 0.5, d / 2), o.glow, 0.9 * lv, 6);
    if (o.live) k.light(k.p(f, c, 2.7, 2.2), o.glow, 1.1 * lv, 9 * Math.sqrt(lv), undefined, undefined, true);
    else if (o.spill) k.spill(k.p(f, c, 2.7, o.awn ? (o.reach ?? 3) - 0.4 : 0.8), o.glow);
  }
  if (o.awn) canopy(k, f, s0, s1, o, o.awn);
  else if (!o.noSign) board(k, f, s0 + 0.25, top - 0.3, s1 - 0.25, Math.max(o.fascia - 0.08, top + 0.3), 0, o.name, o.bg, o.fg, { font: o.font, glow: 1.3 });
}

/** Continuous restaurant canopy over the promenade, lettered on its valance. */
function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, o: Shop, col: Hex) {
  const reach = o.reach ?? 3.0, h0 = o.fascia - 0.15, h1 = 3.25, val = 0.45, c = (s0 + s1) / 2, r = new Rng(o.seed * 13);
  awning(k, f, s0 + 0.04, s1 - 0.04, h0, h1, reach, col, { stripe: o.stripe, val, arms: false, cheeks: true });
  if (k.near) {
    // Seams.
    k.use({ mat: 'fabric', tint: col, scale: 2, wear: 0.8 });
    for (let s = s0 + 1.2; s < s1 - 0.6; s += 1.2) k.quadT(k.p(f, s, h1 + 0.01, reach), k.p(f, s + 0.04, h1 + 0.01, reach), k.p(f, s + 0.04, h0 + 0.01, 0), k.p(f, s, h0 + 0.01, 0), [0, 1, 0]);
  }
  if (k.far) return;
  if (!o.noSign) {
    const lw = Math.min(s1 - s0 - 0.8, o.name.length * 0.3 + 0.4);
    k.sign(f, c - lw / 2, h1 - val + 0.08, c + lw / 2, h1 - 0.08, reach + 0.02, o.name, o.fg, 1.3, o.font ?? 'sans');
  }
  if (o.cheek) k.sign(across(f, s1 - 0.04, 0, reach, 1), 0.25, h1 - val + 0.08, reach - 0.25, h1 - 0.06, 0.02, o.cheek, o.fg, 1.2, o.font ?? 'sans');
  const post = paint('#2e2e30', { rough: 0.45, metal: 0.3 }), pd = reach - 0.08;
  k.use(post);
  for (const s of [s0 + 0.1, s1 - 0.1]) k.box(f, s - 0.05, 0, pd - 0.05, s + 0.05, h1, pd + 0.05, k.near ? 15 : 1);
  if (!k.near) return;
  k.box(f, s0 + 0.05, h1 - 0.1, pd - 0.04, s1 - 0.05, h1 - 0.02, pd + 0.04, 35);
  for (let i = 0; i <= 3; i++) { const s = s0 + 0.1 + ((s1 - s0 - 0.2) * i) / 3; k.stick(f, [s, h0 - 0.05, 0], [s, h1 - 0.08, pd], 0.025, 4); }
  // Low planter rail along the outer edge, open in the middle.
  if (o.terrace && o.seed % 2 === 1) {
    k.use(boards(joinery('#5a4a3e', 0.4))); k.box(f, s0 + 0.2, 0, pd - 0.3, s0 + 2.2, 0.5, pd, 31);
    for (let s = s0 + 0.5; s < s0 + 2.1; s += 0.45) { k.use(s > s0 + 1.2 ? M.leaf : M.leaf2); k.blob(k.p(f, s, 0.62, pd - 0.15), 0.26, 0.2, 0.2, 6, 0.5); }
  }
  // Festoon lights under the canopy.
  const n = 9;
  for (let i = 0; i < n; i++) {
    const s = s0 + 0.4 + ((s1 - s0 - 0.8) * i) / (n - 1), y = h1 - 0.12 - Math.sin((i / (n - 1)) * Math.PI) * 0.18;
    k.use(lamp(o.glow, 1.6, '#e8dcc0')); k.box(f, s - 0.04, y - 0.08, pd - 0.44, s + 0.04, y, pd - 0.36, 47);
  }
  k.light(k.p(f, c, h1 - 0.3, reach * 0.55), o.glow, 0.8 * (o.level ?? 1), 5.5);
  if (o.terrace) {
    const top = o.kind === 'seafood' || o.kind === 'tzechar' ? { mat: 'fabric' as const, tint: '#e6e0d4' as Hex, scale: 2 } : wood('#7a5a40');
    const seat = paint(o.seat ?? '#5a4a3a'), round = r.chance(0.5);
    table(k, f, s0 + 1.35, reach - 1.15, top, seat, M.iron, round, 0);
    if (o.seed % 3 !== 0) table(k, f, s1 - 1.35, reach - 1.2, top, seat, M.iron, round, 0);
    else potted(k, f, s1 - 0.6, 0, reach - 0.5, 1.2);
  }
}
