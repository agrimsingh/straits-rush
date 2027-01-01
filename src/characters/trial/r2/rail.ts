import type { TrackRuntime } from '../../../sim/trackTypes';

/** A barrier in front of a spectator: distance to its near face and the direction toward it. */
export interface Rail { gap: number; dx: number; dz: number }

/** Typical depth of trackside barriers behind the collision face. */
const DEPTH = 0.4;

/** Find the track barrier ahead of someone standing at (x, y, z). */
export function findRail(track: TrackRuntime | undefined, x: number, y: number, z: number): Rail | null {
  if (!track?.project) return null;
  try {
    const s = track.project({ x, y, z });
    const e = s.lateral > 0 ? s.left : s.right;
    if (!e || e.kind !== 'wall' || Math.abs(s.center.y - y) > 1.5) return null;
    const out = Math.abs(s.lateral) - e.halfWidth - (e.runoff ?? 0);
    if (out < 0.3 || out > 1.5) return null;
    // Perpendicular to the route, toward its centre.
    let tx = s.tangent.x, tz = s.tangent.z;
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    let dx = -tz, dz = tx;
    if (dx * (s.center.x - x) + dz * (s.center.z - z) < 0) { dx = -dx; dz = -dz; }
    return { gap: Math.max(0.3, out - DEPTH), dx, dz };
  } catch { return null; }
}
