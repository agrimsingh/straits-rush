// Textures of the rebuilt planting.
// Cards: 4 x 4 tiles of epiphyte clumps in the layout of atlas.ts, so the signage tiles stay where doors expect them.
// Wall: 2048 x 1024, left half albedo (sRGB), right half light: r uplight, g relief, b skylight. Both halves tile.
// Night: 2048 x 1024 generated image of uplit planting, tiling both ways.

import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { foliageAtlas, loadFoliage } from './atlas';

/** Metres covered by one repeat of the wall. */
export const WALL_M = 6.4;

export const CLUMP = { green: 0, lime: 1, red: 2, silver: 3, fern: 4, bronze: 5, bush: 6, air: 7, pair: 8, spikes: 10, creeper: 11, nest: 12, fronds: 13, mixed: 15 } as const;

function flat(w: number, h: number, f: (x: number, y: number) => number[]): THREE.DataTexture {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4);
  const t = new THREE.DataTexture(d, w, h);
  t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const wall = { value: flat(64, 32, (x, y) => {
  const n = ((x * 7919 + y * 104729) % 97) / 97;
  return x < 32 ? [70 + 30 * n, 80 + 30 * n, 55 + 20 * n, 255] : [40 + 80 * n, 255 * n, 120 + 60 * n, 255];
}) as THREE.Texture };
export const wallTex = () => wall;
const night = { value: flat(1, 1, () => [0, 0, 0, 255]) as THREE.Texture };
const nightOn = { value: 0 };
export const nightTex = () => night;
export const nightReady = () => nightOn;

async function bitmap(name: string) {
  const buf = await assetIO.tryRead(`landmarks/supertrees/${name}`);
  return buf ? createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null;
}
function finish(t: THREE.Texture, srgb: boolean) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

let loading: Promise<void> | undefined;
/** Load both textures once. Geometry never depends on them. */
export function loadRebuild(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const [cards, w, n] = await Promise.all([bitmap('rebuild-cards.webp'), bitmap('rebuild-wall.webp'), bitmap('rebuild-night.webp')]);
      if (cards) {
        const t = new THREE.Texture(cards);
        t.flipY = false;
        const u = foliageAtlas();
        u.value.dispose();
        u.value = finish(t, true);
      } else await loadFoliage();
      if (w) {
        const c = document.createElement('canvas');
        c.width = w.width; c.height = w.height;
        c.getContext('2d')!.drawImage(w, 0, 0);
        w.close();
        const t = new THREE.CanvasTexture(c);
        t.flipY = false;
        wall.value.dispose();
        wall.value = finish(t, false);
      }
      if (n) {
        const c = document.createElement('canvas');
        c.width = n.width; c.height = n.height;
        c.getContext('2d')!.drawImage(n, 0, 0);
        n.close();
        const t = new THREE.CanvasTexture(c);
        t.name = 'supertrees-rebuild-night';
        t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
        night.value.dispose();
        night.value = finish(t, true);
        t.anisotropy = 8;
        nightOn.value = 1;
      }
    } catch (e) { console.warn('supertrees planting unavailable', e); }
  })());
}
