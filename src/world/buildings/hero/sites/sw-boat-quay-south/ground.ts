// Five-foot way, shopfronts and interiors.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroMat, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { ART } from './art';
import type { Hole, Kit } from './kit';
import type { Lot } from './lot';
import { boards, cloth, inner, joinery, lamp, M, paint, S, vary, weathered, wood } from './look';
import { across, archHead, awning, band, board, leaf, potted, variant } from './parts';
import { bulb, drum, fan, lantern, menu, pendant, stool, table } from './props';
import type { Chair, Fin } from './props';

export const FL = 0.2;

export interface Shop {
  /** `sign` is the fascia glow; 0 leaves the fascia bare. */ no: number; bg: Hex; sign?: number;
  top: number; fascia: number; recess: number;
  pier: HeroSurface; floor?: Hex; glow: Hex; kelvin: number; level?: number;
  room: HeroRoom; v: number;
  /** Model a furnished room this deep. */
  deep?: number; kind?: 'bistro' | 'fusion' | 'seafood' | 'lounge' | 'banquet' | 'bar';
  wall?: Hex; wallMat?: HeroMat; seat?: Hex; top2?: Hex; chair?: Chair;
  /** Atlas tile on the valance of an awning hung under the fascia. */
  valance?: string;
  /** Outdoor table setting. */
  cloth?: boolean; round?: boolean;
  front: 'open' | 'glass' | 'fold';
  frame?: Hex; awn?: Hex; reach?: number; scallop?: boolean;
  /** Colour of the fixture spilling onto the walkway. */
  live?: Hex; spill?: boolean; led?: Hex;
  /** Fittings hung under the arcade. */
  hang?: 'lantern' | 'pendant' | 'bulb';
  /** Tables set out in the five-foot way. */
  seats?: number; /** Photo menus as [tile, position along the front, height]. */ menus?: [string, number, number?][]; plant?: boolean;
  /** Width given to an arched stair door at the right of the shopfront. */
  stair?: number;
}

const mapped = (o: Shop, lit = 0.9): HeroWindow => ({ room: o.room, lit: lit * (o.level ?? 1), kelvin: o.kelvin, seed: variant(o.v, o.no), depth: 7, reflect: 0.12 });

/** Upright frame lying on a side wall of a room, facing inward. */
function sideFrame(f: HeroFrame, s: number, d0: number, d1: number, dir: number): HeroFrame {
  const P = (d: number): [number, number] => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
  return dir > 0 ? frameOn(P(d1), P(d0)) : frameOn(P(d0), P(d1));
}

type In = (m: HeroMat, c: Hex, g?: number) => HeroSurface;

