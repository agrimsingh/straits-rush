import { describe, expect, it } from 'vitest';
import { isSpecies } from '../core/catalog';
import { build, room, yields, type Ground, type Person } from './build';
import { FIXED, SURVEYED } from './crowd';
import { PLAN, S0, S1, type Side } from './plan';

const G: Ground = { at: (s, side, e) => ({ x: s, y: 0, z: side * (10 + e) }), ground: () => 0 };
const people: Person[] = [];
for (const t of [SURVEYED, FIXED]) for (const side of [1, -1] as Side[]) for (let i = 0; i < t[side].length; i += 2) people.push({ s: t[side][i], side, e: t[side][i + 1] });
const all = PLAN.left;

describe('robinson-c planting', () => {
  it('stands where it was placed, clear of the surveyed spectators', () => {
    const got = build(G, PLAN, people);
    expect(got.plants.length).toBe(all.length);
    expect(got.moved).toBe(0);
    got.plants.forEach((p, i) => {
      expect(isSpecies(all[i][2]), all[i][2]).toBe(true);
      expect(p.x).toBeGreaterThan(S0); expect(p.x).toBeLessThan(S1);
      expect(Number.isFinite(p.y + p.heading + p.scale + p.spread)).toBe(true);
    });
  });

  it('keeps staked young trees except under new trunks', () => {
    const { trunks } = build(G, PLAN, people), [s, e] = PLAN.left[3];
    expect(yields(PLAN, trunks, 'young-street-tree', { s: s + 1, side: 1, e })).toBe(true);
    expect(yields(PLAN, trunks, 'young-street-tree', { s: s + 7, side: 1, e })).toBe(false);
    expect(yields(PLAN, trunks, 'yellow-flame', { s: s + 7, side: 1, e })).toBe(true);
  });

  it('steps aside from a spectator', () => {
    const [s, e, id, , h, crown] = PLAN.left[3];
    const got = build(G, PLAN, [{ s, side: 1, e }]), p = got.plants[3];
    expect(got.moved).toBe(1);
    expect(Math.hypot(p.x - s, p.z - 10 - e)).toBeGreaterThanOrEqual(room(id, h, crown));
  });
});
