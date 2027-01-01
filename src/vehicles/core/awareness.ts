/**
 * What each driver pays attention to: a glance at a rival alongside or closing in, and a check
 * over the shoulder followed by a brace before an incoming item. Reads the simulation only.
 * `rig/awarePose.ts` turns the result into body motion. `?aware=0` turns it off.
 */
import { clamp, damp } from '../../core/math';
import type { RaceSession, WorldContext } from '../../core/world-types';
import type { ItemEntity, ItemSystem, RacerItems, Threat } from '../../sim/items/types';
import { tuning } from '../../sim/kart/tuning';
import type { KartState } from '../../sim/types';
import { HIT_KINDS, type Drive } from './drive';
import type { DriveState } from './types';

/** Smoothed intent handed to the animator. Angles in radians. */
export interface AwareState {
  /** Head yaw relative to the kart, + left, in the sense of `DriveInput.look`. */
  look: number;
  /** Full yaw of the current look, before `focus` scales it. */
  aim: number;
  /** 0..1 share of the head's direction this intent owns. */
  focus: number;
  /** Shoulder yaw that follows the head, + left. */
  twist: number;
  /** Head pitch, + down. */
  pitch: number;
  /** 0..1 bracing for a hit. */
  brace: number;
  /** 0..1 sharp flinch in the last moments before impact. */
  flinch: number;
  /** -1..1 side the hit comes from, + left. */
  from: number;
  /** Overall amplitude: the URL scale and comfort settings. */
  gain: number;
  /** True while a gesture or hit owns the body. Written by the animator. */
  busy: boolean;
  /** Counters for tools and tests. */
  glances: number;
  checks: number;
}

declare module './types' {
  interface DriveState {
    /** Rival and threat awareness while driven by a race. */
    aware?: AwareState;
  }
}

export const newAwareState = (): AwareState => ({ look: 0, aim: 0, focus: 0, twist: 0, pitch: 0, brace: 0, flinch: 0, from: 0, gain: 1, busy: false, glances: 0, checks: 0 });

export const AWARE = {
  /** Rivals farther than this from the camera stay still. */
  range: 45,
  minSpeed: 6,
  /** Seconds after the start before the first glance. */
  opening: 2.5,
  // Zone in which a rival draws a glance, metres in the driver's frame.
  near: 1.2, wide: 6.5, ahead: 3.2, behind: 1.0, height: 2.5,
  /** Closing rivals are noticed this far off when they will draw level within `lead` seconds. */
  reach: 8, closing: 1.5, lead: 0.4,
  /** Wider zone a noticed rival must leave, for `forget` seconds, before it counts as new. */
  keepWide: 9, keepLong: 13, forget: 1.5,
  /** Seconds a rival must stay in the zone, and the fastest pass worth a look. */
  notice: 0.1, maxPass: 14,
  turnIn: 0.26, hold: 0.6, holdVary: 0.2, turnOut: 0.4,
  /** A glance ends once a passing rival is this far ahead, after at least `minHold` seconds. */
  passed: 1.6, minHold: 0.3,
  cooldown: 3.5, cooldownVary: 3, again: 10,
  minYaw: 0.5, maxYaw: 1.4,
  // Threats, in seconds to impact.
  watch: 1.65, braceFrom: 1.1, braceFull: 0.2, flinchFrom: 0.55,
  /** Share of the brace taken up as the look back ends, so one flows into the other. */
  carry: 0.6,
  checkHold: 0.36, checkYaw: 2.0, checkMin: 0.45, checkChin: -0.1,
  /** Seconds a new threat is watched before reacting, while its estimate settles. */
  react: 0.2,
  /** Seconds a vanished threat is still believed, to ride over flicker. */
  grace: 0.15,
  rise: 7, fall: 3.2,
};

const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const ramp = (x: number, a: number, b: number) => smooth((x - a) / (b - a));
/** Eased start and stop. */
const ease = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/** Amplitude from the `aware` URL flag: 0 is off, a number scales it. */
export function awareScale(flag: string | null | undefined): number {
  if (flag === null || flag === undefined) return 1;
  if (/^(off|false|no)$/i.test(flag)) return 0;
  const n = Number(flag);
  return flag !== '' && Number.isFinite(n) ? clamp(n, 0, 2) : 1;
}

