import { describe, expect, it } from 'vitest';
import { BODY, CLIP, CLIPS, STYLES, isLocomotion } from '../shared/contract';
import { advanceGait, clipFor, clipRows, gaitFor, gaitRows, newTrack, sampleBone } from './anim';
import { bakeAnim } from './clips';
import { cycleLength, GAITS, type GaitName } from './gait';
import { HAIR, hash32, makeLook } from './looks';
import { buildMesh } from './mesh';
import { P } from './parts';
import { add, B, BALL_F, BIND, NB, qrot, type Q4, type V3 } from './rig';

const bank = bakeAnim();
const point = (s: Float32Array, b: number, p: V3): V3 => {
  const q = sampleBone(bank, s, b, bank.quats) as Q4, t = sampleBone(bank, s, b);
  return add(qrot(q, p), [t[0]!, t[1]!, t[2]!]);
};

describe('crowd people', () => {
  it('keeps the stance foot planted at any interpolated stride', () => {
    const s = new Float32Array(3);
    for (const k of Object.keys(GAITS) as GaitName[]) {
      const g = GAITS[k];
      for (const u of [0.23, 0.5, 0.71, 0.93]) {
        const L = g.minL + (g.maxL - g.minL) * u;
        let lo = 1e9, hi = -1e9;
        for (let i = 3; i < 57; i++) {
          const ph = (i / 60) * g.duty;
          if (ph / g.duty < g.flat0) continue;
          gaitRows(bank, k, ph, L, s, 0);
          const z = point(s, B.footL, [BIND[B.footL]![0], 0, -BALL_F])[2] - ph * L;
          lo = Math.min(lo, z); hi = Math.max(hi, z);
        }
        expect(hi - lo, `${k} ${L}`).toBeLessThan(0.01);
      }
    }
  });

  it('integrates phase through speed changes', () => {
    const L = makeLook(5, 0, 0), tr = newTrack(), k = gaitFor(CLIP.walk, L);
    let d = 0;
    advanceGait(tr, d, 1.4, k, L, 0, true);
    for (let i = 0; i < 120; i++) {
      const before = tr.phase; d += 0.02;
      advanceGait(tr, d, 1.4 - i * 0.005, k, L, 1 / 60, false);
      expect(((tr.phase - before + 1) % 1) * tr.L).toBeCloseTo(0.02, 5);
    }
    expect(cycleLength('walk', 1.4, 0.7, 1)).toBeLessThan(cycleLength('walk', 1.4, 1, 1));
  });

  it('has finite poses for every clip and body', () => {
    expect(bank.quats.every(Number.isFinite) && bank.trans.every(Number.isFinite)).toBe(true);
    const s = new Float32Array(3);
    for (const c of Object.values(bank.clips)) for (let b = 0; b < NB; b++) {
      s.set([c.frames / 2, c.start, c.levels]);
      const p = point(s, b, BIND[b]!);
      expect(Math.abs(p[0]) < 1.2 && p[1] > -0.05 && p[1] < 2.3 && Math.abs(p[2]) < 1.2).toBe(true);
    }
    CLIPS.forEach((n, c) => { if (!isLocomotion(c)) for (let i = 0; i < 20; i++) expect(clipFor(bank, n, c, makeLook(i, i % 14, i % 4), 1, 0)).toBeTruthy(); });
  });

  it('seats hips over the origin at seat height', () => {
    const s = new Float32Array(3), L = makeLook(1, 0, 0);
    for (const h of [0.4, 0.45, 0.6]) {
      clipRows(bank.clips.sit!, 1, L, h, s, 0);
      const p = point(s, B.thighL, BIND[B.thighL]!);
      expect(p[1] - h).toBeGreaterThan(0.05); expect(p[1] - h).toBeLessThan(0.12); expect(Math.abs(p[2])).toBeLessThan(0.1);
    }
  });

  it('chooses looks deterministically and within body classes', () => {
    expect(makeLook(42, 3, 0)).toEqual(makeLook(42, 3, 0));
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const st = i % STYLES.length, sd = hash32(i);
      expect(makeLook(sd, st, BODY.child).scale).toBeLessThan(0.85);
      expect(makeLook(sd, st, BODY.kit).outfit).toBe('kit');
      expect(makeLook(sd, st, BODY.senior).gait).toBe(2);
      const l = makeLook(sd, 0, 0); seen.add(`${l.top}${l.bottom}`);
      if (l.mask & (1 << P.scarf)) expect(l.sleeve).toBe(1);
    }
    expect(seen.size).toBeGreaterThan(290);
  });

  it('gives every hair style its length and spreads spectator behaviour', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const l = makeLook(hash32(i), STYLES.indexOf('spectator'), 0);
      if (l.hairStyle === HAIR.long && !(l.mask & (1 << P.scarf))) expect(l.hairLen).toBeGreaterThan(0.5);
      seen.add(clipFor(bank, 'sit', CLIP.sit, l, 0, 0).start);
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('moves standing people within a few seconds and varies neighbours', () => {
    const l = { ...makeLook(3, 0, 0), mask: 0, carry: false, calm: false, gait: 0, skirtLen: 0, tempo: 1, phase: 0 };
    const s = new Float32Array(3), seen = new Set<number>();
    for (let k = 0; k < 10; k++) {
      const c = clipFor(bank, 'stand', CLIP.stand, l, 1, 0, k); seen.add(c.start);
      const xs: number[] = [];
      for (let t = 0; t < c.dur; t += 0.5) { clipRows(c, t, l, 0.45, s, 0); xs.push(point(s, B.head, BIND[B.head]!)[0]); }
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.03);
    }
    expect(seen.size).toBe(10);
  });

  it('treats onlookers in everyday clothes as spectators', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const l = makeLook(hash32(i), 0, 0, true);
      expect(l.fan && !l.carry).toBe(true);
      seen.add(clipFor(bank, 'cheer', CLIP.cheer, l, 0, 0).start);
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('meshes stay near their LOD targets', () => {
    const lim = [7000, 1800, 450, 130];
    lim.forEach((m, l) => { const d = buildMesh(l); expect(d.groups[0]!.tris).toBeLessThan(m); expect(d.data.every(Number.isFinite)).toBe(true); });
  });
});
