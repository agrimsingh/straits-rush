import { AssetPack, type PackMode, type PackOpenOptions } from '../world/engine/assets/pack';
import { IdleDrop, saveOnPage } from '../perf/mem/loaders/idle';
import { readSized } from '../perf/mem/loaders/body';

export { AssetPack };
export type { PackEntry, PackMode, PackOpenOptions } from '../world/engine/assets/pack';

/** Asset bytes in the browser, workers and Node (Node reads public/__cursor/assets). */
export interface BytesIO { read(path: string): Promise<ArrayBuffer>; json<T = any>(path: string): Promise<T> }

export interface Usage { files: number; bytes: number }
export interface PackMount {
  path: string;
  /** Suggested alias folder. Entries are addressed as `<path>/<entry>`. */
  prefix: string;
  entries: number;
  rawBytes: number;
  bytes: number;
  /** End offset of the table of contents. */
  tocEnd: number;
  /** Lexical bounds of entry names. */
  min: string; max: string;
  mode?: PackMode;
}
/**
 * Stored at /__cursor/assets/asset-index.json by scripts/assets/index.mjs and fetched at runtime.
 * Advisory only: a published copy may be older than the hosted files, so absence never means missing.
 */
export const ASSET_INDEX_FILE = 'asset-index.json';
export interface AssetIndex {
  format: 'asset-index';
  version: number;
  total: Usage;
  budgetBytes: number;
  teams: Record<string, Usage>;
  /** path -> bytes for loose files, pack files and files inside release packs. */
  files: Record<string, number>;
  packs: PackMount[];
  /**
   * Release pack -> the original paths it holds. These win over any loose copy the host still serves.
   * Large packs give the end of their table of contents and their size, and are read by range.
   */
  packed?: Record<string, { v?: string; paths: string[]; toc?: number; bytes?: number }>;
}

export interface AssetIO extends BytesIO {
  readRange(path: string, offset: number, length: number): Promise<ArrayBuffer>;
  text(path: string): Promise<string>;
  /** Whether the asset exists. Paths the index lists or that were seen before need no request; others are probed. */
  has(path: string): Promise<boolean>;
  /** Known paths starting with `prefix`, including `<pack>.pack.bin/<entry>` addresses. May be incomplete. */
  list(prefix?: string): Promise<string[]>;
  /** null when absent or unreadable. */
  tryRead(path: string): Promise<ArrayBuffer | null>;
  tryJson<T = any>(path: string): Promise<T | null>;
  /** The generated index, or null when running without one. */
  index(): Promise<AssetIndex | null>;
  /** true when known to exist, otherwise undefined. */
  peek(path: string): boolean | undefined;
  /** Open a pack archive for explicit access. Handles are shared per path and mode. */
  pack(path: string, opts?: PackOpenOptions): Promise<AssetPack>;
  /** Alias a pack's entries under `prefix` for read()/json(). */
  mount(path: string, prefix?: string, opts?: PackOpenOptions): Promise<AssetPack>;
  unmount(path: string): void;
}

export const cleanAssetPath = (p: string) => p.replace(/^\/?__cursor\/assets\//, '');

export class AssetError extends Error {
  readonly notFound: boolean;
  constructor(message: string, readonly status = 0, readonly retryable = false) {
    super(message); this.name = 'AssetError'; this.notFound = status === 404 || status === 410;
  }
}
export const isNotFound = (err: any) => !!err?.notFound || err?.code === 'ENOENT';

export interface FetchOptions { label?: string; cache?: RequestCache; retries?: number; retryDelayMs?: number; signal?: AbortSignal; onBytes?: (loaded: number, total: number) => void; stallMs?: number }

/** Shared across the session: once several retries in a row have also failed, retrying stops for good. */
export const retryGuard = { failed: 0, limit: 3, get open() { return this.failed >= this.limit; } };

/** A download that receives nothing for this long is abandoned and retried. 0 disables. */
export const stallGuard = { ms: typeof window !== 'undefined' || typeof (globalThis as any).WorkerGlobalScope !== 'undefined' ? 20000 : 0 };
let traffic = 0;

/**
 * Aborts a request that stopped making progress. Time is counted in ticks, so a blocked main thread
 * doesn't look like a stall, and waiting for headers is excused while other downloads progress.
 */
function watchdog(ms: number, outer?: AbortSignal) {
  const ctrl = new AbortController(), tick = Math.min(1000, ms / 4);
  let idle = 0, body = false, seen = traffic, fired = false;
  const stop = () => ctrl.abort();
  if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop, { once: true });
  const t = setInterval(() => {
    if (!body && seen !== traffic) { seen = traffic; idle = 0; return; }
    if ((idle += tick) >= ms) { fired = true; clearInterval(t); ctrl.abort(); }
  }, tick);
  (t as any).unref?.();
  return {
    signal: ctrl.signal, get fired() { return fired; },
    moved() { idle = 0; body = true; traffic++; },
    end() { clearInterval(t); outer?.removeEventListener('abort', stop); },
  };
}

