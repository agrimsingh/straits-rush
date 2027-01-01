import profile from './profile.json';
import { defaultClassMods, defaultStats, type BoostSource, type DriftLevel, type KartEvent, type KartEventType, type KartInput, type KartMode, type KartState, type KartStats, type KartWorld, type Pose, type SurfaceKind, type Vec3, type CoinState } from './types';

/** Handling profile of the active controller, measured at startup. */
export type Tuning = typeof profile;
export const DEG = Math.PI / 180;
export const COIN_GONE = 1e9;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const approach = (a: number, b: number, step: number) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
export const defaultTuning = (): Tuning => JSON.parse(JSON.stringify(profile)) as Tuning;
export const tuning: Tuning = defaultTuning();

export interface StepCtx { world: KartWorld; events: KartEvent[]; t: Tuning; dt: number }
/** Per-kart modifiers applied around each physics step. */
export interface KartMove {
  name: string;
  filter?(k: KartState, input: KartInput, ctx: StepCtx): KartInput;
  /** Not supported over the engine controller. */
  step?(k: KartState, input: KartInput, ctx: StepCtx): boolean;
  after?(k: KartState, input: KartInput, ctx: StepCtx): void;
  speedScale?(k: KartState, ctx: StepCtx): number;
  steerScale?(k: KartState, ctx: StepCtx): number;
  /** 1 = normal off-road slowdown, 0 = none. */
  offroadScale?(k: KartState, ctx: StepCtx): number;
  onKnock?(k: KartState, events: KartEvent[], t: Tuning): void;
}
export type KnockKind = 'spinout' | 'tumble';
export interface KnockOptions { speedFrac?: number; coinsLost?: number; kind?: KnockKind; source?: string; by?: number }

export interface KartSession { world: KartWorld; t: Tuning; tick: number; countdownTicks: number; karts: KartState[]; coins: CoinState[]; events: KartEvent[]; prevItem: boolean[]; freeBoost: boolean; coinRespawn: boolean }

/** Operations the engine bridge performs for a bound kart. */
export interface KartBackend {
  t: Tuning;
  boost(k: KartState, duration: number, source: BoostSource, level: DriftLevel, mult: number): void;
  endBoost(k: KartState): void;
  endDrift(k: KartState, award: boolean): void;
  knock(k: KartState, seconds: number, o: KnockOptions): boolean;
  coins(k: KartState, n: number, kick: boolean): void;
  recover(k: KartState, to?: Pose): void;
  place(k: KartState, pose: Pose, speed: number): void;
  top(k: KartState): number;
  /** The controller knocks rivals that touch an invincible kart and reports it as a `knocked` event. */
  readonly contactsByController: boolean;
}
const bound = new WeakMap<KartState, KartBackend>();
export const bindKart = (k: KartState, b: KartBackend) => void bound.set(k, b);
export const contactsByController = (k: KartState) => bound.get(k)?.contactsByController ?? false;
const tun = (k: KartState, t?: Tuning) => t ?? bound.get(k)?.t ?? tuning;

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
    prevDrift: false,
    prevRecover: false,
    stats: { ...stats },
  };
}

export function cloneKart(k: KartState): KartState { return JSON.parse(JSON.stringify(k)) as KartState; }
export function emit(k: KartState, events: KartEvent[], type: KartEventType, value = 0, level = 0, source: BoostSource = 'none'): void {
  events.push({ type, kart: k.id, tick: k.tick, value, level, source, pos: { ...k.pos } });
}

