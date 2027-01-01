// Three-storey commercial podium, glazed but unfitted, behind the site hoarding.
import type { HeroFrame } from '../../api';
import { LOCAL } from '../../api';
import type { Kit } from './kit';
import { C, lamp, M, rnd, shell } from './look';
import { blk, drape, flatAt, pallet, rail, scaffold, shift, shrub, tree } from './parts';
import { F, L2, L3, L4, N, OUTLINE, ring } from './plan';

const DECK_T = 1.1, SOFF = L4 - DECK_T;
const EDGE: [number, number][] = [[0.4, 0.6], [27.6, 0.6], [27.6, 65.5], [23.6, 69.5], [23.6, 90.4], [0.4, 90.4]];
const edges = (pts: [number, number][]) => pts.map((a, i) => { const b = pts[(i + 1) % pts.length]; return F(a[0], a[1], b[0], b[1]); });

/** One storey of bare shell behind clear glass. */
function interior(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, dep: number, glow: number) {
  const z = dep / 6;
  const w = s1 - s0, n = Math.max(1, Math.round(w / 8));
  k.use(shell(glow));
  for (let i = 0; i < n; i++) k.rect(f, s0 + (w * i) / n, h0, s0 + (w * (i + 1)) / n, h1, -dep);
  k.use(M.room); k.side(f, s0, -dep, 0, h0, h1, 1); k.side(f, s1, -dep, 0, h0, h1, -1); k.floor(f, s0, -dep, s1, 0, h1, true);
  k.use(M.roomFloor); k.floor(f, s0, -dep, s1, 0, h0);
  const c = s0 + w * 0.62, seed = Math.round(s0 + h0);
  k.use(M.room); k.box(f, c - 0.35, h0, -3.2 * z, c + 0.35, h1, -3.2 * z + 0.7, 13);
  k.box(f, s0, h1 - 0.5, -3.1 * z, s1, h1, -3.1 * z + 0.5, 35);
  k.use(M.galv); k.box(f, s0, h1 - 0.75, -4.6 * z, s1, h1 - 0.4, -3.8 * z, 35);
  pallet(k, f, s0 + 1.2, h0, -1.5, seed); if (w > 4.5) pallet(k, f, s0 + 2.6, h0, -1.8, seed + 1);
  if (w > 6) pallet(k, f, s1 - 1.4, h0, -2.2, seed + 2);
  k.use(M.ply); k.box(f, s0 + 0.2, h0, -4.2 * z, s0 + 2.6, h0 + 0.3, -4.2 * z + 1.2, 29);
  if (glow) {
    k.use(lamp(C.cool, 1.3));
    for (let i = 0; i < n; i++) { const m = s0 + (w * (i + 0.5)) / n; k.floor(f, m - 0.7, -1.8, m + 0.7, -1.65, h1 - 0.02, true); }
    k.light(k.p(f, (s0 + s1) / 2, h1 - 0.6, -1.5), C.cool, 0.35, 7);
  }
}

/** Glazed bay of the upper podium. `deep` opens a modelled shell behind clear glass. */
function glazed(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, deep: boolean, glow = 0, mid = 0, dep = 6) {
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  if (deep && k.near) {
    if (mid) { interior(k, f, s0, s1, h0, mid - 0.35, dep, glow * 0.5); interior(k, f, s0, s1, mid + 0.1, h1, dep, glow * 0.3); }
    else interior(k, f, s0, s1, h0, h1, dep, glow * 0.5);
    k.use(M.glass);
    for (let i = 0; i < n; i++) k.rect(f, s0 + ((s1 - s0) * i) / n, h0, s0 + ((s1 - s0) * (i + 1)) / n, h1, -0.05);
  } else k.pane(f, s0, h0, s1, h1, -0.05, { room: 'lobby', tint: '#6a7274', lit: glow ? 0.35 : 0, kelvin: 5000, reflect: 0.55, see: 1.2, depth: 6, cell: [(s1 - s0) / Math.max(1, Math.round((s1 - s0) / 5)), mid ? (h1 - h0) / 2 : h1 - h0], litShare: glow ? 0.5 : 0, ...(k.near ? {} : { bars: [3, 2] as [number, number], frame: [0, 0.05] as [number, number], frameColor: '#6a5a4a' }) });
  if (mid) { k.use(M.fascia); k.box(f, s0, mid - 0.35, -0.1, s1, mid + 0.1, 0.1, 49); }
  if (!k.near) return;
  k.use(M.bronze);
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.bar(f, s, h0, s, h1, i % 3 === 0 ? 0.16 : 0.08, -0.08, i % 3 === 0 ? 0.22 : 0.08); }
  for (const h of mid ? [h0 + 0.05, mid - 1.3, h1 - 1.0, h1 - 0.05] : [h0 + 0.05, h1 - 1.0, h1 - 0.05]) k.bar(f, s0, h, s1, h, 0.08, -0.08, 0.06);
}