async function readBody(r: Response, dog: ReturnType<typeof watchdog> | null, onBytes?: FetchOptions['onBytes']): Promise<ArrayBuffer> {
  if (!(onBytes || dog) || !r.body) return r.arrayBuffer();
  const total = Number(r.headers.get('content-length')) || 0, parts: Uint8Array[] = [];
  const sized = readSized(r, total, (got) => { dog?.moved(); onBytes?.(got, total); });
  if (sized) return sized;
  const rd = r.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); n += value.byteLength; dog?.moved(); onBytes?.(n, total);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out.buffer;
}

/** Fetch with exponential backoff on network errors, 408, 425, 429 and 5xx. */
export async function fetchAsset(url: string, o: FetchOptions & { range?: [number, number] } = {}): Promise<{ buf: ArrayBuffer; partial: boolean }> {
  const retries = o.retries ?? 2;
  for (let attempt = 0; ; attempt++) {
    let wait = (o.retryDelayMs ?? 250) * 2 ** attempt * (0.75 + Math.random() * 0.5);
    const stall = o.stallMs ?? stallGuard.ms, dog = stall > 0 ? watchdog(stall, o.signal) : null;
    try {
      const init: RequestInit = {};
      if (dog) init.signal = dog.signal; else if (o.signal) init.signal = o.signal;
      if (o.cache) init.cache = o.cache;
      if (o.range) init.headers = { Range: `bytes=${o.range[0]}-${o.range[0] + o.range[1] - 1}` };
      const r = await fetch(url, init);
      dog?.moved();
      // Missing files served by an SPA fallback come back as HTML.
      if (r.ok && (r.headers.get('content-type') ?? '').includes('text/html')) throw new AssetError(`asset not found: ${o.label ?? url}`, 404);
      if (!r.ok) {
        const again = r.status === 408 || r.status === 425 || r.status === 429 || r.status >= 500;
        const ra = Number(r.headers.get('retry-after'));
        if (ra > 0) wait = Math.min(ra * 1000, 2000);
        throw new AssetError(`asset not found: ${o.label ?? url}`, r.status, again);
      }
      const buf = await readBody(r, dog, o.onBytes);
      if (!retryGuard.open) retryGuard.failed = 0;
      return { buf, partial: r.status === 206 };
    } catch (e: any) {
      const err = dog?.fired && !o.signal?.aborted ? new AssetError(`asset stalled: ${o.label ?? url}`, 0, true) : e;
      if (o.signal?.aborted || err?.name === 'AbortError') throw err;
      // An unresolvable URL (relative path under Node) will never succeed.
      const retry = err instanceof AssetError ? err.retryable : err instanceof TypeError && (err.cause as any)?.code !== 'ERR_INVALID_URL';
      if (!retry) throw err;
      if (attempt > 0) retryGuard.failed++;
      if (attempt >= retries || retryGuard.open) throw err;
      dog?.end();
      await new Promise((res) => setTimeout(res, wait));
    } finally { dog?.end(); }
  }
}

type Reader = (path: string) => Promise<ArrayBuffer>;
type RangeReader = (path: string, offset: number, length: number) => Promise<ArrayBuffer>;
export interface ReaderOptions {
  readRange?: RangeReader;
  index?: AssetIndex | null | (() => AssetIndex | null | Promise<AssetIndex | null>);
}

const env: any = (import.meta as any).env ?? {};
/** Only a real page or worker looks for the index; Node and unit tests probe directly. */
const canIndex = () => !env.VITEST && /^(https?|blob):/.test(String((globalThis as any).location?.href ?? ''));

