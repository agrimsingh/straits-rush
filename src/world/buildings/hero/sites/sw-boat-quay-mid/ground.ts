// Five-foot way, shopfronts and dining rooms.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroModule, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { shift } from './kit';
import type { Kit } from './kit';
import { REC } from './lot';
import type { Lot } from './lot';
import { art, boards, inner, joinery, lamp, M, paint, S, weathered } from './look';
import { across, awning, signboard } from './parts';
import { chair, cctv, globe, lantern, menu, pendant, planter, setting, tableTop, tanks } from './props';
import { terrace } from './terrace';

export type Dine = 'chinese' | 'shandong' | 'tandoor' | 'lobby' | 'bar' | 'turkish' | 'indian' | 'seafood';

export interface Shop {
  /** Atlas region of the fascia sign and its width over height. */
  sign?: [string, number];
  bg: Hex;
  top: number; fascia: number;
  pier: HeroSurface; floor: Hex; glow: Hex; kelvin: number; level?: number;
  room: HeroRoom; seed: number;
  dine: Dine;
  wall: Hex; frame?: Hex;
  top2: Hex; kind?: 'cloth' | 'wood' | 'round'; over?: Hex; seat: Hex; tub?: boolean;
  /** Atlas region of the photo menu. */
  menu?: string; live?: boolean; spill?: boolean;
  /** Share of the front left glazed, from the left (negative: from the right). */
  glazed?: number;
  /** Height of a drop screen on the pergola. */
  screen?: number;
  /** Fabric of the pergola bay. */
  awn?: Hex;
  bunting?: boolean;
  /** Modest fascia sign. */
  small?: boolean;
  /** Canvas canopy on the facade. */
  canopy?: Hex;
  /** Short valance on the pergola. */
  valance?: Hex;
  /** Mixed chair colours. */
  seats?: Hex[];
  /** String lighting under the pergola. */
  lights?: 'festoon' | 'zigzag' | 'colour' | 'curtain' | 'pendant' | 'strip';
}

const FL = 0.12, DEEP = 6.5;
/** Aspect ratios of the artwork. */
const ASPECT: Record<string, number> = { scroll: 0.3, scroll2: 0.3, rug: 0.667, rug2: 0.667, ink: 2, mandala: 1, chalk: 1.333, fridge: 0.4, green: 1.5, pass: 2.4, iznik: 2, lattice: 1, w3: 4, w4: 4 };

