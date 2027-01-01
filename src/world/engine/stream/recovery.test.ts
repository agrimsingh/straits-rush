import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetError, setAssetReader, type AssetIndex } from '../../../core/assets-io';
import { EventBus } from '../../../core/events';
import { guardedRead, isHtmlBody, outage } from '../../../core/guardedAsset';
import { disableLoadGuard, enableLoadGuard, failedModuleUrl, forgetFailure, isChunkOf, loadGuard, reportLoadFailure, retryImport, retryLoad, wantsLoadGuard, type LoadFailure } from '../../../core/loadGuard';
import { DefaultMaterials } from '../../../core/materials';
import { parseParams } from '../../../core/params';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { FrameInfo, TileBuildInput, WorldContext, WorldLayer } from '../../../core/world-types';
import { loadCity, readRoadData, roadDataFailure } from '../../roads/sim/data';
import { TileStreamer, type TileRecovery } from '../streamer';
import { localWorker, type BuilderTable } from './host';
import { PoolDownError, WorkerPool, type WorkerLike } from './pool';

const input: TileBuildInput = { tile: { id: '0_0', tx: 0, tz: 0, size: 256, bounds: { minX: 0, minZ: 0, maxX: 256, maxZ: 256 } }, lod: 0, level: 1, exclusions: [], params: null, assetBase: '' };
const sig = () => new AbortController().signal;
const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

let up = true, spawned = 0, broken = new Set<string>(), healAfter = Infinity, fails = 0;
const table: BuilderTable = {
  '/src/t.builder.ts': async () => ({ default: { build: (i: TileBuildInput) => { if (broken.has(i.tile.id)) { if (++fails >= healAfter) broken.clear(); throw new Error('bad tile'); } return { meshes: [], data: i.lod }; } } }),
};
/** A worker whose script is missing fails like a browser worker does. */
function create(): WorkerLike {
  spawned++;
  if (!up && spawned > healAfter) up = true;
  if (up) return localWorker(table);
  const w: WorkerLike = { onmessage: null, onerror: null, postMessage() {}, terminate() {} };
  setTimeout(() => w.onerror?.({}), 0);
  return w;
}

