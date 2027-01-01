import { describe, expect, it } from 'vitest';
import marina from '../../tracks/marina-night/track';
import { applyBoost, defaultTuning, DEG, endDrift } from '../race/kart';
import { sharedCourse } from '../race/engine/track';
import { fixtureCourse } from '../race/fixtures';
import { createRace, driverOf, placeRacer, stepRace } from '../race/race';
import { makeGrid } from '../race/roster';
import { createRuntime, defineTrack } from '../track/adapter';
import { provingSpec } from '../track/fixtures/proving';
import type { Driver } from './driver';
import { DriftCurve, nativeOf } from './handling';
import { makeAiFactory, navOf } from './index';
import { calibratedPace, paceDeficit, tailDeficit, skillProfile, TIER_BANDS, TIER_PACE } from './skill';
import { flowingCourse } from './tools/courses';
import { run, solo, stubTactics } from './tools/harness';
import { controlsFor } from './traversal';

const proving = () => sharedCourse(createRuntime(defineTrack(provingSpec)));

describe('drift curve', () => {
  it('inverts straight and kinked curves', () => {
    const t = defaultTuning();
    Object.assign(t.drift, { yawTightDeg: 80, yawNeutralDeg: 38, yawWideDeg: 14, tightChargeThreshold: 0.65 });
    const kinked = DriftCurve.of(t, { speedExponent: 0.2, yawCurve: [[-1, 14], [0, 38], [0.5, 65], [1, 80]] });
    const plain = DriftCurve.of(t, { speedExponent: 0.2 });
    expect(plain.yaw(0.65) / DEG).toBeCloseTo(65, 0);
    for (const c of [plain, kinked, plain.scaled(1.1), kinked.scaled(0.9)])
      for (let b = -0.9; b <= 0.95; b += 0.1) expect(c.bias(c.yaw(b))).toBeCloseTo(b, 4);
  });
});

describe('pace calibration', () => {
  it('orders tiers and keeps the front close', () => {
    let last = Infinity;
    for (const t of ['relaxed', 'casual', 'standard', 'expert'] as const) {
      const [lo, hi] = TIER_BANDS[t];
      expect(paceDeficit(hi, t)).toBeCloseTo(TIER_PACE[t].best);
      expect(paceDeficit(lo, t) - paceDeficit(hi, t)).toBeCloseTo(TIER_PACE[t].spread);
      for (const e of [lo, hi]) expect(paceDeficit(e - 0.01, t) - paceDeficit(e + 0.01, t)).toBeLessThan(0.0002);
      expect(paceDeficit(hi, t)).toBeLessThan(last);
      last = paceDeficit(hi, t);
    }
    const m = { drift: 0.02, trick: 0.005, line: 0.01, open: 0.9 };
    expect(calibratedPace(skillProfile(100), 0, m)).toBe(1);
    expect(calibratedPace(skillProfile(70), 0.05, m, 1.02)).toBeLessThan(calibratedPace(skillProfile(70), 0.05, m, 1));
  });
  it('slows the tail of a composed field only', () => {
    const [lo, hi] = TIER_BANDS.standard;
    expect(tailDeficit(lo, 'standard', undefined)).toBe(0);
    expect(tailDeficit(lo, 'standard', 'tail')).toBeGreaterThan(tailDeficit((lo + hi) / 2, 'standard', 'midfield'));
    expect(tailDeficit(hi, 'standard', 'contender')).toBeLessThan(tailDeficit(lo, 'standard', 'tail'));
  });
  it('carries the cap through boosts on open road', () => {
    const c = fixtureCourse('test_loop');
    const top = (cap: number | undefined) => {
      const e = makeGrid(1, [], 1);
      const race = createRace({ course: c, entrants: e, countdown: 0, settle: 0, laps: 2, items: { enabled: false }, ai: makeAiFactory({ tactics: stubTactics(), spread: 0 }) });
      const d = driverOf(race, 0)!, drive = d.drive.bind(d);
      d.drive = (r, m) => Object.assign(drive(r, m), { paceCap: 1, boostCap: cap });
      placeRacer(race, 0, c.poseAt(0, 20), undefined, race.topSpeed);
      applyBoost(race.racers[0].kart, 3, 'item', [], 0, race.session.t);
      for (let i = 0; i < 150; i++) stepRace(race);
      return race.racers[0].kart.speed;
    };
    expect(top(0.85)).toBeLessThan(top(undefined) * 0.95);
  });
  it('publishes skill for batch tools', () => {
    const race = createRace({ course: fixtureCourse('test_loop') });
    const r = race.racers[0];
    expect((r.body.ext.ai as { skill: number }).skill).toBe(r.entrant.skill);
  });
});

describe('driving', () => {
  it('drifts flowing bends in the casual class', () => {
    const a = solo(flowingCourse(), 60, { classId: 'casual', tier: 'casual' });
    const nav = navOf(createRace({ course: flowingCourse(), classId: 'casual' }));
    if (nav.data.handling.exact) expect(a.driftBoosts).toBeGreaterThanOrEqual(1);
  });
});

