import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { layout } from '../causeway-b/loop';
import { LOOKS, lookOf, type Look } from './flag';

const q = (s: string) => new URLSearchParams(s);
const t = trackOf(def)!;
const lay = (viaduct: Look | null) => {
  const G = { below: (_x: number, _z: number, y: number) => y, free: () => true, viaduct, verge: { foot: (s: number) => t.pointAt(0, s, 0).y, free: () => 12, post: () => false } };
  const { Y } = layout(t, {}, false, 'open', G).find((p) => p.id === 'flyer')!;
  const at = (x: number, y: number, z: number) => t.locateOn(0, x, y, z, 4285).s, y0 = t.pointAt(0, 4285, 0).y;
  const here = Y.people.filter((p) => at(p.pos.x, p.pos.y, p.pos.z) > 4255);
  let top = 0;
  for (let i = 0; i < Y.g.b.n * STRIDE; i += STRIDE) if (at(Y.g.b.a[i]!, Y.g.b.a[i + 1]!, Y.g.b.a[i + 2]!) > 4255) top = Math.max(top, Y.g.b.a[i + 1]! - y0);
  return { fans: here.length, rest: Y.people.length - here.length, top };
};

describe('viaduct-venues', () => {
  it('reads its switch', () => {
    expect(lookOf(q(''))).toBe(LOOKS[0]);
    expect(lookOf(q('it.viaduct-venues=drop'))).toBe('drop');
    expect(lookOf(q('it.viaduct-venues=dev'))).toBe('dev');
    expect(lookOf(q('it.viaduct-venues=0'))).toBeNull();
    expect(lookOf(q('it.causeway-b=venue'))).toBeNull();
  });

  it('lowers the stands under the viaducts and keeps their crowd', () => {
    const was = lay(null), gone = lay('drop');
    expect(gone.top).toBe(0);
    for (const l of LOOKS.filter((l) => l !== 'drop')) {
      const now = lay(l);
      expect(now.top).toBeLessThan(was.top * 0.5);
      expect(now.fans - gone.fans).toBeGreaterThan((was.fans - gone.fans) * 0.6);
    }
  });
});