const made: TileStreamer[] = [];
let seen: LoadFailure[] = [];
beforeEach(() => {
  up = true; spawned = 0; broken = new Set(); healAfter = Infinity; fails = 0; seen = [];
  outage.until = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { while (made.length) made.pop()!.dispose(); disableLoadGuard(); vi.restoreAllMocks(); });

describe('worker pool recovery', () => {
  it('holds jobs while workers cannot start and finishes them when they can', async () => {
    up = false; healAfter = 4;
    const p = new WorkerPool({ size: 3, create, recover: [5, 5, 5] });
    p.warm('t.builder.ts', '');
    const jobs = Array.from({ length: 12 }, () => p.run('t.builder.ts', input, sig()));
    expect((await Promise.all(jobs)).every((o) => o?.data === 0)).toBe(true);
    expect(p.down).toBe(false);
    p.dispose();
  });

  it('gives up once the retries are spent', async () => {
    up = false;
    const p = new WorkerPool({ size: 3, create, recover: [5, 5] });
    const r = await Promise.allSettled(Array.from({ length: 10 }, () => p.run('t.builder.ts', input, sig())));
    expect(r.every((x) => x.status === 'rejected' && x.reason instanceof PoolDownError)).toBe(true);
    expect(spawned).toBe(5);
    await expect(p.run('t.builder.ts', input, sig())).rejects.toBeInstanceOf(PoolDownError);
    p.cooldownMs = 0;
    await expect(p.run('t.builder.ts', input, sig())).rejects.toBeInstanceOf(PoolDownError);
    expect(spawned).toBe(6);
    up = true;
    expect((await p.run('t.builder.ts', input, sig()))!.data).toBe(0);
    expect(p.down).toBe(false);
    p.dispose();
  });

  it('spaces out retries after a running worker crashes', async () => {
    const ws: WorkerLike[] = [];
    const p = new WorkerPool({ size: 1, create: () => { const w = localWorker(table); ws.push(w); return w; }, recover: [40] });
    const job = p.run('t.builder.ts', input, sig());
    await Promise.resolve();
    ws[0].onmessage!({ data: { job: 1, started: true } });
    ws[0].onerror!({ message: 'boom' });
    expect(ws.length).toBe(1);
    expect((await job)!.data).toBe(0);
    expect(ws.length).toBe(2);
    p.dispose();
  });

  it('retries a builder that failed to start on a fresh worker', async () => {
    let n = 0;
    const t: BuilderTable = { '/src/i.builder.ts': async () => ({ default: { init: () => { if (n++ < 2) throw new Error('asset not found'); }, build: () => ({ meshes: [], data: 7 }) } }) };
    const p = new WorkerPool({ size: 1, create: () => localWorker(t), recover: [5, 5] });
    expect((await p.run('i.builder.ts', input, sig()))!.data).toBe(7);
    expect(p.counters.spawned).toBe(3);
    p.dispose();
  });
});

function setup(o: Partial<TileRecovery> = {}) {
  const svc = new Map<string, any>();
  const ctx = { camera: new THREE.PerspectiveCamera(), quality: structuredClone(QUALITY_PRESETS.high), materials: new DefaultMaterials(), events: new EventBus(), cityRoot: new THREE.Group(), services: { provide: (k: string, v: any) => svc.set(k, v), get: (k: string) => svc.get(k) } } as unknown as WorldContext;
  const s = new TileStreamer({ createWorker: create, workers: 2 }).attach(ctx);
  const lost: string[] = [];
  s.setRecovery({ pool: [10, 20], tile: [5, 5], near: 100, again: 1e9, essential: () => true, active: () => true, report: (_l, m) => lost.push(m), ...o });
  s.setActive(true);
  const f = { dt: 0, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3(128, 0, 128) } as FrameInfo;
  const settle = async () => { s.update(f); await s.settle(5000); s.update(f); };
  made.push(s);
  return { s, f, settle, lost };
}
const layer: WorldLayer = { id: 'roads', slot: 'ground', lodDistances: [100, 700], worker: { builder: 't.builder.ts' } };

describe('tile recovery', () => {
  it('loads every tile after a short outage', async () => {
    const { s, settle, lost } = setup({ pool: [20, 40, 80] });
    up = false; healAfter = 3;
    await s.addLayer(layer); await settle();
    expect(lost).toEqual([]);
    expect(s.stats().errors).toBe(0);
    expect(s.tiles().every((t) => t.lod === t.want)).toBe(true);
  });

  it('reports once when tiles near the player stay lost', async () => {
    const { s, settle, lost } = setup();
    up = false;
    await s.addLayer(layer); await settle(); await settle();
    expect(lost.length).toBe(1);
    expect(lost[0]).toMatch(/tile worker/);
  });

  it('keeps retrying after reporting and clears the report on success', async () => {
    let healed = 0;
    const { s, settle, lost } = setup({ again: 30, healed: () => healed++ });
    up = false;
    await s.addLayer(layer); await settle();
    expect(lost.length).toBe(1);
    await new Promise((r) => setTimeout(r, 100));
    await settle();
    expect(healed).toBe(0);
    up = true;
    await new Promise((r) => setTimeout(r, 150));
    await settle();
    expect(healed).toBe(1);
    expect(lost.length).toBe(1);
    expect(s.tiles().every((t) => t.lod === t.want)).toBe(true);
  });

  it('stays quiet outside play', async () => {
    const { s, settle, lost } = setup({ active: () => false });
    up = false;
    await s.addLayer(layer); await settle();
    expect(lost).toEqual([]);
  });

  it('retries one failed tile', async () => {
    const { s, settle, lost } = setup({ tile: [20, 40] });
    broken.add('0_0'); healAfter = 1;
    await s.addLayer(layer); await settle();
    expect(lost).toEqual([]);
    expect(s.tiles().find((t) => t.tile === '0_0')!.lod).toBe(0);
  });

  it('ignores a lost far tile until the player comes near', async () => {
    const { s, f, settle, lost } = setup();
    broken.add('2_0');
    await s.addLayer(layer); await settle();
    expect(lost).toEqual([]);
    f.focus.set(640, 0, 128);
    await settle();
    expect(lost).toEqual(['Error: bad tile']);
  });

  it('tries lost far tiles again later', async () => {
    const { s, settle, lost } = setup({ again: 10 });
    broken.add('2_0');
    await s.addLayer(layer); await settle();
    broken.clear();
    await new Promise((r) => setTimeout(r, 60));
    await settle();
    expect(s.tiles().find((t) => t.tile === '2_0')!.lod).toBe(1);
    expect(lost).toEqual([]);
  });
});

describe('load guard', () => {
  it('is on for live play and off for captures and tools', () => {
    expect(wantsLoadGuard(parseParams(''))).toBe(true);
    expect(wantsLoadGuard(parseParams('?mode=freeroam&time=night'))).toBe(true);
    for (const q of ['manual=1', 'capture=1', 'cam=0,0,0,1,1,1', 'view=x', 'sandbox=a', 'perf=bench', 'hud=0', 'without=roads', 'loadGuard=0']) expect(wantsLoadGuard(parseParams(q)), q).toBe(false);
    expect(wantsLoadGuard(parseParams('manual=1&loadGuard=1'))).toBe(true);
  });

  it('does nothing while off', async () => {
    let n = 0;
    await expect(retryLoad('x', async () => { n++; throw new Error('no'); })).rejects.toThrow('no');
    reportLoadFailure('roads', 'no');
    expect(n).toBe(1);
    expect(loadGuard.failures).toEqual([]);
  });

  it('retries and reports while on', async () => {
    enableLoadGuard((f) => seen.push(f), [1, 1]);
    expect(await retryLoad('x', async (i) => { if (i < 2) throw new Error('no'); return 3; })).toBe(3);
    reportLoadFailure('roads', new Error('gone\nstack'));
    expect(seen).toEqual([{ what: 'roads', message: 'gone' }]);
    let n = 0;
    expect(await retryImport('m', async () => { if (!n++) throw new Error('Importing a module script failed.'); return 1; }, () => true)).toBe(1);
    const c = new Map<string, Promise<number>>();
    c.set('a', forgetFailure(c, 'a', Promise.reject(new Error('no'))));
    await new Promise((r) => setTimeout(r, 0));
    expect(c.size).toBe(0);
  });

  it('recognises the failed chunk', () => {
    const u = failedModuleUrl(new TypeError('Failed to fetch dynamically imported module: http://h:1/assets/roads.layer-Ab_c-123.js'));
    expect(u).toBe('http://h:1/assets/roads.layer-Ab_c-123.js');
    expect(isChunkOf(u!, 'roads.layer')).toBe(true);
    expect(isChunkOf(u!, 'runtime')).toBe(false);
  });
});

describe('guarded assets', () => {
  const index = (files: string[]) => ({ format: 'asset-index', version: 1, total: { files: files.length, bytes: 1 }, budgetBytes: 1, teams: {}, files: Object.fromEntries(files.map((f) => [f, 1])), packs: [] }) as unknown as AssetIndex;
  const missing = (p: string) => new AssetError(`asset not found: ${p}`, 404);
  beforeEach(() => enableLoadGuard((f) => seen.push(f), [1, 1]));

  it('spots web pages served as files', () => {
    expect(isHtmlBody(bytes('\n<!DOCTYPE html><html>'))).toBe(true);
    expect(isHtmlBody(bytes('{"a":1}'))).toBe(false);
  });

  it('retries expected files', async () => {
    setAssetReader(async (p) => { throw missing(p); }, { index: index(['vehicles/a.bin']) });
    let n = 0;
    const b = await guardedRead('vehicles/a.bin', async () => (++n < 2 ? bytes('<html></html>') : bytes('ok')));
    expect(b.byteLength).toBe(2);
    await expect(guardedRead('vehicles/a.bin', async () => { throw missing('a'); })).rejects.toThrow();
    expect(outage.until).toBeGreaterThan(0);
    n = 0;
    await expect(guardedRead('vehicles/other.bin', async () => { n++; throw missing('o'); })).rejects.toThrow();
    expect(n).toBe(1);
  });

  it('retries road data served as a web page', async () => {
    let n = 0;
    setAssetReader(async (p) => {
      if (p !== 'roads/roads.json') { n++; return bytes('<!doctype html>'); }
      if (n < 2) throw missing(p);
      return bytes('{"ok":true}');
    }, { index: index(['roads/roads.bin']) });
    expect(await readRoadData()).toEqual({ ok: true });
    expect(roadDataFailure()).toBe(null);
  });

  it('does not cache a failed city load', async () => {
    setAssetReader(async (p) => { throw missing(p); }, { index: index(['roads/roads.bin']) });
    const a = loadCity();
    expect(loadCity()).toBe(a);
    await expect(a).rejects.toThrow();
    const b = loadCity();
    expect(b).not.toBe(a);
    await expect(b).rejects.toThrow();
  });

  it('tells lost road data from road data that was never installed', async () => {
    let n = 0;
    const read = async (p: string): Promise<ArrayBuffer> => { n++; throw missing(p); };
    setAssetReader(read, { index: index(['roads/roads.bin']) });
    await expect(readRoadData()).rejects.toThrow('roads/roads.bin');
    expect(roadDataFailure()).toBeTruthy();
    expect(n).toBe(6);
    n = 0;
    setAssetReader(read);
    await expect(readRoadData()).rejects.toThrow();
    expect(roadDataFailure()).toBe(null);
    expect(n).toBe(2);
  });
});
