// Lettering drawn at load: r glyph, g soft halo.
import * as THREE from 'three';
import { TENANTS } from './plan';

export const ATLAS_W = 1024, ATLAS_H = 1024, ROW = 96;

export function atlasTexture() {
  const c = document.createElement('canvas'); c.width = ATLAS_W; c.height = ATLAS_H;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#000'; x.fillRect(0, 0, ATLAS_W, ATLAS_H); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'center';
  const sans = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif', serif = 'Georgia, "Times New Roman", "Liberation Serif", serif';
  const line = (row: number, text: string, font: string, fill = 0.92, cx = ATLAS_W / 2, span = ATLAS_W) => {
    x.font = font;
    const w = x.measureText(text).width, k = Math.min(1.25, (span * fill) / w);
    x.save(); x.translate(cx, row * ROW + ROW / 2 + 3); x.scale(k, 1); x.fillText(text, 0, 0); x.restore();
  };
  line(0, 'MARINA SQUARE', `700 70px ${sans}`, 0.94);
  line(1, 'IN', `700 60px ${sans}`, 0.8, 110, 160);
  line(1, 'CAR PARK', `700 60px ${sans}`, 0.9, 512, 480);
  line(1, 'OUT', `700 60px ${sans}`, 0.8, 914, 170);
  TENANTS.forEach((t, i) => line(2 + i, t, i % 3 === 1 ? `700 62px ${serif}` : `${i % 2 ? 500 : 700} 62px ${sans}`, 0.86));
  const A = x.getImageData(0, 0, ATLAS_W, ATLAS_H).data;
  const c2 = document.createElement('canvas'); c2.width = ATLAS_W; c2.height = ATLAS_H;
  const y = c2.getContext('2d', { willReadFrequently: true })!;
  y.filter = 'blur(7px)'; y.drawImage(c, 0, 0);
  const Bc = y.getImageData(0, 0, ATLAS_W, ATLAS_H).data;
  const d = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  for (let j = 0; j < ATLAS_H; j++) for (let i = 0; i < ATLAS_W; i++) {
    const s = (j * ATLAS_W + i) * 4, o = ((ATLAS_H - 1 - j) * ATLAS_W + i) * 4;
    d[o] = A[s]; d[o + 1] = Bc[s]; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, ATLAS_W, ATLAS_H);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
