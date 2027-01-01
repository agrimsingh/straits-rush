import { describe, expect, it } from 'vitest';
import { wrapAngle, type Vec3 } from '../../../../core/math';
import { BoatPath, builtinRoute, usableRoute } from './path';
import type { BoatRoute } from './types';
import { Voyage, type VoyageEvent } from './voyage';

const v3 = (x: number, z: number, y = 1): Vec3 => ({ x, y, z });
function oval(loop = true, names = 3): BoatRoute {
  const points: Vec3[] = [];
  const N = 24;
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; if (loop || i < N * 0.8) points.push(v3(-400 + Math.cos(t) * 220, Math.sin(t) * 80)); }
  const stops = Array.from({ length: names }, (_, k) => {
    const p = points[2 + k * 6];
    return { id: `s${k}`, name: `Stop ${k} Jetty`, pos: p, heading: NaN, landing: v3(p.x + 5, p.z + 5, 4) };
  });
  return { id: 'test', points, stops, loop };
}
function run(v: Voyage, secs: number, throttle = 0, each?: () => boolean | void) {
  for (let t = 0; t < secs; t += 1 / 60) { v.update(1 / 60, throttle); if (each?.()) return; }
}
const builtin = new BoatPath(builtinRoute(1, () => 4));

describe('boat path', () => {
  it('is continuous around the loop seam', () => {
    const p = new BoatPath(oval());
    let prev = p.pose(0);
    for (let s = 0.5; s <= p.length + 5; s += 0.5) {
      const q = p.pose(s);
      expect(Math.hypot(q.x - prev.x, q.z - prev.z)).toBeLessThan(0.6);
      expect(Math.abs(wrapAngle(q.heading - prev.heading))).toBeLessThan(0.03);
      prev = q;
    }
  });

  it('serves the river and the bay and passes under bridges', () => {
    expect(builtin.calls.length).toBe(7);
    expect(builtin.calls.some((c) => c.stop.pos.x < -600)).toBe(true);
    expect(builtin.calls.some((c) => c.stop.pos.x > 300)).toBe(true);
    const names = new Set(builtin.crossings.map((c) => c.name));
    for (const n of ['Coleman Bridge', 'Elgin Bridge', 'Cavenagh Bridge', 'Anderson Bridge', 'Esplanade Bridge']) expect(names.has(n)).toBe(true);
    // Comfortable turns: radius stays above about ten metres.
    const kmax = Math.max(...Array.from(builtin.k, Math.abs));
    expect(1 / kmax).toBeGreaterThan(9);
  });

  it('pulls the path across to a berth beside the centreline', () => {
    const r = oval(), s = r.stops[0];
    r.stops[0] = { ...s, pos: v3(s.pos.x + 6, s.pos.z + 4) };
    const p = new BoatPath(r);
    expect(Math.min(...p.calls.map((c) => Math.hypot(c.stop.pos.x - s.pos.x - 6, c.stop.pos.z - s.pos.z - 4)))).toBeLessThan(1.5);
    expect(p.calls[0].stop.name).toBe('Stop 0');
  });

  it('rejects empty routes', () => {
    expect(usableRoute({ id: 'x', points: [], stops: [] })).toBe(false);
    expect(usableRoute(oval())).toBe(true);
  });
});

