// The two-layer branching canopy. Each layer repeats one identical panel eight times; the inner layer is turned half a panel.
// Members run mostly outward, stepping sideways in short diagonal jogs, and end in open straight tips. Fine hoop cables tie them.
import { rng, type Surface } from '../_kit/kit';
import { sf } from './look';
import { polar, type Emit, type P3 } from './mesh';
import { flare, SHAPES, type TreeShape } from './shape';
import type { TreeClass } from './sites';

type Q = [number, number];
/** One kinked member in (panel fraction, flare t). */
interface Limb { pts: Q[]; g: number; tip: boolean }

/** Length of the canopy meridian and the flare t at a fraction of it. */
function meridian(s: TreeShape) {
  const n = 60, acc = [0];
  for (let i = 1; i <= n; i++) { const a = flare(s, (i - 1) / n), b = flare(s, i / n); acc.push(acc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = acc[n];
  const tAt = (f: number) => {
    if (f >= 1) return f;
    const d = Math.max(0, f) * len;
    let i = 1; while (i < n && acc[i] < d) i++;
    return (i - 1 + (d - acc[i - 1]) / (acc[i] - acc[i - 1])) / n;
  };
  const fAt = (t: number) => { const x = Math.min(1, Math.max(0, t)) * n, i = Math.min(n - 1, Math.floor(x)); return (acc[i] + (acc[i + 1] - acc[i]) * (x - i)) / len; };
  /** Panel width in metres at fraction f. */
  const span = (f: number) => (flare(s, Math.min(1, f))[0] * Math.PI) / 4;
  return { len, tAt, fAt, span };
}

interface Spec { roots: number; tips: number; seg: number; jog: number; ties: number; f0: number; seed: string }

/** Grow one panel: `roots` members fanning into `tips` open ends. */
function grow(s: TreeShape, o: Spec): Limb[] {
  const R = rng(o.seed), M = meridian(s), out: Limb[] = [];
  const lanes: { lane: number; pts: Q[] }[] = [];
  const step = o.seg / M.len;
  // Sideways shift, in panel fraction, of a jog that rises df at f.
  const side = (f: number, df: number, k: number) => (k * df * M.len) / M.span(f);
  const run = (a: number, f: number, l: number, r: number, g: number) => {
    const pts: Q[] = [[a, f]];
    const n = r - l, mid = (l + r) / 2 / o.tips, half = n / 2 / o.tips;
    let dir = R() < 0.5 ? -1 : 1;
    // Where this member divides.
    // Members divide early, so that the middle of the canopy is already full.
    const share = (n - 1) / Math.max(1, o.tips / o.roots - 1);
    const split = n > 1 ? Math.min(0.74, Math.max(f + step * 0.8, o.f0 + 0.1 + (0.5 - o.f0 * 0.6) * (1 - share) + (R() - 0.5) * 0.14)) : 0.94 + 0.09 * R();
    while (f < split - 1e-4) {
      const df = Math.min(split - f, step * (0.7 + 0.6 * R()));
      const f1 = split - f - df < step * 0.5 ? split : f + df;
      const jog = R() < o.jog;
      // A child leaves its parent on a diagonal, then runs straight outward.
      let a1 = a + (mid - a) * (pts.length === 1 && g > 0 ? 0.75 : 0.2);
      if (jog) {
        const want = a + (mid - a) * 0.5 + dir * side(f1, f1 - f, 0.35 + 0.35 * R());
        a1 = Math.max(mid - half * 1.15, Math.min(mid + half * 1.15, want));
        if (Math.abs(a1 - a) < half * 0.3) { dir = -dir; a1 = a + dir * side(f1, f1 - f, 0.5); }
        if (R() < 0.8) dir = -dir;
      }
      a = a1; f = f1; pts.push([a, f]);
    }
    out.push({ pts, g, tip: n === 1 });
    lanes.push({ lane: (l + r) / 2, pts });
    if (n > 1) {
      const c = l + Math.max(1, Math.min(n - 1, Math.round(n * (0.35 + 0.3 * R()))));
      run(a, f, l, c, g + 1); run(a, f, c, r, g + 1);
    }
  };
  for (let i = 0; i < o.roots; i++) {
    const l = Math.round((i * o.tips) / o.roots), r = Math.round(((i + 1) * o.tips) / o.roots);
    run((i + 0.5) / o.roots, o.f0, l, r, 0);
  }
  // Diagonal ties from a joint to a later joint of the neighbouring member.
  const knots = lanes.flatMap((L) => L.pts.slice(1, -1).map((p) => ({ p, lane: L.lane })));
  for (const k of knots) {
    if (k.p[1] < 0.2 || k.p[1] > 0.88 || R() > o.ties) continue;
    let best: Q | null = null, bd = 1e9;
    const sg = R() < 0.5 ? -1 : 1;
    for (const m of knots) for (const w of [-1, 0, 1]) {
      if (m.lane === k.lane && w === 0) continue;
      const df = m.p[1] - k.p[1], da = (m.p[0] + w - k.p[0]) * sg;
      if (df < step * 0.3 || df > step * 1.5 || da <= 0) continue;
      const slope = (da * M.span(m.p[1])) / (df * M.len);
      if (slope < 0.35 || slope > 1.1) continue;
      const d = df + da;
      if (d < bd) { bd = d; best = [m.p[0] + w, m.p[1]]; }
    }
    if (best) out.push({ pts: [k.p, best], g: 4, tip: false });
  }
  return out.map((m) => ({ ...m, pts: m.pts.map(([a, f]): Q => [a, M.tAt(f)]) }));
}

export const ROOTS: Record<number, number> = { 25: 2, 30: 2, 37: 2, 42: 3, 50: 3 };
/** Open tips per panel in the outer and inner layer. */
const TIPS: Record<number, [number, number]> = { 25: [7, 5], 30: [8, 6], 37: [9, 7], 42: [10, 7], 50: [12, 8] };

/** Canopy point. `lift` raises the inner layer above the outer one. */
export function canopyPoint(s: TreeShape, a: number, t: number, lift = 0): P3 {
  const [r, y] = flare(s, Math.min(1, Math.max(0, t)));
  const over = Math.max(0, t - 1) * s.R * 1.4;
  return polar(r - lift * (1 - t) + over, a, y + lift * (0.3 + t) + over * 0.3);
}
const hint = (p: P3): P3 => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, -1, p[2] / l]; };
const hint2 = (p: P3): P3 => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l - (p[2] / l) * 1.6, -0.3, p[2] / l + (p[0] / l) * 1.6]; };

