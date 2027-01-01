// Signage and a clock dial, composed with licensed food and kitchen photographs, plus masks for pierced ironwork.
import * as THREE from 'three';
import { canvasTexture, rng } from '../_kit/kit';
import { DISH_H, KITCHEN_H, KITCHEN_W, getPhotos } from './photos';

export type UV = readonly [number, number, number, number];
const N = 2048, OWN = 2560 + 2 * KITCHEN_H, NH = OWN + 11 * 128 + 6 * 256;
const uv = (x: number, y: number, w: number, h: number, W = N, H = NH): UV => [(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H];

const FONT = '"Helvetica Neue", Helvetica, Arial, "PingFang SC", "Hiragino Sans GB", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
// name, second line, background, ink, accent
const SIGNS: [string, string, string, string, string][] = [
  ['HAINANESE CHICKEN RICE', '海南鸡饭', '#f4f2ec', '#c42a22', '#1f4a8c'],
  ['CHEE CHEONG FUN', '港式猪肠粉', '#f6f6f4', '#d0202a', '#1e3f8a'],
  ['NASI LEMAK', 'AYAM TALIWANG', '#23704a', '#fff3d6', '#e8b93a'],
  ['TEOCHEW FISHBALL NOODLE', '潮州鱼圆面', '#f4f4f2', '#1c3f8c', '#d0302a'],
  ['HOKKIEN MEE', '福建面', '#f2c230', '#8a1a14', '#1e1e22'],
  ['CHAR KWAY TEOW', '炒粿条', '#222226', '#f5c542', '#d2452e'],
  ['BRIYANI', 'INDIAN KITCHEN', '#d86a1e', '#fff6e0', '#5a1e10'],
  ['WANTON NOODLE', '云吞面', '#f4f2ec', '#1c3f78', '#c8322c'],
  ['HONG KONG ROASTED', '烧腊', '#b8202a', '#f6d060', '#f6d060'],
  ['YONG TAU FOO', '酿豆腐', '#f2f2ee', '#1e6a4a', '#d86a2a'],
  ['JAPANESE & KOREAN', '日韩料理', '#f4f4f4', '#1e3a8a', '#d8302a'],
  ['DIM SUM', '点心', '#b5263f', '#fff0e0', '#f4b860'],
  ['FRESH JUICES', 'SUGAR CANE', '#5c8a3a', '#fffbe8', '#f4d03a'],
  ['XIAO LONG BAO', '生煎小笼包', '#f4f0e8', '#b8261e', '#2a2a2a'],
  ['BAK KUT TEH', '肉骨茶', '#4a2c1e', '#f2dfb8', '#c86a2a'],
  ['BAN MIAN', '板面', '#e8c860', '#8a1e1a', '#1e1e22'],
  ['BBQ SEAFOOD', '烧烤海鲜', '#1e2a4a', '#ffd84a', '#e8402a'],
  ['POPIAH & ROJAK', '薄饼 · 罗惹', '#f4f0e6', '#2a6a3c', '#d9542a'],
  ['BRAISED DUCK', '潮州卤鸭', '#c8302a', '#fff4dc', '#f0c040'],
  ['MALA HOT POT', '麻辣香锅', '#d8306a', '#ffffff', '#ffe060'],
  ['THAI KITCHEN', 'TOM YUM', '#1e7a6a', '#ffe9a8', '#e85a3a'],
  ['MIXED VEG RICE', '经济饭 · 粥', '#f4f2ec', '#2a2a2a', '#d06a1a'],
  ['KOPI KIOSK', '', '#000000', '#fff0d0', '#c8782a'],
  ['BEVERAGES', '', '#000000', '#e0bc78', '#c8a060'],
];
/** Stall numbers shown on each board. */
const NUMS = [14, 1, 71, 32, 26, 74, 20, 57, 4, 60, 13, 22, 65, 64, 27, 16, 67, 2, 9, 61, 29, 28];
export const N_SIGNS = 22, KIOSK_SIGN = 22, N_MENUS = 8, N_BACKS = 4, N_BLADES = 8;

export const signUV = (i: number): UV => uv((i % 3) * 512, Math.floor(i / 3) * 128, 512, 128);
export const nameUV = (): UV => uv(1536, 512, 512, 128);
export const dialUV = (): UV => uv(1536, 0, 512, 512);
export const tagUV = (i: number): UV => uv(1536 + (i % 4) * 128, 640 + Math.floor(i / 4) * 128, 128, 128);
export const exitUV = (): UV => uv(1536, 896, 256, 128);
export const menuUV = (i: number): UV => uv((i % 4) * 512, 1024 + Math.floor((i % 8) / 4) * 256, 512, 256);
/** One square panel of a menu board. */
export const panelUV = (i: number, j = 0): UV => uv((i % 4) * 512 + (j % 2) * 256, 1024 + Math.floor((i % 8) / 4) * 256, 256, 256);
const backAt = (i: number): [number, number] => [(i % 2) * KITCHEN_W, 2560 + Math.floor((i % 4) / 2) * KITCHEN_H];
/** Kitchen interior, cropped to the aspect of the wall it covers. `at` slides the crop across the spare width. */
export const backUV = (i: number, aspect = KITCHEN_W / KITCHEN_H, at = 0.5): UV => {
  const [x, y] = backAt(i), w = Math.min(KITCHEN_W, KITCHEN_H * aspect), h = Math.min(KITCHEN_H, KITCHEN_W / aspect);
  return uv(x + (KITCHEN_W - w) * at, y + (KITCHEN_H - h) / 2, w, h);
};
/** Rows of canned drinks on chiller shelves. */
export const stockUV = (): UV => backUV(2, 0.75, 0.62);
export const bladeUV = (i: number): UV => uv((i % 8) * 256, 1792, 256, 256);
export const priceUV = (): UV => uv(1792, 896, 256, 128);
export const N_STRIPS = 6;
// Which cuisine each name board sells: 0 rice, 1 noodles, 2 dim sum, 3 curries, 4 soups, 5 drinks.
const CUISINE = [0, 2, 3, 4, 1, 1, 3, 1, 0, 2, 0, 2, 5, 2, 4, 4, 1, 2, 0, 4, 1, 0];
/** Whether a stall's own menus are drawn on a pale ground. */
export const paleMenu = (sign: number) => ![1, 3].includes((sign * 7) % 5);
export const isDrinks = (sign: number) => CUISINE[sign % N_SIGNS] === 5;
/** Menu board and strip that suit the stall behind a name board. */
export const menuFor = (sign: number, v = 0) => (isDrinks(sign) ? 7 : [0, 1, 2, 3, 4, 5, 6][(CUISINE[sign % N_SIGNS] + (v % 2 && CUISINE[sign % N_SIGNS] === 0 ? 5 : 0))]);
export const stripFor = (sign: number) => CUISINE[sign % N_SIGNS];
/** Wide, low menu strip of dishes in a row. */
export const stripUV = (i: number): UV => uv((i % 2) * 1024, 2048 + Math.floor((i % 6) / 2) * 128, 1024, 128);
/** Each name board has its own menu strip and board, in its own colours. */
export const ownStripUV = (sign: number): UV => uv((sign % 2) * 1024, OWN + Math.floor((sign % 22) / 2) * 128, 1024, 128);
export const ownMenuUV = (sign: number, half = -1): UV => { const x = (sign % 4) * 512, y = OWN + 1408 + Math.floor((sign % 22) / 4) * 256; return half < 0 ? uv(x, y, 512, 256) : uv(x + (half % 2) * 256, y, 256, 256); };
const WIDE = ['trays', 'satay7', 'satay8', 'way0'] as const, SQUARE = ['thanks', 'best7', 'best8', 'way1'] as const;
/** Service boards: `trays`, `satay*` and `way0` are 3:1, the rest square. */
export const serviceUV = (s: (typeof WIDE)[number] | (typeof SQUARE)[number]): UV => {
  const i = (WIDE as readonly string[]).indexOf(s);
  return i >= 0 ? uv(i * 384, 2432, 384, 128) : uv(1536 + (SQUARE as readonly string[]).indexOf(s) * 128, 2432, 128, 128);
};

type Ctx = CanvasRenderingContext2D;
const fill = (g: Ctx, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function text(g: Ctx, s: string, x: number, y: number, size: number, maxW: number, c: string, font = FONT, weight = 800) {
  g.font = `${weight} ${size}px ${font}`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(s, x, y, maxW);
}
const disc = (g: Ctx, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

const pick = <T,>(a: readonly T[], R: () => number) => a[Math.floor(R() * a.length) % a.length];
function oval(g: Ctx, c: string, x: number, y: number, rx: number, ry: number, a = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); }
function shade(g: Ctx, x: number, y: number, r: number, c0: string, c1: string) {
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
}
const FOODS = [['#f0a040', '#a8420e'], ['#c87a3a', '#5a2a10'], ['#f2d27a', '#b8802a'], ['#e86a30', '#8a1e10'], ['#e8d8b0', '#a08a60'], ['#d8a050', '#7a4a18']];
// Cells of the dish sheet and what each shows.
const DISHES: [number, string][] = [[0, 'Roast Meat Rice'], [1, 'Pork Chop Rice'], [2, 'Braised Pork Rice'], [3, 'Fried Bee Hoon'], [4, 'Mee Goreng'], [5, 'Fried Kway Teow'], [6, 'Fried Rice'], [7, 'Nasi Lemak'], [8, 'Baked Rice'], [9, 'Xiao Long Bao'], [10, 'Potstickers'], [11, 'Wanton Mee'], [12, 'Curry Vegetables'], [13, 'Meatball Soup'], [14, 'Noodle Soup'], [15, 'Beef Noodles'], [16, 'Soup Noodles'], [17, 'Fish Porridge'], [18, 'Chicken Rice'], [20, 'Chicken Curry'], [21, 'Briyani'], [22, 'Tofu Set'], [23, 'Spring Rolls'], [24, 'Chicken Wings']];
const DRINKS: [number, string][] = [[19, 'Sugarcane Juice'], [31, 'Watermelon Juice'], [27, 'Pineapple Juice'], [28, 'Lemon Tea'], [26, 'Mango Smoothie'], [29, 'Ice Cream']];
const SETS = [[0, 1, 2, 6, 8, 18, 24, 14], [3, 11, 5, 13, 15, 14, 16, 10, 23], [9, 10, 23, 24, 17, 13, 16, 1], [7, 20, 21, 22, 12, 24, 8, 6], [11, 13, 14, 15, 16, 17, 9, 2]];
let menu: [number, string][] = DISHES, cursor = 0, lastDish = '';
const useSet = (i: number, drinks = false) => { menu = drinks ? DRINKS : SETS[i % SETS.length].map((c) => DISHES.find((d) => d[0] === c)!); cursor = i * 3; };
/** Draw the next dish photograph, cropped to fill the rectangle. */
function snap(g: Ctx, x: number, y: number, w: number, h: number) {
  const [c, name] = menu[cursor++ % menu.length];
  lastDish = name;
  const sw = Math.min(256, 192 * (w / h)), sh = Math.min(192, 256 * (h / w));
  g.drawImage(getPhotos().sheet!, (c % 8) * 256 + (256 - sw) / 2, Math.floor(c / 8) * 192 + (192 - sh) / 2, sw, sh, x, y, w, h);
}
/** A plated dish: a round crop of a photograph, or a painted stand-in. */
function dish(g: Ctx, x: number, y: number, r: number, R: () => number, kind = Math.floor(R() * 6)) {
  if (getPhotos().sheet) {
    disc(g, 'rgba(0,0,0,.35)', x + r * 0.06, y + r * 0.08, r);
    g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); snap(g, x - r, y - r, 2 * r, 2 * r); g.restore();
    return;
  }
  const [c0, c1] = FOODS[kind % 6];
  disc(g, 'rgba(0,0,0,.4)', x + r * 0.08, y + r * 0.1, r);
  const bowl = pick(['#f4f1ea', '#f4f1ea', '#2a2624', '#3c5c8a'], R);
  shade(g, x, y, r, bowl, bowl === '#f4f1ea' ? '#b8b2a6' : bowl);
  shade(g, x, y, r * 0.78, c0, c1);
  g.lineCap = 'round';
  if (kind % 3 !== 2) for (let i = 0; i < 26; i++) { // noodles or grains
    const a = R() * 6.28, q = R() * r * 0.6;
    g.strokeStyle = i % 2 ? 'rgba(255,225,160,.45)' : 'rgba(70,30,10,.4)'; g.lineWidth = Math.max(1, r * 0.05);
    g.beginPath(); g.arc(x + Math.cos(a) * q, y + Math.sin(a) * q, r * (0.1 + R() * 0.15), a, a + 2.2); g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const a = R() * 6.28, q = R() * r * 0.45;
    oval(g, pick(['#3e7a2a', '#6aa03a', '#2e5a22'], R), x + Math.cos(a) * q, y + Math.sin(a) * q, r * 0.22, r * 0.1, R() * 3);
  }
  const top = Math.floor(R() * 3);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + R() * 0.5, px = x + Math.cos(a) * r * 0.32, py = y + Math.sin(a) * r * 0.32;
    if (top === 0) { shade(g, px, py, r * 0.16, '#f6c8a0', '#c8502a'); }
    else if (top === 1) { oval(g, '#6a3418', px, py, r * 0.24, r * 0.11, a); oval(g, '#a8642e', px - r * 0.03, py - r * 0.03, r * 0.16, r * 0.05, a); }
    else if (i < 2) { oval(g, '#fbf8f0', px, py, r * 0.2, r * 0.16, a); shade(g, px, py, r * 0.1, '#ffd050', '#e88a10'); }
    else shade(g, px, py, r * 0.13, '#fff4e0', '#b89a70');
  }
  for (let i = 0; i < 14; i++) { const a = R() * 6.28, q = R() * r * 0.6; disc(g, pick(['#d02a18', '#f8f0d0', '#4a8a2a'], R), x + Math.cos(a) * q, y + Math.sin(a) * q, r * 0.035); }
  oval(g, 'rgba(255,255,255,.18)', x - r * 0.25, y - r * 0.3, r * 0.3, r * 0.12, -0.6);
}
/** Menu photograph filling a rectangle. */
function photo(g: Ctx, x: number, y: number, w: number, h: number, R: () => number) {
  if (getPhotos().sheet) { snap(g, x, y, w, h); return; }
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  const [a, b] = pick([['#5a3a24', '#1e120c'], ['#3a3a3a', '#141414'], ['#8a6a48', '#3a2616'], ['#6a1e14', '#200806'], ['#c8b8a0', '#6a5a48']], R);
  gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(x, y, w, h);
  const r = Math.min(w, h) * 0.46;
  if (w > h * 1.5) { dish(g, x + w * 0.32, y + h * 0.52, r * 1.05, R); dish(g, x + w * 0.75, y + h * 0.45, r * 0.8, R); }
  else dish(g, x + w / 2 + (R() - 0.5) * w * 0.1, y + h / 2, r * (0.95 + R() * 0.2), R);
  g.restore();
}
const WORDS = ['Set', 'Chicken', 'Noodle', 'Rice', 'Soup', 'Fried', 'Special', 'Prawn', 'Mee', 'Fish', 'Spicy', 'Roast', 'Beef', 'Curry', 'Dry', 'Egg'];
const phrase = (R: () => number, n = 2) => { const s = Array.from({ length: n }, () => pick(WORDS, R)).join(' '); return lastDish && n < 3 ? (n === 1 ? lastDish.split(' ')[0] : lastDish) : s; };
function label(g: Ctx, s: string, x: number, y: number, size: number, maxW: number, c: string, weight = 700) {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = c; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(s, x, y, maxW);
}
const lines = (g: Ctx, x: number, y: number, w: number, n: number, c: string, R: () => number, gap = 11) => { for (let i = 0; i < n; i++) label(g, phrase(R, 3), x, y + i * gap - 2, gap - 2, w * (0.7 + R() * 0.3), c, 500); };
const price = (R: () => number) => `$${(3.5 + Math.floor(R() * 12) * 0.5).toFixed(2)}`;
/** A crisp dark rim inside each lit panel. */
function backlight(g: Ctx, x: number, y: number, w: number, h: number, R: () => number) {
  R(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, w - 4, h - 4);
}