interface Seen { dwell: number; away: number; known: boolean; until: number }

type LookKind = 'none' | 'rival' | 'threat';

const present = (k: KartState) => k.mode !== 'respawn' && k.kind !== 'ghost' && !k.ext.race?.out;
function struck(k: KartState) {
  if (k.ext.handling?.mode === 'knocked') return true;
  for (let i = 0; i < k.effects.length; i++) if (HIT_KINDS.has(k.effects[i].kind)) return true;
  return false;
}

/** How believable a threat is and how hard to brace for it, 0..1. */
export function threatWeight(t: Threat, k: KartState, e: ItemEntity | undefined, other: KartState | undefined): number {
  switch (t.kind) {
    case 'seeker': return 1;
    case 'hunter': return 1;
    case 'tether': return 0.45;
    case 'burst': return 0;
    case 'kart': {
      if (!other) return 0.5;
      const miss = missBy(k, other.pos.x, other.pos.z, other.vel.x, other.vel.z, 3);
      return 0.6 * (1 - ramp(miss, 1.8, 3.5));
    }
    case 'shot': case 'trap': case 'blast': {
      if (!e) return 0.6;
      const lob = e.phase === 'lob' && e.landing;
      const p = lob ? e.landing! : e.pos;
      const miss = missBy(k, p.x, p.z, lob ? 0 : e.vel.x, lob ? 0 : e.vel.z, t.kind === 'blast' ? Math.max(0.1, t.eta) : 3);
      // Warnings allow a wide margin; a driver only braces for what is really coming at them.
      if (t.kind === 'blast') return 0.75 * (1 - ramp(miss, 3.5, 6.5));
      return (t.kind === 'shot' ? 0.9 : 0.65) * (1 - ramp(miss, e.radius + 0.8, e.radius + 1.8));
    }
    default: { const never: never = t.kind; void never; return 0; }
  }
}

/** Closest approach in metres over the next `horizon` seconds. */
function missBy(k: KartState, x: number, z: number, vx: number, vz: number, horizon: number) {
  const dx = x - k.pos.x, dz = z - k.pos.z, rx = vx - k.vel.x, rz = vz - k.vel.z, r2 = rx * rx + rz * rz;
  const t = r2 > 1 ? clamp(-(dx * rx + dz * rz) / r2, 0, horizon) : 0;
  return Math.hypot(dx + rx * t, dz + rz * t);
}

/**
 * Seconds to impact. A kite slows once it closes in, so its estimate runs short while it still
 * follows the road; once chasing it lands a little before the centres would meet.
 */
export function threatEta(t: Threat, e: ItemEntity | undefined, top = 28): number {
  // Karts touch about two metres apart.
  if (t.kind === 'kart') return t.eta * Math.max(0, 1 - 2 / Math.max(2, t.distance));
  if (t.kind !== 'seeker' || !e) return t.eta;
  if (e.phase === 'track') return Math.max(t.eta, t.distance / (0.57 * top));
  return Math.max(0, t.eta - 0.2);
}

const threatKey = (t: Threat) => (t.kind === 'kart' ? -1 - t.from : t.entity);

/** One driver's attention. */
export class Attention {
  readonly out = newAwareState();
  private seen: Seen[] = [];
  private rng: number;
  private time = 0;
  private cool = 0;
  calm = false;
  /** Nominal top speed of this kart. */
  top = 28;

  // The look in progress.
  private kind: LookKind = 'none';
  private target = -1;
  private side = 1;
  private t = 0;
  private hold = 0;
  private leaving = -1;
  private level = 0;
  private leftAt = 0;
  private aim = 0;
  private aimPitch = 0;
  private yaw = 0;

