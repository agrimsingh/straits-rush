import type { TrafficSim, Veh } from './sim';

/** Oriented-box overlap test between vehicle bodies. */
export function overlaps(a: Veh, b: Veh): boolean {
  if (Math.abs(a.y - b.y) > 3) return false;
  const dx = b.x - a.x, dz = b.z - a.z, R = a.half + b.half;
  if (dx * dx + dz * dz > R * R) return false;
  const ax = -Math.sin(a.h), az = -Math.cos(a.h), bx = -Math.sin(b.h), bz = -Math.cos(b.h);
  const ha = a.half - 0.2, wa = a.C.width / 2 - 0.1, hb = b.half - 0.2, wb = b.C.width / 2 - 0.1;
  const sep = (x: number, z: number) => Math.abs(dx * x + dz * z) > ha * Math.abs(ax * x + az * z) + wa * Math.abs(az * x - ax * z) + hb * Math.abs(bx * x + bz * z) + wb * Math.abs(bz * x - bx * z);
  return !(sep(ax, az) || sep(az, -ax) || sep(bx, bz) || sep(bz, -bx));
}
export function findOverlaps(sim: TrafficSim): [Veh, Veh][] {
  const c = sim.cars.filter((v) => v.alive).sort((p, q) => p.x - q.x), out: [Veh, Veh][] = [];
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length && c[j].x - c[i].x < 13; j++) if (overlaps(c[i], c[j])) out.push([c[i], c[j]]);
  return out;
}
