// Onlookers who stood where a planted bed now runs step back behind it.
import type { CrowdsService } from '../../../crowds/api';
import type { V3 } from '../../geo';
import { boxOf, type Branch } from './site';

interface Fan { x: number; y: number; z: number; h: number; kind: number; seat?: number; walk?: number; chat?: boolean }
type Hook = (id: string, fans: Fan[]) => void;
interface Fans { rehouse: Hook | null; rebuild(): void }

/** A planted bed beside a branch. `depth` is how far its planting reaches from the edge. */
export interface Verge { S: Branch; side: number; s0: number; s1: number; depth: number }

/** Groups the crowd simulation derives along the route. Groups other layers author stay where they are. */
const DERIVED = 'crowds:onlookers:', WORKER = 2;

const fansOf = (svc: CrowdsService | undefined): Fans | null => {
  const c = (window as unknown as { __crowds?: { service: CrowdsService; sim?: { fans?: Fans } } }).__crowds;
  return svc && c?.service === svc && c.sim?.fans?.rebuild ? c.sim.fans : null;
};

/** Whether onlookers can be moved. Without that, beds have to be kept clear of them. */
export const canRehouse = (svc: CrowdsService | undefined) => !!fansOf(svc);

/** Start moving onlookers. Returns the undo. */
export function rehouse(svc: CrowdsService, verges: Verge[]): () => void {
  const F = fansOf(svc);
  if (!F || !verges.length) return () => {};
  const S = verges[0]!.S, box = boxOf(verges.flatMap((v) => S.along(v.s0, v.s1, 6)), 20);
  const at = (s: number, side: number) => verges.find((q) => q.side === side && s >= q.s0 - 0.3 && s <= q.s1 + 0.3);
  const prev = F.rehouse;
  const hook: Hook = (id, fans) => {
    prev?.(id, fans);
    if (!id.startsWith(DERIVED)) return;
    let hint = verges[0]!.s0, n = 0;
    const stay: V3[] = [], move: { f: Fan; v: Verge; s: number; e: number }[] = [];
    for (const f of fans) {
      if (f.x > box.min.x && f.x < box.max.x && f.z > box.min.z && f.z < box.max.z) {
        const l = S.loc(f.x, f.y, f.z, hint); hint = l.s;
        const v = l.e > -0.5 && l.e < 8 && Math.abs(l.h) < 2 ? at(l.s, l.side) : undefined;
        if (v && l.e < v.depth + 0.3) { move.push({ f, v, s: l.s, e: l.e }); continue; }
        if (v) stay.push([f.x, f.y, f.z]);
      }
      fans[n++] = f;
    }
    for (const { f, v, s, e } of move) {
      // The front row stays in front.
      const back = 0.5 + Math.max(0, Math.min(1, (e - 1.8) * 0.6));
      search: for (const ds of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 3, -3, 4, -4]) for (const de of [0, 0.6, 1.2]) {
        const w = at(s + ds, v.side);
        if (!w) continue;
        const p = S.out(s + ds, v.side, w.depth + back + de);
        if (stay.some((o) => (o[0] - p[0]) ** 2 + (o[2] - p[2]) ** 2 < 0.3) || !S.free(p, 0.25, { crowd: false })) continue;
        const g = S.down(p), o = S.dir(s + ds, v.side);
        stay.push(g);
        [f.x, f.y, f.z] = g; f.h = Math.atan2(o[0], o[2]); f.walk = undefined; f.chat = false;
        if (f.kind !== WORKER) { f.kind = 0; f.seat = 0; }
        fans[n++] = f;
        break search;
      }
    }
    fans.length = n;
  };
  F.rehouse = hook;
  F.rebuild();
  return () => { if (F.rehouse === hook) { F.rehouse = prev; F.rebuild(); } };
}