/** Timber-clad pier between glazed bays. */
function cladPier(k: Kit, f: HeroFrame, s0: number, s1: number) {
  k.use(M.timber);
  if (k.near) {
    k.bevel(f, s0, L2, -0.6, s1, SOFF, 0.5, 0.1, 13);
    k.use(M.bronze); k.box(f, s0 + 0.1, L3 - 0.05, 0.5, s1 - 0.1, L3 + 0.05, 0.53, 49);
  } else k.box(f, s0, L2, -0.6, s1, SOFF, 0.5, 13);
}

/** Projecting framed window box on the third storey. */
function windowBox(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const h0 = L3 - 0.2, h1 = SOFF - 0.5, o = 1.4, w = 0.4;
  k.use(M.frame);
  k.box(f, s0, h0, -0.1, s1, h0 + w, o, 61); k.box(f, s0, h1 - w, -0.1, s1, h1, o, 61);
  k.box(f, s0, h0 + w, -0.1, s0 + w, h1 - w, o, 13); k.box(f, s1 - w, h0 + w, -0.1, s1, h1 - w, o, 13);
  glazed(k, shift(f, 0.9), s0 + w, s1 - w, h0 + w, h1 - w, true, 0.15);
  k.use(M.frame); k.side(f, s0, -0.1, 0.9, h0, h1, 1); k.side(f, s1, -0.1, 0.9, h0, h1, -1);
}

type Seg = [number, 'g' | 'p' | 'b' | 'l' | 'd'];
/** Upper podium front from a list of [width, kind]. */
function upper(k: Kit, f: HeroFrame, segs: Seg[], open = true, dep = 6) {
  const tot = segs.reduce((a, s) => a + s[0], 0); let s = 0;
  for (const [w0, kind] of segs) {
    const w = (w0 * f.len) / tot, e = s + w;
    if (kind === 'p') cladPier(k, f, s, e);
    else if (kind === 'b') { glazed(k, f, s, e, L2, L3 - 0.2, open); windowBox(k, f, s, e); k.use(M.fascia); k.rect(f, s, SOFF - 0.5, e, SOFF); }
    else if (kind === 'd') { k.use(M.raw); k.rect(f, s, L2, e, SOFF); drape(k, f, s, e, 1.3, (t) => L2 + 0.3 + 0.15 * Math.sin(t * 6), () => SOFF - 0.2, M.net, 0.2, s); scaffold(k, f, s + 0.2, e - 0.2, L2, SOFF - 1.2, 0.1); }
    else glazed(k, f, s, e, L2, SOFF, open || kind === 'l', kind === 'l' ? 0.5 : 0, L3, dep);
    s = e;
  }
}

/** Ground-floor shopfronts, mostly boarded or bare. */
function lower(k: Kit, f: HeroFrame, lit: number[] = [], deep = false) {
  const n = Math.max(1, Math.round(f.len / 6)), w = f.len / n, h1 = L2 - 0.9;
  for (let i = 0; i < n; i++) {
    const a = i * w, b = a + w;
    k.use(M.raw); k.box(f, a, -0.5, -0.8, a + 0.6, h1, 0.3, 13);
    if ((i % 3 === 2 || (deep && i === n - 1)) && !lit.includes(i)) {
      k.use(M.board); k.rect(f, a + 0.6, 0, b, h1, -0.3);
      k.use(M.reveal); k.reveal(f, a + 0.6, 0, b, h1, -0.3, 0);
      if (k.near && i === 2) { k.use({ mat: 'paint', tint: '#c8c8c0', sculpt: 'notice' }); k.rect(f, a + w / 2 - 0.6, 2.8, a + w / 2 + 1.2, 3.7, -0.28); }
    } else {
      k.use(M.reveal); k.reveal(f, a + 0.6, 0, b, h1, -0.4, 0);
      glazed(k, shift(f, -0.4), a + 0.6, b, 0, h1, lit.includes(i) || deep, lit.includes(i) ? 0.6 : 0);
    }
  }
}

function slab(k: Kit, pts: [number, number][], h: number, th: number, under = M.soffit) {
  k.use(M.fascia); for (const f of edges(pts)) k.rect(f, 0, h - th, f.len, h);
  if (k.near) { k.use(M.galv); for (const f of edges(pts)) k.box(f, 0, h - 0.06, 0, f.len, h, 0.03, 49); }
  k.use(M.pave); k.cap(ring(pts), h);
  k.use(under); k.cap(ring(pts), h - th, true);
}