const pageHref = () => (globalThis as any).location?.href ?? 'http://localhost/';
const assetRoot = () => new URL('/__cursor/assets/', pageHref()).href;
const dec = new TextDecoder();
const key = (p: string) => {
  let k = cleanAssetPath(p).replace(/[?#].*$/, '').replace(/^(\.\/|\/)+/, '');
  if (k.includes('%')) try { k = decodeURIComponent(k); } catch { /* keep raw */ }
  if (k.includes('/.') || k.includes('//')) {
    const out: string[] = [];
    for (const s of k.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }
    k = out.join('/') + (k.endsWith('/') ? '/' : '');
  }
  return k;
};
export const assetKey = key;

/** Split 'team/a.pack.bin/dir/x.json' into the pack and the entry. */
export function packAddress(p: string): [string, string] | null {
  const i = p.indexOf('.pack.bin/');
  return i < 0 ? null : [p.slice(0, i + 9), p.slice(i + 10)];
}

/** Accept only a well-formed, non-empty index. */
export function validIndex(i: any): AssetIndex | null {
  if (!i || i.format !== 'asset-index' || i.version !== 1 || !i.files || typeof i.files !== 'object' || Array.isArray(i.files)) return null;
  if (!Object.keys(i.files).length) return null;
  const packs = Array.isArray(i.packs) ? i.packs.filter((m: any) => typeof m?.path === 'string') : [];
  return { ...i, packs, teams: i.teams ?? {}, total: i.total ?? { files: 0, bytes: 0 } };
}

/** Existence probe that drops the body unread. */
async function exists(p: string) {
  const ctrl = new AbortController();
  try {
    const r = await fetch(assetRoot() + cleanAssetPath(p), { signal: ctrl.signal });
    return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
  } catch { return false; } finally { ctrl.abort(); }
}

/**
 * Timing of the index download. Packed reads depend on it, so it retries apart from `retryGuard`.
 * `reloadMs` spaces out reloads made after a listed file went missing.
 */
export const indexGuard = { tries: 5, timeoutMs: 10000, delayMs: 200, cooldownMs: 5000, reloadMs: 5000, reloadTries: 2 };
const pause = (ms: number) => new Promise((res) => setTimeout(res, ms));

/** null when the host has no index. Rejects when it could not be read. */
async function fetchIndex(again = false): Promise<AssetIndex | null> {
  let err: unknown;
  for (let i = 0; i < (again ? Math.min(indexGuard.tries, indexGuard.reloadTries) : indexGuard.tries); i++) {
    if (i) await pause(indexGuard.delayMs * 2 ** (i - 1));
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), indexGuard.timeoutMs * (1 + i / 2));
    try {
      const fresh = i > 0 || again;
      const url = assetRoot() + ASSET_INDEX_FILE + (fresh ? `?r=${Date.now()}` : '');
      const r = await fetchAsset(url, { retries: 0, signal: ctrl.signal, cache: fresh ? 'reload' : 'no-cache', stallMs: 0 });
      return validIndex(JSON.parse(dec.decode(r.buf)));
    } catch (e: any) {
      if (e instanceof AssetError && !e.retryable) return null;
      if ((e?.cause as any)?.code === 'ERR_INVALID_URL') return null;
      err = e;
      if (e instanceof SyntaxError && i >= 1) break;
    } finally { clearTimeout(t); }
  }
  throw err;
}

const MIME: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', avif: 'image/avif', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', json: 'application/json' };
const mime = (p: string) => MIME[/\.(\w+)$/.exec(key(p))?.[1].toLowerCase() ?? ''] ?? 'application/octet-stream';
/** Some storage answers 403 for a path it no longer holds. */
const goneStatus = (s: number) => s === 404 || s === 410 || s === 403;
const isGone = (err: any) => isNotFound(err) || goneStatus(err?.status);
/** Release packs kept in memory. Older ones are dropped and come back from the HTTP cache. */
const RESIDENT = 48 << 20;
/** How long unused pack bytes stay in memory where savings are on. */
const IDLE_MS = 15000;

