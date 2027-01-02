// Textures whose pixels live only on the GPU: released data, freed canvases and closed bitmaps.
import * as THREE from 'three';
import { intact } from './copies';

const MIN_TEXELS = 512 * 512;

export const isArray = (t: any) => !!(t.isDataArrayTexture || t.isCompressedArrayTexture);

/** Levels the owner supplied, or 0 when the GPU builds them. */
export const ownLevels = (t: any): number => (!t.generateMipmaps && t.mipmaps?.length > 1 ? t.mipmaps.length : 0);

/** Whether `t` is a large mipmapped RGBA8 texture, whatever became of its CPU copy. */
export function readable(t: any, chain: boolean): boolean {
  const img = t?.image;
  if (!t?.isTexture || !img || t.isRenderTargetTexture || t.isDepthTexture || t.isData3DTexture || t.isCubeTexture || t.isVideoTexture || t.isFramebufferTexture) return false;
  if (t.isCompressedTexture && !t.isCompressedArrayTexture) return false;
  if (t.userData?.keepRaw || t.userData?.gpuPacked || t.internalFormat || t.compareFunction || t.premultiplyAlpha) return false;
  if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.minFilter !== THREE.LinearMipmapLinearFilter) return false;
  const w = img.width ?? 0, h = img.height ?? 0, d = isArray(t) ? img.depth : 1;
  if (!(w * h * d >= MIN_TEXELS && w >= 64 && h >= 64 && w % 4 === 0 && h % 4 === 0)) return false;
  if (t.generateMipmaps && !t.mipmaps?.length) return true;
  if (!chain || !ownLevels(t)) return false;
  let W = w, H = h;
  for (const m of t.mipmaps) { if (m.width !== W || m.height !== H) return false; W = Math.max(1, W >> 1); H = Math.max(1, H >> 1); }
  return true;
}

/** Whether the CPU copy can still be read. */
export const onCpu = (t: any) => !heldAway(t.image) && !!t.image.width && intact(t.image, t.image.width, t.image.height) && (!ownLevels(t) || t.mipmaps.every((m: any) => ArrayBuffer.isView(m.data)));

/** Whether `img` is a canvas or bitmap whose pixels were moved to the GPU while it still reports its size. */
export const parked = (img: any) => !!img && !('data' in img) && !!Object.getOwnPropertyDescriptor(img, 'width')?.get;

/** Whether another system holds `holder.data` on the GPU and would fetch it back, stalling, when read. */
export const heldAway = (holder: any) => !!holder && typeof holder === 'object' && !!Object.getOwnPropertyDescriptor(holder, 'data')?.get;
