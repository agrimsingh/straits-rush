// Steps every branch layout shares.
import { Frame } from '../../geo';
import type { TracksideCut } from '../../types';
import type { B, Line, Works } from './kit';
import type { Branch, Run } from './site';

export const EDGE_LAYERS = ['solid', 'detail', 'sign', 'fence'];

/** Removes the kit's barriers along a branch, sparing its lamps. */
export function edgeCut(S: Branch, s0 = -1, s1 = S.len + 1, o: { side?: number; e1?: number; h1?: number; off?: number } = {}): TracksideCut {
  const lamps = S.lamps;
  return S.cut(EDGE_LAYERS, s0, s1, -0.6, o.e1 ?? 1.6, -0.8, o.h1 ?? 1.7, {
    side: o.side,
    keep: (x, y, z, l) => (l.e < -0.1 && l.h < 0.25) || lamps.some((m) => (m.x - x) ** 2 + (m.z - z) ** 2 < 0.3) || (o.off !== undefined && l.side === S.outer && S.gap([x, y, z], l.s) < o.off),
  });
}

/** Lays out each piece of the edges on both sides. */
export function edges(w: Works, S: Branch, span: (side: number) => [number, number], fn: (r: Run, i: number, draw: (f: (b: B) => void) => void) => void, o: { step?: number; clear?: number } = {}) {
  let i = 0;
  for (const side of [1, -1]) {
    const [a, c] = span(side);
    for (const r of S.runs(side, a, c)) {
      if (o.clear) w.strip(r.line, -0.2, o.clear);
      for (const p of S.pieces(r, o.step ?? 18)) {
        const k = i++;
        fn(p, k, (f) => w.draw(S.key((p.s0 + p.s1) / 2), 100 + k, f));
      }
    }
  }
}

/** Where the outer edge has left the main route behind. */
export function leaves(S: Branch, off: number, fromEnd = false) {
  if (fromEnd) { for (let s = S.len; s > 0; s -= 1) if (S.gap(S.out(s, S.outer, 0), s) >= off) return s; return S.len; }
  for (let s = 0; s < S.len; s += 1) if (S.gap(S.out(s, S.outer, 0), s) >= off) return s;
  return 0;
}

/** One free-standing piece at a frame. */
export function put(w: Works, S: Branch, s: number, f: Frame, fn: (b: B, f: Frame) => void, hx = 0, hz = hx) {
  if (hx > 0) w.reserve(f, -hx, -hz, hx, hz);
  w.draw(S.key(s), Math.round(s * 3 + f.o[0]), (b) => fn(b, f));
}

/** Frame beside the branch turned to face drivers `back` metres earlier. */
export function faceBack(S: Branch, s: number, side: number, e: number, back = 30, level = false): Frame {
  const p = S.out(s, side, e), o = level ? p : S.down(p), eye = S.p(Math.max(0, s - back));
  return Frame.at(o, Math.atan2(eye[0] - o[0], eye[2] - o[2]));
}

/** Nearest place to `s` clear of lamps and corner boards. */
export function clearOf(S: Branch, s: number, side: number) {
  for (let k = 0; k < 10; k++) { const q = s + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.5; if (!S.nearLamp(q, side, 2) && !S.nearCue(q, side, 4)) return q; }
  return s;
}

/** Whether `s` lies on the outside of a real bend. */
export function outside(S: Branch, s: number, side: number, deg = 40) {
  return S.pi.corners.some((c) => c.turnDeg > deg && side === -c.dir && s > c.s0 - 6 && s < c.s1 + 4);
}

/** Height of the ground relative to a line, for planting. */
export const groundOn = (S: Branch, l: Line) => (d: number, e: number) => { const p = l.at(d, e); return Math.max(-2, Math.min(0.4, S.env.ground(p[0], p[2], p[1]) - p[1])) - 0.05; };

/** First stretch of `len` metres between s0 and s1 where the band from e0 to e1 is free. */
export function stretch(S: Branch, side: number, s0: number, s1: number, len: number, e0: number, e1: number, o: { crowd?: boolean; road?: boolean } = {}): number | null {
  for (let s = s0; s + len <= s1; s += 3) {
    let ok = true;
    for (let d = 0; d <= len && ok; d += 3) for (const e of [e0, (e0 + e1) / 2, e1]) if (!S.free(S.out(s + d, side, e), 0.5, o)) { ok = false; break; }
    if (ok) return s;
  }
  return null;
}
