import { wrongWayOnPad } from '../moves/race/pad';
import { setPadBoost } from './boosts';
import { wallAssist } from './wall-assist';
import { trackRoom } from './shove-room';
import type { ShoveRoom } from '../shove';
import { corridorsOf, type CorridorMap, type CorridorState } from './corridors';
import * as classes from '../classes';
import {
  applyBoost, baseTopSpeed, clamp, collideKarts, createKart, endBoost, endDrift, holdForCountdown, isOffroad, knockKart,
  launchKart, placeKart, releaseFromCountdown, startRecovery, stepKart, surfaceSpeed, syncVel, type KartMove,
} from '../kart';
import { fieldMoves, kartMoves, type FieldMove, type KartSession } from '../session';
import { tuning as liveTuning, type Tuning } from '../tuning';
import { SIM_DT, makeGroundHit, neutralInput, type KartEvent, type KartInput, type KartMode, type KartState, type Pose } from '../types';
import type { TerrainOptions } from '../terrain';
import type { HitOpts, KartController, RaceConfig, SimApi } from '../../sim';
import type { Pose as CorePose } from '../../trackTypes';
import { getEffect, hasEffect, type InputFrame, type KartEffect, type KartState as CoreKart, type MoveMode } from '../../types';
import { fromCoreSource, multForPower, powerOf, toCoreSource, translate } from './events';
import { terrainOptions } from './freeroam';
import { bumpShown, draftShown, type BumpLog } from './event-filter';
import { runSetup, toCoreStats, type CoreComboStats } from './hooks';
import { KartTrackWorld, RailIndex, toPose, type TrackWorld } from './track-adapter';

/** Adapter bookkeeping stored beside the internal state. */
interface Link {
  hx: number;
  stats: number[];
  ramp: number;
  rampTrick: boolean;
  pad: number;
  padDur: number;
  padPow: number;
  wet: boolean;
  drafted: boolean;
  bumps?: BumpLog;
  glide: string;
  guide?: CorridorState;
  /** Dive budget of the last corridor flown, kept through knocks. */
  budget?: { id: string; st: CorridorState };
  jumped?: boolean;
  /** Anchor and time for the wedge watchdog. */
  wedge?: { x: number; z: number; t: number };
}

export type HandlingState = KartState & { core: Link };

export interface HandlingService {
  /** Live internal state of a kart, or undefined. */
  state(id: number): HandlingState | undefined;
  tuning: Tuning;
  /** Raw internal events, including those with no core equivalent. */
  onEvent(fn: (e: KartEvent) => void): () => void;
  world(id: number): TrackWorld | undefined;
  /** Core-shaped stats for a racer and kart. Unknown ids count as neutral. */
  statsFor(racerId: string, kartId: string): CoreComboStats;
  /** Settings of a speed class ('relaxed' | 'casual' | 'standard' | 'expert'); unknown ids give 'standard'. */
  classSpec(id: string): classes.SpeedClassSpec;
}

export interface ControllerOptions {
  tuning?: Tuning;
  moves?: readonly KartMove[];
  fieldMoves?: readonly FieldMove[];
}

const isStun = (kind: string) => kind === 'spinout' || kind === 'tumble' || kind === 'squashed';
const moveMode = (k: KartState): MoveMode => {
  const m: KartMode = k.mode;
  switch (m) {
    case 'countdown': return 'ground';
    case 'ground': return k.onWater ? 'water' : 'ground';
    case 'knocked': return k.groundDist > 0.05 ? 'air' : k.onWater ? 'water' : 'ground';
    case 'recover': return 'respawn';
    case 'air': case 'glide': case 'rail': case 'wall': return m;
    default: { const never: never = m; return never; }
  }
};
const flying = (m: KartMode) => m === 'glide' || m === 'rail' || m === 'wall';
const statKey = (c: CoreKart) => { const s: CoreComboStats = c.stats; return [s.topSpeed, s.accel, s.handling, s.grip, s.weight, s.drift, s.offroad, s.water, s.air, s.boostDuration ?? 1]; };
const copy = (o: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) => { o.x = v.x; o.y = v.y; o.z = v.z; };

