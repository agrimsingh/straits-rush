// Printed boards and screen pictures for the marina circuit, painted into the unused foot of the kit's sign atlas.
import { lin, rng, type V3 } from '../../world/trackside/geo';
import type { Atlas, Cell } from '../../world/trackside/textures';
import type { Sponsor } from '../../world/trackside/types';

/** The kit's fictional sponsors in the stronger colours of real circuit boards. */
export const BOARDS: Sponsor[] = [
  { name: 'KOPI CORNER', bg: '#ff6a00', fg: '#ffffff', tag: 'ROASTED SINCE DAWN' },
  { name: 'SQUALL TYRES', bg: '#00a8b8', fg: '#ffffff', tag: 'WET SEASON GRIP' },
  { name: 'TIDEWELL', bg: '#1030c8', fg: '#ffd020', tag: 'MARINE SUPPLY' },
  { name: 'BANDEKO', bg: '#ffd000', fg: '#d01020', tag: 'MOTORWORKS' },
  { name: 'NINEKNOT', bg: '#e8101c', fg: '#ffffff', tag: 'ROPE AND RIGGING' },
  { name: 'LUMIRAH', bg: '#6a20d0', fg: '#ffffff', tag: 'FLOODLIGHT SYSTEMS' },
  { name: 'OLLA FUEL', bg: '#ffc400', fg: '#c01010', tag: 'CHARGE AHEAD' },
  { name: 'TEKTALA', bg: '#f4f4f4', fg: '#1040c0', tag: 'TIMING' },
  { name: 'PALMWRIGHT', bg: '#00a048', fg: '#ffffff', tag: 'TOOLS' },
  { name: 'SAMPAN AIR', bg: '#0060ff', fg: '#ffffff' },
];

/** Per-board tint that undoes the fading the kit applies to sponsor vinyl. */
export function boardTints(atlas: Atlas): Map<Cell, V3> {
  const out = new Map<Cell, V3>();
  atlas.sponsors.forEach((cell, i) => {
    const b = BOARDS[i]; if (!b) return;
    const c = lin(b.bg), lum = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15, top = Math.max(...c);
    out.set(cell, c.map((v) => {
      const faded = 0.03 + (v * 0.75 + lum * 0.25) * 0.7;
      return Math.min(1.6, Math.max(0.25, (v / top) * 0.8 / faded));
    }) as V3);
  });
  return out;
}

export const STALLS: [string, string, string][] = [
  ['SATAY CORNER', '#161616', '#f4f4f0'], ['CHILLI CRAB', '#161616', '#f4f4f0'], ['LAKSA BAR', '#b8242c', '#ffffff'], ['KAYA & KOPI', '#f2f0ea', '#161616'],
  ['ROTI PRATA', '#1f6a48', '#ffffff'], ['ICE KACHANG', '#1f55b8', '#ffffff'], ['MERCHANDISE', '#161616', '#f0c040'], ['COLD BREW', '#e06a1c', '#ffffff'],
];

export interface Art { screens: Cell[]; stalls: Cell[]; chequer: Cell; fascia: Cell; banner: Cell; }

type C2 = CanvasRenderingContext2D;
const FONT = '"Helvetica Neue", Arial, sans-serif';
const SIZE = 2048;

