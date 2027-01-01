import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../core/math';
import { createFallbackController } from '../../fallback/controller';
import { fallbackAi } from '../../fallback/hooks';
import { createFallbackTrack } from '../../fallback/track';
import { RaceSim, type RaceConfig } from '../../sim';
import type { TrackDef, TrackRuntime } from '../../trackTypes';
import { RaceFlow, flowHooks, flowOf, locatorFor, resultsOf, type FlowEvent, type FlowOptions, type Observation } from './index';
import { fixtureTrack } from './fixtures';

const rect = (pts: [number, number, number?][], o: Partial<TrackDef> = {}): TrackRuntime =>
  createFallbackTrack({ id: 't', name: 't', layout: 'circuit', laps: 2, ...o, main: { id: 'main', points: pts.map(([x, z, y = 0]) => ({ x, y, z, width: 14 })) } });
// 1000 m loop: north 300, east 200, south 300, west 200. The start sits mid-straight.
const loop = rect([[0, 0], [0, -150], [200, -150], [200, 150], [0, 150]]);
const line = rect([[0, 0], [0, -1000]], { layout: 'sprint', laps: 1, sectors: [340, 640], params: { startS: 40, finishS: 940 } });

class Rig {
  f: RaceFlow;
  o: Observation[];
  d: number[];
  log: FlowEvent[] = [];
  constructor(readonly t: TrackRuntime, n = 1, o: FlowOptions = {}, humans: number[] = []) {
    this.d = Array.from({ length: n }, (_, i) => -i * 2);
    this.o = this.d.map(() => ({ pos: { x: 0, y: 0, z: 0 }, heading: 0, speed: 30 }));
    const ends = t.loop ? {} : { startS: t.def.params?.startS, finishS: t.def.params?.finishS, sectors: t.def.sectors };
    const probe = RaceFlow.create(locatorFor(t), [], ends);
    this.d.forEach((d, i) => (this.o[i].pos = t.pointAt(probe.sAt(d))));
    this.f = RaceFlow.create(locatorFor(t), this.o.map((q, i) => ({ human: humans.includes(i), pos: q.pos })), { laps: t.def.laps, countdown: 0, ...ends, ...o });
  }
  tick(v: number | number[] = 0) {
    this.o.forEach((q, i) => {
      const sp = typeof v === 'number' ? v : v[i];
      this.d[i] += sp / 120;
      const s = this.f.sAt(this.d[i]);
      q.pos = this.t.pointAt(s);
      q.heading = this.t.sampleAt(s).heading + (sp < 0 ? Math.PI : 0);
      q.speed = Math.abs(sp);
    });
    this.raw();
  }
  raw() { this.f.step(this.o); this.log.push(...this.f.drain()); }
  run(sec: number, v: number | number[]) { for (let i = 0; i < Math.round(sec * 120); i++) this.tick(v); }
  walk(i: number, to: Vec3, sp = 30) {
    const a = { ...this.o[i].pos }, n = Math.ceil((Math.hypot(to.x - a.x, to.z - a.z) / sp) * 120);
    for (let k = 1; k <= n; k++) { this.o[i].pos = { x: a.x + ((to.x - a.x) * k) / n, y: a.y, z: a.z + ((to.z - a.z) * k) / n }; this.raw(); }
  }
  get r() { return this.f.st.racers[0]; }
  ev(t: string) { return this.log.filter((e) => e.type === t); }
}

describe('start', () => {
  it('settles, then counts 3 2 1 at whole seconds', () => {
    const g = new Rig(loop, 1, { settle: 1, countdown: 3 });
    expect(g.f.st.phase).toBe('settle');
    g.run(4, 0);
    expect(g.log.map((e) => [e.type, e.value, e.time])).toEqual([['settle', 0, -4], ['countdown', 3, -3], ['countdown', 2, -2], ['countdown', 1, -1], ['go', 0, 0]]);
    expect(g.f.st.phase).toBe('racing');
  });
});

