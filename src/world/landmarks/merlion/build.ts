import type * as THREE from 'three';
import { defineBuild, ellipseRing, offsetRing, smoothstep, type MeshBuilder, type Vec2, type Vec3 } from '../_kit/kit';
import bake from './bake';
import { furniture } from './furniture';
import { P3, band, bed, dist2, every, face, mix2, slab, strip } from './geom';
import * as L from './layout';
import { detail } from './detail';
import { CUB_WAVES, farSurface, M, WAVES } from './materials';
import { FLOODS, GRID, pad, padAt } from './site';
import { buildWater } from './water';
import { waves } from './waves';

const { DECK, WATER, BED } = L;
const UP: Vec3 = [0, 1, 0];
const hash = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Paving laid along the river edge. */
function paving(b: MeshBuilder, ring: Vec2[]) {
  const c = Math.cos(GRID), s = Math.sin(GRID);
  b.at(0, 0, 0, GRID, () => b.cap(M.paving, ring.map(([x, z]): Vec2 => [x * c - z * s, x * s + z * c]), DECK));
}

function steps(b: MeshBuilder, line: Vec2[], ends: [Vec2, Vec2], openEnd: 0 | 1) {
  const n = b.pick(L.STEPS, L.STEPS, 1), drop = n === 1 ? 1.1 : L.RISE, tread = L.RUN / n;
  const lip = 0.2, at = (d: number) => L.offsetLine(line, d, ends);
  const k = openEnd ? line.length - 1 : 0, out: Vec3 = openEnd ? [0.28, 0, -0.96] : [0.9, 0, 0.44];
  // One step: riser falling from `hi` at offset d0, tread at `lo` out to d1.
  const step = (d0: number, d1: number, hi: number, lo: number, i: number) => {
    const I = at(d0), O = at(d1), N = at(d0 + 0.025);
    const wet = 1 - 0.35 * smoothstep(-1.6, -2.8, lo);
    b.shade({ tint: wet, ao: 0.6 + 0.4 * smoothstep(-3.2, -1.5, lo) }, () => {
      for (let e = 0; e < line.length - 1; e++) {
        const len = dist2(line[e], line[e + 1]), nx = -(line[e + 1][1] - line[e][1]) / len, nz = (line[e + 1][0] - line[e][0]) / len;
        const wall = (A: Vec2[], y0: number, y1: number) => face(b, M.riser, [P3(A[e], y0), P3(A[e + 1], y0), P3(A[e + 1], y1), P3(A[e], y1)], [nx, 0, nz]);
        if (b.near) {
          // chamfered nosing and a pale edge course
          const E = at(d1 - 0.1);
          wall(I, lo, hi - 0.025);
          face(b, M.pale, [P3(I[e], hi - 0.025), P3(I[e + 1], hi - 0.025), P3(N[e + 1], hi), P3(N[e], hi)], [nx * 0.7, 0.7, nz * 0.7]);
          face(b, M.tread, [P3(I[e], lo), P3(E[e], lo), P3(E[e + 1], lo), P3(I[e + 1], lo)], UP);
          face(b, M.pale, [P3(E[e], lo), P3(O[e], lo), P3(O[e + 1], lo), P3(E[e + 1], lo)], UP);
        } else {
          wall(I, lo, hi);
          face(b, M.tread, [P3(I[e], lo), P3(O[e], lo), P3(O[e + 1], lo), P3(I[e + 1], lo)], UP);
        }
        if (i === n - 1) face(b, M.quay, [P3(O[e], BED), P3(O[e + 1], BED), P3(O[e + 1], lo), P3(O[e], lo)], [nx, 0, nz]);
        if (b.near) for (let d = 4.5; d < len - 2.5; d += 9) {
          const p = at(d0 + tread / 4), u = d / len, c = mix2(p[e], p[e + 1], u);
          b.block(M.tread, c[0], lo, c[1], tread / 2, drop / 2, 2.4, { rotY: Math.atan2(-nz, nx), bevel: 0.02 });
        }
      }
      const p = I[k], q = O[k];
      face(b, M.quay, [P3(p, BED), P3(q, BED), P3(q, lo), P3(p, lo)], out);
    });
  };
  const I0 = at(lip);
  for (let e = 0; e < line.length - 1; e++) face(b, M.pale, [P3(line[e], DECK), P3(I0[e], DECK), P3(I0[e + 1], DECK), P3(line[e + 1], DECK)], UP);
  face(b, M.quay, [P3(line[k], BED), P3(I0[k], BED), P3(I0[k], DECK), P3(line[k], DECK)], out);
  for (let i = 0; i < n; i++) step(lip + i * tread, lip + (i + 1) * tread, DECK - i * drop, DECK - (i + 1) * drop, i);
}

