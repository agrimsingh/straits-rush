// Atlas: 4 x 4 tiles of epiphyte planting, composed from the vegetation system's leaf cells and drawn bromeliads, plus two tiles of signage.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';

export const TILE = {
  fine: 0, mixed: 1, lime: 2, plum: 3,
  fern: 4, vine: 5, nest: 6, bromeliad: 7,
  ferns: 8, panels: 9, air: 10, trail: 11,
  gold: 12, silver: 13, signs: 14, mat: 15,
} as const;

/** Atlas uv for tile-local (u, v) in 0..1, v up. Rows run top down in the image. */
export function tileUv(tile: number, u: number, v: number): [number, number] {
  const m = 0.01, cu = m + u * (1 - 2 * m), cv = m + (1 - v) * (1 - 2 * m);
  return [((tile & 3) + cu) / 4, ((tile >> 2) + cv) / 4];
}

/** Stand-in if the image is missing: a speckled disc in every tile. */
function fallback(): THREE.DataTexture {
  const n = 256, c = n / 4, d = new Uint8Array(n * n * 4);
  let s = 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    s = (s * 16807) % 2147483647;
    const r = s / 2147483647, i = (y * n + x) * 4, t = Math.floor(y / c) * 4 + Math.floor(x / c);
    const q = Math.hypot(((x % c) / c) * 2 - 1, ((y % c) / c) * 2 - 1);
    if (t === TILE.panels || t === TILE.signs) { d[i] = d[i + 1] = d[i + 2] = 110; d[i + 3] = t === TILE.signs && y % c < c / 2 ? 0 : 255; continue; }
    d[i] = 50 + 30 * r; d[i + 1] = 64 + 34 * r; d[i + 2] = 32 + 16 * r; d[i + 3] = t === TILE.mat || q + r * 0.4 < 1 ? 255 : 0;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const uniform = { value: fallback() as THREE.Texture };
export const foliageAtlas = () => uniform;

let loading: Promise<void> | undefined;
/** Load the atlas once. Geometry never depends on it. */
export function loadFoliage(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/supertrees/foliage.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = new THREE.Texture(img);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
      uniform.value.dispose();
      uniform.value = t;
    } catch (e) { console.warn('supertrees foliage unavailable', e); }
  })());
}
