// The two-storey 1925 block (w172597225): Seafood Paradise below, Home upstairs.
import { Rng } from '../../../core/geom';
import type { Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import type { Hole, Kit } from './kit';
import { C, clay, joinery, lamp, M, relief, trim, under, vary, wall, weathered } from './look';
import { board, cctv, course, flood, glass, moved, pipe } from './parts';
import { FRONT, OLD, on } from './plan';
import { host } from './props';
import { FL, mapped, seafood } from './rooms';

const G = 3.9, BEAM = 3.5, TOP = 9.2, PAR = 10.2, REC = 2.2;

/** Group of casements under gridded transoms. */
function group(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, n: number, lit: number, seed: number) {
  const r = new Rng(seed), fr = joinery('#b8ab94'), tr = h1 - 0.7, w = (s1 - s0) / n;
  const win = glass(r, lit, { room: 'cafe', blind: 0 });
  if (!k.near) { k.pane(f, s0, h0, s1, h1, 0.04, { ...win, bars: [n, 2], frameColor: '#a89c88' }); return; }
  k.use(wall(C.cream)); k.reveal(f, s0, h0, s1, h1, -0.25, 0);
  k.pane(f, s0, h0, s1, tr, -0.25, win);
  k.pane(f, s0, tr, s1, h1, -0.22, { ...win, bars: [n * 3, 3], frameColor: '#c8bca4', grade: { gain: 0.6, steady: 0.6, bar: 0.06 } });
  k.use(fr);
  for (let i = 0; i <= n; i++) { const s = Math.min(s1 - 0.05, Math.max(s0 + 0.05, s0 + i * w)); k.bar(f, s, h0, s, h1, 0.1, -0.25, -0.12); }
  k.bar(f, s0, tr, s1, tr, 0.12, -0.25, -0.1); k.bar(f, s0, h1 - 0.05, s1, h1 - 0.05, 0.1, -0.25, -0.12);
  // Mullions of the paired casements.
  for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * w; k.bar(f, s, h0, s, tr, 0.05, -0.25, -0.17); }
  k.use(trim(C.creamTrim)); k.soft(f, s0 - 0.1, h0 - 0.1, 0, s1 + 0.1, h0, 0.1, 0.02);
  k.stain(f, s0, s1, h0 - 0.1, 0.9, 0, 0.8);
}