/** Stainless balustrade: curved flat-bar posts, round handrail, infill bars and a lit kerb. `line` runs with the water on its right. */
function railing(b: MeshBuilder, line: Vec2[], lit = true) {
  const path = (h: number, o = 0) => (o ? L.offsetLine(line, o) : line).map((p) => P3(p, DECK + h));
  b.tube(M.steel, path(1.1), b.pick(0.03, 0.06), { radial: b.pick(8, 3) });
  if (b.near) {
    for (const h of [0.22, 0.4, 0.58, 0.76, 0.94]) b.tube(M.wire, path(h), 0.012, { radial: 4, caps: false });
    b.sweep(M.coping, path(0), [[-0.12, 0], [0.12, 0], [0.12, 0.06], [0.1, 0.08], [-0.1, 0.08], [-0.12, 0.06]], { caps: true });
    if (lit) {
      b.tube(M.led, path(1.06, 0.01), 0.012, { radial: 3, caps: false });
      b.tube(M.led, path(0.1, 0.08), 0.012, { radial: 3, caps: false });
    }
  }
  for (let i = 0; i < line.length - 1; i++) {
    const p = line[i], q = line[i + 1], len = dist2(p, q), m = Math.ceil(len / b.pick(2, 5));
    const rot = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
    for (let j = 0; j < m + (i === line.length - 2 ? 1 : 0); j++) {
      const [x, z] = mix2(p, q, j / m);
      if (!b.near) { b.strut(M.steel, [x, DECK, z], [x, DECK + 1.1, z], 0.05, 3); continue; }
      b.at(x, DECK, z, rot, () => {
        b.block(M.steel, 0, 0.08, 0.04, 0.14, 0.015, 0.16);
        // bowed post leaning out over the water
        b.sweep(M.steel, [[0, 0.08, 0.08], [0, 0.4, 0.07], [0, 0.7, 0.04], [0, 0.95, 0.01], [0, 1.09, 0]], [[-0.012, -0.04], [0.012, -0.04], [0.012, 0.04], [-0.012, 0.04]], { up: [0, 0, 1] });
      });
    }
  }
}

function pier(b: MeshBuilder) {
  paving(b, offsetRing(L.PIER, 0.15));
  // Fascia over a recessed, shadowed undercroft; the geo shoreline fills the volume beneath the deck.
  b.extrude(M.concrete, offsetRing(L.PIER, 0.2), -0.5, DECK, { top: false, bottom: b.lod < 2, smooth: 0 });
  b.extrude(M.under, offsetRing(L.PIER, 0.06), BED, -0.5, { top: false, smooth: 0 });
  if (b.lod === 2) return;
  railing(b, L.PIER_RAIL);
  const back = [...L.PIER_OPEN].reverse();
  const piles = L.offsetLine(back, -0.3);
  for (const { p, d } of every(piles, b.pick(6, 12))) {
    b.shade({ tint: (_x, y) => 0.6 + 0.4 * smoothstep(WATER, WATER + 1.2, y) }, () => b.cylinder(M.concrete, p[0], -8.5, p[1], 0.32, 8.05, b.pick(12, 6), { top: false }));
    if (b.near) {
      b.block(M.concrete, p[0], -0.95, p[1], 0.9, 0.45, 0.8, { rotY: Math.atan2(-d[1], d[0]), bottom: true });
      b.cylinder(M.under, p[0], WATER - 0.5, p[1], 0.33, 1.1, 12, { top: false });
    }
  }
  if (b.near) {
    // drip edge and a recessed joint along the fascia
    b.extrude(M.coping, offsetRing(L.PIER, 0.24), -0.08, DECK - 0.005, { top: false, bottom: true, smooth: 0 });
    b.extrude(M.joint, offsetRing(L.PIER, 0.205), -0.32, -0.29, { top: false, smooth: 0 });
    for (const { p, d } of every(L.offsetLine(back, -0.2), 3)) b.block(M.joint, p[0], -0.5, p[1], 0.03, 0.42, 0.012, { rotY: Math.atan2(-d[1], d[0]), top: false });
  }
}

const POOL_Y = DECK + 0.3, WATER_Y = DECK + 0.24;

