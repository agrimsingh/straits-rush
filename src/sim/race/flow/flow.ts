// Race flow as a pure state machine. It reads observations and writes plain data plus events;
// the host (an engine hook or any other runtime) applies respawns and mirrors state.
// To keep the state JSON-safe, "never" times are -1 and open-ended durations are null.
import { wrapAngle, type Vec3 } from '../../../core/math';
import { copyFix, makeFix, type Fix, type Locator } from './locator';
import tuning from './tuning.json';

export const FLOW_HZ = 120;
const DT = 1 / FLOW_HZ;
const P = tuning.progress, O = tuning.overtake, W = tuning.wrongWay, R = tuning.respawn;

export type FlowPhase = 'settle' | 'countdown' | 'racing' | 'finishing' | 'done';
export type FlowEventType =
  | 'settle' | 'countdown' | 'go' | 'checkpoint' | 'missed' | 'segment' | 'finalSegment' | 'finalCue'
  | 'gate' | 'overtake' | 'wrongWay' | 'wrongWayEnd' | 'recover' | 'routeEnter' | 'routeExit'
  | 'finish' | 'eliminate' | 'done';

export interface FlowEvent {
  type: FlowEventType;
  /** Race seconds, negative before GO. Interpolated for crossings. */
  time: number;
  racer: number;
  /**
   * countdown: count. checkpoint: index in the lap. segment: new 0-based segment.
   * gate: gate index. overtake, finish, eliminate: place. route*: route index. recover: 0 missed, 1 wrong way.
   */
  value: number;
  /** overtake: racer passed. gate: 1-based arrival order. */
  other: number;
}

/** Switches modes use to reshape the race. */
export interface FlowRules {
  /** Gated progress, segments and finishing. */
  progress: boolean;
  ranking: boolean;
  /** Crossing the total distance finishes. False lets checkpoints keep cycling on loops. */
  finishAtEnd: boolean;
  wrongWay: boolean;
  /** End on its own once racers are done. */
  autoEnd: boolean;
  /** Respawn at or behind validated progress. False leaves placement to the host. */
  gatedRespawn: boolean;
  /** Let teleports carry progress with them (debugging, staged tests). */
  acceptJumps: boolean;
  /** Carry progress along when a kart is moved from outside between ticks. Set by the host. */
  rebaseExternal: boolean;
  /** Metres outside the corridor at which a racer counts as lost and is recovered. */
  lostAt: number;
}

export interface FlowOptions {
  laps?: number;
  /** Start and finish s. Defaults: 0 and end of track, less a little run-out on sprints. */
  startS?: number;
  finishS?: number;
  /** Sector split s values on sprints. */
  sectors?: number[];
  countdown?: number;
  /** Seconds before the first count. */
  settle?: number;
  /** Seconds after the last human is done. null waits for all. */
  finishGrace?: number | null;
  /** Seconds other humans get after the first finishes. null for none. */
  stragglerLimit?: number | null;
  timeLimit?: number | null;
  topSpeed?: number;
  /** One-shot gates at race distances, ascending. */
  gates?: number[];
  points?: number[];
  rules?: Partial<FlowRules>;
}

export interface FlowEntrant { human: boolean; pos: Vec3; /** False for ghosts: tracked but never ranked. */ ranked?: boolean }

export interface Observation {
  pos: Vec3;
  heading: number;
  speed: number;
  /** In the middle of a respawn carry. */
  recovering?: boolean;
  stunned?: boolean;
  grounded?: boolean;
  /** Gliding or otherwise allowed a wide corridor. */
  loose?: boolean;
  /** Scripted carry along `route` toward main s `end`. Progress counts regardless of clearance. */
  carry?: { route: number; end: number } | null;
}

