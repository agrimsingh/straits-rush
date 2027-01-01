import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../../core/events';
import { DefaultMaterials } from '../../../core/materials';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { FrameInfo, TileBuildInput, WorldContext, WorldLayer } from '../../../core/world-types';
import { LandmarkManager, landmarkLod } from '../landmarks';
import { TileStreamer } from '../streamer';
import { localWorker, type BuilderTable } from './host';
import type { WorkerLike } from './pool';

const table: BuilderTable = {
  '/src/t.builder.ts': async () => ({ default: { build: (i: TileBuildInput) => ({ meshes: [{ material: 'concrete', positions: new Float32Array([0, 0, 0, 0, 0, 100, 100, 0, 0, i.lod, 50, 50]), indices: new Uint16Array([0, 1, 2, 0, 1, 3]) }] }) } }),
};
const made: TileStreamer[] = [];
afterEach(() => { while (made.length) made.pop()!.dispose(); vi.restoreAllMocks(); });

function setup(o: ConstructorParameters<typeof TileStreamer>[0] = { builders: table }) {
  const svc = new Map<string, any>();
  const ctx = { camera: new THREE.PerspectiveCamera(), quality: structuredClone(QUALITY_PRESETS.high), materials: new DefaultMaterials(), events: new EventBus(), cityRoot: new THREE.Group(), services: { provide: (k: string, v: any) => svc.set(k, v), get: (k: string) => svc.get(k) } } as unknown as WorldContext;
  const s = new TileStreamer(o).attach(ctx);
  (ctx as any).streamer = s;
  ctx.cityRoot.add(s.root); s.setActive(true);
  const f = { dt: 0, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3(10, 0, 10) } as FrameInfo;
  const step = (dt = 1 / 60) => { f.dt = dt; f.time += dt; f.frame++; s.update(f); };
  const settle = async () => { step(0); await s.settle(5000); };
  made.push(s);
  return { s, ctx, f, step, settle };
}
const layer = (x: Partial<WorldLayer> = {}): WorldLayer => ({ id: 'L', lodDistances: [200, 600], worker: { builder: 't.builder.ts' }, ...x });

