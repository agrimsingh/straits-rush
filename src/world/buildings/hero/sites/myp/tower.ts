import { distToRing, inset, orient, pointInPoly, Rng, clamp } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { Quads, panel, r2, rngOf, runPane, runs, tune } from '../../skyface/kit';
import type { FloorLight, Glass } from '../../skyface/kit';
import { coatFinish } from '../../skyface/finish';
import { ALL, band, beam, coat, face, frames, lamp, nrm, pier, rectRing, rib, S, shrub, sweep, tree, walls, xz } from './kit';
import type { K } from './kit';
import { nightRuns } from './night';

export const FL = 5, GAP = 8.2, BASE = 26, PODIUM = 21.5, TOP = 157;
const A: Vec2 = [-100.4, -235.5], B: Vec2 = [-96.3, -228], C: Vec2 = [-96.5, -215.7];
const C2: Vec2 = [-61.8, -214.8], E: Vec2 = [-59.2, -233.9], N: Vec2 = [-71.9, -248];
export const LOW: Vec2[] = [A, B, C, [-58.5, -214.7], [-53.1, -256.5]];
const MID: Vec2[] = [A, B, C, [-58.5, -214.7], [-53.8, -250.6], [-58.3, -254.4]];
const U1: Vec2[] = [A, B, C, C2, [-57.4, -246.2], N];
const U2: Vec2[] = [A, B, C, C2, E, N];
const U3: Vec2[] = [A, B, C, C2, E, [-82.4, -243.5]];
const CORE: Vec2[] = [[-89, -216.5], [-70, -216], [-69.7, -225], [-88.7, -225.5]];

const GLASS = tune('myp.glass', '#3c6684'), SPANDREL = tune('myp.span', '#40688a'), BAR = tune('myp.bar', '#2a3440');
const BAY = 1.45;
/** Vision band within a storey: four panel rows, the second one glazed. */
const V0 = 1.25, V1 = 3.1;
const REFL = tune('myp.refl', 0.6);
const GAIN = tune('myp.gain', 2.4);
export const FINISH = coatFinish('myp', { hue: 0.7, coat: 0.5, see: 1.0, blinds: 0.15, vary: 0.25, bar: '#2c3844', width: 0.12, falloff: 0.7 });
const vision: Glass = { tint: GLASS, reflect: REFL, gain: GAIN, bar: BAR };
const gridS = panel(BAR, { rough: 0.5 });
const TG = tune('myp.tg', 0.065), TC = '#f6e0cc';
const soffitLit = panel('#bdb8b0', { rough: 0.85, ao: 1.5, glow: TG, glowColor: TC });
const colLit = panel('#c4c0b8', { rough: 0.8, ao: 1.4, glow: r2(TG * 0.9), glowColor: TC });
const coreLit = panel('#a8a49c', { rough: 0.85, ao: 1.4, glow: r2(TG * 0.5), glowColor: TC });
/** Back-painted spandrel glass: drawn as reflective glazing so it shares the curtain wall's sheen. */
const spandrel = (seed: number, v = 0, bars = 0): HeroWindow => ({ room: 'dark', tint: SPANDREL, lit: 0, reflect: r2(REFL + [0.04, 0, 0.08][v % 3]), seed, depth: 0.5, ...(bars ? { bars: [bars, 1] as [number, number], frameColor: BAR } : {}) });
const farSpan = (v = 0, n = 1, rows = 1): HeroWindow => ({ room: 'office-open', tint: SPANDREL, lit: 0, reflect: r2(REFL + tune('myp.sr', 0) + 0.02 * v), seed: 5 + v, depth: 6, crop: [0, 0, 1, 1], bars: [n, rows], frameColor: BAR });

