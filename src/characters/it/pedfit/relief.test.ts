import { expect, it } from 'vitest';
import { ACTS, type Act } from './acts';
import { footing, Relief, SHUT } from './relief';
import { headingOf, PLACES, placeAt, placeNamed, stage, wrap } from './scenes';
import { Footings } from './spacing';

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

it('stands people on the treads and out of planters', () => {
  // Steps rising toward +x, and a planter.
  const R = ground((x, z) => (z > 14 && z < 16 && x > 4 && x < 6 ? SHUT : x > 10 ? Math.min(90, Math.floor((x - 10) / 0.8) * 15) : 0));
  expect(R.covers(5, 4, 5)).toBe(true);
  expect(R.covers(5, 9, 5)).toBe(false);
  expect(R.covers(25, 4, 5)).toBe(false);
  const f = footing(4);
  R.settle(f, 16, 5, 0.3, () => true);
  expect(f.lift).toBeCloseTo(0.9);
  expect(f.dx).toBe(0);
  R.settle(f, 11.6, 5, 0.3, () => true);
  expect(R.level(11.6 + f.dx, 5 + f.dz)).toBe(true);
  R.settle(f, 5, 15, 0.3, () => true);
  expect(R.open(5 + f.dx, 15 + f.dz)).toBe(true);
});

it('walks people round a planter and up steps', () => {
  const R = ground((x, z) => (x > 9 && x < 11 && z > 9 && z < 11 ? SHUT : z < 5 ? 30 : 0));
  const W = new Footings(R);
  let worst = 0, f = footing(4);
  for (let k = 0; k < 400; k++) {
    const z = 18 - (k * 1.2) / 30;
    W.begin(k / 30); f = W.add(1, 10, 4, z, 0, 1.2, true); W.end();
    expect(R.lift(10 + f.dx, z + f.dz, 4)).not.toBeNaN();
    worst = Math.max(worst, Math.abs(f.dx));
  }
  expect(worst).toBeGreaterThan(1);
  expect(Math.abs(f.dx)).toBeLessThan(0.3);
  expect(f.lift).toBeCloseTo(0.3, 1);
});

it('stages tours and map reading at the later places only', () => {
  const free = () => true;
  const t = stage({ key: 3, x: 0, z: 0, view: 0, n: 6, mood: 'sight', sun: 0, free, more: true })!;
  expect(t.kind).toBe('tour');
  expect(t.roles.length).toBe(6);
  const [g, ...rest] = t.roles;
  expect((ACTS[g!.act] as Act).right).toBe('flag');
  for (const r of rest) expect(Math.abs(wrap(r.yaw - headingOf(g!.x - r.x, g!.z - r.z)))).toBeLessThan(0.3);
  const kinds = (more: boolean) => new Set(Array.from({ length: 200 }, (_, k) => stage({ key: k * 13, x: 0, z: 0, view: 0, n: 2 + (k % 3), mood: 'river', sun: 1, free, more })!.kind));
  expect(kinds(true).has('map')).toBe(true);
  expect(kinds(false).has('map')).toBe(false);
  for (const p of PLACES) if (p.more) { expect(placeNamed(p.id)).toBe(p); expect(placeAt(p.x, p.z)).not.toBe(p); }
});

it('eases someone who stops inside a planter out of it', () => {
  const R = ground((x, z) => (x > 9 && x < 11 && z > 9 && z < 11 ? SHUT : 0)), f = footing(4);
  R.settle(f, 10, 10, 0.5, () => true, false);
  expect(f.dx).toBe(0);
  R.ease(f, 10, 10, 0.1);
  expect(Math.hypot(f.dx, f.dz)).toBeCloseTo(0.1);
  for (let k = 0; k < 30; k++) R.ease(f, 10, 10, 0.1);
  expect(R.open(10 + f.dx, 10 + f.dz)).toBe(true);
});

it('keeps companions on the same side of a planter', () => {
  const R = ground((x) => (x > 8 && x < 12 ? SHUT : 0)), a = footing(4), b = footing(4);
  R.settle(a, 9.6, 10, 0.3, () => true);
  R.settle(b, 10.4, 10, 0.3, () => true, true, a);
  expect(a.dx).toBeLessThan(0);
  expect(b.dx).toBeLessThan(0);
  const W = new Footings(R);
  W.begin(0);
  const w = W.add(1, 9.6, 4, 18, 0, 1.2, true), u = W.add(2, 10.4, 4, 18, 0, 1.2, true);
  W.end();
  expect(w.dx).not.toBe(0);
  expect(u.dx).toBe(w.dx);
});

/** Walks a pair north past `R` and returns how close they came. */
function pair(R: Relief, x: number) {
  const W = new Footings(R);
  let near = 9, most = 0;
  for (let k = 0; k < 360; k++) {
    const z = 18 - (k * 1.2) / 30;
    W.begin(k / 30);
    const a = W.add(1, x, 4, z, 0, 1.2, true), b = W.add(2, x + 0.8, 4, z, 0, 1.2, true);
    W.end();
    for (const f of [a, b]) expect(R.lift(f.x + f.dx, z + f.dz, 4)).not.toBeNaN();
    near = Math.min(near, Math.hypot(a.x + a.dx - b.x - b.dx, a.dz - b.dz));
    most = Math.max(most, Math.abs(a.dx), Math.abs(b.dx));
  }
  expect(most).toBeGreaterThan(0.3);
  return near;
}

it('keeps companions apart on the way round an obstacle', () => {
  // Only one of the two would walk into the planter.
  expect(pair(ground((x, z) => (x > 6 && x < 10.2 && z > 9 && z < 11 ? SHUT : 0)), 10)).toBeGreaterThan(0.6);
  // A gap too narrow for both abreast.
  expect(pair(ground((x, z) => (z > 9 && z < 11 && (x < 10.6 || x > 11.6) ? SHUT : 0)), 10)).toBeGreaterThan(0.5);
});

it('walks round someone who stepped out of a planter', () => {
  const R = ground((x, z) => (x > 8 && x < 10 && z > 9 && z < 11 ? SHUT : 0)), W = new Footings(R);
  let near = 9;
  for (let k = 0; k < 300; k++) {
    W.begin(k / 30);
    const s = W.add(1, 9.8, 4, 10, 0, 0, false), w = W.add(2, 10.4, 4, 16 - k * 0.04, 0, 1.2, true);
    W.end();
    expect(s.dx).toBeGreaterThan(0.2);
    near = Math.min(near, Math.hypot(s.x + s.dx - w.x - w.dx, s.z + s.dz - w.z - w.dz));
  }
  expect(near).toBeGreaterThan(0.45);
});

it('lowers feet onto ground drawn below the crowd and ignores small differences', () => {
  const R = ground((x) => (x < 5 ? -40 : x < 10 ? -5 : 30)), f = footing(4);
  R.settle(f, 2, 5, 0.3, () => true);
  expect(f.lift).toBeCloseTo(-0.4);
  expect(R.lift(7, 5, 4)).toBe(0);
  expect(R.lift(15, 5, 4.3)).toBeCloseTo(0);
  expect(R.ground(15, 5)).toBeCloseTo(4.3);
  expect(R.covers(15, 3.2, 5)).toBe(true);
  expect(R.lift(15, 5, 3.2)).toBeCloseTo(1.1);
  expect(R.covers(15, 1.5, 5)).toBe(false);
  expect(R.near(50, 10, 60)).toBe(true);
  expect(R.near(500, 10, 60)).toBe(false);
});
