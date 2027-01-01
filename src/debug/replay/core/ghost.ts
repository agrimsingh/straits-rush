/**
 * Ghosts: one kart's sampled run for time trials. Pure, synchronous, physics-independent.
 *
 *   const rec = new GhostRecorder();
 *   rec.record(sim, 0);                               // once per tick (e.g. in a hook's lateStep)
 *   localStorage.setItem(key, serializeGhost(rec.finish()));
 *
 *   const ghost = deserializeGhost(text);             // throws ReplayFormatError on bad data
 *   const pose = sampleGhost(ghost, sim.status.clock);
 *   const behind = ghostTimeDelta(ghost, kart.progress.distance, sim.status.clock);
 *
 * Times are seconds on the race clock (0 = green light). Progress is kart.progress.distance in metres.
 */
import type { SimApi } from '../../../sim/sim';
import { check, FORMAT_VERSION, fromBase64, isInt, isNum, isObj, isStr, KIND_GHOST, open, seal, toBase64, Writer } from './codec';
import { ReplayTimeline } from './playback';
import { CutDetector, emptyPose, PoseTrackBuilder, readTrack, samplePose, timeAtProgress, writeTrack, type PoseSource, type PoseTrack, type SampledPose } from './pose';
import type { Replay } from './replay';

export interface GhostInfo {
  track: string;
  /** TrackDef.version when recorded; compare to invalidate stale ghosts. */
  trackVersion?: string;
  name?: string; racerId?: string; kartId?: string; speedClass?: string;
  laps?: number;
  /** Official time in seconds. Defaults to the recorded duration. */
  finishTime?: number;
  lapTimes?: number[];
  /** Caller's JSON extras (keep small). */
  meta?: Record<string, any>;
}
export interface Ghost extends GhostInfo {
  version: number;
  duration: number;
  finishTime: number;
  samples: PoseTrack;
}

const PREFIX = 'g1.';
const MAX_HZ = 60, MAX_SECONDS = 1800, MAX_INFO = 8192, MAX_TEXT = 4e6;
const STRINGS = ['trackVersion', 'name', 'racerId', 'kartId', 'speedClass'] as const;

const ms = (v: number) => Math.round(v * 1000);

function makeGhost(info: GhostInfo, samples: PoseTrack): Ghost {
  const g: Ghost = { version: FORMAT_VERSION, track: String(info.track ?? '').slice(0, 200), duration: samples.duration, finishTime: ms(info.finishTime ?? samples.duration) / 1000, samples };
  for (const k of STRINGS) if (info[k] !== undefined && info[k] !== null) g[k] = String(info[k]).slice(0, 200);
  if (info.laps !== undefined && Number.isFinite(info.laps)) g.laps = Math.max(0, Math.min(1000, Math.round(info.laps)));
  if (info.lapTimes?.length) g.lapTimes = info.lapTimes.filter(Number.isFinite).slice(0, 200).map((v) => ms(v) / 1000);
  if (info.meta) g.meta = JSON.parse(JSON.stringify(info.meta));
  return g;
}

const TAIL = 1e4; // tail fraction resolution
const span = (hz: number, n: number, tail: number) => (n <= 1 ? 0 : (n - 2 + (tail ? tail / TAIL : 1)) / hz);

export class GhostRecorder {
  readonly info: GhostInfo;
  readonly hz: number;
  private b: PoseTrackBuilder;
  private cut = new CutDetector();
  private lastT = -Infinity;
  private tail: PoseSource | null = null;
  private stopped = false;

  constructor(info: Partial<GhostInfo> = {}, o: { hz?: number } = {}) {
    this.info = { track: '', ...info };
    this.hz = Math.max(2, Math.min(MAX_HZ, Math.round(o.hz ?? 10)));
    this.b = new PoseTrackBuilder(1 / this.hz, 'ghost');
  }
  get duration() { return Math.max(0, this.lastT); }
  get empty() { return this.b.length === 0; }

