// Signs and boards of South Canal Road, South Bridge Road and Upper Hokien Street, drawn at load.
import * as THREE from 'three';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { Rng, type Rect } from '../../../lookdev/stretch/dress/geo';
import { grainTexture, type Kit } from '../../../lookdev/stretch/dress/material';

const W = 2048, H = 1024;
type C = CanvasRenderingContext2D;

function text(c: C, t: string, x: number, y: number, px: number, col: string, max?: number, weight = 700, align: CanvasTextAlign = 'center') {
  c.fillStyle = col; c.font = `${weight} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
  c.fillText(t, x, y, max);
}
const fill = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const disc = (c: C, col: string, x: number, y: number, r: number) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); };
const stroke = (c: C, col: string, lw: number, ...p: number[]) => {
  c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.stroke();
};
const poly = (c: C, col: string, ...p: number[]) => {
  c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.fill();
};
const frame = (c: C, col: string, w: number, h: number, m = 8, lw = 4) => { c.strokeStyle = col; c.lineWidth = lw; c.strokeRect(m, m, w - 2 * m, h - 2 * m); };
function walker(c: C, col: string, x: number, y: number, s: number) {
  disc(c, col, x + 2 * s, y - 26 * s, 7 * s);
  stroke(c, col, 8 * s, x, y - 14 * s, x - 2 * s, y + 8 * s, x - 12 * s, y + 30 * s);
  stroke(c, col, 8 * s, x - 2 * s, y + 8 * s, x + 12 * s, y + 30 * s);
  stroke(c, col, 6 * s, x - 14 * s, y + 2 * s, x, y - 11 * s, x + 14 * s, y);
}
function grime(c: C, r: Rng, w: number, h: number, k = 0.2) {
  const g = c.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, 'rgba(70,62,52,0)'); g.addColorStop(1, `rgba(70,62,52,${k})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) fill(c, `rgba(60,55,50,${r.r(0.02, 0.05)})`, r.r(0, w), r.r(0, h * 0.4), r.r(2, 7), r.r(16, h * 0.5));
}

