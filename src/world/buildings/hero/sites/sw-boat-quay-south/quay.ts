// Riverside dining terraces under a steel pergola, on the upper paving across the walkway from 60-67.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';
import { cloth, lamp, M, paint, S, wood } from './look';
import { across, board, out } from './parts';
import { bulb, lantern, menu, pendant, table } from './props';
import type { Chair } from './props';

/** Edge of the upper paving as [z, x], every 4 m from z -492. The lower walk and its steps lie beyond it. */
const EDGE = [-399.86, -400.07, -400.27, -400.42, -400.47, -400.37, -400.12, -399.76, -399.32, -398.85, -398.36, -397.87];
function edge(z: number, inset: number): Vec2 {
  const u = (-492 - z) / 4, i = Math.max(0, Math.min(EDGE.length - 2, Math.floor(u)));
  return [EDGE[i] + (EDGE[i + 1] - EDGE[i]) * (u - i) - inset, z];
}
const FLR = 0.2;

interface Bay {
  z: number; /** End of the last bay in a run. */ end?: number; d?: number; h: number; art: string; bg: Hex;
  top: Hex; seat: Hex; glow: Hex; timber?: boolean; kind?: Chair;
  /** Drop of a roller screen on the river side. */ blind?: number; screen?: Hex;
  lamps?: 'lantern' | 'bulb'; led?: Hex; menu?: [string, number, number?]; live?: Hex; spill?: boolean;
  /** Table positions as shares of the bay, chosen clear of the planting. */ at?: number[];
}
interface Run { inset: number; d: number; bays: Bay[] }
// Decks stand inland of the shrubs along the edge. Runs stop short of the lamp posts, the sea almond and the bench.
const RUNS: Run[] = [
  { inset: 1.3, d: 3.2, bays: [
    { z: -494.8, end: -500.5, h: 3.7, art: 'f60', bg: '#e8e4e0', top: '#a8403a', seat: '#4a4644', glow: '#ffc080', kind: 'tub', lamps: 'bulb', led: '#ffc040', menu: ['mgrid', 1.4, 0.75], at: [0.2, 0.5, 0.8] },
  ] },
  { inset: 1.55, d: 2.2, bays: [
    { z: -502.2, h: 3.95, art: 'f61', bg: '#1c1c1e', top: '#3a3634', seat: '#a8a49c', glow: '#ffc080', lamps: 'bulb', led: '#3a40ff', menu: ['msea', 1.6, 0.8], live: '#5a50ff', at: [0.3, 0.72] },
    { z: -507.4, d: 3.0, h: 3.7, art: 'f62', bg: '#3a9cc8', top: '#d0c6b0', seat: '#4e6e6a', glow: '#ffb870', lamps: 'lantern', at: [0.36, 0.76] },
    { z: -512.6, end: -518.3, d: 3.3, h: 4.15, art: 'f64', bg: '#e8e6e0', top: '#7a5c44', seat: '#9a7250', glow: '#ffd0a0', timber: true, kind: 'slat', blind: 2.2, menu: ['mhappy', 1.7], spill: true, at: [0.18, 0.5, 0.82] },
  ] },
  { inset: 1.4, d: 3.3, bays: [
    { z: -523.3, h: 4.0, art: 'f66', bg: '#e8e4dc', top: '#c8c0b4', seat: '#7a4e54', glow: '#ffc080', kind: 'tub', blind: 1.0, screen: '#5a5c60', spill: true },
    { z: -527.3, end: -531.3, h: 3.75, art: 'f67', bg: '#a8302a', top: '#7a5c44', seat: '#5a4a40', glow: '#ffc890', timber: true, lamps: 'lantern', menu: ['mind', 1.6] },
  ] },
];

const steel = paint('#3a3b3e', { rough: 0.6, metal: 0.35, wear: 0.5 });

