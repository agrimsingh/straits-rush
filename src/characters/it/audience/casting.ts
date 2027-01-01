/** Chooses a seated body for each visitor, keeping lookalikes and like poses apart. Node-safe. */
import { BODY } from '../../../world/crowds/shared/contract';
import { rnd } from '../promenade/cast';
import type { Seated } from './repose';

export type Part = 'sit' | 'sitfilm' | 'sittalk' | 'sitphone';
const PARTS = new Set<string>(['sit', 'sitfilm', 'sittalk', 'sitphone']);

/** Ways of sitting with a like outline share a family. */
const FAMILY = [0, 1, 2, 0, 3, 0, 4, 5, 1, 3];
const family = (s: number | undefined) => FAMILY[s ?? 0] ?? 0;

export class Casting {
  private by = new Map<string, number[]>();
  private used = new Map<string, number[]>();
  private styles = new Map<number, number[]>();

  constructor(readonly bodies: Seated[]) {
    bodies.forEach((b, k) => { if (PARTS.has(b.pose)) (this.by.get(b.pose) ?? this.by.set(b.pose, []).get(b.pose)!).push(k); });
  }
  clear() { this.used.clear(); this.styles.clear(); }

  pick(part: Part, uid: number, x: number, z: number, body: number): number {
    const L = this.by.get(part) ?? this.by.get('sit')!;
    let best = L[0]!, score = -Infinity;
    const start = Math.floor(rnd(uid, 7) * L.length);
    for (let j = 0; j < L.length; j++) {
      const k = L[(start + j) % L.length]!, b = this.bodies[k]!;
      let s = rnd(uid, 100 + k);
      if (b.senior !== (body === BODY.senior)) s -= 3;
      if (body === BODY.child) s -= Math.max(0, b.h - 1.6) * 8;
      const u = this.used.get(b.person);
      if (u) for (let q = 0; q < u.length; q += 2) { const d = Math.hypot(u[q]! - x, u[q + 1]! - z); if (d < 30) s -= 3 * (1 - d / 30) + 0.8; }
      const w = this.styles.get(family(b.style));
      if (w) for (let q = 0; q < w.length; q += 2) { const d = Math.hypot(w[q]! - x, w[q + 1]! - z); if (d < 4) s -= 2.2 * (1 - d / 4) + 0.3; }
      if (s > score) { score = s; best = k; }
    }
    const p = this.bodies[best]!.person, u = this.used.get(p) ?? this.used.set(p, []).get(p)!;
    u.push(x, z); if (u.length > 80) u.splice(0, 2);
    const st = family(this.bodies[best]!.style), w = this.styles.get(st) ?? this.styles.set(st, []).get(st)!;
    w.push(x, z); if (w.length > 120) w.splice(0, 2);
    return best;
  }
}
