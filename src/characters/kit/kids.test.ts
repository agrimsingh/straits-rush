import { describe, expect, it } from 'vitest';
import { BODY } from '../../world/crowds/shared/contract';
import { Casting } from '../trial/r2/cast';
import type { FigureInfo } from '../trial/r2/hooks';
import { kidScale, kidsOn, stature } from './kids';

const fig = (i: number, more: Partial<FigureInfo> = {}): FigureInfo => ({ id: 'f' + i, kind: 'stand', senior: false, sex: 'f', calm: 'watch', hot: 'cheer', n: 4, v: i * 8, top: [0.2, 0.2, 0.2], ...more });

describe('child slot stand-ins', () => {
  it('can be turned off', () => {
    expect(kidsOn(null)).toBe(true);
    expect(kidsOn('0')).toBe(false);
  });

  it('shortens adults within limits', () => {
    for (const h of [1.3, 1.55, 1.7, 1.9]) for (const u of [0, 0.5, 1]) {
      const s = kidScale(u, h);
      expect(s).toBeGreaterThanOrEqual(0.88);
      expect(s).toBeLessThanOrEqual(0.97);
    }
    expect(kidScale(0.5, 1.6) * 1.6).toBeCloseTo(1.5);
    expect(stature(fig(0, { kind: 'sit' }), 1.232)).toBeCloseTo(1.6);
  });

  it('prefers shorter adults and avoids seniors and repeats', () => {
    const figs = [fig(0, { senior: true }), fig(1, { calm: 'lean' }), fig(2), fig(3), fig(4)];
    const c = new Casting(figs);
    c.heights = [1.5, 1.5, 1.55, 1.58, 1.8];
    const a = c.choose(1, BODY.child, false, 'fan', 0, 0, 0).fig, b = c.choose(2, BODY.child, false, 'fan', 0.6, 0, 0).fig;
    expect([a, b].sort()).toEqual([2, 3]);
  });
});
