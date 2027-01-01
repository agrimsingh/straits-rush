// Gabled clay roofs over both wings, the hipped roof behind the corner, the northwest gable and the rear block.
import { orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { F, N3, T3 } from './kit';
import type { Hole, Kit } from './kit';
import { reverse } from './front';
import { BACK, CLAY, FASCIA, FIXTURE, INNER, JOINERY, KERB, RAFTER, PIPE, REVEAL, RIDGE, ROSES, SOFFIT, STONES, TRIM, glass, wall } from './look';
import { shopfront } from './shops';
import { BACKF, CEIL, CORN, CUT, DECK, DEP_M, DEP_P, EAVE, FLR, GABLE, LEN_P, OVER, REAR, SET5, SKEW, STONE, TERR, THICK, W2, W3, W4, W5, WALK, endM, mx, ps } from './plan';
import { dims, farWindow, rnd, window3 } from './windows';
import type { Kind, Win } from './windows';

const PITCH = 0.42, UP: Vec3 = [0, 1, 0];
/** Eave of the lower range behind the wings. */
const LOW = 12.8;
type Side = (l: number, i?: number) => Vec2;

/** Gabled roof along one wing. `E(i)` gives the far end at inset i. */
function gableRoof(k: Kit, S: Side, l0: number, E: (i: number) => number, ridge: number, back: number, w0: number, over: number, wback: number, y1: number) {
  const H = (i: number) => EAVE + PITCH * (Math.min(i, 2 * ridge - i) + OVER);
  const P = (l: number, i: number, dh = 0) => k.wp(S(l, i), H(i) + dh);
  const out = (l: number, i: number): Vec3 => { const a = S(0, 0), b = S(l, i); return [b[0] - a[0], 0, b[1] - a[1]]; };
  const L1 = (i: number) => E(i) + over;
  const n = k.near ? 4 : 1;
  for (const [e, o] of [[-OVER, 0], [back, 1]] as const) for (let j = 0; j < n; j++) {
    const at = (i: number, t: number) => P(l0 + ((L1(i) - l0) * t) / n, i);
    k.use(CLAY[(j + o) % 3]);
    // eave along the first edge
    const q = [at(e, j), at(e, j + 1), at(ridge, j + 1), at(ridge, j)];
    const u = [q[1][0] - q[0][0], q[1][2] - q[0][2]], v = [q[3][0] - q[0][0], q[3][2] - q[0][2]];
    if (u[1] * v[0] - u[0] * v[1] > 0) k.quad(q[0], q[1], q[2], q[3]); else k.quad(q[1], q[0], q[3], q[2]);
  }
  const gable = (G: (i: number) => number, s: number, y: number, i0: number) => k.polyT([k.wp(S(G(i0), i0), y), k.wp(S(G(wback), wback), y), P(G(wback), wback, -0.1), P(G(ridge), ridge, -0.1), P(G(i0), i0, -0.1)], out(s, 0));
  k.use(BACK); k.quadT(k.wp(S(w0, wback), LOW - 0.1), k.wp(S(E(wback), wback), LOW - 0.1), P(E(wback), wback, -0.1), P(w0, wback, -0.1), out(0, 1));
  if (k.far) { gable(() => w0, -1, TERR, 0); gable(E, 1, TERR, 0); return; }
  k.use(wall('#cdd0d3', { bounce: 0.5 }));
  gable(() => w0, -1, TERR, SET5); if (y1 < EAVE) gable(E, 1, y1, SET5);
  for (const [e, s] of [[-OVER, -1], [back, 1]] as const) {
    k.use(SOFFIT); k.quadT(P(l0, e, -0.15), P(L1(e), e, -0.15), P(L1(ridge), ridge, -0.15), P(l0, ridge, -0.15), [0, -1, 0]);
    k.use(FASCIA); k.quadT(P(l0, e, -0.22), P(L1(e), e, -0.22), P(L1(e), e, 0.03), P(l0, e, 0.03), out(0, s));
    k.quadT(P(l0, e, -0.25), P(l0, ridge, -0.25), P(l0, ridge, 0.05), P(l0, e, 0.05), out(-1, 0));
    k.quadT(P(L1(e), e, -0.25), P(L1(ridge), ridge, -0.25), P(L1(ridge), ridge, 0.05), P(L1(e), e, 0.05), out(1, 0));
  }
  if (k.near) {
    k.use(RIDGE); k.rod(P(l0, ridge, 0.05), P(L1(ridge), ridge, 0.05), 0.16, 6);
    k.use(RAFTER);
    const i0 = -OVER + 0.1;
    for (let l = l0 + 0.4; l < E(SET5) - 0.2; l += 0.6) {
      const f = F(S(l, i0), S(l, SET5)), h0 = H(i0) - 0.26, h1 = H(SET5) - 0.26;
      for (const sg of [-1, 1]) k.quadT(k.p(f, 0, h0, sg * 0.035), k.p(f, f.len, h1, sg * 0.035), k.p(f, f.len, h1 + 0.12, sg * 0.035), k.p(f, 0, h0 + 0.12, sg * 0.035), [f.n[0] * sg, 0, f.n[1] * sg]);
      k.quadT(k.p(f, 0, h0, -0.035), k.p(f, f.len, h1, -0.035), k.p(f, f.len, h1, 0.035), k.p(f, 0, h0, 0.035), [0, -1, 0]);
    }
  }
}

function hip(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, y: number, rise: number) {
  const r = Math.min((s1 - s0) / 2, (d1 - d0) / 2), dm = (d0 + d1) / 2;
  const A = k.p(f, s0, y, d1), B = k.p(f, s1, y, d1), C = k.p(f, s1, y, d0), D = k.p(f, s0, y, d0), R0 = k.p(f, s0 + r, y + rise, dm), R1 = k.p(f, s1 - r, y + rise, dm);
  k.use(CLAY[0]); k.quad(A, B, R1, R0); k.use(CLAY[1]); k.quad(C, D, R0, R1);
  k.use(CLAY[2]); k.polyT([B, C, R1], UP); k.polyT([D, A, R0], UP);
  if (k.far) return;
  k.use(SOFFIT); k.flat(f, s0, s1, d0, d1, y - 0.12, true);
  k.use(FASCIA); k.box(f, s0, y - 0.18, d0, s1, y + 0.02, d1, 15);
  if (k.near) { k.use(RIDGE); for (const [p, q] of [[A, R0], [D, R0], [B, R1], [C, R1], [R0, R1]]) k.rod(p, q, 0.12, 5); }
}

/** Wall with rectangular holes, mapped onto one tile. */
function mappedWall(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: Hole[], map: Hole) {
  const xs = [...new Set([s0, s1, ...holes.flatMap((o) => [o[0], o[2]])])].filter((x) => x >= s0 && x <= s1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1];
    let y = h0;
    for (const o of holes.filter((q) => q[0] <= a && q[2] >= b).sort((p, q) => p[1] - q[1])) { k.mrect(f, a, y, b, Math.min(o[1], h1), 0, map); y = Math.max(y, o[3]); }
    k.mrect(f, a, y, b, h1, 0, map);
  }
}

