// Printed faces: temporary traffic signs after the local work-zone code, site notices and hoarding murals.
// All artwork is drawn here; the organisation and its mark are invented.
import * as THREE from 'three';
import { rng } from '../trackside/geo';
import type { Cell } from './mesh';

const W = 2048, H = 2048;
type R = [number, number, number, number];

const LAYOUT = {
  closed: [0, 0, 400, 480],
  diversion: [400, 0, 448, 480],
  works: [848, 0, 400, 400],
  slow: [1248, 0, 400, 400],
  hazard: [1648, 0, 400, 400],
  chevL: [848, 400, 240, 300],
  chevR: [1088, 400, 240, 300],
  keepL: [1328, 400, 256, 256],
  keepR: [1584, 400, 256, 256],
  noEntry: [1840, 400, 208, 208],
  arrowL: [0, 480, 400, 160],
  arrowR: [400, 480, 400, 160],
  danger: [0, 640, 400, 300],
  keepAway: [400, 640, 440, 300],
  noAccess: [840, 700, 440, 240],
  site: [1280, 660, 360, 280],
  view: [1650, 700, 300, 200],
  buoyMark: [1952, 700, 96, 116],
  muralA: [0, 960, 2048, 360],
  muralB: [0, 1320, 2048, 360],
  muralC: [0, 1680, 2048, 360],
} satisfies Record<string, R>;
export type Art = keyof typeof LAYOUT;
export const MURALS: Art[] = ['muralA', 'muralB', 'muralC'];
/** Number of hoarding panels one mural spans. */
export const MURAL_PANELS = 6;

export function cell(a: Art, part = 0, parts = 1): Cell {
  const [x, y, w, h] = LAYOUT[a], pw = w / parts, e = 2;
  return { u0: (x + pw * part + e) / W, u1: (x + pw * (part + 1) - e) / W, v0: 1 - (y + h - e) / H, v1: 1 - (y + e) / H };
}

const ORANGE = '#ff5a14', INK = '#1a1918', PAPER = '#f0eee8', BLUE = '#2a5aa0', RED = '#b8322a';
const FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif';

type C = CanvasRenderingContext2D;

