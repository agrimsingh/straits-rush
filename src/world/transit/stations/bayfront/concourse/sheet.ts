/** Graphics of the Bayfront concourse, packed into the spare rows of the shared artwork texture. */
import { Rng } from '../../../../../core/rng';
import { arrow, fill, person, rrect, text, wheel, type Dir, type G, type UV } from '../../../kit/atlas';
import { systemMap } from '../../../kit/train-signs';
import { Network } from '../../../network';
import { MURAL_ROWS } from './mural';
import { ART_H, ART_W } from './texture';

const PAD = 8;
/** Free regions of the artwork texture: x, y, w, h. */
const REGIONS = [[0, MURAL_ROWS, ART_W, 1600 - MURAL_ROWS], [3280, 0, ART_W - 3280, MURAL_ROWS], [528, 2176, 1504, 384], [2048, 2312, 2048, 248], [0, 2352, 528, 208]];
type Draw = (g: G, w: number, h: number, r: Rng) => void;
const items: { x: number; y: number; w: number; h: number; key: string; draw: Draw; uv: UV }[] = [];

function cell(key: string, w: number, h: number, draw: Draw): UV {
  const uv: UV = [0, 0, 0, 0]; items.push({ x: 0, y: 0, w, h, key, draw, uv }); return uv;
}
/** Packs every cell, largest first, splitting off the remainder of each free rectangle. */
function pack() {
  const free = REGIONS.map((q) => [...q]);
  for (const it of [...items].sort((a, b) => b.w * b.h - a.w * a.h)) {
    const pw = it.w + PAD * 2, ph = it.h + PAD * 2;
    let k = -1;
    free.forEach((q, i) => { if (pw <= q[2] && ph <= q[3] && (k < 0 || q[2] * q[3] < free[k][2] * free[k][3])) k = i; });
    if (k < 0) throw new Error('concourse sheet full: ' + it.key);
    const [x, y, w, h] = free.splice(k, 1)[0];
    if (w - pw < h - ph) free.push([x + pw, y, w - pw, ph], [x, y + ph, w, h - ph]);
    else free.push([x + pw, y, w - pw, h], [x, y + ph, pw, h - ph]);
    it.x = x + PAD; it.y = y + PAD;
    it.uv.splice(0, 4, (it.x + 2) / ART_W, 1 - (it.y + it.h - 2) / ART_H, (it.x + it.w - 2) / ART_W, 1 - (it.y + 2) / ART_H);
  }
}
/** Paints every graphic. `g` is in the pixels of the full-size artwork texture. */
export function drawSheet(g: G) {
  for (const [x, y, w, h] of REGIONS) fill(g, '#222', x, y, w, h);
  for (const { x, y, w, h, key, draw } of items) {
    // The border repeats the drawing stretched outward, so filtering does not pull in the neighbours.
    g.save(); g.beginPath(); g.rect(x - PAD, y - PAD, w + PAD * 2, h + PAD * 2); g.clip();
    g.translate(x - PAD, y - PAD); g.scale((w + PAD * 2) / w, (h + PAD * 2) / h); draw(g, w, h, new Rng('bfc-' + key)); g.restore();
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(g, w, h, new Rng('bfc-' + key)); g.restore();
  }
}

