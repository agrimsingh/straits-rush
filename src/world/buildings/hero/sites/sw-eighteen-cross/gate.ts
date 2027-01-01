// The wide drop-off bay under the west tower block: eight timber petals of four strips each.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { PIER, windowAt } from './clad';
import { nrm, profN, roll } from './kit';
import type { Hole, Kit } from './kit';
import { LAY } from './layout';
import * as L from './look';
import { lit } from './skin';
import { HI, TOP } from './plan';
import { Sheet, arcV, clamp01, even, steps } from './stripes';
import type { Stripes } from './stripes';
import { TUNE } from './tune';

export const GATE_SOF = 4.0, GATE_BACK = 8;
const R = 3.0, N = 8, T0 = 7.1, T1 = 12.0, TIPW = 0.08, OUT = 0.08;

const WEB: HeroSurface = { ...L.GREEN, tint: '#3c403a', glow: TUNE.gate * 0.2, glowColor: TUNE.wash, wash: [L.GY + GATE_SOF, 3.2] };
const SEAMS: Stripes = { base: { mat: 'timber', tint: '#a48e76', rough: 0.55, detail: 0.6, weather: 0.3, glow: TUNE.gate, glowColor: TUNE.wash, wash: [L.GY + GATE_SOF, 3.4] }, k: 0.86 };

/** Half width of a petal: a long concave point. */
const half = (h: number, p: number) => TIPW + (p / 2 - 0.2 - TIPW) * (1 - clamp01((h - T0) / (T1 - T0))) ** 1.3;

