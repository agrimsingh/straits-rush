// 80-81 Boat Quay: the four-storey Heritage Collection block.
import { orient } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { shop } from './ground';
import { shift } from './kit';
import type { Hole, Kit } from './kit';
import type { Lot } from './lot';
import { C, cladding, M, paint, plaster, S } from './look';
import { ac, awning, balustrade, facade, monogram, pipe, room, shrub } from './parts';
import type { Win } from './parts';

const H = 16.4, TOP = 3.6, FAS = 4.2;
const cream = plaster('#e2dfd6', 0.25), side = plaster(C.charcoal, 0.3), frame = cladding(C.frame, 0.4), maroon = paint(C.maroon, { rough: 0.45, metal: 0.2 });

/** Elevation with three paired ribbon windows inside a dark surround. */
function elevation(k: Kit, f: HeroFrame, y0: number, lit: number[], label: string) {
  const w = f.len, bays: Hole[][] = [0, 1, 2].map((i) => { const y = 5.3 + i * 3.75; return [[0.9, y, w / 2 - 0.5, y + 2.0], [w / 2 + 0.5, y, w - 0.9, y + 2.0]]; });
  const wins: [Hole, Win][] = [];
  bays.forEach((row, i) => row.forEach((o, j) => {
    const half = (o[0] + o[2]) / 2;
    [[o[0], half], [half, o[2]]].forEach(([a, b], q) => {
      const on = lit.includes(i * 4 + j * 2 + q);
      wins.push([[a, o[1], b, o[3]], { cols: 4, transom: 0.5, frame: maroon, depth: 0.2, sill: null, win: room(on ? 0.55 + 0.1 * q : 0, { room: 'hotel', kelvin: 2800 + q * 400, blind: 0.45 + ((i + j + q) % 3) * 0.2 }) }]);
    });
  }));
  facade(k, f, 0, y0, w, H, cream, wins);
  k.use(frame);
  for (const s of [0, w - 0.3]) k.box(f, s, y0 < 0 ? 0 : y0, 0, s + 0.3, H + 0.15, 0.3, 61);
  k.box(f, 0, H - 0.1, 0, w, H + 0.15, 0.3, 61);
  for (const [a, b] of bays) {
    const y = a[1], t = a[3];
    if (k.far) { k.rect(f, a[0] - 0.15, y - 0.15, b[2] + 0.15, y, 0.05); k.rect(f, a[0] - 0.15, t, b[2] + 0.15, t + 0.15, 0.05); continue; }
    k.box(f, a[0] - 0.15, y - 0.15, 0, b[2] + 0.15, y, 0.32, 61); k.box(f, a[0] - 0.15, t, 0, b[2] + 0.15, t + 0.15, 0.32, 61);
    k.box(f, a[0] - 0.15, y, 0, a[0], t, 0.32, 13); k.box(f, b[2], y, 0, b[2] + 0.15, t, 0.32, 13);
  }
  if (!k.far) { const lw = Math.min(w - 2, label.length * 0.3); k.sign(f, w / 2 - lw / 2, 7.95, w / 2 + lw / 2, 8.4, 0.04, label, '#3a3a3c', 1.0); }
  // Roof railing.
  if (k.near) {
    k.use(M.dark);
    k.box(f, 0.1, H + 0.75, -0.2, w - 0.1, H + 0.8, -0.15, 51);
    for (let s = 0.2; s < w; s += 1.5) k.box(f, s, H, -0.2, s + 0.05, H + 0.8, -0.15, 13);
  }
}

