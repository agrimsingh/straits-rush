// Pure shape model of both conservatory shells, their arches and the drive-through passage.
import { pointInRing, type Vec2, type Vec3 } from '../_kit/meta';
import { BRANCH, CANOPY, CF_RING, FD_RING, GARDENS, RETAIL_A, RETAIL_B, TRACK_CLEAR } from './site';

export type P2 = [number, number];
export const ORIGIN: Vec3 = [1360, 4, -130];
/** World x/z to local x/z. */
export const W = (x: number, z: number): P2 => [x - ORIGIN[0], z - ORIGIN[2]];
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const sat = (x: number) => Math.min(1, Math.max(0, x));
export const sstep = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mix2 = (a: Vec2, b: Vec2, t: number): P2 => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

export class Polyline {
  readonly cum: number[] = [0];
  readonly length: number;
  constructor(readonly pts: readonly Vec2[]) {
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + dist(pts[i - 1], pts[i]));
    this.length = this.cum[this.cum.length - 1];
  }
  private seg(s: number) {
    let lo = 0, hi = this.pts.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  at(s: number): P2 {
    s = Math.min(this.length, Math.max(0, s));
    const i = this.seg(s);
    return mix2(this.pts[i], this.pts[i + 1], (s - this.cum[i]) / (this.cum[i + 1] - this.cum[i] || 1));
  }
  dir(s: number): P2 {
    const a = this.at(s - 1.5), b = this.at(s + 1.5), l = dist(a, b) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  /** Distance from (x,z) and arc length of the closest point. */
  locate(x: number, z: number): { d: number; s: number } {
    let best = Infinity, bs = 0;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1));
      const d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2;
      if (d < best) { best = d; bs = this.cum[i] + t * (this.cum[i + 1] - this.cum[i]); }
    }
    return { d: Math.sqrt(best), s: bs };
  }
  slice(s0: number, s1: number, step: number): P2[] {
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    return Array.from({ length: n + 1 }, (_, i) => this.at(mix(s0, s1, i / n)));
  }
}

/** Centripetal-ish Catmull-Rom through points. */
export function smoothPath(pts: Vec2[], per = 12): P2[] {
  const out: P2[] = [];
  const g = (i: number): Vec2 => i < 0 ? mix2(pts[0], pts[1], -1) : i >= pts.length ? mix2(pts[pts.length - 1], pts[pts.length - 2], -1) : pts[i];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (j: 0 | 1) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}

// ---------------- passage ----------------
/** Set once a track adopts the branch; until then the passage stays unlit and unmarked. */
export const BRANCH_LIVE = false;
/** Proposed supertree-loop branch through the east side of Cloud Forest, in travel direction (north → south). */
export const PASSAGE = new Polyline(BRANCH.map(([x, z]) => [x, z] as P2));
/** Height of the compiled race deck along the passage. */
export function deckY(s: number) {
  const c = PASSAGE.cum;
  let i = 0; while (i < c.length - 2 && c[i + 1] < s) i++;
  return mix(BRANCH[i][2], BRANCH[i + 1][2], sat((s - c[i]) / (c[i + 1] - c[i] || 1)));
}
/** Clear half width and headroom of the drive lane. */
export const LANE_HALF = 5;
export const LANE_CLEAR = 6;
/** Inner half width and crown of the arched glass tube. */
export const TUBE_HALF = 6.3;
export const TUBE_H = 9.4;
/** Nothing solid stands within this distance of the passage centreline below this height. */
export const KEEP_HALF = 8.4;
export const KEEP_H = 11.5;

export const TRACK = new Polyline(TRACK_CLEAR);
/** The compiled road is up to 10 m in half width. */
export const TRACK_KEEP = 12.5;

// ---------------- canopy layout ----------------
// Trim the southern tail so it stays out of the planned road.
export const CANOPY_RING: Vec2[] = CANOPY.map(([x, z]) => (z > W(0, -44)[1] ? [x + 1.5, W(0, -44)[1]] as Vec2 : [x, z] as Vec2));

