// Slim street railing drawn through a small sink, so each streetscape takes it into its own mesh.
import type { Variant } from './plan';

export type V = [number, number, number];
export type Part = 'rail' | 'post' | 'bar' | 'mark';

export interface Look { hex: number; top: number; panel: number }
export const LOOKS: Record<Variant, Look> = {
  bars: { hex: 0x3f6350, top: 1.12, panel: 2.0 },
  rails: { hex: 0x80858a, top: 1.08, panel: 2.0 },
};
export const MARK = 0xc8a040;

export interface Sink {
  /** Quad in counter-clockwise order seen from outside, with a normal per corner. `ao` shades the first two corners. */
  quad(part: Part, p: [V, V, V, V], n: [V, V, V, V], ao: number): void;
}

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const up = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
const UP: V = [0, 1, 0];

/** Prism from a to b. `turn` rotates the section; `cap` closes its far end. */
function tube(k: Sink, part: Part, a: V, b: V, r: number, sides: number, ao = 1, cap = false, turn = 0.4) {
  const d = norm(sub(b, a)), u = norm(cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0])), w = cross(d, u);
  const ring = Array.from({ length: sides }, (_, i): V => { const t = (i / sides) * Math.PI * 2 + turn; return add(add([0, 0, 0], u, Math.cos(t)), w, Math.sin(t)); });
  for (let i = 0; i < sides; i++) {
    const p = ring[i]!, q = ring[(i + 1) % sides]!;
    k.quad(part, [add(a, p, r), add(a, q, r), add(b, q, r), add(b, p, r)], [p, q, q, p], ao);
  }
  if (cap) for (let i = 1; i + 1 < sides; i += 2) {
    const c = [ring[0]!, ring[i]!, ring[i + 1]!, ring[Math.min(i + 2, sides - 1)]!].map((q) => add(b, q, r)) as [V, V, V, V];
    k.quad(part, c, [d, d, d, d], 1);
  }
}

/** Upright bar facing the road. */
function bar(k: Sink, c: V, along: V, road: V, y0: number, y1: number, r: number) {
  let n = norm(cross(along, UP)), l = add(c, along, -r), q = add(c, along, r);
  if (n[0] * road[0] + n[2] * road[2] < 0) { n = [-n[0], 0, -n[2]]; [l, q] = [q, l]; }
  const f = norm([n[0], 0.35, n[2]]);
  k.quad('bar', [up(l, y0), up(q, y0), up(q, y1), up(l, y1)], [f, f, f, f], 0.8);
}

/** How far `p` lies off the chord from a to b. */
function off(p: V, a: V, b: V) {
  const d = sub(b, a), e = sub(p, a), t = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1);
  return Math.hypot(e[0] - d[0] * t, e[1] - d[1] * t, e[2] - d[2] * t);
}

export interface Lay {
  /** Height of the kerb the posts stand on. */
  foot: number;
  /** Direction from the line toward the road. */
  road: V;
  /** Longest straight piece a rail may span. */
  span?: number;
  far?: boolean;
  /** Closes the run with a last post. */
  end?: boolean;
}

/** Railing through `pts`, which lie on the line at road height. */
export function railing(k: Sink, pts: V[], look: Variant, { foot, road, span = 8, far = false, end = true }: Lay) {
  const { top, panel } = LOOKS[look];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![2] - pts[i - 1]![2]));
  const L = cum[cum.length - 1]!;
  if (L < 0.3) return;
  const at = (d: number): V => {
    let i = 1; while (i < cum.length - 1 && cum[i]! < d) i++;
    return mix(pts[i - 1]!, pts[i]!, Math.min(1, Math.max(0, (d - cum[i - 1]!) / (cum[i]! - cum[i - 1]! || 1))));
  };
  const n = Math.max(1, Math.round(L / panel)), P = L / n;
  const low = foot + 0.13, bars = look === 'bars';
  const lines: [number, number][] = bars ? [[top, 0.036], [low, 0.022]] : [[top, 0.034], [foot + (top - foot) * 0.62, 0.022], [foot + (top - foot) * 0.26, 0.022]];
  if (bars && !far) lines.push([top - 0.13, 0.016]);
  const post = Array.from({ length: n + 1 }, (_, i) => at(i * P));
  for (let i = 0; i < n;) {
    // One straight piece carries the rails across every panel that stays on its chord.
    let j = i + 1;
    while (j < n && (j + 1 - i) * P <= span + 0.01 && post.slice(i + 1, j + 1).every((p) => off(p, post[i]!, post[j + 1]!) < 0.015)) j++;
    for (const [y, r] of lines) {
      const main = r > 0.03;
      // A three-sided rail keeps one corner up, so its top still catches the light.
      if (main && !far) tube(k, 'rail', up(post[i]!, y), up(post[j]!, y), r * 1.1, 4, 1, false, 0);
      else tube(k, 'rail', up(post[i]!, y), up(post[j]!, y), r * (far ? 1.5 : 1.2), 3, 1, false, -Math.PI / 2);
    }
    i = j;
  }
  if (bars) for (let i = 0; i < n; i++) {
    const a = post[i]!, b = post[i + 1]!;
    const along = norm([b[0] - a[0], 0, b[2] - a[2]]), m = Math.max(2, Math.round(P / (far ? 0.7 : 0.25)));
    for (let j = 1; j < m; j++) bar(k, mix(a, b, j / m), along, road, low, top, far ? 0.03 : 0.016);
  }
  for (let i = 0; i <= (end ? n : n - 1); i++) {
    const c = post[i]!;
    tube(k, 'post', up(c, foot - 0.12), up(c, top + 0.05), far ? 0.05 : 0.046, far ? 3 : 4, 0.7, !far);
    // Reflective collar on every third post.
    if (!far && i % 3 === 1) tube(k, 'mark', up(c, top - 0.3), up(c, top - 0.2), 0.05, 4);
  }
}