const grad = (g: G, x0: number, y0: number, x1: number, y1: number, ...c: string[]) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((s, i) => q.addColorStop(i / (c.length - 1), s)); return q; };
const rectG = (g: G, s: CanvasGradient, x: number, y: number, w: number, h: number) => { g.fillStyle = s; g.fillRect(x, y, w, h); };
const oval = (g: G, c: string | CanvasGradient, x: number, y: number, rx: number, ry = rx) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
const glowAt = (g: G, x: number, y: number, r: number, rgb: string, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
const lines = (g: G, r: Rng, x: number, y: number, w: number, n: number, c = '#8a8e94', gap = 8) => { for (let i = 0; i < n; i++) fill(g, c, x, y + i * gap, w * r.range(0.55, 1), Math.max(2, gap * 0.35)); };
const AMBER = '#f5a21a', BLUE = '#1f6ae0', TEAL = '#0e4a5c', INK = '#10141c';

/** Wristwatch seen face on, centred on the origin. */
function watch(g: G, R: number, metal: string[], dial: string[], strap: string[]) {
  const sw = R * 0.55;
  rectG(g, grad(g, -sw, 0, sw, 0, ...strap), -sw, -R * 2.3, sw * 2, R * 4.6);
  g.strokeStyle = 'rgba(255,230,190,.35)'; g.lineWidth = 2; g.setLineDash([8, 6]);
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * (sw - 9), -R * 2.3); g.lineTo(s * (sw - 9), R * 2.3); g.stroke(); }
  g.setLineDash([]);
  for (const s of [-1, 1]) for (const t of [-1, 1]) rectG(g, grad(g, s * sw - 14, 0, s * sw + 14, 0, ...metal), s * sw - 12, t * R * 0.95 - R * 0.25, 24, R * 0.5);
  rectG(g, grad(g, 0, -16, 0, 16, ...metal), R - 4, -16, 20, 32);
  oval(g, grad(g, -R, -R, R, R, ...metal), 0, 0, R);
  oval(g, grad(g, R, R, -R, -R, ...metal), 0, 0, R * 0.9);
  const q = g.createRadialGradient(-R * 0.3, -R * 0.3, 4, 0, 0, R * 0.85); q.addColorStop(0, dial[0]); q.addColorStop(1, dial[1]);
  oval(g, q, 0, 0, R * 0.82);
  for (let i = 0; i < 60; i++) {
    g.save(); g.rotate((i / 60) * Math.PI * 2);
    if (i % 5) fill(g, 'rgba(255,255,255,.5)', -1, -R * 0.78, 2, R * 0.06); else fill(g, metal[1], -4, -R * 0.76, 8, R * 0.18);
    g.restore();
  }
  for (const [x, y] of [[-0.36, 0], [0.36, 0], [0, 0.38]]) { oval(g, 'rgba(0,0,0,.3)', x * R, y * R, R * 0.2); g.strokeStyle = metal[1]; g.lineWidth = 2; g.beginPath(); g.arc(x * R, y * R, R * 0.2, 0, 7); g.moveTo(x * R, y * R); g.lineTo(x * R + R * 0.08, y * R - R * 0.12); g.stroke(); }
  text(g, 'ORÉ', 0, -R * 0.38, R * 0.16, metal[1], { a: 'center', w: 500 });
  for (const [a, l, w] of [[-1.0, 0.45, 7], [1.05, 0.68, 5]]) { g.save(); g.rotate(a); fill(g, metal[1], -w / 2, -R * l, w, R * l + 10); g.restore(); }
  oval(g, metal[1], 0, 0, 8);
  g.save(); g.beginPath(); g.arc(0, 0, R * 0.82, 0, 7); g.clip(); rectG(g, grad(g, -R, -R, 0, 0, 'rgba(255,255,255,.35)', 'rgba(255,255,255,0)'), -R, -R, R * 2, R * 2); g.restore();
}

