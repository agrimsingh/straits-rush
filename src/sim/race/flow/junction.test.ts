import { describe, expect, it } from 'vitest';
import { RaceFlow, type FlowEvent, type Observation } from './flow';
import { bakeRoute, Locator, type LocatorSample } from './locator';

const sample = (x: number, d: number, halfWidth: number): LocatorSample => ({ x, y: 0, z: -d, heading: 0, halfWidth, extL: halfWidth, extR: halfWidth, loose: false, safe: true, free: false });
const side = (d: number) => 30 * Math.sin(Math.PI * Math.max(0, Math.min(1, (d - 300) / 300)));

/** A straight 1000 m road with a branch that really runs from 300 to 600 but is labelled `shift` metres off. */
function course(shift: number, cps: number[]) {
  const main = bakeRoute('main', false, 0, 1000, 1000, (s) => sample(0, s, 10));
  const cut = bakeRoute('cut', false, 300 + shift, 600 + shift, 300, (_s, u) => sample(side(300 + 300 * u), 300 + 300 * u, 6));
  return new Locator([main, cut], cps);
}

function rig(loc: Locator, from: number) {
  const o: Observation = { pos: { x: 0, y: 0, z: -from }, heading: 0, speed: 30 };
  const f = RaceFlow.create(loc, [{ human: false, pos: o.pos }], { countdown: 0, startS: 0, finishS: 990, sectors: [], rules: { wrongWay: false } });
  f.rebase(0, o.pos, from);
  const log: FlowEvent[] = [];
  const to = (x: number, d: number) => { o.pos = { x, y: 0, z: -d }; f.step([o]); const e = f.drain(); log.push(...e); return e; };
  const drive = (a: number, b: number, x: (d: number) => number = () => 0) => { for (let d = a; d <= b; d += 0.25) to(x(d), d); };
  return { f, r: f.st.racers[0], log, to, drive, count: (t: string) => log.filter((e) => e.type === t).length };
}

describe('junctions', () => {
  it('credits a checkpoint crossed on leaving a merge', () => {
    const g = rig(course(-15, [595]), 250);
    g.drive(250, 450, side);
    expect(g.r.fix.route).toBe(1);
    g.drive(450, 700, side);
    expect(g.r.fix.route).toBe(0);
    expect(g.count('missed')).toBe(0);
    expect(g.r.passed).toBe(1);
    expect(g.r.dist).toBeCloseTo(700, 0);
  });

  it('credits a checkpoint crossed on entering a split', () => {
    const g = rig(course(15, [310]), 250);
    g.drive(250, 450, side);
    expect(g.r.fix.route).toBe(1);
    expect(g.count('missed')).toBe(0);
    expect(g.r.passed).toBe(1);
  });

  it('still refuses a teleport at a merge', () => {
    const g = rig(course(-15, [595]), 250);
    g.drive(250, 590, side);
    g.to(0, 640);
    expect(g.r.blocked).toBe(true);
    expect(g.r.passed).toBe(0);
  });

  it('still refuses a cut across open ground between the routes', () => {
    // The branch lags the main road by 25 m and runs 40 m beside it.
    const main = bakeRoute('main', false, 0, 1000, 1000, (s) => sample(0, s, 8));
    const cut = bakeRoute('cut', false, 300, 700, 400, (s) => sample(40, s + 25, 6));
    const g = rig(new Locator([main, cut], [345]), 0);
    g.f.rebaseTo(0, { x: 40, y: 0, z: -355 }, g.f.loc.onRoute(1, { x: 40, y: 0, z: -355 }, 330), 330);
    for (let x = 40; x >= 0; x -= 0.25) g.to(x, 355);
    expect(g.r.passed).toBe(0);
  });
});

describe('repeated recoveries', () => {
  /** Drive through a stretch where progress leaps 20 m, respawning whenever asked. */
  function loop(leap: 'read' | 'teleport') {
    // A kink in the road's labelling: 2 m of ground worth 22 m of progress.
    const ground = (s: number) => (s < 400 ? s : s < 422 ? 400 + (s - 400) / 11 : s - 20);
    const g = rig(new Locator([bakeRoute('main', false, 0, 1000, 1000, (s) => sample(0, ground(s), 10))], [410]), 300);
    const spots: number[] = [];
    let d = 300;
    for (let i = 0; i < 120 * 60 && d < 700; i++) {
      d += leap === 'teleport' && d >= 395 && d < 430 ? 60 : 0.5;
      if (leap === 'read' && d > 399.8 && d < 403) d = 403;
      for (const e of g.to(0, d)) if (e.type === 'recover') {
        const spot = g.f.planRespawn(0)!;
        spots.push(spot.dist);
        d = ground(spot.s);
        g.to(0, d);
      }
    }
    return { g, spots };
  }

  it('backs off once and then lets a driving racer through', () => {
    const { g, spots } = loop('read');
    expect(spots).toHaveLength(2);
    expect(spots[1]).toBeLessThan(spots[0] - 20);
    expect(g.r.passed).toBe(1);
  });

  it('never forgives repeated teleports', () => {
    const { g, spots } = loop('teleport');
    expect(spots.length).toBeGreaterThan(3);
    expect(g.r.passed).toBe(0);
  });
});
