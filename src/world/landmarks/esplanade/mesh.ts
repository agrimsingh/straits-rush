/** Low-level triangle writer on top of the kit builder for the custom Esplanade geometry. */
import type { ExtrudeOpts, MeshBuilder, Surface } from '../_kit/kit';
import { OX, OZ, type P2, type V3, add, at, cross, dot, len, mix, mul, norm, sub } from './layout';

export class Mesh {
  private ao = 1; private glow = 1; private tint = 1; private ph = 0;
  /** Phase carried by every surface used until it is reset. */
  tag = 0;
  private base = { ao: 1, glow: 1, tint: 1 };
  private cur: Surface | null = null;
  readonly lod: number;
  constructor(readonly b: MeshBuilder) {
    this.lod = b.lod;
    b.translate(-OX, 0, -OZ);
  }
  /** Run fn with this writer's per-vertex shading active. */
  static run(b: MeshBuilder, fn: (m: Mesh) => void) {
    b.save();
    const m = new Mesh(b);
    b.shade({ ao: () => m.ao, glow: () => m.glow, tint: () => m.tint, phase: () => m.ph }, () => fn(m));
    b.restore();
  }
  use(s: Surface, ao = 1, glow = 1, tint = 1): this {
    if (s !== this.cur) { this.b.begin(s); this.cur = s; }
    this.base.ao = ao; this.base.glow = glow; this.base.tint = tint; this.ph = this.tag;
    return this;
  }
  phase(p: number): this { this.ph = p; return this; }

