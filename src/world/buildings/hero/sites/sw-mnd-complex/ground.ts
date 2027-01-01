// Raised plinth, planted terraces, the entrance stair and the lobby.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { BACK, BAY, BEDS, E0, E1, EDGE, FACE, FL, FOOT, LEN, LOBBY, PORCH, S0, S1, STAIR0, STAIR1 } from './layout';
import { COOL, inner, lamp, M, paint, shade } from './look';
import { across, at, board, down, fr, G, rail, rectR, turned } from './parts';

const BASE = -1.2, FOOTY = 0.2;

function plinth(k: Kit) {
  const r = rectR(0.4, BACK + 0.4, LEN - 0.4, EDGE);
  k.use(M.pave); k.cap(r, FL, false, k.near ? [rectR(E0, LOBBY - 9, E1, LOBBY)] : []);
  k.use(M.white);
  k.rect(fr(LEN - 0.4, EDGE, LEN - 0.4, BACK + 0.4), 0, BASE, EDGE - BACK - 0.4, FL);
  k.rect(fr(0.4, BACK + 0.4, 0.4, EDGE), 0, BASE, EDGE - BACK - 0.4, FL);
  k.rect(fr(LEN - 0.4, BACK + 0.4, 0.4, BACK + 0.4), 0, BASE, LEN - 0.8, FL);
  k.use(M.tile); k.rect(G, 0.4, BASE, S0, FL, EDGE); k.rect(G, S1, BASE, LEN - 0.4, FL, EDGE);
  // Lower service door in the south-east plinth wall.
  if (k.far) return;
  const e = fr(LEN - 0.4, EDGE, LEN - 0.4, BACK + 0.4);
  k.use(paint('#6d6a66', { wear: 0.4 })); k.rect(e, 2.0, 0, 4.2, 2.1, 0.03);
  k.use(paint('#8d9296')); k.rect(e, 4.6, 0, 5.5, 2.1, 0.03);
  k.use(M.trim); k.box(e, 1.8, 2.15, 0, 4.4, 2.3, 0.4, 61);
  // Side stair up to the colonnade.
  const st = fr(LEN - 0.4, -12, LEN - 0.4, -20);
  k.use(M.pave);
  if (k.near) for (let i = 0; i < 12; i++) k.box(st, i * 0.35, BASE, 0, (i + 1) * 0.35, 0.4 + i * 0.2, 1.8, 29);
  else k.box(st, 0, BASE, 0, 4.2, 1.5, 1.8, 29);
  k.box(st, 4.2, BASE, 0, 6.5, FL, 1.8, 29);
  if (k.near) {
    k.use(M.steel);
    k.tube(st, [[0, 1.4, 1.7], [4.2, FL + 1, 1.7], [6.4, FL + 1, 1.7]], 0.03, 5);
    for (const [s, h] of [[0.1, 0.4], [2.1, 1.6], [4.2, FL], [6.4, FL]]) k.stick(st, [s, h, 1.7], [s, h + 1, 1.7], 0.025, 4);
  }
  // North-west side stair with a glass balustrade, rising away from the road.
  const nw = fr(0.4, -12, 0.4, -4), len = 4.2;
  k.use(M.white);
  if (k.near) for (let i = 0; i < 12; i++) k.box(nw, len - (i + 1) * 0.35, BASE, 0, len - i * 0.35, 0.4 + i * 0.2, 2.0, 29);
  else k.box(nw, 0, BASE, 0, len, 1.5, 2.0, 29);
  k.box(nw, -2.2, BASE, 0, 0, FL, 2.0, 29);
  if (k.near) {
    k.use({ mat: 'glass-clear', tint: '#7f9a98', frost: 0.4 });
    k.sheet(nw, [len, 0.4, 1.95], [0, FL, 1.95], [0, FL + 1, 1.95], [len, 1.4, 1.95], [nw.n[0], 0, nw.n[1]]);
    k.rect(nw, -2.2, FL, 0, FL + 1, 1.95);
    k.use(M.steel); k.tube(nw, [[len, 1.4, 1.95], [0, FL + 1, 1.95], [-2.2, FL + 1, 1.95]], 0.03, 5);
  }
}

