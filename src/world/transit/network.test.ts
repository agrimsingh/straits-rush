import { describe, expect, it } from 'vitest';
import { Dispatch, doorsOpening } from './dispatch';
import { Network, crowding, doorCurve, profile } from './network';

const net = new Network();

describe('transit network', () => {
  it('reports one door event per opening and closing', () => {
    let was = false, prev = 0; const seen: boolean[] = [];
    for (let d = 0; d < 45; d += 1 / 60) {
      const o = doorCurve(d, 45), now = doorsOpening(was, prev, o);
      if (now !== was) seen.push(now);
      was = now; prev = o;
    }
    expect(seen).toEqual([true, false]);
  });

  it('covers a hop in the scheduled time', () => {
    expect(profile(900, 80, 80).d).toBe(900);
    expect(profile(900, 80, 79.9).d).toBeGreaterThan(899);
    expect(profile(2000, 60, 59.99).d).toBeGreaterThan(1999);
  });
  it('runs frequent daytime service at Bayfront', () => {
    for (const id of ['DTL_MAIN:0', 'DTL_MAIN:1', 'CCL:0', 'CCL:1']) {
      const r = net.route(id)!, k = r.stopIndex('bayfront');
      const n = r.nextAt(k, 12 * 3600, 6);
      expect(n).toHaveLength(6);
      expect(n[5].eta).toBeLessThan(3600);
      const S = r.stops[k], st = r.state(n[0].trip, r.trips[n[0].trip].t0 + S.arr + 10)!;
      expect(st.dwelling).toBe(true); expect(st.doors).toBe(1);
    }
  });
  it('shortens long waits, also out of hours', () => {
    for (const t of [3 * 3600, 13 * 3600, 23.99 * 3600]) {
      const d = new Dispatch(net.route('CCL:1')!, 'bayfront', 300);
      d.hurry(t, 45, 15);
      expect(d.next(t, 1)[0].eta).toBeLessThanOrEqual(45);
      expect(d.step(t + 60, 0)?.route.id).toBe('CCL:1');
    }
  });
  it('is busier in the evening than at night', () => {
    const s = net.stations.get('bayfront')!;
    expect(crowding(s, 18 * 3600)).toBeGreaterThan(crowding(s, 3 * 3600));
  });
});
