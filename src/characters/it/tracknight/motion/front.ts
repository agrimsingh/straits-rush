/** Gives each spectator a way of moving unlike their neighbours', and moves front-row people up to barriers. */
import type { WorldContext } from '../../../../core/world-types';
import { LapLedges, type Ledge } from './barrier';
import type { LedgeKind, MotionBank } from './index';

/** Where a leaning person stands, relative to the spot they were given. */
export interface Stand { id: number; lift: number; sx: number; sz: number; turn: number; x: number; z: number; kind: LedgeKind; style: string }

export interface Seen { key: number; id: number; clip: number; seed: number; keen: number; x: number; y: number; z: number; face: number; scale: number; stand: Stand | null; live: number; seen: number; want: number; inStand: boolean; hold: string; gone: boolean }

const REACH = 1.6;
const cell = (x: number, z: number) => (Math.floor(x / 3) + 32768) * 65536 + Math.floor(z / 3) + 32768;
export const rnd = (n: number, k: number) => { let h = Math.imul((n | 0) ^ Math.imul(k, 0x9e3779b1), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const RAILS = new Set(['balustrade', 'railing', 'street', 'timber', 'glass']);
/** How people hold on to a ledge. */
export function ledgeKind(L: Ledge, style: string): LedgeKind {
  if (L.fenced) return 'wall';
  if (L.depth < 0.12 || (RAILS.has(style) && L.depth < 0.2)) return 'rail';
  return L.depth > 0.3 ? 'deep' : 'wall';
}

/** Everyone met so far on the lap: which loop they play and whether they lean. */
export class Roster {
  readonly people = new Map<number, Seen>();
  private grid = new Map<number, Seen[]>();
  private fresh: Seen[] = [];
  readonly lap: LapLedges;
  count = 0;
  frame = 0;
  ms = 0;

  constructor(private ctx: WorldContext, private bank: MotionBank, private lean = true) { this.lap = new LapLedges(ctx); }

  /** `want` 0..1 is how likely this person leans when a barrier is at hand. */
  add(key: number, id: number, seed: number, keen: number, x: number, y: number, z: number, face: number, scale: number, want = 0.7, hold = ''): Seen {
    const held = hold ? this.bank.carry(id, hold) : -1;
    const p: Seen = { key, id, clip: held >= 0 ? held : id, seed, keen, x, y, z, face, scale, stand: null, live: -1, seen: this.frame, want: held >= 0 ? 0 : want, inStand: this.lap.inStand(x, z), hold, gone: false };
    const n = held >= 0 ? 0 : this.bank.variants(id);
    let best = Infinity;
    const start = Math.floor(rnd(key, 3) * n);
    for (let j = 0; j < n; j++) {
      const c = id + ((start + j) % n), look = this.bank.look(c);
      let cost = j * 0.01;
      this.around(x, z, (o) => {
        if (Math.abs(o.y - y) > 1.5) return false;
        const d = Math.hypot(o.x - x, o.z - z);
        if (d < 3) cost += (o.clip === c ? 3 : this.bank.look(o.clip) === look ? 1.5 : 0) * (3 - d);
        return false;
      });
      if (cost < best) { best = cost; p.clip = c; }
      if (cost < 0.05) break;
    }
    this.people.set(key, p); this.fresh.push(p);
    const c = cell(x, z), l = this.grid.get(c);
    if (l) l.push(p); else this.grid.set(c, [p]);
    return p;
  }

  get pending() { return this.fresh.length > 0; }

  private around(x: number, z: number, f: (p: Seen) => boolean) {
    const c = cell(x, z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.grid.get(c + i * 65536 + j);
      if (l) for (const p of l) if (f(p)) return true;
    }
    return false;
  }

  drop(p: Seen) {
    this.people.delete(p.key); p.gone = true;
    if (p.stand) this.count--;
    const c = cell(p.x, p.z), l = this.grid.get(c)!;
    l.splice(l.indexOf(p), 1); if (!l.length) this.grid.delete(c);
  }

  /** Forgets people not drawn for a while. */
  prune(age = 1800) { for (const p of this.people.values()) if (this.frame - p.seen > age) this.drop(p); }

  /** Decides about barriers for everyone new, nearest first, before they are first drawn. Past `ms` the rest wait for the next call. */
  settle(ms = Infinity) {
    const track = this.ctx.race?.track;
    const list = this.fresh;
    this.fresh = [];
    if (!this.lean || !track || !list.length) return;
    const t0 = performance.now();
    const cands: { p: Seen; dx: number; dz: number }[] = [], eye = this.ctx.camera.position;
    // Only people too far off to notice wait their turn.
    const later = (p: Seen, spent: number) => ms < Infinity && spent > ms && (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 > 50 * 50;
    for (const p of list) {
      if (p.gone) continue;
      if (cands.length >= 8 && later(p, (performance.now() - t0) * 3)) { this.fresh.push(p); continue; }
      if (p.inStand || !this.bank.canLean(p.id) || rnd(p.key, 1) >= p.want) continue;
      const r = track.project({ x: p.x, y: p.y, z: p.z }), e = r.lateral > 0 ? r.left : r.right;
      if (Math.abs(r.lateral) - (e ? e.halfWidth + (e.runoff ?? 0) : r.halfWidth) > 6 || Math.abs(r.center.y - p.y) > 4) continue;
      const tl = Math.hypot(r.tangent.x, r.tangent.z);
      if (tl < 1e-3) continue;
      let dx = -r.tangent.z / tl, dz = r.tangent.x / tl;
      if (dx * (r.center.x - p.x) + dz * (r.center.z - p.z) < 0) { dx = -dx; dz = -dz; }
      // Only people already facing the track.
      if (Math.sin(p.face) * dx + Math.cos(p.face) * dz < 0.3) continue;
      cands.push({ p, dx, dz });
    }
    if (!cands.length) return;
    this.lap.cover(cands.map((c) => c.p));
    const G = this.lap.ledges, found: { p: Seen; L: Ledge }[] = [];
    for (let c = 0; c < cands.length; c++) {
      const { p, dx, dz } = cands[c]!;
      if (c >= 4 && later(p, performance.now() - t0)) { this.fresh.push(p); continue; }
      if (!G.scan(p.x, p.y, p.z, dx, dz, REACH, 0.1, 0.04)) continue;
      // A short sidestep gets clear of posts.
      for (const side of [0, 0.4, -0.4]) {
        const L = G.find(p.x - dz * side, p.y, p.z + dx * side, dx, dz, REACH);
        if (L) { found.push({ p, L }); break; }
      }
    }
    found.sort((a, b) => a.L.gap - b.L.gap);
    for (const { p, L } of found) {
      const style = this.lap.kindAt(L.x, L.z);
      if (style === 'tyre' || style === 'hedge') continue;
      const kind = ledgeKind(L, style);
      const fit = this.bank.leanFor(p.id, (L.y - p.y) / p.scale, rnd(p.key, 2), kind);
      if (!fit) continue;
      // Fingertips stop short of a fence.
      const back = (fit.lean.d * p.scale) + (L.fenced ? Math.max(0, fit.lean.over * p.scale - L.depth + 0.02) : 0), x = L.x - L.dx * back, z = L.z - L.dz * back;
      const blocked = this.around(p.x, p.z, (o) => {
        if (o === p || Math.abs(o.y - p.y) > 1) return false;
        const ox = o.stand ? o.stand.x : o.x, oz = o.stand ? o.stand.z : o.z;
        if (Math.hypot(ox - x, oz - z) < 0.5) return true;
        // Someone stands between this person and the barrier.
        const ax = ox - p.x, az = oz - p.z, along = ax * L.dx + az * L.dz;
        return along > 0.05 && along < L.gap && Math.abs(ax * L.dz - az * L.dx) < 0.4;
      });
      if (blocked) continue;
      const g0 = track.groundAt({ x: p.x, y: p.y, z: p.z }, 0.5), g1 = track.groundAt({ x, y: p.y, z }, 0.5);
      if (g0 && g1 && Math.abs(g0.y - g1.y) > 0.15) continue;
      const c = Math.cos(p.face), s = Math.sin(p.face), wx = (x - p.x) / p.scale, wz = (z - p.z) / p.scale;
      const turn = Math.atan2(L.dx, L.dz) - p.face;
      p.stand = { id: fit.id, lift: fit.lift, sx: wx * c - wz * s, sz: wx * s + wz * c, turn: Math.atan2(Math.sin(turn), Math.cos(turn)), x, z, kind, style };
      this.count++;
    }
    this.ms = Math.max(this.ms, performance.now() - t0);
  }

  /** Everyone leaning, for inspection. */
  list() { return [...this.people.values()].filter((p) => p.stand); }
}
