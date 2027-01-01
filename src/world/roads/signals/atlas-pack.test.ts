import { describe, expect, it } from 'vitest';
import { AtlasPack, PAD, type Want } from './atlas-pack';

const set = (name: string, n: number, w = 240, h = 240): Want[] => Array.from({ length: n }, (_, i) => ({ key: name + i, w, h }));

function expectApart(p: AtlasPack) {
  const all = [...p.slots.values()].map((s) => {
    const [x, y, w, h] = p.area(s);
    expect(s.x - PAD >= x && s.y - PAD >= y && s.x + s.w + PAD <= x + w && s.y + s.h + PAD <= y + h).toBe(true);
    expect(x + w <= p.size && y + h <= p.size).toBe(true);
    return [x, y, w, h];
  });
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    expect(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]).toBe(false);
  }
}

describe('sign atlas packing', () => {
  it('keeps faces that are still wanted where they are', () => {
    const p = new AtlasPack(1024), a = set('a', 4);
    expect(p.place([...a, ...a])).toHaveLength(4);
    const first = p.slots.get('a0');
    expect(p.place(a)).toEqual([]);
    expect(p.place([])).toEqual([]);
    expect(p.place(a)).toEqual([]);
    expect(p.slots.get('a0')).toBe(first);
  });

  it('reuses the space of faces no longer wanted', () => {
    const p = new AtlasPack(1024), keep = set('keep', 4);
    p.place(keep);
    const kept = p.slots.get('keep0');
    for (let t = 0; t < 20; t++) {
      const now = Array.from({ length: 8 }, (_, i) => ({ key: `${t}:${i}`, w: 100 + ((t * 37 + i * 53) % 140), h: 80 + ((t * 71 + i * 29) % 160) }));
      expect(p.place([...keep, ...now])).toHaveLength(8);
      for (const w of [...keep, ...now]) expect(p.slots.has(w.key)).toBe(true);
      expectApart(p);
    }
    expect(p.slots.get('keep0')).toBe(kept);
  });

  it('changes nothing when the faces cannot fit', () => {
    const p = new AtlasPack(1024);
    p.place(set('a', 8));
    expect(p.place(set('b', 17))).toBeNull();
    expect(p.slots.size).toBe(8);
    expect(p.fits(set('b', 16))).toBe(true);
    expect(p.fits(set('b', 17))).toBe(false);
    p.clear();
    expect(p.place(set('b', 17), true)).toHaveLength(16);
    expectApart(p);
  });
});
