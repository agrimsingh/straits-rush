// Occupancy of one roof deck in a frame aligned with its dominant edge.
// Placement only accepts rectangles whose cells are free, and a cell is free only when it lies
// wholly inside the polygon, clear of holes and blocked outlines. Runs that follow an arbitrary
// edge additionally pass an exact segment test, so nothing can overhang.
import { clamp, distToSeg, inset, obb, orient, Rng, simplify } from '../../core/geom';
import type { Vec2 } from '../../core/types';

/** Oriented rectangle in deck coordinates; (c, s) rotates its a axis away from deck u. */
export interface R { u: number; v: number; hu: number; hv: number; c?: number; s?: number }
export type Score = (u: number, v: number) => number;

export class Deck {
  ox = 0; oz = 0; ux = 1; uz = 0;
  cell = 0.5; nU = 0; nV = 0;
  occ!: Uint8Array;      // 1 = unusable
  sat!: Int32Array;
  /** boundary segments in deck coords, 4 floats each; kind 0 outer, 1 hole, 2 blocked */
  seg: number[] = []; segK: number[] = [];
  rings: { p: number[]; k: number }[] = [];
  free0 = 0; used = 0; margin = 0.8;
  U = 0; V = 0;

  constructor(poly: Vec2[], holes: Vec2[][], blocked: Vec2[][], margin: number, maxCells = 9000) {
    const o = obb(poly);
    // Prefer the longest dominant wall direction over the hull box on irregular plans.
    let best = -1, ax = o.u[0], az = o.u[1];
    const bins = new Map<number, [number, number, number]>();
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l < 0.5) continue;
      const q = Math.PI / 2, ang = ((Math.atan2(dz, dx) % q) + q) % q, k = Math.round(ang / q * 30) % 30;
      const e = bins.get(k) ?? [0, 0, 0]; e[0] += l; e[1] += Math.cos(ang * 4) * l; e[2] += Math.sin(ang * 4) * l; bins.set(k, e);
    }
    for (const [k, e] of bins) {
      const w = e[0] + 0.5 * ((bins.get((k + 1) % 30)?.[0] ?? 0) + (bins.get((k + 29) % 30)?.[0] ?? 0));
      if (w > best) { best = w; const ang = Math.atan2(e[2], e[1]) / 4; ax = Math.cos(ang); az = Math.sin(ang); }
    }
    const ext = (x: number, z: number) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of poly) { const u = p[0] * x + p[1] * z, v = -p[0] * z + p[1] * x; a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); } return [a, b, c, d]; };
    // keep the sign canonical so LOD variants of the same outline agree
    let e = ext(ax, az);
    if (e[3] - e[2] > e[1] - e[0] + 0.5) { [ax, az] = [-az, ax]; e = ext(ax, az); }
    this.ux = ax; this.uz = az; this.ox = e[0] * ax - e[2] * az; this.oz = e[0] * az + e[2] * ax;
    this.U = e[1] - e[0]; this.V = e[3] - e[2]; this.margin = margin;
    const cell = this.cell = Math.max(0.5, Math.sqrt((this.U * this.V) / maxCells));
    const nU = this.nU = Math.max(1, Math.ceil(this.U / cell)), nV = this.nV = Math.max(1, Math.ceil(this.V / cell));
    const occ = this.occ = new Uint8Array(nU * nV).fill(1);
    this.sat = new Int32Array((nU + 1) * (nV + 1));

    const add = (r: Vec2[], k: number) => {
      const p: number[] = [];
      for (const q of r) { const l = this.toL(q[0], q[1]); p.push(l[0], l[1]); }
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); }
      if (a > this.U + margin || b > this.V + margin || c < -margin || d < -margin) return;
      this.rings.push({ p, k });
      for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; this.seg.push(p[i], p[i + 1], p[j], p[j + 1]); this.segK.push(k); }
      for (let j = Math.max(0, Math.floor(b / cell)); j < Math.min(nV, Math.ceil(d / cell)); j++) {
        const v = (j + 0.5) * cell, xs: number[] = [];
        for (let i = 0; i < p.length; i += 2) {
          const m = (i + 2) % p.length, v1 = p[i + 1], v2 = p[m + 1];
          if ((v1 > v) !== (v2 > v)) xs.push(p[i] + ((p[m] - p[i]) * (v - v1)) / (v2 - v1));
        }
        xs.sort((m, n) => m - n);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const i0 = Math.max(0, Math.ceil(xs[i] / cell - 0.5)), i1 = Math.min(nU, Math.ceil(xs[i + 1] / cell - 0.5));
          if (i1 > i0) occ.fill(k ? 1 : 0, j * nU + i0, j * nU + i1);
        }
      }
    };
    add(orient(poly), 0);
    for (const h of holes) add(orient(h, true), 1);
    for (const h of blocked) add(orient(h, true), 2);

    // Clear every cell that touches the margin band around a boundary.
    const r = margin + cell * 0.72, r2 = r * r;
    for (let s = 0; s < this.seg.length; s += 4) {
      const au = this.seg[s], av = this.seg[s + 1], du = this.seg[s + 2] - au, dv = this.seg[s + 3] - av, l2 = du * du + dv * dv || 1e-9;
      const j0 = Math.max(0, Math.floor((Math.min(av, av + dv) - r) / cell)), j1 = Math.min(nV - 1, Math.floor((Math.max(av, av + dv) + r) / cell));
      for (let j = j0; j <= j1; j++) {
        const v = (j + 0.5) * cell; let lo = Math.min(au, au + du), hi = Math.max(au, au + du);
        if (Math.abs(dv) > 1e-6) { const t0 = clamp((v - r - av) / dv, 0, 1), t1 = clamp((v + r - av) / dv, 0, 1); lo = au + du * Math.min(t0, t1); hi = au + du * Math.max(t0, t1); if (lo > hi) [lo, hi] = [hi, lo]; }
        const i0 = Math.max(0, Math.floor((lo - r) / cell)), i1 = Math.min(nU - 1, Math.floor((hi + r) / cell));
        for (let i = i0; i <= i1; i++) {
          const u = (i + 0.5) * cell, t = clamp(((u - au) * du + (v - av) * dv) / l2, 0, 1), x = au + du * t - u, y = av + dv * t - v;
          if (x * x + y * y < r2) occ[j * nU + i] = 1;
        }
      }
    }
    for (let i = 0; i < occ.length; i++) if (!occ[i]) this.free0++;
    this.free0 *= cell * cell;
    this.rebuild();
  }

  toL(x: number, z: number): Vec2 { const dx = x - this.ox, dz = z - this.oz; return [dx * this.ux + dz * this.uz, -dx * this.uz + dz * this.ux]; }
  toW(u: number, v: number): Vec2 { return [this.ox + u * this.ux - v * this.uz, this.oz + u * this.uz + v * this.ux]; }

  rebuild() {
    const { nU, nV, occ, sat } = this, w = nU + 1;
    for (let j = 0; j < nV; j++) { let row = 0; for (let i = 0; i < nU; i++) { row += occ[j * nU + i] ? 1 : 0; sat[(j + 1) * w + i + 1] = sat[j * w + i + 1] + row; } }
  }
  private count(i0: number, j0: number, i1: number, j1: number) {
    const w = this.nU + 1, s = this.sat;
    return s[j1 * w + i1] - s[j0 * w + i1] - s[j1 * w + i0] + s[j0 * w + i0];
  }
  private span(a0: number, b0: number, a1: number, b1: number): [number, number, number, number] {
    const c = this.cell; return [Math.floor(a0 / c + 1e-6), Math.floor(b0 / c + 1e-6), Math.ceil(a1 / c - 1e-6), Math.ceil(b1 / c - 1e-6)];
  }
  /** True when the axis-aligned rectangle is entirely free. */
  fits(u: number, v: number, hu: number, hv: number) {
    const [i0, j0, i1, j1] = this.span(u - hu, v - hv, u + hu, v + hv);
    return i0 >= 0 && j0 >= 0 && i1 <= this.nU && j1 <= this.nV && i1 > i0 && j1 > j0 && this.count(i0, j0, i1, j1) === 0;
  }
  take(r: R, gap = 0.6, lazy = false) {
    const c = Math.abs(r.c ?? 1), s = Math.abs(r.s ?? 0), eu = r.hu * c + r.hv * s + gap, ev = r.hu * s + r.hv * c + gap;
    const [i0, j0, i1, j1] = this.span(r.u - eu, r.v - ev, r.u + eu, r.v + ev);
    for (let j = Math.max(0, j0); j < Math.min(this.nV, j1); j++) for (let i = Math.max(0, i0); i < Math.min(this.nU, i1); i++) {
      if (r.c !== undefined && r.s) {
        const du = (i + 0.5) * this.cell - r.u, dv = (j + 0.5) * this.cell - r.v, k = gap + this.cell * 0.7;
        if (Math.abs(du * r.c + dv * r.s) > r.hu + k || Math.abs(-du * r.s + dv * r.c) > r.hv + k) continue;
      }
      this.occ[j * this.nU + i] = 2;
    }
    this.used += 4 * r.hu * r.hv; if (!lazy) this.rebuild();
    return r;
  }

  /**
   * Best-scoring free rectangle of size w×d. `score` may be null for a random spot. With `turn`
   * the rectangle may be rotated 90°, in which case the result carries that rotation.
   */
  find(w: number, d: number, rng: Rng, score?: Score | null, turn = false, tries = 160): R | null {
    if (w <= 0 || d <= 0) return null;
    const c = this.cell; let best: R | null = null, bs = -Infinity;
    const cand = (rot: boolean) => {
      const W = rot ? d : w, D = rot ? w : d, cw = Math.ceil(W / c), cd = Math.ceil(D / c);
      if (cw > this.nU || cd > this.nV) return;
      const total = (this.nU - cw + 1) * (this.nV - cd + 1), st = Math.max(1, Math.round(Math.sqrt(total / tries)));
      const offI = rng.int(0, st - 1), offJ = rng.int(0, st - 1);
      for (let j = offJ; j + cd <= this.nV; j += st) for (let i = offI; i + cw <= this.nU; i += st) {
        if (this.count(i, j, i + cw, j + cd)) continue;
        const u = (i + cw / 2) * c, v = (j + cd / 2) * c;
        const sc = (score ? score(u, v) : 0) + rng.next() * (score ? 0.6 : 1) - (rot ? 0.8 : 0);
        if (sc > bs) { bs = sc; best = rot ? { u, v, hu: w / 2, hv: d / 2, c: 0, s: 1 } : { u, v, hu: w / 2, hv: d / 2 }; }
      }
    };
    cand(false); if (turn && Math.abs(w - d) > 0.5) cand(true);
    return best;
  }
  /** Like find, shrinking until something fits. */
  fit(w: number, d: number, minK: number, rng: Rng, score?: Score | null, turn = true): R | null {
    for (let k = 1; k >= minK - 1e-6; k *= 0.82) { const r = this.find(w * k, d * k, rng, score, turn); if (r) return r; }
    return null;
  }

  /** Largest free axis-aligned rectangle (optionally capped), or null. */
  largest(capW = 1e9, capD = 1e9, maxAspect = 1e9): R | null {
    const { nU, nV, occ, cell } = this, h = new Int32Array(nU + 1);
    const mw = Math.ceil(capW / cell), md = Math.ceil(capD / cell);
    let best = 0, out: R | null = null; const stack: number[] = [];
    for (let j = 0; j < nV; j++) {
      for (let i = 0; i < nU; i++) h[i] = occ[j * nU + i] ? 0 : h[i] + 1;
      stack.length = 0;
      for (let i = 0; i <= nU; i++) {
        while (stack.length && h[stack[stack.length - 1]] > h[i]) {
          const hh = h[stack.pop()!], i0 = stack.length ? stack[stack.length - 1] + 1 : 0, ww = i - i0;
          let a = Math.min(ww, mw), b = Math.min(hh, md);
          if (a > b * maxAspect) a = Math.max(1, Math.floor(b * maxAspect)); if (b > a * maxAspect) b = Math.max(1, Math.floor(a * maxAspect));
          if (a * b > best) { best = a * b; out = { u: (i0 + ww / 2) * cell, v: (j + 1 - hh / 2) * cell, hu: (a * cell) / 2, hv: (b * cell) / 2 }; }
        }
        stack.push(i);
      }
    }
    return out;
  }

  /** Inward distance from a boundary along a run, used for scoring closeness to edges. 0 = far, 1 = near. */
  edginess(u: number, v: number, rad = 5) {
    const c = this.cell, i0 = Math.floor((u - rad) / c), i1 = Math.ceil((u + rad) / c), j0 = Math.floor((v - rad) / c), j1 = Math.ceil((v + rad) / c);
    const a = Math.max(0, i0), b = Math.max(0, j0), e = Math.min(this.nU, i1), f = Math.min(this.nV, j1);
    const tot = (i1 - i0) * (j1 - j0); if (e <= a || f <= b) return 1;
    const inner = (e - a) * (f - b);
    return (this.count(a, b, e, f) + tot - inner) / tot;
  }

  /** The ring contains the point. */
  inside(u: number, v: number) {
    let ins = false;
    for (const { p } of this.rings) {
      let hit = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > v) !== (p[j + 1] > v) && u < ((p[j] - p[i]) * (v - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
      }
      if (!ins && !hit) return false;
      if (ins && hit) return false;
      ins = true;
    }
    return ins;
  }
  /** Exact test: the oriented rectangle lies inside the deck at least `clear` from every boundary. */
  exact(r: R, clear: number) {
    if (!this.inside(r.u, r.v)) return false;
    const c = r.c ?? 1, s = r.s ?? 0, hu = r.hu + clear, hv = r.hv + clear, S = this.seg;
    for (let i = 0; i < S.length; i += 4) {
      const au = S[i] - r.u, av = S[i + 1] - r.v, bu = S[i + 2] - r.u, bv = S[i + 3] - r.v;
      const x0 = au * c + av * s, y0 = -au * s + av * c, x1 = bu * c + bv * s, y1 = -bu * s + bv * c;
      if ((x0 > hu && x1 > hu) || (x0 < -hu && x1 < -hu) || (y0 > hv && y1 > hv) || (y0 < -hv && y1 < -hv)) continue;
      // Liang-Barsky
      const dx = x1 - x0, dy = y1 - y0; let t0 = 0, t1 = 1;
      const clip = (p: number, q: number) => { if (Math.abs(p) < 1e-12) return q >= 0; const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } return true; };
      if (clip(-dx, x0 + hu) && clip(dx, hu - x0) && clip(-dy, y0 + hv) && clip(dy, hv - y0)) return false;
    }
    return true;
  }
  /** Whether the oriented rectangle avoids already placed items. */
  vacant(r: R) {
    const c = r.c ?? 1, s = r.s ?? 0, st = this.cell;
    const na = Math.max(1, Math.ceil((2 * r.hu) / st)), nb = Math.max(1, Math.ceil((2 * r.hv) / st));
    for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
      const a = -r.hu + (2 * r.hu * i) / na, b = -r.hv + (2 * r.hv * j) / nb;
      const ci = Math.floor((r.u + a * c - b * s) / st), cj = Math.floor((r.v + a * s + b * c) / st);
      if (ci >= 0 && cj >= 0 && ci < this.nU && cj < this.nV && this.occ[cj * this.nU + ci] === 2) return false;
    }
    return true;
  }

  /**
   * Strips hugging the boundary at `off` metres (to the strip's outer side), `depth` deep.
   * In the result frame, +b points into the deck. Longest edges first.
   */
  edgeRuns(off: number, depth: number, minLen: number, maxLen: number, trim: number, kinds = [0], limit = 12): R[] {
    const S = this.seg, idx: [number, number][] = [];
    for (let k = 0; k < this.segK.length; k++) {
      if (!kinds.includes(this.segK[k])) continue;
      const l = Math.hypot(S[k * 4 + 2] - S[k * 4], S[k * 4 + 3] - S[k * 4 + 1]);
      if (l - 2 * trim >= minLen) idx.push([l, k * 4]);
    }
    idx.sort((a, b) => b[0] - a[0]);
    const out: R[] = [], clear = Math.min(off * 0.9, 1.2);
    for (const [l, i] of idx) {
      if (out.length >= limit) break;
      // inward normal of a positively oriented ring in (x, z) is (tz, -tx); deck coords keep handedness
      const c = (S[i + 2] - S[i]) / l, s = (S[i + 3] - S[i + 1]) / l, m = off + depth / 2;
      const at = (a: number, b: number): R => ({ u: S[i] + c * (a + b) / 2 + s * m, v: S[i + 1] + s * (a + b) / 2 - c * m, hu: (b - a) / 2, hv: depth / 2, c: -c, s: -s });
      const ok = (r: R) => this.exact(r, clear) && this.vacant(r);
      const step = Math.max(1.5, l / 60);
      let start = -1, a = trim;
      const flush = (end: number) => {
        const len = end - start; if (len < minLen) return;
        const n = Math.ceil(len / maxLen), seg = len / n;
        for (let q = 0; q < n && out.length < limit; q++) {
          const g = n > 1 ? 0.5 : 0, r = at(start + q * seg + (q ? g : 0), start + (q + 1) * seg - (q < n - 1 ? g : 0));
          this.take(r, 0.5); out.push(r);
        }
      };
      for (; a + step <= l - trim + 1e-6; a += step) {
        if (ok(at(a, a + step))) { if (start < 0) start = a; } else if (start >= 0) { flush(a); start = -1; }
      }
      if (start >= 0) flush(Math.min(a, l - trim));
    }
    return out;
  }

  /**
   * Quads of a border band following the outer and hole outlines, including curves.
   * Each entry is 8 floats: outer0, outer1, inner1, inner0.
   */
  contour(off: number, depth: number, maxSegs = 60): number[][] {
    const out: number[][] = [];
    for (const { p, k } of this.rings) {
      if (k === 2) continue;
      let ring: Vec2[] = []; for (let i = 0; i < p.length; i += 2) ring.push([p[i], p[i + 1]]);
      ring = ring.length > 24 ? simplify(ring, Math.max(0.5, (this.U + this.V) / 250)) : ring;
      const o = inset(ring, off), i = inset(ring, off + depth), n = ring.length;
      const ok = (q: Vec2, m: number) => this.clear(q[0], q[1], m);
      const good = o.map((q, j) => ok(q, off * 0.8) && ok(i[j], off + depth * 0.6) && this.cellAt(q[0], q[1]) !== 2 && this.cellAt(i[j][0], i[j][1]) !== 2);
      for (let j = 0; j < n; j++) {
        const m = (j + 1) % n; if (!good[j] || !good[m]) continue;
        const du = o[m][0] - o[j][0], dv = o[m][1] - o[j][1], l = Math.hypot(du, dv);
        if (l < 0.05 || (i[m][0] - i[j][0]) * du + (i[m][1] - i[j][1]) * dv <= 0) continue;
        const cu = (o[j][0] + o[m][0] + i[j][0] + i[m][0]) / 4, cv = (o[j][1] + o[m][1] + i[j][1] + i[m][1]) / 4;
        const mid: R = { u: cu, v: cv, hu: Math.max(0.05, l / 2 - 0.05), hv: depth * 0.45, c: du / l, s: dv / l };
        if (!this.exact(mid, 0.2) || !this.vacant({ ...mid, hu: mid.hu * 0.8, hv: mid.hv * 0.6 })) continue;
        out.push([o[j][0], o[j][1], o[m][0], o[m][1], i[m][0], i[m][1], i[j][0], i[j][1]]);
      }
    }
    out.length = Math.min(out.length, maxSegs);
    for (const q of out) {
      const du = q[2] - q[0], dv = q[3] - q[1], l = Math.hypot(du, dv);
      this.take({ u: (q[0] + q[2] + q[4] + q[6]) / 4, v: (q[1] + q[3] + q[5] + q[7]) / 4, hu: l / 2, hv: depth / 2, c: du / l, s: dv / l }, 0.3, true);
    }
    this.rebuild();
    return out;
  }
  cellAt(u: number, v: number) { const i = Math.floor(u / this.cell), j = Math.floor(v / this.cell); return i < 0 || j < 0 || i >= this.nU || j >= this.nV ? 1 : this.occ[j * this.nU + i]; }
  private clear(u: number, v: number, m: number) {
    if (!this.inside(u, v)) return false;
    const S = this.seg; for (let i = 0; i < S.length; i += 4) if (distToSeg(u, v, S[i], S[i + 1], S[i + 2], S[i + 3]) < m) return false;
    return true;
  }
  /** Greedy merge of the remaining free cells into coarse rectangles. */
  patches(step: number, max: number): R[] {
    const s = Math.max(1, Math.round(step / this.cell)), W = Math.floor(this.nU / s), H = Math.floor(this.nV / s), seen = new Uint8Array(W * H), out: R[] = [];
    const free = (i: number, j: number) => !seen[j * W + i] && this.count(i * s, j * s, i * s + s, j * s + s) === 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!free(i, j)) continue;
      let i1 = i + 1; while (i1 < W && free(i1, j)) i1++;
      let j1 = j + 1; outer: for (; j1 < H; j1++) { for (let t = i; t < i1; t++) if (!free(t, j1)) break outer; }
      for (let t = j; t < j1; t++) seen.fill(1, t * W + i, t * W + i1);
      const c = s * this.cell; out.push({ u: ((i + i1) / 2) * c, v: ((j + j1) / 2) * c, hu: ((i1 - i) / 2) * c, hv: ((j1 - j) / 2) * c });
    }
    return out.sort((a, b) => b.hu * b.hv - a.hu * a.hv).slice(0, max);
  }

  /** Free intervals along a strip of the given depth centred at v (or at u when `across`). */
  rows(mid: number, depth: number, minLen: number, across = false): [number, number][] {
    const c = this.cell, j0 = Math.floor((mid - depth / 2) / c + 1e-6), j1 = Math.ceil((mid + depth / 2) / c - 1e-6);
    const nA = across ? this.nV : this.nU, nB = across ? this.nU : this.nV;
    if (j0 < 0 || j1 > nB) return [];
    const out: [number, number][] = []; let st = -1;
    for (let i = 0; i <= nA; i++) {
      const free = i < nA && (across ? this.count(j0, i, j1, i + 1) : this.count(i, j0, i + 1, j1)) === 0;
      if (free && st < 0) st = i;
      if (!free && st >= 0) { if ((i - st) * c >= minLen) out.push([st * c, i * c]); st = -1; }
    }
    return out;
  }
}
