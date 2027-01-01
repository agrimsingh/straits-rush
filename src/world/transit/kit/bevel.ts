import type { MeshBuf, Surf, V3 } from './mesh';

/**
 * Axis-aligned box with chamfered edges that catch the light. `r` is the chamfer width.
 * `skip` drops faces as in MeshBuf.box; chamfers next to a dropped face are dropped too.
 */
export function bevelBox(o: MeshBuf, f: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.015, skip = 'y') {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
  r = Math.min(r, ...[0, 1, 2].map((a) => (hi[a] - lo[a]) / 2.2));
  if (r < 0.002) { o.box(f, lo[0], lo[1], lo[2], hi[0], hi[1], hi[2], skip); return; }
  const has = (a: number, s: number) => !skip.includes((s > 0 ? 'XYZ' : 'xyz')[a]);
  // Corner point on the face of axis `a`.
  const P = (s: number[], a: number): V3 => [0, 1, 2].map((i) => (s[i] > 0 ? hi[i] : lo[i]) - (i === a || !has(i, s[i]) ? 0 : s[i] * r)) as V3;
  const face = (q: V3[], n: number[]) => {
    const u = [0, 1, 2].map((i) => q[1][i] - q[0][i]), v = [0, 1, 2].map((i) => q[2][i] - q[0][i]);
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) q = [...q].reverse();
    if (q.length === 4) { o.quad(f, q[0], q[1], q[2], q[3]); return; }
    const l = Math.hypot(n[0], n[1], n[2]), i = q.map((p) => o.vert(f, p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, p[0] + p[2], p[1]));
    o.tri(i[0], i[1], i[2]);
  };
  const S = (a: number, sa: number, b: number, sb: number, c: number, sc: number) => { const s = [0, 0, 0]; s[a] = sa; s[b] = sb; s[c] = sc; return s; };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    for (const sa of [-1, 1]) {
      if (!has(a, sa)) continue;
      face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => P(S(a, sa, b, i, c, j), a)), S(a, sa, b, 0, c, 0));
      for (const sb of [-1, 1]) if (has(b, sb)) {
        const p = S(a, sa, b, sb, c, -1), q = S(a, sa, b, sb, c, 1);
        face([P(p, a), P(q, a), P(q, b), P(p, b)], S(a, sa, b, sb, c, 0));
      }
    }
  }
  for (let k = 0; k < 8; k++) {
    const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
    if (s.every((v, a) => has(a, v))) face([P(s, 0), P(s, 1), P(s, 2)], s);
  }
}
