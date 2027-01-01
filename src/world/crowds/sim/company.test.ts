import { describe, expect, it } from 'vitest';
import type { WalkSpace } from '../../../explore/api';
import type { CrowdSpot } from '../api';
import { BODY, FLAG } from '../shared/contract';
import { CrowdSim } from './crowd';
import { headingOf } from './geom';
import { likeness, lookOf } from './wardrobe';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const rect = (a: number, b: number, c: number, d: number): [number, number][] => [[a, b], [c, b], [c, d], [a, d]];
const run = (s: CrowdSim, t: number) => { for (let i = 0; i < Math.round(t * 30); i++) s.update(1 / 30); };
const sim0 = () => { const s = new CrowdSim({ seed: 1 }); s.setFocus(0, 0, 0); s.update(0); return s; };
const floor: WalkSpace = { id: 'room', ring: rect(-100, -100, 100, 100), minY: -1, maxY: 5, groundAt: () => ({ y: 0 }), wallAt: (p, r) => (p.x + r > 50 ? { nx: -1, nz: 0, depth: p.x + r - 50 } : null) };

describe('indoor company', () => {
  it('dresses companions differently and staggers larger parties', () => {
    const s = sim0();
    s.service.place({ id: 'interiors:flower-dome-baobabs', owner: 'interiors', count: 40, style: 'tourist', indoor: true, paths: [{ points: [v(-60, 0, 0), v(60, 0, 0)], width: 3, both: true }] });
    s.update(0); run(s, 3);
    let alike = 0, n = 0, deep = 0, most = 0;
    for (let k = 0; k < s.buf.count; k++) {
      const i = s.out[k], L = s.lead[i];
      most = Math.max(most, s.kids[i]);
      if (L < 0) continue;
      if (s.slotN[i] < 4) n++;
      if (s.slotN[i] < 4 && likeness(lookOf(s.seed[i], s.style[i], s.body[i]), lookOf(s.seed[L], s.style[L], s.body[L])) > 1) alike++;
      if (s.slotN[i] > 1 && Math.abs(s.x[i] - s.x[L]) > 0.6) deep++;
    }
    expect(most).toBeGreaterThanOrEqual(5);
    expect(alike / n).toBeLessThan(0.15); expect(deep).toBeGreaterThan(5);
  });
  it('spreads waiting commuters over both sides of a platform', () => {
    const s = sim0(), spots: CrowdSpot[] = [];
    for (let k = 0; k < 30; k++) for (const q of [-1, 1]) spots.push({ pos: v(k * 3 - 45, 0, q * 4), heading: headingOf(0, q), pose: 'wait' });
    s.service.place({ id: 'transit:test:upper', owner: 'transit', count: 8, style: 'commuter', indoor: true, spots });
    s.update(0);
    let a = 0;
    for (let k = 0; k < s.buf.count; k++) if (s.buf.z[k] > 0) a++;
    expect(s.buf.count).toBe(8); expect(a).toBe(4);
  });
  it('seats companions at the same tables', () => {
    const s = sim0(), spots: CrowdSpot[] = [];
    for (let t = 0; t < 20; t++) for (let k = 0; k < 3; k++) {
      const a = Math.cos(k * Math.PI / 2) * 0.8, b = Math.sin(k * Math.PI / 2) * 0.8;
      spots.push({ pos: v((t % 5) * 5 + a, 0, Math.floor(t / 5) * 5 + b), heading: headingOf(-a, -b) + 0.1, pose: 'eat', seatHeight: 0.45 });
    }
    s.service.place({ id: 'hall', owner: 'interiors', count: 24, style: 'hawker', indoor: true, spots });
    s.update(0);
    const per = new Map<number, number>();
    for (let k = 0; k < s.buf.count; k++) { const t = Math.round(s.buf.x[k] / 5) * 10 + Math.round(s.buf.z[k] / 5); per.set(t, (per.get(t) ?? 0) + 1); }
    expect(s.buf.count).toBe(24);
    expect(per.size).toBeLessThan(13);
  });
  it('walks parties together along paths and across areas', () => {
    const w = sim0();
    const h = w.service.place({ id: 'p', owner: 't', count: 30, style: 'tourist', indoor: true, paths: [{ points: [v(-30, 0, 0), v(30, 0, 0)], width: 3, both: true }] });
    const r = w.service.place({ id: 'r', owner: 't', count: 20, style: 'tourist', indoor: true, areas: [{ ring: rect(-15, 10, 15, 40), y: 0, roam: 1 }] });
    for (let n = 0; n < 8; n++) {
      run(w, 10);
      let pairs = 0;
      for (let k = 0; k < w.buf.count; k++) {
        const i = w.out[k], L = w.lead[i];
        if (L < 0) { expect(w.body[i]).not.toBe(BODY.child); continue; }
        pairs++;
        expect(Math.hypot(w.x[i] - w.x[L], w.z[i] - w.z[L])).toBeLessThan(5);
        expect(w.base[i] & FLAG.sheltered).toBeTruthy();
      }
      expect(pairs).toBeGreaterThan(12); expect(h.active).toBe(30); expect(r.active).toBe(20);
    }
    h.setCount(10); run(w, 3); expect(h.active).toBe(10);
    h.setCount(30); run(w, 3); expect(h.active).toBe(30);
  });
  it('adds companions only on open floor and leaves fixed groups alone', () => {
    const s = sim0(); s.spaces = () => [floor];
    const spots: CrowdSpot[] = Array.from({ length: 20 }, (_, i) => ({ pos: v(49.6, 0, i * 4 - 40), heading: headingOf(1, 0), pose: 'look' }));
    const paths = [{ points: [v(45, 0, -40), v(45, 0, 40)], width: 3, both: true }];
    s.service.place({ id: 'a', owner: 'interiors', count: 20, style: 'tourist', indoor: true, spots, paths });
    s.service.place({ id: 'b', owner: 'interiors', count: 20, style: 'tourist', indoor: true, fixedCount: true, spots, paths });
    const [a, b] = s.groups;
    expect(a!.nSpots).toBeGreaterThan(25);
    expect(a!.spots.every((p) => p.x <= 49.71)).toBe(true);
    expect(b!.nSpots).toBe(20); expect(b!.social).toBe(false);
  });
});

