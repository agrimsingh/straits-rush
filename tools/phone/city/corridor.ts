/** The drivable volume of one track: every route, shortcut, rail, glide and transfer. */
import { clearanceMask } from '../../../src/sim/track/clearance';
import type { Track } from '../../../src/sim/track/track';
import type { Vec2 } from '../../../src/world/buildings/core/types';
import { clipRing, pointInPoly, bbox } from '../../../src/world/buildings/core/geom';

export interface Seg {
  ax: number; az: number; bx: number; bz: number;
  /** Half widths left and right of travel. */
  l: number; r: number;
  y: number; y1: number;
  lo: number; hi: number;
  air: boolean; kind: string;
  style?: string;
}

const C = 32;
const key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048;

export interface Near { d: number; seg: Seg; px: number; pz: number; t: number }

export class Corridor {
  segs: Seg[] = [];
  grid = new Map<number, Seg[]>();
  bounds = [Infinity, Infinity, -Infinity, -Infinity];
  /** Coarse samples for long-range distance. */
  coarse: { x: number; z: number; y: number }[] = [];

  constructor(readonly track: Track, readonly margin = 1.2) {
    const mask = clearanceMask(track), d = track.data;
    for (const c of mask.chunks) {
      const st = c.st;
      for (let i = c.a; i < c.b; i++) {
        const j = st.ix(i + 1);
        const sm = d.paths[st.index].samples, m0 = sm[i], m1 = sm[j] ?? m0;
        let l = Math.max(st.hw[i] + st.shL[i] + (m0?.runoffL ?? 0), st.hw[j] + st.shL[j] + (m1?.runoffL ?? 0)), r = Math.max(st.hw[i] + st.shR[i] + (m0?.runoffR ?? 0), st.hw[j] + st.shR[j] + (m1?.runoffR ?? 0));
        // the track view roofs the arcade shortcut with its own shophouses
        if (st.style[i] === 'arcade') { const back = d.paths[st.index].branch?.side ?? 1; if (back > 0) l += 5.5; else r += 5.5; }
        let lo = Math.min(st.y[i], st.y[j]) - 1.5 - Math.abs(st.g[i]) * Math.max(l, r), hi = Math.max(st.y[i], st.y[j]) + Math.max(8, st.headroom[i]);
        if (c.air) {
          l = r = Math.max(l, r, st.airHalf[i]);
          const g = d.glides.find((q) => q.path === st.index && i * st.sp >= q.s0 - 1 && i * st.sp < q.s1);
          if (g) { l = r = Math.max(l, g.halfWidth); lo = Math.min(st.y[i], st.airFloor[i]) - 4; hi = st.y[i] + g.above + 6; }
          else { lo = Math.min(lo, c.y0); hi = Math.max(hi, c.y1); }
        }
        this.add({ ax: st.x[i], az: st.z[i], bx: st.x[j], bz: st.z[j], l, r, y: st.y[i], y1: st.y[j], lo, hi, air: c.air, kind: c.kind, style: st.style[i] });
        if (i % 8 === 0) this.coarse.push({ x: st.x[i], y: st.y[i], z: st.z[i] });
      }
    }
    const line = (pts: { x: number; y: number; z: number }[], hw: number, below: number, above: number, kind: string, air: boolean) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1];
        this.add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, l: hw, r: hw, y: a.y, y1: b.y, lo: Math.min(a.y, b.y) - below, hi: Math.max(a.y, b.y) + above, air, kind });
      }
    };
    for (const r of d.rails) line(r.points, 3, 1.5, 6, 'rail', false);
    for (const t of d.transfers) line(t.points, t.halfWidth + 4, 6, 10, 'scripted', true);
    for (const g of d.glides) {
      for (const r of g.fork?.routes ?? []) line(r.points, r.halfWidth + 4, g.below, g.above, 'glide', true);
      for (const r of g.rings) line([r.pos, { x: r.pos.x + r.dir.x, y: r.pos.y, z: r.pos.z + r.dir.z }], r.radius + 3, r.radius + 3, r.radius + 3, 'glide', true);
      for (const u of g.updrafts) this.add({ ax: u.x, az: u.z, bx: u.x + 0.1, bz: u.z, l: u.radius + 3, r: u.radius + 3, y: u.bottom, y1: u.bottom, lo: u.bottom, hi: u.top, air: true, kind: 'glide' });
    }
    for (const w of d.wallRides) line(w.points, 2.5, 1.5, w.height + 3, 'wall', false);
    this.reserve();
    this.findVistas();
  }

  /** Points along the sight lines that run on past the end of each straight. */
  vistas: { x: number; z: number; dx: number; dz: number; s: number }[] = [];
  /** True when a wall at (x, z) facing (nx, nz) closes the view down a straight. */
  vista(x: number, z: number, nx: number, nz: number, half: number) {
    for (const v of this.vistas) {
      if (v.dx * nx + v.dz * nz > -0.5) continue;
      const ox = x - v.x, oz = z - v.z, al = ox * v.dx + oz * v.dz;
      if (al > 0 && al < 160 && Math.abs(ox * v.dz - oz * v.dx) < half + 8) return true;
    }
    return false;
  }
  private findVistas() {
    const st = this.track.strips[0], step = Math.max(1, Math.round(20 / st.sp));
    let run = 0;
    for (let i = 0; i < st.n; i += step) {
      const j = st.ix(i + step * 2), k = st.ix(i + step);
      if (!st.closed && i + step * 2 >= st.n) break;
      const turn = st.fx[i] * st.fx[j] + st.fz[i] * st.fz[j];
      if (st.fx[i] * st.fx[k] + st.fz[i] * st.fz[k] > 0.995) run += 20;
      if (run >= 60 && turn < 0.93 && st.solid[i]) { this.vistas.push({ x: st.x[i], z: st.z[i], dx: st.fx[i], dz: st.fz[i], s: i * st.sp }); run = 0; }
      else if (turn < 0.93) run = 0;
    }
  }

  /** Ground beside the route that the track view furnishes with stands and set pieces. */
  reserved: { x: number; z: number; r: number }[] = [];
  isReserved(x: number, z: number, r = 0) { return this.reserved.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r); }
  private reserve() {
    const d = this.track.data, st = this.track.strips[0];
    const loc = (l: any): number => l === undefined ? 0 : typeof l === 'number' ? l : typeof l === 'string' ? st.anchors[l] ?? d.paths[0].anchors[l] ?? 0 : Array.isArray(l) ? this.track.locateOn(0, l[0], st.y[0], l[1]).s : (l.frac !== undefined ? l.frac * st.length : loc(l.at)) + (l.plus ?? 0);
    const zone = (s0: number, s1: number, side: number, out: number, r: number) => {
      for (let s = s0; s <= s1; s += r) {
        const i = st.ix(Math.max(0, Math.min(st.closed ? Infinity : st.n - 1, Math.round(s / st.sp))) + (st.closed ? st.n * 4 : 0));
        const w = st.hw[i] + out;
        this.reserved.push({ x: st.x[i] + st.fz[i] * w * side, z: st.z[i] - st.fx[i] * w * side, r });
      }
    };
    for (const q of ((d.meta?.dressing as any)?.stands ?? []) as any[]) {
      if (q.path && q.path !== 'main') continue;
      const s = loc(q.at), L = q.length ?? 48, depth = (q.rows ?? 10) * 0.85 + (q.setback ?? 3) + 2;
      zone(s - L / 2 - 20, s + L / 2 + 20, q.side === 'left' ? 1 : -1, depth / 2, depth / 2 + 4);
    }
    if (d.id === 'marina-night') for (const [s, sd] of [[2050, 1], [2170, -1], [2440, -1], [2475, 1], [60, -1]]) zone(s - 20, s + 20, sd, 14, 14);
    if (d.id === 'chinatown-sprint') for (const [s, sd] of [[1010, 1], [700, -1], [780, 1]]) zone(s - 10, s + 10, sd, 14, 14);
  }

  add(s: Seg) {
    this.segs.push(s);
    const e = Math.max(s.l, s.r);
    const x0 = Math.min(s.ax, s.bx) - e, x1 = Math.max(s.ax, s.bx) + e, z0 = Math.min(s.az, s.bz) - e, z1 = Math.max(s.az, s.bz) + e;
    const b = this.bounds; b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], z0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], z1);
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) {
      const k = key(i, j), l = this.grid.get(k); if (l) l.push(s); else this.grid.set(k, [s]);
    }
  }

  around(x0: number, z0: number, x1: number, z1: number): Set<Seg> {
    const out = new Set<Seg>();
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) for (const s of this.grid.get(key(i, j)) ?? []) out.add(s);
    return out;
  }

  static dist(s: Seg, x: number, z: number, out?: Near): number {
    const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0;
    const px = s.ax + dx * t, pz = s.az + dz * t;
    const left = (x - s.ax) * dz - (z - s.az) * dx >= 0;
    if (out) { out.px = px; out.pz = pz; out.t = t; out.seg = s; }
    return Math.hypot(x - px, z - pz) - (left ? s.l : s.r);
  }

  /** Nearest corridor edge within `max` metres, optionally limited to a height span. */
  near(x: number, z: number, max = 30, lo = -Infinity, hi = Infinity, filter?: (s: Seg) => boolean): Near | null {
    let best: Near | null = null; const tmp = {} as Near;
    for (const s of this.around(x - max, z - max, x + max, z + max)) {
      if (s.hi < lo || s.lo > hi || (filter && !filter(s))) continue;
      const d = Corridor.dist(s, x, z, tmp);
      if (d < max && (!best || d < best.d)) best = { ...tmp, d };
    }
    return best;
  }
  dist(x: number, z: number, max = 30, lo = -Infinity, hi = Infinity) { return this.near(x, z, max, lo, hi)?.d ?? max; }

  private field: Float32Array | null = null;
  private fx = 0; private fz = 0; private fn = 0;
  /** Distance to the nearest centre line, from a 16 m field. */
  far(x: number, z: number): number {
    const R = 16;
    if (!this.field) {
      const b = this.bounds, pad = 3200;
      this.fx = b[0] - pad; this.fz = b[1] - pad; this.fn = Math.ceil((Math.max(b[2] - b[0], b[3] - b[1]) + 2 * pad) / R);
      const n = this.fn, f = (this.field = new Float32Array(n * n).fill(1e6));
      for (const s of this.segs) f[Math.floor((s.az - this.fz) / R) * n + Math.floor((s.ax - this.fx) / R)] = 0;
      const D = R * Math.SQRT2;
      for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; f[k] = Math.min(f[k], f[k - 1] + R, f[k - n] + R, f[k - n - 1] + D, f[k - n + 1] + D); }
      for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; f[k] = Math.min(f[k], f[k + 1] + R, f[k + n] + R, f[k + n + 1] + D, f[k + n - 1] + D); }
    }
    const i = Math.max(0, Math.min(this.fn - 1, Math.floor((x - this.fx) / R))), j = Math.max(0, Math.min(this.fn - 1, Math.floor((z - this.fz) / R)));
    return this.field[j * this.fn + i];
  }
  /** Distance from a footprint to the corridor edge. */
  polyDist(poly: Vec2[], c: Vec2): number {
    let f = this.far(c[0], c[1]);
    for (const q of poly) f = Math.min(f, this.far(q[0], q[1]));
    if (f > 80) return f;
    let b = f;
    const step = Math.max(1, Math.floor(poly.length / 16));
    for (let i = 0; i < poly.length; i += step) b = Math.min(b, this.dist(poly[i][0], poly[i][1], 80));
    return Math.max(0, b);
  }

  /** Deepest intrusion of a footprint into the corridor grown by margin. */
  hit(poly: Vec2[], lo: number, hi: number, margin = this.margin): { seg: Seg; depth: number } | null {
    const b = bbox(poly);
    let best: { seg: Seg; depth: number } | null = null;
    for (const s of this.around(b[0] - margin, b[1] - margin, b[2] + margin, b[3] + margin)) {
      if (s.hi < lo || s.lo > hi) continue;
      const e = Math.max(s.l, s.r) + margin;
      if (Math.max(s.ax, s.bx) + e < b[0] || Math.min(s.ax, s.bx) - e > b[2] || Math.max(s.az, s.bz) + e < b[1] || Math.min(s.az, s.bz) - e > b[3]) continue;
      let d = Infinity;
      if (pointInPoly(s.ax, s.az, poly) || pointInPoly(s.bx, s.bz, poly)) d = -Math.max(s.l, s.r);
      else for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        d = Math.min(d, Corridor.dist(s, p[0], p[1]));
        // corridor point against the footprint edge
        const ex = q[0] - p[0], ez = q[1] - p[1], l2 = ex * ex + ez * ez || 1;
        for (const [cx, cz] of [[s.ax, s.az], [s.bx, s.bz]]) {
          const t = Math.max(0, Math.min(1, ((cx - p[0]) * ex + (cz - p[1]) * ez) / l2));
          d = Math.min(d, Corridor.dist(s, p[0] + ex * t, p[1] + ez * t));
        }
        if (crosses(s, p, q)) d = -Math.max(s.l, s.r);
      }
      if (d < margin && (!best || margin - d > best.depth)) best = { seg: s, depth: margin - d };
    }
    return best;
  }

  /** Trims a footprint back from the corridor with straight cuts. Null when too little is left. */
  trim(poly: Vec2[], lo: number, hi: number, c: Vec2, margin = this.margin): Vec2[] | null {
    let p = poly;
    for (let k = 0; k < 6; k++) {
      const h = this.hit(p, lo, hi, margin);
      if (!h) return p;
      const s = h.seg;
      let dx = s.bx - s.ax, dz = s.bz - s.az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      let cx = 0, cz = 0; for (const q of p) { cx += q[0]; cz += q[1]; } cx /= p.length; cz /= p.length;
      if (k === 0) { cx = c[0]; cz = c[1]; }
      const left = (cx - s.ax) * dz - (cz - s.az) * dx >= 0;
      const nx = left ? dz : -dz, nz = left ? -dx : dx, w = (left ? s.l : s.r) + margin + 0.15;
      p = clipRing(p, s.ax + nx * w, s.az + nz * w, nx, nz);
      if (p.length < 3) return null;
    }
    return this.hit(p, lo, hi, margin) ? null : p;
  }
}

function crosses(s: Seg, p: Vec2, q: Vec2) {
  const X = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  return X(s.ax, s.az, s.bx, s.bz, p[0], p[1]) * X(s.ax, s.az, s.bx, s.bz, q[0], q[1]) < 0 && X(p[0], p[1], q[0], q[1], s.ax, s.az) * X(p[0], p[1], q[0], q[1], s.bx, s.bz) < 0;
}
