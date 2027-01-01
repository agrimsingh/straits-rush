// Tactics balance in full races.
// npm run headless -- src/sim/ai/tactics/testing/measure.ts out.json [--races 16] [--laps 2] [--set greybox:standard,test_loop:casual] [--tune JSON]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Rng } from '../../../../core/rng';
import { itemDef } from '../../../items/catalog';
import type { ItemId } from '../../../items/types';
import { raceJobConfig, wrapRace } from '../../../race/batch/courserace';
import { aggregate } from '../../../race/batch/metrics';
import { runJob, type BatchJob, type RaceRecord } from '../../../race/batch/runner';
import type { Course } from '../../../race/course';
import { sharedCourse } from '../../../race/engine/track';
import { FIXTURE_IDS, fixtureCourse } from '../../../race/fixtures';
import { createRace, stepRace } from '../../../race/race';
import { createFallbackTrack } from '../../../fallback/track';
import { createTrackRuntime, tracks } from '../../../registry';
import { loadWorld, world } from '../../../world';
import { makeAiFactory } from '../../index';
import type { AiNav, Tactics } from '../../types';
import { createTactics, TACTICS_TUNING, type TacticsLog } from '../index';

const SELF = 'src/sim/ai/tactics/testing/measure.ts';
const DEFAULT_SET = 'greybox:standard,marina-night:standard,test_loop:standard,test_sprint:standard,test_streets:standard,gen77:casual';
type Counts = Record<string, number>;
interface Out { set: string; rec: RaceRecord; c: Counts; trace?: number[][]; routes?: unknown }

const inc = (m: Counts, k: string, v = 1) => { m[k] = (m[k] ?? 0) + v; };
const fam = (id: ItemId | null) => (id ? (itemDef(id)?.family ?? id) : 'none');

/** A generated three-row circuit like the ones used in review. */
function generated(id: string): Course {
  const rng = new Rng(id), dir = rng.chance(0.5) ? 1 : -1;
  const a1 = rng.range(0.05, 0.18), f1 = rng.pick([2, 3, 4]), ph = rng.range(0, 6);
  const points = Array.from({ length: 140 }, (_, i) => {
    const a = ((dir * i) / 140) * Math.PI * 2, r = 230 * (1 + a1 * Math.sin(a * f1 + ph) + 0.08 * Math.sin(a * 5 + ph * 2));
    return { x: r * Math.cos(a) * 1.2, y: 0, z: r * Math.sin(a) * 0.9, width: 17, walls: 'both', shoulder: 2 };
  });
  const def = { id, name: id, layout: 'circuit', laps: 2, inCity: false, main: { id: 'main', points }, pickups: [] as unknown[] };
  const rt = createFallbackTrack(def as never);
  for (let k = 0; k < 3; k++) for (const l of [-6, -3, 0, 3, 6]) def.pickups.push({ kind: 'itemBox', pos: rt.pointAt(200 + (k * rt.length) / 3, l) });
  return sharedCourse(createFallbackTrack(def as never));
}

const cache = new Map<string, Course>();
async function courseOf(id: string): Promise<Course> {
  if (cache.has(id)) return cache.get(id)!;
  let c: Course;
  if (FIXTURE_IDS.includes(id)) c = fixtureCourse(id);
  else if (id.startsWith('gen')) c = generated(id);
  else {
    const def = tracks.get(id)!;
    if (def.inCity) await loadWorld();
    c = sharedCourse(createTrackRuntime(def, def.inCity ? [...world.colliders] : []));
  }
  cache.set(id, c);
  return c;
}

