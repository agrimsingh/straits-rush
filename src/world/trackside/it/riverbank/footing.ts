// Where people can stand and sit on the rebuilt banks, so spectators placed for the city's own edge move onto it.
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { Bank, rng, TOP, type V } from './kit';

type At = number | ((s: number) => number);
const val = (a: At, s: number) => (typeof a === 'number' ? a : a(s));

/** One spectator, in the form the crowd simulation lays out. */
export interface Fan { x: number; y: number; z: number; h: number; kind: number; seat: number; walk?: number; chat?: boolean; front?: boolean }
interface Fans { rehouse: ((id: string, fans: Fan[]) => void) | null; rebuild(): void }
const SEATED = 1, WORKER = 2, PERCH = 8;

interface Deck { kind: 'deck'; B: Bank; s0: number; s1: number; /** Nearest to the water anyone stands. */ front: At; /** Ground rebuilt out to here. */ back: number; y: number; /** How far the new edge lies inland of the old one. */ shift: At; /** People up to here step forward to the new edge. */ pull: number }
interface Steps { kind: 'steps'; B: Bank; s0: number; s1: number; face: number; back: number; n: number; tread: number; low: number; rise: number }
interface Block { B: Bank; s0: number; s1: number; d0: number; d1: number }
interface Seat { B: Bank; s: number; x: number; y: number; z: number; h: number; by: string | null }

const heading = (o: V) => Math.atan2(-o[0], -o[2]);
const key = (x: number, z: number, c: number) => Math.floor(x / c) * 8192 + Math.floor(z / c);

export class Ground {
  private zones: (Deck | Steps)[] = [];
  private blocks: Block[] = [];
  private seats: Seat[] = [];
  private held = new Map<number, { x: number; z: number; by: string }[]>();
  private near: Set<number> | null = null;
  moved = 0; lost = 0;

  constructor(private banks: Bank[]) {}

  /** Level quay from `front` back to `back`. People who stood at the old edge keep their distance from the new one. */
  deck(B: Bank, s0: number, s1: number, front: At, back: number, o: { shift?: At; y?: number; pull?: number } = {}) {
    this.zones.push({ kind: 'deck', B, s0, s1, front, back, y: o.y ?? TOP + 0.05, shift: o.shift ?? 0, pull: o.pull ?? 0 });
  }
  steps(B: Bank, s0: number, s1: number, o: { face: number; back: number; n: number; tread: number; low: number }) {
    this.zones.push({ kind: 'steps', B, s0, s1, ...o, rise: (TOP + 0.05 - o.low) / (o.n - 1) });
  }
  /** Ground nobody stands on. */
  block(B: Bank, s0: number, s1: number, d0: number, d1: number) { this.blocks.push({ B, s0, s1, d0, d1 }); }
  /** A chair at a table that can take one spectator. */
  seat(B: Bank, s: number, p: V, dir: V) { this.seats.push({ B, s, x: p[0], y: p[1], z: p[2], h: heading(dir), by: null }); }

  private find(x: number, z: number) {
    if (!this.near) {
      this.near = new Set();
      for (const B of this.banks) for (let s = 0; s <= B.len; s += 4) { const o = B.at(s); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.near.add(key(o.x + i * 16, o.z + j * 16, 16)); }
    }
    if (!this.near.has(key(x, z, 16))) return null;
    let best: { B: Bank; s: number; d: number; r: number } | null = null;
    for (const B of this.banks) {
      const s = B.find(x, z), o = B.at(s), r = Math.hypot(x - o.x, z - o.z);
      if (!best || r < best.r) best = { B, s, d: (x - o.x) * o.nx + (z - o.z) * o.nz, r };
    }
    return best!.r > 14 ? null : best;
  }
  private hold(x: number, z: number, by: string) { const k = key(x, z, 2), l = this.held.get(k); if (l) l.push({ x, z, by }); else this.held.set(k, [{ x, z, by }]); }
  private clear(x: number, z: number, r = 0.55) {
    const k = key(x, z, 2);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (this.held.get(k + i * 8192 + j)?.some((h) => Math.hypot(h.x - x, h.z - z) < r)) return false;
    return true;
  }
  /** Starts over, keeping the places of the people this layer adds. */
  reset(own: CrowdSpot[]) {
    this.held.clear(); this.moved = this.lost = 0;
    for (const q of this.seats) q.by = null;
    for (const p of own) this.hold(p.pos.x, p.pos.z, '');
  }

