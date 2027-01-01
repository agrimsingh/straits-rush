import { rng } from '../kit/geom';
import { AD_COUNT, adPx, BANNERS, bannerPx, ATLAS, FIXED, labelPx, MAX_SIGNS, serviceList, svcPx, type Px } from './atlas-cells';
import type { Sign } from './plan';

// Paints the sign atlas on the main thread. Artwork and brands are invented.

type G = CanvasRenderingContext2D;
const FONT = '"Helvetica Neue", Arial, sans-serif';
const BLUE = '#27638f';

function text(g: G, s: string, x: number, y: number, px: number, col: string, align: CanvasTextAlign = 'left', weight = 700, max?: number) {
  g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle';
  if (max) g.fillText(s, x, y, max); else g.fillText(s, x, y);
}
const rect = (g: G, x: number, y: number, w: number, h: number, c: string | CanvasGradient) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const disc = (g: G, x: number, y: number, r: number, c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
function grad(g: G, x0: number, y0: number, x1: number, y1: number, ...stops: string[]) {
  const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => q.addColorStop(i / (stops.length - 1), s)); return q;
}
function cell(g: G, [x, y, w, h]: Px, draw: (w: number, h: number) => void) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore();
}
function lines(g: G, s: string, max: number) {
  const out: string[] = []; let cur = '';
  for (const w of s.split(/\s+/)) { const n = cur ? cur + ' ' + w : w; if (cur && g.measureText(n).width > max) { out.push(cur); cur = w; } else cur = n; }
  out.push(cur); return out;
}

function label(g: G, s: Sign | null, w: number, h: number) {
  rect(g, 0, 0, w, h, BLUE);
  if (s?.code) text(g, s.code, w / 2, 14, 20, '#ffffff', 'center');
  rect(g, 0, 26, w, h - 26, '#e9ecec');
  const name = s?.name ?? 'Bus Stop';
  g.font = `700 15px ${FONT}`;
  const wide = g.measureText(name).width;
  if (wide < w - 4) text(g, name, w / 2, 43, 15, '#16314a', 'center');
  else {
    g.font = `700 12px ${FONT}`;
    const l = lines(g, name, w - 8);
    if (l.length === 1) text(g, name, w / 2, 43, 12, '#16314a', 'center');
    else { text(g, l[0], w / 2, 36, 12, '#16314a', 'center', 700, w - 6); text(g, l.slice(1).join(' '), w / 2, 50, 12, '#16314a', 'center', 700, w - 6); }
  }
}

function busIcon(g: G, x: number, y: number, s: number) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.roundRect(-34, -42, 68, 76, 12); g.stroke();
  rect(g, -34, 8, 68, 6, '#fff'); rect(g, -16, -32, 32, 7, '#fff');
  disc(g, -18, 24, 5, '#fff'); disc(g, 18, 24, 5, '#fff');
  rect(g, -28, 36, 12, 10, '#fff'); rect(g, 16, 36, 12, 10, '#fff');
  g.restore();
}

function tile(g: G, n: string, x: number, y: number, w: number, h: number) {
  rect(g, x, y, w, h, '#1d4c66');
  rect(g, x + 2, y + 2, w - 4, h - 4, /[A-Z]/.test(n) ? '#eeeedd' : '#86c98a');
  text(g, n, x + w / 2, y + h / 2 + 1, h * 0.62, '#13261f', 'center', 700, w - 6);
}

function taxiSign(g: G, w: number, h: number, stop: boolean) {
  const Y = '#e9c43a';
  rect(g, 0, 0, w, h, '#1c1d1d'); rect(g, 24, 50, 92, 92, Y);
  g.fillStyle = '#1c1d1d'; g.beginPath(); g.roundRect(36, 92, 68, 28, 6); g.fill();
  g.beginPath(); g.moveTo(46, 94); g.lineTo(54, 72); g.lineTo(86, 72); g.lineTo(94, 94); g.fill();
  rect(g, 62, 63, 16, 9, '#1c1d1d'); rect(g, 42, 118, 12, 12, '#1c1d1d'); rect(g, 86, 118, 12, 12, '#1c1d1d');
  rect(g, 56, 78, 28, 14, Y); disc(g, 48, 105, 5, Y); disc(g, 92, 105, 5, Y);
  g.strokeStyle = Y; g.lineWidth = 10; g.beginPath(); g.moveTo(34, 180); g.lineTo(104, 180); g.moveTo(82, 160); g.lineTo(104, 180); g.lineTo(82, 200); g.stroke();
  text(g, 'Taxi', 136, 92, 64, Y); text(g, stop ? 'Stop' : 'Stand', 136, 162, 60, Y, 'left', 700, 165);
}

