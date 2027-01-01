// Branch skeletons and foliage clump sites.
import { Rng, clamp01, cross, len, madd, norm, sub, type V3 } from '../../core/build';

export interface Branch {
  pts: V3[];
  r: number[];
  level: number;
  parent: Branch | null;
  at: number;
  dist: number[];
  bend: number[];
  osc: number[];
  phase: number;
  /** Green fern cover on the upper side, 0..1. */
  moss: number;
  /** Aerial or surface root: anchored, no wind. */
  root: boolean;
  /** Keep even at far LODs. */
  major: boolean;
  /** Foliage anchor only; no wood is drawn. */
  hidden?: boolean;
}

export interface Clump {
  c: V3;
  rx: number;
  ry: number;
  /** Direction the supporting branch was heading. */
  dir: V3;
  b: Branch;
  i: number;
  tone: V3;
  outer: number;
  weight: number;
  alt: boolean;
  /** Hanging strand: cards run downward from `c` over `len` metres. */
  strand?: number;
}

export const TAU = Math.PI * 2;
/** Unit vector at azimuth `a` (radians from +X toward +Z) and elevation `e`. */
export const dirAE = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];

/** Cubic path with kinks; leaves `a` along d0 and reaches `b` along d1. */
export function limbPath(r: Rng, a: V3, b: V3, d0: V3, d1: V3, n: number, kink: number, k0 = 0.4, k1 = 0.4): V3[] {
  const L = len(sub(b, a)), ax = norm(sub(b, a));
  const c0 = madd(a, d0, L * k0), c1 = madd(b, d1, -L * k1);
  const side = norm(cross(ax, [0.013, 1, 0.021])), up = cross(side, ax);
  let ox = 0, oy = 0;
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    const p: V3 = [0, 1, 2].map((k) => w0 * a[k] + w1 * c0[k] + w2 * c1[k] + w3 * b[k]) as V3;
    if (i > 0 && i < n) {
      ox = ox * 0.75 + r.gauss() * kink * L * 0.8; oy = oy * 0.75 + r.gauss() * kink * L * 0.5;
      const f = Math.sin(t * Math.PI);
      out.push(madd(madd(p, side, ox * f), up, oy * f));
    } else out.push(p);
  }
  return out;
}

export function tangent(b: Branch, i: number): V3 {
  return norm(sub(b.pts[Math.min(b.pts.length - 1, i + 1)], b.pts[Math.max(0, i - 1)]));
}

export class Grower {
  branches: Branch[] = [];
  clumps: Clump[] = [];
  constructor(readonly r: Rng) {}
  get trunk() { return this.branches[0]; }

  add(pts: V3[], r0: number, r1: number, parent: Branch | null = null, at = 0, o: { taper?: number; root?: boolean; major?: boolean; level?: number } = {}): Branch {
    const n = pts.length, taper = o.taper ?? 0.8;
    const b: Branch = {
      pts, r: pts.map((_, i) => r0 + (r1 - r0) * Math.pow(i / (n - 1), taper)), level: o.level ?? (parent ? parent.level + 1 : 0),
      parent, at, dist: [parent ? parent.dist[at] : 0], bend: [], osc: [], phase: 0, moss: 0, root: !!o.root, major: o.major ?? false,
    };
    for (let i = 1; i < n; i++) b.dist.push(b.dist[i - 1] + len(sub(pts[i], pts[i - 1])));
    this.branches.push(b);
    return b;
  }

  /** Nearest point on a branch, preferring points below and inward of the target. */
  nearest(bs: Branch[], p: V3, lo = 0.25, hi = 1, upBias = 0.5): [Branch, number] {
    let best = Infinity, bb = bs[0], bi = 0;
    const pr = Math.hypot(p[0], p[2]);
    for (const b of bs) {
      const n = b.pts.length - 1;
      for (let i = Math.ceil(lo * n); i <= Math.floor(hi * n); i++) {
        const q = b.pts[i];
        const cost = len(sub(q, p)) + Math.max(0, q[1] - p[1]) * upBias + Math.max(0, Math.hypot(q[0], q[2]) - pr) * 1.2 + (b.level > 1 ? 0.3 : 0);
        if (cost < best) { best = cost; bb = b; bi = i; }
      }
    }
    return [bb, bi];
  }

  clump(b: Branch, i: number, c: V3, rx: number, ry: number, outer: number, o: Partial<Clump> = {}) {
    // Tone varies smoothly over a few metres so neighbouring clumps form one mass.
    const r = this.r, w = Math.sin(c[0] * 0.7 + c[1] * 0.5 + 1.3) + Math.sin(c[2] * 0.8 - c[1] * 0.6 + c[0] * 0.3);
    const v = 1 + w * 0.06 + r.gauss() * 0.05, h = Math.sin(c[2] * 0.5 + c[0] * 0.4 + 4) * 0.07 + r.gauss() * 0.04;
    this.clumps.push({ c, rx, ry, dir: tangent(b, i), b, i, outer, weight: 1, alt: false, tone: [v * (1 + h), v, v * (1 - h)], ...o });
  }

  /**
   * Wind weights accumulate along the path from the ground, so every joint matches its parent.
   * Oscillation starts once the branch is thinner than `flexR`; each such subtree shares one phase.
   */
  finish(stiff: number, flexR: number, oscLen: number) {
    let maxD = 1;
    for (const b of this.branches) if (!b.root) maxD = Math.max(maxD, b.dist[b.dist.length - 1]);
    maxD = Math.max(1, maxD - stiff);
    for (const b of this.branches) {
      const p = b.parent;
      const o0 = p ? p.osc[b.at] : 0;
      let o = o0;
      const moves = !b.root && b.level > 0;
      if (p) b.phase = o0 > 0 ? p.phase : this.r.next();
      for (let i = 0; i < b.pts.length; i++) {
        if (i > 0 && moves && (o > 0 || b.r[i] < flexR)) o += ((b.dist[i] - b.dist[i - 1]) / oscLen) * (0.5 + 0.5 * clamp01(1 - b.r[i] / flexR));
        b.osc.push(b.root ? o0 * Math.max(0, 1 - (i / (b.pts.length - 1)) * 3) : clamp01(o));
        const w = 0.15 * clamp01(b.dist[i] / (maxD + stiff)) + 0.85 * clamp01((b.dist[i] - stiff) / maxD);
        b.bend.push(b.root ? (p ? p.bend[b.at] * (1 - i / (b.pts.length - 1)) : 0) : i === 0 && p ? p.bend[b.at] : w);
      }
    }
    return this;
  }
}
