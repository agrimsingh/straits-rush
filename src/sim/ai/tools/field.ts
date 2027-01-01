// Default 12-racer field balance and route payoffs.
// npm run headless -- src/sim/ai/tools/field.ts field <course> [class=standard] [races=8] [laps=1] [items=0]
// npm run headless -- src/sim/ai/tools/field.ts gain <course> [class=standard]
import type { Course } from '../../race/course';
import { sharedCourse } from '../../race/engine/track';
import { FIXTURE_IDS, fixtureCourse } from '../../race/fixtures';
import { applyBoost } from '../../race/kart';
import { createRace, driverOf, placeRacer, stepRace } from '../../race/race';
import { makeGrid } from '../../race/roster';
import type { TierId } from '../../race/types';
import { createTrackRuntime, getTrackDef, tracks } from '../../registry';
import { createRuntime, defineTrack } from '../../track/adapter';
import { provingSpec } from '../../track/fixtures/proving';
import { loadWorld, world } from '../../world';
import type { Driver } from '../driver';
import { makeAiFactory, navOf } from '../index';
import { flowingCourse, technicalCourse } from './courses';
import { flatPersona, median, run, stubTactics } from './harness';

const f2 = (x: number) => Math.round(x * 100) / 100;

export async function openCourse(id: string): Promise<Course> {
  if (FIXTURE_IDS.includes(id)) return fixtureCourse(id);
  if (id === 'tech') return technicalCourse();
  if (id === 'proving') return sharedCourse(createRuntime(defineTrack(provingSpec)));
  if (/^flow\d+$/.test(id)) return flowingCourse(Number(id.slice(4)));
  const def = tracks.has(id) ? getTrackDef(id) : undefined;
  if (!def) throw new Error(`unknown course ${id}`);
  if (def.inCity) await loadWorld();
  return sharedCourse(createTrackRuntime(def, def.inCity ? [...world.colliders] : []));
}

export function fieldBalance(course: Course, classId: TierId, races: number, laps: number, items: boolean) {
  const margin: number[] = [], spread: number[] = [], mid: number[] = [], respawnAt: number[] = [];
  const hot = new Map<number, number>();
  const modes: Record<string, number> = {};
  let fin = 0, total = 0, respawns = 0, drifts = 0, eligible = 0, walls = 0, time = 0, branches = 0, swerves = 0, sampled = 0;
  for (let seed = 1; seed <= races; seed++) {
    const hist: number[][] = [], on: number[] = [], calm: number[] = [];
    const st = run({ course, classId, tier: classId, seed, laps, timeLimit: 400, items: { enabled: items } }, (r) => {
      for (const e of r.session.events) if (e.type === 'wall') {
        const b = Math.round(r.racers[e.kart].loc.p / 25) * 25;
        hot.set(b, (hot.get(b) ?? 0) + 1);
      }
      if (r.tick % 12) return;
      for (const m of r.racers) {
        if (m.finished || r.time < 4) continue;
        const mode = m.kart.mode;
        if (mode !== 'ground' && mode !== 'air') modes[mode] = (modes[mode] ?? 0) + 1;
        const h = (hist[m.id] ??= []);
        if (mode !== 'ground' || on[m.id] !== m.loc.route) { h.length = 0; on[m.id] = m.loc.route; continue; }
        h.push(m.loc.offset);
        if (h.length <= 6) continue;
        sampled++;
        // A swerve: 4 m across the road's centre-line frame in 0.6 s.
        if (Math.abs(h[h.length - 1] - h.shift()!) > 4 && r.time > (calm[m.id] ?? 0)) { swerves++; calm[m.id] = r.time + 1; }
      }
    });
    const t = [...st.times].sort((a, b) => a - b);
    if (t.length > 1) { margin.push(t[1] - t[0]); spread.push(((t[t.length - 1] - t[0]) / t[0]) * 100); mid.push(st.median); }
    fin += st.finished; total += st.total; respawns += st.respawns; drifts += st.driftBoosts; eligible += st.eligible;
    walls += st.walls; branches += st.branches; respawnAt.push(...st.respawnAt.map((x) => x.p));
    for (const x of t) time += x;
  }
  return {
    course: course.id, classId, races, laps, items, finished: fin, racers: total, respawns, respawnAt,
    winMargin: f2(median(margin)), winMarginWorst: f2(Math.max(...margin)), spreadPct: f2(median(spread)), medianFinish: f2(median(mid)),
    driftsPerRacer: f2(drifts / total), eligiblePerRacer: f2(eligible / total), wallsPer50s: f2((walls / time) * 50),
    swervesPerMin: f2((swerves / sampled) * 600), branchEntries: branches,
    secondsIn: Object.fromEntries(Object.entries(modes).map(([k, v]) => [k, Math.round(v / 10)])),
    wallSpots: [...hot].sort((a, b) => b[1] - a[1]).slice(0, 4),
  };
}

