// Night accent lighting inside both halls: a fixed set of small pools shared by every surface.
import { offsetRing, pointInRing, rng } from '../_kit/meta';
import { FD_MID, LIT_TREES, PLOTS, fdBandFree, plotAt, room, toTrack } from './layout';
import { CF, FD, FD_DOOR, MOUNTAIN, Polyline, TRACK, mix, mountainAt, sat } from './shape';

/** `rise` marks an uplight: its light starts at y and fades over `rise` metres above. */
export interface Pool { x: number; y: number; z: number; r: number; k: number; warm: number; rise?: number; fd?: boolean }

function scatter(): Pool[] {
  const R = rng('fdcf-pools'), out: Pool[] = [];
  const add = (x: number, y: number, z: number, r: number, k: number) => out.push({ x, y, z, r, k, warm: R() < 0.55 ? 0.7 + R() * 0.3 : 0.15 + R() * 0.25 });
  // Flower Dome: many small fittings, mostly warm white, with dark gaps between them.
  const spot = (x: number, z: number, r: number) => {
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 5.5)) return false;
    const g = plotAt(x, z), y = (g ? g.y + 0.35 : 0.2) + 0.6, free = room(FD, x, z, 1.5) - y;
    if (free < 2.5) return false;
    out.push({ x, y, z, r, k: 1.3 + R() * 0.8, warm: R() < 0.6 ? 0.6 + R() * 0.35 : 0.2 + R() * 0.3, rise: Math.min(free, 3.5 + R() * 5), fd: true });
    return true;
  };
  // A few fittings greet visitors inside the entrance.
  for (const [d, o] of [[15, -7], [17, 6], [24, -1]]) spot(FD_DOOR[0] - 0.45 * d + 0.89 * o, FD_DOOR[1] - 0.89 * d - 0.45 * o, 3);
  const ring = offsetRing(FD.ring, -8), band = new Polyline([...ring, ring[0]]);
  for (let s = 4; s < band.length; s += 6 + R() * 7) {
    const [x, z] = band.at(s);
    if (fdBandFree(x, z) && (TRACK.locate(x, z).d < 60 || R() < 0.8)) spot(x + R() * 5 - 2.5, z + R() * 5 - 2.5, 2.3 + R() * 1.0);
  }
  for (const g of PLOTS) {
    const n = Math.max(3, Math.round(g.area / 70));
    for (let i = 0, k = 0; i < n * 12 && k < n; i++) {
      const x = mix(g.box[0], g.box[2], R()), z = mix(g.box[1], g.box[3], R());
      if (pointInRing(x, z, g.ring) && FD.heightAt(x, z) > 6 && spot(x, z, 2.2 + R() * 1.1)) k++;
    }
  }
  // Specimen trees on the open floor between the beds.
  for (let i = 0, k = 0; i < 1500 && k < 16; i++) {
    const x = FD_MID[0] + (R() - 0.5) * 150, z = FD_MID[1] + (R() - 0.5) * 100;
    if (FD.heightAt(x, z) > 11 && fdBandFree(x, z) && !plotAt(x, z) && !out.some((p) => Math.hypot(p.x - x, p.z - z) < 10) && spot(x, z, 2.6 + R())) k++;
  }
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + R() * 0.4, v = 0.08 + ((i * 0.37) % 0.85);
    const [x, y, z] = mountainAt(a, v, 1);
    add(x, y, z, 5.5 + R() * 3, 0.8 + R() * 0.5);
  }
  for (const t of LIT_TREES) {
    const { u } = toTrack(t.x, t.z);
    out.push({ x: t.x + u[0] * 1.2, y: 1.5, z: t.z + u[1] * 1.2, r: 5, k: 2.0 + R() * 0.4, warm: R() < 0.65 ? 0.7 + R() * 0.25 : 0.2 + R() * 0.2, rise: t.h * 2.0 });
  }
  for (let i = 0, k = 0; i < 400 && k < 5; i++) {
    const x = 45 + R() * 95, z = -5 + R() * 80;
    if (CF.heightAt(x, z) < 10 || Math.hypot(x - MOUNTAIN.c[0], z - MOUNTAIN.c[1]) < 22) continue;
    add(x, 3 + R() * 4, z, 8 + R() * 4, 0.7 + R() * 0.4); k++;
  }
  return out;
}
export const POOLS = scatter();

const BASE = 0.04;
/** Light level and warmth at a point. */
export function poolAt(x: number, y: number, z: number, spread = 1): [number, number] {
  let k = 0, w = 0;
  for (const p of POOLS) {
    const dx = p.x - x, dz = p.z - z, r = p.r * spread;
    if (dx > 2 * r || dx < -2 * r || dz > 2 * r || dz < -2 * r) continue;
    let v: number;
    if (p.rise) {
      // A beam that opens a little as it climbs and dies away above the crown.
      const h = (y - p.y) / p.rise, rr = r * (0.7 + 0.5 * sat(h));
      const d = (dx * dx + dz * dz) / (rr * rr);
      if (d > 4) continue;
      v = p.k * Math.exp(-d * 1.8) * (h < 0 ? Math.exp(h * 6) : Math.exp(-h * h * (spread > 1 ? 0.5 : 2.2)));
    } else {
      const dy = (p.y - y) * 1.3, d = (dx * dx + dy * dy + dz * dz) / (r * r);
      if (d > 4) continue;
      v = p.k * Math.exp(-d * 1.6);
    }
    k += v; w += v * p.warm;
  }
  return [BASE + Math.min(2.0, k), k > 1e-3 ? sat(w / k) : 0.4];
}
/** poolAt with the last answer kept, since glow and warmth are read for the same vertex. */
export function poolCache() {
  let lx = NaN, ly = NaN, lz = NaN, last: [number, number] = [BASE, 0.4];
  return (x: number, y: number, z: number) => {
    if (x !== lx || y !== ly || z !== lz) { lx = x; ly = y; lz = z; last = poolAt(x, y, z); }
    return last;
  };
}
export const poolK = (x: number, y: number, z: number) => poolAt(x, y, z)[0];
export const poolWarm = (x: number, y: number, z: number) => poolAt(x, y, z)[1];
