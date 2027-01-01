import type { Batch, Surf, V3 } from '../../kit/batch';
import { steps } from './atrium';
import { type Ctx, L_, lit, M } from './ctx';
import { annulus, archHole, archPts, archivolt, cap, face, facing, fluted, grid, type Kit, limb, mould, P, pane, rbox, S, slab, turn, wall } from './geo';
import * as L from './layout';
import type { Box2, P2 } from './layout';
import { bench, bookcase, books, chair, exitSign, pendant, vent } from './props';

const { F1, LIB, LST, LSTH } = L, TAU = Math.PI * 2;
type C = { x: number; z: number; r: number };
const at = (c: C, r: number, a: number): P2 => [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r];
const inward = (k: Kit, c: C, r: number, a: number, y: number, f: () => void) => { const [x, z] = at(c, r, a); k.at(x, y, z, facing(a + Math.PI), f); };
const spotAt = (c: Ctx, o: C, r: number, a: number, y: number, pose: string, out = false, e = {}) => { const [x, z] = at(o, r, a), s = out ? 1 : -1; c.spot(x, y, z, Math.cos(a) * s, Math.sin(a) * s, pose, e); };
const IVORY = S(0xd0cabd, 0.75, P.plaster), LIBW = S(0xd8c8ac, 0.75, P.plaster);

/** Inward cylindrical wall with gaps [a0, a1, height]. */
function drum(b: Batch, o: C, r: number, y0: number, y1: number, gaps: [number, number, number][], seg = 64) {
  const ds = gaps.map(([a, e, h]) => { const s = ((a % TAU) + TAU) % TAU; return { a: s, e: s + e - a, h }; }).sort((p, q) => p.a - q.a);
  const n = (s: number) => Math.max(2, Math.ceil((s / TAU) * seg));
  ds.forEach((d, i) => {
    const e = (i === ds.length - 1 ? ds[0].a + TAU : ds[i + 1].a) - d.e;
    turn(b, o.x, o.z, [[r, y1], [r, y0]], d.e, d.e + e, n(e));
    if (y0 + d.h < y1) turn(b, o.x, o.z, [[r, y1], [r, y0 + d.h]], d.a, d.e, n(d.e - d.a));
  });
}
function ring(b: Batch, o: C, r: number, prof: P2[], seg = 64) {
  const p = prof.map(([d, y]): P2 => [r - d, y]);
  if (prof[0][0] > 0) p.unshift([r, prof[0][1]]);
  turn(b, o.x, o.z, p.reverse(), 0, TAU, seg);
}

export type Side = 'w' | 'e' | 'n' | 's';
export type Gaps = Partial<Record<Side, [number, number, number]>>;
/** Four walls of a rectangular room; f runs in each wall's frame (u from -len/2 to len/2). */
export function shell(k: Kit, B: Box2, y: number, h: number, floor: Surf | null, wl: Surf, ceil: Surf | null, gaps: Gaps, each?: (side: Side, len: number, gap: number | null, hw: number) => void) {
  if (floor) { k.a.use(floor); slab(k.a, B, y); }
  if (ceil) { k.a.use(ceil); slab(k.a, B, y + h, true); }
  const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, W = B.x1 - B.x0, D = B.z1 - B.z0;
  const sides = [['n', cx, B.z0, 0, W, 1, cx], ['s', cx, B.z1, Math.PI, W, -1, cx], ['w', B.x0, cz, Math.PI / 2, D, -1, cz], ['e', B.x1, cz, -Math.PI / 2, D, 1, cz]] as const;
  for (const [s, x, z, rot, len, sg, mid] of sides) {
    const g = gaps[s], u = g ? (g[0] - mid) * sg : 0;
    k.at(x, y, z, rot, () => {
      k.a.use(wl); wall(k.a, -len / 2, len / 2, 0, h, g ? [[u - g[1], 0, u + g[1], g[2]]] : []);
      each?.(s, len, g ? u : null, g ? g[1] : 0);
    });
  }
}
/** Tunnel lining between two rooms. */
export function neck(b: Batch, B: Box2, y: number, h: number, alongX: boolean, s: Surf, fl: Surf) {
  b.use(fl); slab(b, B, y);
  b.use(s); slab(b, B, y + h, true);
  if (alongX) for (const [z, n] of [[B.z0, 1], [B.z1, -1]]) face(b, [B.x0, y, z], [B.x1, y, z], [B.x1, y + h, z], [B.x0, y + h, z], [0, 0, n]);
  else for (const [x, n] of [[B.x0, 1], [B.x1, -1]]) face(b, [x, y, B.z0], [x, y, B.z1], [x, y + h, B.z1], [x, y + h, B.z0], [n, 0, 0]);
}

