/** Resolves, shares and reference-counts phone textures. */
import * as THREE from 'three';
import { assetKey, isNotFound, type AssetIndex } from '../../core/assets-io';
import { PHONE_BUDGET } from '../budget';
import { ktxHeader } from './formats';
import { texInfo } from './loader';
import { findRemap } from './remap';

export interface TexOpts { srgb?: boolean; repeat?: boolean; flipY?: boolean; maxSize?: number; anisotropy?: number; keepCpu?: boolean }

export interface TexBackend {
  index(): Promise<AssetIndex | null>;
  read(path: string): Promise<ArrayBuffer>;
  ktx(buf: ArrayBuffer, max: number): Promise<THREE.Texture>;
  image(buf: ArrayBuffer, path: string, max: number, flipY: boolean, srgb: boolean): Promise<THREE.Texture>;
  array?(bufs: ArrayBuffer[], max: number): Promise<THREE.Texture>;
  upload(t: THREE.Texture, free: boolean): void;
}

const IMAGE = /\.(png|jpe?g|webp|avif)$/i;
const ANY = /\.(png|jpe?g|webp|avif|ktx2)$/i;
const listed = (idx: AssetIndex, k: string) => Object.prototype.hasOwnProperty.call(idx.files, k);
const external = (p: string) => /^(https?:|data:|blob:)/.test(p);

/** Candidate files for `path`, best first. */
export function candidates(path: string, idx: AssetIndex | null): string[] {
  if (external(path) || !ANY.test(path)) return [path];
  const stem = path.replace(ANY, ''), ktx = `${stem}.ktx2`;
  const others = [path, ...['webp', 'png', 'jpg', 'jpeg'].map((e) => `${stem}.${e}`)].filter((p, i, a) => IMAGE.test(p) && a.indexOf(p) === i);
  if (idx) {
    if (listed(idx, ktx)) return [ktx];
    const hit = others.find((p) => listed(idx, p));
    if (hit) return [hit];
    // The index may predate the files.
    return path === ktx ? [ktx] : [path, ktx];
  }
  return path === ktx ? [ktx] : [ktx, path];
}

export async function readTexture(path: string, io: Pick<TexBackend, 'index' | 'read'>): Promise<{ file: string; buf: ArrayBuffer }> {
  const idx = external(path) ? null : await io.index().catch(() => null);
  const list = candidates(path, idx);
  let first: unknown;
  for (const file of list) {
    try {
      const buf = await io.read(file);
      // Some hosts answer a missing file with a page.
      if (list.length > 1 && file.endsWith('.ktx2') && !ktxHeader(buf)) continue;
      return { file, buf };
    } catch (e) {
      first ??= e;
      if (!isNotFound(e) && (e as any)?.status !== 403) throw e;
    }
  }
  throw first ?? new Error(`texture not found: ${path}`);
}

/** The source image beside a .ktx2 that could not be used, if it was shipped. */
async function fallbackImage(path: string, file: string, io: Pick<TexBackend, 'index' | 'read'>) {
  if (external(path)) return null;
  const idx = await io.index().catch(() => null), stem = file.replace(ANY, '');
  const list = idx ? ['webp', 'png', 'jpg', 'jpeg'].map((e) => `${stem}.${e}`).filter((p) => listed(idx, p)) : IMAGE.test(path) ? [path] : [];
  for (const f of list) { try { return { file: f, buf: await io.read(f) }; } catch { /* next */ } }
  return null;
}

/** Flip through the UV transform, leaving `repeat` and `offset` free for the caller. */
export function flipUv(t: THREE.Texture) {
  t.updateMatrix = function (this: THREE.Texture) {
    const m = this.matrix.setUvTransform(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y).elements;
    m[1] = -m[1]; m[4] = -m[4]; m[7] = 1 - m[7];
  };
  t.updateMatrix();
  t.clone = function (this: THREE.Texture) { const c = THREE.Texture.prototype.clone.call(this) as THREE.Texture; flipUv(c); return c as any; };
}

