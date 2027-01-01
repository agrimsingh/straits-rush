/** Painted peony sprays for the enamel carriers, drawn once into a texture with coverage in alpha. */
import * as THREE from 'three';
import { Rng } from '../../core/rng';

type G = CanvasRenderingContext2D;
interface Palette { deep: string; mid: string; pale: string; heart: string; small: string }

const ROSE: Palette = { deep: '#8e1634', mid: '#c83a5c', pale: '#eea0ae', heart: '#d9a53a', small: '#3d4f9c' };
const CORAL: Palette = { deep: '#8f2a14', mid: '#d0602c', pale: '#f0b27c', heart: '#c98a1c', small: '#b8323a' };

function petal(g: G, len: number, wid: number, a: string, b: string, edge: string) {
  const gr = g.createLinearGradient(0, 0, len, 0);
  gr.addColorStop(0, a); gr.addColorStop(0.55, b); gr.addColorStop(1, edge);
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.2, -wid * 1.1, len * 0.95, -wid * 1.2, len, -wid * 0.25);
  g.quadraticCurveTo(len * 0.93, 0, len * 1.02, wid * 0.2);
  g.bezierCurveTo(len * 0.95, wid * 1.2, len * 0.2, wid * 1.1, 0, 0);
  g.fill();
  g.strokeStyle = a; g.globalAlpha = 0.35; g.lineWidth = 1.2; g.stroke();
  g.beginPath();
  for (let i = -2; i <= 2; i++) { g.moveTo(len * 0.15, i * wid * 0.1); g.quadraticCurveTo(len * 0.5, i * wid * 0.3, len * 0.8, i * wid * 0.32); }
  g.globalAlpha = 0.18; g.stroke(); g.globalAlpha = 1;
}

function peony(g: G, r: Rng, x: number, y: number, R: number, p: Palette, squash = 0.85) {
  g.save(); g.translate(x, y); g.rotate(r.range(-0.4, 0.4)); g.scale(1, squash);
  const rings: [number, number, string, string, string][] = [
    [8, 1, p.deep, p.mid, p.pale], [7, 0.78, p.deep, p.mid, p.pale], [6, 0.56, p.deep, p.mid, p.mid], [5, 0.36, p.deep, p.deep, p.mid],
  ];
  for (const [n, k, a, b, c] of rings) {
    const o = r.range(0, 6.3);
    for (let i = 0; i < n; i++) {
      g.save(); g.rotate(o + (i / n) * 6.283 + r.range(-0.15, 0.15));
      petal(g, R * k * r.range(0.88, 1.08), R * k * 0.55, a, b, c);
      g.restore();
    }
  }
  g.fillStyle = p.heart;
  for (let i = 0; i < 14; i++) {
    const a = r.range(0, 6.3), d = R * r.range(0.02, 0.2);
    g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d - R * 0.05, R * 0.035, 0, 6.3); g.fill();
  }
  g.restore();
}

function leaf(g: G, r: Rng, x: number, y: number, ang: number, len: number) {
  g.save(); g.translate(x, y); g.rotate(ang);
  const w = len * 0.26, bend = r.range(-0.15, 0.15) * len;
  const gr = g.createLinearGradient(0, -w, 0, w);
  gr.addColorStop(0, '#5d8a4a'); gr.addColorStop(0.5, '#2f5a32'); gr.addColorStop(1, '#1c3a26');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -w * 1.7 + bend, len, bend);
  g.quadraticCurveTo(len * 0.45, w * 1.7 + bend, 0, 0);
  g.fill();
  g.strokeStyle = 'rgba(190,210,150,0.55)'; g.lineWidth = 1.3;
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, bend * 0.6, len * 0.95, bend); g.stroke();
  g.restore();
}

function stem(g: G, r: Rng, x0: number, y0: number, x1: number, y1: number, n: number, len: number) {
  const mx = (x0 + x1) / 2 + r.range(-12, 12), my = (y0 + y1) / 2 + r.range(-18, 18);
  g.strokeStyle = '#3b4a2a'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, x1, y1); g.stroke();
  const ang = Math.atan2(y1 - y0, x1 - x0);
  for (let i = 0; i < n; i++) {
    const t = 0.25 + (0.75 * i) / n, u = 1 - t;
    leaf(g, r, u * u * x0 + 2 * u * t * mx + t * t * x1, u * u * y0 + 2 * u * t * my + t * t * y1, ang + (i % 2 ? 0.7 : -0.7) * r.range(0.7, 1.2), len * r.range(0.8, 1.15) * (1.1 - t * 0.3));
  }
}

function bud(g: G, x: number, y: number, ang: number, R: number, p: Palette) {
  g.save(); g.translate(x, y); g.rotate(ang);
  petal(g, R * 1.6, R * 0.8, p.deep, p.mid, p.pale);
  g.rotate(0.5); petal(g, R * 0.8, R * 0.3, '#1c3a26', '#2f5a32', '#5d8a4a');
  g.rotate(-1); petal(g, R * 0.8, R * 0.3, '#1c3a26', '#2f5a32', '#5d8a4a');
  g.restore();
}

function blossom(g: G, r: Rng, x: number, y: number, R: number, c: string) {
  g.save(); g.translate(x, y); g.rotate(r.range(0, 6));
  for (let i = 0; i < 5; i++) { g.rotate(1.2566); petal(g, R, R * 0.5, c, c, '#c9cfe6'); }
  g.fillStyle = '#e0b040'; g.beginPath(); g.arc(0, 0, R * 0.25, 0, 6.3); g.fill();
  g.restore();
}

function spray(g: G, seed: number, p: Palette) {
  const r = new Rng(seed);
  const ends: [number, number, number][] = [[70, 90, 5], [450, 80, 5], [120, 200, 4], [400, 205, 4], [200, 40, 3], [330, 36, 3]];
  for (const [x, y, n] of ends) stem(g, r, 256 + (x - 256) * 0.2, 140, x, y, n, 58);
  for (const [x, y] of [[70, 90], [450, 80], [200, 40], [400, 205]]) bud(g, x, y, Math.atan2(y - 140, x - 256), 13, p);
  for (let i = 0; i < 9; i++) {
    const left = i % 2 === 0;
    blossom(g, r, (left ? 120 : 395) + r.range(-35, 35), (left ? 185 : 130) + r.range(-22, 22), r.range(8, 11), i % 3 ? p.small : '#d9a02a');
  }
  peony(g, r, 150, 145, 58, p);
  peony(g, r, 368, 118, 56, p);
  peony(g, r, 260, 130, 82, p);
}

let tex: THREE.Texture | null = null;

/** Two sprays stacked: rose in the lower half of uv space, coral in the upper. */
export function floralTexture(): THREE.Texture {
  if (tex) return tex;
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const g = c?.getContext('2d');
  if (!c || !g) {
    const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    t.needsUpdate = true; t.userData.shared = true;
    return (tex = t);
  }
  c.width = 512; c.height = 512;
  spray(g, 5, CORAL);
  g.translate(0, 256);
  spray(g, 11, ROSE);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4; t.userData.shared = true;
  return (tex = t);
}
