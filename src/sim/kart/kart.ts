import { addBoost, ignoresOffroad, syncBoosts, tickBoosts } from './core/boosts';
import { contactPush, type ShoveRoom } from './shove';
import { tuning as liveTuning, type Tuning } from './tuning';
import {
  SIM_DT,
  defaultStats,
  defaultClassMods,
  type ClassMods,
  headingOf,
  makeGroundHit,
  makeWallHits,
  wrapAngle,
  type BoostSource,
  type DriftLevel,
  type GroundHit,
  type KartEvent,
  type KartEventType,
  type KartInput,
  type KartMode,
  type KartState,
  type KartStats,
  type KartWorld,
  type Pose,
  type SurfaceKind,
  type Vec3,
} from './types';

export const DEG = Math.PI / 180;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Frame-rate independent exponential smoothing. */
export const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const approach = (a: number, b: number, step: number) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
const sign = (v: number): -1 | 0 | 1 => (v > 0 ? 1 : v < 0 ? -1 : 0);

export interface StepCtx {
  world: KartWorld;
  events: KartEvent[];
  t: Tuning;
  dt: number;
}

/**
 * Hook for optional move modules (glide, rails, wall ride, assist...).
 * `filter` may rewrite input before the step. `step` runs before the core step and returns true
 * when it fully handled the tick. `after` runs after the core step.
 */
export interface KartMove {
  name: string;
  filter?(k: KartState, input: KartInput, ctx: StepCtx): KartInput;
  step?(k: KartState, input: KartInput, ctx: StepCtx): boolean;
  after?(k: KartState, input: KartInput, ctx: StepCtx): void;
  /** Multiplier on the unboosted speed cap. */
  speedScale?(k: KartState, ctx: StepCtx): number;
  /** Called before a knock clears `ext`; may adjust state. */
  onKnock?(k: KartState, events: KartEvent[], t: Tuning): void;
  /** For two overlapping karts: -1 lets them pass through each other, else the most they may be pushed apart this tick. */
  contact?(a: KartState, c: KartState, t: Tuning): number;
  /** Multiplier on yaw rate. */
  steerScale?(k: KartState, ctx: StepCtx): number;
}

const groundBuf = makeGroundHit();
const wallBuf = makeWallHits(12);

export function createKart(id: number, pose: Pose, stats: KartStats = defaultStats()): KartState {
  return {
    id,
    tick: 0,
    mode: 'ground',
    pos: { x: pose.x, y: pose.y, z: pose.z },
    vel: { x: 0, y: 0, z: 0 },
    heading: pose.heading,
    speed: 0,
    yawRate: 0,
    knock: { x: 0, y: 0, z: 0 },
    steer: 0,
    up: { x: 0, y: 1, z: 0 },
    surface: 'road',
    onOffroad: false,
    groundDist: 0,
    airTime: 0,
    hopping: false,
    hopTime: 0,
    hopHeight: 0,
    hopVel: 0,
    driftDir: 0,
    driftIntent: 0,
    driftArmed: false,
    driftBraking: false,
    driftTime: 0,
    driftBias: 0,
    charge: 0,
    chargeFrac: 0,
    driftLevel: 0,
    slipAngle: 0,
    lean: 0,
    boostTime: 0,
    boostTotal: 0,
    boostMult: 1,
    boostSource: 'none',
    boostLevel: 0,
    timeToGo: 0,
    launchCharge: -1,
    stallTime: 0,
    trickWindow: 0,
    trickBuffer: 0,
    rampLaunch: -1,
    trickActive: false,
    trickTime: 0,
    trickDir: 0,
    trickPhase: 0,
    landImpact: 0,
    coins: 0,
    recoverTime: 0,
    recoverFrom: { x: 0, y: 0, z: 0 },
    recoverTo: { ...pose },
    lastSafe: { ...pose },
    safeTimer: 0,
    stuckTime: 0,
    ghostTime: 0,
    wallTime: 0,
    bumpCooldown: 0,
    draftCharge: 0,
    drafting: false,
    onWater: false,
    knockTime: 0,
    knockFloor: 0,
    invulnTime: 0,
    speedScale: 1,
    cls: defaultClassMods(),
    assist: false,
    ext: {},
    boosts: [],
    boostRamp: 0,
    boostRampLeft: 0,
    boostDecay: 0,
    fastCharge: false,
    launchHold: 0,
    trickFlight: 0,
    trickPay: 0,
    trickKick: 0,
    flightGravity: 1,
    recoverWindow: 0,
    recoverPress: 0,
    prevDrift: false,
    prevRecover: false,
    stats: { ...stats },
  };
}

export function cloneKart(k: KartState): KartState {
  return JSON.parse(JSON.stringify(k)) as KartState;
}

export function emit(
  k: KartState,
  events: KartEvent[],
  type: KartEventType,
  value = 0,
  level = 0,
  source: BoostSource = 'none',
): void {
  events.push({ type, kart: k.id, tick: k.tick, value, level, source, pos: { ...k.pos } });
}

// ---------------------------------------------------------------- boosts

export function boostMultFor(source: BoostSource, t: Tuning = liveTuning): number {
  const b = t.boost;
  switch (source) {
    case 'none':
      return 1;
    case 'drift':
      return b.driftMult;
    case 'launch':
      return b.launchMult;
    case 'trick':
      return b.trickMult;
    case 'coin':
      return b.coinMult;
    case 'pad':
      return b.padMult;
    case 'item':
      return b.itemMult;
    case 'draft':
    case 'glide':
    case 'rail':
    case 'wall':
      return b.otherMult;
    default: {
      const never: never = source;
      return never;
    }
  }
}

/** Start a boost on its own timer. The strongest running boost takes effect. */
export function applyBoost(
  k: KartState,
  duration: number,
  source: BoostSource,
  events: KartEvent[],
  level: DriftLevel = 0,
  t: Tuning = liveTuning,
  mult = boostMultFor(source, t),
): void {
  if (duration <= 0) return;
  mult = 1 + (mult - 1) * k.cls.boostGain;
  const coinOnTop = source === 'coin' && k.boostTime > 0 && k.boostSource !== 'coin';
  if (addBoost(k, duration, source, level, mult)) k.boostRamp = -1;
  k.stallTime = 0;
  if (!coinOnTop) emit(k, events, 'boostStart', duration, level, source);
}

export function endBoost(k: KartState, events: KartEvent[]): void {
  if (k.boosts?.length) k.boosts.length = 0;
  k.boostRamp = 0;
  k.boostRampLeft = 0;
  k.boostDecay = 0;
  k.boostTime = 0;
  if (k.boostSource === 'none') return;
  emit(k, events, 'boostEnd', 0, k.boostLevel, k.boostSource);
  k.boostTime = 0;
  k.boostTotal = 0;
  k.boostMult = 1;
  k.boostSource = 'none';
  k.boostLevel = 0;
}

export function isBoosting(k: KartState): boolean {
  return k.boostTime > 0 && k.boostSource !== 'coin';
}

/** Top speed including coins and stats, excluding boost. */
export function baseTopSpeed(k: KartState, t: Tuning = liveTuning): number {
  return t.speed.topSpeed * k.stats.topSpeed * k.speedScale * (1 + t.coins.speedPerCoin * Math.min(k.coins, t.coins.max));
}

export function surfaceSpeed(s: SurfaceKind, t: Tuning = liveTuning): number {
  switch (s) {
    case 'grass':
      return t.offroad.grassSpeed;
    case 'dirt':
      return t.offroad.dirtSpeed;
    case 'sand':
      return t.offroad.sandSpeed;
    case 'kerb':
      return t.offroad.kerbSpeed;
    default:
      return 1;
  }
}

export const isOffroad = (s: SurfaceKind) => s === 'grass' || s === 'dirt' || s === 'sand';

export function addCoins(k: KartState, n: number, events: KartEvent[], t: Tuning = liveTuning): void {
  k.coins = clamp(k.coins + n, 0, t.coins.max);
  emit(k, events, 'coin', k.coins);
  applyBoost(k, t.boost.coinDuration, 'coin', events, 0, t);
}

