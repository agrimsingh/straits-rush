import { Atlas, CJK, fitText, SANS, yieldFrame, type Rect } from '../../kit/atlas';
import { Rng, stalls, type Stall } from './layout';
import { menuOf, priceOf } from './menus';
import { LOOKS } from './looks';

/** bg, fg, accent */
const PALETTES: [string, string, string][] = [
  ['#f4f1e8', '#b3201a', '#1f3f8a'], ['#1d3f9c', '#ffffff', '#ffd23a'], ['#b81d1d', '#ffffff', '#ffd84a'], ['#ecc43a', '#a81e1c', '#1d1d1d'],
  ['#b6cc38', '#c81a14', '#2a2a2a'], ['#f2efe6', '#1c1c1c', '#c0261c'], ['#d86a28', '#ffffff', '#2a1608'], ['#151a2e', '#ffd23a', '#ffffff'],
  ['#f7f3e6', '#7b3f12', '#b8261b'], ['#3b2a78', '#ffffff', '#f6c945'], ['#0f6f8c', '#ffffff', '#ffe066'], ['#f4f1e8', '#1d3f9c', '#c0261c'],
  ['#ecd440', '#c42a22', '#2444a0'], ['#6a2412', '#e8b850', '#e8dcc8'], ['#17402c', '#f2d27a', '#ffffff'], ['#6a1420', '#ffffff', '#f2c860'],
  ['#5a3420', '#f4e6c8', '#e8b860'], ['#120a12', '#b82a2a', '#f0e0e0'], ['#2c8a3c', '#ffffff', '#ffe066'], ['#1d3f9c', '#ffffff', '#ffffff'],
  ['#c01c1c', '#ffd84a', '#ffffff'], ['#f6f6ee', '#2c8a3c', '#1c1c1c'], ['#1d3f9c', '#ffd23a', '#ffd23a'],
];
/** Mix of colourways for stalls without a photograph. */
const COMMON = [0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 5, 5, 6, 7, 8, 11, 12, 16, 18, 19, 20];

export type Food = CanvasImageSource & { width: number; height: number };
function cell(g: CanvasRenderingContext2D, food: Food | null, c: number, x: number, y: number, w: number, h: number, round = false, i = 0) {
  g.save(); g.beginPath();
  if (round) { g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); } else g.roundRect(x, y, w, h, 6);
  g.clip();
  if (food) {
    const cw = food.width / 8, ch = food.height / 4;
    const k = Math.max(w / cw, h / ch), sw = w / k, sh = h / k;
    g.drawImage(food, (c % 8) * cw + (cw - sw) / 2, Math.floor(c / 8) * ch + (ch - sh) / 2, sw, sh, x, y, w, h);
  } else {
    const gr = g.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, w / 2);
    gr.addColorStop(0, ['#c9782a', '#e8c27a', '#7a9a3a', '#a8442a'][i % 4]); gr.addColorStop(0.6, '#f2ead8'); gr.addColorStop(1, '#555');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
  g.beginPath(); if (round) g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else g.roundRect(x, y, w, h, 6); g.stroke();
}

type G2 = CanvasRenderingContext2D;
/** Colourways for menu light boxes: ground, heading ink, body ink. */
const WAYS: [string, string, string][] = [
  ['#f2efe6', '#a8241c', '#2a2a2a'], ['#efe2b4', '#9a2a18', '#3a2a1a'], ['#9c2a22', '#f0d890', '#f4ece0'], ['#22345e', '#f0d890', '#eef0f4'],
  ['#2a2624', '#e8c070', '#ece6da'], ['#dfe8d0', '#2e6a34', '#2a2a2a'], ['#e4ecf2', '#1e4a8a', '#2a2a2a'], ['#d98a3a', '#fff6e6', '#2a1a10'],
  ['#2c5a40', '#f0dc98', '#f0f0e8'], ['#f4e6dc', '#8a3a1a', '#333333'],
];
const tag = (g: G2, t: string, x: number, y: number, w = 40, h = 15) => { g.fillStyle = 'rgba(170,30,24,.92)'; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; fitText(g, t, x + w / 2, y + h / 2 + 1, w - 4, h - 3); };

