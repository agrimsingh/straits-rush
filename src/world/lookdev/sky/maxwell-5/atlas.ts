// Atlas for the Chinatown Complex frontage, packed at load: generated photographs of shop stock and hawker rows
// from the building's interior set, beside drawn signs, posters and the red key fretwork. Every name is generic.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { Rng, type Rect } from '../../stretch/dress/geo';

const W = 2048, H = 1280;
type Paint = (x: CanvasRenderingContext2D, w: number, h: number, r: Rng) => void;
interface Cell { key: string; px: number; py: number; w: number; h: number; k: number; paint: Paint }

const SANS = '"Helvetica Neue", Helvetica, Arial, "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
const SERIF = 'Georgia, "Times New Roman", "Songti SC", "STSong", "Noto Serif CJK SC", SimSun, serif';

function fit(x: CanvasRenderingContext2D, s: string, cx: number, cy: number, size: number, maxW: number, col: string, font = SANS, weight = '700') {
  x.font = `${weight} ${size}px ${font}`;
  const m = x.measureText(s).width, k = Math.min(1, maxW / Math.max(1, m));
  x.save(); x.translate(cx, cy); x.scale(k, 1);
  x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, 0, size * 0.04);
  x.restore();
}
function grime(x: CanvasRenderingContext2D, w: number, h: number, r: Rng, k = 1) {
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(40,30,20,${0.16 * k})`); g.addColorStop(0.3, 'rgba(40,30,20,0)'); g.addColorStop(0.75, 'rgba(40,30,20,0)'); g.addColorStop(1, `rgba(40,30,20,${0.22 * k})`);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(60,45,30,${0.05 * k * r.next()})`; x.fillRect(r.next() * w, 0, 2 + r.next() * 10, h * r.r(0.2, 1)); }
}

/** [chinese, english, ground, ink, serif] */
const SIGNS: [string, string, string, string, boolean][] = [
  ['香水化妆', 'PERFUME & COSMETICS', '#8e1f1c', '#f1d9a0', false],
  ['皮箱行李', 'LUGGAGE & BAGS', '#e6e1d6', '#1f3358', false],
  ['灯笼批发', 'LANTERNS', '#7a1a16', '#e8b85a', true],
  ['南洋丝绸', 'SILK & TEXTILES', '#efe6d4', '#7c2a30', true],
  ['礼品', 'GIFTS & SOUVENIRS', '#d9a93a', '#5e1a12', false],
  ['茶庄', 'TEA MERCHANT', '#3a2a20', '#dcb878', true],
  ['中药行', 'CHINESE HERBS', '#2c4a3c', '#ecdcb4', true],
  ['杂货', 'PROVISION SHOP', '#e8e4da', '#9a2420', false],
  ['巴刹', 'MARKET', '#27466e', '#f0ece2', false],
  ['贸易公司', 'TRADING CO.', '#8c8c86', '#e4e2da', false],
  ['熟食中心', 'FOOD CENTRE', '#a8322a', '#f6ecd8', false],
  ['金饰', 'JEWELLERY', '#2a2422', '#d8b060', true],
  ['玩具', 'TOYS & GAMES', '#b83a24', '#fff0d0', false],
  ['时装', 'FASHION', '#e9e4da', '#2a2a2e', true],
  ['喜庆用品', 'FESTIVE GOODS', '#a82018', '#f4cc60', true],
  ['瓷器', 'CERAMICS', '#f0ece2', '#23407a', true],
];
const STALLS: [string, string, string, string][] = [
  ['云吞面', 'WANTON NOODLE', '#f0e8d8', '#9a2018'], ['鸡饭', 'CHICKEN RICE', '#e8b83a', '#6a1a10'], ['炒粿条', 'FRIED KWAY TEOW', '#a82a20', '#f6e8c8'],
  ['鱼圆面', 'FISHBALL NOODLE', '#f2eee6', '#1e3e6e'], ['酿豆腐', 'YONG TAU FOO', '#2e6a4a', '#f4ecd8'], ['咖啡', 'COFFEE & TEA', '#5a3420', '#f0dcb0'],
  ['经济饭', 'ECONOMY RICE', '#e07a2a', '#fff4e0'], ['甜品', 'DESSERTS', '#f0e4e0', '#a02a4a'],
];