function slim(c: Ctx, b: Batch, x: number, z: number, y: number, h: number, r: number, s: Surf = LIBW, base: Surf = s, capital: Surf = s) {
  b.use(base); turn(b, x, z, [[r * 1.35, y], [r * 1.35, y + 0.12], [r * 1.15, y + 0.2], [r, y + 0.3]], 0, TAU, 14);
  b.use(s); if (c.hi) fluted(b, x, y + 0.3, z, r, r * 0.88, h - 0.6, 12, 1); else turn(b, x, z, [[r, y + 0.3], [r * 0.88, y + h - 0.3]], 0, TAU, 10);
  b.use(capital); turn(b, x, z, [[r * 0.88, y + h - 0.3], [r * 1.05, y + h - 0.22], [r * 1.3, y + h - 0.08]], 0, TAU, 14);
  b.cube(x, y + h - 0.08, z, r * 2.8, 0.08, r * 2.8, 'Y');
}

/** Barrel vault over a corridor running along local x in [-len/2, len/2]. */
function vault(b: Batch, len: number, half: number, y: number, rise: number, x0 = -len / 2, x1 = len / 2) {
  grid(b, 1, 12, (u, v): V3 => { const a = v * Math.PI; return [x0 + (x1 - x0) * u, y + Math.sin(a) * rise, Math.cos(a) * half]; }, (_u, v): V3 => [0, -Math.sin(v * Math.PI) - 0.1, -Math.cos(v * Math.PI)]);
}
function lunette(b: Batch, half: number, y: number, rise: number, glazed: boolean) {
  const pts = (k: number): P2[] => Array.from({ length: 13 }, (_, i): P2 => [Math.cos((i / 12) * Math.PI) * half * k, y + Math.sin((i / 12) * Math.PI) * rise * k]);
  b.use(IVORY); b.poly(pts(1.02), 0);
  if (!glazed) return;
  b.use(M.day); b.poly(pts(0.7), 0.02);
  b.use(M.frame); for (const u of [-0.6, 0, 0.6]) b.box(u - 0.03, y, 0.02, u + 0.03, y + rise * (u ? 0.6 : 0.7), 0.06, 'z');
  b.box(-half * 0.7, y, 0.02, half * 0.7, y + 0.06, 0.06, 'z');
}

