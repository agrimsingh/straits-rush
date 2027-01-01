// studioMilou's metal-and-glass veil: roof canopy, the draped entrance screen, the link atrium and the roof garden.
import type { Surface, Vec3 } from '../_kit/kit';
import { M, blk, front, hash, hip, horiz, oquad, slope, type G } from './geom';
import { BEDPOS, CAN, CH, CH_L, SC, SC_R, ZC, hiY } from './plan';

const T = 0.55; // canopy thickness

/** Veil section: t = 0 at the lower lip, 1 at the roof edge. Returns [z, y]. */
export function veil(t: number): [number, number] {
  const run = CAN.veilOut - CAN.veilZ, drop = CAN.veilTop - CAN.veilBot;
  return [CAN.veilZ + run * Math.pow(1 - t, 2.1), CAN.veilBot + drop * t];
}

/** One slab of canopy between heights yA (at z1) and yB (at z0). */
function slab(b: G, top: Surface, x0: number, x1: number, z0: number, z1: number, yF: number, yB = yF, under: Surface = M.ceiling) {
  const A: Vec3 = [x0, yF, z1], B: Vec3 = [x1, yF, z1], C: Vec3 = [x1, yB, z0], D: Vec3 = [x0, yB, z0];
  const dn = (p: Vec3): Vec3 => [p[0], p[1] - T, p[2]];
  slope(b, top, A, B, C, D);
  oquad(b, under, dn(A), dn(B), dn(C), dn(D), [0, -1, 0], [0, 0, x1 - x0, z1 - z0]);
  b.shade({ glow: 0.9 }, () => {
    oquad(b, M.goldEdge, A, B, dn(B), dn(A), [0, 0, 1]); oquad(b, M.goldEdge, D, C, dn(C), dn(D), [0, 0, -1]);
    oquad(b, M.goldEdge, A, D, dn(D), dn(A), [-1, 0, 0]); oquad(b, M.goldEdge, B, C, dn(C), dn(B), [1, 0, 0]);
  });
}

const SHADES = [[1, 1, 1], [1, 0.92, 0.78], [0.9, 0.93, 0.97]] as const;