export interface FlowRacer {
  id: number;
  human: boolean;
  ranked: boolean;
  fix: Fix;
  last: Vec3;
  /** Unvalidated continuous distance. */
  raw: number;
  /** Validated distance used for ranking. */
  dist: number;
  /** Last distance driven safely on the ground. */
  safe: number;
  start: number;
  /** Checkpoints passed since GO. */
  passed: number;
  /** Distance where the racer was last clearly inside the corridor. */
  inside: number;
  blocked: boolean;
  missed: number;
  /** Checkpoint index at which recoveries have repeated, and how many there were. */
  retryCp?: number;
  retries?: number;
  /** Ground gained by jumps since the last credited checkpoint, or -1 after a teleport. */
  excess?: number;
  /** Distance up to which checkpoints behind the racer are credited. */
  forgiven?: number;
  /** Distance assigned to a respawn in progress. */
  respawnAt: number | null;
  /** Seconds of leniency left after a scripted carry. */
  carried: number;
  /** Laps or sectors completed. */
  seg: number;
  segStart: number;
  splits: number[];
  segTimes: number[];
  gates: number;
  finished: boolean;
  finishTime: number;
  out: boolean;
  outOrder: number;
  place: number;
  /** Debounced place for display. */
  shown: number;
  gap: number;
  wrongT: number;
  wrongWay: boolean;
  /** +1 steer left to correct, -1 right. */
  wrongTurn: -1 | 0 | 1;
}

export interface ResultRow {
  place: number; racer: number; human: boolean; time: number; estimated: boolean;
  segTimes: number[]; best: number; points: number; out: boolean;
}

export interface FlowState {
  phase: FlowPhase;
  /** Ticks relative to GO. */
  tick: number;
  time: number;
  countdownTicks: number;
  preTicks: number;
  started: boolean;
  count: number;
  loop: boolean;
  startS: number;
  lapLength: number;
  laps: number;
  segments: number;
  total: number;
  /** Distances within one lap where gated checkpoints sit; the last is lapLength. */
  cps: number[];
  /** Race distances ending each segment. */
  bounds: number[];
  gates: number[];
  arrivals: number[];
  racers: FlowRacer[];
  order: number[];
  shownOrder: number[];
  /** Seconds each racer has been ahead of the one shown just before it. */
  passT: number[];
  topSpeed: number;
  opts: { grace: number | null; straggler: number | null; limit: number | null; points: number[] };
  rules: FlowRules;
  firstHuman: number;
  lastHuman: number;
  /** Seconds left for stragglers, -1 when inactive. */
  stragglerLeft: number;
  finalCue: number;
  outs: number;
  ended: boolean;
  result: ResultRow[] | null;
}

/** Callbacks for modes. Kept outside the state. */
export interface FlowCallbacks {
  onEvent?(flow: RaceFlow, e: FlowEvent): void;
  onGate?(flow: RaceFlow, r: FlowRacer, gate: number, arrival: number, time: number): void;
  onFinish?(flow: RaceFlow, r: FlowRacer): void;
  /** Custom order for two live racers; 0 falls through to distance. */
  compare?(a: FlowRacer, b: FlowRacer): number;
  /** true ends now, false holds open, undefined defers. */
  shouldEnd?(flow: RaceFlow): boolean | undefined;
  onDone?(flow: RaceFlow, rows: ResultRow[]): void;
}

const opt = <T>(v: T | null | undefined, d: T | null) => (v === undefined ? d : v === Infinity ? null : v);

export function defaultRules(o: Partial<FlowRules> = {}): FlowRules {
  return { progress: true, ranking: true, finishAtEnd: true, wrongWay: true, autoEnd: true, gatedRespawn: true, acceptJumps: false, rebaseExternal: false, lostAt: tuning.course.lose, ...o };
}

export class RaceFlow {
  events: FlowEvent[] = [];
  private scratch = makeFix();
  private arrivalsNow: { r: FlowRacer; gate: number; t: number }[] = [];
  private finishedNow: FlowRacer[] = [];

  constructor(readonly loc: Locator, readonly st: FlowState, public cb: FlowCallbacks = {}) {}