/** Arcade and shopfront of one lot. */
export function shop(k: Kit, L: Lot, o: Shop) {
  const f = L.f, w = L.w, lv = o.level ?? 1, g = L.front(REC), gw = g.len;
  const pane: HeroWindow = { room: o.room, lit: 0.9 * lv, kelvin: o.kelvin, seed: o.seed * 17, depth: 7, reflect: 0.15, tint: '#8a8078' };
  const fr = joinery(o.frame ?? '#3a302a', 0.3);
  if (!k.near) {
    if (k.far) { k.pane(f, 0, 0, w, o.top, 0, { ...pane, bars: [3, 1], frame: [0.12, 0.05], frameColor: o.pier.tint }); k.use(o.pier); k.rect(f, 0, o.top, w, o.fascia); }
    else {
      k.pane(g, 0, 0, gw, o.top, 0, { ...pane, bars: [3, 1], frame: [0.1, 0.04], frameColor: '#4a4038' });
      k.use(o.pier); k.rect(f, 0, o.top - 0.2, w, o.fascia); k.cap(L.slice(0, REC), o.top - 0.2, true);
      for (const s of [0, w - 0.25]) k.box(f, s, 0, -0.4, s + 0.25, o.top - 0.2, 0, 13);
    }
  } else {
    // Arcade.
    const sk = L.sk;
    k.use(S('terracotta-floor', o.floor, { wear: 0.45, rough: 0.75 })); k.fineFloor(sk, 0, -REC, w, 0, FL, false, 1.0);
    k.use(S('granite', '#8c8880', { wear: 0.5, rough: 0.8 })); k.rect(f, 0, -0.3, w, FL);
    k.use(paint('#cfc8bc', { wear: 0.3, bounce: 0.35 })); k.fineFloor(sk, 0, -REC, w, -0.3, o.top, true, 1.0);
    k.use(o.pier); k.box(f, 0, o.top - 0.25, -0.35, w, o.fascia, 0, 35);
    // Cross beam over each party line.
    k.use(o.pier); k.box(sk, -0.1, o.top - 0.2, -REC, 0.1, o.top, -0.3, 44);
    for (const s of [0, w - 0.22]) {
      k.use(weathered(o.pier, 0.6)); k.bevel(f, s, FL, -0.4, s + 0.22, FL + 0.4, 0.03, 0.03, 29); k.box(f, s, FL, -0.4, s + 0.22, FL + 0.4, 0.03, 2);
      k.use(o.pier); k.bevel(f, s, FL + 0.4, -0.36, s + 0.22, o.top - 0.4, 0, 0.03, 13); k.box(f, s, FL + 0.4, -0.36, s + 0.22, o.top - 0.4, 0, 2);
      k.box(f, s, o.top - 0.4, -0.4, s + 0.22, o.top - 0.25, 0.03, 47);
    }
    // The ends of the row close against the neighbours.
    if (L.no === 68 || L.no === 75) {
      const sg = L.no === 68 ? 1 : -1, e = L.no === 68 ? 0.2 : w - 0.2;
      k.use(S('timber-painted', o.frame ?? '#5a3a2c', { wear: 0.35 })); k.side(sk, e, -REC, -0.3, FL, o.top, sg);
      if (o.menu) { const q = across(sk, e + sg * 0.02, -1.6, 0.9, sg); k.use(art(o.menu, 0.7)); k.rect(q, 0, 1.15, 0.9, 2.5, 0.01); }
    }
    k.use(paint('#34405a')); k.rect(f, 0.03, 2.35, 0.19, 2.51, 0.012); k.sign(f, 0.05, 2.38, 0.17, 2.48, 0.025, String(L.no), '#eeeeea', 0.2);
    for (const u of [0.3, 0.7]) {
      const [x, , z] = k.p(sk, w * u, 0, -1.1); k.use(lamp(o.glow, 1.4)); k.turn(x, z, [[0.001, o.top - 0.05], [0.1, o.top - 0.04], [0.11, o.top]], 8);
      k.light(k.p(sk, w * u, o.top - 0.25, -1.1), o.glow, 0.9 * lv, 4.2, [0, -1, 0], 1.0);
    }
    if (o.seed % 2) cctv(k, f, w - 0.5, o.top - 0.12, -0.5);

    // Shopfront.
    const a = Math.max(L.sL(REC), L.sL(REC + DEEP)) + 0.22 - L.sL(REC), b = Math.min(L.sR(REC), L.sR(REC + DEEP)) - 0.22 - L.sL(REC), hd = FL + 2.6, ceil = o.top - 0.08;
    k.use(o.pier); k.rect(g, 0, FL, a, o.top); k.rect(g, b, FL, gw, o.top); k.rect(g, a, ceil, b, o.top);
    k.use(fr); k.box(g, a, hd, -0.05, b, hd + 0.1, 0.06, 49); k.box(g, a, ceil - 0.08, -0.05, b, ceil, 0.06, 33);
    for (const s of [a, b - 0.08]) k.box(g, s, FL, -0.05, s + 0.08, ceil, 0.06, 13);
    dine(k, L, o, ceil);
    const n = 4, pw = (b - a) / n;
    k.use(M.glass); k.rect(g, a, hd + 0.1, b, ceil - 0.08, 0);
    k.use(fr); for (let i = 1; i < n; i++) k.bar(g, a + i * pw, hd + 0.1, a + i * pw, ceil - 0.08, 0.06, -0.04, 0.04);
    const gl = o.glazed ?? 0;
    if (gl) {
      const gwid = (b - a) * Math.abs(gl), g0 = gl > 0 ? a : b - gwid, g1 = g0 + gwid, m = Math.max(1, Math.round(gwid / 1.3));
      k.use(M.glass); k.rect(g, g0, FL + 0.35, g1, hd, -0.02);
      k.use(boards(fr)); k.box(g, g0, FL, -0.05, g1, FL + 0.35, 0.05, 19);
      k.use(fr); for (let i = 0; i <= m; i++) { const s = g0 + (gwid * i) / m; k.box(g, s - 0.04, FL + 0.35, -0.05, s + 0.04, hd, 0.04, 15); }
    }
    // Folding leaves stacked at the open jambs.
    for (const [s, dir] of [[a + 0.12, 1], [b - 0.12, -1]]) {
      if (gl * dir > 0) continue;
      for (let i = 0; i < 2; i++) {
        const q = across(g, s + dir * i * 0.07, -0.7 + i * 0.03, 0.65, dir);
        k.use(boards(fr)); k.box(q, 0, FL, -0.025, 0.65, FL + 0.8, 0.025, 31);
        k.use(fr); k.box(q, 0, hd - 0.08, -0.025, 0.65, hd, 0.025, 47); k.box(q, 0, FL + 0.8, -0.025, 0.07, hd - 0.08, 0.025, 15); k.box(q, 0.58, FL + 0.8, -0.025, 0.65, hd - 0.08, 0.025, 15);
      }
    }
    if (o.live || o.spill) k.spill(k.p(f, w / 2, 2.6, 0.6), o.glow, 0.8 * lv, 7, [f.n[0] * 0.5, -1, f.n[1] * 0.5], 0.85);
    furnish(k, L, o);
  }
  // Sign on the fascia.
  if (o.canopy) awning(k, f, 0.3, w - 0.3, o.top - (o.sign ? 0.3 : -0.1), o.top - (o.sign ? 0.75 : 0.55), 1.6, o.canopy, { val: 0.22, scallop: o.seed % 2 === 0, arms: !o.sign });
  if (o.sign && !k.far) {
    const [name, asp] = o.sign, y0 = o.canopy ? o.top - 0.25 : o.top - (o.small ? 0.3 : 0.5);
    const ht = Math.min(o.fascia - 0.05 - y0, o.small ? 0.62 : 0.95, (w - 0.6) / asp), half = (ht * asp) / 2;
    signboard(k, f, w / 2 - half, y0, w / 2 + half, y0 + ht, 0, name, o.bg, 1.3);
  }
  terrace(k, L.no, o);
}

