// Synthetic worlds and a driver for traversal tests.
import { createKart, placeKart, setClass, stepKart, type KartMove } from '../../kart';
import { tuning } from '../../tuning';
import { SIM_HZ, neutralInput, type KartEvent, type KartEventType, type KartInput, type KartState, type KartWorld, type SurfaceKind } from '../../types';
import { makeRailSet, type RailInput } from './rail-set';

export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  surface?: SurfaceKind;
  /** y change per metre travelled toward -z from z1. */
  slope?: number;
  ramp?: boolean;
  launch?: number;
}

export interface Seg {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0?: number;
  y1?: number;
  rideable?: boolean;
}

export const box = (z0: number, z1: number, y: number, o: Partial<Box> = {}): Box => ({ x0: -1e4, x1: 1e4, z0, z1, y, ...o });

export function synthWorld(o: { boxes?: Box[]; floor?: number | null; walls?: Seg[]; rails?: RailInput[]; onWalls?: (x: number, z: number, r: number) => { nx: number; nz: number; depth: number; rideable: boolean } | null }): KartWorld {
  const boxes = o.boxes ?? [];
  const floor = o.floor === undefined ? 0 : o.floor;
  const walls = o.walls ?? [];
  const w: KartWorld = {
    killY: -200,
    ground(x, y, z, maxUp, out) {
      let best: Box | null = null;
      let by = -Infinity;
      for (const b of boxes) {
        if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
        const h = b.y + (b.slope ?? 0) * (b.z1 - z);
        if (h <= y + maxUp && h > by) {
          by = h;
          best = b;
        }
      }
      if (!best) {
        if (floor === null || floor > y + maxUp) return null;
        by = floor;
      }
      out.y = by;
      const sl = best?.slope ?? 0;
      const l = Math.hypot(1, sl);
      out.normal.x = 0;
      out.normal.y = 1 / l;
      out.normal.z = sl / l;
      out.surface = best?.surface ?? 'road';
      out.ramp = best?.ramp ?? false;
      out.launch = best?.launch ?? 0;
      return out;
    },
    walls(x, y, z, r, out) {
      let n = 0;
      for (const s of walls) {
        if (y > (s.y1 ?? 100) || y + 1.2 < (s.y0 ?? -100)) continue;
        const ex = s.x1 - s.x0;
        const ez = s.z1 - s.z0;
        const u = Math.max(0, Math.min(1, ((x - s.x0) * ex + (z - s.z0) * ez) / (ex * ex + ez * ez)));
        const dx = x - (s.x0 + ex * u);
        const dz = z - (s.z0 + ez * u);
        const d = Math.hypot(dx, dz);
        if (d >= r || d < 1e-6 || n >= out.length) continue;
        Object.assign(out[n++], { nx: dx / d, nz: dz / d, depth: r - d, rideable: s.rideable ?? true });
      }
      const extra = o.onWalls?.(x, z, r);
      if (extra) Object.assign(out[n++], extra);
      return n;
    },
    respawn: () => ({ x: 0, y: 0, z: 0, heading: 0 }),
  };
  if (o.rails) {
    const set = makeRailSet(o.rails);
    w.nearestRail = set.nearestRail;
    w.railAt = set.railAt;
  }
  return w;
}

export class Driver {
  k: KartState;
  events: KartEvent[] = [];
  constructor(
    public world: KartWorld,
    public moves: readonly KartMove[],
    pose = { x: 0, y: 0, z: 0, heading: 0 },
    scale = 1,
  ) {
    this.k = createKart(0, pose);
    setClass(this.k, scale);
    placeKart(this.k, pose, tuning.speed.topSpeed * scale);
  }
  tick(i: Partial<KartInput> = {}): void {
    stepKart(this.k, { ...neutralInput(), throttle: 1, ...i }, this.world, this.events, tuning, this.moves);
  }
  run(sec: number, i: Partial<KartInput> = {}): this {
    for (let n = Math.round(sec * SIM_HZ); n > 0; n--) this.tick(i);
    return this;
  }
  until(cond: () => boolean, max = 20, i: Partial<KartInput> = {}): boolean {
    for (let n = Math.round(max * SIM_HZ); n > 0; n--) {
      if (cond()) return true;
      this.tick(i);
    }
    return cond();
  }
  /** Put the kart in flight, by default as if it had left a ramp. */
  air(vy = 0, fromRamp = true): this {
    this.k.mode = 'air';
    if (fromRamp) this.k.ext.tvFromRamp = 1;
    this.k.vel.y = vy;
    this.k.airTime = 0.2;
    this.k.groundDist = this.k.pos.y;
    return this;
  }
  count(type: KartEventType): number {
    return this.events.filter((e) => e.type === type).length;
  }
  last(type: KartEventType): KartEvent | undefined {
    return [...this.events].reverse().find((e) => e.type === type);
  }
}
