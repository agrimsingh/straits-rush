// Podium: a deep clad fascia with one square window per bay over an open colonnade, and the projecting entrance porch.
import type { HeroFrame } from '../../api';
import type { Hole, Kit } from './kit';
import { BACK, BAY, CAN, DECK, E0, E1, FACE, FL, GLZ, LEN, LOBBY, MID, NB, PORCH, SOF, T0, T1, TF, TOP } from './layout';
import { COOL, M, paint, shade, WARM } from './look';
import { at, board, cctv, down, fr, G, hash, rectR, ring, tiled } from './parts';

const Q = BAY / 4, FH = TOP - SOF;
const CW0 = 6 * BAY - 0.3, CW1 = 9 * BAY + 0.3; // outer faces of the porch cheeks
const CHEEK = -2.1, FLARE = 4.0; // front of the cheek feet; outward splay of each cheek at the canopy edge
const PORCH_BACK = LOBBY;

/** One cladding panel showing its share of the bay tile. Panels abut and the tile carries the hairline joints, which alias as geometry at grazing angles. */
function panel(k: Kit, f: HeroFrame, o: number, a: number, h0: number, b: number, h1: number, tile: number) {
  k.use(M.fas[tile]);
  k.part(f, o + a, h0, o + b, h1, 0, a / BAY, (h0 - SOF) / FH, b / BAY, (h1 - SOF) / FH);
}

function fasciaBay(k: Kit, f: HeroFrame, i: number) {
  const o = i * BAY, win = i < 5 || i > 9, tile = win ? i % 2 : 2;
  const h: Hole = [o + 2 * Q, MID - 0.8, o + 3 * Q, MID + 0.8];
  const w = shade(40 + i, hash(i, 3) < 0.25 ? 0.5 : 0, { room: 'office', tint: '#4a5666', blind: 0.7, reflect: 0.7, depth: 5, grade: { gain: 1.0, steady: 0.4, recess: [0.25, 0.25] } });
  if (!k.near) {
    k.use(M.white); k.rect(f, o, SOF, o + BAY, TOP);
    if (win) k.pane(f, ...h, 0.06, w);
    return;
  }
  for (let c = 0; c < 4; c++) {
    const a = c * Q, b = a + Q;
    if (win && c === 2) { panel(k, f, o, a, SOF, b, h[1], tile); panel(k, f, o, a, h[3], b, TOP, tile); }
    else { panel(k, f, o, a, SOF, b, MID, tile); panel(k, f, o, a, MID, b, TOP, tile); }
  }
  if (!win) return;
  k.use(M.trim); k.reveal(f, ...h, -0.25, 0);
  k.pane(f, ...h, -0.25, w);
  k.use(M.mull);
  k.box(f, h[0], h[1], -0.25, h[2], h[1] + 0.22, -0.22, 17);
  k.box(f, h[0], h[3] - 0.06, -0.25, h[2], h[3], -0.2, 33);
  for (const x of [h[0], h[2] - 0.05]) k.box(f, x, h[1], -0.25, x + 0.05, h[3], -0.2, 13);
  k.use(M.trim); k.box(f, h[0] - 0.02, h[1] - 0.04, -0.25, h[2] + 0.02, h[1] + 0.02, 0.05, 61);
}

/** Solid cladding bay below the fascia. */
function solidBay(k: Kit, f: HeroFrame, a: number, b: number) {
  if (!k.near) { k.use(M.white); k.rect(f, a, FL, b, SOF); return; }
  const n = 4, w = (b - a) / n;
  for (let c = 0; c < n; c++) for (const [y0, y1] of [[FL, FL + 1.5], [FL + 1.5, SOF]]) {
    const x0 = a + c * w, x1 = a + (c + 1) * w;
    k.use(M.fas[2]); k.part(f, x0, y0, x1, y1, 0, c / 4, 0.5, c / 4 + 0.25, 0.75);
  }
}

function column(k: Kit, u: number, v: number) {
  const r = 0.3;
  if (k.far) return;
  k.use(M.colS);
  if (!k.near) { k.box(G, u - r, FL, v - r, u + r, SOF, v + r, 15); return; }
  k.box(G, u - r, FL, v - r, u + r, SOF, v + r, 14);
  k.use(M.col); k.rect(G, u - r, FL, u + r, SOF, v + r);
}