/** Column wrap: luxury product campaigns on studio backdrops. */
function wrap(k: number) {
  return cell('wr' + k, 380, 640, (g, w, h, r) => {
    const [a, b] = [['#dcd8d2', '#8c867e'], ['#b89a7c', '#2e221c'], ['#3a4654', '#10151c']][k];
    rectG(g, grad(g, 0, 0, w * 0.5, h, a, b), 0, 0, w, h);
    glowAt(g, 190, 280, 300, '255,246,232', k === 2 ? 0.3 : 0.55);
    for (let i = 0; i < 14; i++) glowAt(g, r.range(0, w), r.range(0, h * 0.8), r.range(20, 80), '255,236,210', 0.1);
    const gold = ['#7a5a28', '#f6e2a8', '#b08a48', '#5a4020'], steel = ['#6a7078', '#f4f6f8', '#a0a6ae', '#4a5058'];
    if (k === 0) {
      g.save(); g.beginPath(); g.rect(0, 0, w, 550); g.clip(); g.translate(190, 280); g.rotate(-0.35);
      g.save(); g.filter = 'blur(10px)'; oval(g, 'rgba(0,0,0,.4)', 18, 22, 120); fill(g, 'rgba(0,0,0,.35)', -40, -240, 120, 520); g.restore();
      watch(g, 115, steel, ['#3a5a8a', '#0c1830'], ['#1a1412', '#4a3a32', '#1a1412']);
      g.restore();
    } else if (k === 1) { // perfume bottle
      glowAt(g, 190, 340, 220, '255,214,160', 0.7);
      rectG(g, grad(g, 0, 470, 0, h, '#4a3628', '#1a120e'), 0, 470, w, h - 470);
      oval(g, 'rgba(0,0,0,.4)', 190, 478, 110, 12);
      g.fillStyle = grad(g, 100, 0, 280, 0, '#6a3a14', '#f0c080', '#c88a40', '#f4cc90', '#5a3010');
      g.beginPath(); g.roundRect(105, 270, 170, 205, 18); g.fill();
      rrect(g, null, 116, 282, 148, 180, 10, 'rgba(255,240,210,.45)', 3);
      rectG(g, grad(g, 155, 0, 225, 0, ...gold), 155, 185, 70, 85);
      fill(g, 'rgba(255,255,255,.45)', 124, 292, 10, 160); fill(g, 'rgba(250,244,230,.92)', 148, 340, 84, 64);
      text(g, 'AURELLE', 190, 366, 14, '#3a2a22', { a: 'center', w: 500 }); lines(g, r, 165, 384, 50, 1, '#8a7a6a');
    } else { // leather handbag
      g.save(); g.filter = 'blur(12px)'; oval(g, 'rgba(0,0,0,.6)', 190, 470, 140, 20); g.restore();
      g.lineWidth = 16; g.strokeStyle = grad(g, 120, 0, 260, 0, '#5a1414', '#c04a40', '#5a1414'); g.beginPath(); g.arc(190, 290, 62, Math.PI, 0); g.stroke();
      g.fillStyle = grad(g, 70, 280, 310, 470, '#d0605a', '#8a2424', '#4a0e10');
      g.beginPath(); g.moveTo(100, 285); g.lineTo(280, 285); g.lineTo(320, 450); g.quadraticCurveTo(322, 468, 300, 468); g.lineTo(80, 468); g.quadraticCurveTo(58, 468, 60, 450); g.closePath(); g.fill();
      g.fillStyle = grad(g, 0, 285, 0, 380, '#b84a44', '#6a1a1c'); g.beginPath(); g.moveTo(100, 285); g.lineTo(280, 285); g.lineTo(300, 360); g.quadraticCurveTo(190, 400, 80, 360); g.closePath(); g.fill();
      rectG(g, grad(g, 172, 0, 208, 0, ...gold), 174, 366, 32, 26);
      for (const s of [-62, 62]) rectG(g, grad(g, 180 + s, 0, 200 + s, 0, ...gold), 180 + s, 280, 20, 22);
    }
    text(g, ['MAISON ORÉ', 'AURELLE', 'NORD & VANE'][k], w / 2, k === 2 ? 120 : 585, 34, k ? '#f4eee4' : '#2a2622', { a: 'center', w: 400, max: w - 70 });
    text(g, ['GENÈVE', 'EAU DE PARFUM', 'AUTUMN COLLECTION'][k], w / 2, k === 2 ? 156 : 614, 14, k ? '#d8ccb8' : '#4a443e', { a: 'center', w: 500 });
  });
}
const wraps = [0, 1, 2].map(wrap);

