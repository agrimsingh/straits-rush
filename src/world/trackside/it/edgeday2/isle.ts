// One closed kerb around the island between the two routes.
import { add, len, norm, sub, type V } from '../edgeday/mesh';
import type { Course } from '../edgeday/survey';
import { Line } from '../leap/edges';

const mix = (a: V, b: V, k: number): V => add(a, sub(b, a), k);

/**
 * A loop between the main route's edge on `side` and `far`, the edge of the branch beyond the island. It turns round
 * where the island narrows to `least` metres. `turns` gives where along the loop each turn lies.
 */
export function isleLoop(C: Course, far: Line, side: number, least = 2.2, inset = 0.1): { line: Line; turns: [number, number][] } | null {
  const edge: { s: number; e: number }[] = [];
  for (const p of far.samples(0.5)) { const h = C.loc(p[0], p[1], p[2]); if (h) edge.push({ s: h.s, e: h.e * h.side * side }); }
  edge.sort((a, b) => a.s - b.s);
  if (edge.length < 10) return null;
  const width = (s: number) => {
    let i = 0; while (i < edge.length - 2 && edge[i + 1]!.s < s) i++;
    const a = edge[i]!, b = edge[i + 1]!;
    return a.e + ((b.e - a.e) * (s - a.s)) / Math.max(1e-6, b.s - a.s);
  };
  const rows: { a: V; b: V }[] = [];
  for (let s = edge[0]!.s; s <= edge[edge.length - 1]!.s; s += 1) {
    const w = width(s);
    if (w >= least) rows.push({ a: C.out(s, side, inset), b: C.out(s, side, w - inset) });
  }
  if (rows.length < 12) return null;
  const n = rows.length - 1, mid = (i: number) => mix(rows[i]!.a, rows[i]!.b, 0.5);
  /** Half turn from p to q, drawn out along `f`. */
  const turn = (p: V, q: V, f: V): V[] => {
    const c = mix(p, q, 0.5), r = sub(p, c), R = len(r) * 1.4, out: V[] = [];
    for (let i = 1; i < 8; i++) { const t = (i / 8) * Math.PI; out.push(add(add(c, r, Math.cos(t)), f, Math.sin(t) * R)); }
    return out;
  };
  const P: V[] = rows.map((r) => r.a), ends: [number, number][] = [[n, n + 8]];
  P.push(...turn(rows[n]!.a, rows[n]!.b, norm(sub(mid(n), mid(n - 4)))));
  for (let i = n; i >= 0; i--) P.push(rows[i]!.b);
  ends.push([P.length - 1, P.length + 7]);
  P.push(...turn(rows[0]!.b, rows[0]!.a, norm(sub(mid(0), mid(4)))), rows[0]!.a);
  const m = P.length - 1, k = n >> 1, to = sub(mid(k), P[k]!);
  const O = P.map((_, i): V => { const f = norm(sub(P[i === m ? 1 : i + 1]!, P[i === 0 ? m - 1 : i - 1]!)); return [f[2], 0, -f[0]]; });
  if (to[0] * O[k]![0] + to[2] * O[k]![2] < 0) for (const o of O) { o[0] = -o[0]; o[2] = -o[2]; }
  const line = new Line(P, O);
  return { line, turns: ends.map(([a, b]) => [line.acc[a]!, line.acc[b]!]) };
}
