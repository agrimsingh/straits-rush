import { frameAt, hash, type Frame } from '../kit/geom';
import type { Lod, TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import type { RoadEdge } from '../kit/types';
import { ATLAS, cellOf, CHARS, extent } from './styles';

/** A point on a stroke centreline. */
export interface P { x: number; y: number; z: number; up?: number }

/** Carriageway lookup used to clip paint and seat it on the road. */
export interface Ground {
  /** road height here, or null where paint may not lie */
  at(x: number, z: number, y: number): number | null;
  varies(x: number, z: number): boolean;
}

export const LIFT = 0.02;
/** Allowance where clipped road pieces interpolate heights a little differently. */
const EXTRA = 0.015;
const MARGIN = [0.04, 0.1, 0.2];

/** Samples the generated centreline of an edge, so offset lines run parallel to its kerbs. */
export class Track {
  readonly pts: ArrayLike<number>;
  readonly cum: ArrayLike<number>;
  /** left vector at each station, mitred to match the carriageway */
  private lx: ArrayLike<number>;
  private lz: ArrayLike<number>;
  /** When > 0, stations drop vertices that deviate less than this many metres. */
  tol = 0;
  private sparse(s0: number, s1: number, step: number): number[] {
    const c = this.cum, p = this.pts, out = [s0];
    let k = this.seg(s0) + 1, a = this.at(s0);
    while (k < c.length && c[k] < s1) {
      // extend the chord while every skipped vertex stays within tolerance
      let best = k;
      for (let m = k + 1; m <= c.length && c[Math.min(m, c.length - 1)] - a.s < step * 3; m++) {
        const sb = Math.min(c[Math.min(m, c.length - 1)], s1), b = this.at(sb);
        let ok = true;
        for (let i = k; i < m && c[i] < sb; i++) {
          const t = (c[i] - a.s) / (sb - a.s || 1);
          if (Math.hypot(p[i * 3] - (a.x + (b.x - a.x) * t), p[i * 3 + 2] - (a.z + (b.z - a.z) * t)) > this.tol || Math.abs(p[i * 3 + 1] - (a.y + (b.y - a.y) * t)) > this.tol * 0.3) { ok = false; break; }
        }
        if (!ok) break;
        best = m;
        if (sb >= s1) break;
      }
      if (best >= c.length || c[best] >= s1 - 0.3) break;
      if (c[best] - a.s > 0.3) { out.push(c[best]); a = this.at(c[best]); }
      k = best + 1;
    }
    out.push(s1);
    return out;
  }
  constructor(readonly e: RoadEdge, line: { n: number; s: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array; lx: Float64Array; lz: Float64Array }) {
    const p = new Float64Array(line.n * 3);
    for (let i = 0; i < line.n; i++) { p[i * 3] = line.x[i]; p[i * 3 + 1] = line.y[i]; p[i * 3 + 2] = line.z[i]; }
    this.pts = p; this.cum = line.s; this.lx = line.lx; this.lz = line.lz;
  }
  seg(s: number) {
    const c = this.cum;
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    return lo;
  }
  at(s: number, out: Frame = { x: 0, y: 0, z: 0, dx: 0, dz: 0, s: 0 }): Frame {
    const p = this.pts, c = this.cum, end = c[c.length - 1];
    s = s < 0 ? 0 : s > end ? end : s;
    const k = this.seg(s), j = Math.min(c.length - 1, k + 1), len = c[j] - c[k] || 1, t = (s - c[k]) / len, i = k * 3;
    out.x = p[i] + (p[j * 3] - p[i]) * t; out.y = p[i + 1] + (p[j * 3 + 1] - p[i + 1]) * t; out.z = p[i + 2] + (p[j * 3 + 2] - p[i + 2]) * t;
    const lx = this.lx[k] + (this.lx[j] - this.lx[k]) * t, lz = this.lz[k] + (this.lz[j] - this.lz[k]) * t, l = Math.hypot(lx, lz) || 1;
    const dx = -lz / l, dz = lx / l;
    out.dx = dx; out.dz = dz; out.s = s;
    return out;
  }
  /** Segment-true frame, for heading tests. */
  raw(s: number) { return frameAt(this.e.pts, this.e.cum, s); }
  pt(s: number, lat: number, dy = 0): P {
    const f = this.at(s, TMP), k = this.seg(f.s), j = k + 1, t = (f.s - this.cum[k]) / (this.cum[j] - this.cum[k] || 1);
    const sc = Math.hypot(this.lx[k] + (this.lx[j] - this.lx[k]) * t, this.lz[k] + (this.lz[j] - this.lz[k]) * t) * lat;
    const o: P = { x: f.x + f.dz * sc, y: f.y, z: f.z - f.dx * sc };
    if (dy) o.up = dy;
    return o;
  }
  /** Stations in [s0, s1] keeping original vertices and splitting evenly. Deterministic for a given span. */
  stations(s0: number, s1: number, step: number, dense = 0): number[] {
    if (dense) {
      const k = Math.max(1, Math.ceil((s1 - s0) / Math.min(step, this.tol > 0.05 ? 8 : 4)));
      const extra = Array.from({ length: k }, (_, i) => s0 + ((s1 - s0) * i) / k);
      const all = [...extra, ...this.sparseOr(s0, s1, step)].sort((a, b) => a - b), out = [s0];
      for (const s of all) if (s - out[out.length - 1] > 1 && s1 - s > 1) out.push(s);
      out.push(s1);
      return out;
    }
    return this.sparseOr(s0, s1, step);
  }
  private sparseOr(s0: number, s1: number, step: number): number[] {
    if (this.tol > 0) return this.sparse(s0, s1, step);
    const out = [s0], c = this.cum;
    let prev = s0;
    const add = (s: number) => {
      const k = Math.max(1, Math.ceil((s - prev) / step - 1e-6));
      for (let i = 1; i <= k; i++) out.push(prev + ((s - prev) * i) / k);
      prev = s;
    };
    for (let k = this.seg(s0) + 1; k < c.length && c[k] < s1 - 0.3; k++) if (c[k] > prev + 0.3) add(c[k]);
    add(s1);
    return out;
  }
}
const TMP: Frame = { x: 0, y: 0, z: 0, dx: 0, dz: 0, s: 0 };

/** Emits anti-aliased strokes and decals, owning each piece by its midpoint tile. */
export class Painter {
  readonly m: MeshBuilder;
  readonly lod: Lod;
  wear = 1;
  /** 0 freshly laid .. 1 long in service */
  age = 0.5;
  /** Age of the paint laid around (x, z); repainting happens in stretches. */
  private aged(x: number, z: number, salt = 0) {
    const i = Math.floor(x / 60), j = Math.floor(z / 60);
    return Math.min(1, Math.max(0, this.age + (hash(i * 7919 + j, 31 + salt) - 0.5) * 0.7));
  }
  /** Rejects a piece centred here. */
  reject: (x: number, y: number, z: number) => boolean = () => false;
  constructor(readonly ctx: TileCtx) { this.m = ctx.mesh('markings:flat'); this.lod = ctx.lod; }

  ground: Ground | null = null;
  anchor: P | null = null;
  /** When set, a stroke that would be clipped is dropped whole. */
  whole = false;

  private on(x: number, y: number, z: number) {
    return !this.reject(x, y, z) && (!this.ground || this.ground.at(x, z, y) !== null);
  }
  /** Whether a stroke of half width h centred here lies wholly on the road. */
  private fits(x: number, y: number, z: number, nx: number, nz: number, h: number) {
    return this.on(x, y, z) && (h < 0.12 || (this.on(x + nx * h, y, z + nz * h) && this.on(x - nx * h, y, z - nz * h)));
  }
  ok(p: P) { return this.on(p.x, p.y, p.z); }
  /** True when the polyline lies on the road along its whole length. */
  clear(pts: P[], h = 0.1, step = 1): boolean {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1e-3) continue;
      const n = Math.ceil(L / step), nx = (b.z - a.z) / L, nz = -(b.x - a.x) / L;
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n;
        if (!this.on(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false;
        if (h >= 0.12 && !this.fits(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, nx, nz, h)) return false;
      }
    }
    return true;
  }
  /** True when a rotated rectangle of half sizes hw, hl lies on the road. */
  area(c: P, dx: number, dz: number, hw: number, hl: number): boolean {
    if (!this.on(c.x, c.y, c.z)) return false;
    for (const f of [-hl, 0, hl]) for (const r of [-hw, hw]) if (!this.on(c.x - dz * r + dx * f, c.y, c.z + dx * r + dz * f)) return false;
    return this.on(c.x + dx * hl, c.y, c.z + dz * hl) && this.on(c.x - dx * hl, c.y, c.z - dz * hl);
  }
  private seat(p: P): P {
    const g = this.ground ? this.ground.at(p.x, p.z, p.y) : null;
    const y = g === null ? p.y : g + (this.ground!.varies(p.x, p.z) ? EXTRA : 0);
    return { x: p.x, y: y + (p.up ?? 0), z: p.z };
  }
  /** Stroke through `pts`, clipped to the carriageway. Short fragments are dropped. */
  stroke(style: number, pts: P[], v0 = 0, flip = false, vs?: number[]) {
    const n = pts.length;
    if (n < 2) return;
    const ext = extent(style), h = ext + MARGIN[this.lod], probe = Math.max(0.12, Math.min(ext, 0.3));
    const step = this.lod ? 3 : 1.5;
    let out: P[] = [], ov: number[] = [], cutAny = false, total = 0;
    const runs: { p: P[]; v: number[] }[] = [];
    const flush = () => { if (out.length > 1) runs.push({ p: out, v: ov }); out = []; ov = []; };
    const put = (p: P, w: number) => { out.push(p); ov.push(w); };
    let v = v0, open = false, started = false;
    for (let i = 0; i + 1 < n; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1e-3) continue;
      const va = vs ? vs[i] : v, vb = vs ? vs[i + 1] : v + L;
      v = vb; total += L;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      const owned = this.ctx.owns(mx, mz);
      if (!owned) { cutAny = cutAny || (this.whole && !this.clear([a, b])); flush(); started = false; continue; }
      const nx = (b.z - a.z) / L, nz = -(b.x - a.x) / L;
      const at = (t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, up: a.up });
      const test = (t: number) => this.fits(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, nx, nz, probe);
      const edge = (good: number, bad: number) => { for (let k = 0; k < 5; k++) { const m = (good + bad) / 2; if (test(m)) good = m; else bad = m; } return good; };
      const k = Math.max(1, Math.ceil(L / step));
      if (!started) { open = test(0); started = true; if (open) put(a, va); else cutAny = true; }
      const sub = this.ground && L > 6 && this.ground.varies(mx, mz) ? Math.ceil(L / 5) : 1;
      let lastT = 0, nextSub = 1;
      const advance = (t: number) => { while (nextSub < sub && nextSub / sub < t) { const u = nextSub / sub; if (u > lastT + 0.05) put(at(u), va + (vb - va) * u); nextSub++; } };
      for (let q = 1; q <= k; q++) {
        const t = q / k, good = test(t);
        if (good === open) continue;
        cutAny = true;
        if (good) { const u = edge(t, (q - 1) / k); put(at(u), va + (vb - va) * u); lastT = u; }
        else { const u = edge((q - 1) / k, t); advance(u); put(at(u), va + (vb - va) * u); flush(); }
        open = good;
      }
      if (open) { advance(1); put(b, vb); }
    }
    flush();
    if (cutAny && this.whole) return;
    for (const r of runs) {
      let len = 0; for (let i = 1; i < r.p.length; i++) len += Math.hypot(r.p[i].x - r.p[i - 1].x, r.p[i].z - r.p[i - 1].z);
      if (len < 0.05 || (cutAny && len < Math.min(1.5, total * 0.8))) continue;
      const sp = r.p.map((p) => this.seat(p));
      if (sp.length > 2) {
        // merge nearly collinear interior points
        const q = [sp[0]], w = [r.v[0]], tol = this.lod ? 0.06 : 0.012;
        let a = 0;
        for (let i = 2; i <= sp.length; i++) {
          const A = sp[a], B = sp[Math.min(i, sp.length - 1)], ex = B.x - A.x, ez = B.z - A.z, l2 = ex * ex + ez * ez || 1;
          let ok = i < sp.length;
          for (let k = a + 1; ok && k < i; k++) {
            const C = sp[k], t = ((C.x - A.x) * ex + (C.z - A.z) * ez) / l2;
            ok = Math.abs(((C.x - A.x) * ez - (C.z - A.z) * ex) / Math.sqrt(l2)) < tol && Math.abs(C.y - (A.y + (B.y - A.y) * t)) < (this.lod ? 0.03 : 0.008);
          }
          if (!ok) { a = i - 1; q.push(sp[a]); w.push(r.v[a]); }
        }
        this.emit(style, q, w, h, flip);
      } else this.emit(style, sp, r.v, h, flip);
    }
  }
  /** v is the pattern phase at each point; flip mirrors across. */
  private emit(style: number, pts: P[], vs: number[], h: number, flip: boolean) {
    const n = pts.length, m = this.m;
    m.sid = style; m.r = this.wear / 2; m.g = this.aged(pts[0].x, pts[0].z); m.b = m.ao = 1;
    let last = -1;
    for (let i = 0; i + 1 < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1e-3) { last = -1; continue; }
      const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
      if (last < 0) last = this.pair(pts, i, dx, dz, h, vs[i], flip);
      const next = this.pair(pts, i + 1, dx, dz, h, vs[i + 1], flip);
      // left (+across when unflipped) is vertex 1
      if (flip) { m.tri(last, last + 1, next + 1); m.tri(last, next + 1, next); }
      else { m.tri(last, next, next + 1); m.tri(last, next + 1, last + 1); }
      last = next;
    }
  }
  private pair(pts: P[], i: number, dx: number, dz: number, h: number, v: number, flip: boolean) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let scale = 1;
    if (i > 0 && i < pts.length - 1) {
      let ux = p.x - a.x, uz = p.z - a.z, wx = b.x - p.x, wz = b.z - p.z;
      const lu = Math.hypot(ux, uz), lw = Math.hypot(wx, wz);
      if (lu > 1e-4 && lw > 1e-4) {
        ux /= lu; uz /= lu; wx /= lw; wz /= lw;
        const mx = ux + wx, mz = uz + wz, l = Math.hypot(mx, mz);
        if (l > 0.5) { dx = mx / l; dz = mz / l; scale = 1 / Math.max(0.6, dx * ux + dz * uz); }
      }
    }
    // across axis = left of travel
    const sg = flip ? -1 : 1, ax = dz * sg, az = -dx * sg, m = this.m, o = h * scale;
    m.glow = Math.atan2(az, ax);
    const k = m.v(p.x - ax * o, p.y + LIFT, p.z - az * o, 0, 1, 0, -h, v);
    m.v(p.x + ax * o, p.y + LIFT, p.z + az * o, 0, 1, 0, h, v);
    return k;
  }

  /** Straight stroke split into pieces no longer than `step`. */
  line(style: number, a: P, b: P, y?: (x: number, z: number) => number, step = 6, v0 = 0) {
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L < 0.05) return;
    const k = Math.max(1, Math.ceil(L / step));
    const pts: P[] = [];
    for (let i = 0; i <= k; i++) {
      const t = i / k, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      pts.push({ x, y: y ? y(x, z) : a.y + (b.y - a.y) * t, z, up: a.up });
    }
    this.stroke(style, pts, v0);
  }

  /**
   * Decal centred at c with content size w (across) by l (along), top toward (dx, dz).
   * Whole decal owned by its centre; nothing is drawn when any part would leave the road.
   */
  decal(style: number, g: string, c: P, dx: number, dz: number, w: number, l: number, slope = 0) {
    if (!this.ctx.owns(c.x, c.z) || !this.area(c, dx, dz, w * 0.4, l * 0.45)) return false;
    this.glyph(style, g, c, dx, dz, w, l, slope, true);
    return true;
  }
  private glyph(style: number, g: string, c: P, dx: number, dz: number, w: number, l: number, slope: number, lanes = false) {
    const q = cellOf(g);
    if (!q) return;
    const m = this.m;
    m.sid = style; m.glow = 0; m.r = this.wear / 2; m.g = this.aged(c.x, c.z, 1);
    const hw = (w / 2) * (q.w / (q.w - 2 * q.pad)), hl = (l / 2) * (q.h / (q.h - 2 * q.pad));
    const rx = -dz, rz = dx; // right of travel
    const u0 = q.x / ATLAS, u1 = (q.x + q.w) / ATLAS, t0 = q.y / ATLAS, t1 = (q.y + q.h) / ATLAS;
    const V = (r: number, f: number, u: number, t: number) => {
      const x = c.x + rx * r + dx * f, z = c.z + rz * r + dz * f, fy = c.y + slope * f;
      m.b = lanes ? (r > 0 ? 1 : 0) : 0.5; m.ao = f > 0 ? 1 : 0;
      return m.v(x, this.seat({ x, y: fy, z, up: c.up }).y + LIFT, z, 0, 1, 0, u, t);
    };
    const i = V(-hw, -hl, u0, t1);
    V(hw, -hl, u1, t1); V(hw, hl, u1, t0); V(-hw, hl, u0, t0);
    m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
  }

  /** One row of elongated road lettering centred at c, drawn only in full. */
  text(style: number, str: string, c: P, dx: number, dz: number, maxW: number, h = 2.4, slope = 0) {
    const chars = [...str.toUpperCase()].filter((ch) => ch === ' ' || CHARS.includes(ch));
    const o = this.anchor ?? c;
    if (!chars.length || !this.ctx.owns(o.x, o.z)) return false;
    const adv = (ch: string) => (ch === ':' ? 0.45 : ch === '-' ? 0.7 : ch === ' ' ? 0.6 : 1);
    const total = chars.reduce((s, ch) => s + adv(ch), 0);
    const unit = Math.min(0.85, maxW / total);
    if (!this.anchor && !this.area(c, dx, dz, (total * unit) / 2, h / 2)) return false;
    let x = (-total * unit) / 2;
    for (const ch of chars) {
      const a = adv(ch) * unit, r = x + a / 2;
      x += a;
      if (ch === ' ') continue;
      this.glyph(style, ch, { x: c.x - dz * r, y: c.y, z: c.z + dx * r }, dx, dz, a * 0.8, h, slope);
    }
    return true;
  }
}