  static create(loc: Locator, entrants: readonly FlowEntrant[], o: FlowOptions = {}, cb: FlowCallbacks = {}): RaceFlow {
    const loop = loc.loop, L = loc.length;
    const startS = loop ? (o.startS ?? 0) : Math.max(0, o.startS ?? 0);
    const finishS = loop ? startS + L : Math.min(L, o.finishS ?? L - Math.min(tuning.sprintRunout, L * 0.05));
    const lapLength = finishS - startS;
    const laps = loop ? Math.max(1, o.laps ?? 3) : 1;
    const rel = (s: number) => (loop ? (((s - startS) % L) + L) % L : s - startS);
    const sectors = loop ? [] : [...new Set(o.sectors ?? [1, 2].map((i) => startS + (lapLength * i) / 3))].map(rel).filter((d) => d > 1 && d < lapLength - 1).sort((a, b) => a - b);
    const bounds = loop ? Array.from({ length: laps }, (_, i) => (i + 1) * lapLength) : [...sectors, lapLength];
    const cps = [...loc.checkpoints.map(rel), ...sectors].filter((d) => d > 1 && d < lapLength - 1).sort((a, b) => a - b)
      .filter((d, i, a) => i === 0 || d - a[i - 1] > 1 || sectors.includes(d));
    cps.push(lapLength);

    const racers = entrants.map((e, id): FlowRacer => {
      const fix = loc.global(e.pos, loc.wrap(startS));
      // Grids belong to the main route.
      if (fix.route !== 0) loc.onRoute(0, e.pos, fix.s, fix);
      const d = loc.delta(loc.wrap(startS), fix.s);
      return {
        id, human: e.human, ranked: e.ranked !== false, fix, last: { ...e.pos }, raw: d, dist: d, safe: d, start: d,
        passed: 0, inside: d, blocked: false, missed: 0, respawnAt: null, carried: 0,
        seg: 0, segStart: 0, splits: [], segTimes: [], gates: 0, finished: false, finishTime: 0, out: false, outOrder: 0,
        place: id + 1, shown: id + 1, gap: 0, wrongT: 0, wrongWay: false, wrongTurn: 0,
      };
    });
    for (const r of racers) while (r.passed < cps.length && cps[r.passed] < r.dist) r.passed++;
    const cd = Math.round(Math.max(0, o.countdown ?? tuning.countdown) * FLOW_HZ);
    const pre = cd + Math.round(Math.max(0, o.settle ?? 0) * FLOW_HZ);
    // One kart may start ahead of another with a lower id.
    const order = racers.filter((r) => r.ranked).sort((a, b) => b.dist - a.dist || a.id - b.id).map((r) => r.id);
    const gates = [...(o.gates ?? [])].sort((a, b) => a - b);
    order.forEach((id, i) => (racers[id].place = racers[id].shown = i + 1));
    return new RaceFlow(loc, {
      phase: pre === 0 ? 'racing' : pre > cd ? 'settle' : 'countdown',
      tick: -pre, time: -pre / FLOW_HZ, countdownTicks: cd, preTicks: pre, started: false, count: 0,
      loop, startS, lapLength, laps, segments: bounds.length, total: lapLength * laps, cps, bounds,
      gates, arrivals: gates.map(() => 0), racers, order, shownOrder: [...order], passT: racers.map(() => 0),
      topSpeed: o.topSpeed ?? 28,
      opts: { grace: opt(o.finishGrace, tuning.finishGrace), straggler: opt(o.stragglerLimit, tuning.stragglerLimit), limit: opt(o.timeLimit, tuning.timeLimit), points: o.points ?? tuning.points },
      rules: defaultRules(o.rules), firstHuman: -1, lastHuman: -1, stragglerLeft: -1, finalCue: -1, outs: 0, ended: false, result: null,
    }, cb);
  }

  get held(): boolean { return this.st.phase === 'settle' || this.st.phase === 'countdown'; }
  get secondsToGo(): number { return Math.max(0, -this.st.tick) / FLOW_HZ; }
  sAt(dist: number): number { return this.loc.wrap(this.st.startS + dist); }

  cpAt(i: number): number {
    const { cps, lapLength, loop } = this.st;
    if (!loop && i >= cps.length) return Infinity;
    return cps[i % cps.length] + Math.floor(i / cps.length) * lapLength;
  }

  private emit(type: FlowEventType, racer = -1, value = 0, other = -1, time = this.st.time) {
    const e = { type, time, racer, value, other };
    this.events.push(e);
    this.cb.onEvent?.(this, e);
  }

  /** Take pending events. */
  drain(): FlowEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** True when physics should be held for the tick just begun. */
  get frozen(): boolean { return this.held || (this.st.preTicks > 0 && this.st.tick === 0 && !this.external); }
  external = false;

  /** Host-driven clock: the host owns countdown and decides the end. */
  syncClock(tick: number): void {
    const st = this.st;
    this.external = true;
    if (!st.started) { st.started = true; if (this.held) st.phase = 'racing'; }
    st.tick = tick;
    st.time = tick / FLOW_HZ;
  }

