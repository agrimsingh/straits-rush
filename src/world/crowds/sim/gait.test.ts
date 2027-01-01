import { describe, expect, it } from 'vitest';
import { CLIP } from '../shared/contract';
import { City } from './city';
import { CrowdSim } from './crowd';
import { bounds, wrap } from './geom';
import { Edge, GraphBuilder } from './network';
import { emptyTile, type CitySource } from './sources';
import { CityStream } from './stream';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const rect = (a: number, b: number, c: number, d: number): [number, number][] => [[a, b], [c, b], [c, d], [a, d]];
const sim0 = (seed = 1) => { const s = new CrowdSim({ seed, tier: 2 }); s.setFocus(0, 0, 0); s.update(0); return s; };
const DT = 1 / 30;

/** Step the simulation and call `each` with every agent's displacement. */
function watch(s: CrowdSim, t: number, each: (i: number, dx: number, dy: number, dz: number) => void) {
  const was = new Map<number, number[]>();
  for (let f = 0; f < Math.round(t / DT); f++) {
    was.clear();
    for (let k = 0; k < s.buf.count; k++) { const i = s.out[k]; was.set(s.uid[i], [s.x[i], s.y[i], s.z[i]]); }
    s.update(DT);
    for (let k = 0; k < s.buf.count; k++) { const i = s.out[k], o = was.get(s.uid[i]); if (o) each(i, s.x[i] - o[0], s.y[i] - o[1], s.z[i] - o[2]); }
  }
}

describe('gait', () => {
  it('walks the way people face and keeps standing people planted', () => {
    const s = sim0();
    s.service.place({ id: 'p', owner: 't', count: 30, style: 'tourist', indoor: true, paths: [{ points: [v(-15, 0, 0), v(15, 0, 0)], width: 3, both: true, recycle: false }] });
    s.service.place({ id: 'r', owner: 't', count: 24, style: 'tourist', indoor: true, areas: [{ ring: rect(-10, 5, 10, 25), y: 0, roam: 1 }] });
    s.update(0);
    let walk = 0, crab = 0, idle = 0, drift = 0;
    watch(s, 30, (i, dx, _dy, dz) => {
      const sp = Math.hypot(dx, dz) / DT, c = s.clip[i];
      if (c >= 1 && c <= 4) { walk++; if (sp > 0.3 && Math.abs(wrap(Math.atan2(-dx, -dz) - s.h[i])) > 0.5) crab++; }
      else if (s.bl[i] >= 1) { idle++; if (sp > 0.05) drift++; }
    });
    expect(walk).toBeGreaterThan(5000); expect(idle).toBeGreaterThan(1000);
    expect(crab / walk).toBeLessThan(0.005);
    expect(drift / idle).toBeLessThan(0.005);
  });

  it('climbs steep ways as stairs, companions included', () => {
    const s = sim0();
    s.service.place({ id: 'p', owner: 't', count: 16, style: 'tourist', indoor: true, paths: [{ points: [v(0, 0, 0), v(0, 15, -30)], width: 3, both: true }] });
    s.update(0);
    const seen = new Set<number>();
    let kin = 0;
    watch(s, 5, (i) => { if (s.clip[i] >= 1 && s.clip[i] <= 4) { seen.add(s.clip[i]); if (s.lead[i] >= 0) kin++; } });
    expect(kin).toBeGreaterThan(0);
    expect([...seen].sort()).toEqual([CLIP.stairsUp, CLIP.stairsDown]);
  });

  it('eases over a ledge', async () => {
    const ring = rect(128, 100, 160, 160);
    const src: CitySource = { graph: new GraphBuilder(), anchors: [], decks: [{ ring, box: bounds(ring), y: () => 0.6, flush: true }], shelters: [], solids: [], origin: 'test', loadTile: async () => emptyTile() };
    const city = new City(src, () => 0, []);
    await new CityStream(city, 10).ensure(128, 128);
    expect(city.ledge(120, 128, 136, 128)).toBe(true);
    expect(city.ledge(100, 128, 120, 128)).toBe(false);
    const s = new CrowdSim({ seed: 2 }); s.setCity(city); s.setFocus(128, 0, 128); s.ambientScale = 0; s.update(0);
    s.spawnParty(new Edge([100, 0, 128, 180, 0, 128], 1.5), true, 1e9, 24, 1, 1, 3);
    s.update(0);
    let worst = 0;
    watch(s, 6, (_i, _dx, dy) => { worst = Math.max(worst, Math.abs(dy)); });
    expect(s.y[0]).toBeCloseTo(0.6);
    expect(worst).toBeLessThan(0.05);
  });
});

