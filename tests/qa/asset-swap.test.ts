import { beforeEach, expect, it, vi } from 'vitest';
import { writePack } from '../../scripts/assets/pack.mjs';
import { assetIO, assetImageUrl, createFetchIO, fetchAssetUrl, indexGuard, loadedIndex, prepareAssetUrls, readyAssetUrl, setImageSrc, setWorkerReader } from '../../src/core/assets-io';
import { Assets } from '../../src/world/engine/assets';

// Behave like a page, so the shared transport looks for the index.
const host = vi.hoisted(() => {
  vi.stubEnv('VITEST', '');
  vi.stubGlobal('location', { href: 'http://h/' });
  const s = { files: new Map<string, Uint8Array | string>(), calls: [] as string[], html: false, indexDown: 0 };
  vi.stubGlobal('fetch', async (u: string) => {
    const p = new URL(u, 'http://h').pathname.replace('/__cursor/assets/', '');
    s.calls.push(p);
    if (p === 'asset-index.json' && s.indexDown) return new Response('', { status: s.indexDown });
    const f = s.files.get(p);
    if (f !== undefined) return new Response(typeof f === 'string' ? f : new Uint8Array(f));
    return s.html ? new Response('<html>', { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 });
  });
  return s;
});

const PACK = 'release-packs/t-0.pack.bin';
const url = (p: string) => `/__cursor/assets/${p}`;
const txt = (b: ArrayBuffer) => new TextDecoder().decode(b);
let gen = 0;
const loose = new Map<string, string>(), packed = new Map<string, string>();

function publish() {
  const v = `v${++gen}`, files: Record<string, number> = {};
  host.files.clear();
  for (const [p, d] of loose) { host.files.set(p, d); files[p] = d.length; }
  const idx: any = { format: 'asset-index', version: 1, total: { files: 1, bytes: 1 }, budgetBytes: 1e9, teams: {}, packs: [], files };
  if (packed.size) {
    const b = writePack([...packed].map(([name, d]) => ({ name, data: Buffer.from(d) })), { mount: null, mode: 'whole', meta: { release: 1, hash: v } });
    host.files.set(PACK, b); files[PACK] = b.length;
    for (const [p, d] of packed) files[p] = d.length;
    idx.packed = { [PACK]: { v, paths: [...packed.keys()] } };
  }
  host.files.set('asset-index.json', JSON.stringify(idx));
}
const add = (...names: string[]) => { for (const n of names) loose.set(n, `body of ${n}`); publish(); };
const move = (...names: string[]) => { for (const n of names) { packed.set(n, loose.get(n)!); loose.delete(n); } publish(); };
const reloads = () => host.calls.filter((c) => c === 'asset-index.json').length;

/** Bring the shared transport up to date with what the host serves. */
async function sync() {
  loose.set('t/sync', 'x'); publish();
  // The shared index only learns of new files through a reload, so move a file it already knows.
  const known = Object.keys(loadedIndex()!.files).find((p) => loose.has(p) && p.startsWith('t/anchor'))!;
  move(known);
  await assetIO.read(known);
  host.calls.length = 0;
}

class FakeImage extends EventTarget {
  attrs = new Map<string, string>();
  errors = 0;
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  set src(v: string) { this.attrs.set('src', v); }
  get src() { return this.attrs.get('src') ?? ''; }
  ok() { return this.src.startsWith('blob:') || host.files.has(this.src.replace('/__cursor/assets/', '')); }
  async decode() { if (!this.ok()) throw new Error('cannot decode'); }
}

beforeEach(() => { host.html = false; host.indexDown = 0; host.calls.length = 0; Object.assign(indexGuard, { reloadMs: 0, delayMs: 1 }); });

add(...Array.from({ length: 20 }, (_, i) => `t/anchor${i}`), 't/first');

it('follows a moved file from an index without any packs', async () => {
  await assetIO.index();
  expect(await assetIO.text('t/first')).toBe('body of t/first');
  expect(host.calls).toEqual(['asset-index.json', 't/first']);
  move('t/first');
  expect(await assetIO.text('t/first')).toBe('body of t/first');
});

it('serves every reader from the pack after one shared reload', async () => {
  const names = ['t/a', 't/b', 't/c.json', 't/d', 't/e.webp', 't/f.webp', 't/g'];
  add(...names); loose.set('t/c.json', '{"c":1}'); publish();
  await sync();
  const img = new FakeImage();
  setImageSrc(img as any, url('t/f.webp'));
  img.addEventListener('error', () => img.errors++);
  expect(img.src).toBe(url('t/f.webp'));
  move(...names);
  const a = new Assets(), pre = new FakeImage();
  const [r1, r2, r3, r4, r5] = await Promise.all([
    assetIO.text('t/a'), assetIO.readRange('t/b', 0, 4), a.json('t/c.json'),
    fetchAssetUrl(url('t/d')).then((r) => r.text()), assetImageUrl(url('t/e.webp'), pre as any),
    (img.dispatchEvent(new Event('error')), null),
  ]);
  expect([r1, txt(r2), r3, r4]).toEqual(['body of t/a', 'body', { c: 1 }, 'body of t/d']);
  expect(r5).toMatch(/^blob:/);
  expect(pre.src).toBe(r5);
  await vi.waitFor(() => expect(img.src).toMatch(/^blob:/));
  expect(img.errors).toBe(0);
  expect(await assetIO.text('t/g')).toBe('body of t/g');
  expect(reloads()).toBe(1);
});