interface Tenant { on: boolean; lit: number; k: number; room: HeroRoom; e: [number, number]; n: [number, number] }
// Stretches that set the layout of glazing runs and blinds: [level, kelvin, from, to on the east faces, from, to on the north faces]. `night.ts` lights them.
const ON: Record<number, [number, number, number, number, number, number]> = {
  7: [0.8, 4200, 0.35, 0.8, 0.1, 0.5], 9: [0.8, 4000, 0.15, 0.75, 0, 0.6], 11: [0.7, 3800, 0.5, 0.95, 0.2, 0.6], 12: [0.9, 4600, 0.05, 0.85, 0, 0.75],
  15: [0.8, 4000, 0.3, 1, 0, 0.6], 16: [0.85, 4400, 0.1, 0.8, 0, 0.8], 19: [0.8, 4200, 0.2, 1, 0, 0.7], 25: [0.75, 4200, 0.1, 0.7, 0, 0.6], 28: [0.7, 4400, 0.2, 0.8, 0.1, 0.7], 17: [1.0, 5000, 0.05, 1, 0, 0.95], 18: [0.85, 4600, 0.2, 1, 0, 0.8], 20: [0.6, 3800, 0.6, 0.9, 0, 0.3],
  23: [1.0, 5000, 0, 1, 0, 1], 24: [0.95, 4800, 0.05, 1, 0, 0.9], 26: [0.75, 3800, 0.3, 0.75, 0, 0.45], 27: [0.85, 4200, 0.15, 0.9, 0.1, 0.8],
};
function tenant(level: number, r: Rng): Tenant {
  const o = ON[level];
  const room: HeroRoom = r.pick(['office-open', 'office', 'office-open'] as const);
  return o ? { on: true, lit: o[0], k: o[1], room, e: [o[2], o[3]], n: [o[4], o[5]] } : { on: false, lit: 0, k: 4000, room, e: [0, 0], n: [0, 0] };
}

/** 2 = seen from the bay and Fullerton Road, 1 = side, 0 = hidden behind Singapore Land Tower. */
const rank = (f: HeroFrame) => (f.n[1] > 0.8 ? 0 : f.n[0] < -0.3 ? 1 : 2);

// LOD1 glazing, which also casts the shadows, sits just behind the LOD0 glazing.
const SP = 0.06, VIS = 0, FAR = -0.08;
function block(k: K, ring: Vec2[], y0: number, floors: number, level: number, below: Vec2[] | null, above: Vec2[] | null) {
  const { m, lod } = k, y1 = y0 + floors * FL, r = new Rng(level * 977);
  const T = Array.from({ length: floors }, (_, i) => tenant(level + i, r));
  const fs = frames(ring);
  fs.forEach((f, fi) => {
    const rk = rank(f), n = Math.max(1, Math.round(f.len / BAY)), w = f.len / n, fr = r.fork(fi), sd = level * 100 + fi * 10;
    const span = (t: Tenant) => (Math.abs(f.n[0]) > Math.abs(f.n[1]) ? t.e : t.n);
    const G = new Quads(), d = lod === 2 ? 0 : lod ? FAR : VIS, rows = [0, V0, V1, (V1 + FL) / 2, FL];
    for (let i = 0; i < floors; i++) {
      const y = y0 + i * FL, t = T[i], [from, to] = span(t), sd2 = sd * 1000 + i * 300;
      if (lod) {
        m.pane(f, 0, y, f.len, y + V0, d, farSpan(0, n));
        m.pane(f, 0, y + V1, f.len, y + FL, d, farSpan(i % 3 === 1 ? 1 : 0, n, 2));
      } else if (rk < 2) {
        m.pane(f, 0, y, f.len, y + V0, d, spandrel(sd2));
        m.pane(f, 0, y + V1, f.len, y + FL, d, spandrel(sd2 + 1, i % 3 === 1 ? 1 : 0));
      } else for (const ri of [0, 2, 3]) for (let j = 0; j < n;) {
        const run = Math.min(n - j, fr.int(2, 5));
        m.pane(f, j * w, y + rows[ri], (j + run) * w, y + rows[ri + 1], d, spandrel(sd2 + ri * 90 + j, fr.pick([0, 0, 0, 1, 2]))); j += run;
      }
      const rr = rngOf('myp', level + i, fi), at0 = rr.range(0, 0.7);
      const on: FloorLight[] = t.on && to > from ? [{ from, to, lit: t.lit, k: t.k }] : rr.chance(0.75) ? [{ from: at0 * 0.7, to: at0 * 0.7 + rr.range(0.3, 0.55), lit: rr.range(0.6, 0.85), k: rr.pick([4000, 4400, 4800]) }] : [];
      const far = lod === 2;
      const R = runs(n, on, rr, { blind: tune('myp.bl', 0.55), blindP: tune('myp.blind', 0.3), min: far ? 4 : 2, max: far ? 8 : 5, litMax: far ? 8 : 4, gap: 0.1, vary: 0.4 });
      for (const q of nightRuns(fs, fi, level + i, R, n)) runPane(m, f, 0, w, y + V0, y + V1, d, q, vision);
      if (!lod && rk) for (let ri = i ? 0 : 1; ri < 4; ri++) G.rect(f, 0, y + rows[ri] - 0.03, f.len, y + rows[ri] + 0.03, d + 0.03);
    }
    if (!lod && rk) for (let j = 1; j < n; j++) rib(m.use(gridS), f, j * w - 0.035, y0, j * w + 0.035, y1, d, d + 0.1, true);
    G.flush(m, gridS);
    if (!lod) {
      m.use(S.mullion); m.cyl(f.o[0], f.o[1], 0.12, y0, y1, 6, 0.12, false);
      m.use(S.coping);
      if (!above) sweep(m, f, 0, f.len, [[SP, y1 - 0.15], [0.13, y1 - 0.12], [0.13, y1], [0, y1 + 0.03]]);
      if (!below) sweep(m, f, 0, f.len, [[0, y0 - 0.03], [0.13, y0], [0.13, y0 + 0.12], [SP, y0 + 0.15]]);
    }
  });
  if (!below) { m.use(soffitLit); m.cap(ring, y0, true); }
  if (level !== 28) {
    m.use(S.roof); m.cap(ring, y1 - (above ? 0.02 : 0));
    if (above && lod < 2) parapet(k, ring, y1, above);
  }
}

