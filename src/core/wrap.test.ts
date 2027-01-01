import { expect, it } from 'vitest';
import * as THREE from 'three';
import { wrap, wrapMaterial } from './wrap';

it('unlinks wrappers in any order', () => {
  const base = (n: number) => n, h = { f: base };
  const add = (k: number) => { const w = wrap(h, 'f'); w.set((n) => w.below.call(h, n) * 10 + k); return w; };
  const a = add(1), b = add(2), c = add(3);
  expect(h.f(0)).toBe(123);
  a.off(); expect(h.f(0)).toBe(23);
  b.off(); expect(h.f(0)).toBe(3);
  expect(b.below.call(h, 5)).toBe(5);
  c.off(); expect(h.f).toBe(base);
  const d = add(4), e = add(5); d.off(); e.off(); e.off(); expect(h.f).toBe(base);
});

it('restores an empty slot', () => {
  const h: { f: ((n: number) => void) | null } = { f: null }, got: number[] = [];
  const a = wrap(h, 'f'); a.set((n) => { a.below(n); got.push(1); });
  const b = wrap(h, 'f'); b.set((n) => { b.below(n); got.push(2); });
  h.f!(0); a.off(); h.f!(0); b.off();
  expect(got).toEqual([1, 2, 2]); expect(h.f).toBeNull();
});

it('layers material hooks and removes them out of order', () => {
  const m = new THREE.MeshBasicMaterial(), base = m.customProgramCacheKey();
  const add = (id: string) => wrapMaterial(m, (prev) => (s, r) => { prev.call(m, s, r); s.fragmentShader += id; }, (prev) => () => `${prev.call(m)}|${id}`);
  const a = add('a'), b = add('b'), run = () => { const s: any = { fragmentShader: '' }; m.onBeforeCompile(s, null!); return s.fragmentShader; };
  expect(run()).toBe('ab'); expect(m.customProgramCacheKey()).toBe(`${base}|a|b`);
  a(); expect(run()).toBe('b'); expect(m.customProgramCacheKey()).toBe(`${base}|b`);
  b(); expect(Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')).toBe(false);
});
