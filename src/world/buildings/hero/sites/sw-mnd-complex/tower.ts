// Tower slab: thirteen glazed bays between louvred end piers, solid end walls and a stepped crown.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroWindow } from '../../api';
import type { Kit, P2 } from './kit';
import { BAY, NT, T0, T1, TB, TF, TOP, TS, TTOP, TY } from './layout';
import { curtain, GLASS, M, paint, S } from './look';
import { at, edges, fr, G, hash, rectR, tiled } from './parts';

const G0 = BAY, G1 = 14 * BAY;
/** Louvre band at the foot of each storey. */
const BAND = 1.05, REC = 0.35;
const C0 = TTOP + 1.3, C1 = C0 + 2.8, PAR = C1 + 3.2, ROOF = PAR - 1.4, PEAK = PAR + 2.6;
const CROWN: Hex = '#3a5a80';

/** Scattered runs of lit offices. */
function lit(i: number, n: number, side: number) {
  const run = Math.floor((i + (n % 3)) / 3);
  if (n < 1 || hash(run, n, side + 7) > 0.14 || hash(i, n, side + 31) < 0.2) return 0;
  return 0.75 + 0.25 * hash(run, n, side + 3);
}
function win(i: number, n: number, side = 0): HeroWindow {
  const grp = Math.floor(i / 2), q = hash(grp, n, side + 11);
  return curtain(100 + side * 500 + n * 13 + grp, +lit(i, n, side).toFixed(2), {
    kelvin: hash(n, grp, 5) < 0.85 ? 6500 : 4200, blind: q < 0.06 ? 0.3 : 0,
    bars: [4, 1], frameColor: '#34404f', grade: { gain: 1.05, chroma: 0.3, steady: 0.9, bar: 0.06, recess: [0.1, 0.2] },
  });
}

/** Four sunshade blades on brackets across one bay. */
function blades(k: Kit, f: HeroFrame, s: number, h: number, gap: boolean) {
  k.inst(gap ? 'blades-gap' : 'blades', f, s, h, 0, (q, L) => {
    const a = 0.14, b = BAY - 0.14;
    for (let r = 0; r < 4; r++) {
      const y = 0.12 + r * 0.25;
      const spans: P2[] = gap && r === 2 ? [[a, 2.2], [3.6, b]] : [[a, b]];
      q.use(M.blade);
      for (const [x0, x1] of spans) {
        // Sloped blade with a front lip.
        q.quad(q.p(L, x0, y, 0.02), q.p(L, x1, y, 0.02), q.p(L, x1, y + 0.1, -0.24), q.p(L, x0, y + 0.1, -0.24));
        q.quad(q.p(L, x0, y + 0.1, -0.24), q.p(L, x1, y + 0.1, -0.24), q.p(L, x1, y, 0.02), q.p(L, x0, y, 0.02));
        q.rect(L, x0, y - 0.05, x1, y, 0.02);
      }
    }
    q.use(M.mull);
    for (let r = 0; r <= 4; r++) { const x = Math.min(b - 0.05, Math.max(a + 0.05, (r * BAY) / 4)); q.box(L, x - 0.025, 0.02, -REC, x + 0.025, BAND - 0.05, 0.0, 13); }
  });
}

function pier(k: Kit, f: HeroFrame, a: number, b: number) {
  const w = b - a, l = 1.45;
  for (const [x0, x1] of [[a + 0.15, a + 0.15 + l], [b - 0.15 - l, b - 0.15]]) {
    if (k.near) {
      k.use(M.trim); k.reveal(f, x0, TY, x1, TTOP, -0.12, 0);
      k.use(M.plouvre); for (let n = 0; n < NT; n++) k.rect(f, x0, TY + n * TS, x1, TY + (n + 1) * TS, -0.12);
    } else { k.use(M.plouvre); k.rect(f, x0, TY, x1, TTOP, 0.05); }
  }
  if (!k.near) { k.use(M.white); k.rect(f, a, TY, b, TTOP); return; }
  k.use(M.trim); k.rect(f, a, TY, a + 0.15, TTOP); k.rect(f, b - 0.15, TY, b, TTOP);
  const c0 = a + 0.15 + l, c1 = a + w - 0.15 - l, cm = (c0 + c1) / 2;
  k.use(M.joint); k.rect(f, c0, TY, c1, TTOP, -0.03);
  k.use(M.white);
  for (let n = 0; n < NT; n++) for (const [x0, x1] of [[c0, cm], [cm, c1]]) k.box(f, x0 + 0.02, TY + n * TS + 0.02, -0.03, x1 - 0.02, TY + (n + 1) * TS - 0.02, 0, 61);
}

