import { afterEach, expect, it, vi } from 'vitest';
import { assetIO, fetchAsset, retryGuard, stallGuard } from '../../../core/assets-io';

afterEach(() => { vi.unstubAllGlobals(); retryGuard.failed = 0; stallGuard.ms = 0; });
const hang = (init?: RequestInit) => new Promise<Response>((_, no) => init!.signal!.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));

it('retries a download that never answers', async () => {
  let n = 0;
  vi.stubGlobal('fetch', (_u: string, init?: RequestInit) => (n++ ? Promise.resolve(new Response('ok')) : hang(init)));
  const { buf } = await fetchAsset('http://x/a', { stallMs: 40, retryDelayMs: 1 });
  expect(new TextDecoder().decode(buf)).toBe('ok');
  expect(n).toBe(2);
});

it('gives up on a body that stops arriving', async () => {
  vi.stubGlobal('fetch', async (_u: string, init?: RequestInit) => new Response(new ReadableStream({ start(c) { init!.signal!.addEventListener('abort', () => c.error(new Error('aborted'))); } })));
  await expect(fetchAsset('http://x/a', { stallMs: 40, retries: 0 })).rejects.toThrow('stalled');
});

it('still honours the caller aborting', async () => {
  vi.stubGlobal('fetch', (_u: string, init?: RequestInit) => hang(init));
  const c = new AbortController();
  const p = fetchAsset('http://x/a', { stallMs: 1000, signal: c.signal });
  c.abort();
  await expect(p).rejects.toThrow('aborted');
});

it('falls back to the whole file when a ranged read stalls', async () => {
  stallGuard.ms = 40;
  const seen: (string | null)[] = [];
  vi.stubGlobal('fetch', (_u: string, init?: RequestInit) => {
    const range = new Headers(init?.headers).get('range');
    seen.push(range);
    return range ? hang(init) : Promise.resolve(new Response('abcdef'));
  });
  expect(new TextDecoder().decode(await assetIO.readRange('t/stalled.bin', 2, 3))).toBe('cde');
  expect(seen).toEqual(['bytes=2-4', null]);
});
