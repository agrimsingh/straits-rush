import { describe, expect, it } from 'vitest';
import { EventBus } from '../../core/events';
import type { AmbienceMap } from '../ambience/types';
import type { CueDef } from '../bank';
import { CityBridge } from '../live/city';
import { itemCues, sceneNeeds } from '../live/plan';
import { UiBridge } from '../live/ui';
import { mergeBanks, type Cmd, type V3 } from '../mix/commands';
import { Mixer } from '../mix/core';
import { toPcm } from '../mix/dsp';
import { SimReader } from './adapt';
import { venueOf } from './city';
import { Driver } from './driver';
import { chaseListener, kframe, type AEvent, type AFrame, type EFrame } from './frame';
import { makeSource, Recorder } from './timeline';

const ref = { file: 'a', dur: 1 };
const cue = (bus: CueDef['bus'] = 'ambience', o: Partial<CueDef> = {}): CueDef => ({ bus, gain: 0, pri: 50, samples: [ref], ...o });
const NAMES = ['amb.mrt.arrive', 'amb.mrt.chime', 'amb.mrt.doors', 'amb.mrt.gate', 'amb.mrt.platform', 'amb.mrt.escalator', 'amb.crowd.murmur', 'amb.crowd.spectators', 'amb.crowd.cheer',
  'amb.mobile.car', 'amb.mobile.bus', 'amb.mobile.boat', 'amb.mobile.train', 'amb.traffic.flow', 'amb.traffic.airbrake', 'amb.traffic.pass', 'amb.city.hall', 'amb.hawker.chatter', 'amb.bird.myna'];
const bank = mergeBanks({ cues: { ...Object.fromEntries(NAMES.map((n) => [n, cue()])), ...Object.fromEntries(['ice_kacang.loop', 'ice_kacang.windup', 'ice_kacang.burst', 'kopi_x3.use', 'kopi_boost.use', 'water.enter', 'glide.open', 'ui.error'].map((n) => [n, cue('sfx')])) } });
const ac = { decay: 1, wet: 0.2, preDelay: 0, damp: 0.5, exteriorCut: 20000 };
const map = (emitters: any[] = []) => ({ beds: [], emitters: emitters.map((e, i) => ({ id: `e${i}`, x: 0, y: 0, z: 0, radius: 20, fade: 40, ...e })), zones: { open: ac, station: { ...ac, decay: 3 } }, rain: [], defaults: {} }) as unknown as AmbienceMap;
const fr = (o: Partial<AFrame> = {}, pos: V3 = [0, 0, 0], vel: V3 = [0, 0, 0]): AFrame => ({ dt: 0.1, ph: 'free', L: [{ k: -1, pos, fwd: [0, 0, -1], vel }], K: [], E: [], ev: [], hour: 12, ...o });
const used = (c: Cmd[]) => c.flatMap((x) => (x.c === 'play' || x.c === 'loop' ? [x.cue] : []));
const run = (d: Driver, n: number, f: (i: number) => AFrame) => Array.from({ length: n }, (_, i) => d.step(f(i))).flat();
const roam = (m?: AmbienceMap) => new Driver({ bank, ambience: m, scene: { track: 'roam', mode: 'freeroam' } });

function bridge() {
  const bus = new EventBus<any>(), svc = new Map<string, any>(), ev: AEvent[] = [];
  const b = new CityBridge({ get: (n) => svc.get(n), on: (t, f) => bus.on(t, f) }, (e) => ev.push(e));
  return { bus, svc, ev, b };
}
const P = (x = 0, y = 0, z = 0) => ({ x, y, z });

