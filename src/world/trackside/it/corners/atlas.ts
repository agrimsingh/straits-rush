// Printed boards, corner arrows and scrim for the corner set pieces, drawn at load. Every name is invented.
import * as THREE from 'three';
import { GAME_TITLE } from '../../../../core/brand';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';

type C = CanvasRenderingContext2D;
const W = 2048, H = 2048;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

export interface Brand { name: string; sub: string; bg: string; fg: string; ac: string; ink: number }
export const BRANDS: Brand[] = [
  { name: 'TIDEWELL', sub: 'MARINE SUPPLY', bg: '#2c3f66', fg: '#dcdad2', ac: '#b8964e', ink: 0x2c3f66 },
  { name: 'NINEKNOT', sub: 'ROPE AND RIGGING', bg: '#7e3430', fg: '#dcd8d0', ac: '#c8c2b8', ink: 0x7e3430 },
  { name: 'SQUALL', sub: 'TYRES', bg: '#b09a5a', fg: '#24262a', ac: '#34363a', ink: 0xa08c56 },
  { name: 'PALMWRIGHT', sub: 'TOOLS', bg: '#33584a', fg: '#d8d8d0', ac: '#b4a46a', ink: 0x33584a },
  { name: 'TEKTALA', sub: 'TIMING', bg: '#c8c7c0', fg: '#2a3450', ac: '#8a3a34', ink: 0x9a9a94 },
  { name: 'SAMPAN AIR', sub: 'FLY THE STRAITS', bg: '#3a6068', fg: '#dcdcd4', ac: '#b8a868', ink: 0x3a6068 },
  { name: 'OLLA FUEL', sub: 'CHARGE AHEAD', bg: '#23262c', fg: '#e8e8e4', ac: '#a8683a', ink: 0x2a2d33 },
  { name: 'KOPI CORNER', sub: 'ROASTED SINCE DAWN', bg: '#7c5238', fg: '#dcd4c6', ac: '#3a2a20', ink: 0x7c5238 },
];

function text(c: C, s: string, x: number, y: number, px: number, col: string, max: number, o: { w?: number; it?: boolean; sp?: number } = {}) {
  c.font = `${o.it ? 'italic ' : ''}${o.w ?? 900} ${px}px ${FONT}`;
  c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
  const k = c as C & { letterSpacing: string };
  k.letterSpacing = `${o.sp ?? 0}px`; c.fillText(s, x, y, max); k.letterSpacing = '0px';
}
const fill = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const poly = (c: C, col: string, p: number[]) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.fill(); };

function mark(c: C, i: number, x: number, y: number, r: number, col: string) {
  c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.26; c.beginPath();
  switch (i % 8) {
    case 0: for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(x - r, y + k * r * 0.6); c.bezierCurveTo(x - r / 3, y + k * r * 0.6 - r * 0.6, x + r / 3, y + k * r * 0.6 + r * 0.6, x + r, y + k * r * 0.6); c.stroke(); } break;
    case 1: c.arc(x - r * 0.35, y, r * 0.55, 0, 7); c.moveTo(x + r * 0.9, y); c.arc(x + r * 0.35, y, r * 0.55, 0, 7); c.stroke(); break;
    case 2: c.lineWidth = r * 0.45; c.arc(x, y, r * 0.75, 0, 7); c.stroke(); c.beginPath(); c.arc(x, y, r * 0.25, 0, 7); c.fill(); break;
    case 3: for (let k = 0; k < 5; k++) { const a = -2.8 + k * 0.62; c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.55, y + r * 0.3 + Math.sin(a) * r * 0.55, r * 0.55, r * 0.18, a, 0, 7); c.fill(); } break;
    case 4: c.arc(x, y, r * 0.85, 0, 7); c.stroke(); c.beginPath(); c.moveTo(x, y - r * 0.5); c.lineTo(x, y); c.lineTo(x + r * 0.4, y + r * 0.25); c.stroke(); break;
    case 5: poly(c, col, [x - r, y + r * 0.3, x + r, y - r * 0.8, x + r * 0.2, y + r * 0.2, x + r * 0.3, y + r * 0.8, x - r * 0.1, y + r * 0.4]); break;
    case 6: c.moveTo(x, y - r); c.bezierCurveTo(x + r * 1.2, y + r * 0.2, x + r * 0.6, y + r, x, y + r); c.bezierCurveTo(x - r * 0.6, y + r, x - r * 1.2, y + r * 0.2, x, y - r); c.fill(); break;
    default: c.fillRect(x - r * 0.7, y - r * 0.4, r * 1.1, r * 1.2); c.beginPath(); c.arc(x + r * 0.45, y + r * 0.15, r * 0.32, -1.6, 1.6); c.stroke();
  }
}

