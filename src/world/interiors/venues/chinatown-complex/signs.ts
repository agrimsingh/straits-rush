import * as THREE from 'three';
import { CJK, fitText, SANS, type Rect } from '../../kit/atlas';
import { foodOf } from './food';
import { Rng, stalls, type Stall } from './layout';
import type { Dish } from './tenants';

type G = CanvasRenderingContext2D;

/** Shelf-packed atlas drawn on the CPU; a GPU-backed canvas this size can lose the WebGL context during startup. */
class Atlas {
  readonly canvas = document.createElement('canvas');
  readonly g: G;
  private x = 0; private y = 0; private row = 0;
  constructor(readonly W: number, readonly H: number) {
    this.canvas.width = W; this.canvas.height = H;
    this.g = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }
  draw(w: number, h: number, f: (g: G) => void): Rect {
    const pad = 4;
    if (this.x + w + pad * 2 > this.W) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h + pad * 2 > this.H) throw new Error('atlas full');
    const x = this.x + pad, y = this.y + pad;
    this.x += w + pad * 2; this.row = Math.max(this.row, h + pad * 2);
    const g = this.g;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(g); g.restore();
    return [(x + 1) / this.W, 1 - (y + h - 1) / this.H, (x + w - 1) / this.W, 1 - (y + 1) / this.H];
  }
  texture(aniso: number) {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }
}
export type Food = CanvasImageSource & { width: number; height: number };
export interface SignSet { head: Rect; menu: Rect; side: Rect | null; banner: Rect; lean: number; gain: number; pics: Rect[] }
export interface Decals { board?: Rect; dishes: Rect[]; notices: Rect[]; fridges: Rect[] }
const SERIF = '"Songti SC","STKaiti","Kaiti SC",' + CJK;
const money = (p: number) => '$' + p.toFixed(2);

/** bg, fg, accent. Most boards in the hall are white with red lettering. */
const PAL: [string, string, string][] = [
  ['#f6f3ea', '#c01c1c', '#1c3c8c'], ['#fbfaf5', '#1b1b1b', '#c8201c'], ['#b51c1c', '#ffe14a', '#ffffff'], ['#f7f4ec', '#b3141a', '#222222'],
  ['#f3ead2', '#6a2c10', '#b8261b'], ['#f5c518', '#b3141a', '#222222'], ['#fbfaf5', '#c01c1c', '#1a6a3a'], ['#1c3f9e', '#ffd23a', '#ffffff'],
  ['#f6f3ea', '#1c3c8c', '#c01c1c'], ['#5a1a10', '#f2cf7a', '#f6e6c0'],
];
const LOOK: Record<string, [string, string, string]> = {
  liji: ['#1f3c9a', '#f0b030', '#f0b030'], fifties: ['#7a3424', '#f4e6b8', '#ecdcae'], mingfa: ['#6a7a70', '#ffffff', '#e0402a'],
  changji: ['#d8261c', '#ffd83a', '#ffffff'], sixties: ['#f4e6c4', '#a8201a', '#5a3a20'], jiaji: ['#f4a8c0', '#d01818', '#1840b0'], blue: ['#2a3cb0', '#ffe040', '#ffffff'],
};
const pal = (s: Stall) => LOOK[s.look] ?? PAL[(s.style * 3 + s.row) % PAL.length];

const oval = (g: G, x: number, y: number, rx: number, ry: number, c: string) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };

/** Dishes the shared sheet lacks borrow its nearest photograph, regraded: cell, [saturation, gain, warmth]. */
const NEAR: Record<string, [number, [number, number, number]]> = {
  soy: [0, [0.8, 0.85, 0.2]], duck: [2, [0.9, 0.8, 0.15]], chendol: [29, [1.3, 1.1, 0]], peanut: [17, [0.7, 1.05, 0.12]],
  balling: [16, [0.6, 1.15, 0]], bkt: [13, [0.6, 0.8, 0.18]], herbal: [16, [1.1, 0.9, 0.15]],
  ccf: [9, [1.2, 1.05, 0]], popiah: [23, [1, 1.08, 0.05]], kueh: [10, [0.6, 1.1, 0]],
  soon: [9, [0.5, 1.1, 0]], yam: [2, [0.35, 1.0, 0.05]], chang: [21, [0.7, 0.9, 0.1]],
};
/** Dishes the shared sheet shows faithfully; every other dish takes the venue's own picture when loaded. */
const TRUE = new Set(['Char Siew Rice', 'Pork Chop Rice', 'Braised Pork Rice', 'Fried Bee Hoon', 'Economical Bee Hoon', 'Fried Mee', 'Char Kway Teow', 'Char Kway Teow (Large)', 'Xiao Long Bao', 'Xiao Long Bao (6 pcs)', 'Pan-Fried Dumplings', 'Wanton Mee', 'Laksa', 'Ban Mian', 'Fish Porridge', 'Fish & Peanut Porridge', 'Mixed Rice', 'Economical Rice', 'Spring Rolls']);
/** The venue's own dish pictures, by index. */
export type Own = Map<number, HTMLCanvasElement>;
let own: Own | null = null;
const on = (d: Dish): number | string => { const f = own && !TRUE.has(d[1]) ? foodOf(d) : undefined; return f && own!.has(f.dish) ? `own${f.dish}` : d[3]; };

const hasPic = (p: number | string) => typeof p === 'number' || p in NEAR;
/** Stalls whose dishes have no usable photograph get lettered boards. */
const lettered = (s: Stall) => !s.menu.every((d) => hasPic(d[3]));

/** Regraded cells, computed per pixel once; canvas filters on every draw stall the build. */
const graded = new Map<string, HTMLCanvasElement>();
function regrade(food: Food, key: string) {
  let c = graded.get(key);
  if (c) return c;
  const [cell, [sat, gain, warm]] = NEAR[key], cw = Math.round(food.width / 8), ch = Math.round(food.height / 4);
  c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(food, (cell % 8) * cw, Math.floor(cell / 8) * ch, cw, ch, 0, 0, cw, ch);
  const im = g.getImageData(0, 0, cw, ch), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    d[i] = (l + (d[i] - l) * sat) * gain * (1 + warm); d[i + 1] = (l + (d[i + 1] - l) * sat) * gain; d[i + 2] = (l + (d[i + 2] - l) * sat) * gain * (1 - warm * 1.5);
  }
  g.putImageData(im, 0, 0);
  graded.set(key, c);
  return c;
}

function pic(g: G, food: Food | null, p: number | string, x: number, y: number, w: number, h: number, round = false, zoom = 0.8) {
  g.save(); g.beginPath();
  if (round) g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else g.roundRect(x, y, w, h, 5);
  g.clip();
  const cell = typeof p === 'number' ? p : NEAR[p]?.[0] ?? 13, mine = own && typeof p === 'string' && p.startsWith('own') ? own.get(+p.slice(3)) : undefined;
  if (mine) {
    const c = mine.width, k = Math.max(w / c, h / c) / Math.max(zoom, 0.85), sw = w / k, sh = h / k;
    g.drawImage(mine, (c - sw) / 2, (c - sh) / 2, sw, sh, x, y, w, h);
  } else if (food) {
    const cw = food.width / 8, ch = food.height / 4, k = Math.max(w / cw, h / ch) / zoom, sw = w / k, sh = h / k;
    if (typeof p === 'string' && p in NEAR) g.drawImage(regrade(food, p), (cw - sw) / 2, (ch - sh) / 2, sw, sh, x, y, w, h);
    else g.drawImage(food, (cell % 8) * cw + (cw - sw) / 2, Math.floor(cell / 8) * ch + (ch - sh) / 2, sw, sh, x, y, w, h);
  } else {
    const bg = g.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) / 2);
    bg.addColorStop(0, `hsl(${20 + (cell * 7) % 30} 55% 50%)`); bg.addColorStop(0.7, '#c8b8a0'); bg.addColorStop(1, '#5a4030');
    g.fillStyle = bg; g.fillRect(x, y, w, h);
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.beginPath();
  if (round) g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else g.roundRect(x, y, w, h, 5);
  g.stroke();
}

const fill = (g: G, c: string, w: number, h: number) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };

/** Boards laid out after the ones photographed in the hall. */
function looked(g: G, w: number, h: number, s: Stall, food: Food | null) {
  const [, fg, ac] = pal(s);
  g.fillStyle = fg;
  switch (s.look) {
    case 'liji':
      g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, 130, h); pic(g, food, 0, 8, 14, 114, h - 28, true, 0.6); pic(g, food, 18, w - 110, 0, 110, h);
      g.fillStyle = '#6a1c1c'; g.fillRect(130, 0, 5, h); g.fillRect(w - 115, 0, 5, h);
      g.fillStyle = fg; fitText(g, s.zh, 244, 56, 210, 60, SERIF, 900); fitText(g, 'LI JI COOKED FOOD', 244, 108, 200, 24, 'Georgia, serif', 800); break;
    case 'fifties':
      g.strokeStyle = '#2f7a44'; g.lineWidth = 12; g.strokeRect(0, 0, w, h);
      g.strokeStyle = '#d8c088'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); g.lineWidth = 1.5; g.strokeRect(15, 15, w - 30, h - 30);
      for (const [x, y] of [[34, 34], [w - 34, 34], [34, h - 34], [w - 34, h - 34]]) { g.beginPath(); g.arc(x, y, 12, 0, 5); g.stroke(); }
      g.fillStyle = ac; fitText(g, "The 1950's Coffee", w / 2, 30, 220, 22, 'Georgia, serif', 700);
      g.fillStyle = fg; fitText(g, s.zh, w / 2, 84, 360, 78, SERIF, 900); break;
    case 'mingfa':
      for (let i = 0; i < 10; i++) { const x = (i % 5) * 93 + (i > 4 ? 6 : 0), y = Math.floor(i / 5) * 66 + 2; oval(g, x + 44, y + 33, 46, 33, '#f2f2ea'); pic(g, food, [11, 15, 12, 13, 16][(i + (i > 4 ? 2 : 0)) % 5], x + 4, y + 5, 80, 56, true, 0.55); }
      for (const [x, y] of [[92, 66], [278, 66], [370, 120]]) { oval(g, x, y, 16, 9, '#4a9a3a'); oval(g, x + 14, y + 4, 12, 7, '#5aaa44'); }
      break;
    case 'blue':
      for (let i = 0; i < 3; i++) { pic(g, food, on(s.menu[i]), 30 + i * 152, 14, 116, 108, true, 0.75); g.fillStyle = '#d8261c'; g.fillRect(8 + i * 152, 8, 26, 26); g.fillStyle = '#fff'; fitText(g, String(i + 1), 21 + i * 152, 22, 22, 20); }
      break;
    case 'jiaji':
      for (let i = 0; i < 9; i++) { const top = i > 5; pic(g, food, on(s.menu[i % s.menu.length]), top ? [14, 84, 384][i - 6] : 10 + i * 75, top ? 12 : 70, 68, top ? 54 : 58, true, 0.7); }
      g.fillStyle = fg; fitText(g, s.zh, 222, 40, 130, 46, SERIF, 900);
      g.fillStyle = ac; fitText(g, 'JIA JI MEI SHI', 334, 40, 92, 22, SANS, 900);
      g.strokeStyle = '#c01818'; g.lineWidth = 14; g.strokeRect(0, 0, w, h); break;
    default:
      g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = fg; fitText(g, s.zh, w / 2, 56, 380, 66, SERIF, 800);
      g.fillStyle = ac; fitText(g, s.en.toUpperCase(), w / 2, 110, 380, 24);
  }
}

