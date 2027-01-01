import * as THREE from 'three';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';
import { grainTexture, type Kit } from '../../../lookdev/stretch/dress/material';

const W = 2048, H = 1280;
type C = CanvasRenderingContext2D;

function text(c: C, t: string, x: number, y: number, px: number, col: string, max?: number, weight = 700, align: CanvasTextAlign = 'center') {
  c.fillStyle = col; c.font = `${weight} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
  c.fillText(t, x, y, max);
}
const fill = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const disc = (c: C, col: string, x: number, y: number, r: number) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); };
const box = (c: C, col: string, x: number, y: number, w: number, h: number, r: number) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
function grime(c: C, r: Rng, w: number, h: number, k = 0.25) {
  const g = c.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(70,62,52,0)'); g.addColorStop(1, `rgba(70,62,52,${k})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 18; i++) fill(c, `rgba(60,55,50,${r.r(0.02, 0.06)})`, r.r(0, w), r.r(0, h * 0.4), r.r(2, 8), r.r(20, h * 0.6));
}
function bus(c: C, x: number, y: number, s: number, fg: string, bg: string) {
  box(c, fg, x - s * 0.5, y - s * 0.55, s, s, s * 0.18);
  fill(c, bg, x - s * 0.38, y - s * 0.36, s * 0.76, s * 0.4);
  fill(c, fg, x - s * 0.4, y + s * 0.4, s * 0.2, s * 0.18); fill(c, fg, x + s * 0.2, y + s * 0.4, s * 0.2, s * 0.18);
  disc(c, bg, x - s * 0.28, y + s * 0.24, s * 0.08); disc(c, bg, x + s * 0.28, y + s * 0.24, s * 0.08);
}

/** The surveyed stop: code, name and services. */
export const STOPS = [
  { code: '03041', name: 'Telok Ayer Stn Exit A', services: ['186', '970'] },
];
const SVC = ['#5b2a86', '#d8681a', '#1f7a4a'];

