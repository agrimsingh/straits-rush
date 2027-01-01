import { describe, expect, it, vi } from 'vitest';
import { Exclusions } from '../../../core/masks';
import type { TrackRuntime } from '../../../sim/trackTypes';
import * as api from '../core/api';
import { COVER, FLAG_ABSOLUTE_Y, FLAG_HERO, FLAG_MEDIAN, type PlantInstance } from '../core/placement';
import { routeItems } from './clearing';
import { keepsAt, toSource, VegField } from './field';
import { LodFades } from './fades';
import { LEAF_TARGET, leafGrade, leafMean, visRemap } from './grade';
import { layerMB, planImpostors } from './impostor';
import { inflate } from './jobs';
import { atlasSizes } from './library';
import { buildMips, impostorMips } from './mips';
import { createService, declToWorld } from './service';
import { resolveSpecies } from './species';

const P = (x: number, z: number, o: Partial<PlantInstance> = {}): PlantInstance => ({ species: 'angsana', x, y: 4, z, heading: 0, scale: 1, spread: 1, variant: 0, seed: 3, flags: 0, rank: 0, ...o });
const alive = (f: VegField) => { let n = 0; for (let i = 0; i < f.d.n; i++) n += f.d.on[i]; return n; };
const sq = (x: number, z: number, r: number): [number, number][] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];

describe('vegetation field', () => {
  it('thins by rank and keeps heroes', () => {
    expect(keepsAt(0.3, 0, 0, 0.9)).toBe(true);
    expect(keepsAt(0.3, 3, FLAG_HERO, 0.9)).toBe(true);
    expect(keepsAt(0.7, 1, 0, 0.9)).toBe(true);
    expect(keepsAt(0.7, 3, 0, 0.5)).toBe(false);
    expect(keepsAt(1, 3, 0, 0.9)).toBe(true);
  });

  it('re-seats on terrain unless y is absolute', () => {
    let t: ((x: number, z: number) => number) | null = null;
    const f = new VegField({ registry: false, terrain: () => t });
    f.setCity([toSource([P(5, 5), P(10, 5, { flags: FLAG_ABSOLUTE_Y, y: 20 })])], null);
    t = () => 9; f.sync();
    expect(f.trunksNear(5, 5, 1)[0].y).toBe(9);
    expect(f.trunksNear(10, 5, 1)[0].y).toBe(20);
    expect(f.source.height(5, 5)).toBe(9);
  });

  it('honours mask vocabulary', () => {
    const m = new Exclusions(), f = new VegField({ registry: false, masks: m });
    f.setCity([toSource([P(10, 10), P(12, 10, { species: 'ixora' }), P(14, 10, { species: 'ixora', flags: FLAG_MEDIAN })])], null);
    const check = (def: object, left: number) => { m.addMask('t', { ring: sq(12, 10, 6), ...def }); f.sync(); expect(alive(f)).toBe(left); m.removeOwner('t'); f.sync(); expect(alive(f)).toBe(3); };
    check({ appliesTo: ['vegetation'] }, 0);
    check({ appliesTo: ['all'] }, 0);
    check({ appliesTo: ['all'], minY: 40 }, 3);
    check({ appliesTo: ['medians'] }, 2);
    check({ appliesTo: ['props'], flags: ['flatten'] }, 2);
    check({ appliesTo: ['clearProps'] }, 1);
    check({ appliesTo: ['props'], flags: ['cut'] }, 0);
    check({ appliesTo: ['buildings'] }, 3);
  });

  it('applies registry changes incrementally', () => {
    const f = new VegField(), s = createService();
    f.setCity([toSource([P(10, 10)])], null);
    const h = s.plantDecl({ plants: [{ species: 'royal-palm', position: [11, 4, 10] }], clearances: [{ polygon: sq(10, 10, 3) }], lawns: [{ polygon: sq(100, 100, 5), y: 12 }] });
    f.sync();
    expect(f.trunksNear(10, 10, 5).map((t) => t.species)).toEqual(['royal-palm']);
    expect(f.source.cover(100, 100) >> 4).toBe(COVER.lawn);
    expect(f.source.height(100, 100)).toBe(12);
    expect(f.canopyAt(11, 10)).toBeGreaterThan(0);
    h.remove(); f.sync();
    expect(f.trunksNear(10, 10, 5).map((t) => t.species)).toEqual(['angsana']);
    expect(f.source.cover(100, 100)).toBe(0);
    expect(api.registry.plants.size).toBe(0);
  });

  it('collides with trunks', () => {
    const f = new VegField({ registry: false });
    f.setCity([toSource([P(10, 10)])], null);
    const hit = f.collider.wallAt!({ x: 10.5, y: 4, z: 10 }, 0.8)!;
    expect(hit.normal.x).toBeCloseTo(1);
    expect(f.collider.wallAt!({ x: 14, y: 4, z: 10 }, 0.8)).toBeNull();
  });
});