// Canopy ribbon centrelines (world) and widths; several overlapping strips like the real roof.
export const RIBBONS: { pts: P2[]; w: number; y: number; band?: number; over?: boolean }[] = [
  { pts: [W(1395, -152), W(1391, -140), W(1376, -122), W(1352, -108), W(1320, -106)], w: 7.5, y: 10.6, band: 0.42 },
  { pts: [W(1396, -144), W(1390, -128), W(1372, -110), W(1348, -101), W(1330, -94), W(1318, -76)], w: 9, y: 10.0, band: 0.55 },
  { pts: [W(1390, -150), W(1383, -138), W(1381, -115), W(1376, -95), W(1383, -72), W(1381, -45)], w: 8, y: 9.5, band: 0.5 },
  { pts: [W(1395, -128), W(1388, -105), W(1391, -82), W(1408, -57)], w: 6, y: 9.0, band: 0.3 },
  { pts: [W(1398, -140), W(1384, -130), W(1365, -123), W(1345, -114)], w: 7, y: 9.0 },
  { pts: [W(1386, -112), W(1360, -104), W(1336, -99), W(1324, -80)], w: 7, y: 9.2 },
  { pts: [W(1400, -133), W(1392, -112), W(1386, -90), W(1385, -62)], w: 6, y: 8.8 },
  // The slatted roof runs right up to the glazing over both entrances.
  { pts: [W(1384, -147), W(1376, -137), W(1366, -129), W(1354, -123), W(1342, -117)], w: 15, y: 8.3, band: 0.7, over: true },
  { pts: [W(1397, -128), W(1396, -110), W(1397, -94), W(1401, -78), W(1406, -66)], w: 14, y: 8.3, over: true },
];
const ROOFS = RIBBONS.filter((r) => !r.over).map((r) => ({ L: new Polyline(smoothPath(r.pts, 6)), w: r.w * 0.35 }));
/** Walkway between the two conservatories. */
export const WALK = new Polyline([W(1382, -198), W(1391, -170), W(1392, -150), W(1386, -128), W(1383, -110), W(1383, -90), W(1384, -70), W(1384, -50), W(1380, -28)]);

// ---------------- shells ----------------
interface DomeSpec {
  id: 'fd' | 'cf';
  ring: Vec2[];
  /** Split points of the outline and knots [east, mid, west] of the ribbed zone on each arc. */
  endE: Vec2; endW: Vec2; south: [Vec2, Vec2, Vec2]; north: [Vec2, Vec2, Vec2];
  ribs: number;
  /** Glazing crown height. */
  H: number;
  /** Apex position along the chord, 0 = south foot. */
  a: number;
  pS: number; eS: number; pN: number; eN: number;
  /** One mound over the whole length: peak location (0 east tip .. 1 west tip) and superellipse exponents [p, e] per side. */
  peak: number; mE: [number, number]; mW: [number, number];
  /** Outward lean of the outermost arches in metres per metre of height. */
  lean: number;
  /** How the lean grows from the middle arch outward; below 1 the inner arches already rake. */
  fan: number;
  /** Share of the glazing height that must remain under the crown of a leaning arch. */
  hold: number;
  base: number; standoff: number; back: number; gap: number; depth: number;
}

export interface Chord { s: P2; n: P2; d: P2; L: number; h: number }

export function profile(t: number, a: number, pS: number, eS: number, pN: number, eN: number) {
  if (t <= 0 || t >= 1) return 0;
  return t < a ? Math.pow(1 - Math.pow((a - t) / a, pS), eS) : Math.pow(1 - Math.pow((t - a) / (1 - a), pN), eN);
}

export interface Arch {
  i: number;
  c: Chord;
  /** Sideways shift of the arch plane per metre of height, along (-d.z, d.x). */
  lean: number;
  /** Section scale; end arches are slimmer. */
  k: number;
  /** Stations along the arch: plan offset from c.s, height of centreline, half depth. */
  pts: { s: number; y: number; hd: number; t: number; gapS: number; gapY: number }[];
}

export class Dome {
  readonly south: Polyline; readonly north: Polyline;
  private ks: number[]; private kn: number[];
  readonly capE: number; readonly capW: number;
  readonly ring: Vec2[];
  arches: Arch[] = [];
  private table: Chord[] = [];
  private readonly b0: number; private readonly b1: number;
  private static GS = 72;
  private gx = 0; private gz = 0; private gs = 1;
  /** Optional keep-clear corridor. */
  keep?: Polyline;