/** A run of the Supreme Court corridors: paired fluted columns, entablature and a barrel vault. */
function* hallRun(c: Ctx, B: Box2, alongX: boolean, gaps: Gaps, open: (u: number) => boolean, oculus?: number) {
  const k = c.rooms, b = k.a, H = L.CORR_H, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  const len = alongX ? B.x1 - B.x0 : B.z1 - B.z0, half = (alongX ? B.z1 - B.z0 : B.x1 - B.x0) / 2, vh = half - 0.9;
  shell(k, B, F1, H, M.deco, IVORY, null, gaps, (s, l, gap, hw) => {
    const long = (s === 'n' || s === 's') === alongX;
    for (const [p, q] of gap === null ? [[-l / 2, l / 2]] : [[-l / 2, gap - hw], [gap + hw, l / 2]]) if (q - p > 0.05) { b.use(M.slate); mould(b, p, q, [[0.03, 0], [0.03, 0.22], [0, 0.24]], 0, false); }
    if (!long) { lunette(b, vh, H, L.VAULT, true); if (gap !== null && hw < 1.6) exitSign(c, b, gap, 3.6); return; }
    b.use(IVORY); mould(b, -l / 2, l / 2, [[0, H - 0.7], [0.9, H - 0.7], [0.95, H - 0.6], [0.95, H - 0.3], [1.05, H - 0.2], [1.05, H], [0.8, H]], 0, false);
    const n = Math.round(l / 4.4), p = l / n;
    for (let i = 0; i < n; i++) {
      const u = -l / 2 + (i + 0.5) * p;
      if (gap !== null && Math.abs(u - gap) < hw + 1.2) continue;
      if (i % 2 === 0) { // timber double door
        b.use(M.teak); rbox(b, u - 0.8, 0, 0, u + 0.8, 2.7, 0.06, 0.01);
        b.use(S(0x5a3020, 0.45, P.wood)); for (const d of [-0.38, 0.38]) for (const v of [0.3, 1.4]) rbox(b, u + d - 0.26, v, 0.06, u + d + 0.26, v + 0.9, 0.08, 0.01);
        b.use(M.brass); for (const d of [-0.08, 0.08]) b.box(u + d - 0.015, 0.95, 0.06, u + d + 0.015, 1.2, 0.12);
      } else { // glazed bay
        b.use(S(0x6a747a, 0.2, P.day)); pane(b, u - 1, 0.9, u + 1, 3.1, 0.02);
        b.use(M.frame); for (const d of [-1, -0.33, 0.33, 1]) b.box(u + d - 0.04, 0.9, 0, u + d + 0.04, 3.1, 0.08, 'z');
        for (const v of [0.9, 1.65, 2.4, 3.1]) b.box(u - 1.04, v - 0.04, 0, u + 1.04, v + 0.04, 0.08, 'z');
        k.d.at(u, 0, 0.4, 0, () => bench(k.d, 1.8, M.teak));
      }
    }
  });
  yield;
  const W = (u: number, v: number): P2 => (alongX ? [cx + u, cz + v] : [cx - v, cz + u]);
  const n = Math.round(len / 4.4), p = len / n;
  for (let i = 0; i <= n; i++) {
    const u = Math.max(-len / 2 + 0.4, Math.min(len / 2 - 0.4, -len / 2 + i * p));
    for (const s of [-1, 1]) {
      const [x, z] = W(u, s * (half - 0.65));
      if (open(alongX ? x : z) && s > 0) continue;
      slim(c, b, x, z, F1, H - 0.7, 0.2, IVORY, M.slate, M.slate); c.col.post(x, z, 0.26, F1);
    }
    if (i < n) {
      const [x, z] = W(-len / 2 + (i + 0.5) * p, 0);
      if (oculus === undefined || Math.abs(-len / 2 + (i + 0.5) * p - oculus) > 2.5) pendant(b, x, F1 + H + L.VAULT, z, 1.3);
      c.pool(x, F1, z, 2.6, 0.55);
    }
  }
  b.push(cx, F1, cz, alongX ? 0 : -Math.PI / 2); b.use(IVORY);
  if (oculus === undefined) vault(b, len, vh, H, L.VAULT);
  else {
    const o = oculus, r = L.OCULUS.r, e = 1.8;
    vault(b, len, vh, H, L.VAULT, -len / 2, o - e); vault(b, len, vh, H, L.VAULT, o + e, len / 2);
    for (const [x, s] of [[o - e, 1], [o + e, -1]]) for (const q of [1, -1]) { b.push(x, 0, 0, (s * q * Math.PI) / 2); lunette(b, vh, H, L.VAULT, false); b.pop(); }
    const O = { x: o, z: 0, r };
    b.use(IVORY); for (const s of [-1, 1]) face(b, [o - e, H - 0.1, s * vh], [o + e, H - 0.1, s * vh], [o + e, H + 0.2, s * vh], [o - e, H + 0.2, s * vh], [0, 0, -s]);
    b.use(IVORY); cap(b, [[o - e, -vh], [o + e, -vh], [o + e, vh], [o - e, vh]], H, false, [Array.from({ length: 32 }, (_, i) => at(O, r, (i / 32) * TAU))]);
    ring(b, O, r + 0.3, [[0, H - 0.15], [0.15, H - 0.15], [0.3, H], [0.3, H + 0.5]], 32);
    turn(b, o, 0, [[r, H + 0.5], [r + 0.5, H + 0.5]].reverse() as P2[], 0, TAU, 32);
    b.use(M.day); turn(b, o, 0, [[r + 0.5, H + 1.8], [r + 0.5, H + 0.5]], 0, TAU, 32);
    b.use(M.frame); for (let i = 0; i < 16; i++) { const [x, z] = at(O, r + 0.47, (i / 16) * TAU); b.box(x - 0.05, H + 0.5, z - 0.05, x + 0.05, H + 1.8, z + 0.05, 'yY'); }
    b.use(IVORY); annulus(b, o, 0, 0, r + 0.5, H + 1.8, false, 0, TAU, 32);
  }
  b.pop();
}

function* corridor(c: Ctx) {
  const K = L.LINK, g: [number, number, number] = [L.D_CORR.z, 1.4, 3.4], kg: [number, number, number] = [L.OCULUS.x, 2.6, L.CORR_H];
  yield* hallRun(c, L.CORR, true, { w: g, e: g, s: kg }, (x) => x > K.x0 - 0.5 && x < K.x1 + 0.5);
  yield; yield* hallRun(c, K, false, { n: kg, s: kg }, () => false, L.OCULUS.z - (K.z0 + K.z1) / 2);
  for (const [x, z, s] of [[-34, -7.2, -1], [-40, -4.0, 1], [-46, -7.2, -1]]) c.spot(x, F1, z, 0.3, s, 'look');
  c.spot(-53, F1, 5, 0.5, -1, 'photo');
}

