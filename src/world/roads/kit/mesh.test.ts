import { describe, expect, it } from 'vitest';
import { cumulative, frames, frameAt, project } from './geom';
import { MeshBuilder, type MeshData } from './mesh';

/** Every triangle's winding must agree with its vertex normal. */
function agree(m: MeshData) {
  const P = (i: number) => [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]];
  expect(m.index.length).toBeGreaterThan(0);
  for (let t = 0; t < m.index.length; t += 3) {
    const [a, b, c] = [P(m.index[t]), P(m.index[t + 1]), P(m.index[t + 2])];
    const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const k = m.index[t] * 3;
    expect(n[0] * m.normal[k] + n[1] * m.normal[k + 1] + n[2] * m.normal[k + 2]).toBeGreaterThan(0);
  }
  return m;
}
const make = (f: (m: MeshBuilder) => void) => { const m = new MeshBuilder(); f(m); return agree(m.build()); };

describe('roads kit', () => {
  it('winds primitives outward', () => {
    make((m) => m.place(3, 1, 2, 0.7).box(0, 0, 0, 1, 2, 3, true));
    make((m) => m.cyl(0, 0, 0, 0.5, 0.3, 2));
    make((m) => m.tube([0, 0, 0], [1, 0.2, 3], 0.2, 0.2, 8, true));
    const p = [0, 0, 0, 10, 1, 0, 20, 1, 5];
    const s = make((m) => m.sweep(frames(p, cumulative(p)), [[-2, 0], [2, 0]]));
    expect(s.normal[1]).toBeCloseTo(1);
    const up = make((m) => m.poly([0, 0, 10, 0, 10, 10, 0, 10], 0));
    expect(up.normal[1]).toBe(1);
    const pr = make((m) => m.prism([0, 0, 10, 0, 10, 10, 0, 10], 0, 2, false));
    expect(pr.normal[2]).toBe(-1);
    make((m) => m.prism([0, 0, 0, 10, 10, 10, 10, 0], 0, 2));
  });
  it('measures lateral offsets positive to the left', () => {
    const p = [0, 0, 0, 0, 0, -10], c = cumulative(p);
    expect(project(p, c, -2, -5)).toMatchObject({ s: 5, lat: 2 });
    expect(frameAt(p, c, 5).z).toBe(-5);
    expect(frames(p, c, 0, 10, 3).length).toBe(5);
  });
});