const nets = new Map<string, Limb[]>();
function net(cls: number, layer: 0 | 1, detail: number): Limb[] {
  const key = `${cls}:${layer}:${detail}`;
  let n = nets.get(key);
  if (!n) {
    const s = SHAPES[cls as TreeClass], sc = 0.8 + 0.2 * (s.R / 17.6), [o, i] = TIPS[cls];
    const spec: Spec = layer === 0
      ? { roots: ROOTS[cls], tips: detail === 2 ? Math.ceil(o * 0.5) : o, seg: (detail === 2 ? 3.8 : 2.5) * sc, jog: 0.55, ties: detail === 2 ? 0.3 : detail === 1 ? 0.3 : 0.45, f0: 0, seed: `o${cls}` }
      : { roots: 2, tips: detail === 1 ? Math.ceil(i * 0.6) : i, seg: 2.8 * sc, jog: 0.6, ties: detail === 1 ? 0.15 : 0.35, f0: 0.18, seed: `i${cls}` };
    nets.set(key, (n = grow(s, spec)));
  }
  return n;
}
const liftAt = (s: TreeShape, q: number) => 0.9 * (s.R / 17.6) * Math.sin(Math.PI * Math.min(1, q * 1.05));
const angle = (rot: number, k: number, layer: number, a: number) => rot + ((k + layer * 0.5 + a) / 8) * Math.PI * 2;
const place = (s: TreeShape, m: Limb, rot: number, k: number, layer: number) =>
  m.pts.map(([a, q]) => canopyPoint(s, angle(rot, k, layer, a), q, layer ? liftAt(s, q) : 0));
const width = (s: TreeShape, detail: number) => (detail === 2 ? 0.38 : detail === 1 ? 0.17 : 0.135) * (0.8 + 0.2 * (s.R / 17.6));
const taper = (g: number) => Math.max(0.8, 1.45 - 0.2 * g);

let hs: Surface | undefined;
const hoopS = () => (hs ??= sf('branch', { color: 0x9c989a, roughness: 0.6, metalness: 0, grime: 0, bake: false }));