function sign([zh, en, bg, fg, serif]: [string, string, string, string, boolean]): Paint {
  return (x, w, h, r) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.strokeStyle = fg; x.globalAlpha = 0.55; x.lineWidth = 3; x.strokeRect(7, 7, w - 14, h - 14); x.globalAlpha = 1;
    const f = serif ? SERIF : SANS;
    if (zh.length <= 3) { fit(x, zh, w * 0.25, h / 2, 62, w * 0.4, fg, f); fit(x, en, w * 0.71, h / 2, 34, w * 0.48, fg, f); }
    else { fit(x, zh, w / 2, h * 0.38, 50, w * 0.8, fg, f); fit(x, en, w / 2, h * 0.78, 22, w * 0.86, fg, f, '600'); }
    grime(x, w, h, r);
  };
}
function stall([zh, en, bg, fg]: [string, string, string, string], i: number): Paint {
  return (x, w, h, r) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.fillStyle = fg; x.fillRect(0, 0, 44, h);
    fit(x, String(20 + i * 7), 22, h / 2, 24, 38, bg);
    fit(x, zh, w * 0.56, h * 0.4, 44, w * 0.8, fg); fit(x, en, w * 0.56, h * 0.8, 17, w * 0.8, fg, SANS, '600');
    grime(x, w, h, r, 0.7);
  };
}
function lines(x: CanvasRenderingContext2D, r: Rng, x0: number, y0: number, w: number, n: number, col: string) {
  x.fillStyle = col; for (let i = 0; i < n; i++) x.fillRect(x0, y0 + i * 13, w * r.r(0.5, 1), 6);
}
const POSTERS: Paint[] = [
  (x, w, h, r) => {
    x.fillStyle = '#ece6da'; x.fillRect(0, 0, w, h); x.fillStyle = '#a8261f'; x.fillRect(0, 0, w, h * 0.42);
    fit(x, 'DUTY-FREE', w / 2, 40, 34, w - 20, '#f6f0e4'); fit(x, 'PERFUME', w / 2, 78, 38, w - 20, '#f6f0e4'); fit(x, '免税香水', w / 2, 122, 36, w - 24, '#f6f0e4');
    for (let i = 0; i < 4; i++) { x.fillStyle = ['#c89a50', '#8a6a9a', '#6a8aa8', '#b86a70'][i]; x.fillRect(22 + i * 40, 200, 26, 44); x.fillStyle = '#444'; x.fillRect(30 + i * 40, 188, 10, 12); }
    fit(x, '50% OFF', w / 2, 285, 40, w - 24, '#a8261f'); lines(x, r, 24, 320, w - 48, 3, '#77706a');
  },
  (x, w, h, r) => {
    x.fillStyle = '#e0b040'; x.fillRect(0, 0, w, h); fit(x, '大减价', w / 2, 70, 56, w - 20, '#8a1a14'); fit(x, 'SALE', w / 2, 150, 70, w - 20, '#8a1a14');
    x.fillStyle = '#8a1a14'; x.fillRect(0, 210, w, 70); fit(x, '3 for $10', w / 2, 245, 36, w - 20, '#f6ecd0'); lines(x, r, 24, 305, w - 48, 4, '#6a4a20');
  },
  (x, w, h, r) => {
    x.fillStyle = '#24344e'; x.fillRect(0, 0, w, h); fit(x, 'LUGGAGE', w / 2, 46, 36, w - 20, '#eee'); fit(x, '行李特价', w / 2, 92, 34, w - 20, '#e8c070');
    for (let i = 0; i < 3; i++) { const bh = 90 + i * 25; x.fillStyle = ['#8a9098', '#a85a60', '#4a7a8a'][i]; x.fillRect(22 + i * 52, 260 - bh, 44, bh); x.fillStyle = '#ccc'; x.fillRect(36 + i * 52, 244 - bh, 16, 16); }
    fit(x, 'from $39', w / 2, 300, 34, w - 20, '#eee'); lines(x, r, 24, 335, w - 48, 2, '#aab');
  },
  (x, w, h, r) => {
    x.fillStyle = '#e8e2d2'; x.fillRect(0, 0, w, h); x.fillStyle = '#3e6a50'; x.fillRect(0, 0, w, 110);
    fit(x, '丝绸', w / 2, 44, 52, w - 20, '#f4ecd8', SERIF); fit(x, 'SILK SHOP', w / 2, 90, 24, w - 20, '#f4ecd8', SERIF);
    for (let i = 0; i < 5; i++) { x.fillStyle = ['#a83a3a', '#c89a40', '#3a5a8a', '#7a4a7a', '#4a8a7a'][i]; x.fillRect(18 + i * 32, 135, 26, 130); }
    lines(x, r, 22, 290, w - 44, 5, '#6a645a');
  },
  (x, w, h, r) => {
    x.fillStyle = '#f0ece4'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { x.fillStyle = ['#b86a3a', '#c8a050', '#8a4a2a', '#a8803a', '#7a8a4a', '#b05a40'][i]; x.beginPath(); x.arc(52 + (i % 2) * 88, 110 + (i >> 1) * 90, 36, 0, 7); x.fill(); x.fillStyle = 'rgba(255,240,210,.5)'; x.beginPath(); x.arc(46 + (i % 2) * 88, 104 + (i >> 1) * 90, 16, 0, 7); x.fill(); }
    x.fillStyle = '#9a2a20'; x.fillRect(0, 0, w, 60); fit(x, '熟食中心 ↑', w / 2, 30, 30, w - 16, '#fff'); lines(x, r, 20, 345, w - 40, 2, '#888');
  },
];