  v(p: V3, n: V3, ao = this.base.ao, glow = this.base.glow, uv?: P2): number {
    this.ao = ao; this.glow = glow; this.tint = this.base.tint;
    let u: number, w: number;
    if (uv) { u = uv[0]; w = uv[1]; }
    else if (Math.abs(n[1]) > 0.75) { u = p[0] - OX; w = p[2] - OZ; }
    else { const l = Math.hypot(n[0], n[2]) || 1; u = ((p[0] - OX) * n[2] - (p[2] - OZ) * n[0]) / l; w = p[1]; }
    return this.b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, w);
  }
  idx(a: number, b: number, c: number) { this.b.tri(a, b, c); }

  /** Flat triangle facing `out` (defaults to its own winding). */
  tri(a: V3, b: V3, c: V3, out?: V3, ao?: V3, gl?: V3) {
    let n = cross(sub(b, a), sub(c, a));
    const l = len(n); if (l < 1e-7) return;
    n = mul(n, 1 / l);
    const A = ao ?? [this.base.ao, this.base.ao, this.base.ao], G = gl ?? [this.base.glow, this.base.glow, this.base.glow];
    if (out && dot(n, out) < 0) {
      n = mul(n, -1);
      this.b.tri(this.v(a, n, A[0], G[0]), this.v(c, n, A[2], G[2]), this.v(b, n, A[1], G[1]));
    } else this.b.tri(this.v(a, n, A[0], G[0]), this.v(b, n, A[1], G[1]), this.v(c, n, A[2], G[2]));
  }
  /** Quad with a-b as the first edge and d-c as the opposite edge. */
  quad(a: V3, b: V3, c: V3, d: V3, out?: V3, ao0 = this.base.ao, ao1 = ao0, g0 = this.base.glow, g1 = g0) {
    let n = cross(sub(c, a), sub(d, b));
    const l = len(n); if (l < 1e-8) return;
    n = mul(n, 1 / l);
    const flip = !!out && dot(n, out) < 0;
    if (flip) n = mul(n, -1);
    const i0 = this.v(a, n, ao0, g0), i1 = this.v(b, n, ao0, g0), i2 = this.v(c, n, ao1, g1), i3 = this.v(d, n, ao1, g1);
    if (flip) { this.b.tri(i0, i2, i1); this.b.tri(i0, i3, i2); } else { this.b.tri(i0, i1, i2); this.b.tri(i0, i2, i3); }
  }
  /** Triangle with explicit uvs; normals default to flat. */
  triUV(p: [V3, V3, V3], uv: [P2, P2, P2], out: V3, ao: V3 = [1, 1, 1], gl: V3 = [this.base.glow, this.base.glow, this.base.glow], nrm?: [V3, V3, V3]) {
    let n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const l = len(n); if (l < 1e-8) return;
    const flip = dot(n, out) < 0;
    n = mul(n, (flip ? -1 : 1) / l);
    const [a, b, c] = p.map((q, i) => this.v(q, nrm ? nrm[i] : n, ao[i], gl[i], uv[i]));
    if (flip) this.b.tri(a, c, b); else this.b.tri(a, b, c);
  }
  /** Quad with explicit uvs. */
  quadUV(p: [V3, V3, V3, V3], uv: [P2, P2, P2, P2], out: V3, ao0 = this.base.ao, ao1 = ao0, g0 = this.base.glow, g1 = g0, nrm?: V3[]) {
    let n = cross(sub(p[2], p[0]), sub(p[3], p[1]));
    const l = len(n); if (l < 1e-8) return;
    const flip = dot(n, out) < 0;
    n = mul(n, (flip ? -1 : 1) / l);
    const [a, b, c, d] = p.map((q, i) => this.v(q, nrm ? nrm[i] : n, i < 2 ? ao0 : ao1, i < 2 ? g0 : g1, uv[i]));
    if (flip) { this.b.tri(a, c, b); this.b.tri(a, d, c); } else { this.b.tri(a, b, c); this.b.tri(a, c, d); }
  }
  /** Facade wall strip whose u runs continuously in metres, scaled to fit whole bays. */
  run(pts: P2[], y0: number, y1: number, centre: P2, o: { bay?: number; u0?: number; ao0?: number; ao1?: number; inset?: boolean } = {}) {
    const N = normals2(pts, false, centre);
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const k = o.bay ? (Math.max(1, Math.round(L / o.bay)) * o.bay) / L : 1;
    let u = o.u0 ?? 0;
    const sg = o.inset ? -1 : 1;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], du = Math.hypot(q[0] - p[0], q[1] - p[1]) * k;
      const n0: V3 = [N[i][0] * sg, 0, N[i][1] * sg], n1: V3 = [N[i + 1][0] * sg, 0, N[i + 1][1] * sg];
      this.quadUV([at(p, y0), at(q, y0), at(q, y1), at(p, y1)], [[u, y0], [u + du, y0], [u + du, y1], [u, y1]], n0, o.ao0, o.ao1, undefined, undefined, [n0, n1, n1, n0]);
      u += du;
    }
  }
  /** Vertical wall between two plan points. */
  wall(p: P2, q: P2, y0: number, y1: number, out: P2, ao0 = this.base.ao, ao1 = ao0, g0 = this.base.glow, g1 = g0, y1b = y1) {
    this.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1b, q[1]], [p[0], y1, p[1]], [out[0], 0, out[1]], ao0, ao1, g0, g1);
  }
  /** Prismatic member from a to b. */
  beam(a: V3, b: V3, w: number, h = w, o: { sides?: number; taper?: number; ao?: [number, number]; glow?: [number, number]; side?: V3; cap?: boolean } = {}) {
    const d = sub(b, a), L = len(d); if (L < 1e-4) return;
    const f = mul(d, 1 / L);
    const r = o.side ? norm(sub(o.side, mul(f, dot(o.side, f)))) : norm(cross(f, Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
    const u = cross(r, f);
    const n = o.sides ?? 4, k = n === 4 ? Math.SQRT1_2 : 0.55, ph = n === 4 ? Math.PI / 4 : 0, tp = o.taper ?? 1;
    const A: V3[] = [], B: V3[] = [];
    for (let i = 0; i < n; i++) {
      const t = ph + (i / n) * Math.PI * 2;
      const off = add(mul(r, Math.cos(t) * w * k), u, Math.sin(t) * h * k);
      A.push(add(a, off)); B.push(add(b, off, tp));
    }
    const [a0, a1] = o.ao ?? [this.base.ao, this.base.ao], [g0, g1] = o.glow ?? [this.base.glow, this.base.glow];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad(A[i], A[j], B[j], B[i], sub(mix(A[i], A[j], 0.5), a), a0, a1, g0, g1);
    }
    if (o.cap) for (let i = 1; i < n - 1; i++) this.tri(B[0], B[i], B[i + 1], f);
  }
  /** Round column with smooth normals, subdivided so baked light can vary along it. */
  column(a: V3, b: V3, r0: number, r1: number, sides: number, rings: number, ao: (t: number) => number, glow: (t: number) => number, flat = 1, side?: V3) {
    const f = norm(sub(b, a)), s0: V3 = side ?? (Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]);
    const r = norm(sub(s0, mul(f, dot(s0, f)))), u = cross(f, r);
    const ids: number[][] = [];
    for (let k = 0; k <= rings; k++) {
      const t = k / rings, c = mix(a, b, t), rad = r0 + (r1 - r0) * t;
      ids.push(Array.from({ length: sides }, (_, i) => {
        const an = ((i + 0.5) / sides) * Math.PI * 2, n = add(mul(r, Math.cos(an)), u, Math.sin(an));
        return this.v(add(add(c, r, Math.cos(an) * rad), u, Math.sin(an) * rad * flat), n, ao(t), glow(t));
      }));
    }
    for (let k = 0; k < rings; k++) for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, A = ids[k], B = ids[k + 1];
      // r -> u is counter-clockwise around f
      this.b.tri(A[i], A[j], B[j]); this.b.tri(A[i], B[j], B[i]);
    }
  }
  /** Sweep an open profile [outward, up] along a plan path; the solid lies to the left of the profile direction. */
  sweep(path: V3[], nrm: P2[], prof: P2[], closed: boolean, aos?: number[], gls?: number[]) {
    const P = (i: number, k: number): V3 => [path[i][0] + nrm[i][0] * prof[k][0], path[i][1] + prof[k][1], path[i][2] + nrm[i][1] * prof[k][0]];
    const n = path.length;
    for (let k = 0; k < prof.length - 1; k++) {
      const dx = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1];
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n;
        this.quad(P(i, k), P(j, k), P(j, k + 1), P(i, k + 1), [nrm[i][0] * dy, -dx, nrm[i][1] * dy],
          aos?.[k] ?? this.base.ao, aos?.[k + 1] ?? this.base.ao, gls?.[k] ?? this.base.glow, gls?.[k + 1] ?? this.base.glow);
      }
    }
  }
  /** Extruded solid with occlusion rising from its foot. */
  slab(s: Surface, top: Surface | boolean, ring: P2[], y0: number, y1: number, o: ExtrudeOpts & { foot?: number; glow?: number } = {}) {
    const { foot = 0.6, glow, ...rest } = o, f0 = Math.max(y0, 0), span = Math.max(0.2, Math.min(5, y1 - f0));
    this.k((b) => b.extrude(s, ring, y0, y1, { top, rows: this.lod === 0 && y1 - f0 > 6 ? 3 : 1, ...rest }),
      { ao: (_x, y) => foot + (1 - foot) * Math.min(1, Math.max(0, (y - f0) / span)), glow });
  }
  box(s: Surface, x: number, y0: number, z: number, w: number, h: number, d: number, rotY = 0, bevel = 0.08) {
    this.k((b) => b.block(s, x, y0, z, w, h, d, { rotY, bevel }));
  }
  /** Three-sided bar lying on a surface: front face and two flanks, open at the back. `out` is the surface normal. */
  bar(a: V3, b: V3, out: V3, w: number, d: number, ao = this.base.ao, g0 = this.base.glow, g1 = g0) {
    const f = sub(b, a), l = len(f); if (l < 1e-4) return;
    const s = mul(norm(cross(f, out)), w / 2), o = mul(out, d);
    const a0 = sub(a, s), a1 = add(a, s), b0 = sub(b, s), b1 = add(b, s);
    const A0 = add(a0, o), A1 = add(a1, o), B0 = add(b0, o), B1 = add(b1, o);
    this.quad(A0, A1, B1, B0, out, ao, ao, g0, g1);
    this.quad(a1, A1, B1, b1, s, ao * 0.8, ao * 0.8, g0, g1);
    this.quad(a0, A0, B0, b0, mul(s, -1), ao * 0.8, ao * 0.8, g0, g1);
  }
  /** Cheaper ridge-section bar: two sloping faces. */
  rib(a: V3, b: V3, out: V3, w: number, d: number, ao = this.base.ao, g0 = this.base.glow, g1 = g0) {
    const f = sub(b, a); if (len(f) < 1e-4) return;
    const s = mul(norm(cross(f, out)), w / 2), A = add(a, out, d), B = add(b, out, d);
    this.quad(add(a, s), A, B, add(b, s), add(norm(s), out), ao, ao, g0, g1);
    this.quad(sub(a, s), A, B, sub(b, s), add(mul(norm(s), -1), out), ao, ao, g0, g1);
  }
  /** Oriented box from a corner and three edge vectors. Skips the faces named in `skip` (bits: -x +x -y +y -z +z). */
  cuboid(o: V3, x: V3, y: V3, z: V3, skip = 0, ao0 = this.base.ao, ao1 = ao0, g0 = this.base.glow, g1 = g0) {
    const P = (i: number, j: number, k: number) => add(add(add(o, x, i), y, j), z, k);
    const c = [P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0), P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)];
    const q = (bit: number, a: number, b: number, cc: number, d: number, n: V3, flat = -1) => {
      if (skip & bit) return;
      if (flat < 0) this.quad(c[a], c[b], c[cc], c[d], n, ao0, ao1, g0, g1);
      else this.quad(c[a], c[b], c[cc], c[d], n, flat ? ao1 : ao0, flat ? ao1 : ao0, flat ? g1 : g0);
    };
    q(1, 0, 4, 7, 3, mul(x, -1)); q(2, 1, 5, 6, 2, x);
    q(4, 0, 1, 5, 4, mul(y, -1), 0); q(8, 3, 2, 6, 7, y, 1);
    q(16, 0, 1, 2, 3, mul(z, -1)); q(32, 4, 5, 6, 7, z);
  }
  /** Kit callback with explicit shading. */
  k(fn: (b: MeshBuilder) => void, s: { ao?: number | ((x: number, y: number, z: number) => number); glow?: number | ((x: number, y: number, z: number) => number); tint?: number | ((x: number, y: number, z: number) => number) } = {}) {
    this.b.shade({ ao: s.ao ?? 1, glow: s.glow ?? 1, tint: s.tint ?? 1, phase: 0 }, () => fn(this.b));
    this.cur = null;
  }
}

/** Outward unit normals of a closed or open plan polyline, pointing away from centre c. */
export function normals2(pts: P2[], closed = true, c?: P2): P2[] {
  const n = pts.length;
  let cx = 0, cz = 0;
  if (c) [cx, cz] = c; else { for (const p of pts) { cx += p[0] / n; cz += p[1] / n; } }
  return pts.map((p, i) => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const o: P2 = [dz / l, -dx / l];
    return o[0] * (p[0] - cx) + o[1] * (p[1] - cz) < 0 ? [-o[0], -o[1]] : o;
  });
}
export const off = (p: P2, n: P2, d: number): P2 => [p[0] + n[0] * d, p[1] + n[1] * d];
