// Paints the hall's texture sheet at load time from the venue's generated kitchen and dish photographs.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { CJK, fitText } from '../../../interiors/kit/atlas';
import { Rng } from '../../stretch/dress/geo';
import { BOARDS, BOXES, FAR, HEADS, KITCHENS, MENUS, ROOFS, SHEET, SHEET_H, type Box } from './cells';

type G2 = CanvasRenderingContext2D;
type Photos = Record<string, { r: [number, number, number, number] }>;
const DIR = 'interiors/maxwell/';

async function bitmap(name: string) {
  const b = await assetIO.tryRead(DIR + name).catch(() => null);
  return b ? createImageBitmap(new Blob([b], { type: 'image/webp' })).catch(() => null) : null;
}

/** Generic trades for the sign heads; no business names. */
const NAMES: [string, string][] = [
  ['海南鸡饭', 'HAINANESE CHICKEN RICE'], ['烧腊', 'ROASTED DELIGHTS'], ['叉烧烧肉', 'ROAST MEAT RICE'],
  ['炒粿条', 'FRIED KWAY TEOW'], ['煮炒', 'ZI CHAR'], ['福建炒虾面', 'FRIED PRAWN MEE'], ['蚝煎', 'FRIED OYSTER'], ['五香贯肠', 'NGOH HIANG'], ['薄饼', 'POPIAH'],
  ['云吞面', 'WONTON NOODLES'], ['鱼圆面', 'FISHBALL NOODLES'], ['肉脞面', 'MINCED MEAT NOODLES'], ['小笼包', 'DUMPLINGS'], ['鱼片汤', 'SLICED FISH SOUP'],
  ['', 'THAI KITCHEN'], ['', 'BRIYANI & CURRY'], ['四川菜', 'SICHUAN KITCHEN'], ['', 'NASI LEMAK'],
  ['', 'COFFEE & TEA'], ['果汁', 'FRESH FRUIT JUICE'], ['茶室', 'COFFEE SHOP'],
  ['豆花', 'SOYA BEANCURD'], ['煎蕊', 'CHENDOL & DESSERTS'], ['', 'APPAM'],
];
const WAYS: [string, string, string][] = [
  ['#f2efe6', '#b3201a', '#1f3f8a'], ['#1d3f9c', '#ffffff', '#ffd23a'], ['#b81d1d', '#ffffff', '#ffd84a'], ['#e8c23c', '#a81e1c', '#1d1d1d'],
  ['#f2efe6', '#1c1c1c', '#c0261c'], ['#d8662a', '#ffffff', '#fff0c8'], ['#1a1e30', '#ffd23a', '#ffffff'], ['#2c8a3c', '#ffffff', '#ffe066'],
  ['#f4f1e8', '#1d3f9c', '#c0261c'], ['#5a3420', '#f4e6c8', '#e8b860'],
];
const WAY_OF = [0, 2, 1, 3, 1, 4, 6, 2, 7, 1, 8, 3, 2, 0, 9, 7, 0, 5, 5, 3, 6, 4, 8, 9];
const DISH_OF = [1, 0, 2, 3, 6, 4, 8, 23, 23, 11, 13, 14, 9, 14, 20, 21, 25, 7, 28, 27, 26, 29, 29, 22];
const MENU_WAYS = ['#f2efe6', '#efe2b4', '#f4f1ea', '#9c2a22', '#e4ecf2', '#2a2624', '#f2efe6', '#dfe8d0'];

const css = (r: number, g: number, b: number, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

function blob(g: G2, x: number, y: number, rx: number, ry: number, c: [number, number, number], a: number) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, css(...c, a)); gr.addColorStop(0.6, css(...c, a * 0.6)); gr.addColorStop(1, css(...c, 0));
  g.fillStyle = gr; g.fillRect(-rx, -rx, rx * 2, rx * 2); g.restore();
}