function front(k: Kit) {
  const f = at(TF);
  pier(k, f, T0, G0); pier(k, f, G1, T1);
  if (!k.near) {
    k.pane(f, G0, TY, G1, TTOP, k.far ? 0 : -REC, curtain(7, 0.6, { cell: [BAY, TS], litShare: 0.08, frame: [0.05, 0.3], frameColor: k.far ? '#56627a' : '#5a6478', bars: [4, 1], tint: k.far ? '#3e5a84' : GLASS }));
    if (!k.far) { k.use(M.fin); for (let i = 0; i <= 13; i++) k.box(f, G0 + i * BAY - 0.14, TY, -REC, G0 + i * BAY + 0.14, TTOP, 0.1, 13); }
  } else {
    k.use(M.trim); k.reveal(f, G0, TY, G1, TTOP, -REC, 0);
    for (let n = 0; n < NT; n++) {
      const y = TY + n * TS;
      k.use(M.spandrel); k.rect(f, G0, y, G1, y + BAND, -REC);
      for (let i = 0; i < 13; i++) {
        const s = G0 + i * BAY;
        k.pane(f, s, y + BAND, s + BAY, y + TS, -REC, win(i, n));
        blades(k, f, s, y, hash(i, n, 99) < 0.04);
      }
    }
    k.use(M.fin);
    for (let i = 0; i <= 13; i++) k.bevel(f, G0 + i * BAY - 0.14, TY, -REC, G0 + i * BAY + 0.14, TTOP, 0.12, 0.03, 13);
  }
  crown(k, f, T0, T1, G0, G1, 0);
}

function crown(k: Kit, f: HeroFrame, a: number, b: number, g0: number, g1: number, side: number) {
  const r = k.near && !side ? 0.25 : 0;
  tiled(k, f, a, TTOP, b, C0, 0, [M.white], BAY, 1.3);
  tiled(k, f, a, C0, g0, C1, 0, M.end, 6, 2.8); tiled(k, f, g1, C0, b, C1, 0, M.end, 6, 2.8);
  tiled(k, f, a, C1, b, PAR, 0, M.end, BAY, 3.2);
  const w = curtain(900 + side, 0, { tint: CROWN, room: 'dark', grade: { gain: 0.85, chroma: 0.4, steady: 0.7, bar: 0.06 }, bars: [4, 1], frameColor: '#22304a' });
  if (r) {
    k.use(M.trim); k.reveal(f, g0, C0, g1, C1, -r, 0);
    for (let i = 0; i < 13; i++) k.pane(f, g0 + i * BAY, C0, g0 + (i + 1) * BAY, C1, -r, w);
  } else k.pane(f, g0, C0, g1, C1, 0, { ...w, cell: [BAY, C1 - C0] });
}

function rear(k: Kit) {
  const f = fr(T1, TB, T0, TB), a = T1 - G1, b = T1 - G0;
  tiled(k, f, 0, TY, a, TTOP, 0, M.end, 6, TS); tiled(k, f, b, TY, f.len, TTOP, 0, M.end, 6, TS);
  if (k.near) {
    for (let n = 0; n < NT; n++) {
      const y = TY + n * TS;
      k.use(M.spandrel); k.rect(f, a, y, b, y + BAND);
      for (let i = 0; i < 13; i++) k.pane(f, a + i * BAY, y + BAND, a + (i + 1) * BAY, y + TS, 0, win(i, n, 1));
    }
    k.use(M.fin); for (let i = 0; i <= 13; i++) k.box(f, a + i * BAY - 0.14, TY, 0, a + i * BAY + 0.14, TTOP, 0.3, 13);
  } else k.pane(f, a, TY, b, TTOP, 0, curtain(8, 0.6, { cell: [BAY, TS], litShare: 0.08, frame: [0.05, 0.3], frameColor: '#5a6478', bars: [4, 1] }));
  crown(k, f, 0, f.len, a, b, 1);
  // Lift and stair core.
  const c0 = 36.8, c1 = 54.5, cv = -32.9, ct = TTOP + 1.0;
  const E = [fr(c1, TB, c1, cv), fr(c1, cv, c0, cv), fr(c0, cv, c0, TB)];
  for (const e of E) {
    tiled(k, e, 0, TOP - 1, e.len, ct, 0, M.end, 6.8, TS);
    if (k.near) { k.use(M.plouvre); const m = e.len / 2; for (let n = 1; n < NT; n++) k.rect(e, m - 1.2, TY + n * TS + 0.6, m + 1.2, TY + n * TS + 2.6, 0.03); }
  }
  k.use(M.roof); k.cap(rectR(c0, cv, c1, TB), ct);
}

/** The MND monogram as one continuous stroke in a 2.6 x 1 box, y up. */
function monogram(): P2[][] {
  const arc: P2[] = Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * Math.PI; return [2.1 + 0.4 * Math.sin(t), 0.5 + 0.38 * Math.cos(t)] as P2; });
  return [[[0.05, 0.05], [0.62, 0.88], [0.62, 0.12], [1.2, 0.88], [1.2, 0.12]], [[1.2, 0.7], [1.75, 0.12], [1.75, 0.88], ...arc, [1.95, 0.12]]];
}

