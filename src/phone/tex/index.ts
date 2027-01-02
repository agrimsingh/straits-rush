/** The one way phone code loads textures. */
import type * as THREE from 'three';
import { assetIO, fetchAsset } from '../../core/assets-io';
import type { WorldContext } from '../../core/world-types';
import { PhoneTexCache } from './cache';
import { desktopStats, desktopTextures } from './desktop';
import { preferredFamily, type TexCaps, type TexFamily } from './formats';
import { guardLog, guardStats } from './guard';
import { decodeFallback } from './image';
import { sharedLoader, uploadAndFree } from './loader';
import { remapHits } from './remap';

export { registerPhoneRemap, type RemapFn, type RemapTable, type RemapTarget } from './remap';

export interface PhoneTexOptions {
  /** Colour data. Default true. Pass false for masks and normals. */
  srgb?: boolean;
  /** Repeat wrapping. Default false (clamped). */
  repeat?: boolean;
  /** Flip rows on load. Default false, matching glTF and KTX2. Compressed textures flip through their UV transform. */
  flipY?: boolean;
  /** Longest edge wanted. Default and ceiling 2048; compressed textures skip the mips above it. */
  maxSize?: number;
  /** Anisotropic filtering. Default 4 for repeating textures, otherwise 1. */
  anisotropy?: number;
  /** Keep the CPU copy, for textures whose sampler settings or pixels change after loading. */
  keepCpu?: boolean;
}

type Ctx = Pick<WorldContext, 'assets' | 'renderer'>;

interface Bucket { count: number; bytes: number }
export interface PhoneTexStats {
  /** Textures held through phoneTexture. */
  count: number;
  /** GPU bytes of those textures. */
  bytes: number;
  formats: Record<string, Bucket>;
  /** etc1s, uastc, raw (uncompressed or pre-compressed KTX2) or image (no .ktx2 found). */
  codecs: Record<string, Bucket>;
  peakBytes: number;
  /** CPU bytes let go after upload. */
  freedBytes: number;
  downloadBytes: number;
  pending: number;
  loaded: number;
  failed: number;
  released: number;
  preferred: TexFamily;
  caps: TexCaps;
  workers: number;
  workersStarted: number;
  /** Textures ctx.assets loaded through the same loader. */
  desktop: { count: number; bytes: number; formats: Record<string, Bucket>; downloadBytes: number };
  guard: { cap: number; capped: number; savedBytes: number; decoded: number; seen: number; log: string[] };
  remaps: number;
}

export interface PhoneTexService {
  load(path: string, o?: PhoneTexOptions): Promise<THREE.Texture>;
  array(name: string, paths: string[], o?: PhoneTexOptions): Promise<THREE.Texture>;
  release(path: string): void;
  stats(): PhoneTexStats;
  list(): ReturnType<PhoneTexCache['list']>;
  /** Free every texture held through phoneTexture. */
  clear(): void;
}

declare module '../../core/world-types' {
  interface ServiceMap { phoneTex: PhoneTexService }
}

const caches = new Map<unknown, PhoneTexCache>();
const real = (ctx: Ctx) => typeof (ctx.assets as any)?.acquire === 'function';

function cacheFor(ctx: Ctx): PhoneTexCache {
  let c = caches.get(ctx.renderer);
  if (!c) {
    const r = ctx.renderer, loader = sharedLoader(r);
    c = new PhoneTexCache({
      index: () => assetIO.index(),
      read: async (p) => (/^(https?:|data:|blob:)/.test(p) ? (await fetchAsset(p)).buf : assetIO.read(p)),
      ktx: (b, max) => loader.parse(b, max),
      array: (b, max) => loader.parseArray(b, max),
      image: decodeFallback,
      upload: (t, free) => { uploadAndFree(r, t, free); },
    });
    caches.set(r, c);
  }
  return c;
}

/**
 * Load a texture from a path under /__cursor/assets/, e.g. 'phone/city/facades.webp'.
 * Callers name the source image (.webp, .png, .jpg) or a .ktx2. When a compressed sibling exists
 * (same path ending .ktx2) it is used and reaches the GPU as ASTC or ETC2.
 * The result is shared per path: release it with `releasePhoneTexture`.
 */
