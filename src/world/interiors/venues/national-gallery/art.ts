import { fetchAssetUrl } from '../../../../core/assets-io';
import * as THREE from 'three';
import { Rng } from '../../../../core/rng';
import { Atlas, fitText, type Rect } from '../../kit/atlas';

export interface Label { rect: Rect; aspect: number; /** Sampled from the paintings sheet. */ sheet?: boolean; /** Work on paper, shown matted. */ paper?: boolean }
type G = CanvasRenderingContext2D;
const SANS = '"Helvetica Neue",Helvetica,Arial,sans-serif', SERIF = '"Baskerville","Times New Roman",Georgia,serif';
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

export const SHEET = 'interiors/national-gallery/paintings.webp', SHEET2 = 'interiors/national-gallery/paintings-2.webp';
/** Cell of a 2048 px sheet: twelve wide works above eight upright ones. A second sheet doubles the set. */
function cell(i: number, sheets = 1) {
  const tall = i % 2 === 1, k = i >> 1;
  if (tall) { const m = k % (8 * sheets), n = m % 8; return { x: (n % 5) * 400, y: 1080 + Math.floor(n / 5) * 484 + (m >> 3) * 2048, w: 400, h: 484, paper: false }; }
  const m = k % (12 * sheets), n = m % 12; return { x: (n % 4) * 512, y: Math.floor(n / 4) * 360 + Math.floor(m / 12) * 2048, w: 512, h: 360, paper: n === 8 || n === 9 || n === 11 };
}
async function bitmap(url: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetchAssetUrl(url);
    if (!r.ok || !(r.headers.get('content-type') ?? 'image').includes('image')) return null;
    return await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' });
  } catch { return null; }
}
/** Both sheets stacked in one flipped bitmap, so they share a sampler. */
export async function loadSheet(url: string, more?: string): Promise<ImageBitmap | null> {
  const [a, b] = await Promise.all([bitmap(url), more ? bitmap(more) : null]);
  if (!a || !b) { b?.close(); return a; }
  const cv = new OffscreenCanvas(2048, 4096), g = cv.getContext('2d')!;
  g.drawImage(b, 0, 0); g.drawImage(a, 0, 2048); a.close(); b.close();
  return cv.transferToImageBitmap();
}

/** Lettering, signage and paintings: public-domain works when the sheet is present, original ones otherwise. Without a DOM it hands out placeholder rects. */
export class Art {
  private atlas: Atlas | null = typeof document === 'undefined' ? null : new Atlas(2048, 2048);
  private cache = new Map<string, Label>();
  private jobs: (() => void)[] = [];
  constructor(readonly sheet: ImageBitmap | null = null) {
    // Pack the tall panels first so that later lettering cannot waste whole shelves.
    for (let i = 0; i < 3; i++) this.banner(i);
    for (let i = 0; i < 3; i++) this.poster(i);
    if (!sheet) for (let i = 0; i < WORKS; i++) this.work(i);
  }

