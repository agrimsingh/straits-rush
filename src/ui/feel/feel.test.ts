import { describe, expect, it } from 'vitest';
import { defaultTuning } from '../../sim/kart/tuning';
import { createKartState, type KartState } from '../../sim/types';
import { CallGate, callFor, mergeCall } from './calls';
import { chargeOf, Detector, type Moment, type Observe } from './detect';
import { feelEnabled } from '../../core/feel';
import { DEFAULT_SETTINGS, SettingsStore } from '../core/settings';
import { memoryStore } from '../core/storage';
import { Spring, sweepHolds } from './motion';
import { DEFAULT_THEME, pickTheme, THEMES, themeVars } from './theme';

const T = defaultTuning().feelHud;
const kart = (id: number, x: number, z: number, speed: number): KartState => createKartState(id, { pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: -speed }, speed });
function run(d: Detector, karts: KartState[], secs: number, each?: (o: Observe, t: number) => void, o: Partial<Observe> = {}): Moment[] {
  const out: Moment[] = [], dt = 1 / 60;
  const ob: Observe = { karts, entities: [], me: 0, place: 5, at: (p) => p, clock: 10, topSpeed: 28, live: true, ranked: true, ...o };
  for (let t = 0; t < secs; t += dt) {
    for (const k of karts) k.pos.z += k.vel.z * dt;
    each?.(ob, t);
    out.push(...d.step(dt, ob));
  }
  return out;
}

describe('feel flag', () => {
  const on = (q: string) => feelEnabled('hud', new URLSearchParams(q));
  it('accepts 1 or a list naming the part', () => {
    expect([on('feel=1'), on('feel=hud'), on('feel=cam,hud')]).toEqual([true, true, true]);
    expect([on(''), on('feel=0'), on('feel=cam,fx')]).toEqual([true, false, false]);
  });
});

describe('feel speedometer setting', () => {
  const v = { name: 'feelHud', def: true };
  it('defaults on, remembers off and leaves the usual setting alone', () => {
    const kv = memoryStore(), a = new SettingsStore(kv);
    a.set('hudScale', 1.1);
    a.useVariant('showSpeed', v);
    expect([a.value.showSpeed, DEFAULT_SETTINGS.showSpeed]).toEqual([true, true]);
    a.set('showSpeed', false);
    a.useVariant('showSpeed', null);
    expect([a.value.showSpeed, DEFAULT_SETTINGS.showSpeed]).toEqual([false, false]);
    const b = new SettingsStore(kv); b.useVariant('showSpeed', v);
    expect(b.value.showSpeed).toBe(false);
    b.reset(['showSpeed']);
    expect(b.value.showSpeed).toBe(true);
    b.useVariant('showSpeed', null);
    expect(new SettingsStore(kv).value.showSpeed).toBe(false);
  });
});