/** Red key pattern on white render, as painted on the end walls of the slabs. */
const fret: Paint = (x, w, h, r) => {
  x.fillStyle = '#dcdcd8'; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#9c4a52'; x.lineWidth = 13; x.lineCap = 'square'; x.lineJoin = 'miter';
  const u = w / 12, v = h / 20;
  const P = (pts: number[][]) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a * u, b * v) : x.moveTo(a * u, b * v))); x.stroke(); };
  P([[1, 19], [1, 1], [11, 1], [11, 9], [5, 9], [5, 3.5], [8.8, 3.5], [8.8, 6.8], [7, 6.8], [7, 5.4]]);
  P([[3, 3], [3, 17], [7, 17], [7, 11.5], [5, 11.5], [5, 14.5]]);
  P([[1, 19], [11, 19], [11, 11.5], [9, 11.5], [9, 17]]);
  P([[1, 11.5], [3, 11.5]]); P([[5, 9], [5, 11.5]]);
  grime(x, w, h, r, 0.8);
};
const digits = (s: string): Paint => (x, w, h, r) => {
  x.fillStyle = '#dcdcd8'; x.fillRect(0, 0, w, h);
  [...s].forEach((ch, i) => fit(x, ch, w / 2, 60 + i * 100, 104, w - 20, '#55585c', SANS, '500'));
  grime(x, w, h, r, 0.6);
};
interface Photos { img: ImageBitmap; meta: Record<string, { r: Rect }> }

async function loadPhotos(): Promise<Photos | null> {
  const dir = 'interiors/chinatown-complex/';
  const [meta, b] = await Promise.all([assetIO.tryJson<Photos['meta']>(dir + 'photo.json'), assetIO.tryRead(dir + 'photo.webp')]);
  return meta && b ? { meta, img: await createImageBitmap(new Blob([b], { type: 'image/webp' })) } : null;
}
let photos: Photos | null = null;