  constructor(readonly spec: DomeSpec, keep?: Polyline) {
    this.keep = keep;
    this.ring = spec.ring;
    const n = this.ring.length;
    const idx = (p: Vec2) => this.ring.reduce((bi, q, i) => (dist(q, p) < dist(this.ring[bi], p) ? i : bi), 0);
    const e = idx(spec.endE), w = idx(spec.endW);
    const walk = (st: number) => { const o: Vec2[] = []; for (let i = e; ; i = (i + st + n) % n) { o.push(this.ring[i]); if (i === w) break; } return new Polyline(o); };
    const A = walk(1), B = walk(-1);
    const avg = (l: Polyline) => l.pts.reduce((s, p) => s + p[1], 0) / l.pts.length;
    [this.south, this.north] = avg(A) > avg(B) ? [A, B] : [B, A];
    this.ks = spec.south.map(([x, z]) => this.south.locate(x, z).s);
    this.kn = spec.north.map(([x, z]) => this.north.locate(x, z).s);
    this.bays = spec.ribs - 1;
    // Express end caps in bay units.
    this.capE = 1.6; this.capW = 1.6;
    this.b0 = -this.capE; this.b1 = this.bays + this.capW;
    // Longitudinal coordinate: distance travelled by the crown line.
    const N = 240;
    this.along = [0];
    let prev = this.crownAt(this.b0);
    for (let i = 1; i <= N; i++) { const q = this.crownAt(mix(this.b0, this.b1, i / N)); this.along.push(this.along[i - 1] + dist(prev, q)); prev = q; }
    for (let i = 0; i <= N; i++) this.table.push(this.makeChord(mix(this.b0, this.b1, i / N)));
    // One even fan: the lean grows steadily outward and stops where the outermost crown would leave the glazing.
    const side = (i: number) => (i / this.bays) * 2 - 1;
    const limit = [0, 1].map((h) => {
      let m = spec.lean;
      for (let i = 0; i < spec.ribs; i++) {
        const r = side(i), w = Math.pow(Math.abs(r), spec.fan);
        if ((r > 0 ? 1 : 0) !== h || w < 0.05) continue;
        m = Math.min(m, this.maxLean(i) / w);
      }
      return m;
    });
    // North feet stand clear of the glazing over the promenade, as far as the road and the canopy allow.
    const stand = Array.from({ length: spec.ribs }, (_, i) => {
      const c = this.makeChord(i);
      const free = (s: number) => {
        const x = c.s[0] + c.d[0] * s, z = c.s[1] + c.d[1] * s;
        return TRACK.locate(x, z).d > TRACK_KEEP + 0.7 && WALK.locate(x, z).d > 4.5 && ROOFS.every((r) => r.L.locate(x, z).d > r.w + 2);
      };
      let v = spec.standoff;
      while (v > 4 && !free(c.L + v)) v -= 0.25;
      return v;
    });
    // Neighbouring feet line up.
    const raw = [...stand];
    for (let i = 0; i < stand.length; i++) for (let j = 0; j < raw.length; j++) stand[i] = Math.min(stand[i], Math.max(raw[j], 5) + 2 * Math.abs(i - j));
    for (let i = 0; i < spec.ribs; i++) { const r = side(i); this.arches.push(this.makeArch(i, limit[r > 0 ? 1 : 0] * Math.sign(r) * Math.pow(Math.abs(r), spec.fan), stand[i])); }
  }
  readonly bays: number;
  private along: number[] = [];
  private crownAt(b: number): P2 {
    return mix2(this.south.at(this.arc(this.ks, this.south.length, b)), this.north.at(this.arc(this.kn, this.north.length, b)), this.spec.a);
  }
  get range(): [number, number] { return [this.b0, this.b1]; }

  private arc(k: number[], total: number, b: number) {
    const r = b / this.bays;
    // Quadratic through the three knots inside the ribbed zone; caps continue at a matching pace.
    const skew = 4 * (k[1] - (k[0] + k[2]) / 2), span = k[2] - k[0];
    const cap = (len: number, rate: number, c: number) => { const m = Math.min(rate, 2.5 * len); return (m - len) * c * (1 - c) * (1 - c) + len * (c * c * (3 - 2 * c) + c * (1 - c) * (1 - c)); };
    if (r < 0) { const c = -b / this.capE; return k[0] - cap(k[0], ((span + skew) / this.bays) * this.capE, c); }
    if (r > 1) { const c = (b - this.bays) / this.capW; return k[2] + cap(total - k[2], ((span - skew) / this.bays) * this.capW, c); }
    return mix(k[0], k[2], r) + skew * r * (1 - r);
  }
  env(b: number): number {
    const { peak, mE, mW } = this.spec, A = this.along, n = A.length - 1;
    const f = sat((b - this.b0) / (this.b1 - this.b0)) * n, i = Math.min(n - 1, Math.floor(f));
    const u = mix(A[i], A[i + 1], f - i) / A[n];
    const q = sat(u < peak ? (peak - u) / peak : (u - peak) / (1 - peak)), [p, e] = u < peak ? mE : mW;
    return Math.pow(Math.max(0, 1 - Math.pow(q, p)), e);
  }
  makeChord(b: number): Chord {
    const s = this.south.at(this.arc(this.ks, this.south.length, b));
    const n = this.north.at(this.arc(this.kn, this.north.length, b));
    const L = Math.max(0.01, dist(s, n));
    const d: P2 = [(n[0] - s[0]) / L, (n[1] - s[1]) / L];
    const h = (this.spec.H - this.spec.base) * Math.min(this.env(b), Math.pow(sat(L / 40), 0.75));
    return { s, n, d, L, h };
  }
  chord(b: number): Chord {
    const f = sat((b - this.b0) / (this.b1 - this.b0)) * (this.table.length - 1);
    const i = Math.min(this.table.length - 2, Math.floor(f)), t = f - i, A = this.table[i], B = this.table[i + 1];
    const s = mix2(A.s, B.s, t), n = mix2(A.n, B.n, t), L = Math.max(0.01, dist(s, n));
    return { s, n, L, d: [(n[0] - s[0]) / L, (n[1] - s[1]) / L], h: mix(A.h, B.h, t) };
  }
  prof(t: number) { const s = this.spec; return profile(t, s.a, s.pS, s.eS, s.pN, s.eN); }
  yOn(c: Chord, t: number) { return this.spec.base * sat(c.h / 6 + 0.3) + c.h * this.prof(t); }
  on(c: Chord, s: number, y: number): [number, number, number] { return [c.s[0] + c.d[0] * s, y, c.s[1] + c.d[1] * s]; }
  at(b: number, t: number) { const c = this.chord(b); return this.on(c, t * c.L, this.yOn(c, t)); }

