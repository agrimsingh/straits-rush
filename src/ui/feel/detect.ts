/**
 * Read-only observers that turn sim state and events into HUD moments.
 * Nothing here writes to the simulation.
 */
import type { KartState, SimEntity } from '../../sim/types';
import type { Tuning } from '../../sim/kart/tuning';

export type FeelTuning = Tuning['feelHud'];

export type MomentKind = 'overtake' | 'passed' | 'near' | 'drift' | 'air' | 'hit' | 'struck' | 'crash' | 'block' | 'draft' | 'trick' | 'start' | 'cut';
export interface Moment {
  kind: MomentKind;
  /** Drift tier, places gained, air seconds, or impact strength. */
  value: number;
  /** Other kart involved, or -1. */
  other: number;
  /** Source detail, e.g. 'hazard' or a hit tier. */
  tag?: string;
}

export interface Observe {
  karts: readonly KartState[];
  entities: readonly SimEntity[];
  me: number;
  place: number;
  /** Kart index at a 1-based place, or -1. */
  at(place: number): number;
  clock: number;
  topSpeed: number;
  live: boolean;
  ranked: boolean;
  /** Close to the line: show place changes at once. */
  closing?: boolean;
}

const HAZARDS = new Set(['shot', 'seeker', 'trap', 'blast']);
const STUNS = new Set(['spinout', 'tumble', 'squashed', 'stunned', 'noControl']);

export const stunned = (k: KartState): boolean => {
  if (k.ext?.handling?.mode === 'knocked') return true;
  for (const e of k.effects) if (STUNS.has(e.kind)) return true;
  const fx = k.ext?.gpItems?.effects;
  if (fx) for (const e of fx) if (e.kind === 'stunned') return true;
  return false;
};

/** Drift charge as 0..3, one unit per tier. */
export function chargeOf(k: KartState, thresholds: readonly number[]): number {
  const d = k.drift;
  if (d.level >= 3) return 3;
  const f = k.ext?.handling?.chargeFrac;
  if (typeof f === 'number') return d.level + Math.max(0, Math.min(1, f));
  const lo = d.level ? thresholds[d.level - 1] : 0, hi = thresholds[d.level] ?? lo + 1;
  return d.level + Math.max(0, Math.min(1, (d.charge - lo) / Math.max(1e-3, hi - lo)));
}

interface Pass { along: number; gap: number; touched: boolean; seen: number; pending: number; rel: number; hazard: boolean; other: number }

export class Detector {
  /** Place currently shown, after debouncing. */
  place = 0;
  /** Seconds of clean flight so far. */
  air = 0;
  private pend = 0;
  private pendT = 0;
  private now = 0;
  private me = -1;
  private dirty = false;
  private tricked = false;
  private lastHit = -9;
  private lastStruck = -9;
  private lastCrash = -9;
  private lastNear = -9;
  private contact = -9;
  private passes = new Map<number, Pass>();
  private recent = new Map<number, number>();
  private beaten = new Map<number, number>();
  private out: Moment[] = [];
  private items: boolean;
  /** Engine hits held for a step so the richer item event for the same hit wins. */
  private held: { victim: number; by: number; kind: string }[] = [];

  constructor(private t: FeelTuning, hasItems = true) { this.items = hasItems; }

  reset() {
    this.place = this.pend = this.pendT = this.air = 0;
    this.dirty = this.tricked = false;
    this.lastHit = this.lastStruck = this.lastCrash = this.lastNear = this.contact = -9;
    this.passes.clear(); this.recent.clear(); this.beaten.clear(); this.out.length = 0; this.held.length = 0;
  }

  private push(kind: MomentKind, value = 0, other = -1, tag?: string) { this.out.push({ kind, value, other, tag }); }

  private gotHit(other: number, tag: string) {
    this.dirty = true; this.contact = this.now;
    if (this.now - this.lastHit < 0.8) return;
    this.lastHit = this.now; this.push('hit', 1, other, tag);
  }
  private struck(other: number, tag: string) {
    if (other < 0 || other === this.me || this.now - this.lastStruck < 0.6) return;
    this.lastStruck = this.now; this.push('struck', 1, other, tag);
  }

