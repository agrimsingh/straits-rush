// Small mesh builder for the cluster: prisms, boxes and columns sharing one vertex layout.
import { inset, orient, safeInset, triangulate } from '../../../buildings/core/geom';

export type V2 = [number, number];
export type V3 = [number, number, number];

/** Facade programs of the shared shader. */
export const S = {
  solid: 0, shaw: 1, guoco: 2, gate: 3, comb: 4, fins: 5, bay: 6, them: 7, modern: 8,
  podium: 9, green: 10, recess: 11, leaf: 12, roof: 13, louvre: 14, garden: 15, core: 16, beacon: 17,
} as const;

export interface Mat { s: number; c: V3; seed?: number; ao?: number; glow?: number; metal?: number }
export interface WallOpts { ao0?: number; ao1?: number; glow0?: number; glow1?: number; run?: boolean; v0?: number; H?: number; smooth?: boolean; pick?: (i: number, len: number, n: V2, mid: V2) => Mat | null }

export const GROUND = 4;

export const ring = (p: number[]): V2[] => { const r: V2[] = []; for (let i = 0; i < p.length; i += 2) r.push([p[i], p[i + 1]]); return orient(r) as V2[]; };
export const hex = (h: string): V3 => {
  const n = parseInt(h.slice(1), 16), f = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return [f(n >> 16), f((n >> 8) & 255), f(n & 255)];
};
export const hash = (a: number, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

export interface Edge { a: V2; b: V2; d: V2; n: V2; len: number; i: number }
export function edges(r: V2[]): Edge[] {
  return r.map((a, i) => {
    const b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1e-6;
    return { a, b, d: [dx / len, dz / len] as V2, n: [-dz / len, dx / len] as V2, len, i };
  });
}
/** Point `s` metres along an edge and `o` metres outward. */
export const at = (e: Edge, s: number, o = 0): V2 => [e.a[0] + e.d[0] * s + e.n[0] * o, e.a[1] + e.d[1] * s + e.n[1] * o];

/** Rounded rectangle in a frame. */
export function rrect(c: V2, u: V2, hu: number, hv: number, r: number, seg: number): V2[] {
  const v: V2 = [-u[1], u[0]], out: V2[] = [];
  const P = (a: number, b: number): V2 => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
  const cs: [number, number, number][] = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]];
  for (const [su, sv, k] of cs) {
    if (r <= 0 || seg <= 0) { out.push(P(su * hu, sv * hv)); continue; }
    for (let i = 0; i <= seg; i++) {
      const t = (k + i / seg) * Math.PI / 2;
      out.push(P(su * (hu - r) + Math.cos(t) * r, sv * (hv - r) + Math.sin(t) * r));
    }
  }
  return orient(out) as V2[];
}

export class Mesh3 {
  pos: number[] = []; nrm: number[] = []; f: number[] = []; s: number[] = []; c: number[] = []; idx: number[] = [];
  get tris() { return this.idx.length / 3; }

  vert(x: number, y: number, z: number, n: V3, u: number, v: number, L: number, H: number, m: Mat, ao = m.ao ?? 1, glow = m.glow ?? 0) {
    this.pos.push(x, y + GROUND, z); this.nrm.push(n[0], n[1], n[2]); this.f.push(u, v, L, H);
    this.s.push(m.s, m.seed ?? 0, ao, glow); this.c.push(m.c[0], m.c[1], m.c[2], m.metal ?? 0);
    return this.pos.length / 3 - 1;
  }

