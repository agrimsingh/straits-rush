import { describe, expect, it } from 'vitest';
import { lastContact, recordContact, type HitContact } from '../contact';
import type { Course } from '../race/course';
import type { Ctx, RS } from './ctx';
import { strike } from './kart-link';
import { shoveHit } from './shove';
import { Lab, course, straight } from './testing/harness';
import { TIERS, defaultItemTuning } from './tuning';
import type { HitTier, ItemFamily } from './types';

const T = defaultItemTuning();
const OFF = { shove: { speed: { nudge: 0, spin: 0, crash: 0, slam: 0 } } };

/** Racer 0 takes an off-centre shot from racer 1. `lane` is where racer 1 drives. */
function shot(side: number, lane = 0, o: { course?: Course; tuning?: Record<string, unknown> } = {}) {
  const L = new Lab(2, { course: o.course ?? straight(), items: { rules: { tuning: o.tuning } } });
  L.at(0, 320, lane).at(1, 300, lane).run(0.1);
  L.use(1, 'takraw_ball', 1);
  L.at(0, L.race.racers[0].loc.s, lane + side);
  L.follow[0] = false;
  expect(L.until(() => L.ev('hit', 0).length > 0, 5)).toBe(true);
  return L;
}

/** Knock a lone cruising kart directly and shove it. */
function direct(o: { tier?: HitTier; item?: ItemFamily; left?: number; off?: number; soft?: boolean; course?: Course; prep?: (L: Lab) => void } = {}) {
  const L = new Lab(1, { course: o.course ?? straight() });
  L.at(0, 300, o.off ?? 0).run(0.1);
  const r = L.race.racers[0], k = r.kart;
  const c = { race: L.race, course: L.race.course, T, kt: L.race.session.t, kev: L.race.session.events } as unknown as Ctx;
  const left = o.left ?? 1, tier = o.tier ?? 'crash';
  // Heading north: left is -x.
  const hit: HitContact = recordContact(L.race.sim, 0, k.heading, -left, -Math.sqrt(1 - left * left), { level: TIERS.indexOf(tier), item: o.item ?? 'takraw_ball', seconds: 1.2, soft: !!o.soft });
  o.prep?.(L);
  expect(strike(c, k, 1.2, 0.2, 0, 'tumble', 'test', -1)).toBe(true);
  return { v: shoveHit(c, { r } as RS, tier, o.item ?? 'takraw_ball', hit, 1.2), k, L };
}

describe('item hit shove', () => {
  it('pushes sideways, away from the contact', () => {
    for (const side of [0.6, -0.6]) {
      const L = shot(side), k = L.k(0), hit = lastContact(L.race.sim, 0)!;
      expect(Math.sign(hit.left)).toBe(Math.sign(side));
      expect(Math.sign(-k.knock.x)).toBe(Math.sign(side));
      expect(Math.abs(k.knock.x)).toBeGreaterThan(1.5);
      expect(Math.abs(k.knock.z)).toBeLessThan(0.05);
      const x0 = L.race.racers[0].loc.offset;
      L.run(1);
      expect((L.race.racers[0].loc.offset - x0) * Math.sign(side)).toBeGreaterThan(0.25);
    }
  });

  it('grows with the tier and has no forward part', () => {
    const v = TIERS.map((tier) => direct({ tier }).v);
    expect(v[0]).toBeGreaterThanOrEqual(1);
    expect(v[3]).toBeLessThanOrEqual(7);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]);
    const { k } = direct({ left: 0.5 });
    expect(k.knock.z).toBeCloseTo(0, 9);
  });

  it('costs the same time as a hit without it', () => {
    const run = (tuning?: Record<string, unknown>) => {
      const L = shot(0.6, 0, { tuning });
      L.at(1, 100, -8);
      const d0 = L.race.racers[0].dist;
      L.run(5);
      return (L.race.racers[0].dist - d0) / L.race.topSpeed;
    };
    expect(Math.abs(run() - run(OFF))).toBeLessThan(0.01);
  });

  it('is skipped or reduced near the edge on that side', () => {
    expect(direct({ off: 10.5, left: 1 }).v).toBe(0);
    expect(direct({ off: 10.5, left: -1 }).v).toBe(T.shove.speed.crash);
    const part = direct({ off: 12 - T.shove.margin - 0.3, left: 1 }).v;
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(T.shove.speed.crash);
  });

  it('keeps further from open drops', () => {
    const off = 12 - T.shove.margin - 1;
    expect(direct({ off, course: straight({ edge: 'wall', runoff: 0 }) }).v).toBeGreaterThan(0);
    expect(direct({ off, course: straight({ edge: 'drop', runoff: 0 }) }).v).toBe(0);
  });

  it('is skipped for soft hits, dead-centre hits and showtime', () => {
    expect(direct({ soft: true }).v).toBe(0);
    expect(direct({ left: 0 }).v).toBe(0);
    expect(direct({ item: 'showtime' }).v).toBe(0);
  });

  it('is skipped before gaps, ramps and hazards', () => {
    const gap = course({ smooth: false, main: [{ x: 0, z: 0, halfWidth: 12 }, { x: 0, z: -312, halfWidth: 12 }, { x: 0, z: -315, halfWidth: 12, mode: 'air' }, { x: 0, z: -340, halfWidth: 12, mode: 'air' }, { x: 0, z: -345, halfWidth: 12 }, { x: 0, z: -900, halfWidth: 12 }] });
    expect(direct({ course: gap }).v).toBe(0);
    for (const kind of ['ramp', 'hazard'] as const) {
      const c = course({ main: [{ x: 0, z: 0, halfWidth: 12 }, { x: 0, z: -900, halfWidth: 12 }], features: [{ kind, route: 0, s0: 320, s1: 323, offset: 0, halfWidth: 3 }] });
      expect(direct({ course: c }).v).toBe(0);
    }
  });

  it('is skipped in the air', () => {
    const L = new Lab(2);
    L.at(0, 320).at(1, 300).run(0.1);
    L.use(1, 'takraw_ball', 1);
    const e = L.sys.entities[0];
    L.until(() => L.race.racers[0].loc.s - e.s < 3, 3);
    L.at(0, L.race.racers[0].loc.s, 0.6, true, 0, 0.6);
    expect(L.until(() => L.ev('hit', 0).length > 0, 2)).toBe(true);
    expect(L.k(0).groundDist).toBeGreaterThan(0.05);
    expect(Math.hypot(L.k(0).knock.x, L.k(0).knock.z)).toBe(0);
  });
});