/** Hoop cables at even spacing along the meridian. */
function hoops(e: Emit, s: TreeShape, gap: number, seg: number, w: number, off = 0, f0 = 0.12) {
  const M = meridian(s), n = Math.round((0.8 * M.len) / gap);
  e.use(hoopS());
  for (let i = 0; i < n; i++) {
    const q = M.tAt(f0 + ((0.92 - f0) * (i + off)) / n), [r, y] = flare(s, q);
    e.rev([[r - w * 0.4, y - w * 0.5, q, 0.2], [r + w * 0.4, y + w * 0.5, q, 0.2]], seg);
  }
}

/** detail: 0 full, 1 reduced, 2 distant. Returns points suitable for lamps. */
export function buildCanopy(e: Emit, R: () => number, s: TreeShape, cls: number, rot: number, detail: number): P3[] {
  const w0 = width(s, detail), lamps: P3[] = [];
  e.shell = true;
  for (const layer of (detail === 2 ? [0] : [0, 1]) as (0 | 1)[]) {
    const L = net(cls, layer, detail), k0 = layer ? 0.88 : 1;
    for (let k = 0; k < 8; k++) for (const m of L) {
      const pts = place(s, m, rot, k, layer);
      if (pts[pts.length - 1][1] < s.plant - 0.5) continue;
      const t0 = m.pts[0][1], t1 = m.pts[m.pts.length - 1][1];
      const w = w0 * taper(m.g) * (layer ? 0.85 : 1);
      e.ao = 0.8 + 0.2 * Math.min(1, t0 * 2);
      // Crossed strips keep the main limbs thick from every side; the rest lie in the shell or lean across it.
      const sides = detail === 0 && (layer === 0 ? m.g < 4 && !m.tip : m.g === 0) ? 2 : 1, th = sides === 1 && detail < 2 ? 1.25 : 1;
      const lean = (k + m.g + (m.tip ? 1 : 0)) % 2 ? hint : hint2;
      e.k = k0 * (0.9 + 0.2 * R());
      e.member(pts, w * th, w * th * (m.tip ? 0.85 : 0.95), sides, Math.max(0.02, t0), t1, sides > 1 ? hint : lean, 0.85 + 0.3 * R());
      if (detail < 2 && m.tip && R() < (detail === 0 ? 0.45 : 0.5)) lamps.push(pts[pts.length - 1]);
      else if (detail === 0 && m.g === 4 && R() < 0.3) lamps.push(pts[0]);
    }
  }
  e.k = 1; e.ao = 1; e.shell = false;
  if (detail < 2) hoops(e, s, detail === 0 ? 1.5 : 2.6, detail === 0 ? 32 : 16, 0.04);
  return lamps;
}

/** Extra structure for the higher tiers: round sections on the members, struts between the layers and a second set of hoops. */
export function canopyExtras(e: Emit, R: () => number, s: TreeShape, cls: number, rot: number, ultra: boolean): P3[] {
  const w0 = width(s, 0), lamps: P3[] = [];
  e.shell = true;
  const layer = ultra ? 1 : 0;
  for (let k = 0; k < 8; k++) for (const m of net(cls, layer, 0)) {
    const t0 = m.pts[0][1], [a, q] = m.pts[m.pts.length - 1];
    const pts = place(s, m, rot, k, layer);
    if (pts[pts.length - 1][1] < s.plant - 0.5) continue;
    const w = w0 * taper(m.g) * (layer ? 0.85 : 1);
    if (m.g < 2) e.member(pts, w * 1.1, w * (m.tip ? 0.9 : 1.05), 3, Math.max(0.02, t0), q, hint);
    else e.member(pts, w * 1.2, w * 1.1, 1, Math.max(0.02, t0), q, (k + m.g + (m.tip ? 1 : 0)) % 2 ? hint2 : hint);
    if (!m.tip && q > 0.3 && q < 0.85) {
      const an = angle(rot, k, layer, a);
      if (!layer) e.member([canopyPoint(s, an, q), canopyPoint(s, an, q, liftAt(s, q))], w0 * 0.6, w0 * 0.6, 2, q, q, hint2);
      if (R() < 0.25) lamps.push(pts[pts.length - 1]);
    }
  }
  e.shell = false;
  if (ultra) hoops(e, s, 1.5, 48, 0.03, 0.5, 0.3);
  return lamps;
}
