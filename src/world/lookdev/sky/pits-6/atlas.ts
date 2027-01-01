// Generated at load: tiling noise on the first layer and plain lettering for fascias on the second.
import * as THREE from 'three';
import { noiseTexture } from '../../../buildings/hero/textures';
import { WORDS } from './plan';

const N = 512;

/** `widths` holds the share of a row each word fills. */
export function buildAtlas(): { tex: THREE.DataArrayTexture; widths: number[] } {
  const d = new Uint8Array(N * N * 8);
  const src = noiseTexture(128), s = src.image.data as Uint8Array;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = ((y & 127) * 128 + (x & 127)) * 4, o = (y * N + x) * 4;
    d[o] = s[i]; d[o + 1] = s[i + 1]; d[o + 2] = s[i + 2]; d[o + 3] = s[i + 3];
  }
  src.dispose();

  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const h = N / WORDS.length;
  const widths = WORDS.map((w, i) => {
    g.font = `700 ${Math.round(h * 0.7)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    const m = g.measureText(w), cap = m.actualBoundingBoxAscent || h * 0.45;
    g.save();
    g.translate(N / 2, i * h + h / 2 + cap / 2);
    const k = Math.min(1.15, (N * 0.94) / m.width);
    g.scale(k, 1);
    g.fillText(w, 0, 0);
    g.restore();
    return (m.width * k) / N;
  });
  d.set(g.getImageData(0, 0, N, N).data, N * N * 4);

  const t = new THREE.DataArrayTexture(d, N, N, 2);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return { tex: t, widths };
}
