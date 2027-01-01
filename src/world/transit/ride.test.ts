import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOARD_DWELL, CLEAR_DIST, DEPART_LEAD, Dispatch } from './dispatch';
import { LAMP_GAP, RING, TUNNEL_PERIOD, boreGeometry } from './kit/tunnel';
import { Network, doorCloseAt, tripStops, type Route, type TrainState } from './network';
import { APPROACH, PoleSlide, displayState, sway, windowStart } from './runtime/ride';
import { Frame } from './walk';

const net = new Network();
const ROUTES = ['DTL_MAIN:0', 'DTL_MAIN:1', 'CCL:0', 'CCL:1'];

/** A dispatcher with a train `d` seconds into its dwell at Bayfront. */
function dwelling(id: string, d: number, hour = 12) {
  const r = net.route(id)!, D = new Dispatch(r, 'bayfront', 290), S = r.stops[D.k];
  const t = r.trips[r.nextAt(D.k, hour * 3600, 1)[0].trip].t0 + S.arr + d;
  return { D, S, t, st: D.step(t, 0)! };
}
const left = (D: Dispatch, st: TrainState) => { const S = D.route.stops[D.k]; return S.arr + S.dwell - st.t; };

describe('dwell after boarding', () => {
  it.each(ROUTES)('caps the remaining dwell on %s with the doors held open', (id) => {
    const { D, t, st } = dwelling(id, 5);
    expect(D.shorten(st)).toBe(true);
    const now = D.step(t, 0)!;
    expect(now.trip).toBe(st.trip);
    expect(now.doors).toBe(1);
    expect(left(D, now)).toBeCloseTo(BOARD_DWELL, 5);
    expect(D.shorten(now)).toBe(false);
  });
  it('waits until the doors are fully open', () => {
    const { D, st } = dwelling('DTL_MAIN:0', 2);
    expect(D.shorten(st)).toBe(false);
    expect(D.canDepart(st)).toBe(false);
  });
  it('leaves a short remainder alone', () => {
    const { D, st } = dwelling('DTL_MAIN:0', 38);
    expect(D.shorten(st)).toBe(false);
  });
  it('starts closing soon after a request to depart', () => {
    const { D, S, t, st } = dwelling('CCL:0', 6);
    expect(D.canDepart(st)).toBe(true);
    expect(D.depart(st)).toBe(true);
    expect(D.canDepart(st)).toBe(false);
    expect(S.arr + doorCloseAt(S.dwell) - st.t).toBeCloseTo(DEPART_LEAD, 5);
    expect(D.step(t, 0)!.doors).toBe(1);
    const later = D.step(t + DEPART_LEAD + 1, 0)!;
    expect(later.doors).toBeGreaterThan(0); expect(later.doors).toBeLessThan(1);
  });
});

