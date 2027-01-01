// Residential slab: a pale grid over recessed balconies on both long sides, and the roof.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroModule, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { C, flat, M, rnd, vary } from './look';
import { blk, drape, flatAt, pallet, rail, tree } from './parts';
import { CU, CV0, CV1, DECK, F, FH, L4, LV, ROOF, SE, SPLIT, SW, UE, UM, UW, VE, VW } from './plan';

const BW = 2.4, DEP = 0.7;
const WIN: HeroWindow = { room: 'dark', tint: C.glass, lit: 0, reflect: 0.5, depth: 4 };

/** One bay of the grid. Variant 0 has a spandrel, 1 a balcony front, 2 a narrower window. */
function bay(k: Kit, v: number): HeroModule {
  return k.mod(`bay${v}`, (q) => {
    const L = LOCAL, a = 0.22, b = BW - 0.22;
    q.use(M.frame); q.rect(L, 0, 0, a, FH); q.rect(L, b, 0, BW, FH);
    q.use(M.reveal); q.side(L, a, -DEP, 0, 0, FH, 1); q.side(L, b, -DEP, 0, 0, FH, -1);
    q.floor(L, a, -DEP, b, 0, FH - 0.02, true); q.floor(L, a, -DEP, b, 0, 0.02);
    const sill = [1.05, 1.3, 1.05][v];
    q.use(v === 1 ? M.spandrel : M.spandrelDark);
    if (v === 1) { q.box(L, a, 0, -DEP, b, sill, -0.25, 17); q.use(M.mull); q.rect(L, BW / 2 - 0.03, 0.1, BW / 2 + 0.03, sill, -0.24); }
    else { q.rect(L, a, 0, b, sill, -DEP + 0.05); q.use(M.mull); q.box(L, a, sill - 0.06, -DEP, b, sill, -DEP + 0.1, 17); }
    const g0 = v === 2 ? a + 0.7 : a;
    if (v === 2) { q.use(M.spandrel); q.rect(L, a, sill, g0, FH, -DEP + 0.05); }
    q.pane(L, g0, sill, b, FH - 0.25, -DEP, WIN);
    q.use(M.reveal); q.rect(L, g0, FH - 0.25, b, FH, -DEP + 0.02);
    q.use(M.mull); const m = (g0 + b) / 2; q.box(L, m - 0.04, sill, -DEP, m + 0.04, FH - 0.25, -DEP + 0.08, 13);
  });
}

/** One bay of an open balcony floor, set further back. */
function openBay(k: Kit): HeroModule {
  return k.mod('openbay', (q) => {
    const L = LOCAL, dep = 1.6;
    q.use(M.reveal); q.floor(L, 0, -dep, BW * 2, 0, FH - 0.02, true); q.floor(L, 0, -dep, BW * 2, 0, 0.02);
    q.use(M.frame); q.box(L, 0, 0, -0.5, 0.4, FH, -0.1, 13);
    q.use(M.reveal); q.side(L, 0.02, -dep, 0, 0, FH, 1); q.side(L, BW * 2 - 0.02, -dep, 0, 0, FH, -1);
    q.pane(L, 0, 0.1, BW * 2, FH - 0.3, -dep, WIN);
    q.use(M.inner); q.rect(L, 0, FH - 0.3, BW * 2, FH, -dep + 0.02);
    q.use(M.mull); for (const s of [1.6, 3.2]) q.box(L, s - 0.04, 0.1, -dep, s + 0.04, FH - 0.3, -dep + 0.08, 13);
    q.use(M.spandrel); q.rect(L, 0.4, 0.1, BW * 2, 1.15, -0.15);
    q.use(M.steel); q.box(L, 0.4, 1.12, -0.2, BW * 2, 1.2, -0.12, 49);
  });
}

type Group = [number, number, ('g' | 'o')?]; // first level, floors