describe('track runtime', () => {
  it('reads track data and estimates plausible gains', () => {
    const c = proving();
    const nav = navOf(createRace({ course: c }));
    expect(nav.data.routes[0].glides.length).toBeGreaterThan(0);
    expect(nav.data.routes[0].entries.some((e) => e.ramp)).toBe(true);
    for (const r of c.routes.slice(1)) expect(Math.abs(nav.routeGain(r.index, 3))).toBeLessThan(5);
  });
  it('runs a field over the runtime track', () => {
    const a = run({ course: proving(), entrants: makeGrid(2, [], 4), timeLimit: 14, seed: 2 });
    expect(a.respawns).toBe(0);
  });
  it('rides a rail when handling supports it', () => {
    const c = proving();
    const e = makeGrid(1, [], 1);
    e[0].skill = 100;
    const race = createRace({ course: c, entrants: e, countdown: 0, settle: 0, items: { enabled: false }, ai: makeAiFactory({ tactics: stubTactics(), spread: 0 }) });
    if (!nativeOf(race.sim) || !controlsFor(race).moves.rail) return;
    const at = navOf(race).data.routes[0].entries.find((x) => x.mode === 'rail')!;
    placeRacer(race, 0, c.poseAt(0, at.s0 - 130), undefined, race.topSpeed);
    let rode = false;
    for (let i = 0; i < 120 * 7 && !rode; i++) { stepRace(race); rode = (driverOf(race, 0) as Driver).debug().state === 'rail'; }
    expect(rode).toBe(true);
  });
});

describe('route gains', () => {
  it('offers the marina-night cut across classes', () => {
    const course = sharedCourse(createRuntime(marina));
    const i = course.routes.findIndex((r) => r.id === 'park-cut');
    if (i < 0) return;
    for (const classId of ['relaxed', 'standard', 'expert'] as const) {
      const g = navOf(createRace({ course, classId, entrants: makeGrid(1, [], 1) })).routeGain(i, 1);
      expect(g).toBeGreaterThan(0.1);
      expect(g).toBeLessThan(3);
    }
  });
  it('ignores a gain given in metres', () => {
    const base = fixtureCourse('test_loop');
    const course = { ...base, id: 'ai_metres', routes: base.routes.map((r) => (r.index === 1 ? { ...r, info: { ...r.info, gain: 38 } } : r)) };
    const nav = navOf(createRace({ course, entrants: makeGrid(1, [], 1) }));
    expect(Math.abs(nav.routeGain(1, 1))).toBeLessThan(4);
  });
});

describe('drops', () => {
  it('keeps clear of a drop outside a corner, even boosted', () => {
    const c = fixtureCourse('test_streets');
    const e = makeGrid(1, [], 1);
    e[0].skill = 60;
    const race = createRace({ course: c, entrants: e, countdown: 0, settle: 0, laps: 2, items: { enabled: false }, ai: makeAiFactory({ tactics: stubTactics(), spread: 0 }) });
    const q = navOf(race).data.routes[0], i = Math.round(1810 / q.spacing);
    expect(q.exposed[i]).toBe(1);
    expect(q.lo[i] + q.dropR[i]).toBeGreaterThan(3.5);
    placeRacer(race, 0, c.poseAt(0, 1700, 5), undefined, race.topSpeed);
    applyBoost(race.racers[0].kart, 4, 'item', [], 0, race.session.t);
    let low = 0, fell = false;
    for (let n = 0; n < 120 * 6; n++) {
      stepRace(race);
      const m = race.racers[0];
      low = Math.min(low, m.loc.offset);
      if (m.kart.mode === 'recover') fell = true;
    }
    expect(fell).toBe(false);
    expect(low).toBeGreaterThan(-8);
  });
});

describe('marina-night', () => {
  const one = (classId: 'standard' | 'expert') => {
    const c = sharedCourse(createRuntime(marina));
    const e = makeGrid(1, [], 1);
    e[0].skill = 100;
    const race = createRace({ course: c, classId, entrants: e, countdown: 0, settle: 0, laps: 2, items: { enabled: false }, ai: makeAiFactory({ tactics: stubTactics(), spread: 0 }) });
    return { c, race, q: navOf(race).data.routes[0] };
  };
  it('rides the wall from its starter ramp', () => {
    const { c, race, q } = one('standard');
    if (!nativeOf(race.sim) || !controlsFor(race).moves.wall) return;
    const at = q.entries.find((x) => x.mode === 'wall')!;
    expect(at.ramp).toBe(true);
    placeRacer(race, 0, c.poseAt(0, at.s0 - 120), undefined, race.topSpeed);
    let rode = false;
    let level = 0;
    for (let i = 0; i < 120 * 10; i++) {
      stepRace(race);
      const k = race.racers[0].kart;
      if (k.mode === 'wall') { rode = true; level = Math.max(level, k.ext?.moveLevel ?? 0); } else if (rode) break;
    }
    expect(rode).toBe(true);
    if (race.racers[0].kart.ext?.moveLevel !== undefined || level > 0) expect(level).toBeGreaterThanOrEqual(2);
  });
  it('drifts again after losing a drift early in a hard corner', () => {
    const { c, race, q } = one('expert');
    if (!nativeOf(race.sim)) return;
    const k = q.corners.find((x) => x.entry > 1200 && x.entry < 1300)!;
    placeRacer(race, 0, c.poseAt(0, k.entry - 60), undefined, race.topSpeed);
    let dropped = false, again = false;
    for (let i = 0; i < 120 * 5 && !again; i++) {
      stepRace(race);
      const kart = race.racers[0].kart;
      if (!dropped && kart.driftDir !== 0 && kart.driftTime > 0.15) { endDrift(kart); dropped = true; }
      else if (dropped && kart.driftDir !== 0) again = true;
    }
    expect(dropped).toBe(true);
    expect(again).toBe(true);
  });
});
