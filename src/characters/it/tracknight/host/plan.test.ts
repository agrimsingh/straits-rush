import { describe, expect, it } from 'vitest';
import { fillAround, Grid } from './extras';
import { allot, chooseLevels, Cover, LODS, rankOf, Caster, setFor, TRIS, zoneAt } from './plan';

describe('tracknight plan', () => {
  it('chooses levels within the limits', () => {
    expect(chooseLevels([2000, 800, 300, 100])).toEqual([0, 1, 2, 3]);
    expect(chooseLevels([3200, 1200, 400])).toEqual([-1, -1, -1, -1]);
    expect(chooseLevels([1500, 700, 280, 90])).toEqual([0, 1, 2, 3]);
  });
  it('grades detail within budget', () => {
    const n = 312, out = new Uint8Array(n), dist = Float32Array.from({ length: n }, (_, i) => 8 + i * 0.035), none = new Float32Array(n);
    const used = allot(n, dist, none, new Int8Array(n).fill(-1), LODS, (_, l) => TRIS[l]!, out, 240000);
    expect(used).toBeLessThanOrEqual(240000);
    expect(used).toBeGreaterThan(230000);
    expect(out[0]).toBe(0);
    for (let i = 1; i < n; i++) expect(out[i]! - out[i - 1]!).toBeGreaterThanOrEqual(0);
    expect(out.filter((l) => l === 0).length).toBeGreaterThan(30);
    expect(out.filter((l) => l === 3).length).toBe(0);
  });
  it('uses distance alone while everything fits', () => {
    const out = new Uint8Array(4);
    allot(4, [5, 25, 60, 120], [1, 1, 1, 0], [-1, -1, -1, -1], LODS, (_, l) => TRIS[l]!, out, 240000);
    expect([...out]).toEqual([0, 1, 2, 3]);
  });
  it('takes savings from covered bodies', () => {
    const n = 400, out = new Uint8Array(n), cov = Float32Array.from({ length: n }, (_, i) => i % 2);
    allot(n, new Float32Array(n).fill(10), cov, new Int8Array(n).fill(-1), LODS, (_, l) => TRIS[l]!, out, 240000);
    const sum = (c: number) => out.reduce((a, l, i) => a + (i % 2 === c ? TRIS[l]! : 0), 0);
    expect(sum(0)).toBeGreaterThan(2 * sum(1));
  });
  it('measures cover from nearer bodies', () => {
    const C = new Cover();
    expect(C.add(0.4, 0.4, 0.5, 0.7)).toBe(0);
    C.add(0.4, 0.4, 0.5, 0.7);
    expect(rankOf(10, C.add(0.42, 0.45, 0.48, 0.65))).toBeGreaterThan(rankOf(15, 0));
  });
  it('adds people clear of each other and of blocked ground', () => {
    const leads = Array.from({ length: 20 }, (_, i) => ({ i, id: 0x40000000 + i, x: i * 1.6, y: 0, z: 0, yaw: 0 }));
    const G = new Grid(); for (const l of leads) G.add(l);
    const out = fillAround(leads, G, 0.5, (_x, y, z) => (z < 1.2 ? y : NaN));
    expect(out).toHaveLength(10);
    const all = [...leads, ...out];
    for (const e of out) {
      expect(e.z).toBeLessThan(1.2);
      for (const o of all) if (o !== e) expect(Math.hypot(o.x - e.x, o.z - e.z)).toBeGreaterThan(0.5);
    }
  });
  it('picks the set of a track after dusk', () => {
    const m = { sets: [{ fit: 'a', tracks: ['chinatown-sprint'], place: {}, zones: [{ zone: 'office', s: [0, 300] as [number, number] }] }] };
    expect(setFor(m, 'chinatown-sprint', 19.3)?.fit).toBe('a');
    expect(setFor(m, 'chinatown-sprint', 12)).toBeNull();
    expect(setFor(m, 'river-run', 20)).toBeNull();
    expect(zoneAt(m.sets[0]!, 100)).toBe('office');
    expect(zoneAt(m.sets[0]!, 400)).toBe('');
  });
  it('casts people of the zone and keeps twins apart', () => {
    const C = new Caster(Array.from({ length: 12 }, (_, i) => ({ senior: false, h: 1.7, weight: 1, zone: i < 6 ? 'office' : 'street', pose: 'watch' })));
    const got = Array.from({ length: 5 }, (_, i) => C.pick(i, i * 0.7, 0, { senior: false, short: false, zone: 'office' }));
    expect(new Set(got).size).toBe(5);
    const apart = Array.from({ length: 200 }, (_, i) => C.pick(i, 100 + i * 20, 0, { senior: false, short: false, zone: 'office' }));
    expect(apart.filter((k) => k < 6).length).toBeGreaterThan(130);
  });
});