export function boostMultFor(source: BoostSource, t: Tuning = tuning): number {
  const b = t.boost;
  switch (source) {
    case 'none': return 1;
    case 'drift': return b.driftMult;
    case 'launch': return b.launchMult;
    case 'trick': return b.trickMult;
    case 'coin': return b.coinMult;
    case 'pad': return b.padMult;
    case 'item': return b.itemMult;
    default: return b.otherMult;
  }
}
/** `mult` is a speed multiplier such as 1.25, before class compensation. */
export function applyBoost(k: KartState, duration: number, source: BoostSource, events: KartEvent[], level: DriftLevel = 0, t?: Tuning, mult?: number): void {
  if (duration <= 0) return;
  const m = mult ?? boostMultFor(source, tun(k, t));
  const b = bound.get(k);
  if (b) return b.boost(k, duration, source, level, m);
  k.boostMult = Math.max(k.boostTime > 0 ? k.boostMult : 1, m);
  k.boostTime = k.boostTotal = Math.max(k.boostTime, duration);
  k.boostSource = source; k.boostLevel = level;
  emit(k, events, 'boostStart', duration, level, source);
}
export function endBoost(k: KartState, _events?: KartEvent[]): void {
  const b = bound.get(k);
  if (b) return b.endBoost(k);
  k.boostTime = k.boostTotal = 0; k.boostMult = 1; k.boostSource = 'none'; k.boostLevel = 0;
}
export function endDrift(k: KartState, _events?: KartEvent[], award = false, _t?: Tuning): void {
  bound.get(k)?.endDrift(k, award);
  k.driftDir = 0; k.charge = 0; k.driftLevel = 0;
}
export const isBoosting = (k: KartState): boolean => k.boostTime > 0 && k.boostSource !== 'coin';
export function baseTopSpeed(k: KartState, t?: Tuning): number {
  const b = bound.get(k);
  if (b) return b.top(k);
  const u = t ?? tuning;
  return u.speed.topSpeed * k.stats.topSpeed * k.speedScale * (1 + u.coins.speedPerCoin * Math.min(k.coins, u.coins.max));
}
export function surfaceSpeed(s: SurfaceKind, t: Tuning = tuning): number {
  return s === 'grass' ? t.offroad.grassSpeed : s === 'dirt' ? t.offroad.dirtSpeed : s === 'sand' ? t.offroad.sandSpeed : s === 'kerb' ? t.offroad.kerbSpeed : 1;
}
export const isOffroad = (s: SurfaceKind) => s === 'grass' || s === 'dirt' || s === 'sand';
export function addCoins(k: KartState, n: number, _events?: KartEvent[], t?: Tuning): void {
  const b = bound.get(k);
  if (b) return b.coins(k, n, n > 0);
  k.coins = clamp(k.coins + n, 0, tun(k, t).coins.max);
}
export function driftYawRate(bias: number, t: Tuning = tuning): number {
  const d = t.drift;
  return (bias >= 0 ? d.yawNeutralDeg + (d.yawTightDeg - d.yawNeutralDeg) * bias : d.yawNeutralDeg + (d.yawNeutralDeg - d.yawWideDeg) * bias) * DEG;
}
export function launchQuality(lead: number, t: Tuning = tuning): number {
  const l = t.launch;
  if (lead < 0) return 0;
  if (lead > l.stallStart) return -1;
  if (lead > l.earliest || lead < l.latest) return 0;
  return lead >= l.ideal ? 1 - (lead - l.ideal) / (l.earliest - l.ideal) : 1 - (l.ideal - lead) / (l.ideal - l.latest);
}
/** `to` defaults to the race's respawn pose. */
export function startRecovery(k: KartState, _world?: KartWorld, _events?: KartEvent[], _t?: Tuning, to?: Pose): void { bound.get(k)?.recover(k, to); }
export function placeKart(k: KartState, pose: Pose, speed = 0): void {
  const b = bound.get(k);
  if (b) return b.place(k, pose, speed);
  k.pos = { x: pose.x, y: pose.y, z: pose.z }; k.heading = pose.heading; k.speed = speed; k.mode = 'ground'; k.lastSafe = { ...pose };
  syncVel(k, 0);
}
export function knockKart(k: KartState, seconds: number, _events?: KartEvent[], _t?: Tuning, o: KnockOptions = {}): boolean {
  return bound.get(k)?.knock(k, seconds, o) ?? false;
}
export function syncVel(k: KartState, vy: number): void {
  k.vel.x = -Math.sin(k.heading) * k.speed + k.knock.x;
  k.vel.z = -Math.cos(k.heading) * k.speed + k.knock.z;
  k.vel.y = vy;
}
export function hashKarts(karts: readonly KartState[]): string {
  const s = JSON.stringify(karts.map((k) => [k.pos, k.heading, k.speed, k.coins, k.mode]));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export function flatWorld(bounds = Infinity, spawn: Pose = { x: 0, y: 0, z: 0, heading: 0 }): KartWorld {
  return {
    killY: -50,
    ground(_x, _y, _z, _m, out) { out.y = 0; out.normal.x = 0; out.normal.y = 1; out.normal.z = 0; out.surface = 'road'; out.ramp = false; out.launch = 0; return out; },
    walls(x, _y, z, r, out) {
      if (!Number.isFinite(bounds)) return 0;
      let n = 0;
      const push = (nx: number, nz: number, depth: number) => { if (depth > 0 && n < out.length) Object.assign(out[n++], { nx, nz, depth, rideable: false }); };
      push(-1, 0, x + r - bounds); push(1, 0, -(x - r) - bounds); push(0, -1, z + r - bounds); push(0, 1, -(z - r) - bounds);
      return n;
    },
    respawn: () => ({ ...spawn }),
  };
}
export function quantise(i: KartInput): KartInput {
  const q = (v: number) => Math.round(v * 256) / 256;
  return { ...i, throttle: q(i.throttle), brake: q(i.brake), steer: q(i.steer), pitch: q(i.pitch) };
}
export type { KartMode, Vec3 };
