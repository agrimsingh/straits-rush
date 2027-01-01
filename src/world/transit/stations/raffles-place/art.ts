/** Self-made renditions after the station's enamel murals and historic photographs. */
import { Rng } from '../../../../core/rng';
import type { G, UV } from '../../kit/atlas';
import { AD_COUNT, advert } from './adverts';
import { directory, mapBoard, qrSticker, shopBoard, sticker, totem, totemMap } from './graphics';

export const ART = 3072, ART_H = 4096;
type Px = [number, number, number, number];
const R: Record<string, Px> = {
  mural0: [0, 0, 2048, 448], mural1: [0, 448, 2048, 448], old0: [0, 896, 2048, 512], old1: [0, 1408, 2048, 512],
  map: [0, 2816, 768, 832], totemA: [0, 3648, 320, 448], totemB: [320, 3648, 320, 448], tmap: [640, 3648, 384, 448], qr: [1536, 3648, 80, 160],
};
for (let i = 0; i < 8; i++) R['frame' + i] = [i * 256, 1920, 256, 128];
// Adverts come in a wide cut for door bays and a tall cut for posters.
for (let i = 0; i < AD_COUNT; i++) {
  R['wide' + i] = i < 5 ? [i * 408, 2048, 408, 448] : [2048 + ((i - 5) % 3) * 341, Math.floor((i - 5) / 3) * 400, 341, 400];
  R['ad' + i] = [2048 + (i % 4) * 256, 1600 + (i >> 2) * 448, 256, 448];
}
for (let i = 0; i < 4; i++) R['shop' + i] = [(i % 2) * 1024, 2496 + (i >> 1) * 160, 1024, 160];
for (let i = 0; i < 3; i++) R['dir' + i] = [768 + i * 426, 2816, 426, 832];
for (let i = 0; i < 4; i++) R['st' + i] = [1024 + i * 128, 3648, 128, 160];
export function artUV(k: string): UV { const [x, y, w, h] = R[k]; return [(x + 2) / ART, 1 - (y + h - 2) / ART_H, (x + w - 2) / ART, 1 - (y + 2) / ART_H]; }
/** Logical size each printed piece is authored at. */
const SIZE: Record<string, [number, number]> = { ad: [512, 896], wide: [680, 800], shop: [1024, 256], totem: [320, 640] };