function terraces(k: Kit) {
  if (k.far) {
    k.use(M.tile);
    for (const [a, b] of [[0.4, S0], [S1, LEN - 0.4]]) { k.box(G, a, BASE, 0, b, 1.2, 2.3, 13); k.use(M.hedgeFar); k.quad(k.p(G, a, 1.2, 2.3), k.p(G, b, 1.2, 2.3), k.p(G, b, FL + 0.4, EDGE), k.p(G, a, FL + 0.4, EDGE)); k.use(M.tile); }
    return;
  }
  if (!k.near) {
    for (const [a, b] of [[0.4, S0 - 0.7], [S1 + 0.7, LEN - 0.4]]) for (let r = 0; r < 4; r++) {
      const v1 = FOOT - r * 1.15, h = 0.7 + r * 0.6, x = a === 0.4 && r ? 8.4 : a;
      k.use(M.tile); k.box(G, x, BASE, EDGE, b, h, v1, 13);
      k.use(M.hedgeFar); k.box(G, x, h, v1 - 1.15, b, h + 0.45, v1 - 0.1, 17);
    }
  }
  if (k.near) BEDS.forEach((b, i) => {
    // Each block runs back under the ones behind it.
    const back = b.u0 < 8 ? b.v0 : EDGE, e = (i % 4) * 0.004;
    k.use(M.tile); k.box(G, b.u0 + e, BASE, back, b.u1 - e, b.h - 0.1, b.v1, 13);
    k.use(M.coping); k.box(G, b.u0 + e, b.h - 0.1, back, b.u1 - e, b.h, b.v1 + 0.03, 61);
    k.use(M.soil); k.floor(G, b.u0 + 0.1, b.v0, b.u1 - 0.1, b.v1 - 0.1, b.h + 0.01);
    if (i % 3 === 1 && b.h > 1) {
      // Garden spike light.
      const x = (b.u0 + b.u1) / 2;
      k.use(M.iron); k.box(G, x - 0.03, b.h, b.v1 - 0.3, x + 0.03, b.h + 0.6, b.v1 - 0.24, 15);
      k.use(lamp('#eef4ff', 2.0, '#9a9a96')); k.box(G, x - 0.1, b.h + 0.6, b.v1 - 0.34, x + 0.1, b.h + 0.72, b.v1 - 0.2, 63);
    }
  });
  // Tall retaining wall at the north-west end.
  k.use(M.tile); k.box(G, 0.4, BASE, EDGE, 8.4, FL + 0.1, 1.2, 13);
  k.use(M.coping); k.box(G, 0.35, FL + 0.1, EDGE, 8.45, FL + 0.22, 1.25, 63);
  // White planter boxes along the north-west colonnade.
  for (let i = 0; i < 5; i++) for (const q of [0, 1]) {
    const a = i * BAY + 0.5 + q * 2.75, b = a + 2.55;
    k.use(M.trim); k.box(G, a, FL, FACE - 1.3, b, FL + 0.45, FACE - 0.75, 31);
    if (k.near) { k.use(M.soil); k.floor(G, a + 0.06, FACE - 1.24, b - 0.06, FACE - 0.81, FL + 0.46); }
  }
  rail(k, G, 5 * BAY - 2, S0 - 0.8, FL, EDGE - 0.15);
  // Hydrant cabinet set into the front terrace.
  if (k.near) {
    const x = 15.6, v = 1.9;
    k.use(M.tile); k.box(G, x - 1.1, BASE, 1.3, x + 1.1, 1.45, v, 13);
    k.use(M.coping); k.box(G, x - 1.13, 1.45, 1.3, x + 1.13, 1.55, v + 0.03, 61);
    k.pic('hyd', G, x - 0.55, 0.6, x + 0.55, 1.4, v + 0.02);
  }
}

