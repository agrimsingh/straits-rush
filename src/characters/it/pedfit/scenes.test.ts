import { expect, it } from 'vitest';
import { makeLook } from '../../../world/crowds/people/looks';
import { B } from '../../../world/crowds/people/rig';
import { BODY, styleIndex } from '../../../world/crowds/shared/contract';
import { ACTS, bake, CARRY, carry, hold, sample, type Act, type ActName, type CarryName } from './acts';
import { candidates } from './cast';
import type { Kind, Person } from './format';
import { Grounds } from './grounds';
import { Ledges } from './ledges';
import { straighten, tip } from './posture';
import { props } from './props';
import { headingOf, placeAt, rest, settle, stage, wrap, type Bystander, type Mood } from './scenes';

const MOODS: Mood[] = ['sight', 'river', 'office', 'street'];

it('bakes every act and carries what it holds', () => {
  const P = new Float32Array(22 * 8), tuck = [0, 0], made = new Set<string>(props().map(([n]) => n));
  for (const n of Object.keys(ACTS) as ActName[]) for (const flip of [false, true]) {
    const a: Act = ACTS[n], b = bake(n, flip, 0.35, 0.4);
    for (const t of [0, a.dur * 0.3, a.dur * 0.8]) {
      sample(b, t, P, tuck); hold(P, a.right, a.left);
      expect(P.every(Number.isFinite), n).toBe(true);
    }
    for (const h of [a.right, a.left]) if (h && !h.startsWith('phone')) expect(made.has(h), h).toBe(true);
  }
  for (const c of Object.keys(CARRY) as CarryName[]) { carry(c, P, 0.5); expect(P.every(Number.isFinite)).toBe(true); }
  for (const [, m] of props()) {
    expect(m.pos.length).toBe(m.ao.length * 3);
    expect(Math.max(...m.index)).toBeLessThan(m.ao.length);
  }
});

it('stages parties only where there is room', () => {
  const kinds = new Set<string>();
  for (const mood of MOODS) for (let k = 0; k < 80; k++) {
    const n = 1 + (k % 4), free = (x: number, z: number) => Math.hypot(x, z) < 6;
    const s = stage({ key: k * 31, x: 0, z: 0, view: mood === 'office' ? NaN : 0.5, n, mood, sun: 1, free });
    expect(s).not.toBeNull();
    expect(s!.roles.length).toBe(n);
    kinds.add(s!.kind);
    for (const r of s!.roles) { expect(free(r.x, r.z)).toBe(true); expect(ACTS[r.act]).toBeDefined(); }
    if (s!.kind === 'photo') {
      const [t, ...o] = s!.roles;
      expect(Math.abs(wrap(t!.yaw - headingOf(o[0]!.x - t!.x, o[0]!.z - t!.z)))).toBeLessThan(0.5);
    }
  }
  for (const k of ['photo', 'selfie', 'look', 'parasol', 'chat', 'solo']) expect(kinds.has(k), k).toBe(true);
  expect(stage({ key: 1, x: 0, z: 0, view: 0, n: 3, mood: 'sight', sun: 1, free: () => false })).toBeNull();
  for (const mood of MOODS) expect((ACTS[rest(7, mood, 1, true).act] as Act).seat).toBe(true);
  expect(placeAt(160, -415)?.id).toBe('merlion');
  expect(placeAt(5000, 5000)).toBeNull();
});

it('keeps umbrellas furled without sun and leaves people in place when they cannot move', () => {
  for (let k = 0; k < 60; k++) {
    const s = stage({ key: k, x: 0, z: 0, view: 0, n: 1 + (k % 3), mood: 'sight', sun: 0, free: () => true })!;
    for (const r of s.roles) expect((ACTS[r.act] as Act).right).not.toBe('parasol');
    const m: Bystander[] = [0, 1, 2].map((i) => ({ key: k * 10 + i, x: i * 0.8, z: 0, yaw: 0, clip: 'look', umb: i === 1 && k % 5 === 0 }));
    const t = settle(m, 'sight', 0, null);
    if (!t) continue;
    expect(t.kind).not.toBe('photo');
    if (m[1]!.umb) expect((ACTS[t.roles[1]!.act] as Act).right).toBe('parasol');
  }
});

