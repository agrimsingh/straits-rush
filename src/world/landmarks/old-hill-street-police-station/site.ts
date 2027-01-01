// Roof, atrium skylight, flag mast, rear porch and the forecourt.
import type { Vec2, Vec3 } from '../_kit/kit';
import { inFace } from './facade';
import { bx, quadUv, type G } from './geo';
import { M } from './look';
import { ATRIUM, BED_H, BEDS, CENTRE, COURT, COURT_Y, DECK, hash, MAST, OUTLINE, PORCH, TOP } from './plan';

const block = (b: G, m: typeof M.deck, x: number, z: number, w: number, h: number, d: number, y = DECK) =>
  bx(b, m, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, 'fklrt');

function skylight(b: G) {
  const { x0, x1, z0, z1 } = ATRIUM, y = DECK + 0.6, rise = 1.6, cx = (x0 + x1) / 2;
  bx(b, M.concrete, x0 - 0.4, x1 + 0.4, DECK, y, z0 - 0.4, z1 + 0.4, 'fklr');
  const n = b.pick(6, 2, 2);
  const P = (i: number, z: number): Vec3 => { const t = i / n; return [x0 + (x1 - x0) * t, y + rise * (1 - Math.abs(2 * t - 1) ** 1.5), z]; };
  for (let i = 0; i < n; i++) {
    const a = P(i, z1), c = P(i + 1, z1), d = P(i + 1, z0), e = P(i, z0);
    quadUv(b, M.skylight, [a, c, d, e], [a, c, d, e].map((p) => [p[0] - x0, p[2] - z0] as [number, number]));
  }
  const arcPts = (z: number) => Array.from({ length: n + 1 }, (_, i) => P(i, z));
  b.poly(M.skylight, arcPts(z1)); b.poly(M.skylight, arcPts(z0).reverse());
  if (b.lod > 0) return;
  for (let z = z0; z <= z1 + 0.1; z += (z1 - z0) / 8) for (let i = 0; i < n; i++) {
    const a = P(i, z), c = P(i + 1, z);
    b.beam(M.steel, [a[0], a[1] + 0.08, z], [c[0], c[1] + 0.08, z], 0.18, 0.2);
  }
  b.beam(M.steel, [cx, y + rise + 0.1, z0], [cx, y + rise + 0.1, z1], 0.3, 0.25);
}

