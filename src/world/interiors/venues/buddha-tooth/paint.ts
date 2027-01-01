import * as THREE from 'three';
import { Rng } from '../../../../core/rng';
import { AW, CELLS, leafW, type Cell } from './atlas';

type C = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function circ(g: C, x: number, y: number, r: number, fill?: string | CanvasGradient, stroke?: string, lw = 2) {
  g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, TAU);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function grad(g: C, x0: number, y0: number, x1: number, y1: number, ...s: string[]) {
  const q = g.createLinearGradient(x0, y0, x1, y1); s.forEach((c, i) => q.addColorStop(i / (s.length - 1), c)); return q;
}
function radial(g: C, x: number, y: number, r: number, ...s: string[]) {
  const q = g.createRadialGradient(x, y, 0, x, y, r); s.forEach((c, i) => q.addColorStop(i / (s.length - 1), c)); return q;
}
function mottle(g: C, w: number, h: number, rng: Rng, n: number, a = 0.05, r = 40) {
  for (let i = 0; i < n / 3; i++) {
    const x = rng.next() * w, y = rng.next() * h, s = r * (0.5 + rng.next() * 1.5), c = rng.next() < 0.5 ? '60,30,10' : '255,240,200';
    g.fillStyle = radial(g, x, y, s, `rgba(${c},${a * 2})`, `rgba(${c},0)`); g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  for (const c of ['rgba(50,25,5,0.08)', 'rgba(255,245,220,0.08)']) { g.fillStyle = c; for (let i = 0; i < (w * h) / 160; i++) g.fillRect(rng.next() * w, rng.next() * h, 2, 2); }
}
/** Ring of petals. */
function rosette(g: C, x: number, y: number, r: number, n: number, fill: string, line: string, inner = 0.3, lw = 1.5, rot = 0) {
  g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = fill; g.strokeStyle = line; g.lineWidth = lw;
  for (let i = 0; i < n; i++) {
    g.rotate(TAU / n); const w = (Math.PI * r) / n * 1.1;
    g.beginPath(); g.moveTo(r * inner, 0); g.bezierCurveTo(r * 0.5, -w * 1.3, r * 0.85, -w, r, 0); g.bezierCurveTo(r * 0.85, w, r * 0.5, w * 1.3, r * inner, 0);
    g.fill(); g.stroke();
  }
  g.restore();
}
function spiral(g: C, x: number, y: number, r: number, turns = 1.6, dir = 1, rot = 0) {
  g.beginPath();
  for (let i = 0; i <= 40; i++) { const t = i / 40, a = rot + dir * t * turns * TAU, q = r * (1 - t * 0.9); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  g.stroke();
}
/** Gilded stroke with a shadow and a highlight, so it reads as raised. */
function gilt(g: C, path: () => void, lw: number) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [c, k, o] of [['rgba(20,5,0,0.6)', 1.5, lw * 0.4], ['#8a5a1e', 1.1, 0], ['#c8963c', 0.75, -lw * 0.1], ['#ecc878', 0.25, -lw * 0.25]] as const) {
    g.save(); g.translate(o, o); g.strokeStyle = c; g.lineWidth = lw * k; g.beginPath(); path(); g.stroke(); g.restore();
  }
}
function curl(g: C, x: number, y: number, r: number, dir: number, rot: number) {
  for (let i = 0; i <= 30; i++) { const t = i / 30, a = rot + dir * t * 9, q = r * (1 - t * 0.85); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
}
/** Auspicious cloud: layered lobes with curling tails. */
function cloud(g: C, x: number, y: number, s: number, rng: Rng, fill: string, line: string, shade: string, dir = 1) {
  g.save(); g.translate(x, y); g.scale(dir * s, s * 0.8); g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-70, 30, -110, -20, -190, 6); g.bezierCurveTo(-120, 4, -80, 50, 10, 30); g.closePath();
  g.fillStyle = grad(g, -190, 0, 0, 0, shade, fill); g.fill(); g.strokeStyle = line; g.lineWidth = 1; g.stroke();
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), px = -50 + t * 110 + rng.range(-6, 6), q = (14 + 16 * Math.sin(t * Math.PI)) * rng.range(0.8, 1.2), py = 14 - Math.sin(t * Math.PI) * 22 + (i % 2) * 12;
    circ(g, px, py, q, radial(g, px - q * 0.2, py - q * 0.5, q * 1.6, fill, fill, shade));
    g.strokeStyle = line; g.lineWidth = 1.1; g.beginPath(); g.arc(px, py, q, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    g.globalAlpha *= 0.5; g.lineWidth = 1.0; spiral(g, px + q * 0.1, py + q * 0.1, q * 0.55, 1.3, 1, 3.4); g.globalAlpha /= 0.5;
  }
  g.restore();
}