/** Draw a window (u0, v0, u1, v1, v down) of one photograph. */
function photo(x: CanvasRenderingContext2D, name: string, dx: number, dy: number, dw: number, dh: number, q: [number, number, number, number] = [0, 0, 1, 1]) {
  const r = photos?.meta[name]?.r;
  if (!photos || !r) { x.fillStyle = '#7a6a58'; x.fillRect(dx, dy, dw, dh); return; }
  const I = photos.img, sw = (r[2] - r[0]) * I.width, sh = (r[3] - r[1]) * I.height;
  x.drawImage(I, r[0] * I.width + q[0] * sw, (1 - r[3]) * I.height + q[1] * sh, (q[2] - q[0]) * sw, (q[3] - q[1]) * sh, dx, dy, dw, dh);
}
/** Stock wall with a little falloff toward the floor. */
const wallOf = (name: string, q?: [number, number, number, number]): Paint => (x, w, h) => {
  photo(x, name, 0, 0, w, h, q);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(20,12,6,0.18)'); g.addColorStop(0.25, 'rgba(20,12,6,0)'); g.addColorStop(0.7, 'rgba(20,12,6,0)'); g.addColorStop(1, 'rgba(20,12,6,0.35)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
};
/** Two photographs side by side. */
const pair = (a: string, b: string): Paint => (x, w, h) => { photo(x, a, 0, 0, w / 2, h); photo(x, b, w / 2, 0, w / 2, h); };
/** Counter of boxed cosmetics under a lit header. */
const cosmetic: Paint = (x, w, h, r) => {
  x.fillStyle = '#cfc6b8'; x.fillRect(0, 0, w, h);
  for (let row = 0; row < 5; row++) {
    const y = 52 + row * 50; let px = 6;
    x.fillStyle = '#fff8ec'; x.fillRect(0, y - 46, w, 3);
    while (px < w - 12) {
      const c = r.pick(['#e8dcd0', '#c8a0a8', '#d8b878', '#8a9ab8', '#f0f0ec', '#a84a50', '#3a3a40', '#d8a070']), bw = r.r(7, 15), bh = r.r(18, 36), n = 2 + r.i(5);
      for (let i = 0; i < n && px < w - 12; i++, px += bw + 1.5) {
        x.fillStyle = c; x.fillRect(px, y - bh, bw, bh);
        x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(px + 1.5, y - bh * 0.6, bw - 3, bh * 0.25);
        x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(px + bw - 3, y - bh, 3, bh); x.fillRect(px + bw * 0.3, y - bh - 5, bw * 0.4, 5);
      }
      px += r.r(1, 8);
    }
    x.fillStyle = '#8a8074'; x.fillRect(0, y, w, 5);
  }
  for (let i = 0; i < 4; i++) { x.fillStyle = '#a8261f'; x.fillRect(i * 128 + 20, 100 + (i % 2) * 50, 70, 18); fit(x, 'DUTY FREE', i * 128 + 55, 109 + (i % 2) * 50, 12, 64, '#fff'); }
};
/** Tea caddies and dried goods. */
const tea: Paint = (x, w, h, r) => {
  x.fillStyle = '#3a2618'; x.fillRect(0, 0, w, h);
  for (let row = 0; row < 5; row++) {
    const y = 8 + row * 50;
    for (let i = 0; i < 12; i++) {
      const k = r.i(4), px = 4 + i * 42.5;
      if (row < 3) { photo(x, k < 2 ? 'item2' : 'item6', px, y + 4, 38, 42); x.fillStyle = ['rgba(0,0,0,0)', 'rgba(30,70,40,.55)', 'rgba(20,30,70,.5)', 'rgba(120,80,0,.35)'][((i + row * 3) >> 1) & 3]; x.fillRect(px, y + 4, 38, 42); }
      else photo(x, `chang${k}`, px, y + 6, 40, 40);
    }
    x.fillStyle = '#6a4a30'; x.fillRect(0, y + 46, w, 5);
  }
};
/** Strip of dishes for menus and display counters. */
const menu = (i: number): Paint => (x, w, h) => {
  x.fillStyle = i ? '#f2ece0' : '#a82a20'; x.fillRect(0, 0, w, h);
  for (let k = 0; k < 6; k++) { photo(x, `dish${(i * 17 + k * 5 + 3) % 54}`, 4 + k * 85, 4, 79, 70); x.fillStyle = i ? '#333' : '#fff'; x.fillRect(14 + k * 85, 80, 44, 6); x.fillStyle = i ? '#b02a20' : '#ffd060'; x.fillRect(14 + k * 85, 89, 26, 6); }
};
const trays: Paint = (x, w, h) => { for (let k = 0; k < 6; k++) photo(x, `tray${(k * 5 + 1) % 31}`, k * (w / 6), 0, w / 6, h); };
const blade = (s: string, bg: string, fg: string): Paint => (x, w, h, r) => {
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 4; x.strokeRect(7, 7, w - 14, h - 14);
  [...s].forEach((ch, i) => fit(x, ch, w / 2, (h / s.length) * (i + 0.5), 76, w - 26, fg, SERIF));
  grime(x, w, h, r, 0.6);
};
const name: Paint = (x, w, h) => {
  x.fillStyle = '#121316'; x.fillRect(0, 0, w, h);
  [...'牛车水大厦'].forEach((ch, i) => fit(x, ch, w / 2 + (i - 2) * 140, 62, 96, 120, '#e8c070', SERIF));
  fit(x, 'C H I N A T O W N   C O M P L E X', w / 2, 136, 34, 640, '#e8c070', SERIF);
};
/** Green lattice of the balcony, cut out. */
const lattice: Paint = (x, w, h) => {
  x.clearRect(0, 0, w, h); x.strokeStyle = '#5aa88a'; x.fillStyle = '#5aa88a';
  x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
  x.lineWidth = 6;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) {
    const px = 14 + i * 24, py = 12 + j * 24; x.strokeRect(px + 3, py + 3, 16, 16);
    if ((i + j) % 2) x.fillRect(px + 8, py + 8, 6, 6);
  }
  x.clearRect(w / 2 - 50, h / 2 - 50, 100, 100);
  x.lineWidth = 9; x.beginPath(); x.arc(w / 2, h / 2, 48, 0, 7); x.stroke();
  x.lineWidth = 6; x.beginPath(); x.arc(w / 2, h / 2, 30, 0, 7); x.stroke();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; x.beginPath(); x.moveTo(w / 2, h / 2); x.lineTo(w / 2 + Math.cos(a) * 48, h / 2 + Math.sin(a) * 48); x.stroke(); }
};
/** Goods hung from a rail, cut out. */
const hanging = (i: number): Paint => (x, w, h, r) => {
  x.clearRect(0, 0, w, h); x.fillStyle = '#777'; x.fillRect(0, 4, w, 5);
  for (let k = 0; k < 9; k++) {
    const px = 6 + k * 56, l = r.r(90, 150);
    x.fillStyle = '#555'; x.fillRect(px + 24, 8, 3, 10);
    x.save(); x.beginPath();
    if (i === 0) { x.moveTo(px + 14, 16); x.lineTo(px + 38, 16); x.lineTo(px + 54, 34); x.lineTo(px + 46, 52); x.lineTo(px + 46, l); x.lineTo(px + 6, l); x.lineTo(px + 6, 52); x.lineTo(px - 2, 34); }
    else { x.moveTo(px + 25, 16); x.lineTo(px + 48, 50); x.lineTo(px + 25, 84); x.lineTo(px + 2, 50); x.rect(px + 21, 80, 8, l - 80); }
    x.closePath(); x.clip();
    photo(x, i === 0 ? `cloth${k % 6}` : k % 3 ? 'item6' : 'item0', px - 4, 14, 60, l); x.restore();
  }
};

