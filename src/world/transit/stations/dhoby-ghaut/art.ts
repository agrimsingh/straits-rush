/** Self-made renditions after the station's public art, painted into one shared texture. */
import type { G } from '../../kit/atlas';
import { Rng } from '../../../../core/rng';
import { ART_PX, ART_RECTS, type ArtKey } from './common';

const TAU = Math.PI * 2;
const circ = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const ell = (g: G, c: string, x: number, y: number, a: number, b: number, rot = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, rot, 0, TAU); g.fill(); };
const poly = (g: G, c: string, p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const line = (g: G, c: string, w: number, p: number[]) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const bg = (g: G, c: string, w: number, h: number) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };
function spiral(g: G, c: string, x: number, y: number, r: number, w: number, turns = 2.2, ph = 0) {
  const p: number[] = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40, a = ph + t * turns * TAU; p.push(x + Math.cos(a) * r * t, y + Math.sin(a) * r * t); }
  line(g, c, w, p);
}
function blob(g: G, r: Rng, c: string, x: number, y: number, R: number, n = 9, sq = 1) {
  const pts: number[][] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = R * r.range(0.65, 1.25); pts.push([x + Math.cos(a) * k * sq, y + Math.sin(a) * k]); }
  g.fillStyle = c; g.beginPath();
  for (let i = 0; i <= n; i++) { const a = pts[i % n], b = pts[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (!i) g.moveTo(mx, my); else g.quadraticCurveTo(a[0], a[1], mx, my); }
  g.fill();
}
function key(g: G, c: string, x: number, y: number, n: number, s: number) {
  for (let i = 0; i < n; i++) { const a = x + i * s; line(g, c, s * 0.14, [a, y + s, a, y, a + s * 0.8, y, a + s * 0.8, y + s * 0.7, a + s * 0.3, y + s * 0.7, a + s * 0.3, y + s * 0.35, a + s * 0.5, y + s * 0.35]); }
}
function flower(g: G, c: string, core: string, x: number, y: number, r: number, n = 8) {
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU; ell(g, c, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.45, r * 0.22, a); }
  circ(g, core, x, y, r * 0.3);
}

function curve(g: G, c: string, w: number, p: number[]) {
  g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  g.lineTo(p[p.length - 2], p[p.length - 1]); g.stroke();
}
function shape(g: G, c: string, p: number[], edge?: string, w = 3) {
  const n = p.length / 2, X = (i: number) => p[((i + n) % n) * 2], Y = (i: number) => p[((i + n) % n) * 2 + 1];
  g.fillStyle = c; g.beginPath(); g.moveTo((X(0) + X(1)) / 2, (Y(0) + Y(1)) / 2);
  for (let i = 1; i <= n; i++) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
  g.closePath(); g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = w; g.stroke(); }
}
const arc = (g: G, c: string, x: number, y: number, r: number, w: number, a0 = 0, a1 = TAU) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'butt'; g.beginPath(); g.arc(x, y, Math.max(0.5, r), a0, a1); g.stroke(); };
function speckle(g: G, r: Rng, cols: string[], x0: number, y0: number, x1: number, y1: number, n: number, s = 5) {
  for (let i = 0; i < n; i++) { g.fillStyle = r.pick(cols); g.fillRect(r.range(x0, x1), r.range(y0, y1), s * r.range(0.6, 1.6), s * r.range(0.6, 1.4)); }
}
/** Breaking wave with foam claws, after blue-and-white porcelain. */
function wave(g: G, x: number, y: number, R: number, flip: number, dark: string, mid: string, pale: string) {
  g.save(); g.translate(x, y); g.scale(flip, 1);
  shape(g, mid, [-R * 1.3, R * 0.9, -R * 0.9, -R * 0.2, -R * 0.2, -R, R * 0.7, -R * 0.9, R * 1.05, -R * 0.2, R * 0.6, R * 0.1, R * 0.35, -R * 0.3, -R * 0.1, 0, R * 0.1, R * 0.6, R * 1.2, R * 0.9]);
  for (let k = 0; k < 6; k++) {
    const o = k * R * 0.11;
    curve(g, k % 2 ? pale : dark, R * 0.06, [-R * 1.15 + o, R * 0.85, -R * 0.8 + o, -R * 0.1 + o * 0.4, -R * 0.2 + o * 0.5, -R * 0.85 + o, R * 0.6 - o * 0.6, -R * 0.75 + o, R * 0.9 - o, -R * 0.25]);
  }
  for (let k = 0; k < 16; k++) {
    const a = PI_ + (k / 15) * PI_ * 1.05, cx = Math.cos(a) * R * 0.98, cy = Math.sin(a) * R * 0.98 - R * 0.05;
    circ(g, pale, cx, cy, R * (0.07 + (k % 3) * 0.025));
    if (k % 2) line(g, pale, R * 0.05, [cx, cy, cx + Math.cos(a + 0.5) * R * 0.2, cy + Math.sin(a + 0.5) * R * 0.2]);
  }
  g.restore();
}
const PI_ = Math.PI;
function peony(g: G, x: number, y: number, R: number, c: string, edge: string, core: string) {
  for (let ring = 0; ring < 3; ring++) {
    const n = 9 - ring * 2, rr = R * (1 - ring * 0.3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring;
      g.save(); g.translate(x, y); g.rotate(a);
      shape(g, ring === 1 ? edge : c, [0, 0, rr * 0.6, -rr * 0.4, rr * 1.1, -rr * 0.15, rr, rr * 0.2, rr * 0.6, rr * 0.4], ring === 1 ? c : edge, Math.max(1.5, R * 0.05));
      g.restore();
    }
  }
  circ(g, core, x, y, R * 0.2);
}
function leaf(g: G, c: string, x: number, y: number, L: number, a: number) {
  g.save(); g.translate(x, y); g.rotate(a); shape(g, c, [0, 0, L * 0.5, -L * 0.3, L, 0, L * 0.5, L * 0.3]); g.restore();
}

