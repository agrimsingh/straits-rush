import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { tileBounds } from '../../../core/geo';
import type { MeshData, TileBuildInput } from '../../../core/world-types';
import { mergeMeshData, computeNormals, computeBounds } from './prep';
import { BuildHost } from './host';
import { WorkerPool, type WorkerLike } from './pool';
import { LruCache, loadScore, MotionTracker, selectLod } from './policy';
import { FrameScheduler, WAIT } from './scheduler';
import { Culler, OcclusionBuffer } from './cull';
import { createFader, FadeMaterials } from './fade';
import { bakeProxyMesh } from './proxy';

const input = (lod = 0): TileBuildInput => ({ tile: { id: '0_0', tx: 0, tz: 0, size: 256, bounds: tileBounds(0, 0) }, lod, level: 1, exclusions: [], params: null, assetBase: '' });
const tick = () => new Promise((r) => setTimeout(r, 0));

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  sent: any[] = [];
  dead = false;
  postMessage(m: any) { this.sent.push(m); }
  terminate() { this.dead = true; }
  get job() { return this.sent.filter((m) => m.type === 'build').at(-1); }
  reply() { this.onmessage!({ data: { job: this.job.job, out: { meshes: [], data: this.job.input.lod } } }); }
}
function pool(size = 1, extra = {}) {
  const ws: FakeWorker[] = [];
  return { ws, p: new WorkerPool({ size, create: () => { const w = new FakeWorker(); ws.push(w); return w; }, cancelGraceMs: 0, ...extra }) };
}
const sig = () => new AbortController().signal;

describe('WorkerPool', () => {
  it('dispatches by live priority and reuses idle workers', async () => {
    const { ws, p } = pool();
    let late = 50;
    const a = p.run('b', input(1), sig(), () => 10);
    const b = p.run('b', input(2), sig(), () => 1);
    await tick();
    expect(ws[0].job.input.lod).toBe(2);
    const c = p.run('b', input(3), sig(), () => late);
    late = 0;
    ws[0].reply(); expect((await b)!.data).toBe(2);
    expect(ws[0].job.input.lod).toBe(3);
    ws[0].reply(); ws[0].reply();
    await Promise.all([a, c]);
    expect(ws.length).toBe(1); expect(p.counters.reused).toBe(2);
  });
  it('cancels queued and running jobs', async () => {
    const { ws, p } = pool();
    const run = new AbortController(), queued = new AbortController();
    const a = p.run('b', input(1), run.signal, () => 0), b = p.run('b', input(2), queued.signal, () => 1);
    await tick();
    queued.abort(); run.abort();
    expect(await a).toBe(null); expect(await b).toBe(null);
    expect(ws[0].sent.at(-1).type).toBe('cancel');
    ws[0].reply();
    expect(p.busy).toBe(0); expect(p.counters.cancelled).toBe(2);
  });
  it('replaces a worker stuck on a cancelled job', async () => {
    const { ws, p } = pool(1, { cancelGraceMs: 5 });
    const c = new AbortController();
    void p.run('b', input(), c.signal); void p.run('b', input(), sig(), () => 1);
    await tick(); c.abort();
    await new Promise((r) => setTimeout(r, 30));
    expect(ws[0].dead).toBe(true); expect(ws[1].job).toBeTruthy();
  });
  it('recovers from crashes and gives up on poison jobs', async () => {
    const { ws, p } = pool();
    const a = p.run('b', input(4), sig());
    await tick(); ws[0].onerror!({ message: 'boom' });
    expect(ws[0].dead).toBe(true);
    ws[1].reply(); expect((await a)!.data).toBe(4);
    const b = p.run('b', input(), sig());
    await tick(); ws[1].onerror!({}); ws[2].onerror!({});
    await expect(b).rejects.toThrow(/worker failed/);
  });
  it('times out hung jobs', async () => {
    const { p } = pool(1, { jobTimeoutMs: 5, retries: 0 });
    await expect(p.run('b', input(), sig())).rejects.toThrow(/exceeded/);
  });
});