const CELLS: Cell[] = [];
const CUTS = new Set(['lattice', 'hang0', 'hang1']);
{
  let cx = 0, cy = 0, row = 0;
  const put = (key: string, w: number, h: number, paint: Paint, k = 0.75) => { CELLS.push({ key, px: 0, py: 0, w, h, k: k * 0.93, paint }); };
  put('rowGreen', 640, 320, wallOf('rowGreen'), 0.8);
  put('rowRed', 640, 320, wallOf('rowRed'), 0.8);
  put('cases', 448, 300, wallOf('bags'), 0.75);
  put('festive', 448, 300, wallOf('wedding'), 0.75);
  put('toys', 448, 300, wallOf('toys'), 0.75);
  put('garments', 448, 300, wallOf('textiles'), 0.75);
  put('clothes', 448, 300, wallOf('clothes'), 0.75);
  put('gift', 448, 300, pair('gifts', 'souvenirs'), 0.75);
  put('cosmetic', 512, 256, cosmetic, 0.6);
  put('tea', 512, 256, tea, 0.6);
  put('k0', 384, 288, wallOf('wok'), 0.7); put('k1', 384, 288, wallOf('noodle'), 0.7); put('k2', 384, 288, wallOf('drinks'), 0.7);
  put('fret', 300, 500, fret, 0.5);
  put('num', 128, 420, digits('335B'), 0.6);
  POSTERS.forEach((p, i) => put(`poster${i}`, 192, 384, p, 0.65));
  [['茶庄', '#3a2a20', '#e0bc78'], ['礼品', '#d9a93a', '#7a1a12'], ['丝绸', '#8a2a30', '#f4e0b0'], ['灯笼', '#a82018', '#f4cc60'], ['药行', '#2c4a3c', '#ecdcb4']].forEach(([s, bg, fg], i) => put(`blade${i}`, 110, 250, blade(s, bg, fg), 1));
  put('name', 800, 170, name, 0.8);
  put('lattice', 312, 144, lattice, 1);
  put('hang0', 512, 160, hanging(0), 0.8); put('hang1', 512, 160, hanging(1), 0.8);
  SIGNS.forEach((s, i) => put(`sign${i}`, 500, 100, sign(s), 0.7));
  STALLS.forEach((s, i) => put(`stall${i}`, 400, 90, stall(s, i), 0.6));
  put('menu0', 512, 100, menu(0), 0.7); put('menu1', 512, 100, menu(1), 0.7); put('trays', 512, 86, trays, 0.7);
  CELLS.sort((a, b) => b.h * b.k - a.h * a.k);
  for (const c of CELLS) {
    const cw = Math.ceil(c.w * c.k), ch = Math.ceil(c.h * c.k);
    if (cx + cw + 6 > W) { cx = 0; cy += row; row = 0; }
    c.px = cx + 3; c.py = cy + 3; cx += cw + 6; row = Math.max(row, ch + 6);
  }
  if (cy + row > H) throw new Error('atlas overflow ' + (cy + row));
}

