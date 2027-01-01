// Small modelling kit for hand-built stand-in geometry with explicit charts.
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** One chart's worth of triangles. `o` carries capture options: d, front, behind, eye, eyeDist, k, only, paint. */
export class Part {
  constructor(o = {}, xf = (p) => p) { this.o = o; this.S = []; this.uv = []; this.m = []; this.xf = xf; this.n = [0, 0, 0]; }
  tri(a, b, c, facing, ta, tb, tc) {
    let n = cross(sub(b, a), sub(c, a));
    if (len(n) < 1e-9) return this;
    if (facing && dot(n, facing) < 0) { [b, c] = [c, b]; [tb, tc] = [tc, tb]; n = mul(n, -1); }
    this.n = add(this.n, n);
    for (const p of [a, b, c]) this.S.push(...this.xf(p));
    if (ta) (this.o.paint ? this.uv : this.m).push(...ta, ...tb, ...tc);
    return this;
  }
  quad(a, b, c, d, facing, t) {
    this.tri(a, b, c, facing, t?.[0], t?.[1], t?.[2]);
    return this.tri(a, c, d, facing, t?.[0], t?.[2], t?.[3]);
  }
  /** rows[j][i] points. facing: vector or (centre) => vector. */
  grid(rows, facing, uvf) {
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
      const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i];
      const f = typeof facing === 'function' ? facing(mix(a, c, 0.5)) : facing;
      this.quad(a, b, c, d, f, uvf && [uvf(i, j), uvf(i + 1, j), uvf(i + 1, j + 1), uvf(i, j + 1)]);
    }
    return this;
  }
  /** Flat strip along pts, widened across `hint`. */
  strip(pts, w0, w1, hint, v0 = 0, v1 = 1, u = 0.5) {
    const rows = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      const h = typeof hint === 'function' ? hint(p) : hint;
      let s = cross(t, h); s = len(s) < 1e-4 ? norm(cross(t, [1, 0.1, 0])) : norm(s);
      const w = (w0 + ((w1 - w0) * i) / (pts.length - 1)) / 2;
      return [add(p, s, -w), add(p, s, w)];
    });
    const f = (j) => v0 + ((v1 - v0) * j) / (pts.length - 1);
    return this.grid(rows, typeof hint === 'function' ? hint : hint, this.o.paint ? (i, j) => [u, f(j)] : null);
  }
  /** Closed tube with `sides` faces. */
  tube(pts, r0, r1, sides = 3, v0 = 0, v1 = 1) {
    const rows = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      const x = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = cross(t, x);
      const r = r0 + ((r1 - r0) * i) / (pts.length - 1);
      return Array.from({ length: sides + 1 }, (_, k) => { const a = (k / sides) * Math.PI * 2; return add(add(p, x, Math.cos(a) * r), y, Math.sin(a) * r); });
    });
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < sides; i++) {
      const f = sub(rows[j][i], pts[j]), va = v0 + ((v1 - v0) * j) / (pts.length - 1), vb = v0 + ((v1 - v0) * (j + 1)) / (pts.length - 1);
      this.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i], f, this.o.paint ? [[0.5, va], [0.5, va], [0.5, vb], [0.5, vb]] : null);
    }
    return this;
  }
}

/** Collects parts in a landmark's local frame. */
export class Parts {
  constructor(origin = [0, 0, 0], rot = 0) {
    this.list = [];
    const c = Math.cos(rot), s = Math.sin(rot);
    this.dir = (p) => [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
    this.xf = (p) => { const q = this.dir(p); return [q[0] + origin[0], q[1] + origin[1], q[2] + origin[2]]; };
  }
  part(o = {}) { const p = new Part(o, this.xf); this.list.push(p); return p; }
  done() {
    return this.list.filter((p) => p.S.length).map((p) => ({ ...p.o, S: Float32Array.from(p.S), uv: p.uv.length ? Float32Array.from(p.uv) : null, m: p.m.length === (p.S.length / 9) * 6 ? Float32Array.from(p.m) : null,
      d: norm(this.dir(p.o.d ?? p.n)), eye: p.o.eye ? norm(this.dir(p.o.eye)) : undefined }));
  }
}

/** View-facing wire segments, expanded in the runtime shader. */
export class Wires {
  constructor(xf = (p) => p) { this.list = []; this.xf = xf; }
  /** day: linear albedo + alpha, night: exposed radiance + alpha. */
  add(a, b, w, day, night, day2 = day, night2 = night) { this.list.push({ a: this.xf(a), b: this.xf(b), w, c: [day, night, day2, night2] }); }
}