  /** Feed one observation. Call every tick, or at least `hz` times a second. Observations before 0 are ignored. */
  push(t: number, k: PoseSource) {
    if (this.stopped || !(t >= 0) || t <= this.lastT || t > MAX_SECONDS) return;
    this.cut.watch(k.pos, this.b.length ? t - this.lastT : 0);
    this.lastT = t;
    while (this.b.length <= t * this.hz + 1e-4) this.b.push(span(this.hz, this.b.length + 1, 0), k, this.cut.take());
    // Copied so later mutation of the source can't alter an off-grid final sample.
    this.tail = Math.round((t * this.hz - (this.b.length - 1)) * TAIL) >= 20
      ? { pos: { ...k.pos }, heading: k.heading, mode: k.mode, airborne: k.airborne, trick: k.trick,
          drift: { ...k.drift }, boost: { time: k.boost?.time }, progress: { distance: k.progress?.distance } }
      : null;
  }

  /** Feed from a running sim. Waits out the countdown and stops once the kart finishes. */
  record(sim: SimApi, kart = 0) {
    const k = sim.karts[kart], phase = sim.status.phase;
    if (!k || this.stopped || phase === 'countdown' || phase === 'intro') return;
    const i = this.info;
    if (!i.track) i.track = sim.track.def.id;
    i.trackVersion ??= sim.track.def.version;
    i.name ??= k.name; i.racerId ??= k.racerId; i.kartId ??= k.kartId;
    i.speedClass ??= sim.config.speedClass; i.laps ??= sim.status.laps;
    this.push(sim.status.clock, k);
    i.lapTimes = k.progress.lapTimes;
    if (k.progress.finished) { i.finishTime ??= k.progress.finishTime ?? undefined; this.stopped = true; }
  }

  finish(info: Partial<GhostInfo> = {}): Ghost {
    if (!this.b.length) throw new Error('ghost has no samples');
    if (!this.tail) return makeGhost({ ...this.info, ...info }, this.b.build());
    const q = Math.min(TAIL - 1, Math.round((this.lastT * this.hz - (this.b.length - 1)) * TAIL));
    return makeGhost({ ...this.info, ...info }, this.b.buildWith(span(this.hz, this.b.length + 1, q), this.tail, this.cut.jumped));
  }
}

export function encodeGhost(g: Ghost): Uint8Array {
  const { samples, version: _v, duration: _d, finishTime, ...info } = g;
  const hz = Math.round(1 / samples.dt), w = new Writer();
  const frac = Math.round((samples.duration * hz - (samples.n - 2)) * TAIL);
  w.uint(hz); w.uint(samples.n); w.uint(samples.n > 1 && frac > 0 && frac < TAIL ? frac : 0);
  w.uint(Math.max(0, Math.min(MAX_SECONDS * 2000, ms(finishTime))));
  const head = JSON.stringify(info);
  check(head.length <= MAX_INFO, 'ghost info too large');
  w.str(head);
  writeTrack(w, samples);
  return seal(KIND_GHOST, w.done());
}

export function decodeGhost(bytes: Uint8Array): Ghost {
  check(bytes.length <= MAX_TEXT, 'ghost too large');
  const r = open(bytes, KIND_GHOST);
  const hz = r.uint(MAX_HZ); check(hz >= 2, 'bad ghost rate');
  const n = r.uint(MAX_SECONDS * hz + 1), tail = r.uint(TAIL - 1);
  check(n >= 1 && (n > 1 || !tail), 'bad ghost length');
  const finishTime = r.uint(MAX_SECONDS * 2000) / 1000;
  check(r.peekLength() <= MAX_INFO * 4, 'ghost info too large');
  const info = r.json<GhostInfo>();
  check(isObj(info) && isStr(info.track, 200), 'bad ghost info');
  for (const k of STRINGS) check(info[k] === undefined || isStr(info[k], 200), `bad ghost ${k}`);
  check(info.laps === undefined || isInt(info.laps, 0, 1000), 'bad ghost laps');
  check(info.lapTimes === undefined || (Array.isArray(info.lapTimes) && info.lapTimes.length <= 200 && info.lapTimes.every((v) => isNum(v))), 'bad ghost lap times');
  check(info.meta === undefined || isObj(info.meta), 'bad ghost meta');
  const samples = readTrack(r, 1 / hz, span(hz, n, tail), n);
  check(samples.n === n, 'bad ghost length');
  r.finish();
  return makeGhost({ ...info, finishTime }, samples);
}