export function roof(b: G) {
  const { x0, x1, z0, z1 } = ATRIUM;
  if (b.lod === 2) {
    b.cap(M.deck, OUTLINE, TOP - 0.2);
    b.at(0, 0.6, 0, 0, () => skylight(b));
    return;
  }
  const hole: Vec2[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  b.cap(M.deck, OUTLINE, DECK, false, [COURT, hole]);
  skylight(b);
  b.cap(M.pave, COURT, COURT_Y);

  // Lift and stair overruns, plant enclosures and the vent stacks seen above the parapet.
  for (const [x, z, w, d] of [[-30, 44, 5, 4], [5, 20, 5, 6], [5, -20, 5, 6], [44, -10, 4, 5], [24, 5.6, 8, 4], [24, -45.5, 10, 5]]) {
    block(b, M.concrete, x, z, w, 2.6, d);
    if (b.lod === 0) bx(b, M.plantTop, x - w / 2 - 0.2, x + w / 2 + 0.2, DECK + 2.6, DECK + 2.85, z - d / 2 - 0.2, z + d / 2 + 0.2, 'fklrtb');
  }
  for (const [x, z, w, d] of [[-12, 44.5, 10, 4], [44, -32, 4, 10], [5, -38, 5, 8], [5, 0, 5, 8]]) {
    block(b, M.plant, x, z, w, 2.0, d);
    if (b.lod === 0) for (let i = -1; i <= 1; i++) {
      const o = (i * Math.max(w, d)) / 3.2;
      b.cylinder(M.plantTop, w > d ? x + o : x, DECK + 2.0, w > d ? z : z + o, 1.0, 0.5, 10);
    }
  }
  const stacks: [number, number][] = [[-46, 42], [-46, 45], [-46, 48], [-40, 47.5], [46.5, -46], [46.5, -40], [46.5, -22], [46.5, 0], [46.5, 8], [10, 47.5]];
  for (const [x, z] of stacks) block(b, M.concrete, x, z, 0.7, 3.0, 0.5);
  if (b.lod === 0) {
    for (const [x, z] of [[-47.5, 44], [47.5, -25], [47.5, 4]]) b.cylinder(M.steel, x, DECK, z, 0.06, 4.5, 4, { top: false });
    // Ducts
    bx(b, M.plantTop, -27.5, -17, DECK + 0.4, DECK + 1.1, 43.8, 44.6, 'fktb');
    bx(b, M.plantTop, 4.6, 5.4, DECK + 0.4, DECK + 1.1, -17, -4, 'lrtb');
    bx(b, M.plantTop, 43.6, 44.4, DECK + 0.4, DECK + 1.1, -27, -12.5, 'lrtb');
    b.detail('high', (d) => {
      for (let i = 0; i < 10; i++) block(d, M.plant, -44 + i * 1.3 + (i > 4 ? 30 : 0), 40.5 + hash(i), 1.0, 1.1, 0.8);
      for (let i = 0; i < 8; i++) block(d, M.plant, 41, -24 + i * 1.4, 0.8, 1.1, 1.0);
    });
  }
}

export function mast(b: G) {
  const x = CENTRE.len / 2, z = -2.5;
  inFace(b, CENTRE, () => {
    b.cylinder(M.steel, x, DECK, z, 0.12, MAST - DECK, b.pick(8, 4, 3), { rTop: 0.07, top: false });
    if (b.lod === 0) block(b, M.concrete, x, z, 1, TOP - DECK + 0.3, 1);
    const n = b.pick(6, 2, 1), top = MAST - 0.2;
    const P = (i: number, v: number): Vec3 => [x + (2.4 * i) / n, top - 1.6 + v, z + 0.15 * Math.sin(i * 1.4) * (i / n) * 2];
    for (let i = 0; i < n; i++) {
      const u0 = (2.4 * i) / n, u1 = (2.4 * (i + 1)) / n;
      quadUv(b, M.flag, [P(i, 0), P(i + 1, 0), P(i + 1, 1.6), P(i, 1.6)], [[u0, 0], [u1, 0], [u1, 1.6], [u0, 1.6]]);
      quadUv(b, M.flag, [P(i + 1, 0), P(i, 0), P(i, 1.6), P(i + 1, 1.6)], [[u1, 0], [u0, 0], [u0, 1.6], [u1, 1.6]]);
    }
  });
}

export function grounds(b: G) {
  const { x0, x1, z0, z1 } = PORCH;
  // Covered drop-off on the rear drive.
  bx(b, M.concrete, x0, x1, 8.0, 8.6, z0, z1, 'fkltb');
  for (const z of [z0 + 0.6, z1 - 0.6]) block(b, M.banded, x0 + 0.5, z, 0.7, 8, 0.7, 0);
  if (b.lod === 2) return;
  inFace(b, CENTRE, () => {
    const L = CENTRE.len;
    bx(b, M.pave, -1, L + 1, -2, 0.45, 0, 6.2, 'flrt');
    for (const [a, c, p, q] of BEDS) {
      bx(b, M.kerb, a, c, 0.45, BED_H, p, q, 'fklr');
      bx(b, M.soil, a, c, 0.45, BED_H - 0.05, p, q, 't');
    }
    // A cluster of weathered posts stands in for the sculpture by the entrance.
    if (b.lod === 0) for (let i = 0; i < 14; i++) {
      const x = L / 2 + 4 + (i % 7) * 0.45, z = 2.9 + Math.floor(i / 7) * 0.6 + hash(i) * 0.3;
      block(b, M.bronze, x, z, 0.22, 1.8 + hash(i + 9) * 1.6, 0.22, BED_H - 0.05);
    }
    if (b.lod === 0) for (const s of [-1, 1]) b.cylinder(M.steel, L / 2 + s * 1.6, 0.45, 5.6, 0.1, 0.9, 8);
  });
}