function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {}, r = new Rng(482);
  let cx = 0, cy = 0, row = 0;
  const cell = (name: string, w: number, h: number, fn: (w: number, h: number) => void) => {
    if (cx + w > W) { cx = 0; cy += row; row = 0; }
    const x = cx, y = cy; cx += w; row = Math.max(row, h);
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H]);
  };

  const GREEN = '#1f6a48', WHITE = '#f0f2ec', BLUE = '#24508e', RED = '#b8261e', INK = '#161616';
  const arrow = (col: string, x: number, y: number, s: number, a: number) => {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    fill(c, col, -9, -12, 18, 56); poly(c, col, 0, -48, 32, -8, -32, -8);
    c.restore();
  };
  const ring = (col: string, x: number, y: number, rad: number, lw: number) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(x, y, rad, 0, 6.3); c.stroke(); };

  // Street name blades: white on green.
  for (const n of ['South Canal Rd', 'South Bridge Rd', 'North Canal Rd', 'Pickering St', 'Upp Pickering St', 'Chulia St', 'Upp Hokien St', 'New Bridge Rd']) cell('street', 384, 96, (w, h) => {
    fill(c, GREEN, 0, 0, w, h); frame(c, '#e8ece6', w, h, 7, 4);
    text(c, n, w / 2, h / 2 + 2, 52, WHITE, w - 40, 600);
    grime(c, r, w, h, 0.1);
  });
  // Confirmation sign pointing right at the South Bridge Road junction (mapillary-1879495866734109).
  cell('confirm', 512, 224, (w, h) => {
    fill(c, GREEN, 0, 0, w, h);
    c.strokeStyle = WHITE; c.lineWidth = 7; c.beginPath(); c.moveTo(14, 14); c.lineTo(420, 14); c.lineTo(500, 112); c.lineTo(420, 210); c.lineTo(14, 210); c.closePath(); c.stroke();
    text(c, 'New Bridge Rd', 215, 70, 58, WHITE, 370, 600);
    fill(c, '#1f4a8c', 60, 118, 310, 70); c.strokeStyle = WHITE; c.lineWidth = 4; c.strokeRect(64, 122, 302, 62);
    text(c, 'CTE (AYE)', 215, 155, 48, WHITE, 270, 600);
    grime(c, r, w, h, 0.1);
  });
  // Advance direction sign on South Canal Road.
  cell('advance', 512, 288, (w, h) => {
    fill(c, GREEN, 0, 0, w, h); frame(c, WHITE, w, h, 10, 6);
    arrow(WHITE, 62, 62, 0.8, 0); text(c, 'New Bridge Rd', 290, 62, 50, WHITE, 360, 600);
    arrow(WHITE, 62, 148, 0.8, -Math.PI / 2); text(c, 'South Bridge Rd', 290, 148, 50, WHITE, 360, 600);
    fill(c, '#1f4a8c', 120, 198, 340, 66); c.strokeStyle = WHITE; c.lineWidth = 4; c.strokeRect(124, 202, 332, 58);
    text(c, 'CTE (AYE)', 290, 233, 46, WHITE, 300, 600);
    grime(c, r, w, h, 0.1);
  });
  cell('buslane', 256, 256, (w, h) => {
    fill(c, BLUE, 0, 0, w, h); frame(c, WHITE, w, h, 8, 5);
    c.fillStyle = WHITE; c.beginPath(); c.roundRect(96, 24, 64, 62, 10); c.fill();
    fill(c, BLUE, 104, 36, 48, 24); fill(c, WHITE, 102, 84, 13, 12); fill(c, WHITE, 141, 84, 13, 12);
    text(c, 'BUS LANE', 128, 128, 38, WHITE, 220);
    fill(c, '#e0b020', 24, 154, 208, 30); text(c, 'FULL DAY', 128, 170, 24, INK);
    text(c, 'MON - SAT', 128, 204, 24, WHITE); text(c, '7.30 am - 11 pm', 128, 230, 22, WHITE, 210);
  });
  cell('taxi', 160, 224, (w, h) => {
    fill(c, BLUE, 0, 0, w, h); frame(c, '#ececec', w, h, 8, 5);
    fill(c, '#e0b020', 16, 18, w - 32, 44); text(c, 'E04', 80, 41, 34, '#1a1a1a');
    text(c, 'Taxi', 80, 106, 50, '#f2f2f2'); text(c, 'Stop', 80, 160, 46, '#f2f2f2');
  });
  cell('park', 128, 256, (w, h) => {
    fill(c, BLUE, 0, 0, w, h); frame(c, WHITE, w, h, 6, 4);
    text(c, 'P', 64, 62, 84, WHITE); fill(c, '#e0b020', 14, 120, 100, 60); text(c, 'CAR', 64, 138, 22, INK); text(c, 'PARK', 64, 164, 22, INK);
    arrow(WHITE, 64, 216, 0.5, -Math.PI / 2);
  });
  cell('cross', 192, 192, (w, h) => {
    fill(c, BLUE, 0, 0, w, h); frame(c, WHITE, w, h, 7, 5);
    poly(c, WHITE, 96, 22, 172, 164, 20, 164); walker(c, INK, 96, 112, 1.1);
    for (let i = 0; i < 5; i++) fill(c, INK, 52 + i * 19, 150, 12, 7);
  });
  cell('limit', 192, 192, () => {
    fill(c, WHITE, 0, 0, 192, 192); ring(RED, 96, 96, 84, 20);
    poly(c, INK, 80, 30, 112, 30, 96, 58); poly(c, INK, 80, 162, 112, 162, 96, 134);
    text(c, '4.5m', 96, 98, 52, INK, 130);
  });
  for (const [n, a] of [['right', Math.PI / 2], ['left', -Math.PI / 2]] as const) cell(n, 160, 160, () => {
    fill(c, BLUE, 0, 0, 160, 160); ring('#ececec', 80, 80, 73, 5); arrow(WHITE, 80, 80, 1.05, a);
  });
  cell('either', 160, 160, () => {
    fill(c, BLUE, 0, 0, 160, 160); ring('#ececec', 80, 80, 73, 5);
    arrow(WHITE, 54, 86, 0.7, -2.5); arrow(WHITE, 106, 86, 0.7, 2.5);
  });
  cell('noentry', 160, 160, () => { fill(c, RED, 0, 0, 160, 160); ring(WHITE, 80, 80, 75, 5); fill(c, WHITE, 30, 66, 100, 28); });
  cell('nowait', 160, 160, () => { fill(c, BLUE, 0, 0, 160, 160); ring(RED, 80, 80, 70, 16); stroke(c, RED, 15, 34, 34, 126, 126); });
  cell('noright', 160, 160, () => {
    fill(c, WHITE, 0, 0, 160, 160); stroke(c, INK, 14, 62, 124, 62, 72, 100, 72); poly(c, INK, 124, 72, 96, 50, 96, 94);
    ring(RED, 80, 80, 70, 16); stroke(c, RED, 14, 34, 34, 126, 126);
  });
  cell('nowalk', 160, 160, () => {
    fill(c, '#eeeee8', 0, 0, 160, 160); walker(c, '#141414', 80, 80, 1.35);
    ring(RED, 80, 80, 70, 16); stroke(c, RED, 14, 34, 126, 126, 34);
  });
  cell('ahead', 160, 160, () => {
    fill(c, RED, 0, 0, 160, 160);
    poly(c, RED, 80, 0, 160, 160, 0, 160); poly(c, '#eeeee8', 80, 34, 134, 144, 26, 144);
    walker(c, INK, 80, 104, 0.95);
  });
  cell('giveway', 160, 160, () => {
    fill(c, RED, 0, 0, 160, 160); poly(c, '#eeeee8', 26, 16, 134, 16, 80, 126);
    text(c, 'GIVE', 80, 40, 24, INK); text(c, 'WAY', 80, 66, 22, INK);
  });
  cell('arrow', 160, 80, (w, h) => {
    fill(c, '#dcae1c', 0, 0, w, h); frame(c, '#1a1a1a', w, h, 6, 3);
    stroke(c, '#1a1a1a', 12, 30, 40, 110, 40); poly(c, '#1a1a1a', 136, 40, 104, 20, 104, 60);
  });
  cell('uturn', 160, 160, (w, h) => {
    fill(c, BLUE, 0, 0, w, h); frame(c, WHITE, w, h, 7, 4);
    c.strokeStyle = WHITE; c.lineWidth = 16; c.beginPath(); c.moveTo(54, 128); c.lineTo(54, 70); c.arc(80, 70, 26, Math.PI, 0); c.lineTo(106, 96); c.stroke();
    poly(c, WHITE, 106, 130, 82, 94, 130, 94);
  });
  // Signal aspects: lit green, dark red and amber, and the pedestrian figures.
  for (const [n, on, off] of [['green', '#00e070', '#00b85a'], ['dark', '#3a3c3e', '#18191a']] as const) cell(n, 96, 96, () => {
    fill(c, '#121314', 0, 0, 96, 96);
    const g = c.createRadialGradient(48, 48, 4, 48, 48, 46); g.addColorStop(0, on); g.addColorStop(1, off);
    c.fillStyle = g; c.beginPath(); c.arc(48, 48, 46, 0, 6.3); c.fill();
    for (let i = 12; i < 90; i += 8) for (let j = 12; j < 90; j += 8) fill(c, 'rgba(0,0,0,0.18)', i, j, 3, 3);
  });
  cell('stop', 96, 96, () => { fill(c, '#121314', 0, 0, 96, 96); disc(c, '#f05040', 48, 18, 8); fill(c, '#f05040', 38, 30, 20, 30); fill(c, '#f05040', 39, 60, 7, 24); fill(c, '#f05040', 50, 60, 7, 24); });
  cell('button', 64, 96, (w, h) => { fill(c, '#c8c8c0', 0, 0, w, h); fill(c, '#2a2c2e', 12, 10, 40, 22); disc(c, '#2a2c2e', 32, 62, 16); disc(c, '#d8b020', 32, 62, 10); });
  cell('warn', 96, 128, (w, h) => {
    fill(c, '#dcb01e', 0, 0, w, h); frame(c, '#1a1a1a', w, h, 6, 4);
    poly(c, '#1a1a1a', 56, 18, 30, 62, 46, 62, 38, 96, 68, 50, 50, 50); fill(c, '#1a1a1a', 20, 106, 56, 8);
  });
  cell('meter', 96, 128, (w, h) => {
    fill(c, '#2a3034', 0, 0, w, h); fill(c, '#b8b8b0', 16, 18, 64, 50); fill(c, '#1a1a1a', 24, 30, 48, 14);
    for (let i = 0; i < 4; i++) disc(c, ['#a83a2c', '#3a7a4a', '#c8a020', '#888'][i]!, 22 + i * 17, 96, 6);
  });
  // Convex traffic mirror with an orange hood.
  cell('mirror', 160, 160, () => {
    fill(c, '#b85a30', 0, 0, 160, 160);
    const g = c.createLinearGradient(0, 14, 0, 146); g.addColorStop(0, '#b8c4cc'); g.addColorStop(0.5, '#7c8284'); g.addColorStop(0.55, '#5a5a58'); g.addColorStop(1, '#8a8884');
    c.fillStyle = g; c.beginPath(); c.arc(80, 80, 66, 0, 6.3); c.fill();
    fill(c, 'rgba(70,60,56,0.35)', 26, 56, 34, 30); disc(c, 'rgba(50,70,44,0.45)', 112, 66, 18); disc(c, 'rgba(50,70,44,0.4)', 98, 74, 12);
  });
  // Underside of a ribbed polycarbonate sheet, streaked with grime toward its edges.
  cell('sheet', 128, 256, (w, h) => {
    fill(c, '#e4e6e2', 0, 0, w, h);
    for (let x = 0; x < w; x += 8) { fill(c, 'rgba(90,96,100,0.16)', x, 0, 2, h); fill(c, 'rgba(255,255,255,0.5)', x + 3, 0, 2, h); }
    for (let i = 0; i < 18; i++) fill(c, `rgba(110,104,90,${r.r(0.04, 0.12)})`, r.r(0, w), r.r(0, h * 0.6), r.r(4, 14), r.r(40, 160));
    for (const [x0, x1] of [[0, 18], [w, w - 18]] as const) { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, 'rgba(70,70,66,0.45)'); g.addColorStop(1, 'rgba(70,70,66,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    grime(c, r, w, h, 0.25);
  });
  // Cordyline leaves, foot at the bottom: bronze-burgundy below, redder toward the crown, with a pale midrib and fine veins.
  for (const [base, edge, rib] of [['#462024', '#66302e', '#7a4640'], ['#58242a', '#843834', '#965248'], ['#6c2a2e', '#9e443c', '#ae6454']] as const) cell('leaf', 96, 256, (w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, edge); g.addColorStop(0.3, base); g.addColorStop(0.5, rib); g.addColorStop(0.7, base); g.addColorStop(1, edge);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { const x = r.r(0, w), d = (x - w / 2) * 0.5; stroke(c, i % 2 ? 'rgba(255,210,190,0.08)' : 'rgba(20,8,6,0.14)', r.r(1, 3), w / 2 + d * 0.3, h, x, h * 0.4, x + d * 0.4, 0); }
    const v = c.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(140,50,50,0.2)'); v.addColorStop(0.6, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(20,14,10,0.5)');
    c.fillStyle = v; c.fillRect(0, 0, w, h);
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { t, rects };
}

/** The shared dressing material with this stretch's signs. */
export async function loadFitKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const { t: atlas, rects } = drawAtlas(), noise = noiseTexture(), grain = grainTexture(64);
  return {
    tex, atlas, rects, noise, grain,
    env: { value: new THREE.Vector4(0, 0.5, 0, 0.05) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: W * H * 5.33 + 300000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}
