/**
 * Plants of the authored palm rows beside marina-night: the coconut palms lining Bayfront Link, the royal
 * palms of Olympic Walk, clipped hedges and strap-leaved clumps at the foot of each trunk. Grown the way
 * `../stands/grow.ts` grows its plants and drawn from the same atlas. Pure, Y up.
 */
import { Rng, add, anyPerp, clamp01, cross, dot, madd, mix, mul, norm, rotate, sub, type V3 } from '../../core/build';

type Cell = readonly [number, number, number, number];
const cell = (x: number, y: number, w: number, h: number): Cell => [(x + 2) / 2048, 1 - (y + h - 2) / 2048, (x + w - 2) / 2048, 1 - (y + 2) / 2048];
/** Rectangles painted by ../stands/tools/atlas.py. */
const C = {
  half: [cell(0, 768, 1024, 256), cell(1024, 768, 1024, 256)],
  blades: [cell(512, 1024, 256, 512), cell(768, 1024, 256, 512), cell(1024, 1024, 256, 512), cell(1280, 1024, 256, 512)],
  tuft: cell(1536, 1024, 256, 256), tuftDense: cell(1536, 1280, 256, 256), shrub: cell(1792, 1280, 256, 256),
  halfFar: cell(512, 1664, 512, 128), tuftFar: cell(768, 1792, 256, 256),
};

/** Surface kinds, numbered as in ../stands/grow.ts. */
export const LEAF = 0, BARK = 1, COCO = 2, BOOTS = 4, PLAIN = 5, STALK = 6;
const isLeaf = (k: number) => k === LEAF;
/** pos3 nrm3 uv2 col3 kind phase sway crown sky below px nx pz nz */
export const VF = 21;

class Mesh {
  d = new Float32Array(VF * 4 * 2048);
  n = 0;
  col: V3 = [0.1, 0.1, 0.1]; kind = PLAIN; phase = 0; crown = 1;
  use(col: V3, kind: number, phase = 0, crown = 1) { this.col = col; this.kind = kind; this.phase = phase; this.crown = crown; return this; }
  v(p: V3, n: V3, u: number, w: number, sway = 0, gain = 1) {
    if ((this.n + 1) * VF > this.d.length) { const e = new Float32Array(this.d.length * 2); e.set(this.d); this.d = e; }
    const d = this.d, o = this.n++ * VF;
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = n[0]; d[o + 4] = n[1]; d[o + 5] = n[2]; d[o + 6] = u; d[o + 7] = w;
    d[o + 8] = this.col[0] * gain; d[o + 9] = this.col[1] * gain; d[o + 10] = this.col[2] * gain;
    d[o + 11] = this.kind; d[o + 12] = this.phase; d[o + 13] = sway; d[o + 14] = this.crown;
  }
  /** Grid of quads; `f(i, j)` emits one vertex. */
  grid(ni: number, nj: number, f: (i: number, j: number) => void) {
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { f(i, j); f(i + 1, j); f(i, j + 1); f(i + 1, j + 1); }
  }
  tube(P: V3[], R: number[], sides: number, sway: (t: number) => number = () => 0, tile = 3, crown?: (t: number) => number, wrap = 1) {
    const k = P.length, rings: V3[][] = [], along = [0];
    let n = anyPerp(norm(sub(P[1], P[0])));
    for (let i = 0; i < k; i++) {
      const t = norm(sub(P[Math.min(k - 1, i + 1)], P[Math.max(0, i - 1)]));
      n = norm(madd(n, t, -dot(n, t)));
      const b = cross(t, n);
      rings.push(Array.from({ length: sides + 1 }, (_, j): V3 => { const a = (j / sides) * 6.2832; return add(mul(n, Math.cos(a)), mul(b, Math.sin(a))); }));
      if (i) along.push(along[i - 1] + Math.hypot(...sub(P[i], P[i - 1])) / tile);
    }
    const keep = this.crown;
    this.grid(sides, k - 1, (j, i) => { const t = i / (k - 1); if (crown) this.crown = crown(t); this.v(madd(P[i], rings[i][j], R[i]), rings[i][j], (j / sides) * wrap, along[i], sway(t)); });
    this.crown = keep;
  }
  /** Card strip: P centres, S half widths. */
  strip(P: V3[], S: V3[], N: V3[], c: Cell, sway: number[], gain = 1) {
    const k = P.length - 1;
    this.grid(1, k, (s, i) => this.v(madd(P[i], S[i], s * 2 - 1), N[i], s ? c[2] : c[0], lerp(c[1], c[3], i / k), sway[i], gain));
  }
}

