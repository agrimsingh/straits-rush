// Daytime materials for Marina One, drawn from one baked atlas of reflections and interiors.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;
export const moUniforms = { uMoTex: { value: blank as THREE.Texture } };

let loading: Promise<void> | undefined;
/** Load the atlas once on the main thread before the first build. Without it the earlier materials are drawn. */
export function loadMat(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined' || typeof window === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/marina-one/marina-one-mat.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas lets the kit compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'marina-one-mat';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      moUniforms.uMoTex.value = t;
    } catch (e) { console.warn('marina-one material atlas unavailable', e); }
  })());
}
