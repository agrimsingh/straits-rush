// Signs for the night launch and the skyway climb, painted into spare corners of the kit's sign atlas.
import type { Atlas, Cell } from '../../textures';
import type { Art } from '../leap/art';

const SIZE = 2048;
const FONT = '"Anybody", "Arial Black", "Helvetica Neue", Arial, sans-serif';
type C2 = CanvasRenderingContext2D;

export interface NightArt extends Art {
  /** Tall wayfinding face. */
  totem: Cell;
  /** Second banner. */
  alt: Cell;
}

function text(c: C2, s: string, x: number, y: number, maxW: number, size: number, col: string, slant = 0.12, weight = 900) {
  c.save(); c.translate(x, y); c.transform(1, 0, -slant, 1, 0, 0);
  c.font = `${weight} ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col;
  const m = c.measureText(s).width; c.scale(Math.min(1.15, maxW / Math.max(1, m)), 1);
  c.fillText(s, 0, size * 0.05); c.restore();
}
function poly(c: C2, p: number[], col: string) {
  c.fillStyle = col; c.beginPath(); c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  c.closePath(); c.fill();
}
const fill = (c: C2, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const chev = (c: C2, x: number, y: number, w: number, h: number, t: number, col: string) => poly(c, [x, y, x + t, y, x + w, y + h / 2, x + t, y + h, x, y + h, x + w - t, y + h / 2], col);
const upChev = (c: C2, x: number, y: number, w: number, h: number, t: number, col: string) => poly(c, [x - w, y + h, x, y, x + w, y + h, x + w - t, y + h, x, y + t * 0.9, x - w + t, y + h], col);

/** Spare rectangles of the atlas: beside its last cell, then below whatever the route painted. */
function spare(atlas: Atlas, used: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const px = Math.ceil(atlas.plain.u1 * SIZE) + 8, py = Math.round((1 - atlas.plain.v1) * SIZE) - 3;
  const rowH = Math.round((atlas.marshal.v1 - atlas.marshal.v0) * SIZE) + 6;
  if (Math.abs(atlas.marshal.v1 - atlas.plain.v1) < 1e-4 && SIZE - px > 400) out.push([px, py, SIZE - px, rowH]);
  const low = Math.min(...[atlas.plain, atlas.marshal, ...atlas.sponsors].map((k) => k.v0));
  const top = Math.ceil((1 - low) * SIZE) + 8 + used;
  if (SIZE - top >= 60) out.push([0, top, SIZE, SIZE - top]);
  return out;
}

export function paintNight(atlas: Atlas, garden: boolean): NightArt {
  const img = atlas.texture.image as HTMLCanvasElement | undefined;
  const c = img && typeof img.getContext === 'function' ? img.getContext('2d') : null;
  // The marina route paints the first 300 rows below the kit's cells.
  const shelves: { x: number; y: number; x1: number; y1: number; x0: number; h: number }[] = spare(atlas, garden ? 0 : 304).map(([x, y, w, h]) => ({ x, y, x0: x, x1: x + w, y1: y + h, h: 0 }));
  const cell = (w: number, h: number, draw: (c: C2, w: number, h: number) => void, or: Cell): Cell => {
    for (const s of shelves) {
      if (w > s.x1 - s.x0) continue;
      if (s.x + w > s.x1) { s.x = s.x0; s.y += s.h; s.h = 0; }
      if (s.y + h > s.y1) continue;
      const x = s.x, y = s.y; s.x += w; s.h = Math.max(s.h, h);
      if (c) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); draw(c, w, h); c.restore(); }
      return { u0: (x + 3) / SIZE, u1: (x + w - 3) / SIZE, v0: 1 - (y + h - 3) / SIZE, v1: 1 - (y + 3) / SIZE, aspect: w === 160 && h === 320 ? 160 / 360 : w / h };
    }
    return or;
  };
  const count = [150, 100, 50, 25].map((d) => atlas.dist[d] ?? atlas.brand);
  let art: NightArt;
  if (!garden) {
    const banner = (s: string, bg: string, fg: string, acc: string) => (k: C2, w: number, h: number) => {
      fill(k, bg, 0, 0, w, h); fill(k, acc, 0, h - 10, w, 10); fill(k, acc, 0, 0, w, 6);
      for (let j = 0; j < 3; j++) {
        chev(k, 30 + j * 36, 28, 42, 68, 18, j === 2 ? fg : acc);
        k.save(); k.translate(w, 0); k.scale(-1, 1); chev(k, 30 + j * 36, 28, 42, 68, 18, j === 2 ? fg : acc); k.restore();
      }
      text(k, s, w / 2, h / 2 - 2, w - 320, 80, fg);
    };
    const launch = cell(768, 128, banner('BAY GLIDE', '#17191d', '#f2efe8', '#e0a020'), atlas.title);
    const alt = cell(680, 128, banner('SPLASHDOWN', '#8e1f24', '#f2efe8', '#f2efe8'), atlas.brand);
    const up = cell(512, 72, (k, w, h) => {
      fill(k, '#141517', 0, 0, w, h);
      for (let j = 0; j < 6; j++) upChev(k, 48 + j * 83, 14, 32, 42, 16, '#e8a820');
    }, atlas.marshal);
    const signal = cell(256, 72, (k, w, h) => {
      fill(k, '#101112', 0, 0, w, h);
      for (let i = 0; i < 24; i++) for (let j = 0; j < 6; j++) fill(k, Math.abs(j - 2.5) < ((i % 6) - 1) * 0.9 && i % 6 < 5 ? '#ffb21e' : '#26282a', 8 + i * 10, 6 + j * 10, 8, 8);
    }, atlas.marshal);
    const timing = cell(512, 72, (k, w, h) => {
      fill(k, '#101112', 0, 0, w, h); text(k, 'GLIDE ZONE  80 M', w / 2, h / 2, 470, 46, '#ffb21e', 0, 800);
      k.fillStyle = 'rgba(10,10,10,0.45)';
      for (let x = 0; x < w; x += 5) k.fillRect(x, 0, 2, h);
      for (let y = 0; y < h; y += 5) k.fillRect(0, y, w, 2);
    }, atlas.brand);
    const pick = [4, 2, 3, 7, 1, 0].filter((i) => i < atlas.sponsors.length);
    const tones = [0x8e1f24, 0x1f3a8c, 0xc8a020, 0xb8b8b4, 0x1f6a74, 0xb85a20];
    art = {
      boards: pick.length ? pick.map((i) => atlas.sponsors[i]!) : [atlas.brand], tones: pick.length ? tones.slice(0, pick.length) : [0x333333],
      launch, leap: alt, deck: atlas.title, alt, up, left: atlas.chevronL2, right: atlas.chevronR2, count, signal, timing, chequer: atlas.marshal, totem: atlas.brand,
    };
  } else {
    const INK = '#1d2022', IVORY = '#e9e4d8', OCHRE = '#d9a23a';
    const leaf = (k: C2, x: number, y: number, r: number, col: string) => {
      k.strokeStyle = col; k.lineWidth = r * 0.14; k.lineCap = 'round';
      for (let i = -2; i <= 2; i++) { k.beginPath(); k.moveTo(x, y + r); k.quadraticCurveTo(x + i * r * 0.08, y, x + i * r * 0.45, y - r * 0.8 + Math.abs(i) * r * 0.12); k.stroke(); }
    };
    const sign = (s: string, sub: string) => (k: C2, w: number, h: number) => {
      fill(k, INK, 0, 0, w, h); fill(k, OCHRE, 0, h - 8, w, 8);
      leaf(k, 70, h / 2, 38, OCHRE);
      text(k, s, w / 2 + 10, sub ? h * 0.42 : h / 2, w - 280, sub ? 58 : 68, IVORY, 0, 700);
      if (sub) text(k, sub, w / 2 + 10, h * 0.78, w - 300, 24, '#b9b3a6', 0, 600);
      upChev(k, w - 70, 34, 30, 34, 14, OCHRE); upChev(k, w - 70, 62, 30, 34, 14, OCHRE);
    };
    const launch = cell(768, 128, sign('SKYWAY', 'CANOPY WALK  ·  22 M'), atlas.title);
    const alt = cell(680, 128, sign('SKYWAY RAIL', ''), atlas.title);
    const totem = cell(160, 320, (k, w, h) => {
      fill(k, INK, 0, 0, w, h); k.scale(1, h / 360); fill(k, OCHRE, 0, 0, w, 12);
      leaf(k, w / 2, 70, 40, OCHRE);
      text(k, 'SKYWAY', w / 2, 150, 136, 34, IVORY, 0, 700);
      text(k, 'CANOPY WALK', w / 2, 186, 130, 17, '#b9b3a6', 0, 600);
      upChev(k, w / 2, 220, 34, 36, 16, OCHRE); upChev(k, w / 2, 252, 34, 36, 16, OCHRE);
      text(k, '22 m', w / 2, 322, 120, 30, IVORY, 0, 600);
    }, atlas.brand);
    const up = cell(512, 112, (k, w, h) => {
      fill(k, INK, 0, 0, w, h);
      for (let j = 0; j < 4; j++) { upChev(k, 64 + j * 128, 18, 38, 38, 18, OCHRE); upChev(k, 64 + j * 128, 56, 38, 38, 18, OCHRE); }
    }, atlas.marshal);
    const names: [string, string, string][] = [['CANOPY AFTERGLOW', INK, IVORY], ['SUPERTREE GROVE', '#3a2430', IVORY], ['GARDEN RACE NIGHT', '#c9a04a', INK], ['SKYWAY CLIMB', INK, OCHRE]];
    const boards = names.map(([s, bg, fg]) => cell(512, 96, (k, w, h) => { fill(k, bg, 0, 0, w, h); leaf(k, 48, h / 2, 26, fg); text(k, s, w / 2 + 30, h / 2, w - 130, 44, fg, 0, 700); }, atlas.brand));
    const marks = ['100', '50', '20', '10'].map((s, i) => cell(160, 112, (k, w, h) => {
      fill(k, INK, 0, 0, w, h); fill(k, OCHRE, 0, h - 10, w, 10); text(k, s, w / 2, h / 2 - 4, 130, 64, IVORY, 0, 700);
    }, count[i]!));
    art = {
      boards, tones: [0x2a2d30, 0x4a303c, 0xa88440, 0x2a2d30],
      launch, leap: alt, deck: launch, alt, up, left: atlas.chevronL2, right: atlas.chevronR2, count: marks, signal: up, timing: alt, chequer: atlas.marshal, totem,
    };
  }
  if (c) atlas.texture.needsUpdate = true;
  return art;
}
