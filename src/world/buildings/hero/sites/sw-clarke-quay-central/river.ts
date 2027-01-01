// Banded cladding of the river front, on the stack measured from solved photographs.
import { Rng } from '../../../core/geom';
import type { HeroFrame } from '../../api';
import { art, litArt, panels, shaded, skin, win } from './glaze';
import { F, Kit } from './kit';
import { M, MALL_GLASS, Y } from './look';
import { ACCENTS } from './measured';

const RBAY = 1.925;
type Kind = 'f' | 'd' | 'g';
/** Rows from the top down: tall frit, tall spandrel, then frit, glass, frit, spandrel. */
const STACK: [Kind, number][] = [['f', 1.95], ['d', 1.9], ['f', 0.9], ['g', 2.85], ['f', 0.9], ['d', 0.95], ['g', 2.85], ['f', 0.9], ['d', 0.95], ['g', 3.2], ['f', 1.2]];
const K = (Y.parapet - Y.soffit) / STACK.reduce((t, r) => t + r[1], 0);
const ROWS = (() => { let y = Y.parapet; return STACK.map(([kind, h]) => { const y1 = y; y -= h * K; return { kind, y0: y, y1 }; }); })();
const VISION = ROWS.filter((r) => r.kind === 'g');
const CAP = art('white', { glow: 0.004, glowColor: '#c8d4e8', tint: '#9aa4a8' });

function insert(k: Kit, f: HeroFrame, x: number, bw: number, w: number, y0: number, y1: number, d: number, c: number) {
  const j = Math.max(0, Math.min(Math.round(f.len / bw) - 1, Math.floor(x / bw)));
  const x0 = x - j * bw < bw / 2 ? j * bw + 0.08 : (j + 1) * bw - w - 0.08;
  k.use(M.accent[c]); if (k.near) k.box(f, x0, y0 + 0.05, d, x0 + w, y1 - 0.05, d + 0.06, 13); else k.rect(f, x0, y0 + 0.05, x0 + w, y1 - 0.05, d + 0.03);
}

/** One run of river cladding. `uAt0` is the plan u at s = 0 on the measured front, where s runs west. */
export function riverFace(k: Kit, f: HeroFrame, seed: number, o: { uAt0?: number; end?: boolean; off?: number } = {}) {
  const r = new Rng(seed), L = f.len, nb = Math.max(1, Math.round(L / RBAY)), bw = L / nb, out = k.near ? 0.08 : 0;
  const clad = skin(shaded(f));
  let g = 0;
  ROWS.forEach((row, i) => {
    const { y0, y1, kind } = row, tall = y1 - y0 > 1.3;
    let d = out;
    if (kind === 'g' && !o.end) {
      d = k.near ? -0.06 : 0;
      const n = Math.max(1, Math.round(nb / 4));
      k.pane(f, 0, y0, L, y1, d, win(g === 2 ? 'mall' : 'mallB', {
        room: r.pick(['shop', 'cafe', 'restaurant'] as const), tint: MALL_GLASS, reflect: 0.6, lit: r.pick([0.6, 0.7, 0.8]), kelvin: r.pick([3800, 4200, 4800]), depth: 7,
        cell: [L / n, y1 - y0], litShare: 0.85, bars: [Math.max(1, Math.round(nb / n)), 1], frameColor: '#5e686c', seed: seed * 13 + i,
      }));
      g++;
      if (k.near) {
        k.use(CAP);
        k.box(f, 0, y0 - 0.05, d, L, y0 + 0.05, out + 0.1, 49); k.box(f, 0, y1 - 0.05, d, L, y1 + 0.05, out + 0.06, 49);
        for (let j = 1; j < nb; j += 2) k.box(f, j * bw - 0.04, y0, d, j * bw + 0.04, y1, d + 0.1, 13);
      }
    } else {
      k.use(clad);
      panels(k, f, 0, y0, L, y1, d, kind === 'g' ? 'endf' : kind === 'f' ? (tall ? 'tall' : 'frit') : (tall ? 'darkT' : 'dark'), nb, 1, (o.off ?? seed) + i * 5);
    }
    if (k.far) return;
    if (o.uAt0 !== undefined && i < 7) {
      for (const [ri, u, w, c] of ACCENTS) if (ri === i) { const x = o.uAt0 - u; if (x > 0.4 && x < L - 0.4) insert(k, f, x, bw, w * 0.65, y0, y1, d, c); }
    } else for (let j = 0; j < nb; j++) if (r.chance(kind === 'g' ? 0.12 : 0.07)) insert(k, f, (j + r.next()) * bw, bw, r.range(0.4, 0.55), y0, y1, d, r.int(0, 5));
  });
  if (k.far) return;
  k.use(M.frit[1]); k.box(f, 0, Y.roof - 0.2, -0.3, L, Y.parapet, out, 18);
  k.use(M.alu); k.box(f, -0.03, Y.parapet, -0.35, L + 0.03, Y.parapet + 0.12, out + 0.05, k.near ? 63 : 17);
}

/** Straight river front with its tenant boards. */
export function riverFront(k: Kit, u0: number) {
  const f = F([u0, 0], [0, 0]);
  riverFace(k, f, 11, { uAt0: u0 });
  if (k.far) return;
  const board = (u: number, w: number, row: number, a: number, b: number, name: string) => {
    const v = VISION[row], h = v.y1 - v.y0;
    k.use(litArt(name, 0.5, '#ffffff')); k.rect(f, u0 - u - w / 2, v.y0 + a * h, u0 - u + w / 2, v.y0 + b * h, 0.08);
  };
  board(80, 6, 1, 0.62, 0.95, 's_ast');
  board(66, 7, 2, 0.64, 0.95, 's_rend');
  board(40, 5.5, 2, 0.62, 0.95, 's_sant');
  board(3, 3.4, 0, 0.05, 0.95, 's_logo');
  board(22, 5, 2, 0.64, 0.95, 's_soi');
}
