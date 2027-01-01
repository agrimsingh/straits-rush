// Spectators who watched from the cleared floating stands now gather on the quays and riverwalks.
import type { WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import type { CrowdHandle, CrowdSpot, CrowdsService } from '../../../crowds/api';
import { trunksNear } from '../../../vegetation/api';
import { rng } from '../../geo';
import type { Trackside } from '../../types';
import { SYSTEM } from './flag';
import { BANKS, type Bank } from './shore';

interface Bridge { c: [number, number]; d: [number, number]; half: number; width: number; skew?: number }

const POSES = ['cheer', 'cheer', 'clap', 'watch', 'watch', 'photo', 'lean', 'look'];

function along(b: Bank) {
  const L = b.line, acc = [0];
  for (let i = 0; i + 3 < L.length; i += 2) acc.push(acc[acc.length - 1]! + Math.hypot(L[i + 2]! - L[i]!, L[i + 3]! - L[i + 1]!));
  return {
    len: acc[acc.length - 1]!,
    at(u: number) {
      let k = 0;
      while (k < acc.length - 2 && acc[k + 1]! < u) k++;
      const l = acc[k + 1]! - acc[k]! || 1, dx = (L[k * 2 + 2]! - L[k * 2]!) / l, dz = (L[k * 2 + 3]! - L[k * 2 + 1]!) / l, t = u - acc[k]!;
      return { x: L[k * 2]! + dx * t, z: L[k * 2 + 1]! + dz * t, nx: dz, nz: -dx };
    },
  };
}

/** Spots along the banks, grouped by stretch of the course. */
export function bankSpots(t: Track, free: (x: number, y: number, z: number, inset: boolean) => boolean): CrowdSpot[][] {
  const d = t.data, water = d.water[0]?.y ?? 1, bridges = ((d.meta.river ?? {}) as { bridges?: Bridge[] }).bridges ?? [];
  const nearBridge = (x: number, z: number) => bridges.some((b) => {
    const rx = x - b.c[0], rz = z - b.c[1], across = rz * b.d[0] - rx * b.d[1], al = rx * b.d[0] + rz * b.d[1] - (b.skew ?? 0) * across;
    return Math.abs(across) < b.width / 2 + 4 && Math.abs(al) < b.half + 20;
  });
  const zones = new Map<number, CrowdSpot[]>();
  BANKS.forEach((b, i) => {
    const R = rng(311 + i * 17), line = along(b), run = b.steps ? (b.depth - b.floor) / b.steps : 0, rise = b.steps ? (b.top - b.low) / b.steps : 0;
    // Loose groups with gaps between them, so the bank still reads as a public promenade.
    for (let u = 2 + R() * 6; u < line.len - 3; u += 9 + R() * 12) {
      const w = Math.min(line.len - 2 - u, 6 + R() * 9), mid = line.at(u + w / 2), l = t.locateOn(0, mid.x, water, mid.z);
      if (l.outside > 60 || nearBridge(mid.x, mid.z)) continue;
      const z = Math.floor((l.s - 980) / 280), list = zones.get(z) ?? []; zones.set(z, list);
      const put = (v: number, off: number, y: number, seat = false) => {
        if (b.stairs.some(([s0, s1]) => v > s0 - 1 && v < s1 + 1)) return;
        const q = line.at(v), x = q.x + q.nx * off, zz = q.z + q.nz * off;
        if (!free(x, y, zz, off < b.depth)) return;
        const heading = Math.atan2(q.nx, q.nz) + (R() - 0.5) * 0.7;
        list.push(seat ? { pos: { x, y, z: zz }, heading, pose: R() < 0.25 ? 'sitCheer' : 'sit', seatHeight: 0.45 } : { pos: { x, y, z: zz }, heading, pose: POSES[Math.floor(R() * POSES.length)] });
      };
      const row = (off: number, y: number, gap: number, fill: number, seat = false) => {
        for (let v = u + R(); v < u + w; v += gap * (0.8 + R() * 0.6)) if (R() < fill) put(v, off + (seat ? 0 : R() * 0.3), y, seat);
      };
      if (b.steps > 2) {
        for (let k = 0; k < b.steps - 1; k++) row(b.floor + k * run + 0.12, b.low + (k + 1) * rise - 0.45, 0.9, 0.6, true);
      } else if (b.steps) {
        row(0.9, b.low, 0.8, 0.75); row(1.7, b.low, 1.1, 0.5);
        row(b.floor + 0.1, b.low + rise - 0.45, 1.0, 0.45, true);
        row(b.depth + 0.9, b.top, 1.0, 0.5);
      } else {
        row(1.0, b.top, 0.8, 0.8); row(1.8, b.top, 1.1, 0.5);
      }
      u += w;
    }
  });
  return [...zones.values()].filter((l) => l.length);
}

/** Places the bank spectators. Returns how to show and hide them. */
export function bankCrowd(ctx: WorldContext, t: Track) {
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined, kit = ctx.services.get('trackside') as Trackside | undefined;
  const site = kit?.site;
  if (!crowds || !kit || !site) return null;
  const roads = ctx.world.services.get('roads') as { isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean; surfaceKind?(x: number, z: number, y?: number): string | null } | undefined;
  const cols = [...(ctx.world.colliders ?? [])].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const taken = kit.footprints ?? [];
  const free = (x: number, y: number, z: number, inset: boolean) => {
    if (taken.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 0.4)) return false;
    if (cols.some((c) => !!c.wallAt!({ x, y: y + 1, z }, 0.4))) return false;
    if (inset) return true;
    if (site.inBuilding?.(x, z, 0.5) || trunksNear(x, z, 1.2).length) return false;
    if (roads?.isOnRoad?.(x, z, y, 0.8)) return false;
    const k = roads?.surfaceKind?.(x, z, y);
    if (k === 'road' || k === 'junction' || k === 'grass' || k === 'water') return false;
    return Math.abs(ctx.world.groundHeight(x, z) - y) < 0.4;
  };
  const groups = bankSpots(t, free);
  let live: CrowdHandle[] = [];
  const hide = () => { for (const h of live) h.release(); live = []; };
  return {
    people: groups.reduce((n, g) => n + g.length, 0),
    show(on: boolean) {
      if (!on) { hide(); return; }
      if (live.length) return;
      // An owner of its own keeps every spot where it was put.
      groups.forEach((spots, i) => { const h = crowds.place({ id: `${SYSTEM}:${i}`, owner: 'riverfix', count: spots.length, style: 'spectator', spots, inRaces: true, radius: 220, seed: i + 5 }); if (h) live.push(h); });
    },
  };
}
