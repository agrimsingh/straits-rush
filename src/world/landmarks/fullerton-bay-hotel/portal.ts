// Art Deco entrance of Clifford Pier: rusticated portal with radiating voussoirs, cantilevered canopy and banded wings.
import type { Vec3 } from '../_kit/kit';
import { arc, archivolt, back, bx, cb, chamfer, facet, fan, flat, front, intrados, ledge, side, spandrel, type G } from './geo';
import { M } from './look';
import { CANOPY, DECK, faceOf, FOUNTAIN, hash, isle, PORTAL, PORTAL_Y as Y, PZ, WINGS } from './plan';
import { chandelier } from './pier';
import { downpipe, flag, jets, onFace, planter } from './props';

const HW = 14, SPRING = Y.spring, RISE = Y.arch - SPRING, DEPTH = PORTAL.x1 - PORTAL.x0;
export const CANOPY_D = CANOPY.x1 - CANOPY.x0, CANOPY_T = 0.6;
export const WING_Y = 8.6;

/** Stacked rusticated courses. */
function courses(b: G, x0: number, x1: number, y0: number, y1: number, d = 0.16, z = 0) {
  if (b.lod) { front(b, M.rustic, x0, x1, y0, y1, z); return; }
  front(b, M.groove, x0, x1, y0, y1, z - d);
  const n = Math.max(1, Math.round((y1 - y0) / 0.95)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) ledge(b, M.stone, x0, x1, y0 + i * h + 0.05, y0 + (i + 1) * h - 0.05, z - d, z, 0.04, true);
}

/** Large voussoirs fanning out from the arch, their heads stepping down from the keystone. */
function voussoirs(b: G, o: number) {
  const k = b.lod ? 11 : 19, gap = 0.012;
  const inner = (t: number) => arc(0, SPRING, o, RISE, t);
  const outer = (t: number, cap: number): [number, number] => {
    const [x, y] = inner(t), dx = x / o, dy = (y - SPRING) / RISE;
    const reach = 2.6 + 2.0 * dy * dy;
    let X = x + dx * reach * 0.85, Yy = y + dy * reach;
    if (Yy > cap && y < cap) { const f = (cap - y) / (Yy - y); X = x + (X - x) * f; Yy = cap; }
    return [X, Yy];
  };
  for (let i = 0; i < k; i++) {
    const t0 = (i + gap) / k, t1 = (i + 1 - gap) / k, m = Math.abs(i - (k - 1) / 2) / k;
    const d = 0.22 - m * 0.2, cap = Y.top + 0.4 - Math.floor(m * 9) * 0.28;
    const P3 = ([x, y]: [number, number], z: number): Vec3 => [x, y, z];
    const a = inner(t0), c = inner(t1), A = outer(t0, cap), C = outer(t1, cap);
    b.shade({ tint: 0.96 + 0.08 * hash(i) }, () => {
      facet(b, M.stone, [P3(a, d), P3(A, d), P3(C, d), P3(c, d)], (v) => [v[0], v[1]], [0, 0, 1]);
      if (b.lod) return;
      const mx = (a[0] + C[0]) / 2, my = (a[1] + C[1]) / 2;
      for (const [p, q] of [[a, A], [A, C], [C, c], [c, a]]) facet(b, M.stoneBit, [P3(p, 0), P3(q, 0), P3(q, d), P3(p, d)], (v) => [v[1] + v[0], v[2]], [(p[0] + q[0]) / 2 - mx, (p[1] + q[1]) / 2 - my, 0]);
    });
  }
}