const FIXED = ['internalFormat', 'format', 'type', 'generateMipmaps', 'mipmapsAutoUpdate', 'premultiplyAlpha', 'unpackAlignment'];
const SAMPLER = ['wrapS', 'wrapT', 'wrapR', 'magFilter', 'minFilter', 'anisotropy', 'colorSpace'];
let warned = false;
const warnOnce = (t: THREE.Texture, k: string) => { if (!warned) { warned = true; console.warn(`[phone-tex] ${k} of ${t.name} is fixed after loading; pass it in the phoneTexture options or use keepCpu`); } };

/**
 * With the CPU copy gone, three would allocate an empty texture when a sampler setting changes.
 * Such changes are held back until `refill` has decoded the pixels again.
 */
export function guardFreed(t: THREE.Texture, refill: () => Promise<THREE.Texture>, upload: (t: THREE.Texture) => void, alive: () => boolean) {
  const a = t as any;
  for (const k of [...FIXED, 'flipY']) {
    const v = a[k];
    Object.defineProperty(t, k, { configurable: true, enumerable: true, get: () => v, set: (n) => { if (n !== v) warnOnce(t, k); } });
  }
  let busy = false;
  const refresh = async () => {
    if (busy) return;
    busy = true;
    try {
      await null;
      const fresh = await refill();
      if (!alive()) { (fresh.image as any)?.close?.(); return; }
      a.mipmaps = fresh.mipmaps;
      t.source.data = fresh.source.data;
      t.source.dataReady = true;
      a.version++; t.source.needsUpdate = true;
      upload(t);
    } catch (e) { console.warn(`[phone-tex] could not reload ${t.name}`, e); } finally { busy = false; }
  };
  for (const k of SAMPLER) {
    let v = a[k];
    Object.defineProperty(t, k, { configurable: true, enumerable: true, get: () => v, set: (n) => { if (n === v) return; v = n; void refresh(); } });
  }
  // Nothing can be re-sent from a freed texture.
  Object.defineProperty(t, 'needsUpdate', { configurable: true, set: () => {} });
}

interface Entry { key: string; file: string; refs: number; promise: Promise<THREE.Texture>; tex: THREE.Texture | null; download: number }

export class PhoneTexCache {
  private entries = new Map<string, Entry>();
  /** References per requested path, newest last. */
  private held = new Map<string, Entry[]>();
  loaded = 0; failed = 0; released = 0; downloaded = 0; peak = 0;

  constructor(private b: TexBackend) {}

  load(path: string, o: TexOpts = {}): Promise<THREE.Texture> {
    const asked = external(path) ? path : assetKey(path);
    const remap = external(path) ? null : findRemap(asked);
    const src = remap?.to ?? asked;
    const srgb = o.srgb ?? true, flipY = !!o.flipY;
    const max = Math.min(o.maxSize ?? remap?.maxSize ?? PHONE_BUDGET.texture.atlas, PHONE_BUDGET.texture.atlas);
    return this.hold(asked, src, src.replace(ANY, ''), o, max, async (made) => {
      const count = (r: { file: string; buf: ArrayBuffer }) => { made.file = r.file; made.download += r.buf.byteLength; this.downloaded += r.buf.byteLength; return r; };
      let { file, buf } = count(await readTexture(src, this.b));
      let ktx = !!ktxHeader(buf), t: THREE.Texture;
      const decode = (b: ArrayBuffer) => (ktx ? this.b.ktx(b, max) : this.b.image(b, file, max, flipY, srgb));
      try { t = await decode(buf); } catch (err) {
        const alt = ktx ? await fallbackImage(src, file, this.b) : null;
        if (!alt) throw err;
        console.warn(`[phone-tex] ${file}: ${String((err as Error)?.message ?? err)}; using ${alt.file}`);
        ({ file, buf } = count(alt)); ktx = false;
        t = await decode(buf);
      }
      if (ktx && flipY) flipUv(t);
      return { t, again: async () => decode(await this.b.read(file)) };
    });
  }