function furnish(k: Kit, f: HeroFrame, a: number, b: number, e: number, ceil: number, o: Shop, I: In, fin: Fin) {
  const W = b - a, c = (a + b) / 2, lv = o.level ?? 1;
  const top = I('timber', o.top2 ?? '#7d5c42'), seat = I('fabric', o.seat ?? '#6e5a4a'), leg = I('paint', '#2f2c2a'), dark = I('timber', '#4a3628');
  const brass = { ...I('paint', '#a8844a', 0.1), metal: 0.6, rough: 0.4 };
  // On R, s runs from the back of the room to the front; on Lf the other way.
  const R = sideFrame(f, b, e, 0, -1), Lf = sideFrame(f, a, e, 0, 1), len = R.len;
  const B: HeroFrame = { ...f, o: [f.o[0] + f.n[0] * e, f.o[1] + f.n[1] * e] };
  const art = (name: string, g: HeroFrame, s: number, h: number, ht: number, glow = 0.12, frame: HeroSurface | null = dark, d = 0.03) => {
    const w = (ht * ART[name][4]) / 2;
    if (frame) { k.use(frame); k.box(g, s - w - 0.05, h - ht / 2 - 0.05, 0, s + w + 0.05, h + ht / 2 + 0.05, d, 61); }
    k.pic(name, g, s - w, h - ht / 2, s + w, h + ht / 2, d + 0.008, glow * lv, { indoor: 1, glowColor: glow > 0.3 ? '#ffffff' : o.glow });
  };
  const sconce = (g: HeroFrame, s: number, h = FL + 1.9) => {
    k.use(brass); k.box(g, s - 0.04, h - 0.12, 0, s + 0.04, h + 0.05, 0.1, 61);
    k.use({ ...lamp(o.glow, 1.1), indoor: 1 }); k.lathe2(g, s, 0.14, [[0.09, h], [0.06, h + 0.16]], 8);
    k.light(k.p(g, s, h + 0.1, 0.35), o.glow, 0.7 * lv, 2.4);
  };
  const pool = (s: number, q: number, g = 1.3) => k.light(k.p(f, s, ceil - 0.9, q), o.glow, g * 1.3 * lv, 4, [0, -1, 0], 1.25);
  const dado = (m: HeroSurface, ht = 1.0) => { for (const g of [R, Lf]) { k.use(m); k.rect(g, 0, FL, len, FL + ht, 0.015); k.use(dark); k.box(g, 0, FL + ht, 0, len, FL + ht + 0.05, 0.05, 49); } };
  /** Counter standing free of the wall behind frame g, with a back bar on that wall. */
  const bar = (g: HeroFrame, s0: number, s1: number, front: HeroSurface, topm: HeroSurface, gap = 0.8, back = true) => {
    k.use(front); k.box(g, s0, FL, gap, s1, FL + 1.05, gap + 0.5, 29);
    k.use(topm); k.box(g, s0 - 0.05, FL + 1.05, gap - 0.05, s1 + 0.05, FL + 1.1, gap + 0.6, 63);
    k.use({ ...lamp(o.glow, 0.7), indoor: 1 }); k.box(g, s0, FL + 1.0, gap + 0.5, s1, FL + 1.03, gap + 0.53, 33);
    k.use(I('paint', '#2a2a2c')); k.box(g, s0 + 0.3, FL + 1.1, gap + 0.1, s0 + 0.65, FL + 1.35, gap + 0.3, 31);
    if (back) {
      const ht = Math.min(1.1, (s1 - s0) / ART.bottles[4]);
      art('bottles', g, (s0 + s1) / 2, FL + 1.3 + ht / 2, ht, 0.5);
      k.use(dark); k.box(g, s0, FL, 0, s1, FL + 0.95, 0.35, 29);
      k.light(k.p(g, (s0 + s1) / 2, FL + 2.2, 0.6), o.glow, 0.9 * lv, 3.5);
    }
  };
  const bench = (g: HeroFrame, s0: number, s1: number, m: HeroSurface) => { k.use(m); k.box(g, s0, FL, 0, s1, FL + 0.45, 0.55, 29); k.box(g, s0, FL + 0.45, 0, s1, FL + 1.1, 0.16, 29); };
  const T = { fin, seed: o.no, kind: o.chair };
  /** Solid back wall with a doorway onto the mapped room beyond. */
  const rear = (x0: number, x1: number) => {
    k.use(I(o.wallMat ?? 'plaster', o.wall ?? '#b8a48c', 0.06)); k.wall(f, a, FL, b, ceil, e, [[x0, FL, x1, FL + 2.4]]);
    k.pane(f, x0, FL, x1, FL + 2.4, e - 0.05, { ...mapped(o, 0.7), reflect: 0 });
    k.use(dark); k.box(f, x0 - 0.08, FL + 2.4, e, x1 + 0.08, FL + 2.5, e + 0.08, 49);
  };

  switch (o.kind) {
    case 'bistro': {
      // The Rainbow Bistro: drinks fridge, service counter and a chalkboard.
      rear(b - 1.2, b - 0.2);
      dado(I('tile', '#c8d4d0', 0.08));
      bar(B, a + 0.2, b - 1.5, I('timber-painted', '#5a7a8a'), I('marble', '#d8d4cc'), 0.7);
      art('fridge', Lf, 1.0, FL + 1.0, 1.9, 0.6, I('paint', '#2a2a2c'), 0.5);
      art('chalk', R, len - 1.4, FL + 1.9, 0.8); art('poster', R, 1.2, FL + 1.8, 0.9);
      sconce(R, len / 2); sconce(Lf, len - 1.2);
      for (const q of [-1.0, -2.5]) { table(k, f, b - 1.0, q, FL, I('paint', '#d8d4cc'), seat, leg, { ...T, set: true }); pendant(k, f, b - 1.0, q, ceil, 0.7, o.glow, 0.18, I('paint', '#b8507a')); pool(b - 1.0, q); }
      return;
    }
    case 'fusion': {
      // Haldi Mexicana: tiled dado, neon, a bar across the back and a banquette.
      rear(b - 1.1, b - 0.15);
      for (const g of [R, Lf]) for (let s = 0; s + 1.8 <= len; s += 1.8) k.pic('tiles', g, s, FL, s + 1.8, FL + 0.9, 0.015, 0.1, { indoor: 1, glowColor: o.glow });
      bar(B, a + 0.15, b - 1.35, I('timber', '#6a3a24'), I('marble', '#3a3430'), 0.7);
      bench(Lf, 0.5, len - 1.6, I('fabric', '#8a3a2a'));
      art('neon', Lf, 1.9, FL + 2.3, 0.6, 0.9, null);
      art('art1', R, len - 1.3, FL + 1.9, 1.0, 0.14, brass); art('art2', R, 1.6, FL + 1.9, 1.1, 0.14, brass);
      sconce(R, len / 2 - 0.2); sconce(Lf, 0.6); sconce(Lf, 3.2);
      for (const q of [-1.1, -2.7]) {
        table(k, f, a + 1.05, q, FL, I('fabric', '#d8a830', 0.1), seat, leg, { ...T, a: Math.PI, skip: true, cloth: true, set: true });
        for (const [x, y] of [[-0.2, 0.5], [0.15, 0.7], [0, 0.9]]) bulb(k, f, a + 1.05 + x, q + x, ceil, y, '#ffa850', true);
        pool(a + 1.2, q, 1.5);
      }
      table(k, f, b - 0.8, -1.9, FL, top, seat, leg, { ...T, round: true, a: 1.57 });
      lantern(k, f, b - 0.8, -1.9, ceil, 0.6, '#ff8a30', 0.2, true); pool(b - 0.8, -1.9, 1.0);
      return;
    }
    case 'seafood': {
      // Marina Seafood House: cream cloths, lattice screens, lanterns and a live-seafood tank.
      rear(b - 1.4, b - 0.2);
      dado(I('plaster', '#cfc6b4', 0.08));
      for (const g of [R, Lf]) for (let s = 1.0; s < len - 0.6; s += 1.9) { art('lattice', g, s, FL + 1.85, 1.1, 0.3); if (s + 0.95 < len - 0.2) sconce(g, s + 0.95); }
      k.use(I('steel-brushed', '#9a9c9c')); k.box(f, a + 0.1, FL, e, a + 2.0, FL + 0.8, e + 0.7, 29);
      k.use(I('paint', '#1e3a58')); k.box(f, a + 0.1, FL + 0.8, e, a + 2.0, FL + 1.8, e + 0.7, 28);
      art('tank', f, a + 1.05, FL + 1.3, 0.92, 0.7, null, e + 0.7);
      k.light(k.p(f, a + 1.05, FL + 1.4, e + 1.2), '#80c0ff', 0.7, 3);
      for (let q = -1.0; q > e + 1.4; q -= 1.5) {
        for (const s of [a + 0.7, b - 0.7]) table(k, f, s, q, FL, I('fabric', '#d8ccb0', 0.1), seat, leg, { ...T, cloth: true, a: 1.57, set: q > -2 });
        lantern(k, f, c, q - 0.2, ceil, 0.45, '#ff6a00', 0.22, true); pool(c, q - 0.2, 1.4);
      }
      return;
    }
    case 'lounge': {
      // See Ya Tonight: a long bar down one wall and booths opposite.
      rear(a + 0.2, a + 1.3);
      dado(I('timber', '#3e2c22', 0.06), 1.1);
      bar(R, 0.4, len - 1.0, I('timber', '#5a3424'), { ...I('marble', '#2e2c2c'), rough: 0.3 }, 0.7);
      for (let s = 0.9; s < len - 1.2; s += 0.9) { stool(k, R, s, 1.6, FL, seat, leg); pendant(k, R, s, 1.05, ceil, 0.8, o.glow, 0.13, brass); }
      pool(b - 1.2, -1.6); pool(b - 1.2, -3.6, 1.0);
      bench(Lf, 0.4, 3.4, seat);
      for (const q of [-1.1, -2.6]) table(k, f, a + 1.0, q, FL, top, seat, leg, { ...T, round: true, a: Math.PI, skip: true });
      art('jharokha', Lf, 1.1, FL + 1.9, 1.0, 0.3, null); art('jharokha', Lf, 2.6, FL + 1.9, 1.0, 0.3, null);
      sconce(Lf, 1.85); art('art3', B, b - 1.3, FL + 1.9, 1.1, 0.14, brass);
      return;
    }
    case 'banquet': {
      // Taste of Seafood: round marble tables, orange and grey chairs, a sofa under a backlit mural.
      const marble = { ...I('marble', '#d6d3cc', 0.1), rough: 0.35 }, grey = I('fabric', '#5e5c5a');
      k.use(I('plaster', '#a89e92', 0.08)); k.rect(f, a, FL, b, ceil, e);
      art('mural', B, c, FL + 1.95, 1.3, 0.35, { ...lamp('#a8c8e8', 0.6, '#c8d4e0'), indoor: 1 });
      bench(B, a + 0.5, b - 0.5, I('fabric', '#cfc8bc', 0.1));
      for (const g of [R, Lf]) for (let s = 0.2; s + 2.4 < len; s += 2.8) { k.pic('slats', g, s, FL, s + 2.4, FL + 2.4, 0.015, 0.1, { indoor: 1, glowColor: o.glow }); sconce(g, s + 2.6); }
      for (const q of [-1.5, -3.9]) {
        table(k, f, c, q, FL, marble, seat, leg, { ...T, round: true, big: 0.75, lazy: true, seat2: grey });
        drum(k, f, c, q, ceil, 0.4, o.glow, 0.35); pool(c, q, 1.6);
      }
      return;
    }
    case 'bar': {
      // Exquisite: timber counters along both walls under shaded lamps, as in the operator's photos.
      rear(c - 0.6, c + 0.6);
      const oak = I('timber', '#a8703c', 0.1);
      for (const g of [R, Lf]) {
        k.use(oak); k.box(g, 0.6, FL + 1.05, 0, len - 0.4, FL + 1.11, 0.45, 63);
        for (let s = 1.0; s < len - 0.6; s += 0.85) {
          stool(k, g, s, 0.75, FL, seat, leg);
          if (Math.round(s / 0.85) % 2) { k.use(brass); k.post(g, s, 0.15, 0.015, FL + 1.11, FL + 1.4, 4, 0.015, false); k.use({ ...lamp(o.glow, 1.0), indoor: 1 }); k.lathe2(g, s, 0.15, [[0.12, FL + 1.38], [0.07, FL + 1.55]], 8); }
        }
        k.light(k.p(g, len * 0.6, FL + 1.8, 0.6), o.glow, 1.1 * lv, 3.5);
      }
      art('chalk', R, len - 1.6, FL + 2.2, 0.7); art('bottles', Lf, 2.0, FL + 2.2, 0.8, 0.5);
      for (const s of [a + 0.2, c + 0.8]) { k.use(dark); k.box(f, s, FL, e, s + W / 2 - 1.0, FL + 1.0, e + 0.4, 29); art('fridge', f, s + (W / 2 - 1.0) / 2, FL + 1.9, 1.4, 0.5, null); }
      pool(c, -1.5, 1.2); pool(c, -3.5, 0.9);
      return;
    }
  }
}