describe('progress', () => {
  it('counts laps and finishes with sub-tick accuracy', () => {
    const g = new Rig(loop);
    g.run(41, 50);
    expect(g.r.finished).toBe(true);
    expect(g.r.finishTime).toBeCloseTo(40, 5);
    expect(g.r.segTimes[0]).toBeCloseTo(20, 5);
    expect(g.ev('segment').map((e) => e.value)).toEqual([1]);
    expect(g.ev('finalSegment')).toHaveLength(1);
    expect(g.ev('checkpoint').length).toBe(g.f.st.cps.length * 2);
  });

  it('splits sprints into sectors', () => {
    const g = new Rig(line);
    g.run(31, 30);
    expect(g.ev('segment').map((e) => Math.round(e.time))).toEqual([10, 20]);
    expect(g.r.finishTime).toBeCloseTo(30, 4);
  });

  it('gives nothing for reversing over the line', () => {
    const g = new Rig(loop);
    g.run(1, -10);
    g.run(0.8, 10);
    expect(g.r.seg).toBe(0);
    expect(g.r.dist).toBeCloseTo(-2, 3);
    g.f.st.rules.wrongWay = false;
    g.run(33.3, -30); // all the way round backwards
    g.run(1, 30);
    expect(g.r.seg).toBe(0);
    expect(g.ev('segment')).toHaveLength(0);
  });

  it('withholds progress cut across the infield', () => {
    const g = new Rig(rect([[0, 0], [0, -100], [60, -100], [60, -160], [-60, -160], [-60, -260], [0, -260], [0, -420], [300, -420], [300, 100], [0, 100]]));
    g.run(2.5, 30); // 75 m
    g.walk(0, { x: 0, y: 0, z: -300 });
    g.d[0] = locatorFor(g.t).global({ x: 0, y: 0, z: -300 }).s;
    g.run(1, 30);
    expect(g.r.dist).toBeLessThan(300);
    expect(g.r.dist).toBeLessThanOrEqual(g.f.cpAt(g.r.passed));
    g.run(4, 0);
    expect(g.ev('recover').length).toBeGreaterThan(0);
  });

  it('ignores teleports forward', () => {
    const g = new Rig(loop);
    g.run(1, 30);
    g.d[0] = 400;
    g.run(1, 30);
    expect(g.r.dist).toBe(g.f.cpAt(0));
    expect(g.ev('missed')).toHaveLength(1);
    g.d[0] = 30;
    g.run(5, 30);
    expect(g.r.dist).toBeCloseTo(180, 3);
  });

  it('accepts a shortcut across a checkpoint span', () => {
    const t = fixtureTrack('test_loop'), b = t.def.shortcuts![0];
    const g = new Rig(t, 1, { timeLimit: 100 });
    g.f.rebase(0, t.pointAt(b.sStart - 20), b.sStart - 20);
    g.d[0] = b.sStart - 20;
    g.run(20 / 30, 30);
    let onBranch = false;
    while (g.d[0] < b.sEnd) {
      g.d[0] += 0.3;
      g.o[0].pos = t.pointAt(g.d[0], 0, 'cut');
      g.o[0].heading = t.sampleAt(g.d[0], 'cut').heading;
      g.raw();
      onBranch ||= g.r.fix.route === 1;
    }
    g.run(3, 30);
    expect(onBranch).toBe(true);
    expect(g.r.dist).toBeCloseTo(g.d[0], 0);
  });
});

describe('locator', () => {
  const eight = (lift: number) => rect([[-100, 0], [0, 0], [100, 100], [100, 0], [100, -100], [0, -100], [0, 100, lift], [-100, 100]].map(([x, z, y], i) => [x, z, i >= 4 && i <= 6 ? lift : (y ?? 0)] as [number, number, number]));
  for (const lift of [0, 10])
    it(`stays on its leg through a crossing (lift ${lift})`, () => {
      const t = eight(lift), L = locatorFor(t);
      const g = new Rig(t);
      g.f.st.rules.wrongWay = false;
      g.run(t.length / 30 - 1, 30);
      expect(g.r.dist).toBeCloseTo(g.d[0], 0);
      const stale = L.global({ x: -50, y: 0, z: 0 });
      const far = t.sampleAt(t.length * 0.6).center;
      expect(Math.abs(L.delta(L.locate(far, stale).s, t.length * 0.6))).toBeLessThan(5);
    });
});

