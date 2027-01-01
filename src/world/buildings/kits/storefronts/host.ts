// Reads the host kit's emitted geometry around each frontage, so signs find the open bay between
// columns, stand off relief and stay clear of host canopies, whatever the host kit builds.
import { clamp, rgbToHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { K_FACADE, K_LIGHT, K_PANE, K_PLAIN, K_TEXT } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Frontage, Hex } from '../../core/types';

const STRIDE = 16; // 3 × (s, h, d), bounds s0 h0 d0 s1 h1 d1, kind
const REACH = 12.5, ABOVE = 2.5;

export const localFrame = (f: Frontage): Frame => ({ x: f.a[0] - f.normal[0] * f.recess, y: f.floorY, z: f.a[2] - f.normal[1] * f.recess, tx: f.t[0], tz: f.t[1], nx: f.normal[0], nz: f.normal[1], len: f.width });

/** Overhanging host canopy in frontage coordinates. */
export interface Canopy { lo: number; hi: number; back: number; front: number; a: number; c: number; signed: boolean; /** the front edge curves or angles away */ curved: boolean }

/** Host triangles bucketed per frontage, in sink-local coordinates. */
export class HostIndex {
  private lists = new Map<string, number[]>();
  private frames = new Map<string, Frame>();
  private pos: Float32Array; private kind: Uint8Array; private tint: Uint8Array;