/** Tables, menus and displays in the arcade. */
function furnish(k: Kit, L: Lot, o: Shop) {
  const f = L.sk, w = L.w, r = new Rng(o.seed * 13);
  const two = (s: number, d: number, c: Hex, kind: 'cloth' | 'wood', seat: Hex, v = 0) =>
    setting(k, f, s, FL, d, tableTop(k, c, kind, false, v), chair(k, seat, o.tub), 2, Math.PI / 2 + r.range(-0.1, 0.1), 0.58);
  switch (o.dine) {
    case 'chinese':
      two(1.4, -1.15, '#e0dcd2', 'cloth', '#7a3a30', 0);
      tanks(k, f, w - 1.3, FL, -2.3, 0);
      menu(k, f, w - 0.65, FL, -0.75, o.menu!, -0.35);
      break;
    case 'shandong':
      tanks(k, f, 1.4, FL, -2.3, 1);
      menu(k, f, 0.75, FL, -0.7, o.menu!, -0.4, true);
      two(w - 1.5, -1.15, '#dcd6ca', 'cloth', '#5e4a40', 2);
      break;
    case 'tandoor':
      two(1.5, -1.15, '#a88c50', 'cloth', '#3e3a38', 1);
      menu(k, f, w - 0.7, FL, -0.7, o.menu!, -0.3);
      planter(k, f, w - 1.5, FL, -1.5, 0.9);
      break;
    case 'lobby':
      planter(k, f, 0.6, FL, -1.4); planter(k, f, w - 0.6, FL, -1.4);
      break;
    case 'bar':
      two(1.6, -1.15, '#6e5038', 'wood', '#4f8a94', 2);
      planter(k, f, w - 0.6, FL, -1.3, 1.1);
      break;
    case 'turkish':
      two(1.4, -1.15, '#44708e', 'cloth', '#b08a48', 1);
      menu(k, f, w - 0.7, FL, -0.65, o.menu!, -0.45);
      break;
    case 'indian':
      menu(k, f, 0.7, FL, -0.7, o.menu!, 0.4, true);
      two(w - 1.4, -1.15, '#4a4038', 'wood', '#3e3c3a', 1);
      break;
    case 'seafood':
      tanks(k, f, w - 1.3, FL, -2.3, 1, 0, 3);
      menu(k, f, 0.7, FL, -0.7, o.menu!, 0.45);
      break;
  }
}