/** Interchange wall: earthy mosaic drifting into a patchwork of blue-and-white ceramics. */
function mural(g: G, w: number, h: number) {
  const r = new Rng('interchange');
  const gr = g.createLinearGradient(0, 0, 1200, 0); gr.addColorStop(0, '#d8cbb8'); gr.addColorStop(0.5, '#c4b3a4'); gr.addColorStop(0.8, '#a49aa0'); gr.addColorStop(1, '#3c4468');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const earth = ['#e2d6c2', '#c8b09a', '#b49a8c', '#d4b8a8', '#a8a098', '#e8e0d4', '#bfa48a'];
  g.globalAlpha = 0.55;
  for (let i = 0; i < 70; i++) blob(g, r, r.pick(earth), r.range(0, 1000), r.range(0, h), r.range(25, 90), 9, 1.3);
  g.globalAlpha = 1;
  speckle(g, r, ['rgba(255,250,240,.35)', 'rgba(120,100,90,.25)', 'rgba(200,150,130,.3)'], 0, 0, 1100, h, 2600, 6);
  // drifting ovals and figures
  for (let i = 0; i < 26; i++) {
    const x = r.range(40, 900), y = r.range(50, h - 50), a = r.range(10, 30), b = a * r.range(1.1, 1.9), rot = r.range(-0.5, 0.5);
    ell(g, r.pick(['#efe6d8', '#c89a88', '#9c8e8a', '#d8c0a0', '#b8b0b4']), x, y, a, b, rot);
    if (i % 3 === 0) ell(g, r.pick(['#8a6a60', '#e8dcc8']), x + 3, y + 4, a * 0.5, b * 0.55, rot);
  }
  for (let i = 0; i < 18; i++) { const x = r.range(0, 900), y = r.range(20, h - 20); curve(g, r.pick(['rgba(110,95,90,.5)', 'rgba(245,238,225,.7)']), r.range(3, 8), [x, y, x + 60, y - 50, x + 120, y + 20, x + 190, y - 30]); }
  // the dusk zone
  g.globalAlpha = 0.6;
  for (let i = 0; i < 40; i++) blob(g, r, r.pick(['#4a4a60', '#5c5a78', '#34364a', '#6e6478', '#7a7a90', '#8a8090']), 700 + i * 10 + r.range(-60, 60), r.range(90, 320), r.range(18, 55), 10);
  g.globalAlpha = 1;
  speckle(g, r, ['#e8e0d0', '#c8a060', '#8a90b8', '#d08070'], 720, 60, 1100, 340, 500, 4);
  for (let i = 0; i < 16; i++) spiral(g, r.pick(['#2c2e40', '#7a6458', '#ece4d4', '#b08850']), r.range(620, 1120), r.range(40, h - 40), r.range(12, 28), 4, 2.4, r.range(0, 6));
  for (let i = 0; i < 12; i++) flower(g, r.pick(['#e8e4dc', '#c8a050', '#6a78a8']), '#3a3a50', r.range(700, 1100), r.range(30, h - 30), r.range(10, 20), 6);
  key(g, '#4a5688', 860, 300, 9, 20);
  // ceramic patchwork
  const T = 64, blues = ['#1a2a60', '#2c4c98', '#4f78b8', '#8eaed4', '#c4d2e0', '#ecebe4', '#e4e2da'];
  for (let x = 1024; x < w; x += T) for (let y = 0; y < h; y += T) {
    if (x < 1216 && r.chance((1216 - x) / 220)) continue;
    g.save(); g.beginPath(); g.rect(x, y, T, T); g.clip(); g.translate(x + T / 2, y + T / 2); g.rotate(r.int(0, 4) * Math.PI / 2);
    const warm = x < 1470 && r.chance(0.5);
    const b = warm ? r.pick(['#c8604a', '#e0a088', '#1e2c5c', '#e8d8c0', '#d88a70']) : r.pick(blues);
    const f = warm ? r.pick(['#f4e4cc', '#8a3028', '#1c2c66', '#e8b060']) : ['#ecebe4', '#e4e2da', '#c4d2e0'].includes(b) ? r.pick(blues.slice(0, 3)) : r.pick(blues.slice(3));
    g.fillStyle = b; g.fillRect(-T / 2, -T / 2, T, T);
    const k = r.int(0, 8);
    if (k === 0) for (let q = 0; q < 4; q++) arc(g, f, -32, -32, 12 + q * 13, 6);
    else if (k === 1) spiral(g, f, 0, 0, 28, 5);
    else if (k === 2) peony(g, 0, 0, 27, f, b, '#d8a040');
    else if (k === 3) { poly(g, f, [-32, 32, 32, -32, 32, 32]); circ(g, b, 14, 14, 9); circ(g, f, -14, -14, 7); }
    else if (k === 4) for (let i = -3; i <= 3; i++) curve(g, f, 4, [-34, i * 11, -16, i * 11 - 10, 0, i * 11, 16, i * 11 + 10, 34, i * 11]);
    else if (k === 5) { for (let i = 0; i < 5; i++) leaf(g, f, -20 + i * 8, 24 - i * 10, 26, -1 + (i % 2) * 1.2); }
    else if (k === 6) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { circ(g, f, i * 20, j * 20, 7); circ(g, b, i * 20, j * 20, 3); }
    else { key(g, f, -30, -24, 3, 20); key(g, f, -30, 4, 3, 20); }
    g.strokeStyle = 'rgba(20,24,40,.45)'; g.lineWidth = 2; g.strokeRect(-T / 2, -T / 2, T, T);
    g.restore();
  }
  // large gestures sweeping over the tiles
  for (let i = 0; i < 12; i++) {
    const x = 1180 + i * 72 + r.range(-20, 20), y = r.range(70, h - 70), R = r.range(40, 85), a = r.range(0, TAU), warm = x < 1450;
    const c1 = warm ? r.pick(['#e8a088', '#c8503a', '#f0dcc0']) : r.pick(['#eef0ee', '#1a2a60', '#7a9ccc']), c2 = c1 === '#1a2a60' || c1 === '#c8503a' ? '#e8ecf0' : '#22366e';
    if (i % 4 === 0) { circ(g, c1, x, y, R * 0.8); circ(g, c2, x + R * 0.25, y - R * 0.1, R * 0.6); arc(g, c1, x + R * 0.25, y - R * 0.1, R * 0.35, 6); }
    else if (i % 4 === 1) peony(g, x, y, R * 0.75, c1, c2, '#d8a040');
    else if (i % 4 === 2) wave(g, x, y, R * 0.9, i % 8 === 2 ? 1 : -1, '#1a2a60', '#3c64a8', '#eef0ee');
    else for (let q = 0; q < 4; q++) arc(g, q % 2 ? c2 : c1, x, y, R - q * 12, 10, a, a + 3.6);
  }
  for (let i = 0; i < 40; i++) leaf(g, r.pick(['#1a2a60', '#eef0ee', '#5a80c0']), r.range(1250, w), r.range(0, h), r.range(20, 40), r.range(0, TAU));
}

