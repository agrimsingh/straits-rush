import { fetchAssetUrl } from '../../../../core/assets-io';
import * as THREE from 'three';
import { CELL_IDS, CELLS } from './cells';
import { Rand } from './util';

export interface FoliageAtlas { albedo: THREE.Texture; data: THREE.Texture; bark: THREE.Texture | null; dispose(): void }

async function load(url: string, size = 0): Promise<THREE.Texture | null> {
  try {
    const r = await fetchAssetUrl(url);
    if (!r.ok || !(r.headers.get('content-type') ?? 'image').includes('image')) return null;
    // Straight alpha keeps the bled colour around cut-outs.
    const o: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    if (size) Object.assign(o, { resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' });
    const t = new THREE.Texture(await createImageBitmap(await r.blob(), o));
    t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  } catch { return null; }
}

/** Plain speckled stand-in used only when the photographic atlas is unavailable. */
function fallback() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d')!, r = new Rand(3);
  for (const id of CELL_IDS) {
    const [x, y, w, h] = CELLS[id].map((v) => v * 64), top = 1024 - y - h;
    for (let i = 0; i < 160; i++) {
      const a = r.r(0, 6.3), q = Math.sqrt(r.f()) * 0.42;
      g.fillStyle = `hsl(${r.r(80, 105)},35%,${r.r(18, 34)}%)`;
      g.fillRect(x + w * (0.5 + Math.cos(a) * q), top + h * (0.5 + Math.sin(a) * q), w * 0.07, h * 0.07);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Loads the photographic foliage atlas, its petal mask and the baobab bark. */
export async function loadAtlas(url: (p: string) => string, level: number): Promise<FoliageAtlas> {
  const at = (n: string) => url(`interiors/flower-dome/${n}.webp`);
  const [a, d, bark] = await Promise.all([load(at('foliage'), level ? 0 : 1536), load(at('foliage-mask')), load(at('bark'))]);
  const albedo = a ?? fallback();
  const data = d ?? new THREE.DataTexture(new Uint8Array([0, 0, 200, 255]), 1, 1);
  data.needsUpdate = true;
  if (bark) bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
  return { albedo, data, bark, dispose() { for (const t of [albedo, data, bark]) { if (!t) continue; t.dispose(); (t.image as ImageBitmap).close?.(); } } };
}
