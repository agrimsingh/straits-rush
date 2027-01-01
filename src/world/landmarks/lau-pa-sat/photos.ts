// Licensed photographs and scans shipped beside the bake (credits in attribution/landmarks.md).
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';

/** `photos.webp`: 8 x 4 dishes of 256 x 192 on top, then four kitchen interiors of 1024 x 384 in two rows. */
export const PHOTO_W = 2048, DISH_H = 768, KITCHEN_W = 1024, KITCHEN_H = 384;

async function load(file: string): Promise<ImageBitmap | null> {
  try {
    const buf = await assetIO.tryRead(`landmarks/lau-pa-sat/${file}`);
    return buf ? await createImageBitmap(new Blob([buf], { type: 'image/webp' })) : null;
  } catch (e) {
    console.warn(`lau-pa-sat: ${file} unavailable`, e);
    return null;
  }
}

export interface Photos { sheet: ImageBitmap | null; tiles: ImageBitmap | null; hero: ImageBitmap | null; heroMask: ImageBitmap | null; surface: ImageBitmap | null; light: ImageBitmap | null }
let photos: Photos = { sheet: null, tiles: null, hero: null, heroMask: null, surface: null, light: null };
let loading: Promise<void> | undefined;

/** Load once before the first build. Geometry never depends on it; without images the drawn fallbacks are used. */
export function loadPhotos(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= Promise.all(['photos', 'floor-tiles', 'hero', 'hero-mask', 'surface', 'light'].map((n) => load(`${n}.webp`))).then(([sheet, tiles, hero, heroMask, surface, light]) => { photos = { sheet, tiles, hero, heroMask, surface, light }; }));
}
export const getPhotos = () => photos;

/** Tiling scan stored at half its multiplier. A canvas keeps it portable from the build worker. */
export function scanTexture(img: ImageBitmap | null, srgb = true): THREE.Texture {
  let t: THREE.Texture;
  if (img) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d')!.drawImage(img, 0, 0);
    t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
  } else {
    t = new THREE.DataTexture(new Uint8Array([188, 188, 188, 255]), 1, 1);
    t.needsUpdate = true;
  }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** hero.webp with its cut-out mask in alpha, kept unpremultiplied. The kit compresses it to BC3. */
export function heroTexture(): THREE.Texture {
  const { hero, heroMask } = photos;
  let t: THREE.DataTexture;
  if (hero && heroMask) {
    const W = hero.width, H = hero.height, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(hero, 0, 0); const a = g.getImageData(0, 0, W, H).data;
    g.drawImage(heroMask, 0, 0, W, H); const m = g.getImageData(0, 0, W, H).data;
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 4;
      out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = m[i];
    }
    t = new THREE.DataTexture(out, W, H);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
  } else t = new THREE.DataTexture(new Uint8Array([120, 115, 110, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