describe('scheduler', () => {
  it('holds the budget and slices work across frames', async () => {
    let t = 0, n = 0;
    const s = new FrameScheduler(() => t);
    const done = s.add((function* () { for (let i = 0; i < 10; i++) { t += 1; n++; yield; } })());
    s.run(3);
    expect(n).toBe(3); expect(s.lastMs).toBeLessThanOrEqual(3);
    for (let i = 0; i < 4; i++) s.run(3);
    expect(await done).toBe(true);
  });
  it('stays bounded under a frozen clock and skips waiting tasks', () => {
    const s = new FrameScheduler(() => 0);
    let waits = 0, n = 0;
    void s.add((function* () { for (;;) { waits++; yield WAIT; } })(), { priority: -1 });
    void s.add((function* () { for (;;) { n++; yield 1; } })());
    s.run(3);
    expect(waits).toBe(1); expect(n).toBe(3);
    s.clear();
  });
  it('runs cleanup on abort', async () => {
    const s = new FrameScheduler(), c = new AbortController();
    let cleaned = false;
    const d = s.add((function* () { try { yield WAIT; } finally { cleaned = true; } })(), { signal: c.signal });
    s.run(3); c.abort();
    expect(await d).toBe(false); expect(cleaned).toBe(true);
  });
});

describe('policy', () => {
  it('applies hysteresis', () => {
    const L = [100, 300];
    expect(selectLod(105, L, 1, -1, 0.1)).toBe(1);
    expect(selectLod(105, L, 1, 0, 0.1)).toBe(0);
    expect(selectLod(115, L, 1, 0, 0.1)).toBe(1);
    expect(selectLod(320, L, 1, 1, 0.1)).toBe(-1);
    expect(selectLod(340, L, 1, 1, 0.1)).toBe(-1);
    expect(selectLod(99, L, 1, 1, 0.1)).toBe(0);
  });
  it('prefers tiles ahead on the path and in view', () => {
    const f = { x: 0, z: 0, vx: 0, vz: -40, dirX: 0, dirZ: -1 }, o = { missing: true, refine: false };
    const ahead = tileBounds(0, -3), behind = tileBounds(0, 2);
    expect(loadScore(ahead, f, 3, o)).toBeLessThan(loadScore(behind, f, 3, o));
    const still = { ...f, vz: 0 };
    expect(loadScore(ahead, still, 3, o)).toBeLessThan(loadScore(behind, still, 3, o));
    expect(loadScore(ahead, f, 3, o)).toBeLessThan(loadScore(ahead, f, 3, { missing: false, refine: true }));
  });
  it('tracks velocity and ignores teleports', () => {
    const m = new MotionTracker();
    for (let i = 0; i < 120; i++) m.update(i * 40 / 60, 0, 1 / 60);
    expect(m.vx).toBeCloseTo(40, 0);
    expect(m.update(2000, 0, 1 / 60)).toBe(true); expect(m.speed).toBe(0);
  });
  it('evicts least recently used', () => {
    const gone: number[] = [];
    const c = new LruCache<{ bytes: number; id: number }>((v) => gone.push(v.id));
    for (let i = 0; i < 4; i++) c.put(String(i), { bytes: 10, id: i });
    c.put('0', c.take('0')!); c.trim(20);
    expect(gone).toEqual([1, 2]); expect(c.bytes).toBe(20);
  });
});

const tri = (x = 0): MeshData => ({ material: 'concrete', positions: new Float32Array([x, 0, 0, x, 0, 1, x + 1, 0, 0]), indices: new Uint16Array([0, 1, 2]) });

