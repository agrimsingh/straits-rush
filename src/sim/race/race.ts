import { trackHooks } from './engine/discover';
import type { AiDriver, AiTeam } from '../ai/types';
import { createAiTeam } from '../ai';
import { createItemSystem } from '../items';
import { RaceSim, type RaceConfig as EngineConfig, type SimApi, type StepHooks } from '../sim';
import { KartBridge, readInput, writeInput } from './engine/bridge';
import { fromEngineMode, mirrorItems, mirrorRace, toEngineMode, baseMirror } from './engine/mirror';
import { handlingOf, makeController, nativeClass, nativeStats } from './engine/profile';
import { sharedCourse, trackFromCourse } from './engine/track';
import {
  SIM_DT, SIM_HZ, defaultStats, launchQuality, neutralInput, placeKart, startRecovery,
  type KartInput, type KartSession, type Pose, type StepCtx,
} from './kart';
import { makeLoc } from './course';
import { courseLocator } from './flow/course';
import { Assists, wideLead } from './flow/assists';
import { Carries } from './flow/carry';
import { CoinField } from './flow/coins';
import { ExternalMoves } from './flow/external';
import { RaceFlow, type FlowEvent, type Observation } from './flow/flow';
import FLOW from './flow/tuning.json';
import { hashSeed } from './rng';
import { CHARACTERS, characterById, makeGrid, speedClassById, statsFor } from './roster';
import type { Entrant, Race, RaceAssists, RaceConfig, RaceEventType, RaceHooks, RaceResult, Racer, RacerInput, SpeedClassId } from './types';

export const POINTS = FLOW.points;

export interface RaceCore {
  race: Race;
  bridge: KartBridge;
  team: AiTeam | null;
  drivers: (AiDriver | null)[];
  /** Forced control: true AI, false external, undefined automatic. */
  auto: (boolean | undefined)[];
  inputs: RacerInput[];
  ctx: StepCtx;
  wrongT: number[];
  prevPlace: number[];
  lastHumanAt: number;
  goTick: number;
  humanIds: number[];
  lead: number[];
  mirror: ReturnType<typeof baseMirror>;
  flow: RaceFlow;
  obs: Observation[];
  /** Ticks a planned respawn has waited for the controller to start it. */
  wait: number[];
  ext: ExternalMoves;
  carries: Carries;
  assists: Assists;
  coins: CoinField;
}

const NEUTRAL: RacerInput = neutralInput();
const SERVICE = 'gameplay';
export const coreOf = (sim: SimApi): RaceCore | undefined => sim.services[SERVICE];
/** The gameplay race attached to an engine sim, if any. Also on `sim.services.race`. */
export const raceOf = (sim: SimApi): Race | undefined => coreOf(sim)?.race;

/** Mode plug-ins keyed by engine mode name. Call `registerMode` from a discovered module. */
export type ModeFactory = (sim: SimApi, config: RaceConfig) => RaceHooks | void;
const modes = new Map<string, ModeFactory>();
export const registerMode = (engineMode: string, f: ModeFactory) => void modes.set(engineMode, f);

export function emitRace(race: Race, type: RaceEventType, racer = -1, value = 0, target = -1): void {
  const k = racer >= 0 ? race.racers[racer].kart.pos : { x: 0, y: 0, z: 0 };
  race.events.push({ type, tick: race.tick, racer, value, target, pos: { ...k } });
}

const enabled = (cfg: { mode: string; options: Record<string, any> }, track: { def: { layout: string } }) =>
  cfg.options.gameplay !== false && (modes.has(cfg.mode) || (fromEngineMode(cfg.mode) !== 'lepak_cruise' && track.def.layout !== 'open'));

