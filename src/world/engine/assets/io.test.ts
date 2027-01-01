import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssetPack, createAssetIO, createFetchIO, fetchAsset, indexGuard, setAssetReader, assetIO, retryGuard, type AssetIndex } from '../../../core/assets-io';
import { loadCityData } from '../../../generated/cityData';
import { packDir, readPack, writePack } from '../../../../scripts/assets/pack.mjs';
import { buildIndex, saveIndex } from '../../../../scripts/assets/index.mjs';
import { sizeReport } from '../../../../scripts/assets/report.mjs';

const ab = (b: Uint8Array | string): ArrayBuffer => new Uint8Array(typeof b === 'string' ? new TextEncoder().encode(b) : b).buffer;
const txt = (b: ArrayBuffer) => new TextDecoder().decode(b);
const tmp = () => mkdtempSync(join(tmpdir(), 'sr-assets-'));
const text = 'hello tile '.repeat(200);
const pack = (mode = 'range') => writePack([{ name: 'a.json', data: Buffer.from('{"a":1}') }, { name: 'b.txt', data: Buffer.from(text) }, { name: 'c.bin', data: randomBytes(100000) }, { name: 'e.bin', data: Buffer.alloc(0) }], { mount: 't', mode });
const index = (files: Record<string, number>, more: Partial<AssetIndex> = {}): AssetIndex => ({ format: 'asset-index', version: 1, total: { files: 1, bytes: 1 }, budgetBytes: 1e9, teams: {}, files, packs: [], ...more });

type Host = (path: string, range: string | null) => Response | Promise<Response>;
function host(h: Host) {
  const calls: { path: string; range: string | null }[] = [];
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    const path = new URL(u).pathname.replace('/__cursor/assets/', ''), range = new Headers(init?.headers).get('range');
    calls.push({ path, range });
    return h(path, range);
  });
  return calls;
}
const serve = (files: Record<string, Uint8Array | string>, ranges = true): Host => (p, r) => {
  const f = files[p];
  if (f === undefined) return new Response('nope', { status: 404 });
  const b = ab(f);
  if (!r || !ranges) return new Response(b);
  const [s, e] = r.slice(6).split('-').map(Number), end = Math.min(e, b.byteLength - 1);
  return new Response(b.slice(s, end + 1), { status: 206, headers: { 'content-range': `bytes ${s}-${end}/${b.byteLength}` } });
};
afterEach(() => { vi.unstubAllGlobals(); retryGuard.failed = 0; });

