// Hand-drawn script lettering for the "Royal" name on the gables.
import type { HeroFrame } from '../../api';
import { dir, type Kit } from './kit';

/** Pen strokes as x, y pairs; the baseline is y = 0 and the capitals reach y = 1. */
const ROYAL: number[][] = [
  [0.5, 1, 0.42, 0.8, 0.32, 0.5, 0.22, 0.2, 0.12, 0.02, 0, 0.02, -0.04, 0.14, 0.04, 0.24, 0.12, 0.2],
  [0.22, 0.62, 0.1, 0.64, 0.08, 0.78, 0.24, 0.95, 0.5, 1.04, 0.74, 0.98, 0.8, 0.82, 0.68, 0.62, 0.46, 0.52, 0.36, 0.5, 0.5, 0.46, 0.56, 0.32, 0.56, 0.12, 0.62, 0.01, 0.74, 0.04, 0.86, 0.18, 0.96, 0.34],
  [1.16, 0.44, 1.04, 0.45, 0.95, 0.32, 0.94, 0.12, 1.02, 0.01, 1.14, 0.05, 1.22, 0.22, 1.22, 0.38, 1.17, 0.44, 1.2, 0.38, 1.3, 0.38, 1.4, 0.45, 1.38, 0.3, 1.38, 0.12, 1.44, 0.02, 1.56, 0.08, 1.66, 0.28, 1.7, 0.45],
  [1.7, 0.45, 1.66, 0.2, 1.62, -0.1, 1.56, -0.32, 1.46, -0.44, 1.4, -0.38, 1.48, -0.22, 1.66, -0.04, 1.82, 0.14, 1.92, 0.3],
  [2.14, 0.42, 2.04, 0.46, 1.93, 0.34, 1.9, 0.14, 1.98, 0.01, 2.1, 0.08, 2.18, 0.28, 2.2, 0.45, 2.17, 0.22, 2.18, 0.06, 2.26, 0.01, 2.38, 0.1, 2.5, 0.34],
  [2.5, 0.34, 2.6, 0.62, 2.64, 0.86, 2.6, 0.98, 2.52, 0.9, 2.46, 0.62, 2.44, 0.3, 2.46, 0.08, 2.54, 0.01, 2.66, 0.06, 2.76, 0.18],
];
type P2 = [number, number];

function smooth(s: number[], n: number): P2[] {
  const p: P2[] = [];
  for (let i = 0; i < s.length; i += 2) p.push([s[i], s[i + 1]]);
  const out: P2[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < n; j++) {
      const t = j / n, at = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Ribbon along a polyline in the facade plane; `w` gives the half width at each point. */
export function ribbon(k: Kit, f: HeroFrame, pts: P2[], d: number, w: (i: number) => number) {
  const out = dir(f, 0, 0, 1);
  const edge = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = w(i);
    const nx = (-(b[1] - a[1]) / l) * h, ny = ((b[0] - a[0]) / l) * h;
    return [k.p(f, p[0] - nx, p[1] - ny, d), k.p(f, p[0] + nx, p[1] + ny, d)];
  });
  for (let i = 0; i + 1 < edge.length; i++) k.quadT(edge[i][0], edge[i + 1][0], edge[i + 1][1], edge[i][1], out);
}

/** "Royal" centred on s with its baseline at y; `size` is the capital height. */
export function royal(k: Kit, f: HeroFrame, s: number, y: number, size: number) {
  const n = k.near ? 3 : 1, x0 = s - 1.45 * size;
  for (const st of ROYAL) {
    const c = smooth(st, n), last = c.length - 1;
    const down = c.map((_, i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(last, i + 1)]; return Math.max(0, (a[1] - b[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1)); });
    const pts = c.map(([x, v]): P2 => [x0 + (x + 0.28 * v) * size, y + v * size]);
    ribbon(k, f, pts, 0, (i) => size * (0.016 + 0.026 * down[i]) * (i === 0 || i === last ? 0.6 : 1));
  }
}

/** Large thin-and-thick capital C around (s, y). */
export function bigC(k: Kit, f: HeroFrame, s: number, y: number, r: number) {
  const n = k.near ? 22 : 10, pts: P2[] = [], w: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((48 + (270 * i) / n) * Math.PI) / 180;
    pts.push([s + Math.cos(a) * r * 0.92, y + Math.sin(a) * r]);
    w.push(r * (0.035 + 0.085 * Math.max(0, -Math.cos(a))));
  }
  ribbon(k, f, pts, 0, (i) => w[i]);
}
