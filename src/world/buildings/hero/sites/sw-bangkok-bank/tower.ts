// Tower: a sawtooth of white piers and dark glazed slots stepping up to a solid corner, beside a banded lift core.
import type { HeroFrame } from '../../api';
import { edges, fr, hash } from './kit';
import type { Kit, P2 } from './kit';
import { M, slot } from './look';

export const BASE = 7.8, FH = 3.3, NF = 14, TOP = BASE + NF * FH, PEAK = TOP + 3.4;
const HEAD = 1.1, REC = 0.32;

function lit(i: number, n: number, side: number) {
  const run = Math.floor((i + n) / 3);
  if (n < 1 || hash(run, n, side + 7) > 0.3 || hash(i, n, side + 31) < 0.15) return 0;
  return +(0.6 + 0.3 * hash(run, n, side + 3)).toFixed(2);
}

/** One white pier face, washed by an uplight at its foot where `wash` is set. */
function pier(k: Kit, f: HeroFrame, top: number, i: number, wash: boolean, h0 = BASE - 0.4) {
  const m = M.pier[Math.floor(hash(i, f.len) * 2)];
  if (k.near && wash) {
    k.use(m); k.rectB(f, 0, h0, f.len, BASE, BASE);
    k.use(M.wash); k.rect(f, 0, BASE, f.len, BASE + 3 * FH);
    k.use(m); k.rectB(f, 0, BASE + 3 * FH, f.len, top, BASE);
  } else { k.use(m); k.rectB(f, 0, h0, f.len, top, BASE); }
}

function glazed(k: Kit, f: HeroFrame, top: number, i: number, side: number) {
  const L = f.len, g1 = top - HEAD, a = 0.22, b = L - 0.22;
  if (!k.near) {
    k.pane(f, 0, BASE - 0.4, L, g1, 0, slot(i + side * 50, 0.7, { cell: [L, FH], litShare: 0.15, tint: k.far ? '#2a3850' : '#3a4e6c' }));
    k.use(M.trim); k.rect(f, 0, g1, L, top);
    return;
  }
  k.use(M.trim);
  k.rect(f, 0, BASE - 0.4, a, top); k.rect(f, b, BASE - 0.4, L, top); k.rect(f, a, g1, b, top); k.rect(f, a, BASE - 0.4, b, BASE);
  k.use(M.reveal); k.reveal(f, a, BASE, b, g1, -REC, 0);
  for (let n = 0; n < NF; n++) {
    const y = BASE + n * FH, y1 = Math.min(g1, y + FH);
    if (y >= g1 - 0.5) { if (y < g1) { k.use(M.spandrel); k.rect(f, a, y, b, g1, -REC); } break; }
    k.use(M.spandrel); k.rect(f, a, y, b, y + 0.5, -REC);
    const l = lit(i, n, side), q = hash(i, n, side + 11);
    k.pane(f, a, y + 0.5, b, y1, -REC, slot(100 + side * 400 + n * 20 + Math.floor(i / 2), l, { kelvin: hash(n, side, 5) < 0.8 ? 6000 : 4000, blind: q < 0.12 ? 0.4 : 0 }));
    k.use(M.mull);
    k.box(f, a, y + 0.47, -REC, b, y + 0.53, -REC + 0.05, 49);
    k.box(f, a, y - 0.03, -REC, b, y + 0.03, -REC + 0.05, 49);
    const c = (a + b) / 2; k.box(f, c - 0.03, y, -REC, c + 0.03, y1, -REC + 0.05, 13);
  }
}

/**
 * A run of teeth from `a` along unit vector `t`, with outward unit vector `o`.
 * Each tooth is a white face and a glazed face; `glassFirst` puts the glass on the face turned back along the run.
 */