  private grid?: Float32Array;
  /** Approximate glazing height above a plan point (0 outside). */
  heightAt(x: number, z: number): number {
    const N = 96, G = Dome.GS;
    if (!this.grid) {
      const xs = this.ring.map((p) => p[0]), zs = this.ring.map((p) => p[1]);
      this.gx = Math.min(...xs); this.gz = Math.min(...zs);
      this.gs = (Math.max(Math.max(...xs) - this.gx, Math.max(...zs) - this.gz) + 1) / (G - 1);
      const g = (this.grid = new Float32Array(G * G));
      const rows: [number, number, number][][] = [];
      for (let i = 0; i <= N; i++) { const c = this.chord(mix(this.b0, this.b1, i / N)); rows.push(Array.from({ length: 49 }, (_, j) => this.on(c, (j / 48) * c.L, this.yOn(c, j / 48)))); }
      const fill = (A: number[], B: number[], C: number[]) => {
        const ax = (A[0] - this.gx) / this.gs, az = (A[2] - this.gz) / this.gs, bx = (B[0] - this.gx) / this.gs, bz = (B[2] - this.gz) / this.gs, cx = (C[0] - this.gx) / this.gs, cz = (C[2] - this.gz) / this.gs;
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(den) < 1e-9) return;
        for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= Math.min(G - 1, Math.ceil(Math.max(az, bz, cz))); j++)
          for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(G - 1, Math.ceil(Math.max(ax, bx, cx))); i++) {
            const u = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / den, v = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / den, w = 1 - u - v;
            if (u >= -1e-4 && v >= -1e-4 && w >= -1e-4) g[j * G + i] = u * A[1] + v * B[1] + w * C[1];
          }
      };
      for (let i = 0; i < N; i++) for (let j = 0; j < 48; j++) { fill(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1]); fill(rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]); }
    }
    const fx = (x - this.gx) / this.gs, fz = (z - this.gz) / this.gs;
    if (fx < 0 || fz < 0 || fx >= G - 1 || fz >= G - 1) return 0;
    const i = Math.floor(fx), j = Math.floor(fz), g = this.grid, u = fx - i;
    return mix(mix(g[j * G + i], g[j * G + i + 1], u), mix(g[(j + 1) * G + i], g[(j + 1) * G + i + 1], u), fz - j);
  }

  /** Point on an arch's leaning plane. */
  onArch(a: { c: Chord; lean: number }, s: number, y: number): [number, number, number] {
    const c = a.c, o = a.lean * Math.max(0, y);
    return [c.s[0] + c.d[0] * s - c.d[1] * o, y, c.s[1] + c.d[1] * s + c.d[0] * o];
  }
  private blocked(a: Arch, s: number, y: number) {
    if (!this.keep || y >= KEEP_H) return false;
    const p = this.onArch(a, s, y);
    return this.keep.locate(p[0], p[2]).d < KEEP_HALF;
  }

  private outward(i: number, c: Chord) {
    // (-d.z, d.x) points west or east depending on the chord.
    const nb = this.makeChord(i < this.bays ? i + 1 : i - 1);
    return Math.sign(((nb.n[0] - c.n[0]) * -c.d[1] + (nb.n[1] - c.n[1]) * c.d[0]) * (i < this.bays ? 1 : -1)) || 1;
  }
  /** Glazing height where it crosses a leaning plane at chord station s. */
  private under(plane: { c: Chord; lean: number }, s: number, guess: number) {
    let y = guess;
    for (let it = 0; it < 8; it++) { const p = this.onArch(plane, s, y); y = mix(y, this.heightAt(p[0], p[2]), 0.7); }
    return y;
  }
  private maxLean(i: number) {
    const c = this.makeChord(i), o = this.outward(i, c), a = this.spec.a;
    for (let m = this.spec.lean * 1.6; m > 0.02; m -= 0.02) {
      const plane = { c, lean: o * m };
      if ([a - 0.2, a, a + 0.1].every((t) => this.under(plane, t * c.L, this.yOn(c, t)) > this.spec.hold * this.yOn(c, t))) return m;
    }
    return 0.02;
  }

  private makeArch(i: number, rake: number, stand: number): Arch {
    const sp = this.spec, c = this.makeChord(i), k = c.h / (sp.H - sp.base);
    const lean = this.outward(i, c) * rake, plane = { c, lean };
    const slim = mix(0.8, 1, sstep(0.4, 0.95, k));
    // 2.35 m closed section on the north leg, tapering to about 1.05 m at the south shoe.
    const hdAt = (t: number) => sp.depth * 0.5 * slim * mix(0.45, 1, sstep(0.0, sp.a + 0.12, t));
    const underCanopy = pointInRing(c.s[0] - c.d[0] * 2, c.s[1] - c.d[1] * 2, CANOPY_RING);
    const back = underCanopy ? 0.6 : sp.back;
    const footS: P2 = [-back, -1.2], footN: P2 = [c.L + stand, -1.2];
    const gap = sp.gap * (0.7 + 0.3 * k);

    // Glazing profile in the arch plane.
    const M = 90, shell: P2[] = [];
    for (let j = 1; j < M; j++) {
      const s = mix(0.5, c.L - 0.5, j / M), t = s / c.L;
      const y = Math.abs(lean) > 0.01 ? this.under(plane, s, this.yOn(c, t)) : this.yOn(c, t);
      if (y > 1) shell.push([s, y]);
    }
    // The arch is a taut line from foot to foot over that profile: straight legs and a rounded nose.
    const cloud: P2[] = [footS, footN];
    const R = (s: number) => gap + hdAt(s / c.L);
    for (const [s, y] of shell) {
      const r = R(s), t = s / c.L;
      // Extra room over the nose, where the hangers fan out.
      const nose = r * (1 + 0.35 * sstep(sp.a - 0.1, sp.a + 0.2, t));
      for (let q = 0; q <= 6; q++) { const an = (Math.PI * q) / 6; cloud.push([Math.min(footN[0] - 0.3, Math.max(footS[0] + 0.3, s + Math.cos(an) * nose)), y + Math.sin(an) * r]); }
    }
    cloud.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    let hull: P2[] = [];
    for (const p of cloud) {
      while (hull.length > 1) {
        const A = hull[hull.length - 2], B = hull[hull.length - 1];
        if ((B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= 0) hull.pop(); else break;
      }
      hull.push(p);
    }
    const N = 160, line = new Polyline(hull);
    hull = Array.from({ length: N + 1 }, (_, j) => line.at((line.length * j) / N));
    // A slight outward bow keeps the legs from reading as ruled lines.
    hull = hull.map(([s, y], j) => {
      const f = j / N, p = hull[Math.max(0, j - 1)], q = hull[Math.min(N, j + 1)], l = dist(p, q) || 1;
      const bow = 0.5 * Math.sin(Math.PI * f) * k;
      return [s - ((q[1] - p[1]) / l) * bow, y + ((q[0] - p[0]) / l) * bow];
    });
    for (let it = 0; it < 40; it++) {
      const cp = hull;
      hull = cp.map((p, j) => (j === 0 || j === N ? p : [(cp[j - 1][0] + 2 * p[0] + cp[j + 1][0]) / 4, (cp[j - 1][1] + 2 * p[1] + cp[j + 1][1]) / 4]));
    }
    const pts = hull.map(([s, y]) => {
      let g = shell[0], best = Infinity;
      for (const q of shell) { const d = (q[0] - s) ** 2 + (q[1] - y) ** 2; if (d < best) { best = d; g = q; } }
      const t = sat(g[0] / c.L);
      return { s, y, t, hd: hdAt(t), gapS: g[0], gapY: g[1] };
    });
    return { i, c, pts, lean, k: slim };
  }

  /** Ranges of arch stations that are clear of the passage. */
  clearRuns(a: Arch): Arch['pts'][] {
    if (!this.keep) return [a.pts];
    const runs: Arch['pts'][] = []; let cur: Arch['pts'] = [];
    for (const p of a.pts) {
      if (this.blocked(a, p.s, p.y - p.hd)) { if (cur.length > 6) runs.push(cur); cur = []; } else cur.push(p);
    }
    if (cur.length > 6) runs.push(cur);
    // Drop short feet cut off between the ground and the opening.
    return runs.filter((r) => runs.length === 1 || Math.max(...r.map((p) => p.y)) > KEEP_H + 2);
  }
}

