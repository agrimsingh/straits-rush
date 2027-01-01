import { describe, expect, it } from 'vitest';
import { ShaderChunk } from 'three';
import { addGlobalHook, installSharedShaders, slotIndex } from '../shared';
import { PROBE_CONFIG, PROBE_TIERS } from './config';
import { MAX_PROBES, PROBE_INDIRECT, probePars } from './glsl';
import { cellKey, nearestCells, placeInCell, probeWeights } from './layout';

const C = PROBE_CONFIG.cell;
const square = (x: number, z: number, r: number, height: number) => ({ height, footprint: [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]] as [number, number][] });

describe('reflection probes', () => {
  it('follows any point in the city with stable neighbours', () => {
    for (const [x, z] of [[80, -320], [-870, 400], [1400, 200]] as const) {
      const cells = nearestCells(x, z, C, 3);
      expect(cells[0]).toEqual([Math.floor(x / C), Math.floor(z / C)]);
      const held = new Set(cells.map(([i, j]) => cellKey(i, j)));
      expect(nearestCells(x + 3, z + 3, C, 3, held).map(([i, j]) => cellKey(i, j)).sort()).toEqual([...held].sort());
    }
  });
  it('blends without jumps', () => {
    const pts = [[40, 50, 1], [130, 30, 1], [60, 140, 0.5]] as const;
    let prev = probeWeights(pts, C, -200, 70), worst = 0;
    for (let x = -200; x < 400; x += 0.5) {
      const w = probeWeights(pts, C, x, 70);
      w.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - prev[i]!)); });
      prev = w;
    }
    expect(worst).toBeLessThan(0.03);
  });
  it('places probes in open ground and higher among towers', () => {
    const m = C / 2;
    expect(placeInCell(0, 0, C, [])).toEqual({ x: m, z: m, up: 9 });
    const s = placeInCell(0, 0, C, [square(m, m, 15, 150)]);
    expect(Math.max(Math.abs(s.x - m), Math.abs(s.z - m))).toBeGreaterThanOrEqual(22);
    expect(s.up).toBeGreaterThan(20);
    expect(placeInCell(0, 0, C, [square(m, m, 100, 30)]).up).toBe(40);
  });
  it('fits its slots and respects local environments', () => {
    for (const t of Object.values(PROBE_TIERS)) if (t) expect(t.count * 2).toBeLessThanOrEqual(MAX_PROBES);
    expect(() => slotIndex('probes', 12)).not.toThrow();
    installSharedShaders();
    addGlobalHook('indirect', 'probes', probePars(slotIndex('probes', 0)), PROBE_INDIRECT, { order: 20 });
    expect(ShaderChunk.lights_fragment_end).toContain('!defined(SR_LOCAL_ENV)');
    expect(ShaderChunk.lights_fragment_end).toContain('radiance = mix(radiance, prKeep');
  });
});
