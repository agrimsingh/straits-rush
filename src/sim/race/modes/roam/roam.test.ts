import { describe, expect, it } from 'vitest';
import { headingFrom, wrapAngle } from '../../../../core/math';
import { createFallbackController } from '../../../fallback/controller';
import { greybox } from '../../../fallback/greybox';
import { createFallbackTrack } from '../../../fallback/track';
import { createRace, tracks } from '../../../registry';
import type { TrackDef } from '../../../trackTypes';
import { trackFromCourse } from '../../engine/track';
import { FIXTURE_IDS, fixtureCourse } from '../../fixtures';
import { setRoamTracks } from '../hooks';
import { memoryStore, type ModeStore } from '../storage';
import { claimer, follow, tail, TRACE } from '../tools/drive';
import { CITY_CONTENT, contentAlong, contentFor, layoutSig, registerRoamContent } from './content';
import { goldOf, validErrand, type FreeRoam } from './runtime';
import { limitFor, planChase } from './targets';
import type { ErrandDef, ObjectiveDef, RoamContent, Spot } from './types';

const arena: TrackDef = { id: 'roam_arena', name: 'Arena', layout: 'open', laps: 1, stub: true, killY: -100, main: { id: 'main', points: [{ x: 0, y: 0, z: 0, width: 2000 }, { x: 0, y: 0, z: -3000, width: 2000 }] }, spawn: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0 }] };
const at = (x: number, z: number): Spot => ({ x, y: 0, z });
const def = (id: string, objective: ObjectiveDef, o: Partial<ErrandDef> = {}): ErrandDef => ({ id, name: id, district: 'd1', start: at(0, -50), time: 20, objective, ...o });

function world(content: RoamContent, store: ModeStore = memoryStore(), options: Record<string, unknown> = {}) {
  const sim = createRace({ track: createFallbackTrack(arena), controller: createFallbackController(), config: { mode: 'freeroam', skipCountdown: true, recordEvents: true, options: { roam: content, roamStore: store, errandCountdown: 0, ...options } } });
  const r = sim.services.freeroam as FreeRoam;
  const go = (s: Spot) => { sim.teleport(0, { pos: { x: s.x, y: s.y ?? 0, z: s.z }, heading: 0 }); sim.stepSeconds(0.1); };
  return { sim, r, go, ev: (t: string) => sim.eventLog.filter((e) => e.type === t) as any[] };
}