export function old(k: Kit) {
  const f = FRONT, L = f.len, W = wall(C.cream, 0.5), T = trim(C.creamTrim, 0.5);
  const mid = 5.6, side = (L - mid) / 2, X = [0, side, side + mid, L];
  const bays = [0, 1, 2].map((i) => ({ a: X[i], b: X[i + 1], c: (X[i] + X[i + 1]) / 2, n: i === 1 ? 3 : 4 }));
  const wins = bays.map((b): Hole => [b.c - b.n * 0.4, 5.9, b.c + b.n * 0.4, 8.2]);
  k.use(W); k.face(f, 0, BEAM, L, TOP, 0, k.near ? wins : []);
  if (!k.far) { k.use(under(W, 0.25)); k.floor(f, 0, -0.6, L, 0, BEAM, true); k.quad(k.p(f, L, BEAM, -0.6), k.p(f, 0, BEAM, -0.6), k.p(f, 0, G, -0.6), k.p(f, L, G, -0.6)); }
  wins.forEach((w, i) => group(k, f, w, bays[i].n, i === 2 ? 0.3 : 0.6, 40 + i));
  course(k, f, 0, L, 4.75, 0.25, 0.08, T);
  course(k, f, -0.1, L + 0.1, TOP - 0.3, 0.35, 0.3, T);
  // Pilasters with sunk panels and roundels, carried down as piers.
  X.forEach((x, i) => {
    const c = Math.min(L - 0.45, Math.max(0.45, x));
    k.use(T);
    k.soft(f, c - 0.45, BEAM, 0, c + 0.45, TOP - 0.3, 0.14, 0.03, 13);
    k.use(W); k.bevel(f, c - 0.4, -0.3, -0.7, c + 0.4, BEAM, 0.1, 0.04, 13); k.box(f, c - 0.4, -0.3, -0.7, c + 0.4, BEAM, 0.1, 2);
    if (k.near) {
      k.use(weathered(W)); k.box(f, c - 0.43, -0.3, -0.73, c + 0.43, 0.4, 0.13, 31);
      k.use(relief(T, 'panel')); k.rect(f, c - 0.22, 5.3, c + 0.22, 8.0, 0.15);
      k.use(relief(T, 'roundel')); k.rect(f, c - 0.28, 8.15, c + 0.28, 8.71, 0.15);
      k.use(T); k.soft(f, c - 0.55, TOP - 0.45, 0, c + 0.55, TOP - 0.3, 0.22, 0.02);
      if (i === 1 || i === 2) pipe(k, f, c + (i === 1 ? 0.6 : -0.6), BEAM, TOP - 0.3, '#cfc8b4');
    }
  });
  for (const b of bays) for (const d of [-1, 1]) flood(k, f, b.c + d * (b.n * 0.4 + 0.75), 7.0, '#ffc080', d < 0 ? 1.0 : 0.7, 5.5, 1);
  cctv(k, f, X[1], 3.2, 0.1);

  // Parapet with the raised 1925 centrepiece.
  k.use(W); k.box(f, 0, TOP, -0.35, L, PAR, 0, 63);
  k.use(T); k.box(f, -0.05, PAR, -0.4, L + 0.05, PAR + 0.12, 0.06, 63);
  const c = L / 2;
  k.use(T); k.box(f, c - 1.5, TOP, -0.45, c + 1.5, PAR + 0.75, 0.12, 63);
  k.slab(f, [[c - 1.6, PAR + 0.75], [c + 1.6, PAR + 0.75], [c, PAR + 1.35]], -0.45, 0.18);
  if (!k.far) { k.letters('year', f, c, PAR + 0.2, 0.12, 0.03, trim('#8a7e68', 0.5)); for (const x of [0.45, L - 0.45]) { k.use(T); k.box(f, x - 0.45, TOP, -0.4, x + 0.45, PAR + 0.3, 0.08, 31); } }

  // Recessed ground floor.
  const B = moved(f, -REC), taupe = under(trim('#c8b49c', 0.2), 0.35), white = under(joinery('#e6e4de'), 0.35);
  if (k.far) k.pane(f, 0, 0, L, BEAM, 0, { ...mapped('restaurant', 0, 0.8), cell: [L / 3, BEAM], frame: [0.5, 0.05], frameColor: C.cream, litShare: 0.8 });
  else {
    k.use(under(M.ceil, 0.35)); k.floor(f, 0, -REC, L, -0.6, G, true);
    k.use(under(M.floor, 0.2)); k.floor(f, 0, -REC, L, 0, FL);
    k.use(under(W, 0.3)); k.side(f, 0.2, -REC, -0.7, 0, G, 1); k.side(f, L - 0.2, -REC, -0.7, 0, G, -1);
    if (!k.near) k.pane(B, 0.2, 0, L - 0.2, G, 0, { ...mapped('restaurant', 0, 0.8), cell: [(L - 0.4) / 3, G], frame: [0.5, 0.05], frameColor: '#c4b098', litShare: 0.8 });
    else {
      const doors = bays.map((b): Hole => [b.c - 1.0, FL, b.c + 1.0, 2.55]);
      k.use(taupe); k.wall(B, 0.2, 0, L - 0.2, G, 0, doors);
      bays.forEach((b, i) => {
        const d = doors[i];
        k.use(taupe); k.reveal(B, ...d, -0.25, 0);
        if (i === 0) { seafood(k, B, b.c - 2.6, b.c + 2.6, -0.25, 5, 3.2); k.use(M.glass); k.rect(B, d[0], FL, d[0] + 0.9, d[3], -0.15); }
        else k.pane(B, ...d, -0.25, { ...mapped(i === 2 ? 'lobby' : 'restaurant', i, 0.8), bars: [2, 1], frameColor: '#5a4a3a' });
        // Skirting, door casing and a conduit on the wall.
        k.use(under(trim('#6e6258', 0.2), 0.3)); k.box(B, b.a + 0.2, FL, 0, d[0], 0.2, 0.02, 17); k.box(B, d[2], FL, 0, b.b - 0.2, 0.2, 0.02, 17);
        k.use(under(trim('#b4a088', 0.2), 0.35));
        for (const s of [d[0] - 0.08, d[2]]) k.box(B, s, FL, 0, s + 0.08, d[3], 0.025, 13);
        k.box(B, d[0] - 0.08, d[3], 0, d[2] + 0.08, d[3] + 0.08, 0.025, 33);
        k.use(white); k.post(B, b.c + 2.6, 0.03, 0.02, FL, G, 6, 0.02, false);
        // White sliding barn doors parked either side.
        k.use(white); k.box(B, b.c - 2.4, 2.66, 0, b.c + 2.4, 2.74, 0.1, 61);
        k.use(white); k.box(B, b.c - 1.1, 3.0, 0, b.c + 1.1, 3.5, 0.03, 61);
        k.use(taupe); for (let s = b.c - 1.0; s < b.c + 1.05; s += 0.2) k.rect(B, s, 3.08, s + 0.03, 3.42, 0.035);
        for (const s of [b.c - 2.25, b.c + 1.05]) { k.use(white); k.box(B, s, 0.1, 0.03, s + 1.2, 2.64, 0.09, 60); k.use(under(relief(joinery('#e6e4de'), 'barn'), 0.35)); k.rect(B, s, 0.1, s + 1.2, 2.64, 0.09); }
        k.use(lamp('#ffc890', 1.5)); k.lathe2(f, b.c, -1.2, [[0.001, G - 0.05], [0.12, G - 0.03], [0.13, G]], 10);
        k.light(k.p(f, b.c, G - 0.8, -1.2), '#ffc080', 1.2, 5.5, [0, -1, 0], 1.1);
      });
      // The sign hangs from the ceiling in front of the wall.
      board(k, B, bays[0].c - 1.8, 2.85, bays[0].c + 1.8, 3.57, 0.5, 'seafood', '#b88a40', 0.9);
      k.use(M.iron); for (const s of [-1.2, 1.2]) k.box(B, bays[0].c + s - 0.02, 3.55, 0.52, bays[0].c + s + 0.02, G, 0.56, 15);
      k.pic('msea', B, bays[0].c - 2.05, 1.15, bays[0].c - 1.25, 2.27, 0.1, 0.3, { fill: 0.3 });
      host(k, B, bays[0].c - 1.3, 0.8, FL, -0.3, '#b08a5a', 'host');
      board(k, B, bays[2].c - 0.8, 2.95, bays[2].c + 0.8, 3.5, 0.03, 'home', '#2a2624', 0.8);
      k.light(k.p(f, bays[0].c + 2, 2.6, 1.8), '#ffc080', 1.1, 11, [f.n[0] * 0.4, -1, f.n[1] * 0.4], 1.3, true);
    }
  }
  if (!k.near) board(k, f, bays[0].c - 1.7, 2.8, bays[0].c + 1.7, 3.5, k.far ? 0 : -REC, 'seafood', '#b88a40', 0.9);

  // Sides and roof.
  for (let i = 1; i < OLD.length; i++) { const g = frameOn(OLD[i], OLD[(i + 1) % OLD.length]); k.use(vary(W, 0.95)); k.rect(g, 0, -0.3, g.len, TOP + 0.3); }
  k.use(M.deck); k.cap(OLD, TOP + 0.3);
  const y = TOP + 0.3, P = (s: number, d: number, h: number): Vec3 => k.p(f, s, h, d);
  const a = 0.6, b = L - 1.0, d0 = -0.5, d1 = -5.5, d2 = -13, rr = y + 3.4, bb = L - 4;
  k.use(clay('#8a5440'));
  k.quadT(P(a, d0, y), P(b, d0, y), P(bb - 3, d1, rr), P(a + 4, d1, rr), [f.n[0], 1, f.n[1]]);
  k.quadT(P(bb, d2, y), P(a - 1, d2, y), P(a + 4, d1, rr), P(bb - 3, d1, rr), [-f.n[0], 1, -f.n[1]]);
  k.polyT([P(a, d0, y), P(a + 4, d1, rr), P(a - 1, d2, y)], [-f.t[0], 1, -f.t[1]]);
  k.polyT([P(b, d0, y), P(bb, d2, y), P(bb - 3, d1, rr)], [f.t[0], 1, f.t[1]]);
  if (!k.far) {
    // Louvred dormer.
    const s = c + 3.2;
    k.use(W); k.box(f, s - 0.8, y + 1.2, -4.5, s + 0.8, y + 3.2, -2.6, 13);
    k.use(clay('#8a5440')); k.box(f, s - 1.0, y + 3.2, -4.6, s + 1.0, y + 3.4, -2.4, 61);
    k.use(relief(joinery('#c8c0b0'), 'short')); k.rect(f, s - 0.45, y + 2.0, s + 0.45, y + 3.0, -2.57);
  }

  // Set-back infill closing the mapped gap toward the River House.
  const g = frameOn(on(f, -2.6, -0.5), OLD[0]);
  k.use(vary(W, 0.95)); k.box(g, 0, -0.3, -10, g.len + 0.5, 8.4, -1.0, 29);
  if (!k.far) k.pane(g, 0.5, 0, g.len - 0.5, 3, -0.97, { ...mapped('lobby', 2, 0.6), bars: [2, 1], frameColor: '#4a4640' });
  k.flush();
}
