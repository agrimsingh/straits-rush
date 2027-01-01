// Spectators who stood where a set piece now stands move up onto its decks.
import type { CrowdGroup, CrowdHandle, CrowdSpot, CrowdsService } from '../../../crowds/api';
import { crowdId } from '../commerce-corner/live';

interface Fan { x: number; y: number; z: number; h: number; kind: number; seat?: number; walk?: number; chat?: boolean }
type Hook = (id: string, fans: Fan[]) => void;
interface Sim {
  fans: { guests: string | null; rehouse: Hook | null; rebuild(): void; add(d: CrowdGroup): CrowdHandle };
  groups: ({ def: CrowdGroup } | null)[];
  refill(id: string, fn: (d: CrowdGroup) => CrowdGroup | null): void;
}

/** Fill the decks. People displaced by `taken` leave their old places, since the decks already hold a full crowd. */
export function seatCrowd(svc: CrowdsService, id: string, spots: CrowdSpot[], taken: (x: number, y: number, z: number) => boolean): () => void {
  id = crowdId(id);
  const c = (window as unknown as { __crowds?: { service: CrowdsService; sim: Sim } }).__crowds;
  const sim = c?.service === svc && c.sim?.fans ? c.sim : null;
  const def: CrowdGroup = { id, owner: 'lookdev', count: spots.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots };
  if (!sim) { const h = spots.length ? svc.place(def) : null; return () => h?.release(); }
  // Guests leave the crowd around the decks in place. Another layer may already hold the prefix.
  const F = sim.fans, prev = F.rehouse, hosted = F.guests;
  if (hosted) { id = `${hosted}:${id}`; def.id = id; } else F.guests = id;
  const hook: Hook = (gid, fans) => {
    if (gid === id) return;
    prev?.(gid, fans);
    let n = 0;
    for (const f of fans) if (!taken(f.x, f.y, f.z)) fans[n++] = f;
    fans.length = n;
  };
  F.rehouse = hook;
  const h = spots.length ? F.add(def) : null;
  F.rebuild();
  const was: CrowdGroup[] = [];
  for (const g of [...sim.groups]) {
    const d = g?.def;
    if (!d?.inRaces || d.parent || !d.spots?.length || d.paths?.length) continue;
    const left = d.spots.filter((q) => !taken(q.pos.x, q.pos.y, q.pos.z));
    if (left.length === d.spots.length) continue;
    was.push(d);
    sim.refill(d.id, () => ({ ...d, spots: left, count: Math.min(d.count, left.length) }));
  }
  return () => {
    h?.release();
    if (F.rehouse === hook) { F.rehouse = prev; F.guests = hosted; F.rebuild(); }
    for (const d of was) sim.refill(d.id, () => d);
  };
}
