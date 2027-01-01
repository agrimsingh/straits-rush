/** Replay format, recorder and pose-based playback. Pure: runs in Node and the browser. */
import type { TimedSimEvent } from '../../../sim/events';
import type { RaceSim, ResolvedRaceConfig } from '../../../sim/sim';
import type { Pose } from '../../../sim/trackTypes';
import { SIM_DT, SIM_HZ, type ControllerKind, type KartState } from '../../../sim/types';
import { check, FORMAT_VERSION, fromBase64, isInt, isNum, isObj, isStr, KIND_REPLAY, open, Reader, seal, toBase64, Writer } from './codec';
import { readEvents, writeEvents } from './eventlog';
import { HASH_VERSION, hashSim, hex } from './hash';
import { copyInput, pushInput, quantizeInput, readInputs, writeInputs, type InputStream } from './inputs';
import { CutDetector, PoseTrackBuilder, readTrack, samplePose, writeTrack, type PoseTrack } from './pose';

export const MAX_REPLAY_TICKS = SIM_HZ * 3600;
const MAX_REPLAY_KARTS = 32;

export interface ReplayKart {
  name: string; racerId: string; kartId: string;
  /** Controller kind and switches in effect when recording began (after app setup such as autoplay). */
  kind: ControllerKind; assist: boolean; autoplay?: boolean;
}
/** Outside interference between ticks, replayed before `tick` runs. */
export type ReplayAction =
  | { tick: number; kart: number; type: 'teleport'; pose: Pose }
  | { tick: number; kart: number; type: 'assist'; on: boolean };
/** Slow-changing per-kart and race state for the HUD. `kart` -1 addresses race status. */
export interface ReplayChange { tick: number; kart: number; key: string; value: any }

export interface Replay {
  version: number;
  hz: number;
  track: string;
  trackVersion?: string;
  config: ResolvedRaceConfig;
  hooks: string[];
  karts: ReplayKart[];
  ticks: number;
  /** Seconds. */
  duration: number;
  meta: Record<string, any>;
  inputs: InputStream[];
  actions: ReplayAction[];
  /** 32-bit state hashes at ticks 0, hashEvery, ... and at the final tick. */
  hashEvery: number;
  hashVersion?: number;
  hashes: Uint32Array;
  /** Low byte of the state hash at every tick, when recorded. */
  fine: Uint8Array | null;
  poseEvery: number;
  poses: PoseTrack[];
  changes: ReplayChange[];
  events: TimedSimEvent[];
}

// ---------------- recorder ----------------
export interface RecordOptions {
  /** Ticks between full hashes (default 60). */
  hashEvery?: number;
  /** Also keep one check byte per tick so desyncs resolve to the exact tick (default true, 7 KB/min). */
  fineHashes?: boolean;
  /** Ticks between pose samples (default 12 = 10 Hz). */
  poseEvery?: number;
  /** Snap recorded axes to 1/1024 before the sim sees them. Saves space for analog input; alters the live input slightly. */
  quantize?: boolean;
  events?: boolean;
  meta?: Record<string, any>;
  /** Karts whose sim.inputs are captured. Default: those with kind 'player'. Forced inputs are always captured. */
  inputKarts?: number[];
}

type Prec = [string, (k: KartState) => any];
const KART_KEYS: Prec[] = [
  ['coins', (k) => k.coins], ['lap', (k) => k.progress.lap], ['place', (k) => k.progress.place],
  ['finish', (k) => (k.progress.finished ? k.progress.finishTime ?? 0 : null)],
  ['surface', (k) => k.surface], ['route', (k) => k.route], ['offroad', (k) => Math.round((k.offroad || 0) * 4) / 4],
  ['boost', (k) => (k.boost.time > 0 ? `${k.boost.source}|${Math.round(k.boost.power * 100) / 100}|${k.boost.level ?? 0}` : '')],
  ['item0', (k) => (k.items[0] ? `${k.items[0].id}|${k.items[0].count}` : '')],
  ['item1', (k) => (k.items[1] ? `${k.items[1].id}|${k.items[1].count}` : '')],
  ['held', (k) => k.heldItem ?? ''],
  ['effects', (k) => (k.effects.length ? k.effects.map((e) => e.kind).join('|') : '')],
];