function configFromEngine(sim: SimApi): RaceConfig {
  const c = sim.config, o = c.options;
  if (o.standalone) return { ...o.standalone };
  const seed = typeof c.seed === 'number' ? c.seed : hashSeed(c.seed);
  const grid = makeGrid(seed, sim.karts[0] ? [{ character: c.racers?.[0]?.racerId ?? sim.karts[0].racerId, kart: sim.karts[0].kartId }] : []);
  const used = new Set<string>();
  const autoplay = !!o.autoplay;
  const entrants: Entrant[] = sim.karts.map((k, i) => {
    const g = c.racers?.[i];
    let character = g?.racerId ?? (i === 0 ? k.racerId : grid[i - 1].character);
    if (!g?.racerId && used.has(character)) character = CHARACTERS.find((q) => !used.has(q.id))?.id ?? character;
    used.add(character);
    const human = k.kind !== 'ai' && !autoplay;
    const f = o.field?.[i] ?? {};
    const slot = { ...(f.member && { member: f.member }), ...(f.role && { role: f.role }), ...(f.skill !== undefined && { skill: f.skill }), ...(f.coins !== undefined && { coins: f.coins }), ...(f.proxy && { proxyHuman: true }) };
    return { ...slot, character, kart: g?.kartId ?? (i === 0 ? k.kartId : grid[i - 1].kart), controller: human ? 'human' : 'ai', proxyHuman: !!f.proxy || (autoplay && k.kind !== 'ai'), ...o.entrants?.[i] } as Entrant;
  });
  const mode = fromEngineMode(c.mode);
  const tt = mode === 'clock_run';
  return {
    course: sharedCourse(sim.track), seed, mode, classId: speedClassById(c.speedClass as SpeedClassId).id, tier: o.tier, laps: c.laps, entrants,
    countdown: c.skipCountdown ? 0 : (o.countdown ?? 3), settle: c.skipCountdown ? 0 : o.settle,
    items: c.items ? { enabled: true, rules: o.rules, loadout: o.loadout }
      : o.loadout || tt ? { enabled: true, rules: { pickups: false, ...o.rules }, loadout: o.loadout ?? ['kopi_x3'] } : { enabled: false },
    pacing: o.pacing, finishGrace: o.finishGrace === null ? Infinity : o.finishGrace, stragglerLimit: o.stragglerLimit ?? undefined, rules: o.flow, gates: o.gates, timeLimit: o.timeLimit ?? Infinity,
    coinRespawn: o.coinRespawn ?? !tt, equalStats: o.equalStats, applyStartCoins: o.applyStartCoins, coinMode: o.coinMode,
    assists: { autoItems: !!(o.autoItems ?? o.assists?.autoItems), wideStart: !!(o.wideStart ?? o.assists?.wideStart) },
  };
}

