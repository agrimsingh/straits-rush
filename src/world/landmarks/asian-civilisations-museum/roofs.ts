// Hipped clay-tile roofs, dormers, the lantern and rooftop plant.
import type { Surface, Vec3 } from '../_kit/kit';
import { bx, cb, facet, flat, front, side, type G } from './geo';
import { M, pane } from './look';
import { BLOCKS, LANTERN, R, TOWER, TOWER_HIP, Y, type Rect } from './plan';

const PITCH = 0.42;

/** One roof plane; courses run level and v climbs the slope. */
function slope(b: G, m: Surface, pts: Vec3[]) {
  const [a, c] = pts, l = Math.hypot(c[0] - a[0], c[2] - a[2]), dx = (c[0] - a[0]) / l, dz = (c[2] - a[2]) / l;
  const k = Math.hypot(1, 1 / PITCH);
  facet(b, m, pts, (p) => [p[0] * dx + p[2] * dz, (p[1] - a[1]) * k]);
}

/** Hipped roof over a rectangle. `open` ends run on into a neighbouring roof. */
export function hip(b: G, r: Rect, y: number, o: { max?: number; m?: Surface; open?: string } = {}) {
  const m = o.m ?? M.roof, open = o.open ?? '';
  const W = r.x1 - r.x0, D = r.z1 - r.z0, run = Math.min(Math.min(W, D) / 2, o.max ?? 99), h = y + run * PITCH;
  const i = (s: string) => (open.includes(s) ? 0 : run);
  const x0 = r.x0 + i('w'), x1 = r.x1 - i('e'), z0 = r.z0 + i('n'), z1 = r.z1 - i('s');
  const A: Vec3 = [r.x0, y, r.z1], B: Vec3 = [r.x1, y, r.z1], C: Vec3 = [r.x1, y, r.z0], Dd: Vec3 = [r.x0, y, r.z0];
  const a: Vec3 = [x0, h, z1], bb: Vec3 = [x1, h, z1], c: Vec3 = [x1, h, z0], d: Vec3 = [x0, h, z0];
  const face = (p: Vec3, q: Vec3, s: Vec3, t: Vec3) => slope(b, m, Math.hypot(s[0] - t[0], s[2] - t[2]) < 0.01 ? [p, q, s] : [p, q, s, t]);
  if (!open.includes('s')) face(A, B, bb, a);
  if (!open.includes('e')) face(B, C, c, bb);
  if (!open.includes('n')) face(C, Dd, d, c);
  if (!open.includes('w')) face(Dd, A, a, d);
  if (x1 - x0 > 0.01 && z1 - z0 > 0.01) flat(b, M.deck, x0, x1, h, z0, z1);
  if (b.lod === 0) {
    const ridge = (p: Vec3, q: Vec3) => { if (Math.hypot(p[0] - q[0], p[2] - q[2]) > 0.1) b.beam(M.ridge, [p[0], p[1] + 0.04, p[2]], [q[0], q[1] + 0.04, q[2]], 0.26, 0.14); };
    for (const [p, q] of [[A, a], [B, bb], [C, c], [Dd, d]] as const) if (p[0] !== q[0] && p[2] !== q[2]) ridge(p, q);
    ridge(a, bb); ridge(a, d);
  }
}

/** Gabled dormer facing +z in the current frame. */
function dormer(b: G) {
  const w = 0.85, h = 1.5;
  front(b, M.trim, -w, w, -1.5, h);
  facet(b, M.trim, [[-w, h, 0], [w, h, 0], [0, h + 0.7, 0]], (p) => [p[0], p[1]], [0, 0, 1]);
  side(b, M.trim, -w, -1.5, h, -4, 0, -1); side(b, M.trim, w, -1.5, h, -4, 0, 1);
  b.shade({ glow: 0.02, phase: 0.37 }, () => front(b, pane(1.1, 1.2, 0.5, 2, 3, true), -0.55, 0.55, 0.15, 1.35, 0.03, [-0.55, 0.15]));
  for (const s of [-1, 1]) {
    slope(b, M.roof, [[s * 1.05, h - 0.15, 0.25], [s * 1.05, h - 0.15, -5], [0, h + 0.8, -5], [0, h + 0.8, 0.25]]);
    if (b.lod === 0) b.beam(M.bit, [s * 1.05, h - 0.2, 0.25], [0, h + 0.75, 0.25], 0.1, 0.14);
  }
}