function parapet(k: K, ring: Vec2[], y: number, skip?: Vec2[]) {
  const { m, lod } = k;
  for (const f of frames(ring)) {
    const p = xz(f, f.len / 2, -0.1);
    if (skip && (pointInPoly(p[0], p[1], skip) || distToRing(p[0], p[1], skip) < 0.5)) continue;
    m.pane(f, 0, y, f.len, y + 1.1, 0, lod ? farSpan() : spandrel(Math.round(y * 10 + f.len)));
    m.use(S.pale); m.quad(at(f, f.len, y, -0.25), at(f, 0, y, -0.25), at(f, 0, y + 1.1, -0.25), at(f, f.len, y + 1.1, -0.25));
    m.use(S.coping); m.box(f, 0, y + 1.1, -0.3, f.len, y + 1.18, 0.05, lod ? 16 : 49);
  }
}

function terrace(k: K, lower: Vec2[], upper: Vec2[], y0: number, y1: number, seed: number, kind: 'base' | 'low' | 'high') {
  const { m, lod } = k, r = new Rng(seed), h = y1 - y0;
  // Core.
  m.use(kind === 'base' ? S.pale : coreLit); walls(m, CORE, y0, y1);
  const cf = frames(CORE);
  for (const f of cf) {
    if (f.n[1] > 0.8 || lod === 2) continue;
    const n = Math.round(f.len / 6), w = f.len / n;
    for (let i = 0; i < n; i++) {
      if (i % 2) { m.pane(f, i * w + 0.6, y0 + 0.1, (i + 1) * w - 0.6, y0 + Math.min(3.4, h - 0.6), 0.03, { room: 'lobby', tint: '#4a5558', lit: 0.6, kelvin: 3200, seed: seed + i }); if (!lod) { m.use(S.mullion); m.box(f, i * w + 0.5, y0 + 3.4, 0, (i + 1) * w - 0.5, y0 + 3.55, 0.15, 61); } }
      else if (!lod) { m.use(S.louvre); m.rect(f, i * w + 1, y0 + 0.8, (i + 1) * w - 1, y0 + 3, 0.03); }
    }
  }
  if (kind !== 'base') {
    parapet(k, lower, y0);
    if (lod < 2) { m.use(S.deck); m.cap(inset(orient(lower), 0.25), y0 + 0.03); }
  }
  // Columns and beams follow the block above.
  const cols: Vec3[] = [];
  const ringIn = inset(orient(upper), 1.6);
  for (const f of frames(ringIn)) {
    const n = Math.max(1, Math.round(f.len / 8.5));
    for (let i = 0; i < n; i++) {
      const s = (i / n) * f.len, p = xz(f, s);
      if (pointInPoly(p[0], p[1], CORE) || distToRing(p[0], p[1], CORE) < 1.5) continue;
      m.use(kind === 'base' ? S.pale : colLit); pier(k, f, s - 0.6, y0, -0.6, s + 0.6, y1, 0.6, 0.08);
      cols.push([p[0], y0, p[1]]);
      if (!lod && kind !== 'base' && rank(f) === 2) {
        m.use(lamp('#ffcf90', 1.5)); m.box(f, s - 0.15, y0 + 0.1, 0.75, s + 0.15, y0 + 0.2, 1.0, 29);
      }
    }
    if (f.n[1] > 0.8) continue;
    m.use(S.pale);
    if (lod < 2) m.box(f, -0.4, y1 - 0.9, -0.4, f.len + 0.4, y1, 0.4, 47);
    if (kind === 'low') m.box(f, -0.3, y0 + h * 0.5, -0.3, f.len + 0.3, y0 + h * 0.5 + 0.7, 0.3, 63);
  }
  if (lod === 2) return;
  // Soffit beams running back to the core.
  if (!lod) for (const c of cols) {
    const t: Vec3 = [clamp(c[0], -88, -71), y1 - 0.45, -225];
    m.use(S.pale); beam(m, [c[0], y1 - 0.45, c[2]], t, 0.6);
    if (kind !== 'base') { m.use(lamp('#ffd6a0', 1.2)); const q: Vec3 = [(c[0] + t[0]) / 2, y1 - 0.02, (c[2] + t[2]) / 2 + 1.2]; m.box(frameOn([q[0], q[2]], [q[0] + 1, q[2]]), -0.6, y1 - 0.08, -0.2, 0.6, y1, 0.2, 47); }
  }
  if (kind === 'base') {
    // Plant on the podium roof under the tower.
    const f = frameOn([-88, -232], [-70, -240]);
    for (let i = 0; i < 3; i++) { m.use(S.plant); m.box(f, i * 6, y0, -1, i * 6 + 4, y0 + 2.2, 2, 31); m.use(S.louvre); m.rect(f, i * 6 + 0.3, y0 + 0.3, i * 6 + 3.7, y0 + 1.9, 2.03); }
    return;
  }
  for (const f of frames(inset(orient(upper), 3.2))) {
    if (f.n[1] > 0.8) continue;
    const n = Math.floor(f.len / 7);
    for (let i = 0; i < n; i++) {
      const s0 = i * (f.len / n) + 1.2, s1 = s0 + f.len / n - 2.4, p = xz(f, (s0 + s1) / 2, -0.6);
      if (pointInPoly(p[0], p[1], CORE) || distToRing(p[0], p[1], CORE) < 2.5) continue;
      m.use(S.pale); m.box(f, s0, y0, -1.2, s1, y0 + 0.6, 0, 31);
      for (let s = s0 + 0.6; s < s1 - 0.3; s += lod ? 2.5 : 1.3) { const q = xz(f, s, -0.6); shrub(k, q[0], y0 + 0.6, q[1], r.range(0.45, 0.65), r, 12); }
      if (i % 2 === 0) { const q = xz(f, (s0 + s1) / 2, -0.6); tree(k, q[0], y0 + 0.6, q[1], 3.2, r); }
      if (!lod && i % 2) { m.use(S.timber); m.box(f, s0 + 0.5, y0 + 0.4, -1.9, s1 - 0.5, y0 + 0.48, -1.4, ALL); }
    }
  }
  const f = frameOn([-86, -230], [-70, -229.6]);
  if (kind === 'high') {
    // Glass meeting room.
    const g = rectRing(f, 9, 2, 15, 7);
    for (const q of frames(g)) {
      m.pane(q, 0, y0, q.len, y0 + 3.2, 0, { room: 'meeting', tint: '#5a6a70', lit: 1.2, kelvin: 3400, seed: 77, reflect: 0.3 });
      if (!lod) { m.use(S.mullion); for (let s = 0; s <= q.len + 0.01; s += q.len / 4) m.box(q, s - 0.04, y0, 0, s + 0.04, y0 + 3.2, 0.08, 13); }
    }
    m.use(S.white); m.prism(inset(g, -0.3), y0 + 3.2, y0 + 3.6);
  }
  // Water feature.
  m.use(S.blackStone); m.box(f, 1, y0, 2, 7, y0 + 0.35, 5, 15);
  m.use(S.water); m.cap(rectRing(f, 1.2, 2.2, 6.8, 4.8), y0 + 0.3);
  m.use(S.blackStone); band(m, rectRing(f, 1, 2, 7, 5), rectRing(f, 1.2, 2.2, 6.8, 4.8), y0 + 0.35);
  if (!lod) for (const o of [-2, 8, 18]) m.light({ pos: at(f, o, y1 - 2.5, 6), color: '#ffe8d4', intensity: 0.6, range: 16 });
}