describe('respawn', () => {
  it('never gains progress', () => {
    const g = new Rig(loop);
    g.run(4, 30);
    g.o[0].grounded = false;
    g.run(1, 30); // airborne to 150
    g.d[0] = 500;
    g.run(0.5, 30);
    const spot = g.f.planRespawn(0)!;
    expect(spot.dist).toBeCloseTo(120, 3);
    g.o[0].grounded = true;
    g.d[0] = spot.dist;
    g.tick(0);
    expect(g.r.dist).toBeCloseTo(120, 3);
  });
  it('backs away from unsafe ground', () => {
    const t = rect([[0, -500], [-200, -500], [-200, -900], [0, -900]]);
    const L = locatorFor(t);
    for (let s = 100; s < 160; s += 1) L.at(0, s).safe = false;
    const g = new Rig(t);
    g.run(4, 30);
    expect(g.f.planRespawn(0)!.dist).toBeLessThan(100);
  });
});

describe('ranking', () => {
  it('debounces overtakes except near the end', () => {
    const g = new Rig(loop, 2);
    g.run(2, 30);
    g.run(0.1, [10, 40]); // passed for ~0.03 s
    g.run(0.5, [40, 10]);
    expect(g.ev('overtake')).toHaveLength(0);
    g.run(1, [10, 40]);
    expect(g.ev('overtake').map((e) => [e.racer, e.other])).toEqual([[1, 0]]);
    g.d = [1930, 1931];
    g.d.forEach((d, i) => g.f.rebase(i, loop.pointAt(d - 1000), d));
    g.run(0.1, [60, 10]);
    expect(g.ev('overtake')).toHaveLength(2);
  });

  it('orders same-tick finishes by crossing time, then id', () => {
    const g = new Rig(loop, 3, { laps: 1 });
    g.d = [999.8, 999.9, 999.9];
    g.d.forEach((d, i) => { g.o[i].pos = loop.pointAt(d); g.f.rebase(i, g.o[i].pos, d); });
    g.tick(60);
    expect(g.ev('finish').map((e) => [e.racer, e.value])).toEqual([[1, 1], [2, 2], [0, 3]]);
    expect(g.f.st.racers[1].finishTime).toBeCloseTo(0.1 / 60, 6);
  });

  it('estimates times for the rest after the grace period', () => {
    const g = new Rig(loop, 3, { laps: 1, finishGrace: 5 }, [0]);
    g.run(20.1, [50, 25, 20]);
    expect(g.f.st.phase).toBe('finishing');
    g.run(5, [50, 25, 20]);
    const res = g.f.st.result!;
    expect(res.map((r) => r.estimated)).toEqual([false, true, true]);
    expect(res[1].time).toBeGreaterThan(39);
    expect(res[1].time).toBeLessThan(41);
  });

  it('gives the second human 30 s and cues the final lap once', () => {
    const g = new Rig(loop, 3, {}, [1, 2]);
    g.run(30, [50, 50, 0]);
    expect(g.ev('finalCue').map((e) => e.racer)).toEqual([1]);
    g.run(20, [50, 50, 1]);
    expect(g.f.st.stragglerLeft).toBeCloseTo(20, 1);
    g.run(20.1, [50, 50, 1]);
    expect(g.f.st.phase).toBe('done');
    expect(g.ev('done')[0].time).toBeCloseTo(70, 1);
  });
});

describe('wrong way', () => {
  it('warns after 1.5 s and recovers at 8 s', () => {
    const g = new Rig(loop, 2);
    g.run(6, 30);
    g.run(1.4, [-10, 30]);
    expect(g.r.wrongWay).toBe(false);
    g.run(0.2, [-10, 30]);
    expect(g.r.wrongWay).toBe(true);
    g.run(0.1, 10);
    expect(g.ev('wrongWayEnd')).toHaveLength(1);
    g.run(8.1, -10);
    expect(g.ev('recover')[0].value).toBe(1);
  });
});

