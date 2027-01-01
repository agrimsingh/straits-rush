// The office tower: two glass blocks joined by a recessed link, the wavy finned core and the oversailing roof.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { nrm } from './kit';
import { trect } from './skin';
import { TUNE } from './tune';
import type { Kit } from './kit';
import * as L from './look';
import { DECK, FLOORS, P, STOREY, TBACK, TE, TFRONT, TMID, TOP, TTOP, TW, TWBACK, boxR, face, ring } from './plan';

const GLASS = '#4f6f92';
const SPAN: HeroSurface = { mat: 'spandrel', tint: '#5d7890', rough: 0.2, metal: 0.4, detail: 0.1 };
const MULL: HeroSurface = { mat: 'aluminium', tint: '#8a96a0', rough: 0.4, metal: 0.4, detail: 0.1, glow: 0.01, glowColor: '#c8d8f0' };
const MOD = 1.5;
const SHEETS: Record<number, string> = { 1: 'twA', 6: 'twB', 7: 'twC' };

const curtain = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: GLASS, lit, kelvin: 4000, depth: 8, seed, reflect: 0.9, mullion: false, grade: { gain: 1.15, chroma: 0.5, steady: 0.5, bar: 0.08 }, ...o });

/** Photographic curtain wall in alternating blue and grey-green columns, lit in tenant runs. */
function wall(k: Kit, f: HeroFrame, seed: number, rich: boolean, h0 = DECK, floors = FLOORS) {
  const n = Math.max(1, Math.round(f.len / MOD)), m = f.len / n, top = TOP + floors * STOREY;
  if (k.far) {
    const g = Math.max(1, Math.round(n / 4));
    k.pane(f, 0, h0, f.len, top, 0, curtain(seed, 0.4, { cell: [f.len / g, (top - h0) / floors], litShare: 0.26, bars: [4, 1], frame: [0, 0.2], frameColor: '#6f8490' }));
    return;
  }
  k.use(SPAN).rect(f, 0, h0, f.len, TOP);
  const t = SHEETS[seed], H = STOREY * FLOORS;
  k.use({ mat: 'paint', tint: GLASS, sculpt: t ?? 'twR', wear: 0, weather: 0, detail: 0, glow: 0.25 * TUNE.tower, glowColor: '#ffffff' });
  trect(k, f, 0, TOP, f.len, top, 0, { u: t ? (s) => s / f.len : (s) => s + seed * 4.5, v: (h) => (h - TOP) / H });
  if (rich && k.near) { k.use(MULL); for (let i = 0; i <= n; i++) { const x = Math.min(f.len - 0.05, Math.max(0.05, i * m)); k.box(f, x - 0.04, TOP, 0, x + 0.04, top, 0.1, 13); } }
}

/** Rounded plan path of the core, from its west root round to its east root. */
function corePath(s0: number, s1: number, front: number, rad: number, seg: number): Vec2[] {
  const pts: Vec2[] = [[s0, TMID]];
  for (let i = 0; i <= seg; i++) { const a = Math.PI - (i / seg) * Math.PI / 2; pts.push([s0 + rad + Math.cos(a) * rad, front - rad + Math.sin(a) * rad]); }
  const run = s1 - s0 - 2 * rad, q = Math.max(1, Math.round(run / (seg > 2 ? 1.2 : 4)));
  for (let i = 1; i < q; i++) pts.push([s0 + rad + (run * i) / q, front]);
  for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 - (i / seg) * Math.PI / 2; pts.push([s1 - rad + Math.cos(a) * rad, front - rad + Math.sin(a) * rad]); }
  pts.push([s1, TMID]);
  return pts;
}

