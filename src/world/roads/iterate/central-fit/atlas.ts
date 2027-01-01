// Signs for the frontages between Straits View and Shenton Way, drawn at load.
import * as THREE from 'three';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';
import { grainTexture, type Kit } from '../../../lookdev/stretch/dress/material';

const W = 1024, H = 1024;
type C = CanvasRenderingContext2D;

function text(c: C, t: string, x: number, y: number, px: number, col: string, max?: number, weight = 700, align: CanvasTextAlign = 'center') {
  c.fillStyle = col; c.font = `${weight} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
  c.fillText(t, x, y, max);
}
const fill = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const disc = (c: C, col: string, x: number, y: number, r: number) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); };
const stroke = (c: C, col: string, lw: number, ...p: number[]) => {
  c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.stroke();
};
const poly = (c: C, col: string, ...p: number[]) => {
  c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.fill();
};
const frame = (c: C, col: string, w: number, h: number, m = 8, lw = 4) => { c.strokeStyle = col; c.lineWidth = lw; c.strokeRect(m, m, w - 2 * m, h - 2 * m); };
function walker(c: C, col: string, x: number, y: number, s: number) {
  disc(c, col, x + 2 * s, y - 26 * s, 7 * s);
  stroke(c, col, 8 * s, x, y - 14 * s, x - 2 * s, y + 8 * s, x - 12 * s, y + 30 * s);
  stroke(c, col, 8 * s, x - 2 * s, y + 8 * s, x + 12 * s, y + 30 * s);
  stroke(c, col, 6 * s, x - 14 * s, y + 2 * s, x, y - 11 * s, x + 14 * s, y);
}
function grime(c: C, r: Rng, w: number, h: number, k = 0.2) {
  const g = c.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, 'rgba(70,62,52,0)'); g.addColorStop(1, `rgba(70,62,52,${k})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) fill(c, `rgba(60,55,50,${r.r(0.02, 0.05)})`, r.r(0, w), r.r(0, h * 0.4), r.r(2, 7), r.r(16, h * 0.5));
}

/** Bus stop 03529 and some of its services. */
const SERVICES = ['97', '97e', '106', '133', '502', '502A', '646', '651'];
const SVC = ['#5b3a86', '#c8682a', '#2a7a52', '#2a5a9a'];

