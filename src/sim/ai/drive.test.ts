import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../fallback/controller';
import type { Course } from '../race/course';
import { FIXTURE_IDS, fixtureCourse } from '../race/fixtures';
import { knockKart, wrapAngle } from '../race/kart';
import { createRace, driverOf, placeRacer, stepRace } from '../race/race';
import { makeGrid } from '../race/roster';
import type { Entrant, Race, RaceConfig } from '../race/types';
import type { Driver } from './driver';
import type { DriveInput } from './handling';
import { assignSkills, makeAiFactory, navOf, pacedProfile, skillProfile, TIER_BANDS, tierSkill, type DriveOptions } from './index';
import { shiftedBranchCourse, technicalCourse } from './tools/courses';
import { flatPersona, run, solo, stubTactics } from './tools/harness';

const loop = fixtureCourse('test_loop');

function one(course: Course, d: DriveOptions = {}, skill = 80, cfg: Partial<RaceConfig> = {}) {
  const entrants = makeGrid(1, [], 1);
  entrants[0].skill = skill;
  const race = createRace({ course, entrants, countdown: 0, settle: 0, equalStats: true, items: { enabled: false }, timeLimit: 300, ai: makeAiFactory({ tactics: stubTactics(), persona: () => flatPersona(), ...d }), ...cfg });
  return { race, me: race.racers[0], drv: driverOf(race, 0) as Driver };
}
const go = (race: Race, sec: number, each?: () => void) => { for (let i = 0; i < sec * 120 && race.phase !== 'done'; i++) { stepRace(race); each?.(); } };

describe('nav', () => {
  it('bakes lines, corners and answers every query', () => {
    for (const id of FIXTURE_IDS) {
      const c = fixtureCourse(id);
      const { race } = one(c);
      const nav = navOf(race);
      expect(navOf(race).data).toBe(nav.data);
      const r = nav.data.routes[0];
      for (let i = 0; i < r.n; i += 7) {
        expect(r.fast[i]).toBeGreaterThanOrEqual(r.lo[i] - 1e-6);
        expect(r.safe[i]).toBeLessThanOrEqual(r.hi[i] + 1e-6);
      }
      // Which corners count as drifts depends on the controller's handling.
      if (nav.data.handling.exact) expect(r.corners.length).toBeGreaterThan(0);
      const q = r.corners[0];
      if (q) {
        expect(q.turn).toBeGreaterThan(0);
        expect(q.radius).toBeGreaterThan(0);
        expect(nav.nextApex(0, q.apex - 5, 20)?.dir).toBe(q.dir);
      }
      expect(nav.straightAhead(0, 0)).toBeGreaterThanOrEqual(0);
      expect(nav.corridor(0, 50).lo).toBeLessThan(nav.corridor(0, 50).hi);
    }
    const nav = navOf(one(loop).race);
    expect(nav.routeGain(1, 0)).toBe(-Infinity);
    expect(Math.abs(nav.routeGain(1, 1))).toBeLessThan(5);
    expect(nav.routeSuccess(1, 95)).toBeGreaterThan(nav.routeSuccess(1, 10));
  });
});

describe('skill', () => {
  it('assigns tiers, contenders and role bands', () => {
    const g = makeGrid(3);
    assignSkills(g, 'casual', 3);
    expect(g.filter((e) => e.role === 'contender')).toHaveLength(2);
    for (const e of g) { expect(e.skill).toBeGreaterThanOrEqual(TIER_BANDS.casual[0]); expect(e.skill).toBeLessThanOrEqual(TIER_BANDS.casual[1]); }
    const roles = ['tail', 'midfield', 'chaser', 'contender'];
    const cup: Entrant[] = roles.map((role) => ({ character: 'a', kart: 'b', controller: 'ai', role, member: role }));
    cup.push({ character: 'a', kart: 'b', controller: 'ai', role: 'tail', skill: 99 });
    assignSkills(cup, 'standard', 1);
    const s = cup.map((e) => e.skill!);
    expect(cup.map((e) => e.role)).toEqual([...roles, 'tail']);
    expect([...s.slice(0, 4)].sort((a, b) => a - b)).toEqual(s.slice(0, 4));
    expect(s[4]).toBe(99);
  });
  it('applies pacing within legal speed', () => {
    const base = skillProfile(60);
    const down = pacedProfile(60, -2, skillProfile(0)), up = pacedProfile(98, 3, skillProfile(0));
    expect(down.skill).toBeLessThan(60);
    expect(down.pace).toBeLessThan(base.pace);
    expect(up.pace).toBeLessThanOrEqual(1);
  });
});