export const FD = new Dome({
  id: 'fd', ring: FD_RING, endE: W(1345, -126), endW: W(1240, -160),
  south: [W(1310, -118), W(1284, -119), W(1264, -129)],
  north: [W(1379, -150), W(1324, -206), W(1221, -204)],
  ribs: 16, H: 35.5, a: 0.66, pS: 1.45, eS: 0.82, pN: 2.3, eN: 0.62,
  peak: 0.5, mE: [2.5, 0.66], mW: [2.6, 0.62], lean: 0.85, fan: 0.9, hold: 0.52, base: 0.35, standoff: 10, back: 2.6, gap: 1.7, depth: 2.35,
});
export const CF = new Dome({
  id: 'cf', ring: CF_RING, endE: W(1484, -53), endW: W(1414, -68),
  south: [W(1468, -52), W(1450, -52.5), W(1432, -56)],
  north: [W(1502, -70), W(1486, -120), W(1401, -124)],
  ribs: 12, H: 54.5, a: 0.68, pS: 1.4, eS: 0.85, pN: 2.4, eN: 0.55,
  peak: 0.4, mE: [2.2, 0.72], mW: [1.8, 0.9], lean: 0.5, fan: 1, hold: 0.55, base: 0.35, standoff: 9, back: 2.2, gap: 1.8, depth: 2.4,
}, PASSAGE);