describe('city audio', () => {
  it('tolerates missing and broken services', () => {
    const { b, svc } = bridge();
    expect(b.sample([0, 0, 0], 1, false)).toBeUndefined();
    const bad = () => { throw new Error('x'); };
    svc.set('transit', { trains: bad, where: bad }); svc.set('crowds', { densityAt: bad }); svc.set('traffic', { near: bad });
    expect(b.sample([0, 0, 0], 1, false)).toBeUndefined();
  });
  it('voices a station visit and replaces static train emitters', () => {
    const { b, svc, bus, ev } = bridge();
    svc.set('transit', { where: () => ({ station: 's', train: null, level: 'B2' }), trains: () => [{ id: 'a', next: 's', pos: P(0, 0, 60), heading: 0, speed: 10 }] });
    const d = roam(map([{ cue: 'amb.mrt.doors', every: [0.1, 0.2] }]));
    const c = run(d, 20, () => fr({ city: b.sample([0, 1, 0], 0.1, false), ev: ev.splice(0) }));
    expect(used(c)).toEqual(expect.arrayContaining(['amb.mrt.arrive', 'amb.mrt.platform', 'amb.mobile.train']));
    expect(used(c)).not.toContain('amb.mrt.doors');
    expect(c).toContainEqual(expect.objectContaining({ c: 'zone', decay: 3 }));
    bus.emit('transit:arrive', { pos: P(0, 0, 30), train: 'a' }); bus.emit('transit:doors', { pos: P(0, 0, 30), open: true }); bus.emit('transit:gate', { pos: P() });
    expect(used(d.step(fr({ ev: ev.splice(0) })))).toEqual(['amb.mrt.chime', 'amb.mrt.doors', 'amb.mrt.gate']);
  });
  it('follows crowds and traffic without doubling static emitters', () => {
    const { b, svc, bus, ev } = bridge();
    svc.set('crowds', { densityAt: () => 4 });
    svc.set('traffic', { near: () => Array.from({ length: 12 }, (_, i) => ({ id: i, kind: i ? 'car' : 'bus', pos: P(10 + i), heading: 0, speed: 10 })) });
    const city = b.sample([0, 0, 0], 1, false)!;
    expect(city.mv).toHaveLength(4);
    bus.emit('traffic:busStop', { pos: P(10) });
    const c = run(roam(map()), 30, (i) => fr({ city, ev: i ? [] : ev }));
    expect(used(c)).toEqual(expect.arrayContaining(['amb.crowd.murmur', 'amb.mobile.bus', 'amb.mobile.car', 'amb.traffic.flow', 'amb.traffic.airbrake']));
    const both = run(roam(map([{ cue: 'amb.crowd.murmur' }])), 30, () => fr({ city }));
    expect(both.some((x) => x.c === 'loop' && x.id === 'city:crowd')).toBe(false);
  });
  it('maps interiors', () => {
    expect([venueOf('maxwell'), venueOf('st-andrews'), venueOf('the-shoppes'), venueOf('national-gallery')]).toEqual(['hawker', 'worship', 'mall', 'museum']);
    const { b, bus } = bridge();
    bus.emit('interiors:enter', { id: 'maxwell', kind: 'hawker' });
    expect(used(roam().step(fr({ city: b.sample([0, 0, 0], 1, false) })))).toContain('amb.hawker.chatter');
  });
  it('records city state', () => {
    const r = new Recorder(); r.begin({ track: 'roam', mode: 'freeroam' });
    for (let i = 0; i < 5; i++) r.frame(fr({ city: { mv: [['v1', 'boat', 5, 0, 0, 0, 5]] } }));
    expect(used(makeSource(bank, undefined, JSON.parse(JSON.stringify(r.timeline()))).until(5))).toContain('amb.mobile.boat');
  });
  it('fires entry one-shots once per pass and prefers enclosed zones', () => {
    const d = roam(map([{ cue: 'amb.crowd.cheer', onEnter: true }, { cue: 'amb.city.hall', zone: 'open', radius: 100 }, { cue: 'amb.city.hall', zone: 'station' }]));
    const c = run(d, 100, (i) => fr({}, [-80 + i * 2, 0, 0], [20, 0, 0]));
    expect(used(c).filter((x) => x === 'amb.crowd.cheer')).toHaveLength(1);
    expect(c).toContainEqual(expect.objectContaining({ c: 'zone', decay: 3 }));
  });
  it('follows crossing signals', () => {
    const { b, svc } = bridge();
    bank.cues['amb.cross.walk'] = cue();
    svc.set('roads', { walksIn: () => [{ id: 0, crossing: 0, pts: [5, 0, 0, 20, 0, 0] }], walkSignal: () => ({ state: 'walk' }) });
    expect(used(roam().step(fr({ city: b.sample([0, 1, 0], 1, false) })))).toContain('amb.cross.walk');
  });
  it('fires rare one-shots promptly when passing at speed', () => {
    const d = roam(map([{ cue: 'amb.bird.myna', every: [20, 40] }]));
    expect(used(run(d, 40, (i) => fr({}, [-70 + i * 3, 0, 0], [30, 0, 0])))).toContain('amb.bird.myna');
  });
});

