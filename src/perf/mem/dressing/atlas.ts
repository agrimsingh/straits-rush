// Compresses fixed atlases as they load, so their raw pixels never sit on the main thread or the GPU.
// Only where the texture packer would compress them later anyway; otherwise callers load as before.
import * as THREE from 'three';
import { canRelease } from '../../../core/releaseCopy';
import type { WorldContext } from '../../../core/world-types';
import { gpuMemOn } from '../../gpumem/flags';
import { checkUpload, clearErrors, packedFormat, plainUnpack } from '../../gpumem/pace';
import { ruleFor } from '../../gpumem/rules';
import type { AtlasJob, AtlasResult } from './atlas.worker';
import type { LayerRule } from './layers';
import { dressingSave, dressingStats, noteFreed } from './stats';
import { dropAfterUpload } from './textures';

type Ctx = Pick<WorldContext, 'renderer' | 'quality' | 'params' | 'sandbox' | 'inCity'>;
type Distributive<T> = T extends unknown ? Omit<T, 'rule'> : never;
export type AtlasSource = Distributive<AtlasJob>;

const TIMEOUT_MS = 60000;

/** The rule the packer would apply to this texture, when compressing it up front is allowed. */
export function earlyRule(ctx: Ctx | undefined, key: string, mat: string): (LayerRule & { final: boolean }) | null {
  if (!ctx || !dressingSave() || !gpuMemOn('tex') || ctx.sandbox || !ctx.inCity || !(ctx.quality.level < 2)) return null;
  if (ctx.params.only || ctx.params.without?.has('perf-gpu-mem')) return null;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  const r = ctx.renderer;
  if (!(r as { isWebGLRenderer?: boolean })?.isWebGLRenderer) return null;
  if (!r.extensions.has('WEBGL_compressed_texture_s3tc') || !r.extensions.has('WEBGL_compressed_texture_s3tc_srgb')) return null;
  const rule = ruleFor(key, mat, new THREE.Texture());
  if (!rule || !(rule.drop || (rule.final && canRelease()))) return null;
  return { minDb: rule.minDb, mask: rule.mask, opaque: rule.opaque, final: !!rule.final };
}

let worker: Worker | null = null, chain: Promise<unknown> = Promise.resolve(), waiting = 0;

function send(job: AtlasJob): Promise<AtlasResult> {
  const w = (worker ??= new Worker(new URL('./atlas.worker.ts', import.meta.url), { type: 'module' }));
  return new Promise<AtlasResult>((ok, no) => {
    const fail = (e: string) => { clearTimeout(timer); w.terminate(); if (worker === w) worker = null; no(new Error(e)); };
    const timer = setTimeout(() => fail('timeout'), TIMEOUT_MS);
    w.onmessage = (e) => { clearTimeout(timer); if (e.data.r) ok(e.data.r); else no(new Error(e.data.error)); };
    w.onerror = (e) => fail(e.message || 'worker failed');
    w.postMessage(job);
  });
}

/** One job at a time; the worker goes away once the queue is empty. */
function queue(job: AtlasJob): Promise<AtlasResult> {
  waiting++;
  const p = chain.then(() => send(job));
  chain = p.catch(() => {}).finally(() => { if (--waiting === 0 && worker) { worker.terminate(); worker = null; } });
  return p;
}

