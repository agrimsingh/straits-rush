/**
 * Street trees grown one by one: a trunk that forks into limbs, limbs into branches, and foliage
 * carried in sprays on those branches. Local frame: metres, +Y up, +X toward the track. Pure.
 */
import { Mesh, Rng, UP, add, clamp, cross, dot, len, mix, mul, norm, sub, type V } from './mesh';

export type Form = 'keruing' | 'mahogany';

/** One foliage section of an atlas. */
export interface Cell { rect: [number, number, number, number]; pivot: [number, number] }
/** The sections a tree may use, each a spray that grows upward from a pivot at its foot. */
export type Foliage = (form: Form, R: Rng) => Cell[];

interface Spec {
  /** Trunk radius at 1 m for a tree of the reference height. */ trunk: number; ref: number;
  /** Fork height as a share of the clear height. */ fork: [number, number];
  limbs: [number, number];
  fill: number;
  /** Metres across one foliage section. */ card: number;
  bark: number; tone: number; hue: number;
  lean: number;
}

const SPECS: Record<Form, Spec> = {
  keruing: { trunk: 0.21, ref: 10, fork: [0.85, 1], limbs: [7, 9], fill: 1.5, card: 2, bark: 1, tone: 1.05, hue: 0.4, lean: 0.2 },
  mahogany: { trunk: 0.48, ref: 17, fork: [0.66, 0.8], limbs: [3, 4], fill: 1, card: 1.9, bark: 0.95, tone: 1.1, hue: 0.3, lean: 0.4 },
};

/** Keruing: a straight leader with many short limbs, carrying an oval crown. */
const SPIRE = {
  limbs: [7, 9] as [number, number],
  /** Where limb ends sit in the crown depth, 0 bottom … 1 top. */ lift: [0.25, 0.78],
  /** How far out limb ends reach, as a share of the half width. */ reach: 0.62,
  /** How much one side outweighs the other. */ lop: 0.15,
  fill: 1.05, lean: 0.5, trunk: 0.95,
  /** Share of branches that carry little foliage. */ gaps: 0.08,
  /** Where along a branch foliage begins. */ from: 0.1,
  /** Upward arch of the limbs. */ arch: 0.08,
};

/** Bough sprays by species letter: k mahogany, h syzygium. The coarser small sprays stay out. */
const KINDS: Record<Form, string[]> = { keruing: ['h', 'k'], mahogany: ['k'] };
export function sprays(cells: Record<string, Cell>): Foliage {
  const of = (k: string) => {
    const all = Object.keys(cells).filter((n) => n[0] === k), fine = all.filter((n) => n[1] !== 'a');
    return (fine.length ? fine : all).map((n) => cells[n]);
  };
  return (form, R) => of(R.pick(KINDS[form]));
}

interface Limb { pts: V[]; r0: number; r1: number; rank: number; flare?: number; dim?: number }
interface Card { p: V; n: V; face: V; side: V; ax: V; size: number; cell: Cell; flip: boolean; tone: number; hue: number }

export interface Grown {
  /** [wood, leaf] per level, finest first. */
  lods: [Mesh, Mesh][];
  /** Foliage that shades the rest of the tree: centre and radius. */
  blobs: { p: V; r: number }[];
  height: number; radius: number;
}

export interface GrowOpts {
  form: Form; h: number; w: number; clear: number; seed: number;
  /** Metres the crown may reach toward the track (+X) and away from it (-X). */
  front?: number; back?: number;
  /** Foliage density multiplier. */
  fill?: number;
  /** Extra regrowth strung along a pruned tree's upper limbs, leaving its frame as grown. */
  more?: number;
  foliage: Foliage;
}

