// Printed vinyl and signage, painted at load. All names are invented.
import * as THREE from 'three';
import { paintedOnce } from '../../../../perf/mem/gputex/once';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';

type C = CanvasRenderingContext2D;
const W = 2048, H = 1312;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

export const BRANDS: { k: string; name: string; bg: string; fg: string; ac: string; sub: string }[] = [
  { k: 'b0', name: 'MERIDIAN', bg: '#12306e', fg: '#eef0f2', ac: '#d8a23a', sub: 'MARINE' },
  { k: 'b1', name: 'KALLANG', bg: '#a8231f', fg: '#f3efe8', ac: '#f3efe8', sub: 'ENERGY' },
  { k: 'b2', name: 'TELOK AIR', bg: '#0f5a52', fg: '#f1f1ea', ac: '#e8c25a', sub: 'AIRWAYS' },
  { k: 'b3', name: 'VOLTRA', bg: '#e4e2dc', fg: '#1b2a4a', ac: '#c8322a', sub: 'POWER SYSTEMS' },
  { k: 'b4', name: 'ORCHID BANK', bg: '#1d1f24', fg: '#f0f0f0', ac: '#3fa7d6', sub: 'PRIVATE' },
  { k: 'b5', name: 'SELAT', bg: '#d9a21c', fg: '#1c1c1c', ac: '#1c1c1c', sub: 'TELECOM' },
  { k: 'b6', name: 'HARBOURLINE', bg: '#1f5fa8', fg: '#ffffff', ac: '#9fd0f0', sub: 'LOGISTICS' },
];

function text(c: C, s: string, x: number, y: number, px: number, col: string, o: { w?: number; it?: boolean; max?: number; al?: CanvasTextAlign; sp?: number } = {}) {
  c.font = `${o.it ? 'italic ' : ''}${o.w ?? 800} ${px}px ${FONT}`;
  c.fillStyle = col; c.textAlign = o.al ?? 'center'; c.textBaseline = 'middle';
  (c as C & { letterSpacing: string }).letterSpacing = `${o.sp ?? 0}px`;
  c.fillText(s, x, y, o.max);
  (c as C & { letterSpacing: string }).letterSpacing = '0px';
}

function mark(c: C, i: number, x: number, y: number, r: number, col: string) {
  c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.28;
  c.beginPath();
  switch (i % 7) {
    case 0: c.arc(x, y, r * 0.85, 0, 7); c.stroke(); c.beginPath(); c.ellipse(x, y, r * 0.35, r * 0.85, 0, 0, 7); c.stroke(); break;
    case 1: c.moveTo(x + r * 0.2, y - r); c.lineTo(x - r * 0.6, y + r * 0.15); c.lineTo(x - r * 0.05, y + r * 0.15); c.lineTo(x - r * 0.25, y + r); c.lineTo(x + r * 0.6, y - r * 0.2); c.lineTo(x + r * 0.05, y - r * 0.2); c.fill(); break;
    case 2: for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x - r, y + r * 0.6 - k * r * 0.55); c.quadraticCurveTo(x, y - r * 0.4 - k * r * 0.4, x + r, y - r * 0.2 - k * r * 0.45); c.stroke(); } break;
    case 3: c.arc(x, y, r * 0.8, -1.1, 4.2); c.stroke(); c.fillRect(x - r * 0.14, y - r * 1.05, r * 0.28, r); break;
    case 4: for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + Math.cos(k * 1.257) * r * 0.5, y + Math.sin(k * 1.257) * r * 0.5, r * 0.45, r * 0.25, k * 1.257, 0, 7); c.fill(); } break;
    case 5: for (let k = 0; k < 4; k++) c.fillRect(x - r + k * r * 0.55, y + r - (k + 1) * r * 0.5, r * 0.38, (k + 1) * r * 0.5); break;
    default: for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(x - r, y + k * r * 0.6); for (let q = 1; q <= 8; q++) c.lineTo(x - r + (q * r) / 4, y + k * r * 0.6 + (q % 2 ? -r * 0.2 : r * 0.2)); c.stroke(); }
  }
}

/** Creases, grime and eyelets of stretched vinyl. */
function wear(c: C, w: number, h: number, R: Rng, k = 1) {
  for (let i = 0; i < 26 * k; i++) {
    const x = R.r(0, w), y = R.r(0, h), l = R.r(30, 140), a = R.r(-0.6, 0.6);
    c.strokeStyle = R.p(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)'; c.lineWidth = R.r(2, 7);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  for (let i = 0; i < 40 * k; i++) {
    const x = R.r(0, w), l = R.r(h * 0.1, h * 0.6), g = c.createLinearGradient(0, 0, 0, l);
    g.addColorStop(0, 'rgba(20,16,10,0.16)'); g.addColorStop(1, 'rgba(20,16,10,0)'); c.fillStyle = g; c.fillRect(x, 0, R.r(2, 9), l);
  }
  const g = c.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(30,25,20,0)'); g.addColorStop(1, 'rgba(30,25,20,0.28)');
  c.fillStyle = g; c.fillRect(0, h * 0.6, w, h * 0.4);
  c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
  c.fillStyle = 'rgba(200,200,200,0.7)';
  for (let x = 16; x < w; x += 64) for (const y of [8, h - 8]) { c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); }
}

