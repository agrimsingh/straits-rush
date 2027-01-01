// One atlas generated at load: lettering, a prefiltered impostor of both elevations, room states and noise.
import * as THREE from 'three';
import { Rng } from '../../../buildings/core/geom';
import { BAND, BAYS, CELLS_H, CELLS_W, FLOORS, type Cell } from './plan';

/** Atlas regions in texels, origin at the lower left: x, y, width, height. */
export const ATLAS = {
  W: 1024, H: 512,
  sign: [0, 384, 1024, 128],
  mark: [0, 192, 256, 128],
  imp: [320, 64, 384, 192],
  cells: [800, 16, CELLS_W, CELLS_H],
  noise: [832, 128, 128, 128],
} as const;
const IMP = [16, 12] as const;

type Px = Uint8ClampedArray;

/** Lettering in the upper half, the mark in the lower left. */
function lettering(): [Px, Px, Px] {
  const W = 1024, H = 256, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const a = mk(), x = a.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.strokeStyle = '#fff';
  x.scale(0.5, 0.5);
  const text = 'MANDARIN ORIENTAL';
  // Capitals take a little under half the height of the band, widely spaced.
  x.font = '400 180px "Times New Roman", "Liberation Serif", "DejaVu Serif", Georgia, serif';
  x.lineWidth = 6; x.lineJoin = 'round';
  x.textBaseline = 'alphabetic'; x.textAlign = 'center';
  const ws = [...text].map((ch) => (ch === ' ' ? 60 : x.measureText(ch).width)), sum = ws.reduce((s, v) => s + v, 0);
  const squeeze = Math.min(0.95, 1380 / sum), gap = (2048 - 130 - sum * squeeze) / (text.length - 1);
  let px = 65;
  [...text].forEach((ch, i) => {
    const cw = ws[i] * squeeze;
    x.save(); x.translate(px + cw / 2, 188); x.scale(squeeze, 1); x.fillText(ch, 0, 0); x.strokeText(ch, 0, 0); x.restore();
    px += cw + gap;
  });
  // An invented rising sun stands in for the emblem: a half disc ringed by short detached rays.
  x.save(); x.translate(256, 480); x.scale(1.4, 1.1);
  x.beginPath(); x.arc(0, 0, 92, Math.PI, 0); x.closePath(); x.fill();
  x.lineCap = 'round'; x.lineWidth = 17;
  const rays = 11;
  for (let i = 0; i < rays; i++) {
    const t = Math.PI + 0.12 + ((Math.PI - 0.24) * i) / (rays - 1), len = i % 2 ? 150 : 170;
    x.beginPath(); x.moveTo(Math.cos(t) * 118, Math.sin(t) * 118); x.lineTo(Math.cos(t) * len, Math.sin(t) * len); x.stroke();
  }
  x.restore();
  const soft = (r: number, o: number) => { const y = mk().getContext('2d', { willReadFrequently: true })!; y.filter = `blur(${r}px)`; y.drawImage(a, o, o * 1.3); return y.getImageData(0, 0, W, H).data; };
  return [x.getImageData(0, 0, W, H).data, soft(6, 0), soft(1.5, 3)];
}

function noise(n: number) {
  const r = new Rng(9);
  const layer = (px: number, py: number) => {
    const g = Float32Array.from({ length: px * py }, () => r.next()), o = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * px, fy = (y / n) * py, ix = Math.floor(fx), iy = Math.floor(fy); let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const G = (a: number, b: number) => g[(b % py) * px + (a % px)];
      o[y * n + x] = (G(ix, iy) * (1 - u) + G(ix + 1, iy) * u) * (1 - v) + (G(ix, iy + 1) * (1 - u) + G(ix + 1, iy + 1) * u) * v;
    }
    return o;
  };
  return [[4, 4], [16, 2], [6, 6], [12, 12]].map(([px, py]) => {
    const o = new Float32Array(n * n); let a = 1;
    for (let k = 0; k < 3; k++, a *= 0.5) { const l = layer(px << k, py << k); for (let i = 0; i < o.length; i++) o[i] += l[i] * a; }
    let lo = Infinity, hi = -Infinity; for (const v of o) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return o.map((v) => (v - lo) / (hi - lo));
  });
}

