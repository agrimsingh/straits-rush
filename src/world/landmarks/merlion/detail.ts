// Extra fittings and finish for the high and ultra tiers.
import type { MeshBuilder, Vec2, Vec3 } from '../_kit/kit';
import { P3, dist2, every, face, mix2, strip } from './geom';
import * as L from './layout';
import { M } from './materials';
import { BINS, BOLLARD_H, BOLLARDS, EDGE_BED_H, EDGE_BEDS, FLOODS, GRID, MAST_H, MASTS, PLANTERS, TOTEM, TREES, padAt } from './site';

const { DECK } = L;
const UP: Vec3 = [0, 1, 0];
const yaw = (d: Vec2) => Math.atan2(-d[1], d[0]);
const RAILS: Vec2[][] = [L.PIER_RAIL, L.RIVER_RAIL];

/** Walks the same post positions as the base railing. */
function posts(line: Vec2[], fn: (p: Vec2, rot: number) => void) {
  for (let i = 0; i < line.length - 1; i++) {
    const p = line[i], q = line[i + 1], m = Math.ceil(dist2(p, q) / 2), rot = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
    for (let j = 0; j < m + (i === line.length - 2 ? 1 : 0); j++) fn(mix2(p, q, j / m), rot);
  }
}

function high(d: MeshBuilder) {
  // Clamps and bolts on the balustrade posts, and a lower rail.
  for (const line of RAILS) {
    d.tube(M.steel, line.map((p) => P3(p, DECK + 0.16)), 0.018, { radial: 6 });
    posts(line, ([x, z], rot) => d.at(x, DECK, z, rot, () => {
      d.block(M.steel, 0, 1.04, 0, 0.05, 0.05, 0.07, { bottom: true });
      for (const [bx, bz] of [[-0.05, -0.02], [0.05, -0.02], [-0.05, 0.1], [0.05, 0.1]]) d.cylinder(M.darkMetal, bx, 0.095, bz, 0.012, 0.012, 6);
      for (const h of [0.22, 0.58, 0.94]) d.block(M.steel, 0, h - 0.02, 0, 0.07, 0.04, 0.04, { bottom: true });
    }));
  }
  // Coping joints around the bastion.
  const n = 32, O = L.bastion(L.BAST_W + 0.05, L.BAST_REAR - 0.05, L.BAST_NOSE, n), I = L.bastion(L.POOL.w, L.POOL.x0, L.POOL.x1, n, 2.3);
  for (let i = 0; i < O.length; i += 2) strip(d, M.joint, O[i], I[i], 0.008, DECK + 0.303);
  // Hoods and cables on the floodlights.
  for (const [x, z] of FLOODS) d.at(x, DECK + 0.24, z, Math.atan2(-x, -z), () => {
    d.save().translate(0, 0.16, 0).rotateX(0.35);
    for (const s of [-1, 1]) {
      d.block(M.darkMetal, s * 0.15, 0.08, 0, 0.015, 0.07, 0.24);
      d.block(M.darkMetal, 0, 0.08, s * 0.12, 0.3, 0.05, 0.015);
    }
    for (let k = -2; k <= 2; k++) d.block(M.darkMetal, k * 0.055, -0.11, 0, 0.015, 0.03, 0.22, { bottom: true });
    d.restore();
    d.tube(M.darkMetal, [[0.1, 0.1, -0.1], [0.16, 0.02, -0.16], [0.2, -0.06, -0.2]], 0.012, { radial: 4 });
  });
  // Masts: base bolts, collars, hooded lamps and a service box.
  for (const [x, z] of MASTS) d.at(x, DECK, z, GRID, () => {
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; d.cylinder(M.darkMetal, Math.cos(a) * 0.22, 0.06, Math.sin(a) * 0.22, 0.018, 0.03, 6); }
    for (const [y, r] of [[1.25, 0.165], [4.7, 0.13], [5.0, 0.13], [5.6, 0.125]]) d.cylinder(M.steel, 0, y, 0, r, 0.04, 12);
    d.block(M.mast, 0, 2.6, -0.2, 0.26, 0.4, 0.16, { bottom: true, bevel: 0.015 });
    for (let k = 0; k < 4; k++) d.at(0, 0, 0, (k * Math.PI) / 2, () => {
      d.save().translate(0, MAST_H - 0.6, 0.48).rotateX(0.6);
      d.block(M.darkMetal, 0, -0.06, 0.115, 0.32, 0.16, 0.012, { bottom: true });
      for (const s of [-1, 1]) d.block(M.darkMetal, s * 0.155, -0.04, 0, 0.012, 0.14, 0.24, { bottom: true });
      d.restore();
    });
  });
  // Louvre rings on the bollards.
  for (const [x, z] of BOLLARDS) for (const h of [0.16, 0.11]) d.cylinder(M.darkMetal, x, DECK + BOLLARD_H - h, z, 0.1, 0.015, 12, { bottom: true });
  // Bins: lid, opening and foot.
  for (const [x, z] of BINS) d.at(x, DECK, z, GRID, () => {
    d.block(M.darkMetal, 0, 0.93, 0, 0.36, 0.02, 0.36, { bevel: 0.01 });
    d.block(M.joint, 0, 0.95, 0, 0.2, 0.004, 0.1);
    d.block(M.steel, 0, 0.8, 0.25, 0.4, 0.03, 0.03);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) d.block(M.darkMetal, s * 0.277, 0.2 + k * 0.1, 0, 0.008, 0.02, 0.36);
  });
  // Totem: cap, map marks and grille bars.
  d.at(TOTEM.x, DECK, TOTEM.z, TOTEM.rot, () => {
    d.block(M.darkMetal, 0, 2.4, 0, 0.62, 0.03, 0.16, { bevel: 0.008 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) d.block(M.band, -0.04 * (i % 2), 1.06 + i * 0.11, s * 0.083, 0.32 - 0.08 * (i % 2), 0.02, 0.004);
      for (let i = -3; i <= 3; i++) d.block(M.steel, 0, 0.445 + i * 0.032, s * 0.079, 2 * Math.sqrt(0.12 ** 2 - (i * 0.032) ** 2), 0.008, 0.004);
    }
  });
  // Seat ends and LED channels on the planters.
  for (const p of PLANTERS) d.at(p.x, DECK, p.z, p.rot, () => {
    const z = p.d / 2, w = p.w - 0.8;
    d.block(M.led, 0, 0.37, z + 0.03, w - 0.4, 0.015, 0.02, { bottom: true });
    for (const s of [-1, 1]) d.block(M.darkMetal, s * (w / 2 + 0.02), 0.39, z + 0.235, 0.04, 0.07, 0.44, { bottom: true });
    d.block(M.darkMetal, 0, 0.36, z + 0.42, w, 0.04, 0.03, { bottom: true });
  });
  // Uplight fittings in the tree pits and cross bars on the grates.
  for (const t of TREES) d.at(t.x, DECK, t.z, GRID, () => {
    const e = t.pit / 2 - 0.2;
    for (const z of [-e + 0.04, e - 0.04]) d.block(M.darkMetal, 0, 0.03, z, e * 2, 0.04, 0.06);
    for (const s of [-1, 1]) {
      d.cylinder(M.darkMetal, s * 0.3, 0.03, s * 0.3, 0.07, 0.05, 10);
      d.cylinder(M.spotGlow, s * 0.3, 0.08, s * 0.3, 0.05, 0.005, 10);
    }
  });
  // Small fittings set into the step risers.
  for (const [line, ends] of [[L.SOUTH_STEPS, L.SOUTH_ENDS], [L.NORTH_STEPS, L.NORTH_ENDS]] as const) {
    for (const i of [1, 3, 5]) for (const { p, d: dir } of every(L.offsetLine(line, 0.2 + i * L.TREAD, ends), 6, 1)) d.at(p[0], DECK - i * L.RISE - 0.16, p[1], yaw(dir), () => {
      d.block(M.darkMetal, 0, 0, 0.01, 0.24, 0.09, 0.03, { bottom: true });
      d.block(M.led, 0, 0.025, 0.026, 0.18, 0.035, 0.006);
    });
  }
  // Joints in the cub basin.
  const [cx, , cz] = L.CUB;
  for (let k = 0; k < 16; k++) d.at(cx, 0, cz, (k / 16) * Math.PI * 2, () => {
    d.block(M.joint, L.CUB_R, DECK + 0.08, 0, 0.006, 0.56 - 0.1 - DECK - 0.08, 0.012);
    d.block(M.joint, L.CUB_R - 0.08, 0.56, 0, 0.18, 0.003, 0.012);
  });
}

