import { describe, expect, it } from 'vitest';
import { clearanceMask, makeLoc, trackOf } from '../../sim/track';
import { eventDressing, owned } from './event';
import { extras, lightUp, midAutumn } from './festive';
import { Mesh } from './kit';
import { smithStreet } from './smith';
import type { Site } from './street';
import def from './track';

describe('chinatown-sprint dressing', () => {
  const t = trackOf(def)!, mask = clearanceMask(t), loc = makeLoc();
  /** Vertices inside the driving corridor below its 6 m headroom. */
  const intruders = (g: Mesh) => {
    let n = 0;
    for (let i = 0; i < g.pos.length; i += 9) {
      const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      if (mask.distance(x, z, 1) > 0) continue;
      t.locate(x, y, z, null, loc);
      if (loc.outside <= 0 && y - loc.y < 5.9) n++;
    }
    return n;
  };

  for (const rich of [false, true]) {
    it(`keeps lanterns and event dressing out of the corridor (${rich ? 'high' : 'medium'})`, () => {
      const site: Site = { rich, occupied: () => false, ground: (_x, _z, y) => y, people: [] };
      const x = extras(), g = new Mesh();
      midAutumn(g, t, site, x); lightUp(g, t, site, x);
      const ev = eventDressing(() => g, t, site, x, () => false);
      expect(x.count.midAutumnLanterns).toBeGreaterThan(200);
      expect(x.count.lightUpRows).toBeGreaterThan(8);
      expect(intruders(g)).toBe(0);
      const fans = ev.crowds.flatMap((c) => c.spots);
      expect(fans.length).toBeGreaterThan(100);
      expect(fans.filter((f) => owned(t.locateOn(0, f.pos.x, f.pos.y, f.pos.z).s))).toHaveLength(0);
    }, 30000);
    it(`fills Smith Street and keeps the corridor clear (${rich ? 'high' : 'medium'})`, () => {
      const site: Site = { rich, occupied: () => false, ground: (_x, _z, y) => y, people: [] };
      const x = extras(), g = new Mesh();
      const fans = smithStreet(g, t, null, new Set(), new Set(), site, x, new Mesh());
      expect(x.count.smithCanopy).toBe(1);
      expect(x.count.smithTables).toBeGreaterThan(3);
      expect(x.count.foodCarts).toBeGreaterThan(6);
      expect(fans.length).toBeGreaterThan(20);
      expect(intruders(g)).toBe(0);
    }, 30000);
  }

  it('leaves lanterns and street life to the authored stretch', () => {
    const x = extras(), g = new Mesh(), site: Site = { rich: false, occupied: () => false, ground: (_x, _z, y) => y, skip: [690, 975] };
    midAutumn(g, t, site, x);
    const fans = smithStreet(g, t, null, new Set(), new Set(), site, x, g);
    expect(g.tris + x.lights.length + x.fixtures.length + fans.length).toBe(0);
  });
});

