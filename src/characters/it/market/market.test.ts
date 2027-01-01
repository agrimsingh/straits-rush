import { expect, it } from 'vitest';
import { CLIP, CrowdBuffer } from '../../../world/crowds/shared/contract';
import { sample } from '../pedfit/acts';
import type { Kind, Person } from '../pedfit/format';
import { ACTS, bake, CLOSE, carry, hold, type Load } from './acts';
import { actFor, Caster } from './cast';
import { Crowd } from './crowd';
import { Market, type Role } from './data';

const ROLES: Role[] = ['browse', 'touch', 'show', 'confer', 'vendor', 'sell', 'cook', 'serve', 'order', 'queue', 'wait', 'chat', 'carry', 'sit', 'pair'];

function market(food = false) {
  const groups: number[][] = [];
  for (let i = 0; i < 20; i++) groups.push([i / 20, 10 + i * 4, 4, 4, 0, 0, 11 + i * 4, 4, 4, 0, 3]);
  return new Market({ v: 1, cell: 0.5, step: 0.01, roles: ROLES, areas: [{ id: 'a', food, x: 0, z: 0, ux: 1, uz: 0, half: 6, w: 200, d: 24, base: 3, at: 0, groups, lanes: [[2, 0, 98, 0, 0], [2, -2, 98, -2, 0]] }] }, new Uint8Array(4800).fill(100));
}
const person = (i: number, kind: Kind): Person => ({ id: 'p' + i, sex: i % 2 ? 'f' : 'm', group: ['cn', 'my', 'in', 'visit'][i % 4]!, kind, extras: i % 4 === 1 ? ['scarf'] : [], h: 1.7, height: 1.74, shoulder: 0, hem: 0, v: [0, 0], lods: [], top: 0x808080, bottom: 0, skin: 0, hair: 0, shoe: 0, bag: 0, topLin: [0.2, 0.2, 0.2], sleeve: 0.4, legs: 1, plain: 1 });

it('bakes every act and holds its props', () => {
  const P = new Float32Array(22 * 8), tuck = [0, 0];
  for (const [a, b] of Object.entries(CLOSE)) expect(ACTS[a] && ACTS[b], a).toBeDefined();
  for (const n in ACTS) for (const [flip, bag] of [[false, true], [true, false]]) {
    const c = bake(n, flip, bag);
    for (const t of [0, 0.3, 0.7]) {
      sample(c, t * c.def.dur, P, tuck); hold(P, c.def.right, c.left);
      expect(P.every(Number.isFinite), n).toBe(true);
    }
  }
  for (const l of ['bagL', 'bagR', 'heavyL', 'both', 'cupR'] as Load[]) { carry(l, P, 0.05); expect(P.every(Number.isFinite)).toBe(true); }
});

it('casts every role', () => {
  const people = Array.from({ length: 24 }, (_, i) => person(i, i < 8 ? 'senior' : i < 16 ? 'office' : 'casual'));
  const C = new Caster(people, [person(1, 'hawker' as Kind), person(2, 'hawker' as Kind)]);
  const g = market(true).areas[0]!.groups[0]!;
  for (const r of ROLES) for (let k = 0; k < 20; k++) {
    const a = actFor(r, k, { food: k % 2 === 0, senior: k % 3 === 0, side: k % 2 ? 1 : -1, lead: k % 4 === 0, served: k % 5 > 0 });
    if (r !== 'sit') expect(ACTS[a], a).toBeDefined();
    g.spots[0]!.role = r; g.key = k * 31;
    expect(C.member(g, 0, 0.6)).not.toBeNull();
    expect(C.walker(k, 0, 0, k % 2 === 0, 0.8)).not.toBeNull();
  }
});

it('populates the street, gives way to others and keeps walkers moving', () => {
  const b = new CrowdBuffer(4), i = b.add(1, 1);
  b.x[i] = 30; b.y[i] = 4; b.z[i] = 4; b.clip[i] = CLIP.stand;
  const c = new Crowd(market(), { share: 1, walk: 6, bags: 0.5 }, () => false);
  expect(c.follow(b, [], 50, 0, 0.03, () => true)).toBe(true);
  expect(c.live.size).toBeGreaterThan(10);
  expect([...c.live.values()].some((l) => l.g.x === 30)).toBe(false);
  expect(c.walkers.length).toBeGreaterThan(0);
  const w = c.walkers[0]!, s = w.s;
  for (let k = 0; k < 30; k++) c.follow(b, [], 50, 0, 0.03, () => true);
  expect(w.s).toBeGreaterThan(s);
  const [ox, oz] = c.clear(c.standing[0]! - 0.5, 4, c.standing[2]! + 0.2, -Math.PI / 2);
  expect(Math.hypot(ox!, oz!)).toBeGreaterThan(0.3);
});
