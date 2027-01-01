import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../fallback/controller';
import { greybox } from '../../fallback/greybox';
import { createRace as engineRace } from '../../registry';
import { defineTrack } from '../../track';
import { provingSpec } from '../../track/fixtures/proving';
import { buildCourse } from '../course';
import { cupRaceConfig, makeCup, nextCupRace, recordCupResult, startCup } from '../cup';
import { fixtureCourse } from '../fixtures';
import { createRace, coreOf, raceOf, eliminate, finishRace, recoverRacer, stepRace, placeRacer } from '../race';
import { recordRace, replayRace, racerInput } from '../replay/race';
import { neutralInput } from '../kart';
import type { Entrant, Race, RaceConfig } from '../types';

const course = buildCourse({ id: 'wired', name: 'Wired', closed: true, laps: 2, main: [{ x: 0, z: 0 }, { x: 0, z: -120 }, { x: 80, z: -160 }, { x: 160, z: -120 }, { x: 160, z: 0 }, { x: 80, z: 40 }], pickups: [] });
const ai: Entrant = { character: 'mika', kart: 'quayside', controller: 'ai' };
const human: Entrant = { ...ai, controller: 'human' };
const make = (c: Partial<RaceConfig> = {}) => createRace({ course, entrants: [ai, ai, ai], countdown: 0, controller: createFallbackController(), ...c });
const run = (r: Race, s: number) => { for (let i = 0; i < s * 120 && r.phase !== 'done'; i++) stepRace(r); };

describe('wired race flow', () => {
  it('settles before counting down', () => {
    const r = make({ settle: 0.5, countdown: 3 }), seen: number[] = [];
    for (let i = 0; i < 430; i++) { stepRace(r); if (i === 10) expect(r.settling).toBe(true); for (const e of r.events) if (e.type === 'countdown') seen.push(e.value); }
    expect(seen).toEqual([3, 2, 1]);
    expect(r.phase).toBe('racing');
  });

  it('finishes a race with checkpoints and ordered results', () => {
    const order: number[] = [];
    let cps = 0;
    const r = make({ hooks: { onFinish: (_, q) => void order.push(q.place), onCheckpoint: () => void cps++ } });
    run(r, 120);
    expect(order).toEqual([1, 2, 3]);
    expect(cps).toBe(3 * 2 * coreOf(r.sim)!.flow.st.cps.length);
    expect(r.racers[0].lapTimes).toHaveLength(2);
    expect(r.racers.every((q) => q.lapsDone === 2)).toBe(true);
  });

  it('blocks external teleports but honours placeRacer', () => {
    const r = make();
    run(r, 2);
    const d0 = r.racers[0].dist, s = 250;
    r.sim.teleport(0, { pos: course.poseAt(0, s), heading: 0 });
    run(r, 0.2);
    expect(r.racers[0].dist).toBeLessThan(s - 50);
    expect(r.racers[0].missed).toBe(true);
    recoverRacer(r, 0);
    run(r, 0.1);
    expect(r.racers[0].dist).toBeLessThan(d0 + 5);
    placeRacer(r, 1, course.poseAt(0, s), s);
    run(r, 0.1);
    expect(r.racers[1].dist).toBeGreaterThan(s - 2);
    expect(r.racers[1].place).toBe(1);
  });

  for (const native of [false, true])
    it(`gates respawns chosen by the controller (${native ? 'discovered' : 'fallback'})`, () => {
      const r = make({ controller: native ? undefined : createFallbackController(), entrants: [human, ai] });
      const go = { ...neutralInput(), throttle: 1 };
      for (let i = 0; i < 360; i++) stepRace(r, [go]);
      const d0 = r.racers[0].dist;
      stepRace(r, [{ ...go, recover: true }]);
      let landed = r.session.events.some((e) => e.kart === 0 && e.type === 'respawn');
      for (let i = 0; i < 400 && !landed; i++) {
        expect(r.racers[0].dist).toBeLessThanOrEqual(d0 + 1);
        stepRace(r);
        landed = r.session.events.some((e) => e.kart === 0 && e.type === 'respawn');
      }
      expect(landed).toBe(true);
      expect(r.racers[0].dist).toBeLessThanOrEqual(d0 + 1);
      expect(coreOf(r.sim)!.flow.st.racers[0].respawnAt).toBeNull();
    });

  it('supports mode gates, elimination and custom endings', () => {
    let stop = false;
    const r = make({ gates: [20], hooks: { onGate: (race, _q, _g, n) => { if (n === 2) { eliminate(race, race.order[2]); stop = true; } }, shouldEnd: () => stop, onResults: (_r, res) => void (res.rows[0].points = 99) } });
    run(r, 10);
    expect(r.phase).toBe('done');
    expect(r.result!.rows[0].points).toBe(99);
    expect(r.result!.rows[2].out).toBe(true);
    expect(r.racers.filter((q) => q.out && q.body.kind === 'ghost')).toHaveLength(1);
  });

  it('leaves standalone proxies racing to the end', () => {
    const r = make({ entrants: [{ ...ai, proxyHuman: true }, ai], finishGrace: 0 });
    placeRacer(r, 0, course.poseAt(0, course.length - 5), course.length * 2 - 5, 20);
    run(r, 2);
    expect(r.racers[0].finished).toBe(true);
    expect(r.phase).toBe('racing');
  });

  it('carries cup members through both entry points', () => {
    const s = startCup(makeCup('rain_tree', ['greybox']), [{ racerId: 'mika', kartId: 'quayside' }], { size: 4 });
    const sim = engineRace({ track: greybox, controller: createFallbackController(), config: nextCupRace(s)!.config });
    expect(sim.karts[3].coins).toBe(1);
    expect(sim.karts[3].ext.race.member).toBe('p1');
    const race = make(cupRaceConfig(s)!);
    const next = recordCupResult(s, finishRace(race));
    expect(next.results[0].finishes).toHaveLength(4);
  });

  it('records standalone input', () => {
    const cfg = (c = fixtureCourse('test_sprint'), extra: Partial<RaceConfig> = {}) => createRace({ course: c, entrants: [human, ai], countdown: 0, finishGrace: Infinity, controller: createFallbackController(), ...extra });
    const rec = recordRace(cfg());
    for (let i = 0; i < 300; i++) rec.step({ 0: racerInput({ ...neutralInput(), throttle: 1, steer: i / 900 }) });
    const data = JSON.parse(JSON.stringify(rec.finish()));
    expect(replayRace(data, ({ version: _v, unbounded: _u, course: id, ...m }) => cfg(fixtureCourse(id), m)).player.run().ok).toBe(true);
  });
});

