import { describe, expect, it } from 'vitest';
import { Rng, signedArea } from '../../../core/geom';
import { HeroMesh } from '../../api';
import { SITE } from './index';
import { plan } from './kit';
import { HOTEL, TOWER } from './layout';

const build = (lod: 0 | 1 | 2) => { const m = new HeroMesh(); SITE[0].build({ lod, m, rng: new Rng(1), b: [] }); return m; };

describe('Marina View tower', () => {
  it('closes its footprints with outward faces', () => {
    for (const es of [TOWER, HOTEL]) {
      expect(signedArea(es.map((e) => plan(...e.a)))).toBeGreaterThan(0);
      es.forEach((e, i) => expect(e.b).toEqual(es[(i + 1) % es.length].a));
    }
  });
  it('stays within the skyline budget', () => {
    const [a, b, c] = [build(0), build(1), build(2)];
    for (const m of [a, b, c]) expect(m.pos.every(Number.isFinite)).toBe(true);
    expect(a.tris).toBeLessThan(120000);
    expect(b.tris).toBeLessThan(15000);
    expect(c.tris).toBeLessThan(3000);
  });
});