/** Hanging fabric screen with soft folds and a weighted hem. */
function screen(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, drop: number, d: number, col: Hex, seed: number) {
  const r = new Rng(seed), ph = r.range(0, 6), W = s1 - s0, n = Math.round(W / 0.7);
  if (!k.near) { k.use(cloth(col, 0.6)); k.sheet(f, [s0, top - drop, d], [s1, top - drop, d], [s1, top, d], [s0, top, d], out(f)); return; }
  const P = (u: number, v: number): Vec3 => {
    const e = Math.sin(u * Math.PI), fold = Math.sin(u * n * 6.283 + ph) * 0.6 + Math.sin(u * n * 2.7 + ph * 2) * 0.4;
    return [s0 + W * u, top - drop * (1 - v) - 0.04 * e * (1 - v), d + (1 - v * 0.8) * (0.035 * fold + 0.08 * e * Math.sin(v * Math.PI * 0.9 + 0.2))];
  };
  k.use(cloth(col, 0.6)); k.grid(f, n * 4, 3, (u, v) => P(u, 0.05 + v * 0.95), out(f), true);
  k.use(cloth(shadeHex(col, 0.82), 0.9)); k.grid(f, n * 4, 1, (u, v) => P(u, v * 0.05), out(f), true);
  for (const [a, b] of [[0, 0.015], [0.985, 1]]) k.grid(f, 1, 3, (u, v) => { const p = P(a + (b - a) * u, v); return [p[0], p[1], p[2] + 0.012]; }, out(f));
  k.use(M.steel); k.stick(f, [s0, top + 0.03, d], [s1, top + 0.03, d], 0.05, 6);
}