function createState(read?: Reader, o: ReaderOptions = {}) {
  const fallback = new Map<string, Promise<ArrayBuffer>>();
  const lean = !read && saveOnPage();
  const idleWhole = lean ? new IdleDrop<string>(IDLE_MS, (p) => fallback.delete(p)) : null;
  const idlePacks = lean ? new IdleDrop<AssetPack>(IDLE_MS, (p) => p.park()) : null;
  const raw: Reader = read ?? (async (p) => (await fetchAsset(assetRoot() + cleanAssetPath(p), { label: p })).buf);
  let ranges: 'unknown' | 'yes' | 'no' = 'unknown', probe: Promise<unknown> | null = null;
  const whole = (p: string, buf?: ArrayBuffer) => {
    let w = fallback.get(p);
    if (!w) { w = buf ? Promise.resolve(buf) : raw(p); fallback.set(p, w); w.catch(() => fallback.delete(p)); }
    idleWhole?.touch(p);
    return w;
  };
  const ranged = async (p: string, s: number, n: number): Promise<ArrayBuffer> => {
    // Learn whether the host honours Range with one request before issuing many.
    if (ranges === 'unknown' && probe && !fallback.has(p)) await probe;
    if (fallback.has(p) || ranges === 'no') return (await whole(p)).slice(s, s + n);
    const ctrl = new AbortController(), dog = stallGuard.ms > 0 ? watchdog(stallGuard.ms, ctrl.signal) : null;
    const attempt = (async (): Promise<ArrayBuffer | null> => {
      try {
        const r = await fetch(assetRoot() + cleanAssetPath(p), { headers: { Range: `bytes=${s}-${s + n - 1}` }, signal: dog?.signal ?? ctrl.signal });
        dog?.moved();
        if ((r.headers.get('content-type') ?? '').includes('text/html')) { ctrl.abort(); return null; }
        if (r.status === 206) {
          const cr = /bytes\s+(\d+)-(\d+)\/(\d+|\*)/.exec(r.headers.get('content-range') ?? '');
          const buf = await readBody(r, dog);
          const okStart = !cr || Number(cr[1]) === s;
          const atEnd = cr ? Number(cr[2]) === Number(cr[3]) - 1 : true;
          if (okStart && buf.byteLength > 0 && (buf.byteLength === n || (buf.byteLength < n && atEnd))) { ranges = 'yes'; return buf; }
          ranges = 'no'; return null;
        }
        if (r.status === 200) { ranges = 'no'; await whole(p, await readBody(r, dog)); return null; }
        // 416 may be a real end of file; anything else means Range is refused.
        if (r.status !== 404 && r.status !== 416 && r.status < 500) ranges = 'no';
        ctrl.abort();
        return null;
      } catch {
        // A stall only sends this file down the retrying whole-file path. Other failures, e.g. a failed
        // CORS preflight after a redirect, mean Range is unusable here.
        if (!dog?.fired) ranges = 'no';
        return null;
      } finally { dog?.end(); }
    })();
    if (ranges === 'unknown') probe ??= attempt.then(() => { probe = null; });
    return (await attempt) ?? (await whole(p)).slice(s, s + n);
  };
  const rawRange: RangeReader = o.readRange ?? (read
    ? async (p, s, n) => (await read(p)).slice(s, s + n)
    : async (p, s, n) => (n <= 0 ? new ArrayBuffer(0) : ranged(p, s, n)));
  let idxSrc = o.index ?? null;
  if (!read && o.index === undefined && canIndex()) idxSrc = () => fetchIndex();
  const given = typeof idxSrc === 'object' ? validIndex(idxSrc) : null;
  return {
    mapped: new Map<string, string>(),
    resident: new Map<string, AssetPack>(),
    failedAt: 0,
    reloading: null as Promise<boolean> | null, reloadedAt: -Infinity,
    noRanges: false, rangeProbe: null as Promise<unknown> | null,
    has: new Map<string, Promise<boolean>>(),
    seen: new Set<string>(),
    wholeOnly: !!read && !o.readRange,
    custom: !!read, raw, rawRange, fallback, idlePacks,
    idxSrc, idx: given,
    loading: null as Promise<AssetIndex | null> | null, loaded: typeof idxSrc !== 'function',
    packs: new Map<string, Promise<AssetPack>>(),
    manual: new Map<string, { prefix: string; pack: AssetPack }>(),
  };
}
type State = ReturnType<typeof createState>;
const routers = new WeakMap<AssetIO, (p: string) => Promise<string | null>>();
const finders = new WeakMap<AssetIO, (p: string) => Promise<string | null>>();

function adopt(st: State, i: AssetIndex | null) {
  st.idx = validIndex(i); st.mapped = new Map();
  const packed = st.idx?.packed;
  if (packed && typeof packed === 'object') for (const [file, m] of Object.entries(packed)) if (Array.isArray(m?.paths)) for (const p of m.paths) st.mapped.set(p, file);
  return st.idx;
}