function hoarding(k: Kit) {
  const H = 2.6;
  edges(OUTLINE).forEach((f, i) => {
    const front = i === 0 || i === 1 || i === 7;
    k.use(M.galv); k.quadT(k.p(f, 0, -0.6, -0.1), k.p(f, f.len, -0.6, -0.1), k.p(f, f.len, H, -0.1), k.p(f, 0, H, -0.1), [-f.n[0], 0, -f.n[1]]);
    k.use(M.hoardPlain); k.rect(f, 0, -0.8, f.len, 0);
    if (k.far || !front) { k.rect(f, 0, 0, f.len, H); return; }
    const n = Math.max(1, Math.round(f.len / 9.6)), w = f.len / n;
    for (let j = 0; j < n; j++) {
      const a = j * w, key = i === 7 ? n - 1 - j : j;
      if (key % 3 === 1) k.use(M.hoardName);
      else if (key % 3 === 0) k.use({ mat: 'paint', tint: '#303e76', sculpt: 'hoardlit', glow: 0.5, glowColor: '#fff0dc', bounce: 0.3 });
      else k.use(M.hoard);
      k.rect(f, a, 0, a + w, H);
      if (key % 3 === 0 && k.near) {
        const m = a + w / 2;
        k.use(M.steel); k.box(f, m - 0.03, H, -0.1, m + 0.03, H + 0.5, -0.04, 15); k.box(f, m - 0.03, H + 0.45, -0.1, m + 0.03, H + 0.5, 0.5, 63);
        k.use(lamp('#fff0dc', 1.4)); k.box(f, m - 0.2, H + 0.38, 0.4, m + 0.2, H + 0.46, 0.6, 47);
      }
    }
    if (k.near) {
      k.use(M.steel); k.box(f, 0, H, -0.12, f.len, H + 0.06, 0.03, 49);
      for (let j = 0; j <= n; j++) k.box(f, j * w - 0.04, -0.5, -0.02, j * w + 0.04, H, 0.04, 13);
      k.use(M.deck); k.box(f, 0, -0.8, -0.02, f.len, 0.2, 0.05, 17);
    }
  });
  // Site gate on the Tras Street side.
  const g = F(23.65, 74, 23.63, 82);
  k.use(M.galv); k.rect(g, 0, 0, g.len, H + 0.2, 0.06);
  if (k.near) { k.use({ mat: 'paint', tint: '#a08a40', sculpt: 'hazard' }); k.rect(g, 0, 1.1, g.len, 1.4, 0.08); k.use({ mat: 'paint', tint: '#c8c8c0', sculpt: 'notice' }); k.rect(g, 2.8, 1.5, 5.2, 2.7, 0.08); }
  k.light(k.p(N, 5, 3.2, 1.2), '#fff0dc', 0.35, 9, [N.n[0], -1.5, N.n[1]], 1.0, true);
  k.light(k.p(N, -1.2, 3.2, -5), '#fff0dc', 0.35, 9, [-N.t[0], -1.5, -N.t[1]], 1.0, true);
}

/** Bare pergola frames, planters and stacked materials on the fourth-storey courtyard. */
function courtyard(k: Kit) {
  const perg = (u0: number, v0: number, u1: number, v1: number) => {
    k.use(M.frame);
    for (const u of [u0, u1]) for (const v of [v0, v1]) blk(k, u - 0.12, v - 0.12, L4, u + 0.12, v + 0.12, L4 + 3, 15);
    blk(k, u0 - 0.12, v0 - 0.12, L4 + 3, u1 + 0.12, v0 + 0.12, L4 + 3.3, 63); blk(k, u0 - 0.12, v1 - 0.12, L4 + 3, u1 + 0.12, v1 + 0.12, L4 + 3.3, 63);
    const n = k.near ? Math.round((u1 - u0) / 1.2) : 1;
    for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n; blk(k, u - 0.08, v0, L4 + 3.05, u + 0.08, v1, L4 + 3.25, 60); }
  };
  perg(15, 3, 24, 7); perg(4, 6, 9, 10);
  // Planters along the edges, only partly planted.
  k.use(M.col); blk(k, 1, 1, L4, 27, 2.2, L4 + 0.7); blk(k, 25.8, 2.2, L4, 27, 64, L4 + 0.7);
  k.use(M.soil); flatAt(k, 1.1, 1.1, 26.9, 2.1, L4 + 0.72); flatAt(k, 25.9, 2.2, 26.9, 63.9, L4 + 0.72);
  for (const u of [2.5, 11.5, 13.2, 25.5]) tree(k, N, u, L4 + 0.6, -1.6, 0.8 + rnd(0, 0.25), Math.round(u));
  for (const v of [12, 31, 33, 47, 58]) tree(k, N, 26.4, L4 + 0.6, -v, 0.85 + rnd(0, 0.2), v);
  for (const u of [4, 5, 10, 14.6, 19, 20.2, 24]) shrub(k, N, u, L4 + 0.65, -1.6, Math.round(u));
  for (const v of [6, 7.2, 14, 20, 29, 35]) shrub(k, N, 26.4, L4 + 0.65, -v, Math.round(v));
  k.use(M.raw); blk(k, 2, 13, L4, 12, 14.5, L4 + 0.45); blk(k, 15, 11, L4, 23, 12, L4 + 0.45);
  if (!k.near) return;
  for (let i = 0; i < 8; i++) pallet(k, N, 3 + i * 2.6 + rnd(), L4, -16 - rnd(0, 1), i);
  for (let i = 0; i < 4; i++) pallet(k, N, 24.6, L4, -36 - i * 2.2, i + 1);
}

