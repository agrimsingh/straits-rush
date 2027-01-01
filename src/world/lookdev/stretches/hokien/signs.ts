import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { Rect } from '../../stretch/dress/geo';
import type { Kit } from '../../stretch/dress/material';
import { MARKET_ART } from '../../mm/hong-lim-market/art';
import { ASSETS } from './plan';

type Ctx = CanvasRenderingContext2D;
const FONT = '"Helvetica Neue", Arial, sans-serif';

function text(g: Ctx, t: string, x: number, y: number, px: number, col: string, max: number, weight = 'bold') {
  g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, max);
}
function walker(g: Ctx, x: number, y: number, k: number) {
  g.fillStyle = g.strokeStyle = '#151515'; g.lineCap = 'round'; g.lineWidth = 9 * k;
  g.beginPath(); g.arc(x + 3 * k, y - 34 * k, 8 * k, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x, y - 20 * k); g.lineTo(x - 3 * k, y + 6 * k); g.lineTo(x - 16 * k, y + 34 * k);
  g.moveTo(x - 3 * k, y + 6 * k); g.lineTo(x + 14 * k, y + 34 * k);
  g.moveTo(x - 16 * k, y - 2 * k); g.lineTo(x, y - 18 * k); g.lineTo(x + 15 * k, y - 4 * k); g.stroke();
}