function body(b: G) {
  b.at(PORTAL.x0, 0, PZ, -Math.PI / 2, () => {
    const o = Y.open, n = b.pick(24, 10, 4), top = Y.top - 1.0;
    b.shade({ glow: -0.3 }, () => {
      for (const s of [-1, 1]) {
        const [a, c] = s < 0 ? [-HW, -o] : [o, HW];
        courses(b, a, c, DECK, top);
        side(b, M.stone, s * o, DECK, SPRING, -DEPTH, 0, s < 0 ? 1 : -1);
        side(b, M.rustic, s * HW, DECK, top, -DEPTH, 0, s < 0 ? -1 : 1);
        back(b, M.stone, a, c, DECK, top, -DEPTH);
      }
      spandrel(b, M.stone, 0, SPRING, o, RISE, top, 0, n);
      spandrel(b, M.stone, 0, SPRING, o, RISE, top, -DEPTH, n, true);
      b.shade({ glow: -0.15 }, () => intrados(b, M.vault, 0, SPRING, o, RISE, -DEPTH, 0, n));
      flat(b, M.membrane, -HW, HW, top, -DEPTH, 0);
      // stepped attic
      bx(b, M.stone, -HW + 0.8, HW - 0.8, top, top + 0.5, -DEPTH + 0.5, -0.3, 'flrkt');
      bx(b, M.stone, -HW + 2.2, HW - 2.2, top + 0.5, Y.top, -DEPTH + 1, -0.6, 'flrkt');
      chamfer(b, M.stone, -0.75, 0.75, Y.arch, Y.top + 0.6, -1.2, 0.4, 0.06);
      if (b.lod === 2) return;
      voussoirs(b, o);
      bx(b, M.stoneBit, -1.3, 1.3, Y.top + 0.1, Y.top + 0.4, -1.2, 0.3, 'flrt');
      // crest on the keystone
      b.poly(M.stoneBit, [[-0.5, 9.9, 0.5], [-0.45, 9.0, 0.5], [0, 8.6, 0.5], [0.45, 9.0, 0.5], [0.5, 9.9, 0.5]]);
      if (!b.lod) { b.ellipsoid(M.stoneBit, [0, 10.3, 0.5], [0.22, 0.35, 0.12], 8, 5); cb(b, M.stoneBit, 0.25, 9.95, 0.5, 0.06, 1.0, 0.06); }
    });
    // inner doors into the dim lobby
    const dz = -DEPTH + 0.5;
    front(b, M.lobby, -o, o, DECK, SPRING, dz, [0, DECK]);
    fan(b, M.lobby, 0, SPRING, o, RISE, dz, n);
    b.shade({ tint: 0.6 }, () => flat(b, M.pave, -o, o, DECK + 0.02, -DEPTH, 0));
    if (!b.lod) {
      for (let x = -6.4; x <= 6.5; x += 1.6) bx(b, M.bronze, x - 0.05, x + 0.05, DECK, SPRING + RISE * Math.sqrt(1 - (x / o) ** 2), dz, dz + 0.1, 'flr');
      bx(b, M.bronze, -o, o, 3.0, 3.12, dz, dz + 0.1, 'ftb');
      b.shade({ glow: 1, phase: 0.6 }, () => chandelier(b, 0, 4.4, -4.5, 1.2));
      b.shade({ glow: 0.6 }, () => { for (const x of [-5.6, -2.4, 2.4, 5.6]) front(b, M.crystal, x - 0.08, x + 0.08, 2.0, 2.5, dz + 0.12); });
    }
    // canopy
    const c = HW + 0.5, y = Y.canopy, yt = y + CANOPY_T;
    bx(b, M.canopy, -c, c, y, yt, 0, CANOPY_D, 'flr');
    flat(b, M.canopyUnder, -c, c, y, 0, CANOPY_D, false); flat(b, M.membrane, -c, c, yt, 0, CANOPY_D);
    b.shade({ glow: 0.8 }, () => front(b, M.cove, -c, c, y - 0.06, y, CANOPY_D - 0.05));
    if (b.lod === 2) return;
    for (const x of [-11.6, -10.4, 10.4, 11.6]) {
      b.strut(M.steel, [x, yt + 1.3, 0.3], [x, yt, CANOPY_D - 1.5], 0.07);
      cb(b, M.stoneBit, x, yt, 0.25, 0.45, 1.7, 0.5, 'flrt');
    }
    // fan grille in the crown of the arch
    const gy = yt, gr = o * Math.sqrt(1 - ((gy - SPRING) / RISE) ** 2), gh = Y.arch - gy;
    archivolt(b, M.steel, 0, gy, gr, gh, 0.1, -0.3, 0.1, n);
    if (b.lod) return;
    archivolt(b, M.steel, 0, gy, gr * 0.7, gh * 0.6, 0.08, -0.3, 0.1, n);
    for (let i = 1; i < 28; i++) { const [x, yy] = arc(0, gy, gr, gh, i / 28); b.beam(M.steel, [x * 0.85, gy, -0.25], [x, yy, -0.25], 0.04); }
    for (let x = -13.5; x <= 13.5; x += 1.5) bx(b, M.frame, x - 0.05, x + 0.05, y - 0.06, y, 0, CANOPY_D, 'lrb');
    for (const z of [2.5, 5]) bx(b, M.frame, -c, c, y - 0.05, y, z - 0.04, z + 0.04, 'fkb');
    for (const x of [-14.2, -7, 0, 7, 14.2]) b.at(x, y + 0.35, CANOPY_D, 0, () => { b.rotateX(Math.PI / 2); b.cylinder(M.frame, 0, 0, 0, 0.14, 0.05, 10); });
    b.shade({ glow: 1 }, () => { for (let x = -12; x <= 12; x += 3) for (const z of [2.2, 5.2]) flat(b, M.down, x - 0.15, x + 0.15, y - 0.02, z - 0.15, z + 0.15, false); });
    for (const s of [-1, 1]) {
      downpipe(b, s * 12.6, DECK, y, 0, M.greyBit);
      const [a, d] = s < 0 ? [-HW, -o - 0.6] : [o + 0.6, HW];
      bx(b, M.kerb, a, d, DECK, DECK + 0.5, 0.3, 1.1, 'flrt');
      for (let i = 0; i < 3; i++) b.cylinder(M.yellow, s * (o + 1 + i * 2), 0, 1.8, 0.05, 1, 6);
    }
    flag(b, 0, Y.top + 0.6, -0.4, 5.5);
  });
}