/** Individually laid granite courses around the bastion. */
function masonry(b: MeshBuilder, ring: Vec2[], y0: number, y1: number) {
  const loop = [...ring, ring[0]], acc = [0];
  for (let i = 1; i < loop.length; i++) acc.push(acc[i - 1] + dist2(loop[i - 1], loop[i]));
  const total = acc[acc.length - 1];
  const at = (d: number): Vec2 => {
    d = ((d % total) + total) % total;
    let i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
    return mix2(loop[i - 1], loop[i], (d - acc[i - 1]) / (acc[i] - acc[i - 1]));
  };
  const rows = Math.round((y1 - y0) / 0.38), h = (y1 - y0) / rows, cols = Math.round(total / 0.8), w = total / cols;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const d = (c + (r % 2) * 0.5) * w, a = at(d + 0.012), e = at(d + w - 0.012), m = mix2(a, e, 0.5);
    const l = dist2(a, e), nx = (e[1] - a[1]) / l, nz = -(e[0] - a[0]) / l;
    const ya = y0 + r * h + 0.01, yb = ya + h - 0.02, k = hash(r * 91 + c), o = 0.03 + 0.025 * hash(r * 17 + c * 3);
    const nose = smoothstep(4.4, 6.2, m[0]) * (1 - smoothstep(0.5, 3, Math.abs(m[1])));
    const tone = (0.82 + 0.3 * k) * (1 - 0.4 * nose) * (0.6 + 0.4 * smoothstep(-3.2, -1.8, ya));
    const F = (t: number, y: number, off: number): Vec3 => { const q = mix2(a, e, t); return [q[0] + nx * off, y, q[1] + nz * off]; };
    const bv = 0.02, t = bv / l;
    const outer = [F(0, ya, 0), F(1, ya, 0), F(1, yb, 0), F(0, yb, 0)], inner = [F(t, ya + bv, o), F(1 - t, ya + bv, o), F(1 - t, yb - bv, o), F(t, yb - bv, o)];
    const tx = (e[0] - a[0]) / l, tz = (e[1] - a[1]) / l;
    const side: Vec3[] = [[nx, -1, nz], [nx + tx, 0, nz + tz], [nx, 1, nz], [nx - tx, 0, nz - tz]];
    b.shade({ tint: tone }, () => {
      face(b, M.block, inner, [nx, 0, nz]);
      for (let s = 0; s < 4; s++) face(b, M.block, [outer[s], outer[(s + 1) % 4], inner[(s + 1) % 4], inner[s]], side[s]);
    });
  }
}

function bastion(b: MeshBuilder) {
  const n = b.pick(32, 12, 5);
  const outer = L.bastion(L.BAST_W, L.BAST_REAR, L.BAST_NOSE, n), inner = L.bastion(L.POOL.w, L.POOL.x0, L.POOL.x1, n, 2.3);
  const lip = L.bastion(L.BAST_W + 0.08, L.BAST_REAR - 0.08, L.BAST_NOSE, n);
  if (b.near) {
    b.shade({ tint: 0.55 }, () => b.extrude(M.granite, outer, WATER - 0.6, POOL_Y - 0.12, { top: false, smooth: 40 }));
    masonry(b, outer, WATER - 0.5, POOL_Y - 0.12);
    b.extrude(M.coping, lip, POOL_Y - 0.12, POOL_Y - 0.03, { top: false, smooth: 40 });
    b.cap(M.coping, lip, POOL_Y - 0.12, true, [outer]);
    const top = L.bastion(L.BAST_W + 0.05, L.BAST_REAR - 0.05, L.BAST_NOSE, n);
    band(b, M.coping, lip, POOL_Y - 0.03, top, POOL_Y, 1);
    band(b, M.coping, top, POOL_Y, inner, POOL_Y);
    band(b, M.coping, inner, POOL_Y, inner, WATER_Y, 2);
  } else {
    const nose = (x: number, z: number) => smoothstep(4.4, 6.2, x) * (1 - smoothstep(0.5, 3, Math.abs(z)));
    b.shade({ tint: (x, y, z) => (1 - 0.4 * nose(x, z)) * (0.55 + 0.45 * smoothstep(-3.2, -1.8, y)) },
      () => b.extrude(M.graniteFar, outer, -8.5, POOL_Y - 0.1, { top: false, rows: b.pick(6, 3, 1), smooth: 40 }));
    b.extrude(M.coping, lip, POOL_Y - 0.1, POOL_Y, { holes: b.lod < 2 ? [inner] : [], top: b.lod < 2 ? true : M.pool, smooth: 40 });
  }
  if (b.lod < 2) b.cap(M.pool, inner, WATER_Y);
  waves(b, { x0: -2.7, x1: 4.3, hw: 2.4, y0: WATER_Y - 0.05, h: 1.35, fins: b.pick(5, 3, 1), core: 0.7 }, WAVES, b.pick(40, 12, 5));
  if (b.lod === 2) return;
  for (const [x, z] of FLOODS) b.at(x, WATER_Y, z, Math.atan2(-x, -z), () => {
    if (!b.near) { b.block(M.darkMetal, 0, 0, 0, 0.3, 0.22, 0.22); return; }
    b.block(M.darkMetal, 0, 0, 0, 0.4, 0.03, 0.12);
    for (const s of [-0.18, 0.18]) b.block(M.darkMetal, s, 0, 0, 0.02, 0.18, 0.05);
    b.save().translate(0, 0.16, 0).rotateX(0.35);
    b.block(M.steel, 0, -0.08, 0, 0.32, 0.16, 0.26, { bottom: true });
    b.box(M.spotGlow, [-0.13, 0.08, -0.1], [0.13, 0.09, 0.1]);
    b.restore();
  });
  // Curved planter wrapping the landward side of the bastion.
  const ring = [...L.hedge(1.0, b.pick(20, 8)), ...L.hedge(0.06, b.pick(20, 8)).reverse()];
  bed(b, M.coping, M.soil, ring, DECK, DECK + 0.34, 0.16, 40);
}

