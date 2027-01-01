// The former cinema hall with its yellow blocks, and the gallery that wraps around it.
import type { Vec2 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import type { Hole, Kit } from './kit';
import { M, S, tex, weathered } from './look';
import { dimw, facade, louvre, Path, skin, strip, strut, sweep } from './parts';
import type { Win } from './parts';
import { arcB, CANOPY, DECK, DEEP, E, fe, HALL, HALL1, HTOP, RAIL, S as SW, SLAB1, SOFFIT, WING } from './plan';
import { REGIONS } from './regions';

/** Lowest row of hoods and the spacing between rows and between hoods in a row. */
export const ROW0 = 9.15, ROWP = 1.9, COLP = 3.45;
/** Positions [s, h, row, col] of the staggered hoods on a wall. */
export function hoods(len: number) {
  const o: [number, number, number, number][] = [];
  for (let r = 0; r < 5; r++) for (let i = 0; ; i++) {
    const s = len - 0.85 - (r % 2 ? COLP / 2 : 0) - i * COLP;
    if (s < 1.5) break;
    o.push([s, ROW0 + r * ROWP, r, i]);
  }
  return o;
}

function blocks(k: Kit, f: HeroFrame) {
  // Small hoods with a sloping top and a dark open underside.
  const m = k.near ? k.mod('block', (q) => {
    const L = LOCAL, w = 0.27;
    q.use(M.yellow);
    q.quad(q.p(L, -w, -0.08, 0.24), q.p(L, w, -0.08, 0.24), q.p(L, w, 0.06, 0.24), q.p(L, -w, 0.06, 0.24));
    q.quad(q.p(L, -w, 0.06, 0.24), q.p(L, w, 0.06, 0.24), q.p(L, w, 0.12, 0), q.p(L, -w, 0.12, 0));
    for (const g of [-1, 1]) q.quadT(q.p(L, g * w, -0.08, 0), q.p(L, g * w, -0.08, 0.24), q.p(L, g * w, 0.06, 0.24), q.p(L, g * w, 0.12, 0), [g, 0, 0]);
    q.use(S('paint', '#4a3c22', { ao: 0.5, rough: 0.9 })); q.floor(L, -w, 0, w, 0.24, -0.08, true);
  }) : null;
  if (!m) k.use(M.yellow);
  for (const [s, h, r, i] of hoods(f.len)) {
    if (m) k.put(m, f, s, h, 0, { surf: (q) => (q.mat === 'paint' && q.ao ? {} : { tint: (i * 2 + r) % 4 ? '#d6a83a' : '#cfc6a8' }) });
    else if (!k.far) k.box(f, s - 0.27, h - 0.08, 0, s + 0.27, h + 0.09, 0.22, 33);
    else k.rect(f, s - 0.32, h - 0.12, s + 0.32, h + 0.12, 0.05);
  }
}

function coping(k: Kit, f: HeroFrame, left: boolean, right: boolean) {
  k.use(M.yellow);
  k.box(f, -0.1, HTOP - 0.18, -0.35, f.len + 0.1, HTOP + 0.05, 0.14, k.near ? 61 : 49);
  if (left) k.box(f, -0.08, CANOPY, -0.4, 0.28, HTOP - 0.18, 0.1, k.near ? 13 : 1);
  if (right) k.box(f, f.len - 0.28, CANOPY, -0.4, f.len + 0.08, HTOP - 0.18, 0.1, k.near ? 13 : 1);
}

/** Zigzag railing along a path. */
function railing(k: Kit, P: Path, h: number, d: number) {
  const ht = 0.85;
  k.use(M.steel);
  if (k.far) return;
  sweep(k, P, [[d + 0.04, h + ht - 0.06], [d + 0.04, h + ht], [d - 0.04, h + ht], [d - 0.04, h + ht - 0.06]], false);
  if (!k.near) { k.use({ mat: 'glass-clear', tint: '#e8e6e0', screen: 0.3 }); const Q = P.off(d); for (let i = 0; i + 1 < Q.length; i++) { const f = frameOn(Q[i], Q[i + 1]); k.rect(f, 0, h, f.len, h + ht); } return; }
  sweep(k, P, [[d + 0.03, h + 0.04], [d + 0.03, h + 0.09]], false);
  const n = Math.round(P.len / 0.2);
  for (let i = 0; i < n; i++) {
    const f = P.chord((P.len * i) / n, (P.len * (i + 1)) / n, d), [a, b] = i % 2 ? [f.len, 0] : [0, f.len];
    k.bar(f, a, h + 0.08, b, h + ht - 0.05, 0.035, -0.015, 0.015);
    k.quadT(k.p(f, a - 0.017, h + 0.08, -0.015), k.p(f, a + 0.017, h + 0.08, -0.015), k.p(f, b + 0.017, h + ht - 0.05, -0.015), k.p(f, b - 0.017, h + ht - 0.05, -0.015), [-f.n[0], 0, -f.n[1]]);
  }
}

export const galleryPath = (n: number) => new Path([SW(WING), ...arcB(n), E(SLAB1)]);

export function hall(k: Kit) {
  const [h0, h1, h2, h3] = HALL;
  const south = frameOn(h1, h2), end = frameOn(h2, h3), main = frameOn(h3, h0);
  // Upper walls.
  k.use(tex({ rough: 0.85 }));
  for (const [f, r] of [[main, REGIONS.hall], [end, REGIONS.end]] as const) k.mapped(r, [0, CANOPY, f.len, HTOP], () => k.wall(f, 0, CANOPY, f.len, HTOP, 0, [], 1.2));
  k.use(M.hall); k.rect(south, 0, CANOPY, south.len, HTOP);
  blocks(k, main); blocks(k, south);
  coping(k, main, true, false); coping(k, south, false, true);
  // Plant enclosure on the canopy in front of the end wall, with its duct and conduit.
  if (!k.far) {
    const c = end.len * 0.4;
    k.use(S('panel', '#c4c8ca', { rough: 0.6, metal: 0.2, wear: 0.3 })); k.box(end, c - 3.4, CANOPY + 0.7, 0.1, c + 3.4, CANOPY + 1.7, 2.0, 29);
    k.use(M.void); k.rect(end, c - 3.2, CANOPY + 0.1, c + 3.2, CANOPY + 0.7, 1.5);
    k.use(M.ac); for (const o of [-2.4, 0, 2.4]) k.box(end, c + o - 0.12, CANOPY + 0.1, 1.5, c + o + 0.12, CANOPY + 0.7, 1.8, 13);
    k.use(M.steel); k.post(end, end.len * 0.62, 0.06, 0.04, CANOPY + 1.7, HTOP, k.near ? 6 : 3, 0.04, false);
    if (k.near) { k.use(M.alu); for (let s = c - 2.55; s < c + 3; s += 0.85) k.rect(end, s - 0.015, CANOPY + 0.72, s + 0.015, CANOPY + 1.68, 2.01); }
  }

  // Gallery back wall.
  const gw = (f: HeroFrame, cheap: boolean) => {
    const n = Math.max(1, Math.round(f.len / 5)), p = f.len / n, ws: [Hole, Win][] = [];
    for (let i = 0; i < n; i++) if (i % 2 === 0) ws.push([[i * p + 1.4, DECK + 0.5, i * p + 3.4, DECK + 2.4], { win: dimw(), cols: 2, rows: 1, curtain: !cheap, cheap, depth: 0.2, wall: M.soffit }]);
    facade(k, f, 0, DECK, f.len, CANOPY, { ...M.cream, bounce: 0.6 }, ws);
    if (k.near && !cheap) {
      k.use(M.steel);
      for (const h of [CANOPY - 0.35, CANOPY - 0.55]) k.stick(f, [0.3, h, 0.15], [f.len - 0.3, h, 0.15], 0.05, 5);
    }
  };
  gw(main, false); gw(end, true); gw(south, true);
  if (k.near) { k.use(louvre()); k.rect(end, 2, 5.8, 3.4, 7.0, 0.03); }

  // Wraparound gallery.
  const P = galleryPath([18, 10, 6][k.lod]);
  const inner: Vec2[] = [h0, h3, h2, h1];
  k.use(M.trim);
  if (k.near) { sweep(k, P, [[-0.04, SOFFIT], [0, SOFFIT + 0.04]], false); sweep(k, P, [[0, RAIL - 0.04], [-0.04, RAIL], [-0.22, RAIL], [-0.22, DECK]], false); }
  else sweep(k, P, [[0, RAIL], [-0.22, RAIL]], false);
  const e0 = k.near ? 0.04 : 0;
  k.use(tex()); k.mapped(REGIONS.gallery, [0, SOFFIT, P.len, RAIL], () => skin(k, P, SOFFIT + e0, RAIL - e0));
  // Deeper fascia over the northern bays.
  const deep = fe(DEEP, SLAB1);
  k.use(M.trim); k.box(deep, 0, SOFFIT - 0.4, -2.7, deep.len, SOFFIT + 0.05, 0.005, k.near ? 36 : 32);
  k.use(tex()); k.mapped(REGIONS.gallery, [deep.len - P.len, SOFFIT - 0.4, deep.len, SOFFIT + 0.85], () => k.wall(deep, 0, SOFFIT - 0.4, deep.len, SOFFIT + 0.05, 0.005));
  k.use(S('concrete', '#a8a49c', { wear: 0.4, bounce: 0.5 })); k.cap([...P.off(-0.2), ...inner], DECK);
  railing(k, P, RAIL, -0.12);

  // Canopy.
  k.use(M.yellow); sweep(k, P, [[0.1, CANOPY - 0.12], [0.12, CANOPY - 0.1], [0.12, CANOPY + 0.14]], false);
  k.use(M.soffit); k.cap([...P.off(0.1), ...inner], CANOPY - 0.12);
  k.use(weathered(M.deck, 0.1)); k.cap([...P.off(0.12), ...inner], CANOPY + 0.14);
  if (k.near) { k.use(M.soffit); strip(k, P, -0.3, 0.1, CANOPY - 0.13, true); }

  // Struts: V pairs on the straights, single posts round the curve.
  if (!k.far) {
    const ls = Math.hypot(P.p[1][0] - P.p[0][0], P.p[1][1] - P.p[0][1]), le = P.len - P.at[P.at.length - 2], c0 = ls, c1 = P.len - le;
    k.use(M.steel);
    const vee = (s: number) => { const f = P.tan(s, -0.12, 1); for (const o of [-0.38, 0.38]) strut(k, k.p(f, 0.5 + o * 0.12, RAIL, 0), k.p(f, 0.5 + o, CANOPY - 0.1, 0.05), 0.06); };
    for (let u = SLAB1 + 2.9; u < HALL1; u += 4.1) vee(P.len - (u - SLAB1));
    for (let s = 2.5; s < c0 - 0.5; s += 4.6) vee(s);
    for (let i = 0; i <= 6; i++) { const f = P.tan(c0 + ((c1 - c0) * i) / 6, -0.15, 1); k.post(f, 0.5, 0, 0.08, RAIL, CANOPY - 0.1, k.near ? 8 : 4, 0.08, false); }
  }
}
