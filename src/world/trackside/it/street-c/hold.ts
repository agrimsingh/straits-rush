// Spectators who stood where the roadside is now built step to the nearest free place kept for them.
import type { CrowdGroup, CrowdHandle, CrowdsService } from '../../../crowds/api';

interface Fan { x: number; y: number; z: number; h: number; kind: number; walk?: number; chat?: boolean }
interface Fans { guests: string | null; rehouse: ((id: string, fans: Fan[]) => void) | null; rebuild(): void }
interface Sim { fans: Fans; groups: ({ def: CrowdGroup } | null)[]; refill(id: string, fn: (d: CrowdGroup) => CrowdGroup | null): void }

/** A place one spectator may take. */
export interface Slot { x: number; y: number; z: number; h: number; by?: string; /** Filled by this layer when nobody moved here. */ own?: boolean; spare?: boolean }

export const simOf = (svc: CrowdsService): Sim | null => {
  const c = (window as unknown as { __crowds?: { service: CrowdsService; sim: Sim } }).__crowds;
  return c?.service === svc && c.sim?.fans ? c.sim : null;
};

/** Every spectator position known now. */
export function knownFans(svc: CrowdsService): { x: number; y: number; z: number }[] {
  const F = simOf(svc)?.fans as unknown as { defs(): Iterable<CrowdGroup> } | undefined, out: { x: number; y: number; z: number }[] = [];
  if (F) for (const d of F.defs()) for (const q of d.spots ?? []) out.push(q.pos);
  return out;
}

const cell = (x: number, z: number) => Math.floor(x / 16) * 4096 + Math.floor(z / 16);

export class Housing {
  private grid = new Map<number, Slot[]>();
  moved = 0; lost = 0;
  constructor(private taken: (x: number, y: number, z: number) => boolean) {}
  add(s: Slot) { const k = cell(s.x, s.z), l = this.grid.get(k); if (l) l.push(s); else this.grid.set(k, [s]); }
  free(id: string) { for (const l of this.grid.values()) for (const s of l) if (s.by === id) s.by = undefined; }
  take(x: number, y: number, z: number, id: string): Slot | null {
    let best: Slot | null = null, bd = 45 * 45;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const l = this.grid.get(cell(x, z) + i * 4096 + j); if (!l) continue;
      for (const s of l) {
        if (s.by || Math.abs(s.y - y) > 4) continue;
        const d = (s.x - x) ** 2 + (s.z - z) ** 2 + (s.spare ? 400 : 0);
        if (d < bd) { bd = d; best = s; }
      }
    }
    if (best) { best.by = id; this.moved++; } else this.lost++;
    return best;
  }

  /** Slots still free that this layer fills itself. */
  claim(id: string): Slot[] { const out: Slot[] = []; for (const l of this.grid.values()) for (const s of l) if (!s.by && s.own) { s.by = id; out.push(s); } return out; }

  /** Start moving people. Returns the undo. */
  attach(svc: CrowdsService, mine: string): () => void {
    const sim = simOf(svc); if (!sim) return () => {};
    const F = sim.fans;
    const hook = (id: string, fans: Fan[]) => {
      if (id.startsWith(mine)) return;
      this.free(id);
      for (const f of fans) {
        if (!this.taken(f.x, f.y, f.z)) continue;
        const s = this.take(f.x, f.y, f.z, id); if (!s) continue;
        f.x = s.x; f.y = s.y; f.z = s.z; f.h = s.h; f.walk = undefined; f.chat = false;
        if (f.kind !== 2) f.kind = 0;
      }
    };
    F.rehouse = hook; F.guests = mine; F.rebuild();
    // Small groups of onlookers placed by authored stretches.
    const was: CrowdGroup[] = [];
    for (const g of [...sim.groups]) {
      const d = g?.def;
      if (!d?.inRaces || d.parent || d.id.startsWith(mine) || !d.spots?.length || d.paths?.length) continue;
      if (!d.spots.some((q) => this.taken(q.pos.x, q.pos.y, q.pos.z))) continue;
      was.push(d);
      const spots = d.spots.map((q) => {
        if (!this.taken(q.pos.x, q.pos.y, q.pos.z)) return q;
        const s = this.take(q.pos.x, q.pos.y, q.pos.z, d.id);
        return s ? { ...q, pos: { x: s.x, y: s.y, z: s.z }, heading: s.h, pose: q.style === 'staff' || d.style === 'staff' ? 'watch' : 'cheer', seatHeight: undefined } : q;
      });
      sim.refill(d.id, () => ({ ...d, spots }));
    }
    return () => {
      if (F.rehouse === hook) { F.rehouse = null; F.guests = null; F.rebuild(); }
      for (const d of was) sim.refill(d.id, () => d);
    };
  }
}

/** Add spectators of our own in one group, so they keep their places and the crowd in front of them stays. */
export function addFans(svc: CrowdsService, id: string, slots: Slot[]): (() => void) | null {
  if (!slots.length) return null;
  const spots = slots.map((s, i) => ({ pos: { x: s.x, y: s.y, z: s.z }, heading: s.h, pose: i % 3 ? 'cheer' : 'clap' }));
  const def: CrowdGroup = { id, owner: 'lookdev', count: spots.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots };
  const sim = simOf(svc) as unknown as { fans: { add(d: CrowdGroup): CrowdHandle } } | null;
  const h = sim ? sim.fans.add(def) : svc.place(def);
  return h ? () => h.release() : null;
}
