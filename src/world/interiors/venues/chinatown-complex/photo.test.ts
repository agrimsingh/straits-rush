import { describe, expect, it } from 'vitest';
import { Batch } from '../../kit/batch';
import { generate } from './build';
import { stall } from './fittings';
import { FOOD, foodOf, hungAt, mixedRice, shown, stockAt } from './food';
import * as L from './layout';
import { CP } from './patterns';
import { usePhotos, type Photos } from './photo';
import { makeSigns } from './signs';
import { TENANTS } from './tenants';

function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }

// Stand-in metadata, so the photographed path is exercised without assets.
const one = { r: [0, 0, 0.1, 0.1] as [number, number, number, number], h: [1, 1, 0, 50, 50, 99], s: Array.from({ length: 21 }, () => [0.1, 0.9]).flat(), a: 0.6, o: [0, 0.1, 0.6], l: [0.8, 0.6, 0.4, 0.2, 0], t: Array(240).fill(70) };
const asked = new Set<string>();
const photos = new Proxy({} as Photos, { get: (_t, k: string) => { asked.add(k); return one; } });

describe('chinatown-complex photographs', () => {
  const sg = run(makeSigns(null)), G = run(generate(sg, 1, -0.15, undefined, photos));
  it('dresses stalls, meals and the market within budget', () => {
    let tris = 0, shown = 0;
    for (const b of [G.main, G.low, ...G.chunks.map((c) => c.c)].flatMap((c) => [c.b, c.g, c.d, c.gl, c.m])) {
      tris += b.ni / 3;
      for (let i = 0; i < b.count; i++) {
        if (b.surf.a[i * 4 + 3] === CP.photo) shown++;
        const [x, y, z] = [b.pos.a[i * 3], b.pos.a[i * 3 + 1], b.pos.a[i * 3 + 2]];
        if (!(y < 10 && x > L.HALL.x0 - 1 && x < L.HALL.x1 + 1 && z > -3.5 && z < L.HALL.z1 + 1)) throw new Error(`stray vertex ${x},${y},${z}`);
      }
    }
    expect(shown).toBeGreaterThan(10000);
    expect(G.low.b.ni / 3).toBeLessThan(40000);
    expect(tris).toBeLessThan(600000);
    for (const n of ['wok', 'noodle', 'soup', 'chang0', 'hen', 'henL', 'gifts', 'toys', 'wedding']) expect(asked.has(n)).toBe(true);
  });
  const specialty = TENANTS.filter((t) => t.kind !== 'drink' && !mixedRice(t));
  it('gives every specialty stall its own signature dish', () => {
    const byDish = new Map<number, string>();
    for (const t of specialty) {
      const d = t.menu[0], f = foodOf(d), same = ({ 'Ikan Bilis Yong Tau Fu': 'Yong Tau Foo', 'Beef Brisket Noodles': 'Beef Noodle Soup' } as Record<string, string>)[d[1]] ?? d[1];
      expect(f, `${t.en}: ${d[1]}`).toBeDefined();
      // Only stalls selling the same dish share a picture.
      expect(byDish.get(f!.dish) ?? same, t.en).toBe(same);
      byDish.set(f!.dish, same);
      expect(shown(t, 0)).toEqual(f!.tray !== undefined ? { tray: f!.tray } : { dish: f!.dish });
    }
    for (const t of TENANTS) if (t.kind !== 'drink') for (const d of t.menu) expect(foodOf(d), d[1]).toBeDefined();
  });
  it('shows only food from the menu at specialty stalls', () => {
    for (const s of L.stalls) {
      if (!s.open || s.kind === 'drink' || mixedRice(s)) continue;
      const mine = s.menu.map((d) => FOOD[d[1]]), ok = new Set(mine.flatMap((f) => [`dish${f.dish}`, `tray${f.tray}`]));
      for (let k = 0; k < 12; k++) {
        const v = shown(s, k)!, p = stockAt(s, k);
        expect(ok.has('tray' in v ? `tray${v.tray}` : `dish${v.dish}`)).toBe(true);
        if (p !== undefined) expect(ok.has(`dish${p}`)).toBe(true);
      }
      asked.clear();
      usePhotos(photos); run(stall(new Batch(), new Batch(), new Batch(), s, sg.sets[s.i], sg.decals)); usePhotos(null);
      const food = [...asked].filter((n) => /^(dish|tray)\d/.test(n));
      expect(food.length, s.en).toBeGreaterThan(0);
      for (const n of food) expect(ok.has(n), `${s.en} shows ${n}`).toBe(true);
      expect([...asked].some((n) => n.startsWith('chang'))).toBe(s.look === 'jiaji');
    }
    const duck = TENANTS.find((t) => t.menu[0][1] === 'Braised Duck Rice')!;
    expect([hungAt(duck, 0, false), hungAt(duck, 1, true)]).toEqual(['duck', 'duck']);
  });
  it('opens deeper views at the edges of the hall', () => expect(G.views.length).toBe(4));
});