/** Arcade, shopfront and interior of one lot. */
export function shop(k: Kit, L: Lot, o: Shop) {
  const f = L.f, w = L.w, d = -o.recess, top = o.top, pw = 0.22, lv = o.level ?? 1, c = w / 2;
  const F = L.front(o.recess), fw = F.len, st = o.stair ?? 0, a = 0.2, b = fw - 0.2 - st, hd = FL + 2.55, ceil = top - 0.05;
  const frc = o.frame ?? '#3a332e', floor = o.floor ?? '#a0705c';
  if (!k.near) {
    k.use(o.pier);
    const q = k.far ? f : F;
    k.pane(q, 0, 0, q.len, top, 0, { ...mapped(o, 0.85), bars: [3, 1], frame: [0.12, 0.06], frameColor: o.pier.tint });
    k.rect(f, 0, top, w, o.fascia);
    if (!k.far) { k.cap(L.slice(0, o.recess), top, true); for (const s of [0, w - pw]) k.box(f, s, 0, -0.4, s + pw, top, 0, 13); }
  } else {
    const r = new Rng(o.no * 7);
    // Raised terracotta walkway behind a worn concrete kerb.
    k.use(S('terracotta-floor', floor, { wear: 0.6 + (o.no % 3) * 0.15, rough: 0.75 })); k.cap(L.slice(0, o.recess), FL);
    k.use(S('concrete', (['#9a958c', '#948f86', '#9e998f'] as Hex[])[o.no % 3], { wear: 1 }));
    k.soft(f, 0, -0.3, -0.02, w, FL, 0.14, 0.035, 29);
    if (o.no % 2 === 0) k.soft(f, c - 1.1, -0.3, 0.14, c + 1.1, FL * 0.5, 0.45, 0.02, 29);
    k.use({ mat: 'plaster', tint: (['#d4cec4', '#cfcac2', '#d6d0c4'] as Hex[])[o.no % 3], wear: 0.6 }); k.cap(L.slice(0, o.recess), top, true);
    k.use(o.pier);
    k.box(f, 0, top - 0.3, -0.3, w, o.fascia, 0, 35);
    // Cross beam on each party line.
    const G0 = L.skew(0);
    k.use(vary(o.pier, 0.97)); k.box(G0, -0.12, top - 0.25, d, 0.12, top, -0.3, 44);
    // End walls of the row are lined on the inside.
    if (o.no === 60 || o.no === 67) {
      const s = o.no === 60 ? 0.02 : w - 0.02, dir = o.no === 60 ? 1 : -1;
      k.use(o.pier); k.side(G0, s, d, -0.4, FL, top, dir);
    }
    for (const s of [0, w - pw]) {
      k.use(o.pier); k.bevel(f, s, FL, -0.42, s + pw, top - 0.3, 0, 0.04, 13); k.box(f, s, FL, -0.42, s + pw, top - 0.3, 0, 2);
      k.use(weathered(vary(o.pier, 0.92), 0.5)); k.soft(f, s, FL, -0.45, s + pw, FL + 0.4, 0.03, 0.02, 31);
      k.use(o.pier); k.soft(f, s, top - 0.4, -0.45, s + pw, top - 0.3, 0.03, 0.02, 47);
    }
    k.use(paint('#34425a')); k.rect(f, 0.03, 2.2, 0.2, 2.36, 0.012); k.sign(f, 0.05, 2.23, 0.18, 2.33, 0.025, String(o.no), '#e8e6e0', 0.2);
    // Fittings under the arcade, each throwing its own pool of light.
    const nl = o.hang === 'lantern' ? 4 : 2;
    for (let i = 0; i < nl; i++) {
      const s = (w * (i + 0.5)) / nl, q = d / 2 - 0.15;
      if (o.hang === 'lantern') lantern(k, f, s, -0.6, top, 0.25 + (i % 2) * 0.12);
      else if (o.hang === 'pendant') pendant(k, f, s, q, top, 0.45, o.glow, 0.2, M.iron, false);
      else if (o.hang === 'bulb') for (const [x, y] of [[-0.2, 0.4], [0.2, 0.55], [0, 0.7]]) bulb(k, f, s + x, q + x * 0.5, top, y);
      else { k.use(lamp(o.glow, 1.5)); k.lathe2(f, s, q, [[0.001, top - 0.04], [0.1, top - 0.03], [0.11, top]], 10); }
      if (i % (nl / 2) === 0) k.light(k.p(f, s + (nl > 2 ? w / 8 : 0), top - 0.9, q), o.hang === 'lantern' ? '#ff9a50' : o.glow, 1.2 * lv, 4.5, [0, -1, 0], 0.9);
    }
    if (o.led) { k.use(lamp(o.led, 2.2, '#8a8a90')); k.box(f, 0.2, top - 0.33, -0.02, w - 0.2, top - 0.3, 0.01, 33); k.light(k.p(f, c, o.fascia + 0.3, 0.6), o.led, 0.8, 4.5, [-f.n[0], 1, -f.n[1]], 1.2); }

    // Shopfront wall.
    const fr = o.front === 'glass' ? paint(frc, { rough: 0.55, metal: 0.25 }) : joinery(frc);
    const holes: Hole[] = [[a, FL, b, ceil]], door: Hole = [b + 0.3, FL, fw - 0.25, FL + 2.5];
    k.use(o.pier); k.wall(F, 0, FL, fw, top, 0, st ? [...holes, door] : holes);
    if (st) {
      const [x0, , x1, y1] = door, rr = (x1 - x0) / 2;
      k.use(o.pier); k.reveal(F, x0, FL, x1, y1 - rr, -0.5, 0); archHead(k, F, x0, x1, y1, -0.5, 0);
      band(k, F, x0 + rr, y1 - rr, rr, rr + 0.1, 0, 0.05);
      k.use(boards(joinery('#5a4a3e', 0.5))); k.rect(F, ...door, -0.5);
      k.use(M.steel); k.box(F, x1 - 0.2, FL + 1.0, -0.5, x1 - 0.1, FL + 1.05, -0.44, 61);
    }

    if (o.deep) {
      const G = L.skew(o.recess), e = -o.deep, ia = 0.2, ib = fw - 0.2 - st;
      const I: In = (m, col, g = 0.08) => inner(m, col, +(g * lv).toFixed(3), o.glow);
      const fin: Fin = (m) => ({ ...m, indoor: 1, glow: 0.08 * lv, glowColor: o.glow, wear: 0 });
      const pale = o.kind === 'banquet';
      // Fill falls off toward the back of the room.
      for (let i = 0; i < 3; i++) {
        const q1 = (e * i) / 3, q0 = (e * (i + 1)) / 3, fall = 0.8 - i * 0.28;
        k.use(I(o.wallMat ?? 'plaster', o.wall ?? '#b8a48c', 0.1 * fall)); k.side(G, ia, q0, q1, FL, ceil, 1); k.side(G, ib, q0, q1, FL, ceil, -1);
        k.use(I('timber', pale ? '#8a7460' : '#6e5440', 0.08 * fall)); k.floor(G, ia, q0, ib, q1, FL);
        k.use(I('plaster', pale ? '#d4d0c8' : '#8e8070', (pale ? 0.12 : 0.07) * fall)); k.floor(G, ia, q0, ib, q1, ceil, true);
      }
      k.use(pale ? I('plaster', '#d8d4cc', 0.1) : I('timber', '#4a3628', 0.05)); for (let q = -0.9; q > e + 0.4; q -= 1.3) k.box(G, ia, ceil - 0.14, q - 0.07, ib, ceil, q + 0.07, 35);
      furnish(k, G, ia, ib, e, ceil, o, I, fin);
      k.light(k.p(G, (ia + ib) / 2, ceil - 0.5, -1.0), o.glow, 0.6 * lv, 6);
    } else {
      // Recessed mapped room.
      const dep = 0.45;
      for (const [x0, y0, x1, y1] of holes) {
        k.use(fr); k.reveal(F, x0, y0, x1, y1, -dep, 0);
        k.pane(F, x0, y0, x1, y1, -dep, { ...mapped(o), reflect: o.front === 'glass' ? 0.22 : 0.05 });
      }
    }
    k.use(fr); k.box(F, a, hd, -0.06, b, hd + 0.12, 0.06, 49); k.box(F, a, ceil - 0.1, -0.06, b, ceil, 0.06, 33);
    for (const s of [a, b - 0.1]) k.box(F, s, FL, -0.06, s + 0.1, ceil, 0.06, 13);
    const m = (a + b) / 2;
    if (o.front === 'glass') {
      if (o.deep) { k.use(M.glass); k.rect(F, a, FL, b, ceil - 0.1, 0); }
      k.use(fr);
      for (const s of [m - 0.85, m, m + 0.85]) k.box(F, s - 0.03, FL, -0.05, s + 0.03, ceil, 0.05, 13);
      k.box(F, a, FL, -0.06, b, FL + 0.18, 0.06, 17);
      k.use(M.steel); for (const q of [-0.12, 0.12]) k.post(F, m + q, 0.12, 0.02, FL + 0.85, FL + 1.55, 6);
    } else {
      k.use(fr); for (let s = a + 0.9; s < b - 0.4; s += 0.95) k.bar(F, s, hd + 0.12, s, ceil - 0.1, 0.07, -0.04, 0.04);
      if (o.deep) { k.use(M.glass); k.rect(F, a, hd + 0.12, b, ceil - 0.1, 0); }
      if (o.front === 'fold') for (const [s, dir] of [[a + 0.14, 1], [b - 0.14, -1]]) for (let i = 0; i < 3; i++) {
        const g = across(F, s + dir * i * 0.09, 0.02, 0.55, dir); leaf(k, g, 0, FL, 0.55, hd, 0, fr, 0.16);
        k.use(fr); k.box(g, 0, FL, -0.02, 0.55, hd, 0, 2);
      }
    }
    if (o.no % 2) fan(k, F, a + 0.5, hd + 0.35, 0.06);
    // Fittings in the five-foot way, laid out along the skewed lot.
    const n = o.seats ?? 0;
    for (let i = 0; i < n; i++) {
      const s = n === 1 ? 1.3 + r.range(0, 0.3) : 1.15 + ((w - 2.5) * i) / (n - 1);
      table(k, G0, s, -1.2 + r.range(-0.12, 0.12), FL, o.top2 ? (o.cloth ? cloth(o.top2, 0.3) : paint(o.top2)) : wood('#6e5442'), paint(o.seat ?? '#4e4640', { rough: 0.75 }), M.iron, { round: o.round ?? o.no % 3 === 0, cloth: o.cloth, seed: o.no, kind: o.chair, set: true });
    }
    // Menus stand on the walkway, turned toward people coming up from the south.
    for (const [t, s, ht] of o.menus ?? []) menu(k, f, s, 0.85, 0, -1.0 + r.range(-0.2, 0.2), t, ht);
    if (o.plant) potted(k, G0, w - 0.7, FL, -0.8, 1.0, { tall: 1.15 });
    if (o.live) k.light(k.p(f, c, 2.2, 1.6), o.live, 1.1, 9, [f.n[0] * 0.5, -1, f.n[1] * 0.5], 1.3, true);
    else if (o.spill) k.spill(k.p(f, c, 2.6, 1.2), o.glow);
  }
  if (o.awn) {
    const y = top - 0.32, reach = o.reach ?? 1.3;
    awning(k, f, 0.12, w - 0.12, y, y - 0.35 - reach * 0.12, reach, o.awn, { val: o.valance ? 0.45 : 0.2, scallop: o.scallop, d0: 0.02, art: o.valance });
  }
  if (o.sign !== 0) board(k, f, 0.1, top - 0.28, w - 0.1, o.fascia - 0.06, 0, `f${o.no}`, o.bg, { glow: o.sign });
}
