import { describe, expect, it } from 'vitest';
import { BODY, CLIP } from '../../shared/contract';
import { advanceBody, advanceGait, clipFor, gaitFor, gaitRows, newTrack, sampleBone } from '../anim';
import { bakeAnim, PROP, PROP_GRIPS } from '../clips';
import { GAITS, VARYING, type GaitName } from '../gait';
import { hash32, makeLook } from '../looks';
import { add, B, BALL_F, BIND, qrot, type Q4, type V3 } from '../rig';

const bank = bakeAnim();
const s = new Float32Array(3);
const q = (b: number) => sampleBone(bank, s, b, bank.quats) as Q4;
const pt = (b: number, p: V3 = BIND[b]!): V3 => { const t = sampleBone(bank, s, b); return add(qrot(q(b), p), [t[0]!, t[1]!, t[2]!]); };
const yaw = (b: number) => { const f = qrot(q(b), [0, 0, -1]); return Math.atan2(-f[0], -f[2]); };

describe('character motion', () => {
  it('keeps the clip names other code relies on', () => {
    for (const n of ['stand', 'stand1', 'stand8', 'stand1M', 'calm', 'hunch', 'queueM', 'sidestepR', 'ovPhone', 'ovUmb', 'ovBag', 'cheer2', 'sitCheer2M', 'watch2M']) expect(bank.clips[n], n).toBeTruthy();
    for (const g of ['walk', 'walk2', 'hurry', 'stiff', 'run', 'stairsUp', 'stairsDown']) expect(g in GAITS).toBe(true);
  });

  it('turns the chest against the pelvis and holds the head steady', () => {
    gaitRows(bank, 'walk', 0.02, 1.35, s, 0);
    expect(yaw(B.pelvis)).toBeLessThan(-0.03);
    expect(yaw(B.chest)).toBeGreaterThan(0.03);
    expect(Math.abs(yaw(B.head))).toBeLessThan(0.05);
  });

  it('spreads walkers over several gaits', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(gaitFor(CLIP.walk, makeLook(hash32(i), i % 6, i % 5 === 0 ? BODY.senior : i % 7 === 0 ? BODY.child : 0)));
    expect(seen.size).toBeGreaterThan(7);
  });

  it('starts from mid stance and closes the step on stopping', () => {
    const L = makeLook(3, 0, 0), tr = newTrack(), g = GAITS.walk;
    advanceGait(tr, 0, 0.4, 'walk', L, 1 / 60, false);
    expect(Math.abs((tr.phase % 0.5) - g.mid)).toBeLessThan(0.05);
    let d = 0;
    for (let i = 0; i < 100; i++) advanceGait(tr, (d += 0.02), 1.2, 'walk', L, 1 / 60, false);
    tr.phase = g.mid + 0.1;
    for (let i = 0; i < 21; i++) advanceGait(tr, d, 0, 'walk', L, 1 / 60, false, true);
    expect(Math.abs((tr.phase % 0.5) - g.mid - 0.05)).toBeLessThan(0.02); // both feet gathered under the body
    advanceBody(tr, 1.3, 0, 0, true);
    for (let i = 0; i < 10; i++) advanceBody(tr, 0, 0, 1 / 60, false);
    expect(tr.acc).toBeLessThan(0);
    for (let i = 0; i < 240; i++) advanceBody(tr, 0, 0, 1 / 60, false);
    expect(Math.abs(tr.acc)).toBeLessThan(0.02);
  });

  it('keeps most spectators calm when called to cheer', () => {
    for (const [name, clip] of [['cheer', CLIP.cheer], ['sitCheer', CLIP.sitCheer]] as const) {
      let keen = 0, filming = 0;
      for (let i = 0; i < 300; i++) {
        const c = clipFor(bank, name, clip, makeLook(hash32(i + 500), 7, 0), 0, 0);
        if (/cheer/i.test(c.name)) keen++;
        if (c.prop === PROP.phone) filming++;
      }
      expect(keen).toBeGreaterThan(20); expect(keen).toBeLessThan(80);
      expect(filming).toBeGreaterThan(15);
    }
  });

  it('varies diners and keeps held props in the right hand', () => {
    const L = makeLook(3, 4, 0), seen = new Set<string>();
    for (let i = 0; i < 10; i++) seen.add(clipFor(bank, 'eat', CLIP.eat, L, 0, 0, i).name.replace(/M$/, ''));
    expect(seen.size).toBeGreaterThan(6);
    for (const [n, c] of [['drink', CLIP.drink], ['sitphone', CLIP.sitphone]] as const) expect(new Set([0, 1, 2].map((i) => clipFor(bank, n, c, L, 0, 0, i).name)).size).toBe(3);
    expect(clipFor(bank, 'sit', CLIP.sit, L, 0, 0, 3).name).not.toBe('sitBag');
    for (const c of Object.values(bank.clips)) if (c.prop > PROP.cup && c.prop !== PROP.lapBag) { expect(PROP_GRIPS[c.prop], c.name).toBeTruthy(); expect(c.name.endsWith('M')).toBe(false); }
  });

  it('gives varied gaits a second take on the same legs', () => {
    for (const k of Object.keys(VARYING) as GaitName[]) {
      const row = bank.gaits[k] + GAITS[k].levels * 19;
      expect(bank.gaitAlt![k]).toBe(row);
      gaitRows(bank, k, 0.3, 1.2, s, 0);
      const foot = pt(B.footL), hand = pt(B.handR);
      s[1] = s[1]! + GAITS[k].levels * 19;
      const f2 = pt(B.footL), h2 = pt(B.handR);
      expect(Math.hypot(f2[0] - foot[0], f2[1] - foot[1], f2[2] - foot[2])).toBeLessThan(0.001);
      expect(Math.hypot(h2[0] - hand[0], h2[1] - hand[1], h2[2] - hand[2])).toBeGreaterThan(0.01);
    }
  });

  it('keeps standing feet still and loops closed', () => {
    for (const n of ['stand', 'stand1', 'stand8', 'stand9', 'phone', 'wait', 'talk', 'work', 'hold']) {
      const c = bank.clips[n]!;
      let o: V3 | null = null;
      for (let f = 0; f <= c.frames; f++) {
        s.set([f, c.start, 1]);
        const p = pt(B.footL, [BIND[B.footL]![0], 0, -BALL_F]);
        o ??= p;
        expect(Math.hypot(p[0] - o[0], p[2] - o[2]), n).toBeLessThan(0.003);
      }
    }
  });
});
