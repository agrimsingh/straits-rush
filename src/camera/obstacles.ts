import { tuning } from '../sim/kart/tuning';
import type { Vec3 } from '../sim/kart/types';
import { clamp } from './spring';
import type { ChaseCameraOptions } from './types';

export interface Contact {
  nx: number;
  nz: number;
  depth?: number;
  /** Invisible collision height above the visible barrier. */
  guard?: number;
}

export interface ObstacleSource {
  /** Surface at (x, z) up to `up` metres above y. */
  ground(x: number, y: number, z: number, up: number): number | null;
  /** A wall touching the probe, in wall-query coordinates. */
  wall(x: number, y: number, z: number, r: number): Contact | null;
  radius(): number;
}

const CLIFF = -Infinity;

/**
 * Splits boom obstructions in two. Walls taller than `barrierMax` retract the camera.
 * Lower barriers only raise it. Drop-off faces are ignored while `b` is above the deck, where
 * ground clearance holds the eye, and count as walls once the eye has to come down past them.
 */
export function obstacleQueries(src: ObstacleSource): Pick<ChaseCameraOptions, 'clearance' | 'riseOver' | 'keepOut'> {
  const scan = (a: Vec3, b: Vec3, wantRise: boolean): number => {
    const c = tuning.camera;
    const r = src.radius();
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (r <= 0 || len < 1e-3) return wantRise ? 0 : 1;
    const base = a.y - c.clearancePivot;
    const hit = (u: number) => src.wall(a.x + dx * u, a.y + dy * u - r, a.z + dz * u, r);
    /** Top of the wall at u, or Infinity past `cap`. */
    const topAt = (u: number, from: number, cap: number) => {
      const x = a.x + dx * u;
      const z = a.z + dz * u;
      if (src.wall(x, cap, z, r)) return Infinity;
      let lo = from;
      let hi = cap;
      for (let i = 0; i < 5; i++) {
        const m = (lo + hi) / 2;
        if (src.wall(x, m, z, r)) lo = m;
        else hi = m;
      }
      return hi;
    };
    const classify = (u: number, w: Contact): number => {
      // Returns NaN to ignore, Infinity to block, else the visible top.
      const x = a.x + dx * u;
      const y = a.y + dy * u;
      const z = a.z + dz * u;
      const deck = src.ground(x - w.nx * 1.0, Math.max(b.y, a.y), z - w.nz * 1.0, c.ledgeHover + 2);
      // A wall reaching above the deck behind it is a real barrier.
      if (deck !== null && deck > base + 0.6 && !src.wall(x, deck, z, r)) return b.y > deck ? NaN : CLIFF;
      const guard = w.guard ?? 0;
      const cap = base + c.barrierMax + guard + 0.15;
      const from = y - r;
      if (from >= cap) return Infinity;
      return topAt(u, from, cap);
    };

    const steps = clamp(Math.ceil(len / Math.max(0.2, c.probeSpacing)), 1, 16);
    let rise = 0;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const w = hit(u);
      if (!w) continue;
      const guard = w.guard ?? 0;
      const top = classify(u, w);
      if (Number.isNaN(top)) continue;
      if (top !== Infinity && top !== CLIFF) {
        // Lift the far end enough that the sight line passes over the barrier.
        const over = top - guard + c.barrierMargin - (a.y + dy * u);
        rise = Math.max(rise, over / Math.max(0.4, u));
        continue;
      }
      if (wantRise) continue;
      let lo = (i - 1) / steps;
      let hi = u;
      for (let j = 0; j < 4; j++) {
        const m = (lo + hi) / 2;
        if (hit(m)) hi = m;
        else lo = m;
      }
      return lo;
    }
    return wantRise ? clamp(rise, 0, c.barrierMaxRise) : 1;
  };
  const push = { x: 0, z: 0 };
  return {
    clearance: (a, b) => scan(a, b, false),
    riseOver: (a, b) => scan(a, b, true),
    keepOut(e, radius) {
      const w = src.wall(e.x, e.y, e.z, radius);
      if (!w || !(w.depth! > 0)) return null;
      const d = Math.min(w.depth!, radius);
      push.x = w.nx * d;
      push.z = w.nz * d;
      return push;
    },
  };
}