function screen(b: G) {
  const { veilX0: x0, veilX1: x1 } = CAN, W = x1 - x0, D = 0.3;
  const glowAt = (t: number) => 0.55 + 0.75 * Math.exp(-t * 2.2);
  const N = 200, acc = [0];
  for (let j = 1; j <= N; j++) { const a = veil((j - 1) / N), c = veil(j / N); acc.push(acc[j - 1] + Math.hypot(c[0] - a[0], c[1] - a[1])); }
  const len = acc[N];
  const tOf = (s: number) => { let j = 1; while (j < N && acc[j] < s) j++; return Math.min(1, (j - 1 + (s - acc[j - 1]) / (acc[j] - acc[j - 1])) / N); };
  const at = (s: number) => {
    const t = tOf(s), [z, y] = veil(t), a = veil(Math.max(0, t - 0.01)), c = veil(Math.min(1, t + 0.01));
    const dz = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dz, dy);
    return { z, y, ny: -dz / l, nz: dy / l, t };
  };
  type Q = ReturnType<typeof at>;
  const face = (s: Surface, A: Q, B: Q, ua: number, ub: number, v0: number, v1: number, u0: number, u1: number, lip = 0) => {
    b.begin(s);
    const ay = A.y + A.ny * lip, az = A.z + A.nz * lip;
    const i = b.vert(x0 + ua, ay, az, 0, A.ny, A.nz, u0, v0);
    b.vert(x0 + ub, ay, az, 0, A.ny, A.nz, u1, v0); b.vert(x0 + ub, B.y, B.z, 0, B.ny, B.nz, u1, v1); b.vert(x0 + ua, B.y, B.z, 0, B.ny, B.nz, u0, v1);
    b.tri(i, i + 1, i + 2); b.tri(i, i + 2, i + 3);
  };
  if (b.lod === 0) {
    // Individual 1 × 0.5 m panels in three golds, with a narrow shadow gap under each row.
    const rows = Math.round(len / 0.5), cols = 16, pw = W / cols, rh = len / rows;
    for (let j = 0; j < rows; j++) {
      const A = at(j * rh), G0 = at(j * rh + 0.07), B = at((j + 1) * rh), off = (j % 2) * 0.5;
      face(M.veilSlots, A, G0, 0, W, 0, 0.07, 0, W);
      for (let i = -1; i < cols; i++) {
        const ua = Math.max(0, (i + off) * pw), ub = Math.min(W, (i + 1 + off) * pw);
        if (ub - ua < 0.01) continue;
        const c = SHADES[Math.floor(hash(j * 31 + i * 7 + 1) * 3)], k = 0.9 + 0.1 * hash(j * 3.1 + i * 1.7);
        // Each panel laps slightly over the row below.
        const s0 = j * rh + 0.07;
        b.shade({ tint: [c[0] * k, c[1] * k, c[2] * k], glow: glowAt(A.t) * (0.92 + 0.15 * hash(i + j * 0.37)) }, () => face(M.veilPanel, G0, B, ua + 0.01, ub - 0.01, s0 + 100, s0 + 100 + rh - 0.07, ua + 100, ub + 100, 0.04));
        if (A.y < 12) oquad(b, M.goldEdge, [x0 + ua, G0.y, G0.z], [x0 + ub, G0.y, G0.z], [x0 + ub, G0.y + G0.ny * 0.04, G0.z + G0.nz * 0.04], [x0 + ua, G0.y + G0.ny * 0.04, G0.z + G0.nz * 0.04], [0, -1, 0]);
      }
    }
  } else {
    b.shade({ glow: (_x, y) => glowAt((y - CAN.veilBot) / (CAN.veilTop - CAN.veilBot)) }, () =>
      b.grid(M.veil, 1, b.pick(1, 12, 5), (u, v) => { const q = at(v * len); return [x0 + u * W, q.y, q.z]; }, { size: [W, len] }));
  }
  // Underside, edges and supporting ribs.
  const nv = b.pick(20, 10, 5), inner = (u: number, v: number): Vec3 => { const q = at(v * len); return [x0 + u * W, q.y - q.ny * D, q.z - q.nz * D]; };
  b.grid(M.ceiling, 1, nv, inner, { flip: true, size: [W, len] });
  const lip = at(0);
  b.shade({ glow: 1.2 }, () => {
    oquad(b, M.goldEdge, [x0, lip.y, lip.z], [x1, lip.y, lip.z], inner(1, 0), inner(0, 0), [0, -1, 0]);
    for (let j = 0; j < nv; j++) for (const u of [0, 1]) {
      const A = at((j / nv) * len), B = at(((j + 1) / nv) * len), x = x0 + u * W;
      oquad(b, M.goldEdge, [x, A.y, A.z], [x, B.y, B.z], inner(u, (j + 1) / nv), inner(u, j / nv), [u ? 1 : -1, 0, 0]);
    }
  });
  if (b.lod < 2) for (let i = 1; i < 4; i++) {
    const x = x0 + (W * i) / 4;
    b.sweep(M.steel, Array.from({ length: nv + 1 }, (_, j): Vec3 => { const p = inner((x - x0) / W, j / nv); return [p[0], p[1] - 0.2, p[2] - 0.2]; }), [[-0.12, -0.2], [0.12, -0.2], [0.12, 0.2], [-0.12, 0.2]], { up: [1, 0, 0] });
  }
  // Branching prop under the lip.
  const foot: Vec3 = [x0 + 5.5, 0, veil(0.12)[0] - 4.5], fork: Vec3 = [x0 + 5.2, 3.6, veil(0.05)[0] - 3.4];
  b.strut(M.brass, foot, fork, 0.24, b.pick(8, 5, 3));
  for (const [dx, t] of [[-2.6, 0.06], [2.8, 0.06], [0, 0.22]]) { const [z, y] = veil(t); b.strut(M.brass, fork, [fork[0] + dx, y - 0.3, z - 0.3], 0.14, b.pick(6, 4, 3)); }
}


/** Branching steel tree column carrying the canopy. */
export function tree(b: G, x: number, z: number, y0: number, y1: number, spread: number) {
  const fork = y1 - Math.min(7, (y1 - y0) * 0.55), r = 0.12 + (y1 - y0) * 0.01, rad = b.pick(8, 5, 3);
  b.tube(M.steel, [[x, y0, z], [x, fork, z]], r, { radial: rad, caps: false });
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const knee: Vec3 = [x + dx * spread * 0.6, fork + (y1 - fork) * 0.6, z + dz * spread * 0.6];
    b.strut(M.steel, [x, fork, z], knee, r * 0.6, b.pick(6, 4, 3));
    if (b.lod < 2) for (const [ex, ez] of [[1.1, 0.3], [0.3, 1.1]]) b.strut(M.steel, knee, [x + dx * spread * ex, y1, z + dz * spread * ez], r * 0.4, 4);
    else b.strut(M.steel, knee, [x + dx * spread, y1, z + dz * spread], r * 0.5, 3);
  }
}