/** Weathered sheet roof, 26 m by 7 m, ridge at the top. */
function roof(g: G2, w: number, h: number, seed: number) {
  const r = new Rng(seed);
  g.fillStyle = '#c2a688'; g.fillRect(0, 0, w, h);
  // Broad replacement patches and rust blooms, kept off the ends so tiles meet cleanly.
  for (let i = 0; i < 22; i++) {
    const warm = r.p(0.6), rx = r.r(70, 200);
    blob(g, r.r(rx * 0.7, w - rx * 0.7), r.r(0, h), rx, r.r(40, 110), warm ? [166, 116, 82] : [214, 200, 182], r.r(0.3, 0.6));
  }
  for (let i = 0; i < 4; i++) blob(g, r.r(160, w - 160), r.r(h * 0.6, h), r.r(110, 200), r.r(50, 100), [128, 88, 62], r.r(0.45, 0.7));
  // Sheets, each aged a little differently.
  const n = 34, sw = w / n;
  for (let i = 0; i < n; i++) {
    for (const [y0, y1] of [[0, 0.36], [0.36, 0.7], [0.7, 1]]) {
      const k = r.r(-1, 1);
      g.fillStyle = k > 0 ? css(255, 240, 220, k * 0.1) : css(70, 44, 28, -k * 0.13);
      g.fillRect(i * sw, y0 * h, sw, (y1 - y0) * h);
    }
    g.fillStyle = 'rgba(70,46,30,0.3)'; g.fillRect(i * sw, 0, 2, h);
    for (let j = 1; j < 4; j++) { g.fillStyle = 'rgba(70,46,30,0.1)'; g.fillRect(i * sw + (j * sw) / 4, 0, 2.5, h); }
  }
  // Rain runs down the slope.
  for (let i = 0; i < 150; i++) {
    const x = r.r(0, w), y = r.r(0, h * 0.8), l = r.r(30, 150), ww = r.r(2, 10);
    const gr = g.createLinearGradient(0, y, 0, y + l), dark = r.p(0.8), a = r.r(0.05, 0.18);
    const c: [number, number, number] = dark ? [84, 56, 38] : [230, 216, 198];
    gr.addColorStop(0, css(...c, 0)); gr.addColorStop(0.3, css(...c, a)); gr.addColorStop(1, css(...c, 0));
    g.fillStyle = gr; g.fillRect(x, y, ww, l);
  }
  // Laps across the slope.
  for (const f of [0.36, 0.7]) { g.fillStyle = 'rgba(70,46,30,0.32)'; g.fillRect(0, h * f, w, 2); g.fillStyle = 'rgba(255,240,220,0.14)'; g.fillRect(0, h * f + 2, w, 2); }
  // Grit gathered toward the gutter and shade under the ridge vent.
  let gr = g.createLinearGradient(0, h * 0.6, 0, h);
  gr.addColorStop(0, 'rgba(110,70,46,0)'); gr.addColorStop(1, 'rgba(110,70,46,0.4)'); g.fillStyle = gr; g.fillRect(0, h * 0.6, w, h * 0.4);
  for (let i = 0; i < 400; i++) { g.fillStyle = css(64, 46, 34, r.r(0.1, 0.4)); g.fillRect(r.r(0, w), h * (1 - r.next() ** 2.5 * 0.5), r.r(1, 4), r.r(1, 3)); }
  gr = g.createLinearGradient(0, 0, 0, h * 0.28);
  gr.addColorStop(0, 'rgba(50,34,24,0.6)'); gr.addColorStop(0.45, 'rgba(50,34,24,0.4)'); gr.addColorStop(1, 'rgba(50,34,24,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.28);
}

/** Gable infill over a 13.6 m by 4.6 m box from 3.55 m up: cream render, ochre wave, round vent, shade under the overhang. */
function gable(g: G2, w: number, h: number) {
  const r = new Rng(8), X = (u: number) => (u / 13.6 + 0.5) * w, Y = (m: number) => h - ((m - 3.55) / 4.6) * h;
  const top = (u: number) => 7.6 - Math.abs(u) * (3.5 / 6.85);
  g.fillStyle = '#e4dccb'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c88a52'; g.beginPath(); g.moveTo(0, h);
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, u = (t - 0.5) * 13.6;
    g.lineTo(X(u), Y(Math.min(top(u) - 0.1, 4.25 + 0.42 * Math.cos(t * Math.PI * 4 + 0.6) * (0.55 + 0.45 * Math.sin(t * Math.PI)))));
  }
  g.lineTo(w, h); g.fill();
  const vx = X(0), vy = Y(5.85), rx = (0.5 / 13.6) * w, ry = (0.6 / 4.6) * h;
  g.fillStyle = '#c88a52'; g.beginPath(); g.ellipse(vx, vy, rx * 1.4, ry * 1.35, 0, 0, Math.PI); g.fill();
  g.fillStyle = '#b0603e'; g.beginPath(); g.ellipse(vx, vy, rx, ry, 0, 0, 7); g.fill();
  g.save(); g.beginPath(); g.ellipse(vx, vy, rx * 0.8, ry * 0.82, 0, 0, 7); g.clip();
  g.fillStyle = '#3a2a22'; g.fillRect(vx - rx, vy - ry, rx * 2, ry * 2);
  g.fillStyle = '#8a4c34'; for (let y = vy - ry; y < vy + ry; y += 5) g.fillRect(vx - rx, y, rx * 2, 2);
  g.fillStyle = '#b0603e'; g.fillRect(vx - 2, vy - ry, 4, ry * 2); g.restore();
  // Rain stains.
  for (let i = 0; i < 70; i++) {
    const u = r.r(-6, 6), x = X(u), y = Y(top(u)) + r.r(0, 20), l = r.r(20, 90);
    const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, css(90, 76, 60, r.r(0.06, 0.2))); gr.addColorStop(1, 'rgba(90,76,60,0)');
    g.fillStyle = gr; g.fillRect(x, y, r.r(2, 8), l);
  }
  for (let i = 0; i < 12; i++) blob(g, r.r(0, w), r.r(h * 0.4, h), r.r(30, 80), r.r(15, 40), [120, 104, 86], r.r(0.1, 0.25));
  // Shade under the overhang.
  g.lineJoin = 'round';
  for (let i = 8; i > 0; i--) {
    g.strokeStyle = 'rgba(40,30,24,0.09)'; g.lineWidth = i * 9;
    g.beginPath(); g.moveTo(X(-7.5), Y(top(7.5))); g.lineTo(X(0), Y(top(0))); g.lineTo(X(7.5), Y(top(7.5))); g.stroke();
  }
  g.fillStyle = 'rgba(60,56,52,0.7)'; g.fillRect(0, Y(3.72), w, 2); g.fillRect(0, Y(3.64), w, 2);
}

