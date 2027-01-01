import { describe, expect, it } from 'vitest';
import { HERO_MATS, HERO_ROOMS } from '../api';
import { tables } from '../textures';

const lib = (mats: readonly string[], rooms: readonly string[]) => ({
  materials: mats.map((name) => ({ name, size: 2, avg: [0.3, 0.3, 0.3] as [number, number, number], rough: 0.5, metal: 0 })),
  rooms: rooms.map((name, i) => ({ name, first: i * 4, count: 4, avg: [0.3, 0.3, 0.3] as [number, number, number] })),
});
const layer = (t: ReturnType<typeof tables>, n: (typeof HERO_MATS)[number]) => t.mats[HERO_MATS.indexOf(n) * 12 + 7];
const first = (t: ReturnType<typeof tables>, n: (typeof HERO_ROOMS)[number]) => t.sets[HERO_ROOMS.indexOf(n) * 8];

describe('hero material tables', () => {
  it('keeps baked indices', () => {
    expect([HERO_MATS[23], HERO_MATS[24], HERO_MATS[30], HERO_ROOMS[9], HERO_ROOMS[10], HERO_ROOMS[11]])
      .toEqual(['glass-clear', 'clay-roof', 'panel', 'dark', 'home', 'kopitiam']);
  });
  it('uses matching layers when present', () => {
    const t = tables(lib(HERO_MATS, HERO_ROOMS));
    HERO_MATS.forEach((n, i) => expect(layer(t, n)).toBe(i));
    HERO_ROOMS.forEach((n, i) => expect(first(t, n)).toBe(i * 4));
  });
  it('substitutes stand-ins for an older library', () => {
    const t = tables(lib(HERO_MATS.slice(0, 24), HERO_ROOMS.slice(0, 10)));
    expect(layer(t, 'plaster-rough')).toBe(layer(t, 'plaster'));
    expect(layer(t, 'panel')).toBe(layer(t, 'paint'));
    expect(first(t, 'home')).toBe(first(t, 'hotel'));
    expect(first(t, 'kopitiam')).toBe(first(t, 'cafe'));
    const bare = tables(lib(['concrete'], ['office']));
    expect(layer(bare, 'brick')).toBe(0);
    expect(first(bare, 'home')).toBe(0);
  });
});
