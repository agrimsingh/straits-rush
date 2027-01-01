import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../fallback/controller';
import { contactsByController } from '../race/kart';
import { fixtureCourse } from '../race/fixtures';
import { createRace, hashRace, runRace, stepRace } from '../race/race';
import { ITEMS } from './catalog';
import { Lab, naiveField } from './testing/harness';
import { measureHit } from './testing/measure';
import { TIERS, defaultItemTuning } from './tuning';

const T = defaultItemTuning();

describe('hits', () => {
  for (const t of TIERS) it(`${t} costs its target time`, () => expect(Math.abs(measureHit(t) - T.hits.tiers[t].loss)).toBeLessThan(0.15));
  it('protects longer on slower classes', () => {
    const guard = (classId: 'relaxed' | 'standard') => {
      const L = new Lab(2, { classId });
      L.at(0, 400).at(1, 375).run().use(0, 'durian_trap');
      L.until(() => !!L.sys.effect(1, 'protected'));
      return L.sys.effect(1, 'protected')!.total;
    };
    expect(guard('relaxed')).toBeGreaterThan(guard('standard'));
  });
  it('holds in other classes and under hitScale', () => {
    expect(Math.abs(measureHit('crash', 'expert') - 2)).toBeLessThan(0.2);
    expect(Math.abs(measureHit('spin', 'standard', 0.6) - 0.78)).toBeLessThan(0.15);
  });
  it('protects after a stun, strips trails and buffers a boost', () => {
    const L = new Lab(3);
    L.at(0, 440).at(2, 425).at(1, 400).run();
    L.sys.give(2, 'durian_trap');
    L.use(0, 'takraw_ball', -1).run(0.8);
    expect(L.ev('lost', 2)[0].item).toBe('durian_trap');
    L.sys.give(1, 'takraw_ball');
    L.at(1, L.race.racers[2].loc.s - 10);
    L.use(1).run(0.6);
    expect(L.ev('hit', 2)).toHaveLength(1);
    expect(L.k(2).invulnTime).toBe(0);

    const M = new Lab(2);
    M.at(0, 400).at(1, 375).run();
    M.sys.give(1, 'kopi_boost');
    M.use(0, 'durian_trap');
    M.until(() => !!M.sys.effect(1, 'stunned'));
    M.use(1);
    expect(M.ev('used', 1)).toHaveLength(0);
    expect(M.until(() => !!M.sys.effect(1, 'protected'))).toBe(true);
    M.run();
    expect(M.ev('used', 1)).toHaveLength(1);
    M.run(3.2);
    expect(M.sys.effect(1, 'protected')).toBeUndefined();
  });
  it('removes coins by tier', () => {
    const L = new Lab(2);
    L.at(0, 400).at(1, 375).run();
    L.k(1).coins = 6;
    L.use(0, 'durian_trap').run(1);
    expect(L.ev('hit')[0].value).toBe(6 - L.k(1).coins);
  });
});

describe('catalog', () => {
  it('carries measured figures', () => {
    for (const d of ITEMS) {
      expect(d.value).toBeGreaterThan(0);
      expect(d.sizeM).toBeGreaterThan(0);
      if (d.hitTier) expect(TIERS).toContain(d.hitTier);
    }
  });
});

describe('field play', () => {
  it('applies one contact hit on the fallback controller and mirrors to the engine', () => {
    const L = new Lab(2, { controller: createFallbackController() });
    L.at(0, 400).at(1, 392).run().use(1, 'showtime');
    expect(contactsByController(L.k(1))).toBe(false);
    expect(L.race.racers[1].body.effects.some((f) => f.kind === 'invincible')).toBe(true);
    L.run(4);
    expect(L.ev('hit', 0)).toHaveLength(1);
    L.use(1, 'durian_trap');
    expect(L.race.sim.entities.some((e) => e.type === 'durian_trap')).toBe(true);
  });

  it('is deterministic', () => {
    const run = () => {
      let h = '';
      const r = runRace({ course: fixtureCourse('test_loop'), seed: 5, timeLimit: 25, ai: naiveField(5), items: { loadout: ['ice_kacang', 'kite_x3'] } }, (x) => {
        for (const e of x.items.events) h += e.type[0] + (e.entity % 10);
      });
      return h + hashRace(r);
    };
    const a = run();
    expect(a.length).toBeGreaterThan(50);
    expect(run()).toBe(a);
  });

  it('completes a lap of test_loop intact', () => {
    const race = createRace({ course: fixtureCourse('test_loop'), seed: 11, laps: 1, countdown: 1, ai: naiveField(11, { rate: 3 }), items: { loadout: ['tow_line', 'homing_kite'] } });
    let bad = 0, hits = 0;
    while (race.phase !== 'done') {
      stepRace(race);
      for (const e of race.items.events) if (e.type === 'hit') hits++;
      if (race.tick % 10) continue;
      for (const e of race.items.entities) if (!Number.isFinite(e.pos.x + e.pos.y + e.pos.z + e.vel.x + e.heading + e.phaseT + e.p)) bad++;
      for (const r of race.racers) if (!Number.isFinite(r.kart.pos.x + r.kart.pos.y + r.kart.pos.z + r.kart.speed + r.dist)) bad++;
      for (const s of race.items.racers) for (const t of s.threats) if (!Number.isFinite(t.eta + t.distance + t.bearing)) bad++;
    }
    expect(bad).toBe(0);
    expect(hits).toBeGreaterThan(0);
    expect(race.result!.rows.every((r) => !r.estimated)).toBe(true);
  }, 60000);
});
