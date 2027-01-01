import * as THREE from 'three';
import { rng, clamp, smooth } from './geo';
import { BRAND } from './themes';
import type { Sponsor } from './types';

/** Tileable value noise. */
function octave(size: number, cells: number, r: () => number, cellsY = cells): Float32Array {
  const g = new Float32Array(cells * cellsY).map(() => r());
  const o = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cellsY, y0 = Math.floor(fy); let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
    const y1 = (y0 + 1) % cellsY;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, x0 = Math.floor(fx); let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
      const x1 = (x0 + 1) % cells;
      const a = g[y0 * cells + x0]!, b = g[y0 * cells + x1]!, c = g[y1 * cells + x0]!, d = g[y1 * cells + x1]!;
      o[y * size + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return o;
}
function fbm(size: number, base: number, oct: number, r: () => number, stretch = 1): Float32Array {
  const o = new Float32Array(size * size); let amp = 1, tot = 0;
  for (let i = 0; i < oct; i++) {
    const n = octave(size, base << i, r, Math.max(1, Math.round((base << i) / stretch)));
    for (let k = 0; k < o.length; k++) o[k]! += n[k]! * amp;
    tot += amp; amp *= 0.55;
  }
  let lo = 1, hi = 0;
  for (const v of o) { lo = Math.min(lo, v / tot); hi = Math.max(hi, v / tot); }
  for (let k = 0; k < o.length; k++) o[k] = (o[k]! / tot - lo) / (hi - lo);
  return o;
}
function cellular(size: number, cells: number, r: () => number, wrapJ = 1): { d1: Float32Array; d2: Float32Array; id: Float32Array } {
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), id = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = 0.5 + (r() - 0.5) * wrapJ; py[i] = 0.5 + (r() - 0.5) * wrapJ; id[i] = r(); }
  const d1 = new Float32Array(size * size), d2 = new Float32Array(size * size), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = (x / size) * cells, fy = (y / size) * cells, cx = Math.floor(fx), cy = Math.floor(fy);
    let a = 9, b = 9, k = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const n = ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells);
      const d = Math.hypot(cx + i + px[n]! - fx, cy + j + py[n]! - fy);
      if (d < a) { b = a; a = d; k = n; } else if (d < b) b = d;
    }
    d1[y * size + x] = a; d2[y * size + x] = b; out[y * size + x] = id[k]!;
  }
  return { d1, d2, id: out };
}
function dataTex(size: number, data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
const b8 = (v: number) => Math.round(clamp(v, 0, 1) * 255);

export interface NoiseTextures { grain: THREE.Texture; macro: THREE.Texture; dispose(): void }
let shared: (NoiseTextures & { refs: number }) | null = null;

/**
 * grain: r aggregate albedo, gb normal xy, a height.
 * macro: r soft fbm, g streaks (along v), b cracks, a medium grime.
 */
export function getNoise(size = 512): NoiseTextures {
  if (!shared) {
    const r = rng(90210);
    const c = cellular(size, size / 6 > 64 ? 96 : 48, r);
    const fine = octave(size, size / 2, r);
    const mid = fbm(size, 8, 4, r);
    const h = new Float32Array(size * size), alb = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) {
      const stone = 1 - smooth(0.15, 0.75, c.d1[i]!);
      h[i] = clamp(stone * 0.6 + fine[i]! * 0.25 + mid[i]! * 0.3, 0, 1);
      const speck = c.id[i]! > 0.93 ? 0.35 : c.id[i]! < 0.1 ? -0.2 : (c.id[i]! - 0.5) * 0.4;
      alb[i] = clamp(0.5 + speck * stone + (fine[i]! - 0.5) * 0.45 + (mid[i]! - 0.5) * 0.25 - (1 - stone) * 0.1, 0, 1);
    }
    const g = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = h[y * size + ((x + 1) % size)]! - h[y * size + ((x + size - 1) % size)]!;
      const dy = h[((y + 1) % size) * size + x]! - h[((y + size - 1) % size) * size + x]!;
      g[i * 4] = b8(alb[i]!); g[i * 4 + 1] = b8(0.5 - dx * 1.6); g[i * 4 + 2] = b8(0.5 - dy * 1.6); g[i * 4 + 3] = b8(h[i]!);
    }
    const ms = 256;
    const soft = fbm(ms, 4, 5, r), streak = fbm(ms, 32, 3, r, 16), grime = fbm(ms, 12, 4, r);
    const cr = cellular(ms, 7, r);
    const warp = fbm(ms, 16, 3, r);
    const m = new Uint8Array(ms * ms * 4);
    for (let y = 0; y < ms; y++) for (let x = 0; x < ms; x++) {
      const i = y * ms + x;
      const wx = (x + Math.floor((warp[i]! - 0.5) * 40) + ms) % ms, wy = (y + Math.floor((soft[i]! - 0.5) * 50) + ms) % ms;
      const j = wy * ms + wx;
      const crack = (1 - smooth(0.0, 0.035, cr.d2[j]! - cr.d1[j]!)) * smooth(0.45, 0.65, soft[i]!);
      m[i * 4] = b8(soft[i]!); m[i * 4 + 1] = b8(streak[i]!); m[i * 4 + 2] = b8(crack); m[i * 4 + 3] = b8(grime[i]!);
    }
    const grain = dataTex(size, g), macro = dataTex(ms, m);
    shared = { grain, macro, refs: 0, dispose() { } };
    const s = shared;
    s.dispose = () => { if (--s.refs <= 0) { grain.dispose(); macro.dispose(); if (shared === s) shared = null; } };
  }
  shared.refs++;
  return shared;
}

