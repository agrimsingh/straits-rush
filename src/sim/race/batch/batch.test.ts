import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createFallbackController } from '../../fallback/controller';
import { planField } from './scenarios';
import { makeJobs, renderPlots, writeBatch } from './batch';
import { evaluate, ratioChecks } from './compare';
import { familyOf, raceFactory } from './courserace';
import { aggregate, runJob, runJobs, spearman, type Outline, type BatchEvent, type RacerView, type RaceFactory } from './index';
import { fixtureCourse } from '../fixtures';

const OUTLINE: Outline[] = [{ route: 'main', center: [[0, 0], [0, -600]], left: [[-8, 0], [-8, -600]], right: [[8, 0], [8, -600]] }, { route: 'alt', center: [[0, -100], [30, -300]], left: [[0, -100], [25, -300]], right: [[5, -100], [35, -300]], s0: 100, s1: 300 }];

const fake: RaceFactory = () => {
  const racers: RacerView[] = [0, 1].map((id) => ({ id, name: `r${id}`, skill: id ? 90 : 50, human: false, x: id * 3, y: 0, z: 0, speed: 20 + id * 10, dist: id ? -5 : 0, s: 0, lateral: 0, place: id + 1, route: 'main', coins: 0, held: 0, finished: false, finishTime: 0, stunned: false, recovering: false, segTimes: [] }));
  let t = 0;
  const script: Record<number, BatchEvent[]> = {
    10: [{ type: 'itemGet', racer: 1, item: 'shot' }, { type: 'itemGet', racer: 1, item: 'shot' }],
    20: [{ type: 'itemUse', racer: 1, item: 'shot' }, { type: 'itemUse', racer: 1, item: 'shot' }],
    30: [{ type: 'hit', racer: 0, item: 'shot', by: 1 }, { type: 'block', racer: 0, item: 'shot', by: 1 }],
    40: [{ type: 'respawn', racer: 0, at: { x: 1, z: -2, s: 7 } }, { type: 'wall', racer: 1, impact: 9 }, { type: 'driftBoost', racer: 1, level: 2 }],
  };
  return {
    course: 'fake', mainRoute: 'main', total: 600, length: 600, topSpeed: 30, outline: OUTLINE, racers,
    get time() { return t / 120; }, started: true, get done() { return racers.every((r) => r.finished); }, hash: () => 'h',
    step() {
      t++;
      for (const r of racers) {
        if (r.finished) continue;
        r.dist += r.speed / 120; r.s = r.dist; r.z = -r.dist;
        r.route = r.id === 1 && r.s > 100 && r.s < 300 ? 'alt' : 'main';
        if (r.dist >= 600) { r.finished = true; r.finishTime = t / 120; }
      }
      const lead = racers[1].finished || racers[1].dist > racers[0].dist ? 1 : 0;
      racers[lead].place = 1; racers[1 - lead].place = 2;
      return script[t] ?? [];
    },
  };
};

it('aggregates metrics from any factory and renders plots', async () => {
  const recs = await runJobs(fake, makeJobs({ course: 'fake', races: '2' }));
  const m = aggregate(recs);
  expect(m.completion.finishRate).toBe(1);
  expect(m.itemStats.shot).toMatchObject({ grants: 4, uses: 4, hits: 2, blocks: 2, hitRate: 0.5 });
  expect(m.routes.alt.share).toBe(0.5);
  expect(m.respawns.locations[0]).toMatchObject({ x: 1, z: -2, afterHit: true });
  expect(m.driving.driftByLevel).toEqual([0, 2, 0]);
  expect(m.correlation).toMatchObject({ grid: -1, skill: 1 });
  expect(spearman([1, 2, 3], [1, 2, 3])).toBe(1);
  const dir = mkdtempSync(join(tmpdir(), 'bt-'));
  try {
    writeBatch(dir, recs, 1, 0);
    const files = renderPlots(dir);
    expect(files.length).toBe(4);
    expect([...readFileSync(files[0]).subarray(0, 2)]).toEqual([0xff, 0xd8]);
  } finally { rmSync(dir, { recursive: true }); }
});

it('is deterministic on a fixture', async () => {
  const f = raceFactory(fixtureCourse, { controller: createFallbackController() });
  const [job] = makeJobs({ course: 'test_loop', races: '1', limit: '12', karts: '4' });
  const [a, b] = [await runJob(f, job), await runJob(f, job)];
  expect(a.hash).toBe(b.hash);
  expect(aggregate([a])).toEqual(aggregate([b]));
  expect(a.trace!.frames.length).toBeGreaterThan(40);
});

it('plans scenarios and checks targets', async () => {
  const [j] = makeJobs({ course: 'fake', races: '1', scenario: 'delay', 'delay-at': '5' });
  const rec = await runJob(fake, j);
  rec.subject = { racer: 1, deficit: 6, end: 2, regained: 2 / 3 };
  const m = aggregate([rec]);
  expect(evaluate(m, 'delay')).toContainEqual(expect.objectContaining({ metric: 'deficit regained', status: 'pass' }));
  expect(ratioChecks(m, m)[0].status).toBe('high');
  expect(planField({ ...j, scenario: 'proxy', proxy: '77' }).slots[11]).toMatchObject({ proxy: true, skill: 77 });
  expect(familyOf('kite_x3')).toBe('homing_kite');
  expect(() => makeJobs({ course: 'x', scenario: 'nope' })).toThrow();
});
