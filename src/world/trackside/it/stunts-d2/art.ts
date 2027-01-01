// One board painted into the unused end of the kit atlas's last row, beside the kit's own.
import type { Atlas, Cell } from '../../textures';

export interface Art {
  title: Cell; brand: Cell; sponsors: Cell[]; cut: Cell;
}

const SIZE = 2048;
const FONT = '"Anybody", "Arial Black", "Helvetica Neue", Arial, sans-serif';
type C2 = CanvasRenderingContext2D;

function text(c: C2, s: string, x: number, y: number, maxW: number, size: number, col: string, slant = 0.1) {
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
const chev = (c: C2, x: number, y: number, w: number, h: number, t: number, col: string) => poly(c, [x, y, x + t, y, x + w, y + h / 2, x + t, y + h, x, y + h, x + w - t, y + h / 2], col);

const made = new WeakMap<Atlas, Art>();

export function artOf(a: Atlas, theme: string): Art {
  const had = made.get(a);
  if (had) return had;
  const img = a.texture.image as HTMLCanvasElement | undefined;
  const c = img && typeof img.getContext === 'function' ? img.getContext('2d') : null;
  // On the night circuit `leap2` fills that row, so the board goes after its cells at the foot.
  const night = theme === 'night-circuit', H = 120;
  const low = Math.min(...[a.plain, a.marshal, ...a.sponsors].map((k) => k.v0));
  const x0 = night ? 1288 : Math.round(a.plain.u1 * SIZE) + 11, y0 = night ? Math.ceil((1 - low) * SIZE) + 8 + 304 : Math.round((1 - a.plain.v1) * SIZE) - 3;
  const k0 = night ? 0.6 : 1, room = SIZE - x0 >= 720 * k0 && y0 + H * k0 <= SIZE;
  let at = x0;
  const cell = (w: number, or: Cell, draw: (k: C2, w: number, h: number) => void): Cell => {
    const W = w * k0, D = H * k0;
    if (!room || at + W > SIZE) return or;
    const x = at; at += W + 4;
    if (c) {
      c.save(); c.beginPath(); c.rect(x, y0, W, D); c.clip(); c.translate(x, y0); c.scale(k0, k0); draw(c, w, H);
      const g = c.createLinearGradient(0, H * 0.5, 0, H); g.addColorStop(0, 'rgba(50,42,34,0)'); g.addColorStop(1, 'rgba(50,42,34,0.25)');
      c.fillStyle = g; c.fillRect(0, 0, w, H); c.restore();
    }
    return { u0: (x + 3) / SIZE, u1: (x + W - 3) / SIZE, v0: 1 - (y0 + D - 3) / SIZE, v1: 1 - (y0 + 3) / SIZE, aspect: w / H };
  };
  const fill = (k: C2, col: string, x: number, y: number, w: number, h: number) => { k.fillStyle = col; k.fillRect(x, y, w, h); };
  const acc = '#4cb8a2';
  const cut = cell(720, a.chevronR2, (k, w, h) => {
    fill(k, '#1c2024', 0, 0, w, h); fill(k, acc, 0, h - 10, w, 10);
    for (let j = 0; j < 3; j++) {
      chev(k, 22 + j * 36, 28, 44, 56, 20, acc);
      k.save(); k.translate(w, 0); k.scale(-1, 1); chev(k, 22 + j * 36, 28, 44, 56, 20, acc); k.restore();
    }
    text(k, 'SHORTCUT', w / 2, h / 2 - 3, w - 300, 74, '#f2f0ea');
  });
  if (c && room) a.texture.needsUpdate = true;
  const art: Art = { title: a.title, brand: a.brand, sponsors: a.sponsors.length ? a.sponsors : [a.brand], cut };
  made.set(a, art);
  return art;
}
