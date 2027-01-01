// Tower: the original blue-grey curtain wall with pale mullions and tall triangular facets above the podium.
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';
import { LEN, M, curtain, frame, hash } from './kit';
import { TOP } from './podium';

const D = -1.3, FH = 3.3, NF = 10, ROOF = TOP + FH * NF, REAR = -27.7, INSET = 2.1, NOTCH = -6.5;
const JAMB = 0.6, NB = 20, BW = (LEN - 2 * JAMB) / NB;

function lit(i: number, n: number, side: number) {
  const run = Math.floor((i + n * 3) / 5);
  if (hash(run, n, side + 3) > 0.32 || hash(i, n, side + 17) < 0.12) return 0;
  return +(0.3 + 0.3 * hash(run, n, side + 8)).toFixed(2);
}

function front(k: Kit) {
  const a = JAMB, b = LEN - JAMB;
  k.use(M.edge); k.box(0, TOP, D - 0.5, a, ROOF + 1, D + 0.25, 29); k.box(b, TOP, D - 0.5, LEN, ROOF + 1, D + 0.25, 29);
  k.use(M.spandrel); k.rect(a, ROOF, b, ROOF + 1, D);
  if (!k.near) {
    k.pane(a, TOP, b, ROOF, D, curtain(300, 0.7, { cell: [BW * 4, FH], litShare: 0.25, bars: [4, 1], frameColor: '#9aa2aa', ...(k.far ? { tint: '#3a4c66' as const } : {}) }));
  } else {
    for (let n = 0; n < NF; n++) {
      const y = TOP + n * FH;
      k.use(M.spandrel); k.rect(a, y, b, y + 0.7, D);
      for (let i = 0; i < NB; i++) {
        const run = Math.floor((i + n * 3) / 5);
        k.pane(a + i * BW, y + 0.7, a + (i + 1) * BW, y + FH, D, curtain(400 + n * 20 + run, lit(i, n, 0), { kelvin: hash(n, 1) < 0.7 ? 5600 : 4200, blind: hash(run, n, 5) < 0.15 ? 0.35 : 0 }));
      }
      k.use(M.mull); k.box(a, y + 0.67, D, b, y + 0.73, D + 0.05, 49);
    }
    k.use(M.cap);
    for (let i = 1; i < NB; i++) { const x = a + i * BW; k.box(x - 0.05, TOP, D, x + 0.05, ROOF + 1, D + 0.24, 13); }
  }
  // Folded triangular facets, each two bays wide.
  if (k.far) return;
  const apex = TOP + 4 * FH;
  for (let i = 0; i < NB; i += 2) {
    const x0 = a + i * BW + 0.08, x1 = a + (i + 2) * BW - 0.08, c = (x0 + x1) / 2, d = D + 0.08;
    k.use(M.facet); k.m.poly([k.p(x0, TOP, d), k.p(c, TOP, d + 0.1), k.p(c, apex, d)]);
    k.use(M.facet2); k.m.poly([k.p(c, TOP, d + 0.1), k.p(x1, TOP, d), k.p(c, apex, d)]);
  }
}

function rear(k: Kit, f: HeroFrame) {
  k.pane(0, -0.3, f.len, 4.5, 0, { room: 'lobby', tint: '#3a3e44', lit: 0.4, kelvin: 4000, depth: 6, seed: 31, reflect: 0.5 }, f);
  k.use(M.edge); k.rect(0, 4.5, f.len, 5.5, 0, f);
  k.pane(0, 5.5, f.len, ROOF, 0, curtain(900, 0.7, { cell: [5.3, FH], litShare: 0.22, bars: [4, 1], frameColor: '#8a929a' }), f);
  k.use(M.edge); k.rect(0, ROOF, f.len, ROOF + 1, 0, f);
}

export function tower(k: Kit) {
  front(k);
  rear(k, frame(LEN, REAR, INSET, REAR));
  // Party walls beside the two neighbours.
  k.use(M.side);
  k.side(LEN, REAR, NOTCH, -0.3, TOP, 1); k.side(LEN, REAR, D - 0.5, TOP, ROOF + 1, 1);
  k.side(INSET, REAR, NOTCH, -0.3, ROOF + 1, -1); k.side(0, NOTCH, D - 0.5, TOP, ROOF + 1, -1);
  k.back(0, -0.3, INSET, ROOF + 1, NOTCH);
  // Roof.
  k.use(M.roof); k.floor(0, NOTCH, LEN, D, ROOF); k.floor(INSET, REAR, LEN, NOTCH, ROOF);
  if (k.near) {
    k.use(M.side); k.back(0, ROOF, LEN, ROOF + 1, D); k.rect(INSET, ROOF, LEN, ROOF + 1, REAR);
    k.side(LEN, REAR, D, ROOF, ROOF + 1, -1); k.side(INSET, REAR, NOTCH, ROOF, ROOF + 1, 1);
  }
  if (!k.far) { k.use(M.plant); k.box(9, ROOF, -22, 20, ROOF + 3.5, -12, 29); }
}