export function createHandlingController(_cfg: RaceConfig = {}, o: ControllerOptions = {}): KartController {
  const t = o.tuning ?? liveTuning;
  const moves = o.moves ?? kartMoves;
  const fMoves = o.fieldMoves ?? fieldMoves;
  // Off-road and gravity modifiers are applied through a scratch copy for one step.
  const scratch: Tuning = { ...t };
  const scratchAir = { ...t.air };
  const scratchOff = { ...t.offroad };
  const listeners = new Set<(e: KartEvent) => void>();
  const worlds: KartTrackWorld[] = [];
  let rails: RailIndex | null = null;
  let terrain: TerrainOptions | null | undefined;
  let corridors: CorridorMap | null | undefined;
  const rides = moves.some((m) => m.name === 'traversal');
  const buf = makeGroundHit();
  const input: KartInput = neutralInput();
  let session: KartSession | null = null;
  let room: ShoveRoom | undefined;

  function world(c: CoreKart, sim: SimApi): KartTrackWorld {
    rails ??= new RailIndex(sim.track.def.rails);
    let w = worlds[c.id];
    if (!w) {
      w = worlds[c.id] = new KartTrackWorld(sim.track, rails);
      if (terrain === undefined) terrain = terrainOptions(sim);
      if (terrain) w.enableTerrain(terrain, t).owner = (c.ext.handling as HandlingState | undefined) ?? null;
    }
    return w;
  }

  function setup(c: CoreKart, k: HandlingState, sim: SimApi) {
    runSetup({ config: sim.config, kart: c, state: k, sim }, classes);
    k.core.stats = statKey(c);
  }

  function get(c: CoreKart, sim: SimApi): HandlingState {
    let k = c.ext.handling as HandlingState | undefined;
    if (k) return k;
    const link: Link = { hx: c.heading, stats: [], ramp: 0, rampTrick: true, pad: 0, padDur: 0, padPow: 1, wet: false, drafted: false, glide: '' };
    k = Object.assign(createKart(c.id, { ...c.pos, heading: c.heading }), { core: link });
    c.ext.handling = k;
    setup(c, k, sim);
    k.speed = c.speed; k.coins = c.coins; k.assist = c.assist;
    k.prevDrift = c.prevInput.drift; k.prevRecover = c.prevInput.respawn;
    const w = world(c, sim);
    w.bind(k.pos, c.s, c.route);
    w.terrain?.place(k);
    ground(c, k, w);
    return k;
  }

  function ground(c: CoreKart, k: HandlingState, w: KartTrackWorld) {
    const g = w.under(k.pos.x, k.pos.y - k.hopHeight, k.pos.z, buf);
    if (g) {
      c.groundY = g.y;
      copy(c.groundNormal, g.normal);
      if (k.mode === 'ground' || (k.mode === 'knocked' && k.groundDist <= 0.05)) {
        k.surface = g.surface;
        k.onWater = g.surface === 'water';
        k.onOffroad = isOffroad(g.surface);
      }
    }
    return g;
  }

  function pull(c: CoreKart, sim: SimApi): HandlingState {
    const k = get(c, sim);
    k.coins = c.coins;
    k.assist = c.assist;
    const s = statKey(c);
    if (s.some((v, i) => v !== k.core.stats[i])) setup(c, k, sim);
    const jumped = Math.hypot(c.pos.x - k.pos.x, c.pos.y - k.pos.y, c.pos.z - k.pos.z);
    if (jumped > 15 && k.mode !== 'countdown') {
      place(c, k, { ...c.pos, heading: c.heading }, c.speed, sim);
      return k;
    }
    if (jumped > 0 || c.speed !== k.speed || c.heading !== k.core.hx) {
      copy(k.pos, c.pos);
      k.heading = c.heading;
      k.speed = c.speed;
      syncVel(k, k.vel.y);
    }
    const inv = getEffect(c, 'invincible');
    k.invulnTime = inv ? Math.max(inv.time, 2 * SIM_DT) : 0;
    return k;
  }

  /** Mirror internal state onto the core kart. */
  function push(c: CoreKart, k: HandlingState, sim: SimApi, g?: typeof buf | null) {
    copy(c.pos, k.pos); copy(c.vel, k.vel); copy(c.up, k.up);
    c.heading = k.core.hx = k.heading;
    c.speed = k.speed; c.steer = k.steer; c.yawRate = k.yawRate;
    c.mode = moveMode(k);
    c.airborne = c.mode === 'air' || c.mode === 'glide';
    c.airTime = k.airTime;
    if (g && (k.mode === 'ground' || k.mode === 'knocked')) {
      const w = world(c, sim);
      c.surface = w.surface;
      c.offroad = isOffroad(g.surface) ? (w.offroad > 0 ? w.offroad : 1) : 0;
      c.groundY = g.y;
      copy(c.groundNormal, g.normal);
    } else if (g) {
      c.groundY = g.y;
      copy(c.groundNormal, g.normal);
    }
    const d = c.drift;
    d.active = k.driftDir !== 0; d.hopping = k.hopping; d.dir = k.driftDir || k.driftIntent;
    d.charge = k.charge; d.level = k.driftLevel; d.angle = k.slipAngle;
    const b = c.boost;
    if (k.boostTime > 0) {
      b.time = k.boostTime; b.duration = k.boostTotal; b.power = powerOf(k, t);
      b.source = toCoreSource(k.boostSource); b.level = k.boostLevel;
    } else {
      b.time = 0; b.duration = 0; b.power = 1; b.source = 'other'; b.level = 0;
    }
    c.trick = k.trickActive;
    c.slipstream = k.draftCharge;
    c.respawnTime = k.mode === 'recover' ? Math.max(0, t.recovery.duration - k.recoverTime) : 0;
    c.stuckTime = k.stuckTime;
    c.railS = k.mode === 'rail' ? k.ext.railS ?? k.ext.tvRailS ?? c.railS : 0;
    const dc = k.coins - c.coins;
    if (dc !== 0) { sim.addCoins(c, dc); k.coins = c.coins; }
  }

  function attach(c: CoreKart, k: HandlingState, prev: KartMode, ev: KartEvent[], w: KartTrackWorld) {
    const has = (type: string) => ev.some((e) => e.type === type);
    let id = c.attachment ?? '';
    // Knocks and recoveries end a move silently inside the core.
    if (flying(prev) && !flying(k.mode)) {
      if (prev === 'glide' && !has('glideEnd')) ev.unshift(mk(k, 'glideEnd'));
      if (prev === 'rail' && !has('railEnd')) ev.unshift(mk(k, 'railEnd'));
      if (prev === 'wall' && !has('wallRideEnd')) ev.unshift(mk(k, 'wallRideEnd'));
    }
    if (flying(k.mode) && prev !== k.mode) {
      if (k.mode === 'rail') id = w.railId(k.ext.railId ?? k.ext.tvRailId ?? w.railNum) ?? '';
      else if (k.mode === 'wall') id = w.wallZone || (w.wallRideAt(k.pos.x, k.pos.y, k.pos.z)?.id ?? '');
      else id = k.core.glide || (w.glideZoneAt(k.pos.x, k.pos.y, k.pos.z)?.id ?? '');
    } else if (k.mode === 'rail') id = w.railId(k.ext.railId ?? k.ext.tvRailId ?? -1) ?? id;
    c.attachment = flying(k.mode) ? id : null;
    return id;
  }
  const mk = (k: KartState, type: KartEvent['type']): KartEvent => ({ type, kart: k.id, tick: k.tick, value: 0, level: 0, source: 'none', pos: { ...k.pos } });

  function flush(c: CoreKart, k: HandlingState, sim: SimApi, ev: KartEvent[], prev: KartMode, prevStuck: number, air: number, surfaceBefore: string) {
    const w = world(c, sim);
    const g = k.mode !== 'recover' && !flying(k.mode) ? w.under(k.pos.x, k.pos.y - k.hopHeight, k.pos.z, buf) : null;
    const attachment = attach(c, k, prev, ev, w);
    push(c, k, sim, g);
    if (c.surface !== surfaceBefore) sim.emit('surfaceChange', { kart: c.id, surface: c.surface, prev: surfaceBefore });
    const wet = k.onWater && (k.mode === 'ground' || k.mode === 'knocked');
    if (wet && !k.core.wet && !ev.some((e) => (e.type as string) === 'splash') && (Math.abs(k.speed) > 2 || air > 0)) {
      const land = ev.find((e) => e.type === 'land');
      sim.emit('splash', { kart: c.id, impact: clamp(land ? land.value / t.air.landImpactRef : (Math.abs(k.speed) / t.speed.topSpeed) * 0.6, 0, 1) });
    }
    k.core.wet = wet;
    const info = { airTime: air + SIM_DT, wallN: { x: w.wallNx, y: 0, z: w.wallNz }, attachment };
    for (const e of ev) {
      for (const fn of listeners) fn(e);
      if (e.type === 'recoverStart') {
        if (prevStuck > t.recovery.stuckSeconds - 2 * SIM_DT) sim.emit('stuck', { kart: c.id, pos: { ...e.pos } });
        else if (prev !== 'ground') sim.emit('fall', { kart: c.id });
      } else if (e.type !== 'bump' || bumpShown((k.core.bumps ??= {}), e.level, e.value, sim.tick, t)) translate(e, c, k, sim, t, info);
    }
    const draft = draftShown(k, k.core.drafted, t);
    if (draft !== k.core.drafted) {
      k.core.drafted = draft;
      sim.emit('slipstream', { kart: c.id, active: draft });
    }
  }

  /** Run a one-off mutation and mirror the result. */
  function act(c: CoreKart, k: HandlingState, sim: SimApi, fn: (ev: KartEvent[]) => void) {
    const ev: KartEvent[] = [];
    const prev = k.mode, stuck = k.stuckTime, air = k.airTime;
    fn(ev);
    flush(c, k, sim, ev, prev, stuck, air, c.surface);
  }

  function place(c: CoreKart, k: HandlingState, p: Pose, speed: number, sim: SimApi) {
    const held = k.mode === 'countdown';
    endBoost(k, []);
    placeKart(k, p, speed);
    k.stallTime = 0; k.knockFloor = 0; k.ghostTime = 0; k.recoverTime = 0; k.groundDist = 0; k.lean = 0; k.onWater = false; k.driftBraking = false;
    k.core.ramp = 0; k.core.pad = 0; k.core.glide = ''; delete k.core.wedge; delete k.core.bumps; delete k.core.jumped; delete k.core.guide; delete k.core.budget; k.core.rampTrick = true;
    k.core.hx = k.heading;
    c.effects = c.effects.filter((e) => !isStun(e.kind));
    c.attachment = null;
    const w = world(c, sim);
    const m = sim.track.project(k.pos);
    w.bind(k.pos, m.s, m.route);
    if (w.terrain) w.terrain.place(k);
    else {
      const g = w.ground(k.pos.x, k.pos.y, k.pos.z, 0.8, buf);
      if (g && g.y - k.pos.y > -0.35) k.pos.y = g.y;
      else { k.mode = 'air'; k.groundDist = g ? k.pos.y - g.y : 1e4; }
    }
    ground(c, k, w);
    k.core.wet = k.onWater;
    if (held) holdForCountdown(k, k.timeToGo);
  }

  function stepTuning(c: CoreKart, k: HandlingState, offroadRaw: number): Tuning {
    let off = Math.max(0, c.mods.offroad);
    if (isOffroad(k.surface) && offroadRaw > 0 && offroadRaw < 1) {
      // Partial off-road: slow in proportion, as if full off-road cost half the speed.
      const sf = surfaceSpeed(k.surface, t);
      if (sf < 1) off *= Math.min(1.5, (0.5 * offroadRaw) / (1 - sf));
    }
    const grav = Math.max(0, c.mods.gravity);
    if (off === 1 && grav === 1) return t;
    Object.assign(scratch, t);
    Object.assign(scratchAir, t.air); Object.assign(scratchOff, t.offroad);
    scratchAir.gravity = t.air.gravity * grav;
    const sc = (v: number) => clamp(1 - (1 - v) * off, 0.05, 1);
    scratchOff.dirtSpeed = sc(t.offroad.dirtSpeed); scratchOff.grassSpeed = sc(t.offroad.grassSpeed); scratchOff.sandSpeed = sc(t.offroad.sandSpeed);
    scratch.air = scratchAir; scratch.offroad = scratchOff;
    return scratch;
  }

  function fillInput(c: CoreKart, f: Readonly<InputFrame>, live: boolean) {
    input.throttle = live ? f.throttle : 0;
    input.brake = live ? f.brake : 0;
    input.steer = live ? f.steer : 0;
    input.pitch = live ? f.pitch : 0;
    input.drift = live && f.drift;
    input.useItem = live && f.item;
    input.itemAim = f.itemAim ?? 0;
    input.recover = !!f.respawn && (c.mods.canDrive || hasEffect(c, 'noControl'));
  }

  function runField(sim: SimApi) {
    if (!fMoves.length) return;
    const list: HandlingState[] = [];
    for (const c of sim.karts) list.push(pull(c, sim));
    const first = sim.karts[0];
    session ??= { world: world(first, sim), t, tick: 0, countdownTicks: 0, karts: [], coins: [], events: [], prevItem: [], freeBoost: false, coinRespawn: true };
    session.tick = sim.tick;
    session.karts = list.filter((_, i) => sim.karts[i].kind !== 'ghost');
    session.prevItem = sim.karts.map((c) => c.prevInput.item);
    session.events.length = 0;
    for (const f of fMoves) f.step(session);
    for (let i = 0; i < list.length; i++) {
      const k = list[i], c = sim.karts[i];
      const ev = session.events.filter((e) => e.kart === k.id);
      if (ev.length || draftShown(k, k.core.drafted, t) !== k.core.drafted || k.draftCharge !== c.slipstream || k.pos.x !== c.pos.x || k.pos.z !== c.pos.z || k.speed !== c.speed || k.boostTime !== c.boost.time) flush(c, k, sim, ev, k.mode, 0, k.airTime, c.surface);
    }
  }

  function hit(c: CoreKart, k: HandlingState, h: HitOpts, sim: SimApi, addEffect = true): boolean {
    const emitHit = (blocked: boolean) => sim.emit('hit', { kart: c.id, kind: h.kind, source: h.source, blocked, ...(h.by !== undefined ? { by: h.by } : {}) });
    if (k.mode === 'recover' || k.mode === 'countdown') return false;
    const protectedNow = k.invulnTime > 0 || hasEffect(c, 'shield') || k.ghostTime > 0 || k.mode === 'knocked';
    if (protectedNow) { if (addEffect) emitHit(true); return false; }
    const dur = h.duration ?? t.bump.knockDuration;
    const knockBack = () => {
      if (!h.dir) return;
      const l = Math.hypot(h.dir.x, h.dir.z);
      if (l > 1e-4) { k.knock.x += (h.dir.x / l) * t.bump.hitPush * 1.5; k.knock.z += (h.dir.z / l) * t.bump.hitPush * 1.5; syncVel(k, k.vel.y); }
    };
    if (addEffect) emitHit(false);
    if (h.kind === 'bump') {
      act(c, k, sim, () => {
        knockBack();
        if (h.speedFrac !== undefined) k.speed *= clamp(h.speedFrac, 0, 1);
        k.coins = Math.max(0, k.coins - (h.coinsLost ?? 0));
      });
      return true;
    }
    if (h.kind === 'launch') {
      act(c, k, sim, (ev) => {
        endBoost(k, ev);
        knockBack();
        if (h.speedFrac !== undefined) k.speed *= clamp(h.speedFrac, 0, 1);
        k.coins = Math.max(0, k.coins - (h.coinsLost ?? t.coins.recoverLoss));
        k.driftDir = 0; k.driftLevel = 0; k.charge = 0; k.chargeFrac = 0; k.driftTime = 0;
        if (flying(k.mode)) { k.mode = 'air'; k.ext = {}; k.vel.y = 9; } else if (k.mode === 'ground') launchKart(k, 9, ev, t, false); else k.vel.y = Math.max(k.vel.y, 9);
        syncVel(k, k.vel.y);
      });
      return true;
    }
    act(c, k, sim, (ev) => { knockKart(k, dur, ev, t, { speedFrac: h.speedFrac, coinsLost: h.coinsLost }); knockBack(); });
    if (addEffect) {
      const e: KartEffect = { kind: isStun(h.kind) ? h.kind : 'tumble', time: dur, source: h.source };
      if (h.by !== undefined) e.byKart = h.by;
      c.effects.push(e);
    }
    return true;
  }

  function teleport(c: CoreKart, pose: CorePose, sim: SimApi): HandlingState {
    const k = get(c, sim);
    k.coins = c.coins; k.assist = c.assist;
    const prev = k.mode;
    place(c, k, toPose(pose), 0, sim);
    flush(c, k, sim, [], prev, 0, 0, c.surface);
    return k;
  }

  return {
    init(c, sim) {
      if (!sim.services.handling) {
        const svc: HandlingService = {
          state: (id) => sim.karts[id]?.ext.handling,
          tuning: t,
          onEvent: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
          world: (id) => (sim.karts[id] ? world(sim.karts[id], sim) : undefined),
          statsFor: (r, kid) => toCoreStats(classes.statsFor(r, kid, t)),
          classSpec: (id) => classes.classSpec(classes.isSpeedClass(id) ? id : 'standard', t),
        };
        sim.services.handling = svc;
      }
      const k = get(c, sim);
      k.core.wet = k.onWater;
      const w = world(c, sim);
      push(c, k, sim, ground(c, k, w));
    },

    onRestore(sim) {
      for (const c of sim.karts) { const k = get(c, sim); const d = world(c, sim).terrain; if (d) d.owner = k; }
    },

    topSpeed(c, sim) {
      return baseTopSpeed(get(c, sim), t) * c.mods.topSpeed;
    },

    applyBoost(c, b, sim) {
      const k = pull(c, sim);
      if (k.mode === 'recover' || k.mode === 'countdown') return;
      const src = fromCoreSource(b.source);
      act(c, k, sim, (ev) => applyBoost(k, b.duration, src, ev, b.level ?? 0, t, multForPower(src, b.power ?? 1, t)));
    },

    applyHit(c, h, sim) {
      return hit(c, pull(c, sim), h, sim);
    },

    respawn(c, sim, pose) {
      let to = pose;
      if (!to) {
        const d = world(c, sim).terrain;
        if (d) { d.owner = get(c, sim); const p = world(c, sim).respawn(c.pos.x, c.pos.y, c.pos.z); to = { pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading }; }
        else to = sim.track.respawnPose(c.s);
      }
      const k = teleport(c, to, sim);
      if (k.mode !== 'countdown') k.ghostTime = t.recovery.ghostSeconds;
      sim.emit('respawn', { kart: c.id, pos: { ...c.pos } });
    },

    teleport(c, pose, sim) {
      teleport(c, pose, sim);
    },

    step(c, f, _dt, sim) {
      const phase = sim.status.phase;
      const waiting = phase === 'countdown' || phase === 'intro';
      if (c === sim.karts[0] && !waiting) runField(sim);
      const k = pull(c, sim);
      const wasStuck = k.stuckTime;
      const ev: KartEvent[] = [];
      const w = world(c, sim);
      w.bind(k.pos, c.s, c.route);

      if (waiting) {
        if (k.mode !== 'countdown') holdForCountdown(k, sim.status.countdown);
        k.timeToGo = sim.status.countdown;
        fillInput(c, f, phase === 'countdown');
        stepKart(k, input, w, ev, t, moves);
        push(c, k, sim);
        return;
      }
      if (k.mode === 'countdown') {
        if (f.throttle > 0.5 && k.launchCharge < 0) k.launchCharge = 0;
        releaseFromCountdown(k, ev, t);
        // Some race hooks keep canDrive off for the tick that starts the race.
        if (!c.mods.canDrive) { flush(c, k, sim, ev, 'ground', 0, 0, c.surface); return; }
      }

      // Stun effects pushed directly by a hook.
      if (c.effects.length) for (const e of c.effects) if (isStun(e.kind) && e.time > 3 * SIM_DT && k.mode !== 'knocked') hit(c, k, { kind: e.kind, source: e.source ?? e.kind, duration: e.time, coinsLost: 0 }, sim, false);

      const prev = k.mode, air = k.airTime, surf = c.surface;
      const prevBoost = k.boostTime;
      fillInput(c, f, c.mods.canDrive && !hasEffect(c, 'noControl'));
      const st = k.stats;
      const { topSpeed, accel, handling, traction } = st;
      let slow = 1;
      for (const e of c.effects) if (e.kind === 'slow') slow = Math.min(slow, e.strength !== undefined && e.strength > 0 && e.strength < 1 ? e.strength : 0.6);
      st.topSpeed = topSpeed * c.mods.topSpeed * slow;
      st.accel = accel * c.mods.accel;
      st.handling = handling * c.mods.handling;
      st.traction = traction * c.mods.grip;

      const L = k.core;
      const tt = stepTuning(c, k, c.offroad);
      // Move modules get the same step; pad-zone overrides are applied right after.
      const scale = k.speedScale;
      let ts = tt;
      if (corridors === undefined) corridors = rides ? corridorsOf(sim.track) : null;
      // A hook flying the kart along a scripted path switches gravity off; hold still for it.
      const carried = c.mods.gravity <= 0 && k.mode !== 'recover' && k.mode !== 'knocked';
      if (carried && k.mode !== 'air') {
        endDrift(k, ev, false, t);
        if (flying(k.mode)) k.ext = {};
        k.mode = 'air'; k.hopping = false; k.hopHeight = k.hopVel = 0; k.airTime = 0; k.groundDist = 1;
      }
      const lat = w.at?.lateral ?? c.lateral;
      const fix = corridors && !carried && t.glideGuide.enabled && (k.mode === 'air' || k.mode === 'glide')
        ? corridors.find(w.at?.s ?? c.s, w.at?.route ?? c.route, k, lat) : null;
      if (fix) {
        if (k.mode === 'air' && fix.u > 2) corridors!.enter(fix, k, w.at, w, ev, t);
        if (k.mode === 'glide') {
          L.glide = fix.c.id;
          if (!L.guide) {
            L.guide = { lift: 0, band: 0 };
            if (L.budget?.id === fix.c.id) { L.guide.bank = L.budget.st.bank; L.guide.earn = L.budget.st.earn; }
            L.budget = { id: fix.c.id, st: L.guide };
          }
          ts = corridors!.guide(fix, L.guide, k, input, lat, tt);
        }
      } else {
        if (L.guide) delete L.guide;
        if (L.budget && k.mode === 'ground') delete L.budget;
      }
      if (L.jumped && k.mode !== 'air') delete L.jumped;
      if (rides && sim.track.def.wallRides?.length && t.traversal.enabled) wallAssist(k, !!L.jumped, input.steer, w, t.wallAssist.reach, t.wallAssist.pull);
      if (flying(k.mode)) k.speedScale = scale * c.mods.topSpeed * slow;
      if (carried) { k.tick++; syncVel(k, k.vel.y); }
      else if (w.terrain) w.terrain.step(k, input, w, ev, ts, moves);
      else stepKart(k, input, w, ev, ts, moves);
      k.speedScale = scale;
      st.topSpeed = topSpeed; st.accel = accel; st.handling = handling; st.traction = traction;

      // Re-sample under the kart: moves may have queried elsewhere.
      const g = k.mode === 'ground' ? w.under(k.pos.x, k.pos.y - k.hopHeight, k.pos.z, buf, true) : null;

      // Pads
      const onPad = !!g && k.mode === 'ground' && g.surface === 'boostPad' && k.speed >= 0 && !wrongWayOnPad(k, g.heading, w, t);
      const padEv = ev.find((e) => e.type === 'boostStart' && e.source === 'pad');
      if (onPad) {
        if (L.pad <= 0 || padEv) {
          L.padDur = w.pad?.duration ?? t.boost.padDuration;
          L.padPow = w.pad?.power ?? 1;
        }
        if (padEv && (L.padDur !== padEv.value || L.padPow !== 1)) {
          const custom = (multForPower('pad', L.padPow, t) - 1) * k.cls.boostGain + 1;
          setPadBoost(k, L.padDur, custom, true);
          padEv.value = L.padDur;
        } else if (!padEv && L.pad <= 0) {
          applyBoost(k, L.padDur, 'pad', ev, 0, t, multForPower('pad', L.padPow, t));
        } else if (!padEv && k.boostTime > 0) {
          setPadBoost(k, L.padDur, 0, false);
        }
        L.pad = 0.15;
      } else if (L.pad > 0) L.pad = Math.max(0, L.pad - SIM_DT);

      const gz = g ? w.glide?.id ?? (w.ramp?.glide ? w.ramp.id : '') : '';
      if (gz) L.glide = gz;

      // Ramps: a launch surface that ends on flat ground fires at its far edge.
      const tookOff = ev.some((e) => e.type === 'takeoff');
      const curLaunch = g && k.mode === 'ground' ? (g.ramp ? g.launch : 0) : 0;
      if (tookOff || (k.mode !== 'ground' && prev === 'ground')) {
        if (!L.rampTrick && prev === 'ground') cancelTrick(k, ev);
        if (L.ramp > 0 && prev === 'ground') L.jumped = true;
        L.ramp = 0; L.rampTrick = true;
      } else if (k.mode === 'ground') {
        if (curLaunch > 0) { L.ramp = curLaunch; L.rampTrick = w.trickable; }
        else if (L.ramp > 0) {
          if (k.speed >= t.air.minLaunchSpeed) {
            launchKart(k, L.ramp, ev, t, true, input, w);
            L.jumped = true;
            if (!L.rampTrick) cancelTrick(k, ev);
          }
          L.ramp = 0; L.rampTrick = true;
        } else L.rampTrick = w.trickable;
      } else L.ramp = 0;

      // Give the glider a tick to reopen after a knock before hosts step in.
      if (prev === 'knocked' && k.mode === 'air' && corridors && corridors.find(c.s, c.route, k, lat)) k.airTime = 0;

      // Backstop for karts trapped between opposing wall contacts, invisible to the per-tick check.
      if (!w.terrain && w.probe) {
        let W = L.wedge;
        if (k.mode !== 'ground') { if (W) delete L.wedge; }
        else if (input.throttle > 0.5 && k.stallTime <= 0 && (W || k.wallTime > 0)) {
          W ??= L.wedge = { x: k.pos.x, z: k.pos.z, t: 0 };
          if (Math.hypot(k.pos.x - W.x, k.pos.z - W.z) > 5) delete L.wedge;
          else if ((W.t += SIM_DT) > t.recovery.stuckSeconds + 1 && k.stuckTime < t.recovery.stuckSeconds * 0.5) {
            delete L.wedge;
            sim.emit('stuck', { kart: c.id, pos: { ...k.pos } });
            startRecovery(k, w, ev, t);
            const r = ev.findIndex((e) => e.type === 'recoverStart');
            if (r >= 0) { for (const fn of listeners) fn(ev[r]); ev.splice(r, 1); }
          }
        } else if (W && (W.t -= SIM_DT) <= 0) delete L.wedge;
      }

      if (k.mode !== 'recover' && prev !== 'recover' && !flying(k.mode) && sim.track.waterAt && w.deepWater(k.pos.x, k.pos.y, k.pos.z)) {
        sim.emit('fall', { kart: c.id });
        startRecovery(k, w, ev, t);
        const r = ev.findIndex((e) => e.type === 'recoverStart');
        if (r >= 0) { for (const fn of listeners) fn(ev[r]); ev.splice(r, 1); }
      }

      flush(c, k, sim, ev, prev, wasStuck, air, surf);
    },

    postStepAll(_dt, sim) {
      const cs = sim.karts.filter((c) => c.kind !== 'ghost');
      if (cs.length < 2) return;
      const ks = cs.map((c) => pull(c, sim));
      const before = ks.map((k) => k.mode);
      const ev: KartEvent[] = [];
      room ??= trackRoom(sim.track, t, (id) => sim.karts[id]);
      collideKarts(ks, ev, t, room);
      ks.forEach((k, i) => {
        const c = cs[i];
        const mine = ev.filter((e) => e.kart === k.id);
        const bump = mine.find((e) => e.type === 'bump');
        if (mine.some((e) => e.type === 'knocked')) {
          const e: KartEffect = { kind: 'tumble', time: k.knockTime, source: 'invincible' };
          if (bump) e.byKart = bump.level;
          c.effects.push(e);
          sim.emit('hit', { kart: c.id, kind: 'tumble', source: 'invincible', blocked: false, ...(bump ? { by: bump.level } : {}) });
        }
        if (mine.length || k.pos.x !== c.pos.x || k.pos.z !== c.pos.z || k.speed !== c.speed) {
          syncVel(k, k.vel.y);
          flush(c, k, sim, mine, before[i], 0, k.airTime, c.surface);
        }
      });
    },
  };
}

function cancelTrick(k: KartState, ev: KartEvent[]) {
  k.trickWindow = 0;
  k.trickFlight = 0;
  k.trickPay = 0;
  if (!k.trickActive) return;
  const i = ev.findIndex((e) => e.type === 'trick');
  if (i < 0) return;
  ev.splice(i, 1);
  k.trickActive = false; k.trickPhase = 0; k.trickTime = 0;
}
