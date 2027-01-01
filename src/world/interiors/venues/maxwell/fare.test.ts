import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dishesNear, dishesOf, FARE, hungOf, traysOf } from './fare';
import { stalls, tables } from './layout';
import { menuOf } from './menus';

const at = (n: number) => stalls.find((s) => s.n === n)!;

describe('Maxwell food', () => {
  it('has its own image for the signature dish of every trading food stall', () => {
    const missing = stalls.filter((s) => s.open && s.kind !== 'drink' && !FARE.has(menuOf(s)[0][1])).map((s) => `${s.n} ${menuOf(s)[0][1]}`);
    expect(missing).toEqual([]);
  });

  it('names only images the baker produces', () => {
    const src = readFileSync(new URL('./bake/bake.py', import.meta.url), 'utf8');
    const list = (name: string) => new Set([...src.slice(src.indexOf(`${name} = {`)).split('}')[0].matchAll(/'[^']+': '([^']+)'/g)].flatMap((m) => m[1].split(' ')));
    const dishes = list('DISHES'), trays = list('TRAYS');
    for (const f of FARE.values()) {
      if (f.dish) expect(dishes.has(f.dish), f.dish).toBe(true);
      if (f.tray) expect(trays.has(f.tray), f.tray).toBe(true);
    }
  });

  it('keeps specialty stalls to their own food', () => {
    expect(traysOf(at(78))).toEqual(['satay']);
    expect(traysOf(at(5))).toEqual(['oysterCake']);
    expect(traysOf(at(101))[0]).toBe('popiah');
    expect(dishesOf(at(57))[0]).toBe('peanutSoup');
    expect(hungOf(at(10))).toEqual(['hen']);
    expect(hungOf(at(93))[0]).toBe('duck');
  });

  it('serves every table from nearby stalls', () => {
    for (const t of tables) expect(dishesNear(t).length).toBeGreaterThan(0);
  });
});
