/** Pure logic for riding: what the route display shows, pole avoidance and body sway. */
import type { Vec3 } from '../../../core/math';
import type { WalkWall } from '../../../explore/api';
import type { RouteStop } from '../kit/signs';
import { tripStops, type Network, type TrainState } from '../network';
import type { Frame } from '../walk';

export interface DisplayState {
  stops: RouteStop[];
  /** Index of the station being served, or the one last left. */
  at: number;
  /** Index of the station to feature: the current one while dwelling, otherwise the next. */
  focus: number;
  dwelling: boolean;
  /** The list ends at the trip's terminus. */
  terminus: boolean;
  dest: string; destCode: string | null;
  /** Whether the door-side note applies now. */
  doors: boolean;
}

/** Fraction of a hop after which the door side is announced. */
export const APPROACH = 0.85;

export function displayState(net: Network, st: TrainState, home: string): DisplayState | null {
  const R = st.route, tr = R.trips[st.trip];
  if (!tr) return null;
  const run = tripStops(net, R, st.trip);
  const stops: RouteStop[] = run.stops.map(({ station, code }) => {
    const s = net.stations.get(station);
    return { code, name: s?.name ?? station, zh: s?.zh, ta: s?.ta, codes: (s?.codes ?? [code]).filter((c) => !c.startsWith('CG')) };
  });
  if (!stops.length) return null;
  const end = stops.length - 1;
  const k = st.dwelling ? st.stop : st.prev;
  const at = Math.max(-1, Math.min(end, run.first + k));
  const dwelling = st.dwelling || at >= end;
  const focus = dwelling ? Math.max(0, at) : at + 1;
  // Only the modelled station's door side is known.
  const homeAt = R.stopIndex(home);
  const doors = homeAt >= 0 && st.stop === homeAt && (st.dwelling || st.u >= APPROACH);
  const last = stops[end];
  return { stops, at, focus, dwelling, terminus: run.terminus, dest: st.head, destCode: run.terminus && last.name === st.head ? last.code : null, doors };
}

/** First index of a window of `n` stops that keeps one passed stop in view where possible. */
export function windowStart(d: DisplayState, n: number) {
  return Math.max(0, Math.min(d.focus - (d.dwelling ? 1 : 2), d.stops.length - n));
}

/**
 * Collision for centre poles shaped as a diamond, so that every face lies at 45 degrees to the aisle
 * and the doorways. Walking straight at a pole along either axis slides past it.
 */
export class PoleSlide {
  private out: WalkWall = { nx: 0, nz: 0, depth: 0 };
  private l: Vec3 = { x: 0, y: 0, z: 0 };
  constructor(private f: Frame, private zs: number[], private radius = 0.04) {}
  hit(p: Vec3, r: number): WalkWall | null {
    const l = this.f.toLocal(p, this.l), R = (r + this.radius) * 1.25;
    if (Math.abs(l.x) >= R) return null;
    for (const z of this.zs) {
      const dx = l.x, dz = l.z - z, d = Math.abs(dx) + Math.abs(dz);
      if (d >= R) continue;
      const nx = (dx < -1e-4 ? -1 : 1) * Math.SQRT1_2, nz = (dz < -1e-4 ? -1 : 1) * Math.SQRT1_2;
      const { c, s } = this.f;
      this.out.nx = nx * c + nz * s; this.out.nz = -nx * s + nz * c;
      this.out.depth = (R - d) * Math.SQRT1_2;
      return this.out;
    }
    return null;
  }
}

/** Gentle body motion driven by distance travelled, so it is continuous and repeatable. */
export function sway(dist: number, speed: number, out = { x: 0, y: 0, roll: 0 }) {
  const k = Math.min(1, Math.max(0, speed / 14)), w = (dist / 84) * Math.PI * 2;
  out.x = k * (0.006 * Math.sin(w * 5) + 0.002 * Math.sin(w * 13 + 1));
  out.y = k * (0.0025 * Math.sin(w * 17) + 0.0012 * Math.sin(w * 71 + 2));
  out.roll = k * 0.0022 * Math.sin(w * 5 + 0.6);
  return out;
}
