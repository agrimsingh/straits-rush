import * as THREE from 'three';
import { KTX2Loader } from '../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../perf/mem/loaders/trim';
import { assetIO } from '../../../core/assets-io';
import { guardedRead } from '../../../core/guardedAsset';
import type { Quality } from '../kit/layer';
import { DECAL_COUNT } from './decals';

export const DECAL_ASSET = 'roads/wear/decals.ktx2';

/** Captures and the standalone preview wait for streamed decals; play does not. */
export const waitForDecals = () => typeof location !== 'undefined' && (/[?&]manual=1/.test(location.search) || location.pathname.includes('/src/'));

let early: Promise<ArrayBuffer> | null = null;
/** Begins the download ahead of `loadDecals`. */
export function prefetchDecals() {
  if (early) return;
  early = guardedRead(DECAL_ASSET, () => assetIO.read(DECAL_ASSET));
  early.catch(() => {});
}

export async function loadDecals(renderer: THREE.WebGLRenderer, q: Quality = 'high'): Promise<{ tex: THREE.Texture; bytes: number; download: number } | null> {
  let loader: KTX2Loader | null = null;
  try {
    const pending = early ?? guardedRead(DECAL_ASSET, () => assetIO.read(DECAL_ASSET));
    early = null;
    const b = await pending, v = new DataView(b), download = b.byteLength;
    if (b.byteLength < 64 || v.getUint32(0, true) !== 0x58544bab || v.getUint32(32, true) !== DECAL_COUNT) return null;
    const L = (loader = new KTX2Loader().detectSupport(renderer));
    const t = await new Promise<THREE.CompressedArrayTexture>((ok, no) => L.parse((q === 'medium' || q === 'low') && v.getUint32(20, true) > 256 ? pretrimKtx(b, v.getUint32(20, true) >> 1, true) : b, (x) => ok(x as THREE.CompressedArrayTexture), no));
    const lean = q === 'medium' || q === 'low';
    let mips = t.mipmaps as { data: Uint8Array; width: number; height: number }[];
    if (lean && mips.length > 1 && mips[0].width > 256) {
      mips = mips.slice(1);
      t.mipmaps = mips;
      t.image = { width: mips[0].width, height: mips[0].height, depth: t.image.depth };
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(lean ? 4 : q === 'ultra' ? 16 : 8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    const bytes = mips.reduce((s, m) => s + m.data.byteLength, 0);
    return { tex: t, bytes, download };
  } catch {
    return null;
  } finally {
    loader?.dispose();
  }
}