function teeth(k: Kit, a: P2, t: P2, o: P2, n: number, pitch: number, side: number, tops: (i: number) => number, opts: { glassFirst?: boolean; white?: number; depth?: number; wash?: boolean } = {}) {
  const { glassFirst = false, white = 0.6, depth = 1.1, wash = false } = opts;
  const Q = (s: number, d: number): P2 => [a[0] + t[0] * s + o[0] * d, a[1] + t[1] * s + o[1] * d];
  const out: P2[] = [Q(0, 0)];
  for (let i = 0; i < n; i++) {
    const s0 = i * pitch, mid = s0 + pitch * (glassFirst ? 1 - white : white), s1 = s0 + pitch, top = tops(i);
    const p0 = Q(s0, 0), p1 = Q(mid, depth), p2 = Q(s1, 0);
    const f1 = fr(p0, p1), f2 = fr(p1, p2);
    pier(k, glassFirst ? f2 : f1, top, i + side * 20, wash);
    glazed(k, glassFirst ? f1 : f2, top, i, side);
    k.use(M.roof); k.cap([p0, p1, p2], top);
    out.push(p1, p2);
    // Riser where neighbouring teeth differ in height, carried back into the roof.
    const next = i + 1 < n ? tops(i + 1) : top;
    if (Math.abs(next - top) > 0.01) {
      const lo = Math.min(top, next), hi = Math.max(top, next), back = Q(s1, -2.5);
      k.use(M.trim);
      const r = next > top ? fr(back, p2) : fr(p2, back);
      k.rect(r, 0, lo, r.len, hi);
      const e = next > top ? s1 + pitch : s0;
      const blk: P2[] = [Q(s1, 0), Q(e, 0), Q(e, -2.5), Q(s1, -2.5)];
      k.use(M.roof); k.cap(blk, hi);
      const bk = next > top ? fr(Q(e, -2.5), back) : fr(back, Q(e, -2.5));
      k.use(M.trim); k.rect(bk, 0, lo, bk.len, hi);
    }
  }
  return out;
}

/** Solid stepped piers along a polyline. */
function steps(k: Kit, pts: P2[], tops: number[], wash = false) {
  for (let i = 0; i + 1 < pts.length; i++) pier(k, fr(pts[i], pts[i + 1]), tops[i], 60 + i, wash && i % 2 === 0);
}