/** Create (once) the gameplay core attached to an engine sim. */
export function attach(sim: SimApi): RaceCore {
  const have = coreOf(sim);
  if (have) return have;
  const config = configFromEngine(sim);
  const standalone = !!sim.config.options.standalone;
  const engineMode = toEngineMode(config.mode ?? 'open_heat');
  if (!config.hooks) config.hooks = modes.get(engineMode)?.(sim, config) ?? undefined;
  const { course } = config;
  const seed = config.seed ?? 1;
  let cls = speedClassById(config.classId ?? 'standard');
  const h = handlingOf(sim);
  const own = nativeClass(sim, cls.id, cls.scale);
  if (own) cls = { ...cls, scale: own.scale, boostGain: own.mods.boostGain ?? 1 };
  const t = JSON.parse(JSON.stringify(h.t));
  const hold = config.countdown ?? FLOW.countdown;
  const cd = hold > 0 ? Math.round((hold + (config.settle ?? 0)) * SIM_HZ) : 0;

  // Default grids put the human at the back.
  const n = sim.karts.length;
  if (!standalone && !sim.config.racers && n > 1 && sim.tick === 0 && sim.config.options.backOfGrid !== false)
    sim.karts.forEach((e, i) => sim.teleport(i, sim.track.spawnPose(i === 0 ? n - 1 : i - 1)));

  const session: KartSession = { world: course.world, t, tick: sim.tick, countdownTicks: cd, karts: [], coins: (course.world.coins ?? []).map((c) => ({ ...c, respawn: 0 })), events: [], prevItem: [], freeBoost: false, coinRespawn: config.coinRespawn ?? true };
  let core: RaceCore | undefined;
  const bridge = new KartBridge(sim, session, h, (id) => (core ? respawnPose(core.race, id) : undefined));
  bridge.countdown = cd / SIM_HZ;
  bridge.classScale = h.ownClass || own ? 1 : cls.scale;
  bridge.boostGain = h.ownClass || own ? 1 : cls.boostGain;
  const racers: Racer[] = sim.karts.map((e, id) => {
    const entrant = { ...config.entrants![id] };
    const given = standalone ? undefined : sim.config.racers?.[id];
    const combo = config.equalStats ? null : nativeStats(sim, entrant.character, entrant.kart);
    const stats = config.equalStats ? defaultStats() : combo?.view ?? statsFor(entrant.character, entrant.kart);
    const name = given?.name || characterById(entrant.character).name;
    e.name = name; e.racerId = entrant.character; e.kartId = entrant.kart;
    Object.assign(e.stats, combo?.core ?? { topSpeed: stats.topSpeed, accel: stats.accel, handling: stats.handling, weight: stats.mass, grip: stats.traction, drift: stats.charge }, given?.stats ?? {});
    e.coins = entrant.coins ?? (config.applyStartCoins ? Math.floor(id / 2) : 0);
    const kart = bridge.add(e, stats);
    kart.speedScale = cls.scale;
    if (own) Object.assign(kart.cls, own.mods);
    else kart.cls.boostGain = cls.boostGain;
    const loc = course.locateOn(0, kart.pos.x, kart.pos.y, kart.pos.z);
    return {
      id, entrant, name, kart, body: e, loc,
      dist: course.delta(course.startP, loc.p), lapsDone: 0, lap: 1, place: id + 1, gap: 0,
      wrongWay: false, wrongWayTurn: 0, finished: false, out: false, finishTime: 0, lapTimes: [], input: { ...NEUTRAL },
    };
  });
  const order = [...racers].sort((a, b) => b.dist - a.dist || a.id - b.id).map((r, i) => ((r.place = i + 1), r.id));
  const laps = course.closed ? (config.laps ?? course.laps) : 1;
  const hooks = (sim as RaceSim).hooks;
  const has = (slot: string) => !hooks || hooks.some((q) => q.slot === slot && !q.stub);
  if (!has('items')) config.items = { enabled: false };
  const race = {
    config, course, seed, mode: config.mode ?? 'open_heat', speedClass: cls, tier: config.tier ?? cls.id,
    topSpeed: own?.topSpeed ?? t.speed.topSpeed * cls.scale, session, sim, racers, order,
    phase: cd > 0 ? 'countdown' : 'racing', tick: sim.tick, time: cd ? -cd / SIM_HZ : 0,
    laps, segments: course.closed ? laps : course.sectors.length + 1, totalDist: course.lapLength * laps,
    events: [], result: null,
  } as unknown as Race;
  const humanIds = racers.filter((r) => r.entrant.controller === 'human' || (r.entrant.proxyHuman && !standalone)).map((r) => r.id);
  const flow = createFlow(race, humanIds);
  race.segments = flow.st.segments;
  core = sim.services[SERVICE] = {
    flow, ext: new ExternalMoves(flow, sim.karts), carries: new Carries(sim, flow.loc), obs: racers.map((r) => ({ pos: r.kart.pos, heading: 0, speed: 0 })), wait: racers.map(() => 0),
    race, bridge, team: null, drivers: racers.map(() => null), auto: [], inputs: racers.map(() => ({ ...NEUTRAL })),
    ctx: { world: course.world, events: session.events, t, dt: SIM_DT },
    wrongT: racers.map(() => 0), prevPlace: racers.map((r) => r.place), lastHumanAt: -1, goTick: sim.tick + cd, lead: racers.map(() => -1),
    humanIds,
    mirror: baseMirror(),
    assists: new Assists(race),
    coins: new CoinField(race, config.coinMode ?? 'personal', Math.max(0, sim.karts.findIndex((k) => k.kind === 'player')), (k) => bridge.coins(k, 1, true)),
  };
  sim.services.race = race;
  pullFlow(core);
  race.items = createItemSystem(race, config.items?.rules ?? {});
  sim.services.items = race.items;
  const loadout = config.items?.loadout;
  if (loadout) for (const r of racers) for (const id of loadout) race.items.give(r.id, id);
  if (has('ai')) {
    core.team = (config.ai ?? createAiTeam)(race);
    for (const r of racers) if (r.entrant.controller === 'ai') core.drivers[r.id] = core.team.driver(race, r);
  }
  wireFlow(core);
  config.hooks?.init?.(race);
  mirrorRace(core);
  mirrorItems(core, true);
  return core;
}

function createFlow(race: Race, humans: number[]): RaceFlow {
  const { config, course } = race;
  const f = RaceFlow.create(courseLocator(course), race.racers.map((r) => ({ human: humans.includes(r.id), pos: r.kart.pos })), {
    laps: race.laps, startS: course.startP, finishS: course.finishP, sectors: course.sectors, countdown: 0,
    finishGrace: config.finishGrace, stragglerLimit: config.stragglerLimit, timeLimit: config.timeLimit ?? 600,
    topSpeed: race.topSpeed, gates: config.gates, points: POINTS,
    rules: { ...(course.track && { lostAt: FLOW.progress.lostCity }), rebaseExternal: !race.sim.config.options.standalone, ...config.rules },
  });
  f.external = true;
  f.st.started = true;
  return f;
}

function wireFlow(c: RaceCore) {
  const { race } = c, h = race.config.hooks;
  if (!h) return;
  c.flow.cb = {
    compare: h.compare && ((a, b) => h.compare!(race, race.racers[a.id], race.racers[b.id])),
    onGate: h.onGate && ((_, r, g, n, t) => { pullFlow(c); sendFlow(c); h.onGate!(race, race.racers[r.id], g, n, t); pushFlow(c); }),
    onFinish: h.onFinish && ((_, r) => { pullFlow(c); sendFlow(c); h.onFinish!(race, race.racers[r.id]); pushFlow(c); }),
  };
}