const poly = (g: G, c: string | CanvasGradient, p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const rect = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const circ = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const grad = (g: G, x0: number, y0: number, x1: number, y1: number, ...s: string[]) => { const q = g.createLinearGradient(x0, y0, x1, y1); s.forEach((c, i) => q.addColorStop(i / (s.length - 1), c)); return q; };
const line = (g: G, c: string, w: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const grey = (v: number, a = 1) => `rgba(${v | 0},${v | 0},${(v * 0.98) | 0},${a})`;


/** A colonial frontage with arcades, pilasters and a cornice. */
function frontage(g: G, r: Rng, x: number, base: number, w: number, h: number, tone: number, mono: boolean, roof = 0) {
  const C = (v: number) => (mono ? grey(v) : `rgb(${(v * 1.02) | 0},${(v * 0.97) | 0},${(v * 0.88) | 0})`);
  const floors = Math.max(2, Math.round(h / 80)), fh = h / floors, bays = Math.max(3, Math.round(w / 46)), bw = w / bays;
  g.fillStyle = grad(g, x, 0, x + w, 0, C(tone), C(tone * 0.82)); g.fillRect(x, base - h, w, h);
  if (roof === 1) { poly(g, C(tone * 0.45), [x - 6, base - h, x + 30, base - h - 40, x + w - 30, base - h - 40, x + w + 6, base - h]); for (let i = 0; i < w; i += 9) line(g, C(tone * 0.35), 1.5, x + i, base - h, x + 30 + (i / w) * (w - 60), base - h - 40); }
  if (roof === 2) { poly(g, C(tone * 0.95), [x + w * 0.25, base - h, x + w / 2, base - h - 55, x + w * 0.75, base - h]); poly(g, C(tone * 0.7), [x + w * 0.32, base - h - 6, x + w / 2, base - h - 44, x + w * 0.68, base - h - 6]); }
  if (roof === 3) { rect(g, C(tone * 0.9), x + w / 2 - 40, base - h - 60, 80, 60); g.fillStyle = C(tone * 0.5); g.beginPath(); g.arc(x + w / 2, base - h - 60, 40, Math.PI, 0); g.fill(); circ(g, C(230), x + w / 2, base - h - 30, 16); line(g, C(40), 2, x + w / 2, base - h - 42, x + w / 2, base - h - 30, x + w / 2 + 9, base - h - 26); }
  for (let f = 0; f < floors; f++) {
    const y = base - (f + 1) * fh;
    rect(g, C(tone * 1.08), x - 3, y, w + 6, 6); rect(g, C(tone * 0.5), x, y + 6, w, 4);
    for (let b = 0; b < bays; b++) {
      const bx = x + b * bw, ww = bw * 0.56, wx = bx + (bw - ww) / 2, wy = y + fh * 0.25, wh = f ? fh * 0.6 : fh * 0.75;
      g.fillStyle = C(f ? r.range(35, 75) : r.range(25, 50)); g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.fill();
      g.strokeStyle = C(tone * 1.1); g.lineWidth = 3; g.beginPath(); g.arc(wx + ww / 2, wy + ww / 2, ww / 2 + 2, Math.PI, 0); g.stroke();
      if (f) { line(g, C(tone * 0.8), 2, wx + ww / 2, wy, wx + ww / 2, wy + wh); for (let k = 0; k < 5; k++) rect(g, C(tone * 0.9), wx + (k * ww) / 5, wy + wh, 3, 8); }
      rect(g, C(tone * 1.06), bx, y + 10, 5, fh - 10); rect(g, C(tone * 0.65), bx + 5, y + 10, 2, fh - 10);
    }
  }
  rect(g, C(tone * 1.1), x - 6, base - h - 8, w + 12, 10); rect(g, C(tone * 0.55), x - 4, base - h + 2, w + 8, 5);
}

function figure(g: G, x: number, y: number, s: number, body: string, legs: string, skin: string, hat?: string) {
  const sw = ((x * 0.37) % 1) * 0.12 - 0.06;
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + s * 0.12, y, s * 0.25, s * 0.05, 0, 0, 7); g.fill();
  g.lineCap = 'round';
  line(g, legs, s * 0.08, x - s * 0.05, y - s * 0.5, x - s * (0.06 + sw), y - s * 0.03); line(g, legs, s * 0.08, x + s * 0.05, y - s * 0.5, x + s * (0.06 + sw), y - s * 0.03);
  g.fillStyle = body; g.beginPath(); g.moveTo(x - s * 0.13, y - s * 0.42); g.lineTo(x - s * 0.13, y - s * 0.74); g.quadraticCurveTo(x, y - s * 0.9, x + s * 0.13, y - s * 0.74); g.lineTo(x + s * 0.13, y - s * 0.42); g.fill();
  poly(g, 'rgba(0,0,0,.25)', [x + s * 0.03, y - s * 0.8, x + s * 0.13, y - s * 0.74, x + s * 0.13, y - s * 0.42, x + s * 0.05, y - s * 0.42]);
  line(g, body, s * 0.055, x - s * 0.12, y - s * 0.74, x - s * 0.17, y - s * 0.5); line(g, body, s * 0.055, x + s * 0.12, y - s * 0.74, x + s * 0.16, y - s * 0.52);
  circ(g, skin, x, y - s * 0.9, s * 0.07); g.fillStyle = 'rgba(20,20,20,.8)'; g.beginPath(); g.arc(x, y - s * 0.91, s * 0.072, Math.PI, 0); g.fill();
  if (hat) { poly(g, hat, [x - s * 0.17, y - s * 0.92, x, y - s * 1.05, x + s * 0.17, y - s * 0.92]); line(g, 'rgba(0,0,0,.4)', 1.5, x - s * 0.17, y - s * 0.92, x + s * 0.17, y - s * 0.92); }
}
function rickshaw(g: G, x: number, y: number, s: number) {
  g.fillStyle = grey(40); g.beginPath(); g.moveTo(x - s * 0.3, y - s * 0.5); g.quadraticCurveTo(x - s * 0.35, y - s * 1.15, x + s * 0.15, y - s * 1.05); g.lineTo(x + s * 0.2, y - s * 0.5); g.fill();
  rect(g, grey(60), x - s * 0.3, y - s * 0.55, s * 0.55, s * 0.15);
  line(g, grey(50), s * 0.03, x + s * 0.2, y - s * 0.45, x + s * 0.9, y - s * 0.4);
  g.strokeStyle = grey(30); g.lineWidth = s * 0.04; g.beginPath(); g.arc(x, y - s * 0.28, s * 0.28, 0, 7); g.stroke();
  for (let i = 0; i < 8; i++) { const a = i * 0.785; line(g, grey(70), 1.2, x, y - s * 0.28, x + Math.cos(a) * s * 0.28, y - s * 0.28 + Math.sin(a) * s * 0.28); }
}
function tree(g: G, r: Rng, x: number, y: number, s: number, cols: string[]) {
  g.lineCap = 'round';
  line(g, cols[0], s * 0.06, x, y, x, y - s * 0.45);
  for (const d of [-1, 1]) line(g, cols[0], s * 0.03, x, y - s * 0.4, x + d * s * 0.2, y - s * 0.7);
  // clumps lit from the upper left
  for (let c = 0; c < 14; c++) {
    const a = r.range(0, 6.3), d = Math.sqrt(r.next()), cx = x + Math.cos(a) * d * s * 0.34, cy = y - s * 0.72 + Math.sin(a) * d * s * 0.2, cr = s * r.range(0.1, 0.17);
    for (let i = 0; i < 45; i++) {
      const b = r.range(0, 6.3), e = Math.sqrt(r.next()) * cr, px = Math.cos(b) * e, py = Math.sin(b) * e * 0.8;
      const lit = Math.max(0, Math.min(cols.length - 1, Math.floor(((0.5 - (px + py) / (cr * 3)) + r.range(-0.2, 0.2)) * cols.length)));
      g.fillStyle = cols[lit]; g.beginPath(); g.ellipse(cx + px, cy + py, s * r.range(0.012, 0.03), s * r.range(0.008, 0.018), r.range(0, 3), 0, 7); g.fill();
    }
  }
}
function junk(g: G, x: number, y: number, s: number, hull: string, sail: string) {
  poly(g, hull, [x - s * 0.6, y - s * 0.2, x - s * 0.3, y - s * 0.1, x + s * 0.5, y - s * 0.12, x + s * 0.65, y - s * 0.28, x + s * 0.5, y + s * 0.05, x - s * 0.45, y + s * 0.05]);
  for (const [o, k] of [[-0.25, 0.8], [0.1, 1], [0.4, 0.6]]) {
    const mx = x + o * s, t = y - s * k;
    line(g, hull, s * 0.025, mx, y - s * 0.1, mx, t);
    poly(g, sail, [mx - s * 0.12, y - s * 0.25, mx - s * 0.1, t + s * 0.12, mx + s * 0.14, t, mx + s * 0.2, y - s * 0.28]);
    for (let i = 1; i < 6; i++) { const yy = t + ((y - s * 0.27 - t) * i) / 6 + 4; line(g, hull, 1.5, mx - s * 0.11, yy + 6, mx + s * 0.18, yy); }
  }
}

/** Value noise tile used to mottle paint and old prints. */
let noiseTile: HTMLCanvasElement | null = null;
function noise() {
  if (noiseTile) return noiseTile;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, r = new Rng(11), im = g.createImageData(256, 256);
  const oct = [4, 8, 16, 32, 64].map((n) => ({ n, v: Array.from({ length: n * n }, () => r.next()) }));
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    let v = 0, amp = 0.5;
    for (const { n, v: o } of oct) {
      const fx = (x / 256) * n, fy = (y / 256) * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j, at = (p: number, q: number) => o[(q % n) * n + (p % n)];
      v += amp * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w); amp *= 0.5;
    }
    const k = (y * 256 + x) * 4, q = Math.max(0, Math.min(255, (v - 0.48) * 420 + 128 + (r.next() - 0.5) * 70));
    im.data[k] = im.data[k + 1] = im.data[k + 2] = q; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0); return (noiseTile = c);
}
function mottle(g: G, w: number, h: number, a: number, scale = 1) {
  g.save(); g.globalCompositeOperation = 'overlay'; g.globalAlpha = a;
  const p = g.createPattern(noise(), 'repeat')!; p.setTransform(new DOMMatrix().scale(scale)); g.fillStyle = p; g.fillRect(0, 0, w, h); g.restore();
}
function layer(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d')!; }

/** A terrace running away toward a vanishing point. */
function terrace(g: G, r: Rng, x0: number, vx: number, hz: number, h0: number, n: number) {
  const src = layer(1600, 400);
  let x = 0; while (x < 1600) { const bw = r.range(180, 300); frontage(src, r, x, 400, bw, r.range(240, 320), r.range(140, 215), true, r.pick([0, 1, 1, 2])); x += bw; }
  mottle(src, 1600, 400, 0.5, 1.5);
  const N = 160;
  for (let i = 0; i < N; i++) {
    // perspective: depth grows linearly along the wall
    const d0 = 1 + (i / N) * n, d1 = 1 + ((i + 1) / N) * n;
    const X0 = vx + (x0 - vx) / d0, X1 = vx + (x0 - vx) / d1, top = hz - (h0 * 0.72) / d0, hh = h0 / d0;
    g.drawImage(src.canvas, (i / N) * 1600, 0, 1600 / N, 400, Math.min(X0, X1), top, Math.abs(X1 - X0) + 1, hh);
  }
}

function oldScene(out: G, w: number, h: number, v: number) {
  const g = layer(w, h), r = new Rng(1900 + v), hz = h * 0.6;
  g.fillStyle = grad(g, 0, 0, 0, hz, grey(190), grey(225), grey(238)); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { const x = r.range(0, w), y = r.range(10, hz - 80), q = g.createRadialGradient(x, y, 0, x, y, 90); q.addColorStop(0, grey(r.chance(0.6) ? 255 : 170, 0.35)); q.addColorStop(1, grey(220, 0)); g.save(); g.translate(x, y); g.scale(2.4, 0.5); g.translate(-x, -y); g.fillStyle = q; g.fillRect(x - 90, y - 90, 180, 180); g.restore(); }
  const crowd = (n: number, xa: number, xb: number) => {
    const L = Array.from({ length: n }, () => r.next() ** 1.6).sort((p, q) => p - q);
    for (const d of L) { const y = hz + 40 + d * (h - hz - 30), s = 34 + d * 130; figure(g, r.range(xa, xb), y, s, grey(r.chance(0.65) ? r.range(190, 235) : r.range(50, 90)), grey(r.range(40, 190)), grey(r.range(110, 160)), r.chance(0.45) ? grey(r.range(170, 215)) : undefined); }
  };
  if (v === 0) {
    g.fillStyle = grad(g, 0, hz, 0, h, grey(150), grey(120), grey(165)); g.fillRect(0, hz, w, h - hz);
    let x = 500, i = 0;
    while (x < 1500) { const bw = r.range(160, 260); frontage(g, r, x, hz + 30, bw, r.range(110, 170), r.range(150, 200), true, [1, 2, 3, 1][i++ % 4]); x += bw; }
    g.fillStyle = grad(g, 0, hz - 200, 0, hz + 30, grey(215, 0), grey(215, 0.4)); g.fillRect(0, hz - 200, w, 230);
    terrace(g, r, -40, 900, hz + 10, 520, 4); terrace(g, r, w + 40, 1150, hz + 10, 520, 4);
    poly(g, grey(40, 0.3), [0, h - 60, 700, hz + 70, 900, hz + 80, 500, h, 0, h]);
    for (let k = 0; k < 900; k++) { const d = r.next(); rect(g, grey(r.range(90, 200), 0.35), r.range(0, w), hz + 40 + d * (h - hz), 6 + d * 40, 1 + d * 2); }
    for (const [tx, s] of [[760, 190], [1290, 170], [640, 250]]) tree(g, r, tx, hz + 40 + s * 0.25, s, [grey(30), grey(50), grey(75), grey(105)]);
    for (let i = 0; i < 18; i++) rickshaw(g, 560 + i * 52 + r.range(-8, 8), hz + 95 + r.range(0, 8), 70);
    for (let i = 0; i < 3; i++) rickshaw(g, 450 + i * 480 + r.range(0, 80), h - 70 - r.range(0, 30), 105);
    crowd(60, 0, w);
  } else {
    // river quay with lighters
    let x = -20, i = 0;
    while (x < w) { const bw = r.range(110, 200); frontage(g, r, x, hz, bw, r.range(80, 150), r.range(150, 205), true, i++ % 3 ? 1 : 2); x += bw + r.range(0, 8); }
    g.fillStyle = grad(g, 0, hz - 200, 0, hz, grey(220, 0), grey(220, 0.35)); g.fillRect(0, hz - 200, w, 200);
    g.fillStyle = grad(g, 0, hz, 0, h, grey(175), grey(120), grey(90)); g.fillRect(0, hz, w, h - hz);
    for (let k = 0; k < 2200; k++) { const d = r.next(); rect(g, grey(r.range(80, 230), 0.4), r.range(0, w), hz + d * (h - hz), 5 + d * 45, 1 + d * 1.5); }
    // suspension bridge
    const b0 = w * 0.62, b1 = w * 0.98, by = hz + 6;
    for (const bx of [b0, b1]) { rect(g, grey(70), bx - 10, by - 120, 20, 130); poly(g, grey(60), [bx - 12, by - 120, bx, by - 150, bx + 12, by - 120]); }
    g.strokeStyle = grey(50); g.lineWidth = 4; g.beginPath(); g.moveTo(b0, by - 115); g.quadraticCurveTo((b0 + b1) / 2, by + 95, b1, by - 115); g.stroke();
    for (let k = 1; k < 30; k++) { const t = k / 30, xx = b0 + (b1 - b0) * t; line(g, grey(70), 1.5, xx, by, xx, by - 115 + 420 * t * (1 - t)); }
    rect(g, grey(55), b0 - 60, by - 6, b1 - b0 + 120, 10);
    for (let k = 0; k < 26; k++) {
      const d = k / 26, bx = 700 + r.range(0, 1300), yy = hz + 30 + d * 190, s = 70 + d * 170;
      rect(g, grey(40, 0.25), bx - s * 0.5, yy, s, s * 0.08);
      if (k % 3 === 0) junk(g, bx, yy, s * 1.2, grey(35), grey(r.range(110, 180)));
      else { // twakow lighter with a curved canopy
        poly(g, grey(40), [bx - s * 0.6, yy - s * 0.14, bx + s * 0.6, yy - s * 0.12, bx + s * 0.45, yy + s * 0.03, bx - s * 0.45, yy + s * 0.03]);
        g.fillStyle = grad(g, 0, yy - s * 0.35, 0, yy - s * 0.1, grey(170), grey(90)); g.beginPath(); g.ellipse(bx, yy - s * 0.12, s * 0.3, s * 0.2, 0, Math.PI, 0); g.fill();
        for (let j = -3; j <= 3; j++) line(g, grey(60, 0.6), 1.2, bx + j * s * 0.08, yy - s * 0.12, bx + j * s * 0.07, yy - s * 0.3 + Math.abs(j) * s * 0.02);
        line(g, grey(40), 2 + d * 3, bx + s * 0.35, yy - s * 0.1, bx + s * 0.35, yy - s * 0.8);
      }
    }
    poly(g, grad(g, 0, hz, 0, h, grey(150), grey(120)), [0, hz, 760, hz, 1150, h, 0, h]);
    poly(g, grey(60), [760, hz, 775, hz, 1200, h, 1150, h]);
    for (let k = 0; k < 40; k++) { const t = (k / 40) ** 1.5, yy = hz + t * (h - hz); line(g, grey(80, 0.5), 1 + t * 2, 0, yy, 760 + 390 * t, yy); }
    terrace(g, r, -40, 700, hz - 10, 480, 4);
    for (let k = 0; k < 60; k++) { const d = r.next(), yy = hz + 40 + d * 160, s = 14 + d * 40, bx = 560 + d * 300 + r.range(-80, 80); g.fillStyle = grad(g, 0, yy - s, 0, yy, grey(170), grey(80)); g.beginPath(); g.ellipse(bx, yy - s * 0.3, s * 0.6, s * 0.35, 0, 0, 7); g.fill(); }
    crowd(40, 150, 800);
  }
  mottle(g, w, h, 0.45, 2); mottle(g, w, h, 0.3, 0.8);
  // An old print: softened, warm-toned and vignetted.
  out.save(); out.filter = 'blur(0.5px) contrast(1.15) brightness(0.85) sepia(0.35)'; out.drawImage(g.canvas, 0, 0); out.restore();
  out.fillStyle = grad(out, 0, 0, 0, h, 'rgba(40,30,20,.25)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(40,30,20,.3)'); out.fillRect(0, 0, w, h);
  // Three separate prints, each with its own mount and tone.
  for (let i = 0; i < 3; i++) {
    const x = (i * w) / 3, pw = w / 3;
    rect(out, ['rgba(90,60,30,.10)', 'rgba(0,0,0,0)', 'rgba(40,40,50,.12)'][i], x, 0, pw, h);
    out.strokeStyle = 'rgba(30,25,20,.35)'; out.lineWidth = 30; out.strokeRect(x + 15, 15, pw - 30, h - 30);
    out.strokeStyle = '#2a2622'; out.lineWidth = 12; out.strokeRect(x + 6, 6, pw - 12, h - 12);
  }
}

function tower(g: G, r: Rng, x: number, base: number, w: number, h: number, c: string) {
  const sp = w * 0.3;
  g.fillStyle = grad(g, 0, base - h, 0, base, c, '#7d9cc4'); g.fillRect(x, base - h, w, h);
  poly(g, '#3c5a86', [x + w, base - h, x + w + sp, base - h + 10, x + w + sp, base, x + w, base]);
  for (let y = base - h + 6; y < base; y += 7) { rect(g, 'rgba(30,50,90,.35)', x, y, w, 3); line(g, 'rgba(20,30,60,.4)', 2, x + w, y, x + w + sp, y + 8); }
  for (let k = x + 6; k < x + w; k += 9) rect(g, 'rgba(255,255,255,.18)', k, base - h, 2, h);
  for (let i = 0; i < 12; i++) rect(g, 'rgba(255,236,190,.6)', x + r.range(2, w - 8), base - r.range(10, h - 8), 6, 3);
  poly(g, 'rgba(255,255,255,.18)', [x, base - h, x + w * 0.6, base - h, x, base - h * 0.4]);
}
const shadeOf = (g: G, x0: number, x1: number) => grad(g, x0, 0, x1, 0, 'rgba(255,245,230,.22)', 'rgba(0,0,0,0)', 'rgba(25,30,70,.38)');
/** Half-length figure modelled with soft light, as in the enamel panels. */
function bust(g: G, r: Rng, x: number, y: number, s: number, shirt: string, skin: string, hair: string, flip = 1, scarf = false, plain = false) {
  g.save(); g.translate(x, y); g.scale(flip * s, s); g.rotate(r.range(-0.07, 0.07));
  g.lineJoin = 'round'; g.lineCap = 'round';
  const form = (c: string, x0 = -50, x1 = 50) => { g.fillStyle = c; g.fill(); g.fillStyle = shadeOf(g, x0, x1); g.fill(); };
  const long = !scarf && !plain && r.chance(0.4);
  if (long) { g.beginPath(); g.moveTo(-26, -20); g.bezierCurveTo(-30, -55, 30, -55, 27, -20); g.lineTo(30, 40); g.lineTo(-30, 40); g.closePath(); form(hair, -30, 30); }
  const body = () => { g.beginPath(); g.moveTo(-48, 230); g.bezierCurveTo(-50, 150, -56, 90, -52, 62); g.bezierCurveTo(-50, 40, -30, 34, -14, 28); g.lineTo(14, 28); g.bezierCurveTo(30, 34, 50, 40, 52, 62); g.bezierCurveTo(56, 90, 50, 150, 48, 230); g.closePath(); };
  if (!plain && r.chance(0.3)) {
    g.beginPath(); g.moveTo(40, 55); g.quadraticCurveTo(75, 40, 74, -30); g.strokeStyle = shirt; g.lineWidth = 20; g.stroke(); g.strokeStyle = 'rgba(25,30,70,.25)'; g.lineWidth = 8; g.stroke();
    g.beginPath(); g.ellipse(74, -46, 10, 14, 0, 0, 7); form(skin, 64, 84);
  }
  body(); form(shirt);
  for (let i = 0; i < 5; i++) { const fx = r.range(-35, 35); g.strokeStyle = i % 2 ? 'rgba(20,25,60,.16)' : 'rgba(255,255,255,.14)'; g.lineWidth = r.range(3, 7); g.beginPath(); g.moveTo(fx, r.range(70, 110)); g.quadraticCurveTo(fx + r.range(-12, 12), 150, fx + r.range(-8, 8), 220); g.stroke(); }
  line(g, 'rgba(20,25,60,.25)', 3, -34, 80, -36, 220); line(g, 'rgba(20,25,60,.3)', 3, 34, 80, 36, 220);
  if (scarf) {
    const sc = r.pick(['#e8e4f0', '#c8a0c8', '#8ab0d0', '#e0c090']);
    g.beginPath(); g.moveTo(-28, -12); g.bezierCurveTo(-32, -60, 32, -60, 29, -12); g.quadraticCurveTo(32, 26, 46, 58); g.quadraticCurveTo(0, 88, -46, 58); g.quadraticCurveTo(-32, 26, -28, -12); form(sc);
  } else {
    g.beginPath(); g.moveTo(-9, 5); g.lineTo(-10, 30); g.lineTo(2, 50); g.lineTo(12, 30); g.lineTo(10, 5); form(skin, -10, 12);
    poly(g, 'rgba(60,25,20,.35)', [-9, 8, 10, 8, 10, 22, -9, 26]);
    if (!plain) { poly(g, 'rgba(255,255,255,.75)', [-14, 27, 2, 50, -12, 46, -20, 32]); poly(g, 'rgba(220,225,235,.75)', [16, 27, 2, 50, 15, 46, 22, 32]);
    if (r.chance(0.35)) poly(g, r.pick(['#8a2a30', '#2a3a70', '#3a5a4a']), [-2, 48, 6, 48, 8, 120, 2, 130, -4, 120]); }
  }
  g.beginPath(); g.moveTo(-19, -18); g.bezierCurveTo(-21, -44, 21, -44, 20, -16); g.bezierCurveTo(20, 4, 10, 17, 2, 17); g.bezierCurveTo(-8, 17, -18, 4, -19, -18); form(skin, -20, 22);
  if (!scarf) { g.beginPath(); g.moveTo(-22, -8); g.bezierCurveTo(-28, -52, 30, -54, 22, -12); g.quadraticCurveTo(14, -32, 0, -29); g.quadraticCurveTo(-12, -22, -22, -8); form(hair, -24, 24); line(g, 'rgba(255,255,255,.15)', 3, -12, -36, 4, -40); }
  for (const e of [-8, 10]) { line(g, 'rgba(40,25,20,.7)', 2.2, e - 5, -19, e + 5, -20); g.fillStyle = 'rgba(40,25,20,.85)'; g.beginPath(); g.ellipse(e, -12, 3, 1.8, 0, 0, 7); g.fill(); }
  line(g, 'rgba(110,50,30,.45)', 2, 3, -10, 5, -2, 1, -1);
  g.strokeStyle = 'rgba(140,55,45,.8)'; g.lineWidth = 2.4; g.beginPath(); g.arc(2, 1, 6.5, 0.4, 2.7); g.stroke();
  g.restore();
}
/** Loose brush marks over a region. */
function strokes(g: G, r: Rng, x: number, y: number, w: number, h: number, n: number, cols: string[], len = 30, ang = 0) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) { const px = x + r.range(0, w), py = y + r.range(0, h), a = ang + r.range(-0.25, 0.25), l = len * r.range(0.4, 1.3); line(g, r.pick(cols), r.range(2, 7), px, py, px + Math.cos(a) * l, py + Math.sin(a) * l); }
}
function glow(g: G, x: number, y: number, rr: number, c: string) { const q = g.createRadialGradient(x, y, 0, x, y, rr); q.addColorStop(0, c); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }

/** Train on a curving viaduct, drawn as a run of cross-sections from far to near. */
function train(g: G, h: number) {
  const at = (t: number) => { const k = 0.08 + t * t * 1.25; return { x: 900 - 520 * Math.pow(t, 0.8) + 60 * Math.sin(t * 3), y: 250 + 150 * t * t, k }; };
  for (let i = 0; i <= 60; i++) { const p = at(i / 60); rect(g, '#8d98aa', p.x - 70 * p.k, p.y, 150 * p.k, 26 * p.k); if (i % 9 === 4) rect(g, '#6d7890', p.x - 14 * p.k, p.y, 28 * p.k, h); }
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, p = at(t), k = p.k * 120, gap = i % 30 === 0;
    g.fillStyle = gap ? '#4a5468' : grad(g, 0, p.y - k * 1.1, 0, p.y, '#f4f6f8', '#c8d0da', '#8a94a4');
    g.beginPath(); g.roundRect(p.x - k * 0.5, p.y - k * 1.1, k, k * 1.1, k * 0.18); g.fill();
    if (!gap) { rect(g, i % 6 < 4 ? '#2c4468' : '#c8d0da', p.x - k * 0.5, p.y - k * 0.85, k, k * 0.3); rect(g, '#c8302a', p.x - k * 0.5, p.y - k * 0.45, k, k * 0.12); }
  }
  const p = at(1), k = p.k * 120;
  g.fillStyle = grad(g, p.x - k / 2, 0, p.x + k / 2, 0, '#f8f8f8', '#b8c0cc'); g.beginPath(); g.roundRect(p.x - k * 0.5, p.y - k * 1.1, k, k * 1.1, k * 0.18); g.fill();
  g.fillStyle = grad(g, 0, p.y - k, 0, p.y - k * 0.5, '#1a2a48', '#4a6a98'); g.beginPath(); g.roundRect(p.x - k * 0.4, p.y - k * 0.95, k * 0.8, k * 0.42, 10); g.fill();
  rect(g, '#c8302a', p.x - k * 0.5, p.y - k * 0.45, k, k * 0.12);
  for (const s of [-1, 1]) { glow(g, p.x + s * k * 0.32, p.y - k * 0.2, 30, 'rgba(255,250,220,.9)'); circ(g, '#fff', p.x + s * k * 0.32, p.y - k * 0.2, 6); }
}

