// Sign sheet for the baked models. Cells match CELLS in build.py. The poster is an invented abstract.
import * as THREE from 'three';

export function signSheet(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const fill = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const text = (s: string, x: number, y: number, px: number, col: string, max?: number) => {
    g.fillStyle = col; g.font = `700 ${px}px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max);
  };
  const tri = (x: number, y: number, w: number, h: number, col: string, down = false) => {
    g.fillStyle = col; g.beginPath();
    if (down) { g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w / 2, y + h); } else { g.moveTo(x, y + h); g.lineTo(x + w, y + h); g.lineTo(x + w / 2, y); }
    g.fill();
  };
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lines = (x: number, y: number, w: number, n: number, gap: number, col: string) => { for (let i = 0; i < n; i++) fill(col, x, y + i * gap, w * (0.5 + rnd() * 0.5), gap * 0.4); };
  fill('#777', 0, 0, 1024, 512);

  // 4.5 m height limit
  fill('#f2f2ee', 0, 0, 128, 128);
  g.strokeStyle = '#c8241e'; g.lineWidth = 13; g.beginPath(); g.arc(64, 64, 55, 0, 7); g.stroke();
  tri(54, 14, 20, 16, '#111', true); tri(54, 98, 20, 16, '#111');
  text('4.5m', 64, 65, 34, '#111', 86);
  // give way
  fill('#c8241e', 128, 0, 128, 128); tri(128 + 26, 25, 76, 68, '#f2f2ee', true);
  text('GIVE', 192, 40, 15, '#111'); text('WAY', 192, 56, 15, '#111');
  // chevron band
  for (const x of [256, 320]) {
    fill('#e0b020', x, 0, 64, 128); g.save(); g.beginPath(); g.rect(x, 0, 64, 128); g.clip(); g.fillStyle = '#151515';
    for (let y = -20; y < 140; y += 40) { g.beginPath(); g.moveTo(x, y + 20); g.lineTo(x + 32, y); g.lineTo(x + 64, y + 20); g.lineTo(x + 64, y + 40); g.lineTo(x + 32, y + 20); g.lineTo(x, y + 40); g.fill(); }
    g.restore();
  }
  // taxi stand
  fill('#f2f2ee', 384, 0, 128, 128); fill('#1d4f9c', 390, 6, 116, 116);
  text('TAXI', 448, 36, 36, '#fff', 104); fill('#f2c230', 418, 78, 60, 18); fill('#f2c230', 430, 64, 36, 16);
  g.fillStyle = '#111'; for (const x of [432, 464]) { g.beginPath(); g.arc(x, 98, 8, 0, 7); g.fill(); }
  // warning
  fill('#9a9d9c', 512, 0, 128, 128); tri(518, 10, 116, 104, '#111'); tri(532, 32, 88, 74, '#e8b820'); text('!', 576, 80, 56, '#111');
  // information case
  fill('#e8e6e0', 640, 0, 128, 256); fill('#e8b820', 640, 0, 128, 40); text('E08', 704, 21, 26, '#111');
  lines(652, 56, 104, 6, 12, '#555'); fill('#c9d6c0', 652, 136, 104, 70); fill('#d8a040', 652, 168, 104, 6); lines(652, 218, 104, 3, 10, '#777');
  // poster: dusk gradient over abstract towers
  const gr = g.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, '#1c3c78'); gr.addColorStop(0.55, '#d8703c'); gr.addColorStop(1, '#f0b050');
  g.fillStyle = gr; g.fillRect(768, 0, 256, 384);
  g.fillStyle = 'rgba(255,230,170,0.85)'; g.beginPath(); g.arc(896, 190, 58, 0, 7); g.fill();
  for (let i = 0; i < 9; i++) { const h = 60 + rnd() * 120; fill(i % 2 ? '#24304a' : '#303c58', 768 + i * 29, 320 - h, 26, h + 10); }
  fill('#1a2030', 768, 320, 256, 64); text('CITY LIGHTS', 896, 52, 30, '#fff', 220); lines(800, 338, 190, 2, 16, '#c8ccd4');
  // street name
  fill('#f2f2ee', 0, 128, 256, 64); fill('#1f6a45', 4, 132, 248, 56); text('Cecil Street', 128, 161, 34, '#fff', 230);
  // area map
  fill('#dfe3dc', 0, 256, 256, 128); fill('#1d4f9c', 0, 256, 256, 22);
  for (let i = 0; i < 14; i++) fill(i % 4 ? '#b8bcc0' : '#9cc08c', 8 + (i % 7) * 35, 286 + Math.floor(i / 7) * 48, 26, 38);
  fill('#d8a040', 0, 327, 256, 5); g.fillStyle = '#d02020'; g.beginPath(); g.arc(120, 330, 7, 0, 7); g.fill();
  // plates
  fill('#333', 256, 128, 64, 256);
  ['#1f6a45', '#e8e6e0', '#e8e6e0', '#e8b820', '#e8e6e0'].forEach((col, i) => { fill(col, 260, 134 + i * 49, 56, 43); lines(266, 146 + i * 49, 44, 2, 12, '#444'); });
  fill('#e8e6e0', 320, 128, 192, 128);

  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
