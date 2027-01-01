import { describe, expect, it } from 'vitest';
import { EventBus } from '../../core/events';
import { adaptEvent, SimReader } from '../drive/adapt';
import { UiBridge } from './ui';

function fake() {
  const log: any[] = []; let host: any = null;
  const cues = new Set(['ui.move', 'ui.select']);
  const a: any = {
    onForeign: null, get hosted() { return !!host; },
    has: (c: string) => cues.has(c), play: (c: string) => log.push(c), ui: (c: string) => log.push('?' + c),
    followHost: (r: any) => { host = r; log.push('host'); }, syncHost: () => log.push(host()), unlock: async () => { log.push('unlock'); return true; }, event: (e: any) => log.push(e.e),
  };
  const bus = new EventBus<any>(), svc = new Map<string, any>();
  const b = new UiBridge(a, { get: (n) => svc.get(n), on: (t, f) => bus.on(t, f) });
  return { a, b, bus, svc, log };
}

describe('ui bridge', () => {
  it('adopts late settings and maps sounds and screens', () => {
    const { a, b, bus, svc, log } = fake();
    expect(a.hosted).toBe(false);
    const s = { volume: { master: 0.5, music: 0.2 }, muted: false };
    svc.set('uiSettings', s); svc.set('ui', { screen: 'title' });
    bus.emit('ui:gesture', { device: 'mouse' });
    bus.emit('ui:screen', { screen: 'loading', previous: 'title', depth: 1 });
    expect(b.loading).toBe(true);
    s.muted = true; bus.emit('ui:settings', { settings: s, key: 'muted' });
    bus.emit('ui:sound', { sound: 'select', cue: 'ui.select' });
    bus.emit('ui:sound', { sound: 'tab', cue: 'ui.tab' });
    expect(log).toEqual(['unlock', 'host', { master: 0.5, music: 0.2, muted: true }, 'ui.select', 'ui.move']);
    bus.emit('ui:screen', { screen: null }); expect(b.covered).toBe(false);
    bus.emit('ui:screen', { screen: 'map' }); expect(b.covered).toBe(true);
    bus.emit('ui:screen', { screen: 'results' }); expect(log.at(-1)).toBe('results');
    b.dispose();
  });
});

describe('gameplay adapter', () => {
  it('prefers race:event and item:event over their mirrored duplicates', () => {
    let fn: any;
    const kart = { id: 0, kartId: 'hauler', kind: 'ghost', pos: { x: 0, y: 0, z: 0 }, speed: 0, effects: [{ kind: 'itemBoost' }], mods: { canDrive: true }, progress: { place: 3 }, ext: { race: { out: true } } };
    const race = { racers: [{ place: 3, input: { throttle: 1 }, entrant: { kart: 'hauler' } }], items: { racers: [{ effects: [], threats: [], slots: [] }], entities: [], events: [] } };
    const r = new SimReader({ services: { race }, karts: [kart], inputs: [{}], entities: [], status: { phase: 'racing' }, on: (f: any) => { fn = f; return () => {}; } });
    fn({ type: 'race:event', kind: 'overtake', kart: 1, target: 0, value: 2 }); fn({ type: 'overtake', kart: 1, place: 2 });
    fn({ type: 'hit', kart: 0, kind: 'tumble', source: 'takraw_ball' });
    fn({ type: 'item:event', kind: 'hit', racer: 0, target: 1, item: 'takraw_ball', entity: 3, value: 2, tier: 'heavy' });
    fn({ type: 'itemUse', kart: 0, item: 'kopi_x3' });
    fn({ type: 'race:event', kind: 'eliminated', kart: 0, value: 12 });
    const f = r.read();
    expect(f.ev.map((e) => e.e)).toEqual(['pass', 'knock', 'i.hit', 'finish']);
    expect(f.ev[0].o).toBe(0);
    expect(f.K[0].fin).toBe(2);
    expect(r.needsTicks).toBe(false);
    expect(adaptEvent({ type: 'clock:result', kart: 0, result: { outcome: { personalBest: true } } })?.e).toBe('record');
  });
});
