import { describe, expect, it } from 'vitest';
import { MIXES, clears, fillOf, headingAlong, lineOf, plant, registry } from './api';
import { GeoBuilder, SURF, bakeOcclusion, makeModel } from './build';
import { SPECIES, SPECIES_IDS, isSpecies } from './catalog';
import { packModel, unpackModel } from './pack';
import { coverAt, decodeGround, decodePlants, encodeGround, encodePlants, groundYAt } from './placement';

describe('vegetation core', () => {
  it('has a consistent catalog', () => {
    expect(SPECIES_IDS.length).toBeLessThan(256);
    for (const id of SPECIES_IDS) { const f = SPECIES[id].fallback; if (!SPECIES[id].core) expect(f && SPECIES[f as keyof typeof SPECIES].core).toBe(true); }
    for (const m of Object.values(MIXES)) for (const [id] of m) expect(isSpecies(id)).toBe(true);
  });
  it('round-trips placement and ground', () => {
    const t = decodePlants(encodePlants([{ species: 'ixora', x: -300.25, y: 4.2, z: 700, heading: 1, scale: 1.1, spread: 1, variant: 2, seed: 9, flags: 5, rank: 2 }]).buffer as ArrayBuffer).tiles[0];
    expect(SPECIES_IDS[t.species[0]]).toBe('ixora');
    expect(t.x[0]).toBeCloseTo(-300.25, 1); expect(t.y[0]).toBeCloseTo(4.2, 1);
    expect([t.variant[0], t.flags[0], t.rank[0], t.seed[0]]).toEqual([2, 5, 2, 9]);
    const g = decodeGround(encodeGround(16, 5, [{ tx: -1, tz: 2, cells: new Uint8Array(256).fill(31), heights: new Int16Array(25).fill(200) }]).buffer as ArrayBuffer);
    expect(groundYAt(g, -10, 600)).toBeCloseTo(4); expect(coverAt(g, -10, 600)).toBe(31);
  });
  it('round-trips models', () => {
    const b = new GeoBuilder(); b.tube([[0, 0, 0], [0, 5, 0]], [0.3, 0.1], 6, () => SURF);
    const l = { parts: [{ atlas: 'a/b', geometry: b.finish() }] }; bakeOcclusion(l, () => true);
    const m = unpackModel(packModel(makeModel('angsana', 0, [l, l, l], { sway: 0.2, branchSway: 0.1, clearHeight: 3 })).buffer as ArrayBuffer);
    expect(Array.from(m.lods[2].parts[0].geometry.position)).toEqual(Array.from(l.parts[0].geometry.position));
  });
  it('lays out lines, fills and clearances', () => {
    expect(lineOf('hedge-low', [[0, 0, 0], [12, 0, 0]])).toHaveLength(4);
    const h = headingAlong(0, 1); expect([Math.cos(h), -Math.sin(h)].map((v) => Math.round(v))).toEqual([0, 1]);
    expect(fillOf('mix-shrub', [[0, 0], [10, 0], [10, 10], [0, 10]], 3).length).toBeGreaterThan(20);
    const c = { corridor: [[0, 0, 0], [0, 0, 50]] as [number, number, number][], halfWidth: 5 };
    expect(clears(c, 'tree', 0, 3, 0, 20, 10, 0.3)).toBe(true);
    expect(clears(c, 'tree', 0, 13, 0, 20, 10, 0.3)).toBe(false);
    const hd = plant({ species: 'rain-tree', position: [0, 0, 0] }); expect(registry.plants.size).toBe(1); hd.remove(); expect(registry.plants.size).toBe(0);
  });
});