/** Furnished room behind an open front. */
function dine(k: Kit, L: Lot, o: Shop, ceil: number) {
  const f = L.sk, d = -REC, e = d - DEEP, lv = o.level ?? 1, r = new Rng(o.seed * 7), kind = o.dine;
  const a = Math.max(L.sL(REC), L.sL(REC + DEEP)) + 0.22, b = Math.min(L.sR(REC), L.sR(REC + DEEP)) - 0.22, c = (a + b) / 2, W = b - a;
  const I = (m: HeroMat, col: Hex, gl = 0.1): HeroSurface => ({ ...inner(m, col, gl * lv * 0.6, o.glow), indoor: 0.85, rough: 0.75 });
  const A = (name: string, gl = 0.25) => art(name, gl * lv, { indoor: 0.85, glowColor: o.glow, rough: 0.7 });
  const timber = I('timber', '#54402e', 0.08);
  const look: Record<Dine, [HeroMat, HeroMat, Hex, Hex, Hex]> = {
    chinese: ['plaster', 'granite', '#a89a88', '#6e3a2e', '#b0a494'], shandong: ['plaster', 'tile', '#b0a898', '#5a3a2c', '#b8b0a4'],
    tandoor: ['plaster-rough', 'terracotta-floor', '#8e6a54', '#5e3a34', '#6a5a4c'], lobby: ['plaster', 'timber', '#7a6450', '#5a4030', '#8a8078'],
    bar: ['plaster', 'concrete', '#8a847c', '#3e4446', '#5a5652'], turkish: ['plaster-rough', 'tile', '#9a8c7c', '#4a6e84', '#b0a494'],
    indian: ['brick', 'terracotta-floor', '#8e6a54', '#5e4434', '#6a5a4c'], seafood: ['plaster', 'granite', '#b4b0a8', '#3e5468', '#c0bab0'],
  };
  const [wm, fm, fc, dado, cc] = look[kind];
  k.use(I(wm, o.wall, 0.07));
  k.fine(f, a, FL, b, ceil, e, 0.9); k.fineSide(f, a, e, d, FL, ceil, 1, 0.9); k.fineSide(f, b, e, d, FL, ceil, -1, 0.9);
  k.use(I(fm, fc, 0.06)); k.fineFloor(f, a, e, b, d, FL, false, 0.9);
  k.use(I('plaster', cc, 0.08)); k.fineFloor(f, a, e, b, d, ceil, true, 1.1);
  if (kind !== 'lobby' && kind !== 'seafood') { k.use(timber); for (let q = d - 0.9; q > e + 0.4; q -= 1.4) k.box(f, a, ceil - 0.18, q - 0.08, b, ceil, q + 0.08, 35); }
  k.use(I(kind === 'turkish' ? 'tile' : 'timber-painted', dado, 0.08));
  k.side(f, a + 0.02, e, d - 0.7, FL, FL + 1.05, 1); k.side(f, b - 0.02, e, d - 0.7, FL, FL + 1.05, -1);

  const seat = chair(k, o.seat, o.tub, true);
  // Wall frames: `left` runs from the front inward, `right` from the back outward.
  const rear = shift(f, 0, e), left = across(f, a + 0.03, e, DEEP, 1), right = across(f, b - 0.03, e, DEEP, -1);
  const pool = (s: number, q: number, p = 1.5, h = FL + 2.05) => k.light(k.p(f, s, h, q), o.glow, p * lv, 3.6, [0, -1, 0], 1.15);
  const hang = (s: number, q: number, p = 1.5) => {
    if (kind === 'chinese' || kind === 'shandong') lantern(k, f, s, FL + 2.45, q, ceil);
    else if (kind === 'turkish') globe(k, f, s, FL + 2.35, q, ceil, r.pick(['#ffb060', '#ff8a60', '#ffd080'] as Hex[]), 0.12);
    else if (kind === 'lobby' || kind === 'seafood') globe(k, f, s, FL + 2.4, q, ceil, o.glow, 0.15);
    else pendant(k, f, s, FL + 2.2, q, ceil, kind === 'tandoor' ? '#8a6a40' : '#3a3430', o.glow);
    pool(s, q, p);
  };
  /** Framed picture centred at u. */
  const pic = (g: HeroFrame, name: string, u: number, y: number, ht: number, gl = 0.25, q = 0) => {
    const hw = (ht * (ASPECT[name] ?? 2)) / 2;
    k.use(timber); k.box(g, u - hw - 0.05, y - 0.05, q, u + hw + 0.05, y + ht + 0.05, q + 0.03, 60);
    k.use(A(name, gl)); k.rect(g, u - hw, y, u + hw, y + ht, q + 0.03);
  };
  const shelves = (g: HeroFrame, s0: number, s1: number, name: string, y = FL + 1.25, ht = 1.1) => {
    const n = Math.max(1, Math.round((s1 - s0) / (ht * 2)));
    k.use(A(name, 0.3)); for (let i = 0; i < n; i++) k.rect(g, s0 + ((s1 - s0) * i) / n, y, s0 + ((s1 - s0) * (i + 1)) / n, y + ht, 0.04);
    k.use(timber); for (const s of [s0 - 0.07, s1]) k.box(g, s, y - 0.05, 0, s + 0.07, y + ht + 0.05, 0.28, 61);
    for (const i of [0, 3]) { const h = y + (ht * i) / 3; k.box(g, s0, h, 0, s1, h + 0.04, 0.26, 49); }
    k.use({ ...lamp(o.glow, 1.0), indoor: 0.8 }); k.box(g, s0, y + ht - 0.03, 0.15, s1, y + ht, 0.2, 33);
  };
  const counter = (s0: number, s1: number, q: number, col: Hex) => {
    k.use(I('timber-painted', col, 0.1)); k.box(f, s0, FL, q - 0.6, s1, FL + 1.02, q, 13);
    k.use(I('marble', '#c0b8ac', 0.1)); k.box(f, s0 - 0.05, FL + 1.02, q - 0.65, s1 + 0.05, FL + 1.08, q + 0.1, 63);
    k.use({ ...lamp(o.glow, 0.8), indoor: 0.8 }); k.box(f, s0, FL + 0.96, q, s1, FL + 1.0, q + 0.03, 33);
    k.use(I('paint', '#d8d2c6')); for (let i = 0; i < 3; i++) k.post(f, s0 + 0.3 + i * 0.4 + r.range(0, 0.15), q - 0.25, 0.11, FL + 1.08, FL + 1.12 + r.range(0.04, 0.16), 7);
  };
  const bench = (s: number, dir: number, q0: number, q1: number, col: Hex) => {
    const X = (t: number) => s + dir * t, lo = (t0: number, t1: number) => Math.min(X(t0), X(t1)), hi = (t0: number, t1: number) => Math.max(X(t0), X(t1));
    k.use(I('fabric', col, 0.1)); k.box(f, lo(0, 0.5), FL, q0, hi(0, 0.5), FL + 0.45, q1, 31); k.box(f, lo(0, 0.14), FL + 0.45, q0, hi(0, 0.14), FL + 1.05, q1, 31);
  };
  /** Booths along one wall. */
  const booths = (side: number, q0: number, q1: number, col: Hex, top: HeroModule, pitch = 1.45) => {
    const s = side > 0 ? a : b;
    bench(s, side, q0, q1, col);
    let i = 0;
    for (let q = q1 - 0.6; q > q0 + 0.3; q -= pitch, i++) {
      k.place(top, f, s + side * 0.95, FL, q, r.range(-0.04, 0.04));
      k.place(seat, f, s + side * (1.58 + r.range(0, 0.06)), FL, q + r.range(-0.05, 0.05), side * Math.PI / 2 + r.range(-0.15, 0.15));
      if (i % 2 === 0) hang(s + side * 1.0, q - 0.3);
    }
  };
  const fridge = (s: number, q: number) => { k.use(I('paint', '#2a2a2a')); k.box(f, s, FL, q, s + 0.75, FL + 1.95, q + 0.6, 28); k.use(art('fridge', 0.5, { indoor: 0.85, glowColor: '#e8f0ff' })); k.rect(f, s, FL, s + 0.75, FL + 1.95, q + 0.6); };
  const back = (name: string, u: number, y: number, ht: number, asp: number, gl = 0.6) => { k.use(A(name, gl)); k.rect(f, u - (ht * asp) / 2, y, u + (ht * asp) / 2, y + ht, e + 0.03); };

  if (kind === 'chinese') {
    const top = tableTop(k, o.top2, 'round', true);
    for (const [s, q] of [[a + 1.3, d - 1.8], [b - 1.3, d - 3.7]]) { setting(k, f, s, FL, q, top, seat, 4, r.range(0, 1), 0.82); hang(s, q, 1.8); }
    counter(b - 1.7, b - 0.1, e + 1.2, '#6e3a2e');
    shelves(rear, b - 1.8, b - 0.2, 'shelf1');
    pic(rear, 'scroll', a + 0.45, FL + 1.1, 1.4); pic(rear, 'ink', a + 1.55, FL + 1.5, 0.7); pic(rear, 'scroll2', a + 2.65, FL + 1.1, 1.4);
    pic(left, 'ink', 2.6, FL + 1.5, 0.8); pic(left, 'lattice', 4.6, FL + 1.3, 1.2, 0.4); pic(right, 'lattice', 3.6, FL + 1.3, 1.2, 0.4);
    back('w1', a + 1.55, FL + 2.65, 0.45, 4);
  } else if (kind === 'shandong') {
    const top = tableTop(k, '#dcd6ca', 'round', true), sq = tableTop(k, '#e0dcd2', 'cloth', true, 0, '#8a3a30');
    setting(k, f, b - 1.3, FL, d - 1.9, top, seat, 4, 0.4, 0.82); hang(b - 1.3, d - 1.9, 1.8);
    for (const q of [d - 3.3, d - 4.6]) { setting(k, f, a + 1.0, FL, q, sq, seat, 2, Math.PI / 2); }
    hang(a + 1.0, d - 4.0);
    counter(b - 2.2, b - 0.1, e + 1.2, '#5a3a2c');
    pic(rear, 'pass', b - 1.25, FL + 1.25, 0.9, 0.3); back('w1', c, FL + 2.4, 0.7, 4);
    fridge(a + 0.15, e + 0.05);
    pic(left, 'scroll2', 1.5, FL + 1.2, 1.4); pic(left, 'ink', 3.0, FL + 1.5, 0.8); pic(right, 'ink', 4.2, FL + 1.5, 0.8);
  } else if (kind === 'tandoor') {
    const top = tableTop(k, '#a88c50', 'cloth', true, 1, '#3a3040');
    booths(1, e + 1.8, d - 0.9, '#6a3a40', top);
    setting(k, f, b - 1.1, FL, d - 1.8, top, seat, 2, Math.PI / 2); setting(k, f, b - 1.1, FL, d - 3.3, top, seat, 2, Math.PI / 2); hang(b - 1.1, d - 2.5);
    counter(a + 1.2, b - 0.2, e + 1.1, '#5e3a34');
    shelves(rear, a + 1.3, b - 0.3, 'shelf2');
    pic(left, 'mandala', 2.0, FL + 1.4, 0.9); pic(left, 'rug', 3.6, FL + 1.3, 1.2); pic(right, 'rug2', 3.5, FL + 1.3, 1.3); pic(right, 'mandala', 5.0, FL + 1.4, 0.9);
  } else if (kind === 'lobby') {
    // Reception under a planted wall.
    counter(a + 0.8, b - 0.8, e + 1.6, '#5a4030');
    back('green', c, FL + 0.9, Math.min(2.2, (W - 0.6) / 1.5), 1.5, 0.4);
    k.use(I('timber', '#6a4e38', 0.1));
    for (let q = e + 0.5; q < d - 0.8; q += 0.35) k.box(f, a, FL, q, a + 0.06, ceil, q + 0.1, 11);
    const top = tableTop(k, '#4a3a30', 'wood', true, 2);
    bench(b, -1, d - 3.6, d - 1.2, '#5a4a5a');
    k.place(top, f, b - 1.1, FL, d - 2.4); k.place(seat, f, b - 1.9, FL, d - 2.2, -Math.PI / 2 + 0.3);
    hang(b - 1.1, d - 2.4); hang(c - 0.7, e + 1.4); hang(c + 0.7, e + 1.4, 1.2);
    k.use({ ...lamp(o.glow, 0.9), indoor: 0.8 }); k.box(f, b - 0.1, ceil - 0.06, e + 0.3, b - 0.04, ceil - 0.02, d - 0.5, 37);
  } else if (kind === 'bar') {
    const top = tableTop(k, '#6e5038', 'wood', true, 2);
    booths(-1, e + 1.8, d - 1.0, '#3e5a5e', top, 1.6);
    counter(a + 0.2, b - 0.6, e + 1.1, '#3e4446');
    shelves(rear, a + 0.4, b - 0.8, 'shelf0');
    pic(right, 'chalk', 3.5, FL + 1.4, 0.9); pic(left, 'rug2', 2.5, FL + 1.3, 1.2);
    setting(k, f, a + 1.1, FL, d - 2.4, top, seat, 2, Math.PI / 2); hang(a + 1.1, d - 2.4, 1.2);
  } else if (kind === 'turkish') {
    const top = tableTop(k, '#7a5a40', 'wood', true, 1);
    booths(1, e + 1.9, d - 0.9, '#8a4e3a', top); booths(-1, e + 1.9, d - 0.9, '#8a4e3a', top);
    for (const u of [1.8, 3.2]) { pic(left, 'iznik', u + 0.3, FL + 1.5, 0.6); pic(right, 'rug', u + 1.2, FL + 1.35, 1.2); }
    counter(a + 0.4, b - 0.4, e + 1.2, '#5a3e2c');
    shelves(rear, a + 0.6, b - 0.6, 'shelf2', FL + 1.2, 1.0); back('w2', c, FL + 2.35, 0.75, 4);
    k.use(A('rug', 0.1)); k.floor(f, c - 0.5, e + 2.4, c + 0.5, e + 3.9, FL + 0.015);
  } else if (kind === 'indian') {
    const top = tableTop(k, '#6e5038', 'wood', true, 0);
    booths(-1, e + 0.8, d - 0.9, '#6a5a3a', top, 1.6);
    setting(k, f, a + 1.0, FL, d - 1.7, top, seat, 2, Math.PI / 2); hang(a + 1.0, d - 1.7);
    // Bar along the left wall.
    k.use(I('timber-painted', '#4a3a2e')); k.box(f, a + 0.8, FL, e + 0.5, a + 1.3, FL + 1.05, d - 3.0, 31);
    k.use(I('timber', '#7a5a40')); k.box(f, a + 0.75, FL + 1.05, e + 0.45, a + 1.45, FL + 1.11, d - 2.95, 63);
    shelves(left, 3.2, 6.0, 'shelf0');
    for (let q = e + 0.9; q < d - 3.1; q += 0.8) { k.use(I('fabric', '#7a4a36')); k.post(f, a + 1.7, q, 0.17, FL + 0.72, FL + 0.78, 8); k.use(I('paint', '#2e2c2a')); k.post(f, a + 1.7, q, 0.03, FL, FL + 0.72, 4, 0.03, false); }
    hang(a + 1.2, e + 2.0, 1.3);
    pic(rear, 'chalk', b - 1.5, FL + 1.5, 1.0, 0.35); pic(right, 'mandala', 3.0, FL + 1.4, 0.9); pic(left, 'w4', 1.6, FL + 1.7, 0.45, 0.5);
  } else {
    const top = tableTop(k, o.top2, 'round', true);
    for (const [s, q] of [[a + 1.3, d - 1.8], [b - 1.3, d - 3.8]]) { setting(k, f, s, FL, q, top, seat, 4, r.range(0, 1), 0.82); hang(s, q, 1.8); }
    counter(a + 0.2, a + 2.4, e + 1.1, '#3e5468');
    pic(rear, 'pass', a + 1.3, FL + 1.25, 0.9, 0.3); back('w3', c, FL + 2.4, 0.7, 4);
    fridge(b - 0.95, e + 0.05);
    pic(left, 'ink', 3.4, FL + 1.5, 0.8); pic(right, 'w3', 4.8, FL + 1.8, 0.5, 0.5);
  }
  // A little general fill so the depth of the room stays readable.
  k.light(k.p(f, c, ceil - 0.6, d - 2.0), o.glow, 0.6 * lv, 6);
  k.light(k.p(f, c, ceil - 0.6, e + 1.8), o.glow, 0.6 * lv, 5);
}
