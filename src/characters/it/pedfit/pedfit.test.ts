import { deflateRawSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { makeLook } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { BODY, styleIndex } from '../../../world/crowds/shared/contract';
import { tote } from './bag';
import { candidates, cast, kindOf, neutral } from './cast';
import { decode, type Kind, type Manifest, type Person } from './format';

function planes(rows: number[][]) {
  const cols = rows[0]!.length, lo: number[] = [], hi: number[] = [];
  for (let c = 0; c < cols; c++) rows.forEach((r, i) => { const d = (r[c]! - (i ? rows[i - 1]![c]! : 0)) & 0xffff; lo.push(d & 255); hi.push(d >> 8); });
  return [...lo, ...hi];
}

const person = (id: string, sex: 'm' | 'f', kind: Kind, extras: string[] = []): Person => ({
  id, sex, kind, extras, group: 'cn', h: 1.7, height: 1.7, shoulder: 0, hem: extras.includes('skirt') ? 0.5 : 0, v: [0, 3], lods: [[0, 3]],
  top: 0x808890, bottom: 0x303040, skin: 0xb08870, hair: 0x201810, shoe: 0x202020, bag: 0x404040, topLin: [0.2, 0.24, 0.28], sleeve: 0.3, legs: 1, plain: 1,
});
const people = (['office', 'casual', 'senior', 'kit'] as Kind[]).flatMap((k) => [person(`m-${k}`, 'm', k), person(`f-${k}`, 'f', k), person(`s-${k}`, 'f', k, ['scarf'])]);

it('decodes baked geometry', async () => {
  const raw = Uint8Array.from([
    ...planes([[200, 2000, -400], [0, 1000, 100], [-200, 0, 0]]),
    ...planes([[400, 800], [0, 400], [800, 0]]),
    ...planes([[2], [0], [1]]),
    ...[127, 0, 0, 0, 127, 0, 0, 0, 129, 100, 110, 120],
    ...[0, 1, 30, 1, 2, 30, 10, 20, 255],
  ]);
  const z = deflateRawSync(raw), buf = z.buffer.slice(z.byteOffset, z.byteOffset + z.length) as ArrayBuffer;
  const m: Manifest = { v: 1, size: [200, 200], vertices: 3, indices: 3, tris: [1], people: [] };
  const g = await decode(m, buf);
  expect([...g.index]).toEqual([2, 0, 1]);
  expect([...g.pos.subarray(0, 3)].map((v) => +v.toFixed(3))).toEqual([0.1, 1, -0.2]);
  expect([...g.uv.subarray(0, 2)]).toEqual([0.5, 1]);
  expect([...g.nrm.subarray(8)]).toEqual([0, 0, -127, 120]);
  expect([...g.skin.subarray(3, 6)]).toEqual([1, 2, 20]);
  await expect(decode({ ...m, vertices: 4 }, buf)).rejects.toThrow();
});

it('casts adults by sex, headscarf and kind, and leaves children alone', () => {
  let n = 0, same = 0;
  for (let s = 0; s < 200; s++) {
    const L = makeLook(s, styleIndex(s % 2 ? 'office' : 'mixed'), s % 5 ? BODY.adult : BODY.senior);
    const c = candidates(people, L);
    if (!c.length) continue;
    const p = people[c[0]!]!;
    expect(p.sex === 'f').toBe(L.female);
    expect(p.extras.includes('scarf')).toBe((L.mask & (1 << P.scarf)) !== 0);
    if (p.kind === kindOf(L)) same++;
    expect(cast(people, c[0]!, L).worn.skin).toBe(p.skin);
    n++;
    expect(candidates(people, makeLook(s, styleIndex('family'), BODY.child))).toEqual([]);
  }
  expect(n).toBeGreaterThan(150);
  expect(same / n).toBeGreaterThan(0.9);
});

it('moves off a body already worn nearby', () => {
  const two = [person('a', 'm', 'casual'), person('b', 'm', 'casual')];
  const L = { ...makeLook(3, styleIndex('tourist'), BODY.adult), female: false, outfit: 'tee' as const, gait: 0, mask: 0 };
  const first = candidates(two, L)[0]!;
  expect(candidates(two, L, (i) => (i === first ? 6 : 0))[0]).toBe(1 - first);
});

it('builds a closed tote', () => {
  const b = tote();
  expect(b.pos.length).toBe(b.ao.length * 3);
  expect(Math.max(...b.index)).toBeLessThan(b.ao.length);
  expect(b.pos.every(Number.isFinite)).toBe(true);
});

it('gives some grey tops colour and leaves patterned ones alone', () => {
  const grey = { ...person('g', 'f', 'casual'), top: 0x808080, topLin: [0.2, 0.2, 0.2] as [number, number, number] };
  let dyed = 0;
  for (let s = 0; s < 100; s++) {
    const L = makeLook(s, styleIndex('tourist'), BODY.adult), c = cast([grey], 0, L);
    if (c.dye[3] > 0) { dyed++; expect(neutral(c.worn.top)).toBe(false); }
    expect(cast([{ ...grey, plain: 0.5 }], 0, L, true).dye[3]).toBe(0);
  }
  expect(dyed).toBeGreaterThan(25); expect(dyed).toBeLessThan(75);
});