describe('feel detector', () => {
  it('reports a close, fast pass as a near miss', () => {
    expect(run(new Detector(T), [kart(0, 0, 0, 30), kart(1, 2.8, -8, 20)], 2).map((m) => m.kind)).toEqual(['near']);
  });
  it('ignores wide passes and contact', () => {
    expect(run(new Detector(T), [kart(0, 0, 0, 30), kart(1, 7, -8, 20)], 2)).toEqual([]);
    const d = new Detector(T);
    expect(run(d, [kart(0, 0, 0, 30), kart(1, 2.8, -8, 20)], 2, (_, t) => { if (t > 0.7 && t < 0.73) d.event({ type: 'bump', kart: 0, other: 1, impact: 5 }, 0); })).toEqual([]);
  });
  it('measures air time and skips flights caused by a hit', () => {
    const fly = (hit: boolean) => {
      const d = new Detector(T), k = kart(0, 0, 0, 25);
      return run(d, [k], 1.5, (_, t) => { k.mode = t < 1 ? 'air' : 'ground'; if (hit && t > 0.2 && t < 0.23) d.event({ type: 'hit', kart: 0, kind: 'launch', source: 'x' }, 0); });
    };
    const ok = fly(false);
    expect(ok[0].kind).toBe('air'); expect(ok[0].value).toBeCloseTo(1, 1);
    expect(fly(true).map((m) => m.kind)).toEqual(['hit']);
  });
  it('debounces place changes', () => {
    const d = new Detector(T);
    const m = run(d, [kart(0, 0, 0, 10)], 2, (o, t) => { o.place = t > 0.2 && t < 0.3 ? 4 : t > 1 ? 3 : 5; });
    expect(m).toEqual([{ kind: 'overtake', value: 2, other: 4, tag: undefined }]);
    expect(d.place).toBe(3);
  });
  it('keeps the rival on quiet place changes and skips the delay near the line', () => {
    const d = new Detector(T), ks = [kart(0, 0, 0, 10)];
    const m = run(d, ks, 0.1, (o, t) => { o.place = t > 0.02 ? 4 : 5; }, { clock: 1, closing: true });
    expect(m).toEqual([{ kind: 'overtake', value: 1, other: 5, tag: 'quiet' }]);
    expect(callFor(m[0], () => 'Mika')).toBeNull();
  });
  it('counts a hit reported twice only once', () => {
    const d = new Detector(T);
    d.event({ type: 'hit', kart: 3, kind: 'spinout', source: 'x', by: 0 }, 0);
    d.event({ type: 'item:event', kind: 'hit', racer: 3, target: 0, tier: 'spin' }, 0);
    expect(run(d, [kart(0, 0, 0, 10)], 0.1)).toEqual([{ kind: 'struck', value: 1, other: 3, tag: 'spin' }]);
  });
  it('never writes to sim state', () => {
    const ks = [kart(0, 0, 0, 30), kart(1, 2.8, -1, 0)], before = JSON.stringify(ks);
    const d = new Detector(T);
    for (let i = 0; i < 30; i++) d.step(1 / 30, { karts: ks, entities: [], me: 0, place: 2, at: () => 1, clock: 9, topSpeed: 28, live: true, ranked: true });
    expect(JSON.stringify(ks)).toBe(before);
  });
  it('maps charge onto tiers', () => {
    const k = kart(0, 0, 0, 0); k.drift.level = 1; k.drift.charge = 1.5;
    expect(chargeOf(k, [1, 2, 3])).toBeCloseTo(1.5);
  });
});

describe('feel presentation', () => {
  it('merges chained passes', () => {
    const g = new CallGate(T), pass: Moment = { kind: 'overtake', value: 1, other: 2 }, nm = () => 'Mika';
    expect(g.admit(pass, 10, nm)).toBeNull();
    const c = g.admit(pass, 11, nm)!;
    expect(c.title).toBe('Passed 2');
    expect(mergeCall(c, g.admit(pass, 11.5, nm)!).title).toBe('Passed 3');
  });
  it('keeps lesser callouts rare', () => {
    const g = new CallGate(T), nm = () => 'Mika';
    for (const m of [{ kind: 'drift', value: 2 }, { kind: 'crash', value: 12 }, { kind: 'air', value: 0.8 }] as const) expect(callFor({ ...m, other: -1 }, nm)).toBeNull();
    expect(g.admit({ kind: 'draft', value: 0, other: -1 }, 5, nm)).not.toBeNull();
    expect(g.admit({ kind: 'near', value: 1, other: 1 }, 6, nm)).toBeNull();
    expect(g.admit({ kind: 'hit', value: 1, other: 1 }, 6, nm)).not.toBeNull();
    expect(g.admit({ kind: 'draft', value: 0, other: -1 }, 12, nm)).toBeNull();
  });
  it('settles springs', () => {
    const s = new Spring(); s.kick(500);
    for (let i = 0; i < 180; i++) s.step(1 / 60, 7, 0.38);
    expect(s.x).toBe(0);
    s.kick(500); for (let i = 0; i < 90; i++) s.step(1 / 30, 7, 0.38); expect(s.x).toBe(0);
  });
  it('gives every theme the same variables', () => {
    const keys = Object.keys(themeVars(THEMES[DEFAULT_THEME])).sort();
    for (const t of Object.values(THEMES)) expect(Object.keys(themeVars(t, { colorSafe: true, highContrast: true })).sort()).toEqual(keys);
    expect(pickTheme('nope').id).toBe(DEFAULT_THEME);
  });
});

describe('countdown sweep', () => {
  it('holds the HUD back until the sweep is nearly done', () => {
    expect(sweepHolds('intro', 0, T.sweepRevealAt)).toBe(true);
    expect(sweepHolds('intro', 0.5, T.sweepRevealAt)).toBe(true);
    expect(sweepHolds('intro', T.sweepRevealAt, T.sweepRevealAt)).toBe(false);
    for (const s of ['none', 'finish', undefined]) expect(sweepHolds(s, 0, T.sweepRevealAt)).toBe(false);
  });
});
