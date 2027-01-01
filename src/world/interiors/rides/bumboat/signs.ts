/** Procedurally drawn signage for the jetties and the cabin. */
import * as THREE from 'three';
import { Atlas, fitText, type Rect } from '../../kit/atlas';

type G = CanvasRenderingContext2D;
const F = '"Helvetica Neue",Arial,sans-serif';
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rect = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const text = (g: G, c: string, t: string, x: number, y: number, w: number, s: number, wt = 700, al: CanvasTextAlign = 'center') => { g.fillStyle = c; fitText(g, t, x, y, w, s, F, wt, al); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const poly = (g: G, c: string, p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
const lines = (g: G, c: string, x: number, y: number, w: number, n: number, gap = 9) => { for (let i = 0; i < n; i++) rect(g, c, x, y + i * gap, w * (0.55 + 0.45 * rnd()), gap * 0.4); };
/** Faint uneven weathering over a printed panel. */
function age(g: G, w: number, h: number, k = 1) {
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(90,75,55,${0.025 * k * rnd() + 0.01})`; g.fillRect(rnd() * w, rnd() * h * 0.3, 2 + rnd() * 10, h * (0.2 + rnd() * 0.7)); }
  const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(70,60,45,0)'); gr.addColorStop(1, `rgba(70,60,45,${0.16 * k})`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
/** Bow flash with an eye, after the painted prows of the river boats. */
function prow(g: G, x: number, y: number, s: number) {
  poly(g, '#b8322a', [x, y + s, x + s * 0.9, y, x + s * 2.1, y, x + s * 1.2, y + s]);
  poly(g, '#e8e4da', [x + s * 0.16, y + s * 0.92, x + s * 0.93, y + s * 0.08, x + s * 1.94, y + s * 0.08, x + s * 1.17, y + s * 0.92]);
  poly(g, '#1f6f55', [x + s * 0.3, y + s * 0.85, x + s * 0.96, y + s * 0.15, x + s * 1.8, y + s * 0.15, x + s * 1.14, y + s * 0.85]);
  disc(g, '#eeeae0', x + s * 1.05, y + s * 0.5, s * 0.24); disc(g, '#151515', x + s * 1.05, y + s * 0.5, s * 0.16);
}
function noSign(g: G, x: number, y: number, r: number) {
  g.strokeStyle = '#c22a22'; g.lineWidth = r * 0.22; g.beginPath(); g.arc(x, y, r, 0, 7); g.moveTo(x - r * 0.7, y - r * 0.7); g.lineTo(x + r * 0.7, y + r * 0.7); g.stroke();
}
function boatIcon(g: G, x: number, y: number, s: number) {
  rect(g, '#6a3a22', x + s * 0.2, y, s * 0.55, s * 0.16); rect(g, '#e9e5da', x + s * 0.17, y - s * 0.03, s * 0.61, s * 0.04);
  poly(g, '#2a2420', [x, y + s * 0.16, x + s, y + s * 0.16, x + s * 0.92, y + s * 0.3, x + s * 0.06, y + s * 0.3]);
  rect(g, '#d9a21e', x + s * 0.02, y + s * 0.16, s * 0.96, s * 0.04);
  for (let i = 0; i < 5; i++) rect(g, '#e8c890', x + s * (0.24 + i * 0.1), y + s * 0.04, s * 0.07, s * 0.08);
}
function map(g: G, x: number, y: number, w: number, h: number) {
  rect(g, '#e6e2d6', x, y, w, h);
  for (let i = 0; i < 40; i++) rect(g, i % 5 ? '#cfc9b8' : '#b9c9a0', x + rnd() * (w - 24), y + rnd() * (h - 18), 10 + rnd() * 16, 8 + rnd() * 10);
  g.strokeStyle = '#7fb0cc'; g.lineWidth = h * 0.09; g.lineJoin = 'round'; g.beginPath();
  const P = [[0, 0.35], [0.2, 0.42], [0.32, 0.3], [0.45, 0.45], [0.55, 0.68], [0.68, 0.55], [0.8, 0.5]];
  for (const [a, b] of P) g.lineTo(x + a * w, y + b * h); g.stroke();
  g.fillStyle = '#7fb0cc'; g.beginPath(); g.ellipse(x + w * 0.86, y + h * 0.6, w * 0.13, h * 0.3, 0, 0, 7); g.fill();
  for (const [a, b] of P.slice(1)) disc(g, '#c22a22', x + a * w, y + b * h, 5);
}

export type Style = 'classic' | 'modern';
/** Stops served in life by the newer operator get its style of kiosk. */
export const styleOf = (id: string): Style => (id === 'fort-canning' || id === 'merlion-park' || id === 'bayfront-north' ? 'modern' : 'classic');

export class Signs {
  private atlas = new Atlas(2048, 2048);
  private r = new Map<string, Rect>();
  readonly texture: THREE.Texture;

  constructor(stops: { id: string; name: string; route: string[] }[]) {
    seed = 7;
    const D = (k: string, w: number, h: number, f: (g: G, w: number, h: number) => void) => this.r.set(k, this.atlas.draw(w, h, f));
    const list = stops.slice(0, 8);
    for (const s of list) {
      const modern = styleOf(s.id) === 'modern', up = s.name.toUpperCase();
      D('head:' + s.id, 660, 120, (g, w, h) => {
        if (modern) { rect(g, '#c9cbcc', 0, 0, w, h); for (let y = 0; y < h; y += 12) rect(g, '#a3a6a9', 0, y, w, 3); text(g, '#9e1712', 'RIVER CRUISE', w / 2, 44, w - 60, 66, 900); rect(g, '#26282b', 150, 80, w - 300, 34); text(g, '#f1efe9', up, w / 2, 98, w - 320, 26); }
        else { rect(g, '#e4dfd2', 0, 0, w, h); text(g, '#c23a34', 'RIVER CRUISE', 265, 48, 500, 78, 600); prow(g, 525, 20, 58); text(g, '#4a4540', up + (up.endsWith('PIER') ? '' : ' JETTY'), 265, 102, 470, 26, 600); }
        age(g, w, h, 0.7);
      });
    }
    for (const s of list) {
      const modern = styleOf(s.id) === 'modern', up = s.name.toUpperCase();
      D('name:' + s.id, 480, 44, (g, w, h) => {
        rect(g, modern ? '#26282b' : '#1f5a48', 0, 0, w, h);
        text(g, '#f1efe9', modern || up.endsWith('PIER') ? up : up + ' JETTY', w / 2, h / 2 + 2, w - 20, 32, modern ? 700 : 600);
      });
    }
    for (const s of list) {
      const modern = styleOf(s.id) === 'modern';
      D('board:' + s.id, 240, 420, (g, w, h) => {
        rect(g, '#ecebe5', 0, 0, w, h); rect(g, modern ? '#c42a24' : '#1f6f55', 0, 0, w, 92);
        text(g, '#fff', 'RIVER CRUISE', w / 2, 30, w - 24, 30, 800); text(g, '#fff', s.name, w / 2, 66, w - 24, 28, 600);
        text(g, '#222', 'BOARDING POINT', w / 2, 116, w - 30, 22, 800);
        map(g, 14, 136, w - 28, 120);
        s.route.slice(0, 7).forEach((n, i) => { const y = 276 + i * 19; disc(g, n === s.name ? '#c22a22' : '#888', 26, y, 5); text(g, '#333', n, 40, y, w - 60, 15, n === s.name ? 800 : 500, 'left'); });
        age(g, w, h);
      });
    }
    // Distant stand-ins for the modelled interiors.
    D('window', 320, 180, (g, w, h) => {
      rect(g, '#3b4446', 0, 0, w, h); boatIcon(g, 125, 45, 55);
      for (let i = 0; i < 8; i++) rect(g, i % 3 ? '#e9e8e2' : '#d6e4e2', 8 + i * 39, 120 + (i % 2) * 12, 32, 48);
    });
    D('counter', 256, 150, (g, w, h) => { rect(g, '#4b4d4e', 0, 0, w, h); for (let i = 0; i < 4; i++) rect(g, ['#c94a3a', '#3d7fa6', '#d9a23a', '#5d8f5a'][i], 15 + i * 35, 30, 28, 40); rect(g, '#ecebe5', 20, 95, 60, 50); });
    D('vend', 128, 210, (g, w, h) => {
      rect(g, '#e7e6e1', 0, 0, w, h); rect(g, '#2a4f86', 10, 10, w - 20, 125);
      for (let r = 0; r < 4; r++) for (let i = 0; i < 8; i++) rect(g, ['#c8402c', '#e0b030', '#4a90c0', '#58a060', '#e8e8e8', '#e07a30'][(i + r * 2) % 6], 15 + i * 12.5, 17 + r * 29, 8, 20);
      rect(g, '#222', 15, 180, w - 30, 20);
    });
    // Separate sheets for the notices on the glass and the brochures on the shelves.
    const sheet = (k: string, c: string, t: string, ink = '#b92c26', w = 128, h = 160) => D(k, w, h, (g) => {
      rect(g, c, 0, 0, w, h); text(g, ink, t, w / 2, 20, w - 16, 22, 800); lines(g, '#77776f', 12, 44, w - 24, Math.floor((h - 56) / 12), 12);
    });
    sheet('n0', '#ecebe5', 'FARES'); sheet('n1', '#e6e3da', 'NOTICE'); sheet('n2', '#f0efe8', 'CLOSED', '#b92c26', 160, 100); sheet('n3', '#d8e6e3', 'TICKETS'); sheet('n4', '#e5ead8', 'TIMES', '#2c5a3a');
    D('n5', 200, 140, (g, w, h) => { rect(g, '#dfe7ea', 0, 0, w, h); for (let i = 0; i < 9; i++) rect(g, ['#3d7fa6', '#c94a3a', '#d9a23a'][i % 3], 14 + i * 20, 18, 14, 44); lines(g, '#667', 14, 78, w - 28, 5, 11); });
    D('n6', 96, 110, (g, w, h) => { rect(g, '#f0efe8', 0, 0, w, h); noSign(g, 48, 50, 32); });
    D('n7', 80, 110, (g, w, h) => { rect(g, '#2f7a4c', 0, 0, w, h); lines(g, '#dfe8dc', 10, 16, w - 20, 7, 12); });
    ['#c94a3a', '#3d7fa6', '#d9a23a', '#5d8f5a'].forEach((c, i) => D('p' + i, 96, 136, (g, w, h) => {
      rect(g, c, 0, 0, w, h); rect(g, 'rgba(255,255,255,0.35)', 8, 30, w - 16, 56); boatIcon(g, 16, 50, 64); text(g, '#fff', ['CRUISE', 'RIVER', 'NIGHT', 'BAY'][i], w / 2, 16, w - 12, 18, 800); lines(g, '#eee', 10, 98, w - 20, 3, 10);
    }));
    D('map', 200, 300, (g, w, h) => { rect(g, '#1f3f73', 0, 0, w, h); text(g, '#fff', 'WATER TRANSPORT', w / 2, 22, w - 20, 18); map(g, 10, 44, w - 20, 130); map(g, 10, 184, w - 20, 100); age(g, w, h, 0.6); });
    D('prow', 240, 150, (g, w, h) => {
      rect(g, '#e8e4da', 0, 0, w, h); rect(g, '#2b7a66', 0, 8, w, h - 16);
      poly(g, '#c2402e', [0, 14, 90, 14, 120, 62, 0, 56]); disc(g, '#eeeae0', 175, 82, 42); disc(g, '#141414', 175, 82, 30); age(g, w, h);
    });
    D('mask', 128, 128, (g) => { disc(g, '#c22a22', 64, 64, 62); disc(g, '#2f7a4c', 64, 64, 44); disc(g, '#e8c9a0', 64, 66, 26); rect(g, '#f4f4f0', 44, 66, 40, 20); disc(g, '#222', 64, 44, 16); });
    D('notice', 200, 260, (g, w, h) => {
      rect(g, '#eeeeea', 0, 0, w, h); rect(g, '#27478c', 0, 0, w, 56); text(g, '#fff', 'NOTICE', w / 2, 29, w - 30, 34, 800);
      disc(g, '#222', 50, 110, 26); disc(g, '#eee', 50, 110, 18); noSign(g, 140, 110, 30); lines(g, '#555', 20, 160, w - 40, 8, 11); age(g, w, h);
    });
    D('queue', 200, 260, (g, w, h) => {
      rect(g, '#f0efe9', 0, 0, w, h); text(g, '#222', 'TICKET HOLDERS', w / 2, 40, w - 24, 26, 800); text(g, '#333', 'Please queue at the', w / 2, 90, w - 30, 20, 500);
      rect(g, '#c22a22', 20, 120, w - 40, 60); text(g, '#fff', 'RED LINE', w / 2, 151, w - 60, 34, 800); lines(g, '#777', 30, 205, w - 60, 3, 12); age(g, w, h);
    });
    // Cabin.
    D('exit', 256, 96, (g, w, h) => { rect(g, '#1d4a32', 0, 0, w, h); g.strokeStyle = '#d8d2b0'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12); text(g, '#e2dcb8', 'EXIT', w / 2, h / 2 + 2, w - 40, 64, 700); });
    D('smoke', 320, 80, (g, w, h) => { rect(g, '#d9b93a', 0, 0, w, h); rect(g, '#222', 30, 36, 40, 8); noSign(g, 50, 40, 28); text(g, '#222', 'NO SMOKING', 195, 42, 210, 40, 700); age(g, w, h, 0.5); });
    D('attn', 256, 180, (g, w, h) => {
      rect(g, '#d8c24a', 0, 0, w, h); for (let i = -20; i < w; i += 20) { poly(g, '#222', [i, 0, i + 10, 0, i, 10, i - 10, 10]); poly(g, '#222', [i, h - 10, i + 10, h - 10, i, h, i - 10, h]); }
      rect(g, '#222', 10, 14, w - 20, 40); text(g, '#e0cc55', 'ATTENTION!', 90, 35, 150, 32, 800); boatIcon(g, 50, 90, 150); lines(g, '#554a20', 180, 22, 60, 3, 9); age(g, w, h, 0.5);
    });
    D('food', 160, 220, (g, w, h) => { rect(g, '#ecebe6', 0, 0, w, h); rect(g, '#333', 66, 40, 28, 44); noSign(g, 80, 62, 42); ['No Outside', 'Food and Drink', 'on Board'].forEach((t, i) => text(g, '#222', t, w / 2, 132 + i * 28, w - 16, 22, 700)); });
    D('clock', 160, 160, (g) => {
      disc(g, '#8a3a2a', 80, 80, 80); disc(g, '#e9e5da', 80, 80, 68); g.strokeStyle = '#222';
      for (let i = 0; i < 12; i++) { const a = i * 0.5236; g.lineWidth = 4; g.beginPath(); g.moveTo(80 + Math.cos(a) * 52, 80 + Math.sin(a) * 52); g.lineTo(80 + Math.cos(a) * 62, 80 + Math.sin(a) * 62); g.stroke(); }
      g.lineWidth = 6; g.beginPath(); g.moveTo(80, 80); g.lineTo(52, 58); g.moveTo(80, 80); g.lineTo(122, 56); g.stroke();
    });
    D('screen', 320, 180, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6f9cc0'); gr.addColorStop(0.6, '#c8d4d8'); gr.addColorStop(0.61, '#5d6a58'); gr.addColorStop(1, '#3f4a40'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) { const bh = 20 + rnd() * 70; rect(g, i % 2 ? '#7d8790' : '#a9a59a', i * 28, 110 - bh, 24, bh); }
      rect(g, 'rgba(0,0,0,0.6)', 0, 140, w, 40); text(g, '#fff', 'Singapore River', w / 2, 160, w - 40, 22, 600);
    });
    D('radio', 200, 90, (g, w, h) => { rect(g, '#1b1b1b', 0, 0, w, h); rect(g, '#6f8a70', 50, 18, 100, 26); disc(g, '#888', 26, 45, 14); disc(g, '#888', 174, 45, 14); for (let i = 0; i < 6; i++) rect(g, '#777', 50 + i * 17, 60, 12, 10); });
    D('tag', 64, 160, (g, w, h) => { rect(g, '#ecebe6', 0, 0, w, h); noSign(g, 32, 40, 20); noSign(g, 32, 110, 20); });
    this.texture = this.atlas.texture(8);
  }

  get(k: string): Rect | undefined { return this.r.get(k); }
}