export type Kind = 'coconut' | 'royal' | 'hedge' | 'redhedge' | 'strap';
export interface Model { kind: Kind; top: number; height: number; clear: number; radius: number; centre: number; lods: Float32Array[] }

const UP: V3 = [0, 1, 0], GOLD = 2.39996;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hz = (a: number): V3 => [Math.cos(a), 0, Math.sin(a)];
const dir = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
const sc = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const vary = (r: Rng, c: V3, k = 0.08): V3 => mul(c, 1 + r.gauss() * k);
const along = (P: V3[], t: number): V3 => { const f = clamp01(t) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)); return mix(P[i], P[i + 1], f - i); };
const pick = <T>(lod: number, a: T, b: T, c: T) => (lod === 0 ? a : lod === 1 ? b : c);
const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
type Grown = { emit: (m: Mesh, lod: number) => void; top: number; density: number };

/** Shading normal: the blade's own facing, turned outward, blended with the crown's. */
const blend = (own: V3, out: V3, k: number): V3 => norm(mix(dot(own, out) < 0 ? mul(own, -1) : own, out, k));

interface FeatherSpec {
  H: number; R: number; n: number; L: number; e0: [number, number]; e1: [number, number]; span: number;
  col: V3; aged: V3; bark: V3; rachis: V3; grav: number; core: number; t0: number; count: number;
  /** Royal palms: a green crownshaft of this length, a swollen trunk and leaflets in several planes. */
  shaft?: { len: number; col: V3 }; plume?: number;
}

/** How one crown carries its fronds: how many, how long, how far the oldest hang, how bent, and how lopsided. */
interface Habit { n: number; L: number; low: number; hang: number; k: number; lop: number; hue: number }
const HABITS: Habit[] = [
  { n: 1.0, L: 1.0, low: 0, hang: 0, k: 0, lop: 0.1, hue: 1.0 },
  // Freshly trimmed: fewer fronds, held up.
  { n: 0.82, L: 1.04, low: 0.35, hang: 0.4, k: 0.1, lop: 0.12, hue: 1.08 },
  // Full and heavy, the old fronds hanging down the trunk.
  { n: 1.2, L: 1.02, low: -0.45, hang: -0.3, k: -0.2, lop: 0.08, hue: 0.94 },
  // Lopsided toward the light.
  { n: 0.95, L: 1.0, low: -0.1, hang: 0, k: 0, lop: 0.28, hue: 1.04 },
  // Wide and flat.
  { n: 0.9, L: 1.05, low: 0.2, hang: 0.35, k: -0.25, lop: 0.15, hue: 0.88 },
  // Narrow, with fronds that turn over sharply.
  { n: 1.05, L: 0.92, low: -0.3, hang: -0.25, k: 0.35, lop: 0.18, hue: 1.16 },
];