describe('automatic short wait', () => {
  /** Finds a departure followed by a long gap. */
  function departing(id: string, after: number) {
    const r = net.route(id)!, D = new Dispatch(r, 'bayfront', 290), S = r.stops[D.k];
    for (const n of r.nextAt(D.k, 7 * 3600, 200)) {
      const t = r.trips[n.trip].t0 + S.arr + S.dwell + after;
      if ((D.next(t, 2).find((q) => q.trip !== n.trip)?.eta ?? 0) > 90 && D.step(t, 0)?.trip === n.trip) return { D, t, trip: n.trip };
    }
    throw new Error('no gap');
  }
  it('behaves like a plain hurry on an empty track', () => {
    const D = new Dispatch(net.route('CCL:1')!, 'bayfront', 290);
    D.step(3 * 3600, 0);
    expect(D.hurryAround(3 * 3600, 45, 14)).toBe(true);
    expect(D.next(3 * 3600, 1)[0].eta).toBeCloseTo(14, 5);
  });
  it('leaves a dwelling train alone', () => {
    const { D, t } = dwelling('DTL_MAIN:0', 5);
    expect(D.hurryAround(t, 45, 14)).toBe(false);
    expect(D.offset).toBe(0);
  });
  it.each(ROUTES)('brings the next train on %s without moving the one leaving', (id) => {
    const { D, t, trip } = departing(id, 3);
    const was = D.along(D.state!);
    expect(D.hurryAround(t, 45, 14)).toBe(true);
    const eta = D.next(t, 1)[0].eta;
    expect(eta).toBeLessThanOrEqual(45);
    let prev = D.step(t, 0)!;
    expect(prev.trip).toBe(trip); expect(D.along(prev)).toBeCloseTo(was, 6);
    let arrived = false;
    for (let s = 0.1; s < eta + 1; s += 0.1) {
      const st = D.step(t + s, 0.1)!;
      if (st.trip !== prev.trip) {
        expect(D.along(prev)).toBeGreaterThan(CLEAR_DIST - 3);
        expect(D.along(st)).toBeLessThan(-CLEAR_DIST + 10);
      } else expect(Math.abs(D.along(st) - D.along(prev))).toBeLessThan(3);
      prev = st; arrived ||= D.at(st);
    }
    expect(arrived).toBe(true);
    expect(prev.trip).not.toBe(trip);
  });
  it('keeps a train the passenger catches at the last moment', () => {
    const { D, t, trip } = departing('DTL_MAIN:0', -8);
    expect(D.hurryAround(t, 45, 14)).toBe(true);
    const st = D.step(t + 1, 1, trip)!;
    expect(st.trip).toBe(trip); expect(D.offset).toBeCloseTo(0, 6);
    expect(D.step(t + 2, 1, trip)!.t).toBeCloseTo(st.t + 1, 6);
  });
});

const find = (r: Route, head: string, k = r.stopIndex('bayfront')) => r.trips.findIndex((q) => q.head === head && q.a <= k && q.b >= k);
const stateAt = (r: Route, trip: number, rel: number) => r.state(trip, r.trips[trip].t0 + rel, 45)!;

describe('route display', () => {
  it('ends every named service at its terminus', () => {
    for (const r of net.routes) {
      const seen = new Set<string>();
      r.trips.forEach((q, i) => {
        const key = `${q.a}|${q.b}|${q.head}`; if (seen.has(key)) return; seen.add(key);
        const run = tripStops(net, r, i), end = run.stops[run.stops.length - 1];
        if (run.terminus) expect(net.stations.get(end.station)?.name, `${r.id} ${q.head}`).toBe(q.head);
        else expect(q.head).toMatch(/clockwise/i);
        expect(run.stops[run.first + q.a].station).toBe(r.stops[q.a].station);
        expect(new Set(run.stops.map((s) => s.code)).size).toBe(run.stops.length);
      });
    }
  });
  it('stops at Promenade for a short working', () => {
    const r = net.route('CCL:0')!, k = r.stopIndex('bayfront'), S = r.stops[k], i = find(r, 'Promenade');
    for (const rel of [S.arr + 5, S.arr + S.dwell + 20]) {
      const d = displayState(net, stateAt(r, i, rel), 'bayfront')!;
      expect(d.stops[d.stops.length - 1].name).toBe('Promenade');
      expect(d.destCode).toBe('CC4');
      expect(d.stops[d.at].name).toBe('Bayfront');
    }
  });
  it('shows the door side only at the platform and on approach', () => {
    const r = net.route('DTL_MAIN:0')!, k = r.stopIndex('bayfront'), P = r.stops[k - 1], S = r.stops[k], N = r.stops[k + 1], i = find(r, 'Sungei Bedok');
    const inbound = (u: number) => P.arr + P.dwell + u * (S.arr - P.arr - P.dwell), outbound = (u: number) => S.arr + S.dwell + u * (N.arr - S.arr - S.dwell);
    const at = (rel: number) => displayState(net, stateAt(r, i, rel), 'bayfront')!;
    expect(at(inbound(0.5)).doors).toBe(false);
    expect(at(inbound(APPROACH + 0.05)).doors).toBe(true);
    expect(at(S.arr + 10).doors).toBe(true);
    expect(at(outbound(0.1)).doors).toBe(false);
    expect(at(outbound(0.5)).doors).toBe(false);
    expect(at(outbound(0.5)).stops[at(outbound(0.5)).focus].name).toBe('Downtown');
  });
  it.each(['DTL_MAIN:0', 'DTL_MAIN:1'])('has a full line map on every leg of %s', (id) => {
    const r = net.route(id)!, i = find(r, r.mainHead);
    for (let k = 0; k < r.stops.length; k++) {
      const S = r.stops[k];
      for (const rel of [S.arr + 5, ...(k + 1 < r.stops.length ? [S.arr + S.dwell + 10] : [])]) {
        const d = displayState(net, stateAt(r, i, rel), 'bayfront')!, from = windowStart(d, 8);
        expect(d.stops.length - from).toBeGreaterThanOrEqual(8);
        expect(d.focus).toBeGreaterThanOrEqual(from); expect(d.focus).toBeLessThan(from + 8);
        expect(d.stops[d.at].code).toBe(S.code);
      }
    }
  });
});

