/** Small mesh-building kit shared by every fleet model. Pure data, no three.js. */

export type V3 = [number, number, number];
export type V2 = [number, number];

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Monotone cubic (Fritsch–Carlson) interpolation through [x, y] points sorted by x. */
export function curve(pts: readonly V2[]): (x: number) => number {
  const n = pts.length;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  if (n === 1) return () => ys[0];
  const d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i];
      const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
      m[i] = (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Material ids understood by the fleet shader. */
export const M = {
  skin: 0,      // body paint with projected markings
  paint: 1,     // plain instance paint
  solid: 2,     // fixed colour
  gloss: 3,     // fixed colour, glossy
  chrome: 4,
  metal: 5,     // brushed / alloy
  rubber: 6,
  rim: 7,       // procedural wheel face
  dark: 8,      // matte cavity
  head: 9,
  tail: 10,
  blink: 11,
  plate: 12,
  sign: 13,     // bus destination display
  beacon: 14,   // emergency light
  taxi: 15,     // taxi roof sign
  decal: 16,    // lettering over paint
  cloth: 17,
  mirror: 18,
  lens: 19,     // detailed lamp lens on a disc, uv -1..1
  visor: 20,
  helmet: 21,
  jacket: 22,   // rider jacket in paint B
  denim: 23,
  cluster: 29,  // bus headlamp cluster, uv 0..1 outward and upward
  cargo: 30,    // lorry bodywork in paint B
  guide: 28,    // light guide inside a headlamp
  liner: 24,    // wheel-well liner
  cdecal: 25,   // lettering on paint C cloth
  cloth2: 26,
  cloth3: 27,
  round: 31,    // small round lamp, uv -1..1; red channel picks the kind
  sticker: 32,  // uv 0..1; red channel picks the artwork
} as const;

/** 0 = sprung body. Wheels occupy 1..6. */
export const PART_FORK = 10;

export interface Surf { m: number; c?: number; ao?: number }

const hex = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

export class Mesh {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; meta: number[] = []; idx: number[] = [];
  part = 0; group = 0;
  /** Millimetres a skin vertex sits behind the surface whose markings it shows. */
  sink = 0;
  private surf: Surf = { m: 0 };
  private rgb = [255, 255, 255];

  get count() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }
  use(s: Surf | number, c = 0xffffff) {
    this.surf = typeof s === 'number' ? { m: s, c } : s;
    this.rgb = hex(this.surf.c ?? 0xffffff);
    return this;
  }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, w = 0, ao = 1) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z); this.nrm.push(nx / l, ny / l, nz / l); this.uv.push(u, w);
    const o = ao * (this.surf.ao ?? 1);
    this.col.push(this.rgb[0], this.rgb[1], this.rgb[2], Math.round(clamp(o) * 255));
    this.meta.push(this.surf.m, this.part, this.group, this.sink);
    return this.pos.length / 3 - 1;
  }
  t(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** Quad whose winding follows the stored normals. */
  q(a: number, b: number, c: number, d: number) {
    const P = this.pos, N = this.nrm;
    const ux = P[c * 3] - P[a * 3], uy = P[c * 3 + 1] - P[a * 3 + 1], uz = P[c * 3 + 2] - P[a * 3 + 2];
    const vx = P[d * 3] - P[b * 3], vy = P[d * 3 + 1] - P[b * 3 + 1], vz = P[d * 3 + 2] - P[b * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nx = N[a * 3] + N[c * 3], ny = N[a * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[c * 3 + 2];
    if (cx * nx + cy * ny + cz * nz >= 0) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c);
  }
  tri(a: number, b: number, c: number) {
    const P = this.pos, N = this.nrm;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const s = (uy * vz - uz * vy) * N[a * 3] + (uz * vx - ux * vz) * N[a * 3 + 1] + (ux * vy - uy * vx) * N[a * 3 + 2];
    if (s >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  /** Flat quad a-b-c-d with uvs over its extent. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: [number, number, number, number] = [0, 0, 1, 1]) {
    const [u0, v0, u1, v1] = uv;
    this.q(this.v(...a, ...n, u0, v0), this.v(...b, ...n, u1, v0), this.v(...c, ...n, u1, v1), this.v(...d, ...n, u0, v1));
  }

  /** Grid surface. `f(i, j)` returns position; normals come from neighbours unless `nf` is given. */
  grid(nu: number, nv: number, f: (u: number, v: number, i: number, j: number) => V3, o: {
    wrapV?: boolean; flip?: boolean; nf?: (u: number, v: number, p: V3, i: number, j: number) => V3;
    uvf?: (u: number, v: number, p: V3) => V2; aof?: (u: number, v: number, p: V3) => number; centre?: V3;
    skip?: (i: number, j: number) => boolean; symX?: boolean;
  } = {}) {
    const cols = o.wrapV ? nv : nv + 1;
    const P: V3[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j < cols; j++) P.push(f(i / nu, j / nv, i, j));
    const at = (i: number, j: number) => {
      const ii = clamp(i, 0, nu);
      const jj = o.wrapV ? (j + cols) % cols : clamp(j, 0, nv);
      return P[ii * cols + jj];
    };
    const base = this.count;
    for (let i = 0; i <= nu; i++) for (let j = 0; j < cols; j++) {
      const p = P[i * cols + j], u = i / nu, v = j / nv;
      let n: V3;
      if (o.nf) n = o.nf(u, v, p, i, j);
      else {
        let a0 = at(i - 1, j), a1 = at(i + 1, j), b0 = at(i, j - 1), b1 = at(i, j + 1);
        if (o.symX && (j === 0 || j === nv) && Math.abs(p[0]) < 1e-5) {
          const r = j === 0 ? b1 : b0;
          const mir: V3 = [-r[0], r[1], r[2]];
          if (j === 0) b0 = mir; else b1 = mir;
        }
        let du = sub(a1, a0), dv = sub(b1, b0);
        if (len(dv) < 1e-6) { const k = i === 0 ? 1 : i === nu ? nu - 1 : i; dv = sub(at(k, j + 1), at(k, j - 1)); }
        if (len(du) < 1e-6) du = sub(at(i + 2, j), at(i - 2, j));
        n = cross(du, dv);
        if (o.flip) n = [-n[0], -n[1], -n[2]];
        if (o.centre && dot(n, sub(p, o.centre)) < 0) n = [-n[0], -n[1], -n[2]];
      }
      const t = o.uvf ? o.uvf(u, v, p) : [u, v] as V2;
      this.v(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1], o.aof ? o.aof(u, v, p) : 1);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      if (o.skip?.(i, j)) continue;
      const j1 = (j + 1) % cols;
      this.q(base + i * cols + j, base + (i + 1) * cols + j, base + (i + 1) * cols + j1, base + i * cols + j1);
    }
    return base;
  }

  /** Axis-aligned box. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, skip = '') {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    if (!skip.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    if (!skip.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    if (!skip.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    if (!skip.includes('k')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    if (!skip.includes('f')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
  }

  /** Rounded box with bevel radius r, centred at c with full size s. seg = bevel segments. */
  rbox(c: V3, s: V3, r: number, seg = 2, xf?: (p: V3) => V3) {
    const h: V3 = [s[0] / 2, s[1] / 2, s[2] / 2];
    r = Math.min(r, h[0] * 0.98, h[1] * 0.98, h[2] * 0.98);
    const axis = (k: number) => {
      const out: number[] = [];
      for (let i = seg; i >= 0; i--) out.push(-(h[k] - r) - r * Math.tan((i / seg) * Math.PI / 4));
      for (let i = 0; i <= seg; i++) out.push(h[k] - r + r * Math.tan((i / seg) * Math.PI / 4));
      return out;
    };
    const A = [axis(0), axis(1), axis(2)];
    for (let f = 0; f < 6; f++) {
      const k = f >> 1, sg = f & 1 ? 1 : -1, a = (k + 1) % 3, b = (k + 2) % 3;
      const base = this.count, n = A[0].length;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const p: V3 = [0, 0, 0];
        p[k] = sg * h[k]; p[a] = A[a][i]; p[b] = A[b][j];
        const q: V3 = [clamp(p[0], -(h[0] - r), h[0] - r), clamp(p[1], -(h[1] - r), h[1] - r), clamp(p[2], -(h[2] - r), h[2] - r)];
        const d = norm(sub(p, q));
        let w: V3 = [c[0] + q[0] + d[0] * r, c[1] + q[1] + d[1] * r, c[2] + q[2] + d[2] * r];
        if (xf) w = xf(w);
        this.v(w[0], w[1], w[2], d[0], d[1], d[2]);
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
        const e = base + i * n + j;
        this.q(e, e + n, e + n + 1, e + 1);
      }
    }
  }

  /** Ellipsoid / superellipsoid. e < 1 squares it off. */
  blob(c: V3, r: V3, nu = 8, nv = 10, e = 1, xf?: (p: V3) => V3) {
    const sp = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
    const pts: V3[] = [];
    const base = this.count;
    for (let i = 0; i <= nu; i++) {
      const th = -Math.PI / 2 + (i / nu) * Math.PI;
      for (let j = 0; j < nv; j++) {
        const ph = (j / nv) * Math.PI * 2;
        const d: V3 = [Math.cos(th) * Math.cos(ph), Math.sin(th), Math.cos(th) * Math.sin(ph)];
        const s: V3 = [sp(Math.cos(th)) * sp(Math.cos(ph)), sp(d[1]), sp(Math.cos(th)) * sp(Math.sin(ph))];
        const k = 2 - e;
        const pw = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), k);
        let n = norm([pw(d[0]) / r[0], pw(d[1]) / r[1], pw(d[2]) / r[2]]);
        let p: V3 = [c[0] + s[0] * r[0], c[1] + s[1] * r[1], c[2] + s[2] * r[2]];
        if (xf) {
          const q = xf([p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, p[2] + n[2] * 0.01]);
          p = xf(p); n = sub(q, p);
        }
        pts.push(p);
        this.v(p[0], p[1], p[2], n[0], n[1], n[2], j / nv, i / nu);
      }
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = base + i * nv + j, b = base + (i + 1) * nv + j, cc = base + (i + 1) * nv + ((j + 1) % nv), d = base + i * nv + ((j + 1) % nv);
      if (i === 0) this.tri(a, b, cc); else if (i === nu - 1) this.tri(a, b, d); else this.q(a, b, cc, d);
    }
  }

  /** Tapered tube through points. `up` fixes the frame; radii may be [rx, ry]. */
  tube(path: V3[], rad: number | (number | V2)[], seg = 8, o: { caps?: boolean; up?: V3; flat?: number } = {}) {
    const n = path.length;
    const R = (i: number): V2 => {
      const r = Array.isArray(rad) ? rad[Math.min(i, rad.length - 1)] : rad;
      return Array.isArray(r) ? r : [r, r * (o.flat ?? 1)];
    };
    const base = this.count;
    let side: V3 | null = null;
    const frames: [V3, V3, V3][] = [];
    for (let i = 0; i < n; i++) {
      const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
      if (!side || o.up) {
        const up = o.up ?? (Math.abs(t[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]) as V3;
        side = norm(cross(up, t));
      } else side = norm(sub(side, scale(t, dot(side, t))));
      const b = cross(t, side);
      frames.push([t, side, b]);
      const [ra, rb] = R(i);
      // taper tilt
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const tilt = (R(i0)[0] - R(i1)[0]) / Math.max(1e-4, len(sub(path[i1], path[i0])));
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const p = path[i];
        const nn = norm([side[0] * ca * rb + b[0] * sa * ra + t[0] * tilt * ra, side[1] * ca * rb + b[1] * sa * ra + t[1] * tilt * ra, side[2] * ca * rb + b[2] * sa * ra + t[2] * tilt * ra]);
        this.v(p[0] + side[0] * ca * ra + b[0] * sa * rb, p[1] + side[1] * ca * ra + b[1] * sa * rb, p[2] + side[2] * ca * ra + b[2] * sa * rb, nn[0], nn[1], nn[2], j / seg, i / (n - 1));
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
      const k = (j + 1) % seg;
      this.q(base + i * seg + j, base + (i + 1) * seg + j, base + (i + 1) * seg + k, base + i * seg + k);
    }
    if (o.caps) for (const i of [0, n - 1]) {
      const t = scale(frames[i][0], i ? 1 : -1), c = this.count;
      this.v(...path[i], ...t);
      for (let j = 0; j < seg; j++) { const s = (base + i * seg + j) * 3; this.v(this.pos[s], this.pos[s + 1], this.pos[s + 2], ...t); }
      for (let j = 0; j < seg; j++) this.tri(c, c + 1 + j, c + 1 + ((j + 1) % seg));
    }
  }

  /** Copy vertices added since `from` mirrored across x = 0. */
  mirror(from: number, fromIdx: number, remap?: (part: number) => number) {
    const to = this.count, end = this.idx.length;
    for (let i = from; i < to; i++) {
      this.pos.push(-this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      this.nrm.push(-this.nrm[i * 3], this.nrm[i * 3 + 1], this.nrm[i * 3 + 2]);
      this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1]);
      this.col.push(this.col[i * 4], this.col[i * 4 + 1], this.col[i * 4 + 2], this.col[i * 4 + 3]);
      const p = this.meta[i * 4 + 1];
      this.meta.push(this.meta[i * 4], remap ? remap(p) : p, this.meta[i * 4 + 2], this.meta[i * 4 + 3]);
    }
    const off = to - from;
    for (let i = fromIdx; i < end; i += 3) this.idx.push(this.idx[i] + off, this.idx[i + 2] + off, this.idx[i + 1] + off);
  }
  both(fn: () => void, remap?: (part: number) => number) {
    const a = this.count, b = this.idx.length;
    fn();
    this.mirror(a, b, remap);
  }
}

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
