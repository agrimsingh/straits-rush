/** Sampled kart poses on a fixed grid, with interpolation. Independent of the physics that produced them. */
import { wrapAngle, type Vec3 } from '../../../core/math';
import type { DriftLevel, KartState, MoveMode } from '../../../sim/types';
import { check, MAX_Q, readColumn, readRuns, writeColumn, writeRuns, type Reader, Writer } from './codec';

export const MODES: readonly MoveMode[] = ['ground', 'air', 'glide', 'rail', 'wall', 'water', 'respawn'];

export interface SampledPose {
  pos: Vec3;
  /** Derived from neighbouring samples. */
  vel: Vec3;
  up: Vec3;
  heading: number;
  /** Signed forward speed, m/s. */
  speed: number;
  steer: number;
  /** Progress along the race in metres (kart.progress.distance). */
  progress: number;
  mode: MoveMode;
  grounded: boolean;
  drifting: boolean;
  hopping: boolean;
  driftDir: -1 | 0 | 1;
  driftLevel: DriftLevel;
  driftAngle: number;
  boosting: boolean;
  trick: boolean;
  /** True inside a segment that contains a jump (respawn, teleport). */
  cut: boolean;
}

export const emptyPose = (): SampledPose => ({
  pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, heading: 0, speed: 0, steer: 0, progress: 0,
  mode: 'ground', grounded: true, drifting: false, hopping: false, driftDir: 0, driftLevel: 0, driftAngle: 0, boosting: false, trick: false, cut: false,
});

// Flag bits. Append only.
export const F_AIR = 1, F_DRIFT = 2, F_HOP = 4, F_LEFT = 8, F_RIGHT = 16, F_BOOST = 128, F_TRICK = 256, F_CUT = 4096, F_DOWN = 8192;
// level at bits 5-6, mode at bits 9-11.

/** Anything with these fields can be sampled; KartState qualifies. */
export type PoseSource = Pick<KartState, 'pos' | 'heading'> & Partial<Pick<KartState, 'up' | 'speed' | 'steer' | 'mode' | 'airborne' | 'trick'>> & {
  drift?: Partial<KartState['drift']>; boost?: Partial<KartState['boost']>; progress?: Partial<KartState['progress']>;
};

interface ChannelDef { id: number; key: Channel; scale: number; ghostScale: number; order: 1 | 2 }
type Channel = 'x' | 'y' | 'z' | 'h' | 'ux' | 'uz' | 'speed' | 'steer' | 'drift' | 'prog';
/** scale = steps per unit. Ids are permanent. */
const CHANNELS: ChannelDef[] = [
  { id: 1, key: 'x', scale: 50, ghostScale: 32, order: 2 },
  { id: 2, key: 'y', scale: 50, ghostScale: 32, order: 2 },
  { id: 3, key: 'z', scale: 50, ghostScale: 32, order: 2 },
  { id: 4, key: 'h', scale: 400, ghostScale: 200, order: 2 },
  { id: 5, key: 'ux', scale: 200, ghostScale: 0, order: 1 },
  { id: 6, key: 'uz', scale: 200, ghostScale: 0, order: 1 },
  { id: 7, key: 'speed', scale: 4, ghostScale: 0, order: 2 },
  { id: 8, key: 'steer', scale: 16, ghostScale: 0, order: 1 },
  { id: 9, key: 'drift', scale: 64, ghostScale: 32, order: 1 },
  { id: 10, key: 'prog', scale: 10, ghostScale: 10, order: 2 },
];

export interface PoseTrack {
  n: number;
  /** Seconds between samples. */
  dt: number;
  /** Time of the last sample; may fall short of the grid. */
  duration: number;
  /** Quantized integer columns, already on their grid so memory equals the decoded form. */
  cols: Partial<Record<Channel, Float64Array>>;
  scales: Partial<Record<Channel, number>>;
  flags: Uint16Array;
}

const val = (t: PoseTrack, c: Channel, i: number, def = 0) => { const a = t.cols[c]; return a ? a[i] / t.scales[c]! : def; };
export const sampleTime = (t: PoseTrack, i: number) => (i === t.n - 1 ? t.duration : i * t.dt);

export class PoseTrackBuilder {
  private cols = new Map<ChannelDef, number[]>();
  private flags: number[] = [];
  private heading = 0;
  private times: number[] = [];
  constructor(readonly dt: number, private detail: 'full' | 'ghost' = 'full') {
    for (const c of CHANNELS) if (detail === 'full' || c.ghostScale) this.cols.set(c, []);
  }
  get length() { return this.flags.length; }
  private scale(c: ChannelDef) { return this.detail === 'full' ? c.scale : c.ghostScale; }

