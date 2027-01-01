import { describe, expect, it } from 'vitest';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import { treePit } from './hero';
import { chamfer, Chunks, circle, disc, extrude, lathe, masonry, Track } from './hero-kit';
import { H } from './hero-surf';

/** Each triangle's winding normal, shading normal and centre. */
function tris(m: MeshData) {
  const out: { n: number[]; s: number[]; c: number[] }[] = [];
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => Array.from(m.position.subarray(m.index[i + k] * 3, m.index[i + k] * 3 + 3)));
    const u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-9) continue;
    out.push({ n, s: Array.from(m.normal.subarray(m.index[i] * 3, m.index[i] * 3 + 3)), c: a.map((w, k) => (w + b[k] + c[k]) / 3) });
  }
  return out;
}
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('hero ground', () => {
  it('winds extrusions, lathes and discs outward', () => {
    const b = new MeshBuilder();
    extrude(b, new Track([0, 0, 4, 0]), 0, 4, chamfer(-0.5, 0.5, 0, 1));
    for (const t of tris(b.build())) expect(dot(t.n, [t.c[0] - 2, t.c[1] - 0.4, t.c[2]])).toBeGreaterThan(0);
    const l = new MeshBuilder();
    lathe(l, 0, 0, 0, [[1, 0], [1, 1], [0.5, 1.5]]); disc(l, 0, 2, 0, 1);
    for (const t of tris(l.build())) expect(dot(t.n, t.s)).toBeGreaterThan(0);
  });

  it('faces masonry away from its backing', () => {
    const b = new MeshBuilder(), T = new Track(circle(0, 0, 5, 4), true);
    masonry(b, T, 0, T.cum[1], 0, -1, 0, 0.9, { id: H.ashlar });
    for (const t of tris(b.build())) expect(dot(t.n, [t.c[0], 0, t.c[2]])).toBeGreaterThan(0);
  });

  it('keeps a tree pit within the clutter budget', () => {
    const b = new MeshBuilder(); treePit(b);
    expect(b.triCount).toBeLessThanOrEqual(600);
  });

  it('groups work by chunk', () => {
    const C = new Chunks(true);
    for (const x of [1, 20, 100]) C.add(x, 5, (m, cheap) => disc(m, x, 0, 5, 1, cheap ? 4 : 12));
    expect(C.map.size).toBe(2);
    expect([...C.map.values()][0].near.triCount).toBe(24);
  });
});