/** Distant mall gallery, softly out of focus, closing the far end of the modelled passages. */
const farMall = cell('far', 768, 384, (out, w, h, r) => {
  rectG(out, grad(out, 0, 0, 0, h, '#b8a080', '#f0dcb8', '#c8ac88', '#8c7458'), 0, 0, w, h);
  // One blur over the whole layer; blurring each shape separately stalls loading.
  const layer = document.createElement('canvas'); layer.width = w; layer.height = h;
  const g = layer.getContext('2d')!;
  for (let x = 0; x < w;) {
    const bw = r.range(90, 150), top = h * 0.3, bot = h * 0.72;
    fill(g, r.pick(['#5a4634', '#3e3a38', '#7a6448']), x, top, bw, bot - top);
    rectG(g, grad(g, 0, top + 26, 0, bot, '#fff4dc', r.pick(['#d8b080', '#c8a888', '#e0c098', '#b89878'])), x + 10, top + 26, bw - 20, bot - top - 26);
    fill(g, '#fff8e8', x + bw * 0.32, top + 10, bw * 0.36, 7);
    for (let i = 0; i < 10; i++) fill(g, r.pick(['rgba(80,60,45,.5)', 'rgba(140,80,60,.45)', 'rgba(70,80,100,.4)', 'rgba(255,250,240,.6)']), x + r.range(16, bw - 30), r.range(top + 50, bot - 40), r.range(8, 16), r.range(14, 34));
    rectG(g, grad(g, 0, bot, 0, h, 'rgba(255,225,180,.5)', 'rgba(255,225,180,0)'), x + 14, bot, bw - 28, h - bot);
    x += bw;
  }
  for (let i = 0; i < 26; i++) oval(g, '#fffaf0', r.range(0, w), r.range(10, h * 0.26), 10, 3);
  out.filter = 'blur(5px)'; out.drawImage(layer, 0, 0); out.filter = 'none';
});

/** Wide lit screen on the balcony of the mall atrium. */
const atriumScreen = cell('atr', 1024, 160, (g, w, h, r) => {
  rectG(g, grad(g, 0, 0, w, 0, '#f4f0ea', '#e8e4ee', '#f6f2ec'), 0, 0, w, h);
  for (let i = 0; i < 9; i++) glowAt(g, r.range(40, 360), r.range(10, 150), r.range(40, 110), r.pick(['200,90,130', '110,120,200', '220,160,110']), 0.55);
  text(g, 'SEASON OF LIGHT', 640, 70, 58, '#3a3440', { a: 'center', w: 400, max: 520 });
  text(g, 'The Shoppes at Marina Bay Sands', 640, 122, 26, '#6a6070', { a: 'center', w: 500 });
});
const fascia = ['ORÉ', 'AURELLE', 'VANTA', 'CASA LUNE'].map((s, i) => cell('fa' + i, 480, 80, (g, w, h) => {
  fill(g, ['#1e1a16', '#e8e2d6', '#14161c', '#3a2a20'][i], 0, 0, w, h); text(g, s, w / 2, h / 2 + 2, 44, i === 1 ? '#2a2622' : '#f4ead8', { a: 'center', w: 400 });
}));
export const FASCIA_BG = [0x1e1a16, 0xe8e2d6, 0x14161c, 0x3a2a20];

/** Overhead line board: coloured bars for each line and optional extra rows. */
type Bar = [Dir, 'C' | 'D' | string];
function board(key: string, rows: Bar[]) {
  return cell(key, 400, rows.length * 56 + 12, (g, w, h) => {
    fill(g, INK, 0, 0, w, h);
    rows.forEach(([d, t], i) => {
      const y = 6 + i * 56 + 28; arrow(g, 30, y, 34, d);
      if (t === 'C' || t === 'D') {
        rrect(g, t === 'C' ? AMBER : BLUE, 60, y - 21, w - 72, 42, 5);
        text(g, t === 'C' ? 'Circle Line' : 'Downtown Line', 76, y + 2, 30, t === 'C' ? '#111' : '#fff', { w: 700 });
      } else {
        rrect(g, null, 64, y - 17, 34, 34, 3, '#fff', 2.5); person(g, 81, y, 24);
        text(g, t, 112, y + 2, 30, '#fff', { w: 600, max: w - 124 });
      }
    });
  });
}
const boardA = board('la', [['u', 'C'], ['u', 'D'], ['u', 'Lift']]);
const boardB = board('lb', [['u', 'C'], ['u', 'D']]);
const boardC = board('lc', [['u', 'D'], ['u', 'Lift']]);

