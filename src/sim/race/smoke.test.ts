import { createRace as engineRace } from "../registry";
import { createFallbackController } from "../fallback/controller";
import { greybox } from "../fallback/greybox";
import { describe, expect, it } from 'vitest';
import { FIXTURE_IDS, fixtureCourse } from './fixtures';
import { hashRace, raceOf, runRace } from './race';

describe('race smoke', () => {
  it('is deterministic', () => {
    const run = () => hashRace(runRace({ course: fixtureCourse('test_loop'), seed: 7, countdown: 1, timeLimit: 15 }));
    expect(run()).toBe(run());
  });
  for (const id of FIXTURE_IDS.slice(0, 1))
    it(`finishes on ${id}`, () => {
      const race = runRace({ course: fixtureCourse(id), seed: 3, laps: 1, timeLimit: 200 });
      expect(race.result!.rows.every((r) => !r.estimated)).toBe(true);
    }, 60000);
});

describe('engine integration', () => {
  it('runs through discovered hooks on the fallback controller', () => {
    const sim = engineRace({ track: greybox, controller: createFallbackController(), config: { recordEvents: true, options: { autoplay: true } } });
    for (const k of sim.karts) k.kind = 'ai';
    expect(raceOf(sim)).toBeDefined();
    expect(sim.status.phase).toBe('countdown');
    sim.stepSeconds(12);
    expect(sim.eventLog.some((e) => e.type === 'raceStart')).toBe(true);
    expect(sim.karts[3].progress.distance).toBeGreaterThan(100);
    expect(sim.entities.some((e) => e.type === 'itemBox')).toBe(true);
    const snap = sim.snapshot();
    sim.step(60);
    sim.restore(snap);
    sim.step(10);
    expect(sim.karts[3].progress.distance).toBeGreaterThan(100);
  }, 30000);
});