export const RECTS: Record<string, Rect> = Object.fromEntries(CELLS.map((c) => [c.key, [(c.px + 1) / W, 1 - (c.py + c.h * c.k - 1) / H, (c.px + c.w * c.k - 1) / W, 1 - (c.py + 1) / H] as Rect]));
/** Width over height of a cell. */
export const ASPECT: Record<string, number> = Object.fromEntries(CELLS.map((c) => [c.key, c.w / c.h]));

/** Paints the drawn matter at once and fills in the photographs when they arrive. */
export function paintAtlas(): THREE.Texture & { ready?: Promise<void> } {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d')!;
  const draw = () => {
    x.fillStyle = '#808080'; x.fillRect(0, 0, W, H);
    CELLS.forEach((c, i) => {
      if (CUTS.has(c.key)) x.clearRect(c.px - 3, c.py - 3, c.w * c.k + 6, c.h * c.k + 6);
      x.save(); x.translate(c.px, c.py); x.scale(c.k, c.k); x.beginPath(); x.rect(0, 0, c.w, c.h); x.clip();
      c.paint(x, c.w, c.h, new Rng(100 + i)); x.restore();
    });
  };
  draw();
  const t: THREE.Texture & { ready?: Promise<void> } = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.ready = loadPhotos().then((p) => { if (!p) return; photos = p; draw(); t.needsUpdate = true; photos = null; p.img.close(); }).catch((e) => console.warn('[sky-maxwell-5] photos:', e));
  return t;
}

/** The stretch material again, reading this atlas. Same program, so nothing new compiles. */
export function withAtlas(src: THREE.Material, atlas: THREE.Texture): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 });
  m.name = 'dress-uber'; m.userData.pbr = 'own';
  const u = { value: atlas };
  m.onBeforeCompile = (s, r) => { src.onBeforeCompile.call(src, s, r); s.uniforms.dAtlas = u; };
  m.customProgramCacheKey = () => src.customProgramCacheKey();
  return m;
}
