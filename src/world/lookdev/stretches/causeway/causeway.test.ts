import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { Route, Site } from '../../stretch/dress/site';
import { fixtures, irradiance } from './flood';
import { Deck, S0, S1 } from './plan';
import { roadGeometry } from './road';
import { buildWorks } from './works';

const t = trackOf(def)!, D = new Deck(t);

describe('causeway stretch', () => {
  it('lights the whole width of the deck', () => {
    const L = fixtures(D);
    for (const d of [-8, -4, 0, 4, 8]) {
      const e = irradiance(L, 1440, d);
      expect(e).toBeGreaterThan(0.2);
      expect(e).toBeLessThan(4);
    }
  });
  it('follows the banking at the entry', () => {
    const q = t.pointAt(0, 1300, -9);
    expect(D.p(1300, -9)[1]).toBeCloseTo(q.y, 2);
  });
  it('builds an upward-facing deck', () => {
    const g = roadGeometry(D), P = g.attributes.position, I = g.index!;
    const a = I.getX(0), b = I.getX(1), c = I.getX(2);
    const ny = (P.getZ(b) - P.getZ(a)) * (P.getX(c) - P.getX(a)) - (P.getX(b) - P.getX(a)) * (P.getZ(c) - P.getZ(a));
    expect(ny).toBeGreaterThan(0);
  });
  it('keeps furniture off the racing surface', () => {
    const site = new Site(new Route(t, S0, S1), {}, false), W = buildWorks(D, site, true);
    expect(W.glows.length).toBeGreaterThan(30);
    for (const p of site.plants) expect(t.locateOn(0, p.position[0], p.position[1], p.position[2]).outside).toBeGreaterThan(1);
    expect(D.runs.length).toBeGreaterThan(1);
  });
});