describe('prep', () => {
  it('matches three normals and bounds', () => {
    const g = new THREE.IcosahedronGeometry(3, 1), p = new Float32Array(g.attributes.position.array);
    g.computeVertexNormals();
    const n = computeNormals(p), ref = g.attributes.normal.array;
    for (let i = 0; i < 30; i++) expect(n[i]).toBeCloseTo(ref[i], 4);
    const m: MeshData = { material: 'a', positions: p, instances: new Float32Array(new THREE.Matrix4().makeTranslation(100, 0, 0).toArray()) };
    computeBounds(m);
    expect(m.bounds![0]).toBeCloseTo(100, 3); expect(m.box![3]).toBeGreaterThan(102.9);
  });
  it('merges compatible meshes only', () => {
    const out = mergeMeshData([tri(0), tri(5), { ...tri(), material: 'glass' }]);
    expect(out.length).toBe(2); expect([...out[0].indices!]).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('honours cooperative cancellation', async () => {
    let release!: () => void;
    const host = new BuildHost({ '/src/x.builder.ts': async () => ({ default: { build: async (i) => { await new Promise<void>((r) => (release = r)); return { meshes: [], data: i.cancelled!() }; } } }) });
    const r = host.run({ type: 'build', job: 1, path: 'x.builder.ts', input: input() });
    await tick(); host.cancel(1); release();
    expect((await r).msg.out).toBe(null);
  });
});

describe('culling', () => {
  const at = (x: number, y: number, z: number, s = 2) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial()); m.position.set(x, y, z); return m; };
  const cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 5000);
  cam.position.set(0, 2, 0); cam.lookAt(0, 2, -10); cam.updateMatrixWorld();
  const [near, back, far, tiny, hidden] = [at(0, 2, -20), at(0, 2, 20), at(0, 2, -1500, 50), at(2, 2, -300, 0.1), at(-60, 5, -200)];
  const root = new THREE.Group(); root.add(near, back, far, tiny, hidden);
  it('frustum, distance, size and occlusion', () => {
    const c = new Culler();
    c.addOccluders([{ cx: -15, cz: -50, hx: 12, hz: 5, y0: -1000, y1: 40, rot: 0 }]);
    const g = c.add(root, { maxDistance: 1000, minPixels: 1, occlusion: true });
    c.evaluate(cam);
    expect([near, back, far, tiny, hidden].map((m) => m.visible)).toEqual([true, false, false, false, false]);
    expect(c.stats.occluded).toBe(1);
    c.remove(g);
    expect(Object.prototype.hasOwnProperty.call(near, 'intersectsFrustum')).toBe(false);
  });
  it('keeps objects that rise above an occluder', () => {
    const o = new OcclusionBuffer();
    o.build(new THREE.Vector3(0, 2, 0), [{ cx: 0, cz: -50, hx: 20, hz: 5, y0: -1000, y1: 20, rot: 0 }]);
    expect(o.hidden(new THREE.Box3(new THREE.Vector3(-5, 0, -200), new THREE.Vector3(5, 20, -190)))).toBe(true);
    expect(o.hidden(new THREE.Box3(new THREE.Vector3(-5, 0, -200), new THREE.Vector3(5, 150, -190)))).toBe(false);
  });
  it('leaves shadow passes alone but respects explicit shadow distance', () => {
    const c = new Culler(), m = at(0, 2, 20), r = new THREE.Group(); r.add(m);
    c.add(r, { minPixels: 5 });
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const all = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().makeOrthographic(-100, 100, 100, -100, -100, 100));
    c.beginPass(cam, true);
    expect((m as any).intersectsFrustum(view)).toBe(false);
    expect((m as any).intersectsFrustum(all)).toBe(true);
  });
});

it('crossfade swaps and restores materials', () => {
  const mat = new THREE.MeshStandardMaterial(); mat.onBeforeCompile = () => {};
  const pool = new FadeMaterials(), m = new THREE.Mesh(new THREE.BoxGeometry(), mat);
  m.castShadow = true;
  const f = createFader({ object: m }, true, pool);
  expect(m.material).not.toBe(mat); expect(m.castShadow).toBe(false);
  f.set(0.5); f.end();
  expect(m.material).toBe(mat); expect(m.castShadow).toBe(true); expect(pool.pooled).toBe(1);
});

it('bakes a reduced proxy mesh', async () => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.MeshStandardMaterial({ color: 0xff0000 })));
  const p = (await bakeProxyMesh(g, { ratio: 0.2 }))!;
  expect(p.object.geometry.index!.count).toBeLessThan(48 * 32 * 6 * 0.4);
  expect(p.object.geometry.attributes.color.getX(0)).toBeCloseTo(1);
  p.dispose();
});
