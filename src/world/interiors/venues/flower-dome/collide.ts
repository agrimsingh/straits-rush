import type { Floor, WalkPose, WalkSpace, WalkWall } from '../../../../explore/api';
import { FD } from '../../../landmarks/flower-dome-cloud-forest/shape';
import type { Field } from './field';
import { DOOR, doorAt, doorO, doorT, F0, heading, OX, OZ, TOP, VENUE_ID, world } from './frame';
import { PATHS } from './layout';
import { clamp, type P2 } from './util';

export const APRON = 3.5;

/** Shell outline with a short apron spliced in at the doorway. */
export function outline(): P2[] {
  const r = FD.ring.filter((_, i) => i % 2 === 0).map((p) => [p[0], p[1]] as P2);
  const cut = (p: P2) => Math.abs(doorT(p[0], p[1])) < 5.5 && Math.abs(doorO(p[0], p[1])) < 6;
  const start = r.findIndex((p, i) => !cut(p) && cut(r[(i + 1) % r.length]));
  const out: P2[] = [];
  for (let k = 0; k < r.length; k++) {
    const p = r[(start + 1 + k) % r.length];
    if (cut(p)) continue;
    if (!out.length) { const s = Math.sign(doorT(p[0], p[1])); out.push(doorAt(APRON, -s * 5), doorAt(APRON, s * 5)); }
    out.push(p);
  }
  return out;
}

export function makeSpace(f: Field, base: number, ground: (x: number, z: number) => number): WalkSpace {
  const fl: Floor = { y: 0, surface: 'concrete' }, hit: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const [ex, ez] = doorAt(9);
  const exit: WalkPose = { pos: { x: OX + ex, y: ground(OX + ex, OZ + ez), z: OZ + ez }, heading: heading(DOOR.nx, DOOR.nz) };
  const safe: WalkPose[] = [];
  for (const p of PATHS) for (let i = 2; i < p.pts.length - 1; i += 4) {
    const [x, z] = p.pts[i], [a, b] = p.pts[i + 1];
    if (f.d(x, z) < -1.1 && doorO(x, z) < -8 && f.obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > 1.5)) safe.push({ pos: world(x, f.y(x, z), z, base), heading: heading(a - x, b - z) });
  }
  return {
    id: VENUE_ID, ring: outline().map(([x, z]) => [OX + x, OZ + z] as P2), minY: base - 1.5, maxY: base + TOP,
    exclusive: true, noKart: true, speedScale: 1.25, indoor: 0.2,
    exit, exitAt: () => exit,
    refugeAt(p) {
      let best: WalkPose | null = null, bd = 1e9;
      for (const s of safe) { const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z) + Math.abs(s.pos.y - p.y) * 4; if (d > 3 && d < bd) { bd = d; best = s; } }
      return best;
    },
    groundAt(p, step) {
      const x = p.x - OX, z = p.z - OZ, o = doorO(x, z);
      let y = base + f.y(x, z);
      if (o > 0.5 && Math.abs(doorT(x, z)) < 8) y = base + F0 + (ground(p.x, p.z) - base - F0) * clamp((o - 0.5) / 2.8);
      if (y > p.y + step) return null;
      fl.y = y; return fl;
    },
    wallAt(p, r) {
      const x = p.x - OX, z = p.z - OZ;
      let depth = 0;
      if (doorO(x, z) < 1.0 || Math.abs(doorT(x, z)) > 7) {
        const d = f.d(x, z) + r;
        if (d > 0) {
          const e = 0.25, gx = f.d(x + e, z) - f.d(x - e, z), gz = f.d(x, z + e) - f.d(x, z - e), l = Math.hypot(gx, gz);
          if (l > 1e-5) { hit.nx = -gx / l; hit.nz = -gz / l; depth = d; }
        }
      }
      for (const o of f.obstacles) {
        const dx = x - o.x, dz = z - o.z, R = o.r + r;
        if (dx > R || dx < -R || dz > R || dz < -R) continue;
        const l = Math.hypot(dx, dz) || 1e-3;
        if (R - l > depth) { depth = R - l; hit.nx = dx / l; hit.nz = dz / l; }
      }
      if (depth <= 0) return null;
      hit.depth = depth; return hit;
    },
    ceilingAt(p) { const x = p.x - OX, z = p.z - OZ; return base + (doorO(x, z) > -7.3 && doorO(x, z) < 2.5 && Math.abs(doorT(x, z)) < 5.5 ? 3.1 : Math.max(f.top(x, z), f.y(x, z) + 2.2)); },
  };
}
