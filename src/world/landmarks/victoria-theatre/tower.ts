// Clock tower: banded shaft, four dials, open belfry and the copper cupola.
import type { Vec2, Vec3 } from '../_kit/kit';
import { arc, band, blk, dentils, disc, face, fillFlat, fillPane, key, mould, rake, rect, slab, wall, type B, type Hole } from './geom';
import { BELFRY, BUTTRESS, CLOCK_R, CLOCK_Y, CORNICE, DOME, SHAFT, TH, TOP, TZ } from './layout';
import { S } from './look';

const each = (b: B, d: number, fn: () => void) => {
  for (let i = 0; i < 4; i++) b.at(0, 0, TZ, i * Math.PI / 2, () => { b.translate(0, 0, d); fn(); });
};
const ALL: [boolean, boolean] = [true, true];

function shaftFace(b: B) {
  const y0 = CORNICE - 0.5, wy0 = BUTTRESS - 1.4, wy1 = BUTTRESS + 1.0;
  const holes: Hole[] = [{ x0: -0.45, x1: 0.45, y0: wy0, y1: wy1, d: 0.3, reveal: S.white, fill: (z) => {
    fillPane(b, S.win, -0.45, wy0, 0.45, wy1 - 0.6)(z, [[-0.45, wy0], [0.45, wy0], [0.45, wy1 - 0.6], [-0.45, wy1 - 0.6]]);
    fillFlat(b, S.shutter)(z, [[-0.45, wy1 - 0.6], [0.45, wy1 - 0.6], [0.45, wy1], [-0.45, wy1]]);
  } }];
  const slit = 33.6;
  if (b.lod < 2) {
    wall(b, S.shaft, -TH, TH, y0, slit - 1, holes);
    wall(b, S.shaft, -TH, TH, slit - 1, SHAFT, [{ x0: -0.12, x1: 0.12, y0: slit - 0.6, y1: slit + 0.6, d: 0.2, fill: fillFlat(b, S.recess) }]);
    blk(b, S.white, -0.65, wy0 - 0.2, 0.65, wy0, 0, 0.2);
    for (const k of [-1, 1]) blk(b, S.white, k * 0.55 - 0.1, wy0, k * 0.55 + 0.1, wy1, 0, 0.1, 'b');
    key(b, S.white, 0, wy1, wy1 + 0.8, 0.9, 0, 0.15);
  } else wall(b, S.shaft, -TH, TH, y0, SHAFT, holes);

  // Dial
  const n = b.pick(32, 16, 10);
  disc(b, S.clock, 0, CLOCK_Y, CLOCK_R, 0.08, n);
  band(b, S.white, 0, CLOCK_Y, CLOCK_R, CLOCK_R + 0.28, 0, 0.16, n, Math.PI * 2, 0);
  if (b.lod < 2) key(b, S.white, 0, CLOCK_Y - CLOCK_R - 0.7, CLOCK_Y - CLOCK_R + 0.02, 0.6, 0, 0.24);

  // Cornice that arches over the dial
  const c = SHAFT - 0.7, hw = 2.3, lift = 0.95;
  const prof: Vec2[] = b.near
    ? [[0, 0], [0.2, 0.05], [0.25, 0.3], [0.75, 0.38], [0.75, 0.62], [0.9, 0.75], [0.9, 0.9], [-0.8, 0.9]]
    : [[0, 0], [0.8, 0.4], [0.85, 0.9], [-0.8, 0.9]];
  const up = prof.map(([o, y]): Vec2 => [o, y + c]);
  mould(b, S.white, -TH, -hw, up, [true, false]);
  mould(b, S.white, hw, TH, up, [false, true]);
  const m = b.pick(12, 6, 4);
  const path: Vec2[] = Array.from({ length: m + 1 }, (_, i) => { const t = i / m; return [-hw + 2 * hw * t, c + lift * Math.sin(Math.PI * t)]; });
  rake(b, S.white, path, prof);
  slab(b, S.white, path, -0.3, 0.3);
  if (b.lod < 2) {
    key(b, S.white, 0, CLOCK_Y + CLOCK_R - 0.02, c + lift + 0.3, 0.6, 0, 0.3);
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = k * (2.75 + i * 0.5);
      blk(b, S.white, x - 0.13, c - 1.3, x + 0.13, c + 0.05, 0, 0.3, 't');
      if (b.near) blk(b, S.small, x - 0.16, c - 0.4, x + 0.16, c + 0.05, 0.3, 0.6, 't');
    }
  }
  // Corner buttress
  for (const k of [-1, 1]) {
    const x = k * (TH - 0.35);
    blk(b, S.white, x - 0.45, y0, x + 0.45, BUTTRESS, 0, 0.4, 'b');
    if (b.lod < 2) {
      blk(b, S.white, x - 0.6, BUTTRESS, x + 0.6, BUTTRESS + 0.35, 0, 0.6);
      slab(b, S.white, [[x - 0.4, BUTTRESS + 0.35], [x + 0.4, BUTTRESS + 0.35], [x - k * 0.3, BUTTRESS + 1.5], [x - k * 0.45, BUTTRESS + 1.5]], 0, 0.3);
    }
  }
}

const BW = 3.55, OPEN = 1.95, SPRING = BELFRY - 1.75;