  event(e: any, me: number) {
    if (me !== this.me) { this.reset(); this.me = me; }
    if (e.type === 'item:event') {
      if (e.kind === 'hit') {
        if (this.held.length) this.held = this.held.filter((x) => x.victim !== e.racer);
        if (e.racer === me) { if (e.tier === 'nudge') { this.contact = this.now; this.dirty = true; } else this.gotHit(e.target ?? -1, e.tier ?? 'spin'); }
        else if (e.target === me && e.tier !== 'nudge') this.struck(e.racer, e.tier ?? 'spin');
      } else if (e.kind === 'blocked' && e.racer === me) {
        this.contact = this.now;
        if (e.by !== 'protected' && e.by !== 'showtime') this.push('block', 0, e.target ?? -1, e.by);
      }
      return;
    }
    if (e.type === 'hit') {
      if (e.kart === me && (e.blocked || e.kind === 'bump')) { this.contact = this.now; if (e.blocked && !this.items) this.push('block', 0, e.by ?? -1); }
      else if (!e.blocked && e.kind !== 'bump' && (e.kart === me || e.by === me)) {
        if (e.kart === me) { this.dirty = true; this.contact = this.now; }
        this.held.push({ victim: e.kart, by: e.by ?? -1, kind: e.kind });
      }
      return;
    }
    if (e.kart !== me) { if (e.type === 'bump' && e.other === me) this.touch(e.kart); return; }
    switch (e.type) {
      case 'driftLevel': if (e.level > 0) this.push('drift', e.level); break;
      case 'bump': this.touch(e.other); break;
      case 'wallHit':
        this.contact = this.now;
        if (e.impact >= this.t.wallHitSpeed && this.now - this.lastCrash > 1.5) { this.lastCrash = this.now; this.push('crash', e.impact); }
        break;
      case 'trick': this.tricked = true; break;
      case 'boost': if (e.source === 'slipstream') this.push('draft'); break;
      case 'rocketStart': if (e.quality === 'perfect' || e.quality === 'good') this.push('start', e.quality === 'perfect' ? 2 : 1); break;
      case 'fall': case 'stuck': case 'respawn': this.dirty = true; this.air = 0; this.passes.clear(); this.contact = this.now; break;
    }
  }

  private touch(other: number) {
    const p = this.passes.get(other);
    if (p) p.touched = true;
    this.recent.set(other, this.now);
  }

  /** Advance by `dt` seconds and return the moments since the last call. */
  step(dt: number, o: Observe): Moment[] {
    if (o.me !== this.me) { this.reset(); this.me = o.me; }
    this.now += dt;
    const k = o.karts[o.me];
    for (const x of this.held) { if (x.victim === o.me) this.gotHit(x.by, x.kind); else this.struck(x.victim, x.kind); }
    this.held.length = 0;
    if (o.ranked) this.trackPlace(dt, o);
    if (o.live && k) {
      this.trackAir(dt, k);
      this.trackPasses(o, k);
    } else { this.air = 0; this.passes.clear(); }
    const out = this.out;
    if (out.length) this.out = [];
    return out;
  }

  private trackPlace(dt: number, o: Observe) {
    if (!this.place) { this.place = this.pend = o.place; return; }
    if (o.place === this.place) { this.pendT = 0; return; }
    if (o.place !== this.pend) {
      // Keep counting while the change keeps the same direction, so a run of passes isn't held back.
      if ((o.place < this.place) !== (this.pend < this.place) || this.pend === this.place) this.pendT = 0;
      this.pend = o.place;
    }
    this.pendT += dt;
    if (this.pendT < this.t.placeHoldTime && !o.closing) return;
    const prev = this.place;
    this.place = o.place; this.pendT = 0;
    if (o.clock < this.t.overtakeGraceTime) {
      const up = o.place < prev;
      this.push(up ? 'overtake' : 'passed', Math.abs(prev - o.place), o.at(up ? o.place + 1 : o.place - 1), 'quiet');
      return;
    }
    if (o.place < prev) {
      const other = o.at(o.place + 1), last = this.beaten.get(other);
      this.beaten.set(other, this.now);
      // Trading places with the same rival only moves the counter.
      if (last !== undefined && this.now - last < this.t.overtakeRepeatTime && o.place !== 1) { this.push('overtake', prev - o.place, other, 'quiet'); return; }
      this.push('overtake', prev - o.place, other, o.place === 1 ? 'lead' : undefined);
    }
    else this.push('passed', o.place - prev, o.at(o.place - 1));
  }

