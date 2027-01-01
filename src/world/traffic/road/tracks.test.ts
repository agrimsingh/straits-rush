import { describe, expect, it } from 'vitest';
import { createTrackRuntime, tracks } from '../../../sim/registry';
import { trackOutline } from '../../../sim/trackTypes';
import { clearancesFor, clearsCorridor } from '../sim/clearance';
import { NO_DEMAND } from './demand';
import { fromGeo, type GeoEdge, type GeoGraph } from './fromGeo';
import { buildNet } from './net';
import { DT, TrafficSim } from './sim';

const city = [...tracks.values()].filter((d) => d.inCity && !d.stub && clearsCorridor('race', d.layout));

describe('race clearance', () => {
  it.each(city.map((d) => [d.id, d] as const))('keeps traffic off %s', (_id, def) => {
    const rt = createTrackRuntime(def, []);
    const c = clearancesFor(rt, 'race', []).road;
    const line = trackOutline(rt, 10).flatMap((o) => o.center);
    expect(line.length).toBeGreaterThan(0);
    for (const p of line) expect(c.has(p.x, p.y, p.z)).toBe(true);

    // A street grid laid over the course at its lowest level.
    const xs = line.map((p) => p.x), zs = line.map((p) => p.z), y = Math.min(...line.map((p) => p.y));
    const x0 = Math.min(...xs) - 150, z0 = Math.min(...zs) - 150, G = 120;
    const nx = Math.min(24, Math.ceil((Math.max(...xs) + 150 - x0) / G)), nz = Math.min(24, Math.ceil((Math.max(...zs) + 150 - z0) / G));
    const nodes: GeoGraph['nodes'][number][] = [], edges: GeoEdge[] = [];
    const P = (i: number, j: number) => [x0 + i * G, z0 + j * G] as const;
    const link = (i: number, j: number, k: number, l: number) => edges.push({ id: `w${i}_${j}_${k}_${l}`, way: `w${i}_${j}_${k}_${l}`, from: `${i}_${j}`, to: `${k}_${l}`, points: [P(i, j), P(k, l)], length: G, class: 'primary', lanesForward: 1, lanesBackward: 1, lanes: 2, width: 7, oneway: 0, maxspeed: 50 });
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      nodes.push({ id: `${i}_${j}`, x: P(i, j)[0], z: P(i, j)[1] });
      if (i < nx) link(i, j, i + 1, j);
      if (j < nz) link(i, j, i, j + 1);
    }
    const sim = new TrafficSim(buildNet(fromGeo({ nodes, edges }, () => y, NO_DEMAND)), 2);
    sim.setClearance(c); sim.density = 4; sim.cap = 80;
    sim.populate(line[0].x, line[0].z, 4);
    for (let i = 0; i < 10 / DT; i++) sim.step();
    expect(sim.cars.filter((v) => c.has(v.x, v.y, v.z))).toHaveLength(0);
  }, 20000);
});