/** Mirror flow state onto the public racers. */
function pullFlow(c: RaceCore) {
  const { race } = c, st = c.flow.st;
  const left = race.session.countdownTicks;
  race.settling = left > 0 && left >= Math.round((race.config.countdown ?? FLOW.countdown) * SIM_HZ) && !!race.config.settle;
  race.count = left > 0 && !race.settling ? Math.ceil(left / SIM_HZ) : 0;
  race.finalCueBy = st.finalCue;
  race.stragglerLeft = st.stragglerLeft;
  for (let i = 0; i < st.order.length; i++) race.order[i] = st.order[i];
  for (const r of race.racers) {
    const f = st.racers[r.id];
    r.dist = f.dist; r.place = f.place; r.shownPlace = f.shown; r.gap = f.gap; r.splits = f.splits; r.missed = f.missed > 0;
    r.wrongWay = f.wrongWay; r.wrongWayTurn = f.wrongTurn;
    r.finished = f.finished; r.finishTime = f.finished ? f.finishTime : 0; r.out = f.out;
    r.lap = Math.min(race.segments, f.seg + 1);
    r.lapsDone = f.finished ? race.laps : race.course.closed ? f.seg : 0;
    if (r.lapTimes !== f.segTimes) r.lapTimes = f.segTimes;
    c.wrongT[r.id] = f.wrongT; c.prevPlace[r.id] = f.place;
  }
}

/** Adopt edits made directly to public racer state. */
function pushFlow(c: RaceCore) {
  for (const r of c.race.racers) {
    const f = c.flow.st.racers[r.id];
    if (r.dist !== f.dist) c.flow.rebase(r.id, r.kart.pos, r.dist);
    if (r.out && !f.out) c.flow.eliminate(r.id);
    if (r.finished && !f.finished) { f.finished = true; f.finishTime = r.finishTime; f.seg = c.flow.st.segments; }
    if (r.lapTimes !== f.segTimes) f.segTimes = r.lapTimes;
  }
}

function sendFlow(c: RaceCore) {
  if (!c.flow.events.length) return;
  const h = c.race.config.hooks;
  for (const e of c.flow.drain()) sendOne(c, e, h);
}

function sendOne(c: RaceCore, e: FlowEvent, h: RaceHooks | undefined) {
  const { race } = c, r = race.racers[e.racer];
  switch (e.type) {
    case 'checkpoint': emitRace(race, 'checkpoint', r.id, e.value); h?.onCheckpoint?.(race, r, e.value, e.other, e.time); break;
    case 'missed': emitRace(race, 'missedCheckpoint', r.id, e.value); break;
    case 'segment': emitRace(race, 'lap', r.id, e.value + 1); h?.onLap?.(race, r, e.value + 1, e.time); break;
    case 'finalSegment': emitRace(race, 'finalLap', r.id, e.value + 1); break;
    case 'finalCue': emitRace(race, 'finalCue', r.id, e.value + 1); break;
    case 'gate': emitRace(race, 'gate', r.id, e.value, e.other); break;
    case 'overtake': if (!r.finished) emitRace(race, 'overtake', r.id, e.value, e.other); break;
    case 'wrongWay': case 'wrongWayEnd': emitRace(race, e.type, r.id); break;
    case 'recover': recoverRacer(race, r.id); break;
    case 'finish': emitRace(race, 'finished', r.id, e.value); break;
    case 'eliminate':
      race.items.clear(r.id);
      r.body.kind = 'ghost';
      emitRace(race, 'eliminated', r.id, e.value);
      break;
    case 'settle': case 'countdown': case 'go': case 'routeEnter': case 'routeExit': case 'done': break;
    default: { const never: never = e.type; void never; }
  }
}

function flushFlow(c: RaceCore) { pullFlow(c); sendFlow(c); }

/** Choose a respawn pose at or behind the racer's validated progress. */
export function respawnPose(race: Race, id: number): Pose {
  const { course } = race, r = race.racers[id], c = coreOf(race.sim)!;
  const spot = c.flow.planRespawn(id);
  let pose: Pose;
  if (!spot) pose = { ...course.world.respawn(r.kart.pos.x, r.kart.pos.y, r.kart.pos.z) };
  else if (course.track) {
    const tp = course.track.respawnPose(spot.s);
    const l = course.locateOn(0, tp.pos.x, tp.pos.y, tp.pos.z, spot.s);
    const d = course.delta(spot.s, l.p);
    // Respect an authored point just behind; otherwise stay where planned.
    if (d <= 0.5 && d > -8) { pose = { ...tp.pos, heading: tp.heading }; c.flow.retarget(id, spot.dist + Math.min(0, d)); }
    else pose = { ...course.track.pointAt(spot.s, 0, course.track.def.main.id), heading: course.poseAt(0, spot.s).heading };
  } else pose = course.poseAt(0, spot.s, spot.lateral);
  if (spot) c.wait[id] = 0;
  const own = race.config.hooks?.respawn?.(race, r, pose);
  if (own && spot) c.flow.cancelRespawn(id);
  return own ?? pose;
}