  /** Moves one group onto this ground in place and drops whoever finds no room. */
  move(id: string, fans: Fan[]) {
    for (const q of this.seats) if (q.by === id) q.by = null;
    for (const [k, l] of this.held) if (l.some((h) => h.by === id)) this.held.set(k, l.filter((h) => h.by !== id));
    const R = rng(fans.length * 13 + 7);
    const blocked = (B: Bank, s: number, d: number) => this.blocks.find((b) => b.B === B && s > b.s0 && s < b.s1 && d > b.d0 && d < b.d1);
    const zone = (B: Bank, s: number) => this.zones.find((q) => q.B === B && s >= q.s0 && s <= q.s1);
    const put = (f: Fan, x: number, y: number, z: number, seat = 0) => {
      this.hold(x, z, id); this.moved++;
      f.x = x; f.y = y; f.z = z; f.walk = undefined; f.chat = false; f.front = false;
      if (seat) { f.kind = SEATED | PERCH; f.seat = seat; } else if (f.kind !== WORKER) f.kind = 0;
      return true;
    };
    const stand = (f: Fan, B: Bank, t: number, e: number, D: Deck) => {
      if (e > D.back || blocked(B, t, e)) return false;
      const q = B.p(t, e, D.y);
      return this.clear(q[0], q[2]) && put(f, q[0], q[1], q[2]);
    };
    const one = (f: Fan): boolean => {
      if (f.y > TOP + 1.5 || f.y < 1) return true;
      const at = this.find(f.x, f.z);
      if (!at) return true;
      const { B, s, d } = at, Z = zone(B, s);
      if (!Z) return true;
      if (Z.kind === 'steps') {
        if (d > Z.back) return true;
        // Spread over the upper treads, in the order people sat before.
        const i0 = Math.max(2, Math.min(Z.n - 2, 2 + Math.round((d / 3.8) * (Z.n - 4))));
        for (const k of [0, 1, -1, 2, -2]) {
          const i = i0 + k;
          if (i < 2 || i > Z.n - 2) continue;
          const q = B.p(s, Z.face + i * Z.tread + 0.12, Z.low + i * Z.rise - 0.42);
          if (this.clear(q[0], q[2])) return put(f, q[0], q[1], q[2], 0.42);
        }
        return false;
      }
      const pulled = d < Z.pull;
      if (d > Z.back && !pulled && !blocked(B, s, d)) return true;
      const front = val(Z.front, s), want = pulled ? front + R() * 1.1 : Math.max(front, Math.min(Z.back - 0.3, d + val(Z.shift, s)));
      const hit = blocked(B, s, want);
      if (!hit) { if (stand(f, B, s, want, Z)) return true; }
      // Step in front of a hedge or wall where there is room.
      else for (const e of [hit.d0 - 0.2 - R() * 0.6, front + R() * 0.7]) if (e >= front && stand(f, B, s, e, Z)) return true;
      // Otherwise take a chair nearby, or the nearest open ground along the quay.
      let pick: Seat | null = null, gap = 16;
      for (const q of this.seats) if (!q.by && q.B === B && Math.abs(q.s - s) < gap && this.clear(q.x, q.z, 0.3)) { pick = q; gap = Math.abs(q.s - s); }
      if (pick) { pick.by = id; f.h = pick.h; return put(f, pick.x, pick.y, pick.z, 0.45); }
      for (let k = 1; k <= 24; k++) for (const sg of [1, -1]) {
        const t = s + sg * k * 0.8, D = zone(B, t);
        if (D?.kind !== 'deck') continue;
        const e = val(D.front, t);
        if (stand(f, B, t, Math.max(e, Math.min(D.back - 0.3, d + val(D.shift, t))), D) || stand(f, B, t, e + R() * 0.8, D)) return true;
      }
      return false;
    };
    let n = 0;
    for (const f of fans) if (one(f)) fans[n++] = f; else this.lost++;
    fans.length = n;
  }

  /** Moves every spectator group through the crowd simulation's hook, after any hook already there. */
  attach(svc: CrowdsService, own: CrowdSpot[], mine: string) {
    const c = (window as unknown as { __crowds?: { service: CrowdsService; sim: { fans?: Fans } } }).__crowds;
    const F = c?.service === svc ? c.sim?.fans : undefined;
    if (!F?.rebuild) return null;
    let before = F.rehouse, on = true;
    const hook = (id: string, fans: Fan[]) => { before?.(id, fans); if (on && !id.startsWith(mine)) this.move(id, fans); };
    const link = () => { before = F.rehouse; this.reset(own); F.rehouse = hook; F.rebuild(); };
    link();
    return {
      /** Takes its place again when another layer installed a hook later. */
      tend() { if (on && F.rehouse !== hook) link(); },
      off() { on = false; if (F.rehouse === hook) F.rehouse = before; F.rebuild(); },
    };
  }
}