  /** Advance the clock before physics. The GO tick is tick 0 and still frozen. */
  beginTick(): void {
    const st = this.st;
    if (this.held) {
      const left = -st.tick;
      if (left > st.countdownTicks) {
        if (left === st.preTicks) this.emit('settle');
      } else {
        st.phase = 'countdown';
        const n = Math.ceil(left / FLOW_HZ);
        if (n !== st.count) { st.count = n; this.emit('countdown', -1, n); }
      }
      st.tick++;
      st.time = st.tick / FLOW_HZ;
      if (st.tick === 0) { st.phase = 'racing'; st.count = 0; st.started = true; this.emit('go'); }
      return;
    }
    if (!st.started) { st.started = true; this.emit('go'); }
    st.tick++;
    st.time = st.tick / FLOW_HZ;
  }

  /** Consume post-physics observations. */
  endTick(obs: readonly Observation[]): void {
    const st = this.st;
    if (this.frozen) return;
    this.arrivalsNow.length = 0;
    this.finishedNow.length = 0;
    for (const r of st.racers) this.advance(r, obs[r.id]);
    if (this.arrivalsNow.length) {
      this.arrivalsNow.sort((a, b) => a.gate - b.gate || a.t - b.t || a.r.id - b.r.id);
      for (const a of this.arrivalsNow) {
        if (a.r.out) continue;
        const n = ++st.arrivals[a.gate];
        this.emit('gate', a.r.id, a.gate, n, a.t);
        this.cb.onGate?.(this, a.r, a.gate, n, a.t);
      }
    }
    if (st.phase === 'done') return;
    this.rank();
    if (this.finishedNow.length) {
      for (const r of this.finishedNow.sort((a, b) => a.place - b.place)) {
        this.emit('finish', r.id, r.place, -1, r.finishTime);
        this.cb.onFinish?.(this, r);
      }
      this.rank();
    }
    this.debounce();
    if (this.external) st.ended = this.shouldEnd();
    else if (this.shouldEnd()) this.end();
  }

  step(obs: readonly Observation[]): void {
    this.beginTick();
    this.endTick(obs);
  }

  private when(prev: number, now: number, at: number): number {
    const u = now > prev ? Math.min(1, Math.max(0, (at - prev) / (now - prev))) : 1;
    return (this.st.tick - 1 + u) / FLOW_HZ;
  }

  private keep(r: FlowRacer, p: Vec3) { r.last.x = p.x; r.last.y = p.y; r.last.z = p.z; }

