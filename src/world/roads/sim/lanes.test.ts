import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { cumulative, frameAt, laneCenter, offX, offZ, project } from '../kit/geom';
import type { RoadData, RoadEdge } from '../kit/types';
import { bakeNetwork } from '../network/bake';
import { fixtureExtra, fixtureSource } from '../network/fixture';
import { LaneGraph } from './lanes';

const base = bakeNetwork(fixtureSource(), fixtureExtra);
const proto = base.edges.find((e) => e.oneway && e.fwd.length >= 2)!;

/** A chain of two-lane one-way edges joined end to end. */
function chain(lines: number[][], widths: number[]) {
  const nodes: RoadData['nodes'] = [], edges: RoadEdge[] = [];
  const node = (x: number, z: number) => { nodes.push({ ...base.nodes[0], id: nodes.length, x, y: 4, z, edges: [], junction: -1, boundary: true }); return nodes.length - 1; };
  node(lines[0][0], lines[0][2]);
  lines.forEach((pts, i) => {
    const b = node(pts[pts.length - 3], pts[pts.length - 1]), cum = cumulative(pts), width = widths[i];
    nodes[i].edges.push(i); nodes[b].edges.push(i);
    edges.push({ ...proto, id: i, geo: [`t${i}`], ways: [`t${i}`], geoDir: undefined, a: i, b, pts, cum, length: cum[cum.length - 1], width, split: -width / 2, laneWidth: width / 2,
      fwd: proto.fwd.slice(0, 2), bwd: [], trimA: 0, trimB: 0, twin: -1, median: 0, structure: -1 });
  });
  return new LaneGraph(new City({ ...base, nodes, edges, junctions: [], signals: [], crossings: [], banned: [], walks: [], structures: [], features: [] }), null);
}

const centre = (g: LaneGraph, id: number, s: number) => {
  const l = g.lane(id), e = g.data.edges[l.edge], f = frameAt(e.pts, e.cum, g.toEdgeS(id, s)), c = laneCenter(e, 1, l.index);
  return { x: offX(f, c), z: offZ(f, c) };
};

describe('lane geometry', () => {
  it('confines joint tapers to 15 m on long spans', () => {
    const g = chain([[0, 4, 0, 0, 4, -200], [0, 4, -200, 0, 4, -400], [0, 4, -400, 0, 4, -600]], [6, 10, 6]);
    const l = g.lanesOnEdge(1)[0], pts = Array.from(l.pts), cum = cumulative(pts);
    const off = (s: number) => { const c = centre(g, l.id, s); return project(pts, cum, c.x, c.z).dist; };
    expect(off(0)).toBeGreaterThan(0.4);
    for (const s of [15, 50, 100, 150, 185]) expect(off(s)).toBeLessThan(0.01);
  });

  it('keeps lane s aligned with edge s through curves', () => {
    const pts: number[] = [];
    for (let i = 0; i <= 20; i++) pts.push(i * 10, 4, 0);
    for (let i = 1; i <= 20; i++) { const a = (i / 20) * Math.PI / 2; pts.push(200 + 40 * Math.sin(a), 4, -40 + 40 * Math.cos(a)); }
    const g = chain([pts], [8]);
    for (const l of g.lanes) for (let s = 5; s < l.length; s += 10) {
      const c = centre(g, l.id, s), q = g.sample(l.id, s);
      expect(Math.hypot(q.x - c.x, q.z - c.z)).toBeLessThan(0.15);
    }
  });
});
