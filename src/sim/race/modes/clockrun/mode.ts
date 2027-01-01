// Clock Run session: records the run, plays an echo and files the result.
import { createFallbackController } from '../../../fallback/controller';
import { RaceSim, type KartController, type SimApi, type StepHooks } from '../../../sim';
import type { TrackRuntime } from '../../../trackTypes';
import type { SimEntity } from '../../../types';
import type { Course } from '../../course';
import { controllerFactory, trackHooks, type ControllerFactory } from '../../engine/discover';
import { sharedCourse, trackFromCourse } from '../../engine/track';
import type { Vec3 } from '../../kart';
import { aiHook, itemsHook, raceHook, raceOf, stepRace } from '../../race';
import { forkRng, hashSeed } from '../../rng';
import { CHARACTERS } from '../../roster';
import type { Race, RaceConfig, Racer } from '../../types';
import { getModeStore, type ModeStore } from '../storage';
import { MODES_TUNING } from '../tuning';
import { DeltaTable, echoTime, emptyPose, encodeEcho, sampleEcho, tryDecodeEcho, type Echo, type EchoPose } from './echo';
import { goalsOf, tierFor, type ClockGoals, type GoalTier } from './goals';
import { EchoRecorder } from './recorder';
import { ClockRecords, type RecordKey, type RecordTable, type RunOutcome } from './records';

const C = MODES_TUNING.clock;

/** 'auto' (default) picks your best echo, else the pacer. 'mine' does the same unless options.echoFallback is false. */
export type EchoChoice = 'auto' | 'mine' | 'pacer' | 'off';
export type EchoSource = 'mine' | 'pacer' | 'custom';
export type PacerState = 'none' | 'building' | 'ready' | 'failed';

export interface SplitInfo { index: number; time: number; delta: number | null }
export interface ClockResult {
  time: number; lapTimes: number[]; splits: number[];
  outcome: RunOutcome | null;
  /** Finish gap to the echo raced against, negative when ahead. */
  delta: number | null;
  beatPacer: boolean | null;
  /** Best target tier reached, when a pacer exists. */
  tier?: GoalTier | null;
  echo: string | null;
}

export interface ClockRunOptions {
  echo?: EchoChoice | boolean | string;
  echoFallback?: boolean;
  /** Save this run. Defaults to true for human drivers. */
  record?: boolean;
  store?: ModeStore;
  /** Generate a missing pacer: at once, in slices, or not at all. */
  pacerBuild?: 'now' | 'sliced' | 'never';
}

declare module '../../../events' {
  interface SimEventMap {
    'clock:echo': { source: EchoSource | null; racerId: string; kartId: string; name: string; time: number; entity: number };
    'clock:pacer': { state: PacerState; time: number };
    // The engine overwrites `time` on events, so `at` carries the split or lap time.
    'clock:split': { kart: number; at: number } & SplitInfo;
    'clock:lap': { kart: number; lap: number; time: number; at: number; delta: number | null; best: boolean };
    'clock:echoEvent': { kind: string; pos: Vec3 };
    'clock:echoFinish': { time: number };
    'clock:result': { kart: number; result: ClockResult };
  }
}

/** The track's authored version, or the course's derived one. */
export const trackVersionOf = (course: Course, track: TrackRuntime = course.track!) => track?.def.version ?? course.version;

/** Fingerprint of the handling in use. */
export const handlingVersionOf = (race: Race) => hashSeed(JSON.stringify([race.session.t, race.speedClass.scale, race.speedClass.boostGain])).toString(36);


let runtimeFor: ((t: TrackRuntime) => TrackRuntime) | null = null;
/** Let the app give pacer generation a private track runtime. */
export const setPacerRuntime = (f: ((t: TrackRuntime) => TrackRuntime) | null) => void (runtimeFor = f);

function factoryLike(c: KartController): ControllerFactory {
  const sig = String(c.step);
  const f = controllerFactory();
  if (String(f({}).step) === sig) return f;
  return createFallbackController as ControllerFactory;
}