describe('route clearance', () => {
  it('clears the route width with headroom', () => {
    const t = { def: { id: 't', inCity: true, layout: 'sprint', main: { id: 'm', points: [] } }, length: 100, loop: false, sampleAt: (s: number) => ({ center: { x: 0, y: 10, z: -s }, halfWidth: 8 }) } as unknown as TrackRuntime;
    const f = new VegField({ registry: false });
    f.setCity([toSource([P(0, -50, { y: 10 }), P(9, -50, { y: 10, species: 'ixora' }), P(11, -50, { y: 10, species: 'ixora' }), P(0, -40, { y: 4, species: 'ixora' })])], null);
    f.setRoute(routeItems(t));
    expect(alive(f)).toBe(2);
    f.setRoute([]);
    expect(alive(f)).toBe(4);
  });
});

describe('service', () => {
  it('skips unknown species with one warning', () => {
    const w = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = createService().plantDecl({ plants: [{ species: 'nope', position: [0, 0, 0] }, { species: 'nope', position: [1, 0, 0] }, { species: 'ixora', position: [0, 0, 0] }] });
    expect(w).toHaveBeenCalledTimes(1);
    expect([...api.registry.plants][0]).toHaveLength(1);
    h.remove(); w.mockRestore();
  });
  it('transforms framed declarations', () => {
    const d = declToWorld({ frame: { origin: [100, 10, 0], rotationY: Math.PI / 2 }, plants: [{ species: 'ixora', position: [1, 2, 0], heading: 0 }], lawns: [{ polygon: sq(0, 0, 1), y: 1 }], clearances: [{ polygon: [[1, 0]], yMin: 0, yMax: 5 }, { corridor: [[0, 1, 0], [2, 3]] }] });
    expect(d.plants![0].heading).toBeCloseTo(Math.PI / 2);
    expect(d.plants![0].position[2]).toBeCloseTo(-1);
    expect(d.lawns![0].y).toBe(11);
    expect(d.clearances![0].yMax).toBe(15);
    expect(d.clearances![0].polygon![0][1]).toBeCloseTo(-1);
    expect(d.clearances![1].corridor![0][1]).toBe(11);
  });
  it('uses catalog fallbacks', () => {
    expect(resolveSpecies('banyan', new Set(['rain-tree']))).toBe('rain-tree');
    expect(resolveSpecies('royal-palm', new Set(['rain-tree']))).toBeNull();
  });
});

describe('textures', () => {
  it('preserves coverage and respects memory', () => {
    const n = 64, d = new Uint8Array(n * n * 4);
    let r = 1;
    for (let i = 0; i < n * n; i++) { r = (r * 16807) % 2147483647; d[i * 4 + 3] = r % 10 < 5 ? 255 : 0; }
    const m = buildMips({ w: n, h: n, data: d }, 'coverage');
    let c = 0; for (let i = 3; i < m[2].data.length; i += 4) if (m[2].data[i] >= 128) c++;
    expect(c / 256).toBeGreaterThan(0.25);
    const [a, s] = atlasSizes(2048, 8, 1);
    expect(((a * a + s * s) * 4 * 1.34 * 8) / 1048576).toBeLessThanOrEqual(56);
    expect(atlasSizes(2048, 2, 1)[0]).toBe(2048);
    expect(atlasSizes(2048, 3, 1, { compressed: true })).toEqual([2048, 1024]);
    expect(atlasSizes(2048, 3, 1, { compressed: true, bark: true })[0]).toBe(1024);
  });
});

