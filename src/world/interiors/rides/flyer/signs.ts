// Signage and the live ride display, drawn on one canvas.
import * as THREE from 'three';
import { fitText } from '../../kit/atlas';
import { STOPS } from './route';

const W = 1024, H = 1024;
type Px = [number, number, number, number];
const CELLS = {
  screen: [0, 0, 640, 360], exit: [0, 368, 768, 96], noexit: [0, 472, 768, 96], intercom: [648, 0, 160, 232],
  compass: [0, 576, 256, 256],
  warn: [0, 840, 128, 176], nosmoke: [136, 840, 128, 176], number: [272, 840, 176, 176], maker: [456, 840, 320, 80],
} satisfies Record<string, Px>;
export type Sign = keyof typeof CELLS;
export const signUv = (s: Sign): [number, number, number, number] => {
  const [x, y, w, h] = CELLS[s];
  return [(x + 2) / W, 1 - (y + h - 2) / H, (x + w - 2) / W, 1 - (y + 2) / H];
};

const FONT = '"Helvetica Neue",Helvetica,Arial,sans-serif';
const NAVY = '#1d4258';

export class Signs {
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private key = '';
  private plate = -1;
  private age = 1;
  private shown = 0;

  constructor(aniso = 4) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    this.g = c.getContext('2d')!;
    this.g.fillStyle = NAVY; this.g.fillRect(0, 0, W, H);
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = aniso;
    this.cell('exit', (g, w, h) => this.header(g, w, h, 'EXIT'));
    this.cell('noexit', (g, w, h) => this.header(g, w, h, 'NO EXIT'));
    this.cell('intercom', (g, w, h) => {
      g.fillStyle = '#c9cbc6'; g.fillRect(0, 0, w, h); g.fillStyle = '#6d716f';
      for (let i = 0; i < 4; i++) g.fillRect(30, 22 + i * 12, w - 60, 5);
      g.strokeStyle = '#8a8d8a'; g.lineWidth = 4; g.strokeRect(44, 92, 72, 110);
      g.fillStyle = '#9a9c98'; g.fillRect(66, 120, 28, 50);
    });
    this.cell('compass', (g, w) => {
      const c = w / 2;
      g.clearRect(0, 0, w, w);
      g.fillStyle = '#3b3d3e'; g.beginPath(); g.arc(c, c, c - 3, 0, 7); g.fill();
      g.fillStyle = '#6fb4d8'; g.strokeStyle = '#6fb4d8';
      for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; g.beginPath(); g.arc(c + Math.cos(a) * 72, c + Math.sin(a) * 72, i % 4 ? 2.5 : 4.5, 0, 7); g.fill(); }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, l = i % 2 ? 34 : 56;
        g.save(); g.translate(c, c); g.rotate(a); g.beginPath(); g.moveTo(0, -l); g.lineTo(7, 0); g.lineTo(-7, 0); g.fill(); g.restore();
      }
      ['N', 'E', 'S', 'W'].forEach((t, i) => { g.save(); g.translate(c, c); g.rotate((i * Math.PI) / 2); fitText(g, t, 0, -98, 40, 30, FONT, 700); g.restore(); });
    });
    const ban = (s: Sign, label: string, col: string, glyph: (g: CanvasRenderingContext2D) => void) => this.cell(s, (g, w, h) => {
      g.fillStyle = '#e9e6de'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a2c2e'; g.strokeStyle = '#2a2c2e'; g.lineWidth = 9; glyph(g);
      g.strokeStyle = col; g.lineWidth = 10; g.beginPath(); g.arc(64, 66, 44, 0, 7); g.moveTo(33, 35); g.lineTo(95, 97); g.stroke();
      g.fillStyle = '#2a2c2e'; fitText(g, label, 64, 142, w - 20, 20, FONT, 700);
    });
    ban('warn', 'NO LEANING', '#c8452c', (g) => { g.beginPath(); g.arc(70, 42, 8, 0, 7); g.fill(); g.beginPath(); g.moveTo(68, 54); g.lineTo(60, 76); g.lineTo(54, 94); g.moveTo(84, 36); g.lineTo(84, 96); g.stroke(); });
    ban('nosmoke', 'NO SMOKING', '#c8452c', (g) => { g.fillRect(34, 64, 60, 10); });
    this.cell('maker', (g, w, h) => { g.fillStyle = '#d9d8d2'; g.fillRect(0, 0, w, h); g.fillStyle = '#a33a30'; g.fillRect(16, 24, 32, 32); g.fillStyle = '#3a3d40'; fitText(g, 'CABIN SYSTEMS', 62, 42, w - 80, 30, FONT, 700, 'left'); });
    this.update(0, 0, 0, '');
  }

  private cell(s: Sign, f: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const [x, y, w, h] = CELLS[s], g = this.g;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(g, w, h); g.restore();
  }
  private header(g: CanvasRenderingContext2D, w: number, h: number, t: string) {
    g.clearRect(0, 0, w, h); g.fillStyle = '#eef1f2';
    g.font = `500 64px ${FONT}`;
    const tw = g.measureText(t).width, x = w / 2 - (tw + 90) / 2;
    fitText(g, t, x, h / 2 + 2, 400, 64, FONT, 500, 'left');
    const [zh, ms] = t === 'EXIT' ? ['出口', 'KELUAR'] : ['非出口', 'TIADA JALAN KELUAR'];
    fitText(g, zh, x + tw + 12, h / 2 - 10, 120, 26, FONT, 500, 'left');
    fitText(g, ms, x + tw + 12, h / 2 + 18, 150, 20, FONT, 500, 'left');
  }

  /** Redraw the display when something visible changed. */
  update(index: number, progress: number, height: number, phase: string, left = '', dt = 1) {
    // Each redraw uploads the whole atlas, so keep it to one a second.
    this.age += dt;
    if (this.age < 1 && index === this.plate && Math.abs(height - this.shown) < 6) return;
    const key = `${index}|${Math.round(height)}|${Math.round(progress * 100)}|${phase}|${left}`;
    if (key === this.key) return;
    this.key = key; this.age = 0; this.shown = height;
    if (index !== this.plate) {
      this.plate = index;
      this.cell('number', (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#c8453a'; fitText(g, String(index + 1), w / 2, h / 2 + 6, w - 16, 140, FONT, 700); });
    }
    this.cell('screen', (g, w, h) => {
      // Pale card under a blue title bar, as on the in-capsule screens.
      g.fillStyle = '#e9ecee'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#23408f'; g.fillRect(0, 0, w, 64);
      g.fillStyle = '#fff'; fitText(g, 'SINGAPORE FLYER', w / 2, 34, 400, 32, FONT, 700);
      g.fillStyle = '#1d2c4a'; fitText(g, `${Math.round(height)} m`, 40, 150, 300, 92, FONT, 600, 'left');
      g.fillStyle = '#3a4660'; fitText(g, phase, 42, 232, 300, 32, FONT, 600, 'left');
      g.fillStyle = '#b23a30'; fitText(g, left ? `${left} to arrival` : 'Welcome back', 42, 300, 300, 28, FONT, 600, 'left');
      const cx = 480, cy = 210, r = 112;
      const at = (p: number, k = r): [number, number] => [cx + Math.sin(p * Math.PI * 2) * k, cy + Math.cos(p * Math.PI * 2) * k];
      g.strokeStyle = 'rgba(40,60,110,0.2)'; g.lineWidth = 1.5;
      for (let i = 0; i < 28; i++) { const [x, y] = at(i / 28); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
      g.strokeStyle = 'rgba(40,60,110,0.45)'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
      g.strokeStyle = '#23408f'; g.beginPath(); g.arc(cx, cy, r, Math.PI / 2 - progress * Math.PI * 2, Math.PI / 2); g.stroke();
      g.fillStyle = '#5a6680';
      for (const s of STOPS) { const [x, y] = at(s.at); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
      const [x, y] = at(progress);
      g.fillStyle = '#d0452f'; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill();
    });
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); }
}