describe('asset index at runtime', () => {
  it('serves files a stale index omits, even one marked strict by an older tool', async () => {
    const stale = JSON.stringify({ ...index({ 'a.json': 2 }), strict: true });
    const calls = host(serve({ 'asset-index.json': stale, 'a.json': '{}', 'new.bin': 'abc', 'r.bin': 'abcdef', 'p.pack.bin': pack() }));
    const io = createFetchIO();
    expect(await io.has('/__cursor/assets/a.json')).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['asset-index.json']);
    expect(io.peek('new.bin')).toBeUndefined();
    expect(await io.has('new.bin')).toBe(true);
    expect(await io.has('new.bin')).toBe(true);
    expect(calls.filter((c) => c.path === 'new.bin')).toHaveLength(1);
    expect(txt((await io.tryRead('r.bin'))!)).toBe('abcdef');
    expect(await io.has('r.bin')).toBe(true);
    expect(calls.filter((c) => c.path === 'r.bin')).toHaveLength(1);
    expect(await (await io.pack('p.pack.bin')).json('a.json')).toEqual({ a: 1 });
    await expect(io.read('gone.bin')).rejects.toThrow(/^asset not found:/);
    expect(calls.some((c) => c.path === 'gone.bin')).toBe(true);
  });
  it('reads loose files beside an unreadable indexed pack', async () => {
    const mount = { path: 't/x.pack.bin', prefix: 't/', entries: 1, rawBytes: 1, bytes: 9e6, tocEnd: 100, min: 'a', max: 'z' };
    host(serve({ 'asset-index.json': JSON.stringify(index({ 't/x.pack.bin': 9e6 }, { packs: [mount] })), 't/x.pack.bin': 'garbage'.repeat(20), 't/b.bin': 'ok' }));
    expect(txt(await createFetchIO().read('t/b.bin'))).toBe('ok');
  });
  it.each([
    ['missing', null], ['empty', JSON.stringify(index({}))], ['foreign', '{"hello":1}'], ['invalid', '<oops'],
  ])('probes normally when the index is %s', async (_, body) => {
    host(serve({ ...(body ? { 'asset-index.json': body } : {}), 'a.bin': 'abc' }));
    const io = createFetchIO();
    expect(await io.index()).toBeNull();
    expect(txt(await io.read('a.bin'))).toBe('abc');
    expect(await io.has('a.bin')).toBe(true);
    await expect(io.read('b.bin')).rejects.toThrow(/^asset not found:/);
  });
  it('retries transient errors only', async () => {
    let n = 0;
    host(() => (++n < 3 ? new Response('', { status: 503 }) : new Response('ok')));
    expect(txt((await fetchAsset('http://h/a', { retryDelayMs: 1 })).buf)).toBe('ok');
    n = 0; host(() => { n++; return new Response('<html>', { headers: { 'content-type': 'text/html' } }); });
    await expect(fetchAsset('http://h/a')).rejects.toMatchObject({ notFound: true });
    expect(n).toBe(1);
  });
  it('passes custom reads through untouched without an index', async () => {
    const seen: string[] = [];
    const io = createAssetIO(async (p) => { seen.push(p); return ab('1'); });
    expect(await io.json('/__cursor/assets/x')).toBe(1);
    expect(seen).toEqual(['/__cursor/assets/x']);
    const calls = host(serve({}));
    setAssetReader(async (p) => { if (p === 'none') throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return ab('[2]'); });
    expect(await assetIO.index()).toBeNull();
    expect(await assetIO.json('/__cursor/assets/geo/manifest.json')).toEqual([2]);
    await expect(assetIO.read('none')).rejects.toMatchObject({ code: 'ENOENT' });
    expect(calls).toHaveLength(0);
    const file = pack(); let reads = 0;
    setAssetReader(async (p) => { reads++; if (p !== 'x/p.pack.bin') throw new Error('bad ' + p); return ab(file); });
    expect(await assetIO.json('/__cursor/assets/x/p.pack.bin/a.json')).toEqual({ a: 1 });
    expect(txt(await assetIO.readRange('x/p.pack.bin/b.txt', 0, 5))).toBe('hello');
    expect(await assetIO.has('x/p.pack.bin/zz')).toBe(false);
    expect(reads).toBe(1);
  });
  it('gives up on a hanging index and reads loose files', async () => {
    const ok = serve({ 'a.bin': 'abc' }), saved = { ...indexGuard };
    Object.assign(indexGuard, { tries: 2, timeoutMs: 20, delayMs: 1 });
    vi.stubGlobal('fetch', (u: string, init?: RequestInit) => (u.includes('asset-index.json')
      ? new Promise<Response>((_, no) => init!.signal!.addEventListener('abort', () => no(init!.signal!.reason)))
      : ok('a.bin', null)));
    try { expect(txt(await createFetchIO().read('a.bin'))).toBe('abc'); } finally { Object.assign(indexGuard, saved); }
  });
  it('stops retrying for the session after repeated failures', async () => {
    const calls = host(() => new Response('', { status: 503 }));
    for (let i = 0; i < 5; i++) {
      const e = await fetchAsset('http://h/a', { retryDelayMs: 1, label: 'a' }).catch((x) => x);
      expect(e).toMatchObject({ status: 503, message: 'asset not found: a' });
    }
    expect(calls).toHaveLength(3 + 2 + 3);
  });
});