interface Pal { body: string; dark: string; light: string; belly: string; fin: string; line: string }
/** Serpentine dragon along a path from tail to head. */
function dragon(g: C, path: (t: number) => [number, number], W: number, p: Pal, rng: Rng, flip = 1, legs = true) {
  const N = 140, pts: number[][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, [x, y] = path(t), [x2, y2] = path(Math.min(1.01, t + 0.01));
    const l = Math.hypot(x2 - x, y2 - y) || 1, tx = (x2 - x) / l, ty = (y2 - y) / l;
    const w = W * (0.12 + 0.88 * Math.pow(Math.min(1, t * 1.8), 0.8)) * (t > 0.8 ? 1 - (t - 0.8) * 1.6 : 1) * (1 + 0.08 * Math.sin(t * 20));
    pts.push([x, y, tx, ty, -ty * flip, tx * flip, w]);
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  // legs
  if (legs) for (const [k, side] of [[0.3, 1], [0.42, -1], [0.68, 1], [0.8, -1]] as const) {
    const [x, y, tx, ty, nx, ny, w] = pts[Math.round(k * N)];
    const ex = x + nx * side * w * 1.7 - tx * w, ey = y + ny * side * w * 1.7 - ty * w, fx = ex + tx * w * 1.5 + nx * side * w * 0.6, fy = ey + ty * w * 1.5 + ny * side * w * 0.6;
    for (const [c, lw] of [[p.line, 1.0], [p.dark, 0.8], [p.body, 0.5]] as const) { g.strokeStyle = c; g.lineWidth = w * lw; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + nx * side * w * 1.6, y + ny * side * w * 1.6, ex, ey); g.stroke(); g.lineWidth = w * lw * 0.65; g.beginPath(); g.moveTo(ex, ey); g.lineTo(fx, fy); g.stroke(); }
    g.strokeStyle = p.fin; g.lineWidth = w * 0.3;
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(ex, ey); g.quadraticCurveTo(ex - tx * w, ey - ty * w + i * w * 0.4, ex - tx * w * 1.8 + nx * i * w * 0.5, ey - ty * w * 1.8 + ny * i * w * 0.5); g.stroke(); }
    g.strokeStyle = p.dark; g.lineWidth = w * 0.16;
    for (let i = -1.5; i <= 1.5; i++) { g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx + tx * w + nx * i * w * 0.5, fy + ty * w + ny * i * w * 0.5, fx + tx * w * 0.9 + nx * i * w * 0.5, fy + ty * w * 0.9 + ny * i * w * 0.5); g.stroke(); }
  }
  // dorsal fins
  g.fillStyle = p.fin;
  for (let i = 6; i < N - 4; i += 3) {
    const [x, y, tx, ty, nx, ny, w] = pts[i];
    g.beginPath(); g.moveTo(x + tx * w * 0.5, y + ty * w * 0.5); g.quadraticCurveTo(x - nx * w * 1.6, y - ny * w * 1.6, x - nx * w * 1.7 - tx * w * 1.1, y - ny * w * 1.7 - ty * w * 1.1); g.lineTo(x - tx * w * 0.6, y - ty * w * 0.6); g.fill();
  }
  // tail tuft
  { const [x, y, tx, ty, nx, ny] = pts[2]; g.strokeStyle = p.fin; g.lineWidth = W * 0.18;
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - tx * W * 1.5 + nx * i * W * 0.8, y - ty * W * 1.5 + ny * i * W * 0.8, x - tx * W * 1.8 + nx * i * W * 0.4, y - ty * W * 1.8 + ny * i * W * 0.4); g.stroke(); } }
  const stroke = (c: string, k: number, o: number) => {
    g.strokeStyle = c;
    for (let i = 0; i < N; i += 2) { const a = pts[i], b = pts[i + 2]; g.lineWidth = a[6] * 2 * k; g.beginPath(); g.moveTo(a[0] + a[4] * a[6] * o, a[1] + a[5] * a[6] * o); g.lineTo(b[0] + b[4] * b[6] * o, b[1] + b[5] * b[6] * o); g.stroke(); }
  };
  stroke(p.line, 1.1, 0); stroke(p.dark, 1, 0); stroke(p.body, 0.8, -0.1); stroke(p.belly, 0.3, 0.66); g.globalAlpha *= 0.6; stroke(p.light, 0.3, -0.4); g.globalAlpha /= 0.6;
  // scales
  g.strokeStyle = p.line; g.globalAlpha *= 0.45;
  for (let i = 4; i < N; i += 2) {
    const [x, y, tx, ty, nx, ny, w] = pts[i], a = Math.atan2(ty, tx); g.lineWidth = Math.max(0.8, w * 0.09);
    for (let k = -1; k <= 1; k++) { const o = (k + (i % 2) * 0.5) * 0.45 - 0.25; g.beginPath(); g.arc(x + nx * o * w, y + ny * o * w, w * 0.26, a + Math.PI * 0.6, a + Math.PI * 1.4); g.stroke(); }
    g.beginPath(); g.moveTo(x + nx * w * 0.4, y + ny * w * 0.4); g.lineTo(x + nx * w * 0.95, y + ny * w * 0.95); g.stroke();
  }
  g.globalAlpha /= 0.45;
  // head
  const [x, y, tx, ty] = pts[N];
  g.save(); g.translate(x, y); g.rotate(Math.atan2(ty, tx)); g.scale(W / 11, (W / 11) * flip);
  g.strokeStyle = p.fin; g.lineWidth = 3;
  for (let i = 0; i < 9; i++) { const a = Math.PI + (i - 4) * 0.3; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a) * 16, Math.sin(a) * 20, Math.cos(a + 0.3) * 26, Math.sin(a + 0.3) * 26); g.stroke(); }
  g.strokeStyle = p.light; g.lineWidth = 2.5;
  for (const o of [0, 5]) { g.beginPath(); g.moveTo(2, -8 + o * 0.3); g.quadraticCurveTo(-8, -20 - o, -24, -20 - o); g.moveTo(-10, -17 - o); g.lineTo(-12, -25 - o); g.stroke(); }
  g.fillStyle = p.body; g.strokeStyle = p.line; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(-8, -8); g.quadraticCurveTo(4, -16, 12, -8); g.lineTo(26, -8); g.quadraticCurveTo(31, -4, 27, 0); g.lineTo(12, 1); g.lineTo(24, 8); g.quadraticCurveTo(14, 13, 2, 10); g.quadraticCurveTo(-10, 8, -8, -8); g.fill(); g.stroke();
  g.fillStyle = p.fin; g.beginPath(); g.moveTo(12, 1); g.lineTo(25, 1); g.lineTo(22, 6); g.fill();
  g.fillStyle = p.dark; g.beginPath(); g.ellipse(8, -9, 6, 2.5, 0.3, 0, TAU); g.fill(); circ(g, 8, -6, 2.2, p.light, p.line, 1); circ(g, 8.6, -6, 1.1, '#1a0c06');
  circ(g, 26, -6, 2.5, p.dark);
  g.strokeStyle = p.fin; g.lineWidth = 1;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(24, -3); g.bezierCurveTo(34, -3 + s * 8, 28, s * 16, 36, s * 15 + rng.next() * 4); g.stroke(); }
  g.restore();
}
function waves(g: C, w: number, y0: number, h: number, rng: Rng) {
  g.fillStyle = grad(g, 0, y0, 0, y0 + h, 'rgba(200,180,150,0)', '#a8a898', '#5a6c78'); g.fillRect(0, y0, w, h);
  for (let row = 0; row < 8; row++) for (let x = -30; x < w + 40; x += 26 + row * 3) {
    const cx = x + rng.range(-12, 12), cy = y0 + 30 + row * (h / 8.5) + Math.sin(x * 0.012 + row * 0.7) * 14 + rng.range(-5, 5), r = rng.range(14, 24) * (0.8 + row * 0.08);
    g.save(); g.translate(cx, cy); g.scale(1.5, 0.8); g.globalAlpha = 0.55 + row * 0.06;
    circ(g, 0, 0, r, radial(g, -r * 0.2, -r * 0.6, r * 1.5, '#e6e0d0', '#a4aaa4', '#5c7080'));
    g.strokeStyle = 'rgba(60,78,96,0.55)'; g.lineWidth = 1.1;
    for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(0, k * 2, r * (0.95 - k * 0.14), Math.PI * 1.05, Math.PI * 1.95); g.stroke(); }
    spiral(g, r * 0.25, r * 0.1, r * 0.4, 1.8, 1, 3);
    g.strokeStyle = 'rgba(250,246,236,0.7)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * 0.9, Math.PI * 1.2, Math.PI * 1.7); g.stroke();
    g.restore();
  }
}