function floorMosaic(g: G, w: number, h: number) {
  const r = new Rng('floor');
  bg(g, '#cbbfa8', w, h);
  const pal = ['#b8a88c', '#d8ccb4', '#a89880', '#c4ac88', '#e0d6c2', '#9a8c7c'];
  for (let i = 0; i < 46; i++) { const x = r.range(-80, w), y = r.range(-60, h), s = r.range(80, 220); poly(g, r.pick(pal), [x, y, x + s, y + r.range(-40, 40), x + s * r.range(0.6, 1.1), y + s * 0.7, x - r.range(0, 40), y + s * 0.6]); }
  speckle(g, r, ['rgba(255,250,235,.4)', 'rgba(90,75,60,.3)'], 0, 0, w, h, 3000, 6);
  // dark sweeping bands
  for (let i = 0; i < 5; i++) { const y = 60 + i * 100; curve(g, i % 2 ? '#4a4440' : '#6a5e54', r.range(14, 30), [-20, y, 250, y - 90 + r.range(0, 60), 500, y + 40, 760, y - 60, 1050, y + 20]); }
  const motifs: [number, number, number][] = [[170, 150, 95], [430, 340, 120], [640, 140, 90], [860, 330, 110], [190, 390, 70], [880, 110, 60], [400, 110, 55], [660, 400, 60]];
  motifs.forEach(([x, y, R], i) => {
    g.save(); g.translate(x, y); g.rotate(i * 1.3);
    if (i % 3 === 0) { circ(g, '#2c2a2a', 0, 0, R); circ(g, '#e6dece', R * 0.3, -R * 0.1, R * 0.72); circ(g, '#5a5048', R * 0.45, 0, R * 0.36); circ(g, '#c8b898', R * 0.5, 0, R * 0.15); }
    else if (i % 3 === 1) { circ(g, '#e6dece', 0, 0, R); spiral(g, '#2c2a2a', 0, 0, R * 0.95, R * 0.16, 2.6); }
    else { circ(g, '#3a3634', 0, 0, R); for (let k = 0; k < 12; k++) leaf(g, '#e6dece', 0, 0, R * 0.95, (k / 12) * TAU); circ(g, '#8a6a48', 0, 0, R * 0.25); }
    g.restore();
  });
  for (let i = 0; i < 4; i++) { const x = r.range(60, w - 200), y = r.range(80, h - 100); key(g, i % 2 ? '#efe8da' : '#3a3634', x, y, 5, 24); }
  g.strokeStyle = '#3a3634'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16);
}