  text(s: string, serif = false): Label {
    const key = 't' + s + serif, hit = this.cache.get(key); if (hit) return hit;
    const H = 56, font = (px: number) => `${serif ? 500 : 600} ${px}px ${serif ? SERIF : SANS}`;
    let w = s.length * 34;
    if (this.atlas) { this.atlas.g.font = font(44); w = Math.min(1000, Math.ceil(this.atlas.g.measureText(s).width * 1.12 + 16)); }
    const l = this.panel(key, w, H, (g) => {
      g.font = font(44); (g as G & { letterSpacing?: string }).letterSpacing = '4px';
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, w / 2, H / 2 + 2, w - 8);
    });
    return l;
  }
  panel(key: string, w: number, h: number, draw: (g: G, w: number, h: number) => void): Label {
    const hit = this.cache.get(key); if (hit) return hit;
    const l: Label = { rect: this.atlas?.draw(w, h, draw) ?? [0, 0, 1, 1], aspect: w / h };
    this.cache.set(key, l); return l;
  }

  /** One of the original works. Even indices are landscapes, odd are upright. */
  work(i: number): Label {
    if (this.sheet) {
      const H = this.sheet.height, c = cell(i, H / 2048), e = 3, S = 2048;
      return { rect: [(c.x + e) / S, 1 - (c.y + c.h - e) / H, (c.x + c.w - e) / S, 1 - (c.y + e) / H], aspect: c.w / c.h, sheet: true, paper: c.paper };
    }
    const n = i % WORKS, tall = n % 2 === 1, key = 'a' + n, hit = this.cache.get(key); if (hit) return hit;
    const w = tall ? 200 : 300, h = tall ? 270 : 210;
    if (!this.atlas) { const l: Label = { rect: [0, 0, 1, 1], aspect: w / h }; this.cache.set(key, l); return l; }
    const cv = this.atlas.canvas, g = this.atlas.g;
    const rect = this.atlas.draw(w, h, () => {});
    const x = Math.round(rect[0] * cv.width) - 1, y = Math.round((1 - rect[3]) * cv.height) - 1;
    this.jobs.push(() => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); paint(g, w, h, n); g.restore(); });
    const l = { rect, aspect: w / h, paper: n % 4 === 0 || n % 4 === 1 }; this.cache.set(key, l); return l;
  }
  *steps() { while (this.jobs.length) { this.jobs.shift()!(); yield; } }

  caption() {
    return this.panel('cap', 96, 64, (g, w, h) => {
      g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#333'; g.fillRect(10, 10, 50, 5);
      g.fillStyle = '#888'; for (let i = 0; i < 6; i++) g.fillRect(10, 22 + i * 6, 76 - (i % 3) * 12, 2);
    });
  }
  way(lines: string[]) {
    return this.panel('w' + lines.join('|'), 384, 40 + lines.length * 44, (g, w, h) => {
      g.fillStyle = '#26272a'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3261e'; g.fillRect(0, 0, w, 8);
      g.fillStyle = '#f1ede4'; lines.forEach((s, i) => fitText(g, s, 22, 46 + i * 44, w - 44, 26, SANS, 500, 'left'));
    });
  }
  banner(i: number) {
    const [bg, a, b] = [['#9c1f1a', 'STORIES OF THE STRAITS', 'SOUTHEAST ASIAN ART'], ['#1f3f5a', 'LIGHT AND HARBOUR', 'A NEW SEASON'], ['#b07a1e', 'BETWEEN TWO WINGS', 'ARCHITECTURE WALK']][i % 3];
    return this.panel('b' + (i % 3), 96, 640, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.12)';
      for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(w / 2, h - 40, 20 + k * 18, Math.PI, 0); g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.25)'; g.stroke(); }
      g.save(); g.translate(w / 2, 30); g.rotate(Math.PI / 2); g.fillStyle = '#fff';
      fitText(g, a, 0, -10, 470, 34, SANS, 700, 'left'); fitText(g, b, 0, 24, 400, 17, SANS, 500, 'left'); g.restore();
    });
  }
  poster(i: number) {
    const [bg, a, b] = [['#e9e2d2', 'Tides & Terraces', 'Landscapes of the region'], ['#233b36', 'Harbours of the Straits', 'Nineteenth-century views'], ['#7a2e22', 'Sitters and Shores', 'Portraits and seascapes']][i % 3];
    return this.panel('p' + (i % 3), 256, 360, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (this.sheet) {
        const c = cell([2, 4, 14][i % 3]);
        g.save(); g.translate(20, 220); g.scale(1, -1); g.drawImage(this.sheet, c.x + 60, this.sheet.height - c.y - c.h, 390, c.h, 0, 0, w - 40, 200); g.restore();
      } else { g.save(); g.beginPath(); g.rect(20, 20, w - 40, 200); g.clip(); g.translate(20, 20); paint(g, w - 40, 200, [0, 4, 6][i % 3]); g.restore(); }
      g.fillStyle = i % 3 ? '#f3eee4' : '#222'; fitText(g, a, 22, 262, w - 44, 32, SERIF, 600, 'left'); fitText(g, b, 22, 300, w - 44, 18, SANS, 400, 'left');
      fitText(g, 'NATIONAL GALLERY SINGAPORE', 22, 336, w - 44, 12, SANS, 700, 'left');
    });
  }
  intro(title: string) {
    return this.panel('i' + title, 384, 256, (g, w, h) => {
      g.fillStyle = '#e8e4dc'; g.fillRect(0, 0, w, h); g.fillStyle = '#9c1f1a'; g.fillRect(28, 30, 60, 6);
      g.fillStyle = '#222'; fitText(g, title, 28, 70, w - 56, 34, SERIF, 600, 'left');
      const r = new Rng(title); g.fillStyle = '#777';
      for (let c = 0; c < 2; c++) for (let i = 0; i < 12; i++) g.fillRect(28 + c * 170, 110 + i * 10, i === 11 ? 70 : r.range(130, 155), 3);
    });
  }
  sheetTexture(aniso: number) {
    if (!this.sheet) return null;
    const t = new THREE.Texture(this.sheet); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  }
  texture(aniso: number) { while (this.jobs.length) this.jobs.shift()!(); return this.atlas?.texture(aniso) ?? null; }
}
export const WORKS = 12;