function ad(g: G, i: number, w: number, h: number) {
  const r = rng(100 + i);
  const cta = (s: string, bg: string, fg: string) => { g.fillStyle = bg; g.beginPath(); g.roundRect(60, h - 90, w - 120, 50, 25); g.fill(); text(g, s, w / 2, h - 64, 22, fg, 'center'); };
  switch (i) {
    case 0: {
      rect(g, 0, 0, w, h, grad(g, 0, 0, 0, h, '#ff8a4c', '#f7c873', '#2f7f9a'));
      disc(g, w / 2, 230, 80, '#fff1c9');
      for (let k = 0; k < 12; k++) { const bh = 60 + r() * 110; rect(g, k * 30, 320 - bh, 26, bh + 10, '#5a3a52'); }
      rect(g, 0, 320, w, h, grad(g, 0, 320, 0, h, '#3b6f8c', '#173a55'));
      for (let k = 0; k < 20; k++) rect(g, r() * w, 330 + r() * 70, 30 + r() * 50, 3, '#ffd79a');
      text(g, 'EVENINGS', w / 2, 62, 46, '#fff', 'center', 800); text(g, 'BY THE BAY', w / 2, 108, 34, '#fff', 'center');
      cta('This weekend', '#fff', '#5a3a52'); break;
    }
    case 1: {
      rect(g, 0, 0, w, h, '#f1e9da');
      disc(g, w / 2, 250, 125, '#7aa65a');
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(110, 180); g.lineTo(226, 180); g.lineTo(210, 360); g.lineTo(126, 360); g.fill();
      g.fillStyle = '#8a5632'; g.beginPath(); g.moveTo(116, 220); g.lineTo(220, 220); g.lineTo(210, 360); g.lineTo(126, 360); g.fill();
      rect(g, 150, 110, 10, 90, '#e05a3a');
      for (let k = 0; k < 5; k++) rect(g, 125 + r() * 60, 230 + r() * 90, 24, 24, '#c99a72');
      text(g, 'kopi & co.', w / 2, 70, 52, '#3b2a1e', 'center', 800);
      cta('Second cup free', '#3b2a1e', '#fff'); break;
    }
    case 2: {
      rect(g, 0, 0, w, h, grad(g, 0, 0, w, h, '#3b1f8f', '#b03a8c', '#ff6b4a'));
      for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(255,255,255,${0.5 - k * 0.06})`; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, 280, 30 + k * 24, 0, 7); g.stroke(); }
      text(g, 'SOUND', 30, 70, 64, '#fff', 'left', 800); text(g, 'WAVES', 30, 130, 64, '#ffd35a', 'left', 800);
      cta('Live music fest', '#ffd35a', '#3b1f8f'); break;
    }
    case 3: {
      rect(g, 0, 0, w, h, grad(g, 0, 0, 0, h, '#bfe3ef', '#eaf5e4', '#5d9a52'));
      for (let k = 0; k < 40; k++) disc(g, r() * w, 300 + r() * 220, 20 + r() * 40, ['#2f6b3a', '#4f8f45', '#86b35a'][k % 3]);
      disc(g, 260, 180, 36, '#ffcf4a');
      text(g, 'Go green,', 28, 70, 48, '#1f5a3a', 'left', 800); text(g, 'take the bus.', 28, 122, 40, '#1f5a3a');
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(40, 220, 256, 100, 14); g.fill();
      for (let k = 0; k < 5; k++) rect(g, 54 + k * 47, 236, 38, 36, '#27506a');
      rect(g, 40, 288, 256, 14, '#4f9f45'); disc(g, 95, 320, 18, '#222'); disc(g, 240, 320, 18, '#222'); break;
    }
    case 4: {
      rect(g, 0, 0, w, h, '#0d1b2e');
      rect(g, 108, 120, 120, 240, '#9fb7d0'); rect(g, 114, 128, 108, 224, grad(g, 110, 130, 220, 350, '#33c6e6', '#7b5cff'));
      disc(g, 168, 220, 30, '#fff'); rect(g, 134, 280, 68, 8, '#fff'); rect(g, 144, 300, 48, 8, '#fff');
      text(g, 'ORBIT PAY', w / 2, 70, 46, '#fff', 'center', 800);
      cta('Tap. Go. Done.', '#33c6e6', '#0d1b2e'); break;
    }
    default: {
      rect(g, 0, 0, w, h, '#e8b23a');
      rect(g, 0, 300, w, 220, '#c9432f');
      disc(g, w / 2, 280, 110, '#fff7ea'); disc(g, w / 2, 280, 90, '#e9cf8f');
      for (let k = 0; k < 30; k++) disc(g, w / 2 + (r() - 0.5) * 110, 280 + (r() - 0.5) * 110, 8 + r() * 10, ['#c9432f', '#5f8f3a', '#f4efe4', '#a8602a'][k % 4]);
      text(g, 'HAWKERS’', w / 2, 62, 50, '#5a1f14', 'center', 800); text(g, 'FEAST', w / 2, 115, 50, '#c9432f', 'center', 800);
      cta('Eat local', '#fff7ea', '#c9432f');
    }
  }
}

/** Layout stays in ATLAS units; `size` is the stored resolution. */
export function paintAtlas(signs: Sign[], size = ATLAS): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  g.scale(size / ATLAS, size / ATLAS);
  rect(g, 0, 0, ATLAS, ATLAS, '#3a4a55');
  const BN = [['#b04a44', '#f0d49a', 'BAY', 'FEST', '12–28 MAY'], ['#3f6f92', '#cfe4ea', 'CITY', 'RUN', 'MARINA LOOP'], ['#745c88', '#ecd0dc', 'ARTS', 'WEEK', 'ON THE WATER'], ['#4c7c66', '#ece4b6', 'GREEN', 'DAYS', 'GARDEN TRAIL'], ['#c07c54', '#f6ecda', 'FOOD', 'FAIR', 'RIVERSIDE']];
  for (let i = 0; i < BANNERS; i++) cell(g, bannerPx(i), (w, h) => {
    const [bg, fg, a, b, sub] = BN[i], r = rng(40 + i);
    rect(g, 0, 0, w, h, grad(g, 0, 0, 0, h, bg, bg, '#55504c'));
    // layered motif, one per event
    g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = 4;
    if (i === 0) { disc(g, w / 2, 128, 30, fg); disc(g, w / 2 + 11, 119, 24, bg); for (let k = 0; k < 9; k++) disc(g, r() * w, 95 + r() * 70, 1.5 + r() * 1.5, '#fff'); }
    else if (i === 1) for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(18 + k * 16, 165); g.lineTo(40 + k * 16, 130); g.lineTo(18 + k * 16, 95); g.stroke(); }
    else if (i === 2) for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(w / 2, 128, 34, 12, k * 0.52, 0, 6.3); g.globalAlpha = 0.35; g.fill(); g.globalAlpha = 1; }
    else if (i === 3) for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(w / 2 + k * 14, 130 + Math.abs(k) * 10, 9, 30, k * 0.4, 0, 6.3); g.fill(); }
    else { disc(g, w / 2, 132, 32, fg); disc(g, w / 2, 132, 22, bg); disc(g, w / 2 - 6, 128, 9, '#e8b050'); disc(g, w / 2 + 8, 138, 7, '#8fae60'); }
    for (let k = 0; k < 3; k++) { g.lineWidth = 3; g.globalAlpha = 0.8 - k * 0.2; g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, 180 + k * 9 + Math.sin(x / 12 + k) * 4); g.stroke(); }
    g.globalAlpha = 1;
    text(g, a, w / 2, 42, 28, '#fff', 'center', 800, w - 16); text(g, b, w / 2, 70, 28, fg, 'center', 800, w - 16);
    text(g, sub, w / 2, 220, 11, '#fff', 'center', 600, w - 16);
    // hemmed sleeves, stitching and sun fade
    rect(g, 0, 0, w, 12, 'rgba(0,0,0,0.3)'); rect(g, 0, h - 12, w, 12, 'rgba(0,0,0,0.3)');
    for (let x = 2; x < w; x += 6) { rect(g, x, 13, 3, 1, 'rgba(255,255,255,0.5)'); rect(g, x, h - 14, 3, 1, 'rgba(255,255,255,0.5)'); }
    rect(g, 0, 0, w, h, grad(g, 0, 0, w, 0, 'rgba(0,0,0,0.18)', 'rgba(255,255,255,0.06)', 'rgba(0,0,0,0.12)'));
    for (let k = 0; k < 60; k++) rect(g, r() * w, r() * h, 2 + r() * 6, 1 + r() * 3, 'rgba(255,255,255,0.05)');
  });
  for (let i = 0; i < AD_COUNT; i++) cell(g, adPx(i), (w, h) => ad(g, i, w, h));
  cell(g, FIXED.header, (w, h) => {
    rect(g, 0, 0, w, h, BLUE);
    g.strokeStyle = '#f0a92a'; g.lineWidth = 9;
    for (const d of [-12, 8]) { g.beginPath(); g.moveTo(70, 30 + d + 8); g.bezierCurveTo(110, 5 + d, 120, 55 + d, 160, 30 + d); g.lineTo(185, 22 + d); g.stroke(); }
    busIcon(g, w / 2, 106, 0.95);
  });
  cell(g, FIXED.notice, (w, h) => {
    rect(g, 0, 0, w, h, '#8d9397'); rect(g, 12, 12, w - 24, h - 24, '#e6e6e0'); rect(g, 12, 12, w - 24, 30, '#7a3d6c');
    text(g, 'Service information', w / 2, 28, 16, '#fff', 'center');
    const r = rng(5); for (let y = 56; y < h - 24; y += 11) for (let x = 26; x < w - 60; x += 72) rect(g, x, y, 30 + r() * 32, 4, '#7b8084');
  });
  cell(g, FIXED.taxi, (w, h) => taxiSign(g, w, h, false));
  cell(g, FIXED.taxiStop, (w, h) => taxiSign(g, w, h, true));
  cell(g, FIXED.map, (w, h) => {
    rect(g, 0, 0, w, h, '#e8ecee'); rect(g, 0, 0, w, 60, BLUE); text(g, 'Neighbourhood map', 18, 31, 24, '#fff');
    rect(g, 16, 76, w - 32, 300, '#f6f1e4'); const r = rng(9);
    for (let k = 0; k < 30; k++) rect(g, 20 + r() * 240, 80 + r() * 260, 20 + r() * 20, 16 + r() * 20, k % 5 ? '#d8d2c4' : '#a9cf98');
    disc(g, 260, 330, 44, '#9ccbe6');
    rect(g, 16, 200, w - 32, 12, '#fff'); rect(g, 150, 76, 12, 300, '#fff'); disc(g, 156, 206, 10, '#d33');
    for (let y = 400; y < 490; y += 14) rect(g, 20, y, 120 + r() * 150, 5, '#8a9096');
  });
  cell(g, FIXED.board, (w, h) => rect(g, 0, 0, w, h, '#1d4c66'));
  cell(g, FIXED.generic, (w, h) => {
    rect(g, 0, 0, w, h, '#1d4c66'); rect(g, 10, 20, w - 20, h - 40, '#86c98a');
    text(g, 'Bus services', w / 2, h / 2, 30, '#13261f', 'center');
  });
  serviceList(signs).forEach((n, i) => { const [x, y, w, h] = svcPx(i); tile(g, n, x, y, w, h); });
  cell(g, FIXED.live, (w, h) => {
    rect(g, 0, 0, w, h, '#122430'); text(g, 'Next buses', 18, 34, 30, '#fff');
    ['36', '56', '77', '97', '100', '131'].forEach((s, i) => {
      rect(g, 14, 68 + i * 50, w - 28, 42, '#1f3a4c'); text(g, s, 26, 90 + i * 50, 24, '#fff');
      text(g, i ? `${i * 3} min` : 'Arr', w - 28, 90 + i * 50, 22, i ? '#9fe39a' : '#ffc94a', 'right');
    });
  });
  for (let i = 0; i < Math.min(signs.length, MAX_SIGNS - 1); i++) cell(g, labelPx(i), (w, h) => label(g, signs[i], w, h));
  cell(g, labelPx(MAX_SIGNS - 1), (w, h) => label(g, null, w, h));
  return cv;
}
