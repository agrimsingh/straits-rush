import { expect, it } from 'vitest';
import { makeLook } from '../../../world/crowds/people/looks';
import { BODY, CLIP, styleIndex } from '../../../world/crowds/shared/contract';
import type { Kind, Person } from '../pedfit/format';
import { bake, hold, INDOOR, seatedAct, type ActName } from './acts';
import { kitFor, party, pausing, riding, scene, type Who } from './behave';
import { choose, dress, type Want } from './cast';
import { venueOf, type Venue } from './ids';
import { hangs, things } from './props';
import { extras, spotAt, toLocal, toWorld, type Spot } from './venues';

const person = (id: string, sex: 'm' | 'f', kind: Kind, extras: string[]): Person => ({
  id, sex, kind, extras, group: 'cn', h: 1.7, height: 1.7, shoulder: 0, hem: extras.includes('skirt') ? 0.5 : 0, v: [0, 3], lods: [[0, 3]],
  top: 0x808890, bottom: 0x303040, skin: 0xb08870, hair: 0x201810, shoe: 0x202020, bag: 0x404040, topLin: [0.2, 0.24, 0.28], sleeve: 0.3, legs: 1, plain: 1,
});
const VENUES: Venue[] = ['mall', 'museum', 'temple', 'dome'];
const SPOTS: Spot[] = ['front', 'goods', 'rail', 'hall', 'art', 'shelf', 'desk', 'altar', 'niche', 'bed', 'open'];

it('knows its venues', () => {
  expect(venueOf('interiors:the-shoppes-lower')).toBe('mall');
  expect(venueOf('interiors:flower-dome-field')).toBeNull();
  expect(venueOf('interiors:flower-dome-field', true)).toBe('dome');
  expect(venueOf('interiors:maxwell-diners')).toBeNull();
  const w = toWorld('museum', 20, 0.1, 13), l = toLocal('museum', ...w);
  expect(l[0]).toBeCloseTo(20); expect(l[2]).toBeCloseTo(13);
  expect(spotAt('museum', ...w, 0)).toBe('art');
  for (const v of VENUES) for (const e of extras(v)) expect(Number.isFinite(e.x + e.y + e.z + e.yaw)).toBe(true);
});

it('casts people dressed for the venue', () => {
  const P = [person('a', 'f', 'casual', ['mall']), person('b', 'm', 'casual', ['mall']), person('c', 'f', 'casual', ['temple']), person('d', 'f', 'casual', ['temple', 'devotee']), person('e', 'm', 'staff', ['mall'])];
  const w = (o: Partial<Want>): Want => ({ venue: 'mall', key: 3, female: true, senior: false, group: 'cn', scarf: false, ...o });
  expect(choose(P, w({}))).toBe(0);
  expect(choose(P, w({ female: false }))).toBe(1);
  expect(choose(P, w({ staff: true }))).toBe(4);
  expect(choose(P, w({ venue: 'temple' }))).toBe(2);
  expect(choose(P, w({ venue: 'temple', devotee: true }))).toBe(3);
  expect(choose(P, w({ venue: 'dome' }))).toBe(-1);
  const L = makeLook(5, styleIndex('shopper'), BODY.adult);
  expect(dress(P, 0, L, w({}), true).dye[3]).toBeGreaterThan(0);
  expect(dress(P, 3, L, w({}), true).dye[3]).toBe(0);
});

it('bakes every act and holds what it carries', () => {
  const names = new Set(things().map(([n]) => n)), P = new Float32Array(22 * 8);
  for (const n of Object.keys(INDOOR) as ActName[]) {
    const b = bake(n, true);
    expect(b.data.every(Number.isFinite), n).toBe(true);
    P.set(b.data.subarray(0, 19 * 8));
    hold(P, b.right, b.left, b.upright);
    expect(P.every(Number.isFinite), n).toBe(true);
    for (const [t, left] of [[b.right, false], [b.left, true]] as const) if (t && !t.startsWith('phone')) expect(names.has(hangs(t) && !left ? t + 'R' : t), `${n} ${t}`).toBe(true);
  }
});

it('gives everyone something fitting to do', () => {
  const names = new Set([...things().map(([n]) => n), 'phone', 'phoneWide', 'cup', 'iced']);
  for (const v of VENUES) for (const spot of SPOTS) for (let k = 0; k < 12; k++) for (const clip of [CLIP.stand, CLIP.look, CLIP.photo, CLIP.talk, CLIP.phone, CLIP.sit, CLIP.kneel, CLIP.pray]) {
    const m: Who[] = party(k, 0, 0, 0.3, 1 + (k % 3), () => true).map(([x, z], i) => ({ key: k * 10 + i, x, z, yaw: 0.3, clip, female: i % 2 === 0, staff: k === 11 && clip === CLIP.stand, bed: v === 'dome' && k % 4 !== 3, reach: (k % 3) + 0.5, tight: v === 'dome' && k % 5 === 1 }));
    const s = scene(v, spot, m, () => true, 1);
    expect(s.roles.length).toBe(m.length);
    for (const r of s.roles) {
      expect(seatedAct(r.act), `${v} ${spot} ${r.act}`).toBe(clip === CLIP.sit);
      const b = bake(r.act, r.flip);
      expect(!!b.kneel).toBe(clip === CLIP.kneel);
      for (const t of [b.right, b.left]) if (t) expect(names.has(t), `${r.act} ${t}`).toBe(true);
      if (v === 'temple' && (clip === CLIP.kneel || clip === CLIP.pray || clip === CLIP.stand)) expect(b.right === 'phone' || b.right === 'phoneWide').toBe(false);
    }
    const kit = kitFor(v, m[0]!);
    for (const t of [kit.right, kit.left]) if (t) expect(names.has(t)).toBe(true);
    expect(seatedAct(riding(v, m[0]!))).toBe(false);
    expect(seatedAct(pausing(v, m[0]!, kit))).toBe(false);
  }
});
