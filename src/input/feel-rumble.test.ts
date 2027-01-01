import { describe, expect, it, vi } from 'vitest';
import type { RaceSession, WorldContext } from '../core/world-types';
import type { TimedSimEvent } from '../sim/events';
import { tuning } from '../sim/kart/tuning';
import { FeelRumble } from './feel-rumble';
import { Rumble, type PadLike } from './gamepad';
import inputSystem from './input.system';

const ev = (e: object) => ({ kart: 0, tick: 0, time: 0, ...e }) as unknown as TimedSimEvent;

function rig() {
  let now = 0;
  const played: { strongMagnitude: number; weakMagnitude: number; duration: number }[] = [];
  const pad = { vibrationActuator: { playEffect: (_: string, p: (typeof played)[0]) => void played.push(p) } } as unknown as PadLike;
  const lim = new Rumble();
  const r = new FeelRumble({ rumble: (s, w, ms) => lim.play(pad, s, w, ms, now, tuning.input) });
  const run = (sec: number, k?: object) => {
    for (let i = 0; i < sec * 60; i++) {
      now += 1000 / 60;
      r.update(1 / 60, k);
    }
  };
  return { r, run, played };
}

describe('feel rumble', () => {
  it('plays a boost surge with a softer tail and ignores coins', () => {
    const { r, run, played } = rig();
    r.onEvent(ev({ type: 'boost', source: 'coins' }), 0);
    expect(played).toHaveLength(0);
    r.onEvent(ev({ type: 'boost', source: 'drift', level: 2 }), 0);
    run(1);
    expect(played).toHaveLength(2);
    expect(played[1].weakMagnitude).toBeLessThan(played[0].weakMagnitude);
  });

  it('ticks once per drift tier', () => {
    const { r, run, played } = rig();
    r.onEvent(ev({ type: 'driftLevel', level: 3 }), 0);
    run(0.5);
    expect(played).toHaveLength(3);
  });

  it('buzzes while scraping and scales impacts', () => {
    const { r, run, played } = rig();
    run(0.5, { mode: 'ground', wallTime: 0.1, speed: 20 });
    expect(played.length).toBeGreaterThan(3);
    played.length = 0;
    run(0.5, { mode: 'ground', wallTime: 0, speed: 20 });
    expect(played).toHaveLength(0);
    r.onEvent(ev({ type: 'wallHit', impact: 5 }), 0);
    run(1);
    r.onEvent(ev({ type: 'bump', kart: 4, other: 0, impact: 9 }), 0);
    run(1);
    r.onEvent(ev({ type: 'hit', kind: 'tumble' }), 0);
    run(1.5);
    expect(played).toHaveLength(4);
    expect(played[1].strongMagnitude).toBeGreaterThan(played[0].strongMagnitude);
    expect(played[2].duration).toBeGreaterThan(played[1].duration);
  });

  it('is wired in only behind the feel flag', () => {
    const mount = (q: string) => {
      const svcs = new Map<string, any>();
      let send: (e: TimedSimEvent) => void = () => {};
      const race = { focus: 0, on: (f: typeof send) => (send = f), sim: { karts: [{ kind: 'player', ext: {}, mode: 'ground' }], config: { mode: 'race' }, status: { phase: 'racing', countdown: 0 } } } as unknown as RaceSession;
      const ctx = { params: { raw: new URLSearchParams(q) }, race, game: { paused: false, traversal: null }, events: { emit() {} }, services: { provide: (n: string, s: unknown) => svcs.set(n, s), get: (n: string) => svcs.get(n) } } as unknown as WorldContext;
      const sys = inputSystem();
      sys.init!(ctx);
      sys.onRaceStart!(race, ctx);
      const spy = vi.spyOn(svcs.get('kartInput'), 'rumble');
      send(ev({ type: 'hit', kind: 'tumble' }));
      sys.dispose!(ctx);
      return spy.mock.calls[0];
    };
    expect(mount('feel=0')).toEqual([0.9, 0.7, 350]);
    expect(mount('feel=cam')[2]).toBe(tuning.feelCam.rumble.crashMs);
  });
});