  private advance(r: FlowRacer, o: Observation): void {
    const st = this.st, loc = this.loc;
    const live = !r.finished && !r.out && st.phase !== 'done';
    if (!st.rules.progress) {
      loc.locate(o.pos, r.fix, r.fix);
      this.keep(r, o.pos);
      return;
    }
    if (o.recovering) return;
    if (r.respawnAt !== null) { this.land(r, o.pos); return; }

    const dx = o.pos.x - r.last.x, dy = o.pos.y - r.last.y, dz = o.pos.z - r.last.z;
    const moved = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const prevS = r.fix.s, prevRoute = r.fix.route, prev = r.dist;
    r.carried = o.carry ? P.carryGrace : r.carried > 0 ? Math.max(0, r.carried - DT) : 0;
    const free = r.carried > 0 || loc.at(prevRoute, prevS).free;
    const teleported = moved > P.jump && !free;
    let jumped = teleported;
    if (st.rules.acceptJumps && moved > P.jump) { this.rebase(r.id, o.pos); return; }
    const f = this.scratch;
    loc.relax = !!o.loose || free;
    if (o.carry) loc.along(o.carry.route, o.pos, prevS, o.carry.end, f);
    else if (jumped) loc.global(o.pos, prevS, f);
    else {
      loc.near(o.pos, r.fix, free ? 60 : moved > 1.5 ? moved * 2 : 0, f);
      const gain = loc.delta(prevS, f.s), most = moved * loc.maxRatio * 1.5 + P.gainSlack;
      if (!free && gain > most) {
        // Two routes read the same spot differently where they part or meet.
        const read = f.route !== prevRoute ? loc.handover(r.fix, f, o.pos) : 0;
        jumped = read <= 0 || read > P.handover || gain > most + read;
      }
    }
    const q = loc.at(f.route, f.s);
    loc.relax = false;
    let d = loc.delta(prevS, f.s);
    if (o.carry) {
      f.out = 0;
      if (d < 0) { d = 0; copyFix(f, r.fix); f.out = 0; }
    }
    copyFix(r.fix, f);
    this.keep(r, o.pos);
    if (r.fix.route !== prevRoute) {
      if (prevRoute) this.emit('routeExit', r.id, prevRoute);
      if (r.fix.route) this.emit('routeEnter', r.id, r.fix.route);
    }
    const before = r.raw;
    r.raw += d;

    const inside = r.fix.out === 0;
    let cp = this.cpAt(r.passed);
    if (teleported && d > 0) r.excess = -1;
    else if (jumped && (r.excess ?? 0) >= 0) r.excess = (r.excess ?? 0) + d;
    if (jumped && r.raw > cp) r.blocked = true;
    if (r.blocked && r.raw <= cp) r.blocked = false;
    while (!r.blocked && r.raw >= cp && (st.rules.finishAtEnd ? cp <= st.total + 1e-6 : true)) {
      // Credit a crossing inside the corridor, or a brief excursion around the gate.
      const crossedNow = before <= cp;
      if (!inside || (!crossedNow && !(cp <= (r.forgiven ?? -Infinity)) && (r.raw - cp > P.lateCredit || cp - r.inside > P.earlyCredit))) break;
      if (live) {
        const t = this.when(prev, r.raw, cp);
        r.splits.push(t);
        this.emit('checkpoint', r.id, r.passed % st.cps.length, r.passed, t);
      }
      r.passed++;
      if (r.excess) r.excess = 0;
      cp = this.cpAt(r.passed);
    }
    if (r.forgiven !== undefined) r.forgiven = -1e9;
    if (inside && r.raw <= cp) r.inside = r.raw;
    r.dist = Math.min(r.raw, cp);
    // Respawns fall back to the last safe ground; blocked or airborne stretches keep the earlier anchor.
    if (inside && !jumped && r.raw <= cp && (o.grounded ?? true) && (q.safe || r.fix.route > 0)) r.safe = r.dist;
    if (r.dist < r.safe) r.safe = r.dist;
    if (!live) return;

    const skipped = r.raw - cp > (r.blocked ? 0 : P.lateCredit);
    if (skipped || r.fix.out > st.rules.lostAt) {
      if (r.missed === 0) { this.emit('missed', r.id, r.passed); if (!r.blocked && (r.excess ?? 0) >= 0) r.excess = Math.max(r.excess ?? 0, cp - r.inside); }
      r.missed += DT;
      if (r.missed > (skipped ? P.missedRecover : P.lostRecover)) {
        r.retries = r.retryCp === r.passed ? (r.retries ?? 0) + 1 : 1;
        r.retryCp = r.passed;
        const excess = r.excess ?? 0;
        if (skipped && inside && r.retries > P.loopAfter && excess >= 0 && excess <= P.forgive) {
          // Driving on from here keeps missing this gate. Let it go rather than loop.
          r.blocked = false; r.missed = 0; r.excess = 0; r.retries = 0;
          r.forgiven = r.raw;
        } else { r.missed = P.missedRecover / 2; this.askRecover(r, 0); }
      }
    } else r.missed = 0;

    if (st.rules.wrongWay && !o.carry) this.wrongWay(r, o);

    while (r.gates < st.gates.length && r.dist >= st.gates[r.gates]) this.arrivalsNow.push({ r, gate: r.gates, t: this.when(prev, r.dist, st.gates[r.gates++]) });

    while (r.seg < st.bounds.length && r.dist >= st.bounds[r.seg]) {
      const t = this.when(prev, r.dist, st.bounds[r.seg]);
      if (r.seg === st.bounds.length - 1) {
        if (!st.rules.finishAtEnd) break;
        this.markFinished(r, t);
        break;
      }
      r.segTimes.push(t - r.segStart);
      r.segStart = t;
      r.seg++;
      this.emit('segment', r.id, r.seg, -1, t);
      if (r.seg === st.segments - 1) {
        this.emit('finalSegment', r.id, r.seg, -1, t);
        if (st.finalCue < 0 && r.ranked && (r.human || !st.racers.some((x) => x.human && !x.out))) {
          st.finalCue = r.id;
          this.emit('finalCue', r.id, r.seg, -1, t);
        }
      }
    }
  }