function cub(b: MeshBuilder) {
  const [x, y, z] = L.CUB, seg = b.pick(48, 16, 8), R = L.CUB_R, top = 0.56;
  if (b.lod === 2) { b.cylinder(M.blackStone, x, DECK, z, R, top - DECK, seg); b.block(CUB_WAVES.sets[0].top, x, top, z, 1.3, y - top + 0.1, 0.7); return; }
  const prof: Vec2[] = b.near
    ? [[R - 0.05, DECK], [R - 0.05, DECK + 0.08], [R, DECK + 0.08], [R, top - 0.1], [R + 0.04, top - 0.09], [R + 0.04, top - 0.03], [R + 0.01, top], [R - 0.17, top], [R - 0.2, top - 0.03], [R - 0.2, top - 0.1]]
    : [[R, DECK], [R, top], [R - 0.18, top], [R - 0.18, top - 0.1]];
  b.lathe(M.blackStone, prof, x, 0, z, seg);
  b.cap(M.pool, ellipseRing(x, z, R - 0.17, R - 0.17, seg), top - 0.06);
  if (b.near) {
    b.lathe(M.band, [[R + 1.3, DECK + 0.012], [R - 0.05, DECK + 0.012]], x, 0, z, seg);
    b.lathe(M.pale, [[R + 1.5, DECK + 0.012], [R + 1.3, DECK + 0.012]], x, 0, z, seg);
  }
  b.at(x, 0, z, Math.PI, () => waves(b, { x0: -0.75, x1: 1.0, hw: 0.7, y0: top - 0.1, h: 0.42, fins: b.pick(3, 1), core: 0.16 }, CUB_WAVES, b.pick(20, 6)));
}

/** Flush inlays, drains and covers; nothing here obstructs the drive corridors. */
function inlays(b: MeshBuilder) {
  const y = DECK + 0.01;
  const g = pad(-26, 2, 1, 1);
  // Banded crossing where the real plaza steps up toward the trees.
  for (let i = 0; i < 5; i++) strip(b, i % 2 ? M.band : M.pale, padAt(g, 13 + i * 0.5, -17), padAt(g, 13 + i * 0.5, 17), i % 2 ? 0.1 : 0.22, y);
  // Cross bands on the paving grid.
  for (const [u, v0, v1] of [[-8, -9, 14], [6, -14, 14]] as const) strip(b, M.band, padAt(g, u, v0), padAt(g, u, v1), 0.3, y + 0.004);
  for (const [v, u0, u1] of [[-9, -12, 12.5], [10, -16, 12.5]] as const) strip(b, M.band, padAt(g, u0, v), padAt(g, u1, v), 0.3, y + 0.004);
  // Edge course and slot drain along the head of the steps.
  for (const [line, ends] of [[L.SOUTH_STEPS, L.SOUTH_ENDS], [L.NORTH_STEPS, L.NORTH_ENDS]] as const) {
    const A = L.offsetLine(line, -0.5, ends), B = L.offsetLine(line, -0.75, ends);
    for (let i = 1; i < line.length; i++) {
      face(b, M.band, [P3(line[i - 1], y), P3(line[i], y), P3(A[i], y), P3(A[i - 1], y)], UP);
      face(b, M.grate, [P3(A[i - 1], y), P3(A[i], y), P3(B[i], y), P3(B[i - 1], y)], UP);
    }
  }
  // Drain around the planter.
  const D0 = L.hedge(1.0, 20), D1 = L.hedge(1.25, 20);
  for (let i = 1; i < D0.length; i++) face(b, M.grate, [P3(D0[i - 1], y), P3(D0[i], y), P3(D1[i], y), P3(D1[i - 1], y)], UP);
  // Pier deck border and access covers.
  const R0 = L.offsetLine(L.PIER_RAIL, 0.6), R1 = L.offsetLine(L.PIER_RAIL, 0.9);
  for (let i = 1; i < R0.length; i++) face(b, M.band, [P3(R0[i - 1], y), P3(R0[i], y), P3(R1[i], y), P3(R1[i - 1], y)], UP);
  for (const [x, z] of [[-6, -15], [-9, 6], [-27, 10], [-12, -6], [24, -17]]) b.at(x, y, z, GRID, () => {
    b.cap(M.darkMetal, [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]], 0.008);
    b.cap(M.band, [[-0.35, -0.35], [0.35, -0.35], [0.35, 0.35], [-0.35, 0.35]], 0.012);
  });
}