/** A run of facade built from groups of floors. */
function facade(k: Kit, f: HeroFrame, s0: number, s1: number, groups: Group[], seed: number) {
  const len = s1 - s0, n = Math.max(1, Math.round(len / BW)), w = len / n;
  const top = LV(groups[groups.length - 1][0] + groups[groups.length - 1][1]);
  if (k.far) {
    k.pane(f, s0, LV(groups[0][0]), s1, top, 0, { room: 'dark', tint: C.glass, lit: 0, litShare: 0, cell: [w, FH], frame: [0.2, 0.35], frameColor: '#a8a8a4' });
    return;
  }
  for (const [l0, nf, kind = 'g'] of groups) {
    const h0 = LV(l0), h1 = LV(l0 + nf);
    if (!k.near) {
      // Distant stand-in, cut into tiles of four bays and three floors.
      const cols = Math.max(1, Math.round(n / 4)), rows = Math.max(1, Math.round(nf / 3));
      k.use(kind === 'g' ? M.gridFar : M.openFar);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) k.rect(f, s0 + (len * i) / cols, h0 + ((h1 - h0) * j) / rows, s0 + (len * (i + 1)) / cols, h0 + ((h1 - h0) * (j + 1)) / rows, -0.3);
      k.use(M.frame); k.box(f, s0, h1 - 0.25, -0.3, s1, h1 + 0.05, 0, 49);
      continue;
    }
    k.use(vary(M.frame, [1, 0.97, 1.02][(l0 + seed) % 3]));
    k.box(f, s0, h1 - 0.22, -0.1, s1, h1 + 0.08, 0.06, 49);
    if (kind === 'o') {
      const m = Math.max(1, Math.round(n / 2)), ww = len / m;
      for (let i = 0; i < m; i++) k.put(openBay(k), f, s0 + i * ww, h0, 0, { scale: [ww / (BW * 2), 1, 1], win: flat() });
      continue;
    }
    for (let j = 0; j < nf; j++) for (let i = 0; i < n; i++) {
      const v = (i + j + seed) % 2 === 0 ? 1 : (i * 7 + seed) % 5 === 0 ? 2 : 0;
      k.put(bay(k, v), f, s0 + i * w, LV(l0 + j), 0, { scale: [w / BW, 1, 1], win: flat() });
    }
  }
  if (!k.near) { k.use(M.frame); k.side(f, s0, -0.3, 0, LV(groups[0][0]), top, 1); k.side(f, s1, -0.3, 0, LV(groups[0][0]), top, -1); }
  else { k.use(M.frame); k.box(f, s0, LV(groups[0][0]), -0.1, s1, LV(groups[0][0]) + 0.1, 0.06, 17); }
}

/** Solid strip of wall. */
function solid(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number) {
  k.use(M.pier); k.rect(f, s0, h0, s1, h1);
  if (k.near) { k.use(M.reveal); k.side(f, s0, -1.6, 0, h0, h1, -1); k.side(f, s1, -1.6, 0, h0, h1, 1); }
}

/** Close vertical fins in front of a dark wall. */
function fins(k: Kit, f: HeroFrame, s0: number, s1: number, groups: Group[]) {
  const h0 = LV(groups[0][0]), last = groups[groups.length - 1], h1 = LV(last[0] + last[1]);
  if (k.far) { k.use(M.frame); k.rect(f, s0, h0, s1, h1); return; }
  k.use(M.reveal); k.rect(f, s0, h0, s1, h1, -0.5);
  k.use(M.reveal); k.side(f, s0, -0.5, 0, h0, h1, 1); k.side(f, s1, -0.5, 0, h0, h1, -1);
  const n = Math.round((s1 - s0) / (k.near ? 0.9 : 1.8));
  k.use(M.frame);
  for (const [l0, nf, kind = 'g'] of groups) {
    const a = LV(l0), b = LV(l0 + nf);
    k.box(f, s0, b - 0.22, -0.5, s1, b + 0.08, 0.06, 49);
    if (kind === 'o') continue;
    for (let i = 0; i <= n; i++) { const s = s0 + 0.2 + ((s1 - s0 - 0.4) * i) / n; k.box(f, s - 0.2, a, -0.5, s + 0.2, b - 0.22, 0, 13); }
  }
}

