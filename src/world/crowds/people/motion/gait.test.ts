import { describe, expect, it } from 'vitest';
import { BODY } from '../../shared/contract';
import { advanceBody, advanceGait, applyBody, gaitRows, newTrack, sampleBone } from '../anim';
import { bakeAnim } from '../clips';
import { cycleLength, GAITS, VARYING, type GaitName } from '../gait';
import { hash32, makeLook } from '../looks';
import { add, B, BIND, HEEL_B, qrot, type Q4, type V3 } from '../rig';

const bank = bakeAnim();
const s = new Float32Array(3);
const q = (b: number) => sampleBone(bank, s, b, bank.quats) as Q4;
const pt = (b: number): V3 => { const t = sampleBone(bank, s, b); return add(qrot(q(b), BIND[b]!), [t[0]!, t[1]!, t[2]!]); };
const deg = (r: number) => (r * 180) / Math.PI;
const yaw = (b: number) => { const f = qrot(q(b), [0, 0, -1]); return deg(Math.atan2(-f[0], -f[2])); };
const roll = (b: number) => deg(Math.asin(qrot(q(b), [1, 0, 0])[1]));

/** Peak-to-peak ranges over one cycle, in degrees and centimetres. */
function ranges(k: GaitName, L: number, alt = 0) {
  const col: Record<string, number[]> = {};
  const rec = (n: string, x: number) => (col[n] ??= []).push(x);
  for (let i = 0; i < 40; i++) {
    gaitRows(bank, k, i / 40, L, s, 0); s[1] = s[1]! + alt;
    rec('pelvisYaw', yaw(B.pelvis)); rec('pelvisRoll', roll(B.pelvis));
    rec('chestYaw', yaw(B.chest)); rec('chestRoll', roll(B.chest)); rec('headYaw', yaw(B.head));
    const p = pt(B.pelvis), h = pt(B.head);
    rec('sway', p[0] * 100); rec('headSway', h[0] * 100); rec('headBob', h[1] * 100);
    rec('handL', (pt(B.handL)[0] - pt(B.armL)[0]) * 100); rec('handR', (pt(B.handR)[0] - pt(B.armR)[0]) * 100);
    rec('foreL', (pt(B.armL)[2] - pt(B.handL)[2]) * 100);
  }
  return Object.fromEntries(Object.entries(col).map(([n, v]) => [n, Math.max(...v) - Math.min(...v)]));
}

const WALK: Record<string, number> = { pelvisYaw: 11, pelvisRoll: 8, chestYaw: 10.5, chestRoll: 5, headYaw: 3, sway: 5.5, headSway: 5, headBob: 8, handL: 5, handR: 5, foreL: 55 };
const RUN: Record<string, number> = { pelvisYaw: 12, pelvisRoll: 9, chestYaw: 22, chestRoll: 6, headYaw: 4, sway: 4, headSway: 5, headBob: 10, handL: 6, handR: 6, foreL: 45 };

describe('gait ranges', () => {
  it('stay within real adult ranges for every gait, stride and take', () => {
    for (const k of Object.keys(GAITS) as GaitName[]) {
      const g = GAITS[k], cap = k === 'run' ? RUN : WALK;
      for (const L of [g.minL, (g.minL + g.maxL) / 2, cycleLength(k, 9, 1, 1.2)]) for (const alt of VARYING[k] ? [0, g.levels * 19] : [0]) {
        const r = ranges(k, L, alt);
        for (const [n, most] of Object.entries(cap)) expect(r[n], `${k} ${n} at ${L.toFixed(2)} m`).toBeLessThanOrEqual(most);
      }
    }
  });

  it('keep ordinary walks alive and alike', () => {
    const a = ranges('walk', 1.35), b = ranges('walk2', 1.35);
    for (const r of [a, b]) { expect(r.chestYaw).toBeGreaterThan(5.5); expect(r.foreL).toBeGreaterThan(20); expect(r.headBob).toBeLessThan(5); }
    expect(b.sway!).toBeLessThan(a.sway! + 0.5); expect(b.pelvisRoll!).toBeLessThan(a.pelvisRoll! + 1);
  });

  it('walk at an ordinary cadence', () => {
    for (const v of [1.1, 1.3, 1.5]) {
      const spm = (120 * v) / cycleLength('walk', v, 1, 1);
      expect(spm).toBeGreaterThan(100); expect(spm).toBeLessThan(125);
    }
  });

  it('keep older walkers steady and unhurried, with the hand travelling behind the hip', () => {
    const old = ranges('stiff', 1.25);
    expect(old.sway).toBeLessThan(3.2); expect(old.foreL).toBeGreaterThan(25);
    for (const k of ['walk', 'walk2', 'stiff'] as GaitName[]) {
      gaitRows(bank, k, 0.04, 1.3, s, 0);
      expect(pt(B.handL)[2] - pt(B.armL)[2], k).toBeGreaterThan(0.1);
    }
    for (let i = 0; i < 20; i++) {
      const L = makeLook(hash32(i), 10, BODY.senior), tr = newTrack();
      advanceGait(tr, 0, 1.15, 'stiff', L, 1 / 60, true);
      expect((120 * 1.15) / tr.L).toBeLessThan(118);
    }
  });

  it('set the heel down onto its spot', () => {
    const L = 1.4, g = GAITS.walk;
    gaitRows(bank, 'walk', 0, L, s, 0);
    const heel = (): V3 => { const t = sampleBone(bank, s, B.footL); return add(qrot(q(B.footL), [BIND[B.footL]![0], 0, HEEL_B]), [t[0]!, t[1]!, t[2]!]); };
    const land = heel()[2] - L;
    let skim = 0;
    for (let i = 0; i < 40; i++) {
      const ph = g.duty + ((1 - g.duty) * i) / 40;
      gaitRows(bank, 'walk', ph, L, s, 0);
      const h = heel();
      if (ph > 0.8 && h[1] < 0.012) skim = Math.max(skim, h[2] - L * ph - land);
    }
    expect(skim).toBeLessThan(0.08);
  });

  it('settle after a stop and lean little in turns', () => {
    const tr = newTrack(), A = new Float32Array(40);
    advanceBody(tr, 1.3, 0, 0, true);
    let over = 0;
    for (let i = 0; i < 120; i++) { advanceBody(tr, 0, 0, 1 / 60, false); over = Math.max(over, tr.acc); }
    expect(over).toBeLessThan(0.1);
    for (let i = 0; i < 60; i++) { A.fill(0); applyBody(tr, A, 0, 1.3, 2, 0, true, 1, 1 / 60, false, 0.3); }
    expect(Math.abs(A[17]!)).toBeLessThan(0.07);
  });
});
