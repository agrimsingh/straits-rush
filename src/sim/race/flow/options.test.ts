import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../fallback/controller';
import { greybox } from '../../fallback/greybox';
import { createRace as engineRace } from '../../registry';
import { emptyInput } from '../../types';
import { neutralInput } from '../kart';
import { assistsOf, coreOf, createRace, placeRacer, raceOf, setAssists, setCoinViewer, stepRace } from '../race';
import type { ItemId } from '../../items/types';
import type { RaceSim } from '../../sim';
import type { Entrant, RacerInput } from '../types';
import ui from '../race.ui';
import { fixtureCourse } from '../fixtures';
import { defaultTuning } from '../kart';
import { wideLead } from './assists';

const human: Entrant = { character: 'mika', kart: 'quayside', controller: 'human' };
const inp = (o: Partial<RacerInput> = {}): RacerInput => ({ ...neutralInput(), ...o });

describe('coins', () => {
  const race = (o: Record<string, unknown> = {}) => {
    const s = engineRace({ track: greybox, config: { skipCountdown: true, racers: [{ kind: 'ai' }, { kind: 'player' }], options: o } });
    for (const k of s.karts) s.forced.set(k.id, emptyInput());
    return s;
  };
  const take = (s: ReturnType<typeof race>, id: number) => {
    const r = raceOf(s)!, c = r.session.coins[0];
    placeRacer(r, id, { x: c.x, y: c.y - 0.7, z: c.z, heading: 0 });
    s.step();
  };
  const away = (s: ReturnType<typeof race>, id: number) => { const p = s.track.spawnPose(id); placeRacer(raceOf(s)!, id, { ...p.pos, heading: p.heading }); };

  it('gives every racer its own coins and shows the player theirs', () => {
    const s = race(), shown = () => s.entities.find((e) => e.type === 'coin')!.active;
    take(s, 0); away(s, 0);
    expect(s.karts[0].coins).toBe(1);
    expect(shown()).toBe(true);
    expect(coreOf(s)!.coins.available(0, 0)).toBe(false);
    take(s, 1); take(s, 1);
    expect(s.karts[1].coins).toBe(1);
    expect(shown()).toBe(false);
    away(s, 1);
    s.stepSeconds(7);
    expect(shown()).toBe(true);
    take(s, 0);
    setCoinViewer(raceOf(s)!, 0);
    s.step();
    expect(shown()).toBe(false);
  });

  it('can share coins', () => {
    const s = race({ coinMode: 'shared' });
    take(s, 0); away(s, 0); take(s, 1);
    expect(s.karts[1].coins).toBe(0);
  });

  it('keeps one-shot coins in time trials', () => {
    const r = createRace({ course: fixtureCourse('test_loop'), mode: 'clock_run', entrants: [human], countdown: 0, coinRespawn: false, controller: createFallbackController() });
    expect(coreOf(r.sim)!.coins.personal).toBe(false);
    expect(r.session.coins).toHaveLength(r.course.world.coins!.length);
    const q = createRace({ course: fixtureCourse('test_loop'), mode: 'clock_run', entrants: [human], countdown: 0, controller: createFallbackController() });
    expect(coreOf(q.sim)!.coins.personal).toBe(false);
  });
});

describe('assists', () => {
  const solo = (loadout: ItemId[], a = true) => createRace({ course: fixtureCourse('test_loop'), entrants: [human], countdown: 0, items: { enabled: true, loadout }, assists: { autoItems: a }, controller: createFallbackController() });

  it('uses items automatically after a pause', () => {
    const r = solo(['guli_tin']);
    for (let i = 0; i < 150; i++) stepRace(r, [inp({ throttle: 1 })]);
    expect(r.items.racers[0].slots[0].id).toBe('guli_tin');
    for (let i = 0; i < 60; i++) stepRace(r, [inp({ throttle: 1 })]);
    expect(r.items.racers[0].slots[0].id).toBe(null);
  });

  it('yields to manual use and can be toggled', () => {
    const r = solo(['kopi_x3']);
    stepRace(r, [inp({ useItem: true })]);
    expect(r.items.racers[0].slots[0].charges).toBe(2);
    for (let i = 0; i < 400; i++) stepRace(r, [inp()]);
    expect(r.items.racers[0].slots[0].charges).toBe(2);
    const q = solo(['guli_tin'], false);
    for (let i = 0; i < 240; i++) stepRace(q, [inp()]);
    expect(q.items.racers[0].slots[0].id).toBe('guli_tin');
    setAssists(q, 0, { autoItems: true });
    for (let i = 0; i < 240; i++) stepRace(q, [inp()]);
    expect(q.items.racers[0].slots[0].id).toBe(null);
  });

  it('reads engine options for humans only', () => {
    const s = engineRace({ track: greybox, config: { racers: [{ kind: 'ai' }, { kind: 'player' }], options: { autoItems: true, assists: { wideStart: true } } } });
    expect(assistsOf(raceOf(s)!, 0)).toEqual({ autoItems: false, wideStart: false });
    expect(assistsOf(raceOf(s)!, 1)).toEqual({ autoItems: true, wideStart: true });
  });

  for (const native of [false, true]) it(`widens the launch window (${native ? 'discovered' : 'fallback'})`, () => {
    const launch = (lead: number, wideStart: boolean) => {
      const r = createRace({ course: fixtureCourse('test_loop'), entrants: [human], countdown: 3, assists: { wideStart }, ...(native ? {} : { controller: createFallbackController() }) });
      let got = '';
      (r.sim as RaceSim).on((e: any) => { if (e.type === 'rocketStart') got = e.quality; });
      while (r.time < 0.05) stepRace(r, [inp({ throttle: r.time > -lead ? 1 : 0 })]);
      return got;
    };
    expect(launch(0.6, false)).toBe('');
    expect(['good', 'perfect']).toContain(launch(0.6, true));
    expect(['good', 'perfect']).toContain(launch(1.75, true));
    expect(launch(2.9, true)).not.toBe('burnout');
    expect(launch(2.9, false)).toBe('burnout');
  });

  it('maps hold-based launches inside the safe range', () => {
    const l = { ...defaultTuning().launch, earliest: 1.9, ideal: 1.75, latest: 1, stallStart: 1.9, perfectFrom: 1.65 };
    expect(wideLead(0.7, l)).toBeGreaterThanOrEqual(1);
    expect(wideLead(3, l)).toBe(1.75);
  });
});

it('offers menu content', () => {
  expect(ui.items.some((i) => i.id === 'kopi_boost')).toBe(true);
  expect(ui.speedClasses).toHaveLength(4);
  expect(ui.modes.map((m) => m.mode)).toEqual(['race', 'gp', 'knockout']);
});