/** Hooks that live in a course's own folder, such as rail assists. */
function ownHooks(id: string): StepHooks[] {
  try {
    const hooks = import.meta.glob<{ default?: StepHooks | StepHooks[] }>('../../../../tracks/*/*.hook.ts', { eager: true });
    const keys = Object.keys(hooks).sort();
    if (!keys.length) return [];
    const defs = import.meta.glob<{ default?: { id?: string } }>('../../../../tracks/*/track.ts', { eager: true });
    return keys.filter((k) => { const dir = k.slice(0, k.lastIndexOf('/')); return (defs[`${dir}/track.ts`]?.default?.id ?? dir.split('/').pop()) === id; }).flatMap((k) => hooks[k].default ?? []);
  } catch { return []; }
}

/** Incremental generation of a studio pacer by running one AI racer. A failed or clumsy run is tried again. */
export class PacerJob {
  private race: Race;
  private rec: EchoRecorder | null = null;
  result: Echo | null = null;
  done = false;

  private attempt = 0;
  private kept: Echo | null = null;
  private make: (n: number) => Race;

  constructor(course: Course, track: TrackRuntime, classId: Race['speedClass']['id'], laps: number, trackVersion: string, handling: string, ai: RaceConfig['ai'], from: KartController) {
    this.make = (n) => this.build(n, course, track, classId, laps, trackVersion, handling, ai, from);
    this.race = this.make(0);
  }

  private build(n: number, course: Course, track: TrackRuntime, classId: Race['speedClass']['id'], laps: number, trackVersion: string, handling: string, ai: RaceConfig['ai'], from: KartController): Race {
    const ch = forkRng(C.pacerSeed, 'pacer', course.id).pick(CHARACTERS), seed = C.pacerSeed + n * 101;
    this.rec = null;
    const cfg: RaceConfig = {
      course, seed, mode: 'clock_run', classId, tier: 'expert', laps, countdown: 3, pacing: false, coinRespawn: false,
      entrants: [{ character: ch.id, kart: ch.favoredKarts[0], controller: 'ai', skill: n ? C.pacerRetries[n - 1] : C.pacerSkill }],
      items: { enabled: true, rules: { pickups: false }, loadout: ['kopi_x3'] }, ai,
      hooks: {
        init: (r) => { r.config.timeLimit = Math.min(C.maxSeconds, (r.totalDist / r.topSpeed) * 2.5 + 20); },
        afterStep: (r) => {
          const me = r.racers[0];
          if (!this.rec) this.rec = new EchoRecorder(r, me);
          else if (!this.done) this.rec.step();
          if (r.phase !== 'countdown' && me.finished && !this.done) {
            this.result = this.rec.finish({ trackVersion, handlingVersion: handling, assisted: false, pacer: true, name: C.pacerName, stretch: C.pacerStretch });
            this.done = true;
          }
        },
      },
    };
    const e = cfg.entrants![0];
    const engine = { seed, mode: 'timetrial', laps, speedClass: classId, items: true, racers: [{ racerId: e.character, kartId: e.kart, kind: 'ai' as const }], options: { standalone: cfg, pacerJob: true } };
    const sim = new RaceSim(track, factoryLike(from)(engine), [...[raceHook, aiHook, itemsHook].map((h) => ({ ...h, enabled: () => true })), ...(course.track ? [...trackHooks(), ...ownHooks(track.def.id)] : [])], engine);
    return raceOf(sim)!;
  }

  /** Advance up to `ticks`. Returns true when finished. */
  advance(ticks = Infinity): boolean {
    for (let i = 0; i < ticks && !this.done; i++) {
      stepRace(this.race);
      if (this.race.phase === 'done') this.done = true;
      if (!this.done) continue;
      const falls = (e: Echo) => e.events.filter((x) => x.kind === 'respawn').length;
      const got = this.result as Echo | null;
      if (got && (!this.kept || falls(got) < falls(this.kept))) this.kept = got;
      if ((!this.kept || falls(this.kept) > 1) && this.attempt < C.pacerRetries.length) {
        this.result = null; this.done = false;
        this.race = this.make(++this.attempt);
      } else this.result = this.kept;
    }
    return this.done;
  }
}

/** Build a pacer synchronously. */
export function buildPacer(course: Course, classId: Race['speedClass']['id'] = 'standard', o: { laps?: number; track?: TrackRuntime; controller?: KartController } = {}): Echo | null {
  const laps = course.closed ? (o.laps ?? course.laps) : 1;
  const track = o.track ?? course.track ?? trackFromCourse(course);
  const job = new PacerJob(course, track, classId, laps, trackVersionOf(course, track), '', undefined, o.controller ?? controllerFactory()({}));
  job.advance();
  return job.result;
}