  /** One vertical quad from a to b, facing outward. */
  quad(a: V2, b: V2, y0: number, y1: number, m: Mat, u0 = 0, L?: number, o: WallOpts = {}, na?: V2, nb?: V2) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-3 || y1 - y0 < 1e-3) return;
    const n: V2 = [-dz / len, dx / len], A = na ?? n, B = nb ?? n;
    const v0 = o.v0 ?? 0, H = o.H ?? y1 - y0, W = L ?? len;
    const ao0 = o.ao0 ?? m.ao ?? 1, ao1 = o.ao1 ?? m.ao ?? 1, g0 = o.glow0 ?? m.glow ?? 0, g1 = o.glow1 ?? m.glow ?? 0;
    const i = this.vert(a[0], y0, a[1], [A[0], 0, A[1]], u0, v0, W, H, m, ao0, g0);
    this.vert(b[0], y0, b[1], [B[0], 0, B[1]], u0 + len, v0, W, H, m, ao0, g0);
    this.vert(b[0], y1, b[1], [B[0], 0, B[1]], u0 + len, v0 + y1 - y0, W, H, m, ao1, g1);
    this.vert(a[0], y1, a[1], [A[0], 0, A[1]], u0, v0 + y1 - y0, W, H, m, ao1, g1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  walls(r: V2[], y0: number, y1: number, m: Mat, o: WallOpts = {}) {
    const E = edges(r), N = E.length;
    const total = E.reduce((s, e) => s + e.len, 0);
    const vn = (i: number, e: Edge): V2 => {
      const p = E[(i + N - 1) % N], q = E[i % N];
      if (p.d[0] * q.d[0] + p.d[1] * q.d[1] < 0.75) return e.n;
      const x = p.n[0] + q.n[0], z = p.n[1] + q.n[1], l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    };
    let u = 0;
    for (const e of E) {
      const mm = o.pick ? o.pick(e.i, e.len, e.n, at(e, e.len / 2)) : m;
      if (mm) this.quad(e.a, e.b, y0, y1, mm, o.run ? u : 0, o.run ? total : e.len, o, o.smooth ? vn(e.i, e) : undefined, o.smooth ? vn(e.i + 1, e) : undefined);
      u += e.len;
    }
  }

  cap(r: V2[], y: number, m: Mat, down = false, holes: V2[][] = []) {
    const t = triangulate(r, holes.map((h) => orient(h, true)));
    const base = this.pos.length / 3;
    for (const p of t.pts) this.vert(p[0], y, p[1], [0, down ? -1 : 1, 0], p[0], p[1], 0, 0, m);
    for (let i = 0; i < t.idx.length; i += 3) {
      if (down) this.idx.push(base + t.idx[i], base + t.idx[i + 2], base + t.idx[i + 1]);
      else this.idx.push(base + t.idx[i], base + t.idx[i + 1], base + t.idx[i + 2]);
    }
  }

  prism(r: V2[], y0: number, y1: number, m: Mat, top: Mat | null = m, bottom: Mat | null = null, o: WallOpts = {}) {
    this.walls(r, y0, y1, m, o);
    if (top) this.cap(r, y1, top);
    if (bottom) this.cap(r, y0, bottom, true);
  }

  /** Sloped band between two rings of equal length. */
  loft(r0: V2[], y0: number, r1: V2[], y1: number, m: Mat) {
    const n = r0.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = r0[i], b = r0[j], c = r1[j], d = r1[i];
      const e1: V3 = [b[0] - a[0], 0, b[1] - a[1]], e2: V3 = [d[0] - a[0], y1 - y0, d[1] - a[1]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const N: V3 = [nx, ny, nz], len = Math.hypot(e1[0], e1[2]);
      const k = this.vert(a[0], y0, a[1], N, 0, 0, len, y1 - y0, m);
      this.vert(b[0], y0, b[1], N, len, 0, len, y1 - y0, m);
      this.vert(c[0], y1, c[1], N, len, y1 - y0, len, y1 - y0, m);
      this.vert(d[0], y1, d[1], N, 0, y1 - y0, len, y1 - y0, m);
      this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }

  /** Convex solid over ring r between two height fields. Wall v is absolute height; edges where skip() holds get no wall. */
  body(r0: V2[], bot: (p: V2) => number, top: (p: V2) => number, m: Mat, capM: Mat | null, under: Mat | null, skip?: (a: V2, b: V2) => boolean) {
    const r = orient(r0) as V2[], E = edges(r);
    let u = 0;
    for (const e of E) {
      if (!skip?.(e.a, e.b)) {
        const N: V3 = [e.n[0], 0, e.n[1]], a0 = bot(e.a), b0 = bot(e.b), a1 = top(e.a), b1 = top(e.b);
        const i = this.vert(e.a[0], a0, e.a[1], N, u, a0, e.len, a1, m);
        this.vert(e.b[0], b0, e.b[1], N, u + e.len, b0, e.len, b1, m);
        this.vert(e.b[0], b1, e.b[1], N, u + e.len, b1, e.len, b1, m);
        this.vert(e.a[0], a1, e.a[1], N, u, a1, e.len, a1, m);
        this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
      u += e.len;
    }
    const face = (h: (p: V2) => number, mm: Mat, down: boolean) => {
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length], py = h(p), qy = h(q);
        nx += (py - qy) * (p[1] + q[1]); ny += (p[1] - q[1]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (py + qy);
      }
      const l = (Math.hypot(nx, ny, nz) || 1) * ((ny < 0) !== down ? -1 : 1), N: V3 = [nx / l, ny / l, nz / l];
      const k = this.pos.length / 3;
      for (const p of r) this.vert(p[0], h(p), p[1], N, p[0], p[1], 0, 0, mm);
      for (let i = 1; i < r.length - 1; i++) down ? this.idx.push(k, k + i + 1, k + i) : this.idx.push(k, k + i, k + i + 1);
    };
    if (capM) face(top, capM, false);
    if (under) face(bot, under, true);
  }

  /** Box standing on an edge: from s0 to s1 along it, o0 to o1 outward. */
  slab(e: Edge, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, m: Mat, faces = 31, o: WallOpts = {}) {
    const A = at(e, s0, o0), B = at(e, s1, o0), C = at(e, s1, o1), D = at(e, s0, o1);
    if (faces & 1) this.quad(D, C, y0, y1, m, 0, undefined, o);
    if (faces & 2) this.quad(A, D, y0, y1, m, 0, undefined, o);
    if (faces & 4) this.quad(C, B, y0, y1, m, 0, undefined, o);
    if (faces & 8) this.flat([A, B, C, D], y1, m, false);
    if (faces & 16) this.flat([A, B, C, D], y0, m, true);
  }

  flat(q: V2[], y: number, m: Mat, down: boolean) {
    // q follows the ring winding when A,B run along the edge and C,D lie outside: that is reversed.
    const r = orient(q) as V2[], base = this.pos.length / 3;
    for (const p of r) this.vert(p[0], y, p[1], [0, down ? -1 : 1, 0], p[0], p[1], 0, 0, m);
    if (down) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  column(c: V2, r: number, y0: number, y1: number, m: Mat, seg = 8, o: WallOpts = {}) {
    const pts: V2[] = [];
    for (let i = 0; i < seg; i++) { const t = (-i / seg) * Math.PI * 2; pts.push([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r]); }
    const R = orient(pts) as V2[];
    for (const e of edges(R)) {
      const na: V2 = [(e.a[0] - c[0]) / r, (e.a[1] - c[1]) / r], nb: V2 = [(e.b[0] - c[0]) / r, (e.b[1] - c[1]) / r];
      this.quad(e.a, e.b, y0, y1, m, 0, e.len, o, na, nb);
    }
  }

  /** Low-poly tree crown. */
  blob(c: V2, y: number, r: number, h: number, m: Mat, seg = 6) {
    const base = this.pos.length / 3, rot = hash(c[0], c[1]) * 6.28;
    const put = (dx: number, dy: number, dz: number, ao: number) => {
      const l = Math.hypot(dx, dy, dz) || 1;
      this.vert(c[0] + dx * r, y + dy * h, c[1] + dz * r, [dx / l, dy / l, dz / l], c[0] + dx * r, y + dy * h + dz * r, 0, 0, m, ao);
    };
    put(0, 1, 0, 1);
    for (let k = 0; k < 2; k++) for (let i = 0; i < seg; i++) {
      const t = rot + ((i + k * 0.5) / seg) * Math.PI * 2, w = (k ? 0.8 : 0.9) * (0.85 + 0.3 * hash(i + k * 9, c[0]));
      put(Math.cos(t) * w, k ? 0.25 : 0.7, Math.sin(t) * w, k ? 0.55 : 0.9);
    }
    put(0, 0, 0, 0.4);
    const bot = base + 1 + seg * 2;
    for (let i = 0; i < seg; i++) {
      const a = base + 1 + i, b = base + 1 + ((i + 1) % seg), c2 = base + 1 + seg + i, d = base + 1 + seg + ((i + 1) % seg);
      this.idx.push(base, b, a, a, b, c2, b, d, c2, c2, d, bot);
    }
  }

  /** Parapet ring of thickness t. */
  parapet(r: V2[], y0: number, y1: number, t: number, m: Mat, inner = true) {
    const q = safeInset(r, t) as V2[];
    this.walls(r, y0, y1, m, { run: true });
    if (inner) this.walls(q.slice().reverse(), y0, y1, { ...m, ao: 0.8 }, { run: true });
    for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; this.flat([r[i], r[j], q[j], q[i]], y1, m, false); }
  }
}

export const grow = (r: V2[], d: number) => (d >= 0 ? inset(r, -d) : safeInset(r, -d)) as V2[];
