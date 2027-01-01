import { describe, expect, it } from 'vitest';
import { Avoidance, type Bystander } from './avoid';

function pass(speed: number, people: Bystander[], blocked?: (x: number) => boolean) {
  const A = new Avoidance();
  A.near = () => people;
  if (blocked) A.blocked = (x) => blocked(x);
  const p = { x: 0, y: 0, z: 0 }, v = { x: 0, y: 0, z: -speed };
  let min = 9, jump = 0;
  for (let t = 0; t < 12 / speed + 2; t += 1 / 60) {
    p.z -= speed / 60;
    for (const q of people) { q.pos.x -= Math.sin(q.heading) * q.speed / 60; q.pos.z -= Math.cos(q.heading) * q.speed / 60; }
    const x = A.x, z = A.z;
    A.update(1 / 60, p, v);
    jump = Math.max(jump, Math.hypot(A.x - x, A.z - z));
    for (const q of people) min = Math.min(min, Math.hypot(q.pos.x - p.x - A.x, q.pos.z - p.z - A.z));
  }
  return { A, min, jump };
}
const at = (x: number, z: number, speed = 0, heading = Math.PI): Bystander => ({ pos: { x, y: 0, z }, heading, speed });

describe('avatar avoidance', () => {
  for (const v of [1.6, 5.2, 8.5]) it(`steps around people at ${v} m/s`, () => {
    for (const q of [at(0, -6), at(0.2, -6), at(0, -8, 1.3)]) {
      const r = pass(v, [q]);
      expect(r.min).toBeGreaterThan(0.55);
      expect(r.jump).toBeLessThan(0.05);
      expect(Math.hypot(r.A.x, r.A.z)).toBeLessThan(0.05);
    }
  });
  it('picks the open side', () => {
    const A = pass(1.6, [at(0.1, -5)], (x) => x < -0.05);
    expect(A.min).toBeGreaterThan(0.55);
  });
  it('eases off when there is no gap', () => {
    const A = new Avoidance(), wall = [-2, -1.2, -0.4, 0.4, 1.2, 2].map((x) => at(x, -3));
    A.near = () => wall;
    for (let i = 0; i < 30; i++) A.update(1 / 60, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -4 });
    expect(A.throttle).toBeLessThan(0.8);
  });
  it('eases off for someone crossing', () => {
    const A = new Avoidance();
    A.shared = true; A.near = () => [at(1.2, -1.6, 1.3, Math.PI / 2)];
    for (let i = 0; i < 20; i++) A.update(1 / 60, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1.6 });
    expect(A.throttle).toBeLessThan(0.85);
  });
  it('does not sidestep through a thin rail', () => {
    const A = new Avoidance(), rail = (x: number) => x > 0.5 && x < 0.7;
    A.near = () => [at(-0.1, -6)];
    A.blocked = (x, _y, z) => z < -4 && rail(x);
    const p = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 90; i++) {
      p.z -= 5.2 / 60; A.update(1 / 60, p, { x: 0, y: 0, z: -5.2 });
      if (p.z < -4.5) expect(A.x).toBeLessThan(0.7);
    }
  });
  it('leaves the path alone when nobody is in the way', () => {
    expect(pass(1.6, [at(1.5, -5)]).jump).toBe(0);
  });
});
