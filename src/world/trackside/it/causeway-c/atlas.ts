// Printed matter for the event compounds: team liveries, boards, timing screens and stall signs.
// Every name is invented. Drawn once into a canvas, so nothing is fetched.
import * as THREE from 'three';
import { paintedOnce } from '../../../../perf/mem/gputex/once';
import { GAME_TITLE } from '../../../../core/brand';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';

export interface Team { name: string; tag: string; base: number; trim: number; ink: number; num: number }
export const TEAMS: Team[] = [
  { name: 'TIDEWELL', tag: 'MARINE RACING', base: 0x1d4f7a, trim: 0xd8dde0, ink: 0xf0f0ec, num: 7 },
  { name: 'OLLA', tag: 'FUEL MOTORSPORT', base: 0x9a2a22, trim: 0x1e2024, ink: 0xf2efe8, num: 12 },
  { name: 'TEKTALA', tag: 'RACING', base: 0xc9ccce, trim: 0x1f6f6a, ink: 0x1c2226, num: 21 },
  { name: 'BANDEKO', tag: 'COMPETITION', base: 0x26292e, trim: 0xc8922a, ink: 0xe8e6e0, num: 4 },
  { name: 'PALMWRIGHT', tag: 'MOTORWORKS', base: 0x2c5a3c, trim: 0xd6c9a0, ink: 0xf0ece0, num: 33 },
  { name: 'SQUALL', tag: 'TYRES', base: 0xc49a2c, trim: 0x23262b, ink: 0x1c1d20, num: 18 },
];
const SPONSORS: [string, string, string, string][] = [
  ['NINEKNOT', '#1f3f6e', '#eeeeea', '#c8452e'], ['LUMIRAH', '#e6e4de', '#1d2a3a', '#2f8a8a'], ['SAMPAN AIR', '#7e2430', '#f1ece2', '#d9a441'],
  ['ROCHOR WORKS', '#23262a', '#e8e8e4', '#4f9a5a'], ['CHARGE AHEAD', '#d9a42a', '#1c1d20', '#f2efe6'], ['SELAT TELECOM', '#2a6a58', '#f0f0ea', '#e0d8c0'],
];
const STALLS: [string, string, string][] = [
  ['SATAY CORNER', '#8a2c20', '#f4e6c8'], ['KOPI & TEH', '#2f4a3a', '#f0e6d0'], ['MERCHANDISE', '#1f3558', '#f0f0ec'], ['ICE KACHANG', '#a8506a', '#fbf0f0'],
  ['LAKSA BAR', '#b0602a', '#fbf0dc'], ['COLD DRINKS', '#24607a', '#f0f4f4'],
];

