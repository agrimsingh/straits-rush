// Plain name lettering drawn at load. r glyph, g soft halo, b drop shadow.
import * as THREE from 'three';

export const SIGN_W = 1024, SIGN_H = 256;
/** Regions in texels from the upper left: x, y, width, height, and the text. */
export const SIGNS = [
  { r: [0, 0, 1024, 96], text: 'PARKROYAL COLLECTION', weight: 700 },
  { r: [0, 96, 512, 80], text: 'PARKROYAL', weight: 700 },
  { r: [512, 96, 512, 80], text: 'COLLECTION', weight: 700 },
  { r: [0, 176, 1024, 80], text: 'MANDARIN ORIENTAL', weight: 400 },
] as const;
export const SIGN = { long: 0, park: 1, coll: 2, mandarin: 3 } as const;

export function signTexture() {
  const mk = () => { const c = document.createElement('canvas'); c.width = SIGN_W; c.height = SIGN_H; return c.getContext('2d', { willReadFrequently: true })!; };
  const x = mk();
  x.fillStyle = '#000'; x.fillRect(0, 0, SIGN_W, SIGN_H); x.fillStyle = x.strokeStyle = '#fff';
  x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
  for (const { r: [rx, ry, rw, rh], text, weight } of SIGNS) {
    const size = rh * 0.92, pad = rw * 0.03;
    x.font = `${weight} ${size}px "Times New Roman", "Liberation Serif", "DejaVu Serif", Georgia, serif`;
    x.lineWidth = size * (weight > 500 ? 0.05 : 0.04);
    const ch = [...text], ws = ch.map((c) => (c === ' ' ? size * 0.3 : x.measureText(c).width)), sum = ws.reduce((a, b) => a + b, 0);
    const room = rw - 2 * pad, k = Math.min(1.1, (room * 0.94) / sum), gap = (room - sum * k) / (ch.length - 1);
    let px = rx + pad;
    ch.forEach((c, i) => {
      const w = ws[i] * k;
      x.save(); x.translate(px + w / 2, ry + rh * 0.82); x.scale(k, 1); x.fillText(c, 0, 0); x.strokeText(c, 0, 0); x.restore();
      px += w + gap;
    });
  }
  const soft = (r: number, o: number) => { const y = mk(); y.fillStyle = '#000'; y.fillRect(0, 0, SIGN_W, SIGN_H); y.filter = `blur(${r}px)`; y.drawImage(x.canvas, o, o * 1.3); return y.getImageData(0, 0, SIGN_W, SIGN_H).data; };
  const A = x.getImageData(0, 0, SIGN_W, SIGN_H).data, B = soft(5, 0), C = soft(1.5, 2.5), d = new Uint8Array(SIGN_W * SIGN_H * 4);
  for (let j = 0; j < SIGN_H; j++) for (let i = 0; i < SIGN_W; i++) {
    const s = (j * SIGN_W + i) * 4, o = ((SIGN_H - 1 - j) * SIGN_W + i) * 4;
    d[o] = A[s]; d[o + 1] = B[s]; d[o + 2] = C[s]; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, SIGN_W, SIGN_H);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
