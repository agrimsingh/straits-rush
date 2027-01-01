// Between the body's mansards and the upper storey: the stone attic over the entrance, and the terraces at the ends.
import type { Vec2 } from '../../_kit/kit';
import { H, NW_L, SW_L, eastF, northF, nwF, southF, swF, westF, type Fr } from '../plan';
import { Bx, F, Hz, Q, eachEdge, glass, mould, on, pierced, reveal, run as sweep, type G } from './geo';
import { AT, ATTIC, ATTIC_LOW, JOIN, LOW_WIN, NT, POTS, SET, Y, hash, litLevel } from './layout';
import { R } from './mat';
import { bed, bedZ, gardenSet, lounge, railing } from './props';

export const ATTIC_WIN = { y0: 29.7, y1: 31.9, w: 1.7 };
export const atticCount = (i: number) => (i === 0 ? 3 : i === 1 || i === 5 ? 2 : 0);
export const atticX = (L: number, n: number, k: number) => (L * (k + 0.5 + 0.15)) / (n + 0.3);

const wash = (y: number, reach: number, a: number, c: number) => (_x: number, yy: number) => c + (a - c) * Math.exp(-Math.max(0, yy - y) / reach);

/** Recessed attic window with joinery, architrave, sill and hood. */
function atticWindow(b: G, p: number, q: number, y0: number, y1: number, lvl: number, id: number) {
  if (!b.near) {
    glass(b, R.atticWin, p, q, y0, y1, 0.06, lvl, id); Bx(b, R.stoneTrim, p - 0.15, q + 0.15, y0 - 0.18, y0, 0, 0.25, 't');
    return;
  }
  const m = (p + q) / 2;
  b.shade({ ao: 0.7 }, () => reveal(b, R.stoneTrim, p, q, y0, y1, -0.4, 0));
  glass(b, R.atticWin, p, q, y0, y1, -0.4, lvl, id);
  Bx(b, R.joinery, m - 0.07, m + 0.07, y0, y1, -0.4, -0.28, '');
  Bx(b, R.joinery, p, q, y1 - 0.7, y1 - 0.62, -0.4, -0.32);
  for (const e of [p, q - 0.08]) Bx(b, R.joinery, e, e + 0.08, y0, y1, -0.4, -0.32, '');
  Bx(b, R.stoneTrim, p - 0.22, p, y0, y1, 0, 0.08, ''); Bx(b, R.stoneTrim, q, q + 0.22, y0, y1, 0, 0.08, '');
  sweep(b, R.stoneTrim, p - 0.3, q + 0.3, [[0, y1], [0.1, y1], [0.1, y1 + 0.2], [0.22, y1 + 0.26], [0.22, y1 + 0.36], [0, y1 + 0.4]], true);
  sweep(b, R.stoneTrim, p - 0.32, q + 0.32, [[0, y0 - 0.24], [0.16, y0 - 0.2], [0.24, y0 - 0.12], [0.24, y0], [0, y0 + 0.02]], true);
}
/** Wall with windows, whose strip below the sills carries run-off under each one. */
function atticWall(b: G, L: number, y0: number, y1: number, holes: [number, number][], h0: number, h1: number) {
  pierced(b, R.stone, 0, L, h0, y1, 0, holes, h0, h1);
  let x = 0;
  holes.forEach(([p, q], k) => {
    const m = (p + q) / 2, nx = holes[k + 1];
    const a = Math.max(x, m - 1.3), c = Math.min(nx ? (q + nx[0]) / 2 : L, m + 1.3);
    F(b, R.stone, x, a, y0, h0, 0);
    const uv = (u: number, v: number): Vec2 => [u - m + 8, v - h0 + 8.2];
    Q(b, R.apron, [[a, y0, 0], [c, y0, 0], [c, h0, 0], [a, h0, 0]], [0, 0, 1], [uv(a, y0), uv(c, y0), uv(c, h0), uv(a, h0)]);
    x = c;
  });
  F(b, R.stone, x, L, y0, h0, 0);
}
/** Small floodlight on a yoke, tilted toward the wall behind it. */
function fitting(b: G, x: number, y: number, z: number) {
  Bx(b, R.iron, x - 0.1, x + 0.1, y, y + 0.03, z - 0.08, z + 0.08, 'tk');
  for (const k of [-0.17, 0.15]) Bx(b, R.iron, x + k, x + k + 0.02, y, y + 0.16, z - 0.02, z + 0.02, 'tk');
  const w = 0.14, a = y + 0.08;
  // Front lip higher than the back, so the lens faces up and back.
  Q(b, R.iron, [[x - w, a, z + 0.1], [x + w, a, z + 0.1], [x + w, a + 0.16, z + 0.1], [x - w, a + 0.16, z + 0.1]], [0, 0, 1]);
  Q(b, R.iron, [[x - w, a, z - 0.1], [x + w, a, z - 0.1], [x + w, a + 0.07, z - 0.1], [x - w, a + 0.07, z - 0.1]], [0, 0, -1]);
  for (const k of [-w, w]) Q(b, R.iron, [[x + k, a, z - 0.1], [x + k, a, z + 0.1], [x + k, a + 0.16, z + 0.1], [x + k, a + 0.07, z - 0.1]], [k, 0, 0]);
  Q(b, R.lamp, [[x - w, a + 0.07, z - 0.1], [x + w, a + 0.07, z - 0.1], [x + w, a + 0.16, z + 0.1], [x - w, a + 0.16, z + 0.1]], [0, 1, 0]);
}

