import { describe, expect, it } from 'vitest';
import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { createFallbackController } from '../../fallback/controller';
import { greybox } from '../../fallback/greybox';
import { createFallbackTrack } from '../../fallback/track';
import { createRace, discoverHooks } from '../../registry';
import type { RaceConfig, RaceSim, StepHooks } from '../../sim';
import { setRoamTracks } from './hooks';
import { setPacerBuild, setPacerRuntime } from './clockrun/mode';
import makeSystem from './modes.system';
import { getModeStore, setModeClock, setModeStore } from './storage';

const track = () => createFallbackTrack(greybox);
const all = discoverHooks(greybox.id);
const bare = all.filter((h) => h.id !== 'clockRun' && h.id !== 'freeRoam');
const make = (config: RaceConfig, hooks: StepHooks[] = all) => createRace({ track: track(), hooks, controller: createFallbackController(), config: { seed: 5, recordEvents: true, skipCountdown: true, ...config } });

const drive = (sim: RaceSim, sec = 3) => { sim.setInput(0, { throttle: 1, steer: 0.2 }); sim.stepSeconds(sec); return sim; };

describe('modes isolation', () => {
  it('leaves ordinary races untouched', () => {
    for (const mode of ['race', 'gp', 'knockout', 'versus']) expect(make({ mode, kartCount: 2 }).hooks.map((h) => h.id)).toEqual(make({ mode, kartCount: 2 }, bare).hooks.map((h) => h.id));
    const cfg = { mode: 'race', kartCount: 4, options: { autoplay: true } };
    const a = drive(make(cfg)), b = drive(make(cfg, bare));
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.eventLog).toEqual(b.eventLog);
    expect(Object.keys(a.services)).toEqual(Object.keys(b.services));
  });

  it('stays out of all-AI and replay sessions', () => {
    expect(make({ mode: 'timetrial', racers: [{ kind: 'ai' }] }).services.clockRun).toBeUndefined();
    expect(make({ mode: 'timetrial', racers: [{ kind: 'replay' }] }).services.clockRun).toBeUndefined();
    expect(make({ mode: 'freeroam', racers: [{ kind: 'ai' }] }).services.freeroam).toBeUndefined();
  });

  it('coexists with foreign free roam hooks', () => {
    const other = (): StepHooks => ({
      id: 'foreign', slot: 'foreign', order: 30, enabled: (c) => c.mode === 'freeroam',
      init: (s) => { s.data.foreign = 0; s.services.foreign = {}; s.spawnEntity({ type: 'foreign', pos: { x: 0, y: 0, z: 0 }, owner: 0, data: { kind: 'car' } }); },
      preStep: (s) => { s.karts[0].mods.topSpeed *= 0.9; },
      postStep: (s) => { s.data.foreign++; },
    });
    const a = drive(make({ mode: 'freeroam', options: { modes: false } }, [...all, other()]));
    const b = drive(make({ mode: 'freeroam' }, [...all, other()]));
    expect(b.services.freeroam).toBeTruthy();
    expect(b.snapshot().karts).toEqual(a.snapshot().karts);
    expect(b.snapshot().data).toEqual(a.snapshot().data);
    expect(b.snapshot().rng).toEqual(a.snapshot().rng);
    b.restore(b.snapshot());
    expect(b.entities.filter((e) => e.type === 'foreign')).toHaveLength(1);

    const owned = {};
    const c = drive(make({ mode: 'freeroam' }, [...all, { id: 'owner', order: 10, init: (s) => void (s.services.freeroam = owned) }]), 0.5);
    expect(c.services.freeroam).toBe(owned);
  });

  it('keeps the app system idle in an ordinary race', async () => {
    const services = new Map<string, unknown>(), calls: unknown[] = [];
    services.set('ui', { objective: (o: unknown) => calls.push(o), toast: (t: unknown) => calls.push(t), setWaypoint: (w: unknown) => calls.push(w) });
    const ctx = { game: { tracks: [] }, params: { raw: new URLSearchParams() }, services: { provide: (k: string, v: unknown) => services.set(k, v), get: (k: string) => services.get(k) }, events: { on: () => () => {}, emit: (t: string) => calls.push(t) } } as unknown as WorldContext;
    const sys: GameSystem = makeSystem();
    try {
      await sys.init!(ctx);
      const sim = make({ mode: 'race', kartCount: 2 });
      const before = sim.snapshot();
      await sys.onRaceStart!({ sim, track: sim.track, onType: (t: string) => (calls.push(t), () => {}) } as unknown as RaceSession, ctx);
      sys.update!({ dt: 1 / 60 } as never, ctx);
      await sys.onRaceEnd!({ sim } as unknown as RaceSession, ctx);
      expect(calls).toEqual([]);
      expect(getModeStore().keys()).toEqual([]);
      expect(sim.snapshot()).toEqual(before);
    } finally {
      setModeStore(null); setModeClock(() => 0); setPacerBuild('now'); setPacerRuntime(null); setRoamTracks();
    }
  });
});
