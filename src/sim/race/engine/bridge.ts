// Mirrors engine karts into gameplay's KartState view and forwards mutations to the controller.
import type { KartController, SimApi } from '../../sim';
import type { TimedSimEvent } from '../../events';
import type { BoostSource as ESrc, InputFrame, KartState as EK } from '../../types';
import {
  SIM_DT, bindKart, clamp, createKart, emit, makeWallHits, type BoostSource, type DriftLevel, type KartBackend, type KartEventType,
  type KartInput, type KartSession, type KartState, type KnockOptions, type Pose,
} from '../kart';
import { nativeOf, type Handling, type NativeHandling } from './profile';
import { fromPose, toSurface } from './track';

const SRC_OUT: Partial<Record<BoostSource, ESrc>> = { drift: 'drift', pad: 'pad', item: 'item', launch: 'start', trick: 'trick', draft: 'slipstream', coin: 'coins' };
const SRC_IN: Record<ESrc, BoostSource> = { drift: 'drift', pad: 'pad', item: 'item', start: 'launch', trick: 'trick', slipstream: 'draft', coins: 'coin', other: 'glide' };
const SIMPLE: Partial<Record<string, KartEventType>> = { hop: 'hop', driftStart: 'driftStart', boostEnd: 'boostEnd', trick: 'trick', takeoff: 'takeoff', driftEnd: 'driftEnd', glideStart: 'glideStart', glideEnd: 'glideEnd', railStart: 'railStart', railEnd: 'railEnd', wallRideStart: 'wallRideStart', wallRideEnd: 'wallRideEnd', surfaceChange: 'surface', driftLevel: 'chargeLevel' };

export function readInput(f: Readonly<InputFrame>, o: KartInput): KartInput {
  o.throttle = f.throttle; o.brake = f.brake; o.steer = f.steer; o.pitch = f.pitch ?? 0; o.drift = !!f.drift; o.useItem = !!f.item; o.recover = !!f.respawn; o.itemAim = f.itemAim ?? 0;
  return o;
}
export function writeInput(i: KartInput, f: InputFrame): void {
  f.throttle = i.throttle || 0; f.brake = i.brake || 0; f.steer = i.steer || 0; f.pitch = i.pitch || 0; f.drift = !!i.drift; f.item = !!i.useItem; f.respawn = !!i.recover; f.itemAim = i.itemAim ?? 0;
}

interface Mem { kx: number; kz: number; speed: number; coins: number; knock: number; invuln: number; wantRecover: boolean; wantTo?: Pose }

const HIDDEN: EK[] = [];

export class KartBridge implements KartBackend {
  readonly ctl: KartController;
  readonly svc: NativeHandling | undefined;
  /** True when the controller itself knocks rivals touching an invincible kart. */
  readonly contactsByController: boolean;
  private off?: () => void;
  readonly mem: Mem[] = [];
  countdown = 0;
  /** Applied through mods when the controller ignores classes. */
  classScale = 1;
  boostGain = 1;
  private wh = makeWallHits(4);
  constructor(readonly sim: SimApi, readonly s: KartSession, readonly h: Handling, public respawnFor: (id: number) => Pose | undefined) {
    this.ctl = sim.controller;
    this.svc = nativeOf(sim);
    // Items own contact hits so protection and shields apply. Hide invincibility from the contact resolver.
    const ctl = this.ctl as KartController & { gpWrapped?: (this: KartController, dt: number, sim: SimApi) => void };
    if (this.svc && ctl.postStepAll && !ctl.gpWrapped) {
      const resolve = (ctl.gpWrapped = ctl.postStepAll);
      ctl.postStepAll = (dt, sim2) => {
        const hidden = HIDDEN;
        hidden.length = 0;
        for (const e of sim2.karts) if (e.effects.length) for (const f of e.effects) if (f.kind === 'invincible') { f.kind = 'gpHidden'; hidden.push(e); }
        if (!hidden.length) return resolve.call(ctl, dt, sim2);
        try { resolve.call(ctl, dt, sim2); }
        finally { for (const e of hidden) for (const f of e.effects) if (f.kind === 'gpHidden') f.kind = 'invincible'; hidden.length = 0; }
      };
    }
    this.contactsByController = false;
    this.off = this.svc?.onEvent?.((e) => this.s.events.push(e));
  }
  dispose() { this.off?.(); }
  private nat(id: number): any { return this.svc?.state(id); }
  /** Consume a queued recovery request (native handling animates recovery only from input). */
  takeRecover(id: number): boolean { const m = this.mem[id], w = m.wantRecover; m.wantRecover = false; return w; }
  get t() { return this.s.t; }
  private body = (k: KartState) => this.sim.karts[k.id];