/** Arrival board and service screens. */
const arrivals = cell('arr', 384, 216, (g, w, h) => {
  fill(g, '#0a1840', 0, 0, w, h); fill(g, '#1c3c90', 0, 0, w, 34); text(g, 'Next trains', 14, 18, 20);
  ([['A', BLUE, 'Sungei Bedok', '2 min'], ['B', AMBER, 'Marina Bay', 'Arrived'], ['C', BLUE, 'Bukit Panjang', '4 min'], ['D', AMBER, 'Promenade', '5 min']] as const).forEach(([l, c, t, m], i) => {
    const y = 60 + i * 42; rrect(g, c, 14, y - 15, 30, 30, 4); text(g, l, 29, y + 1, 20, c === AMBER ? '#111' : '#fff', { a: 'center' });
    text(g, t, 58, y + 1, 22, '#e8f0ff', { w: 600 }); text(g, m, w - 14, y + 1, 22, '#ffd060', { a: 'right' });
  });
});
const promoTv = cell('ptv', 384, 216, (g, w, h, r) => {
  rectG(g, grad(g, 0, 0, w, h, '#e8f4f8', '#a8d8e8'), 0, 0, w, h);
  text(g, 'Tap in with', 20, 50, 28, '#123a5a'); text(g, 'your bank card', 20, 84, 28, '#123a5a');
  lines(g, r, 20, 120, 160, 5, '#3a6a8a', 12);
  g.save(); g.translate(290, 110); g.rotate(-0.3); rrect(g, '#e0503a', -60, -40, 120, 80, 10); fill(g, '#f0d080', -44, -20, 24, 18); fill(g, '#fff', -44, 16, 80, 6); g.restore();
});
const infoTv = cell('itv', 384, 216, (g, w, h, r) => {
  rectG(g, grad(g, 0, 0, w, h, '#f8b030', '#e8602a'), 0, 0, w, h);
  for (let i = 0; i < 10; i++) oval(g, 'rgba(255,255,255,.18)', r.range(0, w), r.range(0, h), r.range(10, 50));
  text(g, 'Mind the gap', 24, 80, 40); text(g, 'Hold the handrail', 24, 128, 26, '#fff4e0', { w: 500 });
  for (let i = 0; i < 3; i++) { oval(g, '#fff', 50 + i * 60, 178, 20); person(g, 50 + i * 60, 178, 26, '#d85a2a'); }
});

