import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/chinatown-sprint/track';
import { STRIDE } from '../../stretch/dress/geo';
import { Route, Site } from '../../stretch/dress/site';
import { S0, S1 } from './plan';
import { buildStreet } from './street';

describe('robinson stretch', () => {
  const t = trackOf(def)!, R = new Route(t, S0, S1), site = new Site(R, {}, false);
  const D = buildStreet(site, { free: () => 5, room: () => 5, front: (s, side) => ({ f: R.face(s, side, 5), w: 8 }), wall: { s0: 1915, s1: 1962, h: 7 }, ramp: null });

  it('keeps a crowd of spectators behind the barriers', () => {
    expect(D.fans.length).toBeGreaterThan(400);
    for (const f of D.fans) expect(R.loc(f.pos.x, f.pos.z).outside).toBeGreaterThan(0.5);
  });

  it('leaves headroom over the carriageway', () => {
    let low = 0;
    for (const { g } of site.chunks.values()) for (let i = 0; i < g.b.n * STRIDE; i += STRIDE * 7) {
      const a = g.b.a, l = R.loc(a[i], a[i + 2]);
      if (Math.abs(l.offset) < l.halfWidth - 0.5 && a[i + 1] - l.y < 4) low++;
    }
    expect(low).toBe(0);
  });
});
