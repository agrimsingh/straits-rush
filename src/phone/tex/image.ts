/** Fallback for textures that have no .ktx2: decode straight to the wanted size. */
import * as THREE from 'three';
import { fitSize, imageSize, mimeOf } from '../../world/engine/assets/textures';
import { gpuBytes, setTexInfo } from './loader';

export async function decodeFallback(buf: ArrayBuffer, path: string, max: number, flipY: boolean, srgb: boolean): Promise<THREE.Texture> {
  const blob = new Blob([buf], { type: mimeOf(path) });
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: srgb ? 'default' : 'none' };
  if (flipY) o.imageOrientation = 'flipY';
  let size = imageSize(buf);
  let bmp: ImageBitmap | null = null;
  if (!size) { bmp = await createImageBitmap(blob, o); size = [bmp.width, bmp.height]; }
  const [w, h] = fitSize(size[0], size[1], max);
  if (w !== size[0] || h !== size[1]) {
    bmp?.close();
    bmp = await createImageBitmap(blob, { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  }
  bmp ??= await createImageBitmap(blob, o);
  const t = new THREE.Texture(bmp);
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  setTexInfo(t, { format: 'rgba8', codec: 'image', width: bmp.width, height: bmp.height, bytes: gpuBytes(t), freed: 0 });
  return t;
}