function curve(a: V, b: V, bend: V, n: number, R: Rng, wob = 0.05): V[] {
  const d = sub(b, a), L = len(d);
  const c1 = add(add(a, d, 0.33), add(bend, R.g3(wob)), L), c2 = add(add(a, d, 0.7), add(mul(bend, 0.6), R.g3(wob)), L);
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), s = 1 - t, k0 = s * s * s, k1 = 3 * s * s * t, k2 = 3 * s * t * t, k3 = t * t * t;
    out.push([0, 1, 2].map((j) => k0 * a[j] + k1 * c1[j] + k2 * c2[j] + k3 * b[j]) as V);
  }
  return out;
}
const along = (pts: V[], t: number): V => { const f = clamp(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)); return mix(pts[i], pts[i + 1], f - i); };

/** Metres one tile of bark covers. */
const BARK = 2.2;

function tube(m: Mesh, l: Limb, sides: number, keep: number, H: number, tone: number, seed: number) {
  const n = l.pts.length, K = Math.min(n, keep), rep = Math.max(1, Math.round((2 * Math.PI * l.r0) / BARK)), tile = Math.max(1.2, (2 * Math.PI * l.r0) / rep);
  let a: V = norm(cross(norm(sub(l.pts[1], l.pts[0])), [0.3, 0.1, 0.9])), v = seed, prev: V | null = null;
  const base = m.n;
  for (let k = 0; k < K; k++) {
    const t = k / (K - 1), p = along(l.pts, t), T = norm(sub(along(l.pts, t + 0.08), along(l.pts, t - 0.08)));
    a = norm(add(a, T, -(a[0] * T[0] + a[1] * T[1] + a[2] * T[2])));
    const b = cross(T, a);
    if (prev) v += len(sub(p, prev)) / tile;
    prev = p;
    let r = l.r0 + (l.r1 - l.r0) * t ** (l.rank ? 0.85 : 1);
    // A collar where a limb leaves its parent.
    if (l.rank === 1) r *= 1 + 0.35 * Math.exp(-t * 9);
    const mot = tone * (1 + 0.3 * Math.sin(p[1] * 1.7 + seed * 9 + p[0] * 2.3) * Math.sin(p[1] * 0.7 + p[2] * 2.9)) * (0.72 + 0.28 * clamp(p[1] / 1.8));
    for (let j = 0; j <= sides; j++) {
      const an = (j / sides) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), d: V = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
      let rr = r;
      let shade = mot;
      if (l.flare) {
        const flute = Math.sin(an * 3 + p[1] * 1.1 + seed * 5) * 0.6 + Math.sin(an * 2 - p[1] * 2.3 + seed) * 0.4;
        rr *= 1 + Math.exp(-Math.max(p[1], 0) / 0.55) * l.flare * (0.55 + 0.45 * Math.sin(an * 5 + seed * 6) ** 2) + 0.12 * flute;
        shade *= 1 + 0.25 * flute;
      } else if (l.rank === 1) rr *= 1 + 0.08 * Math.sin(an * 2 + t * 7 + seed * 5);
      if (l.rank && l.dim) shade *= 1 - l.dim * clamp(t * 1.6);
      m.v(add(p, d, rr), d, (j / sides) * rep, v, shade, 0, clamp(p[1] / H) ** 2 * (l.rank ? 0.5 : 0.15));
    }
  }
  const w = sides + 1;
  for (let k = 0; k < K - 1; k++) for (let j = 0; j < sides; j++) { const q = base + k * w + j; m.quad(q, q + 1, q + w + 1, q + w); }
}

/** A spray. The finest level folds it along its midrib so it keeps body from the side. */
function card(m: Mesh, c: Card, scale: number, fold: boolean, H: number) {
  const s = c.size * scale, xs = fold ? [-1, 0, 1] : [-1, 1], k = xs.length, base = m.n, sway = clamp(c.p[1] / H) ** 2;
  const [u0, v0, u1, v1] = c.cell.rect;
  for (const y of [-1, 1]) for (const x of xs) {
    const p = add(add(add(c.p, c.side, x * s * 0.5), c.ax, y * s * 0.5), c.face, fold ? (x ? -0.12 : 0.08) * s : 0);
    const n = norm(add(add(c.n, c.side, x * 0.4), c.ax, y * 0.4));
    let u = x * 0.5 + 0.5; if (c.flip) u = 1 - u;
    m.v(p, n, u0 + (u1 - u0) * u, v0 + (v1 - v0) * (y * 0.5 + 0.5), c.tone * (1 + 0.1 * y), c.hue, sway);
  }
  for (let q = 0; q < k - 1; q++) { const i = base + q; m.quad(i, i + 1, i + k + 1, i + k); }
}