export function paintAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, R = new Rng(99), rects: Record<string, Rect> = {};
  c.fillStyle = '#555'; c.fillRect(0, 0, W, H);
  const cell = (k: string, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    rects[k] = [(x + 2) / W, 1 - (y + h - 2) / H, (x + w - 2) / W, 1 - (y + 2) / H];
  };
  // Sponsor boards 4:1.
  BRANDS.forEach((b, i) => cell(b.k, (i % 3) * 680, Math.floor(i / 3) * 170, 680, 170, (w, h) => {
    c.fillStyle = b.bg; c.fillRect(0, 0, w, h);
    if (i % 2) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.moveTo(w * 0.78, 0); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(w * 0.7, h); c.fill(); }
    c.fillStyle = b.ac; c.fillRect(0, h - 16, w, 8);
    mark(c, i, 92, h / 2 - 4, 44, b.ac);
    text(c, b.name, 390, h / 2 - 14, 84, b.fg, { it: i % 2 === 1, max: 470, sp: 2 });
    text(c, b.sub, 390, h / 2 + 42, 24, b.fg, { w: 600, sp: 8 });
    wear(c, w, h, R);
  }));
  const chev = (k: string, x: number, y: number, dir: number, bg: string, fg: string) => cell(k, x, y, 680, 170, (w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg;
    for (let i = 0; i < 5; i++) {
      const cx = 80 + i * 130, d = dir * 40;
      c.beginPath(); c.moveTo(cx - d, 22); c.lineTo(cx - d + dir * 44, 22); c.lineTo(cx + d + dir * 44, h / 2); c.lineTo(cx - d + dir * 44, h - 22); c.lineTo(cx - d, h - 22); c.lineTo(cx + d, h / 2); c.fill();
    }
    wear(c, w, h, R, 0.6);
  });
  chev('chevR', 680, 340, 1, '#b3261e', '#f2f0ea');
  chev('chevL', 1360, 340, -1, '#b3261e', '#f2f0ea');
  // Long gantry banners 10:1.
  [['g0', 0, 'MERIDIAN MARINE'], ['g1', 1, 'KALLANG ENERGY']].forEach(([k, b, name], i) => cell(k as string, 0, 510 + i * 200, 2000, 200, (w, h) => {
    const B = BRANDS[b as number];
    c.fillStyle = B.bg; c.fillRect(0, 0, w, h);
    c.fillStyle = B.ac; c.fillRect(0, h - 18, w, 10);
    for (const x of [150, w - 150]) mark(c, b as number, x, h / 2 - 4, 62, B.ac);
    text(c, name as string, w / 2, h / 2 - 2, 128, B.fg, { it: i === 1, max: 1400, sp: 10 });
    wear(c, w, h, R, 2);
  }));
  // Tall flags.
  BRANDS.slice(0, 6).forEach((b, i) => cell('f' + i, i * 128, 910, 128, 400, (w, h) => {
    c.fillStyle = b.bg; c.fillRect(0, 0, w, h); mark(c, i, w / 2, 70, 36, b.ac);
    c.save(); c.translate(w / 2, 250); c.rotate(-Math.PI / 2); text(c, b.name, 0, 0, 62, b.fg, { max: 270, it: i % 2 === 1 }); c.restore();
    wear(c, w, h, R, 0.5);
  }));
  // Small plates.
  const plate = (k: string, i: number, bg: string, fg: string, a: string, b = '') => cell(k, 768 + (i % 5) * 256, 910 + Math.floor(i / 5) * 200, 256, 200, (w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(12, 12, w - 24, h - 24);
    text(c, a, w / 2, b ? 82 : 102, 96, fg, { max: 210 }); if (b) text(c, b, w / 2, 152, 32, fg, { w: 700, max: 210 });
    wear(c, w, h, R, 0.5);
  });
  plate('p1', 0, '#e8e6e0', '#16181c', '01', 'MARSHAL POST');
  plate('p3', 1, '#e8e6e0', '#16181c', '03', 'MARSHAL POST');
  plate('tv', 2, '#16181c', '#f0f0f0', 'TV', 'CAMERA 02');
  plate('p2', 3, '#e8e6e0', '#16181c', '02', 'MARSHAL POST');
  plate('exit', 4, '#1d6b3c', '#f0f0f0', 'B2', 'FOOTBRIDGE');
  plate('p4', 5, '#e8e6e0', '#16181c', '04', 'MARSHAL POST');
  plate('fire', 6, '#b3261e', '#f4f4f4', 'FIRE', 'POINT');
  plate('med', 7, '#e8e6e0', '#b3261e', '+', 'MEDICAL');
  plate('hv', 8, '#d8b01c', '#16181c', '!', 'HIGH VOLTAGE');
  plate('timing', 9, '#101216', '#f0a030', '1:32.4', 'SECTOR 1');
  const t = paintedOnce(new THREE.CanvasTexture(cv));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return { t, rects };
}
