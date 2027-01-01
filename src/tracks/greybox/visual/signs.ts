import * as THREE from 'three';
import { fp, type Batch, type Frame, type RGB } from './geom';

type Ctx = CanvasRenderingContext2D;
const W = 2048, H = 2048;
const CW = 256, CH = 256;

export interface Tile { u0: number; v0: number; u1: number; v1: number }

/** Canvas atlas of signage. Works (blank) without a DOM. */
export class Signs {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: Ctx | null = null;
  private tiles = new Map<string, Tile>();
  private cx = 0;
  private cy = 0;
  texture: THREE.Texture;

  constructor() {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = W;
      this.canvas.height = H;
      this.ctx = this.canvas.getContext('2d');
    }
    this.texture = this.canvas ? new THREE.CanvasTexture(this.canvas) : new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.needsUpdate = true;
  }

  tile(key: string, cols: number, draw: (c: Ctx, w: number, h: number) => void): Tile {
    const hit = this.tiles.get(key);
    if (hit) return hit;
    if (this.cx + cols * CW > W) { this.cx = 0; this.cy += CH; }
    const x = this.cx, y = Math.min(this.cy, H - CH), w = cols * CW;
    this.cx += w;
    if (this.ctx) {
      const c = this.ctx;
      c.save();
      c.translate(x, y);
      c.beginPath();
      c.rect(0, 0, w, CH);
      c.clip();
      draw(c, w, CH);
      // gentle grime
      let a = x * 7 + y * 13 + 1;
      const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 60 * cols; i++) {
        c.fillStyle = `rgba(40,30,20,${0.03 + r() * 0.05})`;
        c.fillRect(r() * w, r() * CH, 2 + r() * 20, 2 + r() * 40);
      }
      c.restore();
      this.texture.needsUpdate = true;
    }
    const e = 3;
    const t = { u0: (x + e) / W, u1: (x + w - e) / W, v0: 1 - (y + CH - e) / H, v1: 1 - (y + e) / H };
    this.tiles.set(key, t);
    return t;
  }

  chevron(): Tile {
    // points right
    return this.tile('chev', 1, (c, w, h) => {
      c.fillStyle = '#c8961c'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#17181a'; c.lineWidth = 14; c.strokeRect(10, 10, w - 20, h - 20);
      c.fillStyle = '#17181a';
      c.beginPath();
      c.moveTo(70, 40); c.lineTo(130, 40); c.lineTo(205, 128); c.lineTo(130, 216); c.lineTo(70, 216); c.lineTo(145, 128);
      c.fill();
    });
  }
  digit(): Tile[] {
    return Array.from({ length: 10 }, (_, d) => this.tile('d' + d, 1, (c, w, h) => {
      c.fillStyle = '#1f4a3c'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#d8d4c8'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 210px "Helvetica Neue", Arial, sans-serif';
      c.fillText(String(d), w / 2, h / 2 + 10);
    }));
  }
  brake(n: number, stripes: number): Tile {
    return this.tile('b' + n, 1, (c, w, h) => {
      c.fillStyle = '#d2cfc6'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#b3261e';
      for (let i = 0; i < stripes; i++) c.fillRect(0, h - 34 - i * 40, w, 26);
      c.fillStyle = '#15171a'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 120px "Helvetica Neue", Arial, sans-serif';
      c.fillText(String(n), w / 2, 72);
    });
  }
  title(text: string): Tile {
    return this.tile('t' + text, 8, (c, w, h) => {
      c.fillStyle = '#16222c'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#c8762a'; c.fillRect(0, h - 44, w, 20);
      c.fillStyle = '#c9c6bd'; c.fillRect(0, h - 16, w, 8);
      c.fillStyle = '#c8762a'; c.fillRect(0, 0, w, 16);
      c.fillStyle = '#d9d5cb'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 130px "Helvetica Neue", Arial, sans-serif';
      c.fillText(text.toUpperCase(), w / 2, 108, w - 200);
    });
  }
  /** Feature notice: pictogram over a word. */
  notice(icon: Icon, word: string, bg: string, wide = false): Tile {
    return this.tile(`i${icon}${word}${bg}${wide}`, wide ? 2 : 1, (c, w, h) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#e8e4da'; c.lineWidth = 10; c.strokeRect(10, 10, w - 20, h - 20);
      c.save();
      c.fillStyle = c.strokeStyle = '#e8e4da';
      c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 20;
      if (wide) c.translate(110, 128); else { c.translate(128, 92); c.scale(0.85, 0.85); }
      drawIcon(c, icon);
      c.restore();
      c.fillStyle = '#e8e4da'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `800 ${wide ? 84 : 64}px "Helvetica Neue", Arial, sans-serif`;
      if (wide) c.fillText(word, 345, 132, 290); else c.fillText(word, 128, 204, 216);
    });
  }
  banner(i: number): Tile {
    const words = ['TEST FACILITY', 'BAY CIRCUIT', 'HANDLING LAB', 'PROVING GROUND'];
    const cols = ['#1d4e6b', '#8a3b24', '#22272c', '#2c5a45'];
    const k = i % 4;
    return this.tile('n' + k, 4, (c, w, h) => {
      c.fillStyle = cols[k]; c.fillRect(0, 0, w, h);
      c.fillStyle = '#c8762a'; c.fillRect(0, h - 40, w, 40);
      c.fillStyle = '#d6d2c8'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 110px "Helvetica Neue", Arial, sans-serif';
      c.fillText(words[k], w / 2, h / 2 - 10, w - 100);
    });
  }
}

/** Sign face on the +Z side of frame f, centred at (x, y), z = depth. */
export function signFace(b: Batch, f: Frame, x: number, y: number, z: number, w: number, h: number, t: Tile, flip = false, col: RGB = [1, 1, 1]): void {
  const u0 = flip ? t.u1 : t.u0, u1 = flip ? t.u0 : t.u1;
  b.quad(fp(f, x - w / 2, y - h / 2, z), fp(f, x + w / 2, y - h / 2, z), fp(f, x + w / 2, y + h / 2, z), fp(f, x - w / 2, y + h / 2, z), col, [u0, t.v0, u1, t.v0, u1, t.v1, u0, t.v1]);
}

export type Icon = 'jump' | 'drop' | 'left' | 'right' | 'glide' | 'land';

function drawIcon(c: Ctx, icon: Icon): void {
  const line = (...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const poly = (...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.fill(); };
  if (icon === 'jump') {
    poly(-80, 70, -80, 40, -30, 20, -30, 70); poly(30, 70, 30, 50, 80, 50, 80, 70);
    c.beginPath(); c.moveTo(-50, -5); c.quadraticCurveTo(0, -80, 48, 10); c.stroke();
    line(25, 5, 50, 14, 58, -12);
  } else if (icon === 'drop') {
    poly(-80, 70, -80, -20, -20, -20, -20, 70); poly(-20, 70, -20, 55, 80, 55, 80, 70);
    line(35, -60, 35, 25); line(10, 0, 35, 27, 60, 0);
  } else if (icon === 'left' || icon === 'right') {
    c.scale(icon === 'left' ? -1 : 1, 1);
    c.globalAlpha = 0.45; line(-25, 65, -25, -65); c.globalAlpha = 1;
    line(-25, 65, -25, 30, 45, -40); line(10, -42, 47, -42, 47, -5);
  } else if (icon === 'glide') {
    poly(0, -55, 85, 25, 20, 10, 0, 55, -20, 10, -85, 25);
  } else {
    line(-60, 60, 60, 60); line(0, -65, 0, 25); line(-35, -8, 0, 28, 35, -8);
  }
}