function createIO(st: State): AssetIO {
  if (st.idx) adopt(st, st.idx);
  const index = (): Promise<AssetIndex | null> => {
    if (st.loaded) return Promise.resolve(st.idx);
    if (st.failedAt && Date.now() - st.failedAt < indexGuard.cooldownMs) return Promise.resolve(null);
    return (st.loading ??= Promise.resolve().then(() => (st.idxSrc as () => any)()).then((i: AssetIndex | null) => {
      st.loaded = true; st.failedAt = 0; return adopt(st, i);
    }, () => {
      // A failed download is tried again later; a custom source keeps its old meaning.
      if (st.custom) st.loaded = true; else { st.failedAt = Date.now(); st.loading = null; }
      return null;
    }));
  };
  const waiting = () => !st.loaded;
  /** Fetch the index again. Callers share one request, and the index held stays in use unless a valid one arrives. */
  const reload = (): Promise<boolean> => {
    if (typeof st.idxSrc !== 'function') return Promise.resolve(false);
    if (st.reloading) return st.reloading;
    if (Date.now() - st.reloadedAt < indexGuard.reloadMs) return Promise.resolve(false);
    const src = st.idxSrc;
    return (st.reloading = Promise.resolve().then(() => (st.custom ? src() : fetchIndex(true))).then((i) => {
      const next = validIndex(i);
      if (next) adopt(st, next);
      return !!next;
    }).catch(() => false).finally(() => { st.reloadedAt = Date.now(); st.reloading = null; }));
  };
  const openRelease = (file: string): Promise<AssetPack> => {
    const at = st.idx?.packed?.[file], v = at?.v, id = `${file}|release|${v ?? ''}`;
    const held = st.resident.get(id);
    if (held) { st.resident.delete(id); st.resident.set(id, held); }
    let pr = st.packs.get(id);
    if (!pr) {
      // Names are stable across releases, so the hash keeps a cached older pack out.
      const url = !st.custom && v ? `${file}?v=${v}` : file;
      const keep = (pk: AssetPack) => {
        st.resident.set(id, pk);
        let sum = 0;
        for (const r of st.resident.values()) sum += r.resident;
        for (const [old, r] of st.resident) {
          if (sum <= RESIDENT || old === id) break;
          sum -= r.resident; st.resident.delete(old); st.packs.delete(old);
        }
      };
      const stale = () => new AssetError(`stale asset pack: ${file}`, 0, true);
      const check = (pk: AssetPack) => { if (v && pk.meta.hash && pk.meta.hash !== v) throw stale(); return pk; };
      let all: Promise<ArrayBuffer> | null = null;
      const read = () => (all ??= st.raw(url).catch((e) => { all = null; throw e; }));
      const wholeSrc = { read, readRange: async (s: number, n: number) => (await read()).slice(s, s + n) };
      const openWhole = () => AssetPack.open(file, wholeSrc, { mode: 'whole' }).then((pk) => { check(pk); keep(pk); return pk; });
      const size = at?.bytes ?? 0;
      if (at?.toc && size && !st.noRanges && !st.wholeOnly) {
        let pk: AssetPack | null = null;
        const readRange = async (s: number, n: number): Promise<ArrayBuffer> => {
          if (st.custom) return st.rawRange(file, s, n);
          if (!all && st.rangeProbe) await st.rangeProbe;
          if (!all && !st.noRanges) {
            const first = !st.rangeProbe;
            const got = fetchAsset(assetRoot() + url, { label: file, range: [s, n], ...(first ? { retries: 1 } : {}) });
            st.rangeProbe ??= got.then(() => {}, () => {});
            try {
              const r = await got;
              if (r.partial) {
                if (r.buf.byteLength !== n) throw stale();
                return r.buf;
              }
              all = Promise.resolve(r.buf);
            } catch (e: any) {
              if (e?.status === 416) throw stale();
              // A failed preflight on the first ranged request means Range is unusable here.
              if (isNotFound(e) || e?.retryable || (!(e instanceof AssetError) && !first)) throw e;
            }
            st.noRanges = true;
          }
          const buf = await read();
          if (pk && !pk.resident) { await pk.preload(); check(pk); keep(pk); }
          return buf.slice(s, s + n);
        };
        pr = AssetPack.open(file, { read, readRange }, { mode: 'range', tocEnd: at.toc, size, verify: true }).then((p) => {
          pk = check(p);
          return all ? openWhole() : p;
        });
      } else pr = openWhole();
      st.packs.set(id, pr);
      pr.catch(() => st.packs.delete(id));
    }
    return pr;
  };
  /** Run `use` on the release pack holding `k`, following a newer release once. */
  const fromRelease = async <T>(k: string, file: string, use: (a: AssetPack, n: string) => Promise<T>): Promise<T> => {
    const before = st.idx?.packed?.[file]?.v, id = `${file}|release|${before ?? ''}`;
    try {
      const pk = await openRelease(file);
      if (pk.has(k)) return await use(pk, k);
      throw new AssetError(`asset not found: ${k}`, 404);
    } catch (e) {
      // The host may have moved to a newer release since the index arrived.
      if (st.mapped.get(k) === file && st.idx?.packed?.[file]?.v === before) await reload();
      const now = st.mapped.get(k);
      if (!now || (now === file && st.idx?.packed?.[now]?.v === before)) throw e;
      st.packs.delete(id); st.resident.delete(id);
      return use(await openRelease(now), k);
    }
  };
  /** Source of a pack archive, which may itself sit inside a release pack. */
  const packSource = (k: string) => {
    const file = st.mapped.get(k);
    if (!file) return { read: () => st.raw(k), readRange: (s: number, n: number) => st.rawRange(k, s, n) };
    const cur = () => st.mapped.get(k) ?? file;
    return { read: () => fromRelease(k, cur(), (a, n) => a.read(n)), readRange: (s: number, n: number) => fromRelease(k, cur(), (a, e) => a.readRange(e, s, n)) };
  };
  const open = (p: string, o: PackOpenOptions = {}) => {
    const k = key(p), id = `${k}|${o.mode ?? 'auto'}|${o.verify ? 1 : 0}`;
    let pr = st.packs.get(id);
    if (!pr) {
      pr = (waiting() ? index() : Promise.resolve(st.idx)).then((idx) => {
        const size = Number(loose(k) ? idx!.files[k] : NaN) || undefined;
        // Custom readers without range support read the file once.
        const m = idx?.packs?.find((x) => x.path === k);
        return AssetPack.open(k, packSource(k), { size, tocEnd: m?.tocEnd, ...(st.wholeOnly ? { mode: 'whole' as const } : {}), ...o });
      });
      st.packs.set(id, pr);
      pr.catch(() => st.packs.delete(id));
      const idle = st.idlePacks;
      if (idle) pr.then((pk) => pk.watch((x) => idle.touch(x)), () => {});
    }
    return pr;
  };
  const inMount = (k: string): [AssetPack, string] | null => {
    for (const { prefix, pack } of st.manual.values()) if (k.startsWith(prefix) && pack.has(k.slice(prefix.length))) return [pack, k.slice(prefix.length)];
    return null;
  };
  const loose = (k: string) => !!st.idx && Object.prototype.hasOwnProperty.call(st.idx.files, k);
  const isLoose = (p: string) => !st.manual.size && !p.includes('.pack.bin/');
  const direct = (p: string, r: Promise<ArrayBuffer>) => (st.custom ? r : r.then((b) => { st.seen.add(key(p)); return b; }));
  /** The release pack now holding a file that was listed as loose, or null. */
  const moved = async (k: string): Promise<string | null> => {
    if (typeof st.idxSrc !== 'function' || packAddress(k) || inMount(k)) return null;
    if (!st.mapped.has(k)) {
      if (!loose(k)) return null;
      await reload();
    }
    return st.mapped.get(k) ?? null;
  };
  const follow = (p: string, r: Promise<ArrayBuffer>, packed: (a: AssetPack, n: string) => Promise<ArrayBuffer>) => {
    if (!st.idx || typeof st.idxSrc !== 'function') return direct(p, r);
    return r.then((b) => { if (!st.custom) st.seen.add(key(p)); return b; }, async (e) => {
      if (!isGone(e)) throw e;
      const k = key(p), file = await moved(k);
      if (!file) throw e;
      return fromRelease(k, file, packed);
    });
  };
  const readWhole = (a: AssetPack, n: string) => a.read(n);
  const via = async (p: string, load: () => Promise<ArrayBuffer>, packed: (a: AssetPack, n: string) => Promise<ArrayBuffer>) => {
    const k = key(p), at = packAddress(k);
    if (at) return packed(await open(at[0]), at[1]);
    const m = inMount(k);
    if (m) return packed(m[0], m[1]);
    if (waiting()) await index();
    const file = st.mapped.get(k);
    return file ? fromRelease(k, file, packed) : follow(p, load(), packed);
  };
  const self: AssetIO = {
    read(p) { return isLoose(p) && !waiting() && !st.mapped.size ? follow(p, st.raw(p), readWhole) : via(p, () => st.raw(p), readWhole); },
    readRange: (p, s, n) => via(p, () => st.rawRange(p, s, n), (a, e) => a.readRange(e, s, n)),
    async json(p) { return JSON.parse(dec.decode(await self.read(p))); },
    async text(p) { return dec.decode(await self.read(p)); },
    async tryRead(p) { try { return await self.read(p); } catch { return null; } },
    async tryJson(p) { try { return await self.json(p); } catch { return null; } },
    index,
    peek(p) {
      const k = key(p);
      return loose(k) || st.seen.has(k) || inMount(k) ? true : undefined;
    },
    async has(p) {
      const k = key(p), at = packAddress(k);
      if (self.peek(p)) return true;
      if (at) return open(at[0]).then((a) => a.has(at[1]), () => false);
      // Gives a pending index a head start only for existence probes on the network.
      if (!st.loaded && (await index()) && loose(k)) return true;
      let ok = st.has.get(k);
      if (!ok) {
        ok = (st.custom ? Promise.resolve().then(() => st.raw(p)).then(() => true, () => false) : exists(p)).then((found) => {
          st.has.delete(k);
          if (found) st.seen.add(k);
          return found;
        });
        st.has.set(k, ok);
      }
      return ok;
    },
    async list(prefix = '') {
      await index();
      const pre = key(prefix), out = new Set<string>();
      const add = (f: string) => { if (f.startsWith(pre)) out.add(f); };
      for (const f of Object.keys(st.idx?.files ?? {})) add(f);
      for (const f of st.seen) add(f);
      const over = (mp: string) => pre.startsWith(mp) || mp.startsWith(pre);
      for (const m of st.manual.values()) if (over(m.prefix)) for (const n of m.pack.list()) add(m.prefix + n);
      const at = packAddress(pre);
      const packs = at ? [at[0]] : (st.idx?.packs ?? []).map((m) => m.path).filter((f) => over(f + '/'));
      for (const f of packs) { const pk = await open(f).catch(() => null); for (const n of pk?.list() ?? []) add(`${f}/${n}`); }
      return [...out].sort();
    },
    pack: open,
    async mount(p, prefix, o) {
      const k = key(p), pk = await open(k, o);
      let pre = prefix ?? k.slice(0, k.lastIndexOf('/') + 1) + (pk.toc.mount ? pk.toc.mount.replace(/\/?$/, '/') : '');
      pre = key(pre);
      if (pre && !pre.endsWith('/')) pre += '/';
      st.manual.set(k, { prefix: pre, pack: pk });
      return pk;
    },
    unmount(p) {
      const k = key(p);
      st.manual.delete(k); st.fallback.delete(k);
      for (const id of [...st.packs.keys()]) if (id.startsWith(k + '|')) st.packs.delete(id);
    },
  };
  routers.set(self, async (p) => {
    if (waiting()) await index();
    const k = key(p);
    return st.mapped.has(k) && !inMount(k) ? k : null;
  });
  finders.set(self, async (p) => { const k = key(p); return (await moved(k)) ? k : null; });
  return self;
}

