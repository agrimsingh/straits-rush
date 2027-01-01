import { expect, it, vi } from 'vitest';
import { assetImageUrl, assetIO, fetchAssetUrl } from '../../src/core/assets-io';
import { Assets } from '../../src/world/engine/assets';

// Behave like a page, so the shared transport looks for the index.
const calls = vi.hoisted(() => {
  vi.stubEnv('VITEST', '');
  vi.stubGlobal('location', { href: 'http://h/' });
  const seen: string[] = [];
  const data = '{"i":1}', toc = JSON.stringify({ mount: null, mode: 'whole', meta: { release: 1, hash: 'abc' }, entries: { 't/a.json': [256, data.length, data.length, 0] } });
  const pack = new Uint8Array(256 + data.length), dv = new DataView(pack.buffer), enc = new TextEncoder();
  pack.set(enc.encode('SRPK')); dv.setUint16(4, 1, true); dv.setUint32(8, toc.length, true); dv.setUint32(12, toc.length, true);
  pack.set(enc.encode(toc), 16); pack.set(enc.encode(data), 256);
  const index = { format: 'asset-index', version: 1, total: { files: 1, bytes: pack.length }, budgetBytes: 1e9, teams: {}, packs: [], files: { 'release-packs/t/0.pack.bin': pack.length, 't/a.json': data.length }, packed: { 'release-packs/t/0.pack.bin': { v: 'abc', paths: ['t/a.json'] } } };
  vi.stubGlobal('fetch', async (u: string) => {
    const url = new URL(u, 'http://h'), p = url.pathname.replace('/__cursor/assets/', '');
    seen.push(p + url.search);
    if (p === 'asset-index.json') return new Response(JSON.stringify(index));
    if (p === 'release-packs/t/0.pack.bin') return new Response(pack.slice());
    return new Response('', { status: 404 });
  });
  return seen;
});

it('routes ctx.assets, fetchAssetUrl and images to release packs', async () => {
  const a = new Assets();
  expect(await a.json('t/a.json')).toEqual({ i: 1 });
  expect(await assetIO.json('t/a.json')).toEqual({ i: 1 });
  const r = await fetchAssetUrl('/__cursor/assets/t/a.json');
  expect(r.headers.get('content-type')).toBe('application/json');
  expect(await r.json()).toEqual({ i: 1 });
  expect(await assetImageUrl('/__cursor/assets/t/a.json')).toMatch(/^blob:/);
  expect(await a.objectUrl('t/a.json')).toMatch(/^blob:/);
  expect(await assetImageUrl('/__cursor/assets/t/other.webp')).toBe('/__cursor/assets/t/other.webp');
  expect(calls).toEqual(['asset-index.json', 'release-packs/t/0.pack.bin?v=abc']);
});