function flag(g: G, x0: number, y0: number, W: number, H: number) {
  const src = layer(W, H);
  rect(src, '#d0202e', 0, 0, W, H / 2); rect(src, '#f2f2f0', 0, H / 2, W, H / 2);
  const R = H * 0.17, cx = W * 0.2, cy = H * 0.25;
  circ(src, '#fff', cx, cy, R); circ(src, '#d0202e', cx + R * 0.42, cy, R * 0.95);
  for (let i = 0; i < 5; i++) { const a = -1.57 + i * 1.2566, sx = cx + R * 0.95 + Math.cos(a) * R * 0.45, sy = cy + Math.sin(a) * R * 0.45; const p: number[] = []; for (let k = 0; k < 10; k++) { const b = -1.57 + k * 0.628, q = (k % 2 ? 0.08 : 0.2) * R; p.push(sx + Math.cos(b) * q, sy + Math.sin(b) * q); } poly(src, '#fff', p); }
  for (let i = 0; i < W; i += 2) {
    const ph = i / 55, o = Math.sin(ph) * (6 + (i / W) * 26) - (i / W) * 30, sh = Math.cos(ph);
    g.drawImage(src.canvas, i, 0, 2, H, x0 + i, y0 + o, 2.5, H);
    rect(g, sh > 0 ? `rgba(255,255,255,${sh * 0.14})` : `rgba(30,20,60,${-sh * 0.3})`, x0 + i, y0 + o, 2, H);
  }
}