function roofCanopy(b: G) {
  const { hiX0, hiX1, hiZ0, hiZ1, glassZ0, loY, loX1, frontZ0, frontZ1, rearZ0, wellX0, wellX1 } = CAN;
  // Higher canopy over the Supreme Court court: glazed front strip, gold behind.
  slab(b, M.skylight, hiX0, hiX1, glassZ0, hiZ1, hiY(hiZ1), hiY(glassZ0), M.skylight);
  slab(b, M.goldRoof, hiX0, hiX1, hiZ0, glassZ0, hiY(glassZ0), hiY(hiZ0));
  if (b.lod === 0) {
    for (let x = hiX0; x <= hiX1 + 0.1; x += 2) b.beam(M.goldEdge, [x, hiY(glassZ0) + 0.08, glassZ0], [x, hiY(hiZ1) + 0.08, hiZ1], 0.16, 0.16);
    for (let z = glassZ0; z < hiZ1; z += 2) blk(b, M.goldEdge, hiX0, hiX1, hiY(z), hiY(z) + 0.12, z - 0.06, z + 0.06, 'tk');
    for (let x = hiX0 + 1.5; x < SC_R; x += 2) blk(b, M.steel, x - 0.06, x + 0.06, SC.wingTop, hiY(hiZ1) - T, hiZ1 - 1.2, hiZ1 - 1.05, '');
  }
  // Lower frame of canopy wrapping the City Hall roof garden.
  slab(b, M.goldRoof, CAN.veilX0, loX1, frontZ0, frontZ1, loY);
  // Darker louvred strip along the front band.
  horiz(b, M.goldDark, CH_L, loX1 - 4, frontZ1 - 6.5, frontZ1 - 3.5, loY + 0.04);
  if (b.lod === 0) {
    for (let x = CH_L; x < loX1 - 4; x += 1.2) blk(b, M.goldEdge, x, x + 0.12, loY, loY + 0.18, frontZ1 - 6.5, frontZ1 - 3.5, 't');
    // Fascia lip and underside beams.
    blk(b, M.goldEdge, CAN.veilX1, loX1, loY - 0.12, loY + 0.08, frontZ1 - 0.2, frontZ1 + 0.08);
    for (let x = CAN.veilX0 + 2; x < loX1; x += 4) blk(b, M.goldEdge, x - 0.1, x + 0.1, loY - T - 0.3, loY - T, frontZ0 + 0.2, frontZ1 - 0.2, 'b');
  }
  slab(b, M.goldRoof, CAN.veilX0, wellX0, hiZ0, frontZ0, loY);
  slab(b, M.goldRoof, wellX1, loX1, hiZ0, frontZ0, loY);
  slab(b, M.goldRoof, hiX0 - 1.5, loX1, rearZ0 + 5.5, hiZ0, loY, loY - 0.3);
  slab(b, M.goldDark, hiX0 - 1.5, loX1, rearZ0, rearZ0 + 5.5, loY - 0.3, loY - 0.6);
  // Clerestory closing the step between the two canopies.
  const yc = loY - T;
  oquad(b, M.terrace, [hiX1, yc, hiZ0], [hiX1, yc, hiZ1], [hiX1, hiY(hiZ1) - T, hiZ1], [hiX1, hiY(hiZ0) - T, hiZ0], [1, 0, 0]);
  if (b.lod < 2) {
    front(b, M.terrace, CAN.veilX0, hiX1, yc, hiY(hiZ1) - T, hiZ1);
    front(b, M.terrace, hiX0, SC_R, SC.wingTop, hiY(hiZ1) - T, hiZ1 - 1.2);
    oquad(b, M.terrace, [hiX0 + 1, SC.wingTop, hiZ0], [hiX0 + 1, SC.wingTop, hiZ1 - 1.2], [hiX0 + 1, hiY(hiZ1) - T, hiZ1 - 1.2], [hiX0 + 1, hiY(hiZ0) - T, hiZ0], [-1, 0, 0]);
    oquad(b, M.terrace, [hiX0, loY - 0.2, hiZ0], [hiX1, loY - 0.2, hiZ0], [hiX1, hiY(hiZ0) - T, hiZ0], [hiX0, hiY(hiZ0) - T, hiZ0], [0, 0, -1]);
    // Louvre clusters on the rear band.
    for (let g = 0; g < 7; g++) for (let i = 0; i < (b.lod ? 1 : 6); i++)
      b.block(M.louvre, -80 + g * 26 + i * 1.6, loY - 0.35, rearZ0 + 2.6, b.lod ? 8 : 1.1, 0.5, 2.2);
  }
  // Posts lifting the canopy off the City Hall deck.
  if (b.lod < 2) {
    for (let x = CH_L + 6; x < loX1; x += 14) {
      b.cylinder(M.steel, x, CH.deck, frontZ1 - 3, 0.16, loY - T - CH.deck, 6, { top: false });
      b.cylinder(M.steel, x, CH.deck, frontZ0 + 1.5, 0.16, loY - T - CH.deck, 6, { top: false });
      tree(b, x, rearZ0 + 7, CH.deck, loY - T - 0.2, 2.4);
    }
    for (let x = hiX0 + 10; x < SC.nInset - 5; x += 14) if (Math.abs(x - SC.x) > 9) tree(b, x, SC.rotZ, SC.rotY, hiY(SC.rotZ) - T, 4.5);
  }
  // Glazed roof rooms under the front band, with a timber terrace before them.
  const d = CH.deck, gx0 = CH.x - CH.inner + 3, gx1 = CH.x + CH.inner - 3;
  for (const [a, c] of [[gx0, CH.x - 30], [CH.x - 18, CH.x + 6], [CH.x + 14, gx1]]) {
    b.box(M.terrace, [a, d, frontZ0 + 1], [c, loY - T, frontZ1 - 5], { top: false });
    if (b.lod === 0) for (let x = a; x <= c + 0.01; x += (c - a) / Math.round((c - a) / 2)) blk(b, M.brass, x - 0.05, x + 0.05, d, loY - T, frontZ1 - 5, frontZ1 - 4.85, '');
  }
  if (b.lod === 0) for (let x = CH.x - 34; x < CH.x + 36; x += 6.5) {
    // Café tables on the terrace.
    b.cylinder(M.white, x, d + 0.72, frontZ1 - 2.2, 0.45, 0.05, 8); b.cylinder(M.dark, x, d, frontZ1 - 2.2, 0.05, 0.72, 4, { top: false });
    for (const s of [-0.8, 0.8]) { b.block(M.wood, x + s, d + 0.4, frontZ1 - 2.2, 0.45, 0.08, 0.45); b.block(M.wood, x + s * 1.25, d + 0.45, frontZ1 - 2.2, 0.06, 0.45, 0.45); b.block(M.dark, x + s, d, frontZ1 - 2.2, 0.08, 0.4, 0.08); }
  }
  for (let a = CH_L + 8; a < loX1 - 20; a += 26) b.box(M.terrace, [a, d, rearZ0 + 4], [a + 20, loY - T - 0.3, hiZ0 - 1], { top: false });
  if (b.lod < 2) {
    horiz(b, M.wood, CH.x - CH.inner, CH.x + CH.inner, frontZ1 - 4.5, CH.colZ - 0.2, d + 0.05);
  }
}