  add(e: EK, stats: KartState['stats']): KartState {
    const k = createKart(e.id, { ...e.pos, heading: e.heading }, { ...stats });
    this.s.karts[e.id] = k;
    this.mem[e.id] = { kx: 0, kz: 0, speed: 0, coins: 0, knock: 0, invuln: 0, wantRecover: false };
    bindKart(k, this);
    this.pull(k, 0);
    return k;
  }

  top(k: KartState): number {
    const e = this.body(k);
    if (!this.ctl.topSpeed) return this.t.speed.topSpeed * k.stats.topSpeed * k.speedScale * (1 + this.t.coins.speedPerCoin * k.coins);
    const m = e.mods.topSpeed;
    e.mods.topSpeed = this.classScale;
    const v = this.ctl.topSpeed(e, this.sim);
    e.mods.topSpeed = m;
    return v > 0 ? v : this.t.speed.topSpeed;
  }

  setSpeed(k: KartState, v: number) {
    const e = this.body(k);
    e.speed = v; e.vel.x = -Math.sin(e.heading) * v; e.vel.z = -Math.cos(e.heading) * v;
  }

  /** Flush only when the view was edited or the body visibly changed since the last pull. */
  sync(k: KartState) {
    const m = this.mem[k.id];
    if (k.speed !== m.speed || k.coins !== m.coins || k.invulnTime !== m.invuln || k.knock.x !== m.kx || k.knock.z !== m.kz || (!this.svc && (m.kx || m.kz))) return this.flush(k);
    const e = this.sim.karts[k.id];
    if (e.coins !== m.coins || e.speed !== m.speed || e.pos.x !== k.pos.x || e.pos.z !== k.pos.z || e.pos.y !== k.pos.y || e.heading !== k.heading || (e.effects.length && this.invulnOf(e) !== m.invuln) || (!e.effects.length && m.invuln > 0)) this.pull(k, 0);
  }

  private invulnOf(e: EK) {
    let v = 0;
    for (let i = 0; i < e.effects.length; i++) if (e.effects[i].kind === 'invincible') { v = this.svc ? e.effects[i].time : Math.max(v, e.effects[i].time); if (this.svc) break; }
    return v;
  }

  /** Forward direct writes made on the view. */
  flush(k: KartState) {
    const e = this.body(k), m = this.mem[k.id], n = this.nat(k.id);
    if (k.speed !== m.speed) this.setSpeed(k, k.speed);
    if (k.coins !== m.coins) this.sim.addCoins(e, k.coins - m.coins);
    const dx = k.knock.x - m.kx, dz = k.knock.z - m.kz;
    if (n) {
      if (dx || dz) { n.knock.x += dx; n.knock.z += dz; }
    } else if (Math.abs(k.knock.x) + Math.abs(k.knock.z) > 0.05) {
      const nx = e.pos.x + k.knock.x * SIM_DT, nz = e.pos.z + k.knock.z * SIM_DT;
      if (!this.s.world.walls(nx, e.pos.y, nz, 0.9, this.wh)) { e.pos.x = nx; e.pos.z = nz; }
      k.knock.x *= 0.95; k.knock.z *= 0.95;
    } else k.knock.x = k.knock.z = 0;
    if (k.invulnTime !== m.invuln) {
      const f = e.effects.find((q) => q.kind === 'invincible');
      if (k.invulnTime <= 0) e.effects = e.effects.filter((q) => q.kind !== 'invincible');
      else if (f) f.time = k.invulnTime;
      else e.effects.push({ kind: 'invincible', time: k.invulnTime, source: 'showtime' });
      if (n) n.invulnTime = Math.max(0, k.invulnTime);
    }
    this.pull(k, 0);
  }

