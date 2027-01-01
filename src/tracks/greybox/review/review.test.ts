import { describe, expect, it } from 'vitest';
import { expandReplay, neutralInput, stepSession } from '../../../sim/kart';
import { buildGreybox } from '../layout';
import { sessionFor } from './rehearse';
import { prepare, scenarioIds } from './runner';

describe('review scenarios', () => {
  const track = buildGreybox();
  it.each(scenarioIds())('%s meets its checks and replays exactly', (id) => {
    const p = prepare(id, track);
    expect(p.expected.checks.filter((c) => c.at === null)).toEqual([]);
    expect(p.duration).toBeGreaterThanOrEqual(6);
    expect(p.duration).toBeLessThanOrEqual(10);
    const s = sessionFor(track, p.replay);
    const inp = p.replay.karts.map(expandReplay);
    const seen: string[] = [];
    for (let i = 0; i < inp[0].length; i++) {
      stepSession(s, inp.map((k) => k[i] ?? neutralInput()));
      for (const e of s.events) if (e.kart === 0 && e.type !== 'surface' && e.source !== 'coin') seen.push(e.type);
    }
    expect(seen).toEqual(p.expected.events.map((e) => e.type).filter((t) => !/^(driftLeft|driftRight|offroad)/.test(t)));
  });
});

describe('review pins', () => {
  it('reuses a pinned candidate, then its neighbours, then falls back', () => {
    const track = buildGreybox();
    const a = prepare('ramp-trick', track);
    const b = prepare('ramp-trick', track, a.pin);
    expect(b.pinStatus).toBe('exact');
    expect(b.replay.spawns).toEqual(a.replay.spawns);
    const c = prepare('ramp-trick', track, { ...a.pin, variant: 9999, start: { ...a.pin.start, x: a.pin.start.x + 5 } });
    expect(c.pinStatus).toBe('nearby');
    const d = prepare('ramp-trick', track, { ...a.pin, where: 'gone', start: { x: 1e5, y: 0, z: 0 } });
    expect(d.pinStatus).toBe('fallback');
  });
});