describe('packs', () => {
  it('round-trips and mounts through the on-disk index', async () => {
    const d = tmp(); mkdirSync(join(d, 'team'));
    writeFileSync(join(d, 'team', 'data.pack.bin'), pack());
    const idx = buildIndex(d);
    expect(idx.packs[0].prefix).toBe('team/t/');
    expect('strict' in idx).toBe(false);
    saveIndex(idx, d);
    expect(buildIndex(d)).toEqual(idx);
    host(serve({ 'asset-index.json': readFileSync(join(d, 'asset-index.json')), 'team/data.pack.bin': readFileSync(join(d, 'team/data.pack.bin')) }));
    const io = createFetchIO();
    const T = 'team/data.pack.bin/';
    expect(await io.json(T + 'a.json')).toEqual({ a: 1 });
    expect(await io.text(T + 'b.txt')).toBe(text);
    expect((await io.read(T + 'e.bin')).byteLength).toBe(0);
    expect(await io.has(T + 'c.bin')).toBe(true);
    expect(await io.list('team/')).toHaveLength(5);
    expect(readPack(pack()).get('b.txt').toString()).toBe(text);
  });
  it('writes no index for an empty folder', () => { const d = tmp(); expect(saveIndex(buildIndex(d), d)).toBe(false); expect(readdirSync(d)).toEqual([]); });
  it('uses ranges when honoured', async () => {
    const calls = host(serve({ 'p.pack.bin': pack() }));
    const p = await createFetchIO().pack('p.pack.bin', { verify: true });
    expect(p.mode).toBe('range');
    await p.readMany(['a.json', 'b.txt']);
    expect(calls.filter((c) => c.path === 'p.pack.bin').every((c) => c.range)).toBe(true);
  });
  const bads: [string, () => Response][] = [
    ['ignored', () => new Response(null, { status: 299 })],
    ['refused', () => new Response('', { status: 403 })],
    ['rejected by preflight', () => { throw new TypeError('Failed to fetch'); }],
    ['answered from the wrong offset', () => new Response('xx', { status: 206, headers: { 'content-range': 'bytes 5-6/10' } })],
  ];
  it.each(bads)('falls back to one whole fetch when Range is %s', async (name, bad) => {
    const files = { 'p.pack.bin': pack() }, ok = serve(files, false);
    const calls = host((p, r) => (r && name !== 'ignored' ? bad() : ok(p, null)));
    const p = await createFetchIO().pack('p.pack.bin');
    expect(await p.text('b.txt')).toBe(text);
    await Promise.all([p.read('a.json'), p.readRange('c.bin', 10, 20)]);
    expect(calls.filter((c) => c.range)).toHaveLength(1);
    expect(calls.filter((c) => c.path === 'p.pack.bin' && !c.range)).toHaveLength(name === 'ignored' ? 0 : 1);
  });
  it('shards large sets and hands out independent buffers', async () => {
    const d = tmp(), out = tmp();
    for (let i = 0; i < 200; i++) writeFileSync(join(d, `${i}_${i % 7}.png`), randomBytes(1000));
    const r = packDir(d, join(out, 's.pack.bin'), { maxBytes: 60000 });
    expect(r.written.length).toBeGreaterThan(2);
    expect(r.written.reduce((s, w) => s + w.entries, 0)).toBe(200);
    const p = await AssetPack.fromBuffer(ab(readFileSync(r.written[0].file)), '', { verify: true });
    const n = p.list()[0], a = await p.read(n);
    expect(Buffer.from(a).equals(readFileSync(join(d, n)))).toBe(true);
    new Uint8Array(a).fill(0);
    expect(txt(await p.read(n))).not.toBe(txt(a));
  });
  it('reports sizes without git', () => {
    const d = tmp(); mkdirSync(join(d, 'src/x'), { recursive: true }); writeFileSync(join(d, 'src/x/a.ts'), text);
    const r = sizeReport({ root: d, dir: d, warnMB: 0.00001 });
    expect(r.repo.files).toBe(1); expect(r.warnings[0]).toMatch(/gzipped/);
  });
});

describe('city data', () => {
  const mem = (f: Record<string, unknown>) => createAssetIO(async (p) => { if (!(p in f)) throw new Error('no'); return ab(JSON.stringify(f[p])); });
  it('is empty without data', async () => {
    const c = await loadCityData(mem({}));
    expect(c.manifest).toBeNull(); expect(c.hasTile('0_0')).toBeNull(); expect(await c.tile('0_0', 'roads')).toBeNull(); expect(await c.features('x')).toEqual([]);
  });
  it('keeps the original manifest shape', async () => {
    const c = await loadCityData(mem({ 'geo/manifest.json': { tiles: ['0_0'], tilePattern: 'geo/t/{id}.json' }, 'geo/t/0_0.json': { v: 1 } }));
    expect(await c.tile('0_0')).toEqual({ v: 1 }); expect(c.hasTile('1_0')).toBe(false);
  });
  it('slices JSON layers', async () => {
    const c = await loadCityData(mem({
      'geo/manifest.json': { release: 'v0', waterY: 1.2, coverage: { minX: 0, minZ: 0, maxX: 512, maxZ: 256 }, layers: { roads: { file: 'roads.json', count: {} }, water: { file: 'water.json', count: 1 } } },
      'geo/water.json': { sources: ['osm'], items: [{ id: 'w', footprint: [[200, 0], [300, 0], [300, 50]] }] },
      'geo/roads.json': { sources: ['osm'], nodes: [{ id: 'n1', x: 10, z: 10 }, { id: 'n2', x: 400, z: 10 }], edges: [{ id: 'e', from: 'n1', to: 'n2', points: [[10, 10], [400, 10]] }], restrictions: [{ from: 'e', via: 'n2' }] },
    }));
    expect(c.waterY).toBe(1.2); expect(c.hasTile('2_0')).toBe(false);
    const t = await c.tile('0_0', 'roads');
    expect(t.nodes).toHaveLength(2); expect(t.restrictions).toHaveLength(1);
    expect((await c.tile('1_0', 'water')).items).toHaveLength(1);
    expect((await c.load('water')).items).toHaveLength(1);
  });
  it('reads baked geo data', async () => {
    const dir = fileURLToPath(new URL('../../data/fixture/baked', import.meta.url));
    const c = await loadCityData(createAssetIO(async (p) => ab(readFileSync(join(dir, p.slice(4))))));
    const g = (await c.geo())!;
    expect(c.layers()).toContain('buildings');
    const id = g.tileIds.find((i) => c.hasTile(i))!;
    expect((await c.tile(id)).id).toBe(id);
    expect(Array.isArray((await c.tile(id, 'buildings')).items)).toBe(true);
    expect((await c.load('roads')).edges.length).toBeGreaterThan(0);
    expect(await c.load('roads2')).toBeNull();
  });
});
