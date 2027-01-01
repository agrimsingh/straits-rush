import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createBuildingIndex } from '../api';
import { autoRelief, emitWear } from '../core/autorelief';
import { buildBlock, buildPatch, buildTile } from '../core/build';
import { packRing } from '../core/data';
import { closeGroup, closeSwap, emitModelled, louvres, railing } from '../core/detail';
import { facadeLayout } from '../core/facade';
import type { FacadeSpec } from '../core/facade';
import { orient } from '../core/geom';
import type { BuildCtx } from '../core/kit';
import { PatchBuilder, matchTris } from '../core/patch';
import { SCANS } from '../core/scans';
import { K_WEAR, Sink } from '../core/sink';
import type { Frame } from '../core/sink';
import { lod0Reach, nearTier, tierQuality } from '../core/tiers';
import { libraryDirs } from '../hero/textures';
import type { Pattern, Vec2 } from '../core/types';
import { REGISTRY } from '../registry';
import { CloseTier } from '../render/close';
import { fillScanTables, scanUniforms } from '../render/scans';

const F: Frame = { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 12 };
const spec = (pattern: Pattern, o: Partial<FacadeSpec> = {}): FacadeSpec => ({
  pattern, mat: 'concrete', bay: 3, floor: 3.5, win: [0.6, 0.55], sill: 0.25, recess: 0.2, split: [2, 1], group: 1,
  wall: '#a0a0a0', trim: '#c0c0c0', frame: '#404040', glass: '#405060', wear: 0.3, lit: 0.4, warm: 0.5, glow: '#ffffff', glowMode: 'none',
  interior: 'office', groundY: 0, height: 20, seed: 3, ...o,
});
const ctxOf = (g: Sink) => { g.closeOn = true; return { g, close: true, lod: 0 } as unknown as BuildCtx; };
const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const bld = (i: string, p: Vec2[], h: number, parts: [string, Vec2[], number, number, string?][]) => ({
  i, p: packRing(p), c: [(p[0][0] + p[2][0]) * 5, (p[0][1] + p[2][1]) * 5], h, q: 0, d: 0, g: 0, kit: 'concrete', t: 'office',
  m: parts.map(([id, q, y0, y1, n]) => ({ i: id, p: packRing(q), o: [], y: [y0, y1], n, e: q.flatMap(() => [0, 8, 4, 0]) })),
});
const city = (b: unknown[]) => createBuildingIndex({ v: 1, release: 't', bounds: [-500, -500, 500, 500], strs: [''], b } as any, null);