/** The northwest end wall: mostly plain plaster with one column of windows, as photographed. */
function endWall(k: Kit) {
  const g = GABLE, L = g.len, c = L - 2.4, hw = 0.65, sc = Math.hypot(1, SKEW), gs = SET5 * sc, gt = EAVE + 0.3;
  const surf: HeroSurface = wall('#cfd2d5', { sculpt: 'endwall', weather: 0.6, bounce: 0.4 }), map: Hole = [0, 0, L, 22];
  const wins: [number, Win][] = [
    [W2, { kind: 'low', open: [0, 0, 0], seed: 700, hw }], [W3, { kind: 'high', open: [80, 0, 80], seed: 701, hw, lit: 0.3 }],
    [W4, { kind: 'high', open: [0, 0, 0], seed: 702, hw }], [W5, { kind: 'top', open: [80, 0, 0], seed: 705, hw }],
  ];
  const ridge = 4.4 * sc, H = (s: number) => EAVE + PITCH * (Math.min(s / sc, 8.8 - s / sc) + OVER) - 0.1;
  if (k.far) {
    k.use(BACK); k.rect(g, 0, -0.5, L, TERR);
    k.use(ROSES[0]); for (const [y] of wins) k.rect(g, c - hw, y, c + hw, y + 1.6, 0.05);
    return;
  }
  // the walkway opens sideways behind the last pier
  const a = THICK * sc + 0.1, e = WALK * sc - 0.15, top = 3.5, t = 0.35;
  const holes: Hole[] = [[a, 0, e, top], ...wins.map(([y, w]) => [c - hw, y, c + hw, y + dims(w.kind)[0]] as Hole)];
  k.use(surf);
  mappedWall(k, g, 0, 0, L, TERR, holes, map); mappedWall(k, g, gs, TERR, L, gt, holes, map);
  k.mapped(g, [[gs, gt], [L, gt], [L, H(L)], [ridge, H(ridge)], [gs, H(gs)]], 0, map);
  for (const [y, w] of wins) {
    if (k.near) { window3(k, g, c, y, w, true); k.use(TRIM); k.ledge(g, c - hw - 0.1, y - 0.12, 0, c + hw + 0.1, y + 0.01, 0.12); }
    else farWindow(k, g, c, y, w);
  }
  k.use(REVEAL); k.jamb(g, a, 0, top, -t, 0, 1); k.jamb(g, e, 0, top, -t, 0, -1);
  k.use(SOFFIT); k.flat(g, a, e, -t, 0, top, true);
  const b = reverse(g, 0, WALK * sc + 0.2, -t);
  k.use(INNER); k.wall(b, 0, 0, b.len, CEIL, 0, [[b.len - e, 0, b.len - a, top]]);
  k.use(KERB); k.box(g, e, -0.6, 0, L, 0.45, 0.05, 21); k.box(g, 0, -0.6, -t, e, FLR, 0, 17);
  k.use(STONES[1]); k.box(g, 0.02, FLR, -0.1, a + 0.03, STONE, 0.04, 25);
  k.use(TRIM); k.box(g, 0, CORN + 0.15, 0, 0.7, DECK, 0.3, 57);
  if (!k.near) return;
  // downpipe with brackets and a small meter box
  k.use(PIPE); k.rod(k.p(g, L - 0.6, 0.2, 0.12), k.p(g, L - 0.6, gt, 0.12), 0.07, 6);
  k.use(FIXTURE); for (let y = 2; y < gt; y += 3) k.box(g, L - 0.7, y, 0, L - 0.5, y + 0.06, 0.2, 29);
  k.box(g, e + 0.5, 1.6, 0, e + 1.3, 2.6, 0.18, 61);
}

