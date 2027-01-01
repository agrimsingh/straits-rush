// Small mesh builder for the two towers. Coordinates are metres from a shared origin.
export type V2 = [number, number];
export type V3 = [number, number, number];

export interface Surf { kind: number; col: V3; ao?: number; a?: number; b?: number; c?: number; lit?: V3; d?: number }

export function lin(hex: string): V3 {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as V3;
}
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Mesh {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; kind: number[] = []; col: number[] = []; lit: number[] = []; idx: number[] = [];
  get tris() { return this.idx.length / 3; }

  vert(p: V3, n: V3, uv: V2, s: Surf, ao = 1) {
    const i = this.pos.length / 3, l = s.lit ?? [0, 0, 0];
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(uv[0], uv[1]);
    this.kind.push(s.kind, s.a ?? 0, s.b ?? 0, s.c ?? 0);
    this.col.push(s.col[0], s.col[1], s.col[2], (s.ao ?? 1) * ao);
    this.lit.push(l[0], l[1], l[2], s.d ?? 0);
    return i;
  }

  /** Quad a-b-c-d, counter-clockwise seen from outside. */
  quad(p: [V3, V3, V3, V3], uv: [V2, V2, V2, V2], s: Surf, n?: V3 | V3[], ao?: number[]) {
    const fn = n && typeof n[0] === 'number' ? (n as V3) : norm(cross(sub(p[2], p[0]), sub(p[3], p[1])));
    const i = p.map((q, k) => this.vert(q, n && typeof n[0] !== 'number' ? (n as V3[])[k] : fn, uv[k], s, ao?.[k] ?? 1));
    this.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }

  /** Quad wound to face `out`. */
  face(p: [V3, V3, V3, V3], out: V3, s: Surf, uv?: [V2, V2, V2, V2]) {
    const n = norm(cross(sub(p[2], p[0]), sub(p[3], p[1])));
    const t: [V2, V2, V2, V2] = uv ?? (p.map((q) => (Math.abs(n[1]) > 0.7 ? [q[0], q[2]] : [q[0] * n[2] - q[2] * n[0], q[1]])) as [V2, V2, V2, V2]);
    if (dot(n, out) < 0) this.quad([p[0], p[3], p[2], p[1]], [t[0], t[3], t[2], t[1]], s, [-n[0], -n[1], -n[2]]);
    else this.quad(p, t, s, n);
  }

  tri(a: V3, b: V3, c: V3, out: V3, s: Surf) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (dot(n, out) < 0) { [b, c] = [c, b]; n = [-n[0], -n[1], -n[2]]; }
    const i = [a, b, c].map((q) => this.vert(q, n, Math.abs(n[1]) > 0.7 ? [q[0], q[2]] : [q[0] * n[2] - q[2] * n[0], q[1]], s));
    this.idx.push(i[0], i[1], i[2]);
  }

  /** Fan cap over a convex-ish ring. */
  cap(ring: V2[], y: number, up: boolean, s: Surf) {
    let cx = 0, cz = 0; for (const r of ring) { cx += r[0]; cz += r[1]; }
    const c: V3 = [cx / ring.length, y, cz / ring.length], o: V3 = [0, up ? 1 : -1, 0];
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; this.tri(c, [a[0], y, a[1]], [b[0], y, b[1]], o, s); }
  }

  cyl(x: number, z: number, r: number, y0: number, y1: number, n: number, s: Surf) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      const na: V3 = [Math.cos(a), 0, -Math.sin(a)], nb: V3 = [Math.cos(b), 0, -Math.sin(b)];
      const P = (m: V3, y: number): V3 => [x + m[0] * r, y, z + m[2] * r];
      this.quad([P(na, y0), P(nb, y0), P(nb, y1), P(na, y1)], [[a * r, y0], [b * r, y0], [b * r, y1], [a * r, y1]], s, [na, nb, nb, na], [1, 1, 0.7, 0.7]);
    }
  }
}

/** Wall frame: s runs right seen from outside, d outward, h up. */
export class Wall {
  readonly t: V3; readonly n: V3; readonly len: number;
  constructor(readonly m: Mesh, readonly o: V3, t: V3, len: number) { this.t = norm(t); this.n = [-this.t[2], 0, this.t[0]]; this.len = len; }
  static between(m: Mesh, a: V2, b: V2, y = 0) { return new Wall(m, [a[0], y, a[1]], [b[0] - a[0], 0, b[1] - a[1]], Math.hypot(b[0] - a[0], b[1] - a[1])); }
  at(s: number, h: number, d = 0): V3 { return [this.o[0] + this.t[0] * s + this.n[0] * d, this.o[1] + h, this.o[2] + this.t[2] * s + this.n[2] * d]; }
  dir(s: number, h: number, d: number): V3 { return [this.t[0] * s + this.n[0] * d, h, this.t[2] * s + this.n[2] * d]; }
  /** Front rectangle. `map` turns (s, h) into uv. */
  rect(s0: number, h0: number, s1: number, h1: number, d: number, f: Surf, map: (s: number, h: number) => V2 = (s, h) => [s, h], ao?: number[]) {
    this.m.quad([this.at(s0, h0, d), this.at(s1, h0, d), this.at(s1, h1, d), this.at(s0, h1, d)], [map(s0, h0), map(s1, h0), map(s1, h1), map(s0, h1)], f, this.n, ao);
  }
  /** Box with optional faces: f front, l left, r right, t top, b bottom. */
  box(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, f: Surf, faces = 'flrtb') {
    const A = (s: number, h: number, d: number) => this.at(s, h, d);
    if (faces.includes('f')) this.rect(s0, h0, s1, h1, d1, f);
    if (faces.includes('l')) this.m.face([A(s0, h0, d0), A(s0, h0, d1), A(s0, h1, d1), A(s0, h1, d0)], this.dir(-1, 0, 0), f, [[d0, h0], [d1, h0], [d1, h1], [d0, h1]]);
    if (faces.includes('r')) this.m.face([A(s1, h0, d1), A(s1, h0, d0), A(s1, h1, d0), A(s1, h1, d1)], this.dir(1, 0, 0), f, [[d1, h0], [d0, h0], [d0, h1], [d1, h1]]);
    if (faces.includes('t')) this.m.face([A(s0, h1, d1), A(s1, h1, d1), A(s1, h1, d0), A(s0, h1, d0)], [0, 1, 0], f);
    if (faces.includes('b')) this.m.face([A(s0, h0, d0), A(s1, h0, d0), A(s1, h0, d1), A(s0, h0, d1)], [0, -1, 0], { ...f, ao: (f.ao ?? 1) * 0.7 });
  }
}
