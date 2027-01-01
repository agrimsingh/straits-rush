import { describe, expect, it } from 'vitest';
import { makeMask } from '../../../core/masks';
import { Clearance } from '../sim/clearance';
import { findOverlaps } from './audit';
import { BusTracer, headwayAt } from './buses';
import type { CityTraffic } from './demand';
import { NO_DEMAND } from './demand';
import { fromGeo, type GeoEdge, type GeoGraph } from './fromGeo';
import { buildNet } from './net';
import { makePath, slicePath } from './path';
import { DT, TrafficSim } from './sim';

/** 5x5 grid of two-way streets, 150 m apart, signals at inner crossings. */
function grid(): GeoGraph {
  const nodes: GeoGraph['nodes'][number][] = [], edges: GeoEdge[] = [];
  const id = (i: number, j: number) => `n${i}_${j}`, X = (i: number) => (i - 2) * 150;
  const e = (a: number, b: number, c: number, d: number): GeoEdge => ({ id: `w${id(a, b)}${id(c, d)}`, way: `w${id(a, b)}${id(c, d)}`, from: id(a, b), to: id(c, d), points: [[X(a), X(b)], [X(c), X(d)]], length: 150, class: 'primary', lanesForward: 2, lanesBackward: 2, lanes: 4, width: 13.2, oneway: 0, maxspeed: 50 });
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    nodes.push({ id: id(i, j), x: X(i), z: X(j), signal: i % 4 !== 0 && j % 4 !== 0 });
    if (i < 4) edges.push(e(i, j, i + 1, j));
    if (j < 4) edges.push(e(i, j, i, j + 1));
  }
  return { nodes, edges };
}
const make = () => buildNet(fromGeo(grid(), () => 4, NO_DEMAND));

describe('road traffic', () => {
  it('keeps bends when slicing a path', () => {
    expect(slicePath(makePath([0, 0, 0, 0, 0, -50, 50, 0, -50]), 10, 90, 3).n).toBe(3);
  });
  it('drives on the left', () => {
    const net = make();
    for (const s of net.segs) {
      const l = s.lanes[0].path.p;
      // left = (dz, -dx)
      expect((l[0] - s.a.x) * s.a.dz - (l[2] - s.a.z) * s.a.dx).toBeGreaterThan(1);
    }
  });
  it('flows through signals without overlaps', () => {
    const sim = new TrafficSim(make(), 3);
    sim.cap = 120; sim.density = 3;
    sim.populate(0, 0);
    for (let i = 0; i < 90 / DT; i++) { sim.step(); if (i % 10 === 0) expect(findOverlaps(sim)).toHaveLength(0); }
    expect(sim.cars.length).toBeGreaterThan(80);
    expect(sim.stats.entered).toBeGreaterThan(50);
    expect(sim.stats.redRuns).toBeLessThanOrEqual(2);
    expect(sim.stats.cleared).toBe(0);
  });
  it('honours clearance and yield strips', () => {
    const sim = new TrafficSim(make(), 5);
    sim.cap = 100; sim.density = 3;
    const c = new Clearance([], [makeMask('t', { ring: [[-200, -200], [-100, -200], [-100, 200], [-200, 200]], appliesTo: ['traffic'] })]);
    sim.setClearance(c);
    sim.populate(0, 0);
    const a = { x: 60, y: 4, z: -8 }, b = { x: 60, y: 4, z: 8 };
    const rel = sim.yieldTo(a, b);
    for (let i = 0; i < 40 / DT; i++) sim.step();
    expect(sim.occupied(a, b, 2, 0)).toBe(false);
    expect(sim.cars.some((v) => c.has(v.x, v.y, v.z))).toBe(false);
    rel();
    let seen = false;
    for (let i = 0; i < 60 / DT && !seen; i++) { sim.step(); seen = sim.occupied(a, b, 2, 0); }
    expect(seen).toBe(true);
  });
  it('closes only the roads under a moving zone', () => {
    const net = make(), sim = new TrafficSim(net, 5);
    const zone = (x: number) => makeMask('suppress:t#1', { ring: [[x - 10, -20], [x + 10, -20], [x + 10, 20], [x - 10, 20]], appliesTo: ['all'] });
    const base = new Clearance([], [makeMask('t', { ring: [[-320, -320], [-280, -320], [-280, -280], [-320, -280]], appliesTo: ['traffic'] })]);
    const shut = () => net.links.filter((l) => l.closed).map((l) => l.id);
    sim.setClearance(base); const before = shut();
    expect(before.length).toBeGreaterThan(0);
    sim.setClearance(base.with([zone(75)]));
    expect(shut().length).toBeGreaterThan(before.length);
    sim.setClearance(base.with([zone(225)]));
    const moved = shut();
    sim.setClearance(base);
    expect(shut()).toEqual(before);
    new TrafficSim(net, 5).setClearance(base.with([zone(225)]));
    expect(shut()).toEqual(moved);
  });
  it('keeps a distant flow on main roads', () => {
    const sim = new TrafficSim(make(), 4);
    sim.radius = 150; sim.reach = 600; sim.density = 2;
    sim.populate(-450, 0, 10);
    const d = sim.cars.map((v) => Math.hypot(v.x + 450, v.z));
    expect(d.some((x) => x > 250)).toBe(true);
    expect(Math.max(...d)).toBeLessThan(670);
  });
  it('is deterministic', () => {
    const run = () => { const s = new TrafficSim(make(), 9); s.populate(0, 0, 5); return s.cars.map((v) => v.x.toFixed(3)).join(); };
    expect(run()).toBe(run());
  });
  it('traces bus routes', () => {
    const d: CityTraffic = { ways: [], stops: [['00001', -225, -2, 'A', -157, 50], ['00002', 150, 80, 'B', 314, 50]], routes: [['10', 'SBST', 'B', [10, 10, 10, 10], 360, 1400, 50, [0, 1]]] };
    const r = new BusTracer(make(), d).trace(0)!;
    expect(r.calls).toHaveLength(2);
    expect(headwayAt(r, 3600 * 12)).toBe(600);
    expect(headwayAt(r, 3600 * 3)).toBe(0);
  });
});