/** One recessed window of the rear range. */
function rearWindow(k: Kit, f: HeroFrame, c: number, y: number, hw: number, h: number, seed: number) {
  const a = c - hw, e = c + hw, lit = rnd(seed, 1) < 0.2 ? 0.35 : 0, shut = rnd(seed, 2);
  k.use(REVEAL); k.reveal(f, a, y, e, y + h, -0.25, 0);
  k.pane(f, a, y, e, y + h, -0.25, glass(seed, lit, { room: 'home', bars: [2, 2], frameColor: '#c9c6be', blind: 0.3 }));
  k.use(TRIM); k.box(f, a - 0.1, y - 0.12, 0, e + 0.1, y, 0.12, 49);
  k.use(JOINERY); k.rect(f, c - 0.04, y, c + 0.04, y + h, -0.2); k.rect(f, a, y + h * 0.72, e, y + h * 0.72 + 0.07, -0.2);
  if (shut < 0.35) { k.use(ROSES[seed % 3]); k.box(f, a + 0.03, y + 0.03, -0.12, e - 0.03, y + h * 0.72, -0.06, 1); }
  else if (shut < 0.6) { k.use(ROSES[seed % 3]); k.box(f, a - 0.5, y, 0, a - 0.05, y + h * 0.72, 0.05, 13); k.box(f, e + 0.05, y, 0, e + 0.5, y + h * 0.72, 0.05, 13); }
}

