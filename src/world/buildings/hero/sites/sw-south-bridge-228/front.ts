// Upper floors of the South Bridge Road front: pilasters, louvred casements, balustrade and finials.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { LOCAL, OUTB, ROW } from './kit';
import type { Hole, Kit } from './kit';
import { A, C, M, P, skin, WALL, lit } from './look';
import { OPEN, REC, ROWS, SILL, TOP, U, WINW, mid } from './plan';
import { hinge, pipe } from './props';

const GLOW: [number, Hex][] = [[0.1, '#ffe0c0'], [0.1, '#f0e8e0'], [0.12, '#dce4f4'], [0.13, '#e4dcf4']];
/** Casements swung open: [bay][row] -> open columns, room tile and its light. */
const OPENED: Record<string, { cols: number[]; room: number; glow: number }> = {
  '0-0': { cols: [0, 1], room: 0, glow: 0.12 },
  '1-0': { cols: [0, 1, 2, 3], room: 0, glow: 0.2 },
  '1-1': { cols: [1, 2], room: 3, glow: 0.9 },
  '2-0': { cols: [0, 1], room: 2, glow: 0.5 },
  '2-1': { cols: [2, 3], room: 1, glow: 0.15 },
  '3-0': { cols: [1, 2], room: 2, glow: 0.2 },
  '3-1': { cols: [3], room: 1, glow: 0.1 },
};

const louvre = A('louvre', '#8a8d8e', 0.04, '#e4e8ff', { bounce: 0.2 });
const frost = A('frost', '#80858a', 0.03, '#e4e8ff', { bounce: 0.2 });

/** One casement leaf from s=0 to w: frosted light below, louvres above. */
function leaf(k: Kit, w: number, h: number) {
  return k.mod(`leaf${w.toFixed(2)}`, (q) => {
    const f = LOCAL, st = 0.06, split = 0.72;
    q.use(M.frame);
    q.box(f, 0, 0, -0.025, st, h, 0.025, 15); q.box(f, w - st, 0, -0.025, w, h, 0.025, 15);
    for (const [a, b] of [[0, 0.08], [split - 0.04, split + 0.04], [h - 0.06, h]]) q.box(f, st, a, -0.025, w - st, b, 0.025, 51);
    for (const e of [1, -1]) {
      const face = (a: number, b: number) => (e > 0 ? q.rect(f, st, a, w - st, b, 0.008) : q.quad(q.p(f, w - st, a, -0.008), q.p(f, st, a, -0.008), q.p(f, st, b, -0.008), q.p(f, w - st, b, -0.008)));
      q.use(frost); face(0.08, split - 0.04);
      q.use(louvre); face(split + 0.04, h - 0.06);
    }
  });
}

/** Grid window: a louvred transom over casement leaves. */
export function window(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, cols: number, o?: { cols: number[]; room: number; glow: number }, rev: HeroSurface = M.reveal) {
  const d = REC;
  if (!k.near) {
    if (k.far) { k.use(C('#6a6c6e')); k.rect(f, s0, h0, s1, h1, 0.03); return; }
    k.use(rev); k.reveal(f, s0, h0, s1, h1, d, 0);
    k.use(A(cols > 2 ? 'win4' : 'win2', '#8a8c8e', 0.05, '#e4e8ff')); k.rect(f, s0, h0, s1, h1, d);
    return;
  }
  k.use(rev); k.reveal(f, s0, h0, s1, h1, d, 0);
  const w = (s1 - s0) / cols, tr = h1 - 0.78, t = 0.07;
  k.use(M.frame);
  k.box(f, s0, h0, d, s0 + t, h1, d + 0.1, 9); k.box(f, s1 - t, h0, d, s1, h1, d + 0.1, 5);
  k.box(f, s0, h1 - t, d, s1, h1, d + 0.1, 33); k.box(f, s0, h0, d, s1, h0 + t, d + 0.1, 17);
  k.box(f, s0, tr - 0.05, d, s1, tr + 0.05, d + 0.1, 49);
  for (let i = 1; i < cols; i++) k.box(f, s0 + i * w - 0.04, h0, d, s0 + i * w + 0.04, h1, d + 0.08, 13);
  for (let i = 0; i < cols; i++) {
    const a = s0 + i * w;
    k.use(louvre); k.rect(f, a, tr, a + w, h1, d + 0.03);
    k.use(M.frame); k.box(f, a, (tr + h1) / 2 - 0.025, d, a + w, (tr + h1) / 2 + 0.025, d + 0.07, 49);
    const open = o?.cols.includes(i), lw = w - 0.06, lh = tr - h0 - 0.1, mod = leaf(k, lw, lh);
    if (!open) { k.place(mod, f, a + 0.03, h0 + 0.06, d + 0.04); continue; }
    const ang = 1.0 + ((i * 7 + s0) % 0.4), c = Math.cos(ang), n = Math.sin(ang);
    if (i % 2 === 0) k.place(mod, hinge(f, a + 0.04, d + 0.06, c, n), 0, h0 + 0.06);
    else k.place(mod, hinge(f, a + w - 0.04 - c * lw, d + 0.06 + n * lw, c, -n), 0, h0 + 0.06);
  }
  if (o) {
    // Shallow room behind the open leaves, so the interior shifts as the kart passes.
    const b = d - 1.2, room = A(`room${o.room}`, '#6a6058', o.glow, o.room === 3 ? '#ffd8a8' : '#e8ecff', { indoor: 0.25 });
    k.use(room); k.rect(f, s0 - 0.6, h0 - 0.3, s1 + 0.6, tr + 0.4, b);
    k.use(C('#8a847c', { indoor: 0.25, glow: o.glow * 0.5, glowColor: '#ffd8a8' }));
    k.reveal(f, s0 - 0.6, h0 - 0.3, s1 + 0.6, tr + 0.4, b, d);
    // inner face of the front wall around the opening
    for (const [p, q, r, t] of [[s0 - 0.6, h0 - 0.3, s1 + 0.6, h0], [s0 - 0.6, h0, s0, tr + 0.4], [s1, h0, s1 + 0.6, tr + 0.4], [s0, tr, s1, tr + 0.4]])
      k.quad(k.p(f, r, q, d), k.p(f, p, q, d), k.p(f, p, t, d), k.p(f, r, t, d));
  }
}