function pillar(g: G, w: number, h: number, i: number) {
  const r = new Rng('pillar' + i);
  const [b, m, f, a] = [['#101c44', '#2f5aa8', '#eef1f4', '#8fb0dc'], ['#e8e6de', '#3a62a8', '#14245a', '#c8603a'], ['#d8a83a', '#b87820', '#f6e6b0', '#8a4a18'], ['#e6e0cc', '#3c7a5a', '#1e4a3a', '#d8a030']][i];
  bg(g, b, w, h);
  const wrap = (x: number, fn: (x: number) => void) => { fn(x); fn(x - w); fn(x + w); };
  if (i === 2) {
    // golden swirls
    for (let k = 0; k < 34; k++) {
      const x0 = r.range(0, w), y = r.range(0, h), R = r.range(50, 110), c = r.pick([m, f, a, '#e8c060']);
      wrap(x0, (x) => { for (let q = 0; q < 5; q++) arc(g, q % 2 ? c : b, x, y, R - q * 9, 8, k, k + 4); spiral(g, f, x, y, R * 0.4, 4); });
    }
    for (let k = 0; k < 5; k++) { const x0 = r.range(0, w), y = 60 + k * 95; wrap(x0, (x) => peony(g, x, y, 40, f, m, a)); }
  } else if (i === 0) {
    for (let k = 0; k < 8; k++) {
      const x0 = (k * 197) % w, y = 50 + k * 62;
      wrap(x0, (x) => wave(g, x, y, 78, k % 2 ? 1 : -1, b, m, f));
    }
    for (let k = 0; k < 6; k++) { const x0 = (k * 197 + 250) % w, y = 40 + k * 85; wrap(x0, (x) => { spiral(g, a, x, y, 30, 5); }); }
  } else {
    for (let k = 0; k < 7; k++) { const x0 = k * 75; wrap(x0, (x) => curve(g, f, 5, [x, h + 10, x + 60, 400, x - 40, 280, x + 50, 150, x, -10])); }
    for (let k = 0; k < 60; k++) { const x0 = r.range(0, w), y = r.range(0, h), an = r.range(0, TAU); wrap(x0, (x) => leaf(g, k % 2 ? m : f, x, y, 34, an)); }
    for (let k = 0; k < 9; k++) { const x0 = (k * 173) % w, y = 40 + k * 54; wrap(x0, (x) => peony(g, x, y, 44, i === 1 ? '#c8d6ec' : '#f4d8a0', f, a)); }
  }
  g.fillStyle = f; g.fillRect(0, h - 40, w, 40); key(g, b, 2, h - 34, 16, 32);
  g.fillStyle = f; g.fillRect(0, 0, w, 14);
}