/** Eases the land edges down into the surrounding ground, keeping the paving grid. */
function edgeRamp(b: MeshBuilder) {
  const c = Math.cos(GRID), s = Math.sin(GRID), A = L.LAND_EDGE, B = L.offsetLine(A, L.EDGE_RUN);
  b.begin(M.paving);
  const V = ([x, z]: Vec2, y: number, n: Vec3) => b.vert(x, y, z, n[0], n[1], n[2], x * c - z * s, -(x * s + z * c));
  for (let i = 1; i < A.length; i++) {
    const p = A[i - 1], q = A[i], l = dist2(p, q), k = L.DECK / L.EDGE_RUN;
    const n: Vec3 = [(-(q[1] - p[1]) / l) * k, 1, ((q[0] - p[0]) / l) * k];
    const v = [V(p, DECK, n), V(q, DECK, n), V(B[i], -0.03, n), V(B[i - 1], -0.03, n)];
    b.tri(v[0], v[2], v[1]); b.tri(v[0], v[3], v[2]);
  }
  for (const [i, e] of [[0, 1], [A.length - 1, A.length - 2]]) {
    const l = dist2(A[e], A[i]);
    face(b, M.band, [P3(A[i], -0.6), P3(B[i], -0.6), P3(B[i], -0.03), P3(A[i], DECK)], [(A[i][0] - A[e][0]) / l, 0, (A[i][1] - A[e][1]) / l]);
  }
}

function plaza(b: MeshBuilder) {
  paving(b, L.PLAZA);
  // Overlap the Jubilee Bridge deck so no seam opens at the landing.
  paving(b, [L.J2, L.J, [L.J[0] - 0.1, L.J[1] - 0.3], [L.J2[0] - 0.1, L.J2[1] - 0.3]]);
  // Quay walls only where the plaza meets the water.
  const shore: Vec2[] = [L.H, L.G, L.F, L.E], river: Vec2[] = [L.PLAZA[L.PLAZA.length - 3], L.J2];
  b.wall(M.quay, shore, BED, DECK, { smooth: 0 });
  b.wall(M.quay, river, BED, DECK, { smooth: 0 });
  edgeRamp(b);
  b.wall(M.band, L.offsetLine(L.LAND_EDGE, L.EDGE_RUN), -0.6, -0.03, { smooth: 0 });
  if (b.lod === 2) return;
  railing(b, [[L.H[0] - 0.3, L.H[1]], [L.G[0] - 0.4, L.G[1] + 0.2]], false);
  railing(b, L.RIVER_RAIL);
  if (b.near) {
    inlays(b);
    slab(b, M.coping, [...L.RIVER_EDGE, ...L.offsetLine(L.RIVER_EDGE, 0.6).reverse()], DECK - 0.3, DECK + 0.005, 0.01);
  }
}

export default defineBuild({
  bake,
  async build(b, lod, ctx) {
    if (lod === 2) b.remap = farSurface;
    plaza(b);
    pier(b);
    steps(b, L.SOUTH_STEPS, L.SOUTH_ENDS, 0);
    steps(b, L.NORTH_STEPS, L.NORTH_ENDS, 1);
    bastion(b);
    cub(b);
    furniture(b);
    detail(b);
    buildWater(b);
    // All LODs share one KTX2 atlas; its emissive map carries the floodlight irradiance.
    const g = await ctx.loadGlb('merlion.glb', { lightGain: 2.2 });
    const m = g?.getObjectByName(`lod${lod}`) as THREE.Mesh | undefined;
    if (m) {
      const mat = m.material as THREE.MeshStandardMaterial;
      for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 4;
      b.add(m);
    }
  },
});