describe('voyage', () => {
  it('accelerates gently and stops exactly at each berth in order', () => {
    const p = new BoatPath(oval()), seen: VoyageEvent[] = [];
    const v = new Voyage(p, 0, (e) => seen.push(e));
    run(v, 2.5);
    expect(v.phase).toBe('sailing');
    expect(v.v).toBeLessThan(1);
    let last = v.v, maxDv = 0;
    run(v, 600, 0, () => { if (v.phase === 'sailing') maxDv = Math.max(maxDv, Math.abs(v.v - last) * 60); last = v.v; return seen.filter((e) => e.type === 'arrive').length === 4; });
    expect(seen.flatMap((e) => (e.type === 'arrive' ? [e.call] : []))).toEqual([1, 2, 0, 1]);
    expect(v.v).toBe(0);
    expect(v.s).toBe(p.calls[1].s);
    expect(maxDv).toBeLessThan(3);
  });

  it('covers the whole built-in circuit and reports bridges', () => {
    const seen: VoyageEvent[] = [];
    const v = new Voyage(builtin, 1, (e) => seen.push(e));
    for (let t = 0; t < 1200 && seen.filter((e) => e.type === 'arrive').length < 7; t += 1 / 20) v.update(1 / 20, 1);
    expect(seen.filter((e) => e.type === 'arrive').length).toBe(7);
    expect(seen.some((e) => e.type === 'bridge' && e.name === 'Coleman Bridge')).toBe(true);
  });

  it('keeps a request to get off through any skip', () => {
    const seen: VoyageEvent[] = [];
    const v = new Voyage(builtin, 2, (e) => seen.push(e));
    run(v, 5);
    expect(v.toggleRequest()).toBe(true);
    v.skip();
    expect(v.phase).toBe('docked');
    expect(v.call).toBe(3);
    expect(v.requested).toBe(true);
    expect(seen.at(-1)).toEqual({ type: 'arrive', call: 3 });
    // A second press while getting off changes nothing.
    expect(v.skip()).toBeNull();
    expect(v.call).toBe(3);
    run(v, 20);
    expect([v.phase, v.call, v.requested]).toEqual(['docked', 3, true]);

    v.requested = false; v.depart();
    v.place(builtin.calls[4].s - 20, 4);
    v.toggleRequest(); v.skip();
    expect([v.phase, v.call, v.requested]).toEqual(['docked', 4, true]);
  });

  it('skips between sights on a long leg and berths briskly', () => {
    const v = new Voyage(builtin, 2);
    run(v, 5);
    const names: string[] = [];
    for (let i = 0; i < 8; i++) {
      const p = v.skip()!;
      expect(v.call).toBe(3);
      if (p.kind !== 'sight') break;
      names.push(p.sight.name);
      run(v, 1);
    }
    expect(names).toContain('Boat Quay');
    expect(names.length).toBeGreaterThanOrEqual(2);
    expect(v.remaining).toBeLessThan(40);
    let t = 0;
    run(v, 30, 0, () => { t += 1 / 60; return v.phase === 'docked'; });
    expect(v.phase).toBe('docked');
    expect(t).toBeLessThan(10);
    v.skip();
    expect(v.call).toBe(4);
  });

  it('announces bridges before reaching them', () => {
    const c = builtin.crossings.find((q) => q.name === 'Elgin Bridge')!;
    let at = -1;
    const v = new Voyage(builtin, 2, (e) => { if (e.type === 'bridge' && at < 0) at = v.s; });
    v.place(c.s - 100, 7);
    run(v, 30, 0, () => at >= 0);
    expect(c.s - at).toBeGreaterThan(50);
  });

  it('goes faster on request', () => {
    const a = new Voyage(builtin, 2), b = new Voyage(builtin, 2);
    run(a, 30, 1); run(b, 30, 0);
    expect(builtin.ahead(builtin.calls[2].s, a.s)).toBeGreaterThan(builtin.ahead(builtin.calls[2].s, b.s) + 20);
  });

  it('handles open paths and a single stop', () => {
    const seen: VoyageEvent[] = [];
    const o = new Voyage(new BoatPath(oval(false)), 2, (e) => seen.push(e));
    run(o, 300, 1, () => o.phase === 'ended');
    expect(seen.at(-1)).toEqual({ type: 'end' });
    o.skip();
    expect(o.call).toBe(0);

    const one: VoyageEvent[] = [];
    const v = new Voyage(new BoatPath(oval(true, 1)), 0, (e) => one.push(e));
    run(v, 400, 1, () => one.some((e) => e.type === 'arrive'));
    expect(v.phase).toBe('docked');
  });
});
