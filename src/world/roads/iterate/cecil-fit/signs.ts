// Signs drawn into the unused parts of cecil-bake's 1024 x 512 sign sheet.
import type * as THREE from 'three';

type Rect = [number, number, number, number];
const CELLS: Record<string, Rect> = {
  height: [0, 0, 128, 128], chev: [256, 0, 320, 128], warn: [512, 0, 640, 128],
  stop: [320, 256, 416, 512], info: [416, 256, 544, 448], lane: [544, 256, 704, 448],
  arrive: [512, 128, 640, 192], label: [512, 192, 576, 256],
  blade: [0, 192, 256, 240], noped: [0, 384, 128, 512], arrow: [128, 384, 320, 448], band: [128, 448, 320, 512],
  cab: [768, 384, 896, 512],
};

/** UV rectangle of a cell: [u0, v0, u1, v1]. */
export function cell(name: string): Rect {
  const [x0, y0, x1, y1] = CELLS[name]!;
  return [(x0 + 2) / 1024, 1 - (y1 - 2) / 512, (x1 - 2) / 1024, 1 - (y0 + 2) / 512];
}

const SERVICES = ['57', '131', '167', '186', '400', '970'];
const PLATE = ['#b8322e', '#6a3c8a', '#d07a20', '#2f7f4c'];

