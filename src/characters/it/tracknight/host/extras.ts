/** Extra spectators beside the simulation's own, for a fuller crowd. */
import { inMask } from '../../../../core/masks';
import type { WorldContext } from '../../../../core/world-types';
import { BODY, CLIP, CrowdBuffer } from '../../../../world/crowds/shared/contract';
import type { CrowdSim } from '../../../../world/crowds/sim/crowd';
import { plantedIn } from '../../../../world/crowds/sim/planting';
import { SceneFloor } from '../../../../world/crowds/sim/scenefloor';
import { WANT, want } from '../../../trial/r2/cast';
import { hash, rnd } from './plan';

// Kind bits and moods of sim/spectators.ts.
const SEATED = 1, ODD = 2 | 8 | 16 | 32 | 64, CHAT = 7;
const GAP = 0.52, STEP = 0.3, REACH = 160;
/** Tries around a standing spectator: metres back and to the side. */
const TRIES: [number, number][] = [[0.1, 0.62], [0.7, 0.32], [0.1, -0.62], [0.7, -0.32], [0.05, 1.25], [0.05, -1.25], [1.0, 0], [1.2, 0.9], [1.2, -0.9], [0.1, 1.9], [0.1, -1.9], [1.6, 0.3], [2.0, -0.4]];

type Fans = CrowdSim['fans'];
type Group = Fans['sets'] extends Map<string, infer S> ? S : never;
type Block = Group['chunks'][number];
export interface Spot { x: number; y: number; z: number }
export interface Extra extends Spot { id: number; yaw: number; lead: number; sit: boolean; seat: number; own?: number }
export interface Lead extends Spot { i: number; id: number; yaw: number }

export class Grid<T extends Spot = Spot> {
  private cells = new Map<number, T[]>();
  private key(x: number, z: number) { return (Math.floor(x / 2) + 32768) * 65536 + Math.floor(z / 2) + 32768; }
  add(p: T) { const k = this.key(p.x, p.z), l = this.cells.get(k); if (l) l.push(p); else this.cells.set(k, [p]); }
  /** The nearest spot within `r` (at most 2 m). */
  near(x: number, y: number, z: number, r: number, band = 1.5): T | null {
    let best: T | null = null, d0 = r * r;
    for (let a = -2; a <= 2; a += 2) for (let c = -2; c <= 2; c += 2) {
      const l = this.cells.get(this.key(x + a, z + c));
      if (l) for (const p of l) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < d0 && Math.abs(p.y - y) < band) { d0 = d; best = p; } }
    }
    return best;
  }
}

/**
 * About `share` extra people per lead, beside or behind them and clear of everyone in `taken`.
 * `ground` gives the height at a place, or NaN where nobody may stand.
 */
export function fillAround(leads: Lead[], taken: Grid, share: number, ground: (x: number, y: number, z: number, a: Lead) => number): Extra[] {
  const goal = Math.round(leads.length * share), out: Extra[] = [];
  // Companions gather in knots a few metres across, with thinner stretches between.
  const knot = (a: Lead) => rnd(Math.imul(Math.floor(a.x / 7), 7919) ^ Math.imul(Math.floor(a.z / 7), 104729), 3) + 0.3 * rnd(a.id, 77);
  const order = [...leads].sort((a, b) => knot(a) - knot(b));
  for (let round = 0; round < 3 && out.length < goal; round++) for (const a of order) {
    if (out.length >= goal) break;
    const id = (hash(a.id ^ (0x5bd1e995 + round * 7919)) | 0x80000000) >>> 0, flip = rnd(id, 1) < 0.5 ? 1 : -1;
    const bx = Math.sin(a.yaw), bz = Math.cos(a.yaw), first = rnd(id, 9) < 0.5 ? 0 : 1;
    for (let t = 0; t < TRIES.length; t++) {
      const [back, side] = TRIES[t < 2 ? t ^ first : t]!, d = back + 0.2 * rnd(id, 2 + t), w = side * flip + (rnd(id, 20 + t) - 0.5) * 0.15;
      const x = a.x + bx * d - bz * w, z = a.z + bz * d + bx * w;
      if (taken.near(x, a.y, z, GAP)) continue;
      const y = ground(x, a.y, z, a);
      if (!(Math.abs(y - a.y) <= STEP)) continue;
      const e = { id, x, y, z, yaw: a.yaw + (rnd(id, 40) - 0.5) * (back > 0.5 ? 0.9 : 0.4), lead: a.i, sit: false, seat: 0 };
      taken.add(e); out.push(e);
      break;
    }
  }
  return out;
}