  private markFinished(r: FlowRacer, t: number) {
    r.segTimes.push(t - r.segStart);
    r.seg = this.st.segments;
    r.finished = true;
    r.finishTime = t;
    r.wrongT = 0;
    this.clearWrong(r);
    if (r.ranked) this.finishedNow.push(r);
    else this.emit('finish', r.id, 0, -1, t);
  }

  /** Finish a racer by decree (modes). */
  finish(id: number, time = this.st.time): void {
    const r = this.st.racers[id];
    if (r.finished || r.out) return;
    const n = this.finishedNow.length;
    this.markFinished(r, time);
    if (this.finishedNow.length > n) {
      this.finishedNow.pop();
      this.rank();
      this.emit('finish', r.id, r.place, -1, time);
      this.cb.onFinish?.(this, r);
    }
  }

  /** Remove a racer. Later eliminations rank above earlier ones; same-call ties keep distance order. */
  eliminate(...ids: number[]): void {
    const rs = ids.map((i) => this.st.racers[i]).filter((r) => !r.out && !r.finished).sort((a, b) => a.dist - b.dist || b.id - a.id);
    for (const r of rs) {
      r.out = true;
      r.outOrder = ++this.st.outs;
      r.finishTime = this.st.time;
      this.clearWrong(r);
    }
    this.rank();
    for (const r of rs) this.emit('eliminate', r.id, r.place);
  }

  private askRecover(r: FlowRacer, why: number) {
    this.emit('recover', r.id, why);
  }

  private clearWrong(r: FlowRacer) {
    if (r.wrongWay) this.emit('wrongWayEnd', r.id);
    r.wrongWay = false;
    r.wrongTurn = 0;
    r.wrongT = 0;
  }

  private wrongWay(r: FlowRacer, o: Observation) {
    if (o.stunned || r.fix.out > 0) return;
    const err = wrapAngle(r.fix.heading - o.heading), a = Math.abs(err) * (180 / Math.PI);
    if (a < W.clearDeg) { this.clearWrong(r); return; }
    if (o.speed > W.minSpeed && (a > W.angleDeg || r.wrongWay)) r.wrongT += DT;
    if (!r.wrongWay && r.wrongT >= W.delay - 1e-9) { r.wrongWay = true; this.emit('wrongWay', r.id); }
    if (r.wrongWay && (r.wrongTurn === 0 || a < 165)) r.wrongTurn = err >= 0 ? 1 : -1;
    if (r.wrongT >= W.recover - 1e-9) { this.clearWrong(r); this.askRecover(r, 1); }
  }

  /**
   * Choose where to put a racer back: never ahead of validated progress or of the last safe ground.
   * Returns null when the host should choose. The next observation is taken as the landing.
   */
  planRespawn(id: number): { s: number; lateral: number; dist: number } | null {
    const st = this.st, r = st.racers[id], loc = this.loc;
    this.clearWrong(r);
    if (!st.rules.progress || !st.rules.gatedRespawn) return null;
    // Recovered again at the same gate: start further back.
    const back = r.retryCp === r.passed && (r.retries ?? 0) > 1 && r.missed > 0 ? R.retryBack * Math.min(4, r.retries! - 1) : 0;
    const from = back ? Math.max(Math.min(r.dist, r.safe) - back, st.loop ? -Infinity : Math.min(r.start, r.dist)) : Math.min(r.dist, r.safe);
    const floor = st.loop ? from - R.search : Math.max(-st.startS, from - R.search);
    const ok = (d: number) => {
      for (let k = -R.behind; k <= R.ahead; k += R.step) {
        const s = st.startS + d + k;
        if (!st.loop && (s < 0 || s > loc.length)) continue;
        if (!loc.at(0, s).safe) return false;
      }
      return true;
    };
    let dist = from, found = false;
    for (let d = from; d >= floor && !found; d -= R.step) if (ok(d)) { dist = d; found = true; }
    if (!found) for (let d = from; d >= floor; d -= R.step) if (loc.at(0, st.startS + d).safe) { dist = d; break; }
    const s = this.sAt(dist);
    r.respawnAt = dist;
    return { s, dist, lateral: ((id % 3) - 1) * Math.max(0, Math.min(R.lane, loc.at(0, s).halfWidth - 2)) };
  }