/** Tall pilaster with a sunk panel and a cartouche. */
export function pilaster(k: Kit, f: HeroFrame, s: number, hw: number, surf: HeroSurface, top = TOP) {
  const d = 0.46;
  k.use(surf);
  k.box(f, s - hw - 0.06, OPEN, 0, s + hw + 0.06, SILL, d + 0.08, OUTB);
  if (!k.near) { k.box(f, s - hw, SILL, 0, s + hw, top, d, 13); return; }
  k.bevel(f, s - hw, SILL, 0, s + hw, top, d - 0.06, 0.04, 13);
  const i0 = s - hw + 0.13, i1 = s + hw - 0.13, y0 = SILL + 0.5, y1 = top - 1.75;
  k.wall(f, s - hw + 0.04, SILL, s + hw - 0.04, top, d, [[i0, y0, i1, y1]]);
  k.reveal(f, i0, y0, i1, y1, d - 0.06, d);
  k.box(f, s - hw - 0.05, top - 0.2, 0, s + hw + 0.05, top, d + 0.06, OUTB);
  k.use({ ...surf, sculpt: 'cartouche' }); k.rect(f, s - hw + 0.06, top - 1.6, s + hw - 0.06, top - 0.25, d + 0.012);
}

function baluster(k: Kit) {
  return k.mod('baluster', (q) => {
    q.use(M.trim);
    q.lathe(0, 0, [[0.07, 0], [0.07, 0.06], [0.05, 0.1], [0.1, 0.24], [0.08, 0.36], [0.04, 0.5], [0.06, 0.58], [0.07, 0.62]], 6);
  });
}

/** Pierced balustrade between two pedestals. */
export function balustrade(k: Kit, f: HeroFrame, a: number, b: number, y = TOP) {
  k.use(M.trim);
  k.box(f, a, y + 0.1, -0.3, b, y + 0.28, -0.02, 63);
  k.box(f, a, y + 0.9, -0.32, b, y + 1.05, 0.02, 63);
  if (!k.near) { k.use(C('#9a9c9c')); k.rect(f, a, y + 0.28, b, y + 0.9, -0.16); return; }
  const n = Math.max(2, Math.round((b - a) / 0.3)), mod = baluster(k), c = (a + b) / 2;
  for (let i = 0; i < n; i++) {
    const s = a + ((i + 0.5) * (b - a)) / n;
    if (b - a > 3 && Math.abs(s - c) < 0.35) continue;
    k.place(mod, f, s, y + 0.28, -0.16);
  }
  if (b - a > 3) {
    k.use(M.trim); k.box(f, c - 0.35, y + 0.28, -0.28, c + 0.35, y + 0.9, -0.04, 15);
    k.slab(f, [[c, y + 0.36], [c + 0.24, y + 0.59], [c, y + 0.82], [c - 0.24, y + 0.59]], -0.04, 0.01);
  }
}

/** Pedestal and obelisk finial over a pilaster. */
export function finial(k: Kit, f: HeroFrame, s: number, y = TOP) {
  k.use(M.trim);
  k.box(f, s - 0.36, y + 0.1, -0.4, s + 0.36, y + 1.15, 0.12, 31);
  k.box(f, s - 0.24, y + 1.15, -0.36, s + 0.24, y + 1.85, 0.04, 31);
  const q = k.p(f, s, 0, -0.16);
  k.cyl(q[0], q[2], 0.3, y + 1.85, y + 2.3, 4, 0.02, false);
  if (k.near) { k.box(f, s - 0.4, y + 1.1, -0.44, s + 0.4, y + 1.2, 0.16, 63); k.slab(f, [[s, y + 0.35], [s + 0.22, y + 0.65], [s, y + 0.95], [s - 0.22, y + 0.65]], 0.12, 0.17); }
}