function head(g: G, w: number, h: number, s: Stall, food: Food | null) {
  const [bg, fg, ac] = pal(s), en = s.en.toUpperCase(), mode = lettered(s) ? 3 : s.style % 4;
  fill(g, bg, w, h);
  let cx = w / 2, mw = w - 40;
  if (s.look) looked(g, w, h, s, food);
  else if (mode === 1) {
    // A full board of photographs.
    fill(g, '#3c3a36', w, h);
    for (let i = 0; i < 8; i++) pic(g, food, on(s.menu[i % s.menu.length]), 6 + (i % 4) * 115, 5 + Math.floor(i / 4) * 64, 104, 62, true, i > 3 ? 0.6 : 0.8);
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(90, 48, w - 180, 40);
    g.fillStyle = '#b3141a'; fitText(g, `${s.zh} ${s.en}`, w / 2, 69, w - 196, 26, CJK, 800);
  } else {
    if (mode === 0) { pic(g, food, on(s.menu[0]), 10, 12, 124, h - 24); cx = 290; mw = 290; }
    if (mode === 2) { pic(g, food, on(s.menu[0]), 10, 18, 100, 100, true); pic(g, food, on(s.menu[1 % s.menu.length]), w - 110, 18, 100, 100, true); mw = w - 236; }
    if (mode === 3) { g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); g.lineWidth = 1; g.strokeRect(14, 14, w - 28, h - 28); mw = w - 60; }
    g.fillStyle = fg; fitText(g, s.zh, cx, 56, mw, 62, mode === 3 || mode === 0 ? SERIF : CJK, 800);
    g.fillStyle = ac; fitText(g, en, cx, 106, mw, 26);
  }
  g.fillStyle = '#fff'; g.fillRect(w - 62, h - 20, 60, 18); g.fillStyle = '#111'; fitText(g, s.unit, w - 32, h - 10, 56, 14, SANS, 700);
}

function menu(g: G, w: number, h: number, s: Stall, food: Food | null) {
  if (s.look === 'liji') {
    fill(g, '#fbfaf5', w, h); g.fillStyle = '#c01c1c'; fitText(g, '什菜飯', w / 2, 50, 300, 70, SERIF, 800);
    g.fillStyle = '#1c3c8c'; fitText(g, '70¢', 60, 40, 90, 30); fitText(g, '100¢', 60, 72, 90, 26); return;
  }
  if (s.look === 'mingfa') {
    fill(g, '#8a7464', w, h);
    g.fillStyle = '#e08a20'; g.fillRect(6, 8, 56, 80); g.fillStyle = '#1c2c8c'; g.fillRect(6, 64, 56, 24); g.fillStyle = '#fff'; fitText(g, 'MING FA', 34, 77, 52, 13);
    g.fillStyle = '#f4d8c8'; fitText(g, 'SINCE 1946', 160, 16, 180, 15); g.fillStyle = '#fff'; fitText(g, s.zh, 160, 50, 190, 40, SERIF, 800);
    g.fillStyle = '#c02a20'; g.fillRect(120, 72, 80, 20); g.fillStyle = '#fff'; fitText(g, 'OLD BRAND', 160, 83, 74, 13);
    [13, 11, 16].forEach((p, i) => pic(g, food, p, 262 + i * 72, 8, 70, 80, true, 0.7)); return;
  }
  if (s.look === 'fifties') {
    fill(g, '#f6e2a0', w, h); g.fillStyle = '#c8a060'; g.fillRect(0, h - 8, w, 8);
    s.menu.forEach((d, i) => { const x = 80 + i * 160; g.fillStyle = '#5c2418'; fitText(g, d[0], x, 30, 140, 32, SERIF, 800); fitText(g, `${d[1]} ${money(d[2])}`, x, 70, 140, 18); });
    return;
  }
  const v = s.look ? 0 : s.style % 3, bg = s.look === 'jiaji' ? '#f4b0c6' : ['#ffffff', '#fff0b8', '#f4f4f0'][v];
  fill(g, bg, w, h);
  if (lettered(s)) {
    s.menu.forEach((d, i) => {
      const x = 80 + i * 160;
      g.fillStyle = '#b3141a'; fitText(g, d[0], x, 24, 140, 28, CJK);
      g.fillStyle = '#222'; fitText(g, d[1], x, 54, 140, 16, SANS, 600);
      g.fillStyle = '#c8201c'; g.fillRect(x - 30, 68, 60, 22); g.fillStyle = '#fff'; fitText(g, money(d[2]), x, 80, 54, 17);
    });
    return;
  }
  // A strip of small photographs, each with its price.
  const n = v === 1 ? 4 : 5, cw = w / n;
  for (let i = 0; i < n; i++) {
    const d = s.menu[i % s.menu.length], x = i * cw;
    pic(g, food, on(d), x + 6, 4, cw - 12, 66, v !== 2, i > 2 ? 0.6 : 0.8);
    g.fillStyle = '#222'; fitText(g, d[0], x + cw * 0.32, 83, cw * 0.55, 15, CJK);
    g.fillStyle = '#c8201c'; fitText(g, money(d[2]), x + cw * 0.8, 83, cw * 0.36, 14);
  }
}