export function drawSigns(t: THREE.CanvasTexture) {
  const c = (t.image as HTMLCanvasElement).getContext('2d')!;
  const fill = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (s: string, x: number, y: number, px: number, col: string, max?: number, align: CanvasTextAlign = 'center') => {
    c.fillStyle = col; c.font = `700 ${px}px Arial, Helvetica, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y, max);
  };
  const disc = (x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const draw = (name: string, fn: (w: number, h: number) => void) => {
    const [x0, y0, x1, y1] = CELLS[name]!;
    c.save(); c.translate(x0, y0); c.beginPath(); c.rect(0, 0, x1 - x0, y1 - y0); c.clip(); fn(x1 - x0, y1 - y0); c.restore();
  };

  draw('stop', (w, h) => {
    fill('#2c4656', 0, 0, w, h); fill('#1f5fa0', 0, 0, w, 70);
    c.fillStyle = '#e8a830'; c.beginPath(); c.moveTo(w / 2, 6); c.lineTo(w / 2 + 18, 16); c.lineTo(w / 2, 26); c.lineTo(w / 2 - 18, 16); c.fill();
    fill('#f0f0f0', 32, 32, 32, 28); fill('#1f5fa0', 36, 37, 24, 12); fill('#f0f0f0', 36, 62, 6, 5); fill('#f0f0f0', 54, 62, 6, 5);
    text('03151', w / 2, 82, 17, '#fff');
    fill('#8ab84a', 6, 94, w - 12, 70);
    SERVICES.forEach((s, i) => { const x = 11 + (i % 2) * 38, y = 100 + Math.floor(i / 2) * 21; fill(PLATE[i % 4]!, x, y, 36, 17); text(s, x + 18, y + 9, 13, '#fff', 32); });
    fill('#e2e4e4', 8, 176, w - 16, 72);
    for (let k = 0; k < 7; k++) fill('#8a9096', 15, 184 + k * 9, 66 - (k % 3) * 14, 3);
  });
  draw('info', (w, h) => {
    fill('#eceeee', 0, 0, w, h); fill('#1f4f8a', 0, 0, w, 26); text('Cecil Street', w / 2, 14, 15, '#fff', w - 10);
    SERVICES.forEach((s, k) => {
      const y = 34 + k * 15; fill(PLATE[k % 4]!, 8, y, 28, 12); text(s, 22, y + 6.5, 10, '#fff');
      fill('#8a9096', 42, y + 5, 74 - (k % 3) * 12, 3); for (let j = 0; j < 4; j++) disc(46 + j * 16, y + 6, 2.5, '#444');
    });
    fill('#cfd8d4', 8, 130, w - 16, 54);
    c.strokeStyle = '#7a8a90'; c.lineWidth = 4; c.beginPath(); c.moveTo(14, 176); c.lineTo(60, 148); c.lineTo(112, 154); c.moveTo(40, 132); c.lineTo(80, 182); c.stroke();
    c.strokeStyle = '#c0302a'; c.lineWidth = 2; c.beginPath(); c.moveTo(14, 160); c.lineTo(112, 170); c.stroke();
  });
  draw('lane', (w, h) => {
    fill('#1d4a90', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 4; c.strokeRect(7, 7, w - 14, h - 14);
    fill('#f0f0f0', 58, 20, 44, 38); fill('#1d4a90', 63, 26, 34, 16); fill('#f0f0f0', 63, 60, 8, 7); fill('#f0f0f0', 89, 60, 8, 7);
    text('BUS LANE', w / 2, 88, 26, '#f2f2f2', w - 30); fill('#e0b820', 22, 106, w - 44, 5);
    text('Mon - Fri', w / 2, 128, 19, '#f2f2f2'); text('7.30 - 9.30 am', w / 2, 151, 16, '#f2f2f2', w - 30); text('5.00 - 8.00 pm', w / 2, 171, 16, '#f2f2f2', w - 30);
  });
  draw('arrive', (w, h) => {
    fill('#101214', 0, 0, w, h);
    [['57', '2 min'], ['131', 'Arr'], ['186', '6 min']].forEach(([a, b], i) => { text(a!, 10, 13 + i * 19, 15, '#f0a020', 40, 'left'); text(b!, w - 10, 13 + i * 19, 15, '#f0a020', 60, 'right'); });
  });
  // Litter label: a figure dropping litter.
  draw('label', (w, h) => {
    fill('#b8bcb4', 0, 0, w, h); fill('#2c5a40', 4, 4, w - 8, h - 8);
    disc(24, 16, 5, '#e6e8e2'); c.strokeStyle = '#e6e8e2'; c.lineWidth = 5; c.beginPath(); c.moveTo(24, 23); c.lineTo(24, 38); c.lineTo(20, 50); c.moveTo(24, 38); c.lineTo(28, 50); c.moveTo(24, 26); c.lineTo(36, 30); c.stroke();
    fill('#e6e8e2', 37, 38, 12, 13); fill('#e6e8e2', 41, 31, 4, 4);
  });
  draw('blade', (w, h) => {
    fill('#1d5f42', 0, 0, w, h); c.strokeStyle = '#eee'; c.lineWidth = 3; c.strokeRect(4, 4, w - 8, h - 8);
    text('Cecil St', 16, h / 2 + 1, 28, '#f2f2f2', 150, 'left'); text('B03', w - 16, h / 2 + 1, 26, '#f2f2f2', 60, 'right');
  });
  draw('noped', () => {
    fill('#f0f0ec', 0, 0, 128, 128); disc(64, 38, 9, '#111');
    c.strokeStyle = '#111'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(64, 50); c.lineTo(62, 72); c.lineTo(50, 94); c.moveTo(62, 72); c.lineTo(78, 94); c.moveTo(48, 68); c.lineTo(64, 56); c.lineTo(80, 66); c.stroke();
    c.strokeStyle = '#c0241e'; c.lineWidth = 13; c.beginPath(); c.arc(64, 64, 55, 0, 7); c.stroke(); c.beginPath(); c.moveTo(26, 26); c.lineTo(102, 102); c.stroke();
  });
  draw('arrow', (w, h) => {
    fill('#f0f0ec', 0, 0, w, h); c.strokeStyle = '#c0241e'; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#c0241e'; c.beginPath(); c.moveTo(30, 26); c.lineTo(120, 26); c.lineTo(120, 14); c.lineTo(160, 32); c.lineTo(120, 50); c.lineTo(120, 38); c.lineTo(30, 38); c.fill();
  });
  // Chevrons wrapped around a round bollard.
  draw('band', (w, h) => {
    fill('#dcae24', 0, 0, w, h); c.strokeStyle = '#161616'; c.lineWidth = 11;
    for (let x = -32; x < w + 32; x += 32) { c.beginPath(); c.moveTo(x, -4); c.lineTo(x + 22, h / 2); c.lineTo(x, h + 4); c.stroke(); }
  });
  draw('cab', (w, h) => {
    fill('#9a9c98', 0, 0, w, h); c.strokeStyle = '#5a5c5c'; c.lineWidth = 3; c.strokeRect(8, 8, 54, h - 16); c.strokeRect(66, 8, 54, h - 16);
    for (let k = 0; k < 5; k++) for (const x of [18, 76]) fill('#4e5052', x, 84 + k * 6, 34, 3);
    c.fillStyle = '#dcae24'; c.beginPath(); c.moveTo(35, 22); c.lineTo(49, 46); c.lineTo(21, 46); c.fill(); text('!', 35, 38, 16, '#111');
    fill('#333', 54, 58, 4, 14); fill('#333', 70, 58, 4, 14);
  });
  t.needsUpdate = true;
}