/** Open frame of slabs and posts at the south-west corner. */
function cage(k: Kit, f: HeroFrame, s0: number, s1: number) {
  if (k.far) { k.pane(f, s0, L4, s1, ROOF, 0, { room: 'dark', tint: C.glass, lit: 0, litShare: 0, cell: [s1 - s0, FH], frame: [0.15, 0.2], frameColor: '#b0b0ac' }); return; }
  k.pane(f, s0, L4, s1, ROOF, -1.8, { room: 'dark', tint: C.glass, lit: 0, litShare: 0, cell: [s1 - s0, FH] });
  k.use(M.frame);
  for (let l = 4; l <= 21; l++) k.box(f, s0, LV(l) - 0.3, -1.8, s1, LV(l), 0, 49 | 8);
  for (const s of [s0 + 0.15, s1 - 0.15]) k.box(f, s - 0.15, L4, -0.3, s + 0.15, ROOF, 0, 15);
  if (k.near) for (let l = 4; l < 21; l++) rail(k, f, s0 + 0.3, s1 - 0.3, LV(l), LV(l), -0.15);
}

function west(k: Kit) {
  const f = F(UW, VW, UW, SW), s = (v: number) => v - VW;
  solid(k, f, 0, 1.2, L4, DECK + 1.2);
  facade(k, f, 1.2, s(SPLIT), [[4, 3], [7, 1, 'o'], [8, 3], [11, 1, 'o'], [12, 3], [15, 3], [18, 2]], 1);
  k.use(M.pier); k.rect(f, 1.2, DECK, s(SPLIT), DECK + 1.2);
  const south: Group[] = [[4, 3], [7, 3], [10, 1, 'o'], [11, 3], [14, 3], [17, 4]];
  fins(k, f, s(SPLIT), s(SPLIT) + 4.6, south);
  facade(k, f, s(SPLIT) + 4.6, s(SW) - 3.4, south, 2);
  cage(k, f, s(SW) - 3.4, s(SW));
  k.use(M.pier); k.rect(f, s(SPLIT), ROOF, s(SW) - 3.4, ROOF + 1.1);
}

function east(k: Kit) {
  // Seen from the east, s runs north.
  const a = F(UE, SE, UE, CV1), b = F(UE, CV0, UE, VE);
  solid(k, a, 0, 1.2, L4, ROOF + 1.1);
  facade(k, a, 1.2, a.len - 1.2, [[4, 3], [7, 3], [10, 1, 'o'], [11, 3], [14, 3], [17, 4]], 3);
  solid(k, a, a.len - 1.2, a.len, L4, ROOF + 1.1);
  solid(k, b, 0, 1.2, L4, ROOF + 1.1);
  facade(k, b, 1.2, b.len - 2.4, [[4, 3], [7, 1, 'o'], [8, 3], [11, 1, 'o'], [12, 3], [15, 3], [18, 3]], 4);
  solid(k, b, b.len - 2.4, b.len, L4, ROOF + 1.1);
  for (const [f, s0, s1] of [[a, 1.2, a.len - 1.2], [b, 1.2, b.len - 2.4]] as const) { k.use(M.pier); k.rect(f, s0, ROOF, s1, ROOF + 1.1); }
  // Courtyard notch.
  const c = F(CU, CV1, CU, CV0);
  k.use(M.pier); k.rect(F(UE, CV1, CU, CV1), 0, L4, CU - UE, ROOF + 1.1); k.rect(F(CU, CV0, UE, CV0), 0, L4, CU - UE, ROOF + 1.1);
  facade(k, c, 0, c.len, [[4, 17]], 5);
  k.use(M.pier); k.rect(c, 0, ROOF, c.len, ROOF + 1.1);
}

