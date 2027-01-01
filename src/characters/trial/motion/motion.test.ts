import { describe, expect, it } from 'vitest';
import { ACT, CrowdBuffer } from '../../../world/crowds/shared/contract';
import { DPARS, FMAIN, FPARS, VERT } from '../r2/shader';
import { ACT_COUNT, ACT_MOTION, actLevel, rhythm } from './acts';
import { fanShaders, sharedMaterial } from '../perf/material';
import { animate, flight, skeleton, TEXELS } from './body';
import { FanMotion, motionHooks, type Fan } from './drive';
import { withMotion } from './glsl';
import { STYLE, viewRig } from './rig';

const figs = [{ kind: 'stand', senior: false, calm: 'watch', hot: 'cheer', n: 1, v: 0 }, { kind: 'stand', senior: false, calm: 'watch', hot: 'film', n: 1, v: 2 }];
const fan = (): Fan => ({ keen: 0.9, ph: 0.02, delay: 0.2, hot: 0, goal: 0, wait: 0 });
function setup() { const b = new CrowdBuffer(2); b.add(5, 5); return { M: new FanMotion(figs), b, P: fan() }; }
function run(S: ReturnType<typeof setup>, secs: number, t0 = 0, kart?: (t: number) => number, fig = 0) {
  const seen: number[] = [];
  for (let i = 0; i < secs * 30; i++) {
    const t = t0 + i / 30;
    S.M.begin(t, 1 / 30);
    if (kart) S.M.addKart(kart(t), 0, 12, 25, 0, true);
    S.M.step(S.b, 0, S.P, fig, 0, 0, 0, 0, false, -1);
    seen.push(S.P.hot);
  }
  return seen;
}
const moving = (v: number[]) => v.filter((x) => x > 0.05 && x < 0.95).length;

describe('relief spectator motion', () => {
  it('maps every act and scales it by energy', () => {
    for (const a of Object.values(ACT)) { expect(a).toBeLessThan(ACT_COUNT); if (a) expect(ACT_MOTION[a], String(a)).toBeTruthy(); }
    expect(actLevel(ACT_MOTION[ACT.cheer]!, 1)).toBeGreaterThan(actLevel(ACT_MOTION[ACT.cheer]!, 0.2));
    expect(actLevel(ACT_MOTION[ACT.watch]!, 0)).toBe(0);
    expect(rhythm(STYLE.cheer, ACT_MOTION[ACT.wave])).toBe(STYLE.wave);
    expect(rhythm(STYLE.clap, ACT_MOTION[ACT.wave])).toBe(STYLE.clap);
  });

  it('eases into a cheer and back out more slowly', () => {
    const S = setup();
    S.b.act[0] = ACT.watch;
    expect(run(S, 1).at(-1)).toBe(0);
    S.b.act[0] = ACT.cheerBig; S.b.energy[0] = 1;
    const up = run(S, 1.5, 1);
    expect(up.at(-1)).toBe(1); expect(moving(up)).toBeGreaterThan(5);
    expect(S.M.code % 32).toBe(ACT.cheerBig);
    S.b.act[0] = ACT.watch; S.b.energy[0] = 0;
    const down = run(S, 2, 2.5);
    expect(down.at(-1)).toBe(0); expect(moving(down)).toBeGreaterThan(moving(up));
  });

  it('reacts ahead of a passing kart unless someone else drives', () => {
    const S = setup();
    expect(run(S, 1.5, 0, (t) => -90 + 25 * t).at(-1)).toBe(1);
    const T = setup();
    T.b.party[0] = 3;
    expect(Math.max(...run(T, 1.5, 0, (t) => -90 + 25 * t))).toBe(0);
  });

  it('raises a phone only for a filming act', () => {
    const S = setup();
    S.b.act[0] = ACT.film;
    expect(run(S, 1.5, 0, undefined, 1).at(-1)).toBe(1);
    expect(run(S, 2, 1.5, undefined, 0).at(-1)).toBe(0);
  });

  it('reads the behaviour layer through the hook', () => {
    const S = setup();
    motionHooks.driven = () => ({ energy: 0.8, acting: true, role: 3, party: 9 });
    run(S, 0.1);
    expect(S.M.code % 32).toBe(ACT.clap);
    S.b.act[0] = ACT.wave;
    run(S, 0.1);
    expect(S.M.code % 32).toBe(ACT.wave);
    motionHooks.driven = null;
  });

  it('moves arms in profile', () => {
    const v = { yaw: 90, h: 1.9, arms: [[0, 1, 0], [0, 1, 0]] };
    const r = viewRig('cheer', v, true, { ...v, h: 1.7 });
    expect(r.flags).toBe(2); expect(Math.floor(r.code / 16) % 2).toBe(1); expect(Math.floor(r.code / 512)).toBe(12);
    expect(viewRig('watch', v, false, v).flags).toBe(0);
  });

  it('fits the r2 shaders', () => {
    expect(withMotion(VERT, FPARS, DPARS, FMAIN).vert).toContain('mKart');
    const S = fanShaders(true, 1);
    expect(() => sharedMaterial({}, { ...S, ...withMotion(S.vert, S.fpars, S.dpars, S.fmain) })).not.toThrow();
  });

  it('staggers neighbours who are called at once', () => {
    const S = setup(), Q = { ...fan(), delay: 0.38 };
    S.P.delay = 0.06;
    let apart = 0;
    for (let i = 0; i < 60; i++) {
      S.M.begin(i / 30, 1 / 30);
      S.M.step(S.b, 0, S.P, 0, 0, 0, 0, 1, false, -1, 10);
      S.M.step(S.b, 0, Q, 0, 1, 0, 0, 1, false, -1, 10);
      if (S.P.hot > 0.9 && Q.hot === 0) apart++;
    }
    expect(apart).toBeGreaterThan(5); expect(Q.hot).toBe(1);
    const pair = (w: number) => { S.M.begin(2, 1 / 30); return [S.M.stagger(w), S.M.stagger(w)] as const; };
    const [a, b] = pair(0.5), [c, d] = (pair(1), pair(0.6));
    expect(a).toBeGreaterThan(b); expect(c).toBeLessThan(d); expect(pair(0)[1]).toBe(0);
  });

  it('animates a solid skeleton and hops from the ground', () => {
    expect(flight(0)).toBe(0); expect(flight(0.5)).toBeGreaterThan(0.8); expect(flight(0.99)).toBe(0);
    const M = { v: [0, 0] as [number, number], i: [0, 0] as [number, number], sh: [[-0.15, 1.35, 0], [0.15, 1.35, 0]], hand: [[-0.3, 1.75, 0.1], [0.3, 1.75, 0.1]], h: 1.65 };
    const H = skeleton('none', 'cheer', M), C = skeleton('none', 'watch', { ...M, hand: [[-0.2, 0.85, 0], [0.2, 0.85, 0]] });
    const a = new Float32Array(TEXELS * 4), b = new Float32Array(TEXELS * 4);
    const I = { time: 3, phase: 0.3, hot: 1, amp: 1, code: 2048, look: 0, settle: 0, gain: 1, dist: 4 };
    animate(H, C, true, false, I, a, 0); animate(H, C, true, false, { ...I, time: 3.25 }, b, 0);
    expect(a.every(Number.isFinite)).toBe(true);
    expect(Math.abs(a[29]! - b[29]!) + Math.abs(a[28]! - b[28]!)).toBeGreaterThan(0.02);
  });
});
