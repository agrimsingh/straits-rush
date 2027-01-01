import { G } from './field';
import type { P2 } from './util';

/** Marching squares: closed or open isolines of a grid. */
export function contours(a: Float32Array, iso = 0): P2[][] {
  const { nx, nz } = G;
  const next = new Map<number, number>(), pt = new Map<number, P2>(), prev = new Set<number>();
  const E = (i: number, j: number, vert: number) => {
    const id = (j * nx + i) * 2 + vert;
    if (!pt.has(id)) {
      const k = j * nx + i, v0 = a[k], v1 = a[vert ? k + nx : k + 1], t = (iso - v0) / (v1 - v0);
      pt.set(id, [G.x0 + (i + (vert ? 0 : t)) * G.s, G.z0 + (j + (vert ? t : 0)) * G.s]);
    }
    return id;
  };
  const link = (p: number, q: number) => { next.set(p, q); prev.add(q); };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i;
    const c = (a[k] < iso ? 1 : 0) | (a[k + 1] < iso ? 2 : 0) | (a[k + nx + 1] < iso ? 4 : 0) | (a[k + nx] < iso ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const T = () => E(i, j, 0), R = () => E(i + 1, j, 1), B = () => E(i, j + 1, 0), L = () => E(i, j, 1);
    switch (c) {
      case 1: link(L(), T()); break; case 2: link(T(), R()); break; case 3: link(L(), R()); break;
      case 4: link(R(), B()); break; case 5: link(L(), T()); link(R(), B()); break; case 6: link(T(), B()); break;
      case 7: link(L(), B()); break; case 8: link(B(), L()); break; case 9: link(B(), T()); break;
      case 10: link(T(), R()); link(B(), L()); break; case 11: link(B(), R()); break; case 12: link(R(), L()); break;
      case 13: link(R(), T()); break; case 14: link(T(), L()); break;
    }
  }
  const out: P2[][] = [], seen = new Set<number>();
  const walk = (s: number) => {
    const line: P2[] = []; let c: number | undefined = s;
    while (c !== undefined && !seen.has(c)) { seen.add(c); line.push(pt.get(c)!); c = next.get(c); }
    if (c === s) line.push(pt.get(s)!);
    if (line.length > 4) out.push(line);
  };
  for (const s of next.keys()) if (!prev.has(s)) walk(s);
  for (const s of next.keys()) if (!seen.has(s)) walk(s);
  return out;
}

/** Resample evenly and relax. */
export function relax(line: P2[], step: number): P2[] {
  const e = line[line.length - 1], closed = line[0][0] === e[0] && line[0][1] === e[1];
  let L = 0; const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push((L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])));
  const n = Math.max(3, Math.round(L / step)), o: P2[] = []; let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n; while (k < cum.length - 2 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1);
    o.push([line[k][0] + (line[k + 1][0] - line[k][0]) * t, line[k][1] + (line[k + 1][1] - line[k][1]) * t]);
  }
  for (let it = 0; it < 2; it++) {
    const c = o.map((p) => [p[0], p[1]]);
    for (let i = 0; i < n; i++) {
      if (!closed && i === 0) continue;
      const a = c[(i + n - 1) % n], b = c[(i + 1) % n];
      o[i] = [(a[0] + 2 * c[i][0] + b[0]) / 4, (a[1] + 2 * c[i][1] + b[1]) / 4];
    }
    if (closed) o[n] = o[0];
  }
  return o;
}
