// Podium: a tall jointed band over the cantilevered walkway, ribbon glazing toward South Bridge Road and open car-park decks behind.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';
import { lamp, M, office, paint, S, WHITE } from './look';
import { acFar, hash } from './parts';
import { B0, B1, CORE0, CORE1, DECK, E, edges, G, GLZ, grow, NS, on, POD, SHOPS, SOF, ST, TOP } from './plan';

const F = edges(POD);
/** Depth of the glazing behind the face of the bands. */
const REC = 0.7, PARK = 6;

/** Downward-facing strip around the podium between two rings. */
function sweep(k: Kit, A: Vec2[], h0: number, B: Vec2[], h1: number) {
  const P = (q: Vec2, h: number): Vec3 => [q[0], k.g + h, q[1]];
  for (let i = 0; i < POD.length; i++) { const j = (i + 1) % POD.length; k.quad(P(A[i], h0), P(A[j], h0), P(B[j], h1), P(B[i], h1)); }
}

/** Horizontal ledge of edge i between s0 and s1, mitred where it reaches a corner. */
function ledge(k: Kit, i: number, s0: number, s1: number, h: number, back: number, down: boolean) {
  const f = F[i], R = grow(POD, -back), j = (i + 1) % POD.length;
  const a: Vec2 = s0 < 0.01 ? R[i] : on(f, s0, -back), b: Vec2 = s1 > f.len - 0.01 ? R[j] : on(f, s1, -back);
  const P = (q: Vec2): Vec3 => [q[0], k.g + h, q[1]];
  k.quadT(k.p(f, s0, h, 0), k.p(f, s1, h, 0), P(b), P(a), [0, down ? -1 : 1, 0]);
}
/** Span of the set-back face of edge i. */
function inner(i: number, s0: number, s1: number, back: number): [number, number] {
  const f = F[i], R = grow(POD, -back), at = (q: Vec2) => (q[0] - f.o[0]) * f.t[0] + (q[1] - f.o[1]) * f.t[1];
  return [s0 < 0.01 ? at(R[i]) : s0, s1 > f.len - 0.01 ? at(R[(i + 1) % POD.length]) : s1];
}

const glazed = (i: number) => i === E.sb || i === E.nw || i === E.sw;

function ribbon(k: Kit, i: number, s0: number, s1: number, n: number) {
  const f = F[i], h0 = B1 + n * ST, h1 = h0 + GLZ, [a, b] = inner(i, s0, s1, REC);
  const seed = 100 + i * 20 + n * 3;
  if (!k.near) {
    k.pane(f, s0, h0, s1, h1, 0, office(seed, 0.5, { cell: [4, GLZ], litShare: 0.06, bars: [3, 1], frameColor: '#3a3d42' }));
    return;
  }
  k.use(M.lip); ledge(k, i, s0, s1, h0, REC, false); ledge(k, i, s0, s1, h1, REC, true);
  const rooms = Math.max(1, Math.round((b - a) / 4.5)), w = (b - a) / rooms;
  for (let r = 0; r < rooms; r++) {
    const x = a + r * w, q = hash(seed, r, 1), lit = hash(seed, r >> 1, 2) < 0.08 ? 0.45 : 0;
    k.pane(f, x, h0, x + w, h1, -REC, office(seed * 10 + r, lit, { blind: q < 0.3 ? +(0.2 + q * 1.5).toFixed(1) : 0, bars: i === E.sw ? [3, 1] : undefined, frameColor: '#4a4e54', grade: { gain: 0.6, steady: 0.5, bar: 0.06, recess: [0, REC] } }));
    if (hash(seed, r, 3) < 0.16) acFar(k, f, x + w * (0.3 + 0.4 * q), h0 + 0.05, -REC);
  }
  // Slim posts in the glazing line.
  k.use(M.mullL);
  for (let r = 1; r < rooms; r++) k.box(f, a + r * w - 0.06, h0, -REC, a + r * w + 0.06, h1, -REC + 0.12, 13);
  if (i === E.sw) return;
  k.use(M.mull);
  for (let r = 0; r < rooms; r++) for (const t of [1 / 3, 2 / 3]) { const x = a + (r + t) * w; k.box(f, x - 0.035, h0, -REC, x + 0.035, h1, -REC + 0.07, 13); }
  k.box(f, a, h0, -REC, b, h0 + 0.07, -REC + 0.07, 17);
}