  constructor(ctx: BuildCtx) {
    const g = ctx.g, { pos, kind, tint, idx, cut } = g.peek();
    this.pos = pos; this.kind = kind; this.tint = tint;
    const from = ctx.hostFrom, end = g.indexCount, fs = ctx.frontages;
    if (from === undefined || from >= end || !fs.length) return;
    const y0 = ctx.b.groundY + 0.8, y1 = ctx.b.groundY + ctx.plan.height + ABOVE;
    const G = 8, grid = new Map<number, number[]>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
    const frs = fs.map((f) => { const r = localFrame(f); return { ...r, x: r.x - g.ox, z: r.z - g.oz }; });
    const lists: number[][] = fs.map(() => []);
    let X0 = 1e9, Z0 = 1e9, X1 = -1e9, Z1 = -1e9;
    fs.forEach((f, n) => {
      const r = frs[n]; this.lists.set(f.id, lists[n]); this.frames.set(f.id, r);
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      for (const s of [-0.4, f.width + 0.4]) for (const k of [-0.4, f.recess + REACH]) {
        const x = r.x + r.tx * s + r.nx * k, z = r.z + r.tz * s + r.nz * k;
        a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, z); d = Math.max(d, z);
      }
      X0 = Math.min(X0, a); Z0 = Math.min(Z0, b); X1 = Math.max(X1, c); Z1 = Math.max(Z1, d);
      for (let i = Math.floor(a / G); i <= Math.floor(c / G); i++) for (let j = Math.floor(b / G); j <= Math.floor(d / G); j++) {
        const q = key(i, j), l = grid.get(q); if (l) l.push(n); else grid.set(q, [n]);
      }
    });
    const seen = new Int32Array(fs.length).fill(-1);
    const visit = (ia: number, ib: number, ic: number, stamp: number) => {
      const A = ia * 3, B = ib * 3, C = ic * 3, ya = pos[A + 1], yb = pos[B + 1], yc = pos[C + 1];
      if ((ya > y1 && yb > y1 && yc > y1) || (ya < y0 && yb < y0 && yc < y0) || ia === ib) return;
      const xa = Math.min(pos[A], pos[B], pos[C]), xb = Math.max(pos[A], pos[B], pos[C]), za = Math.min(pos[A + 2], pos[B + 2], pos[C + 2]), zb = Math.max(pos[A + 2], pos[B + 2], pos[C + 2]);
      if (xb < X0 || xa > X1 || zb < Z0 || za > Z1) return;
      const i0 = Math.floor(Math.max(xa, X0) / G), i1 = Math.floor(Math.min(xb, X1) / G), j0 = Math.floor(Math.max(za, Z0) / G), j1 = Math.floor(Math.min(zb, Z1) / G);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const cell = grid.get(key(i, j)); if (!cell) continue;
        for (const n of cell) {
          if (seen[n] === stamp) continue; seen[n] = stamp;
          const r = frs[n], f = fs[n];
          const ax = pos[A] - r.x, az = pos[A + 2] - r.z, bx = pos[B] - r.x, bz = pos[B + 2] - r.z, cx = pos[C] - r.x, cz = pos[C + 2] - r.z;
          const da = ax * r.nx + az * r.nz, db = bx * r.nx + bz * r.nz, dc = cx * r.nx + cz * r.nz;
          if (Math.max(da, db, dc) < -0.3 || Math.min(da, db, dc) > f.recess + REACH) continue;
          const sa = ax * r.tx + az * r.tz, sb = bx * r.tx + bz * r.tz, sc = cx * r.tx + cz * r.tz;
          if (Math.max(sa, sb, sc) < -0.3 || Math.min(sa, sb, sc) > f.width + 0.3) continue;
          lists[n].push(ia, ib, ic);
        }
      }
    };
    for (let i = from; i < end; i += 3) visit(idx[i], idx[i + 1], idx[i + 2], i);
    if (cut.length) {
      const v0 = idx[from];
      for (let i = 0; i < cut.length; i += 3) if (cut[i] >= v0) visit(cut[i], cut[i + 1], cut[i + 2], -i - 10);
    }
  }

  /** Probe for one frontage, or null when there is no host geometry. */
  probe(f: Frontage, head: number): Probe | null {
    const l = this.lists.get(f.id), r = this.frames.get(f.id);
    if (!l || !r || !l.length) return null;
    const t = new Float32Array((l.length / 3) * STRIDE), P = this.pos;
    let wall: Hex | null = null, best = 0;
    for (let i = 0, o = 0; i < l.length; o += STRIDE) {
      const v = l[i];
      for (let k = 0; k < 9; k += 3, i++) {
        const q = l[i] * 3, x = P[q] - r.x, z = P[q + 2] - r.z;
        t[o + k] = x * r.tx + z * r.tz; t[o + k + 1] = P[q + 1] - r.y; t[o + k + 2] = x * r.nx + z * r.nz;
      }
      for (let k = 0; k < 3; k++) { const a = t[o + k], b = t[o + k + 3], c = t[o + k + 6]; t[o + 9 + k] = Math.min(a, b, c); t[o + 12 + k] = Math.max(a, b, c); }
      const kind = (t[o + 15] = this.kind[v * 4]);
      if (kind === K_PLAIN && Math.abs(t[o + 14]) < 0.06 && t[o + 14] - t[o + 11] < 0.02 && t[o + 10] < head && t[o + 12] > 0 && t[o + 9] < f.width) {
        const A = (t[o + 12] - t[o + 9]) * (t[o + 13] - t[o + 10]);
        if (A > best) { best = A; wall = rgbToHex(this.tint[v * 4], this.tint[v * 4 + 1], this.tint[v * 4 + 2]); }
      }
    }
    return new Probe(t, f, head, wall);
  }
}

/** Cross-section of the host around one frontage. All coordinates are in the frontage frame. */
export class Probe {
  /** clear opening at the arcade mouth */ a = 0; c: number;
  /** underside of the beam */ beam: number;
  /** inner face of the columns */ back: number;
  canopy: Canopy | null = null;
  /** depth of a host wall standing across the whole opening, or 0 */ shell = 0;