/** Arc-length interval of the passage inside Cloud Forest. */
export const INSIDE: [number, number] = (() => {
  let a = -1, b = -1;
  for (let s = 0; s <= PASSAGE.length; s += 0.5) { const [x, z] = PASSAGE.at(s); if (pointInRing(x, z, CF.ring)) { if (a < 0) a = s; b = s; } }
  return [a, b];
})();

// ---------------- Cloud Forest mountain ----------------
export const MOUNTAIN = { c: W(1440, -96), rx: 14, rz: 18, h: 41, lean: 6, fallBearing: 285 };
/** Plan radius factor of the mountain at angle th (atan2(dz, dx)) and height fraction v. */
export function mountainR(th: number, v: number) {
  const ridge = 1 + 0.09 * Math.sin(th * 3 + 0.7) + 0.05 * Math.sin(th * 7 + v * 5) + 0.03 * Math.sin(th * 13 - v * 9);
  const taper = (1 - 0.42 * v) * (1 + 0.25 * (1 - sstep(0, 0.25, v))) * Math.sqrt(Math.max(0, 1 - Math.pow(sstep(0.78, 1, v), 2) * 0.97));
  const fa = ((MOUNTAIN.fallBearing - 90) * Math.PI) / 180;
  const da = Math.atan2(Math.sin(th - fa), Math.cos(th - fa));
  const notch = Math.exp(-(da * da) / 0.09);
  // Flatten the face under the fall so water drops clear.
  const flat = mix(taper, (1 - 0.3 * v) * 0.92 * Math.sqrt(Math.max(0, 1 - Math.pow(sstep(0.78, 1, v), 2) * 0.97)), notch);
  return flat * mix(ridge, 1, notch);
}
export function mountainAt(th: number, v: number, out = 0): [number, number, number] {
  const r = mountainR(th, v), { c, rx, rz, h } = MOUNTAIN;
  // Under the fall the lean runs only along the flow, so the channel stays beneath the water.
  const fa = ((MOUNTAIN.fallBearing - 90) * Math.PI) / 180, fx = Math.cos(fa), fz = Math.sin(fa);
  const da = Math.atan2(Math.sin(th - fa), Math.cos(th - fa)), hold = Math.exp(-(da * da) / 0.5) * (1 - sstep(0.8, 1, v));
  const across = (-fz * MOUNTAIN.lean + fx * -7) * hold;
  const x = c[0] + Math.cos(th) * (rx * r + out) + (MOUNTAIN.lean + fz * across) * v, z = c[1] + Math.sin(th) * (rz * r + out) + (-7 - fx * across) * v;
  const top = CF.heightAt(x, z) - 4;
  return [x, Math.min(v * h, Math.max(0, top)), z];
}

