import { expect, it } from 'vitest';
import { sample } from '../pedfit/acts';
import { props } from '../pedfit/props';
import { bakeCommute, COMMUTE, commuteAct, type CommuteName } from './acts';
import { actFor, doorKey, doorSteps, queues, shelter, wanted, type Role, type Venue } from './cast';
import { commuterProps } from './props';
import { SHELTERS } from './shelters';

it('bakes every commuter act', () => {
  const P = new Float32Array(22 * 8), tuck = [0, 0], made = new Set<string>([...props(), ...commuterProps()].map(([n]) => n));
  for (const n of Object.keys(COMMUTE) as CommuteName[]) for (const flip of [false, true]) {
    const a = commuteAct(n), b = bakeCommute(n, flip, 0.45);
    for (const t of [0, a.dur * 0.4, a.dur * 0.8]) { sample(b, t, P, tuck); expect(P.every(Number.isFinite), n).toBe(true); }
    for (const h of [a.right, a.left]) if (h) expect(made.has(h), h).toBe(true);
  }
  for (const [, m] of commuterProps()) expect(Math.max(...m.index)).toBeLessThan(m.ao.length);
});

it('chooses acts that suit the place and the person', () => {
  const roles: Role[] = ['phone', 'wait', 'queue', 'talk', 'listen', 'look', 'sit', 'sitphone'];
  for (const venue of ['platform', 'station', 'stop'] as Venue[]) for (const role of roles) for (let k = 0; k < 40; k++) {
    const w = { female: k % 2 === 0, office: k % 3 === 0, senior: k % 7 === 0, packed: k % 5 === 0, fits: k % 5 !== 0, skirt: k % 4 === 0 };
    const a = commuteAct(actFor(role, k * 31 + 1, w, { venue, hour: 8.5, side: 1, luggage: 1 }).act);
    expect(!!a.seat).toBe(role === 'sit' || role === 'sitphone');
    if (venue !== 'stop') expect(a.right).toBeUndefined();
    if (w.packed) expect(['pack', 'hug', 'floor', 'lap']).not.toContain(a.worn);
  }
});

it('lays out every shelter without overlap', () => {
  SHELTERS.forEach((a, i) => {
    const S = shelter(a, i);
    expect(wanted(S, 8.5, 1)).toBeGreaterThan(0);
    S.spots.forEach((p, j) => {
      if (p.pair !== undefined) expect(S.spots[p.pair]!.pair).toBe(j);
      for (const q of S.spots.slice(j + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.55);
    });
  });
});

it('queues people up to the doors', () => {
  const spots = Array.from({ length: 10 }, (_, i) => ({ pos: { x: i * 5, y: 0, z: (i % 5) * 0.25 }, heading: 0, pose: 'wait' }));
  const d = doorSteps('transit:bayfront:upper', spots);
  expect(d.get(doorKey(20, 1))!).toBeGreaterThan(d.get(doorKey(0, 0))!);
  const q = queues([{ x: 0, y: 0, z: 0, h: 0, uid: 7 }], 2, () => true);
  expect(q.length).toBeGreaterThan(0);
  for (const p of q) expect(p.z).toBeGreaterThan(0.5);
});