  pull(k: KartState, dt: number) {
    const e = this.body(k), m = this.mem[k.id], t = this.t;
    k.tick = this.sim.tick;
    k.pos.x = e.pos.x; k.pos.y = e.pos.y; k.pos.z = e.pos.z;
    k.vel.x = e.vel.x; k.vel.y = e.vel.y; k.vel.z = e.vel.z;
    k.up.x = e.up.x; k.up.y = e.up.y; k.up.z = e.up.z;
    k.heading = e.heading; k.speed = e.speed; k.yawRate = e.yawRate; k.steer = e.steer; k.coins = e.coins; k.assist = e.assist;
    k.timeToGo = Math.max(0, this.countdown);
    const n = this.nat(k.id);
    if (n) {
      k.mode = n.mode; k.surface = n.surface; k.onOffroad = n.onOffroad; k.groundDist = n.groundDist; k.airTime = n.airTime;
      k.hopping = n.hopping; k.hopTime = n.hopTime; k.hopHeight = n.hopHeight; k.hopVel = n.hopVel;
      k.driftDir = n.driftDir; k.driftIntent = n.driftIntent; k.driftArmed = n.driftArmed; k.driftTime = n.driftTime; k.driftBias = n.driftBias; k.driftBraking = !!n.driftBraking;
      k.charge = n.charge; k.chargeFrac = n.chargeFrac; k.driftLevel = n.driftLevel; k.slipAngle = n.slipAngle; k.lean = n.lean;
      k.boostTime = n.boostTime; k.boostTotal = n.boostTotal; k.boostMult = n.boostMult; k.boostSource = n.boostSource; k.boostLevel = n.boostLevel;
      k.launchCharge = n.launchCharge; k.stallTime = n.stallTime;
      k.trickWindow = n.trickWindow; k.trickBuffer = n.trickBuffer; k.rampLaunch = n.rampLaunch; k.trickActive = n.trickActive; k.trickTime = n.trickTime; k.trickDir = n.trickDir; k.trickPhase = n.trickPhase; k.landImpact = n.landImpact;
      k.recoverTime = n.recoverTime; k.recoverTo = n.recoverTo; k.recoverFrom = n.recoverFrom; k.lastSafe = n.lastSafe; k.stuckTime = n.stuckTime; k.ghostTime = n.ghostTime; k.wallTime = n.wallTime; k.bumpCooldown = n.bumpCooldown;
      k.draftCharge = n.draftCharge; k.drafting = n.drafting; k.onWater = n.onWater; k.knockTime = n.knockTime; k.knockFloor = n.knockFloor ?? 0; k.invulnTime = n.invulnTime;
      k.invulnTime = e.effects.length ? this.invulnOf(e) : 0;
      k.ext = n.ext ?? k.ext; k.prevDrift = n.prevDrift; k.prevRecover = n.prevRecover;
      k.knock.x = n.knock.x; k.knock.z = n.knock.z;
      if (m.wantTo && n.mode === 'recover') { n.recoverTo = { ...m.wantTo }; k.recoverTo = n.recoverTo; m.wantTo = undefined; }
    } else {
      const d = e.drift, b = e.boost, prevIn = e.prevInput;
      this.genericTimers(k, e, m, dt);
      k.groundDist = e.mode === 'ground' || e.mode === 'water' ? 0 : Math.max(0, e.pos.y - e.groundY);
      k.mode = e.mode === 'respawn' || e.respawnTime > 0 ? 'recover' : m.knock > 0 ? 'knocked' : d.hopping || e.mode === 'water' ? 'ground' : (e.mode as KartState['mode']);
      k.surface = toSurface(e.surface, e.offroad); k.onOffroad = e.offroad > 0.2; k.onWater = e.mode === 'water' || e.surface === 'water';
      k.airTime = d.hopping ? 0 : e.airTime;
      k.hopTime = d.hopping ? k.hopTime + dt : 0; k.hopping = d.hopping;
      k.driftDir = d.active ? d.dir : 0; k.driftIntent = d.dir;
      k.driftTime = d.active ? k.driftTime + dt : 0; k.driftBias = d.active ? e.steer * d.dir : 0;
      k.charge = d.active ? d.charge : 0; k.driftLevel = d.active ? d.level : 0; k.slipAngle = d.angle;
      k.boostTime = b.time; k.boostTotal = b.time > 0 ? b.duration : 0; k.boostMult = b.time > 0 ? this.h.fromPower(b.power) : 1;
      k.boostSource = b.time > 0 ? (SRC_IN[b.source] ?? 'glide') : 'none'; k.boostLevel = (b.level ?? 0) as DriftLevel;
      const flying = k.mode === 'air' || k.mode === 'glide';
      k.trickWindow = flying && !e.trick ? Math.max(0, t.trick.window - e.airTime) : 0; k.trickActive = e.trick;
      k.recoverTime = k.mode === 'recover' ? Math.max(0, t.recovery.duration - e.respawnTime) : 0;
      k.stuckTime = e.stuckTime;
      k.drafting = e.slipstream > k.draftCharge; k.draftCharge = e.slipstream;
      k.prevDrift = prevIn.drift; k.prevRecover = prevIn.respawn;
      if (k.mode === 'ground' && !k.onOffroad) { k.lastSafe.x = e.pos.x; k.lastSafe.y = e.pos.y; k.lastSafe.z = e.pos.z; k.lastSafe.heading = e.heading; }
    }
    if (this.countdown > 0) k.mode = 'countdown';
    m.speed = k.speed; m.coins = k.coins; m.kx = k.knock.x; m.kz = k.knock.z; m.invuln = k.invulnTime;
  }