function feather(F: FeatherSpec, r: Rng, v: number): Grown {
  const hb = HABITS[v % HABITS.length], amp = F.plume ? 0.85 : 1, lopA = r.range(0, 6.28);
  const H = F.H, R = F.R * r.range(0.9, 1.12), n = Math.round(F.n * lerp(1, hb.n, amp) * r.range(0.95, 1.05)), L0 = F.L * hb.L * r.range(0.97, 1.03);
  const col = vary(r, sc(F.col, [hb.hue * r.range(0.97, 1.04), 1, r.range(0.9, 1.1) / hb.hue]), 0.1), c: V3 = [0, H - L0 * 0.2, 0], a0 = r.range(0, 6.28);
  const grav = F.grav * r.range(0.85, 1.2), plume = F.plume ?? 0;
  const fronds = Array.from({ length: n }, (_, i) => {
    const age = i / (n - 1), az = a0 + i * GOLD + r.gauss() * 0.2, side = Math.cos(az - lopA) * hb.lop;
    const e0 = lerp(F.e0[0], F.e0[1] + hb.low * amp, age) + r.gauss() * 0.1 - side * 0.8, e1 = Math.max(-1.75, lerp(F.e1[0] + hb.hang * 0.4 * amp, F.e1[1] + hb.hang * amp, age) + r.gauss() * 0.16 - side);
    const L = L0 * (1 + side * 0.6) * r.range(0.86, 1.1) * lerp(0.8, 1, clamp01(age * 4)), yaw = r.gauss() * 0.2, roll = r.gauss() * 0.4, k = (plume ? r.range(1.0, 1.4) : r.range(1.2, 1.8)) + hb.k * amp;
    const P: V3[] = [], T: V3[] = [], S: V3[] = [], N: V3[] = [];
    let p = madd([0, H - age * F.core, 0], hz(az), R * 0.6);
    for (let j = 0; j <= 12; j++) {
      const t = j / 12, a = az + yaw * t, d = dir(a, lerp(e0, e1, t ** k)), s = rotate(hz(a + Math.PI / 2), d, roll * (0.5 + t));
      P.push(p); T.push(d); S.push(s); N.push(cross(s, d)); p = madd(p, d, L / 12);
    }
    const tone = sc(mix([1.1, 1.08, 0.92], [1, 1, 1], clamp01(age * 3)), mix([1, 1, 1], F.aged, clamp01(age * 2 - 1)));
    const dry = age > 0.88 && r.chance((hb.low < 0 ? 0.6 : 0.25) * (F.shaft ? 0.6 : 1));
    return { P, T, S, N, L, age, seed: r.int(1e9), phase: r.next(), col: dry ? mix(col, [0.14, 0.1, 0.05], 0.35) : vary(r, sc(col, tone), 0.11), fold: (1 - clamp01(age * 5)) * 0.4, sag: lerp(0.75, 1.25, age) * r.range(0.85, 1.15) };
  });
  const nuts = !F.shaft && r.chance(0.6) ? Array.from({ length: 9 }, (_, i): V3 => madd([0, H - r.range(0.6, 1.0), 0], hz(a0 + (i % 3) * 2.1 + r.gauss() * 0.3), 0.38 + r.range(0, 0.1))) : [];
  const nutCol: V3 = r.chance(0.5) ? [0.2, 0.15, 0.03] : [0.1, 0.13, 0.035];
  const emit = (m: Mesh, lod: number) => {
    const k = pick(lod, 12, 6, 3), P: V3[] = [], W: number[] = [], end = F.shaft ? H - F.shaft.len : H;
    for (let i = 0; i <= k; i++) {
      const t = lod === 0 ? (i / k) ** 1.3 : i / k, y = lerp(-0.4, end, t);
      P.push([0, y, 0]);
      W.push(F.shaft
        ? R * (lerp(1.05, 0.8, t) + 0.16 * Math.exp(-(((t - 0.6) / 0.16) ** 2))) * (1 + 0.35 * Math.exp(-Math.max(0, y) / 0.5))
        : R * lerp(1, 0.82, t) * (1 + 0.7 * Math.exp(-Math.max(0, y) / 0.4)));
    }
    m.use(F.bark, F.shaft ? BARK : COCO, 0, 0);
    m.tube(P, W, pick(lod, 10, 6, 4), () => 0, 2.2);
    if (F.shaft) {
      const sl = F.shaft.len;
      m.use(F.shaft.col, STALK, 0.3, 0);
      m.tube([[0, end - 0.05, 0], [0, end + sl * 0.25, 0], [0, H - sl * 0.2, 0], [0, H + 0.2, 0]], [R * 0.84, R * 1.0, R * 0.9, R * 0.5], pick(lod, 8, 5, 4), () => 0, 1, (t) => t * 0.5);
    } else if (lod < 2) {
      m.use([0.07, 0.065, 0.04], BOOTS, 0, 0.5);
      m.tube([[0, H - 1.0, 0], [0, H - 0.5, 0], [0, H, 0], [0, H + 0.3, 0]], [R * 0.85, R * 1.35, R * 1.3, R * 0.6], pick(lod, 8, 5, 4), () => 0, 1);
      if (lod === 0) { m.use(nutCol, PLAIN); for (const q of nuts) m.tube([madd(q, UP, -0.13), q, madd(q, UP, 0.13)], [0.04, 0.12, 0.04], 5); }
    }
    const t0 = F.t0;
    const env = (u: number) => (u < 0.3 ? lerp(0.65, 1, Math.sin((u / 0.3) * 1.5708)) : lerp(1, 0.18, ((u - 0.3) / 0.7) ** 1.4));
    fronds.forEach((f, fi) => {
      if (lod === 2 && !plume && fi % 3 === 2) return;
      const q = new Rng(f.seed + lod * 7919);
      const fr = (t: number) => ({ p: along(f.P, t), T: norm(along(f.T, t)), S: norm(along(f.S, t)), N: norm(along(f.N, t)) });
      const sway = (t: number, a: number) => clamp01(t * t * 0.8 + t * 0.15 + a * 0.1);
      const nrm = (p: V3, own: V3): V3 => norm(madd(blend(own, norm(sub(p, c)), 0.45), UP, 0.1));
      const blade = (b: ReturnType<typeof fr>, side: number, dih: number, L: number, sweep: number, segs: number) => {
        const out = [b.p], cs = Math.cos(sweep), ss = Math.sin(sweep);
        for (let i = 0; i < segs; i++) {
          const a = (i + 0.5) / segs, d = dih - 0.5 * f.sag * (0.3 * a + 1.4 * a * a) * (1 - f.fold);
          const v = norm(madd(madd(mul(b.S, side * Math.cos(d) * cs), b.N, Math.sin(d) * cs), b.T, ss));
          const g = Math.min(1, grav * f.sag * (0.2 + a * 1.3)) * (1 - f.fold);
          out.push(madd(out[i], norm([v[0] * (1 - g * 0.4), v[1] * (1 - g * 0.6) - g, v[2] * (1 - g * 0.4)]), L / segs));
        }
        return out;
      };
      if (lod < 2) {
        const segs = lod ? 3 : 6, last = lod ? 0.6 : 0.85, ts = range(segs).map((t) => t * last);
        m.use(mix(F.rachis, f.col, 0.35), STALK, f.phase);
        m.tube(ts.map((t) => along(f.P, t)), ts.map((t, i) => f.L * (lod ? 0.009 : 0.0075) * (1 - t * 0.9) * (i ? 1 : 1.5)), 3, (t) => sway(t * last, 0));
      }
      m.use(f.col, LEAF, f.phase);
      if (lod === 0) {
        const count = F.count, pitch = (f.L * (1 - t0)) / (count / 2), w0 = q.range(0, 6);
        for (let i = 0; i < count; i++) {
          const u = (i + q.next() * 0.7) / count, t = lerp(t0, 0.985, u), b = fr(t), side = i % 2 ? 1 : -1;
          const dih = lerp(plume * [1, -0.7, 0.25][(i >> 1) % 3] + [0.05, -0.1][(i >> 1) % 2] + 0.2 * (1 - u) + (Math.sin(u * 7 + w0 + side) + q.gauss() * 0.25) * 0.08, 1.1, f.fold);
          const L = f.L * F.span * env(u) * q.range(0.9, 1.08) * 1.08;
          const B = blade(b, side, dih, L, 0.55 + 0.5 * u * u + f.fold * 0.5 + q.gauss() * 0.03, 3);
          const Wd = Math.max(L * 0.07, Math.min(L * 0.24, pitch * (plume ? 0.75 : 0.56))) * lerp(1, 0.7, u), roll = q.gauss() * 0.16;
          const S = B.map((_, j) => { const d = norm(sub(B[Math.min(3, j + 1)], B[Math.max(0, j - 1)])); return mul(rotate(norm(madd(b.T, d, -dot(b.T, d))), d, roll), Wd * (j ? 1 : 0.85)); });
          const own = norm(cross(S[1], sub(B[3], B[0])));
          m.col = q.chance(0.01 + f.age * 0.03) ? sc(f.col, [1.25, 1.08, 0.85]) : vary(q, f.col, 0.06);
          m.strip(B, S, B.map((p) => nrm(p, own)), q.pick(C.blades), B.map((_, j) => sway(t, j / 3)));
        }
        return;
      }
      // Plumose fronds keep a second, raised layer at middle distance.
      const layers = plume && lod === 1 ? [0.75, -0.25] : [0.2];
      const segs = pick(lod, 6, layers.length > 1 ? 4 : 5, 3), rows = lod === 2 || layers.length > 1 ? 1 : 2;
      layers.forEach((base, li) => {
        const cl = lod === 2 ? C.halfFar : C.half[(fi + li) % 2];
        for (const side of [1, -1]) {
          const G: V3[][] = [], ts: number[] = [];
          for (let i = 0; i <= segs; i++) {
            const u = i / segs, t = lerp(t0, 1, u);
            G.push(blade(fr(t), side, lerp(base, 1.1, f.fold), f.L * F.span * (0.75 + 0.35 * env(u)) * (lod === 2 ? 1.2 : 1.05), 0.15, rows)); ts.push(t);
          }
          m.grid(segs, rows, (i, j) => {
            const p = G[i][j], own = norm(cross(sub(G[i][rows], G[i][0]), sub(G[Math.min(segs, i + 1)][0], G[Math.max(0, i - 1)][0])));
            m.v(p, nrm(p, own), lerp(cl[0], cl[2], i / segs), lerp(cl[1], cl[3], j / rows), sway(ts[i], j / rows));
          });
        }
      });
    });
  };
  return { emit, top: H, density: 1.6 };
}

