import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/river-run/track';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { Route, Site } from '../../../lookdev/stretch/dress/site';
import { crest } from '../../../roads/iterate/canal-fit/layout';
import { Edge, Fit } from '../../../roads/iterate/canal-fit/site';
import { KERB, edgeY, lowCrest } from './crest';
import { BUILDS, modeOf } from './flag';
import { holder, join } from './live';
import { Turn, turnEdge, turnSign } from './turn';

const t = trackOf(def)!;
const fit = (lay: (f: Fit) => void) => {
  const f = new Fit(new Edge(t, 183, 260), {}, false, { ground: () => 4, solid: () => false, taken: () => false, trunk: () => false }, 'full', 'x');
  lay(f);
  return f;
};

describe('southbridge-crest', () => {
  it('is on by default and off with 0', () => {
    expect(modeOf(null)).toBe(BUILDS[0]);
    expect(modeOf('0')).toBeNull();
    expect(modeOf('dev')).toBe('dev');
  });

  it('brings the crossing down to the deck and keeps its onlookers', () => {
    const a = fit(crest), b = fit(lowCrest);
    expect(b.spots.length).toBeGreaterThan(a.spots.length * 0.8);
    expect(b.beds.length).toBe(a.beds.length);
    for (const s of b.spots) expect(s.y - edgeY(b, s.side)(s.s)).toBeLessThan(KERB + 0.2);
    expect(Math.max(...a.spots.map((s) => s.y))).toBeGreaterThan(Math.max(...b.spots.map((s) => s.y)) + 0.5);
  });

  it('keeps the crossing out of the road', () => {
    const b = fit(lowCrest).pen.b;
    let bad = 0;
    for (let i = 0; i < b.n * STRIDE; i += STRIDE * 3) {
      const l = t.locateOn(0, b.a[i]!, b.a[i + 1]!, b.a[i + 2]!, 215), h = b.a[i + 1]! - l.y;
      if (Math.abs(l.offset) < l.halfWidth - 0.3 && h > 0.1 && h < 4) bad++;
    }
    expect(bad).toBe(0);
  });

  it('draws a lighter edge at the turn', () => {
    const site = new Site(new Route(t, 246, 540), {}, false), T = new Turn('dev', site);
    T.aside(250, () => site.blob(site.route.face(250, 1, 0), 0, 0, 1, 1));
    expect(site.shade.b.tris).toBe(0);
    expect(T.sets.get(null)!.shade.b.tris).toBeGreaterThan(0);
    turnEdge(site, T, 250, 2.5, 1, 0.17); turnSign(site, T, 280, 0);
    expect(T.sets.get('kerb')!.g.b.tris).toBeGreaterThan(0);
  });

  it('switches every host together', () => {
    const root = new THREE.Group(), h = holder(root, 'a'), seen: unknown[] = [];
    h.of(null); h.of('kerb');
    const off = [join('dev', h.show), join('dev', (k) => seen.push(k))];
    const sw = (globalThis as any).__southbridgeCrest;
    sw.set(false);
    expect(root.children.map((c) => c.visible)).toEqual([true, false]);
    sw.set(true);
    expect(seen).toEqual(['kerb', null, 'kerb']);
    off.forEach((f) => f());
    expect((globalThis as any).__southbridgeCrest).toBeUndefined();
  });
});