export const cornice = (k: Kit, f: HeroFrame, a: number, b: number, y = TOP) => {
  k.use(M.trim);
  if (k.near) k.mould(f, a, b, [[0, y - 0.3], [0.08, y - 0.25], [0.1, y - 0.15], [0.38, y - 0.02], [0.46, y + 0.02], [0.46, y + 0.16], [-0.3, y + 0.16]]);
  else k.box(f, a, y - 0.2, -0.3, b, y + 0.14, 0.34, OUTB);
};
export const course = (k: Kit, f: HeroFrame, a: number, b: number, surf: HeroSurface, y = SILL) => {
  k.use(surf);
  if (k.near) k.mould(f, a, b, [[0, y - 0.28], [0.08, y - 0.22], [0.1, y - 0.12], [0.26, y - 0.06], [0.26, y + 0.06], [0, y + 0.1]]);
  else k.box(f, a, y - 0.2, 0, b, y + 0.08, 0.2, OUTB);
};

export function front(k: Kit) {
  const f = ROW;
  for (let i = 0; i < 4; i++) {
    const a = U[i], b = U[i + 1], c = mid(i), hw = WINW[i] / 2, [g, col] = GLOW[i];
    const holes = ROWS.map(([y0, y1]): Hole => [c - hw, y0, c + hw, y1]);
    const trim = lit(M.trim, g * 0.9, col);
    if (k.far) { k.use(C(WALL, { glow: 0.06, glowColor: col })); k.rect(f, a, OPEN, b, TOP); }
    else { k.use(skin(`bay${i}`, WALL, 0.35, col)); k.mappedWall(f, a, OPEN, b, TOP, 0, holes); }
    holes.forEach((h, r) => window(k, f, h, i ? 4 : 2, OPENED[`${i}-${r}`], lit(M.reveal, g * 0.6, col)));
    if (k.far) continue;
    course(k, f, a, b, trim);
    k.use(trim); k.box(f, c - hw - 0.12, ROWS[1][0] - 0.14, 0, c + hw + 0.12, ROWS[1][0], 0.2, OUTB);
    for (const [, y1] of ROWS) k.box(f, c - hw - 0.15, y1, 0, c + hw + 0.15, y1 + 0.16, 0.22, OUTB);
    if (i < 3) { cornice(k, f, a, b); balustrade(k, f, a + 0.36 + (i ? 0 : 0.1), b - 0.36); }
  }
  for (let i = 0; i < 3; i++) {
    const s = i ? U[i] : 0.4, [g, col] = GLOW[i];
    if (!k.far) pilaster(k, f, s, 0.4, lit(M.trim, g * 0.9, col));
    finial(k, f, s);
  }
  // Plainer deco end bay over the laundry, with broad piers and a stepped parapet.
  const [g, col] = GLOW[3], deco = lit(P('#dcdcd8', { age: 0.25 }), g * 0.7, col, 5.5, 5);
  const spill = lit(P('#dcdcd8', { age: 0.25 }), 0.12, '#f090c8', 7.4, 2.6);
  const a = U[3], b = U[4];
  k.use(deco);
  for (const [p, q] of [[a - 0.1, a + 0.95], [b - 1.05, b]]) {
    k.use(q === b ? spill : deco);
    k.bevel(f, p, OPEN, 0, q, 13.6, 0.32, 0.06, 31);
    if (k.near) { k.box(f, p + 0.3, OPEN + 0.6, 0.32, p + 0.42, 13.3, 0.46, OUTB); k.box(f, q - 0.42, OPEN + 0.6, 0.32, q - 0.3, 13.3, 0.46, OUTB); }
  }
  k.use(deco);
  k.box(f, a + 0.95, TOP, -0.3, b - 1.05, 13.3, 0, 19);
  k.box(f, mid(3) - 0.7, 12.2, -0.3, mid(3) + 0.7, 13.9, 0.22, 31);
  if (!k.far) {
    k.box(f, a + 0.95, 12.3, 0, b - 1.05, 12.42, 0.1, OUTB);
    k.bevel(f, a + 0.6, OPEN + 0.75, 0, b - 0.7, OPEN + 1.35, 0.4, 0.15, OUTB);
  }
  if (k.near) {
    pipe(k, f, U[1] + 0.55, OPEN, TOP - 0.2, lit(C('#a8a8a4', { wear: 0.3 }), 0.06), 0.06, 0.1);
    pipe(k, f, U[3] - 0.25, OPEN, TOP - 0.2, lit(C('#a8a8a4', { wear: 0.3 }), 0.08), 0.06, 0.1);
  }
}
