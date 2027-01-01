// The only production module in the driving AI that reads kart physics. Assumptions about how a
// kart controller responds live here, so another handling model needs changes in one place.
import { SIM_DT, baseTopSpeed, contactsByController, driftYawRate, isOffroad, neutralInput, surfaceSpeed, type KartMode, type KartState, type SurfaceKind, type Tuning } from '../race/kart';
import type { RacerInput } from '../race/types';

export type { DriftLevel as Level, KartMode } from '../race/kart';

// Local copies of the hot math helpers.
export const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const approach = (a: number, b: number, step: number) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
export const headingOf = (x: number, z: number) => Math.atan2(-x, -z);
export function wrapAngle(a: number): number {
  if (a >= -Math.PI && a < Math.PI) return a;
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export const DT = SIM_DT;

export type DriveInput = RacerInput & { paceCap: number; boostCap: number };
export const newInput = (): DriveInput => ({ ...neutralInput(), itemAim: 0, paceCap: 1, boostCap: 1 });
export function clearInput(o: DriveInput): void {
  o.throttle = 0; o.brake = 0; o.steer = 0; o.pitch = 0; o.drift = false; o.useItem = false; o.recover = false; o.itemAim = 0; o.paceCap = 1; o.boostCap = 1;
}

/** The handling team's own controller reports its internals; other controllers are only probed. */
export const isExact = (k: KartState | undefined) => !!k && contactsByController(k);
export const modeOf = (k: KartState): KartMode => (k.mode === 'air' && k.hopping ? 'ground' : k.mode);
export const isSlowSurface: (s: SurfaceKind) => boolean = isOffroad;
export const surfaceFactor = (s: SurfaceKind, t: Tuning) => surfaceSpeed(s, t);
export const topSpeedOf: (k: KartState, t: Tuning) => number = baseTopSpeed;
export const boosting = (k: KartState) => k.boostTime > 0 && k.boostSource !== 'coin';
export const canTrick = (k: KartState) => k.trickWindow > 0 && !k.trickActive;
export const stalled = (k: KartState) => k.stallTime > 0;

const entryFracOf = (k: KartState | undefined, t: Tuning) => {
  const f = k?.cls?.driftMinFrac ?? 0;
  return f > 0 ? f + t.hop.minDriftSpeedFrac - t.drift.minSpeedFrac : t.hop.minDriftSpeedFrac;
};
export const driftEntry = (k: KartState, t: Tuning, h?: Handling) => t.speed.topSpeed * k.speedScale * (h ? h.entryFrac : entryFracOf(k, t));

const isNativeSvc = (n: NativeHandling | undefined): n is NativeHandling => !!n && typeof n.state === 'function' && !!(n.tuning as { boost?: unknown } | undefined)?.boost;
const isExactNative = (n: NativeHandling | undefined, k: KartState) => { const s = isNativeSvc(n) ? n.state!(k.id) : undefined; return !!s && 'driftDir' in s; };

/** Fields only newer handling builds publish. */
interface NativeKart { cls?: { yawScale?: number; boostGain?: number; driftMinFrac?: number; chargeScale?: number }; stats?: { handling?: number; charge?: number; topSpeed?: number } }
interface NativeDrift { speedExponent?: number; chargeRamp?: number; yawCurve?: [number, number][] | number[]; yawFastDeg?: number; yawKneeDeg?: number }
export interface NativeHandling { tuning?: { drift?: NativeDrift; steer?: { peakYawFrac?: number; lowYawShape?: number } }; state?(id: number): NativeKart | undefined }

/** Monotonic map between drift stick (-1..1) and yaw rate, invertible for any curve shape. */
export class DriftCurve {
  private readonly y: Float64Array;
  private readonly linear: boolean;
  private constructor(private n: number, private up: number, private down: number, private floor: number, knots?: [number, number][], span = 1) {
    this.linear = !knots;
    this.y = new Float64Array(knots ? STEPS + 1 : 0);
    if (!knots) return;
    for (let i = 0; i <= STEPS; i++) {
      const b = (i * 2) / STEPS - 1;
      let j = 1;
      while (j < knots.length - 1 && knots[j][0] < b) j++;
      const [b0, y0] = knots[j - 1], [b1, y1] = knots[j];
      const v = y0 + ((y1 - y0) * clamp((b - b0) / Math.max(1e-6, b1 - b0), 0, 1));
      const w = Math.max(floor, n + (v - n) * span);
      this.y[i] = i ? Math.max(this.y[i - 1], w) : w;
    }
    this.knots = knots;
  }
  private knots?: [number, number][];
  private src?: DriftCurve;

  static of(t: Tuning, x?: NativeDrift): DriftCurve {
    const d = t.drift, n = d.yawNeutralDeg * DEG, tight = d.yawTightDeg * DEG, wide = d.yawWideDeg * DEG;
    let knots: [number, number][] | undefined;
    const raw = x?.yawCurve;
    if (Array.isArray(raw) && raw.length >= 2) {
      knots = raw.map((p, i): [number, number] => (Array.isArray(p) ? [p[0], p[1] * DEG] : [(i * 2) / (raw.length - 1) - 1, p * DEG]));
    } else {
      const knee = x?.yawKneeDeg ?? x?.yawFastDeg;
      if (knee && d.tightChargeThreshold > 0 && d.tightChargeThreshold < 1) knots = [[-1, wide], [0, n], [d.tightChargeThreshold, knee * DEG], [1, tight]];
    }
    knots?.sort((a, b) => a[0] - b[0]);
    const floor = x?.speedExponent !== undefined ? Math.min(wide, 4 * DEG) : -Infinity;
    return new DriftCurve(knots ? knee0(knots) : n, tight - n, n - wide, floor, knots);
  }
  /** Curve whose distance from neutral is scaled by a kart's handling stat. */
  scaled(span: number): DriftCurve {
    const b = this.src ?? this;
    if (span === 1) return b;
    const c = new DriftCurve(b.n, b.up * span, b.down * span, b.floor, b.knots, span);
    c.src = b;
    return c;
  }
  yaw(bias: number): number {
    if (this.linear) return Math.max(this.floor, this.n + (bias >= 0 ? this.up : this.down) * bias);
    const f = ((clamp(bias, -1, 1) + 1) * STEPS) / 2, i = Math.min(STEPS - 1, Math.floor(f));
    return this.y[i] + (this.y[i + 1] - this.y[i]) * (f - i);
  }
  /** Unclamped inverse. */
  bias(yaw: number): number {
    if (this.linear) return (yaw - this.n) / Math.max(1e-3, yaw >= this.n ? this.up : this.down);
    const y = this.y;
    if (yaw <= y[0]) return -1 - (y[0] - yaw) / Math.max(1e-3, y[STEPS / 2] - y[0]);
    if (yaw >= y[STEPS]) return 1 + (yaw - y[STEPS]) / Math.max(1e-3, y[STEPS] - y[STEPS / 2]);
    let a = 0, b = STEPS;
    while (b - a > 1) { const m = (a + b) >> 1; if (y[m] <= yaw) a = m; else b = m; }
    return ((a + (yaw - y[a]) / Math.max(1e-9, y[b] - y[a])) * 2) / STEPS - 1;
  }
}
const STEPS = 64;
function knee0(k: [number, number][]) {
  let j = 1;
  while (j < k.length - 1 && k[j][0] < 0) j++;
  return k[j - 1][1] + ((k[j][1] - k[j - 1][1]) * (0 - k[j - 1][0])) / Math.max(1e-6, k[j][0] - k[j - 1][0]);
}

export const hopStickMin = (t: Tuning) => Math.max(0.4, t.hop.intentThreshold + 0.15);

/** Per-class handling values used for baking. */
export interface Handling {
  t: Tuning;
  exact: boolean;
  curve: DriftCurve;
  yawScale: number;
  speedExponent: number;
  /** Newer builds scale only the span around neutral by the handling stat. */
  spanHandling: boolean;
  gripPeak: number;
  gripShape: number;
  chargeScale: number;
  padGain: number;
  padTime: number;
  itemGain: number;
  top: number;
  scale: number;
  gripYaw: number;
  slowGripYaw: number;
  tightYaw: number;
  neutralYaw: number;
  wideYaw: number;
  hopTime: number;
  thresholds: readonly number[];
  slowRate: number;
  fastStick: number;
  boostDurations: readonly number[];
  driftGain: number;
  entryFrac: number;
  itemBoostTime: number;
  brakeDecel: number;
  canDriftBrake: boolean;
  /** Mean charge rate while holding `yaw` by alternating fast and wide stick. */
  chargeRate(yaw: number): number;
}

export function makeHandling(t: Tuning, top: number, scale: number, sample?: KartState, native?: NativeHandling): Handling {
  const d = t.drift;
  const exact = !sample || isExact(sample) || isExactNative(native, sample);
  const nk = exact && native ? native.state?.(sample?.id ?? 0) : undefined;
  const nd = nk ? native!.tuning?.drift : undefined, ns = nk ? native!.tuning?.steer : undefined;
  const c = nk?.cls ?? sample?.cls;
  const yawScale = c?.yawScale || 1;
  const curve = DriftCurve.of(t, nd);
  const gain = (c?.boostGain ?? 1);
  const chargeScale = nk?.cls?.chargeScale || 1;
  const minFrac = c?.driftMinFrac ?? 0;
  const wideYaw = curve.yaw(-1) * yawScale;
  const fastStick = clamp(d.tightChargeThreshold + 0.05, 0.3, 1);
  const fastYaw = curve.yaw(fastStick) * yawScale;
  const slowRate = clamp(d.chargeSlowRate, 0.1, 1);
  return {
    t, exact, top, scale, wideYaw, fastStick, slowRate, curve, yawScale, chargeScale,
    speedExponent: nd?.speedExponent ?? 0, spanHandling: nd?.speedExponent !== undefined,
    gripPeak: ns?.peakYawFrac ?? 0, gripShape: ns?.lowYawShape ?? 1,
    padGain: Math.max(0, (t.boost.padMult - 1) * gain), padTime: t.boost.padDuration, itemGain: Math.max(0, (t.boost.itemMult - 1) * gain),
    tightYaw: curve.yaw(1) * yawScale,
    neutralYaw: curve.yaw(0) * yawScale,
    gripYaw: t.steer.yawRateDeg * DEG,
    slowGripYaw: Math.max(t.steer.yawRateDeg, t.steer.lowSpeedYawRateDeg) * DEG,
    hopTime: clamp((2 * t.hop.velocity) / Math.max(1, t.hop.gravity), 0, 0.6),
    thresholds: chargeScale === 1 ? d.chargeThresholds : d.chargeThresholds.map((v) => v / chargeScale),
    boostDurations: d.boostDurations,
    driftGain: Math.max(0, (t.boost.driftMult - 1) * gain),
    entryFrac: minFrac > 0 ? minFrac + t.hop.minDriftSpeedFrac - d.minSpeedFrac : t.hop.minDriftSpeedFrac,
    itemBoostTime: t.boost.itemDuration,
    brakeDecel: t.speed.brakeDecel,
    canDriftBrake: exact && d.brakeDecel > 0,
    chargeRate: (yaw) => slowRate + (1 - slowRate) * clamp((yaw - wideYaw) / Math.max(1e-3, fastYaw - wideYaw), 0, 1),
  };
}

/** Key of the handling values that shape baked data. */
export const handlingKey = (h: Handling) =>
  [+h.exact, h.top, h.scale, h.gripYaw, h.tightYaw, h.neutralYaw, h.wideYaw, h.slowRate, h.driftGain, h.entryFrac, h.hopTime, h.fastStick, h.curve.yaw(h.fastStick), h.curve.yaw(-0.5), h.brakeDecel, +h.canDriftBrake, ...h.thresholds, ...h.boostDurations].map((v) => v.toFixed(3)).join(',');

function yawMult(k: KartState, t: Tuning, exact: boolean): number {
  let m = k.stats.handling;
  if (!exact) return m;
  if (boosting(k)) m *= t.steer.boostSteerFactor;
  if (k.onOffroad) m *= t.offroad.steerFactor;
  return m;
}

/** Full-stick grip yaw rate expected now. */
export function gripYawAt(k: KartState, h: Handling): number {
  const t = h.t, sp = Math.abs(k.speed);
  let y = h.gripYaw;
  if (h.exact) {
    const f = sp / Math.max(1, t.speed.topSpeed * (k.speedScale || 1)), lo = t.steer.lowSpeedYawRateDeg;
    if (h.gripPeak > 0) y = (f < h.gripPeak ? lo * Math.max(0.3, 1 - Math.pow(1 - f / h.gripPeak, h.gripShape)) : lo + (t.steer.yawRateDeg - lo) * clamp((f - h.gripPeak) / Math.max(0.01, 1 - h.gripPeak), 0, 1)) * DEG;
    else y = (lo + (t.steer.yawRateDeg - lo) * clamp((f - 0.4) / 0.6, 0, 1)) * DEG;
  }
  return Math.max(0.2, Math.min(y * yawMult(k, t, h.exact), sp / Math.max(0.5, t.steer.minRadius)));
}

export function driftMultAt(k: KartState, h: Handling): number {
  const brake = k.driftBraking ? 1 + h.t.drift.brakeYawBonus : 1;
  if (!h.spanHandling) return yawMult(k, h.t, h.exact) * h.yawScale * brake;
  let m = yawMult(k, h.t, true) / (k.stats.handling || 1);
  m *= Math.pow(clamp(Math.abs(k.speed) / Math.max(1, h.t.speed.topSpeed * k.speedScale), 0.2, 2), h.speedExponent);
  return m * h.yawScale * brake;
}
/** Drift curve for one kart. */
export const curveFor = (k: KartState, h: Handling, native?: NativeHandling) =>
  h.spanHandling ? h.curve.scaled(native?.state?.(k.id)?.stats?.handling ?? k.stats.handling ?? 1) : h.curve;
export const airYaw = (k: KartState, t: Tuning) => t.air.yawRateDeg * DEG * k.stats.handling;
export const driftYaw = (bias: number, t: Tuning) => driftYawRate(bias, t);

/** Inverse of `driftYawRate`, unclamped. */
export function biasForYaw(yaw: number, t: Tuning): number {
  const n = driftYawRate(0, t);
  return yaw >= n ? (yaw - n) / Math.max(1e-3, driftYawRate(1, t) - n) : (yaw - n) / Math.max(1e-3, n - driftYawRate(-1, t));
}

export const nativeOf = (sim: { services?: Record<string, unknown> } | undefined): NativeHandling | undefined => {
  const n = sim?.services?.handling as NativeHandling | undefined;
  return n && isNativeSvc(n) ? n : undefined;
};

export function launchLead(t: Tuning, good: boolean, u: number): number {
  const l = t.launch;
  return good ? l.ideal - (l.ideal - l.latest) * u : Math.max(0, l.latest * 0.5);
}
