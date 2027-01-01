import { describe, expect, it } from 'vitest';
import { BUILT, FITTING, HeightField, SOIL, SOLID } from './floor';
import { APART, around, Grid, makeRoom, passBy, type Mover, type Spot } from './room';

const quad = (x0: number, z0: number, x1: number, z1: number, y: number) => [x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0];
const mover = (): Mover => ({ x: 0, y: 0, z: 0, dx: 0, dz: 0, turn: 0, vx: 0, vz: 0, side: 0 });

describe('drawn ground', () => {
  it('lifts feet onto steps and keeps them out of planters', () => {
    const F = new HeightField();
    F.reset(0, 4, 0);
    F.add(quad(-20, -20, 20, 20, 4), null, null, 0, 6);
    F.add(quad(2, -5, 6, 5, 4.5), null, null, 0, 6, () => SOLID);
    F.add(quad(-8, -5, -5.5, 5, 4.45), null, null, 0, 6);
    F.add(quad(-7.5, -4.5, -6, 4.5, 4.38), null, null, 0, 6, () => SOIL);
    F.add([10, 4, -5, 10, 5, -5, 10, 5, 5], null, null, 0, 3, () => FITTING);
    F.finish();
    expect(F.at(0, 4, 0)).toBeCloseTo(4);
    expect(F.at(4, 4, 0)).toBeCloseTo(4.5);
    expect(F.level(4, 4.5, 0)).toBe(true);
    expect(F.level(2.1, 4.5, 0)).toBe(false);
    expect(F.at(-6.7, 4, 0)).toBeNaN();
    expect(F.at(-7.8, 4, 0)).toBeNaN();
    expect(F.clear(10.1, 4, -3)).toBe(false);
    expect(F.at(500, 4, 0)).toBe(4);
  });
  it('keeps out of planting and terrace tables but walks under awnings', () => {
    const F = new HeightField();
    F.reset(0, 4, 0);
    F.add(quad(-20, -20, 20, 20, 4), null, null, 0, 6);
    F.add(quad(-10, -10, 10, 10, 7), null, null, 0, 6, () => BUILT);
    F.add(quad(3, 3, 4, 4, 4.75), null, null, 0, 6, () => BUILT);
    F.plant(-5, 0, 1);
    F.finish();
    expect(F.clear(0, 4, 0)).toBe(true);
    expect(F.clear(3.5, 4, 3.5)).toBe(false);
    expect(F.open(3.5, 4, 3.5)).toBe(false);
    expect(F.at(-5, 4, 0)).toBeNaN();
  });
});

describe('room between bodies', () => {
  it('moves a newcomer off an occupied spot', () => {
    const g = new Grid<Spot>();
    for (let i = 0; i < 12; i++) {
      const o = { x: 0.1 * (i % 3), y: 0, z: 0 };
      expect(makeRoom(g, o, () => true, i / 12)).toBe(true);
      expect(g.free(o.x, 0, o.z, APART)).toBe(true);
      g.add(o);
    }
  });
  it('steers a walker around someone standing', () => {
    const still = new Grid<Spot>(), moving = new Grid<Mover>(), w = mover();
    still.add({ x: 0.1, y: 0, z: -5 });
    let least = 9;
    for (let i = 0; i < 240; i++) { passBy(w, 0, 0, -i * 0.04, 0, 1.2, still, moving, 1 / 30, false); least = Math.min(least, Math.hypot(w.x - 0.1, w.z + 5)); }
    expect(least).toBeGreaterThan(0.5);
  });
  it('sends a walker round a planter on their path', () => {
    const open = (x: number, _y: number, z: number) => !(x > -1 && x < 0.5 && z < -1 && z > -3);
    const o = around(mover(), 0, 0, 0, 0, open);
    // Heading 0 faces -Z, so a positive offset goes toward +X.
    expect(o).toBeGreaterThanOrEqual(0.5);
    expect(around(mover(), 5, 0, 0, 0, open)).toBeNaN();
  });
});