describe('errands', () => {
  it('discovers, offers and drives a reach goal for gold', () => {
    const { sim, r, ev } = world({ errands: [def('a', { type: 'reach', goal: at(0, -150) })] });
    sim.stepSeconds(0.1);
    expect(ev('errand:discovered').length).toBe(1);
    expect(sim.entities.some((e) => e.type === 'errandStart')).toBe(true);
    sim.setInput(0, { throttle: 1 });
    while (!r.offer && sim.time < 10) sim.step();
    expect(r.start()).toBe(true);
    expect(r.objective()!.title).toBe('a');
    while (r.active && sim.time < 30) sim.step();
    expect(r.last).toMatchObject({ status: 'passed', grade: 'gold', first: true });
    expect(ev('roam:district').length).toBe(1);
    expect(sim.entities.some((e) => e.type === 'errandGoal')).toBe(false);
  });

  it('holds the countdown, times out, retries and quits', () => {
    const { sim, r, go, ev } = world({ errands: [def('a', { type: 'reach', goal: at(0, -900) }, { time: 1 })] }, memoryStore(), { errandCountdown: 2 });
    r.start('a');
    sim.setInput(0, { throttle: 1 });
    sim.stepSeconds(1.5);
    expect(Math.abs(sim.karts[0].speed)).toBeLessThan(0.5);
    sim.stepSeconds(2);
    expect(r.last).toMatchObject({ status: 'failed', reason: 'time' });
    expect(ev('errand:count').map((e) => e.count)).toEqual([2, 1, 0]);
    sim.setInput(0, { throttle: 0 });
    expect(r.retry()).toBe(true);
    go(at(30, -200));
    r.quit();
    expect(r.last!.status).toBe('quit');
    expect(sim.karts[0].pos.x).toBeCloseTo(30, 0);
  });

  it('grades a slow clear as pass', () => {
    const { sim, r, go } = world({ errands: [def('a', { type: 'reach', goal: at(0, -200) }, { time: 4, gold: 2 })] });
    r.start('a'); sim.stepSeconds(3); go(at(0, -200));
    expect(r.last!.grade).toBe('pass');
  });

  it('fails a delivery after too many knocks', () => {
    const { sim, r } = world({ errands: [def('a', { type: 'reach', goal: at(0, -900), maxKnocks: 0 })] });
    r.start('a'); sim.emit('hit', { kart: 0, kind: 'spinout', source: 't' });
    expect(r.last!.reason).toBe('knocks');
  });

  it('collects N in any order', () => {
    const pts = [at(50, -100), at(-50, -100), at(0, -200)];
    const { r, go } = world({ errands: [def('c', { type: 'collect', points: pts, count: 2 })] });
    r.start('c'); go(pts[2]); go(pts[2]);
    expect(r.active!.progress).toBe(1);
    go(pts[0]);
    expect(r.last!.status).toBe('passed');
  });

  it('requires gates in order and extends time', () => {
    const g = [at(0, -100), at(0, -200)];
    const { sim, r, go } = world({ errands: [def('g', { type: 'gates', gates: g, extend: 5 })] });
    r.start('g'); go(g[1]);
    expect(r.active!.progress).toBe(0);
    go(g[0]);
    expect(r.active!.remaining).toBeGreaterThan(24);
    expect(sim.entities.find((e) => e.type === 'errandGate')!.data.next).toBe(true);
    go(g[1]);
    expect(r.last!.status).toBe('passed');
  });

  it('catches or loses a chased target', () => {
    const { sim, r, go } = world({ errands: [def('h', { type: 'chase', path: [at(0, -50), at(0, -200)], speed: 20 })] });
    r.start('h'); sim.stepSeconds(10);
    expect(r.last!.reason).toBe('escaped');
    r.retry(); sim.stepSeconds(1);
    go(sim.entities.find((e) => e.type === 'errandTarget')!.pos);
    expect(r.last!.status).toBe('passed');
  });

  it('scores stunts', () => {
    const { sim, r } = world({ errands: [def('s', { type: 'stunts', target: 700 }, { time: 3, gold: 2000 })] });
    r.start('s');
    sim.emit('trick', { kart: 0 }); sim.emit('trick', { kart: 0 });
    expect(r.active!.progress).toBe(900);
    sim.stepSeconds(3.1);
    expect(r.last).toMatchObject({ status: 'passed', grade: 'pass', score: 900 });
  });
});

describe('roam world', () => {
  const content: RoamContent = {
    errands: [def('a', { type: 'reach', goal: at(0, -100) }), def('far', { type: 'reach', goal: at(0, -2000) }, { start: at(0, -1900), district: 'd2' })],
    collectibles: [{ id: 'p1', name: 'One', district: 'd1', ...at(100, 0) }, { id: 'p2', name: 'Two', district: 'd1', ...at(300, 0) }],
    entries: [{ trackId: 'loop', name: 'Loop', ...at(-100, 0) }],
  };

  it('saves collectibles, grades and totals', () => {
    const store = memoryStore();
    const { r, go } = world(content, store);
    r.start('a'); go(at(0, -100)); go(at(100, 0));
    const again = world(content, store).r;
    expect(again.districts()[0]).toMatchObject({ passed: 1, gold: 1, collected: 1, complete: true });
    const m = again.markers();
    expect(m.find((x) => x.ref === 'a')!.done).toBe('gold');
    expect(m.find((x) => x.ref === 'far')).toBeUndefined();
    expect(m.find((x) => x.ref === 'p2')!.radius).toBeGreaterThan(0);
    expect(again.credits).toBeGreaterThan(0);
  });

  it('offers track entries only when stopped and returns outside them', () => {
    const { r, go } = world(content);
    go(at(-100, 0));
    expect(r.entry?.trackId).toBe('loop');
    const back = world(content, memoryStore(), { fromTrack: 'loop' });
    back.sim.stepSeconds(0.2);
    expect(back.r.entry).toBeNull();
    expect(back.sim.karts[0].pos.x).toBeGreaterThan(-90);
  });

  it('tracks a waypoint until arrival', () => {
    const { r, go, ev } = world(content);
    expect(r.setWaypoint('loop')).toBe(true);
    go(at(0, 0));
    expect(r.waypointBearing).toBeCloseTo(Math.PI / 2, 1);
    go(at(-95, 0));
    expect(r.waypoint).toBeNull();
    expect(ev('roam:waypoint').at(-1).arrived).toBe(true);
  });

  it('reads content from params, the registry, fixtures and the city', () => {
    const e = def('x', { type: 'reach', goal: at(0, -100) });
    expect(contentFor(createFallbackTrack({ ...arena, params: { errands: [e] } })).errands.length).toBe(1);
    const off = registerRoamContent('roam_arena', () => ({ errands: [e] }));
    expect(contentFor(createFallbackTrack(arena)).errands[0].id).toBe('x');
    off();
    expect(contentFor(createFallbackTrack({ ...arena, inCity: true })).entries.length).toBe(CITY_CONTENT.entries!.length);
    expect(CITY_CONTENT.errands!.every(validErrand)).toBe(true);
    expect(contentFor(createFallbackTrack(greybox)).errands.length).toBeGreaterThan(0);
    for (const id of FIXTURE_IDS) expect(contentFor(trackFromCourse(fixtureCourse(id))).errands.every(validErrand)).toBe(true);
  });
});