describe('fades and impostors', () => {
  it('finishes cross-fades in a third of a second', () => {
    const f = new LodFades();
    f.ensure(10);
    f.begin(); expect(f.set(3, 1, 0.2, true)).toBe(-1); f.end();
    f.begin(); expect(f.set(3, 0, 0.2, false)).toBe(1); f.end();
    f.clock += 0.1;
    f.begin(); expect(f.set(3, 0, 0.2, false)).toBe(1); f.end();
    f.clock += 0.25;
    f.begin(); expect(f.set(3, 0, 0.2, false)).toBe(-1); f.end();
    expect(f.current(3)).toBe(0);
    f.begin(); f.end();
    expect(f.current(3)).toBe(-1);
  });
  it('gives the commonest models the largest impostor tiles within budget', () => {
    const w = Array.from({ length: 22 }, (_, i) => i);
    const p = planImpostors(w, 160, 56);
    expect(p.layers * layerMB(p.tile)).toBeLessThanOrEqual(56);
    expect(p.code[21]).toBe(0);
    expect(p.code.every((c) => c >= 0)).toBe(true);
    expect(new Set(p.code).size).toBe(22);
  });
  it('loads the ground raster only on demand', async () => {
    const f = new VegField({ registry: false }), load = vi.fn(async () => null);
    f.setCity([], null); f.deferGround(load);
    f.trunksNear(0, 0, 5);
    expect(load).not.toHaveBeenCalled();
    await f.loadGround(); await f.loadGround();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('hero content', () => {
  it('keeps a compressed 4096 atlas at full size', () => {
    expect(atlasSizes(4096, 1, 1, { compressed: true, budget: 33, cap: 4096 })).toEqual([4096, 2048]);
  });
  it('inflates gzip-compressed baked models', async () => {
    const raw = new Uint8Array([71, 69, 86, 49, 1, 2, 3]).buffer;
    const z = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    expect(new Uint8Array(await inflate(z))).toEqual(new Uint8Array(raw));
    expect(await inflate(raw)).toBe(raw);
  });
});

describe('adaptation to authored content', () => {
  const man = (meanAlbedo: [number, number, number], extra = {}) => ({ id: 'a', kind: 'foliage' as const, size: [8, 8] as [number, number], roughness: 0.5, cells: {}, meanAlbedo, ...extra });
  it('leaves calibrated atlases alone and warms saturated ones', () => {
    for (const k of leafGrade(man(LEAF_TARGET))) expect(k).toBeCloseTo(1);
    const [r, g, b] = leafGrade(man([0.05, 0.1, 0.03]));
    expect(r).toBeGreaterThan(g); expect(b).toBeGreaterThan(g);
    expect(leafGrade(man([0.5, 0.1, 0.2]))).toEqual([1, 1, 1]);
  });
  it('ignores flower cells', () => {
    const cell = { rect: [0, 0, 1, 1] };
    const m = leafMean(man([0.3, 0.1, 0.1], { cells: { a: cell, b: cell }, cellStats: { a: { cover: 0.5, mean: [0.05, 0.07, 0.03] }, b: { cover: 0.5, mean: [0.6, 0.1, 0.2] } } }))!;
    expect(m[0]).toBeCloseTo(0.05);
  });
  it('maps differently baked occlusion onto one range', () => {
    const h = (lo: number, hi: number) => { const a = new Uint32Array(256); for (let i = lo; i <= hi; i++) a[i] = 1; return visRemap(a, hi - lo + 1)!; };
    expect(Math.abs(h(70, 190)(130 / 255) - h(160, 250)(205 / 255))).toBeLessThan(0.1);
    const flat = new Uint32Array(256); flat[200] = 100;
    expect(visRemap(flat, 100)).toBeNull();
  });
  it('builds impostor mips', () => {
    const a = new Uint8Array(64 * 32 * 4).fill(255), b = new Uint8Array(32 * 16 * 4).fill(90);
    const m = impostorMips(a, b, 64, 32, 32, 3);
    expect(m.a).toHaveLength(4); expect(m.b).toHaveLength(3);
  });
});