/** Sign and mark: r glyph, g soft halo, b drop shadow. */
export function atlasTexture(cells: Cell[]) {
  const { W, H } = ATLAS, d = new Uint8Array(W * H * 4);
  const [A, B, C] = lettering();
  for (let j = 0; j < 256; j++) for (let i = 0; i < (j < 128 ? W : 256); i++) {
    const s = (j * W + i) * 4, o = ((j < 128 ? ATLAS.sign[1] + 127 - j : ATLAS.mark[1] + 255 - j) * W + i) * 4;
    d[o] = A[s]; d[o + 1] = B[s]; d[o + 2] = C[s]; d[o + 3] = 255;
  }
  const [nx, ny, n] = ATLAS.noise, ch = noise(n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) d[((ny + j) * W + nx + i) * 4 + c] = ch[c][j * n + i] * 255;
  const t = new THREE.DataTexture(d, W, H);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
  fillRooms(t, cells);
  return t;
}

/** Room states, and the impostor of both elevations: r frame cover, g room light, b daylight in the room, a glass cover. */
export function fillRooms(t: THREE.DataTexture, cells: Cell[]) {
  const W = ATLAS.W, d = t.image.data as Uint8Array;
  const put = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    const o = (y * W + x) * 4; d[o] = r * 255; d[o + 1] = g * 255; d[o + 2] = b * 255; d[o + 3] = a * 255;
  };
  cells.forEach((c, i) => put(ATLAS.cells[0] + (i % CELLS_W), ATLAS.cells[1] + Math.floor(i / CELLS_W), c.lit, c.warm, c.curtain, c.seed));
  const [cw, ch] = IMP, [ix, iy, iw, ih] = ATLAS.imp;
  for (let w = 0; w < 2; w++) for (let y = 0; y < FLOORS; y++) for (let x = 0; x < BAYS; x++) {
    const c = cells[y * CELLS_W + w * 16 + x];
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const u = (i + 0.5) / cw, v = (j + 0.5) / ch;
      const band = Math.min(1, Math.max(0, (BAND - v) * ch + 0.5)), frame = Math.max(band, i === 0 || i === cw - 1 ? 0.5 : 0), open = 1 - frame;
      const gv = Math.max(0, (v - BAND) / (1 - BAND)), side = Math.abs(u - 0.5) * 2;
      const mull = i === 2 || i === 13 ? 0.4 : 1, transom = gv > 0.86 ? 0.25 : 1, pane = side > 0.75 ? 0.6 : 1;
      const cur = side > 1 - c.curtain;
      const light = c.lit * (0.8 + 0.4 * gv) * mull * transom * pane * (cur ? 0.7 : 1) * open;
      const day = (cur ? 0.5 : 0.15 + 0.2 * (1 - gv) * c.seed) * open;
      put(ix + (w * BAYS + x) * cw + i, iy + y * ch + j, frame, Math.min(1, (light * 200) / 255), day, open * mull * transom);
    }
  }
  // Extend the border so that coarse mips stay clean.
  const P = 48;
  for (let j = -P; j < ih + P; j++) for (let i = -P; i < iw + P; i++) {
    if (i >= 0 && i < iw && j >= 0 && j < ih) continue;
    const si = ((i % cw) + cw) % cw + (i < 0 ? 0 : i >= iw ? iw - cw : i - (i % cw)), sj = ((j % ch) + ch) % ch + (j < 0 ? 0 : j >= ih ? ih - ch : j - (j % ch));
    const s = ((iy + sj) * W + ix + si) * 4; d.copyWithin(((iy + j) * W + ix + i) * 4, s, s + 4);
  }
  t.needsUpdate = true;
}