function unit(b: G, x: number, y: number, z: number, w = 1.6, h = 1.1, d = 1.0) {
  cb(b, M.plant, x, y, z, w, h, d);
  if (b.lod === 0) {
    front(b, M.grille, x - w / 2 + 0.1, x + w / 2 - 0.1, y + 0.15, y + h - 0.15, z + d / 2 + 0.02);
    b.cylinder(M.vent, x, y + h, z, Math.min(w, d) * 0.35, 0.03, 8);
  }
}

const E = Y.eave + 0.15;
export const ROOFS: [Rect, { max?: number; open?: string }][] = [
  [R(-58, -42, -35, 12.5), {}],
  [R(-66, -50, -10, 1), { open: 'e' }],
  [R(-50, -10, -11, 6.5), { open: 'we' }],
  // The triangular hip over the riverfront sign reads as the central pediment.
  [R(-20, 0.5, -28.5, 17.5), {}],
  [R(-10, 36.75, -16, 1.5), { open: 'we' }],
  [R(28.5, 45, -23.5, 41), {}],
  [R(36.75, 61, -15.5, 12), { open: 'w' }],
  [R(55, 68.5, -10.5, 7), { open: 'w' }],
];

export function roofs(b: G) {
  for (const k of BLOCKS) flat(b, M.deck, k.x0, k.x1, Y.eave, k.z0, k.z1);
  for (const [r, o] of ROOFS) hip(b, r, E, o);
  // Tower: pyramid at the river end, plant deck behind.
  hip(b, R(TOWER.x0 + 0.5, TOWER.x1 - 0.5, TOWER_HIP, TOWER.z1 - 0.5), Y.upEave + 0.15);
  flat(b, M.deck, TOWER.x0, TOWER.x1, Y.upEave, TOWER.z0, TOWER.z1);
  // Lantern with a pale pyramid cap.
  const l = LANTERN, cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
  b.shade({ glow: -0.12 }, () => {
    bx(b, M.trim, l.x0, l.x1, E, 22.6, l.z0, l.z1, 'flrk');
    bx(b, M.trim, l.x0 - 0.35, l.x1 + 0.35, 22.6, 23.1, l.z0 - 0.35, l.z1 + 0.35, 'flrkb');
  });
  hip(b, R(l.x0 - 0.3, l.x1 + 0.3, l.z0 - 0.3, l.z1 + 0.3), 23.1, { m: M.copper });
  if (b.lod === 2) return;
  for (let i = 0; i < 4; i++) b.at(cx, 0, cz, (i * Math.PI) / 2, () => {
    for (const x of [-1.3, 1.3]) front(b, M.louvre, x - 0.6, x + 0.6, 20.6, 22.1, 3.03);
    if (b.lod === 0) for (const x of [-2.8, 0, 2.8]) bx(b, M.bit, x - 0.2, x + 0.2, 19.5, 22.6, 3, 3.15, 'flr');
  });
  // Dormers.
  const dy = (inset: number) => E + inset * PITCH;
  for (let i = 0; i < 4; i++) b.at(42.5, dy(2.5), 33 - i * 4.6, Math.PI / 2, () => dormer(b));
  for (let i = 0; i < 3; i++) b.at(31, dy(2.5), 24 - i * 4.6, -Math.PI / 2, () => dormer(b));
  b.at(8, dy(2.5), -1, 0, () => dormer(b));
  for (const x of [10, 19]) b.at(x, dy(2.5), -13.5, Math.PI, () => dormer(b));
  for (const x of [-37, -28]) b.at(x, dy(2.5), -8.5, Math.PI, () => dormer(b));
  b.at(-44.5, dy(2.5), -22, Math.PI / 2, () => dormer(b));
  // Plant.
  for (let i = 0; i < 4; i++) unit(b, -44 + (i % 2) * 5, Y.upEave, 5 + Math.floor(i / 2) * 4, 2.4, 1.5, 1.6);
  cb(b, M.trim, -46, Y.upEave, 2.8, 1.4, 2.4, 1.4);
  cb(b, M.plant, -40.75, Y.upEave, 12.5, 6, 0.6, 0.7);
}