describe('TileStreamer', () => {
  it('loads tiles by LOD and exposes services', async () => {
    const { s, ctx, settle } = setup();
    await s.addLayer(layer()); await settle();
    const t = s.tiles();
    expect(t.find((x) => x.tile === '0_0')!.lod).toBe(0);
    expect(t.find((x) => x.tile === '2_0')!.lod).toBe(1);
    expect(s.stats().pending).toBe(0);
    expect(s.root.children.length).toBe(t.length);
    expect(ctx.services.get('farField')).toBe(s.farField);
  });

  it('keeps the old LOD until the new one is ready', async () => {
    let hold: Promise<void> | null = null, open = () => {};
    const slow: BuilderTable = { '/src/t.builder.ts': async () => { const b = (await table['/src/t.builder.ts']()).default; return { default: { build: async (i) => { if (hold) await hold; return b.build(i); } } }; } };
    const { s, f, step, settle } = setup({ builders: slow });
    s.configure({ cache: true });
    await s.addLayer(layer()); await settle();
    const old = s.root.getObjectByName('L:2_0')!;
    hold = new Promise((r) => (open = r));
    for (let i = 0; i < 600; i++) { f.focus.x += 1; step(1 / 30); }
    step();
    const t = s.tiles().find((x) => x.tile === '2_0')!;
    expect(t.want).toBe(0); expect(t.lod).toBe(1); expect(old.parent).toBe(s.root);
    hold = null; open(); await settle();
    expect(old.parent).toBe(null);
    expect(s.tiles().find((x) => x.tile === '2_0')!.lod).toBe(0);
    expect(s.stats().cached).toBeGreaterThan(0);
    // Moving back reuses the cached LOD.
    f.focus.x = 10; await settle();
    expect(s.stats().cacheHits).toBeGreaterThan(0);
    const cell = [...(s as any).cells.values()].find((c) => c.tile.id === '0_0');
    expect(cell.layer.id).toBe('L'); expect(cell.handle.object.parent).toBe(s.root);
  });

  it('crossfades, and settle finishes fades at once', async () => {
    const { s, f, step, settle } = setup();
    await s.addLayer(layer({ stream: { crossfade: 0.5 } })); await settle();
    const n0 = s.root.children.length;
    s.refresh();
    for (let i = 0; i < 100 && !s.stats().fading; i++) { step(); await new Promise((r) => setTimeout(r, 1)); }
    expect(s.stats().fading).toBeGreaterThan(0);
    expect(s.root.children.length).toBeGreaterThan(n0);
    f.focus.x += 1; await settle();
    expect(s.stats().fading).toBe(0); expect(s.root.children.length).toBe(n0);
  });

  it('evicts under a memory budget', async () => {
    const { s, f, settle } = setup();
    s.configure({ memoryMB: 10 });
    await s.addLayer({ id: 'M', stream: { keepCache: true }, lodDistances: [300], build: () => ({ object: new THREE.Group(), memoryBytes: 1048576 / 2 }) });
    await settle();
    for (let i = 1; i <= 4; i++) { f.focus.x = i * 400 - 1500; await settle(); }
    expect(s.stats().memoryMB).toBeLessThanOrEqual(10); expect(s.stats().evicted).toBeGreaterThan(0);
  });

  it('keeps the original lifecycle for build() layers', async () => {
    // Mimics a layer that registers tiles in its own renderer.
    const { s, f, settle, step } = setup();
    const live = new Map<string, { lod: number }>(), log: string[] = [];
    await s.addLayer({ id: 'R', lodDistances: [100, 700], build: (_c, t, lod) => {
      const e = { lod }; live.set(t.id, e); log.push(`b${t.id}`);
      return { object: new THREE.Group(), memoryBytes: 1048576, dispose: () => { log.push(`d${t.id}`); if (live.get(t.id) === e) live.delete(t.id); } };
    } });
    const check = () => {
      const t = s.tiles();
      expect(live.size).toBe(t.length);
      for (const x of t) expect(live.get(x.tile)!.lod).toBe(x.lod);
      expect(s.stats().cached).toBe(0);
    };
    await settle(); check();
    log.length = 0;
    for (let i = 0; i < 200; i++) { f.focus.x += 2; step(0.04); await Promise.resolve(); }
    await settle(); check();
    expect(log.indexOf('d1_0')).toBeGreaterThan(log.indexOf('b1_0'));
    f.focus.x = 10; await settle(); check();
    f.focus.x = 1800; await settle(); check();
    f.focus.x = 10; await settle(); check();
    s.configure({ memoryMB: 5 });
    f.focus.x = 600; await settle(); f.focus.x = 10; await settle(); check();
    log.length = 0;
    s.refresh();
    expect(live.size).toBe(0); expect(log.every((x) => x[0] === 'd')).toBe(true);
    await settle(); check();
  });

  it('reduces detail when live tiles exceed the budget', async () => {
    const { s, settle } = setup();
    s.configure({ memoryMB: 20 });
    await s.addLayer({ id: 'M', lodDistances: [1000, 1200], build: (_c, _t, lod) => ({ object: new THREE.Group(), memoryBytes: (lod ? 0.05 : 2) * 1048576 }) });
    await settle(); await settle(); await settle();
    expect(s.stats().detailScale).toBeLessThan(1);
  });

  it('cancels stale work on teleport and recovers from a crashed worker', async () => {
    let n = 0;
    const create = (): WorkerLike => {
      const w = localWorker(table);
      if (n++ === 0) w.postMessage = (m: any) => { if (m.type === 'build') setTimeout(() => w.onerror?.({ message: 'x' }), 30); };
      return w;
    };
    const { s, f, step, settle } = setup({ createWorker: create, workers: 2 });
    await s.addLayer(layer()); step();
    await new Promise((r) => setTimeout(r, 1));
    f.focus.set(-1500, 0, 1500); step(0);
    expect(s.stats().cancels).toBeGreaterThan(0);
    await settle();
    expect(s.errors).toBe(0); expect(s.stats().loaded).toBeGreaterThan(0);
  });

  it('settles and times out with frozen page clocks', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.spyOn(Date, 'now').mockReturnValue(0);
    const { s, settle, step } = setup();
    await s.addLayer(layer()); await settle();
    expect(s.stats().loaded).toBeGreaterThan(5);
    await s.addLayer({ id: 'never', lodDistances: [10], build: () => new Promise(() => {}) });
    step(0);
    await s.settle(30);
    expect(s.stats().settleTimeouts).toBe(1);
  });

  it('reports failures once and supports layer toggling', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { s, settle } = setup();
    await s.addLayer({ id: 'bad', lodDistances: [5], build: () => { throw new Error('nope'); } });
    await settle(); await settle();
    expect(s.errors).toBe(1);
    s.setLayerEnabled('bad', false); await settle();
    expect(s.stats().loaded).toBe(0);
    s.removeLayer('bad');
    expect(s.stats().layers).toEqual([]);
    s.setActive(false);
    expect(await s.schedule((function* () { yield; })())).toBe(true);
  });
});

describe('landmarks', () => {
  it('has LOD hysteresis', () => {
    expect(landmarkLod(105, [100], 1, 0, 0.1)).toBe(0);
    expect(landmarkLod(115, [100], 1, 0, 0.1)).toBe(1);
    expect(landmarkLod(105, [100], 1, -1, 0.1)).toBe(1);
  });
  it('shows an opted-in far proxy beyond the load distance', async () => {
    const { ctx, f } = setup();
    const lm = new LandmarkManager([{ id: 'x', name: 'x', origin: { x: 0, y: 0, z: 0 }, radius: 20, height: 80, footprint: [], loadDistance: 500, farProxy: { mode: 'mesh', distance: 300 }, build: () => new THREE.Mesh(new THREE.BoxGeometry(20, 80, 20), new THREE.MeshStandardMaterial()) }]);
    lm.ctx = ctx; lm.root.visible = true;
    ctx.camera.position.set(0, 10, 2000); ctx.camera.updateMatrixWorld();
    await lm.settle(ctx.camera.position); lm.update(f);
    expect(lm.loaded).toEqual([]);
    expect(lm.root.getObjectByName('proxy')!.visible).toBe(true);
    ctx.camera.position.set(0, 10, 100); ctx.camera.updateMatrixWorld();
    await lm.settle(ctx.camera.position); ctx.services.get('farField')!.update(ctx.camera);
    expect(lm.loaded).toEqual(['x']); expect(lm.root.getObjectByName('proxy')!.visible).toBe(false);
  });
});