export class ClockRun {
  readonly kart: number;
  readonly key: RecordKey;
  readonly version: string;
  readonly handling: string;
  readonly records: ClockRecords;
  /** Echo being raced against. */
  echo: Echo | null = null;
  source: EchoSource | null = null;
  readonly pose: EchoPose = emptyPose();
  /** Seconds behind (+) or ahead (-) of the echo at this distance; null without one. */
  delta: number | null = null;
  opacity = 0;
  readonly splits: SplitInfo[] = [];
  lapDeltas: (number | null)[] = [];
  result: ClockResult | null = null;
  pacerState: PacerState = 'none';
  pacer: Echo | null = null;
  choice: EchoChoice;
  saving: boolean;

  private me: Racer;
  private rec: EchoRecorder | null;
  private table: DeltaTable | null = null;
  private ent: SimEntity | null = null;
  private custom: Echo | null = null;
  private job: PacerJob | null = null;
  private before: RecordTable;
  private lapsSeen = 0;
  private nextEvent = 0;
  private echoDone = false;
  private fallback: boolean;
  private build: 'now' | 'sliced' | 'never';

  constructor(private race: Race, o: ClockRunOptions = {}) {
    const sim = race.sim;
    this.me = race.racers.find((r) => r.entrant.controller === 'human') ?? race.racers.find((r) => r.entrant.proxyHuman) ?? race.racers[0];
    this.kart = this.me.id;
    const so = sim.config.options;
    // Same rule as the UI's settings, so its record lookups find the table.
    const assisted = so.assists ? !!(so.assists.steer || so.assists.cruise || so.cruiseThrottle) : !!(this.me.body.assist || so.cruiseThrottle);
    this.key = { trackId: race.course.id, classId: race.speedClass.id, assisted, laps: race.course.closed ? race.laps : 1 };
    this.version = trackVersionOf(race.course, sim.track);
    this.handling = handlingVersionOf(race);
    this.records = new ClockRecords(o.store ?? getModeStore());
    this.records.handlings.set(this.key.classId, this.handling);
    this.records.laps.set(this.key.trackId, this.key.laps!);
    this.before = this.records.table(this.key, this.version);
    this.saving = o.record ?? (this.me.entrant.controller === 'human' && !so.autoplay);
    this.fallback = o.echoFallback ?? true;
    const human = this.me.entrant.controller === 'human';
    this.build = o.pacerBuild ?? pacerDefault;
    this.rec = race.time > 0.05 ? null : new EchoRecorder(race, this.me); // restored mid-run: unrecordable

    let ch = o.echo ?? (human ? 'auto' : 'off');
    if (ch === true) ch = 'auto';
    if (ch === false) ch = 'off';
    if (ch !== 'auto' && ch !== 'mine' && ch !== 'pacer' && ch !== 'off') {
      this.custom = tryDecodeEcho(ch);
      if (this.custom) {
        const h = this.custom.header;
        if (h.trackVersion !== this.version || h.classId !== this.key.classId || Math.abs(h.totalDist - race.totalDist) > Math.max(5, race.totalDist * 0.002)) this.custom = null;
      }
      ch = 'auto';
    }
    this.choice = ch as EchoChoice;

    for (const e of sim.entities) if (e.data.modes) sim.destroyEntity(e);
    sim.services.clockRun = this;
    sim.services.records = this.records;
    const hud = (sim.services.hud ??= {});
    hud.delta = (kart = this.kart) => (kart === this.kart ? this.delta : null);
    this.pacer = this.records.pacer(this.key, this.version, this.handling);
    if (this.pacer) this.pacerState = 'ready';
    this.select();
  }

  /** Target times for this course, once the pacer is known. */
  get goals(): ClockGoals | null { return this.pacer ? goalsOf(this.pacer) : null; }

  /** Change which echo runs alongside. */
  setEcho(choice: EchoChoice): void { this.choice = choice; this.custom = null; this.select(); }

