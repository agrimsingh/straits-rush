// Replaces large static landmark textures with block-compressed copies made in a worker.
import * as THREE from 'three';
import { findUber, uberRecipe } from '../material';
import type { Packed } from './bc';
import type { PackJob } from './pack.worker';

/** Smaller textures are left alone. */
const MIN_TEXELS = 512 * 512;
const IDLE_MS = 5000;

export const packStats = { textures: 0, savedBytes: 0, pending: 0, failed: 0, rawBytes: 0 };

/**
 * How textures still waiting for compression are counted. BC1 takes 1/8 of the raw size and BC3 1/4; the
 * estimate starts between them and follows what earlier textures came to. The allowance is withdrawn when
 * compression keeps failing or stalls, and `maxCredit` caps the bytes left out in total.
 */
export const CREDIT = { ratio: 0.2, minRatio: 0.125, maxRatio: 0.25, learnAfter: 32 * 1048576, maxFails: 3, stallMs: 20000, maxCredit: 640 * 1048576 };
let credit = false, opened = false, fails = 0, moved = 0;
const clock = () => performance.now();

interface Slot { get(): THREE.Texture | null; set(t: THREE.Texture): void }
interface Entry { done: Promise<THREE.Texture | null>; out?: THREE.Texture | null }
/** The same entries by texture source, which is what memory counts are keyed on. */
const bySource = new WeakMap<object, Entry>();

let renderer: THREE.WebGLRenderer | null = null;
let wait = false;
const entries = new Map<THREE.Texture, Entry>();
let worker: Worker | null = null, n = 0, idle: ReturnType<typeof setTimeout> | undefined;
const jobs = new Map<number, { ok(p: Packed): void; no(e: Error): void }>();

/** Extension uniforms of a kit material, including its baked copies. */
export function extUniforms(m: THREE.Material): Record<string, THREE.IUniform> | undefined {
  const base = uberRecipe(m) ? m : m.name.startsWith('landmark-') ? findUber(m.name.slice(9)) : undefined;
  return base ? uberRecipe(base)?.[2]?.uniforms : undefined;
}

export function textureBytes(t: THREE.Texture): number {
  if ((t as THREE.CompressedTexture).isCompressedTexture) return (t.mipmaps as unknown as { data?: Uint8Array }[]).reduce((s, m) => s + (m.data?.byteLength ?? 0), 0);
  const img = t.image as { width?: number; height?: number; data?: ArrayBufferView } | null;
  return img ? (img.data?.byteLength ?? (img.width ?? 0) * (img.height ?? 0) * 4) * (t.generateMipmaps ? 4 / 3 : 1) : 0;
}

/** Share of its raw size a waiting texture is expected to take once compressed. */
export function expectedRatio(raw = packStats.rawBytes, saved = packStats.savedBytes) {
  return raw < CREDIT.learnAfter ? CREDIT.ratio : Math.min(CREDIT.maxRatio, Math.max(CREDIT.minRatio, 1 - saved / raw));
}

/** Whether waiting textures may be counted at their expected size. */
export function creditOpen(now = clock()) {
  return credit && fails < CREDIT.maxFails && !(opened && packStats.pending > 0 && now - moved > CREDIT.stallMs);
}

/**
 * Bytes to take off a texture counted at `bytes` while its source was uncompressed. A texture that failed,
 * or one waiting on a compressor that looks broken, keeps its full size.
 */
export function packCredit(src: object, bytes: number, open = creditOpen()): number {
  if (!credit) return 0;
  const e = bySource.get(src);
  if (!e || e.out === null) return 0;
  const want = e.out ? textureBytes(e.out) : open ? bytes * expectedRatio() : bytes;
  return Math.max(0, bytes - want);
}

let gate: Promise<void> = Promise.resolve();
let track: ((p: Promise<unknown>) => void) | null = null;
const open = new Set<Promise<unknown>>();
let chain: Promise<unknown> = Promise.resolve();

/** `after` delays the work, so that it stays out of the way of loading. `track` hears of jobs once they may run. */
export function setTexPack(r: THREE.WebGLRenderer | null, o: { wait?: boolean; after?: Promise<void>; track?: (p: Promise<unknown>) => void; credit?: boolean } = {}) {
  gate = o.after ?? Promise.resolve();
  track = null;
  credit = false; opened = false; fails = 0;
  const mine = gate;
  void mine.then(() => { if (gate === mine) { opened = true; moved = clock(); } });
  if (o.track) void gate.then(() => { track = o.track!; for (const p of open) track(p); });
  const ok = !!r && !!(r as any).isWebGLRenderer && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
    && r.extensions.has('WEBGL_compressed_texture_s3tc') && r.extensions.has('WEBGL_compressed_texture_s3tc_srgb');
  renderer = ok ? r : null; wait = !!o.wait;
  credit = ok && !wait && !!o.credit;
}

