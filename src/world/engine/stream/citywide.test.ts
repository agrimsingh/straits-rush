import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssetIO } from '../../../core/assets-io';
import { EventBus } from '../../../core/events';
import { MAX_AREA, PLAY_AREA, rectsOverlap, type Rect2, type Ring } from '../../../core/geo';
import { Exclusions, inMask, isExcluded, makeMask, maskApplies } from '../../../core/masks';
import { DefaultMaterials } from '../../../core/materials';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { FrameInfo, LandmarkModule, WorldContext, WorldLayer } from '../../../core/world-types';
import { WorldShared } from '../../../sim/world';
import { Assets } from '../assets';
import { LandmarkManager } from '../landmarks';
import { objectTextureBytes } from '../meshData';
import { TileStreamer } from '../streamer';
import { StreamBudget } from './budget';

const MB = 1048576;
let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sq = (x: number, z: number, r: number): Ring => [[x, z], [x + r, z], [x + r, z + r], [x, z + r]];
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('indexed masks', () => {
  it('match a linear scan', () => {
    const ex = new Exclusions();
    for (let i = 0; i < 300; i++) {
      const x = rnd() * 3000 - 1500, z = rnd() * 3000 - 1500, o = 'o' + (i % 7);
      if (i % 5 === 0) ex.addMask(o, { corridor: { path: Array.from({ length: 40 }, (_, k) => [x + k * 12, z + Math.sin(k / 4) * 60] as [number, number]), halfWidth: 10 }, appliesTo: ['props'] });
      else if (i % 11 === 0) ex.addMask(o, { replaces: ['g' + i] });
      else ex.add(o, sq(x, z, 20 + rnd() * 200), i % 2 ? ['props'] : ['buildings']);
    }
    ex.add('big', sq(-1400, -1400, 2500), ['water']);
    ex.removeOwner('o2');
    ex.add('late', sq(0, 0, 100), ['props']);
    expect(ex.isReplaced('g11')).toBe(true);
    expect(ex.isReplaced('g44')).toBe(false);
    const all = ex.all(), props = all.filter((e) => maskApplies(e, 'props'));
    for (let i = 0; i < 500; i++) {
      const x = rnd() * 3600 - 1800, z = rnd() * 3600 - 1800, w = rnd() * 600;
      const r: Rect2 = { minX: x, minZ: z, maxX: x + w, maxZ: z + w };
      for (const t of ['props', 'buildings', 'water']) {
        expect(ex.has(x, z, t)).toBe(all.some((e) => maskApplies(e, t) && inMask(e, x, z)));
        expect(ex.query(r, t)).toEqual(all.filter((e) => maskApplies(e, t) && (rectsOverlap(e.bounds, r) || (!e.ring.length && !e.corridor))));
      }
      expect(isExcluded(props, x, z)).toBe(props.some((e) => inMask(e, x, z)));
    }
  });
  it('long corridors agree with the exact segment test', () => {
    const path: Ring = Array.from({ length: 200 }, (_, k) => [k * 20 - 2000, Math.sin(k / 10) * 400]);
    const e = makeMask('t', { corridor: { path, halfWidth: 15 } });
    const exact = (x: number, z: number) => path.slice(1).some((b, i) => {
      const a = path[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) <= 15;
    });
    for (let i = 0; i < 400; i++) {
      const p = path[i % 200], x = p[0] + rnd() * 50 - 25, z = p[1] + rnd() * 50 - 25;
      expect(inMask(e, x, z)).toBe(exact(x, z));
    }
  });
});

describe('StreamBudget', () => {
  it('shares memory, raises pressure and asks for reclaim', () => {
    let t = 0;
    const b = new StreamBudget({ memoryMB: 100, clock: () => t });
    const reclaim = vi.fn(), onPressure = vi.fn();
    const a = b.join('a', { memoryMB: 60, reclaim, onPressure }), c = b.join('c', { memoryMB: 40 });
    expect(a.canLoad(60 * MB)).toBe(true);
    a.report(60 * MB); c.report(40 * MB);
    expect(a.canLoad(MB)).toBe(false);
    t += 300; b.endFrame();
    expect(b.level).toBe('high');
    expect(onPressure).toHaveBeenCalledWith('high');
    expect(reclaim).toHaveBeenCalled();
    expect(a.detailScale).toBeLessThan(1);
    a.leave(); a.report(10);
    expect(b.used).toBe(40 * MB);
    expect(b.stats().leases.length).toBe(1);
  });
  it('scales shares that exceed the pool', () => {
    const b = new StreamBudget({ memoryMB: 100 });
    const a = b.join('a', { memoryMB: 150 }), c = b.join('c', { memoryMB: 50 });
    expect(a.share + c.share).toBeCloseTo(100 * MB);
    c.leave();
    expect(a.share).toBeCloseTo(100 * MB);
  });
  it('limits frame time without starving anyone', () => {
    const b = new StreamBudget({ frameMs: 2 });
    const a = b.join('a'), c = b.join('c');
    a.take(1); c.take(1); b.endFrame();
    expect(a.take(1)).toBe(true);
    expect(a.take(0.5)).toBe(false);
    expect(c.take(1)).toBe(true);
    expect(c.take(0.1)).toBe(false);
    b.endFrame(true);
    expect(a.take(50) && a.take(50)).toBe(true);
  });
});

