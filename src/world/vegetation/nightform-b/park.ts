/**
 * Trees of War Memorial Park, grown where they stand and dressed in the boughs of the floodlit bough atlas.
 * Each tree's floodlight is traced through its own crown from the lamps that reach it. Local frame: metres,
 * +Y up, +X toward the track. Pure.
 */
import { Mesh, Rng, ST, UP, add, clamp, cross, dot, len, mix, mul, norm, sub, type V } from './mesh';

export type ParkForm = 'pruned' | 'flame';
export interface ParkOpts {
  form: ParkForm; h: number; w: number; clear: number; seed: number;
  /** Metres the crown may reach toward the track (+X) and away from it (-X). */
  front?: number; back?: number;
  /** Foliage density multiplier. */
  fill?: number;
  /** Heading of the widest limbs. */
  face?: number;
  /** Unit direction toward the lamps, in the tree's frame. */
  light: V;
}
export interface ParkTree {
  /** Wood and boughs together, finest level first. */
  lods: ParkMesh[];
  height: number; radius: number;
  /** Height of the lowest foliage. */
  low: number;
}
/** A mesh with what the bough shading reads beside position and uv. */
export interface ParkMesh {
  m: Mesh;
  /** Per vertex: flood, sky, tone, 1 for wood; light along u and v, hue. */
  l: Float32Array; r: Float32Array;
}

/** Rows of the bough atlas, four boughs each, growing from level to upright. */
const ROWS = { fine: 0, droop: 1, broad: 2, open: 3 } as const;
const ANGS = [-15, 15, 45, 80].map((a) => (a * Math.PI) / 180);

interface Limb { pts: V[]; r0: number; r1: number; rank: number; flare?: number }
interface Bough { p: V; n: V; d: V; size: number; tone: number; hue: number; flick: number; yaw: number; tilt: number; jit: number }

function curve(a: V, b: V, c1: V, c2: V, n: number): V[] {
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), s = 1 - t, k0 = s * s * s, k1 = 3 * s * s * t, k2 = 3 * s * t * t, k3 = t * t * t;
    out.push([0, 1, 2].map((j) => k0 * a[j] + k1 * c1[j] + k2 * c2[j] + k3 * b[j]) as V);
  }
  return out;
}
const along = (pts: V[], t: number): V => { const f = clamp(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)); return mix(pts[i], pts[i + 1], f - i); };
const dirAt = (pts: V[], t: number) => norm(sub(along(pts, t + 0.1), along(pts, t - 0.1)));
const polar = (az: number, r: number, y: number): V => [Math.cos(az) * r, y, Math.sin(az) * r];

/** A limb that leaves along `lead` and bends toward `b`, with a kink or two on the way. */
function limb(R: Rng, a: V, b: V, lead: V, n: number, wob = 0.04): V[] {
  const d = sub(b, a), L = len(d);
  const c1 = add(a, norm(add(mul(norm(lead), 0.6), norm(d), 0.6)), L * 0.35);
  const c2 = add(add(a, d, 0.72), R.g3(wob), L);
  const k = [R.g3(wob * 0.5), R.g3(wob * 0.5)];
  return curve(a, b, c1, c2, n).map((p, i) => {
    const t = i / (n - 1);
    return add(add(p, k[0], L * Math.max(0, 1 - Math.abs(t - 0.35) / 0.3)), k[1], L * Math.max(0, 1 - Math.abs(t - 0.7) / 0.28));
  });
}

