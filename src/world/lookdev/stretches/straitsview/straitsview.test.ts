import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/skyline-glide/track';
import { STRIDE } from '../../stretch/dress/geo';
import { Route, Site } from '../../stretch/dress/site';
import { LightField } from './foliage';
import { FADE, R0, R1, buildStreet, underRoad } from './street';

const KEY: [number, number, number] = [-0.674, 0.616, 0.408];

describe('straitsview stretch', () => {
  const t = trackOf(def)!, R = new Route(t, R0, R1), site = new Site(R, {}, false);
  const w = t.data.wallRides.find((q) => q.id === 'plaza-wall')!;
  const D = buildStreet(site, {
    free: () => 8, ground: () => 4, busy: () => false,
    walled: (s, side) => t.data.walls.some((q) => q.path === 0 && q.side === side && s >= q.s0 && s <= q.s1),
    wall: { s0: w.s0, s1: w.s1, h: w.height }, ramp: null,
  });

  it('keeps trunks and spectators off the carriageway', () => {
    expect(D.trees.length).toBeGreaterThan(15);
    expect(D.fans.length).toBeGreaterThan(60);
    for (const q of D.trees) expect(R.loc(q.pos[0], q.pos[2]).outside).toBeGreaterThan(1);
    for (const f of D.fans) expect(R.loc(f.pos.x, f.pos.z).outside).toBeGreaterThan(0.5);
  });

  it('leaves headroom over the carriageway', () => {
    let low = 0;
    for (const { g } of site.chunks.values()) for (let i = 0; i < g.b.n * STRIDE; i += STRIDE * 7) {
      const a = g.b.a, l = R.loc(a[i]!, a[i + 2]!, 4020);
      if (Math.abs(l.offset) < l.halfWidth - 1.2 && a[i + 1]! - l.y < 4) low++;
    }
    expect(low).toBe(0);
  });

  it('retires the track road only where the new surface covers it', () => {
    const cut = (s: number, d: number) => { const p = R.p(s, d); return underRoad(R.loc(p[0], p[2], 4020), p[1]); };
    expect(cut(4055, 0)).toBe(true);
    expect(cut(4055, R.hw(4055) - 0.2)).toBe(true);
    expect(cut(4055, R.hw(4055) + 1)).toBe(false);
    expect(cut(R1 - FADE + 1, 0)).toBe(false);
  });

  it('shades the ground under a crown', () => {
    const f = new LightField(D.trees, KEY, () => [1, 1]), c = D.trees[0]!.clumps;
    const k = (c[1]! - 4.5) / KEY[1];
    expect(f.sunAt(c[0]! - KEY[0] * k, 4.5, c[2]! - KEY[2] * k)).toBeLessThan(0.9);
  });
});