/** Condensed legend centred on (x, y), squeezed to fit `max`. */
function text(c: C, s: string, x: number, y: number, size: number, max: number, col = INK, squeeze = 0.6) {
  c.save();
  c.font = `bold ${size}px ${FONT}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
  const k = Math.min(squeeze, max / Math.max(1, c.measureText(s).width));
  c.translate(x, y); c.scale(k, 1); c.fillText(s, 0, 0);
  // Restore the stem weight lost to squeezing.
  if (k < 0.8) { const o = (size * 0.018) / k; c.fillText(s, -o, 0); c.fillText(s, o, 0); }
  c.restore();
}
function poly(c: C, pts: number[], col: string) {
  c.fillStyle = col; c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath(); c.fill();
}
function disc(c: C, x: number, y: number, r: number, col: string) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
function arrow(c: C, x: number, y: number, len: number, th: number, ang: number, col: string) {
  c.save(); c.translate(x, y); c.rotate(ang);
  const l = len / 2, t = th / 2, hd = th * 1.5;
  poly(c, [-l, -t, l - hd * 1.3, -t, l - hd * 1.3, -hd, l, 0, l - hd * 1.3, hd, l - hd * 1.3, t, -l, t], col);
  c.restore();
}
function frame(c: C, w: number, h: number, bg: string, b = 9) {
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.strokeStyle = INK; c.lineWidth = b; c.strokeRect(b, b, w - 2 * b, h - 2 * b);
}

/** Information sign: white band with an invented works mark over an orange field. */
function info(c: C, w: number, h: number, band: number, lines: string[], size: number) {
  c.fillStyle = ORANGE; c.fillRect(0, 0, w, h);
  c.fillStyle = PAPER; c.fillRect(0, 0, w, band);
  c.strokeStyle = INK; c.lineWidth = 7; c.strokeRect(6, 6, w - 12, h - 12);
  c.beginPath(); c.moveTo(6, band); c.lineTo(w - 6, band); c.stroke();
  const mx = 78, my = band / 2;
  disc(c, mx, my, 40, '#2f6f6a');
  c.strokeStyle = PAPER; c.lineWidth = 8;
  for (const d of [-10, 10]) { c.beginPath(); c.moveTo(mx - 24, my + d + 6); c.quadraticCurveTo(mx, my + d - 16, mx + 24, my + d + 6); c.stroke(); }
  text(c, 'City Works', w / 2 + 50, my - 18, 44, w - 170, '#2b3a44');
  text(c, 'Street Maintenance', w / 2 + 50, my + 24, 28, w - 170, '#2b3a44');
  const step = size * 1.08, y0 = band + 22 + size / 2;
  lines.forEach((l, i) => text(c, l, w / 2, y0 + i * step, size, w - 50));
}
function diamond(c: C, w: number, lines: string[], size: number) {
  c.fillStyle = ORANGE; c.fillRect(0, 0, w, w);
  const m = w / 2, i = 22;
  c.strokeStyle = INK; c.lineWidth = 11; c.beginPath(); c.moveTo(m, i); c.lineTo(w - i, m); c.lineTo(m, w - i); c.lineTo(i, m); c.closePath(); c.stroke();
  lines.forEach((l, k) => text(c, l, m, m + (k - (lines.length - 1) / 2) * size * 1.05, size, w * 0.56));
}
function chevron(c: C, w: number, h: number, d: number) {
  frame(c, w, h, ORANGE, 8);
  const X = (u: number) => (d > 0 ? u : 1 - u) * w;
  poly(c, [X(0.16), h * 0.1, X(0.52), h * 0.1, X(0.86), h * 0.5, X(0.52), h * 0.9, X(0.16), h * 0.9, X(0.5), h * 0.5], INK);
}
function keep(c: C, w: number, d: number) {
  c.fillStyle = PAPER; c.fillRect(0, 0, w, w);
  disc(c, w / 2, w / 2, w * 0.46, BLUE);
  arrow(c, w / 2, w / 2, w * 0.62, w * 0.13, d > 0 ? Math.PI / 4 : (3 * Math.PI) / 4, PAPER);
}
function phone(c: C, x: number, y: number) {
  c.fillStyle = INK; c.beginPath(); c.moveTo(x - 22, y + 16); c.lineTo(x - 12, y - 4); c.lineTo(x + 12, y - 4); c.lineTo(x + 22, y + 16); c.fill();
  c.lineWidth = 9; c.strokeStyle = INK; c.beginPath(); c.arc(x, y + 4, 22, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  disc(c, x, y + 7, 6, ORANGE);
}

/** Weathering baked into a mural: sun fade, brush mottling and rain runs. */
function age(c: C, w: number, h: number, r: () => number, k = 1) {
  c.fillStyle = `rgba(190,185,175,${0.16 * k})`; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,250,240,0.05)' : 'rgba(40,35,30,0.05)'; c.fillRect(r() * w, r() * h, 20 + r() * 90, 6 + r() * 30); }
  for (let i = 0; i < 70; i++) {
    const x = r() * w, l = 40 + r() * 200, g = c.createLinearGradient(0, 0, 0, l);
    g.addColorStop(0, 'rgba(70,64,55,0.16)'); g.addColorStop(1, 'rgba(70,64,55,0)');
    c.fillStyle = g; c.fillRect(x, 0, 2 + r() * 6, l);
  }
}

function leaf(c: C, x: number, y: number, l: number, a: number, col: string) {
  c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.beginPath();
  c.moveTo(0, 0); c.quadraticCurveTo(l * 0.5, -l * 0.32, l, 0); c.quadraticCurveTo(l * 0.5, l * 0.32, 0, 0); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(l * 0.9, 0); c.stroke();
  c.restore();
}

/** Soft dab of paint. */
function dab(c: C, x: number, y: number, rx: number, ry: number, col: string, a: number, rot = 0) {
  c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); c.fill(); c.globalAlpha = 1;
}
function vgrad(c: C, x: number, y: number, w: number, h: number, a: string, b: string) {
  const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(x, y, w, h);
}
/** Loose brushwork over a finished mural. */
function brush(c: C, w: number, h: number, r: () => number, n: number) {
  for (let i = 0; i < n; i++) dab(c, r() * w, r() * h, 8 + r() * 26, 2 + r() * 5, r() < 0.5 ? '#fff6e6' : '#2a2420', 0.035, (r() - 0.5) * 0.8);
}
function canopy(c: C, x: number, y: number, s: number, r: () => number, P: string[]) {
  c.fillStyle = '#5b4636'; c.fillRect(x - s * 0.06, y, s * 0.12, s * 1.6);
  for (let l = 0; l < P.length; l++) for (let i = 0; i < 26; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * s * (1 - l * 0.18);
    dab(c, x + Math.cos(a) * d * 1.2 - l * s * 0.1, y + Math.sin(a) * d * 0.6 - l * s * 0.12, s * (0.16 + r() * 0.14), s * (0.1 + r() * 0.1), P[l], 0.85, r() * 3);
  }
}

/** Tropical foliage on off-white, the common planted-look hoarding. */
function muralA(c: C, w: number, h: number, r: () => number) {
  vgrad(c, 0, 0, w, h, '#e6e2d4', '#cfcbb8');
  const G = [['#2c4a3a', '#355a42'], ['#3f6b4a', '#4d7a50'], ['#6a9157', '#86a35e']];
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 230; i++) {
    const x = r() * w, top = h * (0.3 + 0.18 * Math.sin(x / 230 + layer * 2) + 0.1 * Math.sin(x / 71)) + layer * 30;
    leaf(c, x, top + (h - top) * r() + 30, 40 + r() * 80, -Math.PI / 2 + (r() - 0.5) * 2.8, G[layer][Math.floor(r() * 2)]);
  }
  for (let i = 0; i < 40; i++) {
    const x = r() * w, y = h * (0.5 + r() * 0.45), col = r() < 0.6 ? '#b4567e' : '#d39a3c';
    for (let k = 0; k < 5; k++) leaf(c, x, y, 13 + r() * 5, k * 1.257, col);
    disc(c, x, y, 4, '#efe2b0');
  }
  brush(c, w, h, r, 500);
  age(c, w, h, r, 0.6);
}
/** Hand-painted cityscape: patterned towers, a domed hall and rain trees, in the manner of local hoarding murals. */
function muralB(c: C, w: number, h: number, r: () => number) {
  vgrad(c, 0, 0, w, h, '#7fb2d6', '#d8e6e4');
  for (let i = 0; i < 30; i++) dab(c, r() * w, 20 + r() * 90, 40 + r() * 60, 10 + r() * 10, '#ffffff', 0.35);
  const P = ['#d9543f', '#e8a33a', '#3f8f8a', '#4a6fb0', '#c9567e', '#8bb04a', '#e6cf6a'];
  const pick = () => P[Math.floor(r() * P.length)];
  for (let x = -20; x < w;) {
    const bw = 60 + r() * 90, bh = 170 + r() * 150, y = h - bh - 30, col = pick(), kind = Math.floor(r() * 4);
    c.fillStyle = col; c.fillRect(x, y, bw, bh + 40);
    if (kind === 0) poly(c, [x, y, x + bw / 2, y - 40, x + bw, y], col);
    if (kind === 1) disc(c, x + bw / 2, y, bw / 2, col);
    c.fillStyle = 'rgba(30,20,40,0.18)'; c.fillRect(x + bw * 0.72, y, bw * 0.28, bh + 40);
    const alt = pick();
    for (let j = 0; j * 18 < bh; j++) for (let i = 0; i * 16 < bw - 14; i++) {
      const wx = x + 8 + i * 16, wy = y + 12 + j * 18;
      if (kind === 2) { c.fillStyle = (i + j) % 2 ? '#f2ead8' : alt; c.fillRect(wx - 4, wy - 6, 16, 18); }
      else if (kind === 3) disc(c, wx + 4, wy + 4, 5, '#f2ead8');
      else { c.fillStyle = r() < 0.2 ? '#f6d77a' : 'rgba(250,244,230,0.75)'; c.fillRect(wx, wy, 8, 11); }
    }
    x += bw + r() * 18;
  }
  // Domed hall in the middle.
  const cx = w * 0.52;
  c.fillStyle = '#efe6d0'; c.fillRect(cx - 190, h - 150, 380, 150);
  c.beginPath(); c.arc(cx, h - 170, 80, Math.PI, 0); c.fill(); c.fillRect(cx - 90, h - 175, 180, 30);
  c.fillStyle = '#c9b48c'; c.fillRect(cx - 200, h - 156, 400, 12); c.fillRect(cx - 4, h - 285, 8, 40);
  for (let i = -6; i <= 6; i++) { c.fillStyle = '#b9a682'; c.fillRect(cx + i * 28 - 5, h - 140, 10, 110); }
  for (let i = 0; i < 6; i++) { c.strokeStyle = '#c9b48c'; c.lineWidth = 4; c.beginPath(); c.ellipse(cx, h - 170, 14 * i + 6, 80, 0, Math.PI, 0); c.stroke(); }
  // Bridge arches.
  c.strokeStyle = '#f4f0e6'; c.lineWidth = 10;
  for (const bx of [260, 1640]) { c.beginPath(); c.ellipse(bx, h - 60, 200, 110, 0, Math.PI, 0); c.stroke(); c.lineWidth = 3; for (let i = -8; i <= 8; i++) { c.beginPath(); c.moveTo(bx + i * 22, h - 60 - 110 * Math.sqrt(1 - (i * 22 / 200) ** 2)); c.lineTo(bx + i * 22, h - 60); c.stroke(); } c.lineWidth = 10; }
  vgrad(c, 0, h - 60, w, 60, '#4f8fa8', '#2f6a86');
  for (let i = 0; i < 160; i++) dab(c, r() * w, h - 56 + r() * 54, 10 + r() * 30, 2, r() < 0.5 ? '#cfe6ea' : pick(), 0.5);
  for (const tx of [60, 520, 700, 1380, 1480, 1960]) canopy(c, tx + r() * 40, h - 150 - r() * 40, 60 + r() * 25, r, ['#2f5a3a', '#4a7d45', '#7aa65a']);
  brush(c, w, h, r, 900);
  age(c, w, h, r, 0.5);
}
/** Developer hoarding: navy field, pale line work and a plain promise. */
function muralC(c: C, w: number, h: number, r: () => number) {
  c.fillStyle = '#2f3d58'; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(205,180,130,0.55)'; c.lineWidth = 3;
  for (let i = 0; i < 14; i++) { c.beginPath(); for (let x = 0; x <= w; x += 32) c.lineTo(x, h * 0.72 + i * 9 + Math.sin(x / 180 + i * 0.25) * 26); c.stroke(); }
  text(c, 'A greener street is on its way', w * 0.3, h * 0.36, 74, 900, '#e4dccb', 0.95);
  text(c, 'Thank you for bearing with the works', w * 0.3, h * 0.54, 34, 700, '#c9b48c', 1);
  for (let i = 0; i < 7; i++) { const x = w * 0.66 + i * 80, bh = 90 + r() * 150; c.strokeStyle = 'rgba(228,220,203,0.6)'; c.strokeRect(x, h * 0.7 - bh, 56, bh); }
  age(c, w, h, r, 0.5);
}

const DRAW: Record<Art, (c: C, w: number, h: number, r: () => number) => void> = {
  closed: (c, w, h) => info(c, w, h, 132, ['Road', 'Closed'], 140),
  diversion: (c, w, h) => {
    info(c, w, h, 120, ['Road', 'Diversion'], 100);
    arrow(c, w / 2, 388, 260, 26, Math.PI, INK);
    phone(c, 50, 446); text(c, 'Works in progress', w / 2 + 20, 448, 30, 300);
  },
  works: (c, w) => diamond(c, w, ['Works', 'Ahead'], 96),
  slow: (c, w) => diamond(c, w, ['SLOW'], 140),
  hazard: (c, w) => { diamond(c, w, [], 0); poly(c, [w / 2 - 30, 110, w / 2 + 30, 110, w / 2 + 10, 240, w / 2 - 10, 240], INK); disc(c, w / 2, 110, 30, INK); disc(c, w / 2, 285, 24, INK); },
  chevL: (c, w, h) => chevron(c, w, h, -1),
  chevR: (c, w, h) => chevron(c, w, h, 1),
  keepL: (c, w) => keep(c, w, -1),
  keepR: (c, w) => keep(c, w, 1),
  noEntry: (c, w) => { c.fillStyle = PAPER; c.fillRect(0, 0, w, w); disc(c, w / 2, w / 2, w * 0.47, RED); c.fillStyle = PAPER; c.fillRect(w * 0.18, w * 0.42, w * 0.64, w * 0.16); },
  arrowL: (c, w, h) => { frame(c, w, h, ORANGE, 8); arrow(c, w / 2, h / 2, w * 0.8, 34, Math.PI, INK); },
  arrowR: (c, w, h) => { frame(c, w, h, ORANGE, 8); arrow(c, w / 2, h / 2, w * 0.8, 34, 0, INK); },
  danger: (c, w, h) => {
    frame(c, w, h, PAPER, 6); c.fillStyle = RED; c.fillRect(16, 16, w - 32, 90);
    text(c, 'DANGER', w / 2, 63, 76, w - 60, PAPER, 1);
    text(c, 'Construction Site', w / 2, 160, 54, w - 50); text(c, 'Keep Out', w / 2, 230, 70, w - 50);
  },
  keepAway: (c, w, h) => {
    frame(c, w, h, '#dcb43a', 8);
    text(c, 'DANGER', w / 2, 80, 96, w - 60, INK, 1); text(c, 'Keep Away', w / 2, 175, 76, w - 60); text(c, 'No entry beyond buoys', w / 2, 248, 38, w - 60);
  },
  noAccess: (c, w, h) => { frame(c, w, h, ORANGE, 8); text(c, 'Path Closed', w / 2, 85, 80, w - 60); text(c, 'Use Other Footpath', w / 2, 170, 52, w - 60); },
  site: (c, w, h) => {
    frame(c, w, h, '#dcb43a', 7);
    poly(c, [w / 2, 26, w / 2 + 80, 160, w / 2 - 80, 160], INK); poly(c, [w / 2, 52, w / 2 + 58, 148, w / 2 - 58, 148], '#dcb43a');
    c.fillStyle = INK; c.fillRect(w / 2 - 6, 84, 12, 38); disc(c, w / 2, 134, 7, INK);
    text(c, 'Work In Progress', w / 2, 215, 50, w - 40);
  },
  view: (c, w, h, r) => {
    vgrad(c, 0, 0, w, h, '#9fb4c0', '#d5d8d2');
    c.fillStyle = '#7d7a74'; for (let i = 0; i < 5; i++) c.fillRect(30 + i * 55, 60, 12, 90);
    for (let j = 0; j < 3; j++) c.fillRect(20, 70 + j * 30, 260, 7);
    c.fillStyle = '#c9962a'; c.fillRect(200, 0, 10, 150); c.fillRect(90, 18, 200, 8);
    vgrad(c, 0, 140, w, 60, '#8a7258', '#6a5644');
    for (let i = 0; i < 60; i++) dab(c, r() * w, 145 + r() * 55, 8, 3, '#4a3c30', 0.3);
    c.fillStyle = 'rgba(200,220,230,0.25)'; c.fillRect(0, 0, w, h);
  },
  buoyMark: (c, w, h) => {
    c.fillStyle = '#c89a26'; c.fillRect(0, 0, w, h);
    c.strokeStyle = INK; c.lineWidth = 9; c.beginPath(); c.moveTo(28, 14); c.lineTo(68, 54); c.moveTo(68, 14); c.lineTo(28, 54); c.stroke();
    text(c, 'MB 4', w / 2, 86, 36, 84);
  },
  muralA, muralB, muralC,
};

export function drawAtlas(scale = 1, aniso = 4): THREE.Texture {
  if (typeof document === 'undefined') { const t = new THREE.DataTexture(new Uint8Array([200, 100, 50, 255]), 1, 1); t.needsUpdate = true; return t; }
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
  c.scale(scale, scale);
  const r = rng(77);
  for (const k of Object.keys(LAYOUT) as Art[]) {
    const [x, y, w, h] = LAYOUT[k];
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y);
    DRAW[k](c, w, h, r);
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