/** Move a racer and carry its progress along (debug and modes). `dist` defaults to the nearest reading. */
export function placeRacer(race: Race, id: number, pose: Pose, dist?: number, speed = 0): void {
  const c = coreOf(race.sim)!, r = race.racers[id];
  placeKart(r.kart, pose, speed);
  c.flow.rebase(id, r.kart.pos, dist);
  const f = c.flow.st.racers[id].fix;
  race.course.locateOn(f.route, pose.x, pose.y, pose.z, race.course.routeS(f.route, f.s), r.loc);
  c.flow.rank();
  flushFlow(c);
}

/** Finish a racer now, for modes with their own end condition. */
export function finishRacer(race: Race, id: number, time = race.time): void {
  const c = coreOf(race.sim)!;
  pushFlow(c);
  c.flow.finish(id, time);
  flushFlow(c);
}

function driver(c: RaceCore, id: number): AiDriver | null {
  return c.team ? (c.drivers[id] ??= c.team.driver(c.race, c.race.racers[id])) : null;
}
/** Hand a racer to the AI (true) or back to external input (false). */
export function setAutopilot(race: Race, racer: number, on: boolean): void {
  const c = coreOf(race.sim)!;
  c.auto[racer] = on;
  if (on) driver(c, racer);
}
/** Change a racer's assists mid-race, e.g. from the pause menu. */
export function setAssists(race: Race, racer: number, assists: RaceAssists): void { coreOf(race.sim)!.assists.set(racer, assists); }
export const assistsOf = (race: Race, racer: number): RaceAssists => coreOf(race.sim)!.assists.get(racer);

/** Choose whose personal coins the coin entities show. Defaults to the first player. */
export function setCoinViewer(race: Race, racer: number): void { coreOf(race.sim)!.coins.show(racer); }

export const driverOf = (race: Race, racer: number) => coreOf(race.sim)!.drivers[racer];

export function recoverRacer(race: Race, racer: number): void { startRecovery(race.racers[racer].kart); }

export function eliminate(race: Race, ...ids: number[]): void {
  const c = coreOf(race.sim)!;
  pushFlow(c);
  c.flow.eliminate(...ids);
  flushFlow(c);
}

// ------------------------------------------------------------------ phases

function beginTick(c: RaceCore) {
  const { race } = c;
  if (race.tick === race.sim.tick + 1) return;
  for (const r of race.racers) c.bridge.sync(r.kart);
  race.events.length = 0;
  c.mirror.sent = 0;
  race.session.events.length = 0;
  race.tick = race.session.tick = race.sim.tick + 1;
  if (!c.ext.any()) return;
  pushFlow(c);
  c.ext.adopt((id) => {
    const { kart: k, loc } = race.racers[id], f = c.flow.st.racers[id].fix;
    race.course.locateOn(f.route, k.pos.x, k.pos.y, k.pos.z, race.course.routeS(f.route, f.s), loc);
  });
  c.flow.rank();
  flushFlow(c);
}

function aiPhase(c: RaceCore) {
  beginTick(c);
  const { race } = c;
  c.team?.update?.(race);
  for (const r of race.racers) {
    const mem = c.inputs[r.id];
    mem.paceCap = undefined; mem.boostCap = undefined;
    if (r.out) continue;
    const kind = r.body.kind;
    if (!(c.auto[r.id] ?? (kind === 'ai' || (kind === 'player' && r.finished)))) continue;
    const d = driver(c, r.id);
    if (!d) continue;
    const inp = d.drive(race, r);
    writeInput(inp, race.sim.inputs[r.id]);
    mem.paceCap = inp.paceCap; mem.boostCap = inp.boostCap;
  }
}