function bay(k: Kit, R: Run, o: Bay, i: number, seed: number) {
  const last = o.end !== undefined, D = o.d ?? R.d, f = frameOn(edge(o.z, R.inset), edge(o.end ?? R.bays[i + 1].z, R.inset)), w = f.len;
  const P = (s: number): Vec2 => [f.o[0] + f.t[0] * s - f.n[0] * D, f.o[1] + f.t[1] * s - f.n[1] * D];
  const back = frameOn(P(w), P(0)), h = o.h, rise = 0.25, hi = h + rise, Y = (d: number) => h - (rise * d) / D, c = w / 2;
  const col = shadeHex('#3c3e42', 0.94 + (seed % 3) * 0.06), beam = h - 0.55;

  // Low deck bedded into the paving, with a step on the walkway side.
  k.use(S('timber', '#6e5e50', { wear: 0.7, rough: 0.8 })); k.box(f, 0, -0.15, -D, w, FLR, 0, k.far ? 17 : 31);
  if (k.near && D > 2.4) { k.use(S('timber', '#5e5046', { wear: 0.8, rough: 0.8 })); k.box(f, c - 0.7, -0.15, -D - 0.3, c + 0.7, FLR / 2, -D, 30); }

  // Retractable fabric roof hanging in scallops between the carriers.
  const n = Math.round(w / 0.6), p = w / n, sag = (u: number) => Math.sin(((u * n) % 1) * Math.PI);
  k.use(cloth(col, 0.7));
  if (k.near) {
    k.grid(f, n * 3, 1, (u, v) => [u * w, Y(-D * v) - 0.12 * sag(u), -D * v], [0, 1, 0], true);
    k.use(cloth(shadeHex(col, 1.15), 0.8));
    k.grid(f, n * 3, 1, (u, v) => [u * w, h - (1 - v) * (0.14 + 0.12 * sag(u)), 0.02 + (1 - v) * 0.02 * sag(u)], out(f), true);
  } else k.sheet(f, [0, h, 0], [w, h, 0], [w, hi, -D], [0, hi, -D]);

  // Slim steel posts and beams. Each bay has its own frame, so roof heights can step.
  k.use(steel);
  const t = k.near ? 0.045 : 0.06;
  for (const s of [0.08, w - 0.08]) for (const d of [-0.08, -D + 0.08]) {
    if (k.far && s > 1 && !last) continue;
    k.box(f, s - t, 0, d - t, s + t, Y(d), d + t, k.far ? 5 : 15);
  }
  if (k.far) return;
  for (const d of [-0.08, -D + 0.08]) {
    k.box(f, 0, beam, d - 0.035, w, beam + 0.1, d + 0.035, 51);
    if (k.near && d < -1) k.box(f, 0, Y(d) - 0.24, d - 0.04, w, Y(d) - 0.13, d + 0.04, 51);
  }
  if (o.blind) screen(k, f, 0.2, w - 0.2, beam, o.blind, -0.14, o.screen ?? '#c8c4ba', seed);

  // Name over the entrance from the walkway.
  const sw = Math.min(w - 1.0, 3.0), so = { t: 0.06, glow: 0.9 };
  board(k, back, c - sw / 2, beam - 0.2, c + sw / 2, beam + 0.4, 0.04, o.art, o.bg, so);
  // A dark fascia band carries the name toward the river.
  k.use(steel); k.box(f, 0, beam, -0.1, w, h - 0.12, -0.02, 51);
  board(k, f, c - sw / 2, beam + 0.02, c + sw / 2, h - 0.14, -0.02, o.art, o.bg, { t: 0.03, glow: 0.8 });
  if (!k.near) { k.use(paint(o.seat)); k.box(f, 0.6, FLR + 0.45, -D / 2 - 0.35, w - 0.6, FLR + 0.76, -D / 2 + 0.35, 19); return; }

  k.use(steel);
  for (let j = 0; j <= n; j++) { const s = Math.min(w - 0.04, Math.max(0.04, j * p)); k.stick(f, [s, h, 0], [s, hi, -D], 0.022, 3); }
  for (const s of [0.08, w - 0.08]) k.box(f, s - 0.035, beam, -D + 0.12, s + 0.035, beam + 0.1, -0.12, 60);
  const d = -D / 2 - 0.12;
  k.box(f, 0.1, beam + 0.02, d - 0.025, w - 0.1, beam + 0.08, d + 0.025, 35);
  // Low rail on the river side.
  k.box(f, 0.1, FLR + 0.9, -0.1, w - 0.1, FLR + 0.94, -0.06, 51);
  k.box(f, 0.1, FLR + 0.5, -0.09, w - 0.1, FLR + 0.53, -0.07, 3);
  if (o.led) {
    k.use(lamp(o.led, 2.4, '#8a8a90'));
    k.box(f, 0.1, beam - 0.03, -D + 0.1, w - 0.1, beam, -D + 0.13, 34);
    k.box(f, 0.02, FLR + 0.3, -D + 0.06, 0.035, beam, -D + 0.1, 4);
    k.box(f, 0.06, FLR + 0.3, -D + 0.02, 0.1, beam, -D + 0.035, 2);
  }

  const top = o.timber ? wood(o.top) : cloth(o.top, 0.3), seat = paint(o.seat, { rough: 0.78 });
  for (const u of o.at ?? [0.27, 0.73]) {
    const s = w * u;
    table(k, f, s, d, FLR, top, seat, M.iron, { cloth: !o.timber, seed, kind: o.kind, set: true, a: D > 2.9 ? 1.57 : 0 });
    if (o.lamps === 'lantern') lantern(k, f, s, d, beam, 0.35);
    else if (o.lamps === 'bulb') for (const [x, q] of [[-0.15, 0.4], [0.12, 0.55], [0, 0.7]]) bulb(k, f, s + x, d + x, beam, q);
    else pendant(k, f, s, d, beam, 0.4, o.glow, 0.17, M.iron, false);
  }
  if (o.lamps === 'lantern') for (let s = 0.6; s < w - 0.4; s += 1.1) lantern(k, f, s, -D + 0.1, beam, 0.12, '#ff6a00', 0.13);
  if (o.menu) menu(k, f, w * (o.menu[2] ?? 0.15), -D - 0.4, 0, Math.PI + 0.6, o.menu[0], o.menu[1]);
  if (last) board(k, across(f, w, -D, D, 1), 0.2, beam - 0.15, D - 0.2, beam + 0.35, 0, o.art, o.bg, so);

  k.light(k.p(f, c, beam - 0.7, d), o.glow, 1.6, 6, [0, -1, 0], 1.35);
  if (o.led) k.light(k.p(f, c, beam - 0.3, -D - 0.4), o.led, 0.9, 4);
  if (o.live) k.light(k.p(f, w - 1.0, 2.4, -D - 0.6), o.live, 1.3, 8, undefined, undefined, true);
  if (o.spill) k.spill(k.p(f, c, 2.6, -D - 0.6), o.glow, 1.2, 8);
}

export function quay(k: Kit) { RUNS.forEach((R, j) => R.bays.forEach((o, i) => bay(k, R, o, i, 90 + j * 5 + i))); }
