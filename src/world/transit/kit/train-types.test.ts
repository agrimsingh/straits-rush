import { describe, expect, it } from 'vitest';
import { Network, tripStops } from '../network';
import { displayState } from '../runtime/ride';
import type { G } from './atlas';
import { consist } from './stock';
import { STYLES, buildCar } from './train';
import { LINE_DISPLAYS, drawDisplay } from './train-signs';
import { SIX, detailedCars } from './train-types';

const net = new Network();
const LINES: [string, string][] = [['NSL', 'raffles-place'], ['EWL', 'raffles-place'], ['NEL', 'chinatown']];

/** Canvas stand-in that records text and fill colours. */
function recorder() {
  const texts: string[] = [], fills = new Set<string>();
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => (k in o ? o[k] : k === 'measureText' ? (s: string) => ({ width: s.length * 7 }) : k === 'fillText' ? (s: string) => texts.push(s) : () => {}),
    set: (o, k: string, v) => { o[k] = v; if (k === 'fillStyle' || k === 'strokeStyle') fills.add(v as string); return true; },
  }) as unknown as G;
  return { g, texts, fills };
}

describe.each(LINES)('%s stock', (line, home) => {
  const routes = net.routes.filter((r) => r.line === line);
  it('has its own type', () => {
    expect(SIX[STYLES[line].id]).toBeDefined();
    expect(Object.values(STYLES).filter((s) => s.id === STYLES[line].id)).toHaveLength(1);
    expect(net.line(line)!.cars).toBe(6);
  });
  it('lists consecutive stops through to each terminus', () => {
    const order = net.line(line)!.stations.map((s) => s[1]);
    for (const r of routes) {
      const seen = new Set<string>();
      r.trips.forEach((t, i) => {
        const key = `${t.a}${t.b}${t.head}`; if (seen.has(key)) return; seen.add(key);
        const run = tripStops(net, r, i), idx = run.stops.map((s) => order.indexOf(s.code));
        expect(run.terminus).toBe(true);
        expect(net.stations.get(run.stops[run.stops.length - 1].station)!.name).toBe(t.head);
        const step = idx[1] - idx[0];
        expect(Math.abs(step)).toBe(1);
        idx.forEach((v, j) => expect(v).toBe(idx[0] + j * step));
      });
    }
  });
  it('draws its own route display', () => {
    const r = routes[0], k = r.stopIndex(home), S = r.stops[k], trip = r.nextAt(k, 12 * 3600, 1)[0].trip, t0 = r.trips[trip].t0;
    const dwell = displayState(net, r.state(trip, t0 + S.arr + 10)!, home)!, move = displayState(net, r.state(trip, t0 + S.arr + S.dwell + 20)!, home)!;
    for (const flip of [false, true]) {
      const a = recorder(); drawDisplay(a.g, 1000, 104, dwell, true, line, flip);
      expect(a.fills.has(LINE_DISPLAYS[line].line)).toBe(true);
      expect(a.texts.join('|')).toContain(dwell.dest);
      expect(a.texts.join('|')).toContain('Doors open on this side');
      expect(a.texts).toContain(dwell.stops[dwell.focus + 1].name);
      const b = recorder(); drawDisplay(b.g, 1000, 104, move, true, line, flip);
      expect(b.texts.join('|')).not.toContain('Doors');
    }
  });
  it('keeps two six-car trains within budget', () => {
    const L = consist(6), zs = L.map((c) => c.z);
    const cost = [0, 1].map((lod) => { const c = buildCar(STYLES[line], 0, -1, null, lod); return { car: (c.body.idx.length + c.glass.idx.length) / 3, leaf: c.leaf.idx.length / 3 }; });
    expect(cost[0].car).toBeLessThan(40000);
    let worst = 0;
    for (const near of [40, 28, 14]) for (let z = -90; z <= 90; z += 3) {
      const n = detailedCars(zs, z, near).filter(Boolean).length;
      worst = Math.max(worst, n * cost[0].car + (6 - n) * cost[1].car + 96 * cost[0].leaf);
    }
    expect(worst * 2).toBeLessThan(320000);
  });
});

it('follows the airport branch on the East-West Line', () => {
  const r = new Network().route('EWL_MAIN:1')!;
  r.trips[0] = { ...r.trips[0], head: 'Changi Airport' };
  expect(tripStops(net, r, 0).stops.slice(-3).map((s) => s.code)).toEqual(['EW4', 'CG1', 'CG2']);
});

it('leaves three-car detail ranges unchanged', () => {
  const zs = consist(3).map((c) => c.z);
  expect(detailedCars(zs, 0, 28)).toEqual([true, true, true]);
  expect(detailedCars(zs, 0, 14)).toEqual([false, true, false]);
});