function belfryFace(b: B) {
  const y0 = SHAFT + 0.15, y1 = y0 + 0.7, top = BELFRY - 0.7, rise = 0.75;
  // Piers
  for (const k of [-1, 1]) {
    const a = k < 0 ? -BW : OPEN, c = k < 0 ? -OPEN : BW;
    rect(b, S.white, a, y0, c, top);
    if (b.lod < 2) {
      const mid = (a + c) / 2;
      blk(b, S.white, a, y0, c, y1, 0, 0.2, 'b');
      for (let i = 0; i < 4; i++) {
        if (!b.near && i % 2) continue;
        const y = y1 + 0.35 + i * 0.7;
        blk(b, S.small, a + 0.12, y, mid - 0.12, y + 0.38, 0, 0.12);
        blk(b, S.small, mid + 0.12, y, c - 0.12, y + 0.38, 0, 0.12);
      }
    }
  }
  // Arched head
  const n = b.pick(12, 6, 4), head = arc(0, SPRING, OPEN, n, Math.PI, 0, rise), D = 0.8;
  for (let i = 0; i < n; i++) {
    const p = head[i], q = head[i + 1];
    face(b, S.white, [[p[0], p[1], 0], [q[0], q[1], 0], [q[0], top, 0], [p[0], top, 0]], [0, 0, 1]);
    face(b, S.inner, [[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], -D], [p[0], p[1], -D]], [0, -1, 0]);
  }
  for (const k of [-1, 1]) face(b, S.inner, [[k * OPEN, y0, 0], [k * OPEN, SPRING, 0], [k * OPEN, SPRING, -D], [k * OPEN, y0, -D]], [-k, 0, 0]);
  b.box(S.white, [-OPEN, y0, -D], [OPEN, y1, 0.1]);
  if (b.near) rake(b, S.small, head, [[0, 0], [0.12, 0.02], [0.12, 0.25], [0, 0.28]]);
  // Dark core behind the openings
  b.shade({ glow: 1.6 }, () => face(b, S.recess, [[-OPEN, y1, -1.6], [OPEN, y1, -1.6], ...[...head].reverse().map(([x, y]): Vec3 => [x, y, -1.6])], [0, 0, 1]));
  // Three banded colonnettes
  for (const x of [-1.0, 0, 1.0]) {
    const h = SPRING + rise * Math.sqrt(1 - (x / OPEN) ** 2) - y1 + 0.05, r = 0.2;
    if (b.lod === 2) { rect(b, S.white, x - r, y1, x + r, y1 + h, -0.3); continue; }
    const prof: Vec2[] = [];
    const seg = 4;
    for (let i = 0; i < seg; i++) {
      const a = (i * h) / seg, s = h / seg;
      if (b.near) prof.push([r, a], [r, a + s * 0.25], [r * 1.4, a + s * 0.27], [r * 1.4, a + s * 0.75], [r, a + s * 0.77]);
      else prof.push([r * 1.35, a], [r, a + s * 0.6]);
    }
    prof.push([r, h]);
    b.lathe(S.white, prof, x, y1, -0.4, b.pick(8, 5));
  }
  // Entablature
  const prof: Vec2[] = b.near
    ? [[-D, top], [0.15, top], [0.15, top + 0.25], [0.5, top + 0.35], [0.55, BELFRY], [-BW + 0.1, BELFRY]]
    : [[-D, top], [0.15, top], [0.5, top + 0.35], [0.5, BELFRY], [-BW + 0.1, BELFRY]];
  mould(b, S.white, -BW, BW, prof, ALL);
  dentils(b, -BW, BW, top + 0.33, 0.15, 0.4, 0.14, 0.12, 0.28);
}

export function tower(b: B) {
  each(b, TH, () => shaftFace(b));
  b.cap(S.white, [[-TH, TZ - TH], [TH, TZ - TH], [TH, TZ + TH], [-TH, TZ + TH]], SHAFT + 0.15);
  each(b, BW, () => belfryFace(b));
  // Corner buttress returns
  if (b.lod < 2) for (const i of [-1, 1]) for (const j of [-1, 1]) b.block(S.white, i * (TH + 0.05), CORNICE - 0.5, TZ + j * (TH + 0.05), 0.7, BUTTRESS - CORNICE + 0.5, 0.7);

  // Drum
  const R = 2.75, seg = b.pick(24, 12, 8);
  b.lathe(S.white, b.lod < 2
    ? [[R + 0.2, 0], [R + 0.2, 0.3], [R, 0.35], [R, DOME - BELFRY - 0.5], [R + 0.3, DOME - BELFRY - 0.2], [R + 0.35, DOME - BELFRY], [R - 0.2, DOME - BELFRY]]
    : [[R, 0], [R + 0.25, DOME - BELFRY]], 0, BELFRY, TZ, seg);
  if (b.lod < 2) for (let i = 0; i < 12; i++) b.at(0, 0, TZ, (i / 12) * Math.PI * 2, () => {
    blk(b, S.small, -0.2, BELFRY + 0.3, 0.2, DOME - 0.45, R - 0.1, R + 0.2, '!');
    if (b.near) blk(b, S.small, -0.26, DOME - 0.75, 0.26, DOME - 0.4, R, R + 0.3);
  });

  // Cupola
  const r0 = 2.8, H = TOP - DOME - 0.6, m = b.pick(10, 6, 4);
  const prof: Vec2[] = Array.from({ length: m + 1 }, (_, i) => {
    const t = i / m, a = t * Math.PI / 2;
    return [Math.max(0.2, r0 * Math.cos(a) ** 1.15), H * Math.sin(a) ** 1.1];
  });
  b.lathe(S.copper, prof, 0, DOME, TZ, seg);
  const ribs = b.pick(16, 12, 0);
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    b.tube(S.copper, prof.map(([r, y]): Vec3 => [Math.cos(a) * (r + 0.03), DOME + y, TZ + Math.sin(a) * (r + 0.03)]), 0.09, { radial: 3 });
  }
  b.lathe(S.copper, [[0.35, -0.1], [0.3, 0.08], [0.15, 0.16], [0.26, 0.32], [0.12, 0.48], [0, 0.6]], 0, DOME + H, TZ, b.pick(10, 6, 4));
}
