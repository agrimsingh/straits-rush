import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRuntime, defineTrack, trackOf } from '../../../sim/track';
import minimal from '../../../sim/track/fixtures/minimal.json';
import ground from '../ground/gen';
import { City } from '../kit/city';
import type { MeshData } from '../kit/mesh';
import type { RoadData } from '../kit/types';
import { Composer } from '../runtime/compose';
import { SHELF } from './retain';
import { RaceClearance, type RaceRibbon } from './spec';
import { markStreet } from './street';

/** Ground rising to the west, so it stands about half a metre over the left edge of the ribbon. */
const heights: number[] = [];
for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) heights.push(4 + (100 - (-64 + i * 16)) * 0.06);
const city = new City({ version: 1, release: 't', coverage: { minX: 0, minZ: 0, maxX: 256, maxZ: 256 }, waterY: -20, sources: [],
  terrain: { x0: -64, z0: -64, step: 16, nx: 24, nz: 24, heights },
  land: [{ ring: [-64, -64, -64, 300, 300, 300, 300, -64], holes: [] }], shores: [], water: [], cover: [], buildings: [], nodes: [], edges: [], junctions: [], signals: [], crossings: [], banned: [],
  walks: [], structures: [], features: [], layers: {} } as unknown as RoadData);

const rows: number[] = [];
for (let z = 200; z >= 50; z -= 3) rows.push(100, 4, z, -1, 0, 0, 9.85, 9.85, 10, 200 - z);
const ribbon: RaceRibbon = { rows, cover: true };

/** Highest surface of a mesh over (x, z). */
function top(m: MeshData | undefined, x: number, z: number) {
  let best = -Infinity;
  if (!m) return best;
  const P = m.position;
  for (let i = 0; i < m.index.length; i += 3) {
    const a = m.index[i] * 3, b = m.index[i + 1] * 3, c = m.index[i + 2] * 3;
    const bx = P[b] - P[a], bz = P[b + 2] - P[a + 2], cx = P[c] - P[a], cz = P[c + 2] - P[a + 2], det = bx * cz - cx * bz;
    if (Math.abs(det) < 1e-8) continue;
    const u = ((x - P[a]) * cz - cx * (z - P[a + 2])) / det, v = (bx * (z - P[a + 2]) - (x - P[a]) * bz) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) best = Math.max(best, P[a + 1] * (1 - u - v) + P[b + 1] * u + P[c + 1] * v);
  }
  return best;
}

describe('retaining walls beside rebuilt streets', () => {
  it('stays off until trackside reports a rebuilt street', () => {
    const def = defineTrack(minimal), q = trackOf(def)!.data.paths[0].samples[10], r3 = (v: number) => Math.round(v * 1000) / 1000;
    const cover = [{ rows: [r3(q.pos.x), 4, r3(q.pos.z), -1, 0, 0, 9, 9, 9, 0], cover: true }];
    const kit = { group: new THREE.Group() };
    expect(markStreet(createRuntime(def), kit, cover)).toBe(cover);
    kit.group.userData.street = { metres: 100 };
    expect(markStreet(createRuntime(def), kit, cover)[0].street).toBe(true);
    const out = new Composer(city, new RaceClearance({ race: [ribbon] }), [ground], 'medium').build(0, 0, 0);
    expect(out.meshes.has('solid:flat')).toBe(false);
  });

  it('clears a level shelf and caps the cut with a wall', () => {
    for (const lod of [0, 1] as const) {
      const out = new Composer(city, new RaceClearance({ race: [{ ...ribbon, street: true }] }), [ground], 'medium').build(0, 0, lod);
      const wall = out.meshes.get(lod ? 'solid' : 'solid:flat'), g = out.meshes.get('ground:flat');
      expect(top(wall, 89.7, 125.3)).toBeCloseTo(3.97, 1);
      expect(top(g, 89.7, 125.3)).toBeLessThan(3.9);
      const cap = 90 - SHELF - 0.2;
      expect(top(wall, cap, 125.3)).toBeGreaterThan(top(g, cap, 125.3));
      // The downhill side is left alone.
      expect(top(wall, 110.3, 125.3)).toBe(-Infinity);
    }
  });
});