function ultra(d: MeshBuilder) {
  // Individual bars across the slot drains.
  const bars = (A: Vec2[], B: Vec2[]) => {
    for (let i = 1; i < A.length; i++) {
      const m = Math.floor(dist2(A[i - 1], A[i]) / 0.09);
      for (let j = 0; j < m; j++) {
        const t = (j + 0.5) / m, a = mix2(A[i - 1], A[i], t), b = mix2(B[i - 1], B[i], t), l = dist2(A[i - 1], A[i]);
        const ox = ((A[i][0] - A[i - 1][0]) / l) * 0.012, oz = ((A[i][1] - A[i - 1][1]) / l) * 0.012, y = DECK + 0.016;
        face(d, M.darkMetal, [[a[0] - ox, y, a[1] - oz], [b[0] - ox, y, b[1] - oz], [b[0] + ox, y, b[1] + oz], [a[0] + ox, y, a[1] + oz]], UP);
      }
    }
  };
  for (const [line, ends] of [[L.SOUTH_STEPS, L.SOUTH_ENDS], [L.NORTH_STEPS, L.NORTH_ENDS]] as const) bars(L.offsetLine(line, -0.5, ends), L.offsetLine(line, -0.75, ends));
  bars(L.hedge(1.0, 20), L.hedge(1.25, 20));
  // Ribbed access covers with lifting slots.
  for (const [x, z] of [[-6, -15], [-9, 6], [-27, 10], [-12, -6], [24, -17]]) d.at(x, DECK + 0.022, z, GRID, () => {
    for (let k = -3; k <= 3; k++) d.block(M.darkMetal, k * 0.09, 0, 0, 0.03, 0.005, 0.6);
    for (const s of [-1, 1]) d.block(M.joint, s * 0.3, 0, 0, 0.04, 0.006, 0.1);
  });
  // Tensioners and extra wires on the balustrade.
  for (const line of RAILS) {
    for (const h of [0.31, 0.49, 0.67, 0.85]) d.tube(M.wire, line.map((p) => P3(p, DECK + h)), 0.008, { radial: 4, caps: false });
    posts(line, ([x, z], rot) => d.at(x, DECK, z, rot, () => {
      for (const h of [0.4, 0.76]) d.strut(M.steel, [0.03, h, 0], [0.13, h, 0], 0.018, 6);
    }));
  }
  // Joints along the pier fascia and the edge beds.
  for (const { p, d: dir } of every(L.offsetLine([...L.PIER_OPEN].reverse(), -0.24), 1.5)) d.block(M.joint, p[0], -0.08, p[1], 0.015, 0.17, 0.01, { rotY: yaw(dir), top: false });
  for (const b of EDGE_BEDS) d.at(b.x, DECK, b.z, b.rot, () => {
    for (let x = -b.w / 2 + 1.1; x < b.w / 2 - 0.5; x += 1.1) for (const s of [-1, 1]) d.block(M.joint, x, EDGE_BED_H, s * (b.d / 2 - 0.09), 0.012, 0.003, 0.13);
  });
  // Weep holes in the bastion wall.
  const ring = L.bastion(L.BAST_W, L.BAST_REAR, L.BAST_NOSE, 32);
  for (const { p, d: dir } of every([...ring, ring[0]], 2.4)) {
    if (p[0] < 1.5) continue;
    const [x, z] = [p[0] + dir[1] * 0.06, p[1] - dir[0] * 0.06];
    d.block(M.joint, x, -1.9, z, 0.06, 0.16, 0.02, { rotY: yaw(dir) });
  }
  // Bolts on the seat brackets.
  for (const p of PLANTERS) for (let x = -p.w / 2 + 0.6; x < p.w / 2 - 0.5; x += 0.8) for (const o of [0.12, 0.34]) {
    const [wx, wz] = padAt(p, x, p.d / 2 + o);
    d.cylinder(M.darkMetal, wx, DECK + 0.45, wz, 0.01, 0.004, 6);
  }
}

export function detail(b: MeshBuilder) {
  b.detail('high', high);
  b.detail('ultra', ultra);
}