function attic(b: G) {
  const { y0, y1 } = AT, W = ATTIC_WIN;
  // Base storey under the attic, filling down to the deck.
  const low = ATTIC_LOW;
  mould(b, R.stoneTrim, low, [[0, y0 - 0.5], [0.25, y0 - 0.35], [0.45, y0 - 0.25], [0.45, y0], [0, y0]]);
  b.cap(R.pave, low, y0);
  eachEdge(low, (f, L, i) => on(b, f, () => b.shade({ glow: wash(H.deck, 1.6, 2.2, 0.2) }, () => {
    if (i !== 0) { F(b, R.stone, 0, L, H.deck, y0, 0); return; }
    const B = LOW_WIN, holes = B.xs.map((k) => [L / 2 + k - B.w / 2, L / 2 + k + B.w / 2] as [number, number]);
    if (b.near) atticWall(b, L, H.deck, y0, holes, B.y0, B.y1); else F(b, R.stone, 0, L, H.deck, y0, 0, 2);
    holes.forEach(([p, q], k) => atticWindow(b, p, q, B.y0, B.y1, litLevel(hash(k + 8), hash(k + 13)), 400 + k));
    if (b.near) {
      Bx(b, R.stoneTrim, 0, L, H.deck, H.deck + 0.6, 0, 0.12, 't');
      for (const k of [-1.8, 1.8]) fitting(b, L / 2 + k, H.deck, 0.9);
      for (const k of [0.8, (atticX(L, 3, 0) + atticX(L, 3, 1)) / 2, (atticX(L, 3, 1) + atticX(L, 3, 2)) / 2, L - 0.8]) fitting(b, k, y0, -0.6);
    }
  })));

  eachEdge(ATTIC, (f, L, i) => on(b, f, () => b.shade({ glow: wash(y0, 1.6, 2.2, 0.2) }, () => {
    const n = atticCount(i), top = y1 - 0.7;
    if (!n) { F(b, R.stone, 0, L, y0, top, 0); return; }
    const xs = Array.from({ length: n }, (_, k) => atticX(L, n, k)), holes = xs.map((x) => [x - W.w / 2, x + W.w / 2] as [number, number]);
    if (b.near) atticWall(b, L, y0, top, holes, W.y0, W.y1); else F(b, R.stone, 0, L, y0, top, 0, 2);
    holes.forEach(([p, q], k) => atticWindow(b, p, q, W.y0, W.y1, litLevel(hash(i * 5 + k + 6), hash(i * 7 + k + 21)), 410 + i * 4 + k));
    if (b.near) Bx(b, R.stoneTrim, 0, L, y0, y0 + 0.6, 0, 0.12, 't');
  })));
  const prof: Vec2[] = b.near
    ? [[0, y1 - 0.7], [0.1, y1 - 0.66], [0.1, y1 - 0.5], [0.3, y1 - 0.4], [0.5, y1 - 0.34], [0.55, y1 - 0.3], [0.55, y1 - 0.05], [0.5, y1], [0.1, y1 + 0.04], [0.1, y1 + 0.4], [-0.3, y1 + 0.4], [-0.3, y1]]
    : [[0, y1 - 0.7], [0.5, y1 - 0.35], [0.5, y1], [0.1, y1 + 0.05], [0.1, y1 + 0.4], [-0.3, y1 + 0.4], [-0.3, y1]];
  b.shade({ glow: 1.3 }, () => mould(b, R.stoneTrim, ATTIC, prof));
  b.cap(R.membrane, ATTIC, y1);
  eachEdge(ATTIC, (f, L, i) => { if (atticCount(i)) on(b, f, () => railing(b, R.iron, 0, L, y1 + 0.4, -0.1, 1.0, 0.22)); });
}

/** Paved strip between a mansard deck and the upper front. */
function strip(b: G, f: Fr, o: number, x0: number, x1: number) {
  on(b, f, () => {
    Hz(b, R.pave, x0, x1, o - 0.5, -9.9, Y.floor - 0.02);
    F(b, R.plinth, x0, x1, H.deck, Y.floor - 0.02, -9.95);
  });
}

