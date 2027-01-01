import { describe, expect, it } from 'vitest';
import { buildHotel, wings, type Part } from './mesh';
import { BAYS, CELLS_W, CORE, FLOORS, PODIUM, SLAB, roomCells } from './plan';

const slab: [number, number][] = [[542, -832.7], [602.8, -797], [640.6, -860.7], [632.6, -865.4], [600.1, -810.7], [547.3, -841.7]];
const rear: [number, number][] = [[547.3, -841.7], [600.1, -810.7], [632.6, -865.4], [579.8, -896.9]];
const parts: Part[] = [
  { id: SLAB, footprint: slab, minY: 4, maxY: 83.2 },
  { id: PODIUM, footprint: rear, minY: 4, maxY: 24.5 },
  { id: CORE, footprint: rear, minY: 22, maxY: 79.6 },
];

describe('mandarin-e', () => {
  it('finds the two faces toward the bay', () => {
    const { A, B } = wings(slab);
    expect(A.len).toBeGreaterThan(60); expect(B.len).toBeGreaterThan(60);
    expect(A.n[0]).toBeLessThan(0); expect(A.n[1]).toBeGreaterThan(0);
    expect(B.n[0]).toBeGreaterThan(0); expect(B.n[1]).toBeGreaterThan(0);
  });
  it('keeps three LODs inside the skyline budget', () => {
    const lods = [0, 1, 2].map((l) => buildHotel(parts, 4, l));
    for (const m of lods) expect([...m.pos, ...m.nrm, ...m.uv].every(Number.isFinite)).toBe(true);
    expect(lods[0].tris).toBeLessThan(20000);
    expect(lods[1].tris).toBeLessThan(5000);
    expect(lods[2].tris).toBeLessThan(800);
    expect(lods[2].tris).toBeLessThanOrEqual(lods[1].tris);
  });
  it('lights about half of the rooms', () => {
    const c = roomCells(); let lit = 0;
    for (let w = 0; w < 2; w++) for (let y = 0; y < FLOORS; y++) for (let x = 0; x < BAYS; x++) if (c[y * CELLS_W + w * 16 + x].lit > 0.4) lit++;
    expect(Math.abs(lit / (2 * BAYS * FLOORS) - 0.52)).toBeLessThan(0.04);
  });
});