const N = 2048, NH = 4096;
/** Weathered surfaces composed from CC0 scans, laid under the printed matter. */
export const WEAR = 'tracks/it-causeway-c/wear.webp';
const WEAR_CELLS: [string, number, number, number, number][] = [
  ...[0, 1, 2, 3].map((i): [string, number, number, number, number] => ['bay', i * 512, 0, 512, 512]),
  ...[0, 1, 2, 3].map((i): [string, number, number, number, number] => ['plate', i * 512, 512, 512, 512]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, number, number, number, number] => ['clad', (i % 3) * 680, 1024 + Math.floor(i / 3) * 384, 680, 384]),
  ...[0, 1, 2, 3].map((i): [string, number, number, number, number] => ['skirt', i * 512, 1792, 512, 256]),
];
type Draw = (c: CanvasRenderingContext2D, w: number, h: number, r: Rng) => void;
interface Cell { rect: Rect; x: number; y: number; w: number; h: number; draw: Draw }

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const FONT = '"Helvetica Neue", "Arial", sans-serif';
const fill = (c: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const poly = (c: CanvasRenderingContext2D, col: string, p: number[]) => { c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.fill(); };
function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, col: string, o: { w?: number; it?: boolean; al?: CanvasTextAlign; f?: string } = {}) {
  c.font = `${o.it ? 'italic ' : ''}${o.w ?? 800} ${size}px ${o.f ?? FONT}`;
  c.textAlign = o.al ?? 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y, maxW);
}
/** Road grime rising from the bottom edge and faint streaks. */
function grime(c: CanvasRenderingContext2D, w: number, h: number, r: Rng, k = 1) {
  const g = c.createLinearGradient(0, h, 0, h * 0.55); g.addColorStop(0, `rgba(40,34,28,${0.32 * k})`); g.addColorStop(1, 'rgba(40,34,28,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) fill(c, `rgba(30,28,25,${r.r(0.02, 0.07) * k})`, r.r(0, w), 0, r.r(2, 10), r.r(h * 0.2, h));
}
function mark(c: CanvasRenderingContext2D, x: number, y: number, s: number, col: string, k: number) {
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = s * 0.22;
  if (k % 3 === 0) for (let i = -1; i <= 1; i++) poly(c, col, [x - s * 0.5 + i * s * 0.5, y + s * 0.6, x - s * 0.2 + i * s * 0.5, y + s * 0.6, x + s * 0.2 + i * s * 0.5, y - s * 0.6, x - s * 0.1 + i * s * 0.5, y - s * 0.6]);
  else if (k % 3 === 1) { c.beginPath(); c.arc(x, y, s * 0.55, 0, 7); c.stroke(); poly(c, col, [x - s * 0.3, y + s * 0.25, x, y - s * 0.35, x + s * 0.3, y + s * 0.25]); }
  else { poly(c, col, [x, y - s * 0.7, x + s * 0.7, y, x, y + s * 0.7, x - s * 0.7, y]); }
}

function cells(): Record<string, Cell[]> {
  const out: Record<string, Cell[]> = {};
  let cx = 0, cy = 0, row = 0;
  const list: [string, number, number, Draw][] = [];
  const add = (g: string, w: number, h: number, draw: Draw) => { list.push([g, w, h, draw]); };
  // Trailer side, 4:1.
  TEAMS.forEach((t, k) => add('livery', 1024, 256, (c, w, h, r) => {
    const b = hex(t.base), tr = hex(t.trim), ink = hex(t.ink);
    fill(c, b, 0, 0, w, h);
    poly(c, tr, [0, h, 0, h * 0.72, w * 0.62, h * 0.72, w * 0.8, 0, w, 0, w, h]);
    poly(c, ink, [0, h * 0.7, 0, h * 0.67, w * 0.605, h * 0.67, w * 0.775, 0, w * 0.79, 0, w * 0.615, h * 0.7]);
    mark(c, 90, h * 0.36, 46, ink, k);
    text(c, t.name, 150, h * 0.33, 470, 104, ink, { it: true, al: 'left', w: 900 });
    text(c, t.tag, 154, h * 0.58, 420, 26, ink, { al: 'left', w: 600 });
    text(c, String(t.num), w * 0.895, h * 0.45, 170, 150, b, { it: true, w: 900 });
    for (let i = 0; i < 9; i++) { const s = SPONSORS[(i + k) % 6]!; fill(c, s[1], 40 + i * 62, h * 0.8, 54, 24); text(c, s[0].split(' ')[0]!, 67 + i * 62, h * 0.8 + 12, 48, 12, s[2]); }
    for (let x = 128; x < w; x += 128) fill(c, 'rgba(0,0,0,0.13)', x, 0, 2, h);
    grime(c, w, h, r);
  }));
  // Workshop back wall, 2:1.
  TEAMS.forEach((t, k) => add('garage', 512, 256, (c, w, h, r) => {
    fill(c, '#c8c8c4', 0, 0, w, h);
    fill(c, hex(t.base), 0, 0, w, 58); fill(c, hex(t.trim), 0, 58, w, 6);
    text(c, t.name, w / 2, 31, 300, 40, hex(t.ink), { it: true, w: 900 });
    for (let i = 0; i < 6; i++) {
      const x = 8 + i * 84;
      fill(c, i % 2 ? '#3a3e44' : hex(t.base), x, 150, 78, 100);
      fill(c, '#8c9094', x - 2, 144, 82, 8);
      for (let y = 160; y < 246; y += 14) { fill(c, 'rgba(0,0,0,0.35)', x + 4, y, 70, 2); fill(c, '#b8bcc0', x + 24, y + 5, 30, 3); }
      if ((i + k) % 3 === 0) { fill(c, '#15181c', x + 8, 84, 62, 42); for (let q = 0; q < 5; q++) fill(c, ['#5aa0d8', '#d8b050', '#70b080'][q % 3]!, x + 14, 90 + q * 7, r.r(15, 48), 3); }
      else if ((i + k) % 3 === 1) { fill(c, '#9a9ea2', x + 4, 78, 70, 60); for (let q = 0; q < 9; q++) fill(c, q % 2 ? '#2a2c30' : '#a83a2a', x + 10 + q * 7, 86 + r.r(0, 8), 4, r.r(18, 40)); }
      else { fill(c, '#6a6e72', x + 4, 110, 70, 4); for (let q = 0; q < 3; q++) { c.fillStyle = [hex(t.base), '#e8e8e4', hex(t.trim)][q]!; c.beginPath(); c.arc(x + 16 + q * 23, 100, 10, 0, 7); c.fill(); fill(c, '#20242a', x + 10 + q * 23, 97, 12, 5); } }
    }
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.3)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  }));
  // Stall back walls, 2:1.
  STALLS.forEach(([name, bg, fg], k) => add('stall', 512, 256, (c, w, h, r) => {
    fill(c, '#bdb6aa', 0, 0, w, h);
    fill(c, bg, 0, 0, w, 50); text(c, name, w / 2, 27, 380, 34, fg);
    if (k === 2) for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      const x = 36 + i * 62, y = 70 + j * 80, col = hex(TEAMS[(i + j * 2) % 6]!.base);
      poly(c, col, [x - 12, y, x + 12, y, x + 26, y + 16, x + 16, y + 24, x + 15, y + 62, x - 15, y + 62, x - 16, y + 24, x - 26, y + 16]);
      fill(c, 'rgba(255,255,255,0.5)', x - 8, y + 20, 16, 5);
    } else {
      for (let i = 0; i < 4; i++) { fill(c, '#23262a', 20 + i * 122, 64, 110, 70); fill(c, bg, 20 + i * 122, 64, 110, 14); for (let q = 0; q < 5; q++) { fill(c, '#d8d4c8', 28 + i * 122, 86 + q * 9, r.r(40, 66), 3); fill(c, '#d8b050', 108 + i * 122, 86 + q * 9, 14, 3); } }
      for (const y of [180, 230]) { fill(c, '#6e5a48', 0, y, w, 6); for (let x = 10; x < w - 20; x += r.r(14, 26)) fill(c, r.pick(['#a83a2a', '#d8d0c0', '#3a6a8a', '#c89a3a', '#4a7a4a', '#e8e8e8']), x, y - r.r(18, 34), 11, 34); fill(c, '#6e5a48', 0, y, w, 6); }
      fill(c, '#8a8478', 0, 236, w, 20);
    }
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  }));
  // Timing tower, 1:4.
  for (let k = 0; k < 2; k++) add('timing', 192, 768, (c, w, h, r) => {
    fill(c, '#0c0d10', 0, 0, w, h);
    fill(c, '#a8281e', 0, 0, w, 70); text(c, 'LAP', w / 2, 20, 150, 22, '#fff'); text(c, k ? '2 / 3' : '1 / 3', w / 2, 50, 150, 30, '#fff');
    const names = ['TAN', 'LIM', 'RAO', 'NG', 'KOH', 'AZIZ', 'WEE', 'ONG'];
    for (let i = 0; i < 8; i++) {
      const y = 84 + i * 84;
      fill(c, '#1c1e24', 8, y, w - 16, 74);
      text(c, String(i + 1), 32, y + 38, 40, 40, '#f0f0f0');
      fill(c, hex(TEAMS[(i + k * 3) % 6]!.base), 56, y + 10, 10, 54);
      text(c, names[(i + k * 3) % 8]!, 76, y + 26, 100, 30, '#f4f4f0', { al: 'left' });
      text(c, i ? `+${(i * 0.7 + r.r(0, 0.5)).toFixed(2)}` : 'LEADER', 76, y + 56, 100, 20, i ? '#e8b040' : '#70d090', { al: 'left', w: 700 });
    }
  });
  // Tall banners, 1:3.
  for (let k = 0; k < 6; k++) add('banner', 128, 384, (c, w, h, r) => {
    const s = k < 4 ? SPONSORS[k]! : [GAME_TITLE.toUpperCase(), '#1b2c4a', '#f0f0ec', '#d0402c'];
    fill(c, s[1]!, 0, 0, w, h); fill(c, s[3]!, 0, h - 40, w, 14); fill(c, s[3]!, 0, h - 20, w, 6);
    mark(c, w / 2, 56, 34, s[2]!, k);
    c.save(); c.translate(w / 2, 215); c.rotate(-Math.PI / 2); text(c, s[0]!, 0, 0, 230, 50, s[2]!, { w: 900 }); c.restore();
    grime(c, w, h, r, 0.6);
  });
  // Screens, 16:9.
  for (let k = 0; k < 2; k++) add('screen', 512, 288, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, k ? '#3a1418' : '#10284a'); g.addColorStop(1, k ? '#8a2a20' : '#1f5a8a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) poly(c, `rgba(255,255,255,${0.04 + i * 0.015})`, [200 + i * 50, h, 250 + i * 50, h, 400 + i * 50, 0, 350 + i * 50, 0]);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) fill(c, 'rgba(255,255,255,0.8)', i * 32, h - 40 + j * 20, 32, 20);
    text(c, GAME_TITLE.toUpperCase(), w / 2, 110, 440, 70, '#f4f4f0', { it: true, w: 900 });
    text(c, k ? 'FAN ZONE' : 'NIGHT RACE WEEKEND', w / 2, 180, 400, 32, '#f0c060', { w: 700 });
  });
  // Marshal post numbers.
  for (let k = 0; k < 4; k++) add('post', 128, 128, (c, w, h, r) => {
    fill(c, '#e8e6e0', 0, 0, w, h); fill(c, '#c85a1e', 0, 0, w, 34); text(c, 'POST', 64, 18, 100, 24, '#fff'); text(c, String(11 + k * 3), 64, 82, 110, 70, '#1a1a1a', { w: 900 }); grime(c, w, h, r, 0.5);
  });
  // Flight case fronts and crates.
  for (let k = 0; k < 4; k++) add('case', 128, 128, (c, w, h, r) => {
    fill(c, '#232528', 0, 0, w, h); c.strokeStyle = '#a8acb0'; c.lineWidth = 7; c.strokeRect(4, 4, w - 8, h - 8);
    fill(c, '#a8acb0', 0, 44, w, 5);
    for (const x of [30, 98]) { fill(c, '#b8bcc0', x - 9, 38, 18, 18); fill(c, '#55585c', x - 4, 42, 8, 10); }
    fill(c, '#8a8e92', 44, 74, 40, 20); fill(c, '#111', 50, 80, 28, 8);
    fill(c, hex(TEAMS[k]!.base), 14, 16, 40, 16); text(c, String(TEAMS[k]!.num), 100, 24, 30, 16, '#ddd');
    grime(c, w, h, r, 0.6);
  });
  // Cabin window: desk, monitors, ceiling light.
  for (let k = 0; k < 2; k++) add('window', 256, 128, (c, w, h, r) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, k ? '#e8dcc4' : '#dfe4e4'); g.addColorStop(1, k ? '#7a6e5c' : '#6a7074'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    fill(c, '#ffffff', 40, 6, 70, 5); fill(c, '#ffffff', 150, 6, 70, 5);
    fill(c, '#8a8c88', 150, 30, 70, 50); for (let i = 0; i < 6; i++) fill(c, r.pick(['#f4f4f0', '#e8d070', '#e8a0a0']), 156 + (i % 3) * 21, 36 + Math.floor(i / 3) * 20, 16, 14);
    fill(c, '#3a3c40', 0, 100, w, 28);
    for (const x of [20, 70, 120]) { fill(c, '#15171a', x, 66, 42, 30); fill(c, r.pick(['#4a7aa8', '#5a8a70', '#7a80a0']), x + 3, 69, 36, 22); fill(c, '#222', x + 18, 96, 6, 5); }
    fill(c, 'rgba(60,60,60,0.5)', 0, 0, w, k ? 26 : 14);
    for (let y = 2; y < (k ? 26 : 14); y += 5) fill(c, 'rgba(255,255,255,0.3)', 0, y, w, 2);
  });
  // Sponsor boards, 4:1.
  SPONSORS.forEach(([name, bg, fg, ac], k) => add('board', 512, 128, (c, w, h, r) => {
    fill(c, bg, 0, 0, w, h);
    if (k % 2) { fill(c, ac, 0, h - 14, w, 14); mark(c, 64, 58, 34, ac, k); text(c, name, 290, 60, 370, 66, fg, { w: 900 }); }
    else { poly(c, ac, [0, 0, 70, 0, 30, h, 0, h]); poly(c, ac, [w, 0, w - 30, 0, w - 70, h, w, h]); text(c, name, w / 2, 66, 380, 66, fg, { it: true, w: 900 }); }
    grime(c, w, h, r, 0.7);
  }));
  // Stall fascias, 8:1.
  STALLS.forEach(([name, bg, fg]) => add('fascia', 512, 64, (c, w, h) => { fill(c, bg, 0, 0, w, h); fill(c, fg, 0, h - 6, w, 3); text(c, name, w / 2, 31, 440, 42, fg, { w: 800 }); }));
  TEAMS.forEach((t) => add('team', 512, 64, (c, w, h) => { fill(c, hex(t.base), 0, 0, w, h); fill(c, hex(t.trim), 0, h - 8, w, 8); text(c, `${t.name}  ${t.tag}`, w / 2, 29, 460, 38, hex(t.ink), { it: true, w: 900 }); }));
  // Ride-wall chevrons, pointing right.
  for (const [bg, fg] of [['#2a2c34', '#d8d4e8'], ['#3c3470', '#ecebf2']] as const) add('chev', 512, 128, (c, w, h, r) => {
    fill(c, bg, 0, 0, w, h);
    for (let i = 0; i < 5; i++) { const x = 30 + i * 96; poly(c, fg, [x, 18, x + 34, 18, x + 74, 64, x + 34, 110, x, 110, x + 40, 64]); }
    grime(c, w, h, r, 0.8);
  });
  // Truck grille and cab door.
  add('grille', 256, 128, (c, w, h) => {
    fill(c, '#1a1c1e', 0, 0, w, h); for (let y = 10; y < h - 8; y += 16) fill(c, '#6a6e72', 12, y, w - 24, 7);
    c.fillStyle = '#c0c4c8'; c.beginPath(); c.arc(w / 2, h / 2, 22, 0, 7); c.fill(); c.fillStyle = '#2a2c30'; c.beginPath(); c.arc(w / 2, h / 2, 15, 0, 7); c.fill();
  });
  add('genset', 256, 128, (c, w, h, r) => {
    fill(c, '#b8b4a4', 0, 0, w, h);
    for (const x of [10, 130]) { c.strokeStyle = '#55534c'; c.lineWidth = 3; c.strokeRect(x, 10, 116, 108); }
    for (let y = 24; y < 104; y += 9) fill(c, '#3a3a38', 24, y, 88, 5);
    fill(c, '#2a2c2e', 146, 26, 50, 36); fill(c, '#c8a020', 204, 30, 12, 12); fill(c, '#333', 206, 64, 8, 20);
    grime(c, w, h, r, 1.6);
  });
  add('check', 512, 64, (c, w, h) => { fill(c, '#e8e8e4', 0, 0, w, h); for (let i = 0; i < 16; i++) fill(c, '#1c1c1e', i * 32, (i % 2) * 32, 32, 32); });
  // Shelf packing at reduced scale, tallest first.
  const K = 0.7;
  for (const [g, w, h, draw] of list.sort((a, b) => b[2] - a[2])) {
    const W = Math.floor(w * K), H = Math.floor(h * K), e = 2;
    if (cx + W > N) { cx = 0; cy += row; row = 0; }
    (out[g] ??= []).push({ x: cx, y: cy, w: W, h: H, draw: (c, _w, _h, r) => { c.scale(W / w, H / h); draw(c, w, h, r); }, rect: [(cx + e) / N, 1 - (cy + H - e) / NH, (cx + W - e) / N, 1 - (cy + e) / NH] });
    cx += W; row = Math.max(row, H);
  }
  return out;
}

