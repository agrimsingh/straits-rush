/** Leaner copies of data atlases, prepared in a worker. */
import * as THREE from 'three';
import type { Level } from './chain';
import type { Job, Split } from './jobs';

/** Whether this GPU reads BC4 and BC5, which keep unrelated channels apart. Elsewhere atlases stay uncompressed. */
export const canSplit = (r: THREE.WebGLRenderer | null | undefined) =>
  typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !!r?.extensions?.has('EXT_texture_compression_rgtc');

export function prepare(job: Job): Promise<Split> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./jobs.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ r?: Split; error?: string }>) => { w.terminate(); if (e.data.r) ok(e.data.r); else no(new Error(e.data.error)); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); no(new Error(e.message || 'texture worker failed')); };
    w.postMessage(job);
  });
}

function finish<T extends THREE.Texture>(t: T, aniso: number): T {
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.anisotropy = aniso;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export interface Atlas { map: THREE.Texture; /** Green and blue, when the channels were split. */ more: THREE.Texture | null; width: number; height: number; bytes: number; dispose(): void }

export function atlasOf(s: Split, aniso = 4): Atlas {
  const { width, height } = s.a[0];
  const bc5 = (l: Level[]) => finish(new THREE.CompressedTexture(l as unknown as THREE.CompressedTextureMipmap[], width, height, THREE.RED_GREEN_RGTC2_Format as THREE.CompressedPixelFormat), aniso);
  let map: THREE.Texture, more: THREE.Texture | null = null;
  if (s.b) { map = bc5(s.a); more = bc5(s.b); } else {
    map = finish(new THREE.DataTexture(s.a[0].data, width, height, THREE.RGBAFormat), aniso);
    (map as { mipmaps: unknown }).mipmaps = s.a;
  }
  const bytes = [...s.a, ...(s.b ?? [])].reduce((n, m) => n + m.data.byteLength, 0);
  return { map, more, width, height, bytes, dispose() { map.dispose(); more?.dispose(); } };
}

/** An sRGB array texture with its own mip levels, which three uploads only for this class. */
export function colorArray(levels: Level[], depth: number, aniso = 4): THREE.CompressedArrayTexture {
  const { width, height } = levels[0];
  const t = new THREE.CompressedArrayTexture(levels as unknown as THREE.CompressedTextureMipmap[], width, height, depth, THREE.RGBAFormat as unknown as THREE.CompressedPixelFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

/** Send an array made by `colorArray` to the GPU a few megabytes at a time. */
export async function uploadLayers(r: THREE.WebGLRenderer, t: THREE.CompressedArrayTexture, rest: () => Promise<unknown>, slice = 3 << 20) {
  const depth = (t.image as { depth: number }).depth, per = (t.mipmaps as unknown as Level[]).reduce((n, l) => n + l.data.byteLength / depth, 0);
  if (per * depth > slice && depth > 1) {
    t.source.dataReady = false;
    r.initTexture(t);
    t.source.dataReady = true;
    const step = Math.max(1, Math.floor(slice / per));
    for (let i = 0; i < depth; i += step) {
      await rest();
      for (let k = i; k < Math.min(depth, i + step); k++) t.addLayerUpdate(k);
      t.needsUpdate = true;
      r.initTexture(t);
      r.getContext().flush();
    }
  } else { r.initTexture(t); r.getContext().flush(); await rest(); }
}