function garden(b: G) {
  const d = CH.deck, zc = ZC;
  // Pitched roof over the chamber between two courtyard skylights.
  const halves = [[CAN.wellX0 + 6, CH.x - 13], [CH.x + 13, CAN.wellX1 - 6]];
  for (const [a, c] of halves) {
    b.box(M.steel, [a - 0.4, d, zc - 8.4], [c + 0.4, d + 0.5, zc + 8.4], { top: false });
    hip(b, M.skylight, a - 0.4, c + 0.4, zc - 8.4, zc + 8.4, d + 0.5, 1.4, 6);
    if (b.lod < 2) b.box(M.white, [a + 4, d + 1, zc + 1.5], [c - 8, d + 2.0, zc + 4]);
    if (b.lod === 0) for (let x = a + 6; x < c - 5; x += 2) b.beam(M.steel, [x, d + 0.55, zc + 8.4], [x, d + 1.95, zc + 2.4], 0.12, 0.12);
  }
  b.block(M.wood, CH.x, d, zc, 22, 0.6, 18, { top: false });
  hip(b, M.slate, CH.x - 11, CH.x + 11, zc - 9, zc + 9, d + 0.6, 2.4, 8);
  b.box(M.steel, [CAN.wellX0 + 3, d, CAN.hiZ0 + 1], [CAN.wellX1 - 3, d + 1.2, CAN.hiZ0 + 3.5], { top: M.pv });
  if (b.lod === 2) return;
  horiz(b, M.wood, CAN.wellX0, CAN.wellX1, CAN.hiZ0, CAN.frontZ0, d + 0.03);
  for (const [x, z] of BEDPOS) {
    b.block(M.wood, x, d, z, 5, 0.5, 1.4, { top: M.soil });
    if (b.lod) b.block(M.hedge, x, d + 0.5, z, 4.6, 0.6, 1.1);
  }
}

export function canopy(b: G) {
  roofCanopy(b);
  screen(b);
  garden(b);
}
