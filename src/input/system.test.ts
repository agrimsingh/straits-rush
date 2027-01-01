import { describe, expect, it, vi } from 'vitest';
import type { WorldContext } from '../core/world-types';
import { emptyInput } from '../sim/types';
import inputSystem from './input.system';

describe('kart-input system', () => {
  it('follows optional UI settings and keeps input neutral while UI captures', () => {
    const svcs = new Map<string, any>();
    const race = { sim: { karts: [{ kind: 'player', ext: {}, mode: 'ground', assist: false }], config: { mode: 'race' }, status: { phase: 'racing', countdown: 0 } } };
    const ctx = {
      race, game: { paused: false, traversal: null }, events: { emit() {}, on: () => () => {} },
      services: { provide: (n: string, s: unknown) => svcs.set(n, s), get: (n: string) => svcs.get(n) },
    } as unknown as WorldContext;
    const sys = inputSystem();
    sys.init!(ctx);
    const poll = () => svcs.get('input').poll(1 / 60, { kart: { ...emptyInput(), throttle: 1, steer: 1 } }).kart;
    svcs.get('kartInput').autoAccel = true;
    expect(poll().throttle).toBe(1);

    const ui = { capturing: true };
    svcs.set('ui', ui);
    expect(poll()).toMatchObject({ throttle: 0, steer: 0, drift: false });
    ui.capturing = false;
    expect(poll().throttle).toBe(1);

    const settings = { cameraShake: 0.4 };
    const setComfort = vi.fn();
    svcs.set('uiSettings', settings);
    poll();
    svcs.set('cameraFx', { setComfort });
    poll();
    poll();
    expect(setComfort).toHaveBeenCalledTimes(1);
    expect(setComfort).toHaveBeenCalledWith({ shake: 0.4 });
    sys.dispose!(ctx);
  });

  it('drops driving toggles outside the kart but keeps pause', () => {
    vi.stubGlobal('window', new EventTarget());
    const tap = (code: string) => {
      for (const type of ['keydown', 'keyup']) window.dispatchEvent(Object.assign(new Event(type), { code }));
    };
    const svcs = new Map<string, any>();
    const kart = { kind: 'player', ext: {}, mode: 'ground', assist: false };
    const sent: string[] = [];
    const game: { paused: boolean; traversal: object | null } = { paused: false, traversal: {} };
    const ctx = {
      race: { sim: { karts: [kart], config: { mode: 'freeroam' }, status: { phase: 'racing', countdown: 0 } } }, game,
      events: { emit: (_: string, e: { action: string }) => sent.push(e.action), on: () => () => {} },
      services: { provide: (n: string, s: unknown) => svcs.set(n, s), get: (n: string) => svcs.get(n) },
    } as unknown as WorldContext;
    const sys = inputSystem();
    sys.init!(ctx);
    const poll = () => svcs.get('input').poll(1 / 60, { kart: emptyInput() });
    poll();
    ['KeyT', 'KeyF', 'Escape'].forEach(tap);
    poll();
    expect(sent).toEqual(['pause']);
    expect(kart.assist).toBe(false);
    expect(svcs.get('kartInput').autoAccel).toBe(false);

    game.traversal = null;
    ['KeyT', 'KeyF'].forEach(tap);
    poll();
    expect(sent).toEqual(['pause', 'toggleAssist', 'toggleAutoAccel']);
    expect(kart.assist).toBe(true);
    expect(svcs.get('kartInput').autoAccel).toBe(true);
    sys.dispose!(ctx);
    vi.unstubAllGlobals();
  });
});