/** Tapering ribbon along a wavy path. */
function ribbon(g: C, x: number, y: number, dx: number, dy: number, w: number, amp: number, ph: number, col: string, line: string) {
  const L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, A: number[][] = [], B: number[][] = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30, o = Math.sin(t * 7 + ph) * amp * (0.3 + t), k = w * (1 - t * 0.85) * (0.6 + 0.4 * Math.sin(t * 11 + ph));
    const px = x + dx * t + nx * o, py = y + dy * t + ny * o;
    A.push([px + nx * k, py + ny * k]); B.unshift([px - nx * k, py - ny * k]);
  }
  g.beginPath(); for (const p of A.concat(B)) g.lineTo(p[0], p[1]); g.closePath();
  g.fillStyle = col; g.fill(); g.strokeStyle = line; g.lineWidth = 0.8; g.stroke();
}

/** Golden carp leaping, facing +x. */
function carp(g: C, x: number, y: number, s: number, dir: number, rot: number) {
  g.save(); g.translate(x, y); g.scale(dir * s, s); g.rotate(rot); g.strokeStyle = '#6a3a18'; g.lineWidth = 1.5;
  g.fillStyle = '#d89a50'; g.beginPath(); g.moveTo(-28, 0); g.quadraticCurveTo(-44, -4, -54, -16); g.quadraticCurveTo(-46, 0, -54, 16); g.quadraticCurveTo(-44, 4, -28, 0); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-10, -10); g.quadraticCurveTo(0, -24, 12, -10); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(30, 0); g.quadraticCurveTo(10, -20, -32, 0); g.quadraticCurveTo(10, 18, 30, 0);
  g.fillStyle = grad(g, 0, -12, 0, 12, '#b86a2c', '#e0a858', '#f0dcb0'); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(110,60,20,0.5)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(12 - i * 6, 0, 7 - i * 0.6, -1.2, 1.2); g.stroke(); }
  circ(g, 21, -2, 2.5, '#2a1408'); g.restore();
}
function bat(g: C, x: number, y: number, s: number, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.fillStyle = 'rgba(140,70,50,0.85)';
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(d * 12, -14, d * 24, -4); g.quadraticCurveTo(d * 17, -2, d * 16, 4); g.quadraticCurveTo(d * 10, 1, d * 8, 7); g.quadraticCurveTo(d * 4, 3, 0, 6); g.fill(); }
  circ(g, 0, 0, 4, '#8a2a1a'); g.restore();
}

const GOLD: Pal = { body: '#d0a458', dark: '#7a5224', light: '#f6e2a8', belly: '#e0c088', fin: '#a85a34', line: '#2e1a0c' };
const SILK: Pal = { body: '#a87848', dark: '#5a3a20', light: '#dcc098', belly: '#dcd0b8', fin: '#9a5a3c', line: '#3e2a18' };