describe('driver', () => {
  it('drifts for boosts and beats the test bot', () => {
    const c = fixtureCourse('test_streets');
    const a = solo(c, 100), b = solo(c, 'bot');
    expect(a.finished).toBe(1);
    expect(a.respawns).toBe(0);
    expect(a.best).toBeLessThan(b.best);
    if (a.eligible >= 4) expect(a.driftBoosts / a.eligible).toBeGreaterThan(0.6);
  }, 30000);

  it('is faster at higher skill', () => {
    const c = technicalCourse();
    expect(solo(c, tierSkill('expert')).best).toBeLessThan(solo(c, tierSkill('relaxed')).best);
  });

  it('tricks off ramps', () => {
    const { race, me, drv } = one(technicalCourse(), {}, 100);
    placeRacer(race, 0, race.course.poseAt(0, 40), undefined, 25);
    go(race, 5);
    if (navOf(race).data.handling.exact) expect(drv.stats.tricks).toBe(1);
  });

  it('obeys tactical offset, speed cap and items', () => {
    let mode = 0, pressed = false;
    const { race, me, drv } = one(loop, { tactics: stubTactics((_r, _m, v, _s, p) => {
      p.offset = mode ? 5 : v.preferred; p.urgency = mode ? 1 : 0; p.maxSpeed = Infinity; p.useItem = mode === 2; p.itemAim = mode === 2 ? -1 : 0;
    }) });
    placeRacer(race, 0, loop.poseAt(0, 5, 0), undefined, 20);
    go(race, 0.2); mode = 1; go(race, 2.5);
    expect(me.loc.offset).toBeGreaterThan(3.5);
    mode = 2; go(race, 0.1, () => { if (me.input.useItem && me.input.itemAim === -1) pressed = true; });
    expect(pressed).toBe(true);
    const d = drv.debug();
    expect(d.state).toBeTypeOf('string'); expect(d.targetOffset).toBeTypeOf('number'); expect(d.skill).toBe(80);

    const slow = one(loop, { tactics: stubTactics((_r, _m, _v, _s, p) => { p.maxSpeed = 12; }) });
    go(slow.race, 5);
    expect(slow.me.kart.speed).toBeLessThan(15);
    expect((slow.drv.drive(slow.race, slow.me) as DriveInput).paceCap).toBeLessThanOrEqual(1);
  });

  it('follows a chosen branch and returns to main', () => {
    let want = 2;
    const b = loop.routes[2];
    const { race, me, drv } = one(loop, { tactics: stubTactics((_r, _m, v, _s, p) => { p.route = drv.stats.branchExits && !v.route ? 0 : want; }) });
    placeRacer(race, 0, loop.poseAt(0, b.p0 - 90), undefined, 22);
    go(race, 0.5);
    expect(drv.view.committed).toBe(2);
    want = 0; go(race, 0.1);
    expect(drv.view.committed).toBe(0);
    want = 2;
    let mid = false;
    go(race, 14, () => { if (me.loc.route === 2 && me.loc.s > 60) mid = true; });
    expect(mid).toBe(true);
    expect(drv.stats.branchExits).toBe(1);
    expect(drv.view.route).toBe(0);
  });

  it('keeps a branch chosen late from inside its mouth', () => {
    const b = loop.routes[2];
    const { race, me, drv } = one(loop, { tactics: stubTactics((_r, m, _v, _s, p) => { p.route = loop.delta(m.loc.p, b.p0) < 25 ? 2 : 0; }) });
    const nb = navOf(race).data.routes[2];
    expect(nb.entryLo).toBeLessThanOrEqual(nb.entryFast);
    expect(nb.entryHi).toBeGreaterThanOrEqual(nb.entryFast);
    placeRacer(race, 0, loop.poseAt(0, b.p0 - 60, (nb.entryLo + nb.entryHi) / 2), undefined, 22);
    go(race, 4);
    expect(drv.stats.branchEntries).toBe(1);
    expect(me.loc.p).toBeGreaterThan(b.p0);
  });

  it('enters a branch where it really starts when its nominal split is off', () => {
    const c = shiftedBranchCourse(25);
    const { race, me, drv } = one(c, { tactics: stubTactics((_r, _m, _v, _s, p) => { p.route = 1; }) });
    const nb = navOf(race).data.routes[1];
    expect(nb.splitAt).toBeCloseTo(200, -1);
    expect(nb.mergeAt).toBeCloseTo(400, -1);
    placeRacer(race, 0, c.poseAt(0, 100), undefined, 22);
    let entered = 0;
    go(race, 16, () => { if (!entered && drv.view.route === 1) entered = -me.kart.pos.z; });
    expect(entered).toBeGreaterThan(195);
    expect(entered).toBeLessThan(210);
    expect(drv.stats.branchExits).toBe(1);
  });

  it('spreads drivers by persona bias', () => {
    const at = (bias: number) => {
      const { race, drv } = one(fixtureCourse('test_sprint'), { persona: () => flatPersona(bias) });
      placeRacer(race, 0, race.course.poseAt(0, 800), undefined, 22);
      go(race, 4);
      return drv.view.preferred;
    };
    expect(at(0.8)).toBeGreaterThan(at(-0.8) + 2);
  });

  it('plugs in traversal handlers', () => {
    let n = 0;
    const { race } = one(loop, { modes: { road: () => { n++; return false; } } });
    go(race, 0.5);
    expect(n).toBeGreaterThan(10);
  });
});

