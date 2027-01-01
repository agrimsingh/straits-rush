// `Track.locateOn` with a hint, giving the same answer from fewer segment tests.
import { makeLoc, type Track, type TrackLoc } from '../../../../sim/track';
import { clamp, headingOf } from '../../../../sim/track/math';
import { makeFrame, projClamped, type Hit, type Strip } from '../../../../sim/track/surface';

const WIN = 40, EPS = 1e-6;

/** Mirrors Track.score. */
function score(h: Hit, y: number) {
  const st = h.st, along = h.along ?? 0;
  const out = st.airHalf[h.i] > 0 ? Math.max(0, Math.abs(h.d) - st.airHalf[h.i]) : h.out;
  const dy = y - h.y;
  const vert = dy >= 0 ? Math.min(dy, 3) * 0.6 + Math.max(0, dy - 3) * 0.3 : -dy * 3;
  return out * 10 + along * 12 + vert + Math.min(Math.abs(h.d) / Math.max(1, st.hw[h.i]), 3) * 2 + (st.index > 0 ? 3 : 0);
}

/**
 * The hinted scan keeps the first lowest score within 40 m of the hint. This finds the same segment by
 * walking outward from the last answer and skipping segments whose lower bound already loses.
 */
export class NearScan {
  readonly ok: boolean;
  private gain: Float64Array; private slack: Float64Array; private wide: Float64Array; private reach: Float64Array;
  private hit: Hit; private best: Hit;
  private frame = makeFrame();
  private w: number; private base: number;
  private last = -1; private top = Infinity; private at = 0;

  constructor(private t: Track, private st: Strip) {
    const n = st.segs;
    this.w = Math.ceil(WIN / st.sp); this.base = st.index > 0 ? 3 : 0;
    this.hit = { st, i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 }; this.best = { ...this.hit };
    this.gain = new Float64Array(n); this.slack = new Float64Array(n); this.wide = new Float64Array(n); this.reach = new Float64Array(n);
    let ok = n > 0 && Number.isFinite(st.sp) && (!st.closed || this.w * 2 < st.n);
    for (let i = 0; i < n; i++) {
      const j = st.closed ? (i + 1) % st.n : i + 1, ax = st.fx[i], az = st.fz[i], bx = st.fx[j], bz = st.fz[j];
      const len = Math.hypot(st.x[j] - st.x[i], st.z[j] - st.z[i]), turn = Math.hypot(ax - bx, az - bz);
      const wide = st.airHalf[i] > 0 ? st.airHalf[i] : Math.max(0, Math.max(st.hw[i], st.hw[j]) + Math.max(st.shL[i], st.shL[j], st.shR[i], st.shR[j]));
      if (!(Math.abs(Math.hypot(ax, az) - 1) < 1e-9 && Math.abs(Math.hypot(bx, bz) - 1) < 1e-9 && ax * bx + az * bz > 0.1 && Number.isFinite(len + wide + st.airHalf[i]))) ok = false;
      this.wide[i] = wide; this.gain[i] = 1 - turn; this.slack[i] = wide + len * (2 - turn) + 1e-6;
      this.reach[i] = st.sp * 2 + Math.max(st.hw[i] + 12, st.airHalf[i]);
    }
    this.ok = ok;
  }

  private keep() { const o = this.best, h = this.hit; o.i = h.i; o.t = h.t; o.s = h.s; o.d = h.d; o.y = h.y; o.out = h.out; }