function carpark(k: Kit, i: number, s0: number, s1: number, n: number) {
  const f = F[i], h0 = B1 + n * ST - 0.4, h1 = B1 + n * ST + GLZ + 0.5, [a, b] = inner(i, s0, s1, PARK);
  if (!k.near) {
    k.pane(f, s0, h0 + 0.4, s1, h1, 0, { room: 'dark', tint: '#4a4c50', lit: 0.3, kelvin: 5000, cell: [7, h1 - h0], litShare: 0.2, reflect: 0.05, frame: [0.08, 0], frameColor: WHITE, grade: { gain: 0.8 } });
    return;
  }
  k.use(M.deckIn); ledge(k, i, s0, s1, h0, PARK, false); ledge(k, i, s0, s1, h1, PARK, true);
  const nb = Math.max(1, Math.round((b - a) / 7.5)), bw = (b - a) / nb;
  for (let r = 0; r < nb; r++) { k.use(hash(i, n, r + 30) < 0.5 ? M.deckBack : M.deckBack1); k.rect(f, a + r * bw, h0, a + (r + 1) * bw, h1, -PARK); }
  k.use(M.deckIn);
  // Close the car park where it meets the offices at the south-west corner.
  if (i === E.rear) k.quadT(k.p(f, b, h0, -PARK), k.p(f, s1, h0, 0), k.p(f, s1, h1, 0), k.p(f, b, h1, -PARK), [-f.t[0], 0, -f.t[1]]);
  // Inner face of the parapet.
  k.use(M.deckIn); k.box(f, s0, h0, -0.25, s1, h0 + 0.4, 0, 18);
  const bays = Math.max(1, Math.round((s1 - s0) / 7.5)), w = (s1 - s0) / bays;
  for (let r = 0; r < bays; r++) {
    const x = s0 + r * w;
    k.use(M.white); if (r > 0 || s0 > 0.01 || f.len < 10) { const c = r ? x : s0 + (f.len < 10 ? w / 2 : 0.3); k.box(f, c - 0.3, h0 + 0.4, -1.1, c + 0.3, h1, -0.5, 15); }
    k.use(M.deckIn); if (r > 0) k.box(f, x - 0.2, h1 - 0.4, -PARK, x + 0.2, h1, -0.3, 44);
    if (hash(i, n, r) < 0.5) { k.use(lamp('#e8f0ff', 0.8, '#b8b8b4')); k.floor(f, x + w / 2 - 0.6, -2.6, x + w / 2 + 0.6, -2.45, h1 - 0.03, true); }
    if (hash(i, n, r + 9) < 0.2) k.light(k.p(f, x + w / 2, h1 - 0.6, -2.5), '#e8f0ff', 0.35, 6);
    if (i === E.uh && f.len > 10) for (const t of [0.3, 0.7]) if (hash(i, n, r * 3 + t) < 0.45) car(k, f, x + w * t, h0, -3.6, Math.floor(hash(n, r, t) * 4));
  }
  // Sprinkler main under the slab.
  if (i === E.uh) { k.use(paint('#7a3a32')); k.box(f, s0, h1 - 0.55, -1.8, s1, h1 - 0.47, -1.72, 33); }
}

/** Parked car seen over the parapet, nose toward the street. */
function car(k: Kit, f: HeroFrame, s: number, h: number, d: number, v: number) {
  k.inst(`car${v}`, f, s, h, d, (q, L) => {
    q.use(paint((['#b8babc', '#3a3e44', '#d8d8d4', '#6a2c2a'] as Hex[])[v], { rough: 0.35, metal: 0.3 }));
    q.soft(L, -0.9, 0.25, -2.2, 0.9, 0.95, 2.2, 0.12, 29);
    q.box(L, -0.68, 1.38, -1.2, 0.68, 1.45, 0.6, 29);
    q.use(paint('#23272c', { rough: 0.2, metal: 0.4 }));
    q.quad(q.p(L, -0.8, 0.95, 1.1), q.p(L, 0.8, 0.95, 1.1), q.p(L, 0.68, 1.38, 0.6), q.p(L, -0.68, 1.38, 0.6));
    for (const e of [-1, 1]) q.quadT(q.p(L, e * 0.8, 0.95, -1.5), q.p(L, e * 0.8, 0.95, 1.1), q.p(L, e * 0.68, 1.38, 0.6), q.p(L, e * 0.68, 1.38, -1.2), [e, 0, 0]);
  });
}