  // The threat being watched.
  private threat = NaN;
  private checked = NaN;
  private threatSide = 1;
  private lost = 0;
  private want = 0;
  private wantFrom = 0;
  private lean = 0;
  private age = 0;
  private wantFlinch = 0;
  /** Threat whose check has ended and handed over to the brace. */
  private handed = NaN;
  private trail = 0;

  constructor(readonly id: number) {
    this.rng = 1 + ((id * 7919 + 15485863) % 2147483000);
    this.cool = this.rand() * 1.5;
  }

  private rand() { this.rng = (this.rng * 16807) % 2147483647; return this.rng / 2147483647; }
  private memory(j: number) { return (this.seen[j] ??= { dwell: 0, away: 0, known: false, until: 0 }); }

  get looking(): LookKind { return this.kind; }

  /** Drop everything at once, for drivers out of range. */
  reset() {
    const o = this.out;
    this.kind = 'none'; this.level = 0; this.yaw = 0; this.want = 0; this.wantFrom = 0; this.threat = NaN; this.lost = 0; this.lean = this.trail = this.wantFlinch = 0; this.handed = NaN;
    o.busy = false;
    o.look = o.aim = o.focus = o.twist = o.pitch = o.brace = o.flinch = o.from = 0;
    for (const m of this.seen) if (m) { m.dwell = 0; m.known = false; }
  }

  update(dt: number, karts: readonly KartState[], s: DriveState, items: ItemSystem | undefined, live: boolean, clock: number, slip = 0) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const k = karts[this.id], o = this.out;
    const able = live && present(k) && !k.progress.finished && !s.waiting;
    const hit = able && (struck(k) || s.emote === 'hit');
    const busy = hit || o.busy || s.emote !== 'none';

    this.watchThreats(dt, k, karts, able && !hit ? items : undefined, hit, slip);
    if (this.cool > 0) this.cool -= dt;
    this.watchRivals(dt, k, karts, able && !busy && clock > AWARE.opening, slip);

    // Envelope of the look.
    const pace = this.calm ? 0.65 : 1;
    if (this.kind !== 'none') {
      this.t += dt;
      if (this.leaving < 0 && (this.t > AWARE.turnIn / pace + this.hold || !able || hit || (busy && this.kind === 'rival'))) this.leave();
      if (this.leaving < 0) this.level = ease((this.t * pace) / AWARE.turnIn);
      else {
        this.leaving += dt;
        this.level = this.leftAt * (1 - smooth((this.leaving * pace) / AWARE.turnOut));
        if (this.leaving * pace >= AWARE.turnOut) { this.kind = 'none'; this.level = 0; }
      }
      this.yaw = damp(this.yaw, this.aim * this.side, 10, dt);
    }
    o.look = this.yaw * this.level; o.aim = this.yaw * Math.max(1, this.level);
    o.focus = clamp(this.level, 0, 1);
    o.pitch = damp(o.pitch, this.kind === 'none' ? 0 : this.aimPitch * o.focus, 12, dt);
    // Shoulders trail the head and take a larger share of a look behind.
    const share = 0.3 + 0.08 * ramp(Math.abs(this.yaw), 1.3, 1.9);
    this.trail = damp(this.trail, o.look * share, 14 * pace, dt);
    this.lean = damp(this.lean, this.trail, 12 * pace, dt);
    if (this.kind === 'none' && Math.abs(this.lean) < 1e-3) this.lean = 0;
    o.twist = this.lean;