function* lobby(c: Ctx) {
  const k = c.rooms, b = k.a, d = k.d, B = L.LOBBY, H = L.LOBBY_H, A = L.AISLE, AH = L.AISLE_H;
  const I = L.box(B.x0 + A, B.x1 - A, B.z0 + A, B.z1 - A), kg: [number, number, number] = [L.OCULUS.x, 2.6, L.CORR_H];
  const red = S(0x7a4430, 0.55, P.coffer);
  // floor around the void
  b.use(M.deco); cap(b, L.ringOf(B), F1, true, [L.ringOf(L.VOID)]);
  b.use(IVORY); cap(b, L.ringOf(B), F1 + AH, false, [L.ringOf(I)]);
  b.use(red); b.quad([I.x0, F1 + H, I.z0], [I.x1, F1 + H, I.z0], [I.x1, F1 + H, I.z1], [I.x0, F1 + H, I.z1], [0, 0, 16, 8]);
  b.use(S(0x6a3826, 0.55, P.wood));
  for (let i = 0; i <= 16; i++) { const x = I.x0 + ((I.x1 - I.x0) * i) / 16; b.box(x - 0.09, F1 + H - 0.18, I.z0, x + 0.09, F1 + H, I.z1, 'YzZ'); }
  for (let i = 0; i <= 8; i++) { const z = I.z0 + ((I.z1 - I.z0) * i) / 8; b.box(I.x0, F1 + H - 0.17, z - 0.09, I.x1, F1 + H, z + 0.09, 'YxX'); }
  shell(k, B, F1, AH, null, IVORY, null, { n: kg }, (s, len, gap, hw) => {
    const n = Math.round(len / 4.4), p = len / n;
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (i + 0.5) * p;
      if (gap !== null && Math.abs(u - gap) < hw + 1.3) continue;
      if (s === 's' || s === 'w') {
        b.use(S(0x9aa4aa, 0.2, P.day)); b.poly(archPts(u, 0.8, 1.8, 3.4), 0.02);
        b.use(M.frame); b.box(u - 0.04, 0.8, 0.02, u + 0.04, 4.2, 0.07, 'z'); for (const v of [1.6, 2.4, 3.3]) b.box(u - 0.9, v, 0.02, u + 0.9, v + 0.06, 0.07, 'z');
      } else {
        b.use(M.teak); rbox(b, u - 0.9, 0, 0, u + 0.9, 2.8, 0.06, 0.01);
        b.use(M.day); b.poly(archPts(u, 2.95, 1.8, 1.1), 0.02);
        b.use(M.brass); b.box(u - 0.02, 0, 0.06, u + 0.02, 2.8, 0.08, 'z');
      }
      d.at(u, 0, 0.45, 0, () => bench(d, 2, M.teak));
    }
  });
  yield;
  // arcade carrying the upper walls
  const cx = (I.x0 + I.x1) / 2, cz = (I.z0 + I.z1) / 2, W = I.x1 - I.x0, D = I.z1 - I.z0;
  for (const [x, z, rot, len, n] of [[cx, I.z0, 0, W, 4], [cx, I.z1, Math.PI, W, 4], [I.x0, cz, Math.PI / 2, D, 2], [I.x1, cz, -Math.PI / 2, D, 2]]) {
    const p = len / n, aw = p - 1.1, ah = 4.5;
    const us = Array.from({ length: n }, (_, i) => -len / 2 + (i + 0.5) * p);
    for (const back of [0, 1]) k.at(x, F1, z, rot + back * Math.PI, () => {
      for (const q of k.all) q.push(0, 0, back ? 0.5 : 0);
      b.use(IVORY); wall(b, -len / 2, len / 2, 0, back ? AH : H, us.map((u) => [u - aw / 2, 0, u + aw / 2, ah]));
      for (const u of us) {
        b.use(IVORY); archHole(b, u, 0, aw, ah, back ? 0.01 : 0.5, 12, false);
        archivolt(b, u, ah - aw / 2, aw / 2, 0.16, 0.06, 12);
        if (back) continue;
        vent(b, u, 6.6, aw * 0.7, 0.8);
        b.use(IVORY); mould(b, u - aw / 2, u + aw / 2, [[0.1, 5.6], [0.18, 5.75], [0.18, 5.9], [0, 5.9]]);
        for (let v = -aw / 2 + 0.1; v < aw / 2; v += 0.22) b.box(u + v - 0.05, 5.9, 0, u + v + 0.05, 6.3, 0.1, 'zy');
        b.box(u - aw / 2, 6.3, 0, u + aw / 2, 6.4, 0.14, 'z');
      }
      if (!back) {
        b.use(IVORY); mould(b, -len / 2, len / 2, [[0.1, 5.1], [0.2, 5.25], [0.2, 5.4], [0, 5.4]], 0, false);
        mould(b, -len / 2, len / 2, [[0.1, H - 0.5], [0.3, H - 0.3], [0.3, H]], 0, false);
        for (let i = 0; i <= n; i++) {
          const u = -len / 2 + i * p;
          b.use(IVORY); rbox(b, u - 0.4, 0, -0.5, u + 0.4, H, 0.2, 0.03);
          b.use(M.slate); b.box(u - 0.43, 0, -0.53, u + 0.43, 0.3, 0.23, 'y'); b.box(u - 0.43, 3.0, -0.53, u + 0.43, 3.12, 0.23);
        }
      }
      for (const q of k.all) q.pop();
    });
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + i * p, co = Math.cos(rot), si = Math.sin(rot);
      c.col.post(x + u * co - 0.15 * si, z - u * si - 0.15 * co, 0.5, F1);
      const m = u + p / 2; c.pool(x + m * co - 2 * si, F1, z - m * si - 2 * co, 2.2, 0.5);
      pendant(b, x + m * co - 1.8 * si, F1 + AH, z - m * si - 1.8 * co, 0.8);
    }
    yield;
  }
  // void over the lower foyer with its marble parapet
  const V = L.VOID;
  shell(k, V, F1 - 4.5, 4.5, M.deco, IVORY, null, {});
  for (const [x0, z0, x1, z1] of [[V.x0, V.z0, V.x1, V.z0 + 0.3], [V.x0, V.z1 - 0.3, V.x1, V.z1], [V.x0, V.z0, V.x0 + 0.3, V.z1], [V.x1 - 0.3, V.z0, V.x1, V.z1]]) {
    b.use(S(0xd0ccc4, 0.3, P.marble)); b.box(x0, F1, z0, x1, F1 + 1.0, z1, 'y');
    b.use(M.slate); b.box(x0 - 0.02, F1, z0 - 0.02, x1 + 0.02, F1 + 0.15, z1 + 0.02, 'y');
    b.use(M.teak); rbox(b, x0 - 0.04, F1 + 1.0, z0 - 0.04, x1 + 0.04, F1 + 1.08, z1 + 0.04, 0.02, true);
  }
  // octagonal lanterns
  for (const x of [cx - 4.5, cx + 4.5]) {
    const y = F1 + 6;
    b.use(M.black); for (const [i, j] of [[-0.2, -0.2], [0.2, -0.2], [0, 0.25]]) b.tube([x + i, F1 + H, cz + j], [x + i, y + 0.5, cz + j], 0.012, 4);
    b.use(S(0xffe6c0, 0.5, 0, 0, 3.5)); b.lathe(x, y, cz, [[0.05, -0.5], [0.5, -0.2], [0.5, 0.2], [0.25, 0.5]], 8);
    b.use(M.black); for (const v of [-0.2, 0.2]) turn(b, x, cz, [[0.52, y + v - 0.02], [0.52, y + v + 0.02]], 0, TAU, 8);
    c.pool(x, F1, cz, 4, 0.5);
  }
  k.at(I.x0 + 0.21, F1, cz, Math.PI / 2, () => { b.use(S(0x6a2a20, 0.6, P.grain)); b.box(-0.35, 1.0, 0, 0.35, 2.9, 0.02, 'z'); });
  c.spot(cx - 2, F1, V.z0 - 0.5, 0, 1, 'look'); c.spot(cx + 1, F1, V.z1 + 0.5, 0, -1, 'photo'); c.spot(V.x1 + 0.6, F1, cz, -1, 0, 'look');
  c.spot(cx - 6, F1, cz - 2, 1, 0, 'talk'); c.spot(cx - 5, F1, cz - 2, -1, 0, 'talk'); c.spot(cx + 3, F1, B.z1 - 1.2, 0, 1, 'look');
}