/** Centreline of each canopy ribbon. */
export const RIBBON_LINES = RIBBONS.map((r) => new Polyline(smoothPath(r.pts, 10)));
/** Column positions, each pulled under the nearest ribbon: ribbon index, arc length and offset across it. */
export const COLUMNS = [W(1387, -143), W(1395, -141), W(1383, -136), W(1362, -117), W(1395, -128), W(1362, -112), W(1378, -114), W(1391, -112), W(1378, -98), W(1389, -96), W(1393, -76), W(1379.5, -62), W(1345, -110), W(1330, -106), W(1358, -101)].map(([x, z]) => {
  const near = RIBBON_LINES.map((L, k) => ({ k, ...L.locate(x, z) })).filter((c) => !RIBBONS[c.k].over).sort((p, q) => p.d - q.d)[0];
  const L = RIBBON_LINES[near.k], s = Math.min(L.length - 6, Math.max(6, near.s)), c = L.at(s), d = L.dir(s), w = RIBBONS[near.k].w / 2;
  const o = Math.max(-0.5, Math.min(0.5, ((x - c[0]) * -d[1] + (z - c[1]) * d[0]) / w));
  return { k: near.k, s, o, p: [c[0] - d[1] * o * w, c[1] + d[0] * o * w] as P2 };
}).filter((c) => WALK.locate(c.p[0], c.p[1]).d > 3.6);
export const CANOPY_COLS: P2[] = COLUMNS.map((c) => c.p);
export const FD_DOOR = W(1364, -134.5);
export const CF_DOOR = W(1401.5, -99);
/** Paved forecourt between the Cloud Forest door and the mapped canopy. */
export const FORECOURT: P2[] = [W(1403, -114), W(1392, -114), W(1392, -84), W(1408, -84)];
export { GARDENS, RETAIL_A, RETAIL_B };