  private select(): void {
    let e: Echo | null = null, src: EchoSource | null = null;
    if (this.custom) { e = this.custom; src = 'custom'; }
    else if (this.choice !== 'off') {
      if (this.choice !== 'pacer') { e = this.records.echo(this.key, this.version); if (e) src = 'mine'; }
      if (!e && (this.choice !== 'mine' || this.fallback)) {
        e = this.requestPacer();
        if (e) src = 'pacer';
      }
    }
    this.use(e, src);
  }

  /** Cached pacer, or start building one. */
  requestPacer(): Echo | null {
    if (this.pacer || this.job || this.pacerState === 'failed' || this.build === 'never') return this.pacer;
    const { race } = this;
    let course = race.course, track = race.sim.track;
    if (this.build === 'sliced' && runtimeFor && course.track) { track = runtimeFor(track); course = sharedCourse(track); }
    try {
      this.job = new PacerJob(course, track, race.speedClass.id, race.laps, this.version, this.handling, race.config.ai, race.sim.controller);
    } catch { this.setPacer('failed'); return null; }
    this.setPacer('building');
    if (this.build === 'now') { this.work(Infinity); }
    return this.pacer;
  }

  private setPacer(s: PacerState) { this.pacerState = s; this.race.sim.emit('clock:pacer', { state: s, time: this.pacer ? echoTime(this.pacer) : 0 }); }

  /** Advance background pacer generation. The app calls this between frames. */
  pump(ticks: number = C.pacerSlice): boolean {
    if (!this.job) return true;
    if (!this.work(ticks)) return false;
    if (this.pacer && !this.echo && !this.custom && this.choice !== 'off') this.select();
    return true;
  }

  private work(ticks: number): boolean {
    let done: boolean;
    try { done = this.job!.advance(ticks); } catch { done = true; this.job!.result = null; }
    if (!done) return false;
    this.pacer = this.job!.result;
    this.job = null;
    if (this.pacer) this.records.savePacer(this.key, this.version, this.handling, encodeEcho(this.pacer));
    this.setPacer(this.pacer ? 'ready' : 'failed');
    return true;
  }

  private use(e: Echo | null, src: EchoSource | null): void {
    const sim = this.race.sim;
    if (this.ent) { sim.destroyEntity(this.ent); this.ent = null; }
    this.echo = e; this.source = src; this.delta = null; this.opacity = 0;
    this.table = e ? new DeltaTable(e) : null;
    this.nextEvent = 0; this.echoDone = false;
    if (e) {
      const h = e.header;
      sampleEcho(e, Math.max(0, this.race.time), this.pose);
      while (this.nextEvent < e.events.length && e.events[this.nextEvent].t * h.stretch < this.race.time) this.nextEvent++;
      this.ent = sim.spawnEntity({ type: 'echo', pos: this.pose.pos, heading: this.pose.heading, radius: 1, owner: this.kart, data: { modes: 1, gp: 1, source: src, racerId: h.racerId, kartId: h.kartId, name: h.name, time: echoTime(e), minimap: true, shadow: false } });
      this.play(Math.max(0, this.race.time));
      sim.emit('clock:echo', { source: src, racerId: h.racerId, kartId: h.kartId, name: h.name, time: echoTime(e), entity: this.ent.id });
    } else sim.emit('clock:echo', { source: null, racerId: '', kartId: '', name: '', time: 0, entity: -1 });
  }

  /** Pose at any time, for renderers that interpolate. */
  poseAt(time: number, out?: EchoPose): EchoPose | null { return this.echo ? sampleEcho(this.echo, time, out) : null; }
  /** Time the echo needed to reach `dist`. */
  echoTimeAt(dist: number): number | null { return this.table ? this.table.timeAt(dist) : null; }