/** A 3 m run of clipped hedge along X, 1.2 m deep and 0.8 m high. */
function hedge(r: Rng, base: V3, tip: V3): Grown {
  const H = 0.8, len = 3.2, D = 0.6, col = vary(r, base, 0.06);
  const cards = Array.from({ length: 64 }, (_, i) => {
    const x = lerp(-len / 2, len / 2, (i * 0.618034 + r.range(0, 0.05)) % 1), face = i % 4;
    // Two sides, the top and the rounded shoulders.
    const a = face === 0 ? 0.25 : face === 1 ? 2.89 : face === 2 ? 1.57 + r.gauss() * 0.3 : r.chance(0.5) ? 0.85 : 2.29;
    const out: V3 = norm([r.gauss() * 0.15, Math.sin(a) * 0.9, Math.cos(a)]);
    const y = face < 2 ? r.range(0.25, 0.55) : H - 0.12 + (face === 2 ? 0.06 : -0.04);
    const z = face < 2 ? Math.sign(Math.cos(a)) * D : Math.cos(a) * D * 0.9;
    return { p: [x, y, z] as V3, out, s: r.range(0.62, 0.85), spin: r.range(0, 6.28), col: vary(r, mix(col, tip, clamp01((y - 0.3) / 0.5) * r.range(0.4, 1)), 0.12), ph: r.next() };
  });
  const emit = (m: Mesh, lod: number) => {
    // A dark core keeps the hedge solid.
    m.use(mul(col, 0.55), PLAIN, 0.2, 1);
    const prof: [number, number][] = [[D * 0.85, -0.1], [D * 0.85, H * 0.7], [D * 0.5, H * 0.88], [-D * 0.5, H * 0.88], [-D * 0.85, H * 0.7], [-D * 0.85, -0.1]];
    m.grid(1, prof.length - 1, (i, j) => { const [z, y] = prof[j]; m.v([(i - 0.5) * len, y, z], norm([0, y - 0.2, z]), 0, 0); });
    for (const e of [-1, 1]) m.grid(1, 1, (i, j) => m.v([e * len / 2, lerp(-0.1, H * 0.8, j), (i - 0.5) * D * 1.6], [e, 0, 0], 0, 0));
    cards.forEach((q, i) => {
      if (i % [1, 2, 5][lod]) return;
      const s = (q.s * pick(lod, 1, 1.3, 1.9)) / 2, t = rotate(anyPerp(q.out), q.out, q.spin), b = cross(q.out, t);
      m.use(q.col, LEAF, q.ph);
      const N = norm(madd(q.out, UP, 0.35));
      m.strip([madd(q.p, b, -s), madd(q.p, b, s)], [mul(t, s), mul(t, s)], [N, N], C.shrub, [0.03, 0.05]);
    });
  };
  return { emit, top: H, density: 1.6 };
}

