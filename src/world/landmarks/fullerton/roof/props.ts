// Planting, railings and terrace furniture.
import type { Surface, Vec3 } from '../../_kit/kit';
import { Bx, F, Hz, K, Q, type G } from './geo';
import { hash } from './layout';
import { R } from './mat';

/** Clipped hedge along x: a squared, softly shouldered core broken up by leaf tufts. */
export function hedge(b: G, x0: number, x1: number, z0: number, z1: number, y: number, h: number, s: Surface = R.hedge, seed = 0) {
  const L = x1 - x0;
  if (L < 0.2) return;
  if (b.lod === 2) { F(b, s, x0, x1, y, y + h, z1); Hz(b, s, x0, x1, z0, z1, y + h); return; }
  if (b.lod === 1) { Bx(b, s, x0, x1, y, y + h, z0, z1, 'tk'); return; }
  const nu = Math.max(3, Math.round(L / 0.5)), d = (z1 - z0) * 0.86, zc = (z0 + z1) / 2, hc = h * 0.92;
  // Cross-section from the front foot over the crown to the back foot.
  const sec = [[0.46, 0], [0.5, 0.5], [0.47, 0.86], [0.34, 1], [-0.34, 1], [-0.47, 0.86], [-0.46, 0]];
  const at = (u: number, v: number): Vec3 => {
    const i = Math.round(v * (sec.length - 1)), [a, c] = sec[i];
    const end = Math.min(1, (Math.min(u, 1 - u) * L) / 0.2), taper = 0.8 + 0.2 * end;
    return [x0 + 0.04 + u * (L - 0.08), y + hc * c * (0.94 + 0.06 * end), zc + a * d * taper];
  };
  b.shade({ ao: (_x, yy) => 0.5 + 0.5 * Math.min(1, Math.max(0, (yy - y) / h)) }, () => {
    b.grid(s, nu, sec.length - 1, at);
    for (const [u, k] of [[0, -1], [1, 1]]) {
      const x = at(u, 0)[0];
      Q(b, s, [[x, y, zc + d * 0.38], [x, y, zc - d * 0.38], [x, y + hc * 0.9, zc - d * 0.34], [x, y + hc * 0.9, zc + d * 0.34]], [k, 0, 0]);
    }
    // Leaf tufts over the crown and the faces.
    b.begin(s === R.bloom ? R.sprigB : R.sprig);
    const cnt = Math.round(L * (24 + 18 * h));
    for (let i = 0; i < cnt; i++) {
      const h1 = hash(seed + i * 1.37), h2 = hash(seed * 3 + i * 2.11), h3 = hash(seed * 5 + i * 0.73), h4 = hash(seed * 9 + i * 3.17);
      const t = 0.6 + h2 * 5.0, k = Math.min(5, Math.floor(t)), m = t - k;
      const sa = sec[k][0] + (sec[k + 1][0] - sec[k][0]) * m, sc = sec[k][1] + (sec[k + 1][1] - sec[k][1]) * m;
      const px = x0 + h1 * L, py = y + hc * sc, pz = zc + sa * d;
      const oz = sa * 2, oy = sc > 0.8 ? 1 : 0.3, r = 0.04 + 0.035 * h3, a = h4 * 6.28, ox = Math.cos(a) * r, oq = Math.sin(a) * r;
      const out = 0.02 + 0.035 * h3;
      const A = b.vert(px - ox, py - r * 0.5, pz - oq * 0.6, ox * 4, 0.6 + oy * 0.4, oz, px, py);
      const B = b.vert(px + ox, py - r * 0.3, pz + oq * 0.6, ox * 4, 0.6 + oy * 0.4, oz, px + r, py);
      const C = b.vert(px + oq * 0.6, py + r * 0.4 + out * oy, pz + oz * out - ox * 0.4, ox * 4, 1, oz, px, py + r);
      b.tri(A, B, C); b.tri(A, C, B);
    }
  });
}
/** Hedge in a low planter. */
export function bed(b: G, x0: number, x1: number, z0: number, z1: number, y: number, h = 0.6, s: Surface = R.hedge, seed = 0) {
  if (b.near) Bx(b, R.planter, x0 + 0.05, x1 - 0.05, y, y + 0.2, z0 + 0.05, z1 - 0.05, 'k');
  hedge(b, x0, x1, z0, z1, y + (b.near ? 0.14 : 0), h, s, seed);
}
/** Hedge along z. */
export const bedZ = (b: G, x0: number, x1: number, z0: number, z1: number, y: number, h = 0.6, seed = 0) =>
  b.at(0, 0, 0, Math.PI / 2, () => bed(b, -z1, -z0, x0, x1, y, h, R.hedge, seed));

