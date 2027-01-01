import * as THREE from 'three';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { Rng, type Rect } from '../../stretch/dress/geo';
import { grainTexture, type Kit } from '../../stretch/dress/material';

const N = 1024, NW = 2048;
type C = CanvasRenderingContext2D;

function text(c: C, t: string, x: number, y: number, px: number, col: string, max?: number, weight = 700) {
  c.fillStyle = col; c.font = `${weight} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(t, x, y, max);
}
const fill = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };

/** Signs, hoarding sheeting and leaf cards drawn for this street. */
function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = NW; cv.height = N;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(77);
  const cell = (name: string, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / NW, 1 - (y + h - 3) / N, (x + w - 3) / NW, 1 - (y + 3) / N]);
  };
  // Scaffold sheeting: pale, vertically pleated, stained toward the foot.
  for (let i = 0; i < 2; i++) cell('sheet', i * 256, 0, 256, 384, (w, h) => {
    fill(c, '#c4c7c8', 0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, 'rgba(60,66,72,0.30)'); g.addColorStop(0.45, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(60,66,72,0.18)');
      c.fillStyle = g; c.fillRect(x, 0, 16, h);
    }
    for (let k = 0; k < 40; k++) fill(c, `rgba(70,70,66,${r.r(0.02, 0.08)})`, r.r(0, w), r.r(0, h * 0.5), r.r(3, 14), r.r(60, 260));
    const g = c.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(80,78,72,0)'); g.addColorStop(1, 'rgba(80,78,72,0.35)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    fill(c, 'rgba(60,64,68,0.35)', 0, 0, 5, h); fill(c, 'rgba(60,64,68,0.25)', 0, h * 0.5, w, 3);
  });
  // Hoarding panels.
  for (let i = 0; i < 2; i++) cell('hoard', 512 + i * 256, 0, 256, 256, (w, h) => {
    fill(c, '#b9bcbb', 0, 0, w, h);
    for (let x = 0; x < w; x += 128) { fill(c, 'rgba(50,52,54,0.5)', x, 0, 4, h); fill(c, 'rgba(255,255,255,0.3)', x + 4, 0, 3, h); }
    const g = c.createLinearGradient(0, h * 0.7, 0, h); g.addColorStop(0, 'rgba(70,64,56,0)'); g.addColorStop(1, 'rgba(70,64,56,0.45)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (i === 1) { fill(c, '#e8e8e4', 150, 80, 80, 60); fill(c, '#b02a20', 150, 80, 80, 16); for (let k = 0; k < 4; k++) fill(c, '#555', 158, 104 + k * 8, 60 - k * 6, 3); }
  });
  // Leaf cards.
  for (let i = 0; i < 3; i++) cell('leaf', 512 + i * 128, 256, 128, 128, (w, h) => {
    for (let k = 0; k < 150; k++) {
      const a = r.r(0, 6.28), d = Math.sqrt(r.next()) * 50, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * 0.9;
      const v = 0.5 + (1 - y / h) * 0.6;
      c.fillStyle = `rgb(${(50 + r.r(0, 30)) * v},${(90 + r.r(0, 40)) * v},${30 * v})`;
      c.beginPath(); c.ellipse(x, y, r.r(6, 11), r.r(3, 5), r.r(0, 3.14), 0, 6.3); c.fill();
    }
  });
  // Full-day bus lane sign.
  cell('buslane', 0, 384, 160, 400, (w, h) => {
    fill(c, '#e8b81c', 0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16);
    text(c, 'BUS', w / 2, 60, 52, '#111'); text(c, 'LANE', w / 2, 116, 48, '#111');
    fill(c, '#b8261c', 16, 150, w - 32, 44); text(c, 'FULL DAY', w / 2, 173, 28, '#fff', w - 40);
    ['MON - SAT', '7.30am -', '11.00pm'].forEach((t, i) => text(c, t, w / 2, 240 + i * 50, 30, '#111', w - 30));
  });
  // Bus stop pole board.
  cell('stop', 160, 384, 160, 400, (w, h) => {
    fill(c, '#e9e9e6', 0, 0, w, h); fill(c, '#c8261e', 0, 0, w, 120);
    fill(c, '#fff', 45, 22, 70, 70); fill(c, '#c8261e', 53, 34, 54, 30); fill(c, '#c8261e', 55, 74, 12, 8); fill(c, '#c8261e', 93, 74, 12, 8);
    text(c, '03071', w / 2, 145, 34, '#111');
    ['10', '97', '106', '133', '196', '646'].forEach((t, i) => { const x = 14 + (i % 2) * 70, y = 176 + Math.floor(i / 2) * 70; fill(c, i % 3 ? '#5a2a7a' : '#d86a10', x, y, 62, 56); text(c, t, x + 31, y + 29, 28, '#fff', 56); });
  });
  // Shelter information panel.
  cell('info', 320, 384, 192, 256, (w, h) => {
    fill(c, '#eef0f0', 0, 0, w, h); fill(c, '#2a3a4a', 0, 0, w, 40); text(c, 'Opp So Sofitel', w / 2, 21, 20, '#fff', w - 16);
    for (let k = 0; k < 9; k++) { fill(c, ['#7a3a9a', '#d86a10', '#2a8a4a'][k % 3], 14, 56 + k * 21, 36, 14); fill(c, '#8a9096', 58, 61 + k * 21, r.r(70, 120), 5); }
  });
  // Chevron hazard bands on poles.
  cell('band', 896, 256, 128, 128, (w, h) => {
    fill(c, '#e0b020', 0, 0, w, h); c.strokeStyle = '#151515'; c.lineWidth = 16;
    for (let y = -20; y < h + 40; y += 48) { c.beginPath(); c.moveTo(-10, y); c.lineTo(w / 2, y + 36); c.lineTo(w + 10, y); c.stroke(); }
  });
  // Street name plates.
  ['Robinson Rd', 'McCallum St', 'Boon Tat St'].forEach((t, i) => cell('street', 512, 384 + i * 80, 384, 80, (w, h) => {
    fill(c, '#1d6a45', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 4; c.strokeRect(7, 7, w - 14, h - 14); text(c, t, w / 2, h / 2 + 2, 44, '#f2f2f2', w - 40, 600);
  }));
  // Building lettering.
  cell('name', 320, 640, 704, 112, (w, h) => { fill(c, '#bdbab2', 0, 0, w, h); text(c, '112 ROBINSON', w / 2, h / 2 + 3, 76, '#3a3a3a', w - 40, 600); });
  cell('name', 0, 784, 704, 112, (w, h) => { fill(c, '#2c3236', 0, 0, w, h); text(c, 'SIF BUILDING', w / 2, h / 2 + 3, 76, '#e6e6e2', w - 40, 600); });
  cell('name', 0, 896, 704, 112, (w, h) => { fill(c, '#4a4c4e', 0, 0, w, h); text(c, '80 ROBINSON ROAD', w / 2, h / 2 + 3, 64, '#c89a5a', w - 40, 600); });
  // Event hardware: chevron boards, barrier banners, lamp banners and a gantry banner.
  for (const [i, n] of (['chevL', 'chevR'] as const).entries()) cell(n, i * 512 + 1024, 0, 512, 160, (w, h) => {
    fill(c, '#b3201a', 0, 0, w, h); c.fillStyle = '#f4f2ec';
    for (let k = 0; k < 3; k++) {
      c.save(); c.translate(96 + k * 160, h / 2); c.scale(i ? 1 : -1, 1);
      c.beginPath(); c.moveTo(-45, -58); c.lineTo(5, -58); c.lineTo(50, 0); c.lineTo(5, 58); c.lineTo(-45, 58); c.lineTo(0, 0); c.fill(); c.restore();
    }
  });
  const brands: [string, string, string, string][] = [['#14233c', '#f2f2f2', '#d02a20', 'CHINATOWN SPRINT'], ['#e8e6e0', '#1a1c20', '#d02a20', 'ROBINSON ROAD'], ['#b3201a', '#f6f2ea', '#f0b020', 'NIGHT RACE'], ['#1c1e22', '#f0c030', '#e8e6e0', 'SINGAPORE']];
  brands.forEach(([bg, fg, ac, t], i) => cell('race', 1024 + (i % 2) * 512, 160 + Math.floor(i / 2) * 128, 512, 128, (w, h) => {
    fill(c, bg, 0, 0, w, h); fill(c, ac, 0, h - 22, w, 14); fill(c, ac, 0, 8, w, 5);
    for (let k = 0; k < 6; k++) fill(c, fg, 22 + (k % 2) * 16, 30 + Math.floor(k / 2) * 16 + (k % 2) * 8, 16, 16);
    text(c, t, w / 2 + 20, 58, 52, fg, w - 130, 800);
    for (let k = 0; k < 30; k++) fill(c, 'rgba(0,0,0,0.05)', r.r(0, w), 0, r.r(4, 20), h);
  }));
  for (let i = 0; i < 2; i++) cell('flag', 1024 + i * 128, 416, 128, 384, (w, h) => {
    fill(c, i ? '#14233c' : '#b3201a', 0, 0, w, h); fill(c, '#f0b020', 0, h - 60, w, 16);
    c.save(); c.translate(w / 2, h / 2 - 20); c.rotate(-Math.PI / 2); text(c, i ? 'NIGHT RACE' : 'SPRINT', 0, 0, 60, '#f4f2ec', h - 110, 800); c.restore();
  });
  cell('gantry', 1024, 800, 1024, 128, (w, h) => {
    fill(c, '#14233c', 0, 0, w, h); fill(c, '#d02a20', 0, h - 18, w, 12);
    for (let k = 0; k < 40; k++) for (const x0 of [10, w - 130]) if ((k + Math.floor(k / 6)) % 2 === 0 && k < 30) fill(c, '#e8e8e8', x0 + (k % 6) * 20, 6 + Math.floor(k / 6) * 20, 20, 20);
    text(c, 'CHINATOWN SPRINT', w / 2, 58, 70, '#f4f4f4', w - 320, 800);
  });
  ['100', '50'].forEach((t, i) => cell('dist', 1280 + i * 128, 416, 128, 160, (w, h) => { fill(c, '#eeeeea', 0, 0, w, h); text(c, t, w / 2, h / 2, 64, '#111', w - 16, 800); }));
  cell('marshal', 1536, 416, 128, 128, (w, h) => { fill(c, '#e8e8e4', 0, 0, w, h); fill(c, '#e86a10', 0, 0, w, 36); text(c, 'MARSHAL', w / 2, 19, 22, '#fff', w - 10); text(c, '12', w / 2, 82, 64, '#111'); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return { t, rects };
}

export async function loadStreetKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const { t: atlas, rects } = drawAtlas(), noise = noiseTexture(), grain = grainTexture();
  return {
    tex, atlas, rects, noise, grain,
    env: { value: new THREE.Vector4(1, 0.3, 0, 0) }, tune: { value: new THREE.Vector4(1.2, 1.3, 1.1, 1) },
    bytes: N * NW * 5.33 + 700000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}