function tall(g: G, w: number, h: number, s: Stall, food: Food | null) {
  const [bg, fg] = pal(s);
  fill(g, '#fffdf6', w, h); g.fillStyle = bg; g.fillRect(0, 0, w, 34);
  g.fillStyle = fg; fitText(g, '招牌菜 SPECIALS', w / 2, 18, w - 16, 18, CJK);
  const rows = s.look === 'mingfa' ? [...s.menu, ...s.menu] : s.menu, rh = (h - 38) / rows.length;
  rows.forEach((d, i) => {
    const y = 38 + i * rh;
    pic(g, food, on(d), 8, y + 2, w - 16, Math.max(20, rh - 30), i % 2 === 1);
    g.fillStyle = '#b3141a'; fitText(g, `${d[0]} ${money(d[2])}`, w / 2, y + rh - 19, w - 12, 15, CJK);
    g.fillStyle = '#333'; fitText(g, d[1], w / 2, y + rh - 6, w - 12, 11, SANS, 600);
  });
}

export interface Signs { sets: SignSet[]; decals: Decals; R: Record<string, Rect>; pics: Map<number | string, Rect>; atlas: Atlas | null }

const NONE: Rect = [0, 0, 1, 1];

/** Draws every board. Without a DOM it returns placeholder rects. */
export function* makeSigns(food: Food | null, scale = 1, dishes: Own | null = null): Generator<void, Signs> {
  own = dishes;
  const atlas = typeof document === 'undefined' ? null : new Atlas(4096 * scale, 3072 * scale);
  graded.clear();
  yield;
  if (atlas && food) for (const k in NEAR) { regrade(food, k); yield; }
  const draw = (w: number, h: number, f: (g: G, w: number, h: number) => void): Rect =>
    atlas ? atlas.draw(Math.round(w * scale), Math.round(h * scale), (g) => { g.scale(scale, scale); f(g, w, h); }) : NONE;
  const R: Record<string, Rect> = {};

  R.main = draw(1024, 164, (g, w, h) => {
    fill(g, '#15161a', w, h); g.fillStyle = '#e8c060';
    fitText(g, '牛 车 水 大 厦', w / 2, 62, 900, 112, SERIF, 800); fitText(g, 'CHINATOWN COMPLEX', w / 2, 140, 800, 42, 'Georgia, serif', 700);
  });
  R.dir = draw(384, 512, (g, w, h) => {
    fill(g, '#f4f2ea', w, h); g.fillStyle = '#b3261e'; g.fillRect(0, 0, w, 70); g.fillStyle = '#fff'; fitText(g, '熟食中心指南 DIRECTORY', w / 2, 36, 350, 26, CJK);
    stalls.slice(0, 20).forEach((s, i) => { const y = 92 + i * 21; g.fillStyle = '#b3261e'; fitText(g, s.unit, 16, y, 70, 15, SANS, 700, 'left'); g.fillStyle = '#222'; fitText(g, s.en, 96, y, 270, 15, SANS, 600, 'left'); });
  });
  yield;
  R.tout = draw(200, 140, (g, w, h) => { fill(g, '#f6f6f2', w, h); g.fillStyle = '#111'; fitText(g, 'NO TOUTING', w / 2, 44, 180, 36); fitText(g, '禁止招客', w / 2, 98, 170, 44, CJK); });
  R.smoke = draw(128, 160, (g, w, h) => {
    fill(g, '#f6f6f2', w, h); g.strokeStyle = '#c8201c'; g.lineWidth = 9; g.beginPath(); g.arc(64, 58, 40, 0, 7); g.moveTo(36, 30); g.lineTo(92, 86); g.stroke();
    g.fillStyle = '#222'; g.fillRect(40, 56, 44, 8); fitText(g, 'NO SMOKING', 64, 130, 116, 20);
  });
  R.toilet = draw(320, 80, (g, w, h) => {
    fill(g, '#f6f6f2', w, h); g.fillStyle = '#1c1c1c'; fitText(g, '←', 40, 40, 60, 56);
    for (const x of [110, 170]) { oval(g, x, 18, 8, 8, '#1c1c1c'); g.fillRect(x - 9, 30, 18, 40); }
    g.fillStyle = '#1c1c1c'; fitText(g, '洗手间', 255, 28, 110, 26, CJK); fitText(g, 'TOILETS', 255, 58, 110, 20);
  });
  yield;
  R.soup = draw(384, 384, (g, w) => {
    const r = new Rng(3), bg = g.createRadialGradient(w / 2, w / 2, 20, w / 2, w / 2, w / 2);
    bg.addColorStop(0, '#c8b888'); bg.addColorStop(1, '#a89464'); g.fillStyle = bg; g.fillRect(0, 0, w, w);
    g.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
      const x = r.range(40, 344), y = r.range(40, 344), a = r.next() * 6.3, l = r.range(50, 110), dx = Math.cos(a) * l, dy = Math.sin(a) * l, k = r.range(-0.5, 0.5);
      g.globalAlpha = 0.25 + (i / 150) * 0.6; g.lineWidth = 5;
      for (const [o, c] of [[2, '#9a8454'], [0, r.pick(['#e8d8a4', '#dcc890', '#efe0b0'])]] as [number, string][]) { g.strokeStyle = c; g.beginPath(); g.moveTo(x + o, y + o); g.bezierCurveTo(x + dx * 0.3 - dy * k + o, y + dy * 0.3 + dx * k + o, x + dx * 0.7 + dy * k + o, y + dy * 0.7 - dx * k + o, x + dx + o, y + dy + o); g.stroke(); }
    }
    g.globalAlpha = 0.5; for (let i = 0; i < 40; i++) oval(g, r.range(60, 320), r.range(60, 320), r.range(2, 6), r.range(2, 5), '#e8d8a0');
    g.globalAlpha = 0.9; for (let i = 0; i < 70; i++) { const a = r.range(-1.9, 0.1), d = r.range(50, 150); oval(g, w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, r.range(6, 13), r.range(5, 10), r.pick(['#4e7a34', '#6a8e44', '#3a6428'])); }
  });
  yield;
  const jiaji = stalls.find((s) => s.look === 'jiaji')!.menu;
  R.board = draw(320, 180, (g, w, h) => { fill(g, '#f4b0c6', w, h); for (let i = 0; i < 8; i++) { const x = (i % 4) * 80, y = Math.floor(i / 4) * 90; pic(g, food, on(jiaji[(i + (i >> 2)) % 4]), x + 8, y + 8, 64, 60, true, 0.7); g.fillStyle = '#b3141a'; g.fillRect(x + 22, y + 74, 36, 8); } });
  R.liner = draw(512, 384, (g, w, h) => {
    fill(g, '#3a2e2c', w, h); g.fillStyle = '#cfc8b8'; g.fillRect(0, 0, w, 70); g.fillRect(0, h - 96, w, 96);
    for (let y = 0, j = 0; y < h; y += 12, j++) for (let x = (j % 2) * 8; x < w + 8; x += 16) {
      g.fillStyle = y > 70 && y < h - 96 ? 'rgba(190,170,160,.22)' : 'rgba(90,80,70,.16)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8, y + 12); g.lineTo(x - 8, y + 12); g.fill();
    }
    g.strokeStyle = '#b02a2a'; g.lineWidth = 4; g.strokeRect(60, 14, 44, 44);
    g.fillStyle = '#2a2624'; fitText(g, 'Every diner deserves a clean table', w / 2, h - 48, w - 24, 40, SANS, 600);
  });
  yield;
  R.sleeve = draw(48, 384, (g, w, h) => { fill(g, '#eeeae2', w, h); g.fillStyle = '#d0408a'; g.fillRect(0, 200, w, 170); g.fillRect(18, 20, 12, 170); g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) g.fillRect(14, 214 + i * 25, 20, 14); });
  R.cards = draw(256, 384, (g, w, h) => {
    const r = new Rng(8); fill(g, '#d8d4cc', w, h);
    for (let i = 0; i < 48; i++) { const x = (i % 6) * 42 + 4, y = Math.floor(i / 6) * 48 + 2; g.fillStyle = '#f4f2ec'; g.fillRect(x, y, 36, 44); g.fillStyle = r.pick(['#c82a2a', '#e0a020', '#2a5ab0', '#2a8a5a', '#d86a9a', '#333']); g.fillRect(x, y, 36, 8); oval(g, x + 18, y + 26, 11, 13, g.fillStyle as string); }
  });
  yield;
  R.trayStrip = draw(256, 48, (g, w, h) => { fill(g, '#d8d4c8', w, h); g.fillStyle = '#333'; fitText(g, 'Every diner deserves a clean table', w / 2, 25, 240, 20, SANS, 600); });
  yield;
  const label = (k: string, w: number, h: number, bg: string, fg: string, a: string, b = '') => {
    R[k] = draw(w, h, (g) => { fill(g, bg, w, h); g.fillStyle = fg; if (b) { fitText(g, a, w / 2, h * 0.36, w - 16, h * 0.36, CJK); fitText(g, b, w / 2, h * 0.74, w - 16, h * 0.3, CJK); } else fitText(g, a, w / 2, h / 2, w - 16, h * 0.55, CJK); });
  };
  label('tray', 320, 72, '#1f7a44', '#fff', 'TRAY RETURN 归还托盘');
  label('exit', 160, 64, '#0f8a3c', '#fff', 'EXIT');
  const span = (row: number) => { const u = stalls.filter((s) => s.row === row).map((s) => s.unit).sort(); return `${u[0]} to ${u[u.length - 1].slice(3)}`; };
  for (let i = 0; i < 7; i++) label('row' + i, 256, 56, '#f6f6f2', i === 4 ? '#1f6a3c' : '#b3261e', span(i));
  label('red', 256, 128, '#f6f6f2', '#b3261e', '红色区', 'RED ZONE');
  label('green', 256, 128, '#f6f6f2', '#1f6a3c', '绿色区', 'GREEN ZONE');
  label('down', 384, 72, '#f6f6f2', '#1c1c1c', '出口 EXIT · Level 1 ↓');
  label('up', 384, 72, '#f6f6f2', '#1c1c1c', '熟食中心 FOOD CENTRE ↑');
  label('shop1', 384, 80, '#f2e6c8', '#a3201a', '婚礼用品 WEDDING GOODS');
  label('shop2', 384, 80, '#a3201a', '#ffe08a', '时装 FASHION');
  label('shop3', 384, 80, '#f6f6f2', '#1f4fa8', '礼品 GIFTS & SOUVENIRS');
  label('shop4', 384, 80, '#2c6a48', '#fff', '布庄 TEXTILES');
  label('shop5', 384, 80, '#f2c230', '#8a1a14', '手袋 BAGS & LUGGAGE');
  label('shop6', 384, 80, '#1e2a50', '#f0f0f0', '鞋业 SHOES');
  label('shop7', 384, 80, '#e86a2a', '#fff', '玩具 TOYS');
  label('shop8', 384, 80, '#f8f4ec', '#b01c1c', '服装 CLOTHING');
  label('men', 128, 160, '#2a4a8a', '#fff', '男', 'MEN');
  label('women', 128, 160, '#a83a5a', '#fff', '女', 'WOMEN');
  label('hose', 128, 160, '#c8201c', '#fff', '消防', 'HOSE REEL');
  for (let i = 0; i < 8; i++) label('num' + i, 48, 32, '#f6f6f2', '#111', String(12 + i * 7));
  yield;

  // Grouped by height so the shelves pack tightly.
  const sets: SignSet[] = stalls.map((s) => ({ head: NONE, menu: NONE, side: null, banner: NONE, lean: s.row === 4 ? 0.03 : 0.2 + 0.1 * ((s.i * 0.618) % 1), gain: 0.85 + 0.3 * ((s.i * 0.382) % 1), pics: [] }));
  const open = stalls.filter((s) => s.open);
  for (const s of open) {
    if (lettered(s)) continue;
    yield;
    if (s.i % 3 === 0 || s.look === 'mingfa') sets[s.i].side = draw(150, 300, (g, w, h) => tall(g, w, h, s, food));
  }
  yield;
  for (const s of stalls) { sets[s.i].head = draw(464, 136, (g, w, h) => head(g, w, h, s, food)); yield; }
  for (const s of open) {
    sets[s.i].banner = draw(320, 104, (g, w, h) => {
      const [bg, fg, ac] = pal(s), d: Dish = s.menu[0];
      fill(g, bg, w, h);
      if (lettered(s)) { g.fillStyle = fg; fitText(g, s.menu.map((m) => m[0]).join(' · '), w / 2, 40, w - 24, 34, CJK, 800); g.fillStyle = ac; fitText(g, s.menu.map((m) => m[1].toUpperCase()).join(' · '), w / 2, 80, w - 24, 18); return; }
      pic(g, food, on(d), 8, 8, 120, h - 16);
      g.fillStyle = fg; fitText(g, d[0], 224, 40, 170, 38, CJK, 800); g.fillStyle = ac; fitText(g, d[1].toUpperCase(), 224, 80, 170, 20);
    });
    yield;
  }
  yield;
  for (const s of open) { sets[s.i].menu = draw(480, 96, (g, w, h) => menu(g, w, h, s, food)); yield; }

  const decals: Decals = { board: R.board, dishes: [], notices: [], fridges: [] };
  const pics = new Map<number | string, Rect>();
  for (let i = 0; i < 32; i++) { const r = draw(80, 80, (g, w, h) => pic(g, food, i, -4, -4, w + 8, h + 8, false, 0.6)); decals.dishes.push(r); pics.set(i, r); if (i % 6 === 5) yield; }
  for (const k in NEAR) pics.set(k, draw(80, 80, (g, w, h) => pic(g, food, k, -4, -4, w + 8, h + 8, false, 0.6)));
  yield;
  const notice = (bg: string, fg: string, a: string, b: string, extra?: (g: G) => void) => decals.notices.push(draw(96, 128, (g, w, h) => {
    fill(g, bg, w, h); g.fillStyle = fg; fitText(g, a, 48, 24, 84, 18, CJK); fitText(g, b, 48, 46, 86, 13);
    if (extra) extra(g); else for (let i = 0; i < 7; i++) g.fillRect(12, 62 + i * 8, 50 + ((i * 17) % 24), 3);
  }));
  const qr = (g: G) => { g.fillRect(16, 58, 64, 64); g.fillStyle = '#111'; for (let i = 0; i < 196; i++) if (((i * 2654435) >> 3) % 2) g.fillRect(20 + (i % 14) * 4, 62 + Math.floor(i / 14) * 4, 4, 4); };
  notice('#ffffff', '#1b7a3a', '食品卫生', 'GRADE', (g) => fitText(g, 'A', 48, 92, 70, 56));
  notice('#d21f2b', '#ffffff', '付款', 'SCAN TO PAY', qr);
  notice('#6a2a90', '#ffffff', '扫码付款', 'PAY HERE', qr);
  notice('#ffe94a', '#c0161a', '自助', 'SELF SERVICE');
  notice('#ffffff', '#222222', '休息', 'CLOSED');
  notice('#c0181a', '#ffcf4a', '招财进宝', '', (g) => fitText(g, '福', 48, 84, 80, 60, CJK, 800));
  notice('#f4f4f0', '#1c4aa0', '回收托盘', 'RETURN TRAYS');
  notice('#ffffff', '#555555', '通知', 'NOTICE');
  for (let v = 0; v < 3; v++) decals.fridges.push(draw(128, 320, (g, w, h) => {
    const r = new Rng(v + 15), cols = ['#c0261e', '#1f8a4a', '#f0a020', '#f4f0e0', '#2a6ac8', '#e86a9a', '#5a3418', '#d8d840'];
    fill(g, '#e9f1f6', w, h);
    for (let k = 0; k < 5; k++) {
      const y = k * 64; let c = r.pick(cols);
      for (let j = 0; j < 6; j++) {
        if (j === 3) c = r.pick(cols);
        const x = 4 + j * 20.5; g.fillStyle = c; g.beginPath(); g.roundRect(x, y + 20, 17, 40, 3); g.rect(x + 5, y + 10, 7, 12); g.fill();
        g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x, y + 34, 17, 12);
      }
      g.fillStyle = '#8a949c'; g.fillRect(0, y + 60, w, 4);
    }
  }));
  for (const s of stalls) sets[s.i].pics = s.menu.map((d) => pics.get(d[3]) ?? decals.dishes[28]);
  graded.clear(); own = null;
  return { sets, decals, R, pics, atlas };
}
