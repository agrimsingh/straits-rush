// npm run headless -- src/sim/ai/tools/measure.ts [course=test_loop] [seeds=2] [outDir]
// Measures one course: solo pace against the handling test bot, tier medians and cost.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Canvas, PALETTE, hex } from '../../race/batch/canvas';
import type { Course } from '../../race/course';
import { FIXTURE_IDS, fixtureCourse } from '../../race/fixtures';
import { createRace, stepRace } from '../../race/race';
import { makeGrid } from '../../race/roster';
import type { TierId } from '../../race/types';
import { createTrackRuntime, getTrackDef } from '../../registry';
import { makeHandling, nativeOf } from '../handling';
import { makeAiFactory, navOf, tierSkill } from '../index';
import { bakeNav } from '../nav';
import type { AiFactory } from '../types';
import { openCourse } from './field';
import { flatPersona, median, run, solo, stubTactics } from './harness';

const TIERS: TierId[] = ['relaxed', 'casual', 'standard', 'expert'];
const r2 = (v: number) => Math.round(v * 100) / 100;
const now = () => performance.now();


function map(course: Course, nav: ReturnType<typeof navOf>, traces: [number, number][][], file: string) {
  const W = 1600, H = 1100, cv = new Canvas(W, H, hex('#14171c'));
  const r = nav.data.routes[0];
  const x0 = Math.min(...r.cx), x1 = Math.max(...r.cx), z0 = Math.min(...r.cz), z1 = Math.max(...r.cz);
  const k = Math.min((W - 160) / (x1 - x0 + 1), (H - 260) / (z1 - z0 + 1));
  const P = (x: number, z: number): [number, number] => [W / 2 + (x - (x0 + x1) / 2) * k, 90 + (H - 120) / 2 + (z - (z0 + z1) / 2) * k];
  for (const q of nav.data.routes) {
    const line = (f: (i: number) => number) => { const p = Array.from({ length: q.n }, (_, i) => P(q.cx[i] + q.lx[i] * f(i), q.cz[i] + q.lz[i] * f(i))); if (q.closed) p.push(p[0]); return p; };
    for (let i = 0; i < q.n - 1; i++) {
      const w = q.route.samples[i].halfWidth;
      for (let o = -w; o <= w; o += Math.max(1, 3 / k)) { const a = P(q.cx[i] + q.lx[i] * o, q.cz[i] + q.lz[i] * o), b = P(q.cx[i + 1] + q.lx[i + 1] * o, q.cz[i + 1] + q.lz[i + 1] * o); cv.line(a[0], a[1], b[0], b[1], hex('#30363f'), 4); }
    }
    cv.path(line((i) => q.lo[i]), hex('#6b7280'), 1); cv.path(line((i) => q.hi[i]), hex('#6b7280'), 1);
    traces.forEach((t, i) => cv.path(t.map(([x, z]) => P(x, z)), PALETTE[i % 12], 1.2, 0.55));
    cv.path(line((i) => q.safe[i]), hex('#7fd6ff'), 1.5, 0.8); cv.path(line((i) => q.fast[i]), hex('#ffffff'), 2);
    for (const c of q.corners) if (c.level) { const g = course.poseAt(q.index, c.apex, -c.dir * 30); const [x, y] = P(g.x, g.z); cv.text(`D${c.level}`, x, y, 18, hex('#ffd166'), 'c'); }
  }
  cv.text(`${course.id}  lines and 12 racers`, 40, 40, 28, hex('#eeeeee'));
  cv.text('white: fast line   blue: safe line   D1-D3: target drift level', 40, H - 30, 20, hex('#aaaaa0'));
  writeFileSync(file, cv.jpeg());
}

export default async function main([id = 'test_loop', seedsArg = '2', out]: string[]) {
  const course = await openCourse(id), seeds = Number(seedsArg);
  const probe = createRace({ course, classId: 'standard', entrants: makeGrid(1, [], 1) });
  const t = probe.session.t;
  let b0 = now();
  bakeNav(course, makeHandling(t, probe.topSpeed, probe.topSpeed / t.speed.topSpeed, probe.racers[0].kart, nativeOf(probe.sim)));
  const bakeMs = now() - b0;

  const laps: Record<string, unknown> = {};
  for (const classId of ['standard', 'expert'] as const) {
    const a = solo(course, 100, { classId, laps: 2 }), b = solo(course, 'bot', { classId, laps: 2 });
    laps[classId] = { driver: r2(a.bestLap), bot: r2(b.bestLap), gainPct: r2((1 - a.bestLap / b.bestLap) * 100), driftBoosts: a.driftBoosts, eligible: a.eligible, levels: a.levels, respawns: a.respawns };
  }
  const tiers: Record<string, unknown> = {};
  let runs = 0, done = 0, respawns = 0, boosts = 0, elig = 0;
  const hot: number[] = [];
  const traces: [number, number][][] = Array.from({ length: 12 }, () => []);
  for (const tier of TIERS) {
    const meds: number[] = [], soloT: number[] = [];
    for (let s = 1; s <= seeds; s++) {
      const a = run({ course, classId: 'standard', tier, seed: s, laps: 1, equalStats: true, pacing: false },
        out && tier === 'standard' && s === 1 ? (rc) => { if (rc.tick % 12 === 0) rc.racers.forEach((m) => traces[m.id].push([m.kart.pos.x, m.kart.pos.z])); } : undefined);
      soloT.push(solo(course, tierSkill(tier), { classId: 'standard', seed: s, laps: 2 }).bestLap);
      meds.push(a.median); runs += a.total; done += a.finished; respawns += a.respawns; hot.push(...a.respawnAt.map((x) => x.p));
      if (tier === 'standard') { boosts += a.driftBoosts; elig += a.eligible; }
    }
    tiers[tier] = { fieldMedian: r2(meds.reduce((x, y) => x + y) / meds.length), soloMedian: r2(median(soloT)) };
  }

  // Cost of the driving layer alone, for 12 racers.
  let spent = 0;
  const timed: AiFactory = (race) => {
    const team = makeAiFactory({ tactics: stubTactics(), persona: () => flatPersona(0.3) })(race);
    return { driver(rc, me) { const d = team.driver(rc, me); return { drive(a, b) { b0 = now(); const o = d.drive(a, b); spent += now() - b0; return o; } }; } };
  };
  const rc = createRace({ course, ai: timed, countdown: 0, items: { enabled: false }, timeLimit: 30 });
  for (let i = 0; i < 240; i++) stepRace(rc);
  spent = 0;
  for (let i = 0; i < 1800; i++) stepRace(rc);
  const res = { course: id, bakeMs: r2(bakeMs), costMsPerTick12: Math.round((spent / 1800) * 10000) / 10000, laps, tiers, field: { runs, finished: done, respawns, respawnAt: hot, driftShareStandard: r2(boosts / Math.max(1, elig)) } };
  console.log(JSON.stringify(res));
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(`${out}/${id}.json`, JSON.stringify(res, null, 1));
    map(course, navOf(probe), traces, `${out}/${id}.jpg`);
  }
}
