import type { Vec3 } from '../../core/math';
import type { Pose, TrackDef, TrackRuntime, RoutePoint } from '../trackTypes';

const ahead = (p: Pose, d: number): Vec3 => ({ x: p.pos.x - Math.sin(p.heading) * d, y: p.pos.y, z: p.pos.z - Math.cos(p.heading) * d });

/** First candidate whose surroundings are open, drivable and level. */
export function clearSpawn(rt: Pick<TrackRuntime, 'groundAt' | 'wallAt'>, candidates: Pose[]): Pose | null {
  for (const c of candidates) {
    const g = rt.groundAt(c.pos, 4);
    if (!g || g.surface === 'water' || g.surface === 'void') continue;
    const pose = { pos: { ...c.pos, y: g.y }, heading: c.heading };
    let ok = true;
    for (let d = -8; d <= 40 && ok; d += 4) {
      const q = ahead(pose, d), h = rt.groundAt(q, 3);
      ok = !!h && Math.abs(h.y - g.y) < 3 && h.surface !== 'water' && !rt.wallAt({ ...q, y: h.y }, 2.5);
    }
    if (ok) return pose;
  }
  return null;
}

/** Candidate spawns spread along real city courses, which follow streets. */
export function roamCandidates(defs: Iterable<TrackDef>, fallback: Pose): Pose[] {
  const out: Pose[] = [];
  for (const d of defs) {
    if (d.stub || !d.inCity || !d.main?.points?.length) continue;
    const P: RoutePoint[] = d.main.points, n = Math.max(1, Math.floor(P.length / 12));
    for (let i = 0; i + 1 < P.length; i += n) {
      const a = P[i], b = P[Math.min(P.length - 1, i + Math.max(1, n >> 2))];
      out.push({ pos: { x: a.x, y: a.y, z: a.z }, heading: Math.atan2(-(b.x - a.x), -(b.z - a.z)) });
    }
  }
  for (let r = 0; r <= 400; r += 50) for (let k = 0; k < (r ? 8 : 1); k++) {
    const t = (k / 8) * Math.PI * 2;
    out.push({ pos: { x: fallback.pos.x + Math.cos(t) * r, y: fallback.pos.y, z: fallback.pos.z + Math.sin(t) * r }, heading: fallback.heading });
  }
  return out;
}