  private genericTimers(k: KartState, e: EK, m: Mem, dt: number) {
    let knock = 0, inv = 0;
    for (const f of e.effects) {
      if (f.kind === 'invincible') inv = Math.max(inv, f.time);
      else if (f.kind === 'spinout' || f.kind === 'tumble' || f.kind === 'squashed' || f.kind === 'noControl') knock = Math.max(knock, f.time);
    }
    k.invulnTime = inv;
    m.knock = e.effects.length ? knock : 0;
    k.knockTime = m.knock;
    k.ghostTime = Math.max(0, k.ghostTime - dt);
    k.wallTime = Math.max(0, k.wallTime - dt);
    k.stallTime = Math.max(0, k.stallTime - dt);
  }

  /** Pull engine state while keeping view writes not yet flushed. */
  private settle(k: KartState) {
    const m = this.mem[k.id];
    const inv = k.invulnTime !== m.invuln ? k.invulnTime : -1, kx = k.knock.x, kz = k.knock.z, dk = kx !== m.kx || kz !== m.kz;
    const oi = m.invuln, ox = m.kx, oz = m.kz;
    this.pull(k, 0);
    if (inv >= 0) { k.invulnTime = inv; m.invuln = oi; }
    if (dk) { k.knock.x = kx; k.knock.z = kz; m.kx = ox; m.kz = oz; }
  }