function prePhase(c: RaceCore) {
  beginTick(c);
  const { race, bridge, ctx } = c, s = race.session, st = race.sim.status;
  const before = s.countdownTicks;
  if (before > 0) {
    if (before % SIM_HZ === 0 && before <= Math.min(3, Math.ceil(race.config.countdown ?? FLOW.countdown)) * SIM_HZ) emitRace(race, 'countdown', -1, before / SIM_HZ);
    s.countdownTicks--;
    bridge.countdown = st.countdown = s.countdownTicks / SIM_HZ;
    race.time = -st.countdown;
  }
  for (const r of race.racers) {
    const f = race.sim.inputs[r.id], inp = readInput(f, c.inputs[r.id]) as RacerInput, k = r.kart;
    r.input = inp;
    let hold = before > 1 || (r.out && !race.config.hooks?.driveOut?.(race, r, f));
    const queued = bridge.takeRecover(r.id);
    if (queued) f.respawn = true;
    if (!bridge.h.exactHits) {
      if (before > 0) c.lead[r.id] = inp.throttle > 0.5 ? (c.lead[r.id] < 0 ? before / SIM_HZ : c.lead[r.id]) : -1;
      else if (k.stallTime > 0) hold = true;
      if (before === 1 && c.assists.isWide(r.id)) c.lead[r.id] = wideLead(c.lead[r.id], s.t.launch);
    } else if (before === 1 && c.assists.isWide(r.id)) {
      const nat = bridge.svc?.state(r.id);
      const lead = nat ? Math.max(nat.launchCharge ?? -1, nat.launchHold || -1) : -1;
      if (lead >= 0) {
        nat.launchCharge = wideLead(lead, s.t.launch);
        if (nat.launchHold !== undefined) nat.launchHold = Math.max(0, nat.launchCharge);
      }
    }
    r.body.mods.canDrive = !hold;
    let speed = bridge.classScale * Math.min(1, Math.max(0.3, (k.boostTime > 0 ? inp.boostCap : inp.paceCap) ?? 1)), steer = 1, off = 1;
    if (before === 0 && k.mode !== 'knocked') {
      let out: KartInput = inp;
      for (const m of race.items.moves) {
        if (m.filter) out = m.filter(k, out, ctx);
        if (m.speedScale) speed *= m.speedScale(k, ctx);
        if (m.steerScale) steer *= m.steerScale(k, ctx);
        if (m.offroadScale) off *= m.offroadScale(k, ctx);
      }
      if (race.items.moves.length) writeInput(out, f);
      if (k.invulnTime > 0) off = 0;
    }
    if (queued && r.body.prevInput.respawn) r.body.prevInput.respawn = false;
    if (queued) { f.respawn = true; const nat = bridge.svc?.state(r.id); if (nat) nat.prevRecover = false; }
    if (!bridge.h.exactHits && f.respawn && before === 0) { if (!r.body.prevInput.respawn) recoverRacer(race, r.id); f.respawn = false; }
    r.body.mods.topSpeed *= speed; r.body.mods.handling *= steer; r.body.mods.offroad *= off;
    bridge.sync(k);
  }
  if (before === 1) {
    race.phase = 'racing';
    st.phase = 'racing';
    emitRace(race, 'go');
  }
  if (before > 0) mirrorRace(c);
}

function postPhase(c: RaceCore) {
  const { race, bridge } = c, { course, session: s } = race;
  race.time = (race.tick - c.goTick) / SIM_HZ;
  for (const r of race.racers) { bridge.pull(r.kart, SIM_DT); bridge.afterStep(r.kart); }
  if (race.phase === 'countdown') { mirrorRace(c); return; }
  if (!bridge.h.exactHits && race.tick === c.goTick)
    for (const r of race.racers) {
      const l = s.t.launch, q = launchQuality(c.lead[r.id], s.t);
      if (q < 0) { r.kart.stallTime = l.stallDuration; race.sim.emit('rocketStart', { kart: r.id, quality: 'burnout' }); }
      else if (q > 0) {
        race.sim.emit('rocketStart', { kart: r.id, quality: q > 0.8 ? 'perfect' : 'good' });
        bridge.boost(r.kart, l.minDuration + (l.maxDuration - l.minDuration) * q, 'launch', 0, s.t.boost.launchMult);
      }
    }
  const mv = race.items.moves;
  for (let i = 0; i < mv.length; i++) if (mv[i].after) for (const r of race.racers) { mv[i].after!(r.kart, r.input, c.ctx); bridge.sync(r.kart); }
  c.coins.step();

  stepFlow(c);
  mirrorRace(c);
}

