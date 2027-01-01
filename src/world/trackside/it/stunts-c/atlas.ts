import * as THREE from 'three';
import { GAME_TITLE } from '../../../../core/brand';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';

const N = 2048, H = 1024;
type C = CanvasRenderingContext2D;
interface Brand { name: string; tag: string; bg: string; fg: string; ac: string; mark: number }

/** Invented sponsors. */
const BRANDS: Brand[] = [
  { name: 'TIDEWELL', tag: 'MARINE SUPPLY', bg: '#1f3550', fg: '#ecebe4', ac: '#d9a02a', mark: 0 },
  { name: 'SQUALL', tag: 'TYRES', bg: '#232527', fg: '#e8c040', ac: '#e8c040', mark: 1 },
  { name: 'KOPI CORNER', tag: 'ROASTED SINCE DAWN', bg: '#6a2a22', fg: '#f0e6d4', ac: '#e0b070', mark: 2 },
  { name: 'BANDEKO', tag: 'MOTORWORKS', bg: '#e4e1d8', fg: '#a3302a', ac: '#26282c', mark: 3 },
  { name: 'NINEKNOT', tag: 'ROPE AND RIGGING', bg: '#a85a30', fg: '#efe8dc', ac: '#26282c', mark: 1 },
  { name: 'TEKTALA', tag: 'TIMING', bg: '#1e5a52', fg: '#eef0ea', ac: '#c8d84a', mark: 4 },
  { name: 'SELAT AIR', tag: 'REGIONAL CARGO', bg: '#e6e6e2', fg: '#1f4a8a', ac: '#d04a2a', mark: 5 },
  { name: 'VOLTARRA', tag: 'ENERGY CELLS', bg: '#2a2d33', fg: '#e9ecee', ac: '#3aa0c8', mark: 4 },
];