function crown(k: K, y0: number) {
  const { m, lod, g } = k;
  // One sloping cut, highest at the north vertex.
  const dir: Vec2 = [-0.3, -0.954], pr = (p: Vec2) => p[0] * dir[0] + p[1] * dir[1];
  const hi = Math.max(...U3.map(pr)), lo = Math.min(...U3.map(pr));
  const top = (p: Vec2) => y0 + 7 + ((pr(p) - lo) / (hi - lo)) * (g + TOP - y0 - 7);
  const ROW = 1.3, solid = y0 + ROW * 2; // opaque zone; above it the screen is see-through
  const screenG: HeroSurface = { mat: 'glass-clear', tint: tune('myp.sc', '#6c8a9c'), frost: tune('myp.frost', 0.55) };
  const screenBar = panel(tune('myp.sbar', '#3c4a56'), { rough: 0.5, ao: 1.3 });
  for (const f of frames(U3)) {
    const rk = rank(f), n = Math.round(f.len / BAY), w = f.len / n, T = (s: number) => top(xz(f, s));
    const strip = (s0: number, s1: number, a: number, b: number, d = 0) => {
      const t0 = Math.min(b, T(s0)), t1 = Math.min(b, T(s1));
      if (t0 <= a && t1 <= a) return;
      m.quad(at(f, s0, a, d), at(f, s1, a, d), at(f, s1, Math.max(a, t1), d), at(f, s0, Math.max(a, t0), d), [s0, a]);
    };
    const d = lod ? FAR : SP, sd = 7000 + Math.round(f.len * 10);
    const sp = (i: number): HeroWindow => (lod ? farSpan(0, Math.max(1, Math.round(cw / BAY)), 2) : spandrel(sd + i, i % 3 === 1 ? 2 : 0));
    const cs = lod === 2 ? 1 : lod ? Math.max(1, Math.round(f.len / 5)) : Math.max(1, Math.round(n / 2)), cw = f.len / cs;
    const C = (s: number) => Math.min(solid, T(s));
    for (let i = 0; i < cs; i++) {
      const a = i * cw, b = a + cw, h = Math.min(solid, T(a), T(b));
      m.pane(f, a, y0, b, h, d, sp(i));
      if (lod < 2) { m.use(S.dark); m.box(f, a, y0, -0.15, b, h, 0, 2); }
      if (h < solid) { m.use(coat('#4c6474', 0.3)); strip(a, b, h, solid, d); }
      const c0 = C(a), c1 = C(b);
      if (Math.max(T(a) - c0, T(b) - c1) > 0.05) {
        m.use(lod === 2 ? panel('#6c8494', { rough: 0.3 }) : screenG);
        m.quad(at(f, a, c0, d), at(f, b, c1, d), at(f, b, Math.max(c1 + 0.01, T(b)), d), at(f, a, Math.max(c0 + 0.01, T(a)), d), [a, c0]);
      }
    }
    if (rk === 2 && f.len > 15) sign(k, f, y0 + 1.4, f.n[1] < -0.5);
    if (lod === 2) continue;
    m.use(S.coping); beam(m, at(f, 0, T(0), -0.1), at(f, f.len, T(f.len), -0.1), lod ? 0.4 : 0.3);
    m.use(lod ? screenBar : gridS);
    for (let i = 0; i <= n; i += lod ? 3 : 1) {
      const s = Math.min(f.len - 0.04, Math.max(0.04, i * w)), b0 = lod ? C(s) : y0;
      if (T(s) <= b0) continue;
      if (lod || rk === 0) { m.rect(f, s - 0.1, b0, s + 0.1, T(s), 0.03); m.quad(at(f, s + 0.1, b0, -0.03), at(f, s - 0.1, b0, -0.03), at(f, s - 0.1, T(s), -0.03), at(f, s + 0.1, T(s), -0.03)); }
      else { rib(m, f, s - 0.03, y0, s + 0.03, T(s), SP, SP + 0.05, true); if (T(s) > C(s) + 0.1) m.box(f, s - 0.03, C(s), -0.12, s + 0.03, T(s), SP, 14); }
    }
    const clip = (y: number): [number, number] | null => {
      const t0 = T(0), t1 = T(f.len); if (y >= Math.max(t0, t1)) return null;
      const c = ((y - t0) / (t1 - t0)) * f.len; return [t0 < y ? c : 0, t1 < y ? c : f.len];
    };
    for (let y = lod ? solid + ROW * 2 : y0 + ROW; y < g + TOP; y += lod ? ROW * 3 : ROW) {
      const c = clip(y); if (!c) break;
      if (lod || rk === 0) {
        m.rect(f, c[0], y - 0.1, c[1], y + 0.1, 0.03); m.box(f, c[0], y - 0.1, -0.03, c[1], y + 0.1, 0, 2);
      }
      else { rib(m, f, c[0], y - 0.03, c[1], y + 0.03, SP, SP + 0.04, false); if (y > solid - 0.1) m.box(f, c[0], y - 0.03, -0.1, c[1], y + 0.03, SP, 50); }
    }
    // Steel frame behind the screen.
    if (!lod) {
      m.use(coat('#7a828c', 0.5));
      for (let s = 1; s < f.len - 0.5; s += 4.35) {
        m.box(f, s - 0.1, y0, -0.55, s + 0.1, T(s) - 0.2, -0.3, 15);
        if (T(s) > C(s) + 1) beam(m, at(f, s, y0, -4), at(f, s, Math.min(T(s) - 0.5, y0 + 13), -0.5), 0.16);
      }
      for (let y = solid + 2.6; y < g + TOP; y += 3.9) { const c = clip(y + 0.5); if (!c) break; m.box(f, c[0], y, -0.55, c[1], y + 0.2, -0.3, 51); }
    }
  }
  m.use(S.roof); m.cap(U3, y0);
  if (lod === 2) return;
  // Roof plant inside the screen.
  const f = frameOn([-90, -222], [-68, -221.5]);
  m.use(S.plant); m.box(f, 2, y0, -2, 14, y0 + 5.5, 6, 31);
  m.use(S.louvre); m.rect(f, 2.5, y0 + 0.8, 13.5, y0 + 4.8, 6.03);
  for (let i = 0; i < 3; i++) {
    const p = xz(f, 4 + i * 4, 2);
    m.use(S.plant); m.cyl(p[0], p[1], 1.5, y0 + 5.5, y0 + 6.8, lod ? 8 : 16, 1.3, false);
    m.use(S.void); m.cyl(p[0], p[1], 1.3, y0 + 6.5, y0 + 6.6, lod ? 8 : 16);
  }
  m.use(S.plant); m.box(f, 16, y0, 0, 20, y0 + 3, 5, 31);
  if (!lod) {
    m.use(S.steel); beam(m, at(f, 14, y0 + 2, 2), at(f, 16, y0 + 2, 2), 0.8);
    beam(m, at(f, 0, y0 + 0.3, 8), at(f, 20, y0 + 0.3, 8), 0.2);
    m.use(S.white); m.box(f, 6, y0 + 0.5, 7.6, 10, y0 + 2.5, 8.4, ALL); beam(m, at(f, 8, y0 + 2.5, 8), at(f, 8, y0 + 9, 8), 0.4);
  }
  if (!lod) m.light({ pos: at(f, 10, y0 + 9, 10), color: '#ffe6c8', intensity: 0.8, range: 18 });
  const ap = U3.reduce((a, b) => (pr(b) > pr(a) ? b : a)); m.use(lamp('#ff3020', 2)); m.cyl(ap[0] + 0.3, ap[1] + 0.8, 0.2, g + TOP - 0.6, g + TOP - 0.1, 6);
}