export interface Cell { u0: number; v0: number; u1: number; v1: number; aspect: number }
export interface Atlas {
  texture: THREE.Texture;
  title: Cell;
  brand: Cell;
  sponsors: Cell[];
  chevronL: Cell; chevronR: Cell; chevronL2: Cell; chevronR2: Cell;
  dist: Record<number, Cell>;
  turn: Cell[];
  finish: Cell;
  marshal: Cell;
  plain: Cell;
}

const FONT = '"Anybody", "Arial Black", "Helvetica Neue", Arial, sans-serif';
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Painted-plaque palette [ground, ink, border] for local themes. */
export function buildAtlas(title: string, brand: string, sponsors: Sponsor[], accent: number, low = false, plaque?: [string, string, string], arrows?: [number, number]): Atlas {
  const W = 2048, H = 2048;
  const scale = low ? 0.5 : 1;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let ctx: CanvasRenderingContext2D | null = null;
  let texture: THREE.Texture;
  if (canvas) {
    canvas.width = W * scale; canvas.height = H * scale;
    ctx = canvas.getContext('2d');
    ctx?.scale(scale, scale);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = true;
    texture = t;
  } else {
    texture = dataTex(1, new Uint8Array([128, 128, 128, 255]));
  }
  const c = ctx;
  let cx = 0, cy = 0, rowH = 0;
  const R = rng(77);
  const cell = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Cell => {
    if (cx + w > W) { cx = 0; cy += rowH; rowH = 0; }
    const x = cx, y = cy; cx += w; rowH = Math.max(rowH, h);
    if (c && y + h <= H) {
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); draw(c);
      // Light grime so printed boards sit in the scene.
      for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(30,25,20,${0.02 + R() * 0.04})`; c.fillRect(R() * w, 0, 2 + R() * 30, h); }
      const gr = c.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(40,35,30,0)'); gr.addColorStop(1, 'rgba(40,35,30,0.22)');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.restore();
    }
    const px = 3;
    return { u0: (x + px) / W, u1: (x + w - px) / W, v0: 1 - (y + h - px) / H, v1: 1 - (y + px) / H, aspect: w / h };
  };
  const text = (c: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, col: string, slant = 0.18) => {
    c.save(); c.translate(x, y); c.transform(1, 0, -slant, 1, 0, 0);
    c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col;
    const m = c.measureText(s).width; const k = Math.min(1.3, maxW / Math.max(1, m));
    c.scale(k, 1); c.fillText(s, 0, size * 0.04); c.restore();
  };
  // Emblem: two opposed angular banks with an S channel between.
  const emblem = (c: CanvasRenderingContext2D, x: number, y: number, s: number, a: string, b: string) => {
    c.save(); c.translate(x, y); c.scale(s / 100, s / 100); c.transform(1, 0, -0.15, 1, 0, 0);
    c.fillStyle = a; c.beginPath();
    c.moveTo(-40, -50); c.lineTo(18, -50); c.lineTo(-8, -22); c.lineTo(-26, -8); c.lineTo(-26, 10); c.lineTo(4, 30); c.lineTo(-14, 50); c.lineTo(-40, 50); c.lineTo(-50, 40); c.lineTo(-50, -40); c.fill();
    c.rotate(Math.PI); c.fillStyle = b; c.fill(); c.restore();
  };
  const poly = (c: CanvasRenderingContext2D, pts: number[], col: string) => {
    c.fillStyle = col; c.beginPath(); c.moveTo(pts[0]!, pts[1]!); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!); c.fill();
  };
  const fill = (c: CanvasRenderingContext2D, col: string, w: number, h: number) => { c.fillStyle = col; c.fillRect(0, 0, w, h); };
  const acc = hex(accent);
  const words = brand.toUpperCase().split(' ');

  const plate = (c: CanvasRenderingContext2D, w: number, h: number) => { fill(c, plaque![2], w, h); c.fillStyle = plaque![0]; c.fillRect(14, 14, w - 28, h - 28); };
  const titleC = cell(2048, 256, (c) => {
    if (plaque) { plate(c, 2048, 256); text(c, title.toUpperCase(), 1024, 130, 1700, 140, plaque[1], 0); return; }
    fill(c, BRAND.ink, 2048, 256);
    for (let i = 0; i < 4; i++) { poly(c, [i * 70, 256, i * 70 + 40, 256, i * 70 + 140, 0, i * 70 + 100, 0], i % 2 ? BRAND.deep : acc); poly(c, [2048 - i * 70 - 140, 256, 2048 - i * 70 - 100, 256, 2048 - i * 70, 0, 2048 - i * 70 - 40, 0], i % 2 ? BRAND.deep : acc); }
    fill(c, BRAND.beacon, 2048, 10);
    text(c, title.toUpperCase(), 1024, 130, 1250, 150, BRAND.sail);
  });
  const brandC = cell(1024, 192, (c) => {
    fill(c, BRAND.ink, 1024, 192);
    emblem(c, 150, 96, 130, BRAND.sail, BRAND.beacon);
    if (words.length === 2) { text(c, words[0]!, 560, 58, 520, 62, BRAND.sail); text(c, words[1]!, 560, 132, 520, 92, BRAND.beacon); }
    else text(c, brand.toUpperCase(), 560, 96, 640, 100, BRAND.beacon);
  });
  const finishC = cell(1024, 192, (c) => {
    fill(c, BRAND.beacon, 1024, 192);
    emblem(c, 130, 96, 120, BRAND.ink, BRAND.ink);
    text(c, 'ACROSS THE LINE', 580, 98, 720, 100, BRAND.ink);
  });
  const sp = sponsors.slice(0, 12).map((s, i) => cell(1024, 160, (c) => {
    fill(c, s.bg, 1024, 160);
    const k = i % 4;
    c.fillStyle = c.strokeStyle = s.fg; c.lineWidth = 14;
    if (k === 0) { c.beginPath(); c.arc(120, 80, 46, 0, 7); c.fill(); c.fillStyle = s.bg; c.beginPath(); c.arc(120, 80, 22, 0, 7); c.fill(); }
    if (k === 1) { c.globalAlpha = 0.9; poly(c, [0, 160, 0, 0, 60, 0, 0, 60], s.fg); poly(c, [1024, 0, 1024, 160, 900, 160], s.fg); c.globalAlpha = 1; }
    if (k === 2) for (let j = 0; j < 3; j++) poly(c, [60 + j * 32, 125, 80 + j * 32, 125, 112 + j * 32, 35, 92 + j * 32, 35], s.fg);
    if (k === 3) { c.beginPath(); c.moveTo(60, 100); c.bezierCurveTo(100, 20, 130, 150, 175, 60); c.stroke(); }
    const tx = k === 1 ? 512 : 570, tw = k === 1 ? 760 : 700;
    text(c, s.name, tx, s.tag ? 68 : 82, tw, 84, s.fg, k === 1 ? 0.25 : 0.08);
    if (s.tag) { c.font = `700 26px ${FONT}`; c.textAlign = 'center'; c.fillStyle = s.fg; c.fillText(s.tag.split('').join(' '), tx, 134); }
  }));
  const chevron = (dir: number, bg: string, fg: string) => cell(512, 128, (c) => {
    fill(c, bg, 512, 128);
    if (dir < 0) { c.translate(512, 0); c.scale(-1, 1); }
    for (let i = 0; i < 3; i++) { const x = 70 + i * 140; poly(c, [x, 14, x + 60, 14, x + 110, 64, x + 60, 114, x, 114, x + 50, 64], fg); }
  });
  const own = arrows && [hex(arrows[0]), hex(arrows[1])];
  const [red, ink] = own ?? ['#b04a40', '#e8e4dc'];
  const chevronR = chevron(1, red, ink), chevronL = chevron(-1, red, ink);
  const [b2, f2] = own ?? plaque ?? ['#c8a048', '#1a1a1a'];
  const chevronR2 = chevron(1, b2, f2), chevronL2 = chevron(-1, b2, f2);
  const dist: Record<number, Cell> = {};
  for (const d of [150, 100, 50, 25]) dist[d] = cell(256, 160, (c) => { if (plaque) { plate(c, 256, 160); text(c, String(d), 128, 82, 190, 100, plaque[1], 0); return; } fill(c, '#f4f2ec', 256, 160); fill(c, '#c9202a', 256, 22); text(c, String(d), 128, 92, 200, 110, '#111111', 0); });
  const turn = [1, 2, 3, 4].map((n) => cell(256, 160, (c) => { fill(c, '#f2b705', 256, 160); poly(c, [128, 14, 240, 146, 16, 146], '#111111'); poly(c, [128, 40, 216, 134, 40, 134], '#f2b705'); text(c, ['!', '3', '2', '1'][n - 1]!, 128, 106, 80, 70, '#111111', 0); }));
  const marshal = cell(512, 128, (c) => {
    for (let i = -2; i < 14; i++) poly(c, [i * 64, 128, i * 64 + 32, 128, i * 64 + 96, 0, i * 64 + 64, 0], '#111111');
    c.globalCompositeOperation = 'destination-over'; fill(c, '#f2b705', 512, 128); c.globalCompositeOperation = 'source-over';
  });
  const plain = cell(64, 64, (c) => fill(c, acc, 64, 64));
  texture.needsUpdate = true;
  return { texture, title: titleC, brand: brandC, sponsors: sp, chevronL, chevronR, chevronL2, chevronR2, dist, turn, finish: finishC, marshal, plain };
}
