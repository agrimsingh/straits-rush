import { describe, expect, it } from 'vitest';
import { coursePhotos, setCourses } from '../../brand/courseArt';
import type { TrackInfo } from '../../core/catalog';
import { autoViews, frameScore, readViews, type Route } from './viewpoints';

const ring = (loop = true): Route => ({
  length: 1885, loop, start: 0, end: 1885,
  points: Array.from({ length: 200 }, (_, i) => { const a = (i / 200) * Math.PI * 2; return { s: (i / 200) * 1885, pos: { x: Math.cos(a) * 300, y: 4, z: Math.sin(a) * 300 }, halfWidth: 9, kind: 'road' }; }),
});

describe('course viewpoints', () => {
  it('prefers a hero shot over start and overview shots', () => {
    const v = readViews([{ id: 'start', pos: [300, 10, 0], target: [300, 4, 80] }, { id: 'overview', pos: [0, 500, 600], target: [0, 0, 0] }, { id: 'hero', eye: [300, 9, -20], at: [290, 5, 60] }, { id: 'bad' }], 'guide', ring());
    expect(v.map((x) => x.id)).toEqual(['hero', 'start', 'overview']);
  });
  it('finds spread-out views on unknown routes, favouring the signature section', () => {
    const v = autoViews(ring(), [{ name: 'Key', tag: 'signature', s0: 800, s1: 1100 }]);
    expect(v).toHaveLength(3);
    expect(v[0].label).toBe('Key');
    expect(v[0].pos.y).toBeGreaterThan(8);
    expect(autoViews(ring(false)).length).toBeGreaterThan(0);
  });
  it('scores a detailed frame above a black one', () => {
    const flat = new Uint8Array(16 * 16 * 4), busy = flat.map((_, i) => ((i >> 2) % 3 ? 150 : 60));
    expect(frameScore(busy, 16, 16)).toBeGreaterThan(frameScore(flat, 16, 16));
  });
});

describe('course previews', () => {
  const t = (params: object = {}, version = '1') => ({ id: 'a', version, def: { params } }) as unknown as TrackInfo;
  it('orders explicit, captured and missing previews', () => {
    setCourses({ courses: { a: { id: 'a', version: '1', hero: 'a.webp', thumb: 'a.t.webp' } } });
    expect(coursePhotos(t(), true)[0]).toMatchObject({ src: '/__cursor/assets/ui/courses/a.webp', low: '/__cursor/assets/ui/courses/a.t.webp', stale: false });
    expect(coursePhotos(t({}, '2'), false)[0]).toMatchObject({ src: '/__cursor/assets/ui/courses/a.t.webp', stale: true });
    expect(coursePhotos(t({ preview: '/x.png' }), true)[0].src).toBe('/x.png');
    setCourses(null);
    expect(coursePhotos(t(), true)).toEqual([]);
  });
});