/** Measured seconds saved on each branch against the estimate. */
export function routePayoffs(course: Course, classId: TierId) {
  const entrant = () => { const e = makeGrid(1, [], 1); e[0].skill = 85; e[0].role = 'midfield'; return e; };
  const base = { course, classId, countdown: 0, settle: 0, equalStats: true, items: { enabled: false }, pacing: false, laps: 3 };
  const nav = navOf(createRace({ ...base, entrants: entrant() }));
  const drive = (ri: number, take: number, boosts: number, back: number) => {
    const R = course.routes[ri], N = nav.data.routes[ri];
    const r = createRace({ ...base, entrants: entrant(), ai: makeAiFactory({ spread: 0, persona: () => flatPersona(), traversalMoves: false, tactics: stubTactics((_r, _m, _v, _s, p) => { p.route = take; }) }) });
    const m = r.racers[0], a = R.p0 - 80, b = R.p1 + 60;
    placeRacer(r, 0, course.poseAt(0, a - back, nav.lineOffset(0, a - back)), undefined, r.topSpeed);
    let t0 = -1, fired = 0, took = false;
    for (let i = 0; i < 120 * 90; i++) {
      stepRace(r);
      if ((driverOf(r, 0) as Driver).view.route === ri) took = true;
      const d = course.delta(R.p0, m.loc.p), s = d < 0 ? d : course.routeS(ri, m.loc.p);
      if (fired < boosts && s >= N.boostAt && !(m.kart.boostSource === 'item' && m.kart.boostTime > 0.1)) {
        applyBoost(m.kart, r.session.t.boost.itemDuration, 'item', [], 0, r.session.t);
        fired++;
      }
      if (t0 < 0 && course.delta(a, m.loc.p) >= 0) t0 = r.time;
      if (t0 >= 0 && course.delta(b, m.loc.p) >= 0) return take && !took ? NaN : r.time - t0;
    }
    return NaN;
  };
  return course.routes.slice(1).map((R) => {
    const need = R.info.boosts ?? 0;
    const g = [60, 75, 90].map((k) => drive(R.index, 0, need, k) - drive(R.index, R.index, need, k)).filter(Number.isFinite);
    return { course: course.id, classId, route: R.id, kind: R.kind, boosts: need, authored: R.info.gain === undefined ? null : f2(R.info.gain), estimate: f2(nav.data.routes[R.index].gain), measured: g.length ? f2(g.reduce((x, y) => x + y) / g.length) : null };
  });
}

export default async function main([cmd = 'field', id = 'greybox', cls = 'standard', n = '8', laps = '1', items = '0']: string[]) {
  const c = await openCourse(id);
  if (cmd === 'gain') for (const g of routePayoffs(c, cls as TierId)) console.log(JSON.stringify(g));
  else console.log(JSON.stringify(fieldBalance(c, cls as TierId, Number(n), Number(laps), items === '1')));
}