/** Pictographs after Universal Language: dancer, rider, fish, bird. */
function glyph(g: G, c: string, x: number, y: number, s: number, k: number) {
  g.save(); g.translate(x, y); g.scale(s, s);
  const L = (p: number[]) => line(g, c, 0.09, p);
  switch (k % 6) {
    case 0: circ(g, c, 0, -0.7, 0.14); L([0, -0.5, 0, 0.1]); L([-0.5, -0.6, -0.25, -0.3, 0.25, -0.3, 0.5, -0.6]); L([-0.4, 0.7, -0.3, 0.35, 0, 0.1, 0.3, 0.35, 0.4, 0.7]); break;
    case 1: L([-0.7, 0.1, 0.5, 0.1, 0.75, -0.3]); for (const q of [-0.6, -0.35, 0.25, 0.45]) L([q, 0.1, q, 0.6]); circ(g, c, 0, -0.65, 0.12); L([0, -0.5, 0, 0.1]); L([-0.3, -0.3, 0.3, -0.4]); break;
    case 2: poly(g, c, [-0.7, 0, -0.2, -0.35, 0.4, -0.2, 0.8, -0.4, 0.7, 0, 0.8, 0.4, 0.4, 0.2, -0.2, 0.35]); break;
    case 3: L([-0.8, -0.3, -0.4, -0.5, 0, 0, 0.4, -0.5, 0.8, -0.3]); L([0, -0.1, 0, 0.6]); poly(g, c, [-0.2, 0.7, 0, 0.4, 0.2, 0.7]); break;
    case 4: circ(g, c, -0.2, -0.65, 0.13); L([-0.2, -0.5, -0.2, 0.1, -0.5, 0.7]); L([-0.2, 0.1, 0.1, 0.7]); L([-0.2, -0.3, 0.4, -0.3]); g.strokeStyle = c; g.lineWidth = 0.07; g.beginPath(); g.arc(0.2, -0.3, 0.5, -1.2, 1.2); g.stroke(); break;
    default: ell(g, c, 0, 0, 0.55, 0.25); L([0.4, -0.1, 0.7, -0.5]); L([0.7, -0.5, 0.6, -0.85]); L([0.7, -0.5, 0.9, -0.75]); for (const q of [-0.4, -0.2, 0.2, 0.4]) L([q, 0.1, q * 1.2, 0.6]);
  }
  g.restore();
}
function glassMural(g: G, w: number, h: number) {
  const r = new Rng('universal');
  bg(g, '#b9b3a6', w, h);
  speckle(g, r, ['rgba(80,75,70,.25)', 'rgba(240,235,225,.3)'], 0, 0, w, h, 2500, 5);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
    const x = i * 128 + 64, y = j * 128 + 64;
    if (Math.hypot(x - w / 2, y - h / 2) < 230) continue;
    g.fillStyle = r.pick(['#8e887e', '#a39c90', '#7c776f']); g.fillRect(x - 58, y - 58, 116, 116);
    glyph(g, '#ddd6c6', x, y, 46, r.int(0, 6));
  }
  circ(g, '#4a4640', w / 2, h / 2, 236); circ(g, '#cfc8b8', w / 2, h / 2, 222);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.save(); g.translate(w / 2 + Math.cos(a) * 172, h / 2 + Math.sin(a) * 172); g.rotate(a + Math.PI / 2); glyph(g, i % 2 ? '#7a3a2a' : '#4a4640', 0, 0, 34, i); g.restore(); }
  circ(g, '#7a3a2a', w / 2, h / 2, 120); circ(g, '#d8d0be', w / 2, h / 2, 112);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; line(g, '#b08a50', 5, [w / 2 + Math.cos(a) * 80, h / 2 + Math.sin(a) * 80, w / 2 + Math.cos(a) * 104, h / 2 + Math.sin(a) * 104]); }
  glyph(g, '#3a3632', w / 2, h / 2, 72, 0);
}