it('reads measured paving', () => {
  const g = new Grounds({ cell: 0.5, step: 0.02, areas: [{ id: 'a', x: 10, z: 20, w: 2, d: 2, base: 2, at: 0 }], seats: [] }, Uint8Array.from([100, 0, 100, 150]));
  expect(g.at(10.2, 20.2)).toBeCloseTo(4);
  expect(g.at(10.7, 20.2)).toBeNaN();
  expect(g.open(10.7, 4, 20.7)).toBe(false);
  expect(g.covers(9, 20)).toBe(false);
});

it('covers staff and worshippers, and seats people in trousers', () => {
  const person = (id: string, kind: Kind, o: Partial<Person> = {}): Person => ({
    id, sex: 'f', kind, extras: [], group: 'cn', h: 1.6, height: 1.7, shoulder: 0, hem: 0, v: [0, 3], lods: [[0, 3]],
    top: 0x808890, bottom: 0x303040, skin: 0xb08870, hair: 0x201810, shoe: 0x202020, bag: 0x404040, topLin: [0.2, 0.24, 0.28], sleeve: 0.4, legs: 1, plain: 1, ...o,
  });
  const people = [person('dress', 'casual', { hem: 0.5, extras: ['skirt'] }), person('jeans', 'casual'), person('staff', 'staff')];
  const L = { ...makeLook(3, styleIndex('tourist'), BODY.adult), female: true, gait: 0, mask: 0, calm: false };
  expect(people[candidates(people, { ...L, outfit: 'staff' })[0]!]!.id).toBe('staff');
  expect(candidates(people, { ...L, outfit: 'worship', calm: true }).length).toBe(2);
  expect(people[candidates(people, { ...L, outfit: 'dress' }, undefined, true)[0]!]!.id).toBe('jeans');
  expect(candidates(people, makeLook(3, styleIndex('spectator'), BODY.adult))).toEqual([]);
});

it('turns rows of people so that an onlooker sees past them', () => {
  let open = 0, all = 0;
  for (let k = 0; k < 60; k++) {
    const eye = 1.57;
    const s = stage({ key: k * 17, x: 0, z: 0, view: 0, n: 4, mood: 'sight', sun: 0, free: () => true, eye })!;
    if (s.kind !== 'photo') continue;
    const a = s.roles[1]!, b = s.roles[3]!;
    // The row should run across the line of sight.
    all++; if (Math.abs(Math.sin(headingOf(b.x - a.x, b.z - a.z) - eye)) > 0.6) open++;
  }
  expect(all).toBeGreaterThan(10);
  expect(open / all).toBeGreaterThan(0.8);
});

it('straightens a walker and keeps what the hands hold', () => {
  const P = new Float32Array(22 * 8), tuck = [0, 0];
  sample(bake('takeawayPhone'), 1, P, tuck); hold(P, 'phone', 'takeaway');
  const before = tip(P, B.chest), gap = P[20 * 8 + 5]! - P[B.handL * 8 + 5]!;
  straighten(P, 0.8);
  expect(tip(P, B.chest)).toBeLessThan(before);
  expect(P.every(Number.isFinite)).toBe(true);
  expect(Math.abs(P[20 * 8 + 5]! - P[B.handL * 8 + 5]! - gap)).toBeLessThan(0.2);
});

it('moves passers-by out in front of ledges and around those resting there', () => {
  // A seat facing -Z.
  const L = new Ledges([0, 4, 0, 0, 0.3, 0.45], () => true);
  expect(L.clear(0, 4, -0.2)[1]).toBeCloseTo(-0.55);
  expect(L.clear(0, 4, -1)[1]).toBe(0);
  L.take(0);
  expect(L.clear(0, 4, -1)[1]).toBeCloseTo(-0.35);
  expect(L.clear(0, 8, -0.2)[1]).toBe(0);
  expect(L.clear(20, 4, 0)[0]).toBe(0);
});