function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(3041);
  let cx = 0, cy = 0, row = 0;
  const cell = (name: string, w: number, h: number, fn: (w: number, h: number) => void) => {
    if (cx + w > W) { cx = 0; cy += row; row = 0; }
    const x = cx, y = cy; cx += w; row = Math.max(row, h);
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H]);
  };

  STOPS.forEach((s, i) => {
    // Pole board.
    cell('stop', 128, 320, (w, h) => {
      fill(c, '#e6e8e6', 0, 0, w, h); fill(c, '#1f4f8a', 0, 0, w, 92); bus(c, w / 2, 46, 52, '#f2f2f2', '#1f4f8a');
      fill(c, '#2a8a5a', 0, 92, w, 34); text(c, s.code, w / 2, 110, 26, '#fff');
      s.services.forEach((n, k) => { fill(c, SVC[(k + i) % 3], 14, 140 + k * 54, w - 28, 44); text(c, n, w / 2, 163 + k * 54, 32, '#fff', w - 36); });
      grime(c, r, w, h, 0.15);
    });
    // Fascia name board.
    cell('fascia', 512, 64, (w, h) => {
      fill(c, '#1f5a8a', 0, 0, w, h); fill(c, '#e8b020', 0, h - 10, w, 10);
      text(c, s.code, 62, 28, 34, '#f0c030'); text(c, s.name, 310, 28, 34, '#f4f4f4', 370, 600);
    });
    // Route information case.
    cell('info', 192, 256, (w, h) => {
      fill(c, '#eceeec', 0, 0, w, h); fill(c, '#1f4f8a', 0, 0, w, 36); text(c, s.name, w / 2, 19, 18, '#fff', w - 14, 600);
      for (let k = 0; k < 3; k++) {
        const x = 10 + k * 60; fill(c, SVC[k], x, 46, 52, 20); text(c, s.services[k % s.services.length], x + 26, 57, 16, '#fff');
        fill(c, SVC[k], x + 6, 70, 4, 170);
        for (let j = 0; j < 17; j++) { disc(c, '#fff', x + 8, 76 + j * 10, 3); fill(c, '#6a7076', x + 16, 75 + j * 10, r.r(18, 36), 3); }
      }
    });
  });
  // Screens of the information pylon.
  ['#8a7ac8', '#6a8ac0'].forEach((a) => cell('ad', 160, 240, (w, h) => {
    fill(c, a, 0, 0, w, h); fill(c, '#e8e8f0', 0, 0, w, 34); text(c, 'CITY GUIDE', w / 2, 18, 20, '#2a2a4a', w - 20);
    for (let k = 0; k < 7; k++) { fill(c, 'rgba(255,255,255,0.8)', 16, 52 + k * 24, r.r(60, 128), 8); fill(c, 'rgba(255,255,255,0.4)', 16, 64 + k * 24, r.r(40, 100), 4); }
  }));
  cell('totem', 96, 240, (w, h) => {
    fill(c, '#1c1d1f', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 6; c.beginPath(); c.moveTo(26, 52); c.lineTo(48, 30); c.lineTo(70, 52); c.stroke();
    text(c, 'HOTEL', 48, 84, 20, '#eee'); text(c, 'ENTRY', 48, 112, 16, '#ccc', 80, 500); text(c, 'TAXI', 48, 150, 18, '#eee');
    c.lineWidth = 5; c.beginPath(); c.moveTo(34, 214); c.lineTo(62, 186); c.moveTo(42, 186); c.lineTo(62, 186); c.lineTo(62, 206); c.stroke();
  });
  // Arrival display.
  cell('arrive', 256, 96, (w, h) => {
    fill(c, '#0c0c0c', 0, 0, w, h);
    ['186   Arr', '970   6 min', '186  14 min'].forEach((t, i) => text(c, t, 14, 18 + i * 30, 24, '#f0a020', w - 28, 700, 'left'));
  });
  // Chevron band on bollards.
  cell('band', 128, 128, (w, h) => {
    fill(c, '#1a1a1a', 0, 0, w, h); c.strokeStyle = '#f07a18'; c.lineWidth = 14;
    for (let k = 0; k < 2; k++) for (let x = -40; x < w + 40; x += 44) { c.beginPath(); c.moveTo(x, k * 64); c.lineTo(x + 30, k * 64 + 32); c.lineTo(x, k * 64 + 64); c.stroke(); }
  });
  // Road signs.
  cell('noentry', 128, 128, (w, h) => { fill(c, '#d8d8d4', 0, 0, w, h); disc(c, '#c0201c', 64, 64, 62); fill(c, '#f4f4f4', 24, 54, 80, 20); });
  cell('nowalk', 128, 128, (w, h) => {
    fill(c, '#eeeeea', 0, 0, w, h); c.strokeStyle = '#c0201c'; c.lineWidth = 13; c.beginPath(); c.arc(64, 64, 54, 0, 6.3); c.stroke();
    disc(c, '#111', 64, 34, 8); c.strokeStyle = '#111'; c.lineWidth = 9; c.beginPath(); c.moveTo(64, 46); c.lineTo(62, 72); c.lineTo(50, 96); c.moveTo(62, 72); c.lineTo(78, 96); c.moveTo(48, 66); c.lineTo(64, 50); c.lineTo(82, 64); c.stroke();
    c.strokeStyle = '#c0201c'; c.lineWidth = 11; c.beginPath(); c.moveTo(28, 100); c.lineTo(100, 28); c.stroke();
  });
  cell('arrow', 192, 64, (w, h) => {
    fill(c, '#e87a18', 0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12);
    fill(c, '#111', 44, 26, 104, 12); c.beginPath(); c.moveTo(20, 32); c.lineTo(50, 14); c.lineTo(50, 50); c.moveTo(172, 32); c.lineTo(142, 14); c.lineTo(142, 50); c.fill();
  });
  cell('buslane', 128, 256, (w, h) => {
    fill(c, '#e8b81c', 0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 5; c.strokeRect(7, 7, w - 14, h - 14);
    text(c, 'BUS', 64, 46, 44, '#111'); text(c, 'LANE', 64, 92, 40, '#111'); fill(c, '#b8261c', 14, 120, w - 28, 34); text(c, 'FULL DAY', 64, 138, 22, '#fff', w - 34);
    ['MON - SAT', '7.30am-11pm'].forEach((t, i) => text(c, t, 64, 182 + i * 34, 22, '#111', w - 24));
  });
  cell('taxi', 128, 160, (w, h) => { fill(c, '#1f4f9a', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 4; c.strokeRect(7, 7, w - 14, h - 14); text(c, 'Taxi', 64, 58, 40, '#fff'); text(c, 'Stand', 64, 104, 36, '#fff', w - 24); });
  ['Telok Ayer St', 'Amoy St', 'Club St', 'Cross St', 'Cheang Wan Seng Pl'].forEach((t) => cell('street', 256, 64, (w, h) => {
    fill(c, '#1d6a45', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 3; c.strokeRect(6, 6, w - 12, h - 12); text(c, t, w / 2, h / 2 + 2, 34, '#f2f2f2', w - 30, 600);
  }));
  cell('arrow1', 192, 64, (w, h) => {
    fill(c, '#e87a18', 0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12);
    fill(c, '#111', 44, 26, 110, 12); c.beginPath(); c.moveTo(24, 32); c.lineTo(58, 14); c.lineTo(58, 50); c.fill();
  });
  cell('oneway', 128, 96, (w, h) => {
    fill(c, '#1f5aa8', 0, 0, w, h); c.fillStyle = '#f2f2f2'; c.beginPath(); c.moveTo(14, 34); c.lineTo(48, 10); c.lineTo(48, 24); c.lineTo(114, 24); c.lineTo(114, 44); c.lineTo(48, 44); c.lineTo(48, 58); c.fill();
    text(c, 'ONE WAY', 64, 76, 20, '#f2f2f2', 110);
  });
  cell('access', 128, 128, (w, h) => {
    fill(c, '#1f4f9a', 0, 0, w, h); disc(c, '#f2f2f2', 56, 24, 10); c.strokeStyle = '#f2f2f2'; c.lineWidth = 10;
    c.beginPath(); c.moveTo(54, 40); c.lineTo(56, 74); c.lineTo(84, 74); c.lineTo(94, 104); c.moveTo(55, 54); c.lineTo(78, 54); c.stroke();
    c.lineWidth = 8; c.beginPath(); c.arc(56, 84, 26, 0.2, 4.4); c.stroke();
  });
  cell('taxionly', 128, 128, (w, h) => { fill(c, '#1f4f9a', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 4; c.strokeRect(7, 7, w - 14, h - 14); text(c, 'Taxi', 64, 46, 38, '#fff'); text(c, 'Only', 64, 86, 38, '#fff'); });
  cell('hours', 128, 96, (w, h) => { fill(c, '#e8e8e4', 0, 0, w, h); c.strokeStyle = '#b8221c'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12); ['7am - 7pm', 'MON - SAT'].forEach((t, i) => text(c, t, 64, 34 + i * 30, 22, '#b8221c', w - 22)); });
  cell('meter', 96, 128, (w, h) => {
    fill(c, '#9a9c98', 0, 0, w, h); c.strokeStyle = '#555'; c.lineWidth = 3; c.strokeRect(8, 8, w - 16, h - 16);
    c.fillStyle = '#e8c020'; c.beginPath(); c.moveTo(48, 30); c.lineTo(66, 62); c.lineTo(30, 62); c.fill();
    for (let k = 0; k < 5; k++) fill(c, '#555', 24, 84 + k * 6, 48, 3); grime(c, r, w, h, 0.35);
  });
  cell('binmark', 128, 64, (w, h) => { fill(c, '#2c4a36', 0, 0, w, h); text(c, 'KEEP CLEAN', w / 2, 22, 18, '#d8dcd4', w - 16); text(c, '240', w / 2, 46, 22, '#d8dcd4'); });
  // Leaf clumps for low beds: green, yellow-green, burgundy, strap leaves.
  const leafs: [number, number, number][] = [[70, 104, 40], [104, 124, 46], [84, 44, 46], [70, 100, 50]];
  leafs.forEach(([R, G, B], i) => cell('leaf', 256, 256, (w, h) => {
    const n = i === 3 ? 420 : 1500;
    for (let k = 0; k < n; k++) {
      const a = r.r(0, 6.283), d = Math.sqrt(r.next()), x = w / 2 + Math.cos(a) * d * 112, y = Math.min(h - 8, h * 0.56 + Math.sin(a) * d * (Math.sin(a) < 0 ? 118 : 150));
      const v = 0.45 + 0.75 * (1 - y / h) + r.r(-0.15, 0.18) + (k / n) * 0.15, hue = r.r(0.9, 1.1), gr = i === 2 && r.p(0.3) ? 1.5 : 1;
      c.fillStyle = `rgb(${R * v * hue * (gr > 1 ? 0.75 : 1)},${G * v * gr},${B * v * (gr > 1 ? 0.8 : 1)})`;
      c.beginPath();
      if (i === 3) c.ellipse(x, y, 30, 4, -1.57 + (x / w - 0.5) * 1.8 + r.r(-0.3, 0.3), 0, 6.3);
      else c.ellipse(x, y, r.r(8, 14), r.r(4.5, 7.5), r.r(0, 3.14), 0, 6.3);
      c.fill();
    }
  }));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return { t, rects };
}

/** The shared dressing material with signs drawn for these sites. */
export async function loadFitKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const { t: atlas, rects } = drawAtlas(), noise = noiseTexture(), grain = grainTexture(128);
  return {
    tex, atlas, rects, noise, grain,
    env: { value: new THREE.Vector4(1, 0.3, 0, 0) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: W * H * 5.33 + 300000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}