function core(k: Kit) {
  const s0 = 32.5, s1 = 46.5, front = -5.2, capH = 61, top = 68.5;
  const path = corePath(s0, s1, front, 2.6, k.near ? 5 : 2);
  const acc = [0]; for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const len = acc[acc.length - 1];
  const out = (i: number): Vec2 => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  // high on the west corner, sweeping down to a level run on the east
  const wave = (u: number) => { const t = Math.min(1, Math.max(0, (u - len * 0.36) / (len * 0.2))), e = t * t * (3 - 2 * t); return 2.4 * (1 - 0.5 * (t + e)) - 1.2; };
  const ribbon = (lo: (u: number) => number, hi: (u: number) => number, off: number) => {
    const A = path.map((q, i) => { const o = out(i); return k.wp(P(q[0] + o[0] * off, q[1] + o[1] * off), lo(acc[i])); });
    const B = path.map((q, i) => { const o = out(i); return k.wp(P(q[0] + o[0] * off, q[1] + o[1] * off), hi(acc[i])); });
    const N = path.map((_, i) => { const o = out(i), a = P(0, 0), b = P(o[0], o[1]); return nrm([b[0] - a[0], 0, b[1] - a[1]]); });
    k.strip(A, B, N, acc.map((u) => [u, lo(u)] as Vec2), acc.map((u) => [u, hi(u)] as Vec2));
  };
  const capLo = (u: number) => capH + wave(u);
  k.use(k.near ? L.paint('#5e564c', { rough: 0.8, bounce: 0.4 }) : L.paint('#6e665c')); ribbon(() => DECK, (u) => capLo(u) + 0.2, 0);
  const band: HeroSurface = { mat: 'paint', tint: '#b5a690', rough: 0.55, detail: 0.1, bounce: 0.35, glow: 0.22, glowColor: L.WARM };
  if (!k.far) for (let y = 26; y < capH - 3; y += STOREY) { k.use(band); ribbon((u) => y + wave(u), (u) => y + 1.5 + wave(u), 0.06); }
  k.use(L.GREEN); ribbon(capLo, () => top, 0.3);
  k.use(L.ROOF).cap(ring(path), top);
  if (!k.near) return;
  // upright fins following the curve
  const fin: HeroSurface = { mat: 'aluminium', tint: '#8a8074', rough: 0.45, metal: 0.35, detail: 0.1, bounce: 0.35 };
  let j = 0;
  for (let u = 0.3; u < len - 0.2; u += 0.55) {
    while (acc[j + 1] < u) j++;
    const t = (u - acc[j]) / (acc[j + 1] - acc[j]), a = path[j], b = path[j + 1], l = acc[j + 1] - acc[j];
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    const f = face(x, z, x + (b[0] - a[0]) / l, z + (b[1] - a[1]) / l);
    k.use(fin).box(f, -0.06, DECK, 0, 0.06, capLo(u), 0.25, 13);
    k.use(L.GREEN_FAR).box(f, -0.06, capLo(u), 0.3, 0.06, top, 0.4, 13);
  }
}

/** Oversailing louvred roof on raking struts above the east block. */
function hat(k: Kit) {
  const o = 3.6, y = TTOP + 3.6, s0 = TE[0] - o, s1 = TE[1] + o, d0 = TBACK - o, d1 = TFRONT + o;
  const steel: HeroSurface = { mat: 'steel-dark', tint: '#6c6a68', rough: 0.5, metal: 0.4, bounce: 0.4 };
  const R = boxR(s0, d0, s1, d1);
  const sides = [face(s0, d1, s1, d1), face(s1, d1, s1, d0), face(s1, d0, s0, d0), face(s0, d0, s0, d1)];
  k.use(steel);
  for (const f of sides) k.box(f, 0, y, -0.3, f.len, y + 0.35, 0, 61);
  k.use(L.LOUVRE).prism(boxR(TE[0] + 1.5, TBACK + 1.5, TE[1] - 1.5, TFRONT - 1.5), TTOP, y);
  k.use(steel);
  if (k.far) { k.cap(R, y + 0.3); k.cap(R, y + 0.2, true); return; }
  // slatted brim
  if (k.near) {
    for (let s = s0; s <= s1 + 0.01; s += (s1 - s0) / 14) k.prism(boxR(s - 0.07, d0, s + 0.07, d1), y + 0.05, y + 0.3, true, true);
    for (let d = d0; d <= d1 + 0.01; d += (d1 - d0) / 60) k.prism(boxR(s0, d - 0.16, s1, d + 0.16), y + 0.3, y + 0.36, true, true);
  } else {
    const hole = boxR(TE[0] + 1.5, TBACK + 1.5, TE[1] - 1.5, TFRONT - 1.5);
    k.cap(R, y + 0.4, false, [hole]); k.cap(R, y + 0.3, true, [hole]);
  }
  const strut = (s: number, d: number, ds: number, dd: number) => k.rod(k.wp(P(s, d), TTOP - 2.5), k.wp(P(s + ds * (o - 0.4), d + dd * (o - 0.4)), y + 0.1), 0.12, k.near ? 5 : 3);
  const step = k.near ? 4.4 : 7;
  for (let s = TE[0] + 0.5; s < TE[1]; s += step) { strut(s, TFRONT, 0, 1); strut(s, TBACK, 0, -1); }
  for (let d = TBACK + 0.5; d < TFRONT; d += step) { strut(TE[0], d, -1, 0); strut(TE[1], d, 1, 0); }
}