type Own = [string, number, number, number, number, (g: Ctx, w: number, h: number) => void];
const OWN: Own[] = [
  ['name', 0, 512, 512, 128, (g, w, h) => { g.fillStyle = '#1d6a45'; g.fillRect(0, 0, w, h); g.strokeStyle = '#eee'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); text(g, 'Upper Hokien St', w / 2, h / 2 + 3, 58, '#f2f2ee', w - 50); }],
  ['cross', 512, 512, 192, 192, (g, w, h) => { g.fillStyle = '#1f4fa0'; g.fillRect(0, 0, w, h); g.fillStyle = '#f0f0ec'; g.beginPath(); g.moveTo(w / 2, 16); g.lineTo(w - 14, h - 22); g.lineTo(14, h - 22); g.fill(); walker(g, w / 2, h * 0.62, 1.05); g.fillStyle = '#151515'; for (let i = 0; i < 5; i++) g.fillRect(52 + i * 19, h - 38, 12, 8); }],
  ['park', 704, 512, 160, 320, (g, w, h) => { g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8a020'; g.fillRect(0, 0, w, 150); g.fillStyle = '#1f4fa0'; g.fillRect(30, 22, 100, 106); text(g, 'P', w / 2, 80, 92, '#fff', 90); g.fillStyle = '#b03028'; g.fillRect(0, 150, w, 26); g.fillStyle = '#555'; for (let i = 0; i < 6; i++) g.fillRect(18, 196 + i * 18, w - 36 - (i % 3) * 18, 7); }],
  ['noentry', 864, 512, 160, 160, (g, w, h) => { g.fillStyle = '#e8e8e4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b82820'; g.lineWidth = 16; g.beginPath(); g.arc(w / 2, h / 2, 62, 0, 7); g.moveTo(36, 36); g.lineTo(124, 124); g.stroke(); text(g, 'P', w / 2, h / 2 + 4, 76, '#1f4fa0', 80); }],
  ['binface', 0, 640, 256, 192, (g, w, h) => { g.fillStyle = '#34507a'; g.fillRect(0, 0, w, h); g.fillStyle = '#dcdcd6'; g.fillRect(30, 40, w - 60, 110); g.fillStyle = '#b8402c'; g.fillRect(44, 56, w - 88, 26); g.fillStyle = '#2c5c9c'; for (let i = 0; i < 3; i++) g.fillRect(44, 96 + i * 16, w - 88 - i * 20, 8); }],
  ['bay', 0, 1024, 768, 84, (g, w, h) => { g.fillStyle = '#24272b'; g.fillRect(0, 0, w, h); text(g, 'Loading Bay     Max ht 4.5m', w / 2, h / 2 + 2, 56, '#e8e8e4', w - 40, '500'); }],
  ['market', 0, 1112, 1024, 84, (g, w, h) => { g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h); text(g, 'HONG LIM MARKET & FOOD CENTRE', w / 2, h / 2 + 2, 56, '#f08a30', w - 30); }],
  ['furama', 0, 1200, 512, 128, (g, w, h) => { g.fillStyle = '#343c4a'; g.fillRect(0, 0, w, h); g.font = 'bold 70px Georgia, serif'; g.fillStyle = '#d8b060'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FURAMA', w / 2, 50, w - 40); text(g, 'CITY CENTRE', w / 2, 106, 30, '#d8b060', w - 120); }],
  ...['芳林', '巴刹', '熟食', '中心', 'HONG', 'LIM', '531A'].map((t, i): Own => ['round', i * 128, 1332, 124, 124, (g, w, h) => { g.fillStyle = '#e6e2d8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c85a20'; g.lineWidth = 8; g.beginPath(); g.arc(w / 2, h / 2, 52, 0, 7); g.stroke(); text(g, t, w / 2, h / 2 + 2, 40, '#b8401c', 84); }]),
  ...[['#f2e6c8', '#a82a20', '云吞面'], ['#f4f0e6', '#1e5a3a', 'CHICKEN RICE'], ['#e8b830', '#3a1c10', '咖喱饭'], ['#f4f0e6', '#b83a20', 'LAKSA'], ['#2a5a8a', '#f4f0e6', 'DRINKS'], ['#f0dcc0', '#6a2a1a', '肉骨茶']].map(([bg, fg, t], i): Own => ['stall', (i % 4) * 256, 1460 + (i >> 2) * 68, 252, 64, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.fillRect(0, h - 8, w, 8); text(g, t, w / 2, h / 2 - 2, 38, fg, w - 24); }]),
  ...[['#24407e', '#f0f0ec', 'TRAVEL'], ['#7a2e28', '#f4e8d0', 'PROVISIONS'], ['#2e5a48', '#f0f0e8', 'PHARMACY']].map(([bg, fg, t], i): Own => ['shop', i * 320, 1600, 316, 64, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); text(g, t, w / 2, h / 2 + 2, 40, fg, w - 30); }]),
  ['marshal', 704, 832, 160, 160, (g, w, h) => { g.fillStyle = '#e8e8e4'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8641c'; g.fillRect(0, 0, w, 50); text(g, 'MARSHAL', w / 2, 27, 28, '#fff', w - 16); text(g, '03', w / 2, 106, 76, '#222', w - 20); }],
  ['brake', 0, 832, 512, 160, (g, w, h) => { g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8b820'; for (let i = 0; i < 4; i++) { const x = 20 + i * 124; g.beginPath(); g.moveTo(x, 14); g.lineTo(x + 50, 14); g.lineTo(x + 110, h / 2); g.lineTo(x + 50, h - 14); g.lineTo(x, h - 14); g.lineTo(x + 60, h / 2); g.fill(); } }],
];

export const ATLAS = 2048;
/** Cells of `fronts.jpg`, which fills the right half of the atlas: [x, y, w, h] in pixels. */
export const CELLS = {
  wear: [0, 0, 1024, 384], shutter: [0, 384, 256, 288], louvre: [256, 384, 208, 288], plant: [464, 384, 192, 288], door: [656, 384, 128, 288],
  vent: [784, 384, 240, 144], cast: [784, 528, 240, 144], dock: [0, 672, 448, 288], garage: [448, 672, 576, 288],
  lobby: [0, 960, 512, 288], lounge: [512, 960, 512, 288], hose: [0, 1248, 256, 288], cabinet: [256, 1248, 256, 288], sitting: [512, 1248, 512, 288],
  foyer: [0, 1536, 512, 288], blocks: [512, 1536, 512, 288], slats: [0, 1824, 512, 224], render: [512, 1824, 512, 224],
} as const;
export type Cell = keyof typeof CELLS;
/** Atlas rectangle of a cell, inset against bleeding. */
export const cellRect = (c: Cell, inset = 3): Rect => {
  const [x, y, w, h] = CELLS[c];
  return [(1024 + x + inset) / ATLAS, 1 - (y + h - inset) / ATLAS, (1024 + x + w - inset) / ATLAS, 1 - (y + inset) / ATLAS];
};

/** Photographic facade textures. Without them the stretch leaves the hotel wall alone. */
export async function loadFronts(): Promise<ImageBitmap | null> {
  const buf = await assetIO.tryRead(`${ASSETS}fronts.jpg`);
  return buf ? createImageBitmap(new Blob([buf], { type: 'image/jpeg' })).catch(() => null) : null;
}

/** Cut-out creepers and shrubs for the terraces. */
export async function loadLeaves(): Promise<THREE.Texture | null> {
  const buf = await assetIO.tryRead(`${ASSETS}leaves.webp`);
  const bmp = buf ? await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none' }).catch(() => null) : null;
  if (!bmp) return null;
  const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** An atlas for this stretch: the shared race artwork, the street's own signs and its facade textures. */
export function ownAtlas(kit: Kit, fronts: ImageBitmap | null, market = false) {
  const N = ATLAS, NH = ATLAS, cv = document.createElement('canvas'); cv.width = N; cv.height = NH;
  const g = cv.getContext('2d')!, src = kit.atlas.image as ImageBitmap, rects: Record<string, Rect[]> = {};
  g.fillStyle = '#777'; g.fillRect(0, 0, N, NH);
  const put = (k: string, x: number, y: number, w: number, h: number) => (rects[k] ??= []).push([(x + 1.5) / N, 1 - (y + h - 1.5) / NH, (x + w - 1.5) / N, 1 - (y + 1.5) / NH]);
  const copy = (k: string, i: number, x: number, y: number, w: number, h: number) => {
    const r = kit.rects[k]?.[i]; if (!r) return;
    // The source bitmap is stored bottom-up.
    g.save(); g.translate(x, y + h); g.scale(1, -1);
    g.drawImage(src, r[0] * src.width, r[1] * src.height, (r[2] - r[0]) * src.width, (r[3] - r[1]) * src.height, 0, 0, w, h);
    g.restore(); put(k, x, y, w, h);
  };
  for (let i = 0; i < 8; i++) copy('race', i, (i % 2) * 384, Math.floor(i / 2) * 96, 384, 96);
  copy('chevR', 0, 0, 384, 384, 120); copy('cardboard', 0, 384, 448, 128, 60);
  for (let i = 0; i < 3; i++) copy('flag', i, 772 + i * 84, 0, 80, 240);
  for (const [k, x, y, w, h, draw] of market ? [...OWN, ...MARKET_ART] : OWN) { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore(); put(k, x, y, w, h); }
  if (fronts) { g.drawImage(fronts, 1024, 0, 1024, 2048); fronts.close(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  kit.atlas.dispose(); src.close?.();
  kit.atlas = t; kit.rects = rects; kit.bytes = N * NH * 5.33 + 350000;
  const drop = kit.dispose.bind(kit); kit.dispose = () => { drop(); t.dispose(); };
}
