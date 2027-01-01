// Finds the segment a whole-path scan in Track.locateOn settles on, visiting only nearby segments.
import { clamp } from './math';
import { projClamped, type Hit, type Strip } from './surface';

const LEAF = 8;
/** Slack in score units against rounding. */
const EPS = 1e-6;

/**
 * The whole-path scan keeps the lowest score in scan order, skipping segments far beyond the best so far.
 * This finds the lowest score over every segment. When that segment lies close enough to be visited
 * whatever came before it, both agree; otherwise `find` returns false and the caller scans in order.
 */
export class ScanIndex {
  readonly ok: boolean;
  private seed: number;
  private count: number;
  private seg: Int32Array;
  private pen: Float64Array;
  /** Per entry: score >= 10 * (gain * distance - slack) + floor. */
  private gain: Float64Array;
  private slack: Float64Array;
  private floor: Float64Array;
  private wide: Float64Array;
  // Binary tree over entries, node 1 at the root.
  private leaves: number;
  private box: Float64Array;
  private nGain: Float64Array;
  private nSlack: Float64Array;
  private nFloor: Float64Array;
  private stack: Int32Array;
  private hit: Hit;
  private last = -1;
  private best = 0;
  private at = -1;

  constructor(private st: Strip, private score: (h: Hit, y: number) => number) {
    this.hit = { st, i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 };
    const c = Math.floor(st.wrap(st.length / 2) / st.sp), w = Math.ceil(st.length / 2 / st.sp);
    this.seed = st.closed ? c % st.n : clamp(c, 0, st.segs - 1);
    const lo = st.closed ? c - w : Math.max(0, c - w), hi = st.closed ? c + w : Math.min(st.segs - 1, c + w);
    const n = (this.count = Math.max(0, hi - lo + 1));
    this.seg = new Int32Array(n); this.pen = new Float64Array(n);
    this.gain = new Float64Array(n); this.slack = new Float64Array(n); this.floor = new Float64Array(n); this.wide = new Float64Array(n);
    let ok = n > 0 && Number.isFinite(st.sp);
    for (let k = 0; k < n; k++) {
      const q = lo + k, i = st.closed ? ((q % st.n) + st.n) % st.n : q, j = st.closed ? (i + 1) % st.n : i + 1;
      this.seg[k] = i;
      this.pen[k] = Math.abs(q - c) * st.sp * 0.02;
      const ax = st.fx[i], az = st.fz[i], bx = st.fx[j], bz = st.fz[j];
      const len = Math.hypot(st.x[j] - st.x[i], st.z[j] - st.z[i]);
      const turn = Math.hypot(ax - bx, az - bz);
      const wide = st.airHalf[i] > 0 ? st.airHalf[i] : Math.max(0, Math.max(st.hw[i], st.hw[j]) + Math.max(st.shL[i], st.shL[j], st.shR[i], st.shR[j]));
      if (!(Math.abs(Math.hypot(ax, az) - 1) < 1e-9 && Math.abs(Math.hypot(bx, bz) - 1) < 1e-9 && ax * bx + az * bz > 0.1 && Number.isFinite(len + wide + st.airHalf[i]))) ok = false;
      // The unclamped overshoot along the frame is at most `turn` times the distance plus one segment.
      this.wide[k] = wide;
      this.gain[k] = 1 - turn;
      this.slack[k] = wide + len * (2 - turn) + 1e-6;
      this.floor[k] = this.pen[k] + (st.index > 0 ? 3 : 0);
    }
    this.ok = ok;
    let leaves = 1; while (leaves * LEAF < n) leaves *= 2;
    this.leaves = leaves;
    this.box = new Float64Array(leaves * 8).fill(NaN);
    this.nGain = new Float64Array(leaves * 2).fill(1); this.nSlack = new Float64Array(leaves * 2); this.nFloor = new Float64Array(leaves * 2).fill(Infinity);
    this.stack = new Int32Array(64);
    const B = this.box;
    for (let k = 0; k < n; k++) {
      const m = leaves + Math.floor(k / LEAF), i = this.seg[k], x = st.x[i], z = st.z[i], o = m * 4;
      if (k % LEAF === 0) { B[o] = B[o + 2] = x; B[o + 1] = B[o + 3] = z; }
      else { B[o] = Math.min(B[o], x); B[o + 1] = Math.min(B[o + 1], z); B[o + 2] = Math.max(B[o + 2], x); B[o + 3] = Math.max(B[o + 3], z); }
      this.nGain[m] = Math.min(this.nGain[m], this.gain[k]);
      this.nSlack[m] = Math.max(this.nSlack[m], this.slack[k]);
      this.nFloor[m] = Math.min(this.nFloor[m], this.floor[k]);
    }
    for (let m = leaves - 1; m >= 1; m--) {
      const a = m * 2, b = a + 1, o = m * 4;
      B.copyWithin(o, a * 4, a * 4 + 4);
      if (this.nFloor[b] < Infinity) { B[o] = Math.min(B[o], B[b * 4]); B[o + 1] = Math.min(B[o + 1], B[b * 4 + 1]); B[o + 2] = Math.max(B[o + 2], B[b * 4 + 2]); B[o + 3] = Math.max(B[o + 3], B[b * 4 + 3]); }
      this.nGain[m] = Math.min(this.nGain[a], this.nGain[b]);
      this.nSlack[m] = Math.max(this.nSlack[a], this.nSlack[b]);
      this.nFloor[m] = Math.min(this.nFloor[a], this.nFloor[b]);
    }
  }