async function one(set: string, job: BatchJob, keep: boolean): Promise<Out> {
  const course = await courseOf(job.course);
  const c: Counts = {};
  let log: TacticsLog = { uses: [], routes: [] }, nav: AiNav | undefined;
  const tac: Tactics[] = [], shift: number[] = [], urg: number[] = [], routeOf: number[] = [];
  const ai = makeAiFactory({ tactics: (race, n) => {
    nav = n;
    const team = createTactics(race, n);
    log = team.record();
    const make = team.create.bind(team);
    team.create = (r, me, p) => {
      const t = (tac[me.id] = make(r, me, p));
      return { debug: t.debug, decide(a, b, v, s) {
        const plan = t.decide(a, b, v, s);
        shift[b.id] = plan.urgency > 0 ? (plan.offset - v.preferred) * Math.min(1, plan.urgency / 0.5) : 0;
        urg[b.id] = plan.urgency; routeOf[b.id] = v.route;
        return plan;
      } };
    };
    return team;
  } });
  const race = createRace({ ...raceJobConfig({ ...job, spread: false }, course), ai });
  const n = race.racers.length;
  const hitTimes: number[] = [];
  const rows = [...new Set(course.pickups.filter((p) => p.route === 0).map((p) => Math.round(p.s)))];
  const hist = race.racers.map(() => ({ off: [] as number[], route: 0, calm: 0 }));
  const prevShift = new Array(n).fill(0), lastDir = new Array(n).fill(0), lastMove = new Array(n).fill(-9);
  const trace: number[][] = [];
  const logged = new Map<number, number>();
  let seenRoutes = 0;
  const rec = await runJob(() => wrapRace(race, () => {
    stepRace(race);
    const t = race.time;
    for (const e of race.items.events) {
      const f = fam(e.item);
      if (e.type === 'used') inc(c, `${f}.uses`);
      else if (e.type === 'spawned') logged.set(e.entity, t);
      else if (e.type === 'hit') {
        inc(c, `${f}.hits`); hitTimes.push(t);
        const r = race.racers[e.racer];
        if (rows.length) { inc(c, 'hitsAll'); const d = Math.min(...rows.map((s) => course.delta(s, r.loc.p)).map((x) => (x < 0 ? x + course.length : x))); if (d < 250) inc(c, 'hitsNearRow'); }
        if (f === 'durian_trap') { const age = t - (logged.get(e.entity) ?? t); inc(c, age < 1.5 ? 'trapQuick' : 'trapLate'); }
      } else if (e.type === 'blocked') { inc(c, `${f}.blocks`); if (e.by === 'chope_lane') inc(c, 'guardBlocks'); }
      else if (e.type === 'destroyed' && e.reason === 'clash') inc(c, `${f}.clash`);
    }
    for (const e of log.routes.slice(seenRoutes)) {
      if (e.abort) continue;
      const it = race.items.racers[e.racer];
      const need = course.routes[e.split].info.boosts ?? 0;
      if (need > 0) {
        const role = (i: number) => { const s = it.slots[i]; return s.id && s.roll <= 0 ? itemDef(s.id).role : ''; };
        inc(c, 'boostOffers');
        if (role(0) === 'boost' || role(0) === 'invincibility') inc(c, 'boostFront');
        else if (role(1) === 'boost') inc(c, 'boostReserve');
      }
    }
    seenRoutes = log.routes.length;
    if (race.tick % 6 || race.phase === 'countdown') return;
    for (let i = 0; i < n; i++) {
      const r = race.racers[i], h = hist[i];
      if (r.finished || routeOf[i] === undefined) continue;
      const mode = String(tac[i].debug?.().mode);
      inc(c, `mode.${mode}`);
      const mv = shift[i] - prevShift[i];
      prevShift[i] = shift[i];
      if (Math.abs(mv) > 1 && mode !== 'busy') {
        inc(c, 'jumps');
        const d = Math.sign(mv);
        if (d === -lastDir[i] && t - lastMove[i] < 1) inc(c, 'reversals');
        lastDir[i] = d; lastMove[i] = t;
      }
      if (keep && i === 6 && t < 100) trace.push([+t.toFixed(2), +r.loc.offset.toFixed(2), +shift[i].toFixed(2)]);
      const k = r.kart.mode;
      if (k !== 'ground' || r.loc.route !== h.route || routeOf[i] !== r.loc.route) { h.off.length = 0; h.route = r.loc.route; continue; }
      h.off.push(r.loc.offset);
      if (h.off.length > 51) h.off.shift();
      if (h.off.length < 11) continue;
      inc(c, 'samples');
      if (t < h.calm) continue;
      const a = Math.abs(r.loc.offset - h.off[h.off.length - 11]);
      const b = h.off.length > 50 ? Math.abs(r.loc.offset - h.off[0]) : 0;
      if (a > 4) { inc(c, 'swerveFast'); h.calm = t + 1; } else if (b > 12) { inc(c, 'swerveWide'); h.calm = t + 2.5; }
    }
  }), job, () => performance.now());
  hitTimes.forEach((t, i) => { if (t - (hitTimes[i - 1] ?? -9) < 2 || (hitTimes[i + 1] ?? 1e9) - t < 2) inc(c, 'clustered'); });
  inc(c, 'hitsN', hitTimes.length);
  for (const u of log.uses) inc(c, `why.${u.role}.${u.reason}`);
  for (const u of log.routes) inc(c, u.abort ? 'routeAbort' : u.route ? 'routePick' : 'routeMain');
  return { set, rec: { ...rec, outline: undefined, incidents: [] }, c, ...(keep ? { trace, routes: course.routes.slice(1).map((r) => ({ id: r.id, kind: r.kind, info: r.info, len: r.length, p0: r.p0, gain: nav!.routeGain(r.index, 3), ok70: nav!.routeSuccess(r.index, 70) })) } : {}) };
}