const CELLS = cells();
export const RECTS: Record<string, Rect[]> = Object.fromEntries(Object.entries(CELLS).map(([k, v]) => [k, v.map((c) => c.rect)]));
for (const [g, x, y, w, h] of WEAR_CELLS) (RECTS[g] ??= []).push([(x + 3) / N, 1 - (N + y + h - 3) / NH, (x + w - 3) / N, 1 - (N + y + 3) / NH]);
/** Part of a cell, in 0..1 from its bottom left. */
export const part = (r: Rect, u0: number, v0: number, u1: number, v1: number): Rect => [r[0] + (r[2] - r[0]) * u0, r[1] + (r[3] - r[1]) * v0, r[0] + (r[2] - r[0]) * u1, r[1] + (r[3] - r[1]) * v1];
export function cell(g: string, i: number): Rect { const r = RECTS[g]!; return r[((i % r.length) + r.length) % r.length]!; }
/** Height used, for the layout check. */
export const ATLAS_USED = Math.max(...Object.values(CELLS).flat().map((c) => c.y + c.h));

/** Plain stand-in when the weathered sheet is missing. */
function plainWear(c: CanvasRenderingContext2D) {
  for (const [g, x, y, w, h] of WEAR_CELLS) {
    const i = WEAR_CELLS.filter((q) => q[0] === g).findIndex((q) => q[1] === x && q[2] === y);
    fill(c, g === 'clad' ? hex(TEAMS[i]!.base) : g === 'skirt' ? ['#232c45', '#4c1c1c', '#7a6a58', '#8a8884'][i]! : '#8e8e8c', x, N + y, w, h);
    for (let k = 0; k < w; k += g === 'clad' ? 34 : 128) fill(c, 'rgba(0,0,0,0.18)', x + k, N + y, 4, h);
  }
}

export function drawAtlas(wear: ImageBitmap | null = null): THREE.Texture {
  const cv = document.createElement('canvas'); cv.width = N; cv.height = NH;
  const c = cv.getContext('2d')!, r = new Rng(77);
  fill(c, '#404040', 0, 0, N, NH);
  if (wear) c.drawImage(wear, 0, N, N, N); else plainWear(c);
  for (const list of Object.values(CELLS)) for (const k of list) {
    c.save(); c.beginPath(); c.rect(k.x, k.y, k.w, k.h); c.clip(); c.translate(k.x, k.y); k.draw(c, k.w, k.h, r); c.restore();
  }
  const t = paintedOnce(new THREE.CanvasTexture(cv));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
