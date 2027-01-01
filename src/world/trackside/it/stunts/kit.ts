// Modelling helpers for the stunt structures.
import { E, Frame, Geo, UP, add, cross, dot, len, lerp, mat, mul, norm, sub, type Mat, type V3 } from '../../geo';
import { S } from './shader';

export const LAND = -1000;

const mk = (c: number, pat: number, rough: number, metal = 0, glow = 0) => mat(c, { pat, rough, metal, glow, mode: E.none });

export const M = {
  wood: (c: number, rough = 0.75) => mk(c, S.plank, rough),
  beam: (c: number, rough = 0.75) => mk(c, S.plank, rough, 0, 1),
  tread: (c = 0x8d9194) => mk(c, S.tread, 0.55, 0.4),
  sheet: (c: number, rough = 0.75) => mk(c, S.sheet, rough),
  poly: (c: number, rough = 0.5, studs = false) => mk(c, S.poly, rough, 0, studs ? 1 : 0),
  steel: (c = 0x8f9498, metal = 0.5, rough = 0.5) => mk(c, S.steel, rough, metal),
  coat: (c: number, rough = 0.55) => mk(c, S.steel, rough, 0.1),
  mark: (c: number, glow = 0.1) => mk(c, S.mark, 0.65, 0, glow),
  rubber: (c = 0x2a2a2b) => mk(c, S.rubber, 0.85),
  concrete: (c = 0xa09c94, unit = 3) => mk(c, S.concrete, 0.88, 0, unit),
  cloth: (c: number) => mk(c, S.cloth, 0.9),
  lamp: (c: number, k = 1.2) => mk(c, S.lamp, 0.3, 0, k),
  deck: (wood: boolean, c: number, cue: number) => mk(c, wood ? S.deckWood : S.deckSheet, wood ? 0.7 : 0.8, 0, cue),
  wall: (wood: boolean, c: number) => mk(c, wood ? S.wallWood : S.wallSheet, wood ? 0.6 : 0.7),
  hazard: (c = 0xd8a020, pitch = 0.6) => mk(c, S.hazard, 0.6, 0, pitch),
  banner: (c: number, layout: number) => mk(c, S.banner, 0.75, 0, layout),
  grate: (c = 0x8a8e92) => mk(c, S.grate, 0.55, 0.4),
  arrows: (c = 0xe0a820, glow = 0.3) => mk(c, S.arrows, 0.5, 0, glow),
  hole: mat(0x121314, { rough: 1, ao: 0.3 }),
};

/** A buffer with the water level and seed its patterns read. */
export class Pen {
  constructor(readonly g: Geo, public water = LAND, public seed = 0, readonly fine = true) {}
  use(w = 0, h = 0, seed = this.seed) { this.g.ext = [w, h, this.water, seed]; return this; }