  private trackAir(dt: number, k: KartState) {
    const bad = stunned(k) || k.mode === 'respawn';
    if (k.mode === 'air') {
      if (bad) this.dirty = true;
      if (k.trick) this.tricked = true;
      this.air = this.dirty ? 0 : Math.max(this.air + dt, k.airTime);
      return;
    }
    if (k.mode === 'ground' || k.mode === 'water') {
      if (!bad && !this.dirty) {
        if (this.air >= this.t.airMinTime) this.push('air', this.air, -1, this.tricked ? 'trick' : undefined);
        else if (this.tricked) this.push('trick', this.air);
      }
    } else if (this.tricked && k.mode !== 'respawn') this.push('trick');
    this.air = 0; this.dirty = bad; this.tricked = false;
  }

  private trackPasses(o: Observe, k: KartState) {
    const t = this.t;
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    const fast = k.speed >= o.topSpeed * t.nearMinSpeedFrac && o.clock > t.overtakeGraceTime && (k.mode === 'ground' || k.mode === 'water') && !stunned(k);
    if (!fast) { this.passes.clear(); return; }
    for (const r of o.karts) {
      if (r.id === k.id || r.kind === 'ghost' || r.mode === 'respawn' || r.ext?.race?.out) continue;
      this.pass(r.id, r.id, false, r.pos, r.vel, r.radius, k, fx, fz, t.nearGap);
    }
    for (const e of o.entities) {
      if (!e.alive || !e.active || e.owner === k.id || !HAZARDS.has(e.data?.kind) || e.data.phase === 'fade') continue;
      this.pass(1000 + e.id, e.owner, true, e.pos, e.vel, e.radius, k, fx, fz, t.nearHazardGap);
    }
    for (const [id, p] of this.passes) {
      if (p.pending > 0 && this.now >= p.pending) {
        p.pending = 0;
        if (!p.touched && this.now - this.contact > 1 && this.now - this.lastNear >= t.nearCooldownTime) {
          this.lastNear = this.now; this.recent.set(id, this.now);
          this.push('near', Math.max(0, p.gap), p.other, p.hazard ? 'hazard' : 'rival');
        }
      }
      if (this.now - p.seen > 0.5) this.passes.delete(id);
    }
  }

  private pass(id: number, other: number, hazard: boolean, pos: KartState['pos'], vel: KartState['vel'], radius: number, k: KartState, fx: number, fz: number, limit: number) {
    const dx = pos.x - k.pos.x, dz = pos.z - k.pos.z;
    if (dx > 14 || dx < -14 || dz > 14 || dz < -14 || Math.abs(pos.y - k.pos.y) > 2) return;
    const along = dx * fx + dz * fz;
    const dist = Math.hypot(dx, dz), gap = dist - radius - k.radius;
    let p = this.passes.get(id);
    if (!p) {
      const last = this.recent.get(id);
      p = { along, gap: Infinity, touched: last !== undefined && this.now - last < this.t.nearRepeatTime, seen: this.now, pending: 0, rel: 0, hazard, other };
      this.passes.set(id, p);
      return;
    }
    p.seen = this.now;
    if (gap < p.gap) p.gap = gap;
    if (gap < 0.02) p.touched = true;
    // Rivals count when we go by them; projectiles count in either direction.
    const crossed = (p.along > 0 && along <= 0) || (hazard && p.along < 0 && along >= 0);
    if (crossed && !p.touched) {
      const rel = Math.hypot(vel.x - k.vel.x, vel.z - k.vel.z);
      const side = Math.abs(dx * fz - dz * fx) - radius - k.radius;
      if (rel >= this.t.nearRelSpeed && side <= limit) { p.rel = rel; p.gap = Math.min(p.gap, side); p.pending = this.now + 0.2; }
    }
    p.along = along;
  }
}