describe('around a standing player', () => {
  it('commits to one side and keeps companions together', () => {
    for (const seed of [1, 2, 3]) {
      const s = sim0(seed);
      s.service.place({ id: 'p', owner: 't', count: 12, seed, style: 'tourist', indoor: true, paths: [{ points: [v(0, 0, -20), v(0, 0, 20)], width: 4, both: true }] });
      Object.assign(s.walker, { x: 0, y: 0, z: 0 }); s.hasWalker = true;
      Object.assign(s.berth.cam, { x: 0, y: 2, z: 3 }); s.berth.follow = true;
      s.update(0);
      const side = new Map<number, number>();
      let near = Infinity, flips = 0, rounds = 0, gap = 0, slow = 0, n = 0;
      watch(s, 40, (i) => {
        const d = Math.hypot(s.x[i], s.z[i]);
        if (s.time > 3) near = Math.min(near, d);
        if (s.time > 3 && d < 4) { n++; if (s.spd[i] < 0.4) slow++; if (s.lead[i] >= 0) gap = Math.max(gap, Math.hypot(s.x[i] - s.x[s.lead[i]], s.z[i] - s.z[s.lead[i]])); }
        if (s.lead[i] >= 0) return;
        const w = s.way[i], o = side.get(s.uid[i]);
        if (w) { if (!o) rounds++; else if (o !== w) flips++; side.set(s.uid[i], w); } else side.delete(s.uid[i]);
      });
      expect(rounds).toBeGreaterThan(0); expect(flips).toBe(0);
      expect(near).toBeGreaterThan(0.6);
      expect(gap).toBeLessThan(4);
      expect(slow / n).toBeLessThan(0.15);
    }
  });
});

describe('meeting and turning', () => {
  const street = (seed: number) => { const s = sim0(seed); s.ambientScale = 0; return s; };
  const party = (s: CrowdSim, e: Edge, at: number, dir: number, n: number) => {
    const L = s.n; expect(s.spawnParty(e, true, 1e9, at, dir, n, 3)).toBe(n); s.update(0); return L;
  };

  it('lets oncoming parties pass in separate streams', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = street(seed), e = new Edge([0, 0, 40, 0, 0, -40], 1.5);
      const A = party(s, e, 35, 1, 3), B = party(s, e, 45, -1, 3);
      let gap = Infinity, slow = 0, n = 0;
      watch(s, 10, (i) => {
        n++; if (s.spd[i] < 0.4) slow++;
        if (i < B) for (let j = B; j < B + 3; j++) gap = Math.min(gap, Math.hypot(s.x[i] - s.x[j], s.z[i] - s.z[j]));
      });
      expect(gap).toBeGreaterThan(0.9);
      expect(slow / n).toBeLessThan(0.05);
      expect(s.z[A]).toBeLessThan(s.z[B] - 4);
    }
  });

  it('walks an about-turn round a short arc', () => {
    const s = street(1), L = party(s, new Edge([0, 0, 40, 0, 0, -40], 2), 30, 1, 2);
    watch(s, 2, () => {});
    (s as any).reverse(L);
    let still = 0;
    watch(s, 3, (i, dx, _dy, dz) => { if (Math.abs(s.turn[i]) > 1 && Math.hypot(dx, dz) / DT < 0.2) still++; });
    expect(still).toBeLessThan(6);
    expect(s.vz[L]).toBeGreaterThan(0.5); expect(s.vz[L + 1]).toBeGreaterThan(0.5);
  });

  it('eases the slope shown and keeps companions on one side of a handrail', () => {
    const s = street(1), e = new Edge([0, 0, 20, 0, 0, 10, 0, 5, 0, 0, 5, -3, 0, 10, -13, 0, 10, -25], 1.65);
    e.deck = true; e.rails = [{ s0: 10, s1: 33, at: [0], half: 1.6 }];
    const L = party(s, e, 4, 1, 3);
    let last = 0, step = 0, split = 0;
    for (let f = 0; f < 30 * 30; f++) {
      s.update(DT);
      for (let k = 0; k < s.buf.count; k++) if (s.out[k] === L) { step = Math.max(step, Math.abs(s.buf.slope[k] - last)); last = s.buf.slope[k]; }
      for (let j = L + 1; j < L + 3; j++) if (s.s[j] > 11 && s.s[j] < 32 && s.x[j] * s.x[L] <= 0) split++;
    }
    expect(s.s[L]).toBeGreaterThan(25);
    expect(step).toBeLessThan(0.05); expect(split).toBe(0);
  });
});