function leafPath(g: C, w: number, h: number, k = 1, cy = 0.6) {
  g.beginPath();
  const P = (t: number, s: number) => g.lineTo(w / 2 + (s * leafW(t) * w * k) / 2, h * cy + (h * (1 - t) - h * cy) * k);
  for (let i = 0; i <= 40; i++) P(i / 40, 1);
  for (let i = 40; i >= 0; i--) P(i / 40, -1);
  g.closePath();
}
function rays(g: C, w: number, h: number, a: string, b: string, c: string, n = 14) {
  leafPath(g, w, h); g.fillStyle = a; g.fill();
  g.save(); leafPath(g, w, h); g.clip();
  const cx = w / 2, cy = h * 0.62;
  for (let i = 0; i < n * 2; i++) {
    const k = 1 - (i / (n * 2)) * 0.8;
    g.beginPath();
    for (let side = 1; side >= -1; side -= 2) for (let j = 0; j <= 60; j++) {
      const t = side > 0 ? j / 60 : 1 - j / 60, X = cx + (side * leafW(t) * w * k) / 2, Y = cy + (h * (1 - t) - cy) * k;
      g.lineTo(X + Math.sin(t * 40 + i) * w * 0.004, Y);
    }
    g.closePath(); g.fillStyle = i % 2 ? b : c; g.fill(); g.strokeStyle = 'rgba(255,240,200,0.35)'; g.lineWidth = 1; g.stroke();
  }
  g.fillStyle = radial(g, cx, cy, h * 0.6, 'rgba(255,230,170,0.35)', 'rgba(60,30,10,0.3)'); g.fillRect(0, 0, w, h);
  g.restore();
}
function lotusDisc(g: C, x: number, y: number, r: number) {
  circ(g, x, y, r, '#5a3a18', '#e0b050', r * 0.06);
  for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; circ(g, x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92, r * 0.035, '#f0d080'); }
  rosette(g, x, y, r * 0.86, 12, '#e9dcc0', '#8a5a30', 0.3, 2);
  rosette(g, x, y, r * 0.72, 12, '#c8a070', '#7a4a30', 0.3, 2, 0.26);
  circ(g, x, y, r * 0.45, radial(g, x, y, r * 0.45, '#4a8a60', '#2a6044'), '#e0b050', r * 0.04);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; circ(g, x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25, r * 0.06, '#c8a040'); }
}
function glyphs(g: C, x: number, y: number, w: number, h: number, n: number, col: string, _rng: Rng, vertical = false) {
  // A row of small lotus roundels in place of lettering.
  for (let i = 0; i < n; i++) {
    const cw = vertical ? w : w / n, ch = vertical ? h / n : h, cx = x + (vertical ? w / 2 : (i + 0.5) * cw), cy = y + (vertical ? (i + 0.5) * ch : h / 2), s = Math.min(cw, ch) * 0.42;
    rosette(g, cx, cy, s, 8, col, 'rgba(60,30,10,0.7)', 0.25, 1.2); circ(g, cx, cy, s * 0.3, 'rgba(90,40,10,0.8)');
  }
}
function fret(g: C, x: number, y: number, w: number, h: number, col: string) {
  g.strokeStyle = col; g.lineWidth = h * 0.14;
  for (let i = 0; i + h <= w + 1; i += h) { const X = x + i, u = h / 6; g.beginPath(); g.moveTo(X, y + 5 * u); g.lineTo(X + u, y + 5 * u); g.lineTo(X + u, y + u); g.lineTo(X + 5 * u, y + u); g.lineTo(X + 5 * u, y + 4 * u); g.lineTo(X + 3 * u, y + 4 * u); g.lineTo(X + 3 * u, y + 3 * u); g.moveTo(X + 5 * u, y + 5 * u); g.lineTo(X + 6 * u, y + 5 * u); g.stroke(); }
}
function smallFigure(g: C, x: number, y: number, s: number, body: string, halo: string) {
  circ(g, x, y - s * 0.62, s * 0.36, halo);
  g.fillStyle = body; g.beginPath(); g.ellipse(x, y - s * 0.12, s * 0.36, s * 0.13, 0, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(x - s * 0.22, y - s * 0.15); g.quadraticCurveTo(x - s * 0.2, y - s * 0.55, x, y - s * 0.55); g.quadraticCurveTo(x + s * 0.2, y - s * 0.55, x + s * 0.22, y - s * 0.15); g.fill();
  circ(g, x, y - s * 0.66, s * 0.13, body); circ(g, x, y - s * 0.8, s * 0.06, body);
}

/** Scratch layer for one cell, so a single offset copy can stand in for a cast shadow. */
let layer: C | null = null;
function cast(g: C, w: number, h: number, draw: (l: C) => void) {
  if (!layer) { const c = document.createElement('canvas'); c.width = 1280; c.height = 256; layer = c.getContext('2d')!; }
  layer.setTransform(1, 0, 0, 1, 0, 0); layer.clearRect(0, 0, 1280, 256); layer.globalAlpha = 1;
  draw(layer);
  g.save(); g.globalAlpha = 0.6; g.filter = 'brightness(0)'; g.drawImage(layer.canvas, 0, 0, w, h, 3, 6, w, h); g.restore();
  g.drawImage(layer.canvas, 0, 0, w, h, 0, 0, w, h);
}

const DRAW: Record<Cell, (g: C, w: number, h: number, r: Rng) => void | Generator<void>> = {
  *backdrop(g, w, h, r) {
    // Five dragons among clouds over the sea, with bats and carp.
    g.fillStyle = grad(g, 0, 0, 0, h, '#9c7e50', '#b49a6c', '#aa9068'); g.fillRect(0, 0, w, h);
    g.fillStyle = radial(g, w / 2, h * 0.45, w * 0.5, 'rgba(225,200,150,0.35)', 'rgba(225,200,150,0)'); g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,90,50,0.10)'; for (let y = 0; y < h; y += 8) for (let x = (y % 16) / 2; x < w; x += 8) g.fillRect(x, y, 2, 2);
    mottle(g, w, h, r, 300, 0.03, 80);
    yield;
    const cl = (x: number, y: number, s: number, a: number, dir = x < w / 2 ? 1 : -1) => { g.globalAlpha = a; cloud(g, x, y, s, r, '#f4ecdc', 'rgba(150,120,85,0.55)', '#cbb490', dir); g.globalAlpha = 1; };
    for (let i = 0; i < 16; i++) cl(r.range(0, w), r.range(20, h - 150), r.range(0.3, 0.6), 0.45);
    yield;
    for (const side of [1, -1]) {
      const X = (v: number) => (side > 0 ? v : w - v);
      for (let i = 0; i < 6; i++) cl(X(r.range(0, 520)), r.range(60, h - 170), r.range(0.5, 0.8), 0.85);
      // upper dragon coiling in from the corner
      dragon(g, (t) => [X(540 - t * 230 + Math.sin(t * 7) * 25 * (1 - t)), 60 + t * 150 + Math.sin(t * 7) * 45 * (1 - t)], 22, SILK, r, -side);
      cl(X(470), 120, 0.7, 0.95);
      yield;
      // lower dragon rising from the waves
      dragon(g, (t) => [X(220 + t * 200 + Math.sin(t * 7) * 25 * (1 - t)), h - 170 - t * 170 + Math.sin(t * 7) * 45 * (1 - t)], 21, SILK, r, side);
      cl(X(290), h - 230, 0.8, 0.95);
      yield;
      for (const [x, y, s] of [[430, 150, 0.9], [330, 60, 0.6], [120, 250, 0.8], [400, 330, 0.7], [150, 470, 0.9], [380, 520, 0.8], [60, 380, 0.7]]) cl(X(x), y, s, 0.95);
      for (let i = 0; i < 5; i++) ribbon(g, X(r.range(80, 480)), r.range(100, 520), side * 50, r.range(-30, 30), 3, 8, i, 'rgba(180,80,40,0.6)', 'rgba(120,60,30,0.5)');
    }
    // central dragon, mostly hidden by the aureole
    dragon(g, (t) => [w / 2 + Math.sin(t * 9) * 150 * (1 - t * 0.5), h - 200 - t * 380], 20, SILK, r, 1, false);
    for (const [x, y] of [[470, 250], [820, 270], [450, 400], [840, 420], [560, 60]]) bat(g, x, y, 1.1, r.range(-0.6, 0.6));
    yield;
    waves(g, w, h - 170, 170, r);
    for (let i = 0; i < 6; i++) carp(g, 900 + i * 60 + r.range(-10, 10), h - 150 - (i % 3) * 22, 0.9, -1, -0.7 - r.next() * 0.4);
    g.fillStyle = 'rgba(180,150,100,0.14)'; g.fillRect(0, 0, w, h);
  },
  *frieze(g, w, h, r) {
    g.fillStyle = grad(g, 0, 0, 0, h, '#3a1410', '#2a100c', '#1c0a08'); g.fillRect(0, 0, w, h);
    const cols = ['#c8b898', '#4c7480', '#5c7a50', '#c09048', '#a05a3c', '#b8a080'];
    for (let k = 0; k < 2; k++) { cast(g, w, h, (l) => { for (let i = 0; i < 40; i++) cloud(l, r.range(0, w), r.range(10, h - 10), r.range(0.3, 0.55), r, r.pick(cols), '#2a1a10', '#4a3a2a', r.chance(0.5) ? 1 : -1); }); yield; }
    // pairs of dragons facing each other
    for (let k = 0; k < 4; k++) {
      cast(g, w, h, (l) => {
        for (let j = 0; j < 2; j++) {
          const x0 = k * 320 + j * 160, dir = j ? -1 : 1, ph = r.next() * 6;
          dragon(l, (t) => [dir > 0 ? x0 + t * 120 : x0 + 160 - t * 120, h / 2 + Math.sin(t * 7 + ph) * 40], 13, GOLD, r, dir, false);
        }
      });
      yield;
    }
    cast(g, w, h, (l) => { for (let i = 0; i < 30; i++) cloud(l, r.range(0, w), r.chance(0.5) ? 14 : h - 22, 0.4, r, r.pick(cols), '#2a1a10', '#5a4a34', r.chance(0.5) ? 1 : -1); });
  },
  coffer(g, w, h, r) {
    g.fillStyle = '#c4ac80'; g.fillRect(0, 0, w, h); mottle(g, w, h, r, 80, 0.05, 30);
    g.strokeStyle = '#6a4218'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.strokeStyle = '#e8d8b0'; g.lineWidth = 3; g.strokeRect(18, 18, w - 36, h - 36);
    for (let k = 0; k < 4; k++) { g.save(); g.translate(w / 2, h / 2); g.rotate((k * TAU) / 4); fret(g, -150, -170, 300, 18, '#8a6028'); g.translate(-134, -134); rosette(g, 0, 0, 30, 8, '#7a8a60', '#6a4218', 0.2); circ(g, 0, 0, 9, '#e0cc9c'); g.restore(); }
    const c = w / 2;
    circ(g, c, c, 142, '#d0bc90', '#6a4218', 4);
    rosette(g, c, c, 138, 24, '#e0cc9c', '#8a6028', 0.5, 1.5);
    rosette(g, c, c, 112, 16, '#9aa48a', '#d8c088', 0.5, 1.5, 0.2);
    rosette(g, c, c, 92, 16, '#e4d2a4', '#8a6028', 0.4, 1.5);
    rosette(g, c, c, 64, 12, '#b8946c', '#e8d8b0', 0.3, 1.5, 0.4);
    circ(g, c, c, 26, '#e8d8b0', '#6a4218', 3); circ(g, c, c, 11, '#6a7a70');
    g.strokeStyle = 'rgba(40,20,5,0.35)'; g.lineWidth = 30; g.strokeRect(0, 0, w, h);
  },
  mandorla(g, w, h, r) {
    g.fillStyle = '#7a8a70'; g.fillRect(0, 0, w, h);
    rays(g, w, h, '#7a8a70', '#6a7a64', '#b0ac84', 24);
    g.save(); g.translate(w * 0.3, h * 0.02); rays(g, w * 0.4, h * 0.36, '#c07a58', '#d0a080', '#b06848', 6); smallFigure(g, w * 0.2, h * 0.24, 70, '#e0b050', '#3f7a5a'); g.restore();
    // body aureole
    g.beginPath(); g.ellipse(w / 2, h * 0.66, w * 0.36, h * 0.27, 0, 0, TAU); g.fillStyle = '#6a4a24'; g.fill();
    g.beginPath(); g.ellipse(w / 2, h * 0.66, w * 0.32, h * 0.245, 0, 0, TAU); g.fillStyle = radial(g, w / 2, h * 0.62, w * 0.4, '#f0d890', '#d0a050', '#a87a38'); g.fill();
    for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU; circ(g, w / 2 + Math.cos(a) * w * 0.34, h * 0.66 + Math.sin(a) * h * 0.258, 3.5, i % 2 ? '#f0d080' : '#3f8a6a'); }
    for (let i = 0; i < 9; i++) { const t = 0.15 + i * 0.09; for (const s of [-1, 1]) { const x = w / 2 + s * leafW(t) * w * 0.43, y = h * (1 - t); rosette(g, x, y, 11, 8, r.pick(['#b89078', '#c8b080', '#8a9a80']), 'rgba(90,60,30,0.6)', 0.3, 1); circ(g, x, y, 3.5, '#e0c080'); } }
    lotusDisc(g, w / 2, h * 0.37, w * 0.2);
    leafPath(g, w, h, 0.99); g.strokeStyle = '#d8a848'; g.lineWidth = 10; g.stroke();
  },
  halo(g, w, h) {
    g.fillStyle = '#c49a48'; g.fillRect(0, 0, w, h);
    rays(g, w, h, '#c09040', '#8a6228', '#dcb468', 30);
    lotusDisc(g, w / 2, h * 0.66, w * 0.3);
    leafPath(g, w, h, 0.99); g.strokeStyle = '#f0cc70'; g.lineWidth = 12; g.stroke();
  },
  mural(g, w, h, r) {
    g.fillStyle = grad(g, 0, 0, 0, h, '#a88448', '#b89860'); g.fillRect(0, 0, w, h); mottle(g, w, h, r, 150, 0.05);
    for (let i = 0; i < 160; i++) circ(g, w / 2 + r.range(-300, 300), r.range(10, 60) + r.range(0, 20), r.range(4, 11), r.pick(['rgba(90,110,70,0.6)', 'rgba(120,130,80,0.6)', 'rgba(80,100,80,0.5)']));
    for (let i = 0; i < 12; i++) { g.globalAlpha = 0.6; cloud(g, r.range(0, w), r.range(70, 220), 0.5, r, '#c8b080', '#8a6a40', '#a08050', r.chance(0.5) ? 1 : -1); g.globalAlpha = 1; }
    g.globalAlpha = 0.9;
    for (let row = 0; row < 3; row++) for (let i = -8; i <= 8; i++) {
      if (Math.abs(i) < 2) continue;
      smallFigure(g, w / 2 + i * 42 + (row % 2) * 18 + r.range(-5, 5), 160 + row * 38, 62, r.pick(['#a87048', '#b89058', '#8a7050', '#7a8080']), 'rgba(230,210,160,0.6)');
    }
    g.globalAlpha = 1;
    circ(g, w / 2, 130, 100, radial(g, w / 2, 130, 100, '#f0e0b0', '#d8b880', 'rgba(210,180,130,0)'));
    smallFigure(g, w / 2, 225, 180, '#a87a48', '#dcc088');
    g.strokeStyle = '#6a3a14'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  },
  canopy(g, w, h, r) {
    g.fillStyle = '#d0aa5c'; g.fillRect(0, 0, w, h); mottle(g, w, h, r, 100, 0.06);
    const c = w / 2;
    for (let k = 0; k < 4; k++) { g.save(); g.translate(c, c); g.rotate((k * TAU) / 4); fret(g, -240, -250, 480, 24, '#6a3a12'); g.restore(); }
    circ(g, c, c, 215, '#a8742a', '#6a3a12', 6);
    rosette(g, c, c, 210, 24, '#e0b450', '#7a4a14', 0.5, 2);
    rosette(g, c, c, 160, 16, '#8a8a58', '#e8c060', 0.5, 3);
    rosette(g, c, c, 120, 16, '#e8c060', '#8a4a14', 0.4, 3, 0.2);
    rosette(g, c, c, 80, 8, '#b08448', '#f0cc70', 0.3, 3);
    circ(g, c, c, 30, '#f0cc70', '#6a3a12', 4);
  },
  fringe(g, w, h) {
    // hanging jewel net; alpha cut
    g.fillStyle = '#c8963a'; g.fillRect(0, 0, w, 54);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#5a7a60' : '#a07a38'; g.fillRect(i * 64 + 8, 12, 48, 30); circ(g, i * 64 + 32, 27, 9, '#f0cc70'); }
    for (let i = 0; i < 16; i++) {
      const x = i * 32 + 16, L = h - 70 - (i % 2) * 30;
      g.fillStyle = grad(g, x - 13, 0, x + 13, 0, '#a07434', '#e8c478', '#ac8040'); g.beginPath(); g.moveTo(x - 13, 54); g.lineTo(x + 13, 54); g.lineTo(x + 13, 54 + L - 20); g.lineTo(x, 54 + L); g.lineTo(x - 13, 54 + L - 20); g.fill();
      g.fillStyle = '#9a6a28'; for (let y = 70; y < 54 + L - 30; y += 26) { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 7, y); g.lineTo(x, y + 9); g.lineTo(x - 7, y); g.fill(); }
      circ(g, x, 54 + L + 6, 6, '#f0cc70');
    }
  },
  tassel(g, w, h) {
    g.fillStyle = '#c8963a'; g.fillRect(w / 2 - 3, 0, 6, h - 40);
    for (let y = 20; y < h - 60; y += 44) { rosette(g, w / 2, y, 26, 6, '#e0b450', '#7a4a14', 0.2, 2, y); circ(g, w / 2, y, 8, '#b8401e'); }
    g.fillStyle = '#c8963a'; g.beginPath(); g.moveTo(w / 2 - 8, h - 60); g.lineTo(w / 2 + 8, h - 60); g.lineTo(w / 2 + 16, h - 4); g.lineTo(w / 2 - 16, h - 4); g.fill();
  },
  plaque(g, w, h, r) {
    g.fillStyle = '#c8963a'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a7a4a'; g.fillRect(10, 10, w - 20, h - 20);
    g.strokeStyle = '#e0b450'; g.lineWidth = 3; g.strokeRect(16, 16, w - 32, h - 32);
    glyphs(g, 90, 22, w - 180, h - 44, 9, '#ffe6a0', r);
    for (const x of [52, w - 52]) rosette(g, x, h / 2, 28, 8, '#e0b450', '#6a3a12');
  },
  crest(g, w, h, r) {
    g.fillStyle = '#5a1814'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8a050'; g.fillRect(0, 8, w, 10); g.fillRect(0, h - 18, w, 10);
    for (let i = 0; i < 8; i++) { gilt(g, () => curl(g, 30 + i * 96, 64, 34, 1, 0), 9); gilt(g, () => curl(g, 72 + i * 96, 64, 26, -1, 3), 7); }
    mottle(g, w, h, r, 30, 0.05);
  },
  dais(g, w, h, r) {
    g.fillStyle = '#521614'; g.fillRect(0, 0, w, h); mottle(g, w, h, r, 60, 0.06, 30);
    for (let i = 0; i < 2; i++) {
      const x = 128 + i * 256, y = h / 2;
      const shape = (k: number) => { for (let j = 0; j <= 64; j++) { const a = (j / 64) * TAU, l = (1 + 0.06 * Math.cos(a * 6)) * k; g.lineTo(x + Math.cos(a) * 104 * l, y + Math.sin(a) * 92 * l); } };
      g.beginPath(); shape(1); g.fillStyle = radial(g, x, y, 110, '#2c4a44', '#14241f'); g.fill();
      gilt(g, () => shape(1), 8);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; gilt(g, () => curl(g, x + Math.cos(a) * 62, y + Math.sin(a) * 54, 18, k % 2 ? 1 : -1, a), 5); }
      rosette(g, x, y, 40, 10, '#a85a3a', '#d8a848', 0.3, 2); rosette(g, x, y, 26, 8, '#c88a58', '#e0b860', 0.3, 2, 0.3); circ(g, x, y, 9, '#e0b860');
    }
  },
  tablet(g, w, h, r) {
    g.fillStyle = '#c8a050'; g.fillRect(0, 0, w, h); g.fillStyle = '#b87a48'; g.fillRect(16, 40, w - 32, h - 66);
    rosette(g, w / 2, 22, 16, 8, '#d8a848', '#6a3a12'); g.fillStyle = 'rgba(90,30,20,0.5)'; for (let y = 60; y < h - 50; y += 16) g.fillRect(w / 2 - r.range(8, 14), y, r.range(16, 26), 8);
    g.fillStyle = '#6a3a12'; g.fillRect(0, h - 22, w, 22);
  },
  cushion(g, w, h, r) {
    g.fillStyle = '#c09c50'; g.fillRect(0, 0, w, h); mottle(g, w, h, r, 60, 0.05, 20);
    g.strokeStyle = 'rgba(120,70,20,0.5)'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
    rosette(g, w / 2, h / 2, 50, 8, 'rgba(150,80,30,0.45)', 'rgba(110,60,20,0.5)'); circ(g, w / 2, h / 2, 12, 'rgba(120,60,20,0.6)');
  },
  lamp(g, w, h, r) {
    g.fillStyle = grad(g, 0, 0, w, 0, '#c88a30', '#ffe0a0', '#c88a30'); g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7a4a14'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
    g.lineWidth = 4; for (let i = 0; i < 14; i++) spiral(g, r.range(40, w - 40), r.range(40, h - 40), 22, 1.4, 1, i);
  },
  band(g, w, h) {
    g.fillStyle = '#2a4060'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#3a6a58' : '#8a3a28'; g.fillRect(i * 64 + 6, 18, 52, h - 36); rosette(g, i * 64 + 32, h / 2, 24, 4, '#e8c060', '#6a3a12', 0.2, 2, 0.78); }
    g.fillStyle = '#d8a848'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
  },
  couplet(g, w, h, r) { g.fillStyle = '#c8963a'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a1410'; g.fillRect(10, 10, w - 20, h - 20); glyphs(g, 14, 40, w - 28, h - 80, 8, '#d8a848', r, true); },
  scroll(g, w, h, r) {
    g.fillStyle = '#521614'; g.fillRect(0, 0, w, h); mottle(g, w, h, r, 60, 0.06, 30);
    gilt(g, () => g.rect(10, 10, w - 20, h - 20), 6);
    gilt(g, () => g.rect(22, 22, w - 44, h - 44), 2.5);
    for (let i = -1; i <= 1; i++) {
      const x = w / 2 + i * 150, y = h / 2, s = i ? 0.7 : 1;
      gilt(g, () => g.arc(x, y, 70 * s, 0, TAU), 4);
      rosette(g, x, y, 60 * s, 12, '#a87830', '#e0b860', 0.3, 1.5); rosette(g, x, y, 38 * s, 8, '#c8963c', '#6a3a12', 0.3, 1.5, 0.3); circ(g, x, y, 12 * s, '#e0b860');
      for (const q of [-1, 1]) for (const v of [-1, 1]) gilt(g, () => curl(g, x + q * 62 * s, y + v * 66 * s, 16 * s, q * v, q + v), 3.5);
    }
  },
  glass(g, w, h, r) {
    g.fillStyle = grad(g, 0, 0, 0, h, '#2a180c', '#8a5a2c', '#a87038', '#3a2010'); g.fillRect(0, 0, w, h);
    mottle(g, w, h, r, 40, 0.1, 50);
    g.fillStyle = '#24120a'; for (let i = 0; i <= 6; i++) g.fillRect(i * (w / 6) - 3, 0, 6, h);
    for (const y of [0.25, 0.5, 0.75]) g.fillRect(0, h * y, w, 5);
  },
  altar(g, w, h, r) {
    g.fillStyle = '#4a1a14'; g.fillRect(0, 0, w, h); mottle(g, w, h, r, 80, 0.06);
    g.strokeStyle = '#d8a848'; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24);
    for (let i = 0; i < 5; i++) { rosette(g, 112 + i * 200, h / 2, 64, 10, '#d8a848', '#6a3a12'); rosette(g, 112 + i * 200, h / 2, 36, 8, '#a8742a', '#e8c060'); }
  },
  book(g, w, h, r) {
    g.fillStyle = '#dcd4c4'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(80,60,40,0.4)';
    for (let x = 16; x < w - 12; x += 12) for (let y = 20; y < h - 20; y += 10) if (r.chance(0.85)) g.fillRect(x, y, 6, 6);
    g.fillStyle = 'rgba(60,40,20,0.35)'; g.fillRect(w / 2 - 3, 0, 6, h);
  },
  lattice(g, w, h) {
    g.fillStyle = '#1a0c08'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a2a1a'; g.lineWidth = 10;
    for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(i * 50, 0); g.lineTo(i * 50, h); g.moveTo(0, i * 50); g.lineTo(w, i * 50); g.stroke(); }
    g.strokeStyle = '#7a4a24'; g.lineWidth = 3; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) g.strokeRect(i * 50 + 16, j * 50 + 16, 18, 18);
  },
  cell(g, w, h) {
    // top half: carved spandrel over the niche; lower left: one gau. Matches walls.ts.
    g.fillStyle = '#6a1c14'; g.fillRect(0, 0, w, h);
    const H = h / 2;
    g.fillStyle = '#3a4a34'; g.fillRect(0, 0, w, H);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
      const x = w / 2 + s * (118 - i * 21), y = 22 + (i < 2 ? 0 : 0);
      gilt(g, () => curl(g, x, y + (i % 2) * 8, 13, s, i), 5);
      if (i < 2) gilt(g, () => curl(g, x, 62 + i * -6, 10, -s, i * 2), 4);
    }
    gilt(g, () => { for (let i = 0; i <= 20; i++) { const t = Math.PI - (i / 20) * Math.PI, k = 1 + 0.06 * Math.cos(t * 10) * Math.sin(t); g.lineTo(w / 2 + (Math.cos(t) * w) / 2, H * (1 - (Math.sin(t) * 0.2 * k) / 0.24)); } }, 14);
    g.fillStyle = radial(g, 64, 180, 90, '#7a2418', '#3a0e0a'); g.fillRect(0, H, 128, 128);
    const x = 64, y = 240, a = 42, t = 100;
    const arch = (k: number, o = 0) => { g.beginPath(); g.moveTo(x - a * k, y - o); g.lineTo(x - a * k, y - t * 0.55); g.quadraticCurveTo(x - a * k, y - t * k, x, y - t * k - 6); g.quadraticCurveTo(x + a * k, y - t * k, x + a * k, y - t * 0.55); g.lineTo(x + a * k, y - o); g.closePath(); };
    arch(1.08); g.fillStyle = '#5a3a14'; g.fill();
    arch(1); g.fillStyle = grad(g, x - a, y - t, x + a, y, '#f8e0a0', '#d0a04a', '#8a5c24'); g.fill();
    for (let i = 0; i < 9; i++) { const q = Math.PI * (i / 8); circ(g, x + Math.cos(q) * a * 0.88, y - t * 0.55 - Math.sin(q) * t * 0.4, 3, '#f8e0a0', '#7a5020', 1); }
    arch(0.76, 12); g.fillStyle = grad(g, 0, y - 80, 0, y - 12, '#3a1410', '#8a3020'); g.fill();
    smallFigure(g, x, y - 14, 62, '#e8c070', '#7a5a40');
    circ(g, x, y - 14 - 62 * 0.76, 7, '#2a3048');
    g.fillStyle = '#a8602c'; g.beginPath(); g.moveTo(x - 12, y - 24); g.lineTo(x + 10, y - 44); g.lineTo(x + 13, y - 24); g.fill();
    g.fillStyle = '#e0b868'; g.fillRect(x - a - 4, y - 12, a * 2 + 8, 12); g.fillStyle = '#7a5020'; g.fillRect(x - a - 4, y - 5, a * 2 + 8, 3);
  },
  aureole(g, w, h) {
    const c = w / 2;
    g.fillStyle = '#b8502a'; g.fillRect(0, 0, w, h);
    rosette(g, c, c, c, 20, '#e08a40', '#8a3018', 0.6, 2);
    circ(g, c, c, c * 0.78, '#e8dcc0', '#c89a48', 5);
    circ(g, c, c, c * 0.7, radial(g, c, c, c * 0.7, '#c8c890', '#8aa8a0', '#5a88a8'));
  },
  keman(g, w, h) {
    // oval openwork pendant with five hanging strings; alpha cut
    const c = w / 2, y = 100;
    g.fillStyle = '#c8a050'; g.fillRect(c - 3, 0, 6, 30);
    g.beginPath(); g.ellipse(c, y, 90, 76, 0, 0, TAU); g.fillStyle = '#b08a44'; g.fill(); g.strokeStyle = '#f0d898'; g.lineWidth = 8; g.stroke();
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; rosette(g, c + Math.cos(a) * 66, y + Math.sin(a) * 54, 14, 5, '#e8c878', '#7a5420', 0.2, 1.5, i); }
    for (const s of [-1, 1]) { circ(g, c + s * 30, y - 6, 20, '#f0d898', '#7a5420', 3); circ(g, c + s * 30, y - 6, 7, '#9a7030'); rosette(g, c + s * 30, y + 26, 14, 6, '#e0c070', '#7a5420'); }
    g.fillStyle = '#f0d898'; g.fillRect(c - 4, y - 74, 8, 148);
    for (let i = -2; i <= 2; i++) {
      const x = c + i * 34, y0 = y + 70 - Math.abs(i) * 10, L = 110 - Math.abs(i) * 18;
      g.fillStyle = '#c8a050'; g.fillRect(x - 3, y0, 6, L);
      for (let k = 20; k < L; k += 24) circ(g, x, y0 + k, 7, (k / 24 | 0) % 2 ? '#e8c878' : '#6a9a80');
      circ(g, x, y0 + L, 10, '#e8c878');
    }
  },
  door(g, w, h, r) {
    // daylight through a glazed side door
    g.fillStyle = grad(g, 0, 0, 0, h, '#dfe6ee', '#f4f2ec', '#b8b4aa'); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(120,110,100,0.25)'; g.fillRect(r.range(0, w), r.range(120, 220), r.range(20, 60), 120); }
    g.fillStyle = '#3a1a14'; g.fillRect(0, 0, w, 14); g.fillRect(0, 70, w, 10); g.fillRect(0, h - 12, w, 12);
    for (const x of [0, w / 2 - 6, w - 14]) g.fillRect(x, 0, x > 0 && x < w - 20 ? 12 : 14, h);
    g.fillStyle = '#5a2018'; g.fillRect(14, h - 80, w / 2 - 20, 70); g.fillRect(w / 2 + 6, h - 80, w / 2 - 20, 70);
  },
  sign(g, w, h) {
    g.fillStyle = '#e8e0d0'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7a5a30'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    rosette(g, 56, h / 2, 32, 8, '#a07a40', '#6a4a20', 0.25, 2);
    g.fillStyle = '#4a3a30'; for (let i = 0; i < 4; i++) g.fillRect(108, 32 + i * 16, 116 - (i % 2) * 30, 7);
  },
};

/** Paints the atlas in slices. */
export function* paintAtlas(aniso: number, scale = 1): Generator<void, THREE.Texture> {
  const cv = document.createElement('canvas'); cv.width = cv.height = AW * scale;
  const g = cv.getContext('2d')!;
  try {
    for (const k of Object.keys(CELLS) as Cell[]) {
      const [x, y, w, h] = CELLS[k];
      g.save(); g.scale(scale, scale); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
      const it = DRAW[k](g, w, h, new Rng('bt-' + k));
      if (it) yield* it;
      g.restore();
      yield;
    }
  } finally { layer = null; }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
