import { afterEach, describe, expect, it, vi } from 'vitest';
import { Session } from '../app/session';
import { parseParams } from '../core/params';
import { isLoading } from '../perf/adaptive/loadGate';
import { greybox } from '../sim/fallback/greybox';
import { memoryStore } from '../sim/race/modes/storage';
import { createRace, fallbackRoam } from '../sim/registry';
import { Catalog } from '../ui/core/catalog';
import { GameFlow } from '../ui/core/flow';
import { holdForSettle, START_HOLD, StartValve, wantsStartHold } from './startHold';

afterEach(() => { vi.useRealTimers(); });

describe('start hold gate', () => {
  it('is on in live play and off in capture, benchmark and automated sessions', () => {
    expect(wantsStartHold(parseParams(''), false)).toBe(true);
    expect(wantsStartHold(parseParams('track=x&quality=low'), false)).toBe(true);
    expect(wantsStartHold(parseParams(''), true)).toBe(false);
    for (const s of ['manual=1', 'capture=1', 'perf=bench', 'cam=0,0,0,1,1,1', 'sandbox=x', 'quality=cinematic', 'startHold=0']) expect(wantsStartHold(parseParams(s), false), s).toBe(false);
    expect(wantsStartHold(parseParams('startHold=1'), true)).toBe(true);
    expect(wantsStartHold(undefined, false)).toBe(false);
  });
  it('counts as loading', () => { expect(isLoading({ starting: false, holdSim: true })).toBe(true); });
});

describe('start valve', () => {
  it('opens after 20 s on a stuck step', () => {
    for (const on of [true, false]) {
      const v = new StartValve(on);
      expect(v.holds(1000, 'traffic')).toBe(true);
      expect(v.holds(20999, 'traffic')).toBe(true);
      expect(v.holds(21000, 'traffic')).toBe(false);
    }
  });
  it('waits longer while steps progress, up to a limit', () => {
    const v = new StartValve(true);
    v.holds(0, 'a');
    expect(v.holds(18000, 'b')).toBe(true);
    expect(v.holds(25000, 'b')).toBe(true);
    expect(v.holds(18000 + START_HOLD.stepMs, 'b')).toBe(false);
    v.begin();
    for (let t = 0; t < START_HOLD.maxMs; t += 2000) expect(v.holds(t, `s${t}`)).toBe(true);
    expect(v.holds(START_HOLD.maxMs, 'last')).toBe(false);
  });
  it('keeps the fixed 20 s when off', () => {
    const v = new StartValve();
    v.begin(false); v.holds(0, 'a'); v.holds(19000, 'b');
    expect(v.holds(20000, 'c')).toBe(false);
  });
});

const race = (mode: string, skipCountdown = false) => new Session(createRace({ track: greybox, config: { mode, skipCountdown, options: { settle: 1.2 } } as any }));
const roam = () => new Session(createRace({ track: fallbackRoam(), config: { mode: 'freeroam', options: { roamStore: memoryStore() } } as any }));

describe('hold while settling', () => {
  it('pauses every race mode, with or without a countdown', () => {
    for (const mode of ['race', 'gp', 'timetrial', 'knockout']) for (const skip of [false, true]) {
      const r = race(mode, skip), g = { pause: vi.fn() };
      expect(r.sim.status.phase).toBe(skip ? 'racing' : 'countdown');
      holdForSettle(g, r, true);
      expect(g.pause).toHaveBeenCalledWith(true);
      expect(r.sim.tick).toBe(0);
    }
  });
  it('pauses only the countdown when off', () => {
    const g = { pause: vi.fn() };
    holdForSettle(g, race('race', true), false); holdForSettle(g, null, true);
    expect(g.pause).not.toHaveBeenCalled();
    holdForSettle(g, race('race'), false);
    expect(g.pause).toHaveBeenCalledWith(true);
  });
  it('lets open free roam run and holds an errand started with it', () => {
    const r = roam(), g = { pause: vi.fn() }, f = r.sim.services.freeroam;
    expect(f).toBeTruthy();
    holdForSettle(g, r, true);
    expect(g.pause).not.toHaveBeenCalled();
    expect(f.start(f.errands[0].id)).toBe(true);
    holdForSettle(g, r, true);
    expect(g.pause).toHaveBeenCalledWith(true);
  });
});

describe('menu launch', () => {
  async function launch(mode: string, r: Session, query: string, fromRoam = false) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    let finish!: () => void, during: boolean | undefined;
    const ui: any = { ctx: { race: r, params: parseParams(query) }, race: r, settings: { value: {} }, reset() {}, has: () => true, sfx() {}, toast: vi.fn() };
    const game: any = ui.ctx.game = { paused: false, start: async () => r, setInput() {}, pause(p: boolean) { game.paused = p; }, stop() {}, settle: () => { during = game.paused; return new Promise<void>((ok) => (finish = ok)); } };
    const flow = new GameFlow(new Catalog([{ ...greybox, id: 't', stub: false } as any]), () => ui);
    const done = fromRoam ? flow.launchFromRoam({ mode, trackId: 't' } as any) : flow.launch({ mode, trackId: 't' } as any);
    await vi.advanceTimersByTimeAsync(200);
    expect(ui.toast).not.toHaveBeenCalled();
    finish(); await vi.advanceTimersByTimeAsync(1000); await done;
    expect(game.paused).toBe(false);
    return during;
  }
  it('holds launches without a countdown through the settle', async () => {
    expect(await launch('freeroam', roam(), 'startHold=1')).toBe(false);
    expect(await launch('knockout', race('knockout', true), 'startHold=1')).toBe(true);
    expect(await launch('race', race('race', true), 'startHold=1')).toBe(true);
    expect(await launch('timetrial', race('timetrial', true), 'startHold=1', true)).toBe(true);
  });
  it('keeps the old rule when off', async () => {
    expect(await launch('freeroam', roam(), 'startHold=0')).toBe(false);
    expect(await launch('race', race('race'), 'startHold=0')).toBe(true);
  });
});
