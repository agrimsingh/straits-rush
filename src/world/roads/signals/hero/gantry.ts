// Richer overhead sign structure for the high tiers: a four-chord box truss, braced knees,
// a maintenance walkway with handrail, and a framed panel with extruded seams.
import type { MeshBuilder } from '../../kit/mesh';
import { roundRect } from '../shape';
import { bbox, galv, mat, rim } from './model';

const Z0 = 0.35, Z1 = 1.15;

/** Box truss from xa to xb centred on height y. */
export function boxTruss(m: MeshBuilder, xa: number, xb: number, y: number) {
  const h = 0.45, len = xb - xa, n = Math.max(2, Math.round(len / 1.4)), d = len / n;
  galv(m);
  for (const z of [Z0, Z1]) for (const k of [-1, 1]) m.tube([xa, y + k * h, z], [xb, y + k * h, z], 0.075, 0.075, 8);
  for (let i = 0; i < n; i++) {
    const x = xa + i * d, s = i % 2 ? 1 : -1;
    for (const z of [Z0, Z1]) m.tube([x, y + s * h, z], [x + d, y - s * h, z], 0.04, 0.04, 5);
    m.tube([x, y - h, s > 0 ? Z0 : Z1], [x + d, y - h, s > 0 ? Z1 : Z0], 0.035, 0.035, 4);
    m.tube([x, y + h, Z0], [x, y + h, Z1], 0.035, 0.035, 4);
    m.tube([x, y - h, Z0], [x, y - h, Z1], 0.035, 0.035, 4);
  }
  // splice flanges
  galv(m, 0.85);
  for (let x = xa + 6; x < xb - 2; x += 6) for (const z of [Z0, Z1]) for (const k of [-1, 1]) m.tube([x - 0.03, y + k * h, z], [x + 0.03, y + k * h, z], 0.13, 0.13, 8, true);
}

/** Knee braces and a head plate where a leg at x meets the truss; `dir` points into the span. */
export function knee(m: MeshBuilder, x: number, y: number, dir: number) {
  galv(m);
  for (const z of [Z0, Z1]) m.tube([x, y - 1.9, 0.4], [x + dir * 1.8, y - 0.45, z], 0.07, 0.06, 6);
  m.tube([x, y, Z0 - 0.1], [x, y, Z1 + 0.1], 0.12, 0.12, 8, true);
  m.tube([x, y - 0.45, 0.4], [x, y - 0.45, Z1], 0.1, 0.1, 6);
  m.tube([x, y + 0.45, 0.4], [x, y + 0.45, Z1], 0.1, 0.1, 6);
  // ladder rungs and conduit on the back of the leg
  galv(m, 0.8);
  for (const k of [-0.2, 0.2]) m.tube([x + k, y - 4.2, 0.85], [x + k, y + 0.6, 0.85], 0.025, 0.025, 4);
  for (let r = y - 4.1; r < y + 0.5; r += 0.35) m.box(x, r, 0.85, 0.4, 0.03, 0.03, true);
}

/** Walkway and handrail behind the panel. */
export function walkway(m: MeshBuilder, xa: number, xb: number, y: number) {
  const mid = (xa + xb) / 2, len = xb - xa;
  mat(m, 'grate'); m.box(mid, y - 0.5, 1.55, len, 0.05, 0.7, true);
  galv(m);
  for (const k of [0.1, 0.6]) m.tube([xa, y + k, 1.9], [xb, y + k, 1.9], 0.03, 0.03, 5);
  const n = Math.max(1, Math.round(len / 2));
  for (let i = 0; i <= n; i++) {
    const x = xa + (len * i) / n;
    m.tube([x, y - 0.5, 1.9], [x, y + 0.6, 1.9], 0.03, 0.03, 4);
    m.box(x, y - 0.58, 1.5, 0.06, 0.08, 0.8, true);
  }
}

/** Framed panel whose face lies at z = 0, built from horizontal extrusions. */
export function panel(m: MeshBuilder, x: number, cy: number, w: number, h: number, beamY: number) {
  mat(m, 'aluminium', 0xb4b4b0);
  const rows = Math.max(3, Math.round(h / 0.4)), rh = h / rows;
  for (let i = 0; i < rows; i++) m.box(x, cy - h / 2 + i * rh + 0.008, 0.06, w, rh - 0.016, 0.1, true);
  mat(m, 'steelDark'); m.box(x, cy - h / 2, 0.05, w - 0.02, h, 0.06);
  mat(m, 'aluminium', 0xc4c4c0); rim(m, roundRect(x, cy, w + 0.1, h + 0.1, 0.08, 2), 0.02, 0.06, 0.07);
  galv(m, 0.85);
  const n = Math.max(2, Math.round(w / 1.6));
  for (let i = 0; i <= n; i++) {
    const px = x - w / 2 + 0.4 + ((w - 0.8) * i) / n;
    m.box(px, cy - h / 2 + 0.1, 0.16, 0.1, h - 0.2, 0.1, true);
    for (const k of [-0.45, 0.45]) bbox(m, px, beamY + k, 0.27, 0.16, 0.22, 0.2, 0.02);
  }
  // cable tray under the panel
  mat(m, 'steelDark'); m.box(x, cy - h / 2 - 0.06, 0.15, w - 0.4, 0.06, 0.16, true);
}