/** The asset key when `path` lives inside a release pack, otherwise null. Waits for the index. */
export const packedKey = (path: string, from: AssetIO = assetIO): Promise<string | null> => routers.get(from === assetIO ? io : from)?.(path) ?? Promise.resolve(null);

/**
 * After a loose file came back missing: the asset key when a newer index holds it in a release pack, otherwise null.
 * Only paths the held index lists cause a reload.
 */
export const movedKey = (path: string, err: unknown, from: AssetIO = assetIO): Promise<string | null> =>
  (isGone(err) ? finders.get(from === assetIO ? io : from)?.(path) : undefined) ?? Promise.resolve(null);

let state = createState();
let io = createIO(state);

/** Shared asset access. Paths are relative to /__cursor/assets/. Packed entries are '<pack>.pack.bin/<entry>'. */
export const assetIO: AssetIO = {
  read: (p) => io.read(p), json: (p) => io.json(p), readRange: (p, s, n) => io.readRange(p, s, n), text: (p) => io.text(p),
  has: (p) => io.has(p), list: (p) => io.list(p), tryRead: (p) => io.tryRead(p), tryJson: (p) => io.tryJson(p),
  index: () => io.index(), peek: (p) => io.peek(p), pack: (p, o) => io.pack(p, o), mount: (p, pre, o) => io.mount(p, pre, o),
  unmount: (p) => io.unmount(p),
};
/** Replace the backing store (Node, tests). Loose paths go straight to `read`; pack addresses work with any reader. */
export function setAssetReader(read: Reader, opts?: ReaderOptions) { state = createState(read, opts); io = createIO(state); }
/**
 * For workers handed the absolute URL of the asset root. In a browser the shared transport, which follows
 * release packs, serves that root. Anywhere else `read` takes over.
 */