  push(time: number, k: PoseSource, cut = false, progress = k.progress?.distance ?? 0) {
    const fin = (v: number | undefined, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const h = fin(k.heading, this.heading);
    this.heading = this.flags.length ? this.heading + wrapAngle(h - this.heading) : wrapAngle(h);
    const ux = fin(k.up?.x), uy = fin(k.up?.y, 1), uz = fin(k.up?.z);
    const ul = Math.hypot(ux, uy, uz) || 1;
    const d = k.drift;
    const v: Record<Channel, number> = {
      x: fin(k.pos.x), y: fin(k.pos.y), z: fin(k.pos.z), h: this.heading, ux: ux / ul, uz: uz / ul,
      speed: fin(k.speed), steer: fin(k.steer), drift: fin(d?.angle), prog: fin(progress),
    };
    for (const [c, a] of this.cols) a.push(Math.max(-MAX_Q / 4, Math.min(MAX_Q / 4, Math.round(v[c.key] * this.scale(c)) + 0)));
    const mode = Math.max(0, MODES.indexOf(k.mode ?? 'ground'));
    const air = !!k.airborne || k.mode === 'air' || k.mode === 'glide';
    this.flags.push((air ? F_AIR : 0) | (d?.active ? F_DRIFT : 0) | (d?.hopping ? F_HOP : 0) | (d?.dir === 1 ? F_LEFT : d?.dir === -1 ? F_RIGHT : 0)
      | (((d?.level ?? 0) & 3) << 5) | ((k.boost?.time ?? 0) > 0 ? F_BOOST : 0) | (k.trick ? F_TRICK : 0) | (mode << 9)
      | (cut && this.flags.length ? F_CUT : 0) | (uy < 0 && this.detail === 'full' ? F_DOWN : 0));
    this.times.push(time);
  }

  /** Build with one provisional final sample off the grid. */
  buildWith(time: number, k: PoseSource, cut = false): PoseTrack {
    const h = this.heading;
    this.push(time, k, cut);
    const t = this.build();
    for (const a of this.cols.values()) a.pop();
    this.flags.pop(); this.times.pop(); this.heading = h;
    return t;
  }

  build(): PoseTrack {
    const cols: PoseTrack['cols'] = {}, scales: PoseTrack['scales'] = {};
    for (const [c, a] of this.cols) {
      if (!['x', 'y', 'z', 'h', 'prog'].includes(c.key) && a.every((q) => q === 0)) continue;
      cols[c.key] = Float64Array.from(a); scales[c.key] = this.scale(c);
    }
    return { n: this.flags.length, dt: this.dt, duration: this.times[this.times.length - 1] ?? 0, cols, scales, flags: Uint16Array.from(this.flags) };
  }
}

export const sampleCount = (dt: number, duration: number) => Math.max(1, Math.ceil(duration / dt - 1e-6) + 1);

export function writeTrack(w: Writer, t: PoseTrack) {
  const present = CHANNELS.filter((c) => t.cols[c.key]);
  writeRuns(w, t.flags);
  w.uint(present.length);
  for (const c of present) {
    w.uint(c.id); w.uint(t.scales[c.key]!);
    // Each channel is length-prefixed so older readers can skip newer channels.
    const sub = new Writer(); writeColumn(sub, t.cols[c.key]!, c.order); w.blob(sub.done());
  }
}

export function readTrack(r: Reader, dt: number, duration: number, maxSamples: number): PoseTrack {
  const n = sampleCount(dt, duration);
  check(n <= maxSamples, 'too many samples');
  const t: PoseTrack = { n, dt, duration, cols: {}, scales: {}, flags: readRuns(r, n, 0x3fff) };
  for (let i = 0; i < n; i++) if (((t.flags[i] >> 9) & 7) >= MODES.length) check(false, 'bad move mode');
  const count = r.uint(64);
  for (let i = 0; i < count; i++) {
    const id = r.uint(), scale = r.uint(1e6), sub = r.sub();
    check(scale > 0, 'bad channel scale');
    const c = CHANNELS.find((q) => q.id === id);
    if (!c) continue;
    t.cols[c.key] = readColumn(sub, n); t.scales[c.key] = scale; sub.finish();
  }
  check(t.cols.x && t.cols.y && t.cols.z && t.cols.h, 'pose track lacks position');
  return t;
}

const isCut = (t: PoseTrack, i: number) => i > 0 && i < t.n && (t.flags[i] & F_CUT) !== 0;

function indexAt(t: PoseTrack, time: number) { return Math.max(0, Math.min(t.n - 2, Math.floor(time / t.dt))); }

/** Slope (units/s) of a channel at sample i, using only neighbours on the same continuous run. */
function slope(t: PoseTrack, c: Channel, i: number): number {
  const a = i > 0 && !isCut(t, i) ? i - 1 : i, b = i < t.n - 1 && !isCut(t, i + 1) ? i + 1 : i;
  return a === b ? 0 : (val(t, c, b) - val(t, c, a)) / (sampleTime(t, b) - sampleTime(t, a));
}

/** Catmull-Rom in Hermite form, safe on the uneven last segment. */
function hermite(t: PoseTrack, c: Channel, i: number, u: number, span: number) {
  const p0 = val(t, c, i), p1 = val(t, c, i + 1);
  const m0 = slope(t, c, i) * span, m1 = slope(t, c, i + 1) * span;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
}

/** Sample index at or before `time` and the fraction toward the next. */
export function locate(t: PoseTrack, time: number): { i: number; u: number; span: number } {
  if (t.n < 2) return { i: 0, u: 0, span: 0 };
  const x = time > 0 ? Math.min(time, t.duration) : 0;
  const i = indexAt(t, x), t0 = i * t.dt, span = sampleTime(t, i + 1) - t0;
  return { i, u: span > 0 ? Math.min(1, Math.max(0, (x - t0) / span)) : 1, span };
}

export function samplePose(t: PoseTrack, time: number, out: SampledPose = emptyPose()): SampledPose {
  let { i, u, span } = locate(t, time);
  const cut = isCut(t, i + 1) && u < 1;
  // A jump is never smeared across the map: hold the pre-jump pose until the next sample.
  if (isCut(t, i + 1)) { if (u >= 1) i++; u = 0; }
  const j = i < t.n - 1 && !isCut(t, i + 1) ? i + 1 : i;
  const lin = (c: Channel) => { const a = val(t, c, i); return j === i ? a : a + (val(t, c, j) - a) * u; };
  const sm = (c: Channel) => (j === i || span <= 0 ? val(t, c, i) : hermite(t, c, i, u, span));
  out.pos.x = sm('x'); out.pos.y = sm('y'); out.pos.z = sm('z');
  out.heading = wrapAngle(sm('h'));
  const vel = (c: Channel) => (j === i ? slope(t, c, i) : slope(t, c, i) * (1 - u) + slope(t, c, j) * u);
  out.vel.x = vel('x'); out.vel.y = vel('y'); out.vel.z = vel('z');
  const near = j !== i && u >= 1 - 1e-9 ? j : i;
  const f = t.flags[near];
  const ux = lin('ux'), uz = lin('uz'), uy = Math.sqrt(Math.max(0, 1 - ux * ux - uz * uz)) * (f & F_DOWN ? -1 : 1);
  const ul = Math.hypot(ux, uy, uz) || 1;
  out.up.x = ux / ul; out.up.y = ux === 0 && uz === 0 ? (f & F_DOWN ? -1 : 1) : uy / ul; out.up.z = uz / ul;
  out.speed = t.cols.speed ? lin('speed') : -Math.sin(out.heading) * out.vel.x - Math.cos(out.heading) * out.vel.z;
  out.steer = lin('steer');
  out.driftAngle = lin('drift');
  out.progress = lin('prog');
  out.mode = MODES[(f >> 9) & 7] ?? 'ground';
  out.grounded = !(f & F_AIR); out.drifting = !!(f & F_DRIFT); out.hopping = !!(f & F_HOP);
  out.driftDir = f & F_LEFT ? 1 : f & F_RIGHT ? -1 : 0;
  out.driftLevel = ((f >> 5) & 3) as DriftLevel;
  out.boosting = !!(f & F_BOOST); out.trick = !!(f & F_TRICK); out.cut = cut;
  return out;
}

/** Time at which `progress` was first reached, or null if never reached. Non-monotonic blips are ignored. */
export function timeAtProgress(t: PoseTrack, progress: number): number | null {
  const a = t.cols.prog; if (!a || !Number.isFinite(progress)) return null;
  const top = monotonic(t), p = progress * t.scales.prog!;
  if (p > top[t.n - 1]) return null;
  if (p <= top[0]) return 0;
  // first index whose running max >= p
  let lo = 1, hi = t.n - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (top[m] >= p) hi = m; else lo = m + 1; }
  const t0 = sampleTime(t, lo - 1), t1 = sampleTime(t, lo);
  const p0 = Math.min(a[lo - 1], top[lo - 1]), p1 = a[lo];
  if (isCut(t, lo) || p1 <= p0) return t1;
  return t0 + ((p - p0) / (p1 - p0)) * (t1 - t0);
}
const mono = new WeakMap<PoseTrack, Float64Array>();
function monotonic(t: PoseTrack) {
  let m = mono.get(t);
  if (!m) { m = Float64Array.from(t.cols.prog!); for (let i = 1; i < m.length; i++) if (m[i] < m[i - 1]) m[i] = m[i - 1]; mono.set(t, m); }
  return m;
}

/** Tracks per-tick motion and reports whether a jump happened since the last sample. */
export class CutDetector {
  private x = NaN; private y = 0; private z = 0;
  jumped = false;
  watch(p: Vec3, dt: number) {
    // 250 m/s between two observations is a teleport for any plausible kart.
    if (Math.abs(p.x - this.x) + Math.abs(p.y - this.y) + Math.abs(p.z - this.z) > Math.max(3, 250 * dt)) this.jumped = true;
    this.x = p.x; this.y = p.y; this.z = p.z;
  }
  take() { const j = this.jumped; this.jumped = false; return j; }
}
