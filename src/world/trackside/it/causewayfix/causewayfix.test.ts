import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { corridors } from '../causeway-c/corridor';
import { layout } from '../causeway-c/layout';
import type { Yard } from '../causeway-c/pen';
import { ledgeWall } from './edges';
import { fate, fixOf } from './plan';

const t = trackOf(def)!;

/** Tallest point above the road on one side of a stretch. */
function tallest(Y: Yard, s0: number, s1: number, side: number) {
  let top = -Infinity;
  const a = Y.g.b.a;
  for (let i = 0; i < Y.g.b.n * STRIDE; i += STRIDE * 3) {
    const l = t.locateOn(0, a[i]!, a[i + 1]!, a[i + 2]!, (s0 + s1) / 2);
    if (l.s > s0 && l.s < s1 && l.offset * side > l.halfWidth) top = Math.max(top, a[i + 1]! - l.y);
  }
  return top;
}

describe('causeway sightlines', () => {
  it('reads its switch', () => {
    expect(fixOf('0')).toBeNull();
    expect(fixOf(null)).toBe('open');
    expect(fate(null, 1450, -1)).toBe('keep');
  });
  it('lowers the compounds on the bay side of the causeway and keeps their crowd', () => {
    const before = layout(t, 'gallery', false), after = layout(t, 'gallery', false, undefined, 'open');
    expect(tallest(before[0]!.Y, 1430, 1530, -1)).toBeGreaterThan(4);
    expect(tallest(after[0]!.Y, 1430, 1530, -1)).toBeLessThan(2.5);
    expect(after[0]!.Y.seating.filter((b) => b.s0 > 1455).length).toBeGreaterThan(6);
    expect(after.find((g) => g.id === 'plaza-in')!.Y.g.b.n).toBe(before.find((g) => g.id === 'plaza-in')!.Y.g.b.n);
  });
  it('keeps the terraces off the Sky Ledge', () => {
    const pi = t.data.paths.findIndex((p) => p.id === 'sky-ledge'), Y = layout(t, 'gallery', false, undefined, 'open')[0]!.Y;
    for (const b of Y.seating) for (const r of b.rows) for (const p of r.points) {
      const l = t.locateOn(pi, p.x, p.y, p.z);
      expect(Math.abs(l.offset)).toBeGreaterThan(l.halfWidth);
    }
  });
  it('draws the wall outside the Sky Ledge along a collision wall joined to the main road', () => {
    const w = ledgeWall(t)!;
    expect(w.s0).toBeLessThan(1);
    expect(w.s1).toBeGreaterThan(t.data.paths[w.path]!.length - 3);
    const main = t.data.walls.filter((q) => q.path === 0 && q.side < 0).flatMap((q) => [q.points[0]!, q.points[q.points.length - 1]!]);
    for (const p of [w.points[0]!, w.points[w.points.length - 1]!]) expect(Math.min(...main.map((q) => Math.hypot(q.x - p.x, q.z - p.z)))).toBeLessThan(0.1);
    const { a, n } = layout(t, 'gallery', false, undefined, 'open')[0]!.Y.g.b, drawn = new Set<number>();
    for (let i = 0; i < n * STRIDE; i += STRIDE) {
      const l = t.locateOn(w.path, a[i]!, a[i + 1]!, a[i + 2]!), e = -l.offset - l.halfWidth, h = a[i + 1]! - l.y;
      if (e > -0.4 && e < 0.6 && h > 0.8 && h < 1) drawn.add(Math.floor(l.s / 6));
    }
    for (let k = 0; k < Math.floor(w.s1 / 6); k++) expect(drawn.has(k), `wall at ${k * 6} m`).toBe(true);
  });
  it('lowers the stands along Bayfront Bridge', () => {
    const before = layout(t, 'gallery', false).find((g) => g.id === 'bayfront')!, after = layout(t, 'gallery', false, undefined, 'open').find((g) => g.id === 'bayfront')!;
    expect(tallest(before.Y, 3290, 3400, -1)).toBeGreaterThan(3);
    expect(tallest(after.Y, 3290, 3400, -1)).toBeLessThan(2.5);
    expect(after.Y.seating.length).toBeGreaterThan(6);
  });
  it('lowers the stands before the bridge', () => {
    const c = corridors(t, 'gallery', false, undefined, 'open').find((q) => q.id === 'canyon')!;
    expect(c.placed.some((p) => p.startsWith('low@3230'))).toBe(true);
    expect(tallest(c.Y, 3195, 3260, -1)).toBeLessThan(2.5);
  });
});