function label(c: C2, s: string, x: number, y: number, maxW: number, size: number, col: string) {
  c.save(); c.font = `800 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col;
  c.translate(x, y); c.scale(Math.min(1, maxW / Math.max(1, c.measureText(s).width)), 1); c.fillText(s, 0, 0); c.restore();
}
function chequer(c: C2, x: number, y: number, w: number, n: number, cell: number, a: string, b: string) {
  for (let j = 0; j < n; j++) for (let i = 0; i * cell < w; i++) { c.fillStyle = (i + j) % 2 ? a : b; c.fillRect(x + i * cell, y + j * cell, cell, cell); }
}
function sky(c: C2, w: number, h: number, top: string, low: string) {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(0, 0, w, h);
}
function poly(c: C2, p: number[], col: string) {
  c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.fill();
}
function disc(c: C2, x: number, y: number, r: number, col: string) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }

/** Race car seen from the front three-quarter. */
function car(c: C2, x: number, y: number, s: number, body: string) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.ellipse(0, 4, 120, 14, 0, 0, 7); c.fill();
  c.fillStyle = '#111'; for (const [u, v, h] of [[-100, -44, 46], [72, -44, 46], [-70, -62, 36], [48, -62, 36]] as const) c.fillRect(u, v, 28, h);
  poly(c, [-60, -84, 60, -84, 60, -70, -60, -70], body);
  poly(c, [-62, -10, -54, -40, -20, -52, 20, -52, 54, -40, 62, -10], body);
  disc(c, 0, -54, 13, '#f2c230'); c.fillStyle = '#111'; c.fillRect(-10, -58, 20, 7);
  poly(c, [-16, -44, 16, -44, 8, -6, -8, -6], body);
  poly(c, [-80, -12, 80, -12, 84, -2, -84, -2], '#f2f2f2'); c.fillStyle = body; c.fillRect(-80, -12, 160, 4);
  c.restore();
}

/** Broadcast frame: cars on a floodlit straight. */
function broadcast(c: C2, w: number, h: number) {
  const r = rng(5);
  sky(c, w, h, '#0b1020', '#27324a');
  for (let x = 0; x < w; x += 22) { const t = 20 + r() * 50; c.fillStyle = '#18202e'; c.fillRect(x, 110 - t, 18, t); c.fillStyle = '#d8b870'; for (let k = 0; k < 6; k++) c.fillRect(x + 3 + r() * 10, 110 - r() * t, 3, 3); }
  for (let i = 0; i < 12; i++) disc(c, 14 + i * 32, 92 - i * 2, 4, '#fffbe8');
  poly(c, [0, 112, w, 100, w, h, 0, h], '#6d6f72');
  poly(c, [0, 112, 150, 107, 0, 170], '#2f7a48');
  poly(c, [250, 103, w, 100, w, 150], '#b9b9b4');
  poly(c, [150, 107, 160, 107, 40, h, 20, h], '#e8e8e8');
  car(c, 270, 150, 0.45, '#1d4fb0'); car(c, 170, 205, 0.85, '#d0242a');
  c.fillStyle = 'rgba(10,10,14,.8)'; c.fillRect(10, 10, 92, 70);
  ['1  KAI', '2  MEI', '3  RAJ', '4  LIN'].forEach((t, i) => label(c, t, 56, 20 + i * 16, 80, 13, '#fff'));
  c.fillStyle = '#d0242a'; c.fillRect(w - 70, 10, 60, 22); label(c, 'LIVE', w - 40, 21, 50, 16, '#fff');
}

/** Abstract concert visuals: soft beams fanning through haze over a wash of colour. */
function stageLights(c: C2, w: number, h: number) {
  const r = rng(9);
  sky(c, w, h, '#1a1450', '#5a1a78');
  c.globalCompositeOperation = 'lighter';
  const bloom = (x: number, y: number, rad: number, col: string) => {
    const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  bloom(w * 0.3, h * 0.8, 170, 'rgba(200,40,160,.55)'); bloom(w * 0.72, h * 0.75, 170, 'rgba(40,110,255,.55)'); bloom(w / 2, h * 0.55, 90, 'rgba(255,170,90,.35)');
  for (let i = 0; i < 12; i++) {
    const x = 24 + (i * (w - 48)) / 11, a = (i - 5.5) * -0.16 + (r() - 0.5) * 0.2, L = 300, col = i % 3 === 0 ? '255,190,120' : i % 2 ? '120,170,255' : '240,110,220';
    c.save(); c.translate(x, 18); c.rotate(a);
    for (const [sp, k] of [[26, 0.16], [14, 0.22], [6, 0.32]] as const) {
      const g = c.createLinearGradient(0, 0, 0, L); g.addColorStop(0, `rgba(${col},${k * 1.6})`); g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g; c.beginPath(); c.moveTo(-2, 0); c.lineTo(2, 0); c.lineTo(sp * 1.6, L); c.lineTo(-sp * 1.6, L); c.fill();
    }
    c.restore();
    bloom(x, 18, 16, `rgba(${col},.8)`); bloom(x, 18, 5, 'rgba(255,255,255,1)');
  }
  // Out-of-focus highlights.
  for (let i = 0; i < 26; i++) bloom(r() * w, 60 + r() * 140, 6 + r() * 16, i % 2 ? 'rgba(255,200,150,.22)' : 'rgba(150,180,255,.22)');
  c.globalCompositeOperation = 'source-over';
  const v = c.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, w * 0.6); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.6)');
  c.fillStyle = v; c.fillRect(0, 0, w, h);
}

/** Stage backdrop: skyline and wheel over the bay. */
function backdrop(c: C2, w: number, h: number) {
  const r = rng(21);
  sky(c, w, h, '#0a1a4a', '#c0407a');
  for (let i = 0; i < 9; i++) poly(c, [w / 2, 170, i * 60 - 60, 0, i * 60 - 36, 0], 'rgba(255,220,160,.18)');
  c.strokeStyle = '#ffe0a0'; c.lineWidth = 3; c.beginPath(); c.arc(300, 100, 52, 0, 7); c.stroke();
  for (let i = 0; i < 12; i++) { const a = i * 0.5236; c.beginPath(); c.moveTo(300, 100); c.lineTo(300 + Math.cos(a) * 52, 100 + Math.sin(a) * 52); c.lineWidth = 1.5; c.stroke(); }
  for (let x = 0; x < 240; x += 20) { const t = 30 + r() * 70; c.fillStyle = '#0c1030'; c.fillRect(x, 170 - t, 17, t); c.fillStyle = '#ffd27a'; for (let k = 0; k < 10; k++) c.fillRect(x + 3 + r() * 10, 168 - r() * t, 3, 4); }
  c.fillStyle = '#101a50'; c.fillRect(0, 170, w, h - 170);
  for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,200,140,.5)'; c.fillRect(r() * w, 174 + r() * 40, 10 + r() * 20, 2); }
  label(c, 'LIVE TONIGHT', w / 2, 34, 300, 40, '#ffffff');
}

export function paintArt(atlas: Atlas): Art {
  const img = atlas.texture.image as HTMLCanvasElement | undefined;
  const c = img && typeof img.getContext === 'function' ? img.getContext('2d') : null;
  // The kit fills the atlas from the top; its lowest cell marks where free space starts.
  const low = Math.min(...[atlas.plain, atlas.marshal, ...atlas.sponsors].map((k) => k.v0));
  const top = Math.ceil((1 - low) * SIZE) + 8;
  const room = SIZE - top >= 300;
  const cell = (x: number, y: number, w: number, h: number, draw: (c: C2) => void): Cell => {
    if (!room) return atlas.brand;
    const Y = top + y;
    if (c) { c.save(); c.beginPath(); c.rect(x, Y, w, h); c.clip(); c.translate(x, Y); draw(c); c.restore(); }
    return { u0: (x + 3) / SIZE, u1: (x + w - 3) / SIZE, v0: 1 - (Y + h - 3) / SIZE, v1: 1 - (Y + 3) / SIZE, aspect: w / h };
  };
  const W = 384, H = 216;
  const screens = [broadcast, stageLights, backdrop].map((f, i) => cell(i * W, 0, W, H, (k) => f(k, W, H)));
  const stalls = STALLS.map(([n, bg, fg], i) => cell(1152 + (i % 2) * 448, Math.floor(i / 2) * 54, 448, 54, (k) => {
    k.fillStyle = bg; k.fillRect(0, 0, 448, 54);
    chequer(k, 0, 0, 54, 3, 18, '#111', '#f4f4f0'); chequer(k, 394, 0, 54, 3, 18, '#111', '#f4f4f0');
    label(k, n, 224, 28, 320, 34, fg);
  }));
  const chq = cell(0, 216, 512, 40, (k) => chequer(k, 0, 0, 512, 2, 20, '#111', '#f4f4f0'));
  const fascia = cell(512, 216, 1024, 80, (k) => {
    k.fillStyle = '#c4232a'; k.fillRect(0, 0, 1024, 80);
    chequer(k, 0, 10, 120, 3, 20, '#c4232a', '#f4f4f0'); chequer(k, 904, 10, 120, 3, 20, '#c4232a', '#f4f4f0');
    label(k, 'UNDER THE LIGHTS  •  BAY STAGE', 512, 42, 740, 48, '#ffffff');
  });
  const banner = cell(0, 256, 512, 44, (k) => { k.fillStyle = '#c4232a'; k.fillRect(0, 0, 512, 44); label(k, 'NIGHT RACE WEEKEND', 256, 23, 460, 30, '#ffffff'); });
  if (c) atlas.texture.needsUpdate = true;
  return { screens, stalls, chequer: chq, fascia, banner };
}