describe('fixture errands', () => {
  it('can be driven', () => {
    let passed = 0, total = 0;
    for (const id of FIXTURE_IDS) {
      const track = trackFromCourse(fixtureCourse(id));
      for (const e of contentFor(track).errands) {
        if (e.objective.type === 'stunts') continue;
        const sim = createRace({ track, controller: createFallbackController(), config: { mode: 'freeroam', skipCountdown: true, options: { roamStore: memoryStore(), errandCountdown: 0, errand: e.id } } });
        const r = sim.services.freeroam as FreeRoam, k = sim.karts[0];
        if (e.objective.type === 'shadow') tail(sim, e.objective.path, 60, 0);
        if (e.objective.type === 'claim') claimer(sim, 28, 0);
        while (r.active) {
          const s = r.active;
          const near = s.targetDistance < 25 && s.kind === 'collect' ? s.target! : track.pointAt(k.s + 12);
          const t = s.kind === 'collect' && s.targetDistance < 25 ? track.pointAt(k.s + 12, track.project(near).lateral) : near;
          sim.setInput(0, { throttle: 1, steer: Math.max(-1, Math.min(1, wrapAngle(headingFrom(t.x - k.pos.x, t.z - k.pos.z) - k.heading) * 3)) });
          sim.step();
        }
        total++;
        if (r.last!.status === 'passed') passed++; else expect.soft(r.last, e.id).toMatchObject({ status: "passed" });
      }
    }
    expect(passed).toBe(total);
  }, 30000);
});

