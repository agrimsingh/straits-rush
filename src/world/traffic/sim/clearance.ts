/** Volumes that ambient traffic must stay out of: race corridors, masks and suppress zones. Pure. */
import type { Vec3 } from '../../../core/math';
import { inMask, makeMask, type Exclusion, type MaskDef } from '../../../core/masks';
import { trackOutline, type TrackRuntime } from '../../../sim/trackTypes';

export interface CorridorSeg { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }

export const CORRIDOR_PAD = 8;
export const CORRIDOR_BELOW = 4;
export const CORRIDOR_ABOVE = 12;
const CELL = 64;
/** Largest `pad` honoured, so grid cells stay sufficient. */
const MAX_PAD = 24;
const key = (i: number, j: number) => (i + 2048) * 4096 + (j + 2048);

/** Immutable set of exclusion volumes. */
export class Clearance {
  private grid = new Map<number, CorridorSeg[]>();
  /** Public for parts that treat moving `suppress:` zones apart from static exclusions. */
  readonly masks: readonly Exclusion[];
  readonly empty: boolean;
  constructor(segs: readonly CorridorSeg[] = [], masks: readonly Exclusion[] = []) {
    this.masks = [...masks];
    this.empty = !segs.length && !masks.length;
    for (const s of segs) {
      const R = s.r + MAX_PAD;
      const i0 = Math.floor((Math.min(s.ax, s.bx) - R) / CELL), i1 = Math.floor((Math.max(s.ax, s.bx) + R) / CELL);
      const j0 = Math.floor((Math.min(s.az, s.bz) - R) / CELL), j1 = Math.floor((Math.max(s.az, s.bz) + R) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = key(i, j); const c = this.grid.get(k);
        if (c) c.push(s); else this.grid.set(k, [s]);
      }
    }
    this.segs = segs;
  }
  readonly segs: readonly CorridorSeg[];
  /** True when both derive from the same race corridor. */
  sameBase(o: Clearance) { return this.segs === o.segs; }
  with(more: readonly Exclusion[]): Clearance { return more.length ? new Clearance(this.segs, [...this.masks, ...more]) : this; }

  /** `pad` (up to 24 m) widens the corridor horizontally, e.g. by half a hull. */
  has(x: number, y: number, z: number, pad = 0): boolean {
    if (this.empty) return false;
    const c = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (c) for (let n = 0; n < c.length; n++) {
      const s = c[n], dx = s.bx - s.ax, dz = s.bz - s.az;
      let t = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - s.ax - dx * t, ez = z - s.az - dz * t, r = s.r + Math.min(pad, MAX_PAD);
      if (ex * ex + ez * ez > r * r) continue;
      const cy = s.ay + (s.by - s.ay) * t;
      if (y >= cy - CORRIDOR_BELOW && y <= cy + CORRIDOR_ABOVE) return true;
    }
    for (let n = 0; n < this.masks.length; n++) if (inMask(this.masks[n], x, z, y)) return true;
    return false;
  }
  at(p: Vec3, pad = 0) { return this.has(p.x, p.y, p.z, pad); }
}
export const NO_CLEARANCE = new Clearance();

export const targets = (m: MaskDef, t: 'traffic' | 'traffic-water') => !!m.appliesTo && (m.appliesTo.includes(t) || m.appliesTo.includes('all'));

/** Is this a race from which traffic must be cleared? */
export const clearsCorridor = (mode: string, layout: string) => mode !== 'freeroam' && mode !== 'spectate' && layout !== 'open';

export function corridorOf(track: TrackRuntime): CorridorSeg[] {
  const segs: CorridorSeg[] = [];
  const add = (pts: Vec3[], half: (i: number) => number) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      if (!a || !b) continue;
      segs.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, r: Math.max(half(i), half(i + 1)) + CORRIDOR_PAD });
    }
  };
  try {
    for (const o of trackOutline(track, 6)) add(o.center, (i) => Math.hypot(o.left[i].x - o.center[i].x, o.left[i].z - o.center[i].z));
  } catch {
    segs.length = 0;
    for (const r of [track.def.main, ...(track.def.shortcuts ?? [])]) if (r?.points) add(r.points, (i) => r.points[i].width / 2);
  }
  // Rails and overlay-free shortcut definitions can stray from the sampled outline.
  for (const r of track.def.rails ?? []) add(r.points, () => 2);
  for (const s of track.def.shortcuts ?? []) if (s.points?.length > 1) {
    // Densify so long authored spans stay exactly covered.
    add(s.points, (i) => (s.points[i].width || 10) / 2);
  }
  return segs;
}

export function clearancesFor(track: TrackRuntime | null, mode: string, worldMasks: readonly Exclusion[]): { road: Clearance; water: Clearance } {
  const race = !!track && clearsCorridor(mode, track.def.layout);
  const segs = race ? corridorOf(track!) : [];
  const build = (t: 'traffic' | 'traffic-water') => {
    const ms = worldMasks.filter((m) => targets(m, t));
    if (race && !ms.some((m) => m.owner === `track:${track!.def.id}`)) for (const m of track!.def.masks ?? []) if (targets(m, t)) ms.push(makeMask(`track:${track!.def.id}`, m));
    return segs.length || ms.length ? new Clearance(segs, ms) : NO_CLEARANCE;
  };
  return { road: build('traffic'), water: build('traffic-water') };
}