describe('on-foot player', () => {
  it('gives a running player an early, wide berth', () => {
    const s = sim0();
    s.service.place({ id: 'w', owner: 't', count: 8, fixedCount: true, paths: [{ points: [v(0, 0, 40), v(0, 0, -40)], width: 6 }] });
    s.hasWalker = true;
    let min = Infinity, early = 0;
    for (let z = 45; z > -45; z -= 6 / 30) {
      Object.assign(s.walker, { x: 0, y: 0, z, vx: 0, vz: -6 }); s.update(1 / 30);
      for (let k = 0; k < s.buf.count; k++) { const i = s.out[k], d = Math.hypot(s.x[i], s.z[i] - z); min = Math.min(min, d); if (s.sub[i] === 3) early = Math.max(early, d); }
    }
    expect(min).toBeGreaterThan(1); expect(early).toBeGreaterThan(7);
  });
  it('keeps the stretch behind a third-person player clear', () => {
    const s = sim0(); s.spaces = () => [floor];
    s.service.place({ id: 'a', owner: 't', count: 1, spots: [{ pos: v(0, 0, 0), heading: 0, pose: 'stand' }] });
    s.update(0);
    const i = s.out[0];
    Object.assign(s.walker, { x: 0, y: 0, z: -1.5 }); s.hasWalker = true;
    Object.assign(s.berth.cam, { x: 0, y: 2, z: 1.5 });
    run(s, 2);
    expect(Math.hypot(s.x[i], s.z[i])).toBeLessThan(0.1);
    s.berth.follow = true; run(s, 5);
    expect(Math.abs(s.x[i])).toBeGreaterThan(1);
    s.walker.x = 10; s.berth.cam.x = 10; run(s, 6);
    expect(Math.hypot(s.x[i], s.z[i])).toBeLessThan(0.3);
  });
});