const round = (_: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 + 0 : v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/**
 * Captures a race from tick 0. Use `ReplayRecorder.attach(sim)` to intercept stepping automatically,
 * or bracket each tick yourself with `before()` / `after()`.
 */
export class ReplayRecorder {
  private hashEvery: number; private poseEvery: number;
  private streams = new Map<number, InputStream>();
  private captured: Set<number>;
  private builders: PoseTrackBuilder[];
  private cuts: CutDetector[];
  private hashes: number[] = [];
  private fine: number[] | null;
  private events: TimedSimEvent[] = [];
  private actions: ReplayAction[] = [];
  private changes: ReplayChange[] = [];
  private last: Map<string, any>[];
  private lastStatus = new Map<string, any>();
  private assist: boolean[];
  private head: Omit<Replay, 'ticks' | 'duration' | 'inputs' | 'actions' | 'hashes' | 'fine' | 'poses' | 'changes' | 'events'>;
  private stepping = false;
  private lastHash = 0;
  private undo: (() => void)[] = [];
  ticks = 0;
  active = true;

  constructor(readonly sim: RaceSim, private o: RecordOptions = {}) {
    if (sim.tick !== 0) throw new Error('recording must start at tick 0');
    this.hashEvery = Math.max(1, Math.round(o.hashEvery ?? 60));
    this.poseEvery = Math.max(1, Math.round(o.poseEvery ?? 12));
    this.fine = o.fineHashes === false ? null : [];
    this.captured = new Set(o.inputKarts ?? sim.karts.filter((k) => k.kind === 'player').map((k) => k.id));
    this.builders = sim.karts.map(() => new PoseTrackBuilder(this.poseEvery / SIM_HZ));
    this.cuts = sim.karts.map(() => new CutDetector());
    this.last = sim.karts.map(() => new Map());
    this.assist = sim.karts.map((k) => !!k.assist);
    this.head = {
      version: FORMAT_VERSION, hz: SIM_HZ, track: sim.track.def.id, trackVersion: sim.track.def.version,
      config: clone(sim.config), hooks: sim.hooks.map((h) => h.id),
      karts: sim.karts.map((k) => ({ name: k.name, racerId: k.racerId, kartId: k.kartId, kind: k.kind, assist: !!k.assist, ...(k.ext?.autoplay ? { autoplay: true } : {}) })),
      meta: clone(o.meta ?? {}), hashEvery: this.hashEvery, hashVersion: HASH_VERSION, poseEvery: this.poseEvery,
    };
    if (this.head.trackVersion === undefined) delete this.head.trackVersion;
    if (o.events !== false) this.undo.push(sim.on((e) => { if (this.active) this.events.push(e); }));
    this.observe();
  }

  /** Intercepts sim.step and outside sim.teleport calls on this instance. */
  static attach(sim: RaceSim, o: RecordOptions = {}): ReplayRecorder {
    const rec = new ReplayRecorder(sim, o);
    const step = sim.step, teleport = sim.teleport;
    const myStep = (n = 1) => {
      for (let i = 0; i < n; i++) {
        if (!rec.active) { step.call(sim, n - i); return; }
        rec.before(); rec.stepping = true;
        try { step.call(sim, 1); } finally { rec.stepping = false; }
        rec.after();
      }
    };
    const myTele = (id: number, pose: Pose) => {
      if (rec.active && !rec.stepping && sim.karts[id]) rec.actions.push({ tick: rec.ticks, kart: id, type: 'teleport', pose: clone(pose) });
      teleport.call(sim, id, pose);
    };
    sim.step = myStep; sim.teleport = myTele;
    // If someone wrapped the wrapper, the inactive one stays in the chain as a pass-through.
    rec.undo.push(() => { if (sim.step === myStep) sim.step = step; if (sim.teleport === myTele) sim.teleport = teleport; });
    return rec;
  }

  /** Call just before each tick. */
  before() {
    const sim = this.sim;
    for (const k of sim.karts) {
      if (!!k.assist !== this.assist[k.id]) { this.assist[k.id] = !!k.assist; this.actions.push({ tick: this.ticks, kart: k.id, type: 'assist', on: !!k.assist }); }
      const forced = sim.forced.size ? sim.forced.get(k.id) : undefined;
      const own = this.captured.has(k.id);
      let s = this.streams.get(k.id);
      if (!own && !forced && !s) continue;
      if (!s) this.streams.set(k.id, (s = { kart: k.id, changes: [] }));
      if (forced) {
        if (this.o.quantize) { const q = quantizeInput({ ...forced }); sim.forced.set(k.id, q); pushInput(s, this.ticks, copyInput(q, copyInput(sim.inputs[k.id])), true); }
        else pushInput(s, this.ticks, copyInput(forced, copyInput(sim.inputs[k.id])), true);
      } else if (own) {
        if (this.o.quantize) quantizeInput(sim.inputs[k.id]);
        pushInput(s, this.ticks, sim.inputs[k.id], false);
      } else pushInput(s, this.ticks, null, true);
    }
  }

  /** Call just after each tick. */
  after() {
    this.ticks++;
    for (const k of this.sim.karts) this.assist[k.id] = !!k.assist;
    this.observe();
    if (this.ticks >= MAX_REPLAY_TICKS) this.finish();
  }

  private diff(m: Map<string, any>, kart: number, key: string, value: any) {
    value ??= null;
    if (m.has(key) && m.get(key) === value) return;
    m.set(key, value); this.changes.push({ tick: this.ticks, kart, key, value });
  }

  private observe() {
    const sim = this.sim, t = this.ticks, full = t % this.hashEvery === 0;
    this.lastHash = this.fine || full ? hashSim(sim) : -1;
    if (full) this.hashes.push(this.lastHash);
    this.fine?.push(this.lastHash & 255);
    const st = sim.status;
    const phase = `${st.phase}|${st.laps}`;
    if (this.lastStatus.get('status') !== phase) {
      this.lastStatus.set('status', phase);
      this.changes.push({ tick: t, kart: -1, key: 'status', value: { phase: st.phase, laps: st.laps, clock: st.clock, countdown: st.countdown } });
    }
    const sample = t % this.poseEvery === 0;
    for (const k of sim.karts) {
      const c = this.cuts[k.id];
      c.watch(k.pos, SIM_DT);
      // Slow state is checked at 30 Hz, enough for a HUD.
      if (sample || t % 4 === 0) for (const [key, get] of KART_KEYS) this.diff(this.last[k.id], k.id, key, get(k));
      if (sample) this.builders[k.id].push(t / SIM_HZ, k, c.take());
    }
  }

  private done: Replay | null = null;

  /** Stop recording and return the result. */
  finish(): Replay {
    if (this.done) return this.done;
    this.done = this.snapshot();
    this.active = false;
    for (const u of this.undo.splice(0)) u();
    return this.done;
  }

  /** What has been recorded so far, without interrupting the recording. */
  snapshot(): Replay {
    if (this.done) return this.done;
    const t = this.ticks, sim = this.sim;
    const hashes = [...this.hashes];
    if (t % this.hashEvery) hashes.push(this.lastHash >= 0 ? this.lastHash : hashSim(sim));
    const poses = this.builders.map((b, i) => (t % this.poseEvery ? b.buildWith(t / SIM_HZ, sim.karts[i], this.cuts[i].jumped) : b.build()));
    return {
      ...clone(this.head), ticks: t, duration: t / SIM_HZ,
      inputs: clone([...this.streams.values()].filter((s) => s.changes.length) as InputStream[]).sort((a, b) => a.kart - b.kart),
      // An action logged after the last tick has not influenced any recorded state.
      actions: clone(this.actions.filter((a) => a.tick < t)),
      hashes: Uint32Array.from(hashes), fine: this.fine ? Uint8Array.from(this.fine) : null,
      poses, changes: clone(this.changes),
      events: this.events.filter((e) => e.tick < t).map((e) => packEvent(e.tick, cleanEvent(e), SIM_HZ)),
    };
  }
}

function cleanEvent(e: Record<string, any>) {
  const { tick: _t, time: _m, ...rest } = e;
  try { return JSON.parse(JSON.stringify(rest, round)); } catch { return { type: e.type, ...(typeof e.kart === 'number' ? { kart: e.kart } : {}) }; }
}
const packEvent = (tick: number, rest: object, hz: number) => ({ ...rest, tick, time: tick / hz }) as unknown as TimedSimEvent;

// ---------------- encoding ----------------
const C = { head: 1, inputs: 2, hashes: 3, fine: 4, poses: 5, changes: 6, events: 7, actions: 8 } as const;
export const hashCount = (ticks: number, every: number) => Math.ceil(ticks / every) + 1;

function chunk(w: Writer, id: number, fill: (s: Writer) => void, sizes?: Record<string, number>) {
  const s = new Writer(); fill(s);
  w.uint(id); w.blob(s.buf.subarray(0, s.len));
  if (sizes) sizes[Object.keys(C).find((k) => (C as any)[k] === id)!] = s.len;
}

export function encodeReplay(r: Replay, sizes?: Record<string, number>): Uint8Array {
  const w = new Writer();
  const { inputs, actions, hashes, fine, poses, changes, events, duration: _d, ...head } = r;
  chunk(w, C.head, (s) => s.json(head), sizes);
  chunk(w, C.inputs, (s) => writeInputs(s, inputs), sizes);
  chunk(w, C.hashes, (s) => { for (const h of hashes) s.u32(h); }, sizes);
  if (fine) chunk(w, C.fine, (s) => s.bytes(fine), sizes);
  chunk(w, C.poses, (s) => { for (const p of poses) writeTrack(s, p); }, sizes);
  chunk(w, C.actions, (s) => s.json(actions), sizes);
  // Interned strings keep repetitive HUD changes small.
  chunk(w, C.changes, (s) => {
    const table = new Map<string, number>(), body = new Writer();
    const id = (v: string) => { let i = table.get(v); if (i === undefined) table.set(v, (i = table.size)); return i; };
    let t = 0;
    for (const c of changes) { body.uint(c.tick - t); t = c.tick; body.uint(c.kart + 1); body.uint(id(c.key)); body.uint(id(JSON.stringify(c.value))); }
    s.uint(changes.length); s.json([...table.keys()]); s.bytes(body.done());
  }, sizes);
  chunk(w, C.events, (s) => writeEvents(s, events.map((e) => ({ tick: e.tick, body: cleanEvent(e) }))), sizes);
  return seal(KIND_REPLAY, w.done());
}

const isV3 = (v: any) => isObj(v) && isNum(v.x) && isNum(v.y) && isNum(v.z);

export function decodeReplay(data: Uint8Array | ArrayBuffer | string): Replay {
  const bytes = typeof data === 'string' ? fromBase64(data.trim()) : data instanceof Uint8Array ? data : new Uint8Array(data);
  const rd = open(bytes, KIND_REPLAY);
  const parts = new Map<number, Reader>();
  while (rd.left) parts.set(rd.uint(), rd.sub());
  const part = (id: number) => { const p = parts.get(id); check(p, `replay lacks section ${id}`); return p; };
  const h = part(C.head).json();
  check(isObj(h) && h.version === FORMAT_VERSION, 'bad replay header');
  check(isInt(h.ticks, 0, MAX_REPLAY_TICKS) && isInt(h.hz, 1, 1000), 'bad replay length');
  check(isStr(h.track) && isObj(h.config) && isObj(h.config.options) && (isStr(h.config.seed) || isNum(h.config.seed)), 'bad replay config');
  check(Array.isArray(h.karts) && h.karts.length <= MAX_REPLAY_KARTS, 'bad replay karts');
  for (const k of h.karts) check(isObj(k) && isStr(k.name) && isStr(k.racerId) && isStr(k.kartId) && isStr(k.kind), 'bad replay kart');
  check((h.hashVersion === undefined || isInt(h.hashVersion, 1, HASH_VERSION)) && isInt(h.hashEvery, 1, 1e6) && isInt(h.poseEvery, 1, 1e4), 'bad replay intervals');
  const ticks: number = h.ticks, n: number = h.karts.length, duration = ticks / h.hz, maxS = Math.ceil(ticks / h.poseEvery) + 1;

  const inR = part(C.inputs), inputs = readInputs(inR, n, ticks); inR.finish();
  const hr = part(C.hashes), hc = hashCount(ticks, h.hashEvery);
  check(hr.left === hc * 4, 'bad hash count');
  const hashes = Uint32Array.from({ length: hc }, () => hr.u32());
  const fr = parts.get(C.fine);
  const fine = fr ? fr.bytes(fr.left).slice() : null;
  check(!fine || fine.length === ticks + 1, 'bad fine hash count');
  const pr = part(C.poses);
  const poses = h.karts.map(() => readTrack(pr, h.poseEvery / h.hz, duration, maxS)); pr.finish();

  const actions: ReplayAction[] = parts.get(C.actions)?.json() ?? [];
  check(Array.isArray(actions), 'bad actions');
  for (const a of actions) check(isObj(a) && isInt(a.tick, 0, ticks) && isInt(a.kart, 0, n - 1) &&
    (a.type === 'assist' || (a.type === 'teleport' && isObj(a.pose) && isV3(a.pose.pos) && isNum(a.pose.heading))), 'bad action');

  const changes: ReplayChange[] = [];
  const cr = parts.get(C.changes);
  if (cr) {
    const count = cr.uint(cr.left), table = cr.json<string[]>();
    check(Array.isArray(table), 'bad change table');
    const vals = new Map<number, any>();
    let t = 0;
    for (let i = 0; i < count; i++) {
      t += cr.uint(ticks - t);
      const kart = cr.uint(n) - 1, key = table[cr.uint(table.length - 1)], vi = cr.uint(table.length - 1);
      if (!vals.has(vi)) { try { vals.set(vi, JSON.parse(table[vi])); } catch { check(false, 'bad change value'); } }
      changes.push({ tick: t, kart, key: String(key), value: vals.get(vi) });
    }
  }
  const er = parts.get(C.events);
  const events = er ? readEvents(er, ticks).map((e) => packEvent(e.tick, e.body, h.hz)) : [];
  return { ...(h as Replay), hooks: Array.isArray(h.hooks) ? h.hooks : [], meta: isObj(h.meta) ? h.meta : {}, duration, inputs, actions, hashes, fine, poses, changes, events };
}

export const replayToString = (r: Replay) => toBase64(encodeReplay(r));

/** Per-section byte counts of the encoded replay. */
export function replaySizes(r: Replay) { const s: Record<string, number> = {}; const total = encodeReplay(r, s).length; return { total, sections: s }; }

export function describeReplay(r: Replay) {
  const counts: Record<string, number> = {};
  for (const e of r.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
  const { total, sections } = replaySizes(r);
  const lastV = new Map<string, any>();
  for (const c of r.changes) lastV.set(`${c.kart}:${c.key}`, c.value);
  return {
    version: r.version, track: r.track, trackVersion: r.trackVersion, mode: r.config.mode, seed: r.config.seed,
    speedClass: r.config.speedClass, laps: r.config.laps, items: r.config.items, hooks: r.hooks,
    ticks: r.ticks, seconds: +r.duration.toFixed(3), hz: r.hz, poseHz: +(r.hz / r.poseEvery).toFixed(2),
    hashes: r.hashes.length, hashEvery: r.hashEvery, perTickHashes: !!r.fine, finalHash: hex(r.hashes[r.hashes.length - 1]),
    bytes: total, bytesPerMinute: r.duration > 0 ? Math.round((total / r.duration) * 60) : 0, sections,
    actions: r.actions.length, events: r.events.length, eventCounts: counts, meta: r.meta,
    karts: r.karts.map((k, i) => {
      const s = r.inputs.find((q) => q.kart === i), p = r.poses[i];
      return { id: i, ...k, inputChanges: s ? s.changes.length : 0, place: lastV.get(`${i}:place`) ?? null, lap: lastV.get(`${i}:lap`) ?? null,
        finish: lastV.get(`${i}:finish`) ?? null, progress: +samplePose(p, p.duration).progress.toFixed(1) };
    }),
  };
}
