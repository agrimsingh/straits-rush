import { expect, it } from 'vitest';
import { CLIP, CrowdBuffer } from '../../../world/crowds/shared/contract';
import { Relief, SHUT } from '../pedfit/relief';
import { MeasuredField } from './field';
import { Visitors, type Visitor } from './visitors';

/** 20 x 20 m of 0.2 m cells, each so many centimetres above the crowd's floor at 4 m. */
function ground(f: (x: number, z: number) => number) {
  const T = 20, N = 5, q = new Uint8Array(100 * 100), head = new Uint16Array(N * N * 4), index = new Int32Array(N * N);
  for (let t = 0; t < N * N; t++) { index[t] = t; head.set([500, 600, 600, 1], t * 4); }
  for (let j = 0; j < 100; j++) for (let i = 0; i < 100; i++) {
    const v = f((i + 0.5) * 0.2, (j + 0.5) * 0.2), t = Math.floor(j / T) * N + Math.floor(i / T);
    q[t * T * T + (j % T) * T + (i % T)] = v === SHUT ? SHUT : 101 + v;
  }
  return new Relief({ cell: 0.2, tile: T, datum: -2, at: 0, count: N * N, areas: [{ id: 'a', x: 0, z: 0, w: N, d: N }] }, index, head, q);
}
const R = ground((x, z) => (x > 9 && x < 11 && z > 9 && z < 11 ? SHUT : z < 5 ? 30 : 0));
const visitor = (x: number, z: number, still = true, role = 'gaze'): Visitor => ({ still, x, y: 4, z, yaw: 0, role });
function crowd(...at: [number, number][]) {
  const b = new CrowdBuffer(8);
  at.forEach(([x, z], k) => { const i = b.add(k + 1, k); b.x[i] = x; b.y[i] = 4; b.z[i] = z; b.speed[i] = 1.2; b.clip[i] = CLIP.walk; });
  return b;
}
const none = new CrowdBuffer(1), order = Int32Array.from([0, 1, 2]);

it('stands visitors on steps and out of planters, guests too', () => {
  const V = new Visitors(R), a = visitor(3, 3), b = visitor(10, 10), g = visitor(10.2, 10.6);
  b.with = [g];
  V.apply(crowd([3, 3], [10, 10]), order, 2, none, new Map([[1, a], [2, b]]), [], 0, 0, 0);
  expect(a.y).toBeCloseTo(4.3);
  for (const p of [b, g]) expect(R.open(p.x, p.z)).toBe(true);
  expect(Math.hypot(b.x - g.x, b.z - g.z)).toBeGreaterThan(0.6);
});

it('walks visitors round a planter and gives the buffer back', () => {
  const V = new Visitors(R), b = crowd([10, 18]), people = new Map([[1, visitor(10, 18, false, 'walk')]]);
  for (let k = 0; k < 360; k++) {
    const z = 18 - k * 0.04; b.z[0] = z;
    V.apply(b, order, 1, none, people, [], 0, 0, k / 30);
    expect(R.open(b.x[0]!, b.z[0]!)).toBe(true);
    V.restore();
    expect(b.x[0]).toBe(10); expect(b.y[0]).toBe(4);
  }
  V.apply(b, order, 1, none, people, [], 0, 0, 12);
  expect(b.y[0]).toBeCloseTo(4.3, 1);
  V.restore();
  // Someone who stops stays where they were.
  const p = visitor(10, b.z[0]!);
  people.set(1, p);
  V.apply(b, order, 1, none, people, [], 0, 0, 12.03);
  expect(p.y).toBeCloseTo(4.3, 1);
});

it('answers for nightwalk from the measured ground and falls back elsewhere', () => {
  const F = new MeasuredField(R);
  F.reset(10, 4, 10);
  expect(F.at(3, 4, 3)).toBeCloseTo(4.3);
  expect(F.at(10, 4, 10)).toBeNaN();
  expect(F.feet(10, 4, 10)).toBe(4);
  expect(F.open(10, 4, 10)).toBe(false);
  expect(F.clear(3, 4.3, 3)).toBe(true);
  expect(F.level(3, 4, 5)).toBe(false);
  expect(F.at(30, 4, 3)).toBe(4);
  expect(F.open(30, 4, 3)).toBe(true);
});