  /** Quad facing `n`; uv in metres from corner a, or given. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, m: Mat, uv?: number[], ao0 = 1, ao1 = ao0) {
    const g = this.g;
    let nn = cross(sub(c, a), sub(d, b));
    if (len(nn) < 1e-9) return;
    nn = norm(nn);
    const t = uv ?? [0, 0, len(sub(b, a)), 0, len(sub(b, a)), len(sub(d, a)), 0, len(sub(d, a))];
    const flip = dot(nn, n) < 0;
    if (flip) nn = mul(nn, -1);
    const i = g.vert(a, nn, t[0]!, t[1]!, m, ao0);
    g.vert(b, nn, t[2]!, t[3]!, m, ao0); g.vert(c, nn, t[4]!, t[5]!, m, ao1); g.vert(d, nn, t[6]!, t[7]!, m, ao1);
    if (flip) g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a: V3, b: V3, c: V3, n: V3, m: Mat, ao = 1) {
    let nn = norm(cross(sub(b, a), sub(c, a)));
    if (dot(nn, n) < 0) { [b, c] = [c, b]; nn = mul(nn, -1); }
    const i = this.g.vert(a, nn, 0, 0, m, ao);
    this.g.vert(b, nn, len(sub(b, a)), 0, m, ao); this.g.vert(c, nn, 0, len(sub(c, a)), m, ao);
    this.g.tri(i, i + 1, i + 2);
  }

  /** Smooth grid over [0,1]^2 facing `out`. */
  grid(nu: number, nv: number, fn: (u: number, v: number) => V3, m: Mat, out: V3, uv: (u: number, v: number) => [number, number], ao?: (u: number, v: number) => number) {
    const g = this.g, e = 0.02;
    const nAt = (u: number, v: number) => norm(cross(sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v)), sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)))));
    const s = dot(nAt(0.5, 0.5), out) < 0 ? -1 : 1, base = g.count, w = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, t = uv(u, v);
      g.vert(fn(u, v), mul(nAt(u, v), s), t[0], t[1], m, ao ? ao(u, v) : 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * w + i;
      if (s > 0) g.idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); else g.idx.push(k, k + w + 1, k + 1, k, k + w, k + w + 1);
    }
  }

  /** Box in frame f with chamfered top edges. Grain runs along its longer side. */
  box(f: Frame, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: Mat, ch = 0, bottom = false, ao = 0.8) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, c = this.fine ? Math.min(ch, hx * 0.6, hy * 0.8, hz * 0.6) : 0;
    const P = (i: number, j: number, k: number) => f.p(x + i, y + j, z + k);
    const top = hy - c, o = (x * 3.7 + z * 1.3 + y) % 4;
    const side = (a: [number, number], b: [number, number], n: V3, w: number) => {
      const tall = sy > w * 1.5 && m.pat === S.plank;
      const uv = tall ? [o, 0, o, w, o + sy, w, o + sy, 0] : [o, 0, o + w, 0, o + w, sy, o, sy];
      this.quad(P(a[0], -hy, a[1]), P(b[0], -hy, b[1]), P(b[0], top, b[1]), P(a[0], top, a[1]), n, m, uv, ao, 1);
      if (c > 0) this.quad(P(a[0], top, a[1]), P(b[0], top, b[1]), P(b[0] - Math.sign(b[0]) * c, hy, b[1] - Math.sign(b[1]) * c), P(a[0] - Math.sign(a[0]) * c, hy, a[1] - Math.sign(a[1]) * c), add(n, f.y), m);
    };
    side([-hx, hz], [hx, hz], f.z, sx); side([hx, -hz], [-hx, -hz], mul(f.z, -1), sx);
    side([hx, hz], [hx, -hz], f.x, sz); side([-hx, -hz], [-hx, hz], mul(f.x, -1), sz);
    const tx = hx - c, tz = hz - c;
    this.quad(P(-tx, hy, tz), P(tx, hy, tz), P(tx, hy, -tz), P(-tx, hy, -tz), f.y, m, sz > sx ? [o, 0, o, sx, o + sz, sx, o + sz, 0] : [o, 0, o + sx, 0, o + sx, sz, o, sz]);
    if (bottom) this.quad(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), mul(f.y, -1), m, undefined, 0.5);
  }

  /** Rectangular member between two points. `side` gives the direction of its width. */
  bar(a: V3, b: V3, w: number, h: number, m: Mat, side?: V3, caps = false) {
    const ax = sub(b, a), L = len(ax);
    if (L < 1e-4) return;
    const t = mul(ax, 1 / L);
    let s = side ?? (Math.abs(t[1]) > 0.95 ? [1, 0, 0] as V3 : cross(t, UP));
    s = norm(add(s, t, -dot(s, t)));
    const u = cross(s, t);
    const C = (p: V3, i: number, j: number) => add(add(p, s, (i * w) / 2), u, (j * h) / 2);
    const R: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = R[k]!, [i1, j1] = R[(k + 1) % 4]!, e = k % 2 ? h : w;
      this.quad(C(a, i0, j0), C(b, i0, j0), C(b, i1, j1), C(a, i1, j1), add(mul(s, i0 + i1), u, j0 + j1), m, [0, k * 0.3, L, k * 0.3, L, k * 0.3 + e, 0, k * 0.3 + e], k === 0 ? 0.6 : 0.9, k === 0 ? 0.6 : 1);
    }
    if (caps) { this.quad(C(a, -1, -1), C(a, 1, -1), C(a, 1, 1), C(a, -1, 1), mul(t, -1), m); this.quad(C(b, -1, -1), C(b, 1, -1), C(b, 1, 1), C(b, -1, 1), t, m); }
  }
  rod(a: V3, b: V3, r: number, m: Mat, seg = 6, caps = false, r1 = r) { this.g.tube(a, b, r, r1, m, this.fine ? seg : Math.max(3, seg >> 1), caps); }

  /** Turned solid around frame y with crisp bands: [r0, y0, r1, y1, m]. */
  turn(f: Frame, list: [number, number, number, number, Mat][], seg = 12) {
    const n = this.fine ? seg : Math.max(5, seg >> 1), g = this.g;
    for (const [r0, y0, r1, y1, m] of list) {
      const base = g.count, dr = r1 - r0, dy = y1 - y0, L = Math.hypot(dr, dy);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a), nn = f.d(c * dy, -dr, s * dy), u = (i / n) * 6.28 * Math.max(r0, r1);
        g.vert(f.p(c * r0, y0, s * r0), nn, u, y0, m, y0 < 0.1 ? 0.75 : 1);
        g.vert(f.p(c * r1, y1, s * r1), nn, u, y0 + L, m);
      }
      for (let i = 0; i < n; i++) { const k = base + i * 2; g.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    }
  }

  /** Profile [across, up] swept along a path, listed from the -side bottom over the top to the +side bottom. */
  sweep(path: V3[], prof: [number, number][], m: Mat | Mat[], o: { caps?: boolean; ao?: number[]; side?: (i: number) => V3; v0?: number; smooth?: boolean } = {}) {
    if (path.length < 2) return;
    const g = this.g, n = prof.length - 1;
    const sides = path.map((_, i) => o.side ? o.side(i) : norm(cross(sub(path[Math.min(i + 1, path.length - 1)]!, path[Math.max(i - 1, 0)]!), UP)));
    const at = (i: number, k: number) => add(add(path[i]!, sides[i]!, prof[k]![0]), UP, prof[k]![1]);
    const en = Array.from({ length: n }, (_, k) => { const dx = prof[k + 1]![0] - prof[k]![0], dy = prof[k + 1]![1] - prof[k]![1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l] as [number, number]; });
    const vn = (k: number, e: number) => { const a = en[k]!, b = en[e]; return o.smooth && b && a[0] * b[0] + a[1] * b[1] > 0.5 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a; };
    const acc: number[] = [o.v0 ?? 0];
    for (let i = 1; i < path.length; i++) acc.push(acc[i - 1]! + len(sub(path[i]!, path[i - 1]!)));
    const W = (i: number, q: number[]) => norm(add(mul(sides[i]!, q[0]!), UP, q[1]!));
    let across = 0;
    for (let k = 0; k < n; k++) {
      const mm = Array.isArray(m) ? m[Math.min(k, m.length - 1)]! : m, el = Math.hypot(prof[k + 1]![0] - prof[k]![0], prof[k + 1]![1] - prof[k]![1]);
      const base = g.count, A = vn(k, k - 1), B = vn(k, k + 1);
      for (let i = 0; i < path.length; i++) {
        g.vert(at(i, k), W(i, A), acc[i]!, across, mm, o.ao?.[k] ?? 1);
        g.vert(at(i, k + 1), W(i, B), acc[i]!, across + el, mm, o.ao?.[k + 1] ?? 1);
      }
      const flip = dot(cross(sub(at(0, k + 1), at(0, k)), sub(at(1, k + 1), at(0, k))), W(0, en[k]!)) < 0;
      for (let i = 0; i < path.length - 1; i++) { const q = base + i * 2; if (flip) g.idx.push(q, q + 3, q + 1, q, q + 2, q + 3); else g.idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
      across += el;
    }
    if (o.caps) for (const i of [0, path.length - 1]) {
      const nn = norm(sub(path[i]!, path[i ? i - 1 : 1]!)), mm = Array.isArray(m) ? m[0]! : m;
      const cx = (prof[0]![0] + prof[n]![0]) / 2, c = add(add(path[i]!, sides[i]!, cx), UP, Math.min(prof[0]![1], prof[n]![1]));
      for (let k = 0; k < n; k++) this.tri(c, at(i, k), at(i, k + 1), nn, mm, 0.8);
    }
  }

  /** Upright panel in frame f facing +z, centred on (x, y), with its own uv for banners and boards. */
  panel(f: Frame, x: number, y: number, z: number, w: number, h: number, m: Mat, flip = false, both = false) {
    const was = this.g.ext;
    this.g.ext = [w, h, was[2], was[3]];
    const u0 = flip ? w : 0, u1 = flip ? 0 : w, uv = [u0, 0, u1, 0, u1, h, u0, h];
    const A = f.p(x - w / 2, y - h / 2, z), B = f.p(x + w / 2, y - h / 2, z), C = f.p(x + w / 2, y + h / 2, z), D = f.p(x - w / 2, y + h / 2, z);
    this.quad(A, B, C, D, f.z, m, uv);
    if (both) this.quad(A, B, C, D, mul(f.z, -1), m, uv, 0.8);
    this.g.ext = was;
  }

  /** Cloth flag streaming from `o` along `dir`, waving gently. */
  flag(o: V3, dir: V3, w: number, h: number, m: Mat, taper = 0, phase = 0) {
    const sd = norm(cross(dir, UP)), n = this.fine ? 6 : 2;
    const at = (u: number, v: number): V3 => {
      const hh = h * (1 - taper * u);
      return add(add(add(o, dir, u * w), UP, -h / 2 + (v - 0.5) * hh - 0.12 * h * u * u), sd, Math.sin(u * 6 + phase + v) * 0.1 * w * u);
    };
    for (const k of [1, -1]) this.grid(n, 1, at, m, mul(sd, k), (u, v) => [u * w, v * h], (u) => 0.85 + 0.15 * Math.sin(u * 6 + phase));
  }

  /** Ring in the frame's xy plane: a tyre fender or life ring. */
  ring(f: Frame, R: number, r: number, m: Mat, alt?: Mat) {
    const n = this.fine ? 10 : 6, at = (i: number): V3 => { const a = (i / n) * Math.PI * 2; return f.p(Math.cos(a) * R, Math.sin(a) * R, 0); };
    if (!alt || !this.fine) { this.g.sweepTube(Array.from({ length: n + 1 }, (_, i) => at(i)), r, m, this.fine ? 5 : 3); return; }
    for (let i = 0; i < n; i++) this.g.tube(at(i), at(i + 1), r, r, i % 3 ? m : alt, 5);
  }

  /** Bolt head standing out along n. */
  bolt(p: V3, n: V3, r = 0.025, m = M.steel(0x9a9c9e)) { if (this.fine) this.g.tube(p, add(p, n, r * 0.8), r, r * 0.8, m, 5, true); }
}

/** Round section for `sweep`, from below the waterline over the top. */
export const arc = (r: number, cy = 0, n = 6, from = -0.3): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = lerp(Math.PI - from, from, i / n); return [Math.cos(a) * r, cy + Math.sin(a) * r]; });

/** Soft contact shade on the ground between two edges. `a` is the dark edge. */
export function shadeStrip(g: Geo, a: V3[], b: V3[], k = 1) {
  if (a.length < 2) return;
  const base = g.count, m = [5, 1, 1, k], z = [0, 0, 0, 0], c: V3 = [0, 0, 0];
  const up = cross(sub(b[0]!, a[0]!), sub(b[1]!, a[0]!))[1] > 0;
  a.forEach((p, i) => {
    g.raw(add(p, UP, 0.05), UP, 0, i, c, m, z); g.raw(add(b[i]!, UP, 0.05), UP, 1, i, c, m, z);
    if (i) { const q = base + (i - 1) * 2; if (up) g.idx.push(q, q + 1, q + 3, q, q + 3, q + 2); else g.idx.push(q, q + 3, q + 1, q, q + 2, q + 3); }
  });
}
