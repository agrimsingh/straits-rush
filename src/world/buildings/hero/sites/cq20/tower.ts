import { frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { Rng, inset, orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { curtain, screen } from './curtain';
import type { Run } from './curtain';
import { LETTERS } from './letters';
import { NL } from './night';
import { BAY, CROWN0, DECK, FLOORS, P, PITCH, S, STREET, T0, TOP, W, bevelBox, bx, lf, louvres, rc, rv, tube, y } from './kit';
import type { C } from './kit';

export const TW = 5.0; // setback of the slab behind the street line
export const SLOT0 = 26.6, SLOT1 = 29.2, SLOTD = 3.0;
const CU = SLOT1, CW = TW + 14.5, RU = 15.5, RW = 14.5, EX = 2.3;

function drumAt(deg: number): Vec2 {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), k = 2 / EX;
  return [CU + RU * Math.sign(c) * Math.abs(c) ** k, CW + RW * Math.sign(s) * Math.abs(s) ** k];
}
/** Resample an arc of the drum into equal chords. */
function arc(a0: number, a1: number, step: number): Vec2[] {
  const dense: Vec2[] = [], acc = [0];
  for (let i = 0; i <= 200; i++) {
    dense.push(drumAt(a0 + ((a1 - a0) * i) / 200));
    if (i) acc.push(acc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  }
  const L = acc[200], n = Math.max(1, Math.round(L / step)), out: Vec2[] = [];
  for (let k = 0, i = 0; k <= n; k++) {
    const s = (L * k) / n; while (i < 199 && acc[i + 1] < s) i++;
    const t = (s - acc[i]) / (acc[i + 1] - acc[i] || 1);
    out.push(W(dense[i][0] + (dense[i + 1][0] - dense[i][0]) * t, dense[i][1] + (dense[i + 1][1] - dense[i][1]) * t));
  }
  return out;
}

const SE = W(0.6, TW), SW = W(-3.9, 27.5), RW0 = W(10.5, 27.5);
const A0 = W(SLOT0, TW), A1 = W(SLOT0, TW + SLOTD), B1 = W(SLOT1, TW + SLOTD), B0 = W(SLOT1, TW);
const SLAB: Run = { pts: [SE, A0], id: 1, detail: 1, bays: 24 };

function runs(lod: number): { front: Run[]; slot: Run[]; back: Run[] } {
  const k = [BAY, BAY * 2, BAY * 4][lod], kb = [BAY, BAY * 4, BAY * 6][lod];
  const d1 = arc(-90, 20, k), d2 = arc(20, 80, k), d3 = arc(80, 140, kb);
  return {
    front: [SLAB, { pts: d1, id: 2, detail: 1 }, { pts: d2, id: 3, detail: 1, flank: true }],
    slot: [{ pts: [A0, A1], id: 4, detail: 1, bays: 3, shade: true }, { pts: [A1, B1], id: 5, detail: 1, bays: 2, shade: true }, { pts: [B1, B0], id: 6, detail: 1, bays: 3, shade: true }],
    back: [{ pts: d3, id: 7, detail: 0 }, { pts: [d3[d3.length - 1], RW0], id: 8, detail: 0 }, { pts: [RW0, SW], id: 9, detail: 0 }, { pts: [SW, SE], id: 10, detail: 1 }],
  };
}
const join = (rs: Run[]) => rs.flatMap((r) => r.pts.slice(0, -1));
export function towerRing(lod = 1, slot = false): Vec2[] {
  const r = runs(lod);
  return join([r.front[0], ...(slot ? r.slot : [{ pts: [A0, B0], id: 0, detail: 0 as const }]), ...r.front.slice(1), ...r.back]);
}

function parapet(c: C, ring: Vec2[], top: number, deck: number, th = 0.35) {
  const m = c.m, o = orient(ring), i = inset(o, th);
  for (let k = 0; k < o.length; k++) {
    const j = (k + 1) % o.length;
    m.use(S.frameSide); m.quad([o[k][0], y(top), o[k][1]], [o[j][0], y(top), o[j][1]], [i[j][0], y(top), i[j][1]], [i[k][0], y(top), i[k][1]]);
    const f = frameOn(i[j], i[k]); m.use(S.white); rc(m, f, 0, deck, f.len, top);
  }
  m.use(S.roof); m.cap(i, y(deck));
}
export { parapet };

export const WORDMARK: HeroSurface = { mat: 'emissive', tint: '#ffffff', rough: 0.6, glow: NL.sign, glowColor: '#f4f7ff', ao: 2, bounce: 1.6 };

/** GuocoLand emblem: three red arcs over a blue fan. */
function emblem(c: C, f: HeroFrame, s: number, h: number, R: number, d: number) {
  const m = c.m, n = c.lod ? 5 : 12;
  const band = (r0: number, r1: number, a0: number, a1: number, dd: number, surf: HeroSurface) => {
    m.use(surf);
    const q = (r: number, a: number, z: number) => P(f, s + r * Math.cos(a), h + r * Math.sin(a), z);
    for (let i = 0; i < n; i++) {
      const A = a0 + ((a1 - a0) * i) / n, B = a0 + ((a1 - a0) * (i + 1)) / n;
      m.quad(q(r1, A, dd), q(r1, B, dd), q(r0, B, dd), q(r0, A, dd));
      if (c.lod === 0) { m.quad(q(r1, A, dd - 0.2), q(r1, B, dd - 0.2), q(r1, B, dd), q(r1, A, dd)); m.quad(q(r0, B, dd - 0.2), q(r0, A, dd - 0.2), q(r0, A, dd), q(r0, B, dd)); }
    }
  };
  const blue: HeroSurface = { mat: 'emissive', tint: '#2a3f9e', glow: 2.2, glowColor: '#4a5cff' };
  const red: HeroSurface = { mat: 'emissive', tint: '#d81e3a', glow: NL.sign, glowColor: '#ff2848' };
  for (let i = 0; i < 3; i++) band(R * (0.55 + i * 0.32), R * (0.77 + i * 0.32), 1.9, 2.95, d, blue);
  for (let i = 0; i < 3; i++) band(R * (0.6 + i * 0.32), R * (0.82 + i * 0.32), 1.45, 2.45, d + 0.15, red);
}

function plantBox(c: C, u: number, w: number, du: number, dw: number, h: number, base: number, surf: HeroSurface, louv = true) {
  const m = c.m, f = lf(u, w, u + du, w);
  m.use(surf);
  if (c.lod === 0) { bevelBox(m, f, 0, base, -dw, du, base + h, 0, 0.06); bx(m, f, 0, base, -dw, du, base + h, 0, SIDES.back); }
  else bx(m, f, 0, base, -dw, du, base + h, 0, 31);
  if (louv && c.lod < 2) {
    louvres(c, f, du * 0.12, base + h * 0.25, du * 0.88, base + h * 0.8, 0.13);
    m.use(S.frame); bx(m, f, -0.1, base, -dw - 0.1, du + 0.1, base + 0.25, 0.1, 31);
  }
}
export { plantBox };

function roof(c: C) {
  const m = c.m, r = new Rng(2020);
  // White cylindrical plant drum with dark openings.
  const [cx, cz] = W(31.5, 19.5), R = 7.0, top = TOP + 3.6, seg = [48, 24, 12][c.lod];
  m.use(S.white); m.cyl(cx, cz, R, y(DECK), y(top), seg, R, false);
  const ring = (rr: number): Vec2[] => Array.from({ length: seg }, (_, k) => [cx + rr * Math.cos((k / seg) * 2 * Math.PI), cz - rr * Math.sin((k / seg) * 2 * Math.PI)]);
  const o = ring(R), i = ring(R - 0.3);
  for (let k = 0; k < seg; k++) {
    const j = (k + 1) % seg;
    m.use(S.white); m.quad([o[k][0], y(top), o[k][1]], [o[j][0], y(top), o[j][1]], [i[j][0], y(top), i[j][1]], [i[k][0], y(top), i[k][1]]);
    const f = frameOn(i[j], i[k]); rc(m, f, 0, top - 2, f.len, top);
  }
  m.use(S.roof); m.cap(i, y(top - 2));
  if (c.lod < 2) for (const a of [-70, -35, 0, 40, 80, 150]) {
    const t = (a * Math.PI) / 180, p = (da: number, rr: number): Vec2 => W(31.5 + rr * Math.sin(t + da), 19.5 - rr * Math.cos(t + da));
    const f = frameOn(p(-0.09, R + 0.02), p(0.09, R + 0.02));
    m.use(S.dark); rc(m, f, 0, TOP - 0.6, f.len, TOP + 1.5);
    if (c.lod === 0) { m.use(S.white); rv(m, f, 0, TOP - 0.6, f.len, TOP + 1.5, 0, 0.18); }
  }
  // Cooling towers inside the drum.
  for (let k = 0; k < 3; k++) {
    plantBox(c, 27 + k * 3.1, 17, 2.8, 5, 2.4, top - 2, S.plantGrey, false);
    if (c.lod < 2) { const [x, z] = W(28.4 + k * 3.1, 19.5); m.use(S.dark); m.cyl(x, z, 1.1, y(top + 0.4), y(top + 0.7), c.lod ? 8 : 16); }
  }
  // Plant in front of the drum and over the slab.
  plantBox(c, 29, 10.2, 4.5, 2.2, 2.6, DECK, S.plantGrey);
  plantBox(c, 36, 12.5, 3.5, 2.5, 2.2, DECK, S.white);
  plantBox(c, 1.5, 8, 5, 3.2, 2.3, DECK, S.white, false);
  plantBox(c, 3, 16, 9, 7, 2.4, DECK, S.plantGrey);
  plantBox(c, 14, 9, 8, 5, 1.8, DECK, S.duct);
  if (c.lod === 2) return;
  // Duct runs.
  m.use(S.duct);
  bx(m, STREET, 6.5, DECK + 0.6, -10.4, 14, DECK + 1.4, -9.4, 63);
  bx(m, STREET, 12, DECK + 0.8, -20, 25, DECK + 1.7, -18.8, 63);
  bx(m, STREET, 17, DECK + 0.8, -18.8, 18.2, DECK + 1.7, -14, 63);
  for (let k = 0; k < 6; k++) plantBox(c, 13.5 + (k % 3) * 3.2, 21.5 + Math.floor(k / 3) * 2.6, 2.2, 1.6, 1.3, DECK, k % 2 ? S.plantGrey : S.duct, false);
  if (c.lod) return;
  m.use(S.steel);
  for (let k = 0; k < 4; k++) { const [x0, z0] = W(1, 13 + k * 0.5), [x1, z1] = W(24, 15 + k * 0.5); tube(m, [x0, y(DECK + 0.5), z0], [x1, y(DECK + 0.5), z1], 0.12); }
  for (let k = 0; k < 10; k++) { const [x, z] = W(r.range(8, 22), r.range(7, 8)); m.cyl(x, z, 0.25, y(DECK), y(DECK + r.range(0.6, 1.2)), 8); }
  // Building maintenance unit on rails.
  m.use(S.frame);
  for (const w of [7.2, 8.6]) bx(m, STREET, 8, DECK, -w - 0.1, 24, DECK + 0.15, -w, 29);
  m.use(S.white); bevelBox(m, STREET, 23, DECK + 0.15, -9, 25.5, DECK + 1.6, -7);
  const [ax, az] = W(24.2, 8), [bx2, bz] = W(26, 5.6);
  tube(m, [ax, y(DECK + 1.6), az], [ax, y(TOP + 1.4), az], 0.25, 8);
  tube(m, [ax, y(TOP + 1.4), az], [bx2, y(TOP + 1.6), bz], 0.18, 6);
}

export function tower(c: C) {
  const m = c.m, r = runs(c.lod);
  const bridge = CROWN0 - PITCH;
  const all = [...r.front, ...r.back];
  for (const run of all) {
    curtain(c, run, { h0: T0, pitch: PITCH, floors: FLOORS, floor0: 5 });
    screen(c, run, CROWN0, TOP, 3);
  }
  for (const run of r.slot) curtain(c, run, { h0: T0, pitch: PITCH, floors: FLOORS - 1, floor0: 5 });
  const over: Run = { pts: [A0, B0], id: 11, detail: 1, bays: 2 };
  curtain(c, over, { h0: bridge, pitch: PITCH, floors: 1, floor0: 5 + FLOORS - 1 });
  screen(c, over, CROWN0, TOP, 3);
  m.use(S.dark); m.cap([A0, B0, B1, A1], y(bridge), true);
  // Corner posts.
  if (c.lod < 2) {
    m.use(S.frame);
    const f = frameOn(SE, A0);
    for (const s of [0, f.len, f.len + SLOT1 - SLOT0]) { const w = s ? 0.2 : 0.12; m.use(s ? S.post : S.frame); bx(m, f, s - w, T0, -w, s + w, s ? bridge : TOP, 0.08, 61); }
    m.use(S.frame);
    for (const run of all) for (let i = 0; i + 1 < run.pts.length; i++) { const g = frameOn(run.pts[i], run.pts[i + 1]); bx(m, g, 0, TOP - 0.12, 0, g.len, TOP + 0.04, 0.08, 49); }
  }
  parapet(c, towerRing(c.lod), TOP, DECK);
  roof(c);
  // Crown sign.
  const f = frameOn(SE, A0), h = CROWN0 + 1.1;
  emblem(c, f, 5.0, h + 0.6, 2.8, 0.45);
  // Solid letters stay legible from across the bay, where atlas text breaks up.
  // One face per letter keeps them out of the relief bake.
  const L = LETTERS[c.lod], k = 17.5 / 1000, n: Vec3 = [f.n[0], 0, f.n[1]];
  m.use(WORDMARK);
  L.e.forEach((end, j) => {
    const run = L.i.slice(j ? L.e[j - 1] : 0, end), lo = Math.min(...run), hi = Math.max(...run), pos: Vec3[] = [], uv: Vec2[] = [];
    for (let i = lo; i <= hi; i++) { const a = 6.4 + L.p[i * 2] * k, b = h + 2.2 + (L.p[i * 2 + 1] - L.h / 2) * k; pos.push(P(f, a, b, 0.4)); uv.push([a, b]); }
    m.raw(pos, pos.map(() => n), uv, run.map((i) => i - lo));
  });
  if (c.lod === 0) { m.use(S.frame); for (const hh of [h + 1.4, h + 3.2]) bx(m, f, 7.5, hh, 0.1, 22, hh + 0.08, 0.3, 49); }
}
