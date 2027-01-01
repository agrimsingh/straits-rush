// The wordmark under the crown, modelled so it keeps its colour at every distance.
// In night photos it reads as one glowing blue block with a swoosh over the lettering.
import { glow } from './kit';
import type { Wall } from './kit';

const INK = glow('#56687e', 0.3, '#0098ff'), BACK = glow('#6c7886', 0.13, '#0070ff');
/** Heights of the letters, in letter heights. */
const TOPS = [1, 0.78, 0.78, 0.95, 0.95, 0.78, 1, 0.78, 0.78, 1];

/** Draws the mark centred on u = 0, `width` metres wide, with its baseline at y. */
export function wordmark(w: Wall, y: number, width: number, d: number) {
  const h = 2.9, u0 = -width / 2, pitch = width / TOPS.length;
  w.q(BACK, u0 - 0.5, -u0 + 0.5, y - 0.5, y + h + 0.3, d);
  if (w.k.lod === 2) w.q(INK, u0 + 0.3, -u0 - 0.3, y, y + h * 0.85, d + 0.15);
  else TOPS.forEach((t, i) => w.q(INK, u0 + i * pitch + 0.12, u0 + (i + 1) * pitch - 0.12, y, y + h * t, d + 0.1));
  // the swoosh over the first letters
  const n = w.k.lod === 2 ? 2 : 4, a0 = u0 + 0.8, a1 = u0 + width * 0.62;
  const at = (t: number, o: number) => w.p(a0 + (a1 - a0) * t, y + h + 0.3 + 0.45 * Math.sin(Math.PI * t) + o, d + 0.1);
  const th = (t: number) => 0.2 + 0.4 * Math.sin(Math.PI * t);
  w.k.m.use(INK);
  for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n; w.k.m.quad(at(p, 0), at(q, 0), at(q, th(q)), at(p, th(p))); }
}