function mural(out: G, w: number, h: number, v: number) {
  const g = layer(w, h), r = new Rng(1987 + v), hz = h * 0.68;
  g.fillStyle = grad(g, 0, 0, 0, hz, '#27467e', '#4f7fb8', '#b4cde4'); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) glow(g, r.range(0, w), r.range(20, 220), r.range(40, 130), 'rgba(235,242,255,.3)');
  strokes(g, r, 0, 0, w, hz, 500, ['rgba(255,255,255,.07)', 'rgba(20,40,90,.07)'], 60, -0.15);
  const skins = ['#e2b08a', '#c08860', '#8e6044', '#ecc4a2'], shirts = ['#eceee8', '#4a74b0', '#d8a040', '#b84848', '#4a8a70', '#d890a0', '#8aa8c8'];
  const hairs = ['#1c1614', '#2a1e18', '#3a2a22'];
  if (v === 0) {
    // harbour and skyline
    for (let i = 0; i < 12; i++) tower(g, r, 120 + i * 48 + r.range(-10, 10), hz - 40, r.range(30, 55), r.range(90, 230), r.pick(['#d8e2ee', '#9ab4d4', '#c4ccd8']));
    g.fillStyle = grad(g, 0, hz - 50, 0, h, '#5a86b8', '#1e3e70'); g.fillRect(0, hz - 50, 700, h);
    strokes(g, r, 0, hz - 45, 680, h - hz + 45, 500, ['rgba(210,230,255,.3)', 'rgba(10,30,70,.3)'], 26);
    junk(g, 110, hz + 50, 190, '#4a3028', '#c8784a'); junk(g, 250, hz + 10, 110, '#4a3028', '#d8a060');
    for (let i = 0; i < 5; i++) { const x = 40 + i * 70, y = h - 30 - (i % 2) * 30; poly(g, '#3a2a24', [x - 40, y - 10, x + 40, y - 10, x + 30, y + 6, x - 30, y + 6]); g.fillStyle = '#a88a60'; g.beginPath(); g.ellipse(x, y - 10, 22, 14, 0, Math.PI, 0); g.fill(); }
    // sweeping bands of motion behind the train
    g.fillStyle = grad(g, 700, 0, 1150, h, '#1e2c5c', '#3a5a98'); g.beginPath(); g.moveTo(640, h); g.quadraticCurveTo(800, 60, 1200, 0); g.lineTo(1200, h); g.fill();
    for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(170,200,240,${r.range(0.1, 0.35)})`; g.lineWidth = r.range(2, 8); g.beginPath(); g.moveTo(600 + i * 20, h); g.quadraticCurveTo(820 + i * 12, 120 + i * 8, 1200, i * 16); g.stroke(); }
    train(g, h);
    // right-hand townscape
    rect(g, '#7a8a78', 1560, hz, 500, h);
    for (let i = 0; i < 6; i++) tower(g, r, 1600 + i * 75, hz - 60, 50, r.range(120, 200), '#b8c8dc');
    frontage(g, r, 1620, hz + 60, 220, 170, 220, false, 1); frontage(g, r, 1840, hz + 70, 230, 190, 210, false, 2);
    rect(g, 'rgba(60,90,150,.25)', 1600, 100, 460, 300);
    tree(g, r, 1610, hz + 90, 190, ['#1c3a2c', '#2c5a3a', '#4a7a48', '#7aa060']);
    flag(g, 1060, 40, 560, 330);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 18 - row * 6; i++) {
      if (row === 2 && r.chance(0.3)) continue;
      const x = 640 + row * 200 + i * (58 + row * 75) + r.range(-30, 30);
      bust(g, r, x, h - 190 + row * 50 + r.range(-18, 18), (0.5 + row * 0.28) * r.range(0.85, 1.15), r.pick(shirts), r.pick(skins), r.pick(hairs), r.chance(0.5) ? 1 : -1, r.chance(0.2));
    }
  } else {
    // After "Pageant of Singapore's History": an ochre procession from the harbour to the colonial town.
    g.fillStyle = grad(g, 0, 0, 0, h, '#b8c8d0', '#ecd8a8', '#d8b078', '#b88850'); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 50; i++) glow(g, r.range(0, w), r.range(20, 200), r.range(50, 140), 'rgba(255,240,200,.35)');
    strokes(g, r, 0, 0, w, h, 700, ['rgba(255,240,210,.1)', 'rgba(140,90,40,.08)'], 60, -0.1);
    const work = ['#8a6a48', '#c8b088', '#5a6a80', '#e0d0b0', '#a0583a'];
    const wheel = (x: number, y: number, R: number) => { g.strokeStyle = '#4a3020'; g.lineWidth = R * 0.14; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); for (let k = 0; k < 10; k++) line(g, '#5a3a24', 2.5, x, y, x + Math.cos(k * 0.63) * R, y + Math.sin(k * 0.63) * R); };
    const ox = (x: number, y: number, s: number) => {
      g.save(); g.translate(x, y); g.scale(s, s);
      for (const k of [-60, -40, 45, 62]) line(g, '#a88858', 14, k, -80, k + 4, 0);
      g.fillStyle = grad(g, 0, -150, 0, -70, '#f0dcae', '#b8945c'); g.beginPath(); g.ellipse(0, -105, 85, 42, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(45, -140, 26, 20, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(100, -110, 34, 22, 0.5, 0, 7); g.fill();
      line(g, '#6a5038', 6, 92, -128, 80, -160); line(g, '#6a5038', 6, 104, -126, 112, -158);
      g.restore();
    };
    // harbour
    g.fillStyle = grad(g, 0, 220, 0, h, '#a8a890', '#6a6a58'); g.fillRect(0, 230, 420, h); g.fillStyle = grad(g, 300, 0, 420, 0, 'rgba(205,165,110,0)', 'rgba(205,165,110,1)'); g.fillRect(300, 230, 122, h);
    strokes(g, r, 0, 235, 400, 210, 300, ['rgba(255,240,200,.3)', 'rgba(60,50,30,.25)'], 26);
    junk(g, 120, 300, 200, '#5a3a24', '#d8a860'); junk(g, 300, 270, 120, '#5a3a24', '#c89050');
    // porter carrying a sack
    bust(g, r, 470, 190, 1.5, '#c8a878', '#a87048', '#1c1614', 1, false, true);
    g.fillStyle = grad(g, 380, 40, 600, 200, '#e0c898', '#8a6a40'); g.beginPath(); g.ellipse(580, 170, 100, 72, -0.3, 0, 7); g.fill();
    for (let k = 0; k < 6; k++) line(g, 'rgba(90,60,30,.35)', 3, 530 + k * 18, 130, 545 + k * 18, 215);
    line(g, '#a87048', 26, 540, 280, 620, 240, 630, 190);
    // bullock cart
    for (let i = 0; i < 6; i++) figure(g, 700 + i * 60 + r.range(-10, 10), 330 + (i % 2) * 30, 110, r.pick(work), '#5a4a3a', r.pick(skins), '#d8b878');
    rect(g, '#7a5230', 700, 320, 170, 40); for (let k = 0; k < 4; k++) { g.fillStyle = '#c8a870'; g.beginPath(); g.ellipse(730 + k * 38, 312, 26, 18, 0, 0, 7); g.fill(); }
    wheel(785, 375, 48); line(g, '#5a3a24', 7, 860, 340, 960, 330); ox(990, 410, 0.85);
    // shophouses and a labourer at the quay
    frontage(g, r, 1080, 250, 260, 190, 215, false, 1); rect(g, 'rgba(200,140,70,.3)', 1070, 10, 280, 245);
    for (let k = 0; k < 6; k++) line(g, '#5a4030', 9, 1060 + k * 60, h, 1080 + k * 60, 300);
    line(g, '#5a4030', 9, 1060, 330, 1400, 320);
    bust(g, r, 1230, 230, 1.25, '#7a6a58', '#8e6044', '#1c1614', -1, false, true);
    g.fillStyle = '#e8dcc0'; g.beginPath(); g.ellipse(1230, 190, 32, 16, 0, 0, 7); g.fill();
    // tram and colonial front
    frontage(g, r, 1560, 260, 300, 210, 225, false, 2); rect(g, 'rgba(200,140,70,.28)', 1550, 0, 320, 265);
    line(g, '#5a4a40', 2, 1340, 90, 1700, 70); line(g, '#3a3028', 4, 1480, 160, 1540, 80);
    g.fillStyle = grad(g, 0, 160, 0, 280, '#5a6a50', '#2e3a2e'); g.beginPath(); g.roundRect(1380, 160, 200, 120, 12); g.fill();
    for (let k = 0; k < 6; k++) rect(g, '#e8d8a8', 1392 + k * 31, 178, 24, 40); rect(g, '#c8a050', 1380, 232, 200, 8);
    for (const k of [1420, 1540]) circ(g, '#2a2420', k, 284, 14);
    // rickshaw
    wheel(1530, 390, 36); wheel(1600, 395, 36); g.fillStyle = '#3a3028'; g.beginPath(); g.moveTo(1510, 370); g.quadraticCurveTo(1500, 290, 1580, 300); g.lineTo(1610, 370); g.fill();
    // statue on a blue plinth
    poly(g, '#6a84b0', [1690, 420, 1810, 420, 1790, 390, 1710, 390]); rect(g, '#7a94c0', 1715, 270, 70, 122); rect(g, '#4a6490', 1760, 270, 25, 122); rect(g, '#8aa4cc', 1705, 258, 90, 14);
    figure(g, 1750, 260, 170, '#3a4a6a', '#3a4a6a', '#4a5a7a');
    figure(g, 1860, 400, 130, '#d8a040', '#a86a30', '#8e6044'); figure(g, 1905, 395, 135, '#a83a30', '#7a2a24', '#8e6044');
    // kampong house on stilts
    for (let k = 0; k < 5; k++) line(g, '#5a4030', 8, 1940 + k * 28, 300, 1940 + k * 28, 220);
    rect(g, '#a07848', 1930, 150, 130, 75); poly(g, '#7a5a34', [1910, 155, 1990, 90, 2070, 155]); rect(g, '#3a2a20', 1975, 175, 30, 45);
    tree(g, r, 2010, 440, 200, ['#3a4a24', '#5a6a30', '#8a8a40', '#b8a860']);
  }
  mottle(g, w, h, 0.2, 1.6); mottle(g, w, h, 0.18, 0.6);
  // The cool, slightly muted cast of fired enamel.
  out.save(); out.filter = `blur(0.6px) saturate(${v ? 0.85 : 0.75}) contrast(1.05)`; out.drawImage(g.canvas, 0, 0); out.restore();
  rect(out, v ? 'rgba(150,110,60,.08)' : 'rgba(50,70,120,.12)', 0, 0, w, h);
  for (let x = 256; x < w; x += 256) rect(out, 'rgba(0,0,0,.35)', x - 1, 0, 2, h);
  rect(out, 'rgba(0,0,0,.25)', 0, h / 2, w, 2);
}

export function paintArt(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = ART; c.height = ART_H;
  const g = c.getContext('2d')!;
  rect(g, '#777', 0, 0, ART, ART_H);
  for (const [k, [x, y, w, h]] of Object.entries(R)) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
    const n = +k.replace(/\D/g, ''), S = SIZE[k.replace(/[0-9AB]+$/, '')];
    const [W, H] = S ?? [w, h]; g.scale(w / W, h / H);
    if (k.startsWith('mural')) mural(g, w, h, n);
    else if (k.startsWith('old')) oldScene(g, w, h, n);
    else if (k.startsWith('frame')) g.drawImage(c, (n * 230) % 1500, 896 + (n % 2) * 512 + 60, 512, 256, 0, 0, w, h);
    else if (k.startsWith('ad') || k.startsWith('wide')) { const L = layer(W, H); advert(L, W, H, n); g.filter = 'saturate(0.85)'; g.drawImage(L.canvas, 0, 0); }
    else if (k === 'map') mapBoard(g, w, h);
    else if (k.startsWith('dir')) directory(g, w, h, n);
    else if (k.startsWith('totem')) totem(g, W, H, k[5]);
    else if (k === 'tmap') totemMap(g, w, h);
    else if (k.startsWith('st')) sticker(g, w, h, n);
    else if (k === 'qr') qrSticker(g, w, h);
    else if (k.startsWith('shop')) shopBoard(g, W, H, n);
    g.restore();
  }
  return c;
}