describe('kit core f2', () => {
  it('carries the newer scan names', () => {
    const g = new Sink(), s = g.addFacade(spec('grid', { scan: 'panel', rooms: 'kopitiam' }));
    expect(SCANS[facadeLayout(g.raw().fac, s).scan - 1]).toBe('panel');
    const u = scanUniforms();
    fillScanTables(u, { materials: [{ name: 'concrete', size: 2, avg: [0.3, 0.3, 0.3], rough: 0.8, metal: 0 }], rooms: [{ name: 'hotel', first: 4, count: 2, avg: [0.3, 0.3, 0.3] }] });
    expect(u.bScanM.value[SCANS.indexOf('brick') * 12 + 7]).toBe(-1);
    expect([u.bRoomM.value[80], u.bRoomM.value[85]]).toEqual([4, 0]);
  });

  it('builds rich, arched and shuttered facades with consistent winding', () => {
    for (const p of ['grid', 'ribbon', 'vertical', 'punched', 'arched', 'shutter', 'balcony'] as Pattern[]) {
      const g = new Sink(), s = g.addFacade(spec(p, { interior: 'home' }));
      expect(emitModelled(g, F, s, 0, 0, 12, 14, 0, [0, 0, 1], { rich: true, fine: true })).toBe(true);
      const d = g.build();
      for (let i = 0; i < d.idx.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(d.pos, d.idx[i + k] * 3));
        const n = b.sub(a).cross(c.sub(a)), v = d.idx[i] * 4;
        expect(n.x * d.nrm[v] + n.y * d.nrm[v + 1] + n.z * d.nrm[v + 2], p).toBeGreaterThanOrEqual(-1e-6);
      }
    }
  });

  it('groups swaps, ties chunks to frontages and offers one-sided helpers', () => {
    const g = new Sink(), ctx = ctxOf(g), grp = closeGroup(ctx);
    grp.add(() => g.rect(F, 0, 0, 1, 1)); g.rect(F, 2, 0, 3, 1); grp.add(() => g.rect(F, 4, 0, 5, 1));
    expect(grp.swap((q) => q.rect(F, 0, 0, 5, 1, 0.1), { frontage: 'w1#0', shadow: 'none' })).toBe(true);
    const c = g.build().close!.chunks[0];
    expect(c.hide).toEqual([0, 6, 12, 6]); expect(c.frontage).toBe('w1#0'); expect(c.shadow).toBe('none');
    const count = (one: boolean) => { const s = new Sink(); louvres(s, F, { s0: 0, h0: 0, s1: 2, h1: 1 }, 0, 0.12, 0.1, false, one); railing(s, F, 0, 3, 0, 0, { oneSided: one }); return s.triCount; };
    expect(count(true)).toBeLessThan(count(false));
  });

  it('hides base geometry under shown chunks and restores it', () => {
    const g = new Sink(), ctx = ctxOf(g);
    g.addFacade(spec('grid'));
    closeSwap(ctx, (q) => q.rect(F, 0, 0, 4, 4), (q) => q.rect(F, 0, 0, 4, 4, -0.5), { frontage: 'w1#0' });
    const d = g.build(), pb = new PatchBuilder(0, 0); pb.add(d, (i) => i);
    const p = pb.build()!; expect(p.chunks[0].keep).toBe(false);
    const base = new THREE.BufferAttribute(d.idx.slice(), 1), tier = new CloseTier();
    tier.fadeMaterial = new THREE.MeshBasicMaterial();
    const h = tier.attach(p, new THREE.Group(), [], base, new THREE.MeshBasicMaterial(), true);
    tier.update(0, 2, 10);
    expect(tier.tris).toBe(2); expect(base.array[1]).toBe(0);
    h.setOpen('w1#0', true); tier.update(0, 2, 10);
    expect(tier.tris).toBe(0); expect([...base.array]).toEqual([...d.idx]);
    h.setOpen('w1#0', false); tier.update(0, 2, 10); expect(tier.tris).toBe(2);
    h.dispose(); expect([...base.array]).toEqual([...d.idx]); expect(tier.resident).toBe(0);
  });

  it('matches reordered triangles', () => {
    const mk = (xs: number[]) => { const g = new Sink(); for (const x of xs) g.rect(F, x, 0, x + 1, 1); return g.build(); };
    expect([...matchTris(mk([0, 5]), mk([5, 0]))]).toEqual([6, 9, 0, 3]);
  });

  it('places wear under ledges', () => {
    const g = new Sink(); g.baseSlot = g.addFacade(spec('grid'));
    g.surf('plaster', '#cccccc'); g.rect(F, 0, 0, 10, 8); g.box(F, 0, 4, 0, 10, 4.2, 0.3);
    const w = autoRelief(g, 0, g.indexCount, 2000);
    expect(w.length).toBe(1); expect(w[0].t1).toBeCloseTo(0.5);
    emitWear(g, w); const d = g.build();
    expect(d.kind[d.close!.idx[0] * 4]).toBe(K_WEAR);
  });

  it('builds patches that line up with a split tile', () => {
    const a = rect(0, 0, 20, 20), b = rect(40, 0, 20, 20);
    const idx = city([bld('w1', a, 30, [['w1', a, 0, 30]]), bld('w2', b, 30, [['w2', b, 0, 30]])]);
    const items = ['w1', 'w2'].map((id) => ({ b: idx.resolved(id)!, layout: idx.layout(id)! }));
    const d = buildBlock([{ key: 'k', items }], 0, 0, 0, REGISTRY, 1, 'split');
    expect(d.close).toBeUndefined(); expect(d.spans!.length).toBe(6);
    const p = buildPatch([items[1]], d.spans!.subarray(3), 0, 0, REGISTRY, 1, 2)!;
    expect(p.chunks.length).toBeGreaterThan(0);
    for (const c of p.chunks) { expect(c.owner).toBe(d.spans![3]); for (let i = 0; i < c.hide.length; i += 2) expect(c.hide[i]).toBeGreaterThanOrEqual(d.spans![3]); }
  });

  it('exposes the same Sink.quality to tile and patch builds', () => {
    const a = rect(0, 0, 20, 20), idx = city([bld('w1', a, 30, [['w1', a, 0, 30]])]);
    const items = [{ b: idx.resolved('w1')!, layout: idx.layout('w1')! }], seen: (number | undefined)[] = [];
    const kit = REGISTRY.kits.concrete;
    const reg = { ...REGISTRY, kits: { ...REGISTRY.kits, concrete: { ...kit, build: (c: BuildCtx) => { seen.push(c.g.quality); kit.build(c); } } } };
    buildTile(items, 0, 0, 0, reg, 0.5);
    const d = buildBlock([{ key: 'k', items }], 0, 0, 0, reg, tierQuality(3), 'split');
    buildPatch(items, d.spans!, 0, 0, reg, 0.6, 3);
    expect(seen).toEqual([0.5, 1.2, 1.2]);
  });

  it('prefers the high library variant on high and ultra only', () => {
    expect(libraryDirs(1)[0]).toBe('mats/');
    expect(libraryDirs(2).slice(0, 2)).toEqual(['mats-high/', 'mats/']);
    expect(libraryDirs(3)[0]).toBe('mats-high/');
  });

  it('restores missing shafts and leaves supported bridges alone', () => {
    const a = rect(0, 0, 25, 25), b = rect(60, 0, 25, 25), l = rect(25, 10, 35, 5);
    const idx = city([bld('w1', a, 150, [['w1.base', a, 0, 12], ['cap', rect(5, 5, 12, 12), 145, 150]]), bld('w2', b, 150, [['cap2', rect(65, 5, 12, 12), 145, 150]]), bld('w3', l, 80, [['l', l, 77, 80, 'Skybridge']])]);
    expect(idx.resolved('w1')!.parts[0].top).toBe(145);
    expect(idx.resolved('w2')!.parts[0]).toMatchObject({ base: 0, top: 145 });
    expect(idx.resolved('w3')!.parts[0].base).toBe(77);
  });

  it('gives high and ultra more reach and budget', () => {
    expect(lod0Reach(1, 0.85)).toBeCloseTo(119);
    expect(lod0Reach(2, 1) / lod0Reach(1, 0.85)).toBeCloseTo(1.4);
    expect(lod0Reach(3, 1.4) / lod0Reach(1, 0.85)).toBeCloseTo(1.8);
    expect(nearTier(2).relief).toBe(1.5); expect(nearTier(3).relief).toBe(2);
    expect(nearTier(4).budget).toBeGreaterThan(nearTier(3).budget);
  });
});