function tube(m: Mesh, l: Limb, sides: number, keep: number, tone: number, seed: number) {
  const K = Math.min(l.pts.length, keep), rep = Math.max(1, Math.round((2 * Math.PI * l.r0) / 1.3));
  let a: V = norm(cross(norm(sub(l.pts[1], l.pts[0])), [0.3, 0.1, 0.9])), v = seed, prev: V | null = null;
  const base = m.n;
  for (let k = 0; k < K; k++) {
    const t = k / (K - 1), p = along(l.pts, t), T = norm(sub(along(l.pts, t + 0.08), along(l.pts, t - 0.08)));
    a = norm(add(a, T, -dot(a, T)));
    const b = cross(T, a);
    if (prev) v += len(sub(p, prev)) / 1.3;
    prev = p;
    let r = l.r0 + (l.r1 - l.r0) * t;
    if (l.rank === 1) r *= 1 + 0.25 * Math.exp(-t * 8);
    const mot = tone * (1 + 0.18 * Math.sin(p[1] * 1.9 + seed * 9 + p[0] * 2.1) * Math.sin(p[1] * 0.8 + p[2] * 2.7)) * (0.62 + 0.38 * clamp(p[1] / 1.6));
    for (let j = 0; j <= sides; j++) {
      const an = (j / sides) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), d: V = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
      let rr = r;
      if (l.flare) rr *= 1 + Math.exp(-Math.max(p[1], 0) / 0.7) * l.flare * (0.35 + 0.65 * Math.sin(an * 2.5 + seed * 6) ** 2) + 0.08 * Math.sin(an * 3 + p[1] * 1.7 + seed * 6) * Math.sin(p[1] * 2.3 + seed * 4);
      m.v(add(p, d, rr), d, (j / sides) * rep, v, mot);
    }
  }
  const w = sides + 1;
  for (let k = 0; k < K - 1; k++) for (let j = 0; j < sides; j++) { const q = base + k * w + j; m.quad(q, q + 1, q + w + 1, q + w); }
}

/** Leaf area through one crown, on a coarse grid. */
class Leaves {
  lo: V; n: V; d: Float32Array; cell: number;
  constructor(bs: Bough[]) {
    const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
    for (const b of bs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.p[k] - b.size * 0.6); hi[k] = Math.max(hi[k], b.p[k] + b.size * 0.6); }
    const c = (this.cell = Math.max(0.5, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 30));
    this.lo = lo; this.n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / c) + 1) as V;
    const [nx, ny] = this.n;
    this.d = new Float32Array(nx * ny * this.n[2]);
    for (const b of bs) {
      const r = b.size * 0.45, area = (b.size * b.size * 0.38) / ((4 / 3) * Math.PI * r ** 3);
      const i0 = [0, 1, 2].map((k) => Math.max(0, Math.floor((b.p[k] - r - lo[k]) / c))), i1 = [0, 1, 2].map((k) => Math.min(this.n[k] - 1, Math.floor((b.p[k] + r - lo[k]) / c)));
      for (let z = i0[2]; z <= i1[2]; z++) for (let y = i0[1]; y <= i1[1]; y++) for (let x = i0[0]; x <= i1[0]; x++) {
        const q = Math.hypot(lo[0] + (x + 0.5) * c - b.p[0], lo[1] + (y + 0.5) * c - b.p[1], lo[2] + (z + 0.5) * c - b.p[2]) / (r + c * 0.4);
        if (q < 1) this.d[(z * ny + y) * nx + x] += area * (1.6 - 1.2 * q);
      }
    }
  }
  /** Leaf area crossed on the way from p along unit d. */
  depth(x: number, y: number, z: number, d: V, max: number) {
    const c = this.cell, nx = this.n[0], ny = this.n[1], nz = this.n[2], lx = this.lo[0], ly = this.lo[1], lz = this.lo[2];
    let tau = 0;
    for (let t = c * 0.5; t < max; t += c) {
      const i = Math.floor((x + d[0] * t - lx) / c), j = Math.floor((y + d[1] * t - ly) / c), k = Math.floor((z + d[2] * t - lz) / c);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) {
        if ((i < 0 && d[0] <= 0) || (i >= nx && d[0] >= 0) || (j < 0 && d[1] <= 0) || (j >= ny && d[1] >= 0) || (k < 0 && d[2] <= 0) || (k >= nz && d[2] >= 0)) break;
        continue;
      }
      tau += this.d[(k * ny + j) * nx + i] * c;
    }
    return tau;
  }
}

const SKY: V[] = Array.from({ length: 10 }, (_, i) => { const y = 1 - (1.4 * (i + 0.5)) / 10, r = Math.sqrt(1 - y * y), t = i * 2.4; return [r * Math.cos(t), y, r * Math.sin(t)] as V; });
const pct = (a: ArrayLike<number>, q: number) => { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0; };

const LEVELS = [
  { sides: [12, 8, 6, 3], keep: [12, 9, 6, 3], share: 1, scale: 1, fan: true },
  { sides: [6, 5, 4, 0], keep: [6, 5, 4, 0], share: 0.6, scale: 1.2, fan: false },
  { sides: [4, 3, 3, 0], keep: [3, 3, 2, 0], share: 0.3, scale: 1.65, fan: false },
];