function stair(k: Kit) {
  const n = 16, rise = (FL - FOOTY) / n, run = (STAIR0 - STAIR1) / n;
  if (!k.near) {
    k.use(M.riser); k.quad(k.p(G, S0, FOOTY, STAIR0), k.p(G, S1, FOOTY, STAIR0), k.p(G, S1, FL, STAIR1), k.p(G, S0, FL, STAIR1));
  } else {
    for (let i = 0; i < n; i++) {
      const v = STAIR0 - i * run, y = FOOTY + (i + 1) * rise;
      k.use(M.riser); k.rect(G, S0, i ? y - rise : BASE, S1, y, v);
      k.use(M.tread); k.floor(G, S0, v - run, S1, v, y);
    }
  }
  // Stone cheeks.
  for (const [a, b] of [[S0 - 0.7, S0], [S1, S1 + 0.7]]) {
    const prof = (lo: number, hi: number, m: HeroSurface, inset: number) => {
      const x0 = a + inset, x1 = b - inset, A = (x: number, t: number, o: number) => k.p(G, x, FOOTY + (FL - FOOTY) * t + o, STAIR0 + 0.2 + (STAIR1 - STAIR0 - 0.2) * t);
      k.use(m);
      k.quadT(A(x0, 0, hi), A(x1, 0, hi), A(x1, 1, hi), A(x0, 1, hi), [0, 1, 0]);
      for (const [x, dir] of [[x0, -1], [x1, 1]] as const) {
        const low = (t: number): Vec3 => (lo < 0 ? k.p(G, x, BASE, STAIR0 + 0.2 + (STAIR1 - STAIR0 - 0.2) * t) : A(x, t, lo));
        k.quadT(low(0), low(1), A(x, 1, hi), A(x, 0, hi), [G.t[0] * dir, 0, G.t[1] * dir]);
      }
      k.rect(G, x0, lo < 0 ? BASE : FOOTY + lo, x1, FOOTY + hi, STAIR0 + 0.2);
    };
    prof(-1, 0.75, M.riser, 0.08); prof(0.75, 0.95, M.stone, 0);
  }
  if (!k.near) return;
  k.use(M.steel);
  const y = (v: number) => FOOTY + ((STAIR0 - v) / (STAIR0 - STAIR1)) * (FL - FOOTY);
  for (const c of [7 * BAY, 8 * BAY]) {
    for (const x of [c - 0.3, c + 0.3]) {
      k.tube(G, [[x, FOOTY + 0.9, STAIR0 + 0.3], [x, FOOTY + 0.95, STAIR0], [x, FL + 0.95, STAIR1], [x, FL + 0.95, STAIR1 - 0.5]], 0.03, 6);
      k.stick(G, [x, FOOTY + 0.6, STAIR0], [x, FL + 0.6, STAIR1], 0.02, 4);
      for (let i = 0; i <= 3; i++) { const v = STAIR0 - 0.15 - (i * (STAIR0 - STAIR1 - 0.3)) / 3; k.stick(G, [x, y(v) - 0.1, v], [x, y(v) + 0.93, v], 0.025, 5); }
    }
    k.stick(G, [c - 0.3, FOOTY + 0.9, STAIR0 + 0.3], [c + 0.3, FOOTY + 0.9, STAIR0 + 0.3], 0.03, 6);
    k.stick(G, [c - 0.3, FL + 0.95, STAIR1 - 0.5], [c + 0.3, FL + 0.95, STAIR1 - 0.5], 0.03, 6);
  }
}

