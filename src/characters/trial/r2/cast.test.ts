import { describe, expect, it } from 'vitest';
import { ACT, BODY, CLIP, CrowdBuffer } from '../../../world/crowds/shared/contract';
import { Casting, rosterFor, explicit, roleOf, seated, supported, target, want, WANT } from './cast';
import type { FigureInfo } from './hooks';

const fig = (i: number, calm = 'watch', hot = 'cheer', kind: 'stand' | 'sit' = 'stand'): FigureInfo => ({ id: 'f' + i, kind, senior: false, sex: 'm', calm, hot, n: 4, v: i * 8, top: [0.2, 0.2, 0.2] });

describe('relief spectators', () => {
  it('reads the act seam before clips', () => {
    const b = new CrowdBuffer(4), i = b.add(1, 1);
    b.clip[i] = CLIP.cheer;
    expect(want(b, i)).toBe(WANT.hot);
    expect(explicit(b, i)).toBe(false);
    b.act[i] = ACT.watch;
    expect(want(b, i)).toBe(WANT.calm);
    expect(explicit(b, i)).toBe(true);
    b.act[i] = ACT.leanRail;
    expect(roleOf(b, i, -1, false)).toBe('rail');
    b.act[i] = ACT.crouch;
    expect(supported(b, i)).toBe(false);
    b.act[i] = 0; b.clip[i] = CLIP.sitCheer;
    expect(seated(b, i)).toBe(true);
  });

  it('leans only where a rail is in reach', () => {
    const b = new CrowdBuffer(1), i = b.add(1, 1);
    b.clip[i] = CLIP.cheer;
    expect(roleOf(b, i, 4, false)).toBe('fan');
    expect(roleOf(b, i, 4, true)).toBe('rail');
  });

  it('maps requests onto each figure\'s pair of poses', () => {
    expect(target(fig(0), WANT.hot, 0, true)).toBe(1);
    expect(target(fig(0), WANT.calm, 1, true)).toBe(0);
    expect(target(fig(0, 'watch', 'film'), WANT.film, 0, false)).toBe(1);
    expect(target(fig(0, 'film'), WANT.film, 1, false)).toBe(0);
  });

  it('picks a stable roster per track', () => {
    expect(rosterFor(1, 'a')).toBe(0);
    expect(rosterFor(2, 'a', '1')).toBe(1);
    expect(rosterFor(3, 'marina-night')).toBe(rosterFor(3, 'marina-night'));
    expect(new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((t) => rosterFor(2, t))).size).toBe(2);
  });

  it('keeps identity and shirt when a paired person stands', () => {
    const figs = [fig(0), { ...fig(1, 'watch', 'cheer', 'sit'), person: 'a', stands: true }, { ...fig(2), person: 'a', stands: true }];
    const c = new Casting(figs);
    expect(c.choose(1, BODY.adult, false, 'fan', 0, 0, 0).fig).toBe(0);
    const sat = c.choose(2, BODY.adult, true, 'fan', 1, 0, 0);
    expect(c.swap(sat)).toEqual({ ...sat, fig: 2 });
    expect(c.swap(c.swap(sat)!)).toEqual(sat);
    expect(c.choose(3, BODY.adult, false, 'risen', 20, 0, 0).fig).toBe(2);
    expect(c.swap({ fig: 0, col: -1, gain: [0, 0, 0] })).toBeNull();
  });

  it('keeps copies of one person apart', () => {
    const figs = Array.from({ length: 30 }, (_, i) => fig(i, i < 4 ? 'lean' : i < 8 ? 'film' : 'watch'));
    figs.push(fig(30, 'watch', 'cheer', 'sit'));
    const c = new Casting(figs), got: { x: number; z: number; f: number }[] = [];
    for (let k = 0; k < 60; k++) {
      const x = (k % 20) * 0.7, z = Math.floor(k / 20) * 0.8;
      const ch = c.choose(k + 1, BODY.adult, false, k % 5 === 0 ? 'rail' : k % 7 === 0 ? 'film' : 'fan', x, z, 0);
      expect(figs[ch.fig]!.kind).toBe('stand');
      if (k % 5) expect(figs[ch.fig]!.calm).not.toBe('lean');
      for (const g of got) if (g.f === ch.fig) expect(Math.hypot(g.x - x, g.z - z)).toBeGreaterThan(3);
      got.push({ x, z, f: ch.fig });
    }
    expect(c.choose(99, BODY.adult, true, 'fan', 0, 0, 0).fig).toBe(30);
  });
});