export function tower(k: Kit) {
  const ROOF = TOP - 1.2;
  // Cecil Street: seven teeth rising toward the corner.
  const cTop = (i: number) => TOP - 1.2 + i * 0.65;
  teeth(k, [2.6, -5.0], [1, 0], [0, 1], 7, 2.9, 0, cTop, { glassFirst: true, white: 0.5, depth: 0.35, wash: true });
  // South-west side, facing Fraser Tower and the approach.
  teeth(k, [2.6, -29.0], [0, 1], [-1, 0], 8, 3.0, 1, () => ROOF, { white: 0.5, depth: 0.6, wash: true });
  // Rear.
  teeth(k, [15.4, -36.8], [-1, 0], [0, -1], 4, 3.0, 2, () => ROOF + 1.0);
  // McCallum Street side of the rear wing.
  teeth(k, [15.4, -26.8], [0, -1], [1, 0], 3, 3.0, 3, () => ROOF + 1.0);

  // Solid corner: a broad pier, then four steps back toward the core.
  const C: P2[] = [[22.9, -5.0], [24.6, -4.2], [25.6, -5.2]];
  for (let i = 0; i < 4; i++) { const v = -5.2 - i * 1.5, u = 25.6 - i * 0.5; C.push([u - 0.5, v - 0.4], [u - 0.5, v - 1.5]); }
  const ct = [PEAK, PEAK, PEAK - 1.0, PEAK - 1.0, PEAK - 1.8, PEAK - 1.8, PEAK - 2.6, PEAK - 2.6, PEAK - 3.4, PEAK - 3.4];
  steps(k, C, ct, true);
  // Close the risers of the stepped corner.
  for (let i = 2; i < C.length - 1; i += 2) {
    const p = C[i], hi = ct[i - 1], lo = ct[i], q: P2 = [20, p[1]];
    k.use(M.trim); const r = fr(p, q); k.rect(r, 0, lo, r.len, hi);
  }
  const blocks: [P2[], number][] = [
    [[[20, -5.0], C[0], C[1], C[2], [20, -5.2]], PEAK],
    ...[0, 1, 2, 3].map((i): [P2[], number] => [[C[2 + 2 * i], C[3 + 2 * i], C[4 + 2 * i], [20, C[4 + 2 * i][1]], [20, C[2 + 2 * i][1]]], ct[2 + 2 * i]]),
  ];
  for (const [r, h] of blocks) {
    k.use(M.roof); k.cap(r, h);
    const v0 = r[r.length - 1][1], v1 = r[r.length - 2][1];
    k.use(M.trim); const r2 = fr([20, v1], [20, v0]); k.rect(r2, 0, ROOF, r2.len, h);
  }
  // Back of the corner pier above the last Cecil tooth.
  k.use(M.trim); { const r = fr([22.9, -5.0], [20, -5.0]); k.rect(r, 0, ROOF, r.len, PEAK); }

  // Two more glazed teeth before the core.
  const end = C[C.length - 1];
  teeth(k, end, [0, -1], [1, 0], 2, (end[1] + 17.6) / 2, 4, () => PEAK - 3.4, { glassFirst: true });
  k.use(M.trim); { const r = fr([end[0], -17.6], [20, -17.6]); k.rect(r, 0, ROOF, r.len, PEAK - 3.4); }
  k.use(M.roof); k.cap([[20, end[1]], end, [end[0], -17.6], [20, -17.6]], PEAK - 3.4);
  k.use(M.trim); { const r = fr([20, -17.6], [20, end[1]]); k.rect(r, 0, ROOF, r.len, PEAK - 3.4); }

  // Rear corner returns.
  k.use(M.wall);
  for (const [a, b] of [[[15.4, -35.8], [15.4, -36.8]], [[3.4, -36.8], [2.6, -36.8]], [[2.6, -36.8], [2.6, -29.0]]] as [P2, P2][]) {
    const f = fr(a, b); k.rectB(f, 0, -0.5, f.len, ROOF + 1.0, BASE);
  }
  k.use(M.roof); k.cap([[2.6, -5.0], [22.9, -5.0], [23.6, -11.2], [23.6, -17.6], [15.4, -17.6], [15.4, -36.8], [2.6, -36.8]], ROOF);
  // Inner faces of the parapets.
  if (!k.far) {
    k.use(M.trim);
    for (const [a, b, h] of [[[15.4, -36.8], [15.4, -26.8], ROOF + 1], [[2.6, -36.8], [15.4, -36.8], ROOF + 1], [[2.6, -29], [2.6, -36.8], ROOF + 1]] as [P2, P2, number][]) {
      const f = fr(a, b); k.rect(f, 0, ROOF, f.len, h);
    }
  }

  // Lift core.
  const CT = TOP + 1.6;
  const core: P2[] = [[15.4, -17.6], [33, -17.6], [33, -26.8], [15.4, -26.8]];
  const E = edges(core);
  k.use(M.core); k.walls(core, BASE - 0.4, CT, BASE);
  k.use(M.roof); k.cap(core, CT);
  if (!k.far) {
    k.pic('emblem', E[0], 17.6 - 4.0, CT - 2.6, 3.0, 0.06, 0.25);
    k.pic('emblem', E[1], 4.6, CT - 2.6, 3.0, 0.06, 0.25);
  }
  // Roof plant.
  const pl: P2[] = [[8, -14], [16, -14], [16, -24], [8, -24]];
  k.use(M.plant); k.walls(pl, ROOF, ROOF + 3.2);
  k.use(M.roof); k.cap(pl, ROOF + 3.2);
}