function* library(c: Ctx) {
  const k = c.rooms, b = k.a, d = k.d, o = LIB, seg = c.n(72, 36), Mz = F1 + o.mezz, sp = F1 + o.spring, N = 16, r = c.r;
  const hc = Math.asin(1.4 / o.r), hs = Math.asin(1.0 / o.r), sg: [number, number, number] = [Math.PI - hs, Math.PI + hs, 2.8];
  b.use(M.parquet); annulus(b, o.x, o.z, 0, o.r, F1, true, 0, TAU, seg);
  b.use(LIBW); drum(b, o, o.r, F1, Mz, [[-hc, hc, 3.4], sg], seg); drum(b, o, o.r, Mz, sp - 0.4, [sg], seg);
  neck(b, L.box(o.x + 7.6, L.CORR.x0, -7, -4.2), F1, 3.4, true, M.teak, M.deco);
  inward(k, o, 7.6, 0, F1, () => { b.use(M.teak); for (const q of [-1, 1]) b.box(q < 0 ? -1.6 : 1.4, 0, -0.3, q < 0 ? -1.4 : 1.6, 3.6, 0.1, 'zy'); b.box(-1.4, 3.4, -0.3, 1.4, 3.6, 0.1, 'z'); exitSign(c, b, 0, 3.42, 0.1); });
  b.use(M.parquet); annulus(b, o.x, o.z, o.col - 0.25, o.r, Mz, true, 0, TAU, seg);
  b.use(LIBW); annulus(b, o.x, o.z, o.col - 0.25, o.r, Mz - 0.45, false, 0, TAU, seg);
  ring(b, o, o.col - 0.25, [[0, Mz - 0.45], [0.06, Mz - 0.4], [0.06, Mz - 0.25], [0.14, Mz - 0.15], [0.14, Mz], [0, Mz]], seg);
  // switchback stair behind the west wall
  const H = LSTH;
  for (const y of [F1, Mz]) neck(b, L.box(H.x1, o.x - 7.7, o.z - 1, o.z + 1), y, 2.8, true, LIBW, M.parquet);
  shell(k, H, F1, 7.2, M.parquet, LIBW, LIBW, { e: [o.z, 1, 6.9] });
  b.use(LIBW); b.box(H.x1 - 0.01, F1 + 2.8, o.z - 1, H.x1, Mz, o.z + 1, 'X');
  const st = S(0x9a6a48, 0.5, P.step); steps(b, LST, st); steps(b, L.LST2, st);
  b.use(M.parquet); b.floor(H.x0, H.z0, LST.zb, H.z1, LST.yb, 100); b.floor(LST.za, H.z0, H.x1, H.z1, Mz, 100);
  b.use(LIBW); b.floor(LST.za, H.z0, H.x1, H.z1, Mz - 0.3, 100, true);
  b.box(LST.zb, F1, o.z - 0.1, LST.za, Mz + 1, o.z + 0.1, 'y'); b.box(LST.za, F1, o.z, LST.za + 0.1, Mz - 0.3, H.z1); b.box(LST.za, Mz, H.z0, LST.za + 0.1, Mz + 1, o.z);
  b.use(M.day); face(b, [H.x0 + 0.02, LST.yb + 1, o.z - 1], [H.x0 + 0.02, LST.yb + 1, o.z + 1], [H.x0 + 0.02, LST.yb + 3.5, o.z + 1], [H.x0 + 0.02, LST.yb + 3.5, o.z - 1], [1, 0, 0]);
  c.pool(H.x1 - 1, F1, o.z, 3, 1.2);
  yield;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * TAU, [x, z] = at(o, o.col, a);
    slim(c, b, x, z, F1, o.mezz - 0.45, 0.2); slim(c, b, x, z, Mz, sp - 0.4 - Mz, 0.14);
    c.col.post(x, z, 0.25, F1);
    if (i % 4 === 3) yield;
  }
  const nb = c.n(240, 100);
  b.use(M.frame);
  for (let i = 0; i < nb; i++) { const [x, z] = at(o, o.col, (i / nb) * TAU); b.box(x - 0.012, Mz, z - 0.012, x + 0.012, Mz + 1.0, z + 0.012, 'yY'); }
  b.use(M.teak); turn(b, o.x, o.z, [[o.col - 0.05, Mz + 1.0], [o.col + 0.05, Mz + 1.0], [o.col + 0.05, Mz + 1.07], [o.col - 0.05, Mz + 1.07], [o.col - 0.05, Mz + 1.0]], 0, TAU, seg);
  b.use(LIBW); annulus(b, o.x, o.z, o.col, o.r, sp - 0.4, false, 0, TAU, seg);
  ring(b, o, o.col + 0.2, [[0, sp - 0.4], [0.4, sp - 0.4], [0.45, sp - 0.2], [0.6, sp], [0.6, sp + 0.1], [0.4, sp + 0.1]], seg);
  // dome: sixteen facets, each with a deep arched window, then the ribbed shell
  const R = o.col - 0.2, dh = 2.5, dy = sp + 0.1 + dh, fw = 2 * R * Math.tan(Math.PI / N), ap = R;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    inward(k, o, ap, a, sp + 0.1, () => {
      const w = 1.4, h = 2.25, y0 = 0.12;
      b.use(S(0x9c9a94, 0.8, P.plaster)); wall(b, -fw / 2 - 0.01, fw / 2 + 0.01, 0, dh, [[-w / 2, y0, w / 2, y0 + h]]);
      archHole(b, 0, y0, w, h, 0.001, 12, false);
      L_(b, lit(1, 1.0, 1), () => { b.use(M.white); archHole(b, 0, y0, w, h, 0.7, 12); });
      b.use(M.day); b.poly(archPts(0, y0, w, h, 12), -0.7);
      b.use(M.frame); b.box(-0.02, y0, -0.7, 0.02, y0 + h, -0.66, 'z'); for (const v of [0.45, 0.9, 1.25]) b.box(-w / 2, y0 + v, -0.7, w / 2, y0 + v + 0.035, -0.66, 'z');
    });
  }
  const RR = R / Math.cos(Math.PI / N), end = Math.acos(0.8 / RR);
  const dome = (a: number, t: number, inset = 0): V3 => { const rr = RR * Math.cos(t) - inset; return [o.x + Math.cos(a) * rr, dy + o.dome * Math.sin(t), o.z + Math.sin(a) * rr]; };
  b.use(LIBW); annulus(b, o.x, o.z, R - 0.01, RR, dy, false, 0, TAU, seg);
  b.use(S(0x8e8c88, 0.8, P.plaster));
  grid(b, seg, 16, (u, v) => dome(u * TAU, v * end), (u): V3 => [-Math.cos(u * TAU), -0.6, -Math.sin(u * TAU)], (u, v) => [u * 30, v * 8], (_u, v) => lit(1 - 0.3 * v));
  b.use(S(0x9a9894, 0.8, P.plaster));
  for (let i = 0; i < N * 2; i++) { const a = ((i + 1) / (N * 2)) * TAU; L_(b, lit(0.8), () => limb(b, Array.from({ length: 12 }, (_, j) => [...dome(a, (j / 11) * end, 0.01), 0.025]), 4)); }
  const ey = dome(0, end)[1];
  ring(b, o, 0.95, [[0, ey - 0.1], [0.15, ey - 0.05], [0.15, ey + 0.2]], 24);
  b.use(M.dark); annulus(b, o.x, o.z, 0, 0.85, ey + 0.15, false, 0, TAU, 24);
  yield;
  // shelving on both tiers, tall glazed doors between
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    if (i !== 8) inward(k, o, o.r - 0.12, a, Mz, () => { if (i === 12) { b.use(LIBW); pane(b, -1, 0, 1, 3, 0.05); exitSign(c, b, 0, 2.6, 0.05); } else bookcase(b, 2.7, 2.5, 0.4, 0.5, true); });
    if (i !== 0 && i !== 8) {
      inward(k, o, o.r - 0.1, a, F1, () => {
        if (i % 4 === 2) {
          b.use(S(0x8a9a80, 0.2, P.day)); pane(b, -1.0, 0.2, 1.0, 3.3, 0.08); b.use(M.teak);
          for (const u of [-1, 0, 1]) b.box(u - 0.05, 0.2, 0, u + 0.05, 3.3, 0.14, 'z'); for (const v of [0.2, 1.2, 2.5, 3.3]) b.box(-1.05, v - 0.05, 0, 1.05, v + 0.05, 0.14, 'z');
        } else bookcase(b, 2.5, 2.7, 0.42, 0.7, i % 2 === 0);
      });
      if (i % 4 !== 2) { const [x, z] = at(o, o.r - 0.35, a); c.col.rect(x, z, 1.25, 0.22, facing(a), F1); }
    }
    const [x, z] = at(o, 6.8, a); c.pool(x, F1, z, 1.6, 0.55);
    b.use(M.lamp); b.cyl(x, Mz - 0.47, z, 0.08, 0.02, 8);
    if (i % 2 === 0) yield;
  }
  c.col.arc(o.x, o.z, o.r - 0.5, Math.PI + 0.16, Math.PI * 3 - 0.16, Mz - 0.5, Mz + 2.5);
  // four quadrant reading desks
  for (let q = 0; q < 4; q++) {
    const a0 = (q / 4) * TAU + 0.28, a1 = ((q + 1) / 4) * TAU - 0.28, r0 = 2.4, r1 = 3.45, y = F1 + 0.76, top = F1 + 1.5;
    b.use(M.teak);
    turn(b, o.x, o.z, [[r0, y - 0.08], [r1, y - 0.08], [r1 + 0.02, y - 0.04], [r1, y], [r0, y], [r0, y - 0.08]], a0, a1, 12);
    turn(b, o.x, o.z, [[r0, F1], [r0 + 0.12, F1], [r0 + 0.12, top], [r0 + 0.45, top], [r0 + 0.45, top + 0.06], [r0, top + 0.06], [r0, F1]], a0, a1, 12);
    turn(b, o.x, o.z, [[r0 + 0.12, y + 0.34], [r0 + 0.4, y + 0.34], [r0 + 0.4, y + 0.38], [r0 + 0.12, y + 0.38]], a0, a1, 12);
    turn(b, o.x, o.z, [[r0 + 0.3, F1], [r0 + 0.3, y]], a0, a1, 12);
    b.use(M.leather); annulus(b, o.x, o.z, r0 + 0.45, r1 - 0.06, y + 0.005, true, a0 + 0.02, a1 - 0.02, 12);
    for (const a of [a0, a1, (a0 + a1) / 2]) {
      const [x, z] = at(o, r0, a);
      b.at(x, F1, z, facing(a), () => { b.use(M.teak); b.box(-0.05, 0.76, 0, 0.05, 1.5, 0.45, 'y'); if (a !== (a0 + a1) / 2) b.box(-0.04, 0, 0, 0.04, 0.7, 1.0, 'y'); });
    }
    c.col.arc(o.x, o.z, 2.95, a0 + 0.12, a1 - 0.12, F1 - 0.5, F1 + 2, 0.5);
    for (let i = 0; i < 3; i++) {
      const a = a0 + ((a1 - a0) * (i + 0.5)) / 3, [x, z] = at(o, 3.85, a);
      d.at(x, F1, z, facing(a + Math.PI) + r.range(-0.15, 0.15), () => chair(d));
      c.col.blobs.push({ x, z, rx: 0.25, rz: 0.25, y: F1, round: true });
      const [mx, mz] = at(o, 2.95, a); c.col.blobs.push({ x: mx, z: mz, rx: 0.5, rz: 0.5, y: F1, round: true });
      const seated = (q + i) % 2 === 0;
      if (seated) spotAt(c, o, 3.85, a, F1, 'sit', false, { seat: 0.47 });
      const [bx, bz] = at(o, 3.1, a + 0.05);
      d.at(bx, y, bz, facing(a), () => { if (seated) { d.use(S(0xd8d0c0, 0.8)); d.box(-0.2, 0, -0.14, 0.2, 0.02, 0.14, 'y'); } else if (r.chance(0.6)) books(d, r); });
      // face-out books on the shelves
      const [sx, sz] = at(o, r0 + 0.25, a);
      d.at(sx, y + (i % 2) * 0.38, sz, facing(a), () => { d.push(0, 0, 0, 0, -0.25); d.use(S(r.pick([0xa83a28, 0xd8d0c0, 0x2a4a6a, 0xc09040]), 0.6, P.grain)); d.box(-0.12, 0, -0.02, 0.12, 0.28, 0.02); d.pop(); });
    }
    const [lx, lz] = at(o, r0 + 0.22, (a0 + a1) / 2);
    d.use(M.brass); d.at(lx, top + 0.25, lz, facing((a0 + a1) / 2), () => d.box(-0.9, 0, -0.06, 0.9, 0.03, 0.06)); d.tube([lx, top, lz], [lx, top + 0.25, lz], 0.015, 5);
    yield;
  }
  c.pool(o.x, F1, o.z, 4, 0.6);
  spotAt(c, o, 6.7, 2.0, F1, 'browse', true); spotAt(c, o, 4.8, 3.6, F1, 'look'); spotAt(c, o, 6.0, 4.4, Mz, 'look'); spotAt(c, o, 6.9, 5.4, Mz, 'browse', true); spotAt(c, o, 6.7, 4.7, F1, 'browse', true);
}

export function* rooms(c: Ctx) { yield* corridor(c); yield; yield* lobby(c); yield; yield* library(c); }