describe('mode hooks', () => {
  it('calls gates in arrival order and supports elimination', () => {
    const seen: number[] = [];
    const g = new Rig(loop, 3, { gates: [30] });
    g.f.cb = { onGate: (f, r, _g, n) => { seen.push(r.id); if (n === 2) f.eliminate(...f.st.racers.filter((x) => !seen.includes(x.id)).map((x) => x.id)); } };
    g.run(2, [20, 30, 25]);
    expect(seen).toEqual([1, 2]);
    expect(g.r.out).toBe(true);
    expect(g.r.place).toBe(3);
  });
  it('runs open worlds without progress', () => {
    const g = new Rig(loop, 1, { rules: { progress: false, ranking: false, autoEnd: false, gatedRespawn: false }, timeLimit: Infinity });
    g.run(2, 30);
    expect(g.f.planRespawn(0)).toBeNull();
    expect(g.log.map((e) => e.type)).toEqual(['go']);
  });
});

describe('engine binding', () => {
  const make = (t: TrackRuntime, c: RaceConfig = {}) => new RaceSim(t, createFallbackController(), [flowHooks(), fallbackAi], { racers: [{ kind: 'ai' }, { kind: 'ai' }, { kind: 'ai' }], skipCountdown: true, recordEvents: true, laps: 1, ...c });

  it('runs a sprint to the end and mirrors state', () => {
    const sim = make(fixtureTrack('test_sprint'));
    while (sim.status.phase !== 'finished' && sim.time < 120) sim.step(60);
    expect(resultsOf(sim)!.every((r) => !r.estimated)).toBe(true);
    expect(sim.eventLog.filter((e) => e.type === 'lap')).toHaveLength(6);
    expect(sim.karts.every((k) => k.progress.finished)).toBe(true);
  });

  it('corrects controller respawns after a teleport and survives restore', () => {
    const sim = make(loop);
    sim.stepSeconds(5);
    const before = sim.karts[0].progress.distance;
    const copy = make(loop);
    copy.restore(sim.snapshot());
    for (const s of [sim, copy]) {
      s.teleport(0, { pos: loop.pointAt(450), heading: loop.sampleAt(450).heading });
      s.step(10);
      s.controller.respawn(s.karts[0], s);
      s.step(2);
      expect(s.karts[0].progress.distance).toBeLessThanOrEqual(before + 1);
      expect(flowOf(s)!.st.racers[0].blocked).toBe(false);
    }
    expect(sim.karts[1].pos.z).toBe(copy.karts[1].pos.z);
  });

  it('holds karts through countdown', () => {
    const sim = make(loop, { skipCountdown: false, options: { flow: { settle: 0.5 } } });
    expect(sim.status.phase).toBe('intro');
    sim.stepSeconds(3.4);
    expect(sim.status.phase).toBe('countdown');
    sim.stepSeconds(0.2);
    expect(sim.status.phase).toBe('racing');
    expect(sim.eventLog.filter((e) => e.type === 'countdown')).toHaveLength(3);
  });
});

describe('scripted carry', () => {
  it('credits checkpoints crossed during and just after a carry', () => {
    const g = new Rig(loop, 1, { laps: 1 });
    g.run(2, 30);
    // Off the corridor and with a large jump part way through.
    for (let i = 0; i < 120; i++) {
      g.d[0] += i === 60 ? 150 : 1;
      const p = loop.pointAt(g.d[0]);
      g.o[0].pos = { x: p.x + 100, y: p.y + 200, z: p.z };
      g.o[0].carry = { route: 0, end: 500 };
      g.raw();
    }
    g.d[0] = 500;
    g.tick(0);
    g.o[0].carry = null;
    g.run(2, 30);
    expect(g.ev('missed')).toHaveLength(0);
    expect(g.r.dist).toBeCloseTo(560, 0);
  });
});
