// International Plaza (1976), a white slab of piers and deep sunshade ledges, and Springleaf Tower (2002),
// a pale round tower with a colonnaded crown. Both are mostly hidden from the race route.
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { cells, lit, plan, sbox, scap, shade, sprism, sw, texQuad, TILES } from './kit';
import type { K } from './kit';

const edges = (r: Vec2[]): HeroFrame[] => { const o = orient(r); return o.map((a, i) => frameOn(a, o[(i + 1) % o.length])); };

function podium(k: K, r: Vec2[], top: number) {
  const { m, g } = k;
  for (const f of edges(r)) { m.use(lit(shade(f.n))); cells(m, 'pod', f, 0, g - 1, f.len, g + top); }
  scap(m, 'sRoof', orient(r), g + top);
}

const IP_BASE: Vec2[] = [[-828.1, 829.4], [-788.5, 825.3], [-778.5, 835.5], [-728.1, 777], [-722.3, 762.2], [-726.8, 750.9], [-737.9, 748.4], [-835.8, 760.4]];

export function internationalPlaza(k: K) {
  const { m, lod, g } = k, { W, ring } = plan([-792.6, 787.8], [0.993, -0.115]);
  podium(k, IP_BASE, 20);
  // elongated octagon
  const L = 36, D = 21, c = 11;
  const R = ([[-L + c, -D], [L - c, -D], [L, -D + c], [L, D - c], [L - c, D], [-L + c, D], [-L, D - c], [-L, -D + c]] as Vec2[]).map(([u, v]) => W(u, v));
  const y0 = g + 20, n = 44, fh = 3.7, y1 = y0 + n * fh;
  edges(R).forEach((f, i) => {
    const nb = Math.max(1, Math.round(f.len / 7)), w = f.len / nb;
    m.use(lit(shade(f.n))); cells(m, 'ip', f, 0, y0, f.len, y1, 0, nb, n, i, i * 2);
    if (lod === 0) {
      if (f.n[1] < 0) for (let j = 0; j < nb; j++) sbox(m, 'sWhite', f, j * w - 0.4, y0, 0, j * w + 0.4, y1, 1.0, 13);
      if (f.n[1] < 0) for (let q = 0; q < n; q++) sbox(m, 'sWhite', f, 0, y0 + q * fh - 0.5, 0, f.len, y0 + q * fh + 0.2, 1.1, 33);
    }
    if (lod < 2) sbox(m, 'sWhite', f, 0, y1, -0.5, f.len, y1 + 2, 0.6, 49);
  });
  scap(m, 'sRoof', orient(R), y1);
  sprism(m, 'sConc', ring(-14, -8, 12, 8), y1, g + 192);
  sprism(m, 'sConc', ring(-6, -4, 4, 4), g + 192, g + 196);
}

const SL_BASE: Vec2[] = [[-785, 901], [-766, 918.6], [-705.1, 845.5], [-714.5, 834.9], [-730.5, 826.1], [-741.2, 830.3], [-745.5, 841.9], [-785, 890]];

/** Cylindrical skin carrying whole cells of a tile. */
function drum(k: K, cx: number, cz: number, r: number, y0: number, rows: number, seg: number) {
  const [tx, ty, , ch] = TILES.sl;
  for (let i = 0; i < seg; i++) {
    const P = (q: number, y: number): Vec3 => { const a = (q / seg) * Math.PI * 2; return [cx + Math.cos(a) * r, y, cz - Math.sin(a) * r]; };
    const a = ((i + 0.5) / seg) * Math.PI * 2, N: Vec3 = [Math.cos(a), 0, -Math.sin(a)], u = (i % tx) / tx;
    k.m.use(lit(shade([N[0], N[2]])));
    for (let j = 0; j < rows; j += ty) {
      const c = Math.min(ty, rows - j), h0 = y0 + j * ch, h1 = h0 + c * ch;
      texQuad(k.m, 'sl', [P(i, h0), P(i + 1, h0), P(i + 1, h1), P(i, h1)], [u, 0, u + 1 / tx, c / ty], N);
    }
  }
}

function hoop(k: K, cx: number, cz: number, r: number, y0: number, y1: number, seg: number, top = true) {
  const R: Vec2[] = Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2; return [cx + Math.cos(a) * r, cz - Math.sin(a) * r]; });
  sprism(k.m, 'sWhite', R, y0, y1, 1.1, top);
}

export function springleaf(k: K) {
  const { m, lod, g } = k, cx = -730.4, cz = 850.4, r = 13.1, seg = lod === 2 ? 12 : 18, ch = 4.1;
  podium(k, SL_BASE, 27);
  const { ring, faces } = plan([cx, cz], [-0.673, 0.74]);
  const y0 = g + 27, rows = 30, y1 = y0 + rows * ch;
  drum(k, cx, cz, r, y0, rows, seg);
  // wing running south-west
  const wr = 25;
  faces(0, -12.5, 42, 12.5).forEach((f, i) => { if (i !== 1) { m.use(lit(shade(f.n))); cells(m, 'sl', f, 0, y0, f.len, y0 + wr * ch, 0, 0, wr, i); } });
  scap(m, 'sRoof', ring(0, -12.5, 42, 12.5), y0 + wr * ch);
  sprism(m, 'sWhite', ring(14, -6, 34, 6), y0 + wr * ch, y0 + wr * ch + 5);
  // colonnaded crown
  hoop(k, cx, cz, r + 0.6, y1, y1 + 1.5, seg);
  hoop(k, cx, cz, r + 0.6, g + 163.5, g + 165, seg);
  drum(k, cx, cz, r - 2.5, y1 + 1.5, 3, seg);
  m.use(sw('sWhite', 1.1));
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = a + 0.1, f = frameOn([cx + Math.cos(a) * r, cz - Math.sin(a) * r], [cx + Math.cos(b) * r, cz - Math.sin(b) * r]);
    m.box(f, 0, y1 + 1.5, -1.2, 1.2, g + 163.5, 0.3, lod === 2 ? 1 : 13);
  }
  if (lod === 0) for (let q = 0; q < rows; q += 1) hoop(k, cx, cz, r + 0.35, y0 + q * ch, y0 + q * ch + 0.5, seg, false);
}
