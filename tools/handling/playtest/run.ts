import { baseTopSpeed, createKart, knockKart, placeKart, setClass, stepKart } from '../../../src/sim/kart/kart';
import { registeredMoves } from '../../../src/sim/kart/moves';
import { defaultTuning, type Tuning } from '../../../src/sim/kart/tuning';
import { SIM_DT, SIM_HZ, type ClassMods, type KartEvent, type KartStats } from '../../../src/sim/kart/types';
import { createDriver, rng, type DriverModel } from './driver';
import type { Course } from './worlds';

export interface Setup { speedScale: number; mods: Partial<ClassMods> }

export interface RunOpts {
  course: Course;
  driver: DriverModel;
  seed: number;
  setup?: Setup;
  assist?: boolean;
  stats?: KartStats;
  tuning?: Tuning;
  laps?: number;
  /** Standing start instead of rolling at top speed. */
  standing?: boolean;
  /** Knock the kart out at these fractions of the distance. */
  hitsAt?: number[];
  startJitter?: boolean;
  maxTime?: number;
}

export interface RunResult {
  time: number;
  finished: boolean;
  brakeTime: number;
  wallHits: number;
  wallTime: number;
  offroad: number;
  falls: number;
  /** Distance from take-off to landing for each ramp jump. */
  jumps: number[];
  tiers: [number, number, number, number];
  assistTime: number;
  /** Tightest radius held for half a second while drifting, metres (0 if none). */
  radius: number;
}

export function runOne(o: RunOpts): RunResult {
  const t = o.tuning ?? shared;
  const { course } = o;
  const w = course.world;
  const s0 = w.probe!(course.start.x, course.start.y, course.start.z)!;
  const L = s0.length;
  let pose = course.start;
  const R = rng(o.seed + 99991);
  if (o.startJitter) pose = w.poseAt!(s0.s, (R.next() * 2 - 1) * 0.3 * s0.halfWidth);
  const k = createKart(0, pose, o.stats);
  if (o.setup) setClass(k, o.setup.speedScale, o.setup.mods);
  k.assist = !!o.assist;
  placeKart(k, pose, o.standing ? 0 : baseTopSpeed(k, t) * (o.startJitter ? 0.95 + 0.05 * R.next() : 1));
  const drv = createDriver(o.driver, o.seed, w, t);
  const goal = course.closed ? (o.laps ?? 1) * course.length : course.finish - s0.s;
  const maxTicks = Math.round(o.maxTime ?? 20 + goal / 10 * SIM_HZ);
  const r: RunResult = { time: 0, finished: false, brakeTime: 0, wallHits: 0, wallTime: 0, offroad: 0, falls: 0, jumps: [], tiers: [0, 0, 0, 0], assistTime: 0, radius: 0 };
  let arcLen = 0, arcAng = 0, win = 0;
  const ev: KartEvent[] = [];
  let last = s0.s, prog = 0, hits = 0;
  let jumpFrom: { x: number; z: number } | null = null;
  const hitsAt = o.hitsAt ?? [];
  for (let i = 0; i < maxTicks; i++) {
    ev.length = 0;
    if (hits < hitsAt.length && prog >= hitsAt[hits] * goal && k.mode === 'ground' && !k.hopping) {
      knockKart(k, t.bump.knockDuration, ev, t);
      hits++;
    }
    const wasWall = k.wallTime > 0;
    stepKart(k, drv.drive(k), w, ev, t, registeredMoves);
    if (!wasWall && k.wallTime > 0) r.wallHits++;
    if (k.wallTime > 0) r.wallTime += SIM_DT;
    if (k.driftDir !== 0) {
      arcLen += k.speed * SIM_DT;
      arcAng += Math.abs(k.yawRate) * SIM_DT;
      if (++win === SIM_HZ / 2) {
        const rad = arcLen / Math.max(1e-3, arcAng);
        if (!r.radius || rad < r.radius) r.radius = rad;
        arcLen = arcAng = win = 0;
      }
    } else arcLen = arcAng = win = 0;
    if (k.driftBraking && k.driftDir !== 0) r.brakeTime += SIM_DT;
    if (k.onOffroad && k.mode === 'ground') r.offroad += SIM_DT;
    if ((k.ext.assistActive ?? 0) > 0.05) r.assistTime += SIM_DT;
    for (const e of ev) {
      if (e.type === 'recoverStart') { r.falls++; jumpFrom = null; }
      else if (e.type === 'takeoff' && e.level === 1) jumpFrom = e.pos;
      else if (e.type === 'land' && jumpFrom) { r.jumps.push(Math.hypot(e.pos.x - jumpFrom.x, e.pos.z - jumpFrom.z)); jumpFrom = null; }
      else if (e.type === 'driftEnd') r.tiers[e.level]++;
    }
    if (i % 4 === 3 || prog > goal - 20) {
      const p = w.probe!(k.pos.x, k.pos.y, k.pos.z);
      if (p && k.mode !== 'recover') {
        let d = p.s - last;
        if (d < -L / 2) d += L; else if (d > L / 2) d -= L;
        if (Math.abs(d) < 80) prog += d;
        last = p.s;
      }
      if (prog >= goal) { r.finished = true; r.time = (i + 1) * SIM_DT - (prog - goal) / Math.max(5, k.speed); return r; }
    }
  }
  r.time = maxTicks * SIM_DT;
  return r;
}
const shared = defaultTuning();

export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
export const pct = (a: number[], q: number) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(q * b.length))] : 0; };

export function summarise(rs: RunResult[]) {
  const j = rs.flatMap((r) => r.jumps);
  const f = (g: (r: RunResult) => number) => mean(rs.map(g));
  return {
    n: rs.length,
    time: f((r) => r.time),
    timeSd: sd(rs.map((r) => r.time)),
    unfinished: rs.filter((r) => !r.finished).length,
    brake: f((r) => r.brakeTime),
    wallHits: f((r) => r.wallHits),
    wallShare: f((r) => (r.wallHits > 0 ? 1 : 0)),
    offroad: f((r) => r.offroad),
    falls: f((r) => r.falls),
    fallShare: f((r) => (r.falls > 0 ? 1 : 0)),
    jumpMean: mean(j),
    // Within-jump landing spread (p95 - p5), pairing jumps by their order in the run.
    jumpSpread: mean(Array.from({ length: Math.max(0, ...rs.map((r) => r.jumps.length)) }, (_, i) => {
      const v = rs.map((r) => r.jumps[i]).filter((x) => x !== undefined);
      return pct(v, 0.95) - pct(v, 0.05);
    })),
    jumpP5: pct(j, 0.05),
    jumpP95: pct(j, 0.95),
    tier: mean(rs.map((r) => mean([...r.tiers.flatMap((c, i) => Array<number>(c).fill(i))]))),
    tier3: f((r) => r.tiers[3]),
    assist: f((r) => r.assistTime),
    radius: mean(rs.filter((r) => r.radius > 0).map((r) => r.radius)),
  };
}
export type Summary = ReturnType<typeof summarise>;
