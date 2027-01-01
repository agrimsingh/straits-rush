import { describe, expect, it } from 'vitest';
import { City } from './city';
import { groundWalks } from './grounded-walks';
import type { RoadData, WalkEdge } from './types';

const walk = (id: number, geo: string, pts: number[], structure: number): WalkEdge => ({ id, geo, kind: 'cycleway', name: null, pts, width: 2, grade: 'elevated', covered: false, layer: 1, surface: 'concrete', owner: 'structures', structure });

function data(): RoadData {
  const edge = { id: 0, geo: ['r'], kind: 'secondary', grade: 'ground', pts: [0, 4, 100, 200, 4, 100], cum: [0, 200], length: 200, width: 8, walkL: 2, walkR: 2, structure: -1 };
  const st = (id: number, walks: number[]) => ({ id, kind: 'overhead', name: null, form: null, edges: [], walks, deck: null, geo: [], x: 100, z: 108, landmark: null });
  return { version: 1, release: 't', coverage: { minX: 0, minZ: 0, maxX: 256, maxZ: 256 }, waterY: 0, sources: [],
    terrain: { x0: 0, z0: 0, step: 128, nx: 3, nz: 3, heights: new Array(9).fill(4) },
    land: [], shores: [], water: [], cover: [], buildings: [], nodes: [], edges: [edge], junctions: [], signals: [], crossings: [], banned: [],
    walks: [
      walk(0, 'w1381692497:0', [20, 4, 108, 60, 10, 108, 100, 10, 108], 0),
      walk(1, 'w1381692497:1', [100, 10, 108, 100, 10, 92], 0),
      walk(2, 'w1:0', [150, 10, 80, 150, 10, 120], 1),
    ],
    structures: [st(0, [0, 1]), st(1, [2])], features: [], layers: {} } as unknown as RoadData;
}

describe('groundWalks', () => {
  it('lowers listed walks to street level and leaves other bridges', () => {
    const d = groundWalks(data());
    expect(d.walks[0]).toMatchObject({ grade: 'ground', layer: 0, owner: 'ground', structure: -1, edge: 0, pts: [20, 4.15, 108, 60, 4.15, 108, 100, 4.15, 108] });
    expect(d.walks[1]).toMatchObject({ grade: 'ground', owner: 'none', structure: -1 });
    expect(d.walks[2]).toEqual(data().walks[2]);
    expect(d.structures[0].walks).toEqual([]);
    expect(new City(d).structuresIn(d.coverage).map((s) => s.id)).toEqual([1]);
    const once = JSON.stringify(d);
    expect(JSON.stringify(groundWalks(d))).toBe(once);
  });
});