function sign(k: K, f: HeroFrame, y: number, emblem: boolean) {
  const { m, lod } = k, c = f.len / 2, h = 4.8, w = 12, d = 0.5;
  const x0 = emblem ? c - (w + 7) / 2 + 7 : c - w / 2;
  if (emblem) {
    // Gold oval emblem with an off-centre cut-out.
    const cx = x0 - 3.9, cy = y + h / 2 + 0.3, seg = lod === 2 ? 12 : 32, rot = -0.62;
    const P = (a: number, rx: number, ry: number, ox = 0, dd = d): Vec3 => { const u = Math.cos(a) * rx + ox, v = Math.sin(a) * ry; return at(f, cx + u * Math.cos(rot) - v * Math.sin(rot), cy + u * Math.sin(rot) + v * Math.cos(rot), dd); };
    m.use({ mat: 'emissive', tint: '#e8a830', glow: 1.4, glowColor: '#ffb040' });
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, mid = (a + b) / 2 + rot;
      const o: Vec3 = [f.t[0] * Math.cos(mid), Math.sin(mid), f.t[1] * Math.cos(mid)];
      face(m, [P(a, 3.9, 2.0), P(b, 3.9, 2.0), P(b, 1.35, 0.55, 0.6), P(a, 1.35, 0.55, 0.6)], nrm(f));
      if (!lod) {
        face(m, [P(a, 3.9, 2.0), P(b, 3.9, 2.0), P(b, 3.9, 2.0, 0, 0.1), P(a, 3.9, 2.0, 0, 0.1)], o);
        face(m, [P(a, 1.35, 0.55, 0.6), P(b, 1.35, 0.55, 0.6), P(b, 1.35, 0.55, 0.6, 0.1), P(a, 1.35, 0.55, 0.6, 0.1)], [-o[0], -o[1], -o[2]]);
      }
    }
  }
  if (!lod) { m.use(S.dark); for (const q of [0.8, h - 0.8]) m.box(f, x0 + 0.5, y + q, 0, x0 + w - 0.5, y + q + 0.12, d - 0.3, 61); }
  m.sign(f, x0, y, x0 + w, y + h, d, { text: 'MYP', color: '#ffffff', glow: tune('myp.sg', 2.4), font: 'sans', weight: 800 });
}

export function tower(k: K) {
  const g = k.g;
  let y = g + BASE;
  terrace(k, LOW, LOW, g + PODIUM, y, 11, 'base');
  block(k, LOW, y, 7, 6, null, null); y += 7 * FL;
  terrace(k, LOW, MID, y, y + GAP, 12, 'low'); y += GAP;
  block(k, MID, y, 6, 15, null, null); y += 6 * FL;
  terrace(k, MID, U1, y, y + GAP, 13, 'high'); y += GAP;
  block(k, U1, y, 3, 23, null, U2); y += 3 * FL;
  block(k, U2, y, 2, 26, U1, U3); y += 2 * FL;
  block(k, U3, y, 1, 28, U2, U3); y += FL;
  crown(k, y);
}