  /** The point `dist` will be used for an already planned respawn. */
  retarget(id: number, dist: number): void { this.st.racers[id].respawnAt = dist; }
  cancelRespawn(id: number): void { this.st.racers[id].respawnAt = null; }

  /** Give up forward ground after the host independently placed the kart. */
  notifyRespawn(id: number): void {
    const r = this.st.racers[id];
    if (r.respawnAt === null) this.planRespawn(id);
  }

  private land(r: FlowRacer, p: Vec3) {
    const target = r.respawnAt!;
    r.respawnAt = null;
    this.loc.onRoute(0, p, this.sAt(target), r.fix);
    const d = target + this.loc.delta(this.sAt(target), r.fix.s);
    r.blocked = false;
    if (r.excess) r.excess = 0;
    if (d > target + 1.5 || r.fix.out > 0) {
      // The host landed somewhere else: follow it without granting ground.
      this.loc.global(p, this.sAt(target), r.fix);
      r.raw = target + this.loc.delta(this.sAt(target), r.fix.s);
      r.blocked = r.raw > this.cpAt(r.passed);
      if (r.blocked) r.excess = r.raw - target;
      r.dist = Math.min(r.raw, this.cpAt(r.passed));
      r.inside = r.safe = Math.min(r.dist, target);
      r.missed = 0;
      this.keep(r, p);
      return;
    } else r.raw = r.dist = d;
    r.inside = r.safe = r.dist;
    r.missed = 0;
    this.keep(r, p);
  }

  /** Deliberately move a racer's progress (debug, mode transitions). Skipped gates count as passed. */
  rebase(id: number, pos: Vec3, dist?: number): void {
    const r = this.st.racers[id];
    if (dist === undefined) this.loc.global(pos, r.fix.s, r.fix);
    else this.loc.onRoute(0, pos, this.sAt(dist), r.fix);
    const base = dist ?? r.dist;
    this.rebaseTo(id, pos, r.fix, base + this.loc.delta(this.sAt(base), r.fix.s));
  }

  clearWrongWay(id: number): void { this.clearWrong(this.st.racers[id]); }

  rebaseTo(id: number, pos: Vec3, fix: Fix, d: number): void {
    const r = this.st.racers[id];
    copyFix(r.fix, fix);
    r.wrongT = 0;
    r.raw = r.dist = r.safe = r.inside = d;
    r.blocked = false; r.missed = 0; r.respawnAt = null;
    if (r.excess) r.excess = 0;
    if (r.retries) r.retries = 0;
    r.passed = 0;
    while (this.cpAt(r.passed) < d && r.passed < 100000) r.passed++;
    r.gates = this.st.gates.filter((g) => g < d).length;
    if (!r.finished) {
      r.seg = Math.min(this.st.segments - 1, this.st.bounds.filter((b) => b < d).length);
      r.segTimes = r.segTimes.slice(0, r.seg);
      r.segStart = r.segTimes.reduce((a, b) => a + b, 0);
    }
    this.keep(r, pos);
  }

  private compare(a: FlowRacer, b: FlowRacer, lim: number): number {
    if (a.finished || b.finished) return a.finished && b.finished ? a.finishTime - b.finishTime || a.id - b.id : a.finished ? -1 : 1;
    if (a.out || b.out) return a.out && b.out ? b.outOrder - a.outOrder : a.out ? 1 : -1;
    return (this.cb.compare?.(a, b) || 0) || Math.min(b.dist, lim) - Math.min(a.dist, lim) || a.id - b.id;
  }