describe('recovery', () => {
  const aligned = (race: Race) => Math.abs(wrapAngle(race.racers[0].loc.heading - race.racers[0].kart.heading)) < 0.5 && race.racers[0].kart.speed > 10;
  it('turns around from 180 degrees', () => {
    for (const id of ['test_loop', 'test_streets']) {
      const c = fixtureCourse(id);
      const { race } = one(c);
      const p = c.poseAt(0, 60, 2);
      placeRacer(race, 0, { ...p, heading: p.heading + Math.PI });
      go(race, 9);
      expect(aligned(race)).toBe(true);
    }
  });
  it('rejoins after being placed off the road or hit', () => {
    const { race, me } = one(loop);
    placeRacer(race, 0, loop.poseAt(0, 40, 12.5), undefined, 8);
    go(race, 4);
    expect(Math.abs(me.loc.offset)).toBeLessThan(me.loc.halfWidth);
    knockKart(me.kart, 1);
    go(race, 6);
    expect(aligned(race)).toBe(true);
  });
  it('reverses out when stuck, then asks for recovery', () => {
    const { race, me, drv } = one(loop);
    go(race, 1);
    const hold = { ...me.kart.pos, heading: me.kart.heading };
    const seen = new Set<string>();
    let asked = false;
    go(race, 9, () => {
      seen.add(drv.debug().state as string);
      if (me.input.recover || me.kart.mode === 'recover' || seen.has('respawn')) asked = true;
      if (!asked) placeRacer(race, 0, hold);
    });
    expect(seen.has('reverse')).toBe(true);
    expect(asked).toBe(true);
  });
});

describe('field', () => {
  it('is deterministic', () => {
    const cfg: RaceConfig = { course: loop, seed: 5, timeLimit: 12 };
    expect(run(cfg).hash).toBe(run(cfg).hash);
  });
  it('finishes with 12 racers', () => {
    const a = run({ course: technicalCourse(), seed: 4, laps: 1, timeLimit: 60 });
    expect(a.finished).toBe(12);
    expect(a.respawns).toBeLessThanOrEqual(2);
  }, 30000);
  it('drives on the fallback controller', () => {
    const a = run({ course: technicalCourse(), timeLimit: 15, entrants: makeGrid(2, [], 3), controller: createFallbackController() });
    expect(a.respawns).toBeLessThanOrEqual(1);
  });
});