function menuStrip(g: G2, w: number, h: number, food: Food | null, s: Stall, way: [string, string, string], style: number) {
  const items = menuOf(s), [bg, hd, ink] = way, $ = (i: number) => '$' + priceOf(s, i).toFixed(1);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (style === 3) {
    cell(g, food, items[0][2], 5, 5, 104, h - 10);
    for (let i = 0; i < 6; i++) {
      const k = i % items.length, x = 118 + (i % 2) * 146, y = 16 + Math.floor(i / 2) * 28;
      g.fillStyle = hd; fitText(g, items[k][0], x, y - 5, 100, 14, CJK, 700, 'left');
      g.fillStyle = ink; fitText(g, items[k][1], x, y + 8, 100, 10, SANS, 600, 'left'); fitText(g, $(k), x + 138, y, 34, 13, SANS, 700, 'right');
    }
    return;
  }
  const cnt = Math.min(items.length, style === 1 ? 4 : 5), cw = w / cnt;
  for (let i = 0; i < cnt; i++) {
    const m = items[i], x = i * cw;
    if (style === 4) {
      cell(g, food, m[2], x + 3, 3, cw - 6, h - 6);
      g.fillStyle = 'rgba(20,16,12,.72)'; g.fillRect(x + 3, h - 30, cw - 6, 27);
      g.fillStyle = '#f6e8c8'; fitText(g, m[0], x + cw / 2, h - 21, cw - 12, 13, CJK); fitText(g, m[1], x + cw / 2, h - 9, cw - 12, 9, SANS, 600);
      tag(g, $(i), x + cw - 42, 6, 36, 14);
      continue;
    }
    if (s.n === 53 || s.n === 46) g.filter = 'saturate(1.6) brightness(1.15)';
    cell(g, food, m[2], x + 5, 4, cw - 10, 52, style === 2, i);
    g.filter = 'none';
    tag(g, $(i), x + cw - 42, 44, 36, 14);
    g.fillStyle = hd; fitText(g, m[0], x + cw / 2, 66, cw - 8, 14, CJK);
    g.fillStyle = ink; fitText(g, m[1], x + cw / 2, 80, cw - 8, 10, SANS, 600);
  }
}

function menuBoard(g: G2, w: number, h: number, food: Food | null, s: Stall, way: [string, string, string], style: number) {
  const items = menuOf(s), [bg, hd, ink] = way;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = hd; g.fillRect(0, 0, w, 28);
  g.fillStyle = bg; fitText(g, s.zh || s.en.toUpperCase(), w / 2, 15, w - 30, 18, CJK);
  const cols = style % 2 ? 2 : 3, rows = cols === 2 ? 4 : 4, cw = (w - 8) / cols, rh = (h - 34) / rows;
  for (let i = 0; i < cols * rows; i++) {
    const k = i % items.length, x = 4 + (i % cols) * cw, y = 32 + Math.floor(i / cols) * rh, m = items[k];
    if (i >= items.length && style !== 5) {
      // Remaining rows list the same dishes as sets.
      g.fillStyle = hd; fitText(g, m[0] + '套餐', x + cw / 2, y + 18, cw - 10, 13, CJK);
      g.fillStyle = ink; fitText(g, m[1] + ' set', x + cw / 2, y + 36, cw - 10, 10, SANS, 600); fitText(g, '$' + (priceOf(s, k) + 2).toFixed(1), x + cw / 2, y + 54, 60, 14);
      continue;
    }
    if (s.n === 46) g.filter = 'saturate(1.5) brightness(1.1)';
    cell(g, food, m[2], x + 4, y + 2, cw - 8, rh - 28, style % 3 === 0 || s.n === 46, i);
    g.filter = 'none';
    tag(g, '$' + (priceOf(s, k) + (i >= items.length ? 1 : 0)).toFixed(1), x + cw - 40, y + rh - 40, 34, 13);
    g.fillStyle = hd; fitText(g, m[0], x + cw / 2, y + rh - 19, cw - 8, 12, CJK);
    g.fillStyle = ink; fitText(g, m[1], x + cw / 2, y + rh - 7, cw - 8, 10, SANS, 600);
  }
}