/** Outside face of the service block, 7 m by 3.3 m. */
function serviceWall(g: G2, w: number, h: number) {
  const r = new Rng(21), X = (m: number) => (m / 7) * w, Y = (m: number) => h - (m / 3.3) * h;
  const R = (c: string, x: number, y: number, ww: number, hh: number) => { g.fillStyle = c; g.fillRect(X(x), Y(y + hh), X(ww), (hh / 3.3) * h); };
  g.fillStyle = '#d6ccb8'; g.fillRect(0, 0, w, h);
  R('#c4bcac', 0, 0, 7, 1.3);
  g.fillStyle = 'rgba(80,72,60,0.25)';
  for (let x = 0; x < 7; x += 0.3) g.fillRect(X(x), Y(1.3), 1, h);
  for (let y = 0.3; y < 1.3; y += 0.3) g.fillRect(0, Y(y), w, 1);
  R('#5a3c30', 0, 0, 7, 0.2); R('#b98458', 0, 1.3, 7, 0.08);
  for (const x of [0, 3.35, 6.7]) R('#c8925a', x, 0, 0.3, 3.3);
  // High louvres.
  for (const x of [0.6, 3.95]) {
    R('#b98458', x - 0.08, 2.02, 2.6, 0.96); R('#1f5a4c', x, 2.1, 2.44, 0.8);
    g.fillStyle = 'rgba(0,20,14,0.55)'; for (let y = Y(2.9) + 2; y < Y(2.1); y += 5) g.fillRect(X(x), y, X(2.44), 2);
    R('#1a4a3e', x + 1.2, 2.1, 0.06, 0.8);
  }
  // Service door, cabinet and notices.
  R('#6a6660', 1.3, 0, 1.1, 1.95); R('#7c7a74', 1.38, 0, 0.94, 1.88); R('#4a4844', 1.55, 0.2, 0.6, 0.4); R('#c8c8c0', 2.15, 0.95, 0.1, 0.06);
  R('#8a8c88', 4.1, 0.9, 0.7, 0.8); R('#a4a6a0', 4.15, 0.95, 0.6, 0.7); R('#d8b020', 4.38, 1.4, 0.14, 0.12);
  R('#6a4a30', 5.1, 1.0, 1.3, 0.85); R('#a88a60', 5.16, 1.06, 1.18, 0.73);
  for (let i = 0; i < 7; i++) R(r.pick(['#f0eee6', '#e8d890', '#c8dce8', '#e8b0a0']), 5.22 + (i % 4) * 0.28, 1.12 + Math.floor(i / 4) * 0.33, 0.22, 0.28);
  R('#8a8478', 0, 3.08, 7, 0.04); R('#c8a020', 0, 3.18, 7, 0.05);
  const gr = g.createLinearGradient(0, 0, 0, h * 0.3); gr.addColorStop(0, 'rgba(40,32,26,0.5)'); gr.addColorStop(1, 'rgba(40,32,26,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.3);
}

export async function paintSheet(aniso: number): Promise<THREE.Texture> {
  const [meta, photo, food] = await Promise.all([assetIO.tryJson<Photos>(DIR + 'photo.json').catch(() => null), bitmap('photo.webp'), bitmap('dishes.webp')]);
  const canvas = document.createElement('canvas'); canvas.width = SHEET; canvas.height = SHEET_H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#6a625a'; g.fillRect(0, 0, SHEET, SHEET_H);

  const pic = (name: string, x: number, y: number, w: number, h: number, flip = false, v0 = 0, v1 = 1) => {
    const m = meta?.[name];
    if (!m || !photo) { g.fillStyle = '#8a847a'; g.fillRect(x, y, w, h); return; }
    const [u0, b0, u1, b1] = m.r, W = photo.width, H = photo.height, ch = b1 - b0;
    const sy = (1 - (b0 + ch * v1)) * H, sh = ch * (v1 - v0) * H;
    g.save();
    if (flip) { g.translate(x + w, y); g.scale(-1, 1); } else g.translate(x, y);
    g.drawImage(photo, u0 * W, sy, (u1 - u0) * W, sh, 0, 0, w, h); g.restore();
  };
  const dish = (c: number, x: number, y: number, w: number, h: number, round = false) => {
    g.save(); g.beginPath();
    if (round) g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else g.rect(x, y, w, h);
    g.clip();
    if (food) {
      const cw = food.width / 8, ch = food.height / 4, k = Math.max(w / cw, h / ch), sw = w / k, sh = h / k;
      g.drawImage(food, (c % 8) * cw + (cw - sw) / 2, Math.floor(c / 8) * ch + (ch - sh) / 2, sw, sh, x, y, w, h);
    } else { g.fillStyle = ['#c9782a', '#e8c27a', '#7a9a3a', '#a8442a'][c % 4]; g.fillRect(x, y, w, h); }
    g.restore();
  };
  const draw = (name: string, f: (w: number, h: number) => void, cut = false) => {
    const [x, y, w, h]: Box = BOXES[name];
    g.save(); g.beginPath(); g.rect(x - 4, y - 4, w + 8, h + 8); g.clip();
    if (cut) g.clearRect(x - 4, y - 4, w + 8, h + 8);
    g.translate(x, y); f(w, h); g.restore();
    if (cut) return;
    // Bleed the edges into the gutter.
    g.drawImage(canvas, x, y, w, 1, x, y - 4, w, 4); g.drawImage(canvas, x, y + h - 1, w, 1, x, y + h, w, 4);
    g.drawImage(canvas, x, y - 4, 1, h + 8, x - 4, y - 4, 4, h + 8); g.drawImage(canvas, x + w - 1, y - 4, 1, h + 8, x + w, y - 4, 4, h + 8);
  };

  for (let i = 0; i < ROOFS; i++) draw(`roof${i}`, (w, h) => roof(g, w, h, 31 + i * 17));

  // Cambered truss over a 13 m by 3.6 m span, cut out.
  draw('truss', (w, h) => {
    const X = (u: number) => (u / 2 + 0.5) * w, Y = (m: number) => h - (m / 3.6) * h;
    const top = (u: number) => 3.45 - Math.abs(u) * 3.3, tie = (u: number) => 0.1 + 0.62 * (1 - Math.abs(u));
    g.strokeStyle = '#b06a44'; g.lineCap = 'square';
    const L = (a: number, b: number, c: number, d: number, t: number) => { g.lineWidth = t * 0.85; g.beginPath(); g.moveTo(X(a), Y(b)); g.lineTo(X(c), Y(d)); g.stroke(); };
    for (const s of [-1, 1]) {
      L(s, top(1), 0, top(0), 11); L(s, tie(1), 0, tie(0), 10);
      L(0, tie(0), s * 0.36, top(0.36), 7); L(s * 0.36, tie(0.36), s * 0.36, top(0.36), 7);
      L(s * 0.36, tie(0.36), s * 0.7, top(0.7), 7); L(s * 0.68, tie(0.68), s * 0.7, top(0.7), 7);
      L(0, tie(0) + 1.2, s * 0.17, top(0.17), 6);
    }
    L(0, tie(0), 0, top(0), 8);
  }, true);

  for (const k of [...KITCHENS, 'shelfA', 'shelfB', 'under', 'chillA', 'chillB']) draw(k, (w, h) => pic(k, 0, 0, w, h));
  [['t_roastChicken', 't_charSiew', 't_whiteChicken'], ['t_curry', 't_greens', 't_rendang'], ['t_friedMee', 't_wings', 't_beeHoon'], ['t_kueh', 't_angKu', 't_ondeh']].forEach((ts, i) => draw(`tray${i}`, (w, h) => {
    ts.forEach((t, k) => pic(t, (k * w) / 3, 0, w / 3 - 3, h));
  }));

  const head = (i: number, x: number, y: number, w: number, h: number) => {
    const [bg, fg, ac] = WAYS[WAY_OF[i]], [zh, en] = NAMES[i];
    g.save(); g.translate(x, y); g.scale(w / 440, h / 132);
    g.fillStyle = bg; g.fillRect(-8, -8, 456, 148);
    g.strokeStyle = fg; g.globalAlpha = 0.55; g.lineWidth = 4; g.strokeRect(7, 7, 426, 118); g.globalAlpha = 1;
    let mw = 370;
    if (i % 3 !== 1) { dish(DISH_OF[i], 14, 28, 90, 90, true); dish((DISH_OF[i] + 3) % 32, 336, 28, 90, 90, true); mw = 220; }
    g.fillStyle = fg;
    if (zh) { fitText(g, zh, 220, 58, mw, 62, CJK, 800); g.fillStyle = ac; fitText(g, en, 220, 108, mw, 26); }
    else fitText(g, en, 220, 72, mw, 54);
    g.restore();
  };
  const menu = (i: number, x: number, y: number, w: number, h: number, cols = 5, rows = 1) => {
    g.fillStyle = MENU_WAYS[i % MENU_WAYS.length]; g.fillRect(x, y, w, h);
    const cw = w / cols, rh = h / rows;
    for (let k = 0; k < cols * rows; k++) {
      const px = x + (k % cols) * cw, py = y + Math.floor(k / cols) * rh;
      dish((i * 5 + k * 3) % 32, px + cw * 0.08, py + rh * 0.08, cw * 0.84, rh * 0.62);
      g.fillStyle = '#b3261e'; g.fillRect(px + cw * 0.2, py + rh * 0.78, cw * 0.6, rh * 0.1);
    }
  };
  for (let i = 0; i < HEADS; i++) draw(`head${i}`, (w, h) => head(i, 0, 0, w, h));
  for (let i = 0; i < MENUS; i++) draw(`menu${i}`, (w, h) => menu(i, 0, 0, w, h));
  for (let i = 0; i < BOARDS; i++) draw(`board${i}`, (w, h) => menu(i * 2, 0, 0, w, h, 3, 4));

  // Runs of four stalls for distant levels.
  for (let i = 0; i < FAR; i++) draw(`far${i}`, (w, h) => {
    const r = new Rng(90 + i), sw = w / 4;
    g.fillStyle = '#4a4642'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) {
      const x = k * sw, n = r.i(HEADS), shut = (k + i) % 4 === 2;
      if (shut) {
        g.fillStyle = '#7c7a76'; g.fillRect(x + 3, h * 0.3, sw - 6, h * 0.7);
        for (let y = h * 0.3; y < h; y += 5) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + 3, y, sw - 6, 2); }
        head(n, x + 5, 3, sw - 10, h * 0.26); g.fillStyle = 'rgba(20,18,16,0.6)'; g.fillRect(x, 0, sw, h);
      } else {
        pic(KITCHENS[(n + k) % 6], x + 3, h * 0.3, sw - 6, h * 0.7, r.p(0.5), 0.15, 0.9);
        if (r.p(0.5)) menu(r.i(MENUS), x + 6, h * 0.36, sw * 0.4, h * 0.36, 2, 2);
        g.fillStyle = '#8c8c88'; g.fillRect(x + 3, h * 0.72, sw * 0.72, h * 0.28);
        g.fillStyle = '#c8c8c4'; g.fillRect(x + 3, h * 0.72, sw * 0.72, 3);
        head(n, x + 5, 3, sw - 10, h * 0.26);
      }
      g.fillStyle = '#8a7e6c'; g.fillRect(x, 0, 4, h);
    }
  });

  // Entrance sign: a plain green board with the place name in plain type.
  const words = (w: number, h: number, a: string, b: string) => {
    g.fillStyle = a; fitText(g, 'Maxwell', w / 2, h * 0.45, w * 0.7, h * 0.56, 'Georgia, serif', 700);
    g.fillStyle = b; fitText(g, 'FOOD CENTRE', w / 2, h * 0.84, w * 0.5, h * 0.22);
  };
  draw('main', (w, h) => {
    g.fillStyle = '#3a7a2c'; g.fillRect(0, 0, w, h); words(w, h, '#c8302c', '#f4f4ee');
  });
  draw('letters', (w, h) => words(w, h, '#ff3a28', '#ffffff'), true);
  draw('gable', (w, h) => gable(g, w, h));
  draw('wall', (w, h) => serviceWall(g, w, h));
  draw('clutter', (w, h) => ['boxes', 'crateY', 'sack', 'crateG'].forEach((t, i) => pic(t, (i * w) / 4, 0, w / 4, h)));

  draw('glass', (w, h) => {
    const r = new Rng(5), n = 6, pw = w / n;
    g.fillStyle = '#8a929c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const k = r.r(0.85, 1.15), gr = g.createLinearGradient(0, 0, pw * 0.4, h);
      gr.addColorStop(0, css(70 * k, 92 * k, 122 * k)); gr.addColorStop(1, css(38 * k, 52 * k, 74 * k));
      g.fillStyle = gr; g.fillRect(i * pw + 2, 3, pw - 4, h - 6);
    }
    g.fillStyle = '#7a8694'; g.fillRect(0, h / 2 - 1.5, w, 3);
  });
  draw('louvre', (w, h) => {
    g.fillStyle = '#2e2a28'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 12) { g.fillStyle = '#5a524c'; g.fillRect(0, y, w, 4); }
    for (let x = 0; x < w; x += w / 4) { g.fillStyle = '#8a5a40'; g.fillRect(x, 0, 6, h); }
  });
  draw('rack', (w, h) => {
    g.fillStyle = '#5c5854'; g.fillRect(0, 0, w, h);
    const r = new Rng(12);
    for (let i = 0; i < 5; i++) {
      const y = 24 + i * 26; g.fillStyle = '#b4b8bc'; g.fillRect(0, y, w, 4);
      for (let x = 10; x < w - 40; x += 48) if (r.p(0.7)) { g.fillStyle = r.pick(['#2f7a4a', '#a82a22', '#6a4a30']); g.fillRect(x, y - 6, 38, 6); g.fillStyle = '#dcdcd2'; g.fillRect(x + 6, y - 14, 12, 8); }
    }
    g.fillStyle = '#b4b8bc'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(w / 2, 0, 5, h);
  });
  ['#e8e2d4', '#f0e6c8'].forEach((c, i) => draw(`ad${i}`, (w, h) => {
    g.fillStyle = c; g.fillRect(0, 0, w, h);
    dish(DISH_OF[[0, 5, 21][i]], w * 0.55, 6, w * 0.42, h - 12);
    g.fillStyle = ['#b3261e', '#1f6a44', '#1d3f9c'][i]; g.fillRect(10, h * 0.2, w * 0.42, h * 0.18);
    g.fillStyle = '#555'; for (let k = 0; k < 3; k++) g.fillRect(10, h * (0.5 + k * 0.13), w * (0.4 - k * 0.07), h * 0.06);
  }));
  draw('shut', (w, h) => {
    g.fillStyle = '#8e8c88'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(40,38,36,0.3)'; g.fillRect(0, y, w, 2); }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(30,26,22,0.35)'); gr.addColorStop(0.3, 'rgba(30,26,22,0)'); gr.addColorStop(1, 'rgba(60,48,36,0.3)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  photo?.close(); food?.close();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
