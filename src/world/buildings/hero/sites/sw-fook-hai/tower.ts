// Tower: four wings around a notched core, lifted on pilotis. Ribbon windows below, paired punched windows above.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import { M, office, paint, TDARK, TGREY, TWHITE } from './look';
import { acFar, hash } from './parts';
import { DECK, edges, fr, grow, NRIB, NT, ring, T0, TC, TOP, TOWER, TOWER_BOX, TS, TTOP } from './plan';

const F = edges(TOWER);
const SILL = 2.2, REC = 0.4;

const tone = (n: number): [HeroSurface, HeroSurface, Hex] =>
  n === 0 ? [M.tdark, M.tdc, TDARK] : n < NRIB && n % 2 === 1 ? [M.tgrey, M.tgc, TGREY] : [M.twhite, M.tc, TWHITE];

function win(i: number, n: number, r: number, bars: number, rec: [number, number]): HeroWindow {
  const q = hash(i, n, r), on = hash(i, n, 50 + (r >> 1)) < 0.13;
  return office(500 + i * 100 + n * 5 + r, on ? 0.5 + 0.3 * q : 0, {
    kelvin: q < 0.7 ? 5200 : 3600, blind: q < 0.35 ? +(0.2 + q).toFixed(1) : 0, bars: [bars, 1], frameColor: '#5a5e64',
    grade: { gain: 0.65, steady: 0.5, bar: 0.07, recess: rec },
  });
}

/** Spandrel of one floor, with a chamfered drip edge on the faces seen from the route. */
function band(k: Kit, f: HeroFrame, sp: HeroSurface, pl: HeroSurface, y: number, y0: number, seen: boolean) {
  if (!seen) { k.use(sp); k.run(f, 0, y, f.len, y0, 0, 5.5); return; }
  k.use(sp); k.run(f, 0, y + 0.25, f.len, y0, 0, 5.5);
  k.use(pl); k.quad(k.p(f, 0, y, -0.2), k.p(f, f.len, y, -0.2), k.p(f, f.len, y + 0.25, 0), k.p(f, 0, y + 0.25, 0));
}

function face(k: Kit, f: HeroFrame, i: number) {
  const L = f.len, kind = i % 6, seen = i < 6 || i >= 17;
  for (let n = 0; n < NT; n++) {
    const y = T0 + n * TS, [sp, pl] = tone(n), y0 = y + SILL, y1 = y + TS;
    if (kind === 5) { k.use(pl); k.rect(f, 0, y, L, y1); continue; }
    if (kind === 1 || kind === 3) {
      // One small window per floor in the cheeks of each notch.
      const c = L / 2, h: Hole = [c - 0.6, y0, c + 0.6, y1 - 0.2];
      k.use(pl); k.wall(f, 0, y, L, y1, 0, [h]); k.reveal(f, ...h, -0.2, 0);
      k.pane(f, ...h, -0.2, win(i, n, 0, 1, [0.2, 0.2]));
      continue;
    }
    if (n < NRIB || kind === 2) {
      band(k, f, sp, pl, y, y0, seen);
      k.use(pl); k.reveal(f, 0, y0, L, y1, -REC, 0);
      const rooms = Math.max(1, Math.round(L / 3.7)), w = L / rooms;
      for (let r = 0; r < rooms; r++) {
        k.pane(f, r * w, y0, (r + 1) * w, y1, -REC, win(i, n, r, 3, [0, REC]));
        if (kind !== 2 && hash(i, n, r + 20) < (seen ? 0.4 : 0.12)) acFar(k, f, (r + 0.5) * w, y0 - 0.75, 0);
      }
      if (seen) { k.use(M.mullL); for (let r = 1; r < rooms; r++) k.box(f, r * w - 0.06, y0, -REC, r * w + 0.06, y1, -REC + 0.1, 13); }
    } else {
      band(k, f, sp, pl, y, y0, seen);
      const bays = Math.max(2, Math.round(L / 2.75)), w = L / bays, holes: Hole[] = [];
      for (let r = 0; r < bays; r++) {
        const c = (r + 0.5) * w, hw = (r % 2 ? 0.4 : 0.22) * w;
        holes.push([c - hw, y0, c + hw, y1 - 0.1]);
      }
      k.use(pl); k.wall(f, 0, y0, L, y1, 0, holes);
      holes.forEach((h, r) => {
        k.use(pl); k.reveal(f, ...h, -0.3, 0);
        k.pane(f, ...h, -0.3, win(i, n, r, r % 2 ? 2 : 1, [0.3, 0.3]));
        if (hash(i, n, r + 20) < (seen ? 0.22 : 0.1)) acFar(k, f, (h[0] + h[2]) / 2, y0 - 0.75, 0);
      });
    }
  }
  k.use(M.tc); k.rect(f, 0, TTOP, L, TTOP + 1.2);
}

