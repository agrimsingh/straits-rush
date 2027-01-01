import { afterEach, describe, expect, it } from 'vitest';
import { BODY, CLIP, styleIndex } from '../../../crowds/shared/contract';
import { CrowdSim } from '../../../crowds/sim/crowd';
import { Pen, Xf } from '../chinatown-d/pen';
import { peopleStalls } from './crowd';
import { Plot } from './ground';

const run = (s: CrowdSim, t: number) => { for (let i = 0; i < t * 30; i++) s.update(1 / 30); };
const W = globalThis as { window?: unknown };

describe('people at the stalls', () => {
  afterEach(() => { delete W.window; });
  it('stay seated at their tables while karts pass, and spectators step aside', () => {
    const s = new CrowdSim({ seed: 1 });
    s.setFocus(0, 0, 0, 1, 0); s.setRace(true, null); s.update(0);
    W.window = { __crowds: { service: s.service, sim: s } };
    let chained = 0;
    const prev = () => { chained++; };
    s.fans.rehouse = prev;
    s.fans.add({ id: 'crowds:onlookers:1', owner: 'crowds', count: 20, style: 'spectator', inRaces: true, spots: Array.from({ length: 20 }, (_, i) => ({ pos: { x: 20 + i, y: 0, z: 10 }, heading: 0 })) });
    run(s, 1);
    const before = s.fans.shown;

    const pen = new Pen({}, false, 1), plot = new Plot(pen);
    plot.take(new Xf(undefined, undefined, undefined, [25, 0, 10]), -4, 4, -2, 2);
    for (let i = 0; i < 12; i++) {
      plot.slots.push({ x: 45 + i, y: 0, z: 10, h: 0 });
      pen.people.push({ pos: { x: 22 + i * 0.5, y: 0, z: 10 }, heading: 1, pose: i ? 'eat' : 'work', seatHeight: i ? 0.45 : undefined, style: 'office' });
    }
    const P = peopleStalls(s.service, 'it-test', [plot])!;
    expect(P.moved).toBeGreaterThan(0); expect(P.lost).toBe(0); expect(chained).toBeGreaterThan(0);
    s.fans.excite(25, 10, 1.4, 100, 8);
    for (let k = 0; k < 6; k++) {
      run(s, 1);
      let n = 0;
      s.fans.each((set, i) => {
        if (set.id.startsWith('crowds:')) { expect(plot.taken(set.x[i]!, set.z[i]!)).toBe(false); return; }
        n++;
        expect([CLIP.eat, CLIP.work]).toContain(set.clip[i]);
        expect(set.style[i]).toBe(styleIndex('office')); expect(set.body[i]).not.toBe(BODY.child); expect(set.h[i]).toBeCloseTo(1);
      });
      expect(n).toBe(12);
    }
    P.show(false); run(s, 1);
    expect(s.fans.shown).toBe(before);
    P.off(); run(s, 1);
    expect(s.fans.rehouse).toBe(prev); expect(s.fans.guests).toBe(null); expect(s.fans.shown).toBe(before);
  });
  it('leaves no hook behind once the race has unloaded', () => {
    const s = new CrowdSim({ seed: 1 });
    s.setFocus(0, 0, 0, 1, 0); s.setRace(true, null); s.update(0);
    W.window = { __crowds: { service: s.service, sim: s } };
    s.fans.add({ id: 'crowds:onlookers:1', owner: 'crowds', count: 20, style: 'spectator', inRaces: true, spots: Array.from({ length: 20 }, (_, i) => ({ pos: { x: 20 + i, y: 0, z: 10 }, heading: 0 })) });
    run(s, 1);
    const before = s.fans.shown;
    let stale = 0;
    s.fans.rehouse = (_id, fans) => { stale++; fans.length = 0; };
    const P = peopleStalls(s.service, 'it-test', [new Plot(new Pen({}, false, 1))])!;
    const below = s.fans.rehouse;
    s.fans.rehouse = (id, fans) => below?.(id, fans);
    s.fans.guests = 'left-over';
    P.off();
    expect(s.fans.rehouse).not.toBe(null);
    s.fans.clearHooks(); run(s, 1);
    expect(s.fans.rehouse).toBe(null); expect(s.fans.guests).toBe(null); expect(s.fans.shown).toBe(before);
    const n = stale; s.fans.rebuild(); expect(stale).toBe(n);
  });
});