/** A section centred on p. `grow` is the way its twigs run. */
function makeCard(R: Rng, cells: Cell[], p: V, n: V, grow: V, size: number, tone: number, hue: number, up = 0.35): Card {
  // Sprays lean out along their twig and turn about it, so some always face the viewer.
  const ax = norm(add(add(grow, UP, up), R.g3(0.25)));
  const a = norm(cross(ax, Math.abs(ax[1]) > 0.95 ? [1, 0, 0] : UP)), b = cross(ax, a);
  const out = norm(add(n, ax, -dot(n, ax)));
  const t = Math.atan2(dot(out, b), dot(out, a)) + R.r(-1.25, 1.25);
  const face = add(mul(a, Math.cos(t)), b, Math.sin(t));
  return { p, n, face, side: cross(ax, face), ax, size, cell: R.pick(cells), flip: R.p(0.5), tone, hue };
}

const LEVELS = [
  { sides: [14, 10, 6, 3], keep: [12, 9, 5, 3], share: 1, scale: 1, fold: true },
  { sides: [6, 5, 4, 0], keep: [6, 5, 4, 0], share: 0.55, scale: 1.28, fold: false },
  { sides: [4, 3, 0, 0], keep: [3, 3, 0, 0], share: 0.36, scale: 1.7, fold: false },
];

