// Lean copies of textures that ship as plain images: capped in size and block-compressed on load.
import * as THREE from 'three';
import { shedTexture } from '../../../perf/mem/buildings/shed';
import type { Codec, Mip, PackJob, TexKind } from './texpack-core';

const IDLE_MS = 4000;
interface Done { codec: Codec; mips: Mip[] }
let worker: Worker | null = null, seq = 0, idle: ReturnType<typeof setTimeout> | undefined;
const jobs = new Map<number, { ok(d: Done): void; no(e: Error): void }>();

const canPack = () => typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
  && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('texpack') === '0');

/** Whether this tier takes lean textures. `?texpack=0` keeps the full-size ones. */
export const leanTextures = (level: number) => level < 2 && canPack();

/** How a plain-image atlas loads: as it is, capped in size, or capped and compressed. */
export type LeanMode = false | 'cap' | true;

/**
 * Lean mode for one LOD of a hero atlas. Low and medium pack every LOD. High and ultra keep LOD0 whole
 * and only cap the coarser LODs, which leaves their look unchanged.
 */
export function leanAtlas(level: number, lod: number): LeanMode {
  if (level < 2) return leanTextures(level);
  return lod > 0 && canPack() ? 'cap' : false;
}

function stop(why: string) {
  worker?.terminate(); worker = null;
  for (const j of jobs.values()) j.no(new Error(why));
  jobs.clear();
}

function run(job: PackJob, move: Transferable[]): Promise<Done> {
  clearTimeout(idle);
  if (!worker) {
    worker = new Worker(new URL('./texpack.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const j = jobs.get(e.data.n); jobs.delete(e.data.n);
      if (e.data.mips) j?.ok(e.data); else j?.no(new Error(e.data.error));
      if (!jobs.size) idle = setTimeout(() => stop('idle'), IDLE_MS);
    };
    worker.onerror = (e) => stop(e.message || 'texture worker failed');
  }
  const n = ++seq;
  return new Promise((ok, no) => { jobs.set(n, { ok, no }); worker!.postMessage({ ...job, n }, move); });
}

function codecFor(r: THREE.WebGLRenderer | null | undefined, kind: TexKind): Codec {
  const has = (x: string) => !!r?.extensions?.has(x);
  if (kind === 'normal' && has('EXT_texture_compression_rgtc')) return 'bc5';
  return has('WEBGL_compressed_texture_s3tc') && has('WEBGL_compressed_texture_s3tc_srgb') ? 'bc1' : 'raw';
}

function finish(t: THREE.Texture, kind: TexKind, raw: boolean, shed = true) {
  t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = raw; t.needsUpdate = true;
  return shed ? shedTexture(t, 'packed maps') : t;
}

/** One mipmapped texture from an encoded image, no larger than `max`. */
export async function leanImage(file: ArrayBuffer, type: string, kind: TexKind, max: number, r: THREE.WebGLRenderer | null, compress = true, shed = true) {
  const { codec, mips } = await run({ kind, codec: compress ? codecFor(r, kind) : 'raw', max, file, type }, []);
  const { data, width, height } = mips[0];
  if (codec === 'raw') return { tex: finish(new THREE.DataTexture(data, width, height), kind, true, shed), bytes: width * height * 5.3 };
  const t = new THREE.CompressedTexture(mips as any, width, height, codec === 'bc5' ? THREE.RED_GREEN_RGTC2_Format : THREE.RGB_S3TC_DXT1_Format);
  return { tex: finish(t, kind, false, shed), bytes: mips.reduce((s, m) => s + m.data.byteLength, 0) };
}

/** A compressed array of square colour layers, or null where the GPU lacks the format. Consumes `px`. */
export async function leanArray(px: Uint8Array, size: number, layers: number, r: THREE.WebGLRenderer | null | undefined): Promise<THREE.Texture | null> {
  const codec = codecFor(r, 'color');
  if (codec === 'raw' || size % 4) return null;
  const { mips } = await run({ kind: 'color', codec, max: size, px, w: size, h: size, layers }, [px.buffer as ArrayBuffer]);
  return finish(new THREE.CompressedArrayTexture(mips as any, size, size, layers, THREE.RGB_S3TC_DXT1_Format), 'color', false);
}