describe('items and loading', () => {
  it('bursts entities spawned in strike and silences their loop', () => {
    let fn: any;
    const r = new SimReader({ services: {}, karts: [], on: (f: any) => { fn = f; return () => {}; } });
    fn({ type: 'item:event', kind: 'spawned', kart: 1, item: 'ice_kacang', phase: 'strike', entity: 7, pos: P(5) });
    const k = kframe(0), d = new Driver({ bank, scene: { track: 'greybox' } });
    const E = (id: number, ph: string): EFrame => ({ id, item: 'ice_kacang', kind: 'blast', ph, t: 0, p: [5, 0, 0], v: [0, 0, 0], own: 1, tgt: -1 });
    const f = (e: EFrame[], ev: AEvent[] = []) => fr({ ph: 'racing', L: [chaseListener(k)], K: [k], E: e, ev });
    expect(used(d.step(f([E(6, 'lob')])))).toContain('ice_kacang.loop');
    expect(used(d.step(f([E(6, 'windup')])))).toEqual(['ice_kacang.windup']);
    expect(used(d.step(f([E(7, 'strike')], r.ev)))).toEqual(['ice_kacang.burst']);
  });
  it('prefetches rare and variant cues', () => {
    expect(sceneNeeds(bank, 'race', true, false).map((n) => n.id)).toEqual(expect.arrayContaining(['water.enter', 'glide.open', 'ui.error']));
    expect(itemCues(bank, 'kopi_x3').sort()).toEqual(['kopi_boost.use', 'kopi_x3.use']);
  });
  it('keeps post-race sub-screens unducked', () => {
    const bus = new EventBus<any>();
    const b = new UiBridge({ event() {}, hosted: true } as any, { get: () => undefined, on: (t, f) => bus.on(t, f) });
    bus.emit('ui:screen', { screen: 'results' }); bus.emit('ui:screen', { screen: 'records' });
    expect(b.covered).toBe(false);
    bus.emit('ui:screen', { screen: null }); bus.emit('ui:screen', { screen: 'pause' });
    expect(b.covered).toBe(true);
  });
  it('tracks an engine that becomes positional and gives each split-screen player wind', () => {
    const sr = 8000;
    const m = new Mixer(sr, { bank: mergeBanks({ cues: { w: cue('sfx', { maxVoices: 1 }) }, engines: { e: { gain: 0, layers: [{ rpm: 0, load: 'on', hz: 100, sample: ref }] } } }) });
    m.addSample('a', toPcm([Float32Array.from({ length: sr }, (_, i) => Math.sin(i / 5) * 0.3)], sr));
    const L = new Float32Array(800), R = new Float32Array(800), at = (x: number) => ({ pos: [x, 0, 0] as V3, fwd: [0, 0, -1] as V3, vel: [0, 0, 0] as V3 });
    m.apply({ c: 'listen', l: [at(10), at(10)] });
    m.apply({ c: 'loop', id: '1', cue: 'w', at: 0 }); m.apply({ c: 'loop', id: '2', cue: 'w', at: 1 });
    m.render(L, R);
    expect(m.activeVoices).toBe(2);
    m.apply({ c: 'stop', id: '1' }); m.apply({ c: 'stop', id: '2' });
    m.apply({ c: 'engine', id: 'e', eng: 'e', rpm: 0.5, load: 1, at: 0 }); m.render(L, R);
    m.apply({ c: 'listen', l: [at(10)] });
    m.apply({ c: 'engine', id: 'e', eng: 'e', rpm: 0.5, load: 1, pos: [10, 0, 0], range: 80 });
    for (let i = 0; i < 100; i++) { const x = 10 + i * 2; m.apply({ c: 'listen', l: [at(x)] }); m.apply({ c: 'engine', id: 'e', eng: 'e', rpm: 0.5, load: 1, pos: [x, 0, 0], range: 80 }); m.render(L, R); }
    expect(Math.max(...L)).toBeGreaterThan(0.05);
  });
});
