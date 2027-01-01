// People at the stalls ride the cheap spectator path, and spectators who stood where a stall now stands step aside.
import type { CrowdGroup, CrowdHandle, CrowdSpot, CrowdsService } from '../../../crowds/api';
import { keepStill } from '../../../crowds/sim/spectators';
import { Housing, simOf } from '../street-c/hold';
import type { Plot } from './ground';

interface Fan { x: number; y: number; z: number; h: number; kind: number; seat?: number; walk?: number; chat?: boolean }
type Hook = (id: string, fans: Fan[]) => void;
interface Fans { guests: string | null; rehouse: Hook | null; rebuild(): void; add(d: CrowdGroup): CrowdHandle }

export interface Peopled { moved: number; lost: number; /** Shows or hides only the people added here. */ show(on: boolean): void; off(): void }

const KEEPERS = ['hawker', 'staff', 'mixed', 'hawker'];

export function peopleStalls(svc: CrowdsService, mine: string, plots: Plot[]): Peopled | null {
  const sim = simOf(svc);
  if (!sim) return null;
  const F = sim.fans as unknown as Fans;
  const taken = (x: number, _y: number, z: number) => plots.some((p) => p.taken(x, z));
  const H = new Housing(taken);
  for (const p of plots) for (const s of p.slots) H.add({ ...s });

  // Guests leave the derived crowd around them in place. Another layer may already hold the hook or the prefix.
  const prev = F.rehouse, hosted = F.guests, prefix = hosted ? `${hosted}:${mine}` : mine;
  if (!hosted) F.guests = mine;
  const counts = new Map<string, [number, number]>();
  let on = true;
  const hook: Hook = (id, fans) => {
    if (id.startsWith(prefix)) return;
    prev?.(id, fans);
    if (!on) return;
    H.free(id);
    const m0 = H.moved, l0 = H.lost;
    for (const f of fans) {
      if (!taken(f.x, f.y, f.z)) continue;
      const s = H.take(f.x, f.y, f.z, id);
      if (!s) continue;
      f.x = s.x; f.y = s.y; f.z = s.z; f.h = s.h; f.walk = undefined; f.chat = false;
      if (f.kind !== 2) f.kind = 0;
    }
    counts.set(id, [H.moved - m0, H.lost - l0]);
  };
  F.rehouse = hook;
  const held: CrowdHandle[] = [];
  plots.forEach((p, i) => {
    const spots: CrowdSpot[] = p.pen.people.map((q, k) => (q.style ? q : { ...q, style: KEEPERS[k % KEEPERS.length] }));
    if (spots.length) held.push(F.add(keepStill({ id: `${prefix}:${i}`, owner: 'lookdev', count: spots.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 160, spots })));
  });
  F.rebuild();

  // Small groups of onlookers placed by authored stretches.
  const was: CrowdGroup[] = [], m0 = H.moved, l0 = H.lost;
  for (const g of [...sim.groups]) {
    const d = g?.def;
    if (!d?.inRaces || d.parent || d.id.startsWith(mine) || !d.spots?.length || d.paths?.length) continue;
    if (!d.spots.some((q) => taken(q.pos.x, q.pos.y, q.pos.z))) continue;
    was.push(d);
    const spots = d.spots.map((q) => {
      if (!taken(q.pos.x, q.pos.y, q.pos.z)) return q;
      const s = H.take(q.pos.x, q.pos.y, q.pos.z, d.id);
      return s ? { ...q, pos: { x: s.x, y: s.y, z: s.z }, heading: s.h, pose: q.style === 'staff' || d.style === 'staff' ? 'watch' : 'cheer', seatHeight: undefined } : q;
    });
    sim.refill(d.id, () => ({ ...d, spots }));
  }
  counts.set('', [H.moved - m0, H.lost - l0]);
  const sum = (k: 0 | 1) => { let n = 0; for (const c of counts.values()) n += c[k]; return n; };
  return {
    get moved() { return sum(0); },
    get lost() { return sum(1); },
    show(v) { for (const h of held) h.setVisible?.(v); },
    off() {
      on = false;
      for (const h of held) h.release();
      if (F.rehouse === hook) F.rehouse = prev;
      if (!hosted && F.guests === mine) F.guests = null;
      F.rebuild();
      for (const d of was) sim.refill(d.id, () => d);
    },
  };
}