function archWindow(b: G, c: number, y0: number, y1: number, r: number, door: boolean) {
  const n = b.pick(10, 4);
  front(b, M.linkFar, c - r, c + r, y0, y1, 0.05, [0, 0]);
  fan(b, M.linkFar, c, y1, r, r, 0.05, n);
  if (b.lod) return;
  archivolt(b, M.stoneBit, c, y1, r, r, 0.28, 0, 0.14, n);
  for (const x of [c - r - 0.28, c + r]) bx(b, M.stoneBit, x, x + 0.28, y0, y1, 0, 0.14, 'flr');
  if (door) { ledge(b, M.stoneBit, c - r - 0.5, c + r + 0.5, y1 + r + 0.4, y1 + r + 0.7, 0, 0.6, 0.04, true); return; }
  ledge(b, M.stoneBit, c - r - 0.35, c + r + 0.35, y0 - 0.2, y0, 0, 0.22, 0.04, true);
  for (const x of [c - r / 3, c + r / 3]) bx(b, M.bit, x - 0.03, x + 0.03, y0, y1 + r * 0.9, 0.05, 0.1, 'flr');
  for (let y = y0 + 0.5; y < y1 + 0.1; y += 0.5) bx(b, M.bit, c - r, c + r, y, y + 0.05, 0.05, 0.1, 'ftb');
}

function wings(b: G) {
  const h = WING_Y;
  WINGS.forEach((r, k) => {
    b.shade({ glow: -0.25 }, () => {
      bx(b, M.joint, r.x0, r.x1, DECK, h, r.z0, r.z1, 'flrk');
      flat(b, M.membrane, r.x0, r.x1, h, r.z0, r.z1);
      // stepped shoulders where the wing meets the portal
      for (let i = 0; i < 4; i++) {
        const w = 4.2 - i * 0.7, z = k ? r.z0 : r.z1 - w;
        bx(b, M.stone, r.x0 + 0.3 + i * 0.3, r.x1 - 0.6 - i * 0.4, h + i * 0.6, h + (i + 1) * 0.6, z, z + w, 'flrkt');
      }
      if (b.lod === 2) return;
      bx(b, M.stone, r.x0 - 0.1, r.x1 + 0.1, h - 0.2, h + 0.15, r.z0 - 0.1, r.z1 + 0.1, 'flrkb');
      const f = faceOf(r, 'e');
      onFace(b, f, () => {
        const at = (d: number) => (k ? f.L - d : d);
        archWindow(b, at(9.4), 2.6, 5.0, 0.6, false);
        archWindow(b, at(4.6), DECK, 3.6, 1.8, true);
        if (b.lod) return;
        front(b, M.bit, at(4.6) - 0.9, at(4.6) + 0.9, 6.6, 8.0, 0.04);
        for (const d of [2.4, 6.8, 8.6, 10.2]) front(b, M.groove, at(d) - 0.35, at(d) + 0.35, 7.2, 7.7, 0.04);
        downpipe(b, at(11.2), DECK, h - 0.2, 0, M.greyBit);
      });
      const w = faceOf(r, 'w');
      onFace(b, w, () => archWindow(b, k ? 6 : w.L - 6, DECK, 3.2, 1.3, true));
      if (!b.lod) for (let i = 0; i < 2; i++) {
        const z = k ? r.z0 + 6 + i * 2 : r.z1 - 6 - i * 2;
        cb(b, M.plant, r.x1 - 2, h, z, 1.6, 1.0, 1.3); cb(b, M.grille, r.x1 - 2, h + 1, z, 1.2, 0.05, 0.9, 't');
      }
    });
  });
}

/** Fountain island in the drop-off loop. */
function island(b: G) {
  const [x, z] = FOUNTAIN, n = b.pick(24, 12, 8);
  b.extrude(M.kerb, isle(1, n), -0.3, 0.12, { top: M.mulch });
  if (b.lod === 2) return;
  b.extrude(M.russet, isle(0.72, n), 0.12, 0.62, { top: M.hedge });
  b.extrude(M.shrub, isle(0.5, n), 0.62, 0.8);
  b.cylinder(M.dark, x, 0.6, z, 1.25, 0.28, b.pick(16, 8));
  jets(b, x, 0.85, z, 1.0, 1.35, b.pick(30, 8), 0.55, 0.15);
  if (b.lod) return;
  for (const s of [-1, 1]) planter(b, x - 2.1, 0.12, z + s * 1.9, 0.6, 0.5);
  // rope on slim posts around the kerb
  const ring = isle(0.97, 12);
  ring.forEach(([px, pz], i) => {
    const [qx, qz] = ring[(i + 1) % ring.length];
    b.cylinder(M.post, px, 0.1, pz, 0.035, 0.85, 5);
    b.tube(M.life, [[px, 0.85, pz], [(px + qx) / 2, 0.7, (pz + qz) / 2], [qx, 0.85, qz]], 0.015, { radial: 3, caps: false });
  });
}

export function portal(b: G) { body(b); wings(b); island(b); }
