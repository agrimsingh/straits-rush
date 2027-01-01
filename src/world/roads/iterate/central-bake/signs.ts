// Faces of the surveyed road signs, drawn once into a small atlas.
import * as THREE from 'three';
import type { Cell } from './pack';

export type SignId = 'advance' | 'lanes' | 'totem' | 'straits' | 'marina' | 'central' | 'oneway' | 'mrt' | 'nocross' | 'noturn' | 'ahead' | 'ahead2';

const W = 1024, H = 800;
const GREEN = '#1d6a4a', BLUE = '#1f4f9a', WHITE = '#f1f0ea', RED = '#b8261f', INK = '#1a1a1a';

export function drawSigns() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, cells = {} as Record<SignId, Cell>;
  const fill = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (t: string, x: number, y: number, px: number, col = WHITE, max = 900, align: CanvasTextAlign = 'center') => {
    c.fillStyle = col; c.font = `600 ${px}px Arial, Helvetica, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y, max);
  };
  const plate = (w: number, h: number, bg: string, edge = WHITE) => {
    fill(bg, 0, 0, w, h); c.strokeStyle = edge; c.lineWidth = Math.max(3, h * 0.03);
    c.beginPath(); c.roundRect(6, 6, w - 12, h - 12, 8); c.stroke();
  };
  const arrow = (x: number, y: number, s: number, a: number, col = WHITE) => {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); c.fillStyle = col; c.beginPath();
    for (const [px, py] of [[0, -0.5], [0.4, -0.05], [0.14, -0.05], [0.14, 0.5], [-0.14, 0.5], [-0.14, -0.05], [-0.4, -0.05]]) c.lineTo(px!, py!);
    c.fill(); c.restore();
  };
  const ring = (d: number, inner: string) => {
    c.fillStyle = RED; c.beginPath(); c.arc(d / 2, d / 2, d / 2 - 2, 0, 7); c.fill();
    c.fillStyle = inner; c.beginPath(); c.arc(d / 2, d / 2, d / 2 - d * 0.13, 0, 7); c.fill();
  };
  const slash = (d: number, a: number) => { c.save(); c.translate(d / 2, d / 2); c.rotate(a); fill(RED, -d * 0.42, -d * 0.05, d * 0.84, d * 0.1); c.restore(); };
  const walker = (x: number, y: number, s: number, col: string) => {
    c.fillStyle = c.strokeStyle = col; c.lineWidth = s * 0.13; c.lineCap = 'round';
    c.beginPath(); c.arc(x, y - s * 0.38, s * 0.1, 0, 7); c.fill();
    c.beginPath(); c.moveTo(x, y - s * 0.22); c.lineTo(x, y + s * 0.08); c.lineTo(x - s * 0.16, y + s * 0.42); c.moveTo(x, y + s * 0.08); c.lineTo(x + s * 0.18, y + s * 0.42);
    c.moveTo(x - s * 0.2, y + s * 0.02); c.lineTo(x, y - s * 0.18); c.lineTo(x + s * 0.2, y); c.stroke();
  };
  const cell = (id: SignId, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    cells[id] = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
  };

  cell('advance', 0, 0, 440, 280, (w, h) => {
    plate(w, h, GREEN);
    ([['Marina Blvd', Math.PI / 2], ['Central Blvd', 0], ['Raffles Quay', 0]] as const).forEach(([t, a], i) => {
      const y = 56 + i * 84;
      if (i) fill(WHITE, 14, y - 42, w - 28, 3);
      text(t, 112, y, 50, WHITE, 300, 'left'); arrow(62, y, 58, a);
    });
  });
  cell('lanes', 440, 0, 300, 200, (w, h) => {
    plate(w, h, BLUE);
    for (let i = 0; i < 3; i++) {
      const x = 62 + i * 88;
      if (i) for (let y = 30; y < h - 30; y += 36) fill(WHITE, x - 46, y, 4, 20);
      fill(WHITE, x - 6, 80, 12, 90);
      arrow(x, 80, 70, 0);
      if (i) { c.save(); c.translate(x, 120); c.rotate(0.9); arrow(0, -18, 50, 0); c.restore(); }
    }
  });
  cell('totem', 800, 0, 200, 600, (w, h) => {
    fill('#c9622a', 0, 0, w, h);
    c.fillStyle = '#e0a02c';
    for (const [y, k] of [[90, 1], [250, -1], [420, 1]] as const) {
      c.beginPath(); c.moveTo(k > 0 ? 0 : w, y); c.lineTo(k > 0 ? w : 0, y + 50); c.lineTo(k > 0 ? w : 0, y + 100); c.lineTo(k > 0 ? 0 : w, y + 60); c.fill();
    }
    fill('#f0e6d6', 30, 36, 110, 12); fill('#f0e6d6', 30, 58, 70, 8);
    const g = c.createLinearGradient(0, h * 0.7, 0, h); g.addColorStop(0, 'rgba(40,30,20,0)'); g.addColorStop(1, 'rgba(40,30,20,0.35)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  ([['straits', 'Straits View'], ['marina', 'Marina Blvd'], ['central', 'Central Blvd']] as const).forEach(([id, t], i) =>
    cell(id, 0, 300 + i * 84, 400, 80, (w, h) => { plate(w, h, GREEN); text(t, w / 2, h / 2 + 2, 52, WHITE, w - 40); }));
  cell('oneway', 420, 220, 200, 200, (w, h) => { plate(w, h, BLUE); arrow(w / 2, 78, 110, Math.PI / 2); text('ONE WAY', w / 2, 158, 38, WHITE, 170); });
  cell('mrt', 620, 220, 160, 240, (w, h) => {
    plate(w, h, WHITE, INK); fill('#b8261f', 50, 26, 60, 60); text('MRT', 80, 57, 24, WHITE, 54);
    text('MRT Station', 80, 120, 26, INK, 130); text('200m', 80, 160, 34, INK); arrow(80, 204, 40, 0, INK);
  });
  cell('nocross', 0, 580, 200, 200, (d) => { ring(d, WHITE); walker(d / 2, d / 2, 120, INK); slash(d, Math.PI / 4); });
  cell('noturn', 220, 580, 200, 200, (d) => {
    ring(d, WHITE); c.strokeStyle = INK; c.lineWidth = 16; c.beginPath(); c.moveTo(120, 156); c.lineTo(120, 84); c.lineTo(76, 84); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.moveTo(46, 84); c.lineTo(80, 58); c.lineTo(80, 110); c.fill(); slash(d, -Math.PI / 4);
  });
  cell('ahead', 440, 440, 240, 120, (w, h) => {
    plate(w, h, '#e0b020', INK); arrow(w / 2, 42, 90, -Math.PI / 2, INK); text('USE CROSSING', w / 2, 90, 28, INK, 210);
  });
  cell('ahead2', 440, 580, 240, 120, (w, h) => {
    plate(w, h, '#e0b020', INK); arrow(w / 2, 42, 90, Math.PI / 2, INK); text('USE CROSSING', w / 2, 90, 28, INK, 210);
  });

  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { texture: t, cells };
}