  constructor(private t: Float32Array, private f: Frontage, private head: number, readonly wall: Hex | null) {
    const R = f.recess, W = f.width, o0 = f.opening; this.c = W; this.beam = head; this.back = R;
    const mid = (o0.from + o0.to) / 2, occ: [number, number][] = [];
    for (let o = 0; o < t.length; o += STRIDE) {
      const s0 = t[o + 9], lo = t[o + 10], k0 = t[o + 11], s1 = t[o + 12], hi = t[o + 13], k1 = t[o + 14], kind = t[o + 15];
      if (kind === K_TEXT || kind === K_LIGHT) continue;
      if (k1 - k0 < 0.05 && k1 > 0.4 && s0 < o0.from + 0.3 && s1 > o0.to - 0.3 && lo < 1 && hi > o0.top) this.shell = Math.max(this.shell, k1);
      if (lo < 2.2 && hi > 2.2 && k0 > 0.35 && k1 < R + 0.4 && R > 0.8) {
        const u0 = this.slice(o, 2.2);
        if (u0) { occ.push(u0); if (u0[0] < W && u0[1] > 0) this.back = Math.min(this.back, k0); }
      }
      // A broad overhead slab reaching past the outer line is a canopy.
      if (hi - lo < 0.6 && k1 > R + 0.9 && k1 - k0 > 0.8 && lo > 2.3 && lo < Math.max(head + 1.5, 6.5) && kind !== K_FACADE && Math.min(s1, W) - Math.max(s0, 0) > Math.min(1.5, W * 0.4)) {
        const c = this.canopy;
        if (!c || lo < c.lo - 1.2) this.canopy = { lo, hi, back: k0, front: k1, a: s0, c: s1, signed: false, curved: false };
      }
    }
    // widen the slab to its fascia and note lettering the host already put there
    const C = this.canopy;
    if (C) {
      const base = C.lo;
      for (let o = 0; o < t.length; o += STRIDE) {
        const s0 = t[o + 9], lo = t[o + 10], k0 = t[o + 11], s1 = t[o + 12], hi = t[o + 13], k1 = t[o + 14], kind = t[o + 15];
        if (kind === K_TEXT || kind === K_LIGHT || kind === K_FACADE || lo < base - 1.25 || lo > base + 1.2 || hi - lo > 1.3 || s1 - s0 < 1 || s1 < Math.max(0, C.a - 3) || s0 > Math.min(W, C.c + 3)) continue;
        // thick slabs: whichever face came first, take in the other
        if (hi - lo < 0.6 && k1 - k0 > 0.8 && (lo >= base - 0.6 || k1 > R + 0.9)) {
          C.lo = Math.min(C.lo, lo); C.hi = Math.max(C.hi, hi); C.back = Math.min(C.back, k0); C.front = Math.max(C.front, k1); C.a = Math.min(C.a, s0); C.c = Math.max(C.c, s1);
        } else if (Math.abs(k0 - C.front) < 0.3 && k1 - k0 < 0.1) { C.hi = Math.max(C.hi, hi); C.lo = Math.min(C.lo, lo); }
      }
      // reach of the slab either side of the middle tells a straight fascia from a curved one
      const reach = (s: number) => {
        let m = -1e9;
        for (let o = 0; o < t.length; o += STRIDE) {
          if (t[o + 15] !== K_PLAIN || t[o + 13] - t[o + 10] > 0.6 || t[o + 10] < C.lo - 0.05 || t[o + 13] > C.hi + 0.05 || t[o + 9] > s || t[o + 12] < s) continue;
          for (let i = 0; i < 3; i++) {
            const p = o + i * 3, q = o + ((i + 1) % 3) * 3, u = t[p] - s, v = t[q] - s;
            if ((u > 0) !== (v > 0)) m = Math.max(m, t[p + 2] + ((t[q + 2] - t[p + 2]) * u) / (u - v));
          }
        }
        return m;
      };
      const cm = clamp(mid, C.a + 1.5, Math.max(C.a + 1.5, C.c - 1.5)), r0 = reach(cm - 1.4), r1 = reach(cm + 1.4);
      C.curved = Math.abs(r0 - r1) > 0.25 || Math.max(r0, r1) < C.front - 0.4;
      for (let o = 0; o < t.length; o += STRIDE) if (t[o + 15] === K_TEXT && Math.abs(t[o + 14] - C.front) < 0.6 && t[o + 10] > C.lo - 0.5 && t[o + 10] < C.hi + 1.4) C.signed = true;
    }
    if (R > 0.8) {
      occ.sort((p, q) => p[0] - q[0]);
      let best = 0, s = 0;
      const gap = (u: number, v: number) => {
        const score = v - u - Math.abs((u + v) / 2 - mid) * 0.3;
        if (v - u > 1 && score > best) { best = score; this.a = u; this.c = v; }
      };
      for (const [u, v] of occ) { if (u > s) gap(s, Math.min(u, W)); s = Math.max(s, v); if (s >= W) break; }
      if (s < W) gap(s, W);
      const m0 = this.a + (this.c - this.a) * 0.2, m1 = this.c - (this.c - this.a) * 0.2;
      this.beam = this.soffit(m0, m1, R - 0.6, R + 0.1, true);
    } else { this.a = o0.from; this.c = o0.to; }
  }

