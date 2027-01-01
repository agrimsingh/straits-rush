// Lets go of CPU copies the texture packer no longer needs.
import type * as THREE from 'three';
import { canRelease, releaseStats } from '../../../core/releaseCopy';
import type { Released } from '../../../core/releaseCopy';

type Saved = readonly [string, boolean, unknown];

/** Forget the original mip levels once a texture has been packed for good. */
export function forgetSaved(was: Saved[]) { was.length = 0; }

/** Whether the pixels a packed texture came from are still there to upload again. */
export function intact(image: any, w: number, h: number): boolean {
  if (!image || image.width !== w || image.height !== h) return false;
  if (Object.getOwnPropertyDescriptor(image, 'data')?.get) return true;
  if ('data' in image) return ArrayBuffer.isView(image.data) && image.data.byteLength > 0;
  // A stand-in that only remembers the size holds no pixels.
  return typeof image.getContext === 'function' || typeof image.close === 'function' || typeof image.decode === 'function';
}

/**
 * Drop the compressed levels of a packed texture whose original pixels are kept. Should its owner free
 * the GPU copy, `back` restores the original at once, so a later draw uploads that.
 * Returns the bytes let go.
 */
export function releaseLevels(t: THREE.Texture, home: { data: any }, back: () => void): number {
  const { width, height } = t.image as { width: number; height: number };
  if (!canRelease() || t.source === (home as unknown) || !t.source.dataReady) return 0;
  if (!intact(home.data, width, height)) return 0;
  // Only the levels go: the image may be the owner's own, whose pixels are the way back.
  let n = 0;
  for (const m of t.mipmaps as unknown as { data: unknown }[]) {
    const d = m.data as Uint8Array;
    if (!ArrayBuffer.isView(d)) continue;
    n += d.byteLength;
    m.data = Object.freeze<Released>({ released: true, byteLength: d.byteLength, length: d.length, BYTES_PER_ELEMENT: 1 });
  }
  if (!n) return 0;
  t.source.dataReady = false;
  releaseStats.textures++; releaseStats.bytes += n; releaseStats.by[OWNER] = (releaseStats.by[OWNER] ?? 0) + n;
  const gone = () => { t.removeEventListener('dispose', gone); if (intact(home.data, width, height)) back(); };
  t.addEventListener('dispose', gone);
  return n;
}
const OWNER = 'packed atlases';

/** Free the canvas or bitmap a packed texture was made from. Returns whether anything was freed. */
export function shedImage(image: any): boolean {
  if (!image || 'data' in image || !image.width) return false;
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) { image.close(); return true; }
  if (typeof image.getContext === 'function') { image.width = 0; image.height = 0; return true; }
  return false;
}