const made: TileStreamer[] = [];
afterEach(() => { while (made.length) made.pop()!.dispose(); });
function setup() {
  const svc = new Map<string, any>(), world = new WorldShared();
  const ctx = { camera: new THREE.PerspectiveCamera(), quality: structuredClone(QUALITY_PRESETS.high), materials: new DefaultMaterials(), events: new EventBus(), cityRoot: new THREE.Group(), world, exclusions: world.masks, services: { provide: (k: string, v: any) => svc.set(k, v), get: (k: string) => svc.get(k) } } as unknown as WorldContext;
  const s = new TileStreamer({ builders: {} }).attach(ctx);
  s.setActive(true); made.push(s);
  const f = { dt: 1 / 60, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3() } as FrameInfo;
  const settle = async () => { s.update(f); await s.settle(5000); };
  return { s, ctx, world, f, settle };
}
const layer = (x: Partial<WorldLayer> = {}): WorldLayer => ({ id: 'L', tileSize: 256, lodDistances: [200], build: () => new THREE.Group(), ...x });

describe('citywide streaming', () => {
  it('follows world.bounds by default', async () => {
    const { s, world, f, settle } = setup();
    expect(s.bounds).toEqual(PLAY_AREA);
    f.focus.set(4500, 0, 3000);
    await s.addLayer(layer()); await settle();
    expect(s.tiles().length).toBe(0);
    world.extendBounds({ minX: 4000, minZ: 2500, maxX: 9000, maxZ: 3500 });
    s.update(f); await settle();
    expect(s.tiles().length).toBeGreaterThan(0);
    expect(s.bounds.maxX).toBe(MAX_AREA.maxX);
    s.extendBounds({ minX: -5000, minZ: 0, maxX: 0, maxZ: 10 });
    expect(s.bounds.minX).toBe(-5000);
  });
  it('ticks only live handles and counts owned textures once', async () => {
    const { s, f, settle } = setup();
    const tex = new THREE.DataTexture(new Uint8Array(512 * 512 * 4), 512, 512);
    const update = vi.fn();
    await s.addLayer(layer({ build: () => ({ object: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex })), update }) }));
    await settle();
    const n = s.tiles().length;
    update.mockClear(); s.update(f);
    expect(update).toHaveBeenCalledTimes(n);
    expect(s.stats().memoryMB).toBe(1);
    s.invalidate(); update.mockClear(); s.setActive(false); s.update(f);
    expect(update).not.toHaveBeenCalled();
  });
  it('joins the shared budget only on request', async () => {
    const { s, ctx, f, settle } = setup();
    const pool = ctx.services.get('streamBudget')!;
    await s.addLayer(layer({ build: () => ({ object: new THREE.Group(), memoryBytes: 4 * MB }) })); await settle();
    expect(pool.size).toBe(0);
    s.configure({ shareBudget: true }); s.update(f);
    expect(pool.used).toBe(s.tiles().length * 4 * MB);
    s.configure({ shareBudget: false }); s.update(f);
    expect(pool.size).toBe(0);
  });
  it('ignores shared textures', () => {
    const tex = new THREE.DataTexture(new Uint8Array(64), 4, 4);
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex }));
    expect(objectTextureBytes(m)).toBe(64);
    tex.userData.shared = true;
    expect(objectTextureBytes(m)).toBe(0);
    expect(objectTextureBytes(m, true)).toBe(64);
  });
  it('limits concurrent landmark builds, nearest first', async () => {
    const { ctx, f } = setup();
    const order: number[] = [];
    let live = 0, peak = 0;
    const mods = Array.from({ length: 12 }, (_, i) => ({ id: 'l' + i, name: '', origin: { x: 400 - i * 30, y: 0, z: 0 }, radius: 5, height: 10, footprint: [], loadDistance: 1000, build: async () => { order.push(i); peak = Math.max(peak, ++live); await tick(); live--; return { object: new THREE.Group(), memoryBytes: MB }; } })) as unknown as LandmarkModule[];
    const m = new LandmarkManager(mods);
    m.ctx = ctx; m.root.visible = true; m.shareBudget();
    for (let i = 0; i < 20 && m.loaded.length < 12; i++) { m.update(f); await tick(); await tick(); }
    expect(peak).toBe(4);
    expect(order[0]).toBe(11);
    expect(m.loaded.length).toBe(12);
    expect(ctx.services.get('streamBudget')!.used).toBe(12 * MB);
  });
  it('releases scoped assets together', async () => {
    const a = new Assets(undefined, { io: createAssetIO(async () => new ArrayBuffer(MB)) });
    const pool = new StreamBudget(), leave = a.shareBudget(pool);
    const sc = a.scope();
    await Promise.all([sc.acquire('a.bin'), sc.acquire('b.bin')]);
    expect(sc.size).toBe(2);
    expect(pool.used).toBe(2 * MB);
    expect(a.trim()).toBe(0);
    sc.dispose();
    expect(a.trim()).toBe(2);
    expect(pool.used).toBe(0);
    await expect(sc.acquire('c.bin')).rejects.toThrow();
    leave();
    expect(pool.size).toBe(0);
  });
});

describe('tile prefetch', () => {
  it('builds in workers early and integrates on settle', async () => {
    const { ctx, f } = setup();
    let built = 0, integrated = 0, key = 'a';
    const seen: string[] = [];
    const s = new TileStreamer({ builders: { '/src/p.builder.ts': async () => ({ default: { build: (i: { params: { key: string } }) => { built++; return { meshes: [], data: i.params.key }; } } }) } }).attach(ctx);
    made.push(s); s.setActive(true);
    await s.addLayer(layer({ worker: { builder: 'p.builder.ts', params: () => ({ key }) }, build: (_c, _t, _l, out) => { integrated++; seen.push(out!.data as string); return new THREE.Group(); } }));
    s.prefetch(f.focus);
    await tick(); await tick();
    expect(built).toBeGreaterThan(0);
    expect(integrated).toBe(0);
    key = 'b';
    s.release(); s.update(f); await s.settle(5000);
    expect(integrated).toBe(s.tiles().length);
    expect(new Set(seen)).toEqual(new Set(['b']));
  });
});
