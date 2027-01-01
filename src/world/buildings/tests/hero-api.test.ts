import { expect, it } from 'vitest';
import { orient } from '../core/geom';
import { HeroMesh, SIDES, frameOn } from '../hero/api';

it('winds hero geometry to face along its normals', () => {
  const m = new HeroMesh(), ring = orient([[0, 0], [10, 0], [10, 10], [0, 10]]), f = frameOn(ring[0], ring[1]);
  m.box(f, 0, 0, 0, 2, 2, 1, SIDES.all); m.reveal(f, 3, 0, 5, 2, -1, 0); m.prism(ring, 0, 5, true, true); m.cyl(0, 0, 1, 0, 3);
  m.pane(f, 0, 0, 1, 1, 0, { room: 'office', lit: 1 });
  const P = (i: number) => m.pos.slice(i * 3, i * 3 + 3);
  for (let k = 0; k < m.idx.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => P(m.idx[k + j])), u = b.map((v, j) => v - a[j]), v = c.map((w, j) => w - a[j]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], i = m.idx[k] * 3;
    expect(n[0] * m.nrm[i] + n[1] * m.nrm[i + 1] + n[2] * m.nrm[i + 2]).toBeGreaterThan(0);
  }
  expect((f.o[0] - 5) * f.n[0] + (f.o[1] - 5) * f.n[1]).toBeGreaterThan(0);
});