export function tower(k: Kit) {
  // west block
  wall(k, face(TW[0], TFRONT, TW[1], TFRONT), 1, true);
  wall(k, face(TW[1], TFRONT, TW[1], TMID), 2, true);
  wall(k, face(TW[1], TBACK, TW[1], TWBACK), 3, false);
  wall(k, face(TW[1], TWBACK, TW[0], TWBACK), 4, false);
  wall(k, face(TW[0], TWBACK, TW[0], TFRONT), 5, true);
  k.use(L.ROOF).cap(boxR(TW[0], TWBACK, TW[1], TFRONT), TTOP);
  k.use(L.PLANT).prism(boxR(TW[0] + 4, TWBACK + 8, TW[1] - 4, TFRONT - 10), TTOP, TTOP + 3);
  // east block
  wall(k, face(TE[0], TFRONT, TE[1], TFRONT), 6, true);
  wall(k, face(TE[1], TFRONT, TE[1], TBACK), 7, true);
  wall(k, face(TE[1], TBACK, TE[0], TBACK), 8, false);
  wall(k, face(TE[0], TMID, TE[0], TFRONT), 9, true);
  k.use(L.ROOF).cap(boxR(TE[0], TBACK, TE[1], TFRONT), TTOP);
  hat(k);
  // link: grey panelled front around the core, glass behind
  const link = face(TW[1], TMID, TE[0], TMID), lt = TOP + 11 * STOREY;
  k.use(k.near ? { mat: 'panel', tint: '#8a9098', rough: 0.5, metal: 0.2, joints: [3, 1.95, 0.02, 0.35] } : L.paint('#8a9098')).rect(link, 0, DECK, link.len, lt);
  if (!k.far) {
    k.pane(link, 27, lt - 8, 33, lt - 4, 0.05, curtain(91, 0.35, { cell: [6, STOREY], litShare: 0.3, bars: [4, 1], frame: [0, 0.25], frameColor: '#8e9296' }));
    k.use(L.paint('#c8c8c4')); for (let y = 34; y < lt - 9; y += k.near ? 1.3 : 40) k.box(link, 30.8, y, 0, 32.8, k.near ? y + 1.0 : lt - 8, 0.15, 29);
  }
  wall(k, face(TE[0], TBACK, TW[1], TBACK), 10, false, DECK, 11);
  // the blocks' flanks above the link
  for (const f of [face(TW[1], TMID, TW[1], TBACK), face(TE[0], TBACK, TE[0], TMID)]) k.pane(f, 0, lt, f.len, TTOP, 0, curtain(92, 0.3, { cell: [5, STOREY], litShare: 0.2, bars: [3, 1], frame: [0, 0.3], frameColor: '#6f8490' }));
  k.use(L.ROOF).cap(boxR(TW[1], TBACK, TE[0], TMID), lt);
  core(k);
}