describe('calibration and saved data', () => {
  const reach = def('a', { type: 'reach', goal: at(0, -600) }, { time: 30, par: 20, difficulty: 1 });

  it('ignores the speed class unless the host scales the kart', () => {
    const run = (speedClass: string, store: ModeStore, options: Record<string, unknown> = {}) => {
      const sim = createRace({ track: createFallbackTrack(arena), controller: createFallbackController(), config: { mode: 'freeroam', speedClass, skipCountdown: true, options: { roam: { errands: [reach] }, roamStore: store, errandCountdown: 0, errand: 'a', ...options } } });
      const r = sim.services.freeroam as FreeRoam, { limit, gold } = r.active!;
      sim.teleport(0, { pos: { x: 0, y: 0, z: -600 }, heading: 0 }); sim.stepSeconds(0.1);
      return { limit, gold, r };
    };
    const store = memoryStore();
    const a = run('casual', store), b = run('expert', store);
    expect([b.limit, b.gold]).toEqual([a.limit, a.gold]);
    expect(a).toMatchObject({ limit: 30, gold: goldOf(reach) });
    const c = run('expert', memoryStore(), { errandScale: 2 });
    expect([c.limit, c.gold]).toEqual([15, goldOf(reach)! / 2]);
    expect(c.r.status('a')!.best).not.toBeNull();
    expect(world({ errands: [reach] }, c.r.store).r.status('a')!.best).toBeNull();
  });

  it('derives gold from par and tightens it with difficulty', () => {
    const g = (difficulty: number) => goldOf({ ...reach, difficulty })!;
    expect(g(1)).toBeLessThan(23); expect(g(2)).toBeLessThan(g(1)); expect(g(3)).toBeLessThan(g(2)); expect(g(3)).toBeGreaterThan(20);
    expect(goldOf({ ...reach, gold: 15 })).toBe(15);
    expect(goldOf({ ...reach, grip: 23 })).toBeGreaterThan(23);
    expect(goldOf({ ...reach, grip: 23, difficulty: 3 })).toBeLessThan(23);
    expect(limitFor(20, 1)).toBeGreaterThan(limitFor(20, 3));
  });

  it('runs a fixed chase profile and rewards pace', () => {
    const path = Array.from({ length: 101 }, (_, i) => at(0, -50 - i * 20));
    // Reference progress of the very driver used here.
    const ref = world({ errands: [def('ref', { type: 'reach', goal: path[100] }, { time: 45 })] }, memoryStore(), { errand: 'ref' }).sim;
    const trace = follow(ref, path, 0).trace;
    const plan = planChase(path, trace, TRACE, 1), e = def('h', plan.objective, plan);
    const go = (top: number) => follow(world({ errands: [e] }, memoryStore(), { errand: 'h' }).sim, path, 0, top).res;
    const fast = go(60), v = (trace[40] - trace[30]) / (10 * TRACE), near = go(v * 0.97), mid = go(v * 0.88), slow = go(v * 0.8);
    expect(plan.objective.lead).toBeGreaterThanOrEqual(40); expect(plan.objective.lead).toBeLessThanOrEqual(60);
    expect(plan.objective.catches).toBeGreaterThan(1);
    expect(fast.grade).toBe('gold');
    expect(fast.score).toBe(plan.objective.catches);
    expect(follow(world({ errands: [e] }, memoryStore(), { errand: 'h' }).sim, path, 0).peak).toBeLessThanOrEqual(Math.max(28, v > 31 ? v : 0) * 1.3 + 0.5);
    expect(Math.abs(fast.time - plan.par)).toBeLessThan(2);
    expect(near.grade).toBe('gold');
    expect(mid).toMatchObject({ status: 'passed', grade: 'pass' });
    expect(slow).toMatchObject({ status: 'passed', grade: 'pass' });
    const hard = def('hard', plan.objective, planChase(path, trace, TRACE, 3));
    expect(follow(world({ errands: [hard] }, memoryStore(), { errand: 'hard' }).sim, path, 0, v * 0.79).res.status).toBe('failed');
    // While the chaser is close, the courier's speed does not depend on it.
    const seen = (throttle: number) => { const w = world({ errands: [def('f', { type: 'chase', path, lead: 60, profile: path.map(() => 20) })] }, w0, { errand: 'f' }); w.sim.setInput(0, { throttle }); w.sim.stepSeconds(3); return w.sim.entities.find((q) => q.type === 'errandTarget')!.pos.z; };
    const w0 = memoryStore();
    expect(seen(0)).toBeCloseTo(seen(1), 3);
    expect(validErrand(def('bad', { type: 'chase', path, profile: [20] }))).toBe(false);
  });

  it('shadows a target, then races it to the end', () => {
    const path = [at(0, -50), at(0, -450)];
    const e = def('w', { type: 'shadow', path, hold: 2, speed: 15, lead: 20, radius: 30 }, { time: 60 });
    const { sim, r, go } = world({ errands: [e] }, memoryStore(), { errand: 'w' });
    go(at(0, -450));
    expect(r.active).not.toBeNull();
    const t = () => sim.entities.find((q) => q.type === 'errandTarget')!.pos;
    for (let i = 0; i < 25 && r.active!.progress < 2; i++) go(t());
    expect(r.active!.progress).toBe(2);
    expect(r.objective()!.detail).toContain('stop');
    go(at(0, -450));
    expect(r.last!.status).toBe('passed');
    r.retry(); sim.stepSeconds(40);
    expect(r.last!.reason).toBe('escaped');
  });

  it('claims zones against a rival', () => {
    const zones = [at(0, -100), at(0, -200), at(0, -300)];
    const e = def('z', { type: 'claim', zones, hold: 1, count: 2, rival: 3 }, { time: 30 });
    const { sim, r, go, ev } = world({ errands: [e] }, memoryStore(), { errand: 'z' });
    go(zones[0]); sim.stepSeconds(1.1);
    expect(r.active!.progress).toBe(1);
    go(zones[1]); sim.stepSeconds(1.1);
    expect(r.last!.status).toBe('passed');
    r.retry(); sim.stepSeconds(6.5);
    expect(ev('errand:lost').map((q) => q.index)).toEqual([2, 1]);
    expect(r.last!.reason).toBe('outclaimed');
  });

  it('rejects odd counts and aliases', () => {
    expect(validErrand(def('c', { type: 'collect', points: [at(0, 0)], count: -1 }))).toBe(false);
    const { r } = world({ entries: [{ trackId: 'greybox', name: 'G', aliases: 'x' as never, ...at(0, 0) }] });
    expect(r.entries[0].aliases).toBeUndefined();
  });

  it('survives saves of the wrong shape', () => {
    const bad = [[], 'x', { errands: 5 }, { errands: { a: null } }, { errands: { a: 'q', b: [] }, collected: 'p', credits: 'lots' }, { errands: { a: { found: 1, grade: 'tin', best: {}, tries: -3, scaled: { 2: 'x' } } }, collected: [null, 4, 'p'], credits: -1 }];
    for (const b of bad) {
      const store = memoryStore();
      store.set('roam|roam_arena', JSON.stringify(b));
      const { r, go } = world({ errands: [reach], collectibles: [{ id: 'p', name: 'P', district: 'd1', ...at(100, 0) }] }, store);
      expect(r.status('a')).toMatchObject({ grade: null, best: null });
      expect(r.credits).toBe(0);
      expect(r.start('a')).toBe(true);
      go(at(0, -600)); go(at(100, 0));
      expect(r.last!.first).toBe(true);
      expect(r.districts()[0].passed).toBe(1);
    }
  });

  it('keeps the city set off courses and hides entries to missing tracks', () => {
    const open = createFallbackTrack({ ...arena, inCity: true });
    const make = () => createRace({ track: open, controller: createFallbackController(), config: { mode: 'freeroam', skipCountdown: true, options: { roamStore: memoryStore() } } }).services.freeroam as FreeRoam;
    const ids = make().entries.map((e) => e.trackId);
    expect(ids.length).toBeGreaterThan(0);
    for (const e of make().entries) expect([e.trackId, ...(e.aliases ?? [])].some((id) => tracks.has(id))).toBe(true);
    setRoamTracks(['river-run']);
    try { expect(make().entries.map((e) => e.trackId)).toEqual(['river-run']); } finally { setRoamTracks(); }
    const course = contentFor(createFallbackTrack({ ...greybox, inCity: true }));
    expect(course.errands.length).toBeGreaterThan(0);
    expect(course.errands.every((e) => e.district === greybox.id)).toBe(true);
  });

  it('uses measured pars only for the layout they were measured on', () => {
    const t = createFallbackTrack(greybox), e = contentAlong(t, undefined, {}).errands![0];
    expect(contentAlong(t, undefined, { [e.id]: { sig: layoutSig(e), par: 25 } }).errands![0].par).toBe(25);
    expect(contentAlong(t, undefined, { [e.id]: { sig: 'old', par: 25 } }).errands![0].par).toBe(e.par);
    expect(contentAlong(t, undefined, {}).errands![0].estimated).toBe(true);
    expect(contentAlong(t, undefined, { [e.id]: { sig: layoutSig(e), par: 25 } }).errands![0].estimated).toBeUndefined();
    for (const x of CITY_CONTENT.errands!) if (x.objective.type !== 'stunts') { expect(x.par).toBeGreaterThan(0); expect(x.start.y).toBeDefined(); }
  });
});
