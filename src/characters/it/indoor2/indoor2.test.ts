import { expect, it } from 'vitest';
import { CLIP } from '../../../world/crowds/shared/contract';
import { bake, carry, extend, hold, type ActName, type CarryName } from '../indoor/acts';
import { choose, type Want } from '../indoor/cast';
import { sample } from '../pedfit/acts';
import type { Kind, Person } from '../pedfit/format';
import { CARRY2, MORE } from './acts';
import { evening, hallKit, hallPause, hallScene, lookAbout } from './behave';
import { customer } from './cast';
import { counterAt, counters, more } from './halls';
import { hallOf, service, wanted } from './ids';
import { wares } from './props';
import { BASE2, light } from './tune';

extend(MORE, CARRY2);
const person = (id: string, sex: 'm' | 'f', kind: Kind, extras: string[]): Person => ({
  id, sex, kind, extras, group: 'cn', h: 1.7, height: 1.7, shoulder: 0, hem: 0, v: [0, 3], lods: [[0, 3]],
  top: 0x808890, bottom: 0x303040, skin: 0xb08870, hair: 0x201810, shoe: 0x202020, bag: 0x404040, topLin: [0.2, 0.24, 0.28], sleeve: 0.3, legs: 1, plain: 1,
});
const want = (key: number): Want => ({ venue: 'mall', key, female: false, senior: false, group: 'cn', scarf: false });

it('knows the halls and the hours', () => {
  expect(hallOf('interiors:chinatown-complex-queue')).toBe('complex');
  expect(hallOf('interiors:maxwell-crew-20-9')).toBeNull();
  expect(hallOf('landmarks:lau-pa-sat:queue')).toBeNull();
  expect(hallOf('interiors:maxwell-crew-20-9', true)).toBe('maxwell');
  expect(hallOf('landmarks:lau-pa-sat:queue', true)).toBe('lps');
  expect(hallOf('interiors:the-shoppes-lower')).toBeNull();
  expect(wanted(new URLSearchParams('indoor2=0'))).toBe(false);
  expect(wanted(new URLSearchParams(''))).toBe(true);
  expect(service(12)).toBe(0); expect(service(20)).toBe(1); expect(service(23)).toBe(0);
});

it('bakes every act', () => {
  const P = new Float32Array(176), tuck = [0, 0], made = new Set(wares().map(([n]) => n));
  for (const n of Object.keys(MORE) as ActName[]) {
    const b = bake(n);
    expect(b.data.every(Number.isFinite), n).toBe(true);
    sample(b, 1, P, tuck); hold(P, b.right, b.left);
    expect(P.every(Number.isFinite), n).toBe(true);
  }
  for (const c of Object.keys(CARRY2) as CarryName[]) { carry(c, P); expect(P.every(Number.isFinite)).toBe(true); }
  for (const [, m] of wares()) expect(m.pos.every(Number.isFinite) && m.index.length > 0).toBe(true);
  expect(made.has('tray')).toBe(true);
});

it('finds counters and gives people something to do', () => {
  for (const h of ['maxwell', 'complex', 'lps'] as const) {
    const c = counters(h)[3]!, x = c.x + c.fx, z = c.z + c.fz, yaw = Math.atan2(c.fx, c.fz);
    expect(counterAt(h, x, z)!.out).toBeCloseTo(1);
    expect(hallScene(h, [{ key: 5, x, z, yaw, clip: CLIP.queue }]).kind).toBe('queue');
    expect(hallScene(h, [{ key: 5, x: c.x - c.fx, z: c.z - c.fz, yaw, clip: CLIP.work, staff: true }]).kind).toBe('cook');
    for (let k = 0; k < 40; k++) { const b = { key: k, x, z, yaw, clip: CLIP.walk }; bake(hallPause(b, hallKit(b, 0.3))); }
  }
  for (const h of ['complex', 'maxwell', 'lps'] as const) {
    const M = more(h);
    expect(M.length, h).toBeGreaterThan(5);
    for (const m of M) expect(Number.isFinite(m.x + m.z + m.yaw) && m.rank >= 0 && m.rank <= 1).toBe(true);
  }
  const o = lookAbout(3, 12.5, [0, 0]);
  expect(Math.abs(o[0])).toBeLessThan(0.8);
  const s = evening('temple', { kind: 'altar', clock: 3, roles: [{ x: 0, z: 0, yaw: 0, act: 'kneelPray', flip: false }] }, [{ key: 1, x: 0, z: 0, yaw: 0, clip: CLIP.kneel, devotee: true }]);
  expect(bake(s.roles[0]!.act).kneel).toBe(true);
});

it('casts hawkers, customers and evening visitors', () => {
  const P = [person('in-mall00', 'm', 'casual', ['mall']), person('in2-eve01', 'm', 'casual', ['mall', 'eve']), person('hawk00', 'm', 'staff', ['hall', 'cook']), person('ped14', 'm', 'casual', ['hall'])];
  for (let k = 0; k < 20; k++) {
    expect(choose(P, { ...want(k), late: false })).toBe(0);
    expect(choose(P, { ...want(k), hall: 'maxwell', job: 'cook' })).toBe(2);
    expect(choose(P, customer(want(k), 'maxwell', true))).toBe(3);
  }
  let eve = 0;
  for (let k = 0; k < 40; k++) if (choose(P, { ...want(k), late: true }) === 1) eve++;
  expect(eve).toBeGreaterThan(28);
  expect(light({ r: 1, g: 1, b: 1, indoor: 0.2, skyVis: 0.3 }, BASE2.day.maxwell, { k: 2, indoor: 0.8 }, 1, [])).toEqual([2, 2, 2, 0.8]);
});