/** A clump of strap leaves about 1.6 m across, as planted around each trunk on the promenade. */
function strap(r: Rng): Grown {
  const H = 0.7, col: V3 = [0.06, 0.1, 0.035];
  const tufts = Array.from({ length: 9 }, (_, i) => {
    const a = i * GOLD, d = 0.25 + Math.sqrt((i + 0.3) / 9) * 0.5;
    return { p: [Math.cos(a) * d, -0.04, Math.sin(a) * d] as V3, s: H * r.range(0.8, 1.2), a: r.range(0, 3.14), col: vary(r, sc(col, [r.range(0.9, 1.15), 1, 1]), 0.12), ph: r.next() };
  });
  const emit = (m: Mesh, lod: number) => tufts.forEach((t, i) => {
    if (i % [1, 2, 3][lod]) return;
    const s = t.s * pick(lod, 1, 1.25, 1.6), cards = pick(lod, 3, 2, 2), cl = lod ? C.tuftFar : i % 2 ? C.tuft : C.tuftDense;
    m.use(t.col, LEAF, t.ph);
    for (let c = 0; c < cards; c++) {
      const a = t.a + (c / cards) * 3.1416, side = mul(hz(a), s * 0.7), lean = mul(hz(a + 1.57), s * 0.25 * (c % 2 ? 1 : -1));
      const top = add(madd(t.p, UP, s * 1.05), lean);
      m.strip([t.p, top], [side, side], [norm([side[2], s * 1.5, -side[0]]), norm([-side[2], s * 2, side[0]])], cl, [0, 0.15]);
    }
  });
  return { emit, top: H, density: 1.5 };
}