describe('external teleports in engine races', () => {
  const sim = (options: Record<string, unknown> = {}) => engineRace({ track: greybox, config: { kartCount: 3, skipCountdown: true, options: { autoplay: true, ...options } } });
  const jump = (s: ReturnType<typeof sim>, at: number) => s.teleport(1, { pos: s.track.pointAt(at), heading: s.track.sampleAt(at).heading });

  it('rebases progress for moves between ticks', () => {
    const s = sim();
    const at = s.track.length * 0.7;
    jump(s, at);
    s.step(30);
    const r = raceOf(s)!.racers[1];
    expect(Math.abs(r.dist - at)).toBeLessThan(15);
    expect(r.missed).toBe(false);
    expect(s.status.order[0]).toBe(1);
    const before = r.dist;
    recoverRacer(raceOf(s)!, 1);
    s.stepSeconds(4);
    expect(r.missed).toBe(false);
    expect(r.dist).toBeLessThan(before + 60);
  });

  it('can be switched off', () => {
    const s = sim({ flow: { rebaseExternal: false } });
    jump(s, 400);
    s.step(5);
    expect(s.karts[1].progress.distance).toBeLessThan(200);
  });
  it('credits progress through scripted track transfers', () => {
    const s = engineRace({ track: defineTrack(provingSpec), config: { seed: 2, laps: 1, items: false, skipCountdown: true, racers: [{ kind: 'ai' }, { kind: 'ai' }] } });
    const tr = s.services.track.data.transfers[0], k = s.karts[1];
    let seen = 0, missed = 0;
    s.on((e: any) => { if (e.type === 'track:transferEnd') seen++; if (e.kind === 'missedCheckpoint') missed++; });
    s.step(5);
    jump(s, tr.s0 - 6);
    const flow = coreOf(s)!.flow;
    let carried = false;
    for (let i = 0; i < 40 && (!seen || k.s < tr.s1 + 20); i++) { s.stepSeconds(0.25); carried ||= flow.st.racers[1].carried > 0; }
    expect(carried).toBe(true);
    expect(seen).toBe(1);
    expect(missed).toBe(0);
    expect(k.progress.distance).toBeGreaterThan(tr.s1);
    expect(Math.abs(k.progress.distance - k.s)).toBeLessThan(5);
  });

  it('keeps proxy humans from field slots', () => {
    const s = engineRace({ track: greybox, config: { racers: [{ kind: 'ai' }, { kind: 'ai' }], options: { pacing: false, field: [{}, { proxy: true }] } } });
    const r = raceOf(s)!;
    expect(r.racers.map((x) => !!x.entrant.proxyHuman)).toEqual([false, true]);
    expect(r.config.pacing).toBe(false);
  });

  it('publishes skill', () => {
    const r = make({ entrants: [{ ...ai, skill: 61 }, ai] });
    run(r, 0.1);
    expect(r.racers[0].body.ext.ai.skill).toBe(61);
  });
});