/** Compact URL-safe text for localStorage. */
export const serializeGhost = (g: Ghost) => PREFIX + toBase64(encodeGhost(g));

/** Parse and validate. Throws ReplayFormatError. */
export function deserializeGhost(text: string | Uint8Array | ArrayBuffer): Ghost {
  if (typeof text === 'string') {
    check(text.length <= MAX_TEXT, 'ghost too large');
    const t = text.trim();
    check(t.startsWith(PREFIX), 'not a ghost');
    return decodeGhost(fromBase64(t.slice(PREFIX.length)));
  }
  check(text instanceof Uint8Array || text instanceof ArrayBuffer, 'not a ghost');
  return decodeGhost(text instanceof Uint8Array ? text : new Uint8Array(text));
}
/** Like deserializeGhost but returns null on invalid data. */
export function tryDeserializeGhost(text: string | null | undefined): Ghost | null {
  if (!text) return null;
  try { return deserializeGhost(text); } catch { return null; }
}

/** Whether a ghost was recorded on this version of this track. */
export const ghostMatches = (g: Ghost, def: { id: string; version?: string }) => g.track === def.id && (g.trackVersion ?? '') === (def.version ?? '');

/** Interpolated pose at race-clock time t, clamped to the recorded range. */
export const sampleGhost = (g: Ghost, t: number, out?: SampledPose): SampledPose => samplePose(g.samples, t, out);

/** When the ghost first reached `progress` metres, or null if it never did. */
export const ghostTimeAt = (g: Ghost, progress: number): number | null => timeAtProgress(g.samples, progress);

/**
 * Your time minus the ghost's at the same progress, in seconds:
 * positive = you are behind, negative = ahead. null beyond the ghost's furthest progress.
 */
export function ghostTimeDelta(g: Ghost, progress: number, t: number): number | null {
  const at = ghostTimeAt(g, progress);
  return at === null ? null : t - at;
}

/** Cut one kart's run out of a full replay. */
export function ghostFromReplay(r: Replay, kart = 0, info: Partial<GhostInfo> = {}, hz = 10): Ghost {
  const k = r.karts[kart]; check(k, `replay has no kart ${kart}`);
  const tl = new ReplayTimeline(r), rec = new GhostRecorder({ track: r.track, trackVersion: r.trackVersion, name: k.name, racerId: k.racerId, kartId: k.kartId, speedClass: r.config.speedClass, laps: r.config.laps }, { hz });
  const done = r.changes.find((c) => c.kart === kart && c.key === 'finish' && typeof c.value === 'number');
  const end = done ? done.tick : r.ticks, p = emptyPose(), step = Math.max(1, Math.floor(r.hz / 60));
  const feed = (tick: number) => {
    samplePose(r.poses[kart], tick / r.hz, p);
    rec.push((tick - tl.goTick) / r.hz, { pos: p.pos, heading: p.heading, mode: p.mode, airborne: !p.grounded, trick: p.trick,
      drift: { active: p.drifting, hopping: p.hopping, dir: p.driftDir, level: p.driftLevel, angle: p.driftAngle },
      boost: { time: p.boosting ? 1 : 0 }, progress: { distance: p.progress } });
  };
  for (let t = tl.goTick; t < end; t += step) feed(t);
  feed(end);
  return rec.finish({ ...(done ? { finishTime: done.value } : {}), ...info });
}
