// Loads the atlas of signs, food and goods for the market stalls.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { Rect } from '../../../lookdev/stretch/dress/geo';
import { ASSETS } from './plan';

export interface Kit { atlas: THREE.Texture; rects: Record<string, Rect[]>; bytes: number; dispose(): void }

export async function loadKit(aniso: number, name = ASSETS + 'market'): Promise<Kit | null> {
  const [img, rects] = await Promise.all([assetIO.tryRead(name + '.webp'), assetIO.tryJson<Record<string, Rect[]>>(name + '.json')]);
  if (!img || !rects) return null;
  const bmp = await createImageBitmap(new Blob([img], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const atlas = new THREE.Texture(bmp);
  atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = aniso;
  atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.needsUpdate = true;
  return { atlas, rects, bytes: img.byteLength, dispose() { atlas.dispose(); bmp.close(); } };
}