function lobby(k: Kit) {
  const f = at(LOBBY), C0 = 7 * BAY, C1 = 8 * BAY, HEAD = FL + 2.9, MZ = FL + 4.3, MZB = FL + 2.7;
  // Dark columns and the mezzanine balustrade.
  k.use(M.dark);
  for (const c of [C0, C1]) k.box(G, c - 0.35, FL, LOBBY - 0.3, c + 0.35, PORCH, LOBBY + 0.5, 15);
  k.box(G, C0, MZB, LOBBY - 0.3, C1, MZ, LOBBY + 0.45, 61);
  k.use(M.bal);
  k.box(G, E0, MZB + 0.1, LOBBY - 0.3, C0 - 0.35, MZ - 0.2, LOBBY + 0.2, 49); k.box(G, C1 + 0.35, MZB + 0.1, LOBBY - 0.3, E1, MZ - 0.2, LOBBY + 0.2, 49);
  k.box(G, C0 - 3.8, MZB, LOBBY, C0 - 0.35, MZ, LOBBY + 0.45, 61); k.box(G, C1 + 0.35, MZB, LOBBY, C1 + 3.8, MZ, LOBBY + 0.45, 61);
  k.use(M.under); k.box(G, E0, FL, LOBBY, C0 - 0.35, FL + 0.4, LOBBY + 0.1, 17); k.box(G, C1 + 0.35, FL, LOBBY, E1, FL + 0.4, LOBBY + 0.1, 17);
  // Upper glazing, dark behind the mezzanine.
  k.use(paint('#15171a', { detail: 0, rough: 0.25, bounce: 0.1, ao: 0.6 })); k.rect(f, E0, MZB, E1, PORCH, -0.25);
  if (!k.near) { k.pane(f, E0, FL, E1, MZB, 0, shade(78, 0.9, { room: 'lobby', kelvin: 6000, bars: [12, 1], frameColor: '#1c1d20' })); return; }
  k.use(M.mull); for (let x = E0 + 1.5; x < E1; x += 1.57) k.box(f, x - 0.03, MZ - 0.2, -0.25, x + 0.03, PORCH, -0.18, 13);
  for (const x of [C0 - 2.1, C1 + 2.1]) {
    k.use({ ...lamp(COOL, 4, '#f4f4f0'), indoor: 0.5 }); k.box(f, x - 0.09, MZ + 0.08, 0.15, x + 0.09, MZ + 0.24, 0.25, 63);
    k.light(k.p(f, x, MZ + 0.9, 1.6), COOL, 0.6, 8);
  }
  for (let x = C0 + 0.6; x < C1 - 0.4; x += 1.25) down(k, f, x, 0.15, MZB, COOL, 3, true, 0.07);

  // Modelled lobby behind clear glass.
  const I = (m: HeroMat, c: Hex, g = 0.08) => inner(m, c, +(g * 0.25).toFixed(3), '#dfe8ff');
  const deep = 9, e = -deep, a = E0, b = E1, ceil = HEAD + 0.3;
  for (let i = 0; i < 5; i++) {
    const d1 = (-deep * i) / 5, d0 = (-deep * (i + 1)) / 5, fall = 1 - i * 0.1;
    k.use({ ...I('granite-polished', '#4a4846', 0.3 * fall), rough: 0.3 }); k.floor(f, a, d0, b, d1, FL);
    k.use(I('plaster', '#3a3b3e', 0.3 * fall)); k.floor(f, a, d0, b, d1, ceil, true);
    k.use(I('marble', '#444446', 0.35 * fall)); k.side(f, a, d0, d1, FL, ceil, 1); k.side(f, b, d0, d1, FL, ceil, -1);
  }
  k.use(I('marble', '#4a4b4e', 0.4)); k.rect(f, a, FL, b, ceil, e);
  for (let x = a + 0.8; x < b - 0.5; x += 1.5) for (let d = -0.8; d > e + 0.5; d -= 1.5) down(k, f, x, d, ceil, COOL, 4, true, 0.08);
  for (const x of [a + 3, (a + b) / 2, b - 3]) for (const d of [-2.5, -6.5]) k.light(k.p(f, x, ceil - 0.5, d), COOL, 0.9, 7, [0, -1, 0], 1.3);
  // Lift doors on the back wall.
  for (let i = 0; i < 4; i++) {
    const x = C0 + 0.9 + i * 1.5;
    k.use(I('steel-dark', '#3a3c40', 0.05)); k.box(f, x - 0.65, FL, e, x + 0.65, FL + 2.5, e + 0.08, 29);
    k.use(I('steel-brushed', '#8a8e92', 0.2)); k.rect(f, x - 0.55, FL, x - 0.01, FL + 2.3, e + 0.09); k.rect(f, x + 0.01, FL, x + 0.55, FL + 2.3, e + 0.09);
  }
  // Security turnstiles.
  for (let i = 0; i < 7; i++) {
    const x = C0 - 0.6 + i * 1.25;
    k.use(I('steel-brushed', '#8e9094', 0.2)); k.box(f, x - 0.12, FL, -5.2, x + 0.12, FL + 1.0, -3.8, 31);
    k.use({ ...lamp('#7fd0ff', 0.8), indoor: 1 }); k.rect(f, x - 0.06, FL + 0.8, x + 0.06, FL + 0.9, -3.79);
    if (i < 6) { k.use(M.glass); k.rect(f, x + 0.12, FL + 0.5, x + 1.13, FL + 1.0, -4.5); }
  }
  // Reception counter and directory.
  k.use(I('timber', '#5a4636', 0.08)); k.box(f, a + 1.2, FL, -5.0, a + 4.4, FL + 1.05, -4.3, 31);
  k.use(I('marble', '#d0cec8', 0.12)); k.box(f, a + 1.15, FL + 1.05, -5.05, a + 4.45, FL + 1.1, -4.2, 63);
  k.use({ ...lamp(COOL, 0.8), indoor: 1 }); k.rect(f, a + 1.3, FL + 0.9, a + 4.3, FL + 0.95, -4.29);
  k.use(I('paint', '#222428', 0.02)); for (const x of [a + 2.2, a + 3.4]) k.box(f, x - 0.25, FL + 1.1, -4.8, x + 0.25, FL + 1.45, -4.75, 63);
  board(k, f, 'dir', a + 2.8, FL + 1.9, 2.4, e, 0.5, { indoor: 1 });
  // Waiting sofas.
  for (const [x, d] of [[b - 3.6, -5.5], [b - 1.2, -3.5]]) {
    const g = x > b - 2 ? across(f, x, d - 1.2, 2.4, -1) : turned(f, x - 1.2, d, 0);
    k.use(I('fabric', '#4c5560', 0.08)); k.box(g, 0, FL, -0.4, 2.4, FL + 0.42, 0.4, 31); k.box(g, 0, FL + 0.42, -0.4, 2.4, FL + 0.8, -0.2, 31);
  }
  k.use(I('timber', '#6a5442', 0.08)); k.box(f, b - 4.2, FL, -4.3, b - 3.0, FL + 0.4, -3.6, 31);
  // Glazed screen and doors.
  const n = 12, w = (b - a) / n;
  k.use(M.glass); for (let i = 0; i < n; i++) k.rect(f, a + i * w, FL, a + (i + 1) * w, MZB + 0.1, -0.1);
  k.use(M.mull);
  for (let i = 0; i <= n; i++) { const x = a + i * w; k.box(f, x - 0.035, FL, -0.14, x + 0.035, MZB + 0.1, -0.06, 15); }
  k.box(f, a, FL + 2.4, -0.14, b, FL + 2.47, -0.06, 51);
  k.use(M.steel); for (const x of [(a + b) / 2 - 0.15, (a + b) / 2 + 0.15]) k.box(f, x - 0.02, FL + 0.8, -0.06, x + 0.02, FL + 1.7, 0.0, 61);
  // Notice stand beside the doors.
  const g = turned(f, C1 - 0.9, 0.9, -0.3);
  k.use(M.iron); k.box(g, -0.3, FL, -0.2, 0.3, FL + 0.04, 0.2, 31); k.box(g, -0.03, FL, -0.03, 0.03, FL + 0.6, 0.03, 15);
  board(k, g, 'notice', 0, FL + 1.05, 0.65, -0.02, 0.1, {}, M.iron, 0.04);
}


export function ground(k: Kit) {
  plinth(k); terraces(k); stair(k); lobby(k);
  // Spill from the porch onto the stair and from both colonnades.
  for (const x of [E0 + 4, E1 - 4]) k.light(k.p(G, x, FL + 2.2, LOBBY + 1.5), COOL, 0.6, 9, [0, -1, 0], 1.4);
  // Flood wash on both wings, as in the night photos.
  for (const x of [12, 26, 68, 80, 90]) k.light(k.p(G, x, 9, 5), COOL, x > 60 ? 1.1 : 0.6, 14);
  k.light(k.p(G, LEN / 2, FL + 2.4, -3.5), COOL, 0.8, 14, [0, -1, 0], 1.3, true);
  k.light(k.p(G, 16, 4.6, -1.0), '#ffdcb4', 0.5, 14, undefined, undefined, true);
  k.light(k.p(G, 75, 4.6, -0.5), '#e8eeff', 0.7, 16, undefined, undefined, true);
}