function south(k: Kit) {
  const a = F(UW, SW, UM, SW), b = F(UM, SE, UE, SE);
  for (const [f, i] of [[a, 6], [b, 7]] as const) {
    solid(k, f, 0, 1.5, L4, ROOF + 1.1); solid(k, f, f.len - 1.5, f.len, L4, ROOF + 1.1);
    facade(k, f, 1.5, f.len - 1.5, [[4, 17]], i);
    k.use(M.pier); k.rect(f, 1.5, ROOF, f.len - 1.5, ROOF + 1.1);
  }
  k.use(M.pier); k.rect(F(UM, SW, UM, SE), 0, L4, SW - SE, ROOF + 1.1);
}

function roof(k: Kit) {
  k.use(M.roof);
  flatAt(k, UE, VE, UM, CV0, ROOF); flatAt(k, CU, CV0, UM, CV1, ROOF); flatAt(k, UE, CV1, UM, SE, ROOF);
  flatAt(k, UM, SPLIT, UW, SW, ROOF);
  k.use(M.deck); flatAt(k, UM, VW, UW, SPLIT, DECK);
  // Step between the two roof levels.
  k.use(M.pier); k.rect(F(UM, VE, UM, SPLIT), VW - VE, DECK, SPLIT - VE, ROOF + 1.1); k.rect(F(UM, SPLIT, UW, SPLIT), 0, DECK, UW - UM, ROOF + 1.1);
  if (k.far) return;
  // Inside faces of the parapets.
  k.use(M.reveal);
  const inner = (u0: number, v0: number, u1: number, v1: number, h: number) => { const f = F(u1, v1, u0, v0); k.rect(f, 0, h, f.len, h + 1.1, 0.02); };
  inner(UW, SPLIT, UW, SW - 3.4, ROOF); inner(UW, VW, UW, SPLIT, DECK); inner(UE, SE, UE, CV1, ROOF); inner(UE, CV0, UE, VE, ROOF); inner(UW, SW, UM, SW, ROOF); inner(UM, SE, UE, SE, ROOF);
  // Temporary netting along the parapets.
  for (const [f, h] of [[F(UW, SPLIT + 2, UW, SW - 4), ROOF], [F(UE, SE - 3, UE, CV1 + 2), ROOF], [F(UE, CV0 - 2, UE, VE + 3), ROOF]] as const)
    drape(k, f, 0, f.len, 0.08, () => h + 0.3, (t) => h + 1.5 + 0.1 * Math.sin(t * 20), M.netLite, 0.08, 21);
  // Sky pool on the lower deck, not yet filled.
  k.use(M.raw); blk(k, 16, 33, DECK, 22.4, 52, DECK + 1.1, 15);
  k.use(M.water); flatAt(k, 16.3, 33.3, 22.1, 51.7, DECK + 1.0);
  k.use(M.slab); blk(k, 16, 33, DECK + 1.0, 22.4, 33.3, DECK + 1.1, 16); blk(k, 16, 51.7, DECK + 1.0, 22.4, 52, DECK + 1.1, 16); blk(k, 16, 33.3, DECK + 1.0, 16.3, 51.7, DECK + 1.1, 16); blk(k, 22.1, 33.3, DECK + 1.0, 22.4, 51.7, DECK + 1.1, 16);
  // Lift overrun and plant.
  k.use(M.raw); blk(k, 9, 56, ROOF, 15, 66, ROOF + 3.6); blk(k, 4, 70, ROOF, 10, 80, ROOF + 2.6);
  k.use(M.louvre); blk(k, 3, 32, ROOF, 9, 42, ROOF + 2.2, 15); k.use(M.roof); flatAt(k, 3, 32, 9, 42, ROOF + 2.2);
  const g = F(0, 54, 28, 54);
  for (let i = 0; i < 3; i++) tree(k, g, 15 + i * 3, DECK, 0, 0.9, i + 1);
  if (k.near) for (let i = 0; i < 5; i++) pallet(k, g, 14.8, DECK, 4 + i * 4.5 + rnd(), i);
}

export function tower(k: Kit) { west(k); east(k); south(k); roof(k); }
