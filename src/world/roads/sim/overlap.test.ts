import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import type { RoadData, RoadEdge } from '../kit/types';
import { bakeNetwork } from '../network/bake';
import { buildFoot } from '../network/foot-bake';
import { fixtureExtra, fixtureSource } from '../network/fixture';
import { findIntrusions } from '../network/overlap-check';
import { createRoads } from './api';
import { encodeFootData, FootData } from './footdata';

const base = bakeNetwork(fixtureSource(), fixtureExtra);
const proto = base.edges.find((e) => e.oneway && e.fwd.length >= 2)!;

/** Two parallel 8 m wide decks running north; the second lies `dx` east and `dy` above the first. */
function pair(dx: number, dy: number, a: Partial<RoadEdge> = {}, b: Partial<RoadEdge> = {}) {
  const nodes: RoadData['nodes'] = [], edges: RoadEdge[] = [];
  [[-500, 12, a], [-500 + dx, 12 + dy, b]].forEach(([x, y, o], i) => {
    const X = x as number, Y = y as number, pts: number[] = [], cum: number[] = [];
    for (let s = 0; s <= 100; s += 10) { pts.push(X, Y, -300 - s); cum.push(s); }
    nodes.push({ ...base.nodes[0], id: i * 2, x: X, y: Y, z: -300, edges: [i], junction: -1 }, { ...base.nodes[0], id: i * 2 + 1, x: X, y: Y, z: -400, edges: [i], junction: -1 });
    edges.push({ ...proto, id: i, geo: [`t${i}`], ways: [`t${i}`], geoDir: undefined, a: i * 2, b: i * 2 + 1, pts, cum, length: 100, width: 8, split: -4, laneWidth: 8 / proto.fwd.length,
      grade: 'elevated', trimA: 0, trimB: 0, walkL: 0, walkR: 0, twin: -1, median: 0, restricted: false, structure: -1, ...(o as Partial<RoadEdge>) });
  });
  return createRoads(new City({ ...base, nodes, edges, junctions: [], signals: [], crossings: [], banned: [], walks: [], structures: [], features: [] }), { baked: null });
}

describe('overlapping decks', () => {
  it('drops a neighbour\'s verge and parapet from the lanes below', () => {
    for (const dy of [1.3, 2.6, 3.5]) {
      const r = pair(9, dy, {}, { walkL: 3 });
      expect(r.levelsAt(-497, -350)[0]).toBeCloseTo(12, 2);
      expect(r.surfaceAt(-497, -350, 12 + dy)?.kind).toBe('road');
      expect(r.collision.wallAt({ x: -498.2, y: 12, z: -350 }, 0.9)).toBeNull();
      expect(r.collision.wallAt({ x: -487, y: 12 + dy, z: -350 }, 0.9)?.kind).toBe('parapet');
    }
  });

  it('does not fill wide gaps between raised twins', () => {
    const r = pair(28, 0, { twin: 1, median: 20 });
    expect(r.field.reach(r.edge(0), -1)).toBe(4);
    expect(pair(12, 0, { twin: 1, median: 4 }).field.reach(r.edge(0), -1)).toBeGreaterThan(5);
  });

  it('trims retaining walls that reach another road', () => {
    // a ramp's retaining wall would otherwise run down through the deck beneath it
    const r = pair(4.4, 5, {}, { grade: 'ramp' });
    expect(r.collision.wallAt({ x: -500, y: 12, z: -350 }, 0.9)).toBeNull();
    expect(r.collision.wallAt({ x: -500, y: 17, z: -350 }, 0.9)?.kind).toBe('parapet');
    expect(findIntrusions(r)).toEqual([]);
  });

  it('merges carriageways that overlap within body height', () => {
    const r = pair(5, 1.5);
    let prev = r.collision.groundAt({ x: -503, y: 12, z: -350 }, 1.3)!.y;
    for (let x = -503; x < -492; x += 0.1) {
      const y = r.collision.groundAt({ x, y: prev, z: -350 }, 1.3)!.y;
      expect(Math.abs(y - prev)).toBeLessThan(0.2);
      expect(r.collision.groundAt({ x, y, z: -350 }, 0.01)!.y).toBeCloseTo(y, 4);
      prev = y;
    }
    expect(prev).toBeCloseTo(13.5, 1);
  });

  it('reports road just inside a kerb despite raster rounding', () => {
    const city = new City(base), u = encodeFootData(base, buildFoot(city, []));
    const r = createRoads(city, { baked: new FootData(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer) });
    const e = r.nearestEdge(380, 0)!.edge;
    for (let s = 20; s < 60; s += 0.7) for (const sg of [1, -1]) {
      const q = r.pointOnEdge(e.id, s, sg * (e.width / 2 - 0.2));
      expect(r.surfaceKind(q.x, q.z, q.y)).toBe('road');
    }
  });
});
