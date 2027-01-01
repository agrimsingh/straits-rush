import { headingOf, isOffroad, makeGroundHit, neutralInput, wrapAngle, type KartInput, type KartState, type KartWorld, type Pose, type TrackProbe, type Vec3 } from '../../../sim/kart';
import type { FeatureKind, GreyboxTrack, RoadSample, TrackFeature } from '../layout/types';

export const DEG = Math.PI / 180;
export const clamp = (v: number, a = -1, b = 1) => (v < a ? a : v > b ? b : v);
export const input = (o: Partial<KartInput>): KartInput => ({ ...neutralInput(), throttle: 1, ...o });

/** Queries over the main loop used to place scenarios. */
export class Course {
  readonly world: KartWorld;
  readonly length: number;
  readonly samples: RoadSample[];
  private hit = makeGroundHit();

  constructor(readonly track: GreyboxTrack) {
    this.world = track.world;
    if (!this.world.probe || !this.world.poseAt) throw new Error('review: track has no centre line');
    this.length = track.layout.ribbons[0].length;
    this.samples = track.layout.ribbons[0].samples;
  }

  wrap = (s: number) => ((s % this.length) + this.length) % this.length;
  span = (f: TrackFeature) => this.wrap(f.s1 - f.s0);
  /** Signed distance from a to b the short way round. */
  delta(a: number, b: number) {
    const d = this.wrap(b - a);
    return d > this.length / 2 ? d - this.length : d;
  }
  probe(p: Vec3): TrackProbe {
    return this.world.probe!(p.x, p.y, p.z)!;
  }
  pose(s: number, off = 0, turn = 0): Pose {
    const p = { ...this.world.poseAt!(this.wrap(s), off) };
    const g = this.world.ground(p.x, p.y, p.z, 1, this.hit);
    if (g) p.y = g.y;
    p.heading = wrapAngle(p.heading + turn);
    return p;
  }
  sample(s: number): RoadSample {
    s = this.wrap(s);
    const S = this.samples;
    let lo = 0, hi = S.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (S[m].s <= s) lo = m;
      else hi = m - 1;
    }
    return S[lo];
  }
  /** Accumulated turn over `len` metres from s, + = left. */
  turn(s: number, len: number) {
    let sum = 0;
    for (let d = 0; d < len; d += 5) sum += wrapAngle(this.world.poseAt!(this.wrap(s + d + 5), 0).heading - this.world.poseAt!(this.wrap(s + d), 0).heading);
    return sum;
  }
  features(...kinds: FeatureKind[]) {
    return kinds.flatMap((k) => this.track.layout.features.filter((f) => f.kind === k));
  }
  ofSurface(s: number, off: number) {
    const p = this.world.poseAt!(this.wrap(s), off);
    const g = this.world.ground(p.x, p.y, p.z, 0.8, this.hit);
    return g ? { surface: g.surface, y: g.y, ramp: g.ramp } : null;
  }
  walled(side: number, c: RoadSample) {
    return side > 0 ? c.wallL : c.wallR;
  }
  shoulder(side: number, c: RoadSample) {
    return Math.max(0, side > 0 ? c.shoulderL : c.shoulderR);
  }
  offroadAt(s: number, off: number) {
    const g = this.ofSurface(s, off);
    return !!g && isOffroad(g.surface);
  }
  /** Segments where `test` holds, as [s0, length]. */
  runs(test: (c: RoadSample) => boolean, min: number): [number, number][] {
    const out: [number, number][] = [];
    let start = -1;
    for (let i = 0; i <= this.samples.length; i++) {
      const c = this.samples[i];
      const on = !!c && test(c);
      if (on && start < 0) start = c.s;
      if (!on && start >= 0) {
        const len = (c ? c.s : this.length) - start;
        if (len >= min) out.push([start, len]);
        start = -1;
      }
    }
    return out.sort((a, b) => b[1] - a[1]);
  }
}

export function steerTo(k: KartState, x: number, z: number, gain = 3.2) {
  return clamp(wrapAngle(headingOf(x - k.pos.x, z - k.pos.z) - k.heading) * gain);
}

/** Follow the centre line at a lateral offset. */
export function follow(c: Course, k: KartState, off: number | ((p: TrackProbe) => number) = 0, look = 6 + Math.max(0, k.speed) * 0.5) {
  const p = c.probe(k.pos);
  const t = c.world.poseAt!(c.wrap(p.s + look), typeof off === 'number' ? off : off(p));
  return steerTo(k, t.x, t.z);
}

/** Hold an angle relative to the centre line direction (+ = left of it). */
export function holdAngle(c: Course, k: KartState, a: number) {
  return clamp(wrapAngle(c.probe(k.pos).heading + a - k.heading) * 4);
}

export type Driver = (k: KartState, t: number, karts: readonly KartState[]) => KartInput;