function coarse(k: Kit, f: HeroFrame, i: number) {
  const L = f.len, kind = i % 6, mid = T0 + NRIB * TS;
  if (kind === 5 || (k.far && kind % 2)) { k.use(M.tc); k.rect(f, 0, T0, L, TTOP + 1.2); return; }
  const base = { room: 'office' as const, tint: '#3a4048' as Hex, lit: 0.6, kelvin: 5000, litShare: 0.12, reflect: 0.45, grade: { gain: 0.65 } };
  const sh = +(SILL / TS).toFixed(2);
  k.use(M.tdc); k.rect(f, 0, T0, L, T0 + SILL);
  k.pane(f, 0, T0 + SILL, L, T0 + TS, 0, { ...base, cell: [3.7, TS - SILL] });
  k.pane(f, 0, T0 + TS, L, mid, 0, { ...base, cell: [3.7, TS], frame: [kind === 1 || kind === 3 ? 0.7 : 0, sh], frameColor: '#b8b6b2' });
  k.pane(f, 0, mid, L, TTOP, 0, { ...base, cell: [3.7, TS], frame: [0.4, sh], frameColor: TWHITE });
  k.use(M.tc); k.rect(f, 0, TTOP, L, TTOP + 1.2);
}

export function tower(k: Kit) {
  F.forEach((f, i) => (k.near ? face(k, f, i) : coarse(k, f, i)));
  const [u, v] = TC, g = fr(u - 20, v + 20, u + 20, v + 20); // s = u - u0 + 20, d = v - v0 - 20
  const B = (u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, sides = 31) => k.box(g, u0 - u + 20, h0, v0 - v - 20, u1 - u + 20, h1, v1 - v - 20, sides);
  const y = k.near ? DECK : TOP;
  // Pilotis and the glazed lift hall under the tower.
  k.use(M.tdc); k.cap(TOWER, T0, true);
  k.use(M.tc);
  for (const a of [-12, -4.5, 4.5, 12]) for (const b of [-11.5, 11.5]) B(u + a - 0.5, v + b - 0.5, u + a + 0.5, v + b + 0.5, y, T0, 15);
  for (const a of [-12.5, 12.5]) for (const b of [-5, 5]) B(u + a - 0.5, v + b - 0.5, u + a + 0.5, v + b + 0.5, y, T0, 15);
  const hall = edges(ring([[u - 7, v + 8], [u + 7, v + 8], [u + 7, v - 8], [u - 7, v - 8]]));
  hall.forEach((f, i) => k.pane(f, 0, y, f.len, T0, 0, office(900 + i, 0.3, { room: 'lobby', cell: [3.5, T0 - y], litShare: 0.5, bars: [2, 1], grade: { gain: 0.5 } })));
  // Roof, lift overrun and cooling plant.
  k.use(M.roof); k.cap(k.far ? TOWER_BOX : grow(TOWER, -0.01), TTOP + 1.2);
  k.use(M.tc); B(u - 5, v - 6, u + 5, v + 6, TTOP + 1.2, TTOP + 4.6);
  if (k.far) return;
  k.use(paint('#9c9e9e', { wear: 0.5 }));
  for (const [a, b] of [[-10, 7], [7, 7], [-10, -10], [7, -10]]) B(u + a, v + b, u + a + 3, v + b + 3, TTOP + 1.2, TTOP + 3.2);
}