const fill = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
function text(c: C, t: string, x: number, y: number, px: number, col: string, max: number, weight = 800, italic = false, align: CanvasTextAlign = 'center') {
  c.fillStyle = col; c.font = `${italic ? 'italic ' : ''}${weight} ${px}px "Helvetica Neue", Arial, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y, max);
}

function mark(c: C, k: number, x: number, y: number, r: number, col: string, bg: string) {
  c.save(); c.translate(x, y); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.22;
  const poly = (p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i] * r, p[i + 1] * r); c.fill(); };
  if (k === 0) for (let i = -1; i <= 1; i++) { c.beginPath(); for (let j = 0; j <= 16; j++) c.lineTo(-r + (j / 8) * r, i * r * 0.5 + Math.sin(j / 2.5) * r * 0.14); c.stroke(); }
  else if (k === 1) { poly([-0.9, 0.8, -0.2, -0.8, 0.3, -0.8, -0.4, 0.8]); poly([-0.1, 0.8, 0.6, -0.8, 1.0, -0.8, 0.3, 0.8]); }
  else if (k === 2) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.fillStyle = bg; c.beginPath(); c.ellipse(0, 0, r * 0.35, r * 0.7, 0.5, 0, 7); c.fill(); }
  else if (k === 3) { poly([0, -1, 1, 0, 0, 1, -1, 0]); c.fillStyle = bg; poly([0, -0.45, 0.45, 0, 0, 0.45, -0.45, 0]); }
  else if (k === 4) poly([0.3, -1, -0.7, 0.15, -0.05, 0.15, -0.3, 1, 0.7, -0.2, 0.05, -0.2]);
  else { poly([-1, 0.5, 0.2, -0.7, 1, -0.7, 0, 0.5]); poly([-0.2, 0.8, 0.3, 0.3, 0.9, 0.3, 0.5, 0.8]); }
  c.restore();
}

/** Creases, grime and eyelets of a printed vinyl banner. */
function wear(c: C, w: number, h: number, r: Rng, eyelets = true) {
  for (let i = 0; i < w / 60; i++) {
    const x = r.r(0, w), len = r.r(h * 0.3, h), a = r.r(-0.5, 0.5);
    c.save(); c.translate(x, r.p(0.5) ? 0 : h); c.rotate(a);
    const g = c.createLinearGradient(-10, 0, 10, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.45, 'rgba(0,0,0,0.10)'); g.addColorStop(0.55, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(-10, -len, 20, len * 2); c.restore();
  }
  for (let i = 0; i < 18; i++) fill(c, `rgba(60,55,48,${r.r(0.02, 0.06)})`, r.r(0, w), 0, r.r(3, 16), r.r(h * 0.3, h));
  const g = c.createLinearGradient(0, h * 0.65, 0, h); g.addColorStop(0, 'rgba(70,62,50,0)'); g.addColorStop(1, 'rgba(70,62,50,0.22)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (eyelets) {
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 3; c.strokeRect(7, 7, w - 14, h - 14);
    for (let x = 16; x < w; x += 64) for (const y of [11, h - 11]) { c.fillStyle = 'rgba(200,200,195,0.8)'; c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fill(); c.fillStyle = '#333'; c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill(); }
  }
}

function chevron(c: C, x: number, y: number, s: number, dir: number, col: string) {
  c.save(); c.translate(x, y); c.scale(dir * s, s); c.fillStyle = col; c.beginPath();
  c.moveTo(-0.45, -0.6); c.lineTo(0.05, -0.6); c.lineTo(0.5, 0); c.lineTo(0.05, 0.6); c.lineTo(-0.45, 0.6); c.lineTo(0, 0); c.fill(); c.restore();
}

export function drawAtlas(title: string) {
  const cv = document.createElement('canvas'); cv.width = N; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(4127);
  fill(c, '#808080', 0, 0, N, H);
  const cell = (name: string, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / N, 1 - (y + h - 3) / H, (x + w - 3) / N, 1 - (y + 3) / H]);
  };
  // 0..512: boards 4:1
  BRANDS.forEach((b, i) => cell('board', (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, (w, h) => {
    fill(c, b.bg, 0, 0, w, h);
    if (i % 3 === 0) fill(c, b.ac, 0, h - 20, w, 12);
    if (i % 3 === 1) { c.fillStyle = b.ac; c.globalAlpha = 0.9; c.beginPath(); c.moveTo(w - 70, h); c.lineTo(w - 30, 0); c.lineTo(w, 0); c.lineTo(w, h); c.fill(); c.globalAlpha = 1; }
    mark(c, b.mark, 78, h / 2 - 2, 30, b.ac, b.bg);
    text(c, b.name, 290, 54, 58, b.fg, 320, 800, i % 2 === 1);
    text(c, b.tag, 290, 94, 17, b.fg, 300, 600);
    wear(c, w, h, r);
  }));
  // 256..768: gantry banners 8:1
  const gantry = (i: number, bg: string, fg: string, ac: string, t: string) => cell('gantry', 0, 256 + i * 128, 1024, 128, (w, h) => {
    fill(c, bg, 0, 0, w, h); fill(c, ac, 0, h - 16, w, 10);
    for (let k = 0; k < 3; k++) { chevron(c, 60 + k * 44, 60, 52, 1, ac); chevron(c, w - 60 - k * 44, 60, 52, -1, ac); }
    text(c, t, w / 2, 62, 76, fg, w - 400, 800, true);
    wear(c, w, h, r);
  });
  gantry(0, '#1b2c44', '#f0eee8', '#e08a2a', GAME_TITLE.toUpperCase());
  gantry(1, '#7e3a32', '#ece6dc', '#d0a850', title.toUpperCase());
  gantry(2, '#e6e3da', '#1f3550', '#c8642a', 'TIDEWELL');
  gantry(3, '#25272a', '#e8c040', '#e8c040', 'SQUALL TYRES');
  // Tall banners 1:3
  BRANDS.slice(0, 8).forEach((b, i) => cell('tall', 1024 + i * 128, 256, 128, 384, (w, h) => {
    fill(c, b.bg, 0, 0, w, h); fill(c, b.ac, 0, h - 50, w, 14);
    mark(c, b.mark, w / 2, 62, 32, b.ac, b.bg);
    c.save(); c.translate(w / 2, 215); c.rotate(-Math.PI / 2); text(c, b.name, 0, 0, 54, b.fg, 210, 800, i % 2 === 1); c.restore();
    wear(c, w, h, r, false);
  }));
  // Timing screen.
  cell('screen', 1024, 640, 512, 256, (w, h) => {
    fill(c, '#101418', 0, 0, w, h); fill(c, '#a8302a', 0, 0, w, 48); text(c, 'LIVE TIMING', 20, 25, 30, '#fff', 300, 800, false, 'left');
    ['TAN', 'LIM', 'RAHMAN', 'NAIR', 'WONG'].forEach((n, i) => {
      const y = 72 + i * 39; if (i % 2) fill(c, '#1a2028', 0, y - 19, w, 39);
      text(c, String(i + 1), 34, y, 28, '#f0c040', 40); text(c, n, 80, y, 28, '#e8e8e8', 200, 700, false, 'left'); text(c, i ? `+0.${3 + i * 2}${i}` : '1:42.618', w - 24, y, 28, '#c8d0d8', 180, 600, false, 'right');
    });
  });
  cell('start', 1536, 640, 256, 128, (w, h) => {
    fill(c, '#151618', 0, 0, w, h);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { c.fillStyle = '#3aa860'; c.beginPath(); c.arc(36 + i * 46, 42 + j * 44, 15, 0, 7); c.fill(); }
  });
  ['MB 214', 'SR 08'].forEach((t, i) => cell('hull', i * 256, 768, 256, 128, (w, h) => { fill(c, '#33383c', 0, 0, w, h); text(c, t, w / 2, h / 2, 64, '#d8d6cc', w - 30, 700); wear(c, w, h, r, false); }));
  const atlas = new THREE.CanvasTexture(cv); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter;
  return { atlas, rects };
}