// ---------------------------------------------------------------- drift

export function endDrift(k: KartState, events: KartEvent[], award: boolean, t: Tuning = liveTuning): void {
  if (k.driftDir === 0) return;
  const level = k.driftLevel;
  emit(k, events, 'driftEnd', k.driftTime, award ? level : 0);
  k.driftDir = 0;
  k.driftTime = 0;
  k.driftBias = 0;
  k.charge = 0;
  k.chargeFrac = 0;
  k.driftLevel = 0;
  k.fastCharge = false;
  if (award && level > 0) applyBoost(k, t.drift.boostDurations[level - 1] * (k.stats.boostDuration ?? 1), 'drift', events, level, t);
}

/** Target drift yaw rate (rad/s, positive) for a bias in -1..1. `handling` scales the span either side of neutral. */
export function driftYawRate(bias: number, t: Tuning = liveTuning, handling = 1): number {
  const d = t.drift;
  const span = (bias >= 0 ? d.yawTightDeg - d.yawNeutralDeg : d.yawNeutralDeg - d.yawWideDeg) * handling;
  // A very agile combo must still turn into the drift at full counter-steer.
  return Math.max(Math.min(d.yawWideDeg, 4), d.yawNeutralDeg + span * bias) * DEG;
}

/** Multiplier on `driftYawRate(bias, t, handling)` in the kart's current state, leaving out entry settling. */
export function driftYawScale(k: KartState, t: Tuning = liveTuning): number {
  const d = t.drift;
  const pace = Math.pow(clamp(Math.abs(k.speed) / Math.max(1, t.speed.topSpeed * k.speedScale), 0.2, 2), d.speedExponent);
  let m = pace * k.cls.yawScale;
  if (k.driftBraking) m *= 1 + d.brakeYawBonus;
  if (isBoosting(k)) m *= t.steer.boostSteerFactor;
  if (k.onOffroad && k.mode === 'ground') m *= t.offroad.steerFactor;
  return m;
}

/** Unclamped inverse of `driftYawRate`. */
export function driftBiasFor(yaw: number, t: Tuning = liveTuning, handling = 1): number {
  const d = t.drift;
  const deg = yaw / DEG - d.yawNeutralDeg;
  const span = (deg >= 0 ? d.yawTightDeg - d.yawNeutralDeg : d.yawNeutralDeg - d.yawWideDeg) * handling;
  return deg / Math.max(1, span);
}

/** Charge per second for a stick value toward the inside, outside hysteresis. */
export function chargeRateFor(stickIn: number, t: Tuning = liveTuning): number {
  const d = t.drift;
  if (stickIn >= d.tightChargeThreshold) return 1;
  if (d.chargeRamp <= 0) return d.chargeSlowRate;
  const u = clamp(1 - (d.tightChargeThreshold - stickIn) / d.chargeRamp, 0, 1);
  return d.chargeSlowRate + (1 - d.chargeSlowRate) * u;
}

/** Full-stick grip yaw rate (rad/s) at forward speed `speed`. */
export function gripYawAtSpeed(k: KartState, t: Tuning = liveTuning, speed = k.speed): number {
  const s = t.steer;
  const sp = Math.abs(speed);
  const f = sp / Math.max(1, t.speed.topSpeed * k.speedScale);
  const peak = Math.max(0.01, s.peakYawFrac);
  const deg = f < peak
    ? s.lowSpeedYawRateDeg * (1 - Math.pow(1 - f / peak, s.lowYawShape))
    : s.lowSpeedYawRateDeg + (s.yawRateDeg - s.lowSpeedYawRateDeg) * clamp((f - peak) / Math.max(0.01, 1 - peak), 0, 1);
  return Math.min(sp / Math.max(0.5, s.minRadius), deg * DEG * k.stats.handling);
}

function startDrift(k: KartState, dir: -1 | 1, events: KartEvent[], t: Tuning): void {
  k.driftDir = dir;
  k.driftTime = 0;
  k.driftBias = 0;
  k.charge = 0;
  k.chargeFrac = 0;
  k.driftLevel = 0;
  k.fastCharge = false;
  k.heading = wrapAngle(k.heading + dir * t.drift.entryKickDeg * 0.5 * DEG);
  emit(k, events, 'driftStart', k.speed);
}

function updateCharge(k: KartState, stickIn: number, ctx: StepCtx): void {
  const d = ctx.t.drift;
  k.fastCharge = stickIn >= d.tightChargeThreshold - (k.fastCharge ? d.chargeHysteresis : 0);
  let rate = k.fastCharge ? 1 : chargeRateFor(stickIn, ctx.t);
  if (k.onOffroad) rate *= d.offroadChargeRate;
  k.charge += rate * k.stats.charge * (k.cls.chargeScale ?? 1) * ctx.dt;
  const th = d.chargeThresholds;
  let level = 0;
  const max = k.assist ? Math.min(3, d.assistMaxLevel) : 3;
  while (level < max && k.charge >= th[level]) level++;
  if (level > k.driftLevel) {
    k.driftLevel = level as DriftLevel;
    emit(k, ctx.events, 'chargeLevel', k.charge, level);
  }
  if (k.driftLevel >= max) k.chargeFrac = 1;
  else {
    const lo = k.driftLevel === 0 ? 0 : th[k.driftLevel - 1];
    k.chargeFrac = clamp((k.charge - lo) / (th[k.driftLevel] - lo), 0, 1);
  }
}

// ---------------------------------------------------------------- launch

export function holdForCountdown(k: KartState, seconds: number): void {
  k.mode = 'countdown';
  k.timeToGo = seconds;
  k.launchCharge = -1;
  k.launchHold = 0;
}

const lerp = (a: number, b: number, x0: number, x1: number, x: number) => (x1 > x0 ? a + (b - a) * clamp((x - x0) / (x1 - x0), 0, 1) : b);
const EPS = 1e-6;

/** Boost seconds earned by `hold` seconds of accumulated throttle. `ease` > 0 widens the perfect band and prevents stalls. */
export function launchDuration(hold: number, t: Tuning = liveTuning, ease = 0): number {
  const l = t.launch;
  if (hold < l.latest - EPS) return 0;
  if (ease <= 0 && hold > l.stallStart + EPS) return 0;
  const from = ease > 0 ? Math.max(l.latest, l.ideal - (l.ideal - l.perfectFrom) * ease) : l.perfectFrom;
  if (hold >= from - EPS) return l.maxDuration;
  if (hold >= l.mid2Hold) return lerp(l.mid2Duration, l.maxDuration, l.mid2Hold, from, hold);
  if (hold >= l.mid1Hold) return lerp(l.mid1Duration, l.mid2Duration, l.mid1Hold, l.mid2Hold, hold);
  return lerp(l.minDuration, l.mid1Duration, l.latest, l.mid1Hold, hold);
}

/** 0..1 quality for `lead` seconds of hold before GO, inverting the linear min..max mapping; -1 means stall. */
export function launchQuality(lead: number, t: Tuning = liveTuning, ease = 0): number {
  const l = t.launch;
  if (lead < 0) return 0;
  if (ease <= 0 && lead > l.stallStart + EPS) return -1;
  const d = launchDuration(lead, t, ease);
  if (d <= 0) return 0;
  return clamp((d - l.minDuration) / Math.max(EPS, l.maxDuration - l.minDuration), 0, 1);
}

export function releaseFromCountdown(k: KartState, events: KartEvent[], t: Tuning = liveTuning): void {
  if (k.mode !== 'countdown') return;
  k.mode = 'ground';
  k.timeToGo = 0;
  emit(k, events, 'go');
  const hold = Math.max(k.launchCharge, k.launchHold ?? 0);
  const ease = k.cls.launchEase ?? 0;
  const q = launchQuality(hold, t, ease);
  if (q < 0) {
    k.stallTime = t.launch.stallDuration;
    emit(k, events, 'stall', k.stallTime);
  } else {
    const dur = launchDuration(hold, t, ease);
    if (dur > 0) {
      emit(k, events, 'launch', q, 0, 'launch');
      applyBoost(k, dur, 'launch', events, 0, t);
    }
  }
  k.launchCharge = -1;
  k.launchHold = 0;
}

