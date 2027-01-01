/** Food and clutter textures, gathered from the sheet generated for Maxwell Food Centre into one small atlas. */
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';

export interface Pic { r: [number, number, number, number]; h?: number[]; s?: number[]; a?: number }
export type Pics = Record<string, Pic>;

/** Servings seen from above. */
export const PLATES = ['steamedFish', 'choySum', 'kwayTeow'];
export const BOWLS = ['fishHead', 'mala', 'greenCurry', 'curryBowl', 'laksa'];
export const OWN = ['chickenRice', 'charSiewRice', 'nasiLemak', 'kwayTeow', 'friedRice', 'chickenChop', 'biryani'];
export const SWEETS = ['chendol', 'iceKachang', 'mangoSago'];
export const OTHER = ['t_satay', 't_kueh', 'd_xiaoLongBao', 'steamer', 'carriers', 'carriersRed', 'tote', 'trolley', 'pack', 'rims', 'stock'];
export const NAMES = [...new Set([...PLATES, ...BOWLS, ...OWN, ...SWEETS].map((n) => 'd_' + n)), ...OTHER];

export const COLS = 8, TILE = 128, SIZE = COLS * TILE;

export interface Food { pics: Pics; tex: THREE.Texture }

export async function loadFood(): Promise<Food | null> {
  try {
    const meta = await assetIO.tryJson<Pics>('interiors/maxwell/photo.json');
    if (!meta) return null;
    const buf = await assetIO.tryRead('interiors/maxwell/photo.webp');
    if (!buf) return null;
    const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none' });
    const cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
    const pics: Pics = {}, W = bmp.width, H = bmp.height, pad = 4;
    NAMES.forEach((n, i) => {
      const p = meta[n];
      if (!p || i >= COLS * COLS) return;
      const x = (i % COLS) * TILE, y = Math.floor(i / COLS) * TILE, r = p.r;
      const sx = r[0] * W, sy = (1 - r[3]) * H, sw = (r[2] - r[0]) * W, sh = (r[3] - r[1]) * H;
      g.drawImage(bmp, sx, sy, sw, sh, x, y, TILE, TILE);
      g.drawImage(bmp, sx, sy, sw, sh, x + pad, y + pad, TILE - 2 * pad, TILE - 2 * pad);
      // v runs down the atlas.
      pics[n] = { ...p, r: [(x + pad) / SIZE, (y + TILE - pad) / SIZE, (x + TILE - pad) / SIZE, (y + pad) / SIZE] };
    });
    bmp.close();
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return { pics, tex };
  } catch (err) { console.warn('[dinegroup] food textures unavailable', err); return null; }
}