function eligible(t: any): boolean {
  const img = t?.image;
  if (!t?.isTexture || !img || t.isCompressedTexture || t.isRenderTargetTexture || t.isDataArrayTexture || t.isData3DTexture || t.isCubeTexture) return false;
  if (t.userData?.keepRaw || t.userData?.shared || t.premultiplyAlpha || t.internalFormat || t.mipmaps?.length) return false;
  if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || !t.generateMipmaps || t.minFilter !== THREE.LinearMipmapLinearFilter) return false;
  if (img.width * img.height < MIN_TEXELS || img.width % 4 || img.height % 4) return false;
  if (t.isDataTexture) return img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray;
  return !!t.isCanvasTexture || (!t.flipY && typeof VideoFrame !== 'undefined' && typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap);
}

function stop(why: string) {
  worker?.terminate(); worker = null;
  if (jobs.size) fails = CREDIT.maxFails;
  for (const j of jobs.values()) j.no(new Error(why));
  jobs.clear();
}

async function run(t: any): Promise<Packed> {
  const img = t.image, job: PackJob = { n: ++n, w: img.width, h: img.height, srgb: THREE.ColorManagement.getTransfer(t.colorSpace) === THREE.SRGBTransfer, flip: !!t.flipY };
  const move: Transferable[] = [];
  if (t.isDataTexture) job.data = img.data;
  else {
    job.image = await createImageBitmap(img, t.isCanvasTexture ? undefined : { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    job.exact = !t.isCanvasTexture;
    move.push(job.image);
  }
  clearTimeout(idle);
  if (!worker) {
    worker = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const j = jobs.get(e.data.n); jobs.delete(e.data.n);
      if (e.data.packed) j?.ok(e.data.packed); else j?.no(new Error(e.data.error));
      if (!jobs.size) idle = setTimeout(() => stop('idle'), IDLE_MS);
    };
    worker.onerror = (e) => stop(e.message || 'worker failed');
  }
  return new Promise((ok, no) => { jobs.set(job.n, { ok, no }); worker!.postMessage(job, move); });
}

let shedding = false;
/** True while an original's GPU copy is dropped in favour of its compressed one. */
export const isShedding = () => shedding;

export function compressedCopy(t: THREE.Texture, p: Packed): THREE.CompressedTexture {
  const { width, height } = p.mips[0];
  const c = new THREE.CompressedTexture(p.mips as any, width, height, p.alpha ? THREE.RGBA_S3TC_DXT5_Format : THREE.RGB_S3TC_DXT1_Format, THREE.UnsignedByteType,
    t.mapping as THREE.Mapping, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace);
  c.name = t.name; c.channel = t.channel; c.flipY = false; c.generateMipmaps = false;
  c.offset.copy(t.offset); c.repeat.copy(t.repeat); c.center.copy(t.center); c.rotation = t.rotation;
  c.needsUpdate = true;
  // Whoever frees the original frees the copy.
  t.addEventListener('dispose', () => { if (!shedding) c.dispose(); });
  return c;
}

function entry(t: THREE.Texture): Entry {
  let e = entries.get(t);
  if (e) return e;
  const version = t.version, made: Entry = (e = { done: null! });
  if (!packStats.pending) moved = clock();
  packStats.pending++;
  // One at a time keeps a single copy of the pixels in flight.
  const job = chain.then(() => gate).then(() => run(t));
  chain = job.catch(() => undefined);
  made.done = job.then((p) => {
    if (t.version !== version) return (made.out = null);
    const c = compressedCopy(t, p);
    renderer?.initTexture(c);
    packStats.textures++; packStats.rawBytes += textureBytes(t); packStats.savedBytes += textureBytes(t) - textureBytes(c);
    fails = 0;
    return (made.out = c);
  }, (err) => { packStats.failed++; fails++; console.warn('[landmark] texture left uncompressed', err?.message ?? err); return (made.out = null); })
    .finally(() => { packStats.pending--; moved = clock(); open.delete(made.done); });
  open.add(made.done); track?.(made.done);
  entries.set(t, made); bySource.set(t.source, made);
  return made;
}

function slots(root: THREE.Object3D): Slot[] {
  const out: Slot[] = [], seen = new Set<unknown>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || Array.isArray(m) || seen.has(m) || m.userData.lmAsset) return;
    seen.add(m);
    const u = extUniforms(m);
    if (u) for (const k in u) {
      const s = u[k];
      if (s.value?.isTexture && !seen.has(s)) { seen.add(s); out.push({ get: () => s.value, set: (t) => { s.value = t; } }); }
    }
    for (const k of ['map', 'emissiveMap'] as const) if (m[k]) out.push({ get: () => m[k], set: (t) => { m[k] = t; } });
  });
  return out;
}

/** Start compressing the textures under `root`. Returns a promise only when the caller must wait. */
export function packTextures(root: THREE.Object3D, after?: () => void): Promise<void> | void {
  if (!renderer) return;
  const later: Promise<void>[] = [];
  for (const s of slots(root)) {
    const t = s.get();
    if (!t || !(entries.has(t) || eligible(t))) continue;
    const e = entry(t);
    const swap = (c: THREE.Texture | null | undefined) => { if (c && s.get() === t) { s.set(c); shedding = true; t.dispose(); shedding = false; } };
    if (e.out !== undefined) swap(e.out); else later.push(e.done.then(swap));
  }
  if (!later.length) return;
  const all = Promise.all(later).then(() => after?.());
  if (wait) return all;
}