/** Glazed wall behind the colonnade. */
function glazing(k: Kit, f: HeroFrame, a: number, b: number, seed: number, share: number) {
  const n = Math.max(1, Math.round((b - a) / 3.14)), w = (b - a) / n, top = SOF - 0.35;
  if (!k.near) { k.pane(f, a, FL, b, SOF, 0, shade(seed, 0.5, { cell: [w, SOF - FL], litShare: share, bars: [2, 1], frameColor: '#2e3034' })); return; }
  k.use(M.under); k.rect(f, a, top, b, SOF);
  for (let i = 0; i < n; i++) {
    const on = hash(Math.floor(i / 2), seed) < share;
    k.pane(f, a + i * w, FL, a + (i + 1) * w, top, -0.12, shade(seed * 10 + (i >> 1), on ? 0.35 + 0.25 * hash(i >> 1, seed, 2) : 0));
  }
  k.use(M.mull);
  for (let i = 0; i <= n * 2; i++) { const x = Math.min(b - 0.03, Math.max(a + 0.03, a + (i * w) / 2)); k.box(f, x - 0.03, FL, -0.12, x + 0.03, top, -0.04, 13); }
  k.box(f, a, top - 0.08, -0.12, b, top, -0.04, 33); k.box(f, a, FL, -0.12, b, FL + 0.1, -0.04, 17); k.box(f, a, FL + 2.3, -0.12, b, FL + 2.35, -0.05, 49);
}

function colonnade(k: Kit) {
  const g = at(GLZ), cv = FACE - 0.6;
  const L1 = 5 * BAY, R0 = 10 * BAY, R1 = 13 * BAY;
  glazing(k, g, 3, L1, 1, 0.3); glazing(k, g, R0, R1, 2, 0.6);
  // Solid panelled wall at the south-east end.
  k.use(M.under); k.rect(g, R1, FL, LEN - 3, SOF);
  if (k.near) { k.use(M.joint); for (let x = R1 + 1.5; x < LEN - 3; x += 1.5) k.rect(g, x, FL, x + 0.03, SOF, 0.01); k.rect(g, R1, FL + 1.6, LEN - 3, FL + 1.63, 0.01); }
  k.use(M.under);
  k.side(G, L1, GLZ, FACE, FL, SOF, -1); k.side(G, R0, GLZ, FACE, FL, SOF, 1);
  glazing(k, fr(LEN - 3, GLZ, LEN - 3, BACK + 2), 0, GLZ - BACK - 2, 3, 0.2);
  glazing(k, fr(3, BACK + 2, 3, GLZ), 0, GLZ - BACK - 2, 4, 0.2);
  for (let i = 1; i < 5; i++) column(k, i * BAY, cv);
  for (let i = 11; i < 15; i++) column(k, i * BAY, cv);
  for (const u of [1.6, LEN - 1.6]) for (const v of [cv - 0.6, -9.5, -15.5]) column(k, u, v);
  // Soffit.
  k.use(M.soffit);
  k.floor(G, 0, GLZ, L1, FACE, SOF, true); k.floor(G, R0, GLZ, LEN, FACE, SOF, true);
  k.floor(G, 0, BACK, 3, GLZ, SOF, true); k.floor(G, LEN - 3, BACK, LEN, GLZ, SOF, true);
  k.floor(G, 3, BACK, LEN - 3, BACK + 2, SOF, true);
  if (k.near) {
    for (let i = 0; i < NB; i++) {
      if (i > 4 && i < 10) continue;
      for (const q of [0.25, 0.75]) down(k, G, (i + q) * BAY, FACE - 1.8, SOF, WARM, 1.0);
      if (i % 2 === 0) k.light(k.p(G, (i + 0.5) * BAY, SOF - 0.8, FACE - 1.5), WARM, 0.6, 8);
    }
    cctv(k, g, 4, SOF - 0.6); cctv(k, g, R1 + 1, SOF - 0.6);
  }
}