    const w = this.want;
    o.brace = w > o.brace ? Math.min(w, o.brace + AWARE.rise * dt * (0.35 + (w - o.brace))) : Math.max(w, o.brace - AWARE.fall * dt * (0.3 + (o.brace - w)));
    const f = this.wantFlinch;
    o.flinch = f > o.flinch ? Math.min(f, o.flinch + 8 * dt) : Math.max(f, o.flinch - 4 * dt);
    o.from = damp(o.from, this.wantFrom, 6, dt);
  }

  private begin(kind: LookKind, target: number, side: number, aim: number, pitch: number, hold: number) {
    this.kind = kind; this.target = target; this.side = side; this.aim = aim; this.aimPitch = pitch;
    this.yaw = aim * side; this.t = 0; this.hold = hold; this.leaving = -1; this.level = 0;
    if (kind === 'rival') this.out.glances++; else this.out.checks++;
  }

  private leave() {
    if (this.kind === 'none' || this.leaving >= 0) return;
    this.leaving = 0; this.leftAt = this.level;
    if (this.kind === 'threat') this.handed = this.target;
    this.cool = (AWARE.cooldown + this.rand() * AWARE.cooldownVary) * (this.calm ? 1.6 : 1);
  }

  private watchRivals(dt: number, k: KartState, karts: readonly KartState[], free: boolean, slip: number) {
    const A = AWARE, sn = Math.sin(k.heading), cs = Math.cos(k.heading);
    const settled = k.speed > A.minSpeed && !k.progress.wrongWay && k.mode !== 'wall' && k.mode !== 'glide' && !(k.airborne && k.airTime > 0.35) && !k.drift.active;
    const open = free && settled && this.kind === 'none' && this.cool <= 0 && Number.isNaN(this.threat);
    let best = -1, score = 0, bestSide = 1, bestAim = 0;
    for (let j = 0; j < karts.length; j++) {
      if (j === this.id) continue;
      const r = karts[j], dx = r.pos.x - k.pos.x, dz = r.pos.z - k.pos.z;
      const far = dx > 20 || dx < -20 || dz > 20 || dz < -20;
      let m = this.seen[j];
      if (far && !m) continue;
      m ??= this.memory(j);
      const fwd = -sn * dx - cs * dz, left = -cs * dx + sn * dz, lat = Math.abs(left);
      const here = !far && present(r) && Math.abs(r.pos.y - k.pos.y) < A.height;

      if (j === this.target && this.kind === 'rival') {
        if (!here || fwd < -7 || fwd > 14 || left * this.side < 0.3) this.leave();
        else if (this.leaving < 0) {
          const rv = -sn * (r.vel.x - k.vel.x) - cs * (r.vel.z - k.vel.z);
          // Lead a moving rival a little, and let one that has gone by go.
          this.aim = this.rivalAim(fwd + rv * 0.25, left, slip);
          if (fwd > A.passed && rv > 0.5 && this.t > A.turnIn + A.minHold) this.leave();
        }
      }
      if (!here || lat > A.keepWide || Math.abs(fwd) > A.keepLong) {
        m.dwell = 0;
        if (m.known && (m.away += dt) > A.forget) m.known = false;
        continue;
      }
      m.away = 0;
      const rv = -sn * (r.vel.x - k.vel.x) - cs * (r.vel.z - k.vel.z), pass = Math.abs(rv);
      const alongside = fwd > -A.behind && fwd < A.ahead;
      const level = pass > A.closing && fwd * rv < 0 ? -fwd / rv : Infinity;
      const closing = Math.abs(fwd) < A.reach && level < (fwd < 0 ? A.lead : A.lead * 1.6);
      if (lat < A.near || lat > A.wide || pass > A.maxPass || !(alongside || closing)) { m.dwell = Math.max(0, m.dwell - dt); continue; }
      m.dwell += dt;
      if (!open || m.known || this.time < m.until || m.dwell < A.notice) continue;
      // Prefer the nearest rival, and one coming past over one sitting still.
      const sc = 1 / (1 + lat * 0.3 + Math.abs(fwd) * 0.2) + Math.min(pass, 6) * 0.06 + (rv > 0 ? 0.15 : 0);
      if (sc > score) { score = sc; best = j; bestSide = left > 0 ? 1 : -1; bestAim = this.rivalAim(fwd, left, slip); }
    }
    if (best >= 0) {
      const m = this.seen[best];
      m.known = true; m.until = this.time + A.again;
      this.begin('rival', best, bestSide, bestAim, 0, A.hold + this.rand() * A.holdVary);
    }
  }

  private rivalAim(fwd: number, left: number, slip: number) {
    return clamp(Math.abs(Math.atan2(left, fwd + 0.3)) - slip * Math.sign(left), AWARE.minYaw, AWARE.maxYaw);
  }

  private watchThreats(dt: number, k: KartState, karts: readonly KartState[], items: ItemSystem | undefined, hit: boolean, slip: number) {
    const A = AWARE, mine: RacerItems | undefined = items?.racers?.[this.id];
    let pick: Threat | null = null, weight = 0, top = 0, left = 0;
    if (mine && mine.threats.length) {
      let cover = 1;
      for (let i = 0; i < mine.effects.length; i++) {
        const f = mine.effects[i];
        if (f.kind === 'guard') cover = Math.min(cover, 0.4);
        else if (f.kind === 'protected' && f.time > mine.threats[0].eta) cover = Math.min(cover, 0.3);
      }
      for (let i = 0; i < mine.threats.length; i++) {
        const t = mine.threats[i];
        const known = threatKey(t) === this.threat;
        if (t.eta > A.watch + (known ? 0.8 : 0.4)) continue;
        let e: ItemEntity | undefined;
        if (t.kind !== 'kart' && t.kind !== 'hunter' && t.kind !== 'tether') {
          const list = items!.entities;
          for (let n = 0; n < list.length; n++) if (list[n].id === t.entity) { e = list[n]; break; }
        }
        const eta = threatEta(t, e, this.top);
        if (eta > A.watch + (known ? 0.8 : 0.4)) continue;
        const w = threatWeight(t, k, e, t.kind === 'kart' ? karts[t.from] : undefined) * cover;
        if (w < (known ? 0.12 : 0.25)) continue;
        // Stay with the threat already watched unless another is clearly worse.
        const sc = w * (1.5 - Math.min(1.4, eta / 2)) + (known ? 0.3 : 0);
        if (sc > top) { top = sc; pick = t; weight = w; left = eta; }
      }
    }

    if (!pick) {
      this.lost += dt;
      if (hit) { this.handed = NaN; this.want = this.wantFlinch = 0; this.threat = NaN; this.checked = NaN; }
      else if (this.lost > A.grace) {
        this.want = this.wantFlinch = 0; this.threat = this.handed = NaN;
        if (this.kind === 'threat') this.leave();
        if (this.out.brace < 0.02) this.wantFrom = 0;
      }
      return;
    }
    this.lost = 0;
    const key = threatKey(pick), b = pick.bearing, mag = Math.abs(b);
    this.age += dt;
    if (key !== this.threat) {
      this.threat = key; this.age = 0;
      // Dead astern the sign flickers, so choose a shoulder once.
      this.threatSide = mag > 2.95 ? (Math.abs(k.steer) > 0.2 ? Math.sign(k.steer) : this.rand() < 0.5 ? 1 : -1) : b >= 0 ? 1 : -1;
    } else if (mag < 2.4 && mag > 0.5) this.threatSide = b >= 0 ? 1 : -1;

    // Hazards lying ahead can still be steered around, so they tense the driver later.
    const from = pick.kind === 'trap' || pick.kind === 'blast' ? A.braceFrom * 0.65 : A.braceFrom;
    const u = clamp((from - left) / (from - A.braceFull), 0, 1);
    // A little tension as soon as it is noticed, then the full brace.
    const homing = pick.kind === 'seeker' || pick.kind === 'hunter';
    // Sudden threats get a quicker reaction.
    const settled = this.age >= Math.min(A.react, 0.05 + left * 0.25);
    // Tension gathers slowly at first and tightens sharply near impact.
    const build = 0.55 * u + 0.45 * u * u;
    this.want = !settled ? 0 : weight * (key === this.handed ? A.carry + (1 - A.carry) * build : Math.max(homing ? 0.12 : 0, build));
    this.wantFlinch = settled ? weight * ramp(A.flinchFrom - left, 0, A.flinchFrom - 0.1) : 0;
    this.wantFrom = this.threatSide * (pick.kind === 'hunter' ? 0.3 : (0.65 + 0.35 * Math.abs(Math.sin(b))) * (0.6 + 0.4 * ramp(mag, 0, 0.6)));

    const overhead = pick.kind === 'hunter' && pick.distance < 8;
    const aim = overhead ? 0.35 : clamp(mag - slip * this.threatSide, 0, A.checkYaw);
    const pitch = pick.kind === 'hunter' ? -0.4 : pick.kind === 'trap' || pick.kind === 'blast' ? 0.08 : A.checkChin * ramp(mag, 1, 2);
    if (key !== this.checked && settled && left < A.watch && weight > 0.3 && (pick.kind === 'hunter' || mag > 0.5)) {
      this.checked = key;
      if (left > A.checkMin) {
        if (this.kind !== 'none' && this.side === this.threatSide && this.level > 0.15) {
          // Already looking that way: carry on toward the threat.
          this.kind = 'threat'; this.target = key; this.aim = aim; this.aimPitch = pitch;
          this.t = this.leaving < 0 ? Math.min(this.t, A.turnIn) : A.turnIn * 0.4 * this.level;
          this.hold = A.checkHold; this.leaving = -1; this.out.checks++;
        } else if (this.kind === 'none' || this.level <= 0.15) this.begin('threat', key, this.threatSide, aim, pitch, A.checkHold);
        else { this.checked = NaN; this.leave(); }
      }
    }
    if (this.kind === 'rival' && this.want > 0.2) this.leave();
    if (this.kind === 'threat' && this.target === key && this.leaving < 0) {
      // Keep reaching a little further round while checking behind.
      this.aim = aim + 0.1 * ramp(mag, 1.8, 2.6) * ramp(this.t, 0.2, 0.6); this.aimPitch = pitch;
      // Turn back in time to be braced when it lands.
      if (left < 0.5 && this.t > 0.4) this.leave();
    }
  }
}

