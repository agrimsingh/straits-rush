// Spectators who stood on terraces, bleachers or the open grass step to free ground behind the new edges.
import type { CrowdsService } from '../../../crowds/api';
import type { V } from '../../../lookdev/stretch/dress/geo';

interface Chunk { a: number; b: number; x: number; y: number; z: number; s: number; keen: number; on: boolean; heat: number; kd: number; score: number; primed?: boolean; leaving?: boolean; shed?: boolean }
interface Group { n: number; x: Float32Array; y: Float32Array; z: Float32Array; h: Float32Array; seat: Float32Array; kind: Uint8Array; chunks: Chunk[] }
interface Fans { waiting?: Map<string, { s: Group | null }>; refresh?(): void; reindex?(): void }
const WORKER = 2, STROLL = 64, STILL = 128;
/** Longest run of people the crowd simulation should stream as one block. */
const REACH = 14;

export interface Place { x: number; y: number; z: number; h: number; s: number; side: number; cost: number; by: boolean }
export interface Loc { s: number; side: number; e: number; h: number }

interface Move { i: number; was: number[]; to: Place }
interface Held { moves: Move[]; chunks: Chunk[] }

/** Moves people inside the laid-out groups, so groups elsewhere on the lap are left alone. */
export class Rehousing {
  private F: Fans | null;
  private held = new Map<Group, Held>();
  private on = false;

  /** `aim` gives the station a person from `l` should look for a place near. */
  constructor(svc: CrowdsService | undefined, private places: Place[], private find: (x: number, y: number, z: number) => Loc | null, private aim: (l: Loc) => number) {
    const c = (window as unknown as { __crowds?: { service: CrowdsService; sim?: { fans?: Fans } } }).__crowds;
    this.F = svc && c?.service === svc && c.sim?.fans?.waiting ? c.sim.fans : null;
  }

  get moved() { let n = 0; for (const h of this.held.values()) n += h.moves.length; return n; }

  private pick(l: Loc): Place | null {
    let best: Place | null = null, bd = Infinity;
    const s = this.aim(l);
    for (const p of this.places) {
      if (p.by) continue;
      // Stay on the same side where there is room.
      const d = Math.abs(p.s - s) + p.cost + (p.side === l.side ? 0 : 400);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  private plan(g: Group): Held {
    const H: Held = { moves: [], chunks: g.chunks };
    for (const c of g.chunks) {
      const here: number[] = [], got: Place[] = [];
      for (let i = c.a; i < c.b; i++) {
        if (g.kind[i]! & (WORKER | STROLL | STILL)) continue;
        const l = this.find(g.x[i]!, g.y[i]!, g.z[i]!);
        const to = l && this.pick(l);
        if (!to) continue;
        to.by = true; here.push(i); got.push(to);
      }
      // Hand the places out in order along the route, so neighbours in the block stay neighbours.
      got.sort((p, q) => p.side - q.side || p.s - q.s);
      here.forEach((i, k) => H.moves.push({ i, to: got[k]!, was: [g.x[i]!, g.y[i]!, g.z[i]!, g.h[i]!, g.seat[i]!, g.kind[i]!] }));
    }
    return H;
  }

  private apply(g: Group, H: Held, on: boolean) {
    if (!H.moves.length) return;
    const at = new Map<number, number>();
    for (const { i, to, was } of H.moves) {
      const v = on ? [to.x, to.y, to.z, to.h, 0.42, 0] : was;
      g.x[i] = v[0]!; g.y[i] = v[1]!; g.z[i] = v[2]!; g.h[i] = v[3]!; g.seat[i] = v[4]!; g.kind[i] = v[5]!;
      at.set(i, to.s);
    }
    if (!on) { g.chunks = H.chunks; return; }
    // Blocks that now reach too far are split, so each part streams with the stretch it stands on.
    const out: Chunk[] = [];
    for (const c of H.chunks) {
      let hit = false;
      for (let i = c.a; i < c.b && !hit; i++) hit = at.has(i);
      if (!hit) { out.push(c); continue; }
      for (let a = c.a; a < c.b;) {
        let b = a, x = 0, y = 0, z = 0, s = 0;
        while (b < c.b && (b === a || (g.x[b]! - g.x[a]!) ** 2 + (g.z[b]! - g.z[a]!) ** 2 < REACH * REACH)) {
          x += g.x[b]!; y += g.y[b]!; z += g.z[b]!; s += at.get(b) ?? c.s; b++;
        }
        const m = b - a;
        out.push({ ...c, a, b, x: x / m, y: y / m, z: z / m, s: s / m, keen: Math.round((c.keen * m) / (c.b - c.a)), on: false, heat: 0, kd: 1e9, score: 0, primed: false, leaving: false, shed: false });
        a = b;
      }
    }
    g.chunks = out;
  }

  /** Picks up groups laid out since the last call. */
  tend() {
    const W = this.F?.waiting;
    if (!W || !this.on) return;
    let n = 0, stale = false;
    for (const w of W.values()) if (w.s) { n++; if (!this.held.has(w.s)) stale = true; }
    if (!stale && n === this.held.size) return;
    let fresh = false;
    const live = new Set<Group>();
    for (const w of W.values()) if (w.s) live.add(w.s);
    for (const [g, H] of this.held) if (!live.has(g)) { for (const m of H.moves) m.to.by = false; this.held.delete(g); }
    for (const g of live) if (!this.held.has(g)) {
      const H = this.plan(g); this.held.set(g, H);
      if (!H.moves.length) continue;
      // Hide everyone before the blocks change.
      if (!fresh) this.F!.refresh?.();
      this.apply(g, H, true); fresh = true;
    }
    if (fresh) this.settle();
  }

  private settle() { this.F?.reindex?.(); this.F?.refresh?.(); }

  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (on) { this.tend(); return; }
    this.F?.refresh?.();
    for (const [g, H] of this.held) this.apply(g, H, false);
    this.held.clear(); for (const p of this.places) p.by = false;
    this.settle();
  }
}

export const place = (p: V, h: number, s: number, side: number, cost: number): Place => ({ x: p[0], y: p[1], z: p[2], h, s, side, cost, by: false });