/** Pruned crowns keep more, smaller boughs and their branches at a distance, so they stay open. */
const OPEN_LEVELS = [
  LEVELS[0],
  { sides: [6, 5, 4, 3], keep: [6, 5, 4, 2], share: 0.75, scale: 1.1, fan: false },
  { sides: [4, 3, 3, 0], keep: [3, 3, 3, 0], share: 0.5, scale: 1.3, fan: false },
];

export function growPark(o: ParkOpts): ParkTree {
  const R = new Rng(o.seed), H = o.h, W = o.w, clear = o.clear, ch = H - clear, half = W / 2;
  const pruned = o.form === 'pruned', fill = o.fill ?? 1;
  const wood: Limb[] = [], bs: Bough[] = [];
  const front = o.front ?? 99, back = o.back ?? 99;
  const soft = (v: number, lim: number) => (v > lim - 2 ? lim - 2 + 2 * (1 - Math.exp(-(v - lim + 2) / 2)) : v);
  const keep = (p: V, pad: number): V => [-soft(-soft(p[0], front - pad), back - pad), Math.min(p[1], H - pad * 0.5), p[2]];

  const la = R.r(0, 6.283), lean = polar(la, R.r(0.15, 0.6), 0), bow = polar(la + 1.6, R.r(-0.2, 0.2), 0);
  const fy = pruned ? clear * R.r(0.55, 0.7) : clear * R.r(0.6, 0.8);
  const axis = (y: number): V => { const t = Math.max(0, y) / fy; return add(add([0, y, 0], lean, t ** 1.3), bow, Math.sin(Math.PI * Math.min(t, 1.3) * 0.7)); };
  const r0 = (pruned ? 0.37 * (H / 17) ** 0.8 : 0.3 * (H / 13) ** 0.8) * R.r(0.92, 1.1);
  const top = fy + 0.7, tp: V[] = [];
  for (let i = 0; i <= 10; i++) tp.push(axis(i === 0 ? -0.6 : ((i - 1) / 9) * top));
  wood.push({ pts: tp, r0: r0 * 1.05, r1: r0 * 0.8, rank: 0, flare: 0.45 });
  const C: V = [lean[0], clear + ch * 0.5, lean[2]];
  const size = pruned ? clamp(W * 0.14, 1.6, 2) : clamp(Math.max(W, ch) * 0.21, 2, 3);
  const row = pruned ? ROWS.broad : R.p(0.6) ? ROWS.fine : ROWS.open;

  /** A fan of boughs leaving `s0` along `d`. `mass` is the centre of the mass of foliage it belongs to. */
  const fan = (s0: V, d: V, L: number, per: number, mass: V, tone: number, hue: number, flick: number) => {
    const side = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), upv = cross(side, d);
    const ft = tone * (1 + 0.08 * R.g()), fh = hue + 0.3 * R.g(), ff = flick + 0.7 * R.g();
    for (let j = 0; j < per; j++) {
      const t = 0.3 + (0.7 * (j + R.r(0.2, 1))) / per, sp = size * 0.3 * Math.sin(Math.PI * Math.min(t, 0.9));
      const p = keep(add(add(add(s0, d, L * t), side, R.g() * sp), upv, R.g() * sp * 0.8), size * 0.3);
      p[1] = Math.max(p[1], clear + size * 0.25 + R.r(0, 0.6));
      const out = norm([(p[0] - C[0]) / W, (p[1] - C[1]) / (ch * 1.15), (p[2] - C[2]) / W]);
      const loc = norm(sub(p, mass));
      const n = norm(add(add(add(mul(out, 0.55), loc, 0.5), UP, 0.2), R.g3(0.08)));
      bs.push({ p, n, d, size: size * R.r(0.72, 1.22), tone: ft * (1 + 0.05 * R.g()), hue: fh + 0.15 * R.g(), flick: ff + 0.4 * R.g(),
        yaw: Math.atan2(out[2], out[0]) + R.r(-1.35, 1.35), tilt: R.r(-0.1, 0.6), jit: R.p(0.5) ? R.i(3) - 1 : 0 });
    }
  };

  if (pruned) {
    // Senegal mahogany after heavy pruning: a stout trunk splits low into a vase of thick limbs. The limbs fork
    // into a candelabra of branches, and each branch carries a few separate tufts of regrowth with bare wood between.
    const nl = 4, rise = H - fy;
    // Limbs fan out across the view from up the road, so the forks read from there.
    const face = o.face ?? 0, flip = R.p(0.5) ? 0 : Math.PI;
    const across = polar(face + flip, 1, 0), deep = polar(face + flip + Math.PI / 2, 1, 0);
    const spot = (x: number, z: number, y: number, pad = 1): V => keep(add(add([C[0], y, C[2]], across, x * half), deep, z * half), pad);

    /** One tuft of regrowth about `c`, drawn from its own stream so that fill leaves the skeleton alone. */
    const T = new Rng(o.seed * 31 + 7);
    const tuft = (c: V, d: V, r: number, tone: number, hue: number, flick: number) => {
      const rad = r * fill ** 0.5, n = Math.max(4, Math.round(12 * (rad / 1.2) ** 2 * T.r(0.8, 1.2)));
      const side = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), upv = cross(side, d);
      const core = add(c, d, -rad * 0.4), tf = flick + 0.8 * T.g(), tt = tone * (1 + 0.08 * T.g()), th = hue + 0.3 * T.g();
      for (let j = 0; j < n; j++) {
        const g = norm(add(T.g3(1), d, 0.35)), q = rad * T.r(0.3, 1.15);
        const a = dot(g, d), b = dot(g, side), e = dot(g, upv);
        const p = keep(add(add(add(c, d, a * q * 1.45 - rad * 0.2), side, b * q * 0.95), upv, e * q * 0.85), size * 0.3);
        p[1] = Math.max(p[1], clear + size * 0.25 + T.r(0, 0.5));
        const out = norm([(p[0] - C[0]) / W, (p[1] - C[1]) / (ch * 1.15), (p[2] - C[2]) / W]);
        const loc = norm(sub(p, core));
        const nn = norm(add(add(add(mul(out, 0.45), loc, 0.7), UP, 0.2), T.g3(0.08)));
        bs.push({ p, n: nn, d: norm(add(d, loc, 0.6)), size: size * T.r(0.65, 1.3), tone: tt * (1 + 0.05 * T.g()), hue: th + 0.15 * T.g(), flick: tf + 0.4 * T.g(),
          yaw: Math.atan2(out[2], out[0]) + T.r(-1.35, 1.35), tilt: T.r(-0.1, 0.6), jit: T.p(0.5) ? T.i(3) - 1 : 0 });
      }
    };

    // Where each limb ends: across the view, in depth, and how high.
    const ends = [[-0.5, 0.1, 0.32], [0.48, -0.15, 0.35], [-0.1, 0.45, 0.44], [0.16, -0.4, 0.46]];
    const topY = H - 1.2;
    for (let i = 0; i < nl; i++) {
      const [ex, ez, ey] = ends[i];
      const y = fy - R.r(0.2, 1.1) * (1 - i / (nl - 1)), a = axis(y);
      const end = spot(ex * R.r(0.85, 1.15), ez + R.r(-0.12, 0.12), fy + rise * (ey + R.r(-0.04, 0.04)), 1.2);
      const r = r0 * R.r(0.62, 0.72);
      const outw = norm([end[0] - a[0], 0, end[2] - a[2]]);
      const pts = limb(R, a, end, add(mul(outw, i < 2 ? 1.3 : 0.6), UP), 9, 0.035);
      wood.push({ pts, r0: r, r1: r * 0.72, rank: 1 });
      const lt = 1 + 0.1 * R.g(), lh = 0.4 * R.g(), lf = 0.5 * R.g();
      const sg = ex < 0 ? -1 : 1;
      // Tips of this limb's branches: the outer one lower and wider, the inner one taller.
      const tips = i < 2
        ? [[ex + sg * 0.5, ez + 0.1, -R.r(4, 5.5)], [ex + sg * 0.02, ez - 0.3, -R.r(0.8, 2)], [ex + sg * 0.35, ez + 0.55, -R.r(2, 3)]]
        : [[ex + sg * 0.12, ez * 1.1, -R.r(0, 0.8)], [ex - sg * 0.28, ez * 0.8, -R.r(0.8, 2.2)], [ex + sg * 0.35, ez * 1.3, -R.r(1.5, 3)]];
      const nb = R.p(0.75) ? 3 : 2;
      for (let j = 0; j < nb; j++) {
        const [tx, tz, ty] = tips[j];
        const t = j === 0 ? 1 : j === 1 ? R.r(0.6, 0.85) : R.r(0.75, 0.95), s0 = along(pts, t), td = dirAt(pts, t);
        const be = spot(tx + R.r(-0.07, 0.07), tz + R.r(-0.1, 0.1), Math.max(topY + ty, s0[1] + 2));
        const q = limb(R, s0, be, td, 6, 0.05);
        wood.push({ pts: q, r0: r * 0.72, r1: r * 0.32, rank: 2 });
        const bt = lt * (1 + 0.07 * R.g()), bh = lh + 0.3 * R.g(), bf = lf + 0.4 * R.g();
        const vig = R.p(0.15) ? 0.75 : R.r(0.95, 1.2);
        const bd = dirAt(q, 0.95);
        tuft(add(be, bd, 0.1), bd, 1.3 * vig, bt, bh, bf);
        // Side tufts on short shoots, spaced down the branch.
        const ns = R.p(0.6) ? 2 : 1;
        for (let k = 0; k < ns; k++) {
          const u = clamp((ns > 1 ? 0.66 - k * 0.36 : 0.5) + R.r(-0.06, 0.06), 0.15, 0.8);
          const at = along(q, u), qd = dirAt(q, u);
          const way = (k + j + i) % 2 ? 1 : -1;
          const d = norm(add(add(add(mul(across, way * R.r(0.6, 1.1)), deep, R.r(-0.8, 0.8)), qd, 0.5), UP, 0.3));
          const L = R.r(0.9, 1.6), c = keep(add(at, d, L), 0.8);
          wood.push({ pts: [at, add(add(at, d, L * 0.5), UP, 0.08), c], r0: 0.08, r1: 0.035, rank: 3 });
          tuft(c, d, R.r(0.95, 1.15) * vig, bt, bh, bf);
        }
      }
      // A tuft or two sprouts straight from the limb below the fork.
      const from = clamp((clear + 1 - a[1]) / Math.max(end[1] - a[1], 1), 0.4, 0.75);
      for (let j = 0; j < 2; j++) {
        const at = along(pts, from + R.r(0, 0.1) + j * (0.9 - from));
        if (j === 0 || R.p(0.7)) {
          const d = norm(add(add(mul(across, j ? -sg * 0.7 : sg), deep, R.r(-0.9, 0.9)), UP, 0.5)), c = keep(add(at, d, 1.1), 0.8);
          wood.push({ pts: [at, mix(at, c, 0.5), c], r0: 0.08, r1: 0.035, rank: 3 });
          tuft(c, d, j ? 1 : 1.1, lt, lh, lf);
        }
      }
    }
  } else {
    // Yellow flame: limbs fork below the foliage and each fork carries one loose shelf of the crown.
    const nl = 3 + R.i(2), ha = R.r(0, 6.283), ph = [R.r(0, 6.3), R.r(0, 6.3), R.r(0, 6.3)];
    const C0: V = [C[0], clear + ch * 0.45, C[2]];
    const env = (d: V) => {
      const ry = d[1] > 0 ? (H - C0[1]) * 0.95 : (C0[1] - clear) * 1.2, hz = Math.hypot(d[0], d[2]), az = Math.atan2(d[2], d[0]);
      const r = 1 / ((hz / half) ** 2.4 + (Math.abs(d[1]) / ry) ** 2.4) ** (1 / 2.4);
      const l = Math.sin(2 * az + ph[0] + d[1] * 2) * 0.5 + Math.sin(3 * az + ph[1] - d[1] * 3) * 0.4 + Math.sin(5 * az + ph[2]) * 0.3;
      return r * (1 + 0.28 * l + 0.18 * Math.cos(az - ha) * hz);
    };
    const sph = (az: number, el: number): V => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
    const nsec = Math.max(2, Math.round(9 / nl));
    const want = clamp((150 * ((W * W + 2 * W * ch) / 3 / 110)) / (size / 3.6) ** 2 * fill, 120, 520), per = Math.max(2, Math.round(want / (nl * nsec * 4)));
    for (let i = 0; i < nl; i++) {
      const lead = i === nl - 1, az = ha + (Math.PI * 2 * i) / (nl - 1) + R.g() * 0.18;
      const y = Math.max(fy + 0.3 - 0.9 * (1 - i / (nl - 1)), fy * 0.65), a = axis(y);
      const el = lead ? 1.35 : -0.05 + R.r(-0.15, 0.25), d = sph(az, el);
      const lc = add(C0, d, env(d) * 0.7); lc[1] = Math.max(lc[1], clear + 2);
      const r = r0 * R.r(0.55, 0.65);
      const p1 = limb(R, a, mix(a, lc, 0.55), norm(add(norm(sub(lc, a)), UP, 0.6)), 7, 0.05);
      wood.push({ pts: p1, r0: r, r1: r * 0.72, rank: 1 });
      const lt = 1 + 0.1 * R.g(), lh = 0.4 * R.g(), lf = 0.4 * R.g();
      for (let k = 0; k < nsec; k++) {
        const saz = lead ? az + (Math.PI * 2 * k) / nsec : az + ((Math.PI * 2) / (nl - 1)) * 0.75 * ((k + 0.5) / nsec - 0.5) + R.g() * 0.1;
        const sel = lead ? R.r(0.75, 1.2) : el + ((k + i) % 2 ? 0.55 : -0.05) + R.r(-0.1, 0.15), sd = sph(saz, sel);
        const rad: V = [W * 0.19, ch * 0.19, W * 0.19];
        const c = keep(add(C0, sd, env(sd) * R.r(0.68, 0.78)), 1.5); c[1] = Math.max(c[1], clear + rad[1] * 0.6 + 0.5);
        const t = k === nsec - 1 ? 1 : R.r(0.7, 1);
        const q = limb(R, along(p1, t), add(c, UP, -rad[1] * 0.45), dirAt(p1, t), 6, 0.06);
        wood.push({ pts: q, r0: r * 0.68, r1: r * 0.3, rank: 2 });
        const bt = lt * (1 + 0.08 * R.g()), bh = lh + 0.3 * R.g(), bf = lf + 0.4 * R.g();
        for (let f = 0; f < per; f++) {
          const ed = norm(add(add(R.g3(1), sd, 0.6), UP, 0.2)), g = R.r(0.5, 1);
          const e: V = [c[0] + ed[0] * rad[0] * g, Math.max(clear + 0.8, c[1] + ed[1] * rad[1] * g), c[2] + ed[2] * rad[2] * g];
          const s0 = mix(along(q, R.r(0.6, 1)), e, R.r(0.2, 0.6));
          const dd = norm(add(add(mul(norm(sub(e, s0)), 0.8), R.g3(0.4)), UP, 0.25));
          if (f % 4 === 0) wood.push({ pts: [along(q, 0.8), s0, add(s0, dd, size * 0.5)], r0: 0.06, r1: 0.02, rank: 3 });
          fan(s0, dd, size * R.r(0.45, 0.9), 4, c, bt, bh, bf);
        }
      }
    }
  }

  for (let i = bs.length - 1; i > 0; i--) { const j = R.i(i + 1); [bs[i], bs[j]] = [bs[j], bs[i]]; }
  const seeds = wood.map(() => R.next()), barkTone = R.r(0.9, 1.05);

  // ---- Light through this crown.
  const G = new Leaves(bs), L = norm(o.light), reach = Math.max(W, H);
  const side = norm(cross(UP, L)), upL = cross(side, L);
  const bank = [L, norm(add(L, side, 0.3)), norm(add(L, side, -0.3)), norm(add(L, upL, 0.2))];
  const tau = (p: V) => bank.map((d) => G.depth(p[0], p[1], p[2], d, reach));
  const med = pct(bs.filter((_, i) => i % 3 === 0).map((b) => G.depth(b.p[0], b.p[1], b.p[2], L, reach)), 0.5);
  // Extinction is scaled so that the same share of every crown stays in shade.
  const K = clamp((pruned ? 2.2 : 2.4) / Math.max(med, 0.2), 0.05, 20);
  const trans = (ts: number[], k: number) => { let s = 0; for (const t of ts) s += Math.exp(-t * k); return s / ts.length; };
  const sky = (p: V, k: number) => { let s = 0, w = 0; for (const d of SKY) { const q = 0.35 + Math.max(0, d[1]); s += q * Math.exp(-G.depth(p[0], p[1], p[2], d, reach * 0.6) * k); w += q; } return s / w; };

  const U5 = [-1, 1, 1, -1, 0], V5 = [-1, -1, 1, 1, 0];
  let f95 = 1, a5 = 0, a95 = 1;
  const lods = (pruned ? OPEN_LEVELS : LEVELS).map((lv, li): ParkMesh => {
    const m = new Mesh(), fl: number[] = [], ao: number[] = [], rl: number[] = [];
    wood.forEach((l, i) => {
      if (!lv.sides[l.rank] || (li === 2 && l.rank === 2 && !pruned)) return;
      tube(m, l, lv.sides[l.rank], lv.keep[l.rank], barkTone, seeds[i]);
    });
    const nw = m.n, flat = norm([L[0], L[1] * 0.5, L[2]]);
    for (let i = 0; i < nw; i++) {
      const q = i * ST, n: V = [m.a[q + 3], m.a[q + 4], m.a[q + 5]], p: V = [m.a[q] + n[0] * 0.3, m.a[q + 1] + n[1] * 0.3, m.a[q + 2] + n[2] * 0.3];
      fl.push((0.2 + 0.8 * Math.exp(-G.depth(p[0], p[1], p[2], L, reach) * K * 0.5)) * clamp(dot(n, flat) * 0.9 + 0.2) ** 1.3);
      ao.push(sky(p, K * 0.5));
      rl.push(dot(norm(cross(UP, [n[0] + 1e-4, n[1], n[2]])), L), L[1], 0);
    }
    const count = Math.ceil(bs.length * lv.share), nv = lv.fan ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const b = bs[i], s = b.size * lv.scale, c = mix(b.p, C, (lv.scale - 1) * 0.2);
      const f: V = [Math.cos(b.yaw) * Math.cos(b.tilt), Math.sin(b.tilt), Math.sin(b.yaw) * Math.cos(b.tilt)];
      const r = norm(cross(UP, f)), u = cross(f, r);
      const g = norm(add(mul(b.n, 0.6), b.d, 0.4)), ox = dot(g, r), ang = Math.atan2(dot(g, u) + 0.15, Math.abs(ox)), flip = ox < 0;
      let ci = 0; for (let k = 1; k < 4; k++) if (Math.abs(ANGS[k] - ang) < Math.abs(ANGS[ci] - ang)) ci = k;
      ci = clamp(ci + b.jit, 0, 3);
      const lx = dot(r, L) * (flip ? -1 : 1), ly = dot(u, L), flick = Math.exp(0.4 * b.flick), base = m.n;
      for (let k = 0; k < nv; k++) {
        const off = add(mul(r, U5[k]), u, V5[k]), bend = lv.fan ? 0.12 - 0.1 * (U5[k] ** 2 + V5[k] ** 2) : 0;
        const n = norm(add(add(b.n, off, 0.25), UP, 0.1)), q = add(c, off, 0.3 * s);
        const uu = 0.5 + (flip ? -0.5 : 0.5) * U5[k], vv = 0.5 - 0.5 * V5[k];
        m.v(add(add(c, off, 0.5 * s), f, bend * s), n, (ci + uu) / 4, (row + vv) / 5, b.tone, b.hue);
        fl.push(trans(tau(q), K) * clamp(dot(n, L) * 0.8 + 0.4, 0.1, 1.2) * flick);
        ao.push(sky(q, K * 0.8));
        rl.push(lx, ly, b.hue);
      }
      if (lv.fan) for (let k = 0; k < 4; k++) m.tri(base + k, base + ((k + 1) % 4), base + 4);
      else m.quad(base, base + 1, base + 2, base + 3);
    }
    if (li === 0) { f95 = pct(fl.slice(nw), 0.96) || 1; const A = ao.slice(nw); a5 = pct(A, 0.05); a95 = pct(A, 0.95); }
    const l = new Float32Array(m.n * 4);
    for (let i = 0; i < m.n; i++) {
      const w = i < nw;
      l[i * 4] = clamp(w ? fl[i] : fl[i] / f95); l[i * 4 + 1] = clamp(w ? ao[i] : (ao[i] - a5) / (a95 - a5 + 1e-6));
      l[i * 4 + 2] = m.a[i * ST + 8]; l[i * 4 + 3] = w ? 1 : 0;
    }
    return { m, l, r: Float32Array.from(rl) };
  });
  let radius = 0, low = H;
  for (const b of bs) { radius = Math.max(radius, Math.hypot(b.p[0], b.p[2]) + b.size * 0.4); low = Math.min(low, b.p[1]); }
  return { lods, height: H, radius, low };
}