const r3 = (x: number | null) => Math.round((x ?? 0) * 1000) / 1000;
function summary(outs: Out[]) {
  const m = aggregate(outs.map((o) => o.rec)), c: Counts = {};
  for (const o of outs) for (const k in o.c) inc(c, k, o.c[k]);
  const g = (k: string) => c[k] ?? 0, N = m.racers;
  const groups: Record<string, Counts> = {};
  for (const f of ['homing_kite', 'takraw_ball', 'durian_trap', 'ice_kacang', 'tow_line', 'showtime', 'sky_toll']) {
    const u = g(`${f}.uses`);
    if (u) groups[f] = { uses: u, hit: r3(g(`${f}.hits`) / u), block: r3(g(`${f}.blocks`) / u) };
  }
  const why: Record<string, Counts> = {};
  const modeShare: Counts = {};
  const totalMode = Object.keys(c).filter((k) => k.startsWith('mode.')).reduce((s, k) => s + c[k], 0);
  const mins = g('samples') / 1200;
  for (const k in c) {
    const p = k.split('.');
    if (p[0] === 'why') (why[p[1]] ??= {})[p[2]] = c[k];
    if (p[0] === 'mode') modeShare[p[1]] = r3(c[k] / totalMode);
  }
  return {
    races: m.races,
    items: groups,
    hits: { perRacer: r3(m.hits.perRacer.mean), p95: r3(m.hits.perRacer.p95), blocksPerRacer: r3(m.hits.blocksPerRacer), guardBlocks: g('guardBlocks'), chain: r3(m.hits.chainRate), tripleRaces: r3(m.hits.tripleRaces), within2s: r3(g('clustered') / (g('hitsN') || 1)), nearRow: r3(g('hitsNearRow') / (g('hitsAll') || 1)), trapQuick: r3(g('trapQuick') / (g('trapQuick') + g('trapLate') || 1)), grantsPerRacer: r3(m.hits.grantsPerRacer) },
    routes: Object.fromEntries(Object.entries(m.routes).map(([k, v]) => [k, { share: r3(v.share), gain: v.gain === null ? null : r3(v.gain), success: v.success === null ? null : r3(v.success) }])),
    boostAtSplit: { front: r3(g('boostFront') / (g('boostOffers') || 1)), reserveOnly: r3(g('boostReserve') / (g('boostOffers') || 1)), offers: g('boostOffers') },
    routeCalls: { picked: g('routePick'), main: g('routeMain'), aborted: g('routeAbort') },
    lanes: { jumpsPerMin: r3(g('jumps') / ((totalMode / 1200) || 1)), reversalsPerMin: r3(g('reversals') / ((totalMode / 1200) || 1)), fastSwervesPerMin: r3(g('swerveFast') / mins), wideSwervesPerMin: r3(g('swerveWide') / mins), modes: modeShare },
    race: { finish: m.completion.finishRate, respawns: r3(m.respawns.perRacer), wallsPer50s: r3(m.driving.wallsPer50s), drifts: r3(m.driving.driftBoostsPerRacer), gap12: r3(m.spread.firstToSecond.median), spreadPct: r3(m.spread.firstToLastPct.median), winner: r3(m.completion.winnerTime.median), overtakes: m.action.cleanOvertakes.median },
    why,
  };
}

function tune(dst: any, src: any) { for (const k in src) if (typeof src[k] === 'object' && !Array.isArray(src[k])) tune(dst[k], src[k]); else dst[k] = src[k]; }

export default async function main(argv: string[]) {
  const outFile = argv[0];
  const o: Record<string, string> = {};
  for (let i = 1; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (o.tune) tune(TACTICS_TUNING, JSON.parse(o.tune));
  if (o.child) {
    const jobs: [string, BatchJob, boolean][] = JSON.parse(readFileSync(join(o.child, 'jobs'), 'utf8'));
    for (let i = 0; i < jobs.length; i++) {
      try { writeFileSync(join(o.child, `${i}.c`), '', { flag: 'wx' }); } catch { continue; }
      const [s, j, k] = jobs[i];
      writeFileSync(join(o.child, `${i}.json`), JSON.stringify(await one(s, j, k)));
    }
    return;
  }
  const sets = (o.set ?? DEFAULT_SET).split(','), n = Number(o.races ?? 16), laps = Number(o.laps ?? 2);
  const jobs: [string, BatchJob, boolean][] = [];
  for (const s of sets) {
    const [course, classId = 'standard'] = s.split(':');
    for (let i = 0; i < n; i++) jobs.push([s, { index: i, course, classId, seed: 100 + i, items: true, laps, timeLimit: 400, trace: false, spread: true }, i === 0]);
  }
  const dir = mkdtempSync(join(tmpdir(), 'tac-'));
  writeFileSync(join(dir, 'jobs'), JSON.stringify(jobs));
  await Promise.all(Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => new Promise<void>((ok, no) => {
    const ch = spawn(process.execPath, ['scripts/headless.mjs', SELF, ...argv, '--child', dir], { stdio: ['ignore', 'ignore', 'inherit'] });
    ch.on('exit', (code) => (code ? no(new Error(`child ${code}`)) : ok()));
  })));
  const outs: Out[] = jobs.map((_, i) => JSON.parse(readFileSync(join(dir, `${i}.json`), 'utf8')));
  rmSync(dir, { recursive: true });
  const res: Record<string, unknown> = { all: summary(outs) };
  for (const s of sets) res[s] = summary(outs.filter((x) => x.set === s));
  if (!existsSync(dirname(outFile))) mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(res, null, 1));
  writeFileSync(outFile + '.extra', JSON.stringify(outs.filter((x) => x.trace).map((x) => ({ set: x.set, trace: x.trace, routes: x.routes }))));
  console.log('done', outFile);
}