describe('ride feel', () => {
  const f = new Frame(100, -10, 50, 0.7), poles = new PoleSlide(f, [0]);
  it.each([[0, 1], [0, -1], [1, 0], [-1, 0]])('slides past a pole walking (%i, %i)', (mx, mz) => {
    let x = -mx, z = -mz;
    for (let i = 0; i < 120; i++) {
      const p = f.w(x + mx * 0.03, 0, z + mz * 0.03);
      const w = poles.hit(p, 0.28);
      if (w) { p.x += w.nx * w.depth; p.z += w.nz * w.depth; }
      ({ x, z } = f.toLocal(p));
      expect(Math.hypot(x, z)).toBeGreaterThan(0.25);
    }
    expect(x * mx + z * mz).toBeGreaterThan(1);
  });
  it('keeps sway small and seamless across the loop', () => {
    expect(sway(10, 0).x).toBeCloseTo(0);
    const a = sway(196, 18), b = sway(196 - TUNNEL_PERIOD, 18);
    expect(a.x).toBeCloseTo(b.x, 6); expect(a.y).toBeCloseTo(b.y, 6); expect(a.roll).toBeCloseTo(b.roll, 6);
    expect(Math.abs(a.x)).toBeLessThan(0.01);
  });
  it('repeats the bore every period', () => {
    expect(TUNNEL_PERIOD % LAMP_GAP).toBe(0); expect(TUNNEL_PERIOD % RING).toBe(0);
    const m = boreGeometry(51, 260), slice = (z0: number) => {
      const out: number[] = [];
      for (let i = 0; i < m.pos.length; i += 3) if (m.pos[i + 2] >= z0 && m.pos[i + 2] < z0 + TUNNEL_PERIOD) out.push(m.pos[i] + m.pos[i + 1] * 7 + (m.pos[i + 2] - z0) * 31);
      return out.sort((p, q) => p - q);
    };
    const a = slice(84), b = slice(168);
    expect(a.length).toBeGreaterThan(100);
    expect(b.length).toBe(a.length);
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(0.01);
  });
  it('finds the shader lines the ride materials patch', () => {
    const src = readFileSync(new URL('./kit/material.ts', import.meta.url), 'utf8');
    for (const a of ['diffuseColor.rgb = pat == 17', 'float tEm = tE * uGain.y;', 'float tIn = vTLight.a;']) expect(src).toContain(a);
    expect(src).toMatch(/vec3 env = tEnv\([^;]*;/);
    expect(src).toMatch(/if \(uInst\.y != 0\.0\) \{[^\n]*\}/);
  });
});
