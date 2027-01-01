// Onlookers who stood where a bed now lies step to the nearest free place kept for them, so none are lost.
import type { CrowdGroup, CrowdHandle, CrowdsService } from '../../../crowds/api';
import type { Spot } from './site';

interface Fan { x: number; y: number; z: number; h: number; kind: number; walk?: number; chat?: boolean }
type Hook = (id: string, fans: Fan[]) => void;
interface Fans { guests: string | null; rehouse: Hook | null; rebuild(): void; add(d: CrowdGroup): CrowdHandle }

const POSES = ['cheer', 'clap', 'cheer', 'watch', 'cheer', 'photo', 'clap'];

export function houseCrowd(svc: CrowdsService, owner: string, spots: Spot[], taken: (x: number, y: number, z: number) => { side: number } | null) {
  const stats = { moved: 0, lost: 0, added: 0 };
  const c = (window as unknown as { __crowds?: { service: CrowdsService; sim: { fans?: Fans } } }).__crowds;
  const F = c?.service === svc ? c.sim?.fans : undefined;
  if (!F) return { stats, swap(_next: Spot[]) {}, dispose() {} };
  const prev = F.rehouse, guests = F.guests;
  // Groups under this prefix leave the onlookers around them where they stand.
  const id = `${guests ?? owner}:${owner}:fans`;
  const count = new Map<string, [number, number]>();
  const hook: Hook = (fid, fans) => {
    if (fid === id) return;
    prev?.(fid, fans);
    for (const s of spots) if (s.by === fid) s.by = undefined;
    let moved = 0, lost = 0;
    for (const f of fans) {
      const z = taken(f.x, f.y, f.z);
      if (!z) continue;
      let best: Spot | null = null, bd = 40 * 40;
      for (const s of spots) {
        if (s.by || s.side !== z.side) continue;
        // Spare places first, so the few added here stay where they were meant to.
        const d = (s.x - f.x) ** 2 + (s.z - f.z) ** 2 + (s.own ? 150 : 0);
        if (d < bd) { bd = d; best = s; }
      }
      if (!best) { lost++; continue; }
      best.by = fid; moved++;
      f.x = best.x; f.y = best.y; f.z = best.z; f.h = best.h; f.walk = undefined; f.chat = false;
      if (f.kind !== 2) f.kind = 0;
    }
    const was = count.get(fid) ?? [0, 0];
    stats.moved += moved - was[0]; stats.lost += lost - was[1];
    count.set(fid, [moved, lost]);
  };
  F.rehouse = hook; if (!guests) F.guests = owner;
  F.rebuild();
  const fill = () => {
    const own = spots.filter((s) => s.own && !s.by);
    for (const s of own) s.by = id;
    stats.added = own.length;
    return own.length ? F.add({ id, owner: 'lookdev', count: own.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots: own.map((s, i) => ({ pos: { x: s.x, y: s.y, z: s.z }, heading: s.h, pose: POSES[i % POSES.length]! })) }) : null;
  };
  let h = fill();
  return {
    stats,
    /** Move everyone to another set of places. */
    swap(next: Spot[]) { h?.release(); spots = next; F.rebuild(); h = fill(); },
    dispose() {
      h?.release();
      if (F.rehouse === hook) { F.rehouse = prev; F.guests = guests; F.rebuild(); }
    },
  };
}