const hint = makeLoc();
function stepFlow(c: RaceCore) {
  const { race } = c, { course } = race, flow = c.flow;
  pushFlow(c);
  const evs = race.session.events;
  for (let i = 0; i < evs.length; i++) if (evs[i].type === 'respawn' || evs[i].type === 'recoverStart') c.ext.outside[evs[i].kart] = true;
  for (const r of race.racers) {
    const k = r.kart, o = c.obs[r.id], f = flow.st.racers[r.id];
    const landed = c.ext.outside[r.id];
    if (landed) c.ext.outside[r.id] = false;
    const carrying = k.mode === 'recover';
    if (carrying || landed) {
      c.wait[r.id] = 0;
      // The controller started a recovery by itself: send it to our spot.
      if (f.respawnAt === null && flow.st.rules.progress && flow.st.rules.gatedRespawn) {
        const pose = respawnPose(race, r.id);
        if (f.respawnAt !== null) {
          if (carrying) { if (!c.bridge.redirect(r.id, pose)) c.flow.cancelRespawn(r.id); }
          else placeKart(k, pose);
        }
      }
    } else if (f.respawnAt !== null && ++c.wait[r.id] > 3) c.flow.cancelRespawn(r.id);
    o.pos = k.pos; o.heading = k.heading; o.speed = k.speed;
    o.recovering = carrying || (f.respawnAt !== null && !landed);
    o.stunned = k.mode === 'knocked';
    o.grounded = k.mode === 'ground';
    o.loose = k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall' || (k.mode === 'air' && k.airTime > 0.3) || !!r.body.ext.track?.fly;
    o.carry = carrying ? null : c.carries.of(r.id, f.fix.s);
  }
  flow.syncClock(race.tick - c.goTick);
  flow.endTick(c.obs);
  for (const r of race.racers) {
    const k = r.kart, f = flow.st.racers[r.id].fix, prev = r.loc.route;
    if (k.mode === 'recover' && flow.st.rules.progress) continue;
    // Keep the familiar course lookup for AI, anchored on the gated fix.
    hint.route = Math.abs(course.delta(r.loc.p, f.s)) > 30 ? 0 : r.loc.route;
    hint.p = f.s; hint.s = course.routeS(hint.route, f.s);
    course.locate(k.pos.x, k.pos.y, k.pos.z, hint, r.loc);
    if (r.loc.route !== prev) {
      if (prev) emitRace(race, 'routeExit', r.id, prev);
      if (r.loc.route) emitRace(race, 'routeEnter', r.id, r.loc.route);
    }
  }
  flushFlow(c);
}

function itemsPhase(c: RaceCore) {
  const { race } = c;
  if (race.phase === 'countdown') return;
  if (race.items.enabled) for (let i = 0; i < race.racers.length; i++) c.assists.items(race.racers[i], c.inputs[i]);
  const hold = race.config.hooks?.holdItem;
  if (hold) for (let i = 0; i < c.inputs.length; i++) if (c.inputs[i].useItem && hold(race, race.racers[i])) c.inputs[i].useItem = false;
  race.items.step(race, c.inputs, race.session.events);
  for (const r of race.racers) c.bridge.sync(r.kart);
  mirrorItems(c);
}

function endPhase(c: RaceCore) {
  const { race } = c;
  if (race.phase === 'countdown') return;
  race.config.hooks?.afterStep?.(race);
  if (race.phase !== 'done') {
    const st = c.flow.st;
    if (race.config.hooks) { pushFlow(c); st.ended = c.flow.checkEnd(); flushFlow(c); }
    c.lastHumanAt = st.lastHuman;
    if (st.phase === 'finishing') race.phase = 'finished';
    const custom = race.config.hooks?.shouldEnd?.(race);
    if (custom ?? st.ended) finishRace(race);
  }
  if (race.config.hooks || c.mirror.sent < race.events.length) mirrorRace(c);
}

export function finishRace(race: Race): RaceResult {
  if (race.result) return race.result;
  race.phase = 'done';
  const c = coreOf(race.sim)!;
  pushFlow(c);
  const rows = c.flow.end();
  flushFlow(c);
  const result: RaceResult = {
    courseId: race.course.id, classId: race.speedClass.id, mode: race.mode,
    rows: rows.map((row) => {
      const r = race.racers[row.racer];
      return {
        place: row.place, racer: r.id, character: r.entrant.character, kart: r.entrant.kart, name: r.name, controller: r.entrant.controller,
        time: row.time, estimated: row.estimated, bestLap: row.best, lapTimes: row.segTimes, points: row.points,
        ...(r.entrant.member && { member: r.entrant.member }), ...(row.out && { out: true }),
      };
    }),
  };
  race.config.hooks?.onResults?.(race, result);
  race.result = result;
  emitRace(race, 'resultsReady');
  return race.result;
}