export function block(k: Kit, L: Lot, split: number) {
  const f = L.f, w = L.w, D = Math.min(L.depthL, L.depthR);
  const g = { top: TOP, fascia: FAS, recess: 2.3, depth: 8, pier: plaster('#ddd9d1', 0.3), floor: '#8e8a84' };
  shop(k, f, 0, split, { ...g, kind: 'cafe', name: 'Mellow', bg: '#1e1e20', fg: '#f4f0e8', font: 'serif', wall: '#a88a76', glow: '#ffd6a4', kelvin: 3400, front: 'glass', frame: '#1e1e20', awn: '#2a2a2d', reach: 2.7, seat: '#56604a', seed: 80, terrace: true });
  shop(k, f, split, w, { ...g, kind: 'tzechar', name: 'GEORGE TOWN TZE CHAR', bg: '#f2efe6', fg: '#fff0d8', font: 'condensed', wall: '#d6cebc', glow: '#ffe2bc', kelvin: 4000, level: 0.85, live: true, front: 'open', frame: '#3a3a3c', awn: '#68424a', floor: '#9a6a54', seat: '#8a5a3a', seed: 81, terrace: true });
  elevation(k, f, FAS, [1, 6, 11], 'HERITAGE COLLECTION');
  elevation(k, L.rear, -0.3, [2, 8], 'HERITAGE COLLECTION ON BOAT QUAY');
  // Rear entrance.
  const r = L.rear;
  awning(k, r, 0.4, r.len - 0.4, 4.4, 3.6, 1.6, '#d8682a', { stripe: '#f0e4d0', val: 0.3 });
  if (!k.far) {
    for (const [a, b] of [[1.0, r.len / 2 - 0.6], [r.len / 2 + 0.6, r.len - 1.0]]) k.pane(r, a, 0.1, b, 3.2, 0.05, { room: 'lobby', lit: 0.7, kelvin: 3000, seed: 800 + a, bars: [3, 1] });
    k.spill(k.p(r, r.len / 2, 3.2, 1.8), '#ffc890', 1.2, 8);
  }
  // Side walls.
  k.use(side); k.rect(L.left, 0, -0.3, L.left.len, H);
  // Recessed light well in the middle of the north wall.
  const R = L.right, a = L.onR(10.5), b = L.onR(17.5), well = 2.4, y0 = 6;
  const inset = plaster('#d6d2ca', 0.35);
  k.use(side); k.rect(R, 0, -0.3, a, H); k.rect(R, b, -0.3, R.len, H); k.rect(R, a, -0.3, b, y0);
  k.side(R, a, -well, 0, y0, H, 1);
  k.use(M.deck); k.floor(R, a, -well, b, 0, y0);
  const W = shift(R, 0, -well), wins: [Hole, Win][] = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const s = a + 0.7 + j * 3.6, y = 9.4 + i * 3.4; wins.push([[s, y, s + 2.0, y + 1.9], { cols: 4, transom: 0.45, frame: maroon, sill: null, win: room(i === 1 && j === 0 ? 0.5 : 0, { room: 'hotel' }) }]); }
  facade(k, W, a, y0, b, H, inset, wins);
  if (!k.far) {
    k.use(frame); k.box(W, a + 3.2, y0, 0, a + 3.8, H, 0.5, 61);
    // Balconies across the well.
    for (const y of [9.4, 12.8]) { k.use(frame); k.box(W, a, y - 0.15, 0, b, y, 1.1, 49); balustrade(k, W, a, b, y, 1.0, 1.05, M.dark, 0.3); }
  }
  const Q = (s: number, d: number): Vec2 => [R.o[0] + R.t[0] * s + R.n[0] * d, R.o[1] + R.t[1] * s + R.n[1] * d];
  facade(k, frameOn(Q(b, -well), Q(b, 0)), 0, y0, well, H, side, [10.4, 13.8].map((y): [Hole, Win] => [[1.3, y, 2.0, y + 0.8], { cols: 1, frame: maroon, sill: null, depth: 0.1, win: room(0, { room: 'hotel' }) }]));
  for (let i = 0; i < 4; i++) { ac(k, R, b + 1.5 + i * 1.1, 6.2); if (i % 2) ac(k, R, b + 1.5 + i * 1.1, 7.0); }
  pipe(k, R, b + 0.6, 5.5, H, paint('#6a6664'));
  // Coping and movement joints on the long wall facing the approach.
  if (!k.far) {
    k.use(frame); k.box(R, 0, H - 0.15, 0, a, H + 0.1, 0.08, 61); k.box(R, b, H - 0.15, 0, R.len, H + 0.1, 0.08, 61);
    k.use(plaster('#3e383a', 0.3)); for (const s of [L.onR(8.4), L.onR(23)]) k.rect(R, s, 7, s + 0.06, H - 0.15, 0.01);
  }
  const sc = L.onR(4.0);
  monogram(k, R, sc, 13.3, 2.1, 1.8);
  if (!k.far) {
    k.sign(R, sc - 1.8, 12.5, sc + 1.8, 13.1, 0.06, 'HERITAGE', '#f6ecd8', 2.2);
    k.sign(R, sc - 2.2, 11.8, sc + 2.2, 12.4, 0.06, 'COLLECTION', '#f6ecd8', 2.2);
    k.sign(R, sc - 1.5, 11.2, sc + 1.5, 11.6, 0.06, 'APARTHOTEL', '#f6ecd8', 2.0, 'serif');
  }
  // Rooftop.
  k.use(M.deck); k.cap(orient([Q(0, 0), Q(a, 0), Q(a, -well), Q(b, -well), Q(b, 0), Q(R.len, 0), [L.left.o[0], L.left.o[1]]]), H);
  const v0 = 3, v1 = 13, s0 = 1.8, s1 = w - 3.1, ph = H + 2.5;
  k.use(S('spandrel', '#34363a', { rough: 0.15 }));
  k.box(f, s0, H, -v1, s1, ph, -v0, 15);
  k.use(frame);
  k.box(f, s0 - 0.6, ph, -v1 - 0.6, s1 + 0.6, ph + 0.2, -v0 + 0.6, 63);
  if (!k.far) {
    for (let s = s0; s <= s1 + 0.01; s += (s1 - s0) / 4) k.box(f, s - 0.08, H, -v0, s + 0.08, ph, -v0 + 0.5, 13);
    k.pane(f, s0 + 0.5, H + 0.3, s1 - 0.5, ph - 0.3, -v0 + 0.03, { room: 'restaurant', lit: 0.45, kelvin: 2700, seed: 811, bars: [5, 1], reflect: 0.55 });
  }
  k.use(side); k.box(f, 1.2, H, -(D - 1.5), 6, H + 2.8, -(D - 7), 31);
  k.use(S('spandrel', '#5a6a70', { rough: 0.1 })); k.box(f, s0 + 0.6, ph + 0.2, -v1 + 0.8, s1 - 0.6, ph + 0.35, -v0 - 0.8, 29);
  if (k.near) {
    k.use(M.dark);
    for (const R2 of [L.left, shift(R, 0, 0, a), shift(R, b)]) { k.box(R2, 0.2, H + 0.75, -0.2, R2.len - 0.2, H + 0.8, -0.15, 60); for (let s = 0.3; s < R2.len; s += 2) k.box(R2, s, H, -0.2, s + 0.05, H + 0.8, -0.15, 15); }
    k.use(frame); for (let v = v0 + 1.5; v < v1; v += 1.7) for (const s of [s0 - 0.06, s1]) k.box(f, s, H, -v - 0.06, s + 0.06, ph, -v + 0.06, 15);
  }
  if (!k.far) {
    k.use(paint('#3a3634')); k.box(f, 0.4, H, -1.0, w - 0.4, H + 0.45, -0.5, 31);
    for (let s = 1; s < w - 0.8; s += k.near ? 0.9 : 2.5) shrub(k, f, s, H + 0.35, -0.75, 0.4);
    for (let i = 0; i < 4; i++) { k.use(paint('#b8b8b4')); k.box(f, 7 + (i % 2) * 1.4, H, -(D - 3 - (i >> 1) * 2), 8 + (i % 2) * 1.4, H + 0.9, -(D - 4 - (i >> 1) * 2), 31); }
  }
}
