/** The atlas of the floodlit bough trees, loaded once however many layers draw from it. */
import * as THREE from 'three';
import type { AssetPack } from '../../../core/assets-io';
import { atlasOf, canSplit, prepare, type Atlas } from '../gpumem';

export interface BoughAtlas extends Atlas { release(): void }

/** How a lean copy is made. `skip` leaves out the finest level, which holds about twice the texels a race view resolves. */
export interface Lean { compress: boolean; skip: number }
export const leanFor = (r: THREE.WebGLRenderer, level: number): Lean | null => {
  const compress = canSplit(r), skip = level < 2 ? 1 : 0;
  return typeof Worker !== 'undefined' && (compress || skip) ? { compress, skip } : null;
};

async function load(pack: AssetPack, lean: Lean | null): Promise<Atlas> {
  const buf = await pack.read('atlas.webp');
  // Detail, relief and coverage are unrelated, so each channel is compressed on its own.
  if (lean) {
    try {
      const a = atlasOf(await prepare({ type: 'split', buf, ...lean }));
      // The shader measures its mip level against the full size.
      return { ...a, width: a.width << lean.skip, height: a.height << lean.skip };
    } catch (e) { console.debug('[nightbough] atlas left as it is', e); }
  }
  const img = await createImageBitmap(new Blob([buf]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const map = new THREE.Texture(img);
  map.flipY = false; map.colorSpace = THREE.NoColorSpace; map.anisotropy = 4; map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  return { map, more: null, width: img.width, height: img.height, bytes: img.width * img.height * 4 * 1.33, dispose() { map.dispose(); img.close(); } };
}

const held = new Map<string, { p: Promise<Atlas>; n: number }>();

/** Without `lean` the atlas loads as it is. */
export async function holdAtlas(file: string, pack: AssetPack, lean: Lean | null): Promise<BoughAtlas> {
  const key = `${file}|${lean ? `${lean.compress}${lean.skip}` : ''}`;
  let e = held.get(key);
  if (!e) { held.set(key, (e = { p: load(pack, lean), n: 0 })); const mine = e; e.p.catch(() => { if (held.get(key) === mine) held.delete(key); }); }
  const entry = e;
  entry.n++;
  const a = await entry.p;
  let done = false;
  return { ...a, release() { if (done) return; done = true; if (--entry.n === 0) { held.delete(key); a.dispose(); } } };
}
