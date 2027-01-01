import { describe, expect, it } from 'vitest';
import { makeMask } from '../../../core/masks';
import type { SimApi } from '../../../sim/sim';
import { Clearance } from '../sim/clearance';
import { findOverlaps } from './audit';
import { KartContact } from './collide';
import { NO_DEMAND } from './demand';
import { fromGeo, type GeoEdge, type GeoGraph } from './fromGeo';
import { buildNet } from './net';
import { layParking, Parking } from './parking';
import { project } from './path';
import { DT, TrafficSim } from './sim';

/** Grid mixing wide single-lane streets and two-lane streets. */
function town() {
  const nodes: GeoGraph['nodes'][number][] = [], edges: GeoEdge[] = [], X = (i: number) => (i - 1.5) * 160;
  const e = (a: number, b: number, c: number, d: number, n: number): GeoEdge => ({ id: `w${a}${b}${c}${d}`, way: `w${a}${b}${c}${d}`, name: 'Test Street', from: `${a}_${b}`, to: `${c}_${d}`, points: [[X(a), X(b)], [X(c), X(d)]], length: 160, class: 'residential', lanesForward: n, lanesBackward: n, lanes: 2 * n, width: n === 1 ? 10 : 13.2, oneway: 0, maxspeed: 40 });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    nodes.push({ id: `${i}_${j}`, x: X(i), z: X(j) });
    if (i < 3) edges.push(e(i, j, i + 1, j, 1));
    if (j < 3) edges.push(e(i, j, i, j + 1, 2));
  }
  const net = buildNet(fromGeo({ nodes, edges }, () => 0, NO_DEMAND));
  const moves = net.segs.reduce((n, s) => n + s.out.length, 0);
  const bays = layParking(net, { kerb: (s) => ({ kerb: s.src.width / 2, limit: 0, chance: 1 }), busy: () => [] });
  return { net, bays, moves };
}

describe('kerbside parking', () => {
  it('leaves room to pass and keeps every turn', () => {
    const { net, bays, moves } = town();
    expect(bays.some((b) => b.seg.lanes.length === 1)).toBe(true);
    expect(bays.some((b) => b.seg.lanes.length === 2)).toBe(true);
    expect(net.segs.reduce((n, s) => n + s.out.length, 0)).toBe(moves);
    for (const b of bays) for (const l of b.seg.lanes) if (!l.retired) expect(project(l.path, b.x, b.z).d).toBeGreaterThan(2.05);
    const sim = new TrafficSim(net, 3); sim.cap = 60; sim.density = 6;
    sim.populate(0, 0);
    const start = new Map(sim.cars.map((v) => [v, v.link]));
    for (let i = 0; i < 60 / DT; i++) { sim.step(); if (i % 15 === 0) expect(findOverlaps(sim)).toHaveLength(0); }
    expect([...start].filter(([v, l]) => v.link !== l).length).toBeGreaterThan(start.size / 2);
  });
  it('respects the cap and clearance', () => {
    const p = new Parking(town().bays);
    p.update(0, 0, 400, 10, 50000, null);
    expect(p.live).toHaveLength(10);
    const c = new Clearance([], [makeMask('t', { ring: [[-400, -400], [0, -400], [0, 400], [-400, 400]], appliesTo: ['traffic'] })]);
    p.reset(); p.update(0, 0, 400, 999, 50000, c);
    expect(p.live.length).toBeGreaterThan(0);
    expect(p.live.every((b) => b.x > 0)).toBe(true);
  });
  it('stops a kart', () => {
    const { net, bays } = town(), p = new Parking(bays);
    p.update(0, 0, 400, 1, 50000, null);
    const b = p.live[0], fx = -Math.sin(b.h), fz = -Math.cos(b.h);
    const k = { kind: 'player', mode: 'drive', radius: 0.9, heading: b.h, speed: 15, pos: { x: b.x - fx * 2.8, y: 0, z: b.z - fz * 2.8 }, vel: { x: fx * 15, y: 0, z: fz * 15 }, effects: [] };
    let hits = 0;
    const contact = new KartContact(new TrafficSim(net, 1), () => hits++);
    contact.parking = p;
    contact.step({ karts: [k], services: {} } as unknown as SimApi, 1 / 60);
    expect(hits).toBe(1);
    expect(k.speed).toBeLessThan(15);
  });
  it('lets a kart pass a hidden vehicle', () => {
    const { net, bays } = town(), p = new Parking(bays);
    p.update(0, 0, 400, 1, 50000, null);
    const b = p.live[0], fx = -Math.sin(b.h), fz = -Math.cos(b.h);
    const kart = () => ({ kind: 'player', mode: 'drive', radius: 0.9, heading: b.h, speed: 15, pos: { x: b.x - fx * 2.8, y: 0, z: b.z - fz * 2.8 }, vel: { x: fx * 15, y: 0, z: fz * 15 }, effects: [] });
    let hits = 0;
    const traffic = new TrafficSim(net, 1), contact = new KartContact(traffic, () => hits++);
    contact.parking = p; contact.veil = () => 0;
    const k = kart();
    contact.step({ karts: [k], services: {} } as unknown as SimApi, 1 / 60);
    contact.parking = null;
    (traffic.cars as unknown[]).push({ ...b.body, alive: true, fade: 1 });
    contact.veil = () => 0.3;
    contact.step({ karts: [k], services: {} } as unknown as SimApi, 1 / 60);
    expect(hits).toBe(0);
    expect(k.speed).toBe(15);
    contact.veil = () => 1;
    contact.step({ karts: [k], services: {} } as unknown as SimApi, 1 / 60);
    expect(hits).toBe(1);
  });
});