/** Creases, rain streaks, road grime and eyelets of stretched vinyl. */
function wear(c: C, w: number, h: number, R: Rng, k = 1, eyes = true) {
  for (let i = 0; i < 22 * k; i++) {
    const x = R.r(0, w), y = R.r(0, h), l = R.r(30, 130), a = R.r(-0.7, 0.7);
    c.strokeStyle = R.p(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)'; c.lineWidth = R.r(2, 6);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  for (let i = 0; i < 34 * k; i++) {
    const l = R.r(h * 0.1, h * 0.55), g = c.createLinearGradient(0, 0, 0, l);
    g.addColorStop(0, 'rgba(20,16,10,0.14)'); g.addColorStop(1, 'rgba(20,16,10,0)'); c.fillStyle = g; c.fillRect(R.r(0, w), 0, R.r(2, 8), l);
  }
  const g = c.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, 'rgba(34,28,22,0)'); g.addColorStop(1, `rgba(34,28,22,${0.26 * Math.min(1.6, k)})`);
  c.fillStyle = g; c.fillRect(0, h * 0.55, w, h * 0.45);
  c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
  if (eyes) { c.fillStyle = 'rgba(190,190,190,0.75)'; for (let x = 16; x < w; x += 64) for (const y of [9, h - 9]) { c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); } }
}

function arrows(c: C, w: number, h: number, n: number, dir: number, bg: string, fg: string) {
  fill(c, bg, 0, 0, w, h);
  c.save(); if (dir < 0) { c.translate(w, 0); c.scale(-1, 1); }
  const m = h * 0.12, p = (w - 30) / n, t = Math.min(p * 0.4, h * 0.42), d = Math.min(p - t - 6, h * 0.5);
  for (let i = 0; i < n; i++) { const x = 15 + i * p + (p - t - d) / 2; poly(c, fg, [x, m, x + t, m, x + t + d, h / 2, x + t, h - m, x, h - m, x + d, h / 2]); }
  c.restore();
}