/** The parts of a vehicle this needs. */
export interface AwareView { drive: Drive; racer: unknown; carry?: { active: boolean } }

/** Attention for every driver in one race. */
export class Awareness {
  readonly drivers: Attention[] = [];
  constructor(readonly views: readonly AwareView[], readonly scale = 1) {
    views.forEach((v, i) => {
      const a = new Attention(i);
      a.out.gain = scale;
      this.drivers.push(a);
      if (v.racer) v.drive.s.aware = a.out;
    });
  }

  update(dt: number, sim: { karts: readonly KartState[]; status: { phase: string; clock: number }; services: Record<string, any> }, focus: number, cam: { x: number; y: number; z: number }, calm = false) {
    const live = sim.status.phase === 'racing', items = sim.services.items as ItemSystem | undefined, R2 = AWARE.range * AWARE.range;
    for (let i = 0; i < this.drivers.length; i++) {
      const v = this.views[i], a = this.drivers[i], k = sim.karts[i];
      if (!k || !v.racer) continue;
      const dx = k.pos.x - cam.x, dy = k.pos.y - cam.y, dz = k.pos.z - cam.z;
      if (i !== focus && dx * dx + dy * dy + dz * dz > R2) { if (a.out.focus || a.out.brace || a.out.twist || a.looking !== 'none') a.reset(); continue; }
      a.calm = calm; a.top = v.drive.input.topSpeed || 28;
      a.out.gain = this.scale * (calm ? 0.6 : 1);
      a.update(dt, sim.karts, v.drive.s, items, live && !v.carry?.active, sim.status.clock, v.drive.yaw);
    }
  }
}

const races = new WeakMap<readonly AwareView[], Awareness | null>();

/** Per-frame entry from the vehicle system. */
export function updateAwareness(r: RaceSession, ctx: WorldContext, views: readonly AwareView[], dt: number) {
  let a = races.get(views);
  if (a === undefined) {
    const scale = awareScale(ctx.params?.raw?.get('aware'));
    races.set(views, (a = scale > 0 ? new Awareness(views, scale) : null));
  }
  if (!a) return;
  const calm = !!tuning.camera?.reducedMotion || !!ctx.services.get<{ reducedMotion?: boolean }>('uiSettings')?.reducedMotion;
  a.update(dt, r.sim, r.focus, ctx.camera.position, calm);
}