/** Metal balustrade along x. */
export function railing(b: G, s: Surface, x0: number, x1: number, y: number, z: number, h = 1.05, gap = 0.16, top: Surface = s) {
  if (b.lod === 2) return;
  const t = b.near ? 0.03 : 0.06;
  Bx(b, top, x0, x1, y + h - 0.05, y + h, z - 0.04, z + 0.04, b.near ? 'tbk' : 'tk');
  const post = (x: number, w: number) => { F(b, s, x - w, x + w, y, y + h, z); K(b, s, x - w, x + w, y, y + h, z - 0.01); };
  if (!b.near) {
    for (let x = x0; x <= x1 + 0.01; x += Math.max(1.5, (x1 - x0) / Math.ceil((x1 - x0) / 3))) post(x, 0.05);
    F(b, s, x0, x1, y + h * 0.45, y + h * 0.45 + 0.12, z);
    return;
  }
  F(b, s, x0, x1, y + 0.1, y + 0.14, z); K(b, s, x0, x1, y + 0.1, y + 0.14, z - 0.01);
  const n = Math.max(1, Math.round((x1 - x0) / gap));
  for (let i = 0; i <= n; i++) post(x0 + ((x1 - x0) * i) / n, i % 10 === 0 ? 0.04 : t * 0.6);
}