export function grow(o: GrowOpts): Grown {
  const S = SPECS[o.form], R = new Rng(o.seed), H = o.h, W = o.w, clear = o.clear, ch = H - clear;
  const wood: Limb[] = [], cards: Card[] = [];
  const cells = o.foliage(o.form, R), treeTone = S.tone * R.r(0.9, 1.1), treeHue = S.hue + R.r(-0.4, 0.4), barkTone = S.bark * R.r(0.88, 1.12);
  const r0 = S.trunk * (H / S.ref) ** 0.8 * R.r(0.9, 1.12);
  const fy = clear * R.r(S.fork[0], S.fork[1]);
  const la = R.r(0, 6.283), lean: V = [Math.cos(la) * S.lean * R.r(0.3, 1.2) * (H / 10), 0, Math.sin(la) * S.lean * R.r(0.3, 1.2) * (H / 10)];
  const bow: V = [-lean[2] * 0.5, 0, lean[0] * 0.5];
  const axis = (y: number): V => { const t = Math.max(0, y) / fy; return add(add([0, y, 0], lean, t ** 1.3), bow, Math.sin(Math.PI * Math.min(t, 1.3) * 0.75)); };
  const front = o.front ?? 99, back = o.back ?? 99;
  // Keep the crown inside the room it has beside the track.
  const bound = (p: V, pad: number): V => {
    let [x, y, z] = p;
    x = clamp(x, -back + pad, front - pad);
    return [x, y, z];
  };
  const nl = S.limbs[0] + R.i(S.limbs[1] - S.limbs[0] + 1);
  let az = R.r(0, 6.283);

  if (o.form === 'mahogany') {
    // Heavily pruned: a stout trunk splits low into thick limbs that climb in a vase, with regrowth strung along their upper halves.
    const top = fy + 0.4, tp: V[] = [];
    for (let i = 0; i <= 10; i++) tp.push(axis(i === 0 ? -0.6 : ((i - 1) / 9) * top));
    wood.push({ pts: tp, r0: r0 * 1.08, r1: r0 * 0.9, rank: 0, flare: 0.5 });
    const fill = (o.fill ?? 1) * S.fill, z = H / 17, C: V = [lean[0], clear + ch * 0.45, lean[2]];
    const keep = (p: V): V => { const q = bound(p, 0.9); q[1] = Math.min(q[1], H - 0.8); return q; };
    /** A run of regrowth: a few sprays fanning from one point. */
    const tuft = (at: V, out: V, s: number, count: number) => {
      const tt = treeTone * R.r(0.85, 1.15), th = treeHue + R.r(-0.4, 0.4), n = Math.max(1, Math.round(count * fill));
      const radial = norm([at[0] - C[0], (at[1] - C[1]) * 0.6, at[2] - C[2]]);
      for (let i = 0; i < n; i++) {
        const d = norm(add(add(out, R.g3(0.6)), UP, 0.25)), size = S.card * s * R.r(0.7, 1.25);
        const p = bound(add(add(at, d, size * R.r(0.2, 0.6)), R.g3(0.4 * s)), 0.6);
        cards.push(makeCard(R, cells, p, norm(add(add(mul(d, 0.6), radial, 0.7), UP, 0.15)), d, size, tt * R.r(0.9, 1.1), th + R.r(-0.2, 0.2)));
      }
    };
    /** A long limb that leaves at an angle and turns gently skyward. */
    const run = (a: V, dir: V, L: number, turn: number): V[] => {
      const n = 8, pts: V[] = [a], wob = R.g3(0.5);
      let d = dir, p = a;
      for (let i = 1; i < n; i++) {
        d = norm(add(add(d, R.g3(0.07)), add(mul(UP, turn), wob, 0.12 * Math.sin(i * 1.3))));
        p = keep(add(p, d, L / (n - 1)));
        pts.push(p);
      }
      return pts;
    };
    const dirAt = (pts: V[], t: number) => norm(sub(along(pts, t + 0.1), along(pts, t - 0.1)));
    const off = (d: V, an: number, sp: number): V => norm(add(d, [Math.cos(an) * sp, R.r(-0.1, 0.25), Math.sin(an) * sp]));
    const twig = (a: V, d: V, L: number, r: number) => {
      const pts = run(a, d, L, 0.05);
      wood.push({ pts, r0: r, r1: r * 0.4, rank: 3 });
      tuft(pts[pts.length - 1], dirAt(pts, 0.95), R.r(0.9, 1.2), 3);
      for (let i = 0; i < 2; i++) if (R.p(0.7)) { const t = R.r(0.35, 0.85); tuft(along(pts, t), off(dirAt(pts, t), R.r(0, 6.3), 0.9), R.r(0.65, 0.95), 2); }
    };
    const branch = (a: V, d: V, L: number, r: number) => {
      const pts = run(a, d, L, 0.06);
      wood.push({ pts, r0: r, r1: r * 0.5, rank: 2 });
      const k = 2 + R.i(2), k0 = R.r(0, 6.283);
      for (let i = 0; i < k; i++) {
        const t = i === 0 ? 1 : R.r(0.5, 0.9);
        twig(along(pts, t), off(dirAt(pts, t), k0 + i * 2.4, i === 0 ? 0.25 : R.r(0.5, 0.8)), L * R.r(0.4, 0.6), r * 0.55);
      }
      for (let i = 0; i < 2; i++) { const t = R.r(0.5, 0.95); if (R.p(0.6)) tuft(along(pts, t), off(dirAt(pts, t), R.r(0, 6.3), 1.1), R.r(0.6, 0.95), 2.5); }
    };
    const rise = H - fy;
    for (let i = 0; i < nl; i++) {
      az += ((Math.PI * 2) / nl) * R.r(0.75, 1.25);
      const y = fy - R.r(0.3, 1.1) * (1 - i / Math.max(1, nl - 1)), a = axis(y);
      const spread = (W / H) * R.r(1.5, 2.2) * (i === nl - 1 ? 0.5 : 1);
      const L = rise * R.r(0.52, 0.64), r = r0 * R.r(0.68, 0.8) * (3.6 / nl) ** 0.4;
      const pts = run(a, norm([Math.cos(az) * spread, 1, Math.sin(az) * spread]), L, 0.06);
      wood.push({ pts, r0: r, r1: r * 0.68, rank: 1 });
      const k = 2 + (R.p(0.5) ? 1 : 0);
      for (let j = 0; j < k; j++) {
        const t = j === 0 ? 1 : R.r(0.55, 0.9);
        branch(along(pts, t), off(dirAt(pts, t), az + (j - 1) * 1.6 + R.r(-0.5, 0.5), j === 0 ? 0.25 : R.r(0.55, 0.9)), rise * R.r(0.28, 0.38), r * 0.72);
      }
      // Shoots that sprout straight from the cut limbs.
      for (let j = 0; j < 2; j++) {
        const t = R.r(0.55, 0.95), q = along(pts, t);
        if (q[1] > clear - 0.8 && R.p(0.6)) tuft(q, off(dirAt(pts, t), az + R.r(-1.5, 1.5), 1.3), R.r(0.6, 0.9) * z ** 0.3, 2.5);
      }
    }
    if (o.more) {
      // Shorter shoots fanning sideways from the upper limbs, so the regrowth reads as one broken crown.
      const Q = new Rng(o.seed * 7 + 3);
      for (const l of wood) {
        if (!l.rank) continue;
        const n = Math.round([0, 2, 4, 3][l.rank] * o.more + Q.r(-0.4, 0.4));
        for (let j = 0; j < n; j++) {
          const t = Q.r(l.rank === 1 ? 0.7 : 0.4, 1), at = along(l.pts, t);
          if (at[1] < clear + 1) continue;
          const an = Q.r(0, 6.283), d = norm(add(dirAt(l.pts, t), [Math.cos(an) * 1.3, Q.r(-0.2, 0.4), Math.sin(an) * 1.3]));
          const radial = norm([at[0] - C[0], (at[1] - C[1]) * 0.6, at[2] - C[2]]);
          const size = S.card * Q.r(0.65, 1.15), p = bound(add(at, d, size * Q.r(0.25, 0.8)), 0.6);
          cards.push(makeCard(Q, cells, p, norm(add(add(mul(d, 0.6), radial, 0.7), UP, 0.15)), d, size, treeTone * Q.r(0.82, 1.15), treeHue + Q.r(-0.5, 0.5), 0.15));
        }
      }
    }
  } else {
    const B = SPIRE;
    // Skipping one draw keeps the reviewed trees as they grew.
    R.next();
    const fill = S.fill * B.fill * (o.fill ?? 1);
    const rr0 = r0 * B.trunk, fork = clear * R.r(S.fork[0], S.fork[1]) * 0.95;
    const way = R.p(0.5) ? 1 : -1, tilt = S.lean * B.lean * R.r(0.5, 1.3) * (H / 11);
    const off: V = [R.r(-0.6, 0.6) * tilt, 0, way * tilt * R.r(0.5, 1)];
    const kink: V = [R.r(-0.15, 0.15), 0, R.r(-0.25, 0.25)];
    const stem = (y: number): V => { const t = Math.max(0, y) / fork, u = t < 1 ? t ** 1.2 : 1 + (t - 1) * 0.5; return add(add([0, y, 0], off, u), kink, Math.sin(Math.PI * Math.min(t, 2) * 0.8)); };
    /** Holds a point inside the room the crown has. */
    const hold = (p: V, pad: number): V => [clamp(p[0], -back + pad, front - pad), Math.min(p[1], H + 0.3 - pad * 0.5), p[2]];
    const top = H * 0.82, tp: V[] = [];
    for (let i = 0; i <= 10; i++) tp.push(stem(i === 0 ? -0.5 : ((i - 1) / 9) * top));
    wood.push({ pts: tp, r0: rr0 * 1.1, r1: rr0 * 0.22, rank: 0, flare: 0.55 });

    const half = W / 2;
    const C: V = [off[0] - B.lop * 0.4, clear + ch * 0.5, off[2] + way * B.lop * half * 0.45];
    const size = S.card * clamp((Math.max(W, ch) / 8) ** 0.5, 0.85, 1.3);
    const n = B.limbs[0] + R.i(B.limbs[1] - B.limbs[0] + 1);
    // Sprays wanted over the whole crown.
    const want = clamp(((W * W + 2 * W * ch) / 3) * 32 / (size * size) * fill, 120, 1100);
    const runs: { pts: V[]; lobe: V; w: number; from: number; tone: number; hue: number; r: number }[] = [];
    const dirAt = (pts: V[], t: number) => norm(sub(along(pts, t + 0.1), along(pts, t - 0.1)));
    let a0 = way > 0 ? Math.PI / 2 : -Math.PI / 2;
    a0 += R.r(-0.5, 0.5);
    for (let i = 0; i < n; i++) {
      const an = a0 + i * 2.4 + R.r(-0.4, 0.4);
      const u = i / Math.max(1, n - 1);
      const y = fork + (top - fork) * u * 0.8;
      const a = stem(y);
      const big = R.r(0.75, 1.05) * (1 - B.lop * 0.3);
      const lift = B.lift[0] + (B.lift[1] - B.lift[0]) * u;
      const reach = half * B.reach * big * R.r(0.8, 1.1) * (1.1 - 0.6 * u * u);
      const end = hold([C[0] + Math.cos(an) * reach, clear + ch * lift, C[2] + Math.sin(an) * reach], 1);
      const r = rr0 * R.r(0.4, 0.5) * (1 - u * 0.4);
      const outw: V = [Math.cos(an), 0, Math.sin(an)];
      const pts = curve(a, end, [outw[0] * 0.1, B.arch * R.r(0.5, 1.3), outw[2] * 0.1], 9, R, 0.07).map((p, k) => (k > 2 ? hold(p, 0.5) : p));
      wood.push({ pts, r0: r, r1: r * 0.35, rank: 1 });
      const lobe = along(pts, 0.6), lt = treeTone * R.r(0.84, 1.14), lh = treeHue + R.r(-0.7, 0.7);
      const L0 = (half * 0.5 + ch * 0.1) * big;
      runs.push({ pts, lobe, w: 3 * big, from: 0.35, tone: lt, hue: lh, r: L0 });
      const nb = Math.max(2, Math.round(15 / n)), L = L0;
      for (let j = 0; j < nb; j++) {
        const t = j === 0 ? 1 : R.r(0.4, 0.92), s0 = along(pts, t), d0 = dirAt(pts, t), ba = an + (j % 2 ? 1 : -1) * R.r(0.5, 1.6);
        const d = j === 0 ? norm(add(d0, R.g3(0.2))) : norm(add([Math.cos(ba), R.r(0.1, 0.9), Math.sin(ba)], d0, 0.7));
        const e = hold(add(s0, d, L * (j === 0 ? R.r(0.45, 0.65) : R.r(0.65, 1))), 0.8);
        e[1] = Math.max(e[1], clear + 0.9);
        const q = curve(s0, e, [0, R.r(0.02, 0.14), 0], 6, R, 0.08);
        wood.push({ pts: q, r0: r * 0.5, r1: 0.03, rank: 2 });
        const thin = R.p(B.gaps) ? 0.6 : R.r(0.85, 1.2), bt = lt * R.r(0.9, 1.1), bh = lh + R.r(-0.3, 0.3);
        runs.push({ pts: q, lobe, w: thin * 1.6, from: B.from, tone: bt, hue: bh, r: L * R.r(0.6, 0.8) });
        for (let k = 0; k < 3; k++) {
          const t2 = R.r(0.35, 0.95), s1 = along(q, t2), d1 = dirAt(q, t2);
          const d2 = norm(add(add(d1, R.g3(0.6)), UP, 0.15));
          const e2 = hold(add(s1, d2, L * R.r(0.3, 0.55)), 0.7);
          e2[1] = Math.max(e2[1], clear + 0.6);
          const tw = curve(s1, e2, [0, 0.08, 0], 4, R, 0.08);
          wood.push({ pts: tw, r0: 0.04, r1: 0.015, rank: 3 });
          runs.push({ pts: tw, lobe, w: thin * 0.6, from: 0.2, tone: bt, hue: bh, r: L * 0.45 });
        }
      }
    }
    const c = stem(top);
    for (let k = 0; k < 5; k++) {
      const e = hold(add(c, [R.r(-1, 1) * half * 0.4, R.r(0.6, 1.6) * (H - top) * 0.6, R.r(-1, 1) * half * 0.4]), 0.7);
      runs.push({ pts: [along(tp, 0.85), c, e], lobe: c, w: 0.8, from: 0.3, tone: treeTone, hue: treeHue, r: half * 0.3 });
    }
    for (const l of wood) l.dim = 0.35;
    const total = runs.reduce((s, x) => s + x.w, 0);
    for (const run of runs) {
      const cnt = Math.round((want * run.w) / total + R.r(-0.4, 0.4));
      const mid = along(run.pts, (run.from + 1.3) / 2.3);
      for (let i = 0; i < cnt; i++) {
        const t = run.from + (1 - run.from) * R.next() ** 0.8, at = along(run.pts, t), d = dirAt(run.pts, t);
        // Each bough carries a loose mass of sprays around its outer half.
        const q = R.dir(), f = run.r * R.r(0.2, 1) ** 0.6, g = norm(add(add(d, q, 0.8), UP, 0.1));
        const sz = size * R.r(0.75, 1.2) * (1.1 - 0.25 * (f / run.r));
        const raw: V = [at[0] + q[0] * f + d[0] * sz * 0.25, at[1] + q[1] * f * 0.8 + d[1] * sz * 0.25, at[2] + q[2] * f + d[2] * sz * 0.25];
        const floor = clear + sz * 0.2 + R.r(-0.2, 0.9);
        if (raw[1] < floor) { if (raw[1] < floor - 1 || R.p(0.4)) continue; raw[1] = floor + R.r(0, 0.8); }
        const p = hold(raw, sz * R.r(0.2, 0.45));
        const out = norm(sub(p, C)), lo = norm(sub(p, run.lobe)), own = norm(sub(p, mid));
        const nrm = norm(add(add(add(mul(out, 0.7), lo, 0.45), own, 0.2), R.g3(0.1)));
        cards.push(makeCard(R, cells, p, nrm, g, sz, run.tone * R.r(0.9, 1.1), run.hue + R.r(-0.2, 0.2), 0.3));
      }
    }
  }
  // Shuffle so coarser levels keep an even sample.
  for (let i = cards.length - 1; i > 0; i--) { const j = R.i(i + 1); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  const seeds = wood.map(() => R.next());
  const lods = LEVELS.map((L, li): [Mesh, Mesh] => {
    const wm = new Mesh(), lm = new Mesh();
    wood.forEach((l, i) => {
      // Pruned trees show their branches from afar.
      const rank = o.form === 'mahogany' && li === 2 && l.rank === 2 ? 1 : o.form === 'mahogany' && li === 1 && l.rank === 3 ? 2 : l.rank;
      if (L.sides[rank]) tube(wm, l, L.sides[rank], Math.min(L.keep[rank], l.pts.length), H, barkTone, seeds[i]);
    });
    const count = Math.ceil(cards.length * L.share);
    for (let i = 0; i < count; i++) card(lm, cards[i], L.scale, L.fold, H);
    return [wm, lm];
  });
  let radius = 0;
  for (const c of cards) radius = Math.max(radius, Math.hypot(c.p[0], c.p[2]) + c.size * 0.4);
  return { lods, blobs: cards.map((c) => ({ p: c.p, r: c.size * 0.4 })), height: H, radius };
}