function dab(g: G, x: number, y: number, len: number, wid: number, ang: number, col: string) {
  g.strokeStyle = col; g.lineWidth = wid; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y);
  g.quadraticCurveTo(x + Math.cos(ang + 0.3) * len * 0.5, y + Math.sin(ang + 0.3) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
}
function vgrad(g: G, w: number, y0: number, y1: number, stops: string[]) {
  const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s)); g.fillStyle = gr; g.fillRect(0, y0, w, y1 - y0);
}

/** Original compositions painted from seeded strokes: ink mountains, bamboo, colour fields, woven pattern. */
function paint(g: G, w: number, h: number, n: number) {
  const r = new Rng('work' + n), kind = n % 4;
  if (kind === 0) {
    g.fillStyle = '#e6dcc4'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) {
      const y = h * (0.45 + k * 0.16), cx = r.range(0.2, 0.8) * w;
      for (let i = 0; i < 260; i++) { const x = r.range(-1, 1), top = y - (1 - Math.abs(x)) * h * 0.35 * (1 - k * 0.15); dab(g, cx + x * w * 0.45, top + r.next() * 40, 12, 5, 1.4 + x * 0.5, `rgba(30,30,30,${0.05 + k * 0.05})`); }
      vgrad(g, w, y - 10, y + 40, ['rgba(230,220,196,0)', 'rgba(230,220,196,0.9)']);
    }
    g.fillStyle = '#a8322a'; g.fillRect(w - 30, 20, 12, 12);
  } else if (kind === 1) {
    g.fillStyle = n > 4 ? '#d9c7a0' : '#ebe3d0'; g.fillRect(0, 0, w, h);
    for (let s = 0; s < 4; s++) {
      let x = r.range(40, w - 40), y = h; const a = s < 2 ? 0.25 : 0.75, lean = r.range(-6, 6);
      while (y > 0) {
        g.strokeStyle = `rgba(25,25,25,${a})`; g.lineWidth = 6 - s; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - 38); g.stroke(); x += lean; y -= 41;
        if (r.chance(0.6)) for (let i = 0; i < 5; i++) {
          const an = r.range(0.2, 2.9), L = r.range(25, 45); g.fillStyle = `rgba(20,22,20,${a})`; g.save(); g.translate(x, y); g.rotate(an);
          g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L / 2, -6, L, 0); g.quadraticCurveTo(L / 2, 5, 0, 0); g.fill(); g.restore();
        }
      }
    }
    g.fillStyle = '#a8322a'; g.fillRect(18, h - 50, 11, 11);
  } else if (kind === 2) {
    // dusk over water in broad strokes
    const hue = r.range(10, 40), hz = h * r.range(0.45, 0.6);
    vgrad(g, w, 0, hz, [hsl(215, 25, 35), hsl(hue, 45, 60), hsl(hue + 15, 55, 75)]);
    vgrad(g, w, hz, h, [hsl(hue, 35, 55), hsl(210, 25, 35), hsl(215, 25, 18)]);
    for (let i = 0; i < 500; i++) { const y = r.next() * h; dab(g, r.next() * w, y, r.range(10, 40), r.range(2, 6), 0, y < hz ? hsl(hue + r.range(-20, 20), 40, r.range(45, 80), 0.12) : hsl(r.chance(0.4) ? hue : 210, 30, r.range(25, 65), 0.15)); }
    g.fillStyle = 'rgba(40,35,45,0.7)'; g.beginPath(); g.moveTo(0, hz); for (let x = 0; x <= w; x += 10) g.lineTo(x, hz - Math.max(0, 22 * Math.sin(x * 0.015 + n) + 5 * Math.sin(x * 0.2))); g.lineTo(w, hz); g.fill();
  } else {
    const pal = n > 4 ? ['#1e2f4a', '#b08a48', '#d8ccb0', '#7a3028'] : ['#4a2a20', '#c0a070', '#34463f', '#9a5430'];
    g.fillStyle = pal[0]; g.fillRect(0, 0, w, h);
    const s = 25;
    for (let y = 0; y < h + s; y += s) for (let x = 0; x < w + s; x += s) for (let k = 0; k < 3; k++) {
      const q = s / 2 - k * 4; g.fillStyle = pal[(k + 1 + ((x / s + y / s) % 2)) % 4]; g.beginPath(); g.moveTo(x, y - q); g.lineTo(x + q, y); g.lineTo(x, y + q); g.lineTo(x - q, y); g.fill();
    }
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${r.range(0, 0.12)})`; g.fillRect(0, y, w, 1); }
    g.strokeStyle = pal[2]; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
  }
  for (let i = 0; i < 500; i++) { g.fillStyle = r.chance(0.5) ? 'rgba(255,250,235,0.06)' : 'rgba(30,20,10,0.06)'; g.fillRect(r.next() * w, r.next() * h, r.range(2, 8), r.range(1, 3)); }
}
