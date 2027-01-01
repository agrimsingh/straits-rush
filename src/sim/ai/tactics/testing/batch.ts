// Batch run of the tactics layer on the kinematic harness.
// npm run headless -- src/sim/ai/tactics/testing/batch.ts [seeds] [out.json]
import { writeFileSync } from 'node:fs';
import { fixtureCourse } from '../../../race/fixtures';
import { SIM_HZ } from '../../../race/kart';
import { makeGrid } from '../../../race/roster';
import type { SkillProfile } from '../../types';
import { createHarness, populate, straightCourse, type Harness } from './harness';

const MID: Partial<SkillProfile> = { skill: 70, slipstream: 0.75, awareness: 0.93, shortcut: 0.8, boostShortcut: 0.9, traversal: 0.75, accuracy: 0.7, counter: 0.8, itemSense: 0.92, maxHold: 18 };

function field(seed: number, pacing = true) {
  const entrants = makeGrid(seed, [], 12);
  entrants[8].proxyHuman = true;
  const h = createHarness({ course: fixtureCourse('test_loop'), seed, entrants, pacing });
  h.items.autoRoll = true;
  populate(h, MID);
  return h;
}

function measure(h: Harness, seconds: number): number {
  let cost = 0;
  const up = h.team.update;
  h.team.update = (r) => { const t = performance.now(); up(r); cost += performance.now() - t; };
  for (const c of h.cars) {
    const t = c.tactics!;
    c.tactics = { decide: (...a) => { const t0 = performance.now(); const p = t.decide(...a); cost += performance.now() - t0; return p; }, debug: t.debug };
  }
  h.run(seconds);
  return cost / (seconds * SIM_HZ);
}

const inc = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1; };

export default function batch([n = '6', out]: string[]) {
const seeds = Number(n);
measure(field(99), 10); // warm up
const reasons: Record<string, number> = {}, roles: Record<string, number> = {}, routes: Record<string, number> = {}, modes: Record<string, number> = {};
const costs: number[] = [], leads: number[] = [];
let hits = 0, triples = 0, moves = 0;
const pace: number[][] = [];
for (let s = 1; s <= seeds; s++) {
  const h = field(s);
  costs.push(measure(h, 60));
  const last: number[][] = h.cars.map(() => []);
  const prev = h.cars.map((c) => c.plan!.offset);
  for (let i = 0; i < 90 * SIM_HZ; i++) {
    h.step();
    for (const e of h.items.events) if (e.type === 'hit') { hits++; const l = last[e.racer]; l.push(h.race.time); if (l.length >= 3 && l[l.length - 1] - l[l.length - 3] < 8) triples++; }
    h.cars.forEach((c, k) => { if (c.plan!.urgency > 0 && Math.abs(c.plan!.offset - prev[k]) > 1) moves++; prev[k] = c.plan!.offset; });
    if (i % 12 === 0) for (const c of h.cars) inc(modes, String(c.tactics!.debug!().mode));
    for (const c of h.cars) if (c.r.dist >= h.race.totalDist) c.r.finished = true;
  }
  for (const u of h.log.uses) { inc(reasons, u.reason); inc(roles, u.role); }
  for (const r of h.log.routes) if (!r.abort) { inc(routes, `${h.race.course.routes[r.split].id}->${h.race.course.routes[r.route].id}`); leads.push(r.lead); }
}

// Pace trace with the director applied.
{
  const h = field(5);
  h.items.autoRoll = false;
  const base = h.cars.map((c) => 0.95 + (c.pace - 0.95) * 1.5);
  h.cars[8].pace = base[8] = 0.96;
  for (let t = 0; t < 150; t++) {
    h.run(1, () => h.cars.forEach((c, i) => { c.pace = base[i] * (1 + h.team.paceAdjust(i) / 100); if (c.r.dist >= h.race.totalDist) c.r.finished = true; }));
    pace.push(h.cars.map((c) => h.team.paceAdjust(c.r.id)));
  }
}

// Top-down traces on a straight obstacle course.
const course = straightCourse({ pickups: [4, 7].map((offset) => ({ s: 470, offset, row: 0 })), features: [{ kind: 'boostPad', route: 0, s0: 270, s1: 276, offset: 4, halfWidth: 2 }] });
course.world.coins = [0, 1, 2, 3].map((i) => { const q = course.poseAt(0, 180 + i * 4, -3.5); return { id: i, x: q.x, y: q.y + 0.7, z: q.z }; });
const sc = createHarness({ course, n: 3, seed: 2 });
sc.items.autoRoll = true; sc.items.pool = ['guli_tin'];
sc.put(0, 150, 0, 1.05); sc.put(1, 232, -3.2, 0.65); sc.put(2, 1500, 0, 0.1);
sc.brain(0, { slipstream: 0 }, { greed: 0.8 });
const traps = [[320, 0.5], [335, -6.5], [530, 0.5]];
for (const [s, o] of traps) sc.items.spawn('trap', 'durian_trap', 2, s, o, { life: 999 });
const trace: number[][] = [];
sc.until(() => { if (sc.race.tick % 6 === 0) trace.push([sc.cars[0].s, sc.cars[0].off, sc.cars[1].s, sc.cars[1].off]); return sc.cars[0].s > 560; }, 30);

const uses = Object.values(reasons).reduce((a, b) => a + b, 0);
const total = Object.values(modes).reduce((a, b) => a + b, 0);
const report = {
  races: seeds, msPerTick12: +(costs.reduce((a, b) => a + b, 0) / costs.length).toFixed(4),
  itemsUsed: uses, nonTimeoutShare: +((uses - (reasons.timeout ?? 0)) / uses).toFixed(3),
  reasons, roles, routes, routeLeadMin: +Math.min(...leads).toFixed(2), routeLeadMax: +Math.max(...leads).toFixed(2),
  hitsPerRace: +(hits / seeds).toFixed(1), tripleHitsIn8sPerRace: +(triples / seeds).toFixed(2), laneMovesPerRacerMinute: +(moves / seeds / 12 / 1.5).toFixed(1),
  modeShare: Object.fromEntries(Object.entries(modes).map(([k, v]) => [k, +(v / total).toFixed(3)])),
};
console.log(JSON.stringify(report, null, 1));
if (out) writeFileSync(out, JSON.stringify({ report, pace, trace, traps }));
}