export function crowdSim(ctx: WorldContext): CrowdSim | null {
  const h = (globalThis as { __crowds?: { host?: { ctx: WorldContext; sim: CrowdSim } } }).__crowds?.host;
  return h && h.ctx === ctx ? h.sim : null;
}

/** Plans extra places once per block of spectators and lists those whose neighbour is out. */
export class Extras {
  readonly buf: CrowdBuffer;
  private plans = new WeakMap<Block, Extra[]>();
  private placed = new Grid();
  private seats: Map<string, { x: number; y: number; z: number; yaw: number; seat: number }[]> | null = null;
  private dressing: SceneFloor | null = null;
  private share = 0;
  private at = { x: 1e9, z: 1e9 };
  private rush = 0;
  ms = 0;

  constructor(private ctx: WorldContext, private sim: CrowdSim, private sit: boolean, private stand: boolean, cap = 1536) { this.buf = new CrowdBuffer(cap); }

  private index() {
    const F = this.sim.fans;
    this.seats = new Map();
    const roots = (this.ctx.race?.root.children ?? []).filter((o) => /^lookdev-(trial|stretch)/.test(o.name));
    if (roots.length) this.dressing = new SceneFloor(this.ctx.cityRoot, roots);
    for (const a of F.kit ?? []) {
      if (!a || a.kind !== 'stand' || !Array.isArray(a.rows)) continue;
      const l: { x: number; y: number; z: number; yaw: number; seat: number }[] = [];
      for (const r of a.rows) {
        const p = r?.points?.[0], q = r?.points?.[r.points.length - 1];
        if (!p || !q || r.pose !== 'sit') continue;
        for (let i = 0; i < r.count; i++) { const t = (i + 0.5) / r.count; l.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, yaw: r.heading || 0, seat: r.seatHeight ?? 0.42 }); }
      }
      this.seats.set(`tracks:${a.id}`, l);
    }
  }

  private plan(c: Block): Extra[] {
    const F = this.sim.fans, S = c.set, cor = this.sim.corridor;
    const spot = (G: Group, i: number): Lead => ({ i, id: G.uid[i]!, x: G.x[i]!, y: G.y[i]!, z: G.z[i]!, yaw: G.h[i]! });
    const taken = new Grid<Lead>();
    for (const G of F.sets.values()) for (const o of G.chunks) if (Math.abs(o.x - c.x) < 32 && Math.abs(o.z - c.z) < 32) for (let i = o.a; i < o.b; i++) taken.add(spot(G, i));
    const leads: Lead[] = [];
    let seated = 0;
    for (let i = c.a; i < c.b; i++) {
      const k = S.kind[i]!;
      if (k & ODD) continue;
      if (k & SEATED) seated++; else if (S.mood[i] !== CHAT && !this.seats!.has(S.id)) leads.push(spot(S, i));
    }
    const out: Extra[] = [];
    if (seated && this.sit) {
      const own = new Grid<Lead>();
      for (let i = c.a; i < c.b; i++) if (S.kind[i]! & SEATED) own.add(spot(S, i));
      const free: Extra[] = [];
      for (const s of this.seats!.get(S.id) ?? []) {
        if (Math.abs(s.x - c.x) > 16 || Math.abs(s.z - c.z) > 16 || taken.near(s.x, s.y, s.z, 0.3, 0.3) || this.placed.near(s.x, s.y, s.z, 0.3, 0.3)) continue;
        const a = own.near(s.x, s.y, s.z, 2, 1);
        if (a) free.push({ ...s, id: (hash(Math.round(s.x * 8) * 7919 + Math.round(s.z * 8)) | 0x80000000) >>> 0, lead: a.i, sit: true });
      }
      free.sort((a, b) => a.id - b.id);
      for (const e of free.slice(0, Math.round(seated * this.share))) { this.placed.add(e); out.push(e); }
    }
    const foot = F.footing;
    if (leads.length && this.stand && foot) {
      let D: ReturnType<NonNullable<Fans['fit']>> = null, E: ReturnType<SceneFloor['measure']> | null = null;
      try { D = F.fit?.(leads) ?? null; E = this.dressing?.measure(leads, 3) ?? null; } catch (e) { console.warn('[characters-tracknight] ground unmeasured:', e); }
      const walled = (x: number, z: number) => !!(D?.blocked(x, z) || E?.blocked(x, z));
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const p of leads) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const weed = F.plants ? plantedIn(F.plants, x0 - 4, z0 - 4, x1 + 4, z1 + 4) : null;
      const edge = this.ctx.services.get<{ occupies?(x: number, y: number, z: number): boolean }>('edgeView');
      const made = this.ctx.services.get<{ madeGround?(x: number, z: number): number }>('trackside')?.madeGround;
      const list = fillAround(leads, taken, this.share, (x, y, z, a) => {
        if (this.placed.near(x, y, z, GAP) || walled(x, z) || E?.blocked((x + a.x) / 2, (z + a.z) / 2)) return NaN;
        // A deck or step built for this crowd carries its neighbours too.
        const deck = E && Math.abs(E.floor(a.x, y, a.z) - y) < 0.15 && E.floor(a.x, y - 0.5, a.z) !== y - 0.5 ? E.floor(x, y - 0.5, z) : y - 0.5;
        let g = deck !== y - 0.5 ? deck : foot(x, y, z);
        if (g !== g) return NaN;
        if (g !== deck) { if (D) g = D.floor(x, g, z); const m = made?.(x, z) ?? -Infinity; if (m > g) g = m; }
        if (F.blocked?.(x, g, z) || cor?.nearDrive(x, g, z, 1) || weed?.(x, g, z) || (edge?.occupies?.(x, g, z) && !edge.occupies(a.x, a.y, a.z)) || F.signs?.hides(x, g, z, Math.sin(a.yaw), Math.cos(a.yaw))) return NaN;
        return this.sim.masks.some((k) => inMask(k, x, z, g) && !inMask(k, a.x, a.z, a.y)) ? NaN : g;
      });
      for (const e of list) { this.placed.add(e); out.push(e); }
    }
    return out;
  }

  /** Fills `buf` with the extra people around the camera, at most `most` of them. */
  update(share: number, x: number, z: number, most: number, now = false, dt = 1 / 60) {
    const B = this.buf, F = this.sim.fans;
    if (share !== this.share) { this.share = share; this.plans = new WeakMap(); this.placed = new Grid(); this.at.x = 1e9; this.listed = -1e9; }
    if (share <= 0 || F.rain > 0.15) { B.count = 0; this.listed = -1e9; return B; }
    if (!this.seats) this.index();
    // After a jump everything nearby is planned at once; while driving, a little each call.
    if ((x - this.at.x) ** 2 + (z - this.at.z) ** 2 > 80 * 80) this.rush = 1.5;
    const jump = this.rush > 0;
    this.rush -= dt;
    this.at.x = x; this.at.z = z;
    const t0 = performance.now();
    if (!now && !jump && t0 - this.listed < 200 && (x - this.lx) ** 2 + (z - this.lz) ** 2 < 100) return B;
    this.listed = t0; this.lx = x; this.lz = z;
    B.count = 0;
    const todo: [number, Block][] = [], on: [number, Block][] = [];
    for (const S of F.sets.values()) {
      if (!S.visible) continue;
      for (const c of S.chunks) {
        const d = (c.x - x) ** 2 + (c.z - z) ** 2;
        if (d > REACH * REACH) continue;
        if (!this.plans.has(c)) todo.push([d, c]);
        if (c.on && !c.leaving) on.push([d, c]);
      }
    }
    todo.sort((a, b) => a[0] - b[0]);
    for (const [, c] of todo) {
      if (!jump && performance.now() - t0 > 1.5) break;
      this.plans.set(c, this.plan(c));
    }
    on.sort((a, b) => a[0] - b[0]);
    for (const [, c] of on) { const list = this.plans.get(c); if (list) this.list(c, list, most); }
    this.ms += performance.now() - t0;
    return B;
  }
  private listed = -1e9;
  private lx = 0;
  private lz = 0;

  private probe = new CrowdBuffer(1);
  private list(c: Block, list: Extra[], most: number) {
    const B = this.buf, S = c.set;
    for (const e of list) {
      if (B.count >= most) return;
      if (S.live[e.lead] !== 1 || S.fade[e.lead]! < 0.5) continue;
      if (B.count >= B.capacity) return;
      const i = B.count++;
      B.uid[i] = B.seed[i] = e.id; B.fade[i] = B.blend[i] = 1;
      this.probe.clip[0] = S.clip[e.lead]!;
      // Most follow their neighbour's mood; some keep their own.
      const own = (e.own ??= rnd(e.id, 50)), hot = own < 0.15 || (own > 0.3 && want(this.probe, 0) === WANT.hot);
      B.x[i] = e.x; B.y[i] = e.y; B.z[i] = e.z; B.heading[i] = e.yaw; B.seat[i] = e.seat; B.body[i] = BODY.adult;
      B.clip[i] = e.sit ? (hot ? CLIP.sitCheer : CLIP.sit) : hot ? CLIP.cheer : CLIP.watch;
      B.zone[i] = this.sim.fans.zone;
    }
  }
}