function drawDial(g: Ctx, cx: number, cy: number, r: number) {
  fill(g, '#e6e2d8', cx - r - 8, cy - r - 8, 2 * r + 16, 2 * r + 16);
  const ink = '#1c1c1e';
  g.strokeStyle = ink; g.lineCap = 'butt';
  const ring = (q: number, w: number) => { g.lineWidth = w; g.beginPath(); g.arc(cx, cy, q, 0, 7); g.stroke(); };
  ring(r * 0.95, r * 0.06); ring(r * 0.84, r * 0.025); ring(r * 0.6, r * 0.035);
  for (let i = 0; i < 60; i++) { const a = (i / 60) * 6.2832; disc(g, '#e6e2d8', cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95, r * 0.012); }
  const roman = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) {
    g.save(); g.translate(cx, cy); g.rotate((i / 12) * 6.2832);
    g.font = `900 ${r * 0.24}px ${SERIF}`; g.lineWidth = r * 0.018; g.strokeStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText(roman[i], 0, -r * 0.715, r * 0.32); text(g, roman[i], 0, -r * 0.715, r * 0.24, r * 0.32, ink, SERIF, 900);
    g.restore();
  }
  // interlocking tracery
  g.lineWidth = r * 0.038;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.2832;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6);
    g.lineTo(cx + Math.cos(a + 2.2) * r * 0.6, cy + Math.sin(a + 2.2) * r * 0.6); g.stroke();
  }
  ring(r * 0.36, r * 0.025);
  const hand = (a: number, l: number, w: number) => { g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - Math.sin(a) * l * 0.2, cy + Math.cos(a) * l * 0.2); g.lineTo(cx + Math.sin(a) * l, cy - Math.cos(a) * l); g.stroke(); };
  hand(-0.95, r * 0.45, r * 0.08); hand(1.05, r * 0.7, r * 0.06);
  disc(g, ink, cx, cy, r * 0.07);
}

