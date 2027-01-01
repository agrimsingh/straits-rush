// Unwrapped progress along one course path, continuing onto its parents beyond either end.
import { wrapAngle } from '../../../src/core/math';
import type { Track } from '../../../src/sim/track';

interface RouteAt { path: number; s: number; off: number }

export class Route {
  readonly length: number;
  readonly closed: boolean;
  constructor(readonly t: Track, readonly path: number) {
    const p = t.data.paths[path];
    this.length = p.length;
    this.closed = p.closed;
  }

  /** Where distance `s` on this route lies. Offsets blend into the parent over `blend` metres. */
  at(s: number, off = 0, blend = 40): RouteAt {
    const b = this.t.data.paths[this.path].branch;
    if (!b) {
      const L = this.length;
      return { path: this.path, s: this.closed ? ((s % L) + L) % L : Math.max(0, Math.min(L, s)), off };
    }
    if (s >= 0 && s <= this.length) return { path: this.path, s, off };
    const before = s < 0, d = before ? -s : s - this.length;
    const parent = before ? b.parent : b.toParent, ps = before ? b.splitS - d : b.mergeS + d;
    const o = (before ? b.fromOffset : b.toOffset) + off;
    const w = Math.min(1, d / blend);
    return new Route(this.t, parent).at(ps, o + (this.t.lineOffset(parent, ps) - o) * w, blend);
  }

  point(s: number, off = 0) { const a = this.at(s, off); return this.t.pointAt(a.path, a.s, a.off); }
  pose(s: number, off = 0) { const a = this.at(s, off); return this.t.poseAt(a.path, a.s, a.off); }
  line(s: number) {
    if (!this.closed && this.path && (s < 0 || s > this.length)) return 0;
    return this.t.lineOffset(this.path, s);
  }

  /** Unwrapped distance of `pos` near the previous estimate. */
  locate(pos: { x: number; y: number; z: number }, prev: number): { s: number; off: number } {
    const t = this.t, b = t.data.paths[this.path].branch;
    if (!b) {
      const l = t.locateOn(this.path, pos.x, pos.y, pos.z, this.at(prev).s);
      let d = l.s - prev;
      if (this.closed) d -= Math.round(d / this.length) * this.length;
      return { s: prev + d, off: l.offset };
    }
    const on = (parent: number, anchor: number, base: number) => {
      const P = new Route(t, parent), l = t.locateOn(parent, pos.x, pos.y, pos.z, P.at(anchor + prev - base).s);
      let d = l.s - anchor;
      if (P.closed) d -= Math.round(d / P.length) * P.length;
      return { s: base + d, off: l.offset };
    };
    if (prev < 0) { const r = on(b.parent, b.splitS, 0); if (r.s < 0) return r; }
    else if (prev > this.length) return on(b.toParent, b.mergeS, this.length);
    const l = t.locateOn(this.path, pos.x, pos.y, pos.z, Math.max(0, Math.min(this.length, prev)));
    if (l.s >= this.length - 1.5) { const r = on(b.toParent, b.mergeS, this.length); return { s: Math.max(this.length + 0.01, r.s), off: r.off }; }
    return { s: l.s, off: l.offset };
  }
}

/** Stick for following a lane: pure pursuit with feed-forward of the road's curvature. */
export function pursue(R: Route, k: { pos: { x: number; z: number }; heading: number; speed: number }, s: number, off: number): number {
  const v = Math.max(8, k.speed), L = 6 + v * 0.3;
  const q = R.point(s + L, off);
  const dx = q.x - k.pos.x, dz = q.z - k.pos.z;
  const err = wrapAngle(Math.atan2(-dx, -dz) - k.heading);
  const ahead = wrapAngle(R.pose(s + L + 6).heading - R.pose(s + L - 6).heading) / 12;
  const yaw = (2 * v * Math.sin(Math.max(-1.3, Math.min(1.3, err)))) / Math.max(4, Math.hypot(dx, dz)) + 0.5 * ahead * v;
  return Math.max(-1, Math.min(1, yaw / 0.77));
}