  /** Extent of the host glazing that continues either side of the opening at height y, as [a, c, depth]. */
  glassRun(y: number): [number, number, number] | null {
    const t = this.t, o0 = this.f.opening; let a = o0.from, c = o0.to, d = -1, hit = false;
    for (let o = 0; o < t.length; o += STRIDE) {
      if ((t[o + 15] !== K_FACADE && t[o + 15] !== K_PANE) || t[o + 14] - t[o + 11] > 0.05 || Math.abs(t[o + 14]) > 0.3 || t[o + 10] > y || t[o + 13] < y) continue;
      if (Math.abs(t[o + 12] - o0.from) < 0.5) { a = Math.min(a, t[o + 9]); d = t[o + 14]; hit = true; }
      if (Math.abs(t[o + 9] - o0.to) < 0.5) { c = Math.max(c, t[o + 12]); d = t[o + 14]; hit = true; }
    }
    return hit ? [a, c, d] : null;
  }

  private slice(o: number, y: number): [number, number] | null {
    const t = this.t; let u = 1e9, v = -1e9;
    for (let i = 0; i < 3; i++) {
      const p = o + i * 3, q = o + ((i + 1) % 3) * 3, ya = t[p + 1] - y, yb = t[q + 1] - y;
      if ((ya > 0) === (yb > 0)) continue;
      const s = t[p] + ((t[q] - t[p]) * ya) / (ya - yb); u = Math.min(u, s); v = Math.max(v, s);
    }
    return u <= v ? [u - 0.03, v + 0.03] : null;
  }

  private each(s0: number, h0: number, z0: number, s1: number, h1: number, z1: number, fn: (o: number) => void) {
    const t = this.t;
    for (let o = 0; o < t.length; o += STRIDE) {
      if (t[o + 12] < s0 || t[o + 9] > s1 || t[o + 13] < h0 || t[o + 10] > h1 || t[o + 14] < z0 || t[o + 11] > z1) continue;
      fn(o);
    }
  }

  /** Lowest overhead member across a span. `broad` ignores posts and joists. */
  soffit(s0: number, s1: number, z0: number, z1: number, broad = true, above = 2.3) {
    const t = this.t; let m = this.head;
    this.each(s0 + 0.02, above, z0, s1 - 0.02, m, z1, (o) => {
      const lo = t[o + 10];
      if (lo >= m || lo < above || t[o + 15] === K_LIGHT || t[o + 15] === K_TEXT) return;
      if (broad && t[o + 12] - t[o + 9] < Math.min(1, (s1 - s0) * 0.5)) return;
      m = lo;
    });
    return m;
  }

  /** Outermost host surface over a rectangle between depths z0 and z1, or z0. */
  outmost(s0: number, h0: number, s1: number, h1: number, z0 = 0, z1 = 0.6) {
    const t = this.t; let m = z0;
    this.each(s0 + 0.05, h0 + 0.02, z0, s1 - 0.05, h1 - 0.02, z1, (o) => { if (t[o + 14] > m && t[o + 14] <= z1 && t[o + 15] !== K_LIGHT) m = t[o + 14]; });
    return m;
  }

  /** Whether host geometry or host lettering occupies a box. */
  blocked(s0: number, h0: number, z0: number, s1: number, h1: number, z1: number) {
    let hit = false;
    this.each(s0, h0, z0, s1, h1, z1, (o) => { if (this.t[o + 15] !== K_LIGHT) hit = true; });
    return hit;
  }

  /** Depth at which a board clears the outer facade over a rectangle above the storey, or null over host signs. */
  mount(s0: number, h0: number, s1: number, h1: number) {
    const R = this.f.recess, t = this.t; let m = R, bad = false;
    this.each(s0, h0, R - 0.3, s1, h1, R + 3, (o) => {
      if (t[o + 15] === K_TEXT || t[o + 15] === K_PANE) bad = true;
      else if (t[o + 14] > m && t[o + 15] !== K_LIGHT && !(this.canopy && t[o + 13] <= this.canopy.hi + 0.05)) m = t[o + 14];
    });
    return bad || m > R + 1.4 ? null : clamp(m, R, R + 1.4);
  }
}