export function setWorkerReader(base: string, read: Reader) {
  if (canIndex() && !state.custom && base === assetRoot()) return;
  setAssetReader(read);
}
/** Independent instance, e.g. for tools. */
export function createAssetIO(read: Reader, opts?: ReaderOptions): AssetIO { return createIO(createState(read, opts)); }
/** The shared index if it has already arrived. Never waits. */
export const loadedIndex = (): AssetIndex | null => state.idx;
/** True when the index could not be downloaded, as opposed to being absent. */
export const indexFailed = () => !!state.failedAt;
/** True when a custom reader is installed. */
export const hasCustomReader = () => state.custom;
/** Independent production-style transport over fetch. */
export const createFetchIO = (): AssetIO => createIO(createState(undefined, { index: () => fetchIndex() }));

/** Path under the asset root for a same-origin asset URL, or null. */
function assetPathOf(url: string): string | null {
  if (url.startsWith('/__cursor/assets/')) return url;
  if (!/^https?:/.test(url)) return null;
  const root = assetRoot();
  return url.startsWith(root) ? url.slice(root.length) : null;
}
const mayPack = () => !state.custom && (!state.loaded || state.mapped.size > 0 || !!state.idx);
const packedResponse = async (k: string) => new Response(await assetIO.read(k), { headers: { 'content-type': mime(k) } });

/** Set only by the phone version: swaps an asset URL for its lighter copy. */
export const assetUrlRemap: { fn: ((url: string) => string) | null } = { fn: null };

/** Drop-in for `fetch(url)` that serves files inside release packs. Anything else goes to plain fetch. */
export function fetchAssetUrl(url: string): Promise<Response> {
  if (assetUrlRemap.fn) url = assetUrlRemap.fn(url);
  const p = mayPack() ? assetPathOf(url) : null;
  if (!p) return fetch(url);
  return packedKey(p).then(async (k) => {
    if (k) return packedResponse(k);
    const r = await fetch(url);
    const status = r.ok && (r.headers.get('content-type') ?? '').includes('text/html') ? 404 : r.status;
    if (!goneStatus(status)) return r;
    const now = await movedKey(p, { status });
    if (!now) return r;
    const moved = await packedResponse(now);
    r.body?.cancel().catch(() => {});
    return moved;
  });
}