export function paintAtlas(title: string, turns: number[]) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, R = new Rng(2026), rects: Record<string, Rect> = {};
  fill(c, '#555', 0, 0, W, H);
  const cell = (k: string, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    rects[k] = [(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H];
  };
  // 4:1 boards.
  BRANDS.forEach((b, i) => cell('b' + i, (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, (w, h) => {
    fill(c, b.bg, 0, 0, w, h);
    if (i % 2) poly(c, 'rgba(0,0,0,0.16)', [w * 0.8, 0, w, 0, w, h, w * 0.72, h]);
    fill(c, b.ac, 0, h - 14, w, 6);
    mark(c, i, 66, 60, 32, b.ac);
    text(c, b.name, 296, 52, 64, b.fg, 350, { it: i % 2 === 1, sp: 1 });
    text(c, b.sub, 296, 94, 18, b.fg, 340, { w: 700, sp: 5 });
    wear(c, w, h, R);
  }));
  cell('chevL', 0, 256, 512, 128, (w, h) => { arrows(c, w, h, 4, -1, '#7e2e28', '#d8d4cc'); wear(c, w, h, R, 0.7); });
  cell('chevR', 512, 256, 512, 128, (w, h) => { arrows(c, w, h, 4, 1, '#7e2e28', '#d8d4cc'); wear(c, w, h, R, 0.7); });
  cell('amberL', 1024, 256, 512, 128, (w, h) => { arrows(c, w, h, 4, -1, '#222326', '#b89a48'); wear(c, w, h, R, 0.7); });
  cell('amberR', 1536, 256, 512, 128, (w, h) => { arrows(c, w, h, 4, 1, '#222326', '#b89a48'); wear(c, w, h, R, 0.7); });
  // 8:1 banners.
  const banner = (k: string, i: number, bg: string, fg: string, ac: string, s: string, m: number) => cell(k, (i % 2) * 1024, 384 + Math.floor(i / 2) * 128, 1024, 128, (w, h) => {
    fill(c, bg, 0, 0, w, h); fill(c, ac, 0, h - 14, w, 7);
    for (const x of [70, w - 70]) mark(c, m, x, 60, 34, ac);
    for (const x of [130, w - 170]) for (let q = 0; q < 2; q++) poly(c, ac, [x + q * 22 + 10, 24, x + q * 22 + 22, 24, x + q * 22 + 10, 100, x + q * 22 - 2, 100]);
    text(c, s, w / 2, 62, 78, fg, 640, { it: true, sp: 4 });
    wear(c, w, h, R, 1.3);
  });
  banner('g0', 0, '#2a3654', '#dcdad4', '#a8683a', GAME_TITLE.toUpperCase(), 5);
  banner('g1', 1, '#2c2f34', '#dcdad4', '#b8964e', title.toUpperCase(), 0);
  banner('g2', 2, '#7e3430', '#dcd8d0', '#c8c2b8', 'NINEKNOT RIGGING', 1);
  banner('g3', 3, '#33584a', '#d8d8d0', '#b4a46a', 'PALMWRIGHT TOOLS', 3);
  // 2:1 hoardings.
  [0, 1, 2, 4, 5, 6, 3, 7].forEach((b, i) => cell('h' + i, (i % 4) * 512, 640 + Math.floor(i / 4) * 256, 512, 256, (w, h) => {
    const B = BRANDS[b]!;
    fill(c, B.bg, 0, 0, w, h);
    poly(c, 'rgba(0,0,0,0.18)', [0, h, 0, h * 0.78, w, h * 0.6, w, h]);
    poly(c, B.ac, [0, h * 0.78, w, h * 0.6, w, h * 0.64, 0, h * 0.82]);
    mark(c, b, 92, 92, 50, B.ac);
    text(c, B.name, 318, 96, 84, B.fg, 320, { it: b % 2 === 1 });
    text(c, B.sub, w / 2, 222, 26, B.fg, 440, { w: 700, sp: 8 });
    wear(c, w, h, R, 1.2);
  }));
  // Tall scrims.
  [0, 1, 3, 2, 6, 5].forEach((b, i) => cell('f' + i, i * 128, 1152, 128, 384, (w, h) => {
    const B = BRANDS[b]!; fill(c, B.bg, 0, 0, w, h); mark(c, b, w / 2, 62, 34, B.ac);
    c.save(); c.translate(w / 2, 240); c.rotate(-Math.PI / 2); text(c, B.name, 0, 0, 60, B.fg, 250, { it: b % 2 === 1 }); c.restore();
    wear(c, w, h, R, 0.6);
  }));
  // Turn numbers and plates.
  const plate = (k: string, i: number, bg: string, fg: string, a: string, b: string) => cell(k, 768 + (i % 5) * 256, 1152 + Math.floor(i / 5) * 192, 256, 192, (w, h) => {
    fill(c, bg, 0, 0, w, h); c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(12, 12, w - 24, h - 24);
    text(c, a, w / 2, 82, 100, fg, 210); text(c, b, w / 2, 152, 28, fg, 210, { w: 700, sp: 3 });
    wear(c, w, h, R, 0.5, false);
  });
  for (let i = 0; i < 5; i++) plate('t' + i, i, '#e2e0d8', '#1a1c20', String(turns[i] ?? i + 1), 'TURN');
  plate('tv', 5, '#1c1e22', '#e8e8e4', 'TV', 'CAMERA');
  plate('mp', 6, '#9a5c34', '#f0ece4', 'MP', 'MARSHAL');
  plate('fire', 7, '#7e3430', '#f0ece4', 'FIRE', 'POINT');
  plate('deck', 8, '#2c3f66', '#ecebe4', 'A', 'VIEWING DECK');
  plate('time', 9, '#14161a', '#e8a030', '1:04.2', 'SECTOR');
  // Conveyor belting and plain scrim.
  [['belt0', '#7a3a34'], ['belt1', '#b8b8b2'], ['belt2', '#3c4c6c'], ['belt3', '#2a2b2d']].forEach(([k, col], i) => cell(k!, i * 512, 1536, 512, 128, (w, h) => {
    fill(c, col!, 0, 0, w, h);
    for (let x = 0; x < w; x += 85) { const g = c.createLinearGradient(x, 0, x + 85, 0); g.addColorStop(0, 'rgba(0,0,0,0.22)'); g.addColorStop(0.5, 'rgba(255,255,255,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0.22)'); c.fillStyle = g; c.fillRect(x, 0, 85, h); fill(c, 'rgba(20,20,20,0.7)', x + 40, 22, 6, 6); fill(c, 'rgba(20,20,20,0.7)', x + 40, 100, 6, 6); }
    for (let q = 0; q < 18; q++) fill(c, 'rgba(15,15,15,0.18)', R.r(0, w), R.r(40, 110), R.r(30, 140), R.r(3, 10));
    wear(c, w, h, R, 1.6, false);
  }));
  [['scrim0', '#2c3036'], ['scrim1', '#343c4c'], ['scrim2', '#4a4e52'], ['scrim3', '#a8a8a2']].forEach(([k, col], i) => cell(k!, i * 512, 1664, 512, 128, (w, h) => {
    fill(c, col!, 0, 0, w, h);
    for (let x = 0; x < w; x += 4) fill(c, 'rgba(0,0,0,0.10)', x, 0, 2, h);
    for (let x = 0; x < w; x += 128) fill(c, 'rgba(0,0,0,0.25)', x, 0, 4, h);
    wear(c, w, h, R, 1.2);
  }));
  cell('decking', 0, 1792, 512, 256, (w, h) => {
    fill(c, '#6e7276', 0, 0, w, h);
    for (let y = 0; y < h; y += 32) { fill(c, 'rgba(0,0,0,0.3)', 0, y, w, 3); for (let x = 8; x < w; x += 16) fill(c, 'rgba(0,0,0,0.25)', x, y + 10, 8, 4); }
    wear(c, w, h, R, 1, false);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return { t, rects };
}
