import { describe, expect, it } from 'vitest';
import { fixtures } from '../../../tools/handling/lib/fixtures';
import { findNonFinite, fuzz } from '../../../tools/handling/lib/fuzz';
import { Rig, playReplay, rigForReplay } from '../../../tools/handling/lib/rig';
import { replays } from '../../../tools/handling/replays';
import { runEvaluation } from '../../../tools/handling/suites';
import { cloneKart, stepKart } from './kart';
import { kartMoves } from './session';
import { InputRecorder, expandReplay, hashKarts } from './replay';
import { neutralInput, type KartEvent, type KartEventType } from './types';

const expectEvents: Record<string, KartEventType[]> = {
  hop: ['hop'],
  'drift-tiers': ['driftStart', 'chargeLevel', 'driftEnd', 'boostStart', 'boostEnd'],
  'item-boost': ['boostStart'],
  launch: ['go', 'launch'],
  'launch-stall': ['stall'],
  'ramp-trick': ['takeoff', 'trick', 'land', 'boostStart'],
  'ledge-drop': ['takeoff', 'land'],
  coins: ['coin'],
  offroad: ['surface'],
  'wall-glance': ['wall'],
  'wall-headon': ['wall'],
  bump: ['bump'],
  recovery: ['recoverStart', 'respawn'],
};

describe('determinism', () => {
  it.each(replays.map((r) => [r.name, r] as const))('replay %s is repeatable', (name, r) => {
    const a = playReplay(r);
    const b = playReplay(JSON.parse(JSON.stringify(r)));
    expect(hashKarts(b.s.karts)).toBe(hashKarts(a.s.karts));
    expect(b.events).toEqual(a.events);
    expect(findNonFinite(a.s.karts)).toBeNull();
    for (const e of expectEvents[name] ?? []) expect(a.find(e), e).toBeDefined();
  });

  it('drift-tiers releases escalating tiers', () => {
    const r = playReplay(replays.find((x) => x.name === 'drift-tiers')!);
    const l = r.all('driftEnd').map((e) => e.level);
    expect(l).toHaveLength(3);
    expect(l[0]).toBeGreaterThanOrEqual(1);
    expect(l[2]).toBeGreaterThan(l[0]);
  });

  it('a cloned kart continues identically', () => {
    for (const name of ['drift-tiers', 'ramp-trick', 'recovery', 'wall-glance', 'launch']) {
      const r = replays.find((x) => x.name === name)!;
      const probe = rigForReplay(r);
      for (const cut of [100, 160, 250, 400, probe.length - 60]) {
        const { rig, inputs } = rigForReplay(r);
        for (let i = 0; i < cut; i++) rig.step(inputs[0][i]);
        const orig = rig.k;
        const copy = cloneKart(orig);
        const ea: KartEvent[] = [];
        const eb: KartEvent[] = [];
        const rest = inputs[0].slice(cut, cut + 150);
        for (const inp of rest) stepKart(orig, inp, rig.s.world, ea, rig.t, kartMoves);
        for (const inp of rest) stepKart(copy, inp, rig.s.world, eb, rig.t, kartMoves);
        expect(hashKarts([copy]), `${name} @${cut}`).toBe(hashKarts([orig]));
        expect(eb).toEqual(ea);
      }
    }
  });

  it('a snapshot of a whole session continues identically', () => {
    const { rig, inputs, length } = rigForReplay(replays.find((x) => x.name === 'bump')!);
    const at = (i: number) => inputs.map((k) => k[i]);
    for (let i = 0; i < 60; i++) rig.step(...at(i));
    const copy = new Rig(fixtures.flat(), { spawns: [rig.k.lastSafe, rig.k.lastSafe] });
    Object.assign(copy.s, { ...structuredClone({ ...rig.s, world: null }), world: copy.s.world, events: [] });
    for (let i = 60; i < length; i++) {
      rig.step(...at(i));
      copy.step(...at(i));
    }
    expect(hashKarts(copy.s.karts)).toBe(hashKarts(rig.s.karts));
  });

  it('interleaving another rig does not disturb a run', () => {
    const [r1, r2] = ['wall-glance', 'ramp-trick'].map((n) => rigForReplay(replays.find((x) => x.name === n)!));
    const solo = hashKarts(playReplay(replays.find((x) => x.name === 'wall-glance')!).s.karts);
    for (let i = 0; i < r1.length; i++) {
      r1.rig.step(r1.inputs[0][i]);
      r2.rig.step(r2.inputs[0][i] ?? {});
    }
    expect(hashKarts(r1.rig.s.karts)).toBe(solo);
    expect(hashKarts(fuzz(7, 8).s.karts)).toBe(hashKarts(fuzz(7, 8).s.karts));
  });

  it('recorded inputs round-trip', () => {
    const rec = new InputRecorder();
    const rig = new Rig();
    for (let i = 0; i < 200; i++) rig.step(rec.record({ ...neutralInput(), throttle: 1, steer: i < 100 ? 0 : 0.33 }));
    expect(rec.segments).toHaveLength(2);
    const again = new Rig();
    for (const inp of expandReplay(rec.segments)) again.step(inp);
    expect(hashKarts(again.s.karts)).toBe(hashKarts(rig.s.karts));
  });

  it('evaluation metrics are repeatable', () => {
    const run = () => runEvaluation({ only: ['launch', 'contact'], record: false }).metrics;
    expect(run()).toEqual(run());
  });
});