const imageUrls = new Map<string, string>(), imaging = new Map<string, Promise<string>>();
const blobUrl = async (url: string, k: string) => {
  const b = await assetIO.read(k);
  let u = imageUrls.get(url);
  if (!u) imageUrls.set(url, (u = URL.createObjectURL(new Blob([b], { type: mime(k) }))));
  return u;
};
/** A blob URL for an image that failed to load from `url` because a release moved it, or null. */
async function movedImage(url: string): Promise<string | null> {
  const p = mayPack() ? assetPathOf(url) : null;
  if (!p) return null;
  try {
    const k = await movedKey(p, { status: 404 });
    return k ? await blobUrl(url, k) : null;
  } catch { return null; }
}
/**
 * A URL an <img> can show: a blob URL for a packed file, otherwise `url` itself. Kept for the session.
 * Given `img`, it also loads and decodes the image there, follows a file that a release has moved since,
 * and rejects when the image cannot be shown.
 */
export function assetImageUrl(url: string, img?: HTMLImageElement): Promise<string> {
  if (assetUrlRemap.fn) url = assetUrlRemap.fn(url);
  if (img) return assetImageUrl(url).then(async (u) => {
    img.src = u;
    try { await img.decode(); return u; } catch (e) {
      const now = u === url ? await movedImage(url) : null;
      if (!now) throw e;
      img.src = now;
      await img.decode();
      return now;
    }
  });
  const hit = imageUrls.get(url);
  if (hit) return Promise.resolve(hit);
  const p = mayPack() ? assetPathOf(url) : null;
  if (!p) return Promise.resolve(url);
  let pr = imaging.get(url);
  if (!pr) {
    pr = packedKey(p).then((k) => (k ? blobUrl(url, k) : url)).catch(() => url).finally(() => imaging.delete(url));
    imaging.set(url, pr);
  }
  return pr;
}
const resolved = new Map<string, string>();
/**
 * Prepare blob URLs for the packed files under `prefix`, so that `readyAssetUrl` can hand them out
 * synchronously, for example inside markup. Does nothing when none of them is packed.
 */
export async function prepareAssetUrls(prefix: string): Promise<void> {
  if (!mayPack()) return;
  const st = state;
  await io.index();
  const pre = key(prefix);
  await Promise.all([...st.mapped.keys()].filter((k) => k.startsWith(pre)).map(async (k) => {
    try { resolved.set(k, await blobUrl('/__cursor/assets/' + k, k)); } catch { /* the plain URL remains */ }
  }));
}
/** The URL prepared for `url`, or `url` itself. */
export function readyAssetUrl(url: string): string {
  if (assetUrlRemap.fn) url = assetUrlRemap.fn(url);
  if (!resolved.size) return url;
  const p = assetPathOf(url);
  return (p && resolved.get(key(p))) || url;
}

const watched = new WeakMap<Element, string>();
/** Hold back the error of a listed image while checking whether a release moved it. */
function watchImage(img: Element, url: string) {
  const p = assetPathOf(url);
  if (!p || !state.idx || !Object.prototype.hasOwnProperty.call(state.idx.files, key(p)) || !img.addEventListener) return;
  const armed = watched.has(img);
  watched.set(img, url);
  if (armed) return;
  let passing = false;
  img.addEventListener('error', (e) => {
    const at = watched.get(img);
    if (passing || !at || img.getAttribute('src') !== at) return;
    watched.set(img, '');
    e.stopImmediatePropagation();
    void movedImage(at).then((u) => {
      if (img.getAttribute('src') !== at) return;
      if (u) { img.setAttribute('src', u); return; }
      passing = true;
      try { img.dispatchEvent(new Event('error')); } finally { passing = false; }
    });
  }, { capture: true });
}
/** Point an <img> at `url`, resolving packed files first. */
export function setImageSrc(img: Element, url: string) {
  if (assetUrlRemap.fn) url = assetUrlRemap.fn(url);
  const hit = imageUrls.get(url);
  if (hit || !mayPack() || !assetPathOf(url) || (state.loaded && !state.mapped.has(key(assetPathOf(url)!)))) {
    if (!hit && mayPack()) watchImage(img, url);
    img.setAttribute('src', hit ?? url); return;
  }
  void assetImageUrl(url).then((u) => { if (u === url) watchImage(img, url); img.setAttribute('src', u); });
}

// Start early on a page, since every read waits for the index.
if (typeof document !== 'undefined' && !state.loaded) void io.index();