export function setClass(k: KartState, speedScale: number, mods: Partial<ClassMods> = {}): void {
  k.speedScale = speedScale;
  k.cls = { ...defaultClassMods(), ...mods };
}

// ---------------------------------------------------------------- recovery and hits

export type RespawnResolver = (k: KartState, from: Vec3, world: KartWorld) => Pose;
/** Optional race-layer override for choosing respawn poses. */
let respawnResolver: RespawnResolver | null = null;
export function setRespawnResolver(fn: RespawnResolver | null): void {
  respawnResolver = fn;
}
let knockObservers: readonly KartMove[] = [];
export function setKnockObservers(m: readonly KartMove[]): void {
  knockObservers = m;
}

export function startRecovery(k: KartState, world: KartWorld, events: KartEvent[], t: Tuning = liveTuning, to?: Pose): void {
  if (k.mode === 'recover' || k.mode === 'countdown') return;
  endDrift(k, events, false, t);
  endBoost(k, events);
  const from = k.mode === 'ground' ? k.pos : k.lastSafe;
  k.recoverTo = { ...(to ?? (respawnResolver ? respawnResolver(k, from, world) : world.respawn(from.x, from.y, from.z))) };
  k.recoverFrom = { ...k.pos };
  k.mode = 'recover';
  k.recoverTime = 0;
  k.coins = Math.max(0, k.coins - t.coins.recoverLoss);
  clearMotion(k);
  emit(k, events, 'recoverStart', t.recovery.duration);
}

export function clearMotion(k: KartState): void {
  k.speed = 0;
  k.yawRate = 0;
  k.vel = { x: 0, y: 0, z: 0 };
  k.knock = { x: 0, y: 0, z: 0 };
  k.hopping = false;
  k.hopHeight = k.hopVel = 0;
  k.driftIntent = 0;
  k.driftArmed = false;
  k.trickActive = false;
  k.trickWindow = 0;
  k.trickBuffer = 0;
  k.rampLaunch = -1;
  k.trickPhase = 0;
  k.trickTime = 0;
  k.airTime = 0;
  k.stuckTime = 0;
  k.wallTime = 0;
  k.knockTime = 0;
  k.knockFloor = 0;
  delete k.fallFromY;
  k.draftCharge = 0;
  k.drafting = false;
  k.onWater = false;
  k.ext = {};
  k.fastCharge = false;
  k.boostDecay = 0;
  k.recoverWindow = 0;
  k.recoverPress = 0;
  clearFlightTricks(k);
}

function clearFlightTricks(k: KartState): void {
  k.trickFlight = 0;
  k.trickPay = 0;
  k.trickKick = 0;
  k.flightGravity = 1;
}

export function placeKart(k: KartState, pose: Pose, speed = 0): void {
  clearMotion(k);
  k.mode = 'ground';
  k.pos = { x: pose.x, y: pose.y, z: pose.z };
  k.heading = pose.heading;
  k.lastSafe = { ...pose };
  k.speed = speed;
  k.driftDir = 0;
  k.charge = 0;
  k.driftLevel = 0;
  k.chargeFrac = 0;
  k.slipAngle = 0;
  k.up = { x: 0, y: 1, z: 0 };
  syncVel(k, 0);
}

// recoverPress: 1 = throttle was let go and may be pressed again, 2 = pressed in time.
function stepRecovery(k: KartState, input: KartInput, ctx: StepCtx): void {
  const r = ctx.t.recovery;
  k.recoverTime += ctx.dt;
  const left = r.duration - k.recoverTime;
  if (input.throttle < 0.5) {
    if (k.recoverPress !== 2) k.recoverPress = 1;
  } else if (k.recoverPress === 1) k.recoverPress = left <= r.boostWindow * 0.67 + EPS ? 2 : 0;
  const u = clamp(k.recoverTime / r.duration, 0, 1);
  const to = k.recoverTo;
  // First 40%: lift where we are. Then cut to above the respawn point and lower in.
  if (u < 0.4) {
    k.pos.y = k.recoverFrom.y + r.carryHeight * (u / 0.4);
  } else {
    const v = (u - 0.4) / 0.6;
    const e = 1 - (1 - v) * (1 - v);
    k.pos.x = to.x;
    k.pos.z = to.z;
    k.pos.y = to.y + r.carryHeight * (1 - e);
    k.heading = to.heading;
    k.ghostTime = r.ghostSeconds;
  }
  k.vel = { x: 0, y: 0, z: 0 };
  if (u >= 1) {
    const press = k.recoverPress ?? 0;
    placeKart(k, to, r.respawnSpeedFrac * baseTopSpeed(k, ctx.t));
    k.ghostTime = r.ghostSeconds;
    emit(k, ctx.events, 'respawn');
    if (press === 2) applyBoost(k, r.boostDuration, 'launch', ctx.events, 0, ctx.t);
    else if (r.boostDuration > 0) {
      k.recoverPress = press;
      k.recoverWindow = r.boostWindow * 0.33 + EPS;
    }
  }
}

export interface KnockOptions {
  /** Fraction of current speed the kart slows to (default 0). */
  speedFrac?: number;
  /** Coins lost (default tuning.coins.recoverLoss). */
  coinsLost?: number;
}

/** The part of the recovery boost window after touchdown. */
function recoverTiming(k: KartState, input: KartInput, ctx: StepCtx): void {
  if (!k.recoverWindow) return;
  k.recoverWindow = Math.max(0, k.recoverWindow - ctx.dt);
  if (input.throttle < 0.5) k.recoverPress = 1;
  else if (k.recoverPress === 1) {
    applyBoost(k, ctx.t.recovery.boostDuration, 'launch', ctx.events, 0, ctx.t);
    k.recoverWindow = 0;
  }
  if (k.recoverWindow === 0) k.recoverPress = 0;
}

/**
 * Spin the kart out (items, hazards). Ignored while invulnerable or ghosted.
 * Ends gliding, rail grinding and wall riding; the kart then falls ballistically.
 */
