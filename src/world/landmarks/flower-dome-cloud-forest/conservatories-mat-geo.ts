// Emits the arches and their hangers with the coordinates the steel shader reads.
import type { MeshBuilder, Surface, Vec3 } from '../_kit/kit';
import { add, cross, dot, len, norm, sub, type V3 } from './mesh';
import { type Arch, type Dome } from './shape';

export interface Station { p: Vec3; r: Vec3; u: Vec3; hw: number; hd: number }

/** Arch id for the shader: Cloud Forest arches start at 100. */
export const cmArchId = (D: Dome, a: Arch) => (D.spec.id === 'cf' ? 100 : 0) + a.i;

/** Cumulative length along the whole arch, so runs cut short keep their true distance from each foot. */
export function cmArc(D: Dome, a: Arch) {
  const P = a.pts.map((q) => D.onArch(a, q.s, q.y)), cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + len(sub(P[i], P[i - 1])));
  const L = cum[cum.length - 1];
  const at = (p: Vec3) => {
    let best = Infinity, s = 0;
    for (let i = 0; i < P.length; i++) { const d = (P[i][0] - p[0]) ** 2 + (P[i][1] - p[1]) ** 2 + (P[i][2] - p[2]) ** 2; if (d < best) { best = d; s = cum[i]; } }
    return s;
  };
  return { L, at, P, cum };
}

/** Same falloff as cmGraze in the shader, for the hangers. */
export const cmGraze = (dS: number, dN: number) => Math.exp(-dN / 40) + 0.8 * Math.exp(-dN / 8) + 0.8 * Math.exp(-dS / 36) + 0.6 * Math.exp(-dS / 8);

/** Swept girder. `key` picks the web (+1 or -1 along r) that faces the main fitting. */
export function cmGirder(b: MeshBuilder, s: Surface, st: Station[], prof: readonly (readonly [number, number])[], id: number, key: number, s0: number, caps: boolean, tail = 0) {
  if (st.length < 2) return;
  let along0 = 0;
  const at = (k: number, m: number): V3 => { const q = st[k], f = prof[m % prof.length]; return add(add(q.p, q.r, f[0] * q.hw), q.u, f[1] * q.hd); };
  b.shade(tail ? { glow: 2000, phase: () => Math.max(0, tail - along0) } : {}, () => {
    b.begin(s);
    let area = 0;
    for (let m = 0; m < prof.length; m++) { const f = prof[m], g = prof[(m + 1) % prof.length]; area += f[0] * g[1] - g[0] * f[1]; }
    const sg = area < 0 ? -1 : 1;
    const ccw = dot(cross(st[0].r, st[0].u), sub(st[1].p, st[0].p)) * sg > 0;
    for (let m = 0; m < prof.length; m++) {
      const f = prof[m], g = prof[(m + 1) % prof.length];
      const ex0 = (g[0] - f[0]) * st[0].hw, ey0 = (g[1] - f[1]) * st[0].hd, l0 = Math.hypot(ex0, ey0) || 1;
      const nx = (ey0 * sg) / l0, ny = (-ex0 * sg) / l0;
      // Chamfers belong to the web beside them.
      const face = ny < -0.9 ? 0 : ny > 0.9 ? 3 : nx * key > 0 ? 1 : 2;
      // Across a web, 0 is the inner edge.
      const base = (id * 8 + face) * 16;
      let A = -1, B = -1, along = s0;
      for (let k = 0; k < st.length; k++) {
        const q = st[k];
        if (k) along += len(sub(q.p, st[k - 1].p));
        along0 = along;
        const ex = (g[0] - f[0]) * q.hw, ey = (g[1] - f[1]) * q.hd;
        const n = norm(add(add([0, 0, 0], q.r, ey * sg), q.u, -ex * sg));
        const a = at(k, m), c = at(k, m + 1);
        const web = face === 1 || face === 2;
        const u0 = (web ? f[1] : f[0]) + 1, u1 = (web ? g[1] : g[0]) + 1;
        const i0 = b.vert(a[0], a[1], a[2], n[0], n[1], n[2], base + u0, along), i1 = b.vert(c[0], c[1], c[2], n[0], n[1], n[2], base + u1, along);
        if (k) { if (ccw) { b.tri(A, B, i1); b.tri(A, i1, i0); } else { b.tri(A, i1, B); b.tri(A, i0, i1); } }
        A = i0; B = i1;
      }
    }
  });
  if (caps) for (const k of [0, st.length - 1]) {
    const t = norm(k ? sub(st[k].p, st[k - 1].p) : sub(st[0].p, st[1].p));
    // End plates read as a short piece of the dimmer web.
    b.shade({}, () => {
      b.begin(s);
      const pts = prof.map((_, m) => at(k, m));
      let n = norm(cross(sub(pts[2], pts[0]), sub(pts[3], pts[1])));
      const fl = dot(n, t) < 0; if (fl) n = [-n[0], -n[1], -n[2]];
      const ids = pts.map((p, m) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], (id * 8 + 2) * 16 + 0.5 + prof[m % prof.length][0] * 0.4, (k ? s0 + 60 : s0) + prof[m % prof.length][1]));
      for (let i = 1; i < ids.length - 1; i++) if (fl) b.tri(ids[0], ids[i + 1], ids[i]); else b.tri(ids[0], ids[i], ids[i + 1]);
    });
  }
}