export function podium(k: Kit) {
  k.use(M.deck); k.cap(ring(OUTLINE), 0.08);
  hoarding(k);
  slab(k, EDGE, L4, DECK_T, M.timberSoffit);
  const walk: [number, number][] = [[0.4, 0.8], [27.2, 0.8], [27.2, 65.3], [23.5, 69], [23.5, 90.2], [0.4, 90.2]];
  slab(k, walk, L2, 0.9);
  if (k.far) {
    k.use(M.podFar); k.prism(ring([[0.8, 3], [24, 3], [24, 66], [23, 68], [23, 89.8], [0.8, 89.8]]), 0, SOFF, false);
    return;
  }
  const E = edges(EDGE), W = edges(walk);
  for (const i of [0, 1, 2]) { rail(k, E[i], 0, E[i].len, L4, L4, -0.15); rail(k, W[i], 0, W[i].len, L2, L2, -0.15); }
  rail(k, E[5], E[5].len - 22, E[5].len, L4, L4, -0.15);

  // Upper front.
  upper(k, F(0.8, 4, 23.6, 4), [[7, 'b'], [2.6, 'p'], [9.8, 'l'], [3.4, 'p']]);
  upper(k, F(23.6, 4, 23.6, 64), [[4.5, 'p'], [9.6, 'g'], [3, 'p'], [11, 'b'], [9, 'l'], [4, 'p'], [10, 'd'], [9, 'g']], true, 3.3);
  upper(k, F(0.8, 23, 0.8, 4), [[6, 'g'], [5, 'd'], [8, 'p']], false);
  // Ground floor.
  lower(k, F(0.8, 3, 24, 3), [1], true);
  lower(k, F(24, 3, 24, 64));
  // Columns under the overhangs.
  k.use(M.col);
  const seg = k.near ? 12 : 6;
  for (const [u, v] of [[8.5, 2.2], [15, 2.2], [25.6, 2.2], [25.6, 14], [25.6, 26], [25.6, 38], [25.6, 50], [25.6, 62]] as const) {
    k.post(N, u, -v, 0.4, L2, SOFF, seg, 0.4, false); k.post(N, u, -v, 0.4, 0, L2 - 0.9, seg, 0.4, false);
  }
  // Service sides to the east and south.
  const east = F(0.8, 89.8, 0.8, 23), southF = F(23, 89.8, 0.8, 89.8), sw = F(23, 66, 23, 89.8);
  k.use(M.raw);
  for (const f of [east, southF, sw, F(23.6, 64, 23, 66)]) k.rect(f, 0, 0, f.len, SOFF);
  k.rect(F(0.8, 23, 0.8, 3), 0, 0, 20, L2 - 0.9);
  k.use(M.louvre);
  for (let s = 4; s < east.len - 8; s += 11) { k.rect(east, s, 1, s + 6, 3.6, 0.03); k.rect(east, s + 2, 7, s + 7, 11.5, 0.03); }
  k.rect(southF, 3, 7, 12, 11.5, 0.03);
  // Car park entrance off Tras Street.
  k.use(M.void); k.rect(sw, 9, 0, 17, 3.8, 0.03);
  k.use(M.louvre); k.rect(sw, 4, 7, 20, 11.5, 0.03);
  courtyard(k);
  if (k.near) {
    for (const v of [10, 22, 44]) pallet(k, N, 25, L2, -v, v);
    pallet(k, N, 12, L2, -2.5, 2);
    const m = k.mod('downlight', (q) => { q.use(lamp(C.warm, 1.2)); q.floor(LOCAL, -0.12, -0.12, 0.12, 0.12, 0, true); });
    for (const u of [4, 11, 18]) { k.put(m, N, u, SOFF - 0.02, -2.4); k.light(k.p(N, u, SOFF - 0.5, -2.4), C.warm, 0.5, 9); }
  }
}