/** Turn a data texture without pixels into the compressed form the packer would have given it. */
export function adopt<T extends THREE.Texture>(t: T, r: AtlasResult): T {
  const a = t as any, arr = !!a.isDataArrayTexture;
  a.isDataTexture = false; a.isDataArrayTexture = false; a.isCompressedTexture = true; if (arr) a.isCompressedArrayTexture = true;
  a.format = packedFormat(r.e);
  a.mipmaps = r.e.mips; a.flipY = false; a.generateMipmaps = false; a.premultiplyAlpha = false; a.unpackAlignment = 4;
  a.magFilter = THREE.LinearFilter; a.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

const proven = new WeakMap<object, Map<string, boolean>>();

/** A small texture of the same kind as `r`, cut from its smallest levels. */
export function sample(r: AtlasResult, arr: boolean): AtlasResult {
  const mips = r.e.mips, block = r.e.alpha ? 16 : 8, from = Math.max(0, mips.findIndex((m) => m.width <= 16 && m.height <= 16));
  const cut = mips.slice(from).map((m) => {
    const per = Math.ceil(m.width / 4) * Math.ceil(m.height / 4) * block, n = arr ? Math.min(2, r.layers) : 1;
    return { data: (m.data as Uint8Array).slice(0, per * n), width: m.width, height: m.height };
  });
  return { ...r, e: { ...r.e, mips: cut }, w: cut[0]!.width, h: cut[0]!.height, layers: arr ? Math.min(2, r.layers) : 1 };
}

/** One checked upload per kind of texture catches a format this GPU exposes but refuses. */
export function accepts(gl: THREE.WebGLRenderer, t: THREE.Texture, r: AtlasResult): boolean {
  const arr = !!(t as any).isCompressedArrayTexture, kind = `${arr ? 'a' : '2'}${r.e.alpha ? '3' : '1'}${t.colorSpace}`;
  let seen = proven.get(gl);
  if (!seen) proven.set(gl, (seen = new Map()));
  const known = seen.get(kind);
  if (known !== undefined) return known;
  const s = sample(r, arr);
  const probe = adopt<THREE.Texture>(arr ? new THREE.DataArrayTexture(null, s.w, s.h, s.layers) : new THREE.DataTexture(null, s.w, s.h), s);
  probe.colorSpace = t.colorSpace; probe.wrapS = t.wrapS; probe.wrapT = t.wrapT; probe.anisotropy = t.anisotropy;
  let ok = false;
  try {
    clearErrors(gl); plainUnpack(gl);
    gl.initTexture(probe);
    checkUpload(gl);
    ok = !!(gl.properties.get(probe) as { __webglTexture?: unknown }).__webglTexture && !gl.getContext().isContextLost();
  } catch { ok = false; } finally { probe.dispose(); }
  seen.set(kind, ok);
  return ok;
}

export interface Early<T extends THREE.Texture> { tex: T; used: number; w: number; h: number }

/**
 * A compressed texture for `src`, or null when the caller should load the usual way.
 * `setup` applies the owner's sampler settings.
 */
export async function earlyAtlas<T extends THREE.Texture = THREE.DataArrayTexture>(ctx: Ctx | undefined, key: string, mat: string, src: AtlasSource, setup: (t: T) => void): Promise<Early<T> | null> {
  const rule = earlyRule(ctx, key, mat);
  if (!rule) return null;
  const t0 = performance.now();
  try {
    const { final: _, ...enc } = rule;
    const r = await queue({ ...src, rule: enc } as AtlasJob);
    if (!r.e.mips.length) { dressingStats.packed.push(`${key} refused ${r.e.db.toFixed(1)}`); return null; }
    const flat = src.kind === 'foliage';
    const t = (flat ? new THREE.DataTexture(null, r.w, r.h) : new THREE.DataArrayTexture(null, r.w, r.h, r.layers)) as unknown as T;
    adopt(t, r); setup(t);
    if (!accepts(ctx!.renderer, t, r)) { dressingStats.packed.push(`${key} upload refused`); return null; }
    // None of these owners reads, repaints or re-uploads its atlas.
    dropAfterUpload(t, 'packed atlases');
    const raw = (r.w * r.h * r.layers * 4 * (flat ? 4 / 3 : 1)), kept = r.e.mips.reduce((s, m) => s + m.data.byteLength, 0);
    noteFreed('atlas ' + key, Math.round(raw - kept));
    dressingStats.packed.push(`${key} ${r.w}x${r.h}x${r.layers} ${r.e.alpha ? 'bc3' : 'bc1'} ${r.e.db.toFixed(1)}dB ${Math.round(performance.now() - t0)}ms`);
    return { tex: t, used: r.used, w: r.w, h: r.h };
  } catch (err) {
    dressingStats.packed.push(`${key} failed ${String(err)}`);
    return null;
  }
}