function porch(k: Kit) {
  const c = at(CAN), back = PORCH_BACK;
  // The cheeks run straight behind the podium face and splay outward in front of it.
  const knee = SOF, tip = CAN - 0.2, out0 = CW0 - FLARE, out1 = CW1 + FLARE;
  const flare = (v: number) => (v <= FACE ? 0 : (FLARE * (v - FACE)) / (CAN - FACE));
  // Canopy slab.
  if (k.near) {
    const n = 14, w = (out1 - out0) / n;
        for (let i = 0; i < n; i++) {
      const a = out0 + i * w, q = (i % 4) / 4;
      k.use(M.canopy); k.part(c, a, PORCH, a + w, TOP, 0, q, 0, q + 0.25, 1);
    }
  } else { k.use(M.white); k.rect(c, out0, PORCH, out1, TOP); }
  for (const [o, i, dir] of [[CW0, E0, 1], [CW1, E1, -1]]) {
    const X = (x: number, v: number, h: number) => k.p(G, x - dir * flare(v), h, v);
    const n: [number, number, number] = [G.t[0] * dir * (CAN - FACE) + G.n[0] * FLARE, 0, G.t[1] * dir * (CAN - FACE) + G.n[1] * FLARE];
    const m: [number, number, number] = [-n[0], 0, -n[2]];
    const wall = (x: number, to: [number, number, number]) => {
      k.quadT(X(x, FACE, FL), X(x, CHEEK, FL), X(x, CHEEK, knee), X(x, FACE, knee), to);
      k.quadT(X(x, FACE, knee), X(x, CHEEK, knee), X(x, tip, PORCH), X(x, FACE, PORCH), to);
    };
    k.use(M.white);
    k.quadT(X(o, FACE, PORCH), X(o, CAN, PORCH), X(o, CAN, TOP), X(o, FACE, TOP), m);
    wall(o, m);
    k.quadT(X(o, CHEEK, FL), X(i, CHEEK, FL), X(i, CHEEK, knee), X(o, CHEEK, knee), [G.n[0], 0, G.n[1]]);
    k.quadT(X(o, CHEEK, knee), X(i, CHEEK, knee), X(i, tip, PORCH), X(o, tip, PORCH), [G.n[0] * (PORCH - knee), -(tip - CHEEK), G.n[1] * (PORCH - knee)]);
    k.use(M.cheek); k.side(G, i, back - 0.3, FACE, FL, PORCH, dir); wall(i, n);
    k.use(M.ceil); k.quadT(X(i, FACE, PORCH), X(o, FACE, PORCH), X(o, CAN, PORCH), X(i, CAN, PORCH), [0, -1, 0]);
  }
  // Soffit with five coffers.
  const d0 = back + 0.6, d1 = FACE - 0.4;
  k.use(M.ceil); k.floor(G, E0, back - 0.3, E1, back, PORCH, true);
  if (!k.near) { k.floor(G, E0, back, E1, CAN, PORCH, true); return; }
  k.floor(G, E0, d1, E1, CAN, PORCH, true); k.floor(G, E0, back, E1, d0, PORCH, true);
  const n = 5, w = (E1 - E0) / n;
  for (let i = 0; i < n; i++) {
    const a = E0 + i * w, b = a + w, m = 0.45;
    k.use(M.ceil);
    k.floor(G, a, d0, a + m, d1, PORCH, true); k.floor(G, b - m, d0, b, d1, PORCH, true);
    k.use(M.coffer);
    k.side(G, a + m, d0, d1, PORCH, PORCH + 0.4, 1); k.side(G, b - m, d0, d1, PORCH, PORCH + 0.4, -1);
    k.rect(G, a + m, PORCH, b - m, PORCH + 0.4, d0);
    k.quadT(k.p(G, a + m, PORCH, d1), k.p(G, b - m, PORCH, d1), k.p(G, b - m, PORCH + 0.4, d1), k.p(G, a + m, PORCH + 0.4, d1), [-G.n[0], 0, -G.n[1]]);
    k.floor(G, a + m, d0, b - m, d1, PORCH + 0.4, true);
    k.use(paint('#2c2c2c', { bounce: 0.2 })); k.floor(G, a + 1.2, d0 + 1.1, b - 1.2, d1 - 1.1, PORCH + 0.39, true);
  }
  for (let i = 0; i < 12; i++) down(k, G, out0 + 1.5 + ((i + 0.5) * (out1 - out0 - 3)) / 12, CAN - 1.2, PORCH, COOL, 1.0, false, 0.06);
}