/** Spandrel band over storey n. */
function spandrel(k: Kit, i: number, s0: number, s1: number, n: number, park: boolean) {
  const f = F[i], h0 = B1 + n * ST + GLZ + (park ? 0.5 : 0), h1 = B1 + (n + 1) * ST - (park && n < NS - 1 ? 0.4 : 0);
  const blue = !park && (n === 0 || n === NS - 1);
  k.use(blue ? M.blue : M.span);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, 0); return; }
  k.run(f, s0, h0 + 0.3, s1, h1, 0, 8);
  // Chamfered sunshade lip under each band.
  k.use(M.lip);
  k.quad(k.p(f, s0, h0, -0.25), k.p(f, s1, h0, -0.25), k.p(f, s1, h0 + 0.3, 0), k.p(f, s0, h0 + 0.3, 0));
  ledge(k, i, s0, s1, h0, 0.3, true);
  if (s1 < f.len - 0.01) k.side(f, s1, -0.3, 0, h0, h0 + 0.3, 1);
  if (s0 > 0.01) k.side(f, s0, -0.3, 0, h0, h0 + 0.3, -1);
}

/** Raised metal lettering on a wall. */
function letters(k: Kit, f: HeroFrame, art: string, c: number, h: number, w: number, tint: Hex = WHITE, d = 0) {
  if (k.far) return;
  const ht = w / ART[art][0];
  k.use(S('plaster', tint, { sculpt: art, rough: 0.8, bounce: 0.4, wear: 0.1 }));
  k.rect(f, c - w / 2, h - ht / 2, c + w / 2, h + ht / 2, d + 0.02);
}

/** Recessed dark strip in the tall band. */
function strip(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const h1 = B1 - 1.6, g = h1 - 0.55, r = 0.6;
  k.use(M.band); k.run(f, s0, h1, s1, B1, 0);
  if (!k.near) { k.use(M.grey); k.rect(f, s0, B0, s1, h1, 0); return; }
  k.use(M.white); k.reveal(f, s0, B0, s1, h1, -r, 0); k.reveal(f, s0, g, s1, h1, -r - 0.12, -r);
  const n = Math.max(1, Math.round((s1 - s0) / 7.5)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const x = s0 + i * w;
    k.use(i % 2 ? M.grey1 : M.grey); k.rect(f, x, B0, x + w, g, -r);
    k.pane(f, x, g, x + w, h1, -r - 0.12, office(60 + i, 0, { grade: { gain: 0.55, recess: [0, 0.7] } }));
    k.use(M.mullL);
    for (let q = 0; q < 5; q++) k.box(f, x + (q * w) / 5, g, -r - 0.12, x + (q * w) / 5 + 0.07, h1, -r - 0.04, 13);
  }
  k.use(M.mullL); k.box(f, s0, g - 0.05, -r - 0.12, s1, g + 0.05, -r + 0.04, 49);
}

function tallBand(k: Kit) {
  F.forEach((f, i) => {
    const L = f.len;
    if (i === E.uh) {
      k.use(M.band); k.run(f, 0, B0, 4.5, B1, 0); k.run(f, CORE0 + 1.5, B0, CORE1 + 2, B1, 0); k.run(f, 44, B0, L, B1, 0);
      strip(k, f, 4.5, CORE0 + 1.5); strip(k, f, CORE1 + 2, 44);
      letters(k, f, 'namezh', 1.6, B0 + 2.9, 1.05);
    } else if (i === E.lane) {
      k.use(M.band); k.run(f, 0, B0, 2.2, B1, 0); k.run(f, 26, B0, L, B1, 0);
      strip(k, f, 2.2, 26);
      // Kitchen exhaust duct.
      if (!k.far) {
        k.use(M.galv); k.box(f, 1.2, SOF - 0.6, 0.1, 2.0, B1 + 0.6, 0.7, 63); k.box(f, 1.2, SOF - 0.6, -3, 2.0, SOF, 0.1, 44);
        k.box(f, 1.2, B1 + 0.6, -1.5, 2.0, B1 + 1.2, 0.7, 63);
        if (k.near) { k.use(M.iron); for (let h = B0 + 0.5; h < B1; h += 1.3) k.box(f, 1.17, h, 0, 2.03, h + 0.05, 0.73, 61); }
      }
    } else if (i === E.sb) {
      // Blue inset over the main entrance.
      const a = 13.0, b = 22.6, h1 = B0 + 4.0, g = B0 + 2.3, r = k.near ? 0.35 : 0;
      k.use(M.band); k.run(f, 0, B0, a, B1, 0); k.run(f, b, B0, L, B1, 0); k.run(f, a, h1, b, B1, 0);
      if (k.near) { k.use(M.white); k.reveal(f, a, B0, b, h1, -r, 0); k.reveal(f, a, g, b, h1, -r - 0.05, -r); }
      k.use(M.blueB); k.run(f, a, B0, b, g, -r, 4.8);
      const w = (b - a) / 4;
      for (let q = 0; q < 4; q++) {
        const x = a + q * w;
        k.pane(f, x, g, x + w, h1, -r - 0.05, office(80 + q, q === 2 ? 0.5 : 0, { bars: [2, 1], frameColor: '#b4b8bc', grade: { gain: 0.7, bar: 0.05, recess: [0, 0.4] } }));
        if (k.near && q) { k.use(M.mullL); k.box(f, x - 0.05, g, -r - 0.05, x + 0.05, h1, -r + 0.03, 13); }
      }
      letters(k, f, 'namezh', 1.2, B0 + 2.7, 1.05);
      letters(k, f, 'name', 6.9, B0 + 1.2, 9.4);
    } else { k.use(M.band); k.run(f, 0, B0, L, B1, 0); }
  });
}