function chair(b: G, x: number, y: number, z: number, rot: number) {
  b.at(x, 0, z, rot, () => {
    Bx(b, R.wood, -0.36, 0.36, y + 0.1, y + 0.36, -0.36, 0.36, 'k');
    Bx(b, R.cushion, -0.3, 0.3, y + 0.36, y + 0.48, -0.3, 0.34, 't');
    Bx(b, R.wood, -0.36, 0.36, y + 0.36, y + 0.85, -0.4, -0.28, 'tk');
    for (const k of [-0.36, 0.28]) Bx(b, R.wood, k, k + 0.08, y + 0.36, y + 0.62, -0.28, 0.36, 't');
  });
}
/** Lounge group: a low table and chairs around it. */
export function lounge(b: G, x: number, y: number, z: number, n = 4) {
  if (!b.near) { if (b.lod === 1) Bx(b, R.wood, x - 0.9, x + 0.9, y, y + 0.6, z - 0.6, z + 0.6, 'tk'); return; }
  Bx(b, R.wood, x - 0.45, x + 0.45, y + 0.3, y + 0.4, z - 0.45, z + 0.45, 'tbk');
  Bx(b, R.iron, x - 0.1, x + 0.1, y, y + 0.3, z - 0.1, z + 0.1, 'k');
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.PI / 4; chair(b, x + Math.sin(a) * 1.05, y, z + Math.cos(a) * 1.05, a + Math.PI); }
}
/** Café table with two stools. */
export function bistro(b: G, x: number, y: number, z: number) {
  if (!b.near) return;
  b.cylinder(R.iron, x, y, z, 0.04, 0.72, 4, { top: false });
  b.cylinder(R.cushion, x, y + 0.72, z, 0.38, 0.04, 8);
  for (const k of [-0.7, 0.7]) { Bx(b, R.wood, x + k - 0.2, x + k + 0.2, y + 0.4, y + 0.46, z - 0.2, z + 0.2, 'tk'); Bx(b, R.wood, x + k + Math.sign(k) * 0.2 - 0.03, x + k + Math.sign(k) * 0.2 + 0.03, y, y + 0.85, z - 0.2, z + 0.2, 'tk'); }
}
/** Garden chair on a dark metal frame. */
function gardenChair(b: G, x: number, y: number, z: number, rot: number, back: Surface) {
  b.at(x, 0, z, rot, () => {
    Bx(b, R.iron, -0.3, 0.3, y + 0.38, y + 0.42, -0.3, 0.3, 'tbk');
    Bx(b, R.cushion, -0.28, 0.28, y + 0.42, y + 0.5, -0.28, 0.28, 'tk');
    Bx(b, back, -0.3, 0.3, y + 0.55, y + 0.95, -0.34, -0.28, 'tk');
    for (const i of [-0.28, 0.28]) for (const j of [-0.28, 0.28]) Bx(b, R.iron, i - 0.02, i + 0.02, y, y + 0.4, j - 0.02, j + 0.02, 'k');
  });
}
/** Dining set for four: dark square table and metal chairs. */
export function gardenSet(b: G, x: number, y: number, z: number) {
  if (!b.near) { if (b.lod === 1) Bx(b, R.dark, x - 0.8, x + 0.8, y, y + 0.7, z - 0.8, z + 0.8, 'tk'); return; }
  Bx(b, R.dark, x - 0.55, x + 0.55, y + 0.72, y + 0.76, -0.55 + z, 0.55 + z, 'tbk');
  for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) Bx(b, R.iron, x + i - 0.03, x + i + 0.03, y, y + 0.72, z + j - 0.03, z + j + 0.03, 'k');
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.2; gardenChair(b, x + Math.sin(a) * 1.0, y, z + Math.cos(a) * 1.0, a + Math.PI, i % 2 ? R.navy : R.iron); }
}
/** Condenser unit with fans. */
export function condenser(b: G, x: number, y: number, z: number, w = 2.4, d = 1.2, h = 1.3) {
  if (b.lod === 2) return;
  Bx(b, R.plant, x - w / 2, x + w / 2, y + 0.15, y + h, z - d / 2, z + d / 2, 'tk');
  if (!b.near) return;
  F(b, R.vent, x - w / 2 + 0.1, x + w / 2 - 0.1, y + 0.3, y + h - 0.15, z + d / 2 + 0.01);
  K(b, R.vent, x - w / 2 + 0.1, x + w / 2 - 0.1, y + 0.3, y + h - 0.15, z - d / 2 - 0.01);
  for (const k of [-0.25, 0.25]) b.cylinder(R.dark, x + k * w, y + h, z, d * 0.36, 0.06, 10);
  for (const k of [-0.4, 0.4]) Bx(b, R.iron, x + k * w - 0.05, x + k * w + 0.05, y, y + 0.15, z - d / 2, z + d / 2, 'k');
}
/** Cluster of telecom masts and panel antennas. */
export function antennas(b: G, x: number, y: number, z: number, seed = 0) {
  if (b.lod === 2) return;
  const n = b.near ? 5 : 2;
  for (let i = 0; i < n; i++) {
    const mx = x + (hash(seed + i) - 0.5) * 3, mz = z + (hash(seed + i + 9) - 0.5) * 1.6, h = 2.6 + hash(seed + i + 20) * 2.2;
    b.cylinder(R.steel, mx, y, mz, b.near ? 0.05 : 0.1, h, 4, { top: false });
    if (!b.near) continue;
    b.at(mx, 0, mz, hash(seed + i + 3) * 3, () => {
      Bx(b, R.white, -0.15, 0.15, y + h - 1.5, y + h - 0.1, 0.08, 0.2, 'tbk');
      if (i % 2) Bx(b, R.plant, -0.2, 0.2, y + h - 2.3, y + h - 1.8, 0.06, 0.26, 'tbk');
      else b.ellipsoid(R.white, [0, y + h - 2.1, 0.2], [0.3, 0.3, 0.12], 8, 4);
    });
    Bx(b, R.concrete, mx - 0.25, mx + 0.25, y, y + 0.2, mz - 0.25, mz + 0.25, 'tk');
  }
}
