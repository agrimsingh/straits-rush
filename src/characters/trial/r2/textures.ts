import { bc3 } from '../../../perf/mem/crowds/formats';
import { fixed } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { imageSize } from '../../../world/engine/assets/textures';
import type { Mip } from '../../../world/landmarks/_kit/texpack/bc';
import { decodeImage, resize, type Img } from '../../runtime/image';
import { fitSize, planAtlases, type AtlasKind } from '../perf/blocks';
import type { PackJob } from '../perf/pack.worker';

export interface Loaded { tex: THREE.Texture; bytes: number; format: string }

/** GPU bytes for the albedo and relief atlases together. The wrapped renderer's textures take 12.6 MB of the 25 MB crowds row. */
export const ATLAS_BUDGET = 12 * 1048576;

function pack(job: PackJob): Promise<Mip[]> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('../perf/pack.worker.ts', import.meta.url), { type: 'module' });
    const end = () => { clearTimeout(late); w.terminate(); };
    const late = setTimeout(() => { end(); no(new Error('compression timed out')); }, 15000);
    w.onmessage = (e) => { end(); if (e.data.mips) ok(e.data.mips); else no(new Error(e.data.error)); };
    w.onerror = (e) => { end(); no(new Error(e.message)); };
    w.postMessage(job, [job.img.data.buffer as ArrayBuffer]);
  });
}

const canCompress = (r: THREE.WebGLRenderer | undefined) => typeof Worker !== 'undefined' && !!r?.extensions?.has('WEBGL_compressed_texture_s3tc') && r.extensions.has('WEBGL_compressed_texture_s3tc_srgb');

/** Decode an atlas and block-compress it where the GPU allows; otherwise keep a plain copy. `half` drops the alpha the shader never reads. */
export async function loadAtlas(r: THREE.WebGLRenderer | undefined, buf: ArrayBuffer, srgb: boolean, raw: boolean, scale = 1, cutout = false, half = false): Promise<Loaded> {
  let img: Img = await decodeImage(buf, 'atlas.webp', 8192);
  let tex: THREE.Texture, bytes: number, format = 'rgba8';
  const kind: AtlasKind = half ? (srgb ? 'opaque' : 'grey') : !srgb ? 'data' : cutout ? 'cutout' : 'albedo';
  let mips = !raw && canCompress(r) ? await pack({ img, kind, scale }).catch(() => null) : null;
  if (mips) {
    if (!half && kind !== 'cutout') ({ tex, mips, format } = bc3(mips));
    else {
      tex = new THREE.CompressedTexture(mips as any, mips[0]!.width, mips[0]!.height, (half ? THREE.RGB_S3TC_DXT1_Format : THREE.RGBA_S3TC_DXT1_Format) as THREE.CompressedPixelFormat);
      format = half ? 'bc1' : 'bc1a';
    }
    tex.generateMipmaps = false;
    bytes = mips.reduce((s, m) => s + m.data.byteLength, 0);
  } else {
    if (!img.data.byteLength) img = await decodeImage(buf, 'atlas.webp', 8192);
    if (!raw) img = resize(img, ...fitSize(img.w, img.h, scale));
    tex = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.generateMipmaps = true;
    bytes = img.data.byteLength * 4 / 3;
  }
  tex.flipY = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = srgb ? 4 : 1; tex.needsUpdate = true;
  return { tex: raw ? tex : fixed(tex, 'atlas'), bytes, format };
}

export function loadAtlases(r: THREE.WebGLRenderer | undefined, albedo: ArrayBuffer, relief: ArrayBuffer, raw: boolean, budget = ATLAS_BUDGET) {
  const texels = (b: ArrayBuffer) => { const d = imageSize(b); return d ? d[0] * d[1] : 0; };
  const A = texels(albedo), R = texels(relief);
  const p = raw || !A || !R ? { cutout: false, a: 1, r: 1 } : planAtlases(A, R, budget, canCompress(r));
  return Promise.all([loadAtlas(r, albedo, true, raw, p.a, p.cutout), loadAtlas(r, relief, false, raw, p.r)]);
}