/** Lower three-storey range along the lane behind, under a clay roof. */
function rearRange(k: Kit, f: HeroFrame) {
  const L = f.len, surf = wall('#c9ccce', { weather: 0.7, bounce: 0.4 });
  const n = Math.floor((L - 2) / 3.6), w = (L - 2) / n, rows = [5.6, 9.5], hw = 0.6, h = 1.8;
  const cols = Array.from({ length: n }, (_, i) => 1 + (i + 0.5) * w);
  k.use(surf);
  if (k.near) {
    const doors = cols.filter((_, i) => i % 3 === 1);
    const holes: Hole[] = [...cols.flatMap((c) => rows.map((y) => [c - hw, y, c + hw, y + h] as Hole)), ...doors.map((c) => [c - 0.8, 0, c + 0.8, 2.9] as Hole)];
    k.wall(f, 0, -1.2, L, LOW, 0, holes);
    cols.forEach((c, i) => rows.forEach((y, r) => rearWindow(k, f, c, y, hw, h, 800 + i * 2 + r)));
    doors.forEach((c, i) => shopfront(k, f, c - 0.8, c + 0.8, 0, 860 + i, 0.25, 2, 0, { room: 'lobby', top: 2.9 }));
    k.use(KERB); k.wall(f, 0, -1.2, L, 0.5, 0.04, doors.map((c) => [c - 0.8, -1.2, c + 0.8, 0.5] as Hole));
    k.use(TRIM); k.box(f, 0, 4.3, 0, L, 4.5, 0.12, 49);
    k.use(PIPE); for (let i = 2; i < n; i += 4) k.rod(k.p(f, 1 + i * w, 0, 0.1), k.p(f, 1 + i * w, LOW, 0.1), 0.07, 5);
  } else {
    k.rect(f, 0, -1.2, L, LOW);
    if (!k.far) k.pane(f, 1, 4.6, L - 1, 12.4, 0.04, { room: 'home', lit: 0.35, kelvin: 3000, cell: [w, 3.9], litShare: 0.2, frame: [0.6, 0.5], frameColor: '#c9ccce' });
  }
  // pitched roof running back from the lane
  const D = 8, rise = 1.9, o = 0.5, P = (s: number, d: number, dh = 0) => k.p(f, s === 0 ? 0.3 - d * 1.3 : s, LOW + rise * (1 - Math.abs(d + D / 2) / (D / 2)) + dh, d);
  k.use(CLAY[1]); k.quad(P(0, o), P(L, o), P(L, -D / 2), P(0, -D / 2));
  k.use(CLAY[0]); k.quad(P(L, -D - o), P(0, -D - o), P(0, -D / 2), P(L, -D / 2));
  k.use(BACK);
  for (const [s, sg] of [[0, -1], [L, 1]] as const) k.polyT([P(s, 0), P(s, -D), P(s, -D / 2)], T3(f, sg));
  if (k.far) return;
  k.use(SOFFIT); k.quadT(P(0, o, -0.12), P(L, o, -0.12), P(L, -0.2, -0.12), P(0, -0.2, -0.12), [0, -1, 0]);
  k.use(FASCIA); k.quadT(P(0, o, -0.18), P(L, o, -0.18), P(L, o, 0.03), P(0, o, 0.03), N3(f));
  if (k.near) { k.use(RIDGE); k.rod(P(0, -D / 2, 0.05), P(L, -D / 2, 0.05), 0.13, 5); }
}

export function roof(k: Kit) {
  endWall(k);
  gableRoof(k, mx, CUT + SET5 - 0.7, endM, 4.4, DEP_M + 0.4, CUT + SET5, 0.4, DEP_M, k.far ? TERR : EAVE + 0.3);
  gableRoof(k, ps, CUT + SET5 - 0.7, () => LEN_P, 4.6, DEP_P + 0.4, CUT + SET5, -0.05, DEP_P, TERR);

  // block behind the corner
  k.use(BACK);
  k.box(BACKF, -2.5, LOW - 0.1, -8, BACKF.len + 2.5, EAVE + 0.5, -0.05, 14);
  hip(k, BACKF, -3.0, BACKF.len + 3.0, -8.5, 0.5, EAVE + 0.5, 2.6);
  k.use({ mat: 'roof', tint: '#8e8c88' }); k.cap(orient([ps(CUT), mx(CUT), mx(endM(DEP_M), DEP_M), REAR, ps(LEN_P)]), LOW - 0.05);

  // rear and party walls
  const rear = F(mx(endM(DEP_M), DEP_M), REAR), party = F(REAR, ps(LEN_P));
  rearRange(k, rear);
  k.use(BACK); k.rect(party, 0, -1.2, party.len, LOW);
  // close the party wall up to the Peck Seah wing
  const wing = F(ps(LEN_P, DEP_P), ps(LEN_P));
  k.rect(wing, 0, LOW, wing.len, TERR);
}