  private play(t: number): void {
    const e = this.echo, ent = this.ent;
    if (!e || !ent) return;
    const p = sampleEcho(e, t, this.pose), m = this.me.body.pos;
    const gap = Math.hypot(p.pos.x - m.x, p.pos.y - m.y, p.pos.z - m.z);
    const total = echoTime(e);
    let a: number = C.opacity * Math.min(1, Math.max(0, (gap - C.fadeStart) / (C.fadeDistance - C.fadeStart)));
    if (p.hidden) a = 0;
    if (t > total) a *= Math.max(0, 1 - (t - total) / C.linger);
    this.opacity = a;
    ent.pos.x = p.pos.x; ent.pos.y = p.pos.y; ent.pos.z = p.pos.z;
    ent.heading = p.heading;
    ent.vel.x = -Math.sin(p.heading) * p.speed; ent.vel.z = -Math.cos(p.heading) * p.speed; ent.vel.y = 0;
    ent.active = a > 0.01;
    const d = ent.data;
    d.up = { x: p.up.x, y: p.up.y, z: p.up.z };
    d.opacity = a; d.speed = p.speed; d.steer = p.steer; d.mode = p.mode; d.drift = p.drift; d.driftLevel = p.driftLevel;
    d.boost = p.boost; d.trick = p.trick; d.cut = p.cut; d.distance = p.dist;
    while (this.nextEvent < e.events.length && e.events[this.nextEvent].t * e.header.stretch <= t) this.race.sim.emit('clock:echoEvent', { kind: e.events[this.nextEvent++].kind, pos: { ...p.pos } });
    if (!this.echoDone && t >= total) { this.echoDone = true; this.race.sim.emit('clock:echoFinish', { time: total }); }
  }

  step(): void {
    const { race, me } = this, sim = race.sim;
    const t = Math.max(0, race.time);
    this.play(t);
    if (this.result) return;
    const i = this.rec ? this.rec.step() : -1;
    if (this.table && !me.finished) this.delta = me.dist > 0 ? t - this.table.timeAt(me.dist) : 0;
    if (i >= 0 && this.rec) {
      const time = this.rec.splits[i];
      const s = { index: i, time, delta: this.table && !me.finished ? time - this.table.timeAt(this.rec.splitAt[i]) : this.echo && me.finished ? me.finishTime - echoTime(this.echo) : null };
      this.splits.push(s);
      sim.emit('clock:split', { kart: me.id, ...s, at: time });
    }
    for (; this.lapsSeen < me.lapTimes.length; this.lapsSeen++) {
      const k = this.lapsSeen, lt = me.lapTimes[k], h = this.echo?.header;
      const delta = h && h.lapTimes[k] !== undefined ? lt - h.lapTimes[k] * h.stretch : null;
      this.lapDeltas.push(delta);
      sim.emit('clock:lap', { kart: me.id, lap: k, time: lt, at: lt, delta, best: this.before.bestLap === null || lt < this.before.bestLap });
    }
    if (me.finished) this.finish();
  }

  private finish(): void {
    const { me, race } = this;
    const echo = this.rec?.finish({ trackVersion: this.version, handlingVersion: this.handling, assisted: !!this.key.assisted }) ?? null;
    const text = echo ? encodeEcho(echo) : null;
    const delta = this.echo ? me.finishTime - echoTime(this.echo) : null;
    this.delta = delta;
    const pacer = this.pacer ?? this.records.pacer(this.key, this.version, this.handling);
    const beatPacer = pacer ? me.finishTime < echoTime(pacer) : null;
    const lapTimes = me.lapTimes.length ? [...me.lapTimes] : [me.finishTime];
    const splits = this.rec ? [...this.rec.splits] : [];
    const outcome = this.saving && this.rec
      ? this.records.add(this.key, this.version, { time: me.finishTime, lapTimes, splits, racerId: me.entrant.character, kartId: me.entrant.kart, handling: this.handling, echo: text, beatPacer: !!beatPacer })
      : null;
    this.result = { time: me.finishTime, lapTimes, splits, outcome, delta, beatPacer, tier: pacer ? tierFor(goalsOf(pacer), me.finishTime) : null, echo: text };
    race.sim.data.clockRun = { ...this.result, echo: undefined, source: this.source };
    race.sim.emit('clock:result', { kart: me.id, result: this.result });
  }
}

let pacerDefault: 'now' | 'sliced' | 'never' = 'now';
export const setPacerBuild = (b: 'now' | 'sliced' | 'never') => void (pacerDefault = b);

/** Attach Clock Run to an engine sim that already has a gameplay race. */
export function attachClockRun(sim: SimApi): ClockRun | null {
  const race = raceOf(sim);
  if (!race || !race.racers.length) return null;
  const o = sim.config.options;
  return new ClockRun(race, { echo: o.echo, echoFallback: o.echoFallback, record: o.record, pacerBuild: o.pacerBuild });
}