export interface SignSet { head: Rect; menu: Rect | null; color: number; side: Rect | null; board: Rect | null; banner: Rect | null; arch: boolean }
export interface Decals { self: Rect; dishes: Rect[]; notices: Rect[]; fridges: Rect[]; adverts: Rect[]; sticker: Rect; liners: Rect[]; shrine: Rect; valance: Rect }

export async function makeSigns(food: Food | null, aniso: number, signal?: AbortSignal, extra?: (a: Atlas) => void) {
  const atlas = new Atlas(4096, 4096);
  const out = new Map<number, SignSet>();
  extra?.(atlas);
  const heads = new Map<number, { head: Rect; arch: boolean; pal: [string, string, string] }>();
  let n = 0;
  for (const s of stalls) {
    const r = new Rng(s.n * 7919), look = LOOKS.get(s.n), pi = look?.pal ?? r.pick(COMMON), [bg, fg, ac] = PALETTES[pi];
    const arch = look ? !look.has('r') : r.next() < 0.85;
    const photos = look ? look.has('p') : r.next() < 0.35;
    const style = Math.floor(r.next() * 4);
    const bigUnit = `01-${String(s.n).padStart(2, '0')}`;
    const items = menuOf(s), zh = s.zh, en = (s.en || items[0][1]).toUpperCase();
    const empty = !s.zh && !s.en;
    const head = atlas.draw(400, 120, (g) => {
      g.scale(400 / 440, 120 / 132); const w = 440, h = 132;
      g.fillStyle = empty ? '#c9c6bc' : bg; g.fillRect(0, 0, w, h);
      const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(1, 'rgba(0,0,0,.12)'); g.fillStyle = sh; g.fillRect(0, 0, w, h);
      if (empty) { g.fillStyle = '#777'; fitText(g, bigUnit, w - 50, h - 20, 80, 18); return; }
      if (s.n === 45) {
        g.fillStyle = '#f2eee6'; g.fillRect(0, 0, 110, h); g.fillRect(w - 110, 0, 110, h);
        g.strokeStyle = '#333'; g.lineWidth = 3; g.beginPath(); g.arc(55, 62, 36, 0, 7); g.moveTo(30, 70); g.arc(55, 70, 25, 0, Math.PI); g.stroke();
        g.fillStyle = '#fff'; fitText(g, zh, w / 2, 66, 200, 62, CJK, 800);
        g.fillStyle = '#333'; fitText(g, bigUnit, w - 55, 66, 90, 22, SANS, 600); return;
      }
      if (s.n === 53) {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d0501a'); gr.addColorStop(1, '#5a1c0c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.fillStyle = fg; zh.split(' ').forEach((t, i) => fitText(g, t, 70 + i * 100, 64, 92, 36, CJK, 800));
        g.fillStyle = ac; fitText(g, s.en, w / 2, 106, w - 70, 18); return;
      }
      if (s.n === 46 && food) {
        cell(g, food, 14, 10, 30, 84, 84, true); cell(g, food, 3, w - 94, 30, 84, 84, true);
        [16, 4, 13, 15].forEach((c, i) => cell(g, food, c, 100 + i * 60, 70, 56, 52, true));
        g.fillStyle = fg; fitText(g, '鱼汤 炒面 炒粿条', w / 2, 44, 240, 34, CJK, 800);
        g.fillStyle = ac; fitText(g, bigUnit, w / 2, 14, 60, 13, SANS, 600); return;
      }
      if (s.n === 66) { g.fillStyle = fg; fitText(g, zh, w / 2, 72, w - 90, 62, '"Songti SC",' + CJK, 700); return; }
      g.strokeStyle = fg; g.globalAlpha = 0.6; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12); g.globalAlpha = 1;
      let cx = w / 2, mw = w - 90;
      if (photos && food) {
        if (arch) { cell(g, food, items[0][2], 12, 26, 92, 92, true); cell(g, food, items[1][2], w - 104, 26, 92, 92, true); mw = w - 220; }
        else { cell(g, food, items[0][2], 8, 10, 120, 112); cx = 280; mw = 290; }
      }
      g.fillStyle = fg;
      if (zh) {
        fitText(g, zh, cx, 56, mw, arch ? 60 : 54, style === 1 ? '"Songti SC",' + CJK : CJK, style === 3 ? 600 : 800);
        g.fillStyle = ac === '#2a1608' ? fg : ac; fitText(g, s.en ? en : items[0][1].toUpperCase(), cx, 104, mw, s.n === 54 ? 34 : 24);
      } else if (style === 2) {
        const words = en.split(' '), cut = Math.ceil(words.length / 2);
        if (words.length > 1) { fitText(g, words.slice(0, cut).join(' '), cx, 50, mw, 46); g.fillStyle = ac; fitText(g, words.slice(cut).join(' '), cx, 94, mw, 36); }
        else fitText(g, en, cx, 68, mw + (photos ? 0 : 50), 50);
      } else fitText(g, en, cx, 68, mw + (photos ? 0 : 50), 46, style === 1 ? 'Georgia, serif' : SANS);
      g.fillStyle = fg; fitText(g, bigUnit, photos && arch ? cx : w - 36, photos && arch ? 13 : h - 13, 60, 13, SANS, 600);
    });
    heads.set(s.n, { head, arch, pal: PALETTES[pi] });
    if (++n % 12 === 0) { await yieldFrame(); signal?.throwIfAborted(); }
  }
  // Every trading stall has its own menu.
  const own = new Map<number, { menu: Rect | null; side: Rect | null; board: Rect | null; banner: Rect | null }>();
  const live = stalls.filter((s) => s.open);
  const wayOf = (s: Stall): [string, string, string] => (s.n === 46 ? (['#f2dc58', '#c01c12', '#2a2a2a'] as [string, string, string]) : s.n === 53 ? ['#f0a020', '#a8140c', '#2a1408'] : s.n === 52 ? WAYS[3] : s.n === 92 || s.n === 87 ? WAYS[0] : WAYS[(s.n * 7 + (s.n >> 1)) % WAYS.length]);
  const styleOf = (s: Stall) => (s.n === 46 ? 2 : LOOKS.get(s.n)?.has('t') ? 3 : s.n === 53 ? 1 : (s.n * 3 + (s.n >> 2)) % 5);
  for (const s of live) {
    const look = LOOKS.get(s.n);
    own.set(s.n, { menu: look?.has('n') ? null : atlas.draw(416, 88, (g, w, h) => menuStrip(g, w, h, food, s, wayOf(s), styleOf(s))), side: null, board: null, banner: null });
    if (++n % 8 === 0) { await yieldFrame(); signal?.throwIfAborted(); }
  }
  for (const s of live) {
    const look = LOOKS.get(s.n);
    if (!(look ? look.has('b') : (s.n * 11) % 6 === 1)) continue;
    own.get(s.n)!.board = atlas.draw(256, 320, (g, w, h) => menuBoard(g, w, h, food, s, s.n === 46 ? ['#f2dc58', '#c81a10', '#2a2a2a'] : wayOf(s), s.n === 46 ? 5 : s.n % 4));
    await yieldFrame();
  }
  for (const s of live) {
    if ((s.n * 7) % 3 && s.n !== 53) continue;
    const items = menuOf(s), [bg, hd, ink] = wayOf(s);
    own.get(s.n)!.side = atlas.draw(120, 240, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        const y = i * 80;
        cell(g, food, items[i][2], 10, y + 5, 100, 50, true, i);
        g.fillStyle = hd; fitText(g, items[i][0], 60, y + 63, 110, 13, CJK);
        g.fillStyle = ink; fitText(g, items[i][1], 60, y + 75, 110, 9, SANS, 600);
      }
    });
    if (++n % 10 === 0) await yieldFrame();
  }
  // Counter skirts for the stalls that carry one.
  for (const s of live) {
    if (LOOKS.has(s.n) || s.n % 4) continue;
    const [bg, fg, ac] = heads.get(s.n)!.pal, m = menuOf(s)[0];
    own.get(s.n)!.banner = atlas.draw(320, 106, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      cell(g, food, m[2], 8, 8, 124, 90);
      g.fillStyle = fg; fitText(g, m[0], 226, 40, 170, 36, CJK, 800);
      g.fillStyle = ac; fitText(g, m[1].toUpperCase(), 226, 78, 170, 20);
    });
  }
  await yieldFrame();
  const self = atlas.draw(128, 160, (g, w, h) => {
    g.fillStyle = '#f0cc20'; g.fillRect(0, 0, w, h); g.fillStyle = '#c01c1c'; fitText(g, '自助', w / 2, 26, 110, 30, CJK, 800); fitText(g, 'SELF SERVICE', w / 2, 56, 116, 16);
    for (let i = 0; i < 6; i++) g.fillRect(14, 76 + i * 13, 70 + ((i * 13) % 30), 6);
  });
  const decals: Decals = { self, dishes: [], notices: [], fridges: [], adverts: [], sticker: self, liners: [], shrine: self, valance: self };
  for (let i = 0; i < 32; i++) decals.dishes.push(atlas.draw(96, 96, (g, w, h) => {
    if (food) { const cw = food.width / 8, ch = food.height / 4, s = Math.min(cw, ch) * 0.62; g.drawImage(food, (i % 8) * cw + (cw - s) / 2, Math.floor(i / 8) * ch + (ch - s) / 2, s, s, 0, 0, w, h); }
    else cell(g, null, i, 0, 0, w, h, false, i);
  }));
  const notice = (bg: string, fg: string, a: string, b: string, extra?: (g: CanvasRenderingContext2D) => void) => decals.notices.push(atlas.draw(96, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg;
    fitText(g, a, 48, 24, 84, 18, CJK); fitText(g, b, 48, 46, 86, 13, SANS, 700);
    if (extra) extra(g); else for (let i = 0; i < 7; i++) g.fillRect(12, 62 + i * 8, 50 + ((i * 17) % 24), 3);
  }));
  notice('#ffffff', '#1b7a3a', '食品卫生', 'GRADE', (g) => fitText(g, 'A', 48, 92, 70, 56));
  notice('#d21f2b', '#ffffff', '付款', 'SCAN TO PAY', (g) => { g.fillRect(16, 58, 64, 64); g.fillStyle = '#111'; for (let i = 0; i < 196; i++) if (((i * 2654435) >> 3) % 2) g.fillRect(20 + (i % 14) * 4, 62 + Math.floor(i / 14) * 4, 4, 4); });
  notice('#6a2a90', '#ffffff', '扫码付款', 'PAY HERE', (g) => { g.fillRect(16, 58, 64, 64); g.fillStyle = '#222'; for (let i = 0; i < 196; i++) if (((i * 40503) >> 5) % 2) g.fillRect(20 + (i % 14) * 4, 62 + Math.floor(i / 14) * 4, 4, 4); });
  notice('#e8d878', '#c0161a', '自助', 'SELF SERVICE');
  notice('#ffffff', '#222222', '休息', 'CLOSED');
  notice('#c0181a', '#ffcf4a', '招财进宝', '', (g) => fitText(g, '福', 48, 84, 80, 60, CJK, 800));
  notice('#f4f4f0', '#1c4aa0', '回收托盘', 'RETURN TRAYS');
  notice('#ffffff', '#555555', '通知', 'NOTICE');
  // 8-13: washroom and safety notices.
  const ring = (g: G2, draw: () => void) => { g.fillStyle = '#222'; draw(); g.strokeStyle = '#b8241c'; g.lineWidth = 7; g.beginPath(); g.arc(48, 56, 34, 0, 7); g.moveTo(24, 32); g.lineTo(72, 80); g.stroke(); };
  notice('#e4c040', '#1c1c1c', '小心地滑', 'CAUTION WET FLOOR', (g) => { g.strokeStyle = '#1c1c1c'; g.lineWidth = 4; g.beginPath(); g.moveTo(48, 60); g.lineTo(78, 112); g.lineTo(18, 112); g.closePath(); g.stroke(); g.beginPath(); g.arc(50, 82, 5, 0, 7); g.fill(); g.fillRect(42, 90, 14, 5); g.fillRect(36, 98, 10, 8); });
  notice('#f2f2ee', '#222222', '', '', (g) => { ring(g, () => { g.fillRect(28, 54, 36, 8); g.fillRect(66, 54, 4, 8); g.fillRect(60, 40, 3, 10); }); fitText(g, 'NO SMOKING', 48, 110, 84, 13); });
  notice('#f2f2ee', '#222222', '', '', (g) => { ring(g, () => { g.beginPath(); g.arc(48, 42, 7, 0, 7); g.arc(48, 62, 14, 0, 7); g.fill(); }); fitText(g, 'NO CYCLING', 48, 110, 84, 13); });
  notice('#f4f4f0', '#b8241c', 'AED', '', (g) => { g.beginPath(); g.arc(38, 70, 13, 0, 7); g.arc(58, 70, 13, 0, 7); g.fill(); g.beginPath(); g.moveTo(26, 76); g.lineTo(70, 76); g.lineTo(48, 104); g.fill(); g.fillStyle = '#fff'; g.fillRect(45, 64, 6, 24); g.fillRect(36, 73, 24, 6); });
  notice('#eef4f6', '#2a6a8a', '勤洗手', 'WASH YOUR HANDS', (g) => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#7aa8c0' : '#c8a088'; g.fillRect(12 + (i % 2) * 38, 60 + Math.floor(i / 2) * 21, 34, 17); } });
  notice('#f6f2e4', '#3a5a3a', '清洁时间表', 'CLEANING SCHEDULE', (g) => { g.strokeStyle = '#888'; g.lineWidth = 1; for (let i = 0; i < 7; i++) g.strokeRect(10, 58 + i * 9, 76, 9); g.strokeRect(40, 58, 20, 63); });
  for (let v = 0; v < 2; v++) decals.fridges.push(atlas.draw(128, 320, (g, w, h) => {
    const r = new Rng(v + 5), cols = ['#c0261e', '#1f8a4a', '#f0a020', '#f4f0e0', '#2a6ac8', '#e86a9a', '#5a3418', '#d8d840'];
    g.fillStyle = '#e9f1f6'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 5; k++) {
      const y = k * 64; let c = r.pick(cols);
      g.fillStyle = 'rgba(60,70,80,.25)'; g.fillRect(0, y, w, 10);
      for (let j = 0; j < 6; j++) {
        if (j === 3 || r.next() < 0.1) c = r.pick(cols);
        const x = 4 + j * 20.5, can = (k + v) % 2 === 0;
        g.fillStyle = c; g.beginPath(); g.roundRect(x, y + (can ? 22 : 20), 17, can ? 38 : 40, 3); if (!can) g.rect(x + 5, y + 8, 7, 14); g.fill();
        g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x, y + 34, 17, 12); g.fillStyle = c; g.fillRect(x + 4, y + 37, 9, 6);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 13, y + 22, 4, 38);
      }
      g.fillStyle = '#8a949c'; g.fillRect(0, y + 60, w, 4);
    }
  }));
  // Large pictorial banners hung along the open side.
  for (let i = 0; i < 3; i++) decals.adverts.push(atlas.draw(384, 192, (g, w, h) => {
    g.fillStyle = ['#e8e4d8', '#dfe4dc', '#ece6da'][i]; g.fillRect(0, 0, w, h);
    if (food) {
      const cw = food.width / 8, ch = food.height / 4;
      [[1, 12], [20, 9], [14, 4]][i].forEach((c, k) => g.drawImage(food, (c % 8) * cw, Math.floor(c / 8) * ch, cw, ch, 130 + k * 127, 0, 127, h));
    }
    g.fillStyle = ['#7a3a24', '#3a5a44', '#6a4a2a'][i];
    for (let k = 0; k < 3; k++) g.fillRect(16, 30 + k * 18, 96 - k * 18, 10);
    g.fillStyle = 'rgba(60,60,60,.5)'; for (let k = 0; k < 6; k++) g.fillRect(16, 100 + k * 11, 80 + ((k * 13) % 20), 4);
  }));
  // Round table sticker.
  decals.sticker = atlas.draw(128, 128, (g) => {
    g.fillStyle = '#e8e2d6'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#c8783a'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
    g.fillStyle = '#ece6da'; g.beginPath(); g.moveTo(8, 80); g.lineTo(120, 80); g.arc(64, 64, 58, 0.28, 2.86); g.fill();
    g.fillStyle = '#f4ece0'; for (let i = 0; i < 4; i++) g.fillRect(30, 30 + i * 9, 40 - i * 5, 4);
    g.fillStyle = '#8aa0b0'; g.fillRect(76, 40, 28, 30);
    g.fillStyle = '#b8642c'; for (let i = 0; i < 2; i++) g.fillRect(40, 90 + i * 9, 48, 5);
  });
  for (let i = 0; i < 2; i++) decals.liners.push(atlas.draw(160, 112, (g, w, h) => {
    g.fillStyle = i ? '#d8c8a8' : '#e2ddd2'; g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = i ? '#6a4a30' : '#b03a2c'; g.lineWidth = 2;
    g.strokeRect(6, 6, w - 12, h - 12);
    for (let k = 0; k < 4; k++) g.fillRect(16, 16 + k * 8, 60 - k * 8, 3);
    g.strokeRect(110, 70, 34, 28); g.fillRect(118, 80, 18, 4); g.fillRect(16, 92, 80, 4);
  }));
  // Painted backdrop and embroidered valance of the shrine.
  decals.shrine = atlas.draw(256, 160, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h * 0.6, 5, w / 2, h / 2, w * 0.6); gr.addColorStop(0, '#e8a040'); gr.addColorStop(0.5, '#a8301a'); gr.addColorStop(1, '#5a140c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e0b050'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16);
    g.beginPath(); g.arc(w / 2, 84, 46, 0, 7); g.stroke();
    g.fillStyle = '#f0c860'; fitText(g, '大伯公', w / 2, 28, 120, 24, CJK, 800);
    for (const x of [30, w - 30]) '福德正神'.split('').forEach((c, i) => fitText(g, c, x, 36 + i * 30, 24, 22, CJK, 700));
  });
  decals.valance = atlas.draw(384, 64, (g, w, h) => {
    g.fillStyle = '#a81c16'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8a840'; g.fillRect(0, 4, w, 4); g.fillRect(0, h - 12, w, 4);
    for (let x = 0; x < w; x += 6) g.fillRect(x, h - 8, 3, 8);
    fitText(g, '合境平安', w / 2, 30, 200, 30, CJK, 800);
    for (const x of [50, w - 50]) { g.strokeStyle = '#d8a840'; g.lineWidth = 3; g.beginPath(); g.arc(x, 30, 14, 0, 7); g.stroke(); }
  });
  for (const s of stalls) {
    const h = heads.get(s.n)!, o = own.get(s.n);
    out.set(s.n, { head: h.head, arch: h.arch, color: parseInt(h.pal[0].slice(1), 16), menu: o?.menu ?? null, side: o?.side ?? null, board: o?.board ?? null, banner: o?.banner ?? null });
  }
  return { signs: out, decals, texture: atlas.texture(aniso), atlas };
}