/** Half-length musician or dancer in flat, bright colour. */
function dancer(g: G, w: number, h: number, i: number) {
  const r = new Rng('lantern' + i);
  const gr = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.75); gr.addColorStop(0, '#fbfaf6'); gr.addColorStop(1, '#dcdad4'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const [dress, trim, skin, shade] = [['#8ccf6a', '#f2c83a', '#f2c4b0', '#d89a88'], ['#2f8a58', '#f0a0c0', '#c08060', '#9a5c44'], ['#d8484a', '#f2c040', '#eab898', '#c89078'], ['#3c6cc4', '#f4e0a0', '#d49a78', '#b07a5c']][i];
  for (let k = 0; k < 16; k++) circ(g, r.pick(['#f6dc78', '#b0dcf2', '#f6bcd0', '#c0e4a8']), r.range(20, w - 20), r.range(20, h - 20), r.range(5, 14));
  g.save();
  if (i % 2) { g.translate(w, 0); g.scale(-1, 1); }
  const x = 225, hair = '#2a1e22';
  // hair behind
  shape(g, hair, [x - 44, 100, x - 40, 50, x, 40, x + 42, 52, x + 48, 110, x + 60, 210, x + 30, 230, x - 30, 200]);
  // torso
  shape(g, dress, [x - 30, 150, x - 95, 170, x - 105, 260, x - 80, 420, x + 90, 420, x + 100, 260, x + 92, 170, x + 30, 150]);
  shape(g, skin, [x - 16, 120, x + 16, 120, x + 20, 160, x + 40, 172, x, 215, x - 40, 172, x - 20, 160]);
  // sash and embroidery
  shape(g, trim, [x - 95, 175, x - 60, 165, x + 95, 330, x + 90, 390]);
  for (let k = 0; k < 9; k++) circ(g, dress, x - 62 + k * 17, 185 + k * 20, 5);
  for (let k = 0; k < 14; k++) flower(g, k % 2 ? trim : '#fff4f0', shade, r.range(x - 70, x + 75), r.range(250, 390), 9, 5);
  for (let k = 0; k < 13; k++) { const a = Math.PI * (0.12 + (k / 12) * 0.76); circ(g, k % 2 ? '#f2c040' : '#fff0f4', x + Math.cos(a) * 42, 165 + Math.sin(a) * 52, 7); }
  // face
  shape(g, skin, [x - 34, 80, x - 32, 125, x - 12, 150, x + 12, 150, x + 32, 125, x + 34, 80, x, 60]);
  shape(g, hair, [x - 42, 105, x - 36, 55, x, 46, x + 38, 56, x + 42, 105, x + 22, 78, x, 72, x - 22, 78]);
  for (const s of [-1, 1]) {
    shape(g, '#fff', [x + s * 6, 106, x + s * 15, 99, x + s * 25, 105, x + s * 15, 110]);
    circ(g, '#2a1a18', x + s * 15, 105, 4);
    curve(g, hair, 3, [x + s * 5, 104, x + s * 15, 98, x + s * 26, 104]);
    curve(g, hair, 3, [x + s * 6, 94, x + s * 16, 89, x + s * 26, 93]);
    ell(g, 'rgba(230,110,120,.35)', x + s * 20, 122, 8, 5);
    circ(g, '#f2c040', x + s * 34, 124, 5); line(g, '#f2c040', 3, [x + s * 34, 126, x + s * 34, 140]);
  }
  curve(g, shade, 2.5, [x, 108, x - 4, 120, x + 3, 122]);
  shape(g, '#c83a4a', [x - 11, 131, x, 128, x + 11, 131, x, 140]);
  // headdress
  for (let k = -4; k <= 4; k++) { const a = -Math.PI / 2 + k * 0.3; line(g, '#e8b030', 4, [x + Math.cos(a) * 36, 92 + Math.sin(a) * 40, x + Math.cos(a) * 62, 92 + Math.sin(a) * 70]); circ(g, k % 2 ? trim : '#f2c040', x + Math.cos(a) * 62, 92 + Math.sin(a) * 70, 6); }
  for (let k = -3; k <= 3; k++) { const a = -Math.PI / 2 + k * 0.36; flower(g, k % 2 ? '#f2c040' : '#f08aa8', '#fff', x + Math.cos(a) * 40, 92 + Math.sin(a) * 42, 10, 6); }
  const arm = (p: number[]) => {
    curve(g, dress, 40, p.slice(0, 4)); curve(g, skin, 24, p.slice(2));
    const hx = p[p.length - 2], hy = p[p.length - 1], px = p[p.length - 4], py = p[p.length - 3], a = Math.atan2(hy - py, hx - px);
    g.save(); g.translate(hx, hy); g.rotate(a);
    for (let k = 0; k < 3; k++) line(g, k % 2 ? '#f2c040' : trim, 4, [-22 - k * 7, -12, -22 - k * 7, 12]);
    ell(g, skin, 6, 0, 16, 13);
    for (let k = -2; k <= 1; k++) line(g, skin, 6, [14, k * 6 + 3, 36 - Math.abs(k + 0.5) * 4, k * 9 + 4]);
    line(g, skin, 6, [4, -10, 16, -22]);
    g.restore();
  };
  if (i === 0) {
    arm([x + 85, 190, x + 130, 270, x + 120, 200]);
    circ(g, '#4a8ad0', 95, 285, 105); circ(g, '#f6f6f2', 95, 285, 90);
    for (let k = 0; k < 20; k++) { const a = (k / 20) * TAU; leaf(g, k % 2 ? '#8ab8e8' : '#5a9ad8', 95 + Math.cos(a) * 20, 285 + Math.sin(a) * 20, 62, a); circ(g, '#f2c040', 95 + Math.cos(a) * 98, 285 + Math.sin(a) * 98, 4); }
    flower(g, '#6ab04a', '#f2c040', 95, 285, 28, 8);
    arm([x - 85, 190, x - 110, 250, x - 80, 300]);
  } else if (i === 1) {
    arm([x + 85, 190, x + 125, 280, x + 60, 320]);
    arm([x - 85, 190, x - 140, 250, x - 130, 150]);
    shape(g, trim, [x - 85, 350, x + 90, 350, x + 95, 420, x - 90, 420]);
    for (let k = 0; k < 8; k++) circ(g, '#f2c040', x - 70 + k * 21, 370, 6);
  } else if (i === 2) {
    // pipa
    shape(g, '#c8843a', [x - 150, 330, x - 110, 270, x - 20, 240, x - 10, 270, x - 70, 360, x - 130, 380], '#7a4a1a', 4);
    line(g, '#6a3a1a', 14, [x - 30, 262, x + 90, 190]); line(g, '#f4e8d0', 2, [x - 120, 330, x + 90, 192]);
    arm([x - 85, 190, x - 130, 270, x - 100, 320]); arm([x + 85, 190, x + 120, 270, x + 60, 215]);
  } else {
    // kompang
    ell(g, '#8a4a24', x - 120, 250, 70, 80); ell(g, '#f0dcb0', x - 125, 250, 60, 70); arc(g, '#c8a070', x - 125, 250, 40, 4);
    arm([x - 85, 190, x - 120, 300, x - 150, 320]); arm([x + 85, 190, x + 110, 290, x - 40, 270]);
  }
  g.restore();
}
function mask(g: G, w: number, h: number, i: number) {
  const [b, a, c, d] = [['#f2eee6', '#1e1e24', '#d83a3a', '#2a5ab0'], ['#f4c8c0', '#2a2030', '#e05a7a', '#3a8a6a'], ['#3a8a5a', '#141414', '#e8c040', '#f2eee6']][i];
  bg(g, '#e8e6e0', w, h);
  const x = w / 2;
  shape(g, b, [x - 70, 70, x, 40, x + 70, 70, x + 72, 170, x + 40, 235, x, 248, x - 40, 235, x - 72, 170], '#555', 2);
  shape(g, d, [x - 80, 80, x - 60, 20, x, 5, x + 60, 20, x + 80, 80, x, 60]);
  for (let k = 0; k < 7; k++) circ(g, k % 2 ? c : '#f2c040', 22 + k * 21, 50 - Math.sin((k / 6) * Math.PI) * 22, 10);
  shape(g, c, [x - 14, 70, x, 60, x + 14, 70, x + 10, 150, x + 22, 180, x, 190, x - 22, 180, x - 10, 150]);
  for (const s of [-1, 1]) {
    shape(g, c, [x + s * 12, 115, x + s * 40, 95, x + s * 68, 100, x + s * 62, 160, x + s * 35, 185, x + s * 18, 160]);
    shape(g, a, [x + s * 12, 128, x + s * 40, 112, x + s * 70, 108, x + s * 55, 140, x + s * 30, 142]);
    shape(g, '#fff', [x + s * 22, 130, x + s * 40, 122, x + s * 56, 122, x + s * 40, 136]); circ(g, '#111', x + s * 40, 129, 5);
    curve(g, a, 8, [x + s * 14, 108, x + s * 40, 88, x + s * 68, 84]);
    spiral(g, d, x + s * 45, 170, 12, 4, 1.6);
  }
  shape(g, '#b8202a', [x - 26, 208, x, 202, x + 26, 208, x, 226]); line(g, '#fff', 3, [x - 14, 210, x + 14, 210]);
}
/** Heritage mural: washermen at the stream and the neighbourhood's landmarks. */
function comic(g: G, w: number, h: number) {
  const r = new Rng('comic'), ink = '#3a2c28';
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#7cc0e4'); gr.addColorStop(0.7, '#f8e8c4'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const R = (c: string, x: number, y: number, a: number, b: number) => { g.fillStyle = c; g.fillRect(x, y, a, b); g.strokeStyle = ink; g.lineWidth = 2; g.strokeRect(x, y, a, b); };
  for (let i = 0; i < 7; i++) blob(g, r, 'rgba(255,255,255,.8)', r.range(0, w), r.range(20, 70), 18, 8, 2.4);
  // MacDonald House
  R('#b0503a', 40, 50, 130, 140); R('#e8dcc4', 36, 44, 138, 10);
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { g.fillStyle = '#f0dcc0'; g.fillRect(48 + i * 17, 62 + j * 17, 10, 11); }
  // Istana
  R('#f6f2e6', 330, 110, 240, 80); R('#e8e0cc', 410, 80, 80, 110); poly(g, '#f6f2e6', [405, 80, 450, 55, 495, 80]); line(g, ink, 2, [405, 80, 450, 55, 495, 80, 405, 80]);
  for (let i = 0; i < 12; i++) R('#ffffff', 338 + i * 19, 122, 7, 68);
  R('#d8d0bc', 325, 104, 250, 8);
  // National Museum dome
  R('#efe8d8', 600, 120, 150, 70); circ(g, '#b8a888', 675, 118, 42); arc(g, ink, 675, 118, 42, 2, Math.PI, TAU); R('#efe8d8', 625, 115, 100, 75);
  for (let i = 0; i < 6; i++) R('#fff', 632 + i * 16, 128, 6, 62);
  // The Cathay
  R('#e6d6b4', 850, 40, 70, 150); R('#d8c49c', 870, 18, 30, 172); for (let j = 0; j < 8; j++) { g.fillStyle = '#8a6a50'; g.fillRect(856, 52 + j * 16, 10, 8); g.fillRect(904, 52 + j * 16, 10, 8); }
  for (let i = 0; i < 22; i++) { const x = i * 50 + r.range(-10, 10), y = 180 + r.range(-6, 6); R('#6a4a30', x - 3, y, 6, 20); blob(g, r, r.pick(['#4a8a4a', '#6aa04a', '#3a7a50']), x, y - 6, r.range(16, 26)); }
  g.fillStyle = '#8ab060'; g.fillRect(0, 192, w, 14);
  g.fillStyle = '#4a90c0'; g.fillRect(0, 206, w, 50);
  for (let i = 0; i < 50; i++) { const x = r.range(0, w), y = r.range(212, 252); curve(g, '#c4e4f4', 2.5, [x, y, x + 10, y - 4, x + 20, y, x + 30, y - 3]); }
  const cloth = ['#e85a5a', '#f0c040', '#ffffff', '#5a8ae0', '#e88ac0', '#8ac06a'];
  for (const x0 of [185, 760, 930]) {
    const L = x0 === 760 ? 80 : 90;
    line(g, '#5a4030', 4, [x0, 130, x0, 200]); line(g, '#5a4030', 4, [x0 + L, 130, x0 + L, 200]); line(g, ink, 2, [x0, 134, x0 + L, 136]);
    for (let k = 0; k < 4; k++) R(r.pick(cloth), x0 + 6 + k * (L / 4.3), 135, 15, r.range(22, 38));
  }
  for (let i = 0; i < 8; i++) {
    const x = 70 + i * 125 + r.range(-15, 15), s = i % 2 ? 1 : -1, skin = '#8a5a3a';
    ell(g, '#8a847c', x + s * 26, 226, 20, 8);
    line(g, skin, 6, [x - 5, 205, x - 7, 232]); line(g, skin, 6, [x + 5, 205, x + 8, 232]);
    shape(g, '#f6f0e4', [x - 11, 212, x - 9, 182, x + s * 6 - 8, 172, x + s * 6 + 10, 176, x + 11, 212], ink, 2);
    circ(g, skin, x + s * 6, 164, 9); shape(g, '#fff', [x + s * 6 - 11, 162, x + s * 6, 150, x + s * 6 + 11, 162], ink, 1.5);
    curve(g, skin, 5, [x + s * 6, 180, x + s * 20, 176, x + s * 24, 160]);
    shape(g, r.pick(cloth), [x + s * 22, 160, x + s * 40, 150, x + s * 48, 175, x + s * 34, 185], ink, 1.5);
  }
}
/** Floor emblem beneath the lanterns. */
function emblem(g: G, w: number, h: number) {
  bg(g, '#26324a', w, h);
  g.save(); g.translate(w / 2, h / 2);
  for (let k = 0; k < 4; k++) {
    g.rotate(Math.PI / 2);
    shape(g, '#e8e4dc', [10, -10, 60, -70, 120, -60, 80, -40, 50, 0, 30, 20]);
    shape(g, '#e8e4dc', [30, 10, 90, -10, 118, 20, 80, 20, 50, 40]);
    circ(g, '#e8e4dc', 0, 0, 30);
  }
  circ(g, '#26324a', 0, 0, 12);
  g.restore();
}

export function paintArt(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = ART_PX;
  const g = c.getContext('2d')!;
  bg(g, '#888', ART_PX, ART_PX);
  const at = (k: ArtKey, fn: (g: G, w: number, h: number) => void) => {
    const [x, y, w, h] = ART_RECTS[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(g, w, h); g.restore();
  };
  at('mural', mural); at('floorMosaic', floorMosaic); at('glassMural', glassMural); at('comic', comic);
  (['pillar0', 'pillar1', 'pillar2', 'pillar3'] as const).forEach((k, i) => at(k, (q, w, h) => pillar(q, w, h, i)));
  (['lantern0', 'lantern1', 'lantern2', 'lantern3'] as const).forEach((k, i) => at(k, (q, w, h) => dancer(q, w, h, i)));
  (['mask0', 'mask1', 'mask2'] as const).forEach((k, i) => at(k, (q, w, h) => mask(q, w, h, i)));
  at('emblem', emblem);
  (['glyph0', 'glyph1', 'glyph2'] as const).forEach((k, i) => at(k, (q, w, h) => { bg(q, '#6e6a64', w, h); glyph(q, '#cfc8b8', 128, 128, 100, [0, 1, 2, 3][i]); }));
  return c;
}
