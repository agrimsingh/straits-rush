// Keeps props out of every volume a racer can occupy: all paths and shortcuts, racing lines, rails,
// glide corridors and transfers.
import type { Track } from '../../sim/track/track';
import type { Vec3 } from '../../sim/track/types';
import { EDGE_VIS } from './tuning';

const T = EDGE_VIS.race;

interface Seg { ax: number; az: number; bx: number; bz: number; l: number; r: number; y0: number; y1: number; ja: boolean; jb: boolean }

/** Spatial hash of capsules with a vertical extent. `l` and `r` reach left and right of travel. */
export class Volumes {
  private cells = new Map<number, Seg[]>();
  private static key(i: number, j: number) { return (i + 8192) * 16384 + j + 8192; }
  /** `ja` and `jb` mark ends joined to a neighbouring strip, where the wedge on the outside of a bend is filled. */
  add(a: Vec3, b: Vec3, l: number, r: number, y0: number, y1: number, ja = false, jb = false) {
    const s: Seg = { ax: a.x, az: a.z, bx: b.x, bz: b.z, l, r, y0, y1, ja, jb }, m = Math.max(l, r);
    for (let i = Math.floor((Math.min(a.x, b.x) - m) / 16); i <= Math.floor((Math.max(a.x, b.x) + m) / 16); i++)
      for (let j = Math.floor((Math.min(a.z, b.z) - m) / 16); j <= Math.floor((Math.max(a.z, b.z) + m) / 16); j++) {
        const k = Volumes.key(i, j), c = this.cells.get(k);
        if (c) c.push(s); else this.cells.set(k, [s]);
      }
  }
  line(pts: readonly Vec3[], r: number, below: number, above: number) {
    for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; this.add(a, b, r, r, Math.min(a.y, b.y) - below, Math.max(a.y, b.y) + above, i > 0, i + 2 < pts.length); }
  }
  /** True when a column of radius `pad` from y0 to y1 touches any volume. */
  hits(x: number, z: number, y0: number, y1: number, pad = 0): boolean {
    const i0 = Math.floor((x - pad) / 16), i1 = Math.floor((x + pad) / 16), j0 = Math.floor((z - pad) / 16), j1 = Math.floor((z + pad) / 16);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = this.cells.get(Volumes.key(i, j));
      if (c) for (const s of c) {
        if (y1 < s.y0 || y0 > s.y1) continue;
        const ex = s.bx - s.ax, ez = s.bz - s.az, L2 = ex * ex + ez * ez;
        const t = L2 > 1e-9 ? ((x - s.ax) * ex + (z - s.az) * ez) / L2 : 0;
        if (t >= 0 && t <= 1 && L2 > 1e-9) {
          // Left of travel (ex, ez) is (ez, -ex).
          const d = ((x - s.ax) * ez - (z - s.az) * ex) / Math.sqrt(L2);
          if (d < s.l + pad && -d < s.r + pad) return true;
        } else {
          const px = t < 0 ? s.ax : s.bx, pz = t < 0 ? s.az : s.bz, m = Math.min(s.l, s.r) + pad;
          // Round only the outer ends of symmetric capsules; strips end square apart from the padding.
          const joined = t < 0 ? s.ja : s.jb;
          const reach = s.l === s.r && this.round ? m : joined ? ((x - s.ax) * ez - (z - s.az) * ex >= 0 ? s.l : s.r) + pad : pad;
          if (reach > 0 && (x - px) ** 2 + (z - pz) ** 2 < reach * reach) return true;
        }
      }
    }
    return false;
  }
  constructor(private round = true) {}
}

export class CourseGuard {
  readonly ground = new Volumes(false);
  readonly lines = new Volumes();
  readonly air = new Volumes();

  constructor(t: Track) {
    const d = t.data;
    for (const p of d.paths) {
      const Q = p.samples, n = Q.length, st = t.strips[p.index];
      const segs = p.closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = Q[i], b = Q[(i + 1) % n];
        const ja = (p.closed || i > 0) && !!Q[(i + n - 1) % n].solid === !!a.solid, jb = (p.closed || i + 1 < segs) && !!b.solid === !!a.solid;
        const lo = Math.min(a.pos.y, b.pos.y), hi = Math.max(a.pos.y, b.pos.y);
        if (a.solid) {
          const l = Math.max(a.halfWidth + a.shoulderL + a.runoffL, b.halfWidth + b.shoulderL + b.runoffL);
          const r = Math.max(a.halfWidth + a.shoulderR + a.runoffR, b.halfWidth + b.shoulderR + b.runoffR);
          this.ground.add(a.pos, b.pos, l, r, lo - 1.5, hi + Math.max(4, Math.min(a.headroom || 6, 8)), ja, jb);
        } else {
          const h = Math.max(a.halfWidth, st.airHalf[Math.min(i, st.segs - 1)] || 0) + T.glideMargin;
          this.air.add(a.pos, b.pos, h, h, lo - 12, hi + 20, ja, jb);
        }
      }
    }
    for (const g of d.glides) {
      const p = d.paths[g.path], h = g.halfWidth + T.glideMargin;
      const fly = (s: number) => g.flightY + g.flightSlope * (s - g.s0);
      let prev: Vec3 | null = null;
      for (let s = g.s0; s <= Math.max(g.s1, g.landing1) + 0.1; s += 6) {
        const q = t.pointAt(p.index, s), y = s <= g.s1 ? fly(s) : q.y;
        if (prev) this.air.add(prev, q, h, h, Math.min(prev.y, y) - g.below - 4, Math.max(prev.y, y) + g.above);
        prev = { x: q.x, y, z: q.z };
      }
      for (const r of g.fork?.routes ?? []) this.air.line(r.points, r.halfWidth + T.glideMargin, g.below + 4, g.above);
      for (const u of g.updrafts) { const c = { x: u.x, y: u.bottom, z: u.z }; this.air.add(c, c, u.radius + T.glideMargin, u.radius + T.glideMargin, u.bottom - 4, u.top); }
      for (const r of g.rings) this.air.add(r.pos, r.pos, r.radius + T.glideMargin, r.radius + T.glideMargin, r.pos.y - r.radius - 4, r.pos.y + r.radius);
    }
    for (const tr of d.transfers) this.air.line(tr.points, tr.halfWidth + T.glideMargin, 10, 10);
    for (const l of d.lines) this.lines.line(l.points, T.lineMargin, 2, 4);
    for (const r of d.rails) this.lines.line(r.points, T.lineMargin + 1, 3, 4);
    for (const w of d.wallRides) this.lines.line(w.points, T.lineMargin, 3, w.height + 2);
    for (const g of d.grid) this.lines.add(g, g, 3, 3, g.y - 2, g.y + 4);
  }

  /** True when a prop standing at (x, y, z) stays clear of racers. */
  clear(x: number, y: number, z: number, pad = T.margin): boolean {
    const top = y + T.headroom;
    return !this.ground.hits(x, z, y, top, pad) && !this.lines.hits(x, z, y, top, 0) && !this.air.hits(x, z, y, top, pad);
  }
}