  boost(k: KartState, duration: number, source: BoostSource, level: DriftLevel, mult: number) {
    const p = this.h.toPower(1 + (mult - 1) * this.boostGain, source);
    const e = this.body(k);
    if (!this.svc && e.boost.time > 0 && p !== undefined && p < e.boost.power) return; // keep the stronger boost
    this.ctl.applyBoost(e, { duration, source: SRC_OUT[source] ?? 'other', level, ...(p === undefined ? {} : { power: p }) }, this.sim);
    this.settle(k);
  }
  endBoost(k: KartState) {
    const e = this.body(k), n = this.nat(k.id);
    if (e.boost.time > 0) {
      if (n) Object.assign(n, { boostTime: 0, boostTotal: 0, boostMult: 1, boostSource: 'none', boostLevel: 0 });
      e.boost.time = 0;
      this.sim.emit('boostEnd', { kart: e.id });
      if (this.off) emit(k, this.s.events, 'boostEnd');
    }
    this.settle(k);
  }
  endDrift(k: KartState, award: boolean) {
    if (k.driftDir === 0) return;
    const e = this.body(k), n = this.nat(k.id), lv = k.driftLevel;
    if (n) Object.assign(n, { driftDir: 0, driftTime: 0, driftBias: 0, charge: 0, chargeFrac: 0, driftLevel: 0 });
    Object.assign(e.drift, { active: false, level: 0, charge: 0, dir: 0 });
    this.sim.emit('driftEnd', { kart: e.id, level: award ? lv : 0 });
    if (this.off) emit(k, this.s.events, 'driftEnd', 0, award ? lv : 0);
    if (award && lv) this.boost(k, this.t.drift.boostDurations[lv - 1], 'drift', lv, this.t.boost.driftMult);
    this.settle(k);
  }
  knock(k: KartState, seconds: number, o: KnockOptions): boolean {
    if (k.invulnTime > 0 || k.ghostTime > 0 || k.mode === 'recover' || k.mode === 'countdown') return false;
    const e = this.body(k);
    const before = e.coins, v0 = Math.max(0, e.speed);
    const loss = o.coinsLost ?? this.t.coins.recoverLoss;
    const kind = o.kind === 'tumble' ? 'tumble' : 'spinout';
    const ok = this.ctl.applyHit(e, { kind, source: o.source ?? 'item', by: o.by !== undefined && o.by >= 0 ? o.by : undefined, duration: seconds, speedFrac: o.speedFrac, coinsLost: loss }, this.sim);
    if (ok && !this.h.exactHits) {
      e.coins = Math.max(0, before - loss);
      k.knockFloor = v0 * clamp(o.speedFrac ?? 0, 0, 1);
      if (!e.effects.some((f) => f.kind === 'spinout' || f.kind === 'tumble' || f.kind === 'squashed' || f.kind === 'noControl')) e.effects.push({ kind, time: seconds, source: o.source });
    }
    this.settle(k);
    return ok;
  }
  /** Keep graded hits rolling on controllers that ignore speedFrac. */
  afterStep(k: KartState) {
    if (!this.h.exactHits && k.mode === 'knocked' && k.speed < k.knockFloor) { this.setSpeed(k, k.knockFloor); this.settle(k); }
  }
  coins(k: KartState, n: number, kick: boolean) {
    const e = this.body(k);
    const d = clamp(e.coins + n, 0, this.t.coins.max) - e.coins;
    this.sim.addCoins(e, d);
    if (kick && (e.boost.time <= 0 || e.boost.source === 'coins')) this.boost(k, this.t.boost.coinDuration, 'coin', 0, this.t.boost.coinMult);
    this.settle(k);
  }
  recover(k: KartState, to?: Pose) {
    if (k.mode === 'recover' || k.mode === 'countdown') return;
    const p = to ?? this.respawnFor(k.id);
    if (this.svc) {
      if (k.ghostTime > 0) return;
      this.mem[k.id].wantRecover = true;
      this.mem[k.id].wantTo = p;
      return;
    }
    this.ctl.respawn(this.body(k), this.sim, p ? fromPose(p) : undefined);
    this.settle(k);
  }
  /** Change the destination of a recovery in progress. False when unsupported. */
  redirect(id: number, to: Pose): boolean {
    const n = this.nat(id);
    if (!n || n.mode !== 'recover' || !n.recoverTo) return false;
    n.recoverTo = { ...to };
    this.s.karts[id].recoverTo = n.recoverTo;
    return true;
  }

  place(k: KartState, pose: Pose, speed: number) {
    const e = this.body(k);
    this.sim.teleport(e.id, fromPose(pose));
    if (!this.h.exactHits) e.effects = e.effects.filter((f) => f.kind !== 'spinout' && f.kind !== 'tumble');
    k.knock.x = k.knock.z = 0;
    if (speed) this.setSpeed(k, speed);
    k.lastSafe = { ...pose };
    this.settle(k);
  }

  onEvent(ev: TimedSimEvent) {
    const a = ev as any;
    if (this.off && ev.type !== 'coin') return;
    const k = this.s.karts[a.kart];
    if (!k) return;
    const E = this.s.events;
    const simple = SIMPLE[ev.type];
    if (simple) return emit(k, E, simple, 0, a.level ?? 0);
    switch (ev.type) {
      case 'rocketStart': return emit(k, E, a.quality === 'burnout' ? 'stall' : 'launch', a.quality === 'perfect' ? 1 : 0.5, 0, 'launch');
      case 'boost': return emit(k, E, 'boostStart', a.duration, a.level ?? 0, SRC_IN[a.source as ESrc] ?? 'glide');
      case 'land': return emit(k, E, 'land', a.impact);
      case 'slipstream': if (a.active) emit(k, E, 'draftStart', 0, -1, 'draft'); return;
      case 'wallHit': if (!this.h.exactHits) k.wallTime = 0.3; return emit(k, E, 'wall', a.impact);
      case 'bump': return emit(k, E, 'bump', a.impact, a.other);
      case 'fall': case 'stuck': return emit(k, E, 'recoverStart', this.t.recovery.duration);
      case 'respawn': if (!this.h.exactHits) k.ghostTime = this.t.recovery.ghostSeconds; return emit(k, E, 'respawn');
      case 'hit': if (!a.blocked) emit(k, E, 'knocked', this.body(k).effects[0]?.time ?? 1); return;
      case 'coin': return emit(k, E, 'coin', a.total);
    }
  }
}
