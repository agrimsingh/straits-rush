import { describe, expect, it } from 'vitest';
import { BUDGETS, lod0PoolK, lodAllowance, subsystemBudget } from '../../../src/perf/budgets';
import { layerFromAsset, layerFromPath } from '../../../src/perf/probe/layers';
import { aggregate, transferByGroup, verdict, violations } from './analyze';
import { report } from './report';

const S = (v: number) => ({ p50: v, p95: v, p99: v, max: v, mean: v });
const route = (ms: number, draws: number) => ({
  id: 'r1', frames: 600, est: S(ms), frame: S(ms / 2), cpu: S(1), gpu: S(ms / 2), draws: S(draws), tris: S(1000), mainDraws: S(draws), mainTris: S(1000),
  hitchCount: 0, hitches: [], latePrograms: 0, live: null, errors: [], heapMB: 10, info: { programs: 5, geometries: 1, textures: 1 },
  gl: { totalMB: 10, bufferMB: 5, textureMB: 5, rbMB: 0 },
  layers: { buildings: { draws, tris: 1000, otherDraws: 0, otherTris: 0, cpuMs: 0.1, gpuMs: 0.1 } }, mem: { buildings: { texMB: 1, geoMB: 1 } },
  systems: [], parts: [{ id: 'buildings/kit', draws, tris: 1000 }], heavy: [],
});
const make = (r: any) => {
  const res: any = { date: '2026-01-01T00:00:00Z', commit: 'abc', tier: 'medium', conversion: { vmGpu: 2, vmCpu: 1.4 }, routes: [r], layers: aggregate([r]), content: { systems: 1, ids: ['x'], landmarks: 0, renderSystems: [] }, durationS: 1 };
  res.violations = violations(res); res.verdict = verdict(res); return res;
};

describe('perf analysis', () => {
  it('judges a preloaded venue by the indoor memory row', () => {
    const r: any = route(10, 5); r.mem.interiors = { texMB: 125, geoMB: 50 };
    expect(make(r).violations.filter((v: any) => v.layer === 'interiors' || v.team === 'interiors')).toEqual([]);
    r.mem.interiors = { texMB: 400, geoMB: 50 };
    expect(make(r).violations.some((v: any) => v.layer === 'interiors' || v.team === 'interiors')).toBe(true);
  });
  it('keeps subsystem budgets inside the tier totals', () => {
    const sum = (k: 'trisK' | 'draws' | 'gpuMB') => BUDGETS.subsystems.reduce((s, b) => s + b[k], 0);
    expect(sum('trisK')).toBeLessThanOrEqual(BUDGETS.tiers.medium.trisK);
    expect(sum('draws')).toBeLessThanOrEqual(BUDGETS.tiers.medium.draws);
    expect(sum('gpuMB')).toBeLessThanOrEqual(BUDGETS.tiers.medium.gpuMB);
    expect(subsystemBudget('roads', 'low')!.trisK).toBeLessThan(subsystemBudget('roads')!.trisK);
  });
  it('keeps LOD allowances consistent', () => {
    for (const a of BUDGETS.lod.assets) {
      for (let i = 1; i < a.tris.length; i++) expect(a.tris[i]).toBeLessThanOrEqual(a.tris[i - 1]);
      for (let i = 1; i < a.dist.length; i++) expect(a.dist[i]).toBeGreaterThanOrEqual(a.dist[i - 1]);
      expect(a.shadowTris).toBeLessThanOrEqual(Math.max(a.tris[0] * 0.1, 0));
      expect(lod0PoolK(a.team as 'roads')).toBeLessThan(subsystemBudget(a.team)!.trisK);
    }
    expect(lodAllowance('tower', 'low')!.tris[0]).toBe(30000);
  });
  it('maps paths and asset folders', () => {
    expect(layerFromPath('src/world/roads/roads.system.ts')).toBe('roads');
    expect(layerFromPath('src/render/fx/a.ts')).toBe('fx');
    expect(layerFromPath('src/explore/a.ts')).toBe('interiors');
    expect(layerFromPath('src/characters/runtime/a.ts')).toBe('crowds');
    expect(layerFromPath('tools/geo/a.py')).toBe('geo');
    expect(layerFromAsset('vegetation')).toBe('vegetation');
    expect(transferByGroup([{ url: '/__cursor/assets/geo/a.bin', bytes: 1048576 }]).groups.geo).toBe(1);
  });
  it('flags overruns and renders a report', () => {
    const good = make(route(8, 10));
    expect(good.violations).toEqual([]);
    expect(good.verdict.holds).toBe(true);
    expect(verdict({ routes: [{ ...good.routes[0], shaderErrors: { count: 1 } }] }).holds).toBe(false);
    const bad = make(route(30, 400));
    expect(bad.verdict.holds).toBe(false);
    expect(bad.violations.find((v: any) => v.layer === 'buildings').evidence).toContain('kit');
    expect(report(bad)).toContain('Target missed');
  });
});
