import { describe, expect, it } from 'vitest';
import type { WorldContext } from '../../../core/world-types';
import type { Hall, Terrace } from '../dinefit/data';
import { dineMaterial } from '../dinefit/shader';
import { dineLamp, evening } from './index';
import { DARK, LampField, LF, looseLight, tableLight } from './field';
import { lampGrade } from './shader';

const LPS: [string, number, number, number] = ['lau-pa-sat', -287, 260, 41];
const OTHERS: [string, number, number, number][] = [['maxwell', -921, 292, 44], ['chinatown-complex', -1065, 122, 30]];
function hall([id, x, z, r]: [string, number, number, number]): Hall {
  const places: number[] = [];
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const px = x + i * 2.5, pz = z + j * 2.5; places.push(px, pz, px + 0.4, pz, 0.76, px + 0.6, pz, places.length / 8); }
  return { id, menu: 'hawker', x, z, r, places };
}
const terrace: Terrace = { id: 'sw-riverwalk', x: 100, z: 100, r: 5, seats: [99.3, 4, 100, -Math.PI / 2, 0.45, 0.2, 0.75, 7, 0.45, 100, 100, 0.3, 100.7, 4, 100, Math.PI / 2, 0.45, 0.2, 0.75, 7, 0.45, 100, 100, 0.3] };
const ctx = (q = '') => ({ params: { raw: new URLSearchParams(q) } }) as unknown as WorldContext;
const sane = (l: Float32Array) => {
  expect(l.length).toBe(LF);
  for (const v of l) expect(Number.isFinite(v)).toBe(true);
  expect(l[3]).toBeGreaterThan(0); expect(l[3]).toBeLessThanOrEqual(1.8 + 1e-6);
  expect(l[7]).toBeGreaterThanOrEqual(0); expect(l[7]).toBeLessThanOrEqual(1);
};

describe('dinelamp', () => {
  it('reads lamplight from Lau Pa Sat', () => {
    const h = hall(LPS), F = new LampField([h]);
    let own = 0;
    for (let i = 0; i < h.places.length; i += 8) {
      const x = h.places[i]!, z = h.places[i + 1]!, l = F.at(x, z, true);
      sane(l);
      if (Array.from(l).join() !== Array.from(looseLight(x, z, true)).join()) own++;
    }
    expect(own).toBeGreaterThan(20);
  });

  it('leaves every other venue alone', () => {
    const F = new LampField([hall(LPS), ...OTHERS.map(hall)], [{ ...terrace, id: 'sw-clarke-quay' }]);
    for (const [, x, z] of OTHERS) expect(F.at(x, z, true)).toBe(DARK);
    expect(F.at(99.3, 100, false)).toBe(DARK);
    expect(F.at(LPS[1] + 80, LPS[2], false)).toBe(DARK);
    expect(DARK[3]).toBe(0);
  });

  it('lights terrace diners from over their table', () => {
    const F = new LampField([], [terrace]), a = F.at(99.3, 100, false), b = F.at(100.7, 100, false);
    sane(a); sane(b);
    expect(a[0]).toBeGreaterThan(0); expect(b[0]).toBeLessThan(0);
    expect(a[3]).toBe(b[3]);
    sane(tableLight(100, 100, 100, 100, 3));
    expect(Array.from(F.at(102, 100, false))).toEqual(Array.from(looseLight(102, 100, false)));
    expect(F.at(140, 100, false)).toBe(DARK);
    sane(new LampField([], [{ ...terrace, id: 'sw-boat-quay-mid' }]).at(99.3, 100, false));
    expect(F.at(99.3, 100, false)).toBe(a);
  });

  it('comes on after dusk and can be switched off', () => {
    expect(evening(0)).toBe(0); expect(evening(0.4)).toBeCloseTo(0.5); expect(evening(1)).toBe(1);
    expect(dineLamp(ctx('dinelamp=0'), [], [], () => {})).toBeNull();
    let drawn = 0;
    const L = dineLamp(ctx(), [], [terrace], () => drawn++)!, G = globalThis as { __dinelamp?: { set(o: object | null): void } };
    expect(L.frame(0)).toBe(false); expect(L.frame(1)).toBe(true);
    const A = new Float32Array(40 + LF);
    L.put(A, 40, 99.3, 100, false);
    expect(A[43]).toBeGreaterThan(0.5);
    G.__dinelamp!.set(null);
    expect(drawn).toBe(1); expect(L.frame(1)).toBe(false);
    L.dispose();
    expect(G.__dinelamp).toBeUndefined();
  });

  it('fits the diners\' shading and steps aside when that changes', () => {
    expect(lampGrade('{ outgoingLight = vec3(0.0); }')).toBeNull();
    const plain = dineMaterial({}), lit = dineMaterial({}, true);
    expect(lit.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });
});