  /** One array texture from equally sized .ktx2 layers. Released under `name`. */
  loadArray(name: string, paths: string[], o: TexOpts = {}): Promise<THREE.Texture> {
    const max = Math.min(o.maxSize ?? PHONE_BUDGET.texture.max, PHONE_BUDGET.texture.atlas);
    return this.hold(name, name, `array:${paths.join(',')}`, { ...o, flipY: false }, max, async (made) => {
      if (!this.b.array) throw new Error('texture arrays are unavailable');
      const build = async () => {
        const rs = await Promise.all(paths.map((p) => readTexture(findRemap(p)?.to ?? assetKey(p), this.b)));
        for (const r of rs) { made.download += r.buf.byteLength; this.downloaded += r.buf.byteLength; }
        return this.b.array!(rs.map((r) => r.buf), max);
      };
      return { t: await build(), again: build };
    });
  }

  private hold(asked: string, src: string, id: string, o: TexOpts, max: number, make: (e: Entry) => Promise<{ t: THREE.Texture; again: () => Promise<THREE.Texture> }>): Promise<THREE.Texture> {
    const srgb = o.srgb ?? true, repeat = !!o.repeat, flipY = !!o.flipY;
    const aniso = o.anisotropy ?? (repeat ? 4 : 1);
    const key = `${id}|${+srgb}${+repeat}${+flipY}|${max}|${aniso}|${o.keepCpu ? 1 : 0}`;
    let e = this.entries.get(key);
    if (!e) {
      const made: Entry = (e = { key, file: src, refs: 0, promise: null!, tex: null, download: 0 });
      this.entries.set(key, made);
      made.promise = (async () => {
        const { t, again } = await make(made);
        t.name = made.file;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        made.tex = t;
        if (made.refs > 0) {
          this.b.upload(t, !o.keepCpu);
          if (!t.source.dataReady) guardFreed(t, again, (x) => this.b.upload(x, true), () => made.tex === t);
        }
        this.loaded++;
        this.peak = Math.max(this.peak, this.bytes());
        return t;
      })();
      made.promise.catch(() => {
        this.failed++;
        if (this.entries.get(key) === made) this.entries.delete(key);
        for (const [p, l] of this.held) { const rest = l.filter((x) => x !== made); if (rest.length) this.held.set(p, rest); else this.held.delete(p); }
      });
    }
    e.refs++;
    const l = this.held.get(asked);
    if (l) l.push(e); else this.held.set(asked, [e]);
    return e.promise;
  }

  release(path: string): boolean {
    const asked = external(path) ? path : assetKey(path), l = this.held.get(asked), e = l?.pop();
    if (!l || !e) return false;
    if (!l.length) this.held.delete(asked);
    if (--e.refs > 0) return true;
    this.drop(e);
    return true;
  }

  private drop(e: Entry) {
    if (this.entries.get(e.key) === e) this.entries.delete(e.key);
    e.refs = 0;
    this.released++;
    const free = (t: THREE.Texture) => { t.dispose(); (t.image as any)?.close?.(); e.tex = null; };
    if (e.tex) free(e.tex); else e.promise.then(free, () => {});
  }

  clear() {
    for (const e of [...this.entries.values()]) this.drop(e);
    this.held.clear();
  }

  bytes() { let n = 0; for (const e of this.entries.values()) if (e.tex) n += texInfo(e.tex)?.bytes ?? 0; return n; }

  list() {
    return [...this.entries.values()].filter((e) => e.tex).map((e) => {
      const i = texInfo(e.tex!);
      return { path: e.file, refs: e.refs, format: i?.format ?? '?', codec: i?.codec ?? '?', width: i?.width ?? 0, height: i?.height ?? 0, bytes: i?.bytes ?? 0, freed: i?.freed ?? 0, download: e.download };
    });
  }
  get pending() { let n = 0; for (const e of this.entries.values()) if (!e.tex) n++; return n; }
}
