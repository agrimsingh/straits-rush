import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../fallback/controller';
import { greybox } from '../../fallback/greybox';
import { createRace } from '../../registry';
import { buildCourse } from '../course';
import { trackFromCourse } from '../engine/track';
import { fixtureCourse } from '../fixtures';
import { placeRacer, raceOf } from '../race';
import { cutsFor, knockoutCrests, knockoutOf, layoutFor, stance, statusFor } from './index';

const loop = buildCourse({ id: 'ko', name: 'KO', closed: true, laps: 1, main: [{ x: 0, z: 0 }, { x: 0, z: -120 }, { x: 80, z: -160 }, { x: 160, z: -120 }, { x: 160, z: 0 }, { x: 80, z: 40 }], pickups: [] });
const track = trackFromCourse(loop);

function make(n = 12, human = -1, knockout: object = {}) {
  const sim = createRace({ track, controller: createFallbackController(), config: {
    mode: 'knockout', seed: 3, skipCountdown: true, items: false,
    racers: Array.from({ length: n }, (_, i) => ({ kind: i === human ? 'player' as const : 'ai' as const })), options: { knockout: { laps: 1, ...knockout } },
  } });
  const race = raceOf(sim)!, ko = knockoutOf(sim)!;
  const at = (id: number, d: number) => placeRacer(race, id, loop.poseAt(0, d % loop.length), d, 15);
  return { sim, race, ko, at };
}

describe('knockout layout', () => {
  it('scales the cuts', () => {
    expect(cutsFor(12)).toEqual([9, 6, 3]);
    expect(cutsFor(12, 2)).toEqual([8, 3]);
    expect(cutsFor(4)).toEqual([3, 2]);
    expect(cutsFor(2)).toEqual([1]);
  });
  it('places ascending gates', () => {
    for (const id of ['test_loop', 'test_streets', 'test_sprint']) {
      const l = layoutFor(fixtureCourse(id), 28, 12);
      expect(l.gates.length).toBeGreaterThan(0);
      l.gates.forEach((g, i) => { expect(g.dist).toBeGreaterThan(i ? l.gates[i - 1].dist : 0); expect(g.dist).toBeLessThan(l.total); });
    }
  });
  it('rates results', () => {
    expect(knockoutCrests(1, [1, 3, 2], 3)).toBe(3);
    expect(knockoutCrests(1, [5, 3, 2], 3)).toBe(2);
    expect(knockoutCrests(1, [9, 3, 2], 3)).toBe(1);
    expect(knockoutCrests(2, [1, 1, 1], 3)).toBe(0);
    expect([statusFor(3, 6), statusFor(6, 6), statusFor(7, 6), statusFor(1, 1)]).toEqual(['safe', 'edge', 'risk', 'safe']);
    expect(stance({ eta: 5, margin: -1 }).fight).toBe(1);
    expect(stance({ eta: 5, margin: 8 }).calm).toBe(1);
    expect(stance({ eta: 60, margin: -1 }).fight).toBe(0);
  });
});

describe('knockout race', () => {
  it('plays through every gate', () => {
    const { sim, race, ko } = make();
    const cuts: number[][] = [];
    sim.on((e: any) => { if (e.type === 'knockout:cut') cuts.push(e.out); });
    expect(sim.services.hud.knockout).toMatchObject({ cutoff: 9, leg: 1, legs: 4 });
    for (let i = 0; i < 90 && !race.result; i++) sim.stepSeconds(1);
    expect(cuts.map((c) => c.length)).toEqual([3, 3, 3]);
    expect(ko.through.map((t) => t.length)).toEqual([9, 6, 3]);
    expect(race.result!.rows.slice(0, 3).every((r) => !r.out)).toBe(true);
    expect(race.result!.rows.slice(9).map((r) => r.racer)).toEqual(cuts[0]);
    expect(ko.awards!.slice(0, 4).map((a) => a.trophy)).toEqual(['gold', 'silver', 'bronze', null]);
    expect(sim.karts.every((k) => k.kind === 'ai')).toBe(true);
    expect(sim.karts[cuts[0][0]].ext.race.out).toBe(true);
  }, 30000);

  it('shows the player their seats and ends after they are cut', () => {
    const { sim, race, ko, at } = make(12, 11);
    const g = ko.gates[0].dist;
    sim.step(5);
    for (let i = 0; i < 12; i++) at(i, g - 3 - i * 4);
    sim.step(2);
    expect(sim.services.hud.knockout).toMatchObject({ cutoff: 9, status: 'risk', closing: true, seatsLeft: 9 });
    for (let i = 0; i < 240 && !race.racers[11].out; i++) { sim.setInput(11, { throttle: 1 }); sim.step(); }
    expect(race.racers[11].out).toBe(true);
    expect(sim.karts[11].kind).toBe('player');
    expect(ko.view(0)).toMatchObject({ leg: 2, cutoff: 6 });
    const gone = race.order[10];
    expect(sim.karts[gone].ext.race.out).toBe(false);
    sim.stepSeconds(3);
    expect(race.result).not.toBeNull();
    expect(race.result!.rows[11].racer).toBe(11);
  });

  it('can keep going for spectators', () => {
    const { sim, race, ko, at } = make(12, 11);
    sim.step(5);
    for (let i = 0; i < 12; i++) at(i, ko.gates[0].dist - 3 - i * 4);
    expect(ko.setWatch()).toBe(true);
    sim.stepSeconds(5);
    expect(race.racers[11].out).toBe(true);
    expect(race.result).toBeNull();
  });

  it('can be switched off', () => {
    expect(knockoutOf(createRace({ track: greybox, config: { mode: 'knockout', kartCount: 4, options: { knockout: false } } }))).toBeUndefined();
  });
});
