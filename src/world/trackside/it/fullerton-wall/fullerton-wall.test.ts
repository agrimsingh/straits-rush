import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { layout } from '../causeway-c/layout';
import { BUILDS, WALL, modeOf } from './flag';

const t = trackOf(def)!;
const w = t.data.wallRides.find((q) => q.id === WALL)!;

describe('fullerton-wall', () => {
  it('is on by default and off with 0', () => {
    expect(modeOf(null)).toBe(BUILDS[0]);
    expect(modeOf('0')).toBeNull();
    expect(modeOf('dev')).toBe('dev');
    for (const b of BUILDS) expect(modeOf(b)).toBe(b);
  });

  it.each(BUILDS)('%s glazes the whole wall and stays out of the road', (b) => {
    const groups = layout(t, 'terrace', false, undefined, null, b);
    expect(groups.filter((g) => g.panes).map((g) => g.id)).toEqual([WALL]);
    const { Y, panes } = groups.find((g) => g.id === WALL)!;
    const p = panes!.pos.a, mid = (w.s0 + w.s1) / 2;
    let lo = Infinity, hi = -Infinity, top = 0;
    for (let i = 0; i < panes!.count * 3; i += 3) {
      const l = t.locateOn(0, p[i]!, p[i + 1]!, p[i + 2]!, mid);
      lo = Math.min(lo, l.s); hi = Math.max(hi, l.s); top = Math.max(top, p[i + 1]! - l.y);
      expect(l.offset * w.side).toBeGreaterThan(l.halfWidth - 0.4);
    }
    expect(hi - lo).toBeGreaterThan(w.s1 - w.s0 - 2);
    expect(top).toBeGreaterThan(w.height - 0.7);
    Y.bake();
    const a = Y.g.b.a;
    let bad = 0;
    for (let i = 0; i < Y.g.b.n * STRIDE; i += STRIDE) {
      if (!Number.isFinite(a[i]! + a[i + 1]! + a[i + 2]! + a[i + 16]!)) { bad++; continue; }
      const l = t.locateOn(0, a[i]!, a[i + 1]!, a[i + 2]!, mid), h = a[i + 1]! - l.y;
      if (Math.abs(l.offset) < l.halfWidth - 0.4 && h > -0.5 && h < 6.5) bad++;
    }
    expect(bad).toBe(0);
  });
});
