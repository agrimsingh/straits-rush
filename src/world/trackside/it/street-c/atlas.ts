// Printed matter for the roadside: sponsor boards, stall fascias, menus and street signs. Every brand is invented.
import * as THREE from 'three';
import { GAME_TITLE } from '../../../../core/brand';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';
import type { Kit } from '../../../lookdev/stretch/dress/material';

type Ctx = CanvasRenderingContext2D;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const W = 2048, H = 1536;

const BOARDS: [string, string, string, string][] = [
  ['TIDEWELL', '#1d2f5c', '#e2e0d8', 'MARINE SUPPLY'],
  ['KOPI KAKI', '#5a3420', '#e6d6b8', 'ROASTED DAILY'],
  ['SQUALL', '#d8d6ce', '#1c3a5a', 'TYRES'],
  ['NINEKNOT', '#8a2424', '#e6e2d8', 'RIGGING'],
  ['PALMWRIGHT', '#1f4c38', '#e2e0d4', 'TOOLS'],
  ['OLLA', '#c79a2c', '#22242a', 'ENERGY'],
];
const STALLS: [string, string, string][] = [
  ['SATAY CORNER', '#7a2a20', '#efe4cc'], ['ICED KOPI', '#2c4a5e', '#eeeae0'], ['SUGAR CANE', '#3c5a2c', '#f0ead8'],
  ['FAN MERCH', '#1d2f5c', '#e8e6e0'], ['ROTI PRATA', '#a86a22', '#fbf2dc'], ['INFO POINT', '#2a2c30', '#e8c050'],
];

