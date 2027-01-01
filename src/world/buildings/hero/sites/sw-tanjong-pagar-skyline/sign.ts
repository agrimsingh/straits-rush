// Modelled stroke lettering for rooftop signs, which stays crisp at every distance.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';

const ring = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = 360, n = 10): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i): Vec2 => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const bowl = (cx = 0.32) => ring(cx, 0.34, 0.24, 0.26);

/** Advance and strokes; cap height 1, x-height 0.68. */
const GLYPHS: Record<string, [number, Vec2[][]]> = {
  o: [0.76, [bowl()]],
  a: [0.76, [bowl(), [[0.56, 0], [0.56, 0.68]]]],
  s: [0.64, [[...ring(0.3, 0.47, 0.18, 0.13, 25, 270, 5), ...ring(0.3, 0.21, 0.2, 0.13, 90, -155, 5).slice(1)]]],
  i: [0.3, [[[0.08, 0], [0.08, 0.68]], [[0.08, 0.82], [0.08, 1]]]],
  h: [0.72, [[[0.08, 0], [0.08, 1]], [[0.08, 0.36], ...ring(0.31, 0.38, 0.23, 0.22, 180, 0, 5).slice(1), [0.54, 0]]]],
  t: [0.52, [[[0.18, 0.95], [0.18, 0.2], ...ring(0.32, 0.2, 0.14, 0.12, 180, 280, 3).slice(1)], [[0, 0.6], [0.42, 0.6]]]],
  e: [0.76, [[[0.08, 0.35], [0.57, 0.35], ...ring(0.32, 0.34, 0.25, 0.26, 2, 320, 9)]]],
  l: [0.3, [[[0.08, 0], [0.08, 1]]]],
  p: [0.76, [[[0.08, -0.28], [0.08, 0.68]], bowl()]],
  K: [0.86, [[[0.08, 0], [0.08, 1]], [[0.7, 1], [0.12, 0.42]], [[0.3, 0.58], [0.74, 0]]]],
};

export const textWidth = (text: string, h: number) => ([...text].reduce((w, c) => w + GLYPHS[c][0], 0) - 0.12) * h;

function stroke(k: Kit, f: HeroFrame, pts: Vec2[], half: number, d: number) {
  const n = pts.length, closed = Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) < 1e-6;
  const dir = (i: number): Vec2 => { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
  const side = pts.map((p, i) => {
    const a = i > 0 ? dir(i - 1) : dir(closed ? n - 2 : 0), b = i < n - 1 ? dir(i) : dir(closed ? 0 : n - 2);
    let nx = -(a[1] + b[1]), ny = a[0] + b[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const w = half / Math.max(0.6, ny * a[0] - nx * a[1]);
    return [k.p(f, p[0] - nx * w, p[1] - ny * w, d), k.p(f, p[0] + nx * w, p[1] + ny * w, d)];
  });
  for (let i = 0; i + 1 < n; i++) k.m.quad(side[i][0], side[i + 1][0], side[i + 1][1], side[i][1]);
}

/** Lettering from its left end and baseline. */
export function lettering(k: Kit, f: HeroFrame, text: string, s: number, h0: number, h: number, d: number, weight = 0.1) {
  for (const c of text) {
    const [adv, strokes] = GLYPHS[c];
    for (const st of strokes) stroke(k, f, st.map(([x, y]): Vec2 => [s + x * h, h0 + y * h]), weight * h, d);
    s += adv * h;
  }
}

/** Hexagonal mark with an open centre. */
export function hexMark(k: Kit, f: HeroFrame, s: number, h: number, r: number, d: number) {
  const P = (j: number, q: number) => { const a = Math.PI / 2 + (j * Math.PI) / 3; return k.p(f, s + Math.cos(a) * q, h + Math.sin(a) * q, d); };
  for (let j = 0; j < 6; j++) k.m.quad(P(j, r), P(j + 1, r), P(j + 1, r * 0.5), P(j, r * 0.5));
}
