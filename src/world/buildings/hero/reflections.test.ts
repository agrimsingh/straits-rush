import { beforeAll, describe, expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { HeroMesh, LOCAL, frameOn } from './api';
import { decodeLod } from './decode';
import { FACE_UNIT, FINISH_PRESETS, resolveFinish } from './reflections';
import { FINISH_ATLAS_GLSL, FINISH_GLSL, finishGlsl } from './reflections-glsl';
import { autoProbe } from './tools/reflections-bake';
import { bakeLod } from './tools/bake';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';

const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('hero finish', () => {
  beforeAll(() => MeshoptEncoder.ready);
  const m = new HeroMesh(), f = frameOn([0, 0], [10, 0]);
  m.use({ mat: 'steel-brushed', mirror: 1, weather: 0.5 }); m.rect(f, 0, 0, 8, 4);
  m.use('steel-brushed'); m.rect(f, 8, 0, 10, 4);
  const mod = m.module('w', (q) => q.pane(LOCAL, 0, 0, 2, 3, 0, { room: 'office', lit: 0 }));
  m.place(mod, f, 0, 5); m.place(mod, f, 4, 5);
  const L = new Lighter(soup(m), [], 0, 4);

  it('leaves buildings without finish alone', async () => {
    const d = await decodeLod(ab(bakeLod(m, 0, L, 0, null).data), [0, 0, 0]);
    expect(d.faces).toBeUndefined(); expect(d.header.finish).toBeUndefined();
  });

  it('stores face coordinates and surface settings', async () => {
    const d = await decodeLod(ab(bakeLod(m, 0, L, 0, null, null, { weather: 1 }).data), [0, 0, 0]);
    expect(d.header.finish?.weather).toBe(1);
    const F = d.faces!;
    expect(F.length).toBe((d.pos.length / 3) * 4);
    expect([F[2] / FACE_UNIT, F[3] / FACE_UNIT]).toEqual([8, 4]);
    expect(F[F.length - 2] / FACE_UNIT).toBe(2);
    expect(d.table[d.misc[0] * 24 + 18]).toBe(101 + 128 * 51);
  });

  it('fills in presets and keeps overrides', () => {
    expect(resolveFinish(undefined)).toBeUndefined();
    expect(resolveFinish(true)?.glass).toEqual(FINISH_PRESETS.kept.glass);
    const r = resolveFinish({ preset: 'new', glass: { gain: 2 } })!;
    expect(r.glass).toEqual({ ...FINISH_PRESETS.new.glass, gain: 2 }); expect(r.weather).toBe(FINISH_PRESETS.new.weather);
  });

  it('places a probe inside a glazed tower and in front of a one-sided front', () => {
    const ring: [number, number][] = [[0, 0], [0, 20], [20, 20], [20, 0]], t = new HeroMesh();
    const fs = ring.map((a, i) => frameOn(a, ring[(i + 1) % 4]));
    for (const q of fs) t.pane(q, 0, 10, q.len, 90, 0, { room: 'office', lit: 0 });
    const p = autoProbe(t, 0, [])!;
    expect(p.pos[0]).toBeCloseTo(10); expect(p.pos[2]).toBeCloseTo(10); expect(p.facing).toBeUndefined(); expect(p.upright).toBe(true);
    const one = autoProbe(m, 0, [])!;
    expect((one.pos[0] - f.o[0]) * f.n[0] + (one.pos[2] - f.o[1]) * f.n[1]).toBeGreaterThan(1);
  });

  it('carries finish to LOD1 unless told otherwise', async () => {
    expect((await decodeLod(ab(bakeLod(m, 1, L, 0, null, null, {}).data), [0, 0, 0])).faces).toBeDefined();
    expect((await decodeLod(ab(bakeLod(m, 1, L, 0, null, null, { lod1: false }).data), [0, 0, 0])).faces).toBeUndefined();
    expect((await decodeLod(ab(bakeLod(m, 2, L, 0, null, null, {}).data), [0, 0, 0])).faces).toBeUndefined();
  });

  it('records mullions, screens and washes', async () => {
    const g = new HeroMesh();
    g.use({ mat: 'paint', mullion: true }); g.rect(f, 0, 0, 0.1, 4);
    g.use({ mat: 'glass-clear', screen: 0.5, glow: 1, wash: [3, 2] }); g.rect(f, 1, 0, 5, 4);
    g.pane(f, 5, 0, 9, 4, 0, { room: 'office', lit: 0 }); g.pane(f, 5, 5, 9, 8, 0, { room: 'shop', lit: 0 });
    const d = await decodeLod(ab(bakeLod(g, 0, L, 0, null, null, { mullions: true }).data), [0, 0, 0]);
    expect(d.header.mullions).toHaveLength(1);
    expect(d.table[d.header.mullions![0] * 24 + 3]).toBe(200);
    const x = (s: number) => Array.from(d.table.slice(s * 24 + 20, s * 24 + 24));
    expect(x(d.misc[0])).toEqual([0, 0, 0, 1]); expect(x(d.misc[d.clear[0] * 4])).toEqual([0.5, 3, 2, 0]);
    expect(finishGlsl(false, true).main).toContain('discard');
  });

  it('records shafts, joints, bounce and contact shadows', async () => {
    const g = new HeroMesh();
    g.use({ mat: 'steel-brushed', shaft: [1, 1.5] }); g.rect(f, 0, 0, 1, 4);
    g.use({ mat: 'paint', joints: [1, 2, 0.02, 0.5], bounce: 0.5 }); g.rect(f, 1, 0, 3, 4);
    g.use({ mat: 'glass-clear', contact: [0.5, 0.25] }); g.rect(f, 3, 0, 5, 4);
    const d = await decodeLod(ab(bakeLod(g, 0, L, 0, null, null, {}).data), [0, 0, 0]);
    const x = (s: number) => Array.from(d.table.slice(s * 24 + 20, s * 24 + 24));
    expect(x(1)).toEqual([1, 1.5, 0, 2]); expect(x(2)).toEqual([1, 2, 25020, 3 + 8 * 25]); expect(x(3)).toEqual([0.5, 0.25, 0, 4]);
  });

  it('patches both shader variants', () => {
    for (const v of [FINISH_GLSL, FINISH_ATLAS_GLSL, finishGlsl(true, true)]) { expect(v.main).toContain('fBegin(N)'); expect(v.main).toContain('fWear'); }
  });

  it('keeps break out of the probe search', () => {
    for (const v of [FINISH_GLSL, FINISH_ATLAS_GLSL, finishGlsl(true, true)]) {
      const pick = v.pars.match(/int fPick\([\s\S]*?\n\}/)![0];
      expect(pick).toContain('if (float(i) < fCfg.x) {');
      expect(pick).not.toMatch(/\bbreak\s*;/);
    }
  });
});