function sides(k: Kit) {
  for (const f of [fr(LEN, FACE, LEN, BACK), fr(0, BACK, 0, FACE)]) {
    if (!k.near) { k.use(M.white); k.rect(f, 0, SOF, f.len, TOP); continue; }
    const n = Math.round(f.len / 3.3), w = f.len / n;
    k.use(M.joint); k.rect(f, 0, SOF, f.len, TOP, -0.04);
    for (let i = 0; i < n; i++) for (const [y0, y1] of [[SOF, MID], [MID, TOP]]) {
      k.use(M.trim); k.box(f, i * w + 0.015, y0 + 0.02, -0.04, (i + 1) * w - 0.015, y1 - 0.02, 0, 60);
      k.use(M.fas[2]); const c = (i % 4) / 4;
      k.part(f, i * w + 0.015, y0 + 0.02, (i + 1) * w - 0.015, y1 - 0.02, 0, c + 0.01, y0 === SOF ? 0.52 : 0.6, c + 0.24, 0.99);
    }
  }
  for (const f of [fr(LEN, BACK, 54.5, BACK), fr(54.5, BACK, 54.5, -32.9), fr(54.5, -32.9, 36.8, -32.9), fr(36.8, -32.9, 36.8, BACK), fr(36.8, BACK, 0, BACK)]) {
    tiled(k, f, 0, SOF, f.len, TOP, 0, M.end, 6.8, 3.2);
  }
  k.use(M.under);
  for (const f of [fr(LEN - 3, BACK + 2, 54.5, BACK + 2), fr(54.5, BACK + 2, 54.5, -32.9), fr(54.5, -32.9, 36.8, -32.9), fr(36.8, -32.9, 36.8, BACK + 2), fr(36.8, BACK + 2, 3, BACK + 2)]) k.rect(f, 0, -1, f.len, SOF);
}

function deck(k: Kit) {
  k.use(M.roof); k.cap(rectR(36.8, -32.9, 54.5, BACK), TOP);
  if (!k.near) { k.cap(rectR(0, BACK, LEN, FACE), TOP); k.cap(ring([[CW0 - FLARE, CAN], [CW1 + FLARE, CAN], [CW1, FACE], [CW0, FACE]]), TOP); return; }
  k.cap(rectR(0, BACK, LEN, FACE), DECK);
  k.use(M.trim);
  k.cap(ring([[CW0 - FLARE, CAN], [CW1 + FLARE, CAN], [CW1, FACE], [CW0, FACE]]), TOP);
  // Parapet inner faces and coping.
  const t = 0.35;
  k.floor(G, 0, FACE - t, LEN, FACE, TOP); k.floor(G, 0, BACK, LEN, BACK + t, TOP);
  k.floor(G, 0, BACK, t, FACE, TOP); k.floor(G, LEN - t, BACK, LEN, FACE, TOP);
  k.use(M.white);
  k.rect(fr(LEN, FACE - t, 0, FACE - t), 0, DECK, LEN, TOP); k.rect(at(BACK + t), 0, DECK, LEN, TOP);
  k.side(G, t, BACK, FACE, DECK, TOP, 1); k.side(G, LEN - t, BACK, FACE, DECK, TOP, -1);
  // Planter along the foot of the tower and the floodlights that wash it at night.
  k.use(M.soil); k.box(G, T0 + 0.5, DECK, TF, T1 - 0.5, TOP - 0.1, FACE - 0.8, 31);
  for (const u of [9, 22, 28, 70, 84]) {
    k.use(M.iron); k.box(G, u - 0.25, TOP, FACE - 0.35, u + 0.25, TOP + 0.35, FACE - 0.05, 30);
    k.use({ mat: 'emissive', tint: '#cfd3d8', glow: 3, glowColor: COOL }); k.rect(G, u - 0.22, TOP + 0.03, u + 0.22, TOP + 0.32, FACE - 0.04);
    k.light(k.p(G, u, TOP + 1.2, FACE + 0.8), COOL, 1.0, 9, [0, -1, 0], 1.2);
  }
}

export function podium(k: Kit) {
  const f = at(FACE);
  for (let i = 0; i < NB; i++) if (i < 6 || i > 8) fasciaBay(k, f, i);
  solidBay(k, f, 5 * BAY, CW0); solidBay(k, f, CW1, 10 * BAY);
  board(k, f, 'sign', CW1 + 3.0, FL + 2.25, 4.2, 0, 0.05, { bounce: 0.4 }, M.trim, 0.1);
  colonnade(k); porch(k); sides(k); deck(k);
}