function roof(k: Kit) {
  k.use(M.roof); k.cap(k.near ? grow(POD, -0.3) : POD, k.near ? DECK : TOP);
  if (k.far) return;
  if (k.near) {
    k.use(M.white);
    const R = grow(POD, -0.3);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, P = (q: Vec2, h: number): Vec3 => [q[0], k.g + h, q[1]];
      k.quad(P(POD[i], TOP), P(POD[j], TOP), P(R[j], TOP), P(R[i], TOP));
      k.quad(P(R[j], DECK), P(R[i], DECK), P(R[i], TOP), P(R[j], TOP));
    }
  }
  const y = k.near ? DECK : TOP;
  // Stair heads and plant on the deck.
  k.use(M.core); k.box(G, CORE0, y, -9, CORE1, TOP + 2.6, -0.4, 31);
  k.use(M.white); k.box(G, 44, y, -36, 50, TOP + 3, -30, 31); k.box(G, -3.5, y, -30, -1.5, TOP + 4.5, -28.5, 31);
  k.use(paint('#9a9c9c', { wear: 0.5 }));
  for (const [u, v] of [[36, -12], [40, -12], [36, -24], [46, -14]]) {
    k.box(G, u, y, v, u + 3, y + 1.8, v + 4, 31);
    if (k.near) { k.use(M.louvre); k.rect(G, u + 0.2, y + 0.3, u + 2.8, y + 1.6, v + 4.02); k.use(paint('#9a9c9c', { wear: 0.5 })); }
  }
  if (k.near) {
    k.use(M.galv); k.box(G, 33, y + 0.3, -19, 48, y + 1.0, -18.2, 63);
    k.use(paint('#c8c4b8')); for (let u = 34; u < 50; u += 2.6) k.floor(G, u, -8, u + 0.1, -3.5, y + 0.02);
  }
}

export function podium(k: Kit) {
  const R = grow(POD, -0.6);
  k.use(M.rib); sweep(k, R, SOF, POD, B0);
  k.use(M.soffit); k.cap(R, SOF, true);
  tallBand(k);
  F.forEach((f, i) => {
    for (let n = 0; n < NS; n++) {
      if (glazed(i)) { ribbon(k, i, 0, f.len, n); spandrel(k, i, 0, f.len, n, false); }
      else if (i === E.uh) {
        ribbon(k, i, 0, CORE0, n); spandrel(k, i, 0, CORE0, n, false);
        carpark(k, i, CORE1, f.len, n); spandrel(k, i, CORE1, f.len, n, true);
      } else { carpark(k, i, 0, f.len, n); spandrel(k, i, 0, f.len, n, true); }
    }
  });
  // Stair core between the two halves.
  k.use(M.core);
  if (!k.near) k.box(G, CORE0, B1 - 0.5, -PARK, CORE1, TOP, 0.15, 13);
  else {
    k.box(G, CORE0, B1, -PARK, CORE1, TOP, 0.15, 44);
    const holes: [number, number, number, number][] = [];
    for (let n = 0; n < NS; n++) holes.push([CORE0 + 1.3, B1 + n * ST + 0.4, CORE1 - 1.3, B1 + n * ST + 1.8]);
    k.wall(G, CORE0, B1, CORE1, TOP, 0.15, holes);
    for (const h of holes) {
      k.use(M.core); k.reveal(G, ...h, -0.25, 0.15);
      k.use(M.louvre); k.rect(G, ...h, -0.25);
      k.use(M.lip); k.box(G, h[0] - 0.1, h[1] - 0.12, 0.1, h[2] + 0.1, h[1], 0.28, 61);
    }
    k.use(M.lip); k.box(G, CORE0 - 0.05, TOP - 0.2, -0.2, CORE1 + 0.05, TOP + 0.05, 0.25, 61);
  }
  roof(k);
}