function paintSigns(g: Ctx) {
  const R = rng('lps-atlas');
  fill(g, '#555', 0, 0, N, NH);
  SIGNS.forEach(([a, b, bg, ink, acc], i) => {
    const x = (i % 3) * 512, y = Math.floor(i / 3) * 128;
    useSet(CUISINE[i] ?? 0, isDrinks(i));
    fill(g, bg, x, y, 512, 128);
    if (i === KIOSK_SIGN) { g.fillStyle = ink; g.beginPath(); g.roundRect(x + 24, y + 32, 84, 64, 26); g.fill(); lines(g, x + 38, y + 46, 56, 4, '#8a6a40', R, 10); text(g, a, x + 306, y + 68, 66, 370, ink, FONT, 800); return; }
    if (i > KIOSK_SIGN) { g.strokeStyle = acc; g.lineWidth = 5; g.strokeRect(x + 12, y + 12, 488, 104); text(g, a, x + 256, y + 68, 62, 420, ink, SERIF, 700); return; }
    fill(g, acc, x, y + 114, 512, 14); fill(g, acc, x, y, 512, 8);
    const style = i % 5;
    const cjk = /[一-龥]/.test(b);
    if (cjk && i % 3 !== 2) { // large Chinese characters over the English name, as on most boards in the hall
      disc(g, acc, x + 62, y + 60, 42); disc(g, bg, x + 62, y + 60, 35); text(g, b[0], x + 62, y + 62, 44, 60, ink);
      text(g, b, x + 300, y + 46, 62, 380, ink, FONT, 900);
      text(g, a, x + 300, y + 98, 26, 390, bg.startsWith('#f') ? '#222' : ink, FONT, 800);
    } else if (style === 3) { photo(g, x, y + 8, 150, 106, R); text(g, a, x + 330, y + 50, 50, 340, ink); text(g, b, x + 330, y + 92, 26, 330, acc, FONT, 700); }
    else {
      const tx = style === 0 ? x + 300 : x + 256, mw = style === 0 ? 370 : 460;
      if (style === 0) { disc(g, acc, x + 66, y + 61, 44); dish(g, x + 66, y + 61, 36, R); }
      if (style === 2) { g.strokeStyle = acc; g.lineWidth = 4; g.strokeRect(x + 14, y + 16, 484, 92); }
      text(g, a, tx, y + 50, 58, mw, ink, i % 4 === 3 ? SERIF : FONT, 800);
      text(g, b, tx, y + 94, 28, mw, i % 2 ? acc : ink, FONT, 600);
    }
    fill(g, '#e8e0c8', x + 474, y + 100, 34, 24); text(g, String(NUMS[i]), x + 491, y + 113, 18, 30, '#222');
  });
  drawDial(g, 1792, 256, 246);
  fill(g, '#24473a', 1536, 512, 512, 128); g.strokeStyle = '#c8a860'; g.lineWidth = 4; g.strokeRect(1546, 522, 492, 108);
  text(g, 'LAU PA SAT', 1740, 578, 54, 370, '#ecd9a0', SERIF, 700); text(g, '老巴刹', 1978, 578, 34, 110, '#ecd9a0');
  for (let i = 0; i < 8; i++) {
    const x = 1536 + (i % 4) * 128 + 64, y = 640 + Math.floor(i / 4) * 128 + 64;
    fill(g, '#a82a26', x - 64, y - 64, 128, 128); disc(g, '#e8c8b8', x, y, 56); disc(g, '#b02c28', x, y, 52);
    text(g, String(i + 1), x, y + 6, 70, 90, '#f6eedc');
  }
  fill(g, '#1f9a4a', 1536, 896, 256, 128); text(g, 'EXIT', 1664, 962, 70, 220, '#f2fff4');
  fill(g, '#f2efe6', 1792, 896, 256, 128); fill(g, '#c8322c', 1792, 896, 256, 44);
  text(g, 'SET MEAL', 1920, 920, 30, 230, '#fff'); text(g, '$5.80', 1920, 982, 56, 230, '#222');
  // tall lit menu boards
  const BOARDS = [['#f4f2ee', '#2a2622', '#c8322c'], ['#f4f0e6', '#2a2622', '#c8322c'], ['#a8342c', '#fff2dc', '#f0cc70'], ['#f6f0e2', '#4a2a14', '#d0601e'], ['#f4f1ea', '#3a2a1e', '#b8402e'], ['#26262a', '#f4ecd8', '#e8a030'], ['#1f5a3a', '#fff4dc', '#f0c040'], ['#e8f2ea', '#1e4a2e', '#d8502a']];
  for (let i = 0; i < N_MENUS; i++) {
    const x = (i % 4) * 512, y = 1024 + Math.floor(i / 4) * 256, [bg, ink, acc] = BOARDS[i];
    useSet(i, i >= 6);
    fill(g, bg, x, y, 512, 256);
    for (let h = 0; h < 2; h++) {
      const px = x + h * 256, kind = (i + h) % 3;
      if (kind === 0) { // one hero photograph over a price list
        photo(g, px + 8, y + 8, 240, 150, R);
        fill(g, acc, px + 8, y + 164, 150, 16); label(g, phrase(R), px + 12, y + 166, 13, 140, '#fff'); lines(g, px + 10, y + 188, 150, 5, ink, R);
        text(g, `$${(4 + R() * 6).toFixed(2)}`, px + 205, y + 205, 30, 84, acc);
      } else if (kind === 1) { // grid of dishes
        for (let c = 0; c < 2; c++) for (let l = 0; l < 2; l++) {
          const cx = px + 8 + c * 122, cy = y + 8 + l * 122;
          photo(g, cx, cy, 116, 88, R); label(g, phrase(R), cx, cy + 93, 12, 76, ink); label(g, price(R), cx + 80, cy + 93, 12, 36, acc); label(g, phrase(R, 3), cx, cy + 107, 8, 100, ink, 500);
        }
      } else { // list beside stacked photographs
        fill(g, acc, px + 8, y + 8, 240, 26); text(g, pick(['SIGNATURE', 'SET MEALS', 'DAILY SPECIALS', 'RECOMMENDED'], R), px + 128, y + 22, 18, 220, '#fff');
        for (let l = 0; l < 3; l++) { photo(g, px + 8, y + 42 + l * 70, 100, 64, R); label(g, phrase(R), px + 118, y + 46 + l * 70, 14, 126, ink); lines(g, px + 118, y + 66 + l * 70, 90, 2, ink, R); label(g, price(R), px + 200, y + 88 + l * 70, 15, 46, acc, 800); }
      }
    }
    backlight(g, x, y, 256, 256, R); backlight(g, x + 256, y, 256, 256, R);
    fill(g, '#111', x + 254, y, 4, 256);
  }
  // kitchen walls
  const sheet = getPhotos().sheet;
  for (let i = 0; i < N_BACKS; i++) {
    const [bx, by] = backAt(i);
    if (sheet) { g.drawImage(sheet, bx, DISH_H + by - 2560, KITCHEN_W, KITCHEN_H, bx, by, KITCHEN_W, KITCHEN_H); continue; }
    const x = 0, y = 0;
    g.save(); g.translate(bx, by); g.scale(KITCHEN_W / 512, KITCHEN_H / 256);
    g.save(); g.beginPath(); g.rect(x, y, 512, 256); g.clip();
    fill(g, ['#8c867a', '#7e8280', '#5a5048', '#948a78'][i], x, y, 512, 256);
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1.5;
    for (let l = 0; l < 256; l += 20) { g.beginPath(); g.moveTo(x, y + l); g.lineTo(x + 512, y + l); g.stroke(); }
    for (let c = 0; c < 512; c += 36) { g.beginPath(); g.moveTo(x + c, y); g.lineTo(x + c, y + 256); g.stroke(); }
    if (i === 2) {
      for (let f = 0; f < 3; f++) {
        fill(g, '#18191c', x + 20 + f * 160, y + 20, 150, 236); fill(g, '#9aa4aa', x + 30 + f * 160, y + 32, 130, 224);
        for (let s = 0; s < 4; s++) {
          const sy = y + 84 + s * 54; let col = '#8a3a30';
          for (let c = 0; c < 8; c++) {
            if (c % 3 === 0) col = pick(['#8a3a30', '#4a6a48', '#b08a40', '#3e5470', '#c8c0b0', '#5a3a24', '#a0a4a8'], R);
            if (R() < 0.12) continue;
            const bx = x + 35 + f * 160 + c * 16, bh = s % 2 ? 30 : 40;
            fill(g, col, bx, sy - bh + 8, 11, bh - 8); fill(g, col, bx + (s % 2 ? 0 : 3), sy - bh, s % 2 ? 11 : 5, 9);
            fill(g, 'rgba(235,230,215,.7)', bx, sy - 16, 11, 8); fill(g, 'rgba(255,255,255,.25)', bx + 2, sy - bh + 9, 2, bh - 10);
          }
          fill(g, '#4a4a4a', x + 30 + f * 160, sy, 130, 5);
        }
      }
    } else {
      const gr = g.createLinearGradient(x, 0, x + 300, 0); gr.addColorStop(0, '#5c6064'); gr.addColorStop(0.5, '#a4a8aa'); gr.addColorStop(1, '#55585c');
      g.fillStyle = gr; g.fillRect(x + 20, y + 70, 280, 186);
      fill(g, '#2a2a2a', x + 30, y + 110, 260, 5);
      for (let c = 0; c < 7; c++) { const cx = x + 48 + c * 36; fill(g, '#333', cx, y + 112, 3, 40); oval(g, c % 2 ? '#222' : '#b0b4b8', cx + 1, y + 160, 12, 12); }
      for (let s = 0; s < 2; s++) {
        fill(g, '#3a3a3a', x + 320, y + 90 + s * 70, 180, 6);
        for (let c = 0; c < 8; c++) { const hh = 24 + R() * 24; fill(g, pick(['#a83a2a', '#d8d0c0', '#3a2a1e', '#c89030', '#5a7a3a', '#888'], R), x + 324 + c * 22, y + 90 + s * 70 - hh, 16, hh); }
      }
      fill(g, '#e8e4d8', x + 330, y + 180, 70, 50); lines(g, x + 336, y + 188, 56, 4, '#444', R, 10);
      if (i === 1) { fill(g, '#8a1e18', x + 420, y + 180, 60, 60); text(g, '福', x + 450, y + 211, 44, 50, '#e0b040'); }
    }
    // conduit, sockets and taped notices
    fill(g, 'rgba(60,60,60,.6)', x, y + 12, 512, 4); fill(g, 'rgba(60,60,60,.6)', x + 308, y + 12, 4, 200); fill(g, '#d8d6d0', x + 302, y + 208, 16, 12);
    for (let n = 0; n < 4; n++) { g.save(); g.translate(x + 30 + R() * 440, y + 30 + R() * 40); g.rotate((R() - 0.5) * 0.12); fill(g, pick(['#e6e2d6', '#e0d8a0', '#c8d8e0'], R), 0, 0, 26, 34); lines(g, 3, 6, 20, 3, '#555', R, 9); g.restore(); }
    // grease haze above the range
    if (i !== 2) { const hz = g.createRadialGradient(x + 160, y + 200, 10, x + 160, y + 200, 150); hz.addColorStop(0, 'rgba(50,35,20,.3)'); hz.addColorStop(1, 'rgba(50,35,20,0)'); g.fillStyle = hz; g.fillRect(x, y, 512, 256); }
    const sh = g.createLinearGradient(0, y, 0, y + 256); sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(0.3, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = sh; g.fillRect(x, y, 512, 256);
    g.restore(); g.restore();
  }
  // projecting blade signs
  const BLADES = [['鸡饭', 'RICE', '#c8322c', '#fff4dc'], ['叻沙', 'LAKSA', '#d8b45a', '#6a2a1c'], ['面', 'MEE', '#1f4f8c', '#ffffff'], ['点心', 'DIM SUM', '#f4f0e6', '#b5263f'], ['茶', 'TEH', '#2f7a4c', '#ffe9a8'], ['BBQ', 'GRILL', '#1e1c1a', '#ffb040'], ['粥', 'CONGEE', '#a8603a', '#fff6e0'], ['冰', 'ICE', '#3a8ac2', '#ffffff']];
  BLADES.forEach(([a, b, bg, ink], i) => {
    const x = i * 256, y = 1792;
    useSet([0, 1, 4, 2, 5, 1, 4, 5][i], i === 4 || i === 7);
    fill(g, bg, x, y, 256, 256); g.strokeStyle = ink; g.lineWidth = 8; g.strokeRect(x + 14, y + 14, 228, 228);
    if (i % 3 === 2) { photo(g, x + 28, y + 28, 200, 130, R); text(g, b, x + 128, y + 198, 46, 200, ink); }
    else { text(g, a, x + 128, y + 110, 120, 200, ink, FONT, 900); text(g, b, x + 128, y + 205, 38, 200, ink); }
    backlight(g, x, y, 256, 256, R);
  });
  for (let i = 0; i < N_SIGNS; i++) backlight(g, (i % 3) * 512, Math.floor(i / 3) * 128, 512, 128, R);
  // low menu strips: one row of dishes
  const STRIPS = [['#f4f4f2', '#1e2a4a', '#d0302a'], ['#2a2624', '#f6ecd6', '#f0a030'], ['#f2f0ea', '#2a2622', '#c8322c'], ['#c8203a', '#ffffff', '#ffe080'], ['#1e3a78', '#ffffff', '#ffd040'], ['#f2f6ee', '#1e4a2e', '#e0602a']];
  STRIPS.forEach(([bg, ink, acc], i) => {
    const x = (i % 2) * 1024, y = 2048 + Math.floor(i / 2) * 128, n = 6 + (i % 2), w = 1024 / n;
    useSet(i, i === 5);
    fill(g, bg, x, y, 1024, 128);
    for (let c = 0; c < n; c++) {
      const cx = x + c * w;
      if (i % 2 === 0) { photo(g, cx + 5, y + 7, w - 10, 94, R); label(g, phrase(R), cx + 7, y + 105, 16, w - 66, ink); label(g, price(R), cx + w - 56, y + 105, 16, 50, acc, 800); }
      else { photo(g, cx + 6, y + 8, w - 12, 112, R); fill(g, bg, cx + 6, y + 96, w - 12, 24); label(g, phrase(R), cx + 10, y + 100, 16, w - 70, ink); label(g, price(R), cx + w - 58, y + 100, 16, 48, acc, 800); }
    }
    backlight(g, x, y, 1024, 128, R);
  });
  for (let i = 0; i < N_SIGNS; i++) {
    const [, , sbg, sink, sacc] = SIGNS[i], pale = sbg > '#e', look = (i * 7) % 5;
    // most boards are pale with the stall's accent; some take the stall colour or go dark
    const [bg, ink, acc] = look === 1 ? (pale ? [sink, '#ffffff', '#ffe080'] : [sbg, sink, sacc]) : look === 3 ? ['#1f1d1c', '#f4ecdc', pale ? '#f0a040' : sbg] : look === 4 ? ['#f6e7b8', '#4a2410', '#b8301c'] : ['#f5f5f2', '#23262c', pale ? sink : sbg];
    useSet(CUISINE[i], isDrinks(i)); cursor = CUISINE.slice(0, i).filter((c) => c === CUISINE[i]).length * 3;
    // the loudest red plate appears on a single stall
    if (i === 16) menu = [DISHES[4], ...menu];
    const x = (i % 2) * 1024, y = OWN + Math.floor(i / 2) * 128, lay = [0, 1, 0, 3][(i * 3) % 4];
    fill(g, bg, x, y, 1024, 128);
    if (lay === 0) { // round plates
      const n = 6 + (i % 3), w = 1024 / n;
      for (let c = 0; c < n; c++) { dish(g, x + c * w + w / 2, y + 54, 46, R); text(g, `${phrase(R, 1)} ${price(R)}`, x + c * w + w / 2, y + 113, 17, w - 10, ink); }
    } else if (lay === 1) { // photo beside a list
      for (let c = 0; c < 3; c++) { const cx = x + c * 341; photo(g, cx + 8, y + 10, 150, 108, R); label(g, phrase(R), cx + 168, y + 14, 20, 160, acc, 800); lines(g, cx + 168, y + 46, 150, 2, ink, R, 24); label(g, price(R), cx + 168, y + 98, 20, 100, acc, 800); }
    } else if (lay === 2) { // two rows of small dishes
      for (let c = 0; c < 6; c++) for (let l = 0; l < 2; l++) { const cx = x + c * 170, cy = y + l * 62; photo(g, cx + 6, cy + 6, 80, 54, R); label(g, phrase(R, 1), cx + 92, cy + 12, 16, 72, ink); label(g, price(R), cx + 92, cy + 34, 18, 72, acc, 800); }
    } else { // full-bleed photographs under a header
      fill(g, acc, x, y, 1024, 22);
      const n = 5 + (i % 4), w = 1024 / n;
      for (let c = 0; c < n; c++) { photo(g, x + c * w + 3, y + 24, w - 6, 100, R); text(g, phrase(R), x + c * w + w / 2, y + 12, 15, w - 12, '#fff'); fill(g, bg, x + c * w + w - 70, y + 100, 66, 24); text(g, price(R), x + c * w + w - 37, y + 113, 17, 60, ink); }
    }
    backlight(g, x, y, 1024, 128, R);
    const bx = (i % 4) * 512, by = OWN + 1408 + Math.floor(i / 4) * 256;
    fill(g, bg, bx, by, 512, 256);
    for (let h = 0; h < 2; h++) {
      const px = bx + h * 256, k = (i + h) % 2;
      if (k === 0) { fill(g, acc, px, by, 256, 34); text(g, SIGNS[i][1], px + 128, by + 18, 22, 230, '#fff'); for (let l = 0; l < 4; l++) { photo(g, px + 10, by + 42 + l * 52, 70, 46, R); label(g, phrase(R), px + 90, by + 46 + l * 52, 16, 156, ink); label(g, price(R), px + 90, by + 66 + l * 52, 16, 80, acc, 800); } }
      else for (let c = 0; c < 2; c++) for (let l = 0; l < 2; l++) { dish(g, px + 66 + c * 124, by + 54 + l * 126, 46, R); text(g, `${phrase(R, 1)} ${price(R)}`, px + 66 + c * 124, by + 113 + l * 126, 15, 116, ink); }
      backlight(g, px, by, 256, 256, R);
    }
    fill(g, '#111', bx + 254, by, 4, 256);
  }
  // tray return, satay cart boards and wayfinding
  const Y = 2432;
  fill(g, '#b8343c', 0, Y, 384, 128); text(g, 'TRAY RETURN', 192, Y + 40, 48, 350, '#fff'); text(g, 'THANK YOU FOR RETURNING YOUR TRAY', 192, Y + 94, 20, 350, '#fff', FONT, 700);
  for (const [i, bg, ink] of [[1, '#2e2c2a', '#e8dcc0'], [2, '#b08a38', '#fff8e8']] as const) {
    fill(g, bg, i * 384, Y, 384, 128); g.strokeStyle = '#6a5a40'; g.lineWidth = 6; g.strokeRect(i * 384 + 12, Y + 12, 360, 104);
    text(g, `SATAY ${6 + i}`, i * 384 + 192, Y + 68, 70, 320, ink, FONT, 700);
  }
  fill(g, '#2c2e30', 1152, Y, 384, 128); text(g, '← Restrooms', 1344, Y + 66, 52, 350, '#f0f0f0', FONT, 600);
  fill(g, '#a88a64', 1536, Y, 128, 128); text(g, 'THANK', 1600, Y + 40, 30, 108, '#fff'); text(g, 'YOU', 1600, Y + 80, 36, 108, '#fff'); lines(g, 1556, Y + 106, 88, 1, '#fff', R, 10);
  for (const i of [1, 2]) { fill(g, '#f2f0ea', 1536 + i * 128, Y, 128, 128); text(g, 'BEST SATAY', 1600 + i * 128, Y + 26, 22, 112, '#c8202a'); text(g, String(6 + i), 1600 + i * 128, Y + 84, 80, 100, '#c8202a'); }
  fill(g, '#2c2e30', 1920, Y, 128, 128); text(g, '→', 1984, Y + 44, 56, 100, '#f0f0f0'); text(g, 'EXIT', 1984, Y + 96, 30, 100, '#f0f0f0', FONT, 600);
}

// ---------- ironwork masks (white = solid) ----------
const MW = 2048, MH = 1024;
/** Half truss: x from 0 (apex) to 1 (column); the roof line falls from (0,1) to (1,0.32); chord in trussChord. */
export const MASK = {
  truss: uv(0, 0, 1024, 1024, MW, MH),
  spandrel: uv(1024, 0, 512, 512, MW, MH),
  medal: uv(1536, 0, 512, 512, MW, MH),
  crest: uv(1024, 512, 512, 256, MW, MH),
  teeth: uv(1536, 512, 512, 256, MW, MH),
  frieze: uv(1024, 768, 1024, 256, MW, MH),
};
export const CREST_N = 4, TEETH_N = 8;
/** Truss outline in half-truss coords s (0 apex .. 1 column), returns [chord, roof] in 0..1 up. */
export const TRUSS_DROP = 0.62;
export const trussChord = (s: number) => 0.02 + 0.70 * Math.pow(1 - Math.pow(s, 1.9), 0.75);
export const trussTop = (s: number) => 0.98 - TRUSS_DROP * s;

function scroll(g: Ctx, x: number, y: number, r: number, dir: number, a0: number, turns = 1.6) {
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, a = a0 + dir * t * turns * 6.283, q = r * (1 - t * 0.85);
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.stroke();
}
function paintMask(g: Ctx) {
  fill(g, '#000', 0, 0, MW, MH);
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'round';
  const X = (s: number) => s * 1024, Y = (v: number) => 1024 - v * 1024;
  // truss
  g.save();
  g.beginPath(); g.moveTo(0, Y(1));
  for (let i = 0; i <= 32; i++) g.lineTo(X(i / 32), Y(trussTop(i / 32) + 0.02));
  for (let i = 32; i >= 0; i--) g.lineTo(X(i / 32), Y(trussChord(i / 32)));
  g.clip();
  g.lineWidth = 34; g.stroke();
  const n = 7;
  for (let i = 0; i < n; i++) {
    const s = 0.1 + (i / n) * 0.86, c = trussChord(s), t = trussTop(s), r = Math.min(62, (t - c) * 512 * 0.62);
    const cy = Y((c + t) / 2);
    g.lineWidth = 13;
    if (i === 0 || i === 6) { for (const q of [1, 0.65, 0.3]) { g.beginPath(); g.arc(X(s), cy, r * 1.15 * q, 0, 7); g.stroke(); } }
    else { scroll(g, X(s), cy + (i % 2 ? 8 : -8), Math.max(r, 26), i % 2 ? 1 : -1, i * 1.7); }
    if (i < n - 1) { const m = s + 0.061; g.lineWidth = 10; g.beginPath(); g.moveTo(X(m), Y(trussTop(m))); g.quadraticCurveTo(X(m) + (i % 2 ? 40 : -40), Y((trussTop(m) + trussChord(m)) / 2), X(m), Y(trussChord(m))); g.stroke(); }
  }
  for (let i = 0; i < 16; i++) {
    const s = 0.04 + i * 0.062; g.lineWidth = 8;
    scroll(g, X(s), Y(trussTop(s)) + 30, 16, 1, 4);
    scroll(g, X(s + 0.03), Y(trussChord(Math.min(0.97, s + 0.03))) - 30, 16, -1, 2);
  }
  g.restore();
  // spandrel: solid corner top-left
  g.save(); g.translate(1024, 0);
  g.beginPath(); g.moveTo(6, 6); g.lineTo(506, 6); g.lineTo(506, 70); g.bezierCurveTo(250, 90, 90, 250, 70, 506); g.lineTo(6, 506); g.closePath(); g.clip();
  g.lineWidth = 40; g.stroke();
  g.lineWidth = 12;
  for (const q of [70, 48]) { g.beginPath(); g.arc(120, 120, q, 0, 7); g.stroke(); }
  for (let i = 0; i < 8; i++) { const a = i * 0.785; g.beginPath(); g.arc(120 + Math.cos(a) * 24, 120 + Math.sin(a) * 24, 20, 0, 7); g.stroke(); }
  scroll(g, 250, 80, 42, 1, 3); scroll(g, 80, 250, 42, -1, -1.4); scroll(g, 350, 50, 26, -1, 0); scroll(g, 50, 350, 26, 1, 1); scroll(g, 430, 42, 18, 1, 0); scroll(g, 42, 430, 18, -1, 0);
  scroll(g, 40, 40, 30, 1, 0);
  g.restore();
  // medallion
  g.lineWidth = 26; g.beginPath(); g.arc(1792, 256, 236, 0, 7); g.stroke();
  g.lineWidth = 16; g.beginPath(); g.arc(1792, 256, 150, 0, 7); g.stroke();
  for (let i = 0; i < 10; i++) { const a = i * 0.6283; g.beginPath(); g.ellipse(1792 + Math.cos(a) * 80, 256 + Math.sin(a) * 80, 55, 22, a, 0, 7); g.stroke(); scroll(g, 1792 + Math.cos(a) * 194, 256 + Math.sin(a) * 194, 30, i % 2 ? 1 : -1, a); }
  disc(g, '#fff', 1792, 256, 30);
  // cresting
  fill(g, '#fff', 1024, 736, 512, 32); fill(g, '#fff', 1024, 680, 512, 12);
  for (let i = 0; i < CREST_N; i++) {
    const x = 1024 + i * 128 + 64;
    g.lineWidth = 12; g.beginPath(); g.arc(x, 712, 26, 0, 7); g.stroke();
    fill(g, '#fff', x - 6, 560, 12, 120);
    g.beginPath(); g.moveTo(x, 524); g.lineTo(x + 16, 566); g.lineTo(x - 16, 566); g.fill();
    scroll(g, x - 26, 650, 24, 1, 0); scroll(g, x + 26, 650, 24, -1, 3.14);
    g.beginPath(); g.arc(x + 64, 686, 30, 3.14, 6.29); g.stroke();
  }
  // bargeboard teeth
  fill(g, '#fff', 1536, 512, 512, 110);
  for (let i = 0; i < TEETH_N; i++) {
    const x = 1536 + i * 64;
    g.beginPath(); g.moveTo(x + 4, 610); g.lineTo(x + 60, 610); g.lineTo(x + 60, 700); g.lineTo(x + 32, 764); g.lineTo(x + 4, 700); g.fill();
    disc(g, '#000', x + 32, 670, 9);
  }
  // frieze with scalloped lower edge
  fill(g, '#fff', 1024, 768, 1024, 22);
  g.lineWidth = 12;
  for (let i = 0; i < 8; i++) {
    const x = 1024 + i * 128 + 64;
    g.beginPath(); g.arc(x, 850, 52, 0, 7); g.stroke();
    scroll(g, x, 850, 38, i % 2 ? 1 : -1, i);
    g.beginPath(); g.arc(x, 930, 64, 0, 3.14); g.stroke();
    g.beginPath(); g.moveTo(x - 64, 790); g.lineTo(x - 64, 930); g.stroke();
  }
}

function blank(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255]), 1, 1); t.needsUpdate = true; return t;
}
/** Painted at three quarters of the layout size to save texture memory. */
const SCALE = 0.75;
let signs: THREE.Texture | undefined, mask: THREE.Texture | undefined;
export function signTexture() {
  if (!signs) { signs = canvasTexture(N * SCALE, NH * SCALE, (g) => { g.scale(SCALE, SCALE); paintSigns(g); }) ?? blank(); signs.anisotropy = 16; }
  return signs;
}
export function maskTexture() {
  if (!mask) mask = canvasTexture(MW * SCALE, MH * SCALE, (g) => { g.scale(SCALE, SCALE); paintMask(g); }, false) ?? blank();
  return mask;
}
