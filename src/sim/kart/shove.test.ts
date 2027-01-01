import { describe, expect, it } from 'vitest';
import { ORIGIN } from '../../../tools/handling/lib/fixtures';
import { GAS, Rig } from '../../../tools/handling/lib/rig';
import { SHOVE_CLOSING, shoveAt } from '../../../tools/handling/suites/shove';
import { createArena } from '../registry';
import { collideKarts, createKart, effectiveMass, placeKart } from './kart';
import { bumpPush, bumpStrength, contactPush, sidePush } from './shove';
import { defaultTuning } from './tuning';
import { defaultStats, type KartEvent } from './types';

const t = defaultTuning();

/** Two karts touching side by side, closing at `closing`. */
function contact(closing: number, massA = 1, massB = 1) {
  const pa = { ...ORIGIN, x: -1.8 }, pb = { ...ORIGIN };
  const a = createKart(0, pa, { ...defaultStats(), mass: massA }), b = createKart(1, pb, { ...defaultStats(), mass: massB });
  placeKart(a, pa, 28); placeKart(b, pb, 28);
  a.vel.x += closing;
  const ev: KartEvent[] = [];
  collideKarts([a, b], ev, t);
  return { a, b, ev, push: b.knock.x - a.knock.x };
}

describe('kart shoves', () => {
  it('grow steadily with closing speed from about 3 to about 10 m/s', () => {
    expect(bumpPush(0, t.bump)).toBeCloseTo(3, 0);
    expect(bumpPush(30, t.bump)).toBeGreaterThanOrEqual(9);
    expect(bumpPush(30, t.bump)).toBeLessThanOrEqual(10);
    let prev = 0;
    for (let c = 0; c <= 15; c += 0.25) {
      const p = bumpPush(c, t.bump);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    expect(bumpStrength(0, t.bump)).toBe(0);
    expect(bumpStrength(20, t.bump)).toBe(1);
  });

  it('keep a typical contact near the earlier 7 m/s', () => {
    expect(Math.abs(contact(SHOVE_CLOSING.typical).push - 7)).toBeLessThan(0.7);
  });

  it('apply the curve and report the closing speed', () => {
    for (const c of [0.5, 2, 5, 12]) {
      const r = contact(c);
      expect(r.push).toBeCloseTo(sidePush(c, t.bump), 6);
      expect(r.ev.find((e) => e.type === 'bump')!.value).toBeCloseTo(c, 6);
    }
  });

  it('split by mass at every strength', () => {
    for (const c of [0.5, 4, 12]) {
      const { a, b } = contact(c, 2, 1);
      expect(b.knock.x / -a.knock.x).toBeCloseTo(effectiveMass(a, t) / effectiveMass(b, t), 6);
    }
  });

  it('move a kart hit hard at least 2.5 times as far as a graze', () => {
    const light = shoveAt(SHOVE_CLOSING.graze, t)!, hard = shoveAt(SHOVE_CLOSING.hard, t)!;
    expect(light.shift).toBeGreaterThan(0.1);
    expect(hard.shift / light.shift).toBeGreaterThan(2.5);
  });

  it('give a hard side hit about 1.4 m of shift', () => {
    const hard = shoveAt(SHOVE_CLOSING.hard, t)!;
    expect(hard.shift).toBeGreaterThan(1.25);
    expect(hard.shift).toBeLessThan(1.6);
  });

  it('hold back the extra on rear contacts, in the air and near edges', () => {
    const { a, b } = contact(1);
    const base = bumpPush(12, t.bump), full = sidePush(12, t.bump);
    expect(full).toBeGreaterThan(base + 3);
    expect(contactPush(12, a, b, 1, 0, 0.5, 0.5, t.bump)).toBeCloseTo(full, 6);
    expect(contactPush(12, a, b, 0, -1, 0.5, 0.5, t.bump)).toBe(base);
    expect(contactPush(12, a, b, 1, 0, 0.5, 0.5, t.bump, () => 0)).toBe(base);
    const part = contactPush(12, a, b, 1, 0, 0.5, 0.5, t.bump, (k) => (k === b ? 1.2 : 9));
    expect(part).toBeGreaterThan(base);
    expect(part).toBeLessThan(full);
    b.mode = 'air';
    expect(contactPush(12, a, b, 1, 0, 0.5, 0.5, t.bump)).toBe(base);
  });

  it('stay within bounds when the tuning is inconsistent', () => {
    expect(bumpPush(5, { ...t.bump, midPush: 50 })).toBeLessThanOrEqual(t.bump.maxPush);
    expect(Number.isFinite(bumpPush(5, { ...t.bump, midClosing: 9, hardClosing: 9 }))).toBe(true);
    expect(bumpStrength(5, { ...t.bump, maxPush: t.bump.minPush, sideExtra: 0 })).toBe(0);
  });

  it('are repeatable', () => {
    const go = () => new Rig(undefined, { speed: 28, spawns: [{ ...ORIGIN, x: -3, heading: -0.2 }, { ...ORIGIN }] }).run(2, [GAS, GAS]).s.karts.map((k) => k.pos);
    expect(go()).toEqual(go());
  });

  it('leave the knock-back of directed hits at 10.2 m/s', () => {
    const sim = createArena();
    const k = sim.karts[0];
    expect(sim.controller.applyHit(k, { kind: 'bump', source: 'traffic', dir: { x: 1, y: 0, z: 0 } }, sim)).toBe(true);
    expect(k.ext.handling.knock.x).toBeCloseTo(10.2, 9);
  });
});