function text(g: Ctx, t: string, x: number, y: number, px: number, col: string, max: number, weight = '700') {
  g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, max);
}
const rect = (g: Ctx, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

function weather(g: Ctx, w: number, h: number, r: Rng, k = 0.3) {
  const a = g.createLinearGradient(0, 0, 0, h);
  a.addColorStop(0, 'rgba(0,0,0,0.18)'); a.addColorStop(0.12, 'rgba(0,0,0,0)'); a.addColorStop(0.65, 'rgba(50,42,34,0)'); a.addColorStop(1, `rgba(50,42,34,${k})`);
  g.fillStyle = a; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${r.p(0.5) ? '255,255,255' : '30,25,20'},${r.r(0.02, 0.07)})`; g.fillRect(r.r(0, w), r.r(0, h), r.r(10, 90), r.r(1, 4)); }
}

function arrows(g: Ctx, w: number, h: number, n: number, left: boolean, bg: string, fg: string) {
  rect(g, bg, 0, 0, w, h); g.save();
  if (left) { g.translate(w, 0); g.scale(-1, 1); }
  g.fillStyle = fg;
  const p = (w - 30) / n, m = h * 0.13;
  for (let i = 0; i < n; i++) {
    const x = 15 + i * p, t = p * 0.36, d = p * 0.52;
    g.beginPath(); g.moveTo(x, m); g.lineTo(x + t, m); g.lineTo(x + t + d, h / 2); g.lineTo(x + t, h - m); g.lineTo(x, h - m); g.lineTo(x + d, h / 2); g.fill();
  }
  g.restore();
}

/** Replaces the kit's atlas with this layer's own, keeping a few shared cells for goods and menus. */
export function ownAtlas(kit: Kit, title: string, streets: string[]) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(31);
  rect(g, '#4a4a48', 0, 0, W, H);
  let cx = 0, cy = 0, rowH = 0;
  const cell = (k: string, w: number, h: number, draw: (w: number, h: number) => void) => {
    if (cx + w > W) { cx = 0; cy += rowH; rowH = 0; }
    g.save(); g.translate(cx, cy); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(w, h); g.restore();
    (rects[k] ??= []).push([(cx + 3) / W, 1 - (cy + h - 3) / H, (cx + w - 3) / W, 1 - (cy + 3) / H]);
    cx += w; rowH = Math.max(rowH, h);
  };
  const src = kit.atlas.image as ImageBitmap, old = kit.rects;
  const copy = (k: string, i: number, w: number, h: number) => cell(k, w, h, () => {
    const q = old[k]?.[i]; if (!q) return;
    // The shared bitmap is stored bottom row first.
    g.translate(0, h); g.scale(1, -1);
    g.drawImage(src, q[0] * src.width, q[1] * src.height, (q[2] - q[0]) * src.width, (q[3] - q[1]) * src.height, 0, 0, w, h);
  });

  BOARDS.forEach(([name, bg, fg, tag], i) => cell('board', 512, 128, (w, h) => {
    rect(g, bg, 0, 0, w, h);
    g.fillStyle = fg; g.globalAlpha = 0.8; g.fillRect(0, h - 12, w, 4); g.globalAlpha = 1;
    if (i % 3 === 0) { g.beginPath(); g.arc(70, 60, 30, 0, 7); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(80, 54, 22, 0, 7); g.fill(); }
    else if (i % 3 === 1) for (let k = 0; k < 2; k++) { g.beginPath(); g.moveTo(40 + k * 26, 92); g.lineTo(70 + k * 26, 30); g.lineTo(86 + k * 26, 30); g.lineTo(56 + k * 26, 92); g.fill(); }
    const x = i % 3 === 2 ? w / 2 : w / 2 + 40;
    text(g, name, x, 54, 64, fg, w - 170, 'italic 800'); text(g, tag, x, 98, 18, fg, w - 200, '600');
    weather(g, w, h, r);
  }));
  cell('chevL', 512, 128, (w, h) => { arrows(g, w, h, 3, true, '#c9a024', '#1c1c1c'); weather(g, w, h, r, 0.15); });
  cell('chevR', 512, 128, (w, h) => { arrows(g, w, h, 3, false, '#c9a024', '#1c1c1c'); weather(g, w, h, r, 0.15); });
  STALLS.forEach(([name, bg, fg]) => cell('stall', 512, 96, (w, h) => {
    rect(g, bg, 0, 0, w, h); rect(g, fg, 0, h - 10, w, 3); rect(g, fg, 0, 7, w, 3);
    text(g, name, w / 2, h / 2 + 2, 56, fg, w - 60, '800'); weather(g, w, h, r, 0.15);
  }));
  for (const [k, i] of [['goods', 0], ['goods', 2], ['goods', 4], ['goods', 5], ['goods', 6], ['goods', 7]] as const) copy(k, i, 384, 96);
  streets.slice(0, 4).forEach((s) => cell('name', 384, 80, (w, h) => {
    rect(g, '#1f5a3e', 0, 0, w, h); g.strokeStyle = '#dcdcd6'; g.lineWidth = 4; g.strokeRect(7, 7, w - 14, h - 14); text(g, s, w / 2, h / 2 + 2, 42, '#e4e4de', w - 40, '600');
  }));
  cell('bus', 512, 64, (w, h) => { rect(g, '#c4621e', 0, 0, w, h); rect(g, '#2c3034', 0, 0, 330, h); text(g, streets[0] ?? '', 165, 33, 30, '#e6e6e0', 300, '600'); text(g, '05029', 420, 34, 38, '#f4f0e8', 160); });
  cell('link', 512, 64, (w, h) => { rect(g, '#2a3a34', 0, 0, w, h); rect(g, '#3a8a5a', 0, h - 8, w, 8); text(g, '↑  MRT Station    Bus Stop', w / 2, 30, 32, '#e6e6e0', w - 50, '600'); });
  cell('totem', 512, 128, (w, h) => { rect(g, '#2c3034', 0, 0, w, h); rect(g, '#d8b030', 0, 0, 14, h); text(g, '←  Promenade', w / 2, 40, 36, '#e0e0da', w - 60, '600'); text(g, 'MRT Station  →', w / 2, 90, 36, '#e0e0da', w - 60, '600'); });

  [['#1d2f5c', '#e6e4dc'], ['#8a2424', '#e6e4dc'], ['#d6d4cc', '#1d2f5c'], ['#1f4c38', '#e6e4dc']].forEach(([bg, fg], i) => cell('flag', 112, 336, (w, h) => {
    rect(g, bg!, 0, 0, w, h); rect(g, fg!, 0, h - 50, w, 10); rect(g, fg!, 0, h - 30, w, 6);
    g.save(); g.translate(w / 2, h / 2 - 26); g.rotate(-Math.PI / 2); text(g, (i % 2 ? title : GAME_TITLE).toUpperCase(), 0, 0, 46, fg!, h - 100, 'italic 800'); g.restore();
  }));
  for (const i of [0, 1, 2, 3]) copy('menu', i, 160, 240);
  copy('fridge', 0, 160, 264);
  cell('poster', 200, 300, (w, h) => {
    const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#3a5a78'); a.addColorStop(0.6, '#c89a6a'); a.addColorStop(1, '#4a3a30'); g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(250,230,190,0.85)'; g.beginPath(); g.arc(120, 130, 40, 0, 7); g.fill();
    g.fillStyle = '#2a3038'; for (let i = 0; i < 9; i++) { const hh = r.r(30, 110); g.fillRect(i * 23, 200 - hh, 20, hh + 100); }
    text(g, 'CITY', w / 2, 236, 40, '#f0ece4', 170, '800'); text(g, 'AFTER HOURS', w / 2, 272, 22, '#f0ece4', 170, '600');
  });
  cell('poster', 200, 300, (w, h) => {
    rect(g, '#d8ccb4', 0, 0, w, h); g.fillStyle = '#6a3a24'; g.beginPath(); g.ellipse(100, 150, 60, 70, 0, 0, 7); g.fill();
    g.fillStyle = '#efe6d4'; g.beginPath(); g.ellipse(100, 120, 44, 16, 0, 0, 7); g.fill();
    text(g, 'KOPI KAKI', w / 2, 44, 34, '#4a2a1a', 170, '800'); text(g, 'since dawn', w / 2, 262, 24, '#4a2a1a', 170, 'italic 600');
  });
  cell('timetable', 160, 240, (w, h) => {
    rect(g, '#dcdcd6', 0, 0, w, h); rect(g, '#c4621e', 0, 0, w, 30);
    for (let i = 0; i < 7; i++) { rect(g, i % 2 ? '#3a6a4a' : '#7a3a8a', 12, 42 + i * 27, 40, 20); rect(g, '#666', 60, 46 + i * 27, 84, 5); rect(g, '#888', 60, 55 + i * 27, 56, 4); }
  });
  cell('map', 200, 240, (w, h) => {
    rect(g, '#d4d2c8', 0, 0, w, h); rect(g, '#7aa0b8', 0, 120, w, 30); rect(g, '#9ab08a', 20, 20, 70, 70);
    g.strokeStyle = '#f4f4f0'; g.lineWidth = 7; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(r.r(0, w), 0); g.lineTo(r.r(0, w), h); g.stroke(); g.beginPath(); g.moveTo(0, r.r(0, h)); g.lineTo(w, r.r(0, h)); g.stroke(); }
    g.fillStyle = '#b02a20'; g.beginPath(); g.arc(100, 100, 8, 0, 7); g.fill();
  });
  cell('cabinet', 256, 256, (w, h) => {
    rect(g, '#8a8e86', 0, 0, w, h); g.strokeStyle = '#4a4c48'; g.lineWidth = 4; g.strokeRect(14, 14, 110, h - 28); g.strokeRect(132, 14, 110, h - 28);
    for (let i = 0; i < 6; i++) { rect(g, '#555852', 36, 40 + i * 12, 66, 5); rect(g, '#555852', 154, 40 + i * 12, 66, 5); }
    g.fillStyle = '#c8a030'; g.beginPath(); g.moveTo(186, 130); g.lineTo(210, 172); g.lineTo(162, 172); g.fill();
    rect(g, '#2a2a2a', 108, 130, 8, 30); weather(g, w, h, r, 0.5);
  });
  cell('marshal', 128, 128, (w, h) => { rect(g, '#dcdcd6', 0, 0, w, h); rect(g, '#c05c1c', 0, 0, w, 40); text(g, 'MARSHAL', w / 2, 22, 22, '#f0f0ea', w - 14); text(g, '07', w / 2, 86, 60, '#222', w - 20); });
  cell('brake', 128, 128, (w, h) => { rect(g, '#d8d8d2', 0, 0, w, h); text(g, '50', w / 2, 66, 72, '#1e1e1e', w - 16, '900'); });
  cell('brake', 128, 128, (w, h) => { rect(g, '#d8d8d2', 0, 0, w, h); text(g, '100', w / 2, 66, 64, '#1e1e1e', w - 16, '900'); });
  cell('keep', 128, 128, (w) => {
    rect(g, '#1f4a90', 0, 0, w, w); g.fillStyle = '#e6e6e0'; g.save(); g.translate(64, 64); g.rotate(Math.PI / 4);
    g.fillRect(-9, -40, 18, 50); g.beginPath(); g.moveTo(-28, 6); g.lineTo(28, 6); g.lineTo(0, 42); g.fill(); g.restore();
  });
  cell('stop', 128, 128, (w) => { rect(g, '#a02820', 0, 0, w, w); rect(g, '#e6e6e0', 22, 54, 84, 20); });
  copy('cardboard', 0, 128, 100); copy('crate', 0, 144, 100);
  for (const i of [0, 1, 2, 3]) copy('dish', i, 160, 120);

  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  kit.atlas.dispose(); src.close?.();
  kit.atlas = t; kit.rects = rects;
  const drop = kit.dispose.bind(kit); kit.dispose = () => { drop(); t.dispose(); };
}
