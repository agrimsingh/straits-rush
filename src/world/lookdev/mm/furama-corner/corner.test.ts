import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/river-run/track';
import { Route, Site } from '../../stretch/dress/site';
import { S0, S1 } from '../../stretches/hokien/plan';
import { dressStreet } from '../../stretches/hokien/street';
import { Corner } from './corner';
import { cornerMode } from './flag';

describe('furama corner', () => {
  const R = new Route(trackOf(def)!, S0, S1);
  const build = (on: boolean) => {
    const site = new Site(R, {}, false), plants: string[] = [], c = on ? new Corner(site, () => 0) : null;
    dressStreet(site, { free: () => 10, walk: () => 5, hotel: true, plant: (k, p) => plants.push(`${k}${p.join()}`) }, c);
    return { site, plants, people: c ? c.crowd(site.people) : site.people };
  };
  const base = build(false), now = build(true);

  it('keeps every spectator and the planting', () => {
    expect(now.people.length).toBe(base.people.length);
    expect(now.plants).toEqual(base.plants);
    expect(now.site.lamps.length).toBe(base.site.lamps.length);
    const y0 = R.p(500, 0)[1];
    expect(Math.max(...now.people.map((q) => q.pos.y - y0))).toBeLessThan(2);
  });

  it('leaves the street before the corner alone', () => {
    const early = (l: typeof base.people) => l.filter((q) => R.loc(q.pos.x, q.pos.z, 350).s < 480);
    expect(early(now.people)).toEqual(early(base.people));
  });

  it('can be switched off', () => {
    expect(cornerMode(new URLSearchParams(''))).toBe('on');
    expect(cornerMode(new URLSearchParams('mm.furama-corner=0'))).toBeNull();
    expect(cornerMode(new URLSearchParams('mm.furama-corner=dev'))).toBe('dev');
  });
});