  private visit(q: number, c: number, x: number, y: number, z: number) {
    const st = this.st, i = st.closed ? (q < 0 ? q + st.n : q >= st.n ? q - st.n : q) : q;
    const pen = Math.abs(q - c) * st.sp * 0.02, floor = pen + this.base;
    const x0 = st.x[i], z0 = st.z[i], dx = x0 - x, dz = z0 - z;
    if (10 * Math.max(0, this.gain[i] * Math.sqrt(dx * dx + dz * dz) - this.slack[i]) + floor > this.top + EPS) return;
    const j = st.closed ? (i + 1) % st.n : i + 1;
    const x1 = st.x[j], z1 = st.z[j], fx0 = st.fx[i], fz0 = st.fz[i], fx1 = st.fx[j], fz1 = st.fz[j];
    const a = (x - x0) * fx0 + (z - z0) * fz0, b = (x - x1) * fx1 + (z - z1) * fz1, den = a - b;
    const t = den > 1e-9 ? clamp(a / den, 0, 1) : 0.5, along = a < 0 ? -a : b > 0 ? b : 0;
    let fx = fx0 + (fx1 - fx0) * t, fz = fz0 + (fz1 - fz0) * t;
    const l = Math.sqrt(fx * fx + fz * fz) || 1; fx /= l; fz /= l;
    const d = Math.abs((x - (x0 + (x1 - x0) * t)) * fz - (z - (z0 + (z1 - z0) * t)) * fx);
    const air = st.airHalf[i], lat = Math.max(0, d - (air > 0 ? air : this.wide[i]));
    const flat = air > 0 ? lat : along > 0 && lat > 0 ? Math.sqrt(lat * lat + along * along) : lat + along;
    if (flat * 10 + along * 12 + Math.min(d / Math.max(1, st.hw[i]), 3) * 2 + floor > this.top + EPS) return;
    projClamped(st, i, x, z, this.hit);
    const sc = score(this.hit, y) + 0 + pen;
    if (sc < this.top || (sc === this.top && q < this.at)) { this.top = sc; this.at = q; this.keep(); }
  }

  /** Same as `t.locateOn(path, x, y, z, near, out)`. */
  locate(x: number, y: number, z: number, near: number, out: TrackLoc = makeLoc()): TrackLoc {
    const st = this.st, t = this.t;
    if (!this.ok || !Number.isFinite(x + y + z + near)) return t.locateOn(st.index, x, y, z, near, out);
    const c = Math.floor(st.wrap(near) / st.sp), w = this.w;
    projClamped(st, st.closed ? c % st.n : clamp(c, 0, st.segs - 1), x, z, this.hit);
    this.top = score(this.hit, y) + 0; this.at = -Infinity;
    if (!Number.isFinite(this.top)) return t.locateOn(st.index, x, y, z, near, out);
    this.keep();
    const lo = st.closed ? c - w : Math.max(0, c - w), hi = st.closed ? c + w : Math.min(st.segs - 1, c + w);
    let mid = c;
    if (this.last >= 0) {
      let k = this.last - c;
      if (st.closed) { if (k > st.n / 2) k -= st.n; else if (k < -st.n / 2) k += st.n; }
      if (Math.abs(k) <= w) mid = c + k;
    }
    mid = clamp(mid, lo, hi);
    this.visit(mid, c, x, y, z);
    for (let k = 1; mid - k >= lo || mid + k <= hi; k++) {
      if (mid - k >= lo) this.visit(mid - k, c, x, y, z);
      if (mid + k <= hi) this.visit(mid + k, c, x, y, z);
    }
    const b = this.best;
    if (this.at > -Infinity) {
      const dx = st.x[b.i] - x, dz = st.z[b.i] - z, lim = this.reach[b.i] + Math.max(0, this.top - 0 + 2) / 10;
      if (dx * dx + dz * dz > lim * lim) return t.locateOn(st.index, x, y, z, near, out);
      this.last = b.i;
    }
    if (Math.abs(st.delta(near, b.s)) > 37 || b.out > 40) return t.locateOnFast(st.index, x, y, z, out);
    const f = st.frameAt(b.i, b.t, this.frame);
    out.path = st.index;
    out.s = st.closed && b.s >= st.length ? 0 : b.s;
    out.mainS = t.toMain(st.index, out.s);
    out.offset = b.d; out.index = b.i; out.halfWidth = f.hw;
    out.heading = headingOf(f.fx, f.fz);
    out.y = b.y; out.outside = b.out;
    return out;
  }
}

const scans = new WeakMap<Track, NearScan[]>();

/** `t.locateOn` with the same results, faster for long runs of lookups. */
export function locator(t: Track): (path: number, x: number, y: number, z: number, near?: number, out?: TrackLoc) => TrackLoc {
  if (!t.strips || !t.locateOnFast) return (p, x, y, z, near, out) => t.locateOn(p, x, y, z, near, out);
  let list = scans.get(t);
  if (!list) scans.set(t, (list = []));
  const L = list;
  return (p, x, y, z, near, out) => (near === undefined ? t.locateOnFast(p, x, y, z, out) : (L[p] ??= new NearScan(t, t.strips[p])).locate(x, y, z, near, out));
}