  rank(): void {
    const st = this.st, rs = st.racers;
    if (!st.rules.ranking) return;
    const lim = st.rules.finishAtEnd ? st.total : Infinity, o = st.order;
    // Insertion sort: the order rarely changes between ticks.
    for (let i = 1; i < o.length; i++) {
      const id = o[i], b = rs[id];
      let j = i - 1;
      while (j >= 0 && this.compare(rs[o[j]], b, lim) > 0) { o[j + 1] = o[j]; j--; }
      o[j + 1] = id;
    }
    if (!st.order.length) return;
    const lead = rs[st.order[0]], top = Math.min(lead.dist, lim);
    for (let i = 0; i < st.order.length; i++) {
      const r = rs[st.order[i]];
      r.place = i + 1;
      r.gap = r.finished ? r.finishTime - lead.finishTime : Math.max(0, (top - Math.min(r.dist, lim)) / st.topSpeed) + (lead.finished && st.rules.finishAtEnd ? Math.max(0, st.time - lead.finishTime) : 0);
    }
  }

  private debounce(): void {
    const st = this.st, rs = st.racers, sh = st.shownOrder;
    if (!st.rules.ranking) return;
    // Bubble each racer up the shown order once it has held its advantage long enough.
    for (let i = 1; i < sh.length; i++) {
      const r = rs[sh[i]];
      if (r.place >= rs[sh[i - 1]].place) { st.passT[r.id] = 0; continue; }
      const ahead = rs[sh[i - 1]];
      const firm = r.finished || ahead.out || (st.rules.finishAtEnd && (st.total - r.dist) / st.topSpeed < O.instantWithin);
      st.passT[r.id] += DT;
      if (!firm && st.passT[r.id] < O.debounce - 1e-9) continue;
      st.passT[r.id] = 0;
      let j = i;
      while (j > 0 && rs[sh[j - 1]].place > r.place) {
        const v = rs[sh[j - 1]];
        sh[j] = v.id; sh[j - 1] = r.id;
        st.passT[v.id] = 0;
        if (!r.out && !v.out && st.time > O.quietStart) this.emit('overtake', r.id, j, v.id);
        j--;
      }
    }
    for (let i = 0; i < sh.length; i++) rs[sh[i]].shown = i + 1;
  }

  checkEnd(): boolean { return this.shouldEnd(); }

  private shouldEnd(): boolean {
    const st = this.st;
    const custom = this.cb.shouldEnd?.(this);
    if (custom !== undefined) return custom;
    if (st.opts.limit !== null && st.time >= st.opts.limit) return true;
    if (!st.rules.autoEnd) return false;
    let live = 0, humans = 0, humansLive = 0;
    for (const r of st.racers) {
      if (!r.ranked) continue;
      const on = !r.finished && !r.out;
      if (on) live++;
      if (r.human) {
        humans++;
        if (on) humansLive++;
        else if (r.finished && (st.firstHuman < 0 || r.finishTime < st.firstHuman)) st.firstHuman = r.finishTime;
      }
    }
    if (!live) return true;
    if (humans && !humansLive && st.lastHuman < 0) { st.lastHuman = st.time; st.phase = 'finishing'; st.stragglerLeft = -1; }
    if (st.lastHuman >= 0) return st.opts.grace !== null && st.time - st.lastHuman >= st.opts.grace - 1e-9;
    if (humansLive && st.firstHuman >= 0 && st.opts.straggler !== null) {
      st.stragglerLeft = Math.max(0, st.opts.straggler - (st.time - st.firstHuman));
      return st.stragglerLeft <= 1e-9;
    }
    return false;
  }

  /** Close the race and rank everyone. Unfinished racers get estimated times. */
  end(): ResultRow[] {
    const st = this.st, E = tuning.estimate;
    if (st.result) return st.result;
    this.rank();
    st.phase = 'done';
    st.stragglerLeft = -1;
    let last = 0;
    const rows = st.order.map((id, i): ResultRow => {
      const r = st.racers[id];
      r.shown = r.place;
      st.shownOrder[i] = id;
      const avg = Math.max(st.topSpeed * E.minSpeedFrac, (r.dist - r.start) / Math.max(1, st.time));
      const est = st.time + (st.rules.finishAtEnd ? Math.max(0, st.total - r.dist) / avg : 0);
      const time = r.finished ? r.finishTime : Math.max(last + (i ? E.spacing : 0), est);
      last = time;
      return { place: i + 1, racer: id, human: r.human, time, estimated: !r.finished, segTimes: [...r.segTimes], best: r.segTimes.length ? Math.min(...r.segTimes) : 0, points: st.opts.points[i] ?? 0, out: r.out };
    });
    this.cb.onDone?.(this, rows);
    st.result = rows;
    this.emit('done');
    return rows;
  }
}