/** Plan point beside the passage; o is to the right of travel. */
export function side(s: number, o: number): P2 {
  const p = PASSAGE.at(s), d = PASSAGE.dir(s);
  return [p[0] - d[1] * o, p[1] + d[0] * o];
}
/** Arc lengths where a line offset from the passage enters and leaves the glazing. */
function crossing(o: number): [number, number] {
  let a = -1, b = -1;
  for (let s = INSIDE[0] - 25; s <= INSIDE[1] + 25; s += 0.5) if (pointInRing(...side(s, o), CF.ring)) { if (a < 0) a = s; b = s; }
  return [a, b];
}
const XL = crossing(-TUBE_HALF), XR = crossing(TUBE_HALF);
/** Mouth of each portal at the left and right wall. The route crosses the glazing obliquely, so the mouths are skewed. */
const MOUTH: [number, number][] = [0, 1].map((k) => {
  const sg = k ? 1 : -1, l = XL[k], r = XR[k], m = (l + r) / 2;
  const fit = (x: number, o: number) => {
    let s = m + (x - m) * 0.6 + sg * 3;
    // Never reach back toward the main road.
    while (TRACK.locate(...side(s, o * 1.25)).d < TRACK_KEEP + 1.5) s -= sg * 0.5;
    return s;
  };
  return [fit(l, -TUBE_HALF), fit(r, TUBE_HALF)];
});
/** Arc length of mouth k (0 entry, 1 exit) at lateral offset o. */
export const mouthS = (k: number, o: number) => mix(MOUTH[k][0], MOUTH[k][1], sat((o / TUBE_HALF + 1) / 2));
/** Tube extent on the centreline. */
export const TUBE_S: [number, number] = [mouthS(0, 0), mouthS(1, 0)];
/** Extent of the paved approach that eases the raised deck down to the ground. */
export const APRON_S: [number, number] = [Math.min(...MOUTH[0]) - 8, Math.max(...MOUTH[1]) + 8];
const FLOOR = Array.from({ length: Math.ceil(PASSAGE.length) + 1 }, (_, s) => {
  const e = Math.min(sstep(APRON_S[0], APRON_S[0] + 9, s), sstep(APRON_S[1], APRON_S[1] - 9, s), sstep(14, 19, TRACK.locate(...PASSAGE.at(s)).d));
  return mix(0.04, Math.max(0.06, deckY(s)), e);
});
/** Height of the passage floor: follows the race deck inside the tube and eases to the ground outside. */
export function floorY(s: number) {
  const i = Math.max(0, Math.min(FLOOR.length - 2, Math.floor(s)));
  return mix(FLOOR[i], FLOOR[i + 1], sat(s - i));
}
/** Cross-section of the tube at angle 0..1 (left foot → right foot). */
export function tubeSection(s: number, q: number, grow = 0): [number, number, number] {
  const [o, y] = tubeOY(q, grow), [x, z] = side(s, o);
  return [x, y, z];
}
export function tubeOY(q: number, grow = 0): P2 {
  const an = Math.PI * (1 - q), c = Math.cos(an), sn = Math.sin(an);
  return [(TUBE_HALF + grow) * Math.sign(c) * Math.pow(Math.abs(c), 0.62), (TUBE_H + grow) * Math.pow(Math.max(0, sn), 0.85)];
}
/** Arc length at fraction f along the tube for lateral offset o; the skew of the mouths fades out over 40 m. */
export function tubeS(f: number, o: number) {
  const L = TUBE_S[1] - TUBE_S[0], s = f * L;
  return TUBE_S[0] + s + (mouthS(0, o) - TUBE_S[0]) * (1 - sstep(0, 40, s)) + (mouthS(1, o) - TUBE_S[1]) * (1 - sstep(0, 40, L - s));
}
export function tubeAt(f: number, q: number, grow = 0): [number, number, number] {
  const [o, y] = tubeOY(q, grow), [x, z] = side(tubeS(f, o), o);
  return [x, y, z];
}
/** Parts of a closed ring lying on each side of the passage, closed along an offset line. */
export function splitRing(ring: readonly Vec2[], off: number): P2[][] {
  const dense = new Polyline([...ring, ring[0]]);
  const pts = dense.slice(0, dense.length, 2).slice(0, -1);
  const out = pts.map((p) => PASSAGE.locate(p[0], p[1]).d > off);
  const n = pts.length;
  const start = out.findIndex((o, i) => o && !out[(i + n - 1) % n]);
  const parts: P2[][] = []; let cur: P2[] = [];
  const onEdge = (s: number, side: number): P2 => { const p = PASSAGE.at(s), d = PASSAGE.dir(s); return [p[0] - d[1] * off * side, p[1] + d[0] * off * side]; };
  for (let k = 0; k <= n; k++) {
    const i = (start + k) % n;
    if (out[i] && k < n) { if (k % 2 === 0 || !out[(i + 1) % n] || !cur.length) cur.push(pts[i]); continue; }
    if (cur.length > 2) {
      const a = cur[cur.length - 1], b = cur[0];
      const sa = PASSAGE.locate(a[0], a[1]).s, sb = PASSAGE.locate(b[0], b[1]).s;
      const p = PASSAGE.at(sa), d = PASSAGE.dir(sa);
      const side = Math.sign((a[0] - p[0]) * -d[1] + (a[1] - p[1]) * d[0]) || 1;
      const m = Math.max(1, Math.ceil(Math.abs(sb - sa) / 8));
      for (let j = 0; j <= m; j++) cur.push(onEdge(mix(sa, sb, j / m), side));
      parts.push(cur);
    }
    cur = [];
  }
  return parts;
}

/** [signed offset from the passage centreline, y, arc length]. */
export function tubeLocal(p: Vec3): [number, number, number] {
  const { s, d } = PASSAGE.locate(p[0], p[2]);
  const c = PASSAGE.at(s), t = PASSAGE.dir(s);
  const o = (p[0] - c[0]) * -t[1] + (p[2] - c[1]) * t[0];
  return [Math.sign(o || 1) * d, p[1], s];
}
/** < 1 inside the (grown) tube. */
export function tubeK(o: number, y: number, grow: number) {
  const a = Math.abs(o) / (TUBE_HALF + grow), c = Math.max(0, y) / (TUBE_H + grow);
  return Math.pow(a, 2 / 0.62) + Math.pow(c, 2 / 0.85);
}
/** Move a point that lies inside the tube radially out onto its surface. */
export function pushOut(p: [number, number, number], grow: number): [number, number, number] {
  if (p[1] > TUBE_H + grow) return p;
  const [o, y, s] = tubeLocal(p);
  if (tubeK(o, y, grow) >= 1) return p;
  // Push sideways and up from a point below the floor so feet slide outward.
  let lo = 1, hi = 400; const uy = y + 3;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (tubeK(o * m, uy * m - 3, grow) < 1) lo = m; else hi = m; }
  const fin = o * hi, ny = uy * hi - 3;
  const c = PASSAGE.at(s), t = PASSAGE.dir(s);
  return [c[0] - t[1] * fin, ny, c[1] + t[0] * fin];
}