  private bound(m: number, x: number, z: number) {
    if (this.nFloor[m] === Infinity) return Infinity;
    const B = this.box, o = m * 4;
    const dx = Math.max(B[o] - x, 0, x - B[o + 2]), dz = Math.max(B[o + 1] - z, 0, z - B[o + 3]);
    return 10 * Math.max(0, this.nGain[m] * Math.sqrt(dx * dx + dz * dz) - this.nSlack[m]) + this.nFloor[m];
  }

  private visit(k: number, x: number, y: number, z: number, out: Hit) {
    const st = this.st, i = this.seg[k], j = st.closed ? (i + 1) % st.n : i + 1;
    // The score without its height term, which is never negative, rules out most segments cheaply.
    const x0 = st.x[i], z0 = st.z[i], x1 = st.x[j], z1 = st.z[j], fx0 = st.fx[i], fz0 = st.fz[i], fx1 = st.fx[j], fz1 = st.fz[j];
    const a = (x - x0) * fx0 + (z - z0) * fz0, b = (x - x1) * fx1 + (z - z1) * fz1, den = a - b;
    const t = den > 1e-9 ? clamp(a / den, 0, 1) : 0.5, along = a < 0 ? -a : b > 0 ? b : 0;
    let fx = fx0 + (fx1 - fx0) * t, fz = fz0 + (fz1 - fz0) * t;
    const l = Math.sqrt(fx * fx + fz * fz) || 1; fx /= l; fz /= l;
    const d = Math.abs((x - (x0 + (x1 - x0) * t)) * fz - (z - (z0 + (z1 - z0) * t)) * fx);
    const air = st.airHalf[i];
    const lat = Math.max(0, d - (air > 0 ? air : this.wide[k]));
    const flat = air > 0 ? lat : along > 0 && lat > 0 ? Math.sqrt(lat * lat + along * along) : lat + along;
    if (flat * 10 + along * 12 + Math.min(d / Math.max(1, st.hw[i]), 3) * 2 + this.floor[k] > this.best + EPS) return;
    projClamped(st, i, x, z, this.hit);
    const sc = this.score(this.hit, y) + 0 + this.pen[k];
    if (sc < this.best || (sc === this.best && k < this.at)) { this.best = sc; this.at = k; copy(out, this.hit); }
  }

  /** Fills `out` and returns true, or returns false when only the ordered scan can tell. */
  find(x: number, y: number, z: number, out: Hit): boolean {
    if (!this.ok || !Number.isFinite(x + y + z)) return false;
    const st = this.st, S = this.stack;
    projClamped(st, this.seed, x, z, this.hit);
    this.best = this.score(this.hit, y) + 0; this.at = -1;
    if (!Number.isFinite(this.best)) return false;
    copy(out, this.hit);
    if (this.last >= 0) this.visit(this.last, x, y, z, out);
    let top = 0; S[top++] = 1;
    while (top) {
      const m = S[--top];
      if (this.bound(m, x, z) > this.best + EPS) continue;
      if (m >= this.leaves) {
        const end = Math.min(this.count, (m - this.leaves + 1) * LEAF);
        for (let k = (m - this.leaves) * LEAF; k < end; k++) {
          const i = this.seg[k], dx = st.x[i] - x, dz = st.z[i] - z;
          if (10 * Math.max(0, this.gain[k] * Math.sqrt(dx * dx + dz * dz) - this.slack[k]) + this.floor[k] > this.best + EPS) continue;
          this.visit(k, x, y, z, out);
        }
        continue;
      }
      const a = m * 2, b = a + 1;
      if (this.bound(a, x, z) <= this.bound(b, x, z)) { S[top++] = b; S[top++] = a; } else { S[top++] = a; S[top++] = b; }
    }
    if (this.at < 0) return true;
    this.last = this.at;
    // The ordered scan's running best is never below this score, so a segment admitted here is always admitted.
    const i = this.seg[this.at], dx = st.x[i] - x, dz = st.z[i] - z;
    const lim = st.sp * 2 + Math.max(st.hw[i] + 12, st.airHalf[i]) + Math.max(0, this.best - 0 + 2) / 10;
    return dx * dx + dz * dz <= lim * lim;
  }
}

function copy(o: Hit, h: Hit) { o.st = h.st; o.i = h.i; o.t = h.t; o.s = h.s; o.d = h.d; o.y = h.y; o.out = h.out; o.along = h.along; }