function plan(kind: Kind, r: Rng, v: number): Grown {
  switch (kind) {
    case 'coconut': return feather({ H: 11.6, R: 0.17, n: 20, L: 4.1, e0: [1.45, 0.3], e1: [0.4, -1.5], span: 0.26, col: [0.066, 0.1, 0.038], aged: [1.2, 1.05, 0.86], bark: [0.1, 0.092, 0.08], rachis: [0.12, 0.125, 0.05], grav: 0.7, core: 0.7, t0: 0.18, count: 48 }, r, v);
    case 'royal': return feather({ H: 13.8, R: 0.27, n: 16, L: 5.0, e0: [1.35, -0.25], e1: [-0.6, -1.8], span: 0.25, col: [0.058, 0.1, 0.036], aged: [1.2, 1.06, 0.86], bark: [0.12, 0.115, 0.105], rachis: [0.1, 0.12, 0.05], grav: 0.8, core: 0.6, t0: 0.1, count: 48, shaft: { len: 2.3, col: [0.05, 0.09, 0.03] }, plume: 0.55 }, r, v);
    case 'hedge': return hedge(r, [0.04, 0.075, 0.028], [0.07, 0.11, 0.035]);
    case 'redhedge': return hedge(r, [0.06, 0.03, 0.028], [0.12, 0.045, 0.04]);
    case 'strap': return strap(r);
    default: { const never: never = kind; throw new Error(`unknown plant ${String(never)}`); }
  }
}