/** Solid end wall. `frontAt0` tells whether s = 0 is the Maxwell Road corner. */
function endWall(k: Kit, f: HeroFrame, frontAt0: boolean) {
  const L = f.len, X = (t: number) => (frontAt0 ? t : L - t); // t = distance back from the front corner
  if (!k.near) tiled(k, f, 0, TY, L, C1, 0, M.end, 6.8, TS);
  else {
    // Cladding in storey-high courses with open joints.
    k.use(paint('#b4b4b2', { detail: 0 })); k.rect(f, 0, TY, L, C1, -0.03);
    const nx = 3, w = L / nx, rows = [...Array.from({ length: NT + 1 }, (_, n) => TY + n * TS), C0, C1];
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < nx; i++) {
      const a = i * w + (i ? 0.015 : 0), b = (i + 1) * w - (i < nx - 1 ? 0.015 : 0), y0 = rows[j] + 0.015, y1 = rows[j + 1] - 0.015;
      k.use(M.trim); k.box(f, a, y0, -0.03, b, y1, 0, 60);
      k.use(M.end[Math.floor(hash(i, j, f.o[0]) * 2)]); k.rect(f, a, y0, b, y1, 0);
    }
  }
  // Raised parapet peaking near the front, pierced by a triangular notch.
  const pk = 6.0, topAt = (t: number) => (t < pk ? PEAK - 1.0 + t / pk : PEAK - (1.6 * (t - pk)) / (L - pk));
  const outline: P2[] = [[X(0), C1], [X(L), C1], [X(L), topAt(L)], [X(pk), PEAK], [X(0), topAt(0)]];
  const notch: P2[] = [[X(3.6), topAt(3.6) - 2.3], [X(8.4), topAt(8.4) - 0.9], [X(pk), PEAK - 0.8], [X(3.6), topAt(3.6) - 0.8]];
  k.use(M.white);
  if (k.far) k.shape(f, outline, 0);
  else {
    k.fill(f, outline, 0, [notch]);
    k.fill(f, outline, -0.8, [notch], true);
    const edge = (p: P2, q: P2, flip: number) => {
      const ds = q[0] - p[0], dh = q[1] - p[1];
      k.quadT(k.p(f, p[0], p[1], 0), k.p(f, q[0], q[1], 0), k.p(f, q[0], q[1], -0.8), k.p(f, p[0], p[1], -0.8), [f.t[0] * dh * flip, -ds * flip, f.t[1] * dh * flip]);
    };
    const sg = frontAt0 ? 1 : -1;
    for (let i = 1; i < 5; i++) edge(outline[i], outline[(i + 1) % 5], sg);
    for (let i = 0; i < 4; i++) edge(notch[i], notch[(i + 1) % 4], -sg);
  }
  if (k.far) return;
  // Monogram behind the notch.
  const sc = 2.1, cx = X(12.0), x0 = cx - 1.3 * sc, y0 = C1 + 1.3;
  k.use(M.red);
  for (const path of monogram()) for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = path[i], [c, d] = path[i + 1], l = Math.hypot(c - a, d - b), e = 0.06;
    const ea = (c - a) / l * e, eb = (d - b) / l * e;
    k.bar(f, x0 + (a - ea) * sc, y0 + (b - eb) * sc, x0 + (c + ea) * sc, y0 + (d + eb) * sc, 0.16 * sc, 0.05, 0.25);
  }
}

function roof(k: Kit) {
  k.use(M.roof); k.cap(rectR(T0, TB, T1, TF), k.near ? ROOF : PAR);
  if (k.near) {
    k.use(M.white);
    k.rect(fr(T1, TF - 0.4, T0, TF - 0.4), 0, ROOF, T1 - T0, PAR); k.rect(fr(T0, TB + 0.4, T1, TB + 0.4), 0, ROOF, T1 - T0, PAR);
    k.floor(G, T0, TF - 0.4, T1, TF, PAR); k.floor(G, T0, TB, T1, TB + 0.4, PAR);
    // Return of the raised parapet along the front corners.
    for (const [a, b] of [[T0 + 0.8, G0], [G1, T1 - 0.8]]) k.box(G, a, PAR, TF - 0.6, b, PEAK - 1.0, TF, 63);
    for (const [a, b] of [[T0 + 0.8, G0], [G1, T1 - 0.8]]) k.box(G, a, PAR, TB, b, PEAK - 1.6, TB + 0.6, 63);
  }
  const y = k.near ? ROOF : PAR;
  const block = (u0: number, v0: number, u1: number, v1: number, h: number) => {
    const r = rectR(u0, v0, u1, v1);
    for (const e of edges(r)) tiled(k, e, 0, y, e.len, h, 0, M.end, 6.8, TS);
    k.use(M.roof); k.cap(r, h);
  };
  block(28, -20.5, 68, -10.5, PAR + 4.6);
  block(42, -19.5, 62, -13, PAR + 9.0);
  if (!k.far) {
    k.use(S('panel', '#a3a4a2', { wear: 0.4, bounce: 0.3 }));
    for (const u of [12, 74]) k.box(G, u, y, -17, u + 7, y + 3.6, -11, 31);
    k.use(paint('#8c8e90', { wear: 0.4 })); k.box(G, 48, PAR + 9.0, -18, 54, PAR + 10.2, -14.5, 31);
  }
}

export function tower(k: Kit) {
  front(k); rear(k);
  endWall(k, fr(T1, TF, T1, TB), true);
  endWall(k, fr(T0, TB, T0, TF), false);
  roof(k);
}
