import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../../core/quality';
import { createFallbackController } from '../../sim/fallback/controller';
import { fallbackRace } from '../../sim/fallback/hooks';
import { createRace } from '../../sim/registry';
import { compileTrack, specOf, trackOf } from '../../sim/track';
import { driverHook } from '../../sim/track/driver';
import zones from '../../sim/track/zones.hook';
import { buildEdges } from './edges';
import { detailFor } from './tier';
import def from './track';

describe('river-run', () => {
  const t = trackOf(def)!;
  const d = t.data, A = d.paths[0].anchors;

  it('compiles a two-lap circuit with road, slipways and river', () => {
    expect(d.issues).toEqual([]);
    expect(def.laps).toBe(2);
    expect(d.length).toBeGreaterThan(1900);
    expect(d.length).toBeLessThan(2300);
    expect(d.grid).toHaveLength(12);
    expect(new Set(d.itemRows.map((r) => r.group)).size).toBe(4);
    expect(d.paths.slice(1).map((p) => p.branch!.kind).sort()).toEqual(['boost', 'skill']);
    for (const k of ['pads', 'ramps', 'rails', 'water'] as const) expect(d[k].length, k).toBeGreaterThan(0);
  });

  it('crosses under both bridges on the water', () => {
    for (const id of ['coleman', 'elgin']) {
      const m = t.sampleAt(0, A[id]);
      expect(m.kind).toBe('water');
      expect(m.pos.y).toBeCloseTo(d.water[0].y, 1);
    }
  });

  it('keeps both cuts level with the water and their forks clear of jumps', () => {
    const c = compileTrack(specOf(def)!, { groundHeight: () => 4 }).data;
    for (const p of c.paths) if (p.branch) {
      for (const m of p.samples) expect(m.pos.y).toBeCloseTo(c.water[0].y, 1);
      for (const r of c.ramps) expect(r.s < p.branch.mainSplitS - 40 || r.s > p.branch.mainMergeS, r.id).toBe(true);
    }
  });

  it('eases in and out of the river', () => {
    for (const m of d.paths[0].samples) if (m.style === 'slipway') expect(Math.abs(m.grade)).toBeLessThan(0.15);
  });

  it('drives a clean lap', () => {
    const sim = createRace({
      track: def, controller: createFallbackController(),
      config: { kartCount: 2, laps: 1, items: false, skipCountdown: true },
      hooks: [fallbackRace, zones, driverHook((k) => ({ bias: k.id ? 2 : -2, take: () => k.id === 1 }))],
    });
    let bad = 0;
    sim.on((e) => { if (e.type === 'respawn' || e.type === 'stuck' || e.type === 'fall') bad++; });
    for (let i = 0; i < 130 && sim.karts.some((k) => !k.progress.finished); i++) sim.stepSeconds(1);
    expect(sim.karts.every((k) => k.progress.finished)).toBe(true);
    expect(bad).toBe(0);
  });

  it('keeps checkpoints at least 40 m past each branch merge', () => {
    for (const p of d.paths.slice(1)) for (const c of d.checkpoints) {
      const gap = t.deltaS(p.branch!.mainMergeS, c.s);
      expect(gap >= 0 && gap < 40).toBe(false);
    }
  });

  it('keeps heavy visuals for high and up', () => {
    const P = QUALITY_PRESETS;
    expect([P.low, P.medium, P.high, P.ultra].map((q) => detailFor(q).heavy)).toEqual([false, false, true, true]);
    const cine = detailFor({ tier: 'ultra', custom: { cinematic: true } });
    expect(cine.tier).toBe('cinematic');
    expect(cine.reach).toBeGreaterThan(detailFor(P.ultra).reach);
  });
});

describe('river-run roadside furniture', () => {
  it('leaves a bare span empty', () => {
    const t = trackOf(def)!, m = new THREE.MeshBasicMaterial();
    const build = (bare?: [number, number]) => buildEdges(t, undefined, () => false, () => false, detailFor(QUALITY_PRESETS.high), 1, (x, z) => t.pointAt(0, t.locate(x, 4, z).s, 0).y, [], m, m, false, bare).triangles;
    const all = build(), some = build([560, 860]);
    expect(some).toBeLessThan(all);
    expect(build([-10, -5])).toBe(all);
  });
});
