// Boards and banners painted into the free rows of the kit's sign atlas.
import { rng } from '../../geo';
import type { Atlas, Cell } from '../../textures';

export interface Art {
  boards: Cell[];
  /** Ground colour of each board, for the moulding around it. */
  tones: number[];
  launch: Cell; leap: Cell; deck: Cell;
  up: Cell; left: Cell; right: Cell;
  count: Cell[];
  signal: Cell; timing: Cell;
  chequer: Cell;
}

const SIZE = 2048;
const FONT = '"Anybody", "Arial Black", "Helvetica Neue", Arial, sans-serif';
type C2 = CanvasRenderingContext2D;

const BOARDS: [string, string, string, string][] = [
  ['TIDEWELL', 'MARINE SUPPLY', '#1f4e8c', '#f2f0ea'],
  ['SQUALL', 'TYRES', '#e2b21c', '#1c1c1c'],
  ['NINEKNOT', 'RIGGING', '#b3262c', '#f4f1ea'],
  ['TEKTALA', 'TIMING', '#ecebe6', '#17406e'],
  ['BANDEKO', 'MOTORWORKS', '#1e2226', '#f0b323'],
  ['KOPI CORNER', 'ROASTERS', '#1d6a4c', '#f2f0e6'],
];

function text(c: C2, s: string, x: number, y: number, maxW: number, size: number, col: string, slant = 0.12) {
  c.save(); c.translate(x, y); c.transform(1, 0, -slant, 1, 0, 0);
  c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col;
  const m = c.measureText(s).width; c.scale(Math.min(1.15, maxW / Math.max(1, m)), 1);
  c.fillText(s, 0, size * 0.05); c.restore();
}
function poly(c: C2, p: number[], col: string) {
  c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  c.closePath(); c.fill();
}
const fill = (c: C2, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
/** Chevron pointing right. */
const chev = (c: C2, x: number, y: number, w: number, h: number, t: number, col: string) => poly(c, [x, y, x + t, y, x + w, y + h / 2, x + t, y + h, x, y + h, x + w - t, y + h / 2], col);
function chequer(c: C2, x: number, y: number, nx: number, ny: number, q: number, a: string, b: string) {
  fill(c, a, x, y, nx * q, ny * q);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if ((i + j) % 2) fill(c, b, x + i * q, y + j * q, q, q);
}

export function paintArt(atlas: Atlas): Art {
  const img = atlas.texture.image as HTMLCanvasElement | undefined;
  const c = img && typeof img.getContext === 'function' ? img.getContext('2d') : null;
  const low = Math.min(...[atlas.plain, atlas.marshal, ...atlas.sponsors].map((k) => k.v0));
  const top = Math.ceil((1 - low) * SIZE) + 8, room = SIZE - top >= 600;
  const R = rng(4127);
  const cell = (x: number, y: number, w: number, h: number, draw: (c: C2, w: number, h: number) => void, or: Cell = atlas.brand): Cell => {
    if (!room) return or;
    const Y = top + y;
    if (c) {
      c.save(); c.beginPath(); c.rect(x, Y, w, h); c.clip(); c.translate(x, Y); draw(c, w, h);
      for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(40,34,28,${0.02 + R() * 0.04})`; c.fillRect(R() * w, 0, 2 + R() * 24, h); }
      const g = c.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, 'rgba(50,42,34,0)'); g.addColorStop(1, 'rgba(50,42,34,0.25)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.restore();
    }
    return { u0: (x + 3) / SIZE, u1: (x + w - 3) / SIZE, v0: 1 - (Y + h - 3) / SIZE, v1: 1 - (Y + 3) / SIZE, aspect: w / h };
  };

  const boards = BOARDS.map(([name, tag, bg, fg], i) => cell((i % 4) * 512, Math.floor(i / 4) * 112, 512, 112, (k, w, h) => {
    fill(k, bg, 0, 0, w, h);
    k.fillStyle = k.strokeStyle = fg; k.lineWidth = 10;
    const m = i % 3;
    if (m === 0) { k.beginPath(); k.arc(62, h / 2, 30, 0, 7); k.stroke(); k.beginPath(); k.arc(62, h / 2, 11, 0, 7); k.fill(); }
    else if (m === 1) for (let j = 0; j < 3; j++) poly(k, [26 + j * 22, 84, 40 + j * 22, 84, 62 + j * 22, 28, 48 + j * 22, 28], fg);
    else { chev(k, 30, 26, 40, 60, 18, fg); chev(k, 58, 26, 40, 60, 18, fg); }
    text(k, name, 296, 48, 360, 62, fg);
    text(k, tag.split('').join(' '), 296, 92, 300, 17, fg, 0);
    fill(k, fg, 0, 0, w, 5); fill(k, fg, 0, h - 5, w, 5);
  }, atlas.sponsors[i % Math.max(1, atlas.sponsors.length)] ?? atlas.brand));

  const banner = (s: string, bg: string, fg: string, acc: string) => (k: C2, w: number, h: number) => {
    fill(k, bg, 0, 0, w, h); fill(k, acc, 0, h - 14, w, 14); fill(k, acc, 0, 0, w, 8);
    for (let j = 0; j < 3; j++) {
      chev(k, 40 + j * 44, 30, 50, 66, 22, j === 2 ? fg : acc);
      k.save(); k.translate(w, 0); k.scale(-1, 1); chev(k, 40 + j * 44, 30, 50, 66, 22, j === 2 ? fg : acc); k.restore();
    }
    text(k, s, w / 2, h / 2 - 2, w - 420, 78, fg);
  };
  const launch = cell(0, 224, 1024, 128, banner('SKY LAUNCH', '#173a6e', '#f4f2ec', '#2fc4ac'), atlas.title);
  const leap = cell(1024, 224, 1024, 128, banner('SKYLINE LEAP', '#1d2024', '#f4f2ec', '#f0b020'), atlas.title);
  const deck = cell(0, 352, 1024, 128, banner('STRAITS RUSH', '#ecebe6', '#173a6e', '#c0282e'), atlas.title);

  const arrows = (dir: number) => (k: C2, w: number, h: number) => {
    fill(k, '#1a1b1d', 0, 0, w, h);
    k.strokeStyle = '#f0b020'; k.lineWidth = 8; k.strokeRect(8, 8, w - 16, h - 16);
    if (dir < 0) { k.translate(w, 0); k.scale(-1, 1); }
    for (let j = 0; j < 3; j++) chev(k, 50 + j * 140, 20, 110, 88, 52, '#f0b020');
  };
  const right = cell(1024, 352, 512, 128, arrows(1), atlas.chevronR2);
  const left = cell(1536, 352, 512, 128, arrows(-1), atlas.chevronL2);
  const up = cell(1024, 112, 512, 112, (k, w, h) => {
    fill(k, '#1a1b1d', 0, 0, w, h);
    for (let j = 0; j < 4; j++) for (let r = 0; r < 2; r++) {
      const x = 64 + j * 128, y = 14 + r * 44;
      poly(k, [x - 44, y + 40, x, y, x + 44, y + 40, x + 22, y + 40, x, y + 20, x - 22, y + 40], '#f0b020');
    }
  }, atlas.marshal);
  const chq = cell(1536, 112, 512, 112, (k) => chequer(k, 0, 0, 19, 4, 28, '#eeeeea', '#18191b'), atlas.marshal);

  const count = ['150', '100', '50', '25'].map((s, i) => cell(i * 192, 480, 192, 120, (k, w, h) => {
    fill(k, '#f1f0ea', 0, 0, w, h); fill(k, '#c0282e', 0, 0, w, 18);
    text(k, s, w / 2, 70, 160, 78, '#16181b', 0);
  }, atlas.dist[+s] ?? atlas.brand));
  const signal = cell(768, 480, 256, 120, (k, w, h) => {
    fill(k, '#121314', 0, 0, w, h);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 7; j++) {
      const on = Math.abs(j - 3) === Math.floor(((i + 1) % 8) / 2) || Math.abs(j - 3) === Math.floor((i % 8) / 2);
      fill(k, on ? '#ffb21e' : '#26282a', 10 + i * 15, 9 + j * 15, 11, 11);
    }
  }, atlas.marshal);
  const timing = cell(1024, 480, 512, 120, (k, w, h) => {
    fill(k, '#121314', 0, 0, w, h);
    text(k, 'LAUNCH  1:42.6', w / 2, h / 2, 460, 64, '#ffb21e', 0);
    k.fillStyle = 'rgba(10,10,10,0.45)';
    for (let x = 0; x < w; x += 6) k.fillRect(x, 0, 2, h);
    for (let y = 0; y < h; y += 6) k.fillRect(0, y, w, 2);
  });
  if (c && room) atlas.texture.needsUpdate = true;
  return { boards, tones: BOARDS.map((b) => parseInt(b[2].slice(1), 16)), launch, leap, deck, up, left, right, count, signal, timing, chequer: chq };
}
