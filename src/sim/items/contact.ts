// Direction in which an attack pushes the kart it reaches.
import type { Ctx, RS } from './ctx';

/**
 * Horizontal push on `s` from an attack. Projectiles push along their travel relative to the kart,
 * bent toward the line through the contact point so an off-centre strike shoves sideways.
 * Blasts and traps push outward from their centre. Falls back to the attacker's position.
 */
export function contactPush(c: Ctx, s: RS, from: number, entity: number): { x: number; z: number } {
  const k = s.r.kart;
  const e = entity >= 0 ? c.ents.find((o) => o.id === entity) : undefined;
  if (e && e.kind !== 'tether') {
    const hunter = e.kind === 'hunter';
    const ox = hunter ? e.x.ax : e.pos.x, oz = hunter ? e.x.az : e.pos.z;
    let nx = k.pos.x - ox, nz = k.pos.z - oz;
    const n = Math.hypot(nx, nz);
    if (n > 0.15) { nx /= n; nz /= n; } else nx = nz = 0;
    if (e.kind === 'shot' || e.kind === 'seeker') {
      let vx = e.vel.x - k.vel.x, vz = e.vel.z - k.vel.z, v = Math.hypot(vx, vz);
      if (v < 2) { vx = e.vel.x; vz = e.vel.z; v = Math.hypot(vx, vz); }
      if (v > 1e-3) return { x: (vx / v) * 0.5 + nx * 0.5, z: (vz / v) * 0.5 + nz * 0.5 };
    }
    if (nx || nz) return { x: nx, z: nz };
  }
  const a = from >= 0 && from !== s.id ? c.st[from]?.r.kart : undefined;
  return a ? { x: k.pos.x - a.pos.x, z: k.pos.z - a.pos.z } : { x: 0, z: 0 };
}