/** Trace how much light reaches each vertex from the sky, from below and from four sides. */
function occlude(lods: Float32Array[], density: number) {
  const src = lods[0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let o = 0; o < src.length; o += VF) if (isLeaf(src[o + 11])) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], src[o + a]); hi[a] = Math.max(hi[a], src[o + a]); }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cs = ext / 22, N = 24;
  const o0 = lo.map((v) => v - cs), G = new Float32Array(N * N * N);
  const idx = (x: number, y: number, z: number) => { const i = Math.floor((x - o0[0]) / cs), j = Math.floor((y - o0[1]) / cs), k = Math.floor((z - o0[2]) / cs); return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : (j * N + k) * N + i; };
  for (let o = 0; o < src.length; o += VF * 4) {
    if (!isLeaf(src[o + 11])) continue;
    const A = [src[o], src[o + 1], src[o + 2]] as V3, B = sub([src[o + VF], src[o + VF + 1], src[o + VF + 2]], A), D = sub([src[o + 2 * VF], src[o + 2 * VF + 1], src[o + 2 * VF + 2]], A);
    const area = Math.hypot(...cross(B, D)), steps = Math.min(6, Math.max(1, Math.ceil(Math.max(Math.hypot(...B), Math.hypot(...D)) / cs)));
    const w = (area * 0.5 * density) / (steps * steps) / (cs * cs * cs);
    for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) { const p = madd(madd(A, B, (i + 0.5) / steps), D, (j + 0.5) / steps), q = idx(p[0], p[1], p[2]); if (q >= 0) G[q] += w; }
  }
  const trace = (x: number, y: number, z: number, d: V3) => {
    let s = 0;
    for (let i = 1; i < 16; i++) { const t = i * cs * 1.2, q = idx(x + d[0] * t, y + d[1] * t, z + d[2] * t); if (q >= 0) s += G[q] * cs * 1.2; else if (i > 3 && (y + d[1] * t > hi[1] || y + d[1] * t < lo[1])) break; }
    return s;
  };
  const sky: V3[] = [[0, 1, 0], norm([0.8, 0.7, 0]), norm([-0.8, 0.7, 0]), norm([0, 0.7, 0.8]), norm([0, 0.7, -0.8])];
  // Floodlights stand about level with the crowns.
  const sides: V3[] = [norm([1, 0.15, 0]), norm([-1, 0.15, 0]), norm([0, 0.15, 1]), norm([0, 0.15, -1])];
  // Cache per voxel.
  const cache = new Map<number, number[]>();
  const at = (x: number, y: number, z: number) => {
    const key = ((Math.floor(x / cs) + 512) * 1024 + Math.floor(y / cs) + 512) * 1024 + Math.floor(z / cs) + 512;
    let v = cache.get(key);
    if (!v) {
      const cx = (Math.floor(x / cs) + 0.5) * cs, cy = (Math.floor(y / cs) + 0.5) * cs, cz = (Math.floor(z / cs) + 0.5) * cs;
      let s = 0; for (const d of sky) s += Math.exp(-trace(cx, cy, cz, d) * 0.9);
      v = [s / sky.length, Math.exp(-trace(cx, cy, cz, [0, -1, 0]) * 0.8), ...sides.map((d) => Math.exp(-trace(cx, cy, cz, d) * 0.8))];
      cache.set(key, v);
    }
    return v;
  };
  for (const d of lods) for (let o = 0; o < d.length; o += VF) {
    const v = at(d[o] + d[o + 3] * cs * 0.5, d[o + 1] + d[o + 4] * cs * 0.5, d[o + 2] + d[o + 5] * cs * 0.5);
    for (let a = 0; a < 6; a++) d[o + 15 + a] = v[a];
  }
}

export function grow(kind: Kind, variant: number): Model {
  const g = plan(kind, new Rng(`palmstands/${kind}/${variant}`), variant);
  const lods = [0, 1, 2].map((l) => { const m = new Mesh(); g.emit(m, l); return m.d.slice(0, m.n * VF); });
  occlude(lods, g.density);
  const d = lods[0], ys: number[] = [], rs: number[] = [];
  for (let o = 0; o < d.length; o += VF * 3) if (isLeaf(d[o + 11])) { ys.push(d[o + 1]); rs.push(Math.hypot(d[o], d[o + 2])); }
  ys.sort((a, b) => a - b); rs.sort((a, b) => a - b);
  const q = (a: number[], f: number) => a[Math.floor(f * (a.length - 1))];
  const clear = Math.max(0, q(ys, 0.04)), height = q(ys, 0.99);
  return { kind, top: g.top, height, clear, radius: q(rs, 0.97), centre: (clear + height) / 2, lods };
}