/** Touch screen of a top-up kiosk. */
const kioskScreen = cell('ks', 256, 192, (g, w, h, r) => {
  fill(g, '#dfe6ec', 0, 0, w, h); fill(g, '#2a6a9a', 0, 0, w, 34); text(g, 'Select a service', 12, 18, 17, '#fff', { w: 600 });
  ['Top up', 'Card balance', 'Travel pass', 'History'].forEach((s, i) => {
    const x = 14 + (i % 2) * 118, y = 50 + (i >> 1) * 58; rrect(g, i ? '#5a86aa' : '#3a78a8', x, y, 110, 48, 5); text(g, s, x + 55, y + 25, 15, '#fff', { a: 'center', w: 600, max: 100 });
  });
  lines(g, r, 14, 172, 150, 1, '#8a98a4');
});
const atmScreen = cell('as', 256, 192, (g, w, h) => {
  rectG(g, grad(g, 0, 0, 0, h, '#2c4c80', '#1a2c50'), 0, 0, w, h); text(g, 'Please insert card', w / 2, 60, 20, '#e8eef8', { a: 'center', w: 500 });
  for (let i = 0; i < 4; i++) rrect(g, '#6a88b8', i % 2 ? w - 84 : 10, 104 + (i >> 1) * 40, 74, 28, 4);
});
const atmHead = cell('ah', 320, 80, (g, w, h) => { fill(g, '#1c3f8c', 0, 0, w, h); text(g, 'citibank', w / 2, 44, 54, '#fff', { a: 'center' }); g.strokeStyle = '#e04a40'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2 - 34, 30, 22, 3.6, 5.8); g.stroke(); });
const topUp = cell('tu', 240, 72, (g, w, h) => { fill(g, '#d8b040', 0, 0, w, h); text(g, 'Top-up', w / 2, h / 2 + 2, 40, '#1a1a1a', { a: 'center' }); });
const kioskHead = cell('kh', 800, 80, (g, w, h) => { fill(g, '#2a86a8', 0, 0, w, h); text(g, 'Ticketing Service Kiosks', w / 2, h / 2 + 2, 44, '#fff', { a: 'center', w: 600 }); });
const officeHead = cell('oh', 400, 80, (g, w, h) => { fill(g, TEAL, 0, 0, w, h); rrect(g, null, 20, 18, 44, 44, 3, '#fff', 3); person(g, 42, 40, 30); text(g, 'Ticket office', 84, 42, 42, '#fff', { w: 600 }); });
const liftHead = (d: Dir) => cell('lh' + d, 480, 80, (g, w, h) => {
  fill(g, TEAL, 0, 0, w, h); const l = d === 'l';
  arrow(g, l ? 44 : w - 44, 40, 40, d); wheel(g, l ? 100 : 44, 40, 40);
  text(g, 'Lift to platforms', l ? 136 : 84, 42, 36, '#fff', { w: 600, max: 300 });
});
const liftR = liftHead('r'), liftU = liftHead('u');
let net: Network | undefined;
const sysMap = cell('map', 640, 480, (g, w, h) => { g.scale(w / 384, h / 288); systemMap(g, 384, 288, (net ??= new Network())); });
const timetable = cell('tt', 240, 360, (g, w, h, r) => {
  fill(g, '#eceae4', 0, 0, w, h); fill(g, INK, 0, 0, w, 34); text(g, 'First / Last Train', 10, 18, 18);
  for (let i = 0; i < 26; i++) { const y = 44 + i * 12; if (i % 2) fill(g, '#dcdad4', 6, y - 2, w - 12, 12); fill(g, i % 13 === 0 ? BLUE : '#6a6e74', 10, y + 2, r.range(60, 110), 4); for (let k = 0; k < 3; k++) fill(g, '#8a8e94', 140 + k * 32, y + 2, 22, 4); }
});
const notice1 = cell('n1', 200, 300, (g, w, h, r) => {
  fill(g, '#f4f4f0', 0, 0, w, h); fill(g, '#c8302a', 0, 0, w, 44); text(g, 'Notice', 14, 23, 24);
  lines(g, r, 14, 64, 170, 8); fill(g, '#2a5aa8', 14, 140, 172, 70); lines(g, r, 24, 154, 150, 5, '#fff', 10); lines(g, r, 14, 226, 170, 7);
});
const notice2 = cell('n2', 200, 300, (g, w, h, r) => {
  rectG(g, grad(g, 0, 0, 0, h, '#2a8a4a', '#4a3aa0'), 0, 0, w, h);
  text(g, "LET'S LEARN", w / 2, 40, 26, '#fff', { a: 'center', max: 180 }); text(g, 'SAFE TRAVEL', w / 2, 72, 26, '#ffe060', { a: 'center', max: 180 });
  for (let i = 0; i < 4; i++) { const x = 16 + (i % 2) * 88, y = 110 + (i >> 1) * 90; rrect(g, r.pick(['#f0c040', '#e86a4a', '#f4f0e8', '#60c0d0']), x, y, 80, 80, 8); person(g, x + 40, y + 40, 50, '#333'); }
});

export const GFX = { farMall, wraps, atriumScreen, fascia, boardA, boardB, boardC, arrivals, promoTv, infoTv, kioskScreen, atmScreen, atmHead, topUp, kioskHead, officeHead, liftR, liftU, sysMap, timetable, notice1, notice2 };
pack();
/** Height of a line board of `n` rows. */
export const boardH = (n: number, w: number) => (w * (n * 56 + 12)) / 400;