function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(3529);
  let cx = 0, cy = 0, row = 0;
  const cell = (name: string, w: number, h: number, fn: (w: number, h: number) => void) => {
    if (cx + w > W) { cx = 0; cy += row; row = 0; }
    const x = cx, y = cy; cx += w; row = Math.max(row, h);
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H]);
  };

  // Bus stop pole board.
  cell('stop', 160, 384, (w, h) => {
    fill(c, '#e4e6e4', 0, 0, w, h); fill(c, '#23508a', 0, 0, w, 100);
    c.fillStyle = '#f0f0f0'; c.beginPath(); c.roundRect(52, 18, 56, 58, 10); c.fill();
    fill(c, '#23508a', 59, 30, 42, 22); fill(c, '#f0f0f0', 58, 74, 12, 10); fill(c, '#f0f0f0', 90, 74, 12, 10);
    disc(c, '#23508a', 64, 64, 5); disc(c, '#23508a', 96, 64, 5);
    fill(c, '#2a8a5a', 0, 100, w, 40); text(c, '03529', w / 2, 121, 30, '#fff');
    SERVICES.forEach((n, k) => {
      const x = 10 + (k % 2) * 72, y = 152 + Math.floor(k / 2) * 54;
      fill(c, SVC[k % 4]!, x, y, 68, 46); text(c, n, x + 34, y + 24, 28, '#fff', 60);
    });
    grime(c, r, w, h, 0.15);
  });
  // Name board on the shelter fascia.
  cell('fascia', 512, 72, (w, h) => {
    fill(c, '#24548a', 0, 0, w, h); fill(c, '#d8a820', 0, h - 9, w, 9);
    text(c, '03529', 70, 32, 38, '#ecc040'); text(c, 'Downtown Stn Exit E', 320, 32, 38, '#f2f2f2', 350, 600);
  });
  // Green direction board at the Raffles Quay corner.
  cell('dir', 352, 192, (w, h) => {
    fill(c, '#1f6a4a', 0, 0, w, h); frame(c, '#ececec', w, h, 9, 5);
    text(c, 'Raffles Quay', w / 2 + 30, 66, 50, '#f2f2f2', 240, 600); text(c, 'Shenton Way', w / 2 + 30, 128, 50, '#f2f2f2', 240, 600);
    stroke(c, '#f2f2f2', 10, 70, 120, 40, 84); poly(c, '#f2f2f2', 30, 66, 64, 74, 36, 100);
    grime(c, r, w, h, 0.12);
  });
  // Blue information board on Shenton Way.
  cell('info', 320, 192, (w, h) => {
    fill(c, '#24508e', 0, 0, w, h); frame(c, '#ececec', w, h, 9, 5);
    fill(c, '#f2f2f2', 26, 28, 60, 60); text(c, 'P', 56, 60, 50, '#24508e');
    text(c, 'Shenton Way', 190, 58, 36, '#f2f2f2', 190, 600);
    fill(c, '#ececec', 20, 104, w - 40, 3);
    text(c, 'Maxwell Rd', 130, 144, 36, '#f2f2f2', 200, 600);
    stroke(c, '#f2f2f2', 9, 270, 168, 270, 132); poly(c, '#f2f2f2', 270, 114, 288, 138, 252, 138);
    grime(c, r, w, h, 0.12);
  });
  // Brown shared-path warning.
  cell('watch', 192, 192, (w, h) => {
    fill(c, '#ecebe6', 0, 0, w, h); fill(c, '#6a3a2c', 10, 10, w - 20, h - 20);
    poly(c, '#f2f0ea', 96, 24, 146, 112, 46, 112); poly(c, '#a83a2c', 96, 36, 136, 106, 56, 106); poly(c, '#f2f0ea', 96, 50, 124, 100, 68, 100);
    fill(c, '#1a1a1a', 82, 80, 28, 12); fill(c, '#1a1a1a', 87, 72, 18, 10);
    text(c, 'Watch Out', 96, 134, 26, '#f2f0ea', 160); text(c, 'For Vehicles', 96, 162, 26, '#f2f0ea', 160);
  });
  cell('oneway', 160, 160, (w, h) => {
    fill(c, '#2a5aa8', 0, 0, w, h); frame(c, '#f0f0f0', w, h, 8, 5);
    fill(c, '#f4f4f4', 30, 48, 64, 22); poly(c, '#f4f4f4', 132, 59, 90, 26, 90, 92);
    text(c, 'ONE WAY', 80, 122, 30, '#f4f4f4', 130);
  });
  cell('nowalk', 160, 160, () => {
    fill(c, '#eeeee8', 0, 0, 160, 160); walker(c, '#141414', 80, 80, 1.35);
    c.strokeStyle = '#b8261e'; c.lineWidth = 16; c.beginPath(); c.arc(80, 80, 70, 0, 6.3); c.stroke();
    stroke(c, '#b8261e', 14, 34, 126, 126, 34);
  });
  cell('noentry', 160, 160, () => { fill(c, '#d8d8d4', 0, 0, 160, 160); disc(c, '#b8261e', 80, 80, 78); fill(c, '#f2f2f2', 30, 67, 100, 26); });
  cell('noturn', 160, 160, () => {
    fill(c, '#eeeee8', 0, 0, 160, 160); stroke(c, '#141414', 13, 64, 124, 64, 66, 100, 66); poly(c, '#141414', 122, 66, 96, 46, 96, 86);
    c.strokeStyle = '#b8261e'; c.lineWidth = 16; c.beginPath(); c.arc(80, 80, 70, 0, 6.3); c.stroke();
    stroke(c, '#b8261e', 14, 34, 126, 126, 34);
  });
  cell('plate', 160, 80, (w, h) => {
    fill(c, '#ececE6', 0, 0, w, h); frame(c, '#1a1a1a', w, h, 6, 3);
    text(c, 'USE CROSSING', 80, 28, 20, '#1a1a1a', 136); text(c, 'AHEAD', 80, 54, 22, '#1a1a1a', 136);
  });
  cell('taxi', 160, 224, (w, h) => {
    fill(c, '#24508e', 0, 0, w, h); frame(c, '#ececec', w, h, 8, 5);
    fill(c, '#e0b020', 16, 18, w - 32, 44); text(c, 'E36', 80, 41, 34, '#1a1a1a');
    text(c, 'Taxi', 80, 106, 50, '#f2f2f2'); text(c, 'Stop', 80, 160, 46, '#f2f2f2');
    grime(c, r, w, h, 0.12);
  });
  cell('buslane', 160, 256, (w, h) => {
    fill(c, '#dcb01e', 0, 0, w, h); frame(c, '#141414', w, h, 8, 5);
    text(c, 'BUS', 80, 50, 52, '#141414'); text(c, 'LANE', 80, 100, 46, '#141414', 130);
    fill(c, '#b02a20', 18, 132, w - 36, 38); text(c, 'FULL DAY', 80, 152, 26, '#fff', w - 44);
    text(c, 'MON - SAT', 80, 196, 24, '#141414', w - 30); text(c, '7.30am - 11pm', 80, 226, 22, '#141414', w - 30);
  });
  // Chevron band on bollards.
  cell('band', 128, 128, (w, h) => {
    fill(c, '#dca81c', 0, 0, w, h);
    for (let k = 0; k < 2; k++) for (let x = -32; x < w + 32; x += 32) stroke(c, '#161616', 11, x, k * 64 + 6, x + 20, k * 64 + 32, x, k * 64 + 58);
  });
  cell('warn', 96, 128, (w, h) => {
    fill(c, '#dcb01e', 0, 0, w, h); frame(c, '#1a1a1a', w, h, 6, 4);
    poly(c, '#1a1a1a', 56, 18, 30, 62, 46, 62, 38, 96, 68, 50, 50, 50); fill(c, '#1a1a1a', 20, 106, 56, 8);
  });
  cell('meter', 96, 128, (w, h) => {
    fill(c, '#2a3034', 0, 0, w, h); fill(c, '#b8b8b0', 16, 18, 64, 50); fill(c, '#1a1a1a', 24, 30, 48, 14);
    for (let i = 0; i < 4; i++) disc(c, ['#a83a2c', '#3a7a4a', '#c8a020', '#888'][i]!, 22 + i * 17, 96, 6);
  });
  // Tactile paving.
  cell('tactile', 128, 128, (w, h) => {
    fill(c, '#b89a5a', 0, 0, w, h);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { disc(c, '#8a7040', 14 + i * 20 + 2, 14 + j * 20 + 2, 6); disc(c, '#ccb070', 14 + i * 20, 14 + j * 20, 5); }
  });
  for (const t of ['Central Blvd', 'Marina View', 'Raffles Quay', 'Shenton Way', 'Boon Tat St']) cell('street', 320, 64, (w, h) => {
    fill(c, '#1f6a4a', 0, 0, w, h); frame(c, '#ececec', w, h, 6, 3); text(c, t, w / 2, h / 2 + 2, 38, '#f2f2f2', w - 36, 600);
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { t, rects };
}

/** The shared dressing material with this stretch's signs. */
export async function loadFitKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const { t: atlas, rects } = drawAtlas(), noise = noiseTexture(), grain = grainTexture(64);
  return {
    tex, atlas, rects, noise, grain,
    env: { value: new THREE.Vector4(0, 0.5, 0, 0.05) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: W * H * 5.33 + 300000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}
