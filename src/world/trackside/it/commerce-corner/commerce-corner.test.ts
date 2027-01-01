import { describe, expect, it } from 'vitest';
import { clearanceMask, trackOf } from '../../../../sim/track';
import def from '../../../../tracks/skyline-glide/track';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { Corner, type Ground } from '../corners/layout';
import { Yard } from '../corners/parts';
import { ROUTES } from '../corners/sites';
import { LOOKS, lookOf } from './flag';
import { lowCommerce } from './low';

const q = (s: string) => new URLSearchParams(s);
const t = trackOf(def)!, site = ROUTES['skyline-glide']!.sites.find((s) => s.id === 'commerce')!;
const c = t.data.corners.find((k) => k.path === 0 && site.at > k.s0 && site.at < k.s1)!, mask = clearanceMask(t);
const G: Ground = { solid: () => false, off: (x, z) => mask.distance(x, z, 6), y: (_x, _z, y) => y, trunk: () => 99, cue: () => false };
const lay = (fn: (C: Corner) => void) => {
  const Y = new Yard({}, false, 700, c.dir > 0, site.k), C = new Corner(t, Y, G, c.s0, c.s1, -c.dir, 't0');
  fn(C);
  const y = t.sampleAt(0, site.at).pos.y; let top = 0;
  for (let i = 0; i < Y.g.b.n; i++) top = Math.max(top, Y.g.b.a[i * STRIDE + 1]! - y);
  return { fans: Y.people.length, top };
};

describe('commerce-corner', () => {
  it('reads its switch', () => {
    expect(lookOf(q(''))).toBe(LOOKS[0]);
    expect(lookOf(q('it.commerce-corner=drop'))).toBe('drop');
    expect(lookOf(q('it.commerce-corner=dev'))).toBe('dev');
    expect(lookOf(q('it.commerce-corner=0'))).toBeNull();
    expect(lookOf(q('it.corners=rigs'))).toBeNull();
  });

  it('lowers the corner and keeps most of its crowd', () => {
    const was = lay((C) => site.lay(C, 'stands'));
    for (const l of ['bank', 'steps', 'half'] as const) {
      const now = lay((C) => lowCommerce(C, l));
      expect(now.top).toBeLessThan(was.top * 0.6);
      expect(now.fans).toBeGreaterThan(was.fans * 0.6);
    }
    expect(lay((C) => lowCommerce(C, 'drop')).fans).toBe(0);
  });
});