/** Rebuild the core from restored engine state. */
function restore(sim: SimApi) {
  coreOf(sim)?.bridge.dispose();
  delete sim.services[SERVICE];
  const saved = sim.karts.map((k) => ({ p: { ...k.progress, lapTimes: [...k.progress.lapTimes] }, coins: k.coins }));
  const status = { ...sim.status };
  const keep = sim.entities.filter((e) => !e.data.gp);
  sim.entities.splice(0, sim.entities.length, ...keep);
  const c = attach(sim);
  if (status.phase === 'racing' || status.phase === 'finished') {
    c.race.session.countdownTicks = 0; c.bridge.countdown = 0; c.race.phase = 'racing';
    c.goTick = sim.tick - Math.round(status.clock * SIM_HZ);
  }
  c.race.racers.forEach((r, i) => {
    const { p, coins } = saved[i];
    r.body.coins = coins;
    c.bridge.pull(r.kart, 0);
    const f = c.flow.st.racers[i];
    c.flow.rebase(i, r.kart.pos, p.distance);
    c.race.course.locateOn(f.fix.route, r.kart.pos.x, r.kart.pos.y, r.kart.pos.z, c.race.course.routeS(f.fix.route, f.fix.s), r.loc);
    f.segTimes = p.lapTimes; f.segStart = p.lapTimes.reduce((a, b) => a + b, 0);
    f.finished = p.finished; f.finishTime = p.finishTime ?? 0;
    if (p.finished) f.seg = c.flow.st.segments;
  });
  c.flow.rank();
  c.flow.st.shownOrder = [...c.flow.st.order];
  c.flow.st.order.forEach((id, i) => (c.flow.st.racers[id].shown = i + 1));
  flushFlow(c);
  mirrorRace(c);
}

// ------------------------------------------------------------------ engine hooks

const on = (f: (c: RaceCore) => void) => (sim: SimApi) => f(coreOf(sim) ?? attach(sim));
const init = on(() => {});
export const raceHook: StepHooks = { id: 'race', slot: 'race', order: 0, enabled, init, onEvent: (sim, e) => { const c = coreOf(sim); c?.bridge.onEvent(e); if (e.type === 'respawn') c?.ext.respawned(e.kart, c.race.tick !== sim.tick + 1); }, input: on(beginTick), preStep: on(prePhase), postStep: on(postPhase), lateStep: on((c) => { endPhase(c); c.ext.mark(); }), onRestore: restore };
export const aiHook: StepHooks = { id: 'ai', slot: 'ai', order: 10, enabled, init, input: on(aiPhase) };
export const itemsHook: StepHooks = { id: 'items', slot: 'items', order: 20, enabled, init, postStep: on(itemsPhase) };

// ------------------------------------------------------------------ standalone

/** Build a self-contained race inside an engine RaceSim. */
export function createRace(config: RaceConfig): Race {
  const seed = config.seed ?? 1;
  const full: RaceConfig = { ...config, seed, entrants: config.entrants ?? makeGrid(seed) };
  const cfg: EngineConfig = {
    seed, mode: toEngineMode(config.mode ?? 'open_heat'), laps: config.laps ?? config.course.laps, speedClass: config.classId ?? 'standard',
    items: config.items?.enabled ?? true, skipCountdown: config.countdown === 0,
    racers: full.entrants!.map((e) => ({ racerId: e.character, kartId: e.kart, kind: e.controller === 'ai' ? 'ai' as const : 'player' as const })),
    options: { standalone: full },
  };
  const track = config.course.track ?? trackFromCourse(config.course);
  const hooks = [raceHook, aiHook, itemsHook].map((h) => ({ ...h, enabled: () => true }));
  if (config.course.track) (hooks as StepHooks[]).push(...trackHooks());
  return raceOf(new RaceSim(track, config.controller ?? makeController(cfg), hooks, cfg))!;
}

/** Advance one tick. `inputs` is indexed by racer id; AI-driven slots are ignored. */
export function stepRace(race: Race, inputs: readonly (RacerInput | undefined)[] = []): void {
  const sim = race.sim as RaceSim;
  for (let i = 0; i < sim.inputs.length; i++) writeInput(inputs[i] ?? NEUTRAL, sim.inputs[i]);
  sim.step();
  if (sim.tick % 240 === 0) sim.drainEvents();
}

export function hashRace(race: Race): string {
  return hashSeed(JSON.stringify([race.racers.map((r) => [r.kart.pos, r.kart.heading, r.kart.speed, r.kart.coins, r.dist]), race.items.racers.map((r) => r.slots), race.items.entities.map((e) => e.pos)])).toString(16);
}

/** Run to completion. `onTick` sees every tick's events. */
export function runRace(config: RaceConfig, onTick?: (race: Race) => void): Race {
  const race = createRace({ timeLimit: 400, ...config });
  while (race.phase !== 'done') {
    stepRace(race);
    onTick?.(race);
  }
  return race;
}