export function gate(k: Kit, f: HeroFrame, s: number, w: number) {
  const a = s + PIER, c = s + w - PIER, p = (c - a) / N, c0 = (a + c) / 2, q = p / 4;
  const win: Hole = [a + 0.3, HI[0], c - 0.3, HI[1]];
  const glass = L.glass(61, 0, { tint: '#4a6670', blind: 0.3 });
  if (k.far) {
    k.use(L.WOOD_FAR).rect(f, s, GATE_SOF, s + w, 8.5); k.use(L.GREEN_FAR).wall(f, s, 8.5, s + w, TOP, 0, [win]);
    k.pane(f, win[0], win[1], win[2], win[3], 0, { ...glass, bars: [N, 1], frameColor: '#2f3233' });
    return;
  }
  const prof = roll(GATE_SOF, R, -GATE_BACK, T1, k.near ? 14 : 3, steps(T0, T1, k.near ? 12 : 3).slice(0, -1)), V = arcV(prof);
  const upper: Stripes = { base: { ...SEAMS.base, mat: 'paint', glow: TUNE.gate * 0.12, wash: undefined, detail: 0.1 }, k: L.GAP };
  if (!k.near) {
    even(k, f, SEAMS, 0.88, prof, a, a, c, q);
    for (let i = 0; i <= N; i++) { const x = a + i * p; k.use(WEB).band(f, prof, (j) => { const g = p / 2 - half(prof[j][1], p); return [Math.max(a, x - g), Math.min(c, x + g)]; }, 0.05); }
    even(k, f, upper, (2 * TIPW) / p, [[0, T1], [0, HI[0]]], a, a, c, p, 0.05); even(k, f, upper, (2 * TIPW) / p, [[0, HI[1]], [0, TOP]], a, a, c, p, 0.05);
    k.pane(f, win[0], win[1], win[2], win[3], 0.05, { ...glass, bars: [N, 1], frameColor: '#2f3233' });
    return;
  }
  // four strips to a petal, each gently crowned, with dark seams drawn between them
  const [tw, v0, v1] = LAY.PETALS, surf = lit('petals', TUNE.gate * 1.5, TUNE.wash, { mat: 'timber', tint: '#a48e76' }), sheet = new Sheet();
  for (let j = 0; j < N * 4; j++) {
    const x = a + j * q, c1 = a + (Math.floor(j / 4) + 0.5) * p, inner = Math.max(0, Math.min(Math.abs(x - c1), Math.abs(x + q - c1)));
    let rows = prof.length; while (rows > 2 && half(prof[rows - 1][1], p) < inner) rows--;
    rows = Math.min(prof.length, rows + 1);
    sheet.patch(rows, 5, (r, col) => {
      const t = [0, 0.08, 0.5, 0.92, 1][col], off = [0, 0.01, 0.04, 0.01, 0][col], lean = [-0.4, -0.4, 0, 0.4, 0.4][col];
      const [nd, nh] = profN(prof, r), n: Vec3 = nrm([f.n[0] * nd + f.t[0] * lean, nh, f.n[1] * nd + f.t[1] * lean]);
      return [k.p(f, x + t * q, prof[r][1] + nh * off, prof[r][0] + nd * off), n, [(((j + t) * q) / (2 * p)) * tw, (V[r] - v0) / (v1 - v0)]];
    });
  }
  k.use(surf); sheet.emit(k);
  // green webs between the petals
  for (let i = 0; i <= N; i++) {
    const x = a + i * p;
    k.use(WEB).rib(f, prof, (j) => { const g = p / 2 - half(prof[j][1], p); return [Math.max(a, x - g), Math.min(c, x + g)]; }, OUT, true, V[0], undefined, 0);
  }
  // upper field: panels one strip wide and a paired timber line over every petal
  const field: HeroSurface = { mat: 'paint', tint: L.GREENC, rough: 0.45, metal: 0.15, detail: 0.1, weather: 0.4, wear: 0.1, joints: [q, 2.4, 0.02, 0.5] };
  const stem: HeroSurface = { ...upper.base, glow: TUNE.gate * 0.2 };
  for (const [h0, h1] of [[T1, HI[0]], [HI[1], TOP]]) {
    const sh = new Sheet(), n: Vec3 = [f.n[0], 0, f.n[1]];
    for (let i = 0; i <= N; i++) {
      const l = i ? a + (i - 0.5) * p + TIPW : a, r = i < N ? a + (i + 0.5) * p - TIPW : c;
      sh.patch(2, 2, (u, j) => { const x = j ? r : l, h = u ? h1 : h0; return [k.p(f, x, h, OUT), n, [x - a, h - HI[0]]]; });
    }
    k.use(field); sh.emit(k);
    for (let i = 0; i < N; i++) {
      const x = a + (i + 0.5) * p;
      k.use(stem).rect(f, x - TIPW, h0, x + TIPW, h1, 0.02);
      k.use(WEB).jamb(f, x - TIPW, h0, h1, 0.02, OUT, 1); k.jamb(f, x + TIPW, h0, h1, 0.02, OUT, -1);
    }
  }
  k.use(L.GREEN).rect(f, a, HI[0], win[0], HI[1], OUT); k.rect(f, win[2], HI[0], c, HI[1], OUT);
  windowAt(k, f, win, N, glass, 61, OUT);
  // downlights set into the strips over the painted pools
  k.use(L.LAMP);
  const at = (v: number) => { let i = 0; while (i < V.length - 2 && V[i + 1] < v) i++; const t = (v - V[i]) / (V[i + 1] - V[i]); return [prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t, prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t] as [number, number]; };
  for (let i = 0; i < N; i += 2) for (const [u, o] of LAY.POOLS) {
    const x = a + (i + u) * p, v = v0 + o;
    k.band(f, [at(v - 0.3), at(v), at(v + 0.3)], () => [x - 0.06, x + 0.06], 0.06);
  }
  // lettering on a thin frame standing just clear of the curve
  const d = -0.3, h = 4.45, hw = 2.0;
  k.use(L.FRAME);
  for (const x of [c0 - hw - 0.15, c0 + hw + 0.15]) { k.box(f, x - 0.02, h - 0.05, d - 0.08, x + 0.02, h + 1.6, d - 0.04, 15); k.box(f, x - 0.02, h - 0.05, d - 1.8, x + 0.02, h - 0.01, d - 0.04, 63); }
  for (const y of [h + 0.15, h + 0.6]) k.box(f, c0 - hw - 0.15, y, d - 0.08, c0 + hw + 0.15, y + 0.03, d - 0.05, 63);
  k.sign(f, c0 - hw, h, c0 + hw, h + 0.9, d, '18 CROSS', '#f4f4f0', 0.95, 'condensed');
}