it.each(['read', 'assets', 'fetch', 'image'])('recovers through %s alone, also behind an HTML fallback', async (how) => {
  const n = `t/solo-${how}`;
  add(n); await sync(); move(n);
  host.html = true;
  if (how === 'read') expect(await assetIO.text(n)).toBe(`body of ${n}`);
  if (how === 'assets') expect(txt(await new Assets().binary(n))).toBe(`body of ${n}`);
  if (how === 'fetch') expect(await (await fetchAssetUrl(url(n))).text()).toBe(`body of ${n}`);
  if (how === 'image') expect(await assetImageUrl(url(n), new FakeImage() as any)).toMatch(/^blob:/);
  expect(reloads()).toBe(1);
});

it('keeps the held index when a reload fails and throttles reloads', async () => {
  add('t/h', 't/i'); await sync();
  const held = loadedIndex();
  move('t/h', 't/i');
  for (const status of [404, 503]) {
    host.indexDown = status;
    await expect(assetIO.read('t/h')).rejects.toMatchObject({ notFound: true });
    expect(loadedIndex()).toBe(held);
    expect(await assetIO.index()).toBe(held);
    expect(await assetIO.text('t/first')).toBe('body of t/first');
  }
  host.indexDown = 0;
  host.files.set('asset-index.json', '{"nope":1}');
  await expect(assetIO.read('t/h')).rejects.toMatchObject({ notFound: true });
  expect(loadedIndex()).toBe(held);

  publish();
  indexGuard.reloadMs = 60_000;
  host.calls.length = 0;
  await expect(assetIO.read('t/h')).rejects.toMatchObject({ notFound: true });
  expect((await fetchAssetUrl(url('t/i'))).status).toBe(404);
  expect(reloads()).toBe(0);
  indexGuard.reloadMs = 0;
  expect(await assetIO.text('t/i')).toBe('body of t/i');
});

it('leaves unlisted and truly missing files alone', async () => {
  add('t/gone', 't/gone.webp'); await sync();
  await expect(assetIO.read('t/never')).rejects.toMatchObject({ notFound: true });
  expect((await fetchAssetUrl(url('t/never'))).status).toBe(404);
  expect(reloads()).toBe(0);
  loose.delete('t/gone'); loose.delete('t/gone.webp'); publish();
  indexGuard.reloadMs = 60_000;
  const io = createFetchIO();
  loose.set('t/gone', 'x'); publish(); await io.index(); loose.delete('t/gone'); publish();
  host.calls.length = 0;
  await expect(io.read('t/gone')).rejects.toMatchObject({ notFound: true });
  await expect(io.read('t/gone')).rejects.toMatchObject({ notFound: true });
  expect(reloads()).toBe(1);

  const img = new FakeImage();
  setImageSrc(img as any, url('t/gone.webp'));
  img.addEventListener('error', () => img.errors++);
  img.dispatchEvent(new Event('error'));
  await vi.waitFor(() => expect(img.errors).toBe(1));
  await expect(assetImageUrl(url('t/gone.webp'), new FakeImage() as any)).rejects.toThrow();
});

it('follows a rewritten pack for concurrent readers', async () => {
  add('t/j', 't/k'); move('t/j', 't/k');
  const io = createFetchIO();
  await io.index();
  packed.set('t/j', 'new j'); publish();
  expect(await Promise.all([io.text('t/j'), io.text('t/k')])).toEqual(['new j', 'body of t/k']);
});

it('keeps workers on the pack-aware transport and prepares URLs for markup', async () => {
  add('v/ui/a.webp', 'v/ui/b.webp'); move('v/ui/a.webp'); await sync();
  setWorkerReader('http://h/__cursor/assets/', async () => { throw new Error('custom reader used'); });
  expect(await assetIO.text('v/ui/a.webp')).toBe('body of v/ui/a.webp');
  const a = url('v/ui/a.webp') + '?v=2', b = url('v/ui/b.webp') + '?v=2';
  expect(readyAssetUrl(a)).toBe(a);
  await prepareAssetUrls('v/ui/');
  expect(readyAssetUrl(a)).toMatch(/^blob:/);
  expect(readyAssetUrl(b)).toBe(b);
  expect(host.calls).not.toContain('v/ui/b.webp');
  setWorkerReader('http://elsewhere/', async () => new ArrayBuffer(3));
  expect((await assetIO.read('x')).byteLength).toBe(3);
});
