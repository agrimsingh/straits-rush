// Lettering for the garden's totems, map boards and signposts, drawn once into one sheet.
import * as THREE from 'three';

/** Draws the sheet whose rectangles model.py lists in SIGNS. */
export function signSheet(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 2048;
  const g = cv.getContext('2d')!;
  const fill = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const text = (s: string, x: number, y: number, px: number, c = '#f4f4f0', bold = false, align: CanvasTextAlign = 'left') => {
    g.fillStyle = c; g.textAlign = align; g.font = `${bold ? 'bold ' : ''}${px}px Helvetica, Arial, sans-serif`; g.fillText(s, x, y);
  };
  fill('#17161a', 0, 0, 1024, 2048);

  // Interpretive plaque.
  fill('#2c1830', 0, 0, 128, 128); text('Web of Life', 10, 26, 18, '#ffffff', true);
  g.fillStyle = '#6f9a4a'; g.beginPath(); g.arc(40, 76, 28, 0, 6.3); g.fill();
  for (let i = 0; i < 6; i++) fill('#cfc6d6', 78, 48 + i * 11, 40 - (i % 3) * 8, 4);

  // Wayfinding pylon.
  fill('#1b1f33', 128, 0, 192, 512);
  fill('#e0452e', 140, 22, 10, 44); text('Gardens', 158, 56, 34, '#ffffff', true);
  [['↑', 'Gardens'], ['→', 'Grove'], ['↑', 'Lake'], ['←', 'Arrival'], ['→', 'Domes'], ['←', 'Exit']].forEach(([a, w], i) => {
    text(a, 138, 132 + i * 68, 38, '#ffd27a', true); text(w, 180, 128 + i * 68, 30, '#ffffff', true); fill('#5a6080', 140, 150 + i * 68, 168, 3);
  });

  // Stacked direction boards.
  [[['Heritage Gardens', '↑'], ['Supertree Grove', '→'], ['Dragonfly Lake', '↑'], ['Arrival Plaza', '←']], [['Colonial Garden', '↑'], ['World of Plants', '←'], ['Malay Garden', '↑'], ['Bayfront Exit', '←']]].forEach((rows, b) => {
    const X = 128 + b * 448;
    fill('#1a2340', X, 544, 448, 224);
    rows.forEach(([w, a], i) => {
      const Y = 544 + i * 56;
      fill(i % 2 ? '#1d2848' : '#222e52', X, Y + 2, 448, 52);
      text(w, X + 22, Y + 40, 32, '#ffffff', true); text(a, X + 410, Y + 43, 40, '#ffffff', true, 'center');
    });
  });

  // Map boards.
  const map = (x: number, title: string, sub: string, seed: number) => {
    fill('#2c1830', x, 0, 352, 352);
    text(title, x + 20, 44, 32, '#ffffff', true); text(sub, x + 20, 72, 18, '#cfc6d6');
    fill('#3f7a3c', x + 20, 88, 312, 244);
    g.fillStyle = '#3d6f9a'; g.beginPath(); g.ellipse(x + 90 + seed * 150, 270, 60, 34, 0.4, 0, 6.3); g.fill();
    g.strokeStyle = '#e4dfcc'; g.lineWidth = 12; g.beginPath(); g.moveTo(x + 30, 320 - seed * 200); g.bezierCurveTo(x + 140, 180, x + 200, 300 - seed * 160, x + 320, 120 + seed * 150); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.moveTo(x + 170, 220); g.lineTo(x + 200 - seed * 80, 92); g.stroke();
    g.fillStyle = '#8a4a90'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(x + 60 + ((i * 83 + seed * 40) % 240), 120 + ((i * 57) % 150), 13, 0, 6.3); g.fill(); }
    g.fillStyle = '#e0452e'; g.beginPath(); g.arc(x + 176, 222, 11, 0, 6.3); g.fill();
  };
  map(320, 'World of Plants', 'Garden map', 0); map(672, 'Heritage Gardens', 'You are here', 1);

  // Direction fingers.
  [['Supertree Grove', 320, 352, 1], ['Arrival Plaza', 320, 448, -1], ['Dragonfly Lake', 672, 352, 1], ['Colonial Garden', 672, 448, -1]].forEach(([w, x, y, d]) => {
    const X = x as number, Y = y as number;
    fill('#3a1f4a', X, Y, 352, 96);
    text(w as string, X + (d as number > 0 ? 18 : 70), Y + 58, 29, '#ffffff', true);
    text((d as number) > 0 ? '→' : '←', X + ((d as number) > 0 ? 318 : 36), Y + 64, 48, '#ffffff', true, 'center');
  });

  // Garden names in large white letters on plum.
  [['Supertree', 'Grove'], ['Colonial', 'Garden']].forEach((w, i) => {
    const X = i * 512;
    fill('#261a30', X, 768, 512, 256);
    g.font = 'bold 96px Helvetica, Arial, sans-serif';
    const px = Math.min(96, Math.floor((96 * 450) / Math.max(...w.map((l) => g.measureText(l).width))));
    w.forEach((l, k) => text(l, X + 256, 884 + k * 104, px, '#ffffff', true, 'center'));
  });

  // The shore promenade.
  ['Flower Dome', 'Cloud Forest'].forEach((w, i) => {
    const Y = 1024 + i * 256;
    fill('#1f1d26', 0, Y, 1024, 256);
    g.strokeStyle = '#c9a86a'; g.lineWidth = 9; g.beginPath(); g.ellipse(118, Y + 160, 66, 78, 0, Math.PI, 0); g.closePath(); g.stroke();
    g.lineWidth = 5; for (const r of [22, 44]) { g.beginPath(); g.ellipse(118, Y + 160, r, 78, 0, Math.PI, 0); g.stroke(); }
    g.font = '600 112px Helvetica, Arial, sans-serif';
    const px = Math.min(112, Math.floor((112 * 760) / g.measureText(w).width));
    g.fillStyle = '#f1ece2'; g.textAlign = 'left'; g.font = `600 ${px}px Helvetica, Arial, sans-serif`; g.fillText(w, 222, Y + 150);
    fill('#c9a86a', 226, Y + 184, 300, 6);
  });
  [['Cloud Forest', '↑'], ['Flower Dome', '→'], ['Supertree Grove', '↑'], ['Main Entrance', '→']].forEach(([w, a], i) => {
    const X = 512, Y = 1536 + i * 56;
    fill(i % 2 ? '#1d2848' : '#222e52', X, Y, 448, 56); fill('#12182c', X, Y, 448, 3);
    text(w, X + 22, Y + 40, 32, '#ffffff', true); text(a, X + 410, Y + 43, 40, '#ffffff', true, 'center');
  });
  [['GARDEN RUSH', '#1d4f3a', '#e8c25a', '#f4f1ea'], ['CANOPY CUP', '#d8d4ca', '#b3261e', '#1d4f3a']].forEach(([w, bg, band, fg], i) => {
    const Y = 1792 + i * 128;
    fill(bg, 0, Y, 512, 128); fill(band, 0, Y + 108, 512, 12); text(w, 256, Y + 78, 62, fg, true, 'center');
  });

  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
