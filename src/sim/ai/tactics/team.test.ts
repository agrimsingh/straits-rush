import { describe, expect, it } from 'vitest';
import { fixtureCourse } from '../../race/fixtures';
import { createRace, stepRace } from '../../race/race';
import { CHARACTERS, makeGrid } from '../../race/roster';
import type { TierId } from '../../race/types';
import { archetypeOf, personaFor, TACTICS_TUNING as T } from '.';
import { createHarness, idle, populate, type HarnessOpts } from './testing/harness';

describe('personas', () => {
  it('derive from the archetype with bounded seeded jitter', () => {
    const entrants = CHARACTERS.slice(0, 12).map((c) => ({ character: c.id, kart: c.favoredKarts[0], controller: 'ai' as const }));
    const a = createHarness({ entrants, seed: 4 }).race, b = createHarness({ entrants, seed: 5 }).race;
    let differs = false;
    entrants.forEach((e, i) => {
      const p = personaFor(a, i), base = T.persona.archetypes[archetypeOf(e.character)];
      expect(T.persona.archetypes[CHARACTERS[i].archetype]).toBeDefined();
      expect(personaFor(a, i)).toEqual(p);
      [p.aggression, p.risk, p.flair, p.greed, p.patience].forEach((v, k) => expect(Math.abs(v - base[k])).toBeLessThanOrEqual(0.1 + 1e-9));
      expect(Math.abs(p.bias)).toBeLessThanOrEqual(1);
      if (personaFor(b, i).aggression !== p.aggression) differs = true;
    });
    expect(differs).toBe(true);
    expect(archetypeOf('nobody')).toBe('balanced');
  });
});

const field = (o: HarnessOpts & { anchor?: number } = {}) => {
  const { anchor = 3, ...rest } = o;
  const entrants = makeGrid(1, [], 8);
  if (anchor >= 0) entrants[anchor].proxyHuman = true;
  const h = createHarness({ entrants, ...rest });
  const V = h.race.topSpeed;
  return { h, V, at: (base: number, gaps: number[]) => gaps.map((g) => base + g * V) };
};

describe('pacing director', () => {
  const G = [9, 6, 0.5, 0, -6, -8, -10, -12];

  it('eases leaders, pushes chasers, and respects tier caps', () => {
    for (const tier of ['relaxed', 'casual', 'standard', 'expert'] as TierId[]) {
      const { h, at } = field({ tier });
      idle(h, 25, at(700, G));
      const k = T.pacing.tiers[tier];
      expect(h.team.paceAdjust(0)).toBeLessThan(-k.ease * 0.6);
      expect(h.team.paceAdjust(0)).toBeGreaterThanOrEqual(-k.ease - 1e-9);
      expect(h.team.paceAdjust(2)).toBe(0);
      expect(h.team.paceAdjust(3)).toBe(0);
      expect(h.team.paceAdjust(4)).toBeGreaterThan(k.push * 0.6);
      expect(h.team.paceAdjust(5)).toBeCloseTo(k.push, 5);
      expect(h.team.paceAdjust(7)).toBeCloseTo(k.push / 2, 5);
    }
  });

  it('is off early, when disabled, and never pushes late', () => {
    let f = field();
    idle(f.h, 4.9, f.at(700, G));
    expect(f.h.team.paceAdjust(0)).toBe(0);
    f = field({ pacing: false });
    idle(f.h, 25, f.at(700, G));
    expect(f.h.cars.every((_, i) => f.h.team.paceAdjust(i) === 0)).toBe(true);
    const g = field();
    idle(g.h, 25, g.at(g.h.race.totalDist * 0.99, [-13, -12, -11, 0, -10, -9, -8, -7]));
    expect(g.h.cars.every((_, i) => g.h.team.paceAdjust(i) <= 0)).toBe(true);
    const r = field({ tier: 'relaxed' });
    idle(r.h, 25, r.at(r.h.race.totalDist - 5 * r.V, [4.9, 4.8, 4.7, 0, -1, -1, -1, -1]));
    expect(r.h.team.paceAdjust(0)).toBeLessThan(-1);
    expect(r.h.team.paceAdjust(0)).toBeGreaterThanOrEqual(-2 - 1e-9);
  });

  it('only polices a runaway leader without a human', () => {
    const { h, at } = field({ anchor: -1 });
    idle(h, 25, at(700, [9, 1, 0, -2, -6, -8, -10, -12]));
    expect(h.team.paceAdjust(0)).toBeLessThan(0);
    expect(h.team.paceAdjust(0)).toBeGreaterThanOrEqual(-T.pacing.tiers.standard.ease / 2);
    for (let i = 1; i < 8; i++) expect(h.team.paceAdjust(i)).toBe(0);
  });

  it('leaves racers between two humans alone', () => {
    const entrants = makeGrid(1, [], 4);
    entrants[0].controller = 'human'; entrants[3].proxyHuman = true;
    const h = createHarness({ entrants, pacing: true });
    const V = h.race.topSpeed;
    idle(h, 25, [1200, 1200 - 6 * V, 1200 - 8 * V, 1200 - 15 * V]);
    expect(h.team.paceAdjust(1)).toBe(0);
    expect(h.team.paceAdjust(2)).toBe(0);
  });
});

describe('integration', () => {
  const play = (seed: number) => {
    const h = createHarness({ course: fixtureCourse('test_loop'), n: 12, seed });
    h.items.autoRoll = true;
    populate(h, { slipstream: 0.7, awareness: 0.9, itemSense: 0.9, accuracy: 0.7 });
    let cost = 0;
    for (const c of h.cars) {
      const t = c.tactics!;
      c.tactics = { decide: (...a) => { const t0 = performance.now(); const p = t.decide(...a); cost += performance.now() - t0; return p; } };
    }
    h.run(40);
    return { h, cost: cost / (40 * 120) };
  };

  it('is deterministic and cheap in a full field', () => {
    const a = play(3), b = play(3);
    expect(a.h.log.uses.length).toBeGreaterThan(5);
    expect(JSON.stringify(b.h.log)).toBe(JSON.stringify(a.h.log));
    expect(b.h.cars.map((c) => c.r.dist)).toEqual(a.h.cars.map((c) => c.r.dist));
    // Generous bound here; the 0.05 ms target is measured by the batch script.
    expect(b.cost).toBeLessThan(0.25);
  });

  it('runs inside the default race loop', () => {
    const race = createRace({ course: fixtureCourse('test_loop'), seed: 2, countdown: 0.5 });
    for (let i = 0; i < 120 * 15; i++) stepRace(race);
    expect(race.racers.every((r) => Number.isFinite(r.dist))).toBe(true);
  }, 30000);
});