export function knockKart(k: KartState, seconds: number, events: KartEvent[], t: Tuning = liveTuning, o: KnockOptions = {}): boolean {
  if (k.invulnTime > 0 || k.ghostTime > 0 || k.mode === 'recover' || k.mode === 'countdown') return false;
  endDrift(k, events, false, t);
  endBoost(k, events);
  for (const m of knockObservers) m.onKnock?.(k, events, t);
  if (k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall') k.groundDist = Math.max(k.groundDist, 0.5);
  k.hopping = false;
  k.hopHeight = k.hopVel = 0;
  k.driftIntent = 0;
  k.driftArmed = false;
  k.trickActive = false;
  k.trickWindow = 0;
  k.trickPhase = 0;
  k.ext = {};
  k.mode = 'knocked';
  k.knockTime = seconds;
  k.knockFloor = Math.max(0, k.speed) * clamp(o.speedFrac ?? 0, 0, 1);
  k.coins = Math.max(0, k.coins - (o.coinsLost ?? t.coins.recoverLoss));
  emit(k, events, 'knocked', seconds);
  return true;
}

// ---------------------------------------------------------------- step

export function syncVel(k: KartState, vy: number): void {
  k.vel.x = -Math.sin(k.heading) * k.speed + k.knock.x;
  k.vel.z = -Math.cos(k.heading) * k.speed + k.knock.z;
  k.vel.y = vy;
}

export function setMode(k: KartState, mode: KartMode): void {
  k.mode = mode;
}

export function stepKart(
  k: KartState,
  rawInput: KartInput,
  world: KartWorld,
  events: KartEvent[],
  t: Tuning = liveTuning,
  moves: readonly KartMove[] = [],
): void {
  const dt = SIM_DT;
  const ctx: StepCtx = { world, events, t, dt };
  k.tick++;
  let input = rawInput;

  if (k.mode === 'countdown') {
    let hold = k.launchHold ?? 0;
    if (input.throttle > 0.5) {
      // Callers release on the tick timeToGo reaches 0 without stepping it, so a fresh press counts it now.
      const ahead = Math.max(0, k.timeToGo - dt);
      hold += k.launchCharge < 0 ? 2 * dt : dt;
      // Report what this hold will have grown to by GO, in the units launchQuality expects.
      k.launchCharge = hold + ahead;
    } else {
      hold = Math.max(0, hold - t.launch.releaseDrain * dt);
      k.launchCharge = -1;
    }
    k.launchHold = hold;
    k.steer = damp(k.steer, input.steer, 10, dt);
    finish(k, rawInput);
    return;
  }
  if (k.mode === 'recover') {
    stepRecovery(k, input, ctx);
    finish(k, rawInput);
    return;
  }

  // timers
  k.stallTime = Math.max(0, k.stallTime - dt);
  k.ghostTime = Math.max(0, k.ghostTime - dt);
  k.invulnTime = Math.max(0, k.invulnTime - dt);
  k.bumpCooldown = Math.max(0, k.bumpCooldown - dt);
  k.landImpact = damp(k.landImpact, 0, 6, dt);
  if (k.boosts?.length) syncBoosts(k);
  if (k.boostTime > 0) {
    const src = k.boostSource;
    const lvl = k.boostLevel;
    const change = tickBoosts(k, dt);
    if (k.boostRampLeft) k.boostRampLeft = Math.max(0, k.boostRampLeft - dt);
    if (change !== 0) {
      if (change > 0) emit(k, events, 'boostEnd', 0, lvl, src);
      else endBoost(k, events);
      k.boostRampLeft = 0;
      // -1: size the decay to the excess speed on the next step.
      if (src !== 'coin') k.boostDecay = -1;
    }
  }

  if (input.recover && !k.prevRecover && k.ghostTime <= 0) {
    startRecovery(k, world, events, t);
    finish(k, rawInput);
    return;
  }

  let speedMul = 1;
  let steerMul = 1;
  if (moves.length && k.mode !== 'knocked') {
    for (const m of moves) if (m.filter) input = m.filter(k, input, ctx);
    for (const m of moves) {
      if (m.step && m.step(k, input, ctx)) {
        if (k.mode !== 'air' && (k.trickFlight || k.flightGravity !== 1)) clearFlightTricks(k);
        for (const o of moves) o.after?.(k, input, ctx);
        if (k.pos.y < world.killY) startRecovery(k, world, events, t);
        finish(k, rawInput);
        return;
      }
    }
    for (const m of moves) {
      if (m.speedScale) speedMul *= m.speedScale(k, ctx);
      if (m.steerScale) steerMul *= m.steerScale(k, ctx);
    }
  }
  if (k.mode !== 'ground' && k.mode !== 'air' && k.mode !== 'knocked') k.mode = 'air';

  if (k.ext.moveFlight && (k.trickFlight || k.flightGravity !== 1)) clearFlightTricks(k);
  coreStep(k, input, ctx, speedMul, steerMul);
  for (const m of moves) m.after?.(k, input, ctx);

  const overVoid = k.mode !== 'ground' && k.groundDist > 1e3;
  if (k.pos.y < world.killY || (overVoid && k.pos.y < Math.min(k.lastSafe.y, k.fallFromY ?? k.lastSafe.y) - t.recovery.fallBelowSafe)) {
    startRecovery(k, world, events, t);
  }
  finish(k, rawInput);
}

const STILL: KartInput = { throttle: 0, brake: 0, steer: 0, pitch: 0, drift: false, useItem: false, recover: false };

function finish(k: KartState, input: KartInput): void {
  k.prevDrift = input.drift;
  k.prevRecover = input.recover;
}

function coreStep(k: KartState, input: KartInput, ctx: StepCtx, speedMul: number, steerMul: number): void {
  const { world, events, t, dt } = ctx;
  const knocked = k.mode === 'knocked';
  if (knocked) {
    k.knockTime -= dt;
    input = STILL;
    if (k.knockTime <= 0) {
      k.knockTime = 0;
      k.mode = k.groundDist > 0.05 ? 'air' : 'ground';
    }
  }
  const pressed = input.drift && !k.prevDrift;
  const grounded = k.mode === 'ground' || (k.mode === 'knocked' && k.groundDist <= 0.05);
  recoverTiming(k, input, ctx);
  // Holding brake mid-drift scrubs speed and tightens the arc.
  const driftBraking = k.driftDir !== 0 && input.brake > 0.3 && grounded;
  k.driftBraking = driftBraking;
  const boosting = k.boostTime > 0;
  // Throttle and brake together at low speed pivot on the spot.
  const pivoting = !boosting && grounded && !knocked && k.driftDir === 0 && Math.abs(k.speed) < t.steer.pivotMaxSpeed &&
    input.throttle >= 0.5 && input.brake >= 0.5;
  const throttle = k.stallTime > 0 ? 0 : boosting ? 1 : clamp(input.throttle, 0, 1);
  const brake = boosting ? 0 : clamp(input.brake, 0, 1);
  const target = clamp(input.steer, -1, 1);

  // ---- steering smoothing
  const rising = Math.abs(target) > Math.abs(k.steer) && target * k.steer >= 0;
  k.steer = damp(k.steer, target, (rising ? 1 : 1.4) / Math.max(0.005, t.steer.responseTime), dt);
  if (Math.abs(k.steer - target) < 0.002) k.steer = target;

  // ---- longitudinal
  const top = baseTopSpeed(k, t) * speedMul;
  const real = isBoosting(k);
  const immune = k.invulnTime > 0;
  const offroad = grounded && !immune && isOffroad(k.surface);
  // Only item-type boosts ignore off-road; drift-type boosts merely slow the decay.
  const piercing = real && t.boost.keepOffroadSpeed !== 0 && (ignoresOffroad(k.boostSource) || !!k.boosts?.some((b) => ignoresOffroad(b.source)));
  let cap = top;
  if (grounded) {
    if (!piercing && !(immune && isOffroad(k.surface))) {
      const sf = surfaceSpeed(k.surface, t);
      cap = top * (sf < 1 ? Math.min(1, sf * Math.sqrt(k.stats.traction)) : sf);
    }
  } else if (!boosting && k.mode === 'air' && k.airTime > AIR_CAP_DELAY && !k.ext.moveFlight) {
    cap = top * t.air.speedFactor * (1 - t.air.turnSpeedLoss * Math.abs(k.steer));
  }
  const groundCap = cap;
  if (k.driftDir !== 0) cap *= t.drift.speedFactor * (1 - t.drift.tightSpeedLoss * Math.max(0, k.driftBias));
  else if (grounded) cap *= 1 - t.speed.turnSpeedLoss * Math.pow(Math.abs(k.steer), t.speed.turnSpeedLossPower);
  if (boosting && (!offroad || piercing)) cap = Math.max(cap, top * k.boostMult);
  else if (boosting) cap = Math.max(cap, groundCap);
  const sapped = boosting && offroad && !piercing && k.speed > cap;

  // Timed decay after a boost, sized once from the excess over the cap.
  let decay = k.boostDecay ?? 0;
  if (offroad || k.speed <= cap + 1e-6 ) decay = 0;
  else if (decay < 0) decay = (k.speed - cap) / Math.max(0.05, t.boost.decayTime);
  k.boostDecay = decay;

  if (knocked) {
    k.speed = approach(k.speed, k.knockFloor, t.speed.brakeDecel * 0.8 * dt);
  } else if (driftBraking) {
    k.speed = approach(k.speed, 0, t.drift.brakeDecel * clamp(input.brake, 0, 1) * dt);
  } else if (pivoting) {
    k.speed = approach(k.speed, 0, t.speed.brakeDecel * dt);
  } else if (sapped) {
    k.speed = approach(k.speed, cap, t.offroad.decel * (real ? t.offroad.boostDecelScale : 1) * dt);
  } else if (boosting) {
    if (k.speed < cap) {
      let a = k.boostSource === 'launch' ? t.boost.launchAccel : t.boost.accel;
      if (k.boostRamp === -1) {
        k.boostRamp = Math.max(1, (cap - k.speed) / Math.max(dt, t.boost.rampTime));
        k.boostRampLeft = t.boost.rampTime;
      }
      // Coin kicks and late catch-up keep the fixed rate.
      if (real && (k.boostRampLeft ?? 0) > 0) a = k.boostRamp ?? a;
      k.speed = Math.min(cap, k.speed + a * dt);
    } else {
      k.boostRamp = 0;
      k.speed = approach(k.speed, cap, (decay || t.speed.overspeedDecel) * dt);
    }
  } else if (k.speed > cap) {
    let over = t.speed.overspeedDecel;
    if (decay > 0) over = decay;
    else if (offroad) over = t.offroad.decel;
    else if (!grounded) over = t.speed.overspeedDecelAir;
    else if (k.speed <= groundCap + 1e-6) over = t.speed.turnSpeedLossRate * top;
    k.speed = approach(k.speed, cap, (over + brake * t.speed.brakeDecel) * dt);
  } else if (!grounded) {
    k.speed = approach(k.speed, 0, t.air.drag * dt);
  } else if (brake > 0 && throttle < 0.5) {
    if (k.speed > 0) k.speed = Math.max(0, k.speed - t.speed.brakeDecel * brake * dt);
    else k.speed = Math.max(-t.speed.reverseSpeed, k.speed - t.speed.reverseAccel * brake * dt);
  } else if (throttle > 0) {
    if (k.speed < 0) k.speed = Math.min(0, k.speed + t.speed.brakeDecel * dt);
    else {
      const goal = cap * throttle;
      if (k.speed < goal) {
        const sp = t.speed;
        const left = Math.max(0, 1 - k.speed / Math.max(1, top));
        // accelMin is the floor in m/s^2 at the standard top speed.
        const a = Math.min(sp.accelMaxRate * top, sp.accelRate * Math.pow(left, sp.accelExponent) * top + (sp.accelMin / sp.topSpeed) * top);
        k.speed = Math.min(goal, k.speed + a * k.stats.accel * dt);
      } else k.speed = approach(k.speed, goal, t.speed.coastDecel * dt);
    }
  } else {
    k.speed = approach(k.speed, 0, t.speed.coastDecel * dt);
  }
  if (grounded && !boosting && !knocked && Math.abs(k.speed) > 1) {
    // Slope: up-vector leans forward on a descent.
    const fx = -Math.sin(k.heading);
    const fz = -Math.cos(k.heading);
    const slope = k.up.x * fx + k.up.z * fz;
    k.speed += 9.81 * slope * t.speed.slopeInfluence * dt;
  }

  const classTop = t.speed.topSpeed * k.speedScale;
  const holdFrac = k.cls.driftMinFrac > 0 ? k.cls.driftMinFrac : t.drift.minSpeedFrac;
  const entryFrac = k.cls.driftMinFrac > 0 ? holdFrac + (t.hop.minDriftSpeedFrac - t.drift.minSpeedFrac) : t.hop.minDriftSpeedFrac;
  const driftEntry = entryFrac * classTop;
  // ---- hop / trick input
  if (pressed) {
    if (k.mode === 'air' && k.trickWindow > 0 && !k.trickActive) {
      beginTrick(k, target, ctx);
    } else if (k.mode === 'air' && k.trickFlight) {
      airTrick(k, input, ctx);
    } else if (k.mode === 'ground') {
      k.trickBuffer = t.trick.earlyWindow;
      if (!k.hopping && k.driftDir === 0) {
        k.hopping = true;
        k.hopTime = 0;
        k.hopVel = t.hop.velocity;
        k.hopHeight = 0;
        k.driftIntent = Math.abs(target) >= t.hop.intentThreshold ? sign(target) : 0;
        if (k.speed > driftEntry) {
          // Small sideways shuffle.
          const lx = -Math.cos(k.heading);
          const lz = Math.sin(k.heading);
          k.knock.x += lx * k.driftIntent * t.hop.sideHop;
          k.knock.z += lz * k.driftIntent * t.hop.sideHop;
        }
        emit(k, events, 'hop', k.speed);
      }
    }
  }
  if (!pressed) k.trickBuffer = Math.max(0, k.trickBuffer - dt);

  if (k.hopping) {
    k.hopTime += dt;
    if (!input.drift) k.driftIntent = 0;
    else if (k.driftIntent === 0 && Math.abs(target) >= t.hop.intentThreshold) k.driftIntent = sign(target);
  } else if (k.mode === 'ground' && k.driftDir === 0 && input.drift && k.driftIntent === 0 && k.driftArmed) {
    if (Math.abs(target) >= t.hop.intentThreshold) k.driftIntent = sign(target);
  }
  if (!input.drift) {
    k.driftIntent = 0;
    k.driftArmed = false;
    if (k.driftDir !== 0) endDrift(k, events, true, t);
  }
  if (k.mode === 'ground' && !k.hopping && k.driftDir === 0 && k.driftIntent !== 0 && k.speed >= driftEntry) {
    startDrift(k, k.driftIntent, events, t);
    k.driftIntent = 0;
    k.driftArmed = false;
  }
  if (k.driftDir !== 0 && (k.speed < holdFrac * classTop || (k.mode === 'air' && k.airTime > t.drift.airGrace))) {
    endDrift(k, events, k.mode === 'air', t);
  }

  // ---- yaw
  let yaw = 0;
  let slip = 0;
  const sp = Math.abs(k.speed);
  // Low speeds are limited by a minimum turning radius.
  const limit = sp / Math.max(0.5, t.steer.minRadius);
  if (k.driftDir !== 0) {
    const d = t.drift;
    k.driftTime += dt;
    const stickIn = target * k.driftDir;
    k.driftBias = damp(k.driftBias, stickIn, d.biasResponse, dt);
    if (Math.abs(k.driftBias - stickIn) < 0.002) k.driftBias = stickIn;
    const settle = clamp(k.driftTime / d.settleTime, 0, 1);
    const pace = Math.pow(clamp(sp / Math.max(1, classTop), 0.2, 2), d.speedExponent);
    yaw = k.driftDir * driftYawRate(k.driftBias, t, k.stats.handling) * pace * (0.55 + 0.45 * settle) * k.cls.yawScale * (k.driftBraking ? 1 + d.brakeYawBonus : 1);
    yaw = clamp(yaw, -limit, limit);
    const b = k.driftBias;
    const slipDeg = b >= 0 ? d.slipNeutralDeg + (d.slipTightDeg - d.slipNeutralDeg) * b : d.slipNeutralDeg + (d.slipNeutralDeg - d.slipWideDeg) * b;
    slip = k.driftDir * slipDeg * DEG;
    // Short hops off bumps keep charging; leaving air grace ends the drift above.
    if (k.mode === 'ground' || k.mode === 'air') updateCharge(k, stickIn, ctx);
  } else if (!grounded) {
    yaw = k.steer * t.air.yawRateDeg * DEG * k.stats.handling;
  } else {
    yaw = k.steer * gripYawAtSpeed(k, t, sp);
    if (pivoting) yaw = k.steer * Math.max(gripYawAtSpeed(k, t, sp), t.steer.pivotYawDeg * DEG);
    else if (k.speed < 0) yaw *= -t.steer.reverseFactor;
    if (k.hopping) {
      yaw *= t.hop.hopSteerFactor;
      if (k.driftIntent !== 0 && k.speed > driftEntry) slip = k.driftIntent * t.drift.slipWideDeg * DEG;
    }
  }
  if (isBoosting(k)) yaw *= t.steer.boostSteerFactor;
  if (k.onOffroad && grounded) yaw *= t.offroad.steerFactor;
  yaw *= steerMul;
  k.yawRate = yaw;
  k.heading = wrapAngle(k.heading + yaw * dt);
  if (k.trickKick) {
    if (grounded) k.trickKick = 0;
    const kick = Math.abs(k.trickKick) < 1e-3 ? k.trickKick : k.trickKick * (1 - Math.exp(-12 * dt));
    k.heading = wrapAngle(k.heading + kick);
    k.trickKick -= kick;
  }

  k.slipAngle = damp(k.slipAngle, slip, k.driftDir !== 0 || k.hopping ? t.drift.slipResponse : t.drift.exitResponse, dt);
  const leanTarget = clamp(yaw / 1.3, -1, 1) * t.steer.leanDeg * DEG;
  k.lean = damp(k.lean, leanTarget, 8, dt);

  // ---- integrate horizontally
  const oldX = k.pos.x;
  const oldY = k.pos.y;
  const oldZ = k.pos.z;
  let vy = k.vel.y;
  k.vel.x = -Math.sin(k.heading) * k.speed + k.knock.x;
  k.vel.z = -Math.cos(k.heading) * k.speed + k.knock.z;
  k.pos.x += k.vel.x * dt;
  k.pos.z += k.vel.z * dt;
  const kd = Math.exp(-t.bump.decay * dt);
  k.knock.x *= kd;
  k.knock.z *= kd;
  if (Math.abs(k.knock.x) + Math.abs(k.knock.z) < 0.01) k.knock.x = k.knock.z = 0;

  // ---- vertical / ground
  const g = world.ground(k.pos.x, k.pos.y - k.hopHeight, k.pos.z, GROUND_MAX_UP, groundBuf);
  const moved = Math.hypot(k.pos.x - oldX, k.pos.z - oldZ);
  let onGround = false;
  if (grounded) {
    const baseY = k.pos.y - k.hopHeight;
    const snap = Math.max(t.air.snapDown, moved * 1.0);
    if (g && baseY - g.y <= snap) {
      onGround = true;
      vy = clamp((g.y - baseY) / dt, -25, 30);
      k.pos.y = g.y;
      touchGround(k, g, ctx);
      if (k.hopping) {
        // Exact parabola, so airtime and apex match the authored values.
        const T = (2 * t.hop.velocity) / t.hop.gravity;
        k.hopVel = t.hop.velocity - t.hop.gravity * k.hopTime;
        k.hopHeight = Math.max(0, k.hopVel * k.hopTime + 0.5 * t.hop.gravity * k.hopTime * k.hopTime);
        if (k.hopTime >= T - 1e-6) {
          k.hopping = false;
          k.hopHeight = k.hopVel = 0;
          k.landImpact = Math.max(k.landImpact, 0.2);
          if (input.drift) k.driftArmed = true;
        }
        k.pos.y += k.hopHeight;
        k.groundDist = k.hopHeight;
      }
    } else {
      k.pos.y = oldY;
      takeOff(k, input, ctx, world);
      vy = k.vel.y;
      k.groundDist = g ? k.pos.y - g.y : 1e4;
    }
  } else {
    vy = Math.max(-t.air.maxFall, vy - t.air.gravity * (k.flightGravity ?? 1) * dt);
    k.pos.y += vy * dt;
    k.airTime += dt;
    if (k.trickWindow > 0) k.trickWindow = Math.max(0, k.trickWindow - dt);
    if (k.trickActive) {
      k.trickTime += dt;
      const ph = k.trickTime / t.trick.animDuration;
      k.trickPhase = ph < 1 ? ph : 0;
    }
    if (g && k.pos.y <= g.y) {
      const impact = Math.max(0, -vy);
      k.pos.y = g.y;
      land(k, impact, input, ctx);
      touchGround(k, g, ctx);
      onGround = true;
      vy = 0;
    } else k.groundDist = g ? k.pos.y - g.y : 1e4;
  }

  const tx = onGround && g ? g.normal.x : 0;
  const ty = onGround && g ? g.normal.y : 1;
  const tz = onGround && g ? g.normal.z : 0;
  const rate = onGround ? 14 : 2.5;
  const ux = damp(k.up.x, tx, rate, dt);
  const uy = damp(k.up.y, ty, rate, dt);
  const uz = damp(k.up.z, tz, rate, dt);
  const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  k.up.x = ux / ul;
  k.up.y = uy / ul;
  k.up.z = uz / ul;

  const wasTouching = k.wallTime > 0;
  const hitWall = collideWalls(k, ctx);
  const actual = Math.sqrt((k.pos.x - oldX) ** 2 + (k.pos.z - oldZ) ** 2);
  if (hitWall && wasTouching && Math.abs(k.speed) > 0.5 && actual < 0.5 * Math.abs(k.speed) * dt) {
    // Wedged in a corner or pinned head-on: bleed off speed the kart cannot use.
    k.speed = approach(k.speed, (Math.sign(k.speed) * actual) / dt, 50 * dt);
  }
  syncVel(k, vy);

  if (k.mode === 'ground' && !k.hopping) {
    k.safeTimer -= dt;
    if (k.safeTimer <= 0 && !k.onOffroad && k.rampLaunch < 0) {
      k.safeTimer = t.recovery.safeInterval;
      k.lastSafe = { x: k.pos.x, y: k.pos.y, z: k.pos.z, heading: k.heading };
    }
    if (input.throttle > 0.5 && !pivoting && actual / dt < t.recovery.stuckSpeed && k.stallTime <= 0) {
      k.stuckTime += dt;
      if (k.stuckTime > t.recovery.stuckSeconds) startRecovery(k, world, events, t);
    } else k.stuckTime = Math.max(0, k.stuckTime - dt * 2);
  }
}

const GROUND_MAX_UP = 0.8;
/** Brief skips over bumps keep full speed. */
const AIR_CAP_DELAY = 0.1;

function touchGround(k: KartState, g: GroundHit, ctx: StepCtx): void {
  k.groundDist = 0;
  k.airTime = 0;
  if (g.surface !== k.surface) {
    k.surface = g.surface;
    emit(k, ctx.events, 'surface', surfaceSpeed(g.surface, ctx.t));
  }
  k.onOffroad = isOffroad(g.surface);
  k.onWater = g.surface === 'water';
  k.rampLaunch = g.ramp ? g.launch : -1;
}

function takeOff(k: KartState, input: KartInput, ctx: StepCtx, below: KartWorld | null = ctx.world): void {
  const { t, events } = ctx;
  // Ballistic vertical speed from the slope under the kart.
  const fx = -Math.sin(k.heading);
  const fz = -Math.cos(k.heading);
  const rise = -(k.up.x * fx + k.up.z * fz) / Math.max(0.3, k.up.y);
  let vy = clamp(rise * k.speed, -15, 25);
  const fromRamp = k.rampLaunch >= 0;
  clearFlightTricks(k);
  const gs = Math.max(0.1, k.cls.gravityScale ?? 1);
  if (fromRamp && k.speed >= t.air.minLaunchSpeed) {
    // Land where a standard-class kart would. Class gravity applies only to flights compensated
    // here, so jumps driven by move modules are untouched. The glide move undoes the plain
    // level-ground compensation itself.
    const glide = k.surface === 'glidePad' || k.ext.tvGlideArm !== undefined;
    const gsFly = glide ? 1 : gs;
    k.flightGravity = gsFly;
    const sc = k.speedScale;
    const fixed = k.rampLaunch > 0;
    const vy0 = fixed ? k.rampLaunch : vy / sc;
    if (sc === 1 && gsFly === 1) vy = vy0;
    else if (fixed || vy > 0) {
      // Same flight on level ground: distance ~ v * vy / g.
      vy = (vy0 * gsFly) / sc;
      // With a drop below the landing zone, solve for the launch that keeps that distance.
      const g = t.air.gravity;
      if (below && g > 0 && !glide) {
        const T0 = standardFlight(k, k.speed / sc, vy0, g, below);
        // Never turn a launch into a plunge on very deep drops.
        if (T0) vy = Math.max(0.1, (0.5 * g * gsFly * T0.time) / sc - (T0.drop * sc) / T0.time);
      }
    }
    if (vy > 0) vy *= k.cls.launchScale;
  }
  vy += k.hopVel > 0 ? k.hopVel : 0;
  k.vel.y = vy;
  k.hopping = false;
  k.hopHeight = k.hopVel = 0;
  k.airTime = 0;
  k.onOffroad = false;
  k.onWater = false;
  k.rampLaunch = -1;
  if (k.mode !== 'knocked') k.mode = 'air';
  k.trickTime = 0;
  k.trickActive = false;
  k.trickPhase = 0;
  const gsFly = k.flightGravity ?? 1;
  const expected = fromRamp ? predictAirtime(k, vy, t.air.gravity * gsFly, ctx.world) : 0;
  const eligible = fromRamp && k.mode === 'air' && k.speed >= t.air.minLaunchSpeed &&
    k.speed >= t.trick.minSpeedFrac * t.speed.topSpeed * k.speedScale && expected >= t.trick.minAirTime - EPS;
  k.trickFlight = eligible ? 1 : 0;
  k.trickWindow = eligible ? t.trick.window : 0;
  emit(k, events, 'takeoff', vy, fromRamp ? 1 : 0);
  if (eligible && k.trickBuffer > 0) beginTrick(k, input.steer, ctx);
}

/** Flight time and drop of a standard-class jump off this lip, or null if it lands nowhere nearby. */
function standardFlight(k: KartState, speed: number, vy: number, g: number, world: KartWorld): { time: number; drop: number } | null {
  const fx = -Math.sin(k.heading) * speed;
  const fz = -Math.cos(k.heading) * speed;
  let y = k.pos.y;
  const step = 0.05;
  for (let s = step; s < 3.5; s += step) {
    const ny = k.pos.y + vy * s - 0.5 * g * s * s;
    const hit = world.ground(k.pos.x + fx * s, y, k.pos.z + fz * s, GROUND_MAX_UP, predictBuf);
    if (hit && ny <= hit.y) {
      const drop = k.pos.y - hit.y;
      const disc = vy * vy + 2 * g * drop;
      return disc < 0 ? null : { time: (vy + Math.sqrt(disc)) / g, drop };
    }
    y = ny;
  }
  return null;
}

/** Seconds until a flight from here meets the ground, marched in coarse steps; capped past what matters. */
function predictAirtime(k: KartState, vy: number, g: number, world: KartWorld | null): number {
  const fx = -Math.sin(k.heading) * k.speed + k.knock.x;
  const fz = -Math.cos(k.heading) * k.speed + k.knock.z;
  if (!world || g <= 0) return world ? 9 : (2 * vy) / Math.max(g, 1);
  let y = k.pos.y;
  const step = 0.05;
  for (let s = step; s < PREDICT_MAX; s += step) {
    const ny = k.pos.y + vy * s - 0.5 * g * s * s;
    const hit = world.ground(k.pos.x + fx * s, y, k.pos.z + fz * s, GROUND_MAX_UP, predictBuf);
    if (hit && ny <= hit.y) return s - step + (step * (y - hit.y)) / Math.max(1e-6, y - ny);
    y = ny;
  }
  return PREDICT_MAX;
}
const PREDICT_MAX = 1.5;
const predictBuf = makeGroundHit();

function beginTrick(k: KartState, steer: number, ctx: StepCtx): void {
  endDrift(k, ctx.events, true, ctx.t);
  k.trickActive = true;
  k.trickPay = ctx.t.trick.boostDuration;
  k.trickWindow = 0;
  k.trickBuffer = 0;
  k.trickTime = 0;
  k.trickDir = Math.abs(steer) > 0.4 ? sign(steer) : 0;
  k.driftIntent = 0;
  k.driftArmed = false;
  const gs = k.flightGravity ?? 1;
  k.vel.y = Math.max(k.vel.y, 0) + (ctx.t.trick.hopBoost * gs) / k.speedScale;
  emit(k, ctx.events, 'trick', k.trickDir);
}

/** Tricks after the lip window: the first pays a smaller boost, later ones only steer. */
function airTrick(k: KartState, input: KartInput, ctx: StepCtx): void {
  const tr = ctx.t.trick;
  const steer = clamp(input.steer, -1, 1);
  const remaining = predictAirtime(k, k.vel.y, ctx.t.air.gravity * (k.flightGravity ?? 1), ctx.world);
  // Pressing this close to touchdown buffers a drift on landing instead.
  if (remaining < 0.12) return;
  if (!k.trickActive) {
    endDrift(k, ctx.events, true, ctx.t);
    k.trickActive = true;
    k.trickPay = tr.airBoostDuration;
    k.trickTime = 0;
    k.trickDir = Math.abs(steer) > 0.4 ? sign(steer) : 0;
    k.driftIntent = 0;
    k.driftArmed = false;
    emit(k, ctx.events, 'trick', k.trickDir, 1);
    return;
  }
  if (k.trickTime < tr.extraCooldown - EPS) return;
  k.trickTime = 0;
  k.trickPhase = 0;
  k.trickDir = Math.abs(steer) > 0.4 ? sign(steer) : 0;
  if (k.trickDir !== 0) k.trickKick = (k.trickKick ?? 0) + k.trickDir * tr.extraYawDeg * DEG;
  else k.vel.y -= sign(Math.abs(input.pitch) > 0.4 ? input.pitch : 0) * tr.extraPitchKick * (k.flightGravity ?? 1) / k.speedScale;
  emit(k, ctx.events, 'trick', k.trickDir, 2);
}

function land(k: KartState, impact: number, input: KartInput, ctx: StepCtx): void {
  const { t, events } = ctx;
  if (k.mode === 'air') k.mode = 'ground';
  k.landImpact = clamp(impact / t.air.landImpactRef, 0.1, 1);
  if (t.air.hardLandSpeedLoss > 0) k.speed *= 1 - t.air.hardLandSpeedLoss * k.landImpact;
  if (k.airTime > 0.08) emit(k, events, 'land', impact, k.trickActive ? 1 : 0);
  if (k.trickActive && k.airTime >= t.trick.minAirTime - EPS) applyBoost(k, k.trickPay || t.trick.boostDuration, 'trick', events, 0, t);
  clearFlightTricks(k);
  const wasTrick = k.trickActive;
  k.trickActive = false;
  k.trickWindow = 0;
  k.trickPhase = 0;
  k.trickTime = 0;
  k.airTime = 0;
  // After a trick, only a deliberate direction carries into a drift.
  if (input.drift && k.driftDir === 0 && (!wasTrick || Math.abs(input.steer) >= t.hop.intentThreshold)) {
    k.driftArmed = true;
    if (Math.abs(input.steer) >= t.hop.intentThreshold && k.driftIntent === 0) k.driftIntent = sign(input.steer);
  }
}

function collideWalls(k: KartState, ctx: StepCtx): boolean {
  const { t, world, events, dt } = ctx;
  const w = t.wall;
  let touching = false;
  for (let pass = 0; pass < 2; pass++) {
    const n = world.walls(k.pos.x, k.pos.y, k.pos.z, w.radius, wallBuf);
    if (n === 0) break;
    touching = true;
    // Resolve the deepest contact first, then re-query.
    let h = wallBuf[0];
    for (let i = 1; i < n; i++) if (wallBuf[i].depth > h.depth) h = wallBuf[i];
    const nx = h.nx;
    const nz = h.nz;
    k.pos.x += nx * (h.depth + 1e-3);
    k.pos.z += nz * (h.depth + 1e-3);

    const kn = k.knock.x * nx + k.knock.z * nz;
    if (kn < 0) {
      k.knock.x -= nx * kn;
      k.knock.z -= nz * kn;
    }
    const dirSign = k.speed >= 0 ? 1 : -1;
    const fx = -Math.sin(k.heading) * dirSign;
    const fz = -Math.cos(k.heading) * dirSign;
    const into = -(fx * nx + fz * nz); // 0 = parallel, 1 = head on
    if (into <= 0) continue;
    const sp = Math.abs(k.speed);
    const impact = sp * into;

    // Tangent along the wall in the direction of travel.
    const along = fz * nx - fx * nz;
    const angle = Math.asin(clamp(into, 0, 1)) / DEG;
    let side = along < 0 ? -1 : 1;
    if (dirSign > 0 && angle >= w.trackAlignAngleDeg && world.probe) {
      // On steep hits, slide the way the track runs.
      const p = world.probe(k.pos.x, k.pos.y, k.pos.z);
      if (p) {
        const fwd = -Math.cos(p.heading) * nx + Math.sin(p.heading) * nz;
        if (Math.abs(fwd) > 0.2) side = fwd < 0 ? -1 : 1;
      }
    }
    const tx = -nz * side;
    const tz = nx * side;
    const fresh = k.wallTime <= 0;
    if (fresh) {
      const u = clamp((angle - w.glanceAngleDeg) / Math.max(1, w.headOnAngleDeg - w.glanceAngleDeg), 0, 1);
      // Flat loss in the glancing zone, eased in over the first few degrees; lossPower 2 gives an S-curve.
      const shape = u < 0.5 ? 0.5 * Math.pow(2 * u, w.lossPower) : 1 - 0.5 * Math.pow(2 - 2 * u, w.lossPower);
      const loss = w.glanceLoss * Math.min(1, angle / 8) + (w.headOnLoss - w.glanceLoss) * shape;
      k.speed *= 1 - clamp(loss, 0, 0.95);
      const bounce = Math.min(w.maxBounce, impact * w.bounce);
      k.knock.x += nx * bounce;
      k.knock.z += nz * bounce;
      if (impact > w.eventSpeed) emit(k, events, 'wall', impact);
      const impactStd = impact / Math.max(0.1, k.speedScale);
      if (impactStd > w.coinLossSpeed && angle >= w.driftAwardAngleDeg) endBoost(k, events);
      if (impactStd > w.coinLossSpeed) k.coins = Math.max(0, k.coins - t.coins.wallLoss);
      // Medium hits cash in the earned boost; heavy ones forfeit it.
      if (impactStd > w.driftCancelSpeed && angle >= w.driftCancelAngleDeg) endDrift(k, events, angle < w.driftAwardAngleDeg, t);
    } else {
      k.speed = approach(k.speed, 0, w.scrapeDecel * (0.5 + 4 * into) * dt);
    }
    if (angle <= w.alignMaxAngleDeg || !fresh) {
      const goal = dirSign > 0 ? headingOf(tx, tz) : headingOf(-tx, -tz);
      const diff = wrapAngle(goal - k.heading);
      const maxTurn = w.alignDegPerSec * DEG * dt * (angle > w.alignMaxAngleDeg ? 0.5 : 1);
      const turn = clamp(diff, -maxTurn, maxTurn);
      k.heading = wrapAngle(k.heading + turn);
    } else {
      const goal = dirSign > 0 ? headingOf(tx, tz) : headingOf(-tx, -tz);
      k.heading = wrapAngle(k.heading + clamp(wrapAngle(goal - k.heading), -0.25, 0.25));
    }
    k.wallTime = 0.15;
    if (n === 1) break;
  }
  if (!touching) k.wallTime = Math.max(0, k.wallTime - dt);
  return touching;
}

const solid = (k: KartState) => k.mode !== 'recover' && k.mode !== 'countdown' && k.ghostTime <= 0;

/** Mass grows with speed and while boosting. */
export function effectiveMass(k: KartState, t: Tuning = liveTuning): number {
  const b = t.bump;
  const f = clamp(Math.abs(k.speed) / Math.max(1, t.speed.topSpeed * k.speedScale), 0, 1);
  return k.stats.mass * (b.lowSpeedMass + (1 - b.lowSpeedMass) * f) * (isBoosting(k) ? b.boostMassBonus : 1) * (k.invulnTime > 0 ? 4 : 1);
}

function contactLimit(a: KartState, c: KartState, t: Tuning): number {
  let lim = Infinity;
  for (const m of knockObservers) if (m.contact) lim = Math.min(lim, m.contact(a, c, t));
  return lim;
}

/** Resolve contacts between every pair of karts, in array order. */
export function collideKarts(karts: KartState[], events: KartEvent[], t: Tuning = liveTuning, room?: ShoveRoom): void {
  const b = t.bump;
  const minD = b.radius * 2;
  for (let i = 0; i < karts.length; i++) {
    const a = karts[i];
    if (!solid(a)) continue;
    for (let j = i + 1; j < karts.length; j++) {
      const c = karts[j];
      if (!solid(c)) continue;
      let dx = c.pos.x - a.pos.x;
      let dz = c.pos.z - a.pos.z;
      if (Math.abs(dx) >= minD || Math.abs(dz) >= minD || Math.abs(a.pos.y - c.pos.y) > 1.3) continue;
      let d = Math.sqrt(dx * dx + dz * dz);
      if (d >= minD) continue;
      const lim = knockObservers.length ? contactLimit(a, c, t) : Infinity;
      if (lim < 0) continue;
      if (d < 1e-4) {
        dx = 1;
        dz = 0;
        d = 1;
      }
      const nx = dx / d;
      const nz = dz / d;
      const ma = effectiveMass(a, t);
      const mc = effectiveMass(c, t);
      const wa = mc / (ma + mc);
      const wc = ma / (ma + mc);
      const pen = Math.min(lim, minD - Math.min(d, minD));
      a.pos.x -= nx * pen * wa;
      a.pos.z -= nz * pen * wa;
      c.pos.x += nx * pen * wc;
      c.pos.z += nz * pen * wc;

      const closing = Math.max(0, (a.vel.x - c.vel.x) * nx + (a.vel.z - c.vel.z) * nz);
      if (a.invulnTime > 0 && c.invulnTime <= 0 && c.mode !== 'knocked') knockKart(c, b.knockDuration, events, t);
      if (c.invulnTime > 0 && a.invulnTime <= 0 && a.mode !== 'knocked') knockKart(a, b.knockDuration, events, t);

      // Front-to-back share of the contact.
      const afx = -Math.sin(a.heading);
      const afz = -Math.cos(a.heading);
      const along = afx * nx + afz * nz;
      if (closing > 0) {
        const sameWay = Math.cos(a.heading - c.heading);
        if (Math.abs(along) > 0.6 && sameWay > 0.3) {
          const back = along > 0 ? a : c;
          const front = along > 0 ? c : a;
          const transfer = Math.min(Math.max(0, back.speed - front.speed), closing) * b.rearSpeedTransfer;
          back.speed -= transfer;
          front.speed += transfer / 2;
        } else if (sameWay <= 0.3) {
          // Head-on or crossing: each kart loses the share of its speed aimed into the other.
          const hit = (q: KartState, sx: number, sz: number, wgt: number) => {
            const s = q.speed >= 0 ? 1 : -1;
            const into = (-Math.sin(q.heading) * sx - Math.cos(q.heading) * sz) * s;
            if (into > 0) q.speed *= 1 - clamp(into * wgt * 1.2, 0, 0.8);
          };
          if (a.bumpCooldown <= 0 || c.bumpCooldown <= 0) {
            hit(a, nx, nz, wa);
            hit(c, -nx, -nz, wc);
          }
        }
      }
      if (a.bumpCooldown > 0 && c.bumpCooldown > 0) continue;
      // Relative separation speed, shared by mass.
      const push = contactPush(closing, a, c, nx, nz, wa, wc, b, room);
      a.knock.x = -nx * push * wa;
      a.knock.z = -nz * push * wa;
      c.knock.x = nx * push * wc;
      c.knock.z = nz * push * wc;
      a.bumpCooldown = b.cooldown;
      c.bumpCooldown = b.cooldown;
      emit(a, events, 'bump', closing, c.id);
      emit(c, events, 'bump', closing, a.id);
    }
  }
}

/**
 * Send a grounded kart into the air with upward speed `vy` (m/s, at standard class).
 * `ramp` applies class compensation and opens the trick window. Pass `world` to also allow for the drop ahead.
 */
export function launchKart(k: KartState, vy: number, events: KartEvent[], t: Tuning = liveTuning, ramp = true, input: KartInput = STILL, world?: KartWorld): void {
  if (k.mode !== 'ground' || vy <= 0) return;
  ramp = ramp && k.speed >= t.air.minLaunchSpeed;
  k.rampLaunch = ramp ? vy : -1;
  const ctx: StepCtx = { world: null as unknown as KartWorld, events, t, dt: SIM_DT };
  takeOff(k, input, ctx, world ?? null);
  if (!ramp) {
    k.vel.y = vy;
    events[events.length - 1].value = vy;
  }
  k.pos.y += k.vel.y * SIM_DT;
  k.groundDist = k.vel.y * SIM_DT;
}