export function phoneTexture(ctx: Ctx, path: string, o: PhoneTexOptions = {}): Promise<THREE.Texture> {
  if (!real(ctx)) return ctx.assets.texture(path, { srgb: o.srgb ?? true, repeat: !!o.repeat, flipY: !!o.flipY });
  return cacheFor(ctx).load(path, o);
}

/** Drop one reference. The texture is freed with the last one. */
export function releasePhoneTexture(ctx: Ctx, path: string): void {
  if (!real(ctx)) { ctx.assets.release(path); return; }
  caches.get(ctx.renderer)?.release(path);
}

/**
 * Stack equally sized .ktx2 textures into one CompressedArrayTexture (sampler2DArray in GLSL), so many
 * surfaces share a draw call. Layers default to at most 512 px. Release with `releasePhoneTexture(ctx, name)`.
 * A single .ktx2 baked with the encoder's `--array` loads through `phoneTexture`.
 */
export function phoneTextureArray(ctx: Ctx, name: string, paths: string[], o: PhoneTexOptions = {}): Promise<THREE.Texture> {
  if (!real(ctx)) return Promise.reject(new Error('texture arrays need the real asset loader'));
  return cacheFor(ctx).loadArray(name, paths, o);
}

/** Textures released together, e.g. everything one race loaded. */
export function phoneTextureScope(ctx: Ctx) {
  const held = new Set<{ k: string }>();
  let open = true;
  const keep = (k: string, p: Promise<THREE.Texture>) => {
    const h = { k };
    if (open) held.add(h); else p.then(() => releasePhoneTexture(ctx, k), () => {});
    p.catch(() => held.delete(h));
    return p;
  };
  return {
    load: (path: string, o?: PhoneTexOptions) => keep(path, phoneTexture(ctx, path, o)),
    array: (name: string, paths: string[], o?: PhoneTexOptions) => keep(name, phoneTextureArray(ctx, name, paths, o)),
    dispose() { open = false; for (const h of held) releasePhoneTexture(ctx, h.k); held.clear(); },
  };
}

/** Exempt a texture made in code from the size cap on kept desktop textures. */
export function keepTextureSize<T extends THREE.Texture>(t: T): T { t.userData.keepSize = true; return t; }

const add = (m: Record<string, Bucket>, k: string, bytes: number) => { const b = (m[k] ??= { count: 0, bytes: 0 }); b.count++; b.bytes += bytes; };

export function phoneTexStats(): PhoneTexStats {
  const l = sharedLoader();
  const s: PhoneTexStats = {
    count: 0, bytes: 0, formats: {}, codecs: {}, peakBytes: 0, freedBytes: 0, downloadBytes: 0, pending: 0, loaded: 0, failed: 0, released: 0,
    preferred: preferredFamily(l.choice), caps: { ...l.choice.caps }, workers: l.pool.workers, workersStarted: l.pool.started,
    desktop: { count: 0, bytes: 0, formats: {}, downloadBytes: desktopStats.downloaded }, guard: { ...guardStats, decoded: guardStats.decoded + l.decoded, log: [...guardLog] }, remaps: remapHits,
  };
  for (const c of caches.values()) {
    for (const t of c.list()) { s.count++; s.bytes += t.bytes; s.freedBytes += t.freed; add(s.formats, t.format, t.bytes); add(s.codecs, t.codec, t.bytes); }
    s.peakBytes += c.peak; s.downloadBytes += c.downloaded; s.pending += c.pending; s.loaded += c.loaded; s.failed += c.failed; s.released += c.released;
  }
  for (const t of desktopTextures()) { s.desktop.count++; s.desktop.bytes += t.bytes; add(s.desktop.formats, t.format, t.bytes); }
  return s;
}

export function phoneTexService(ctx: Ctx): PhoneTexService {
  const c = cacheFor(ctx);
  return { load: (p, o) => c.load(p, o), array: (n, ps, o) => c.loadArray(n, ps, o), release: (p) => { c.release(p); }, stats: phoneTexStats, list: () => c.list(), clear: () => c.clear() };
}