/** Raised terrace block. The body's portico roof climbs to `meet`, just under its front edge. */
function terraceBlock(b: G, J: { x0: number; x1: number; front: number; back: number; meet: number }, y: number) {
  Bx(b, R.plinth, J.x0, J.x1, H.deck, y, J.back, J.front, 'f');
  F(b, R.stoneTrim, J.x0, J.x1, H.deck, y, J.front);
  Hz(b, R.pave, J.x0, J.x1, J.back, J.front, y);
  if (y - J.meet < 0.2) return;
  // Shallow seamed metal strip closing the last of the step.
  const z = J.front + 1.3, lo = J.meet - 0.25, l = Math.hypot(1.3, y - lo);
  Q(b, R.seam, [[J.x0, lo, z], [J.x1, lo, z], [J.x1, y, J.front], [J.x0, y, J.front]], [0, 1, 0], [[J.x0, 0], [J.x1, 0], [J.x1, l], [J.x0, l]]);
  F(b, R.plant, J.x0, J.x1, lo - 0.5, lo, z);
  for (const [x, k] of [[J.x0, -1], [J.x1, 1]] as const) Q(b, R.plant, [[x, lo - 0.5, J.front], [x, lo - 0.5, z], [x, lo, z], [x, y, J.front]], [k, 0, 0]);
}
function edge(b: G, J: { x0: number; x1: number; front: number }, y: number, seed: number, s = R.hedge) {
  Bx(b, R.stoneTrim, J.x0, J.x1, y, y + 0.45, J.front - 0.35, J.front, 'tk');
  if (b.near) Bx(b, R.stoneTrim, J.x0 - 0.05, J.x1 + 0.05, y + 0.45, y + 0.55, J.front - 0.4, J.front + 0.05, 'tbk');
  bed(b, J.x0 + 0.3, J.x1 - 0.3, J.front - 1.25, J.front - 0.45, y, 0.75, s, seed);
}

function terraces(b: G) {
  strip(b, eastF, SET.east, -44, 44); strip(b, swF, SET.sw, 0, SW_L); strip(b, nwF, SET.nw, 0, NW_L);

  // North: planted terrace from the portico roof back into the recess.
  on(b, northF, () => {
    const y = Y.floor - 0.03, J = JOIN.north;
    terraceBlock(b, J, y);
    edge(b, J, y, 31);
    for (const x of [J.x0, J.x1 - 0.35]) Bx(b, R.stoneTrim, x, x + 0.35, y, y + 0.45, -19, J.front - 0.35, 'tk');
    bedZ(b, J.x0 + 0.45, J.x0 + 1.2, -18.8, J.front - 1.35, y, 0.7, 34);
    bedZ(b, J.x1 - 1.2, J.x1 - 0.45, -17.6, J.front - 1.35, y, 0.7, 35);
    bedZ(b, NT.x1 - 0.8, NT.x1 - 0.15, NT.back + 0.6, NT.front - 0.6, y, 0.7, 32);
    bed(b, -8.4, -4.6, -19.4, -18.8, y, 0.5, R.bloom, 33);
    lounge(b, (NT.x0 + NT.x1) / 2 - 0.3, y, (NT.back + NT.front) / 2);
    lounge(b, -3.5, y, -16.6);
    lounge(b, 6.5, y, -16.6, 3);
    for (const [x, z] of POTS) Bx(b, R.planter, x - 0.5, x + 0.5, y, y + 0.5, z - 0.5, z + 0.5, 'tk');
  });
  // South: planted deck between the portico roof and the sign front.
  on(b, southF, () => {
    const y = Y.floor - 0.04, J = JOIN.south;
    terraceBlock(b, J, y);
    edge(b, J, y, 41, R.bloom);
    for (const x of [J.x0, J.x1 - 0.35]) Bx(b, R.stoneTrim, x, x + 0.35, y, y + 0.45, -19.5, J.front - 0.35, 'tk');
    bedZ(b, J.x0 + 0.45, J.x0 + 1.2, -19, J.front - 1.35, y, 0.7, 42);
    bedZ(b, J.x1 - 1.2, J.x1 - 0.45, -19, J.front - 1.35, y, 0.7, 43);
    gardenSet(b, -3.2, y, -17.2); gardenSet(b, 3.4, y, -17.0);
  });
}

export const POLE = westF.at(0.4, -12.4);
function flagpole(b: G) {
  const [x, z] = POLE, top = H.crown + 0.8;
  b.cylinder(R.post, x, Y.roof, z, b.lod === 2 ? 0.25 : 0.13, top - Y.roof, b.pick(8, 5, 3), { rTop: 0.07, top: false });
  if (b.near) { b.cylinder(R.white, x, Y.roof, z, 0.6, 1.0, 10); b.ellipsoid(R.gold, [x, top + 0.1, z], 0.14, 6, 4); }
  const L = 3.3, Hh = 2.2, n = b.pick(10, 4, 1);
  const at = (u: number, v: number): [number, number, number] => [x + 0.35 * u + 0.22 * Math.sin(u * 7 + v * 1.5) * u, top - 0.2 - Hh * (1 - v) - 0.5 * u * u, z + L * u];
  for (const flip of [false, true]) b.grid(R.flag, n, b.near ? 4 : 1, at, { size: [1, 1], flip });
}

export function lower(b: G) {
  attic(b);
  terraces(b);
  flagpole(b);
}
