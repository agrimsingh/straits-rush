// Signs and boards for Shenton Way and Park Street, drawn at load.
import * as THREE from 'three';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';
import { grainTexture, type Kit } from '../../../lookdev/stretch/dress/material';

const W = 1024, H = 2048;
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

/** Bus stops 03129 and 03549 and some of their services. */
const STOPS: [string, string, string[]][] = [['03129', 'Shenton Way', ['10', '57', '70', '97', '100', '106', '131', '196']], ['03549', 'Shenton Way Stn Exit 3', ['400']]];
const SVC = ['#5b3a86', '#c8682a', '#2a7a52', '#2a5a9a'];

function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(3129);
  let cx = 0, cy = 0, row = 0;
  const cell = (name: string, w: number, h: number, fn: (w: number, h: number) => void) => {
    if (cx + w > W) { cx = 0; cy += row; row = 0; }
    const x = cx, y = cy; cx += w; row = Math.max(row, h);
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H]);
  };

  // Bus stop pole boards and the name boards on the shelter fascias.
  for (const [code, name, svc] of STOPS) {
    cell('stop', 160, 384, (w, h) => {
      fill(c, '#e4e6e4', 0, 0, w, h); fill(c, '#23508a', 0, 0, w, 100);
      c.fillStyle = '#f0f0f0'; c.beginPath(); c.roundRect(52, 18, 56, 58, 10); c.fill();
      fill(c, '#23508a', 59, 30, 42, 22); fill(c, '#f0f0f0', 58, 74, 12, 10); fill(c, '#f0f0f0', 90, 74, 12, 10);
      disc(c, '#23508a', 64, 64, 5); disc(c, '#23508a', 96, 64, 5);
      fill(c, '#2a8a5a', 0, 100, w, 40); text(c, code, w / 2, 121, 30, '#fff');
      svc.forEach((n, k) => {
        const x = 10 + (k % 2) * 72, y = 152 + Math.floor(k / 2) * 54;
        fill(c, SVC[k % 4]!, x, y, 68, 46); text(c, n, x + 34, y + 24, 28, '#fff', 60);
      });
      grime(c, r, w, h, 0.15);
    });
    cell('fascia', 352, 64, (w, h) => {
      fill(c, '#d8dad8', 0, 0, w, h); fill(c, '#1e3c66', 4, 6, w - 8, h - 12);
      text(c, name, 140, 33, 30, '#f2f2f2', 250, 600); text(c, code, 305, 33, 24, '#ecc040', 70);
    });
  }
  // Timetable boards behind the benches: two columns of services on a pale sheet.
  for (let i = 0; i < 3; i++) cell('table', 240, 192, (w, h) => {
    fill(c, '#e6e6e0', 0, 0, w, h); fill(c, '#3a4a5c', 0, 0, w, 22);
    for (let k = 0; k < 2; k++) {
      const x = 10 + k * 116, col = SVC[(i + k) % 4]!;
      fill(c, col, x, 32, 104, 26); text(c, STOPS[0]![2][(i * 2 + k) % 8]!, x + 30, 46, 22, '#fff');
      fill(c, col, x + 10, 68, 3, h - 84);
      for (let y = 70; y < h - 12; y += 12) { disc(c, col, x + 11, y, 4); fill(c, '#7c7e7e', x + 22, y - 2, r.r(40, 80), 4); }
    }
  });
  // Plain information board of the taxi stand.
  cell('taxiinfo', 160, 192, (w, h) => {
    fill(c, '#e4e4de', 0, 0, w, h); fill(c, '#24508e', 0, 0, w, 34); text(c, 'Taxi Stand', w / 2, 18, 22, '#f2f2f2', 140, 600);
    for (let y = 52; y < h - 20; y += 14) fill(c, '#8a8c8c', 16, y, r.r(70, 128), 5);
  });
  // Route map.
  cell('map', 256, 192, (w, h) => {
    fill(c, '#e2e0d6', 0, 0, w, h); fill(c, '#a8c4d4', 150, 90, 106, 102); fill(c, '#b4c8a0', 20, 110, 70, 60);
    for (let i = 0; i < 5; i++) { const y = 30 + i * 30; stroke(c, SVC[i % 4]!, 5, 10, y, 80 + i * 12, y + 10, 130, 60 + i * 18, 240, 40 + i * 26); }
    disc(c, '#c02a20', 120, 96, 8); frame(c, '#55585a', w, h, 4, 4);
  });
  // Frosted glazing of the Park Street shelter, with a band of pale stems.
  cell('frost', 384, 256, (w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#7c8684'); g.addColorStop(0.4, '#8e9890'); g.addColorStop(0.62, '#7a8676'); g.addColorStop(1, '#6e7470');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // Blurred greenery seen through the glass.
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(${90 + r.r(0, 40)},${110 + r.r(0, 40)},80,0.18)`; c.beginPath(); c.ellipse(r.r(0, w), r.r(110, 170), r.r(20, 50), r.r(12, 28), 0, 0, 6.3); c.fill(); }
    // Two etched bands of upright strokes.
    for (const [y, t] of [[112, 26], [196, 34]] as const) for (let x = 4; x < w; x += r.r(6, 11)) { const k = t * r.r(0.6, 1.2); fill(c, 'rgba(232,236,232,0.6)', x, y - k, r.r(2, 4), k); }
    fill(c, 'rgba(236,240,236,0.5)', 0, 114, w, 3);
    stroke(c, 'rgba(255,255,255,0.08)', 30, 40, 250, 150, 0); stroke(c, 'rgba(255,255,255,0.06)', 14, 220, 250, 320, 0);
  });
  // Dark mesh screen under the tall roof.
  cell('mesh', 256, 128, (w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6a6e70'); g.addColorStop(0.5, '#5a5e5e'); g.addColorStop(1, '#44483f');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { c.fillStyle = 'rgba(50,58,44,0.35)'; c.beginPath(); c.ellipse(r.r(0, w), r.r(70, 128), r.r(20, 40), r.r(14, 30), 0, 0, 6.3); c.fill(); }
    for (let x = 0; x < w; x += 4) fill(c, 'rgba(30,32,34,0.35)', x, 0, 1.5, h);
    for (let x = 6; x < w; x += 16) fill(c, '#34373a', x, 0, 3, h);
  });
  cell('nowalk', 160, 160, () => {
    fill(c, '#eeeee8', 0, 0, 160, 160); walker(c, '#141414', 80, 80, 1.35);
    c.strokeStyle = '#b8261e'; c.lineWidth = 16; c.beginPath(); c.arc(80, 80, 70, 0, 6.3); c.stroke();
    stroke(c, '#b8261e', 14, 34, 126, 126, 34);
  });
  cell('plate', 160, 80, (w, h) => {
    fill(c, '#ececE6', 0, 0, w, h); frame(c, '#1a1a1a', w, h, 6, 3);
    text(c, 'USE CROSSING', 80, 28, 20, '#1a1a1a', 136); text(c, 'AHEAD', 80, 54, 22, '#1a1a1a', 136);
  });
  cell('taxi', 160, 224, (w, h) => {
    fill(c, '#24508e', 0, 0, w, h); frame(c, '#ececec', w, h, 8, 5);
    fill(c, '#e0b020', 16, 18, w - 32, 44); text(c, 'E19', 80, 41, 34, '#1a1a1a');
    text(c, 'Taxi', 80, 106, 50, '#f2f2f2'); text(c, 'Stop', 80, 160, 46, '#f2f2f2');
    grime(c, r, w, h, 0.12);
  });
  cell('taxiroof', 320, 64, (w, h) => {
    fill(c, '#24508e', 0, 0, w, h); frame(c, '#ececec', w, h, 6, 3);
    text(c, 'Park Street', 120, 34, 34, '#f2f2f2', 200, 600); fill(c, '#e0b020', 232, 14, 72, 36); text(c, 'B01', 268, 33, 28, '#1a1a1a');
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
  cell('dropoff', 256, 160, (w, h) => {
    fill(c, '#24508e', 0, 0, w, h); frame(c, '#ececec', w, h, 8, 5);
    text(c, 'Taxis', 128, 52, 44, '#f2f2f2'); text(c, 'Drop-Off Point', 128, 108, 32, '#f2f2f2', 220, 600);
    grime(c, r, w, h, 0.12);
  });
  cell('overpass', 160, 208, (w, h) => {
    fill(c, '#24508e', 0, 0, w, h); frame(c, '#ececec', w, h, 8, 5);
    stroke(c, '#f2f2f2', 9, 30, 130, 60, 130, 60, 108, 84, 108, 84, 86, 108, 86, 108, 64, 132, 64);
    walker(c, '#f2f2f2', 62, 62, 0.9);
    stroke(c, '#f2f2f2', 9, 120, 170, 42, 170); poly(c, '#f2f2f2', 30, 170, 56, 152, 56, 188);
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
