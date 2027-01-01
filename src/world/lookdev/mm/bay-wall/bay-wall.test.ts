import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { layout } from '../../../trackside/it/causeway-c/layout';
import { STRIDE } from '../../stretch/dress/geo';
import { BANK, REACH } from './cues';
import { WALL, cuesOf, modeOf } from './flag';

const t = trackOf(def)!;
const w = t.data.wallRides.find((q) => q.id === WALL)!;
const mid = (w.s0 + w.s1) / 2;
const groups = layout(t, 'gallery', false, undefined, 'lower', null, 'dev');
const group = groups.find((g) => g.id === WALL)!;

describe('bay-wall', () => {
  it('is on by default and off with 0', () => {
    expect(modeOf(null)).toBe('on');
    expect(modeOf('0')).toBeNull();
    expect(modeOf('dev')).toBe('dev');
  });

  it('opens only its own wall and keeps every spectator', () => {
    expect(groups.filter((g) => g.bodies).map((g) => g.id)).toEqual([WALL]);
    const before = layout(t, 'gallery', false, undefined, 'lower').find((g) => g.id === WALL)!;
    expect(before.bodies).toBeUndefined();
    expect(group.Y.fans.length).toBeGreaterThan(20);
    expect(group.Y.fans).toEqual(before.Y.fans);
    expect(group.Y.crew).toEqual(before.Y.crew);
    expect(group.Y.g.b.tris + group.bodies!.solid.Y.g.b.tris).toBe(before.Y.g.b.tris);
  });

  it('carries riding cues by default and drops them with 0', () => {
    expect(cuesOf(null)).toBe('cued');
    expect(cuesOf('0')).toBe('plain');
    expect(cuesOf('dev')).toBe('dev');
    expect(group.bodies!.cues).toBe('cued');
    expect(group.bodies!.others.map(([c]) => c)).toEqual(['plain']);
  });

  it.each([[group.bodies!.cues, group.bodies!.open] as const, ...group.bodies!.others])('%s spans the wall and stays out of the road', (_, { Y, panes }) => {
    const p = panes!.pos.a;
    let lo = Infinity, hi = -Infinity, top = 0;
    for (let i = 0; i < panes!.count * 3; i += 3) {
      const l = t.locateOn(0, p[i]!, p[i + 1]!, p[i + 2]!, mid);
      lo = Math.min(lo, l.s); hi = Math.max(hi, l.s); top = Math.max(top, p[i + 1]! - l.y);
    }
    expect(hi - lo).toBeGreaterThan(w.s1 - w.s0 - 1);
    expect(top).toBeGreaterThan(w.height - 0.5);
    Y.bake();
    const a = Y.g.b.a;
    let bad = 0;
    for (let i = 0; i < Y.g.b.n * STRIDE; i += STRIDE) {
      if (!Number.isFinite(a[i]! + a[i + 1]! + a[i + 2]! + a[i + 16]!)) { bad++; continue; }
      const l = t.locateOn(0, a[i]!, a[i + 1]!, a[i + 2]!, mid), h = a[i + 1]! - l.y;
      // Only the low bank may reach further out.
      const room = h < BANK / 2 ? REACH + 0.05 : 0.4;
      if (Math.abs(l.offset) < l.halfWidth - room && h > -0.5 && h < 6.5) bad++;
    }
    expect(bad).toBe(0);
  });
});
