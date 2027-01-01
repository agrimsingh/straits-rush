import type * as THREE from 'three';
import type { MeshBuilder, Surf } from '../_kit/kit';
import { bar, bx, chamfer, face, mix, place, plate, range, rect, skin, type P2, type P3 } from '../_river-bridges/shape';
import { NX, NY, NZ, rivet, sheet, side } from './geom';
import { curl, iron, lantern } from './lamps';
import { BRACES, braceY, CHORD, GH, GIRDERS, HALF, LAMP_DROP, lowY, nodeZ, PANELS, topY } from './layout';
import { S } from './look';

const DOWN: P3 = [0, -1, 0];

function gusset(b: MeshBuilder, s: Surf, pts: P2[], t: number, m: THREE.Matrix4) {
  b.shade({ phase: -1 }, () => plate(b, s, pts, [], t, m));
}

/** Riveted diagonal: a flat plate stiffened by angle flanges, the lower one standing proud of the face. */
function member(b: MeshBuilder, a: P3, c: P3, w: number, out: number, flange = true) {
  if (b.lod === 2) return bar(b, S.web, a, c, w * 1.4, 0.4, NX, 'flat');
  if (b.lod === 1) return bar(b, S.web, a, c, w, 2 * GH - 0.1, NX);
  b.shade({ phase: w }, () => bar(b, S.web, a, c, w, 0.05, NX));
  const dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dy, dz), oy = (-dz / l) * (w / 2 - 0.02), oz = (dy / l) * (w / 2 - 0.02);
  const sh = (p: P3, k: number, o: number): P3 => [p[0] + out * o, p[1] + oy * k, p[2] + oz * k];
  const k = oy < 0 ? 1 : -1;
  const t = Math.min(0.2, 0.35 / l);
  bar(b, S.web, sh(mix(a, c, t), k, 0.02), sh(mix(a, c, 1 - t), k, 0.02), 0.035, 0.2, NX);
  if (flange) bar(b, S.lacing, sh(a, -k, -0.07), sh(c, -k, -0.07), 0.035, 0.14, NX);
}

/** Lacing that ties the two plates of a diagonal together across the girder. */
function tie(b: MeshBuilder, x: number, a: P3, c: P3, w: number) {
  const dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dy, dz);
  let oy = (-dz / l) * (w / 2 - 0.04), oz = (dy / l) * (w / 2 - 0.04);
  if (oy > 0) { oy = -oy; oz = -oz; }
  const n = Math.max(3, Math.round((l - 1.6) / 0.55)), t0 = 0.8 / l, h = GH - 0.1;
  const P = (i: number, s: number): P3 => { const p = mix(a, c, t0 + ((1 - 2 * t0) * i) / n); return [x + s * h, p[1] + oy, p[2] + oz]; };
  const nrm: P3 = [0, oy / (w / 2 - 0.04), oz / (w / 2 - 0.04)];
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1;
    bar(b, S.lacing, P(i, s), P(i + 1, -s), 0.08, 0.02, nrm, 'flat');
  }
}

/** Concave-sided gusset outline. `dir` points along the diagonal that leaves this node (0 for both ways). */
function gussetShape(z: number, base: (z: number) => number, up: number, reach: number, dir: number): P2[] {
  const sideOf = (s: number): P2[] => {
    const long = dir === 0 || dir === s, L = long ? 1.05 : 0.55, drop = long ? reach : reach * 0.55;
    return range(0, 1, 4).map((t): P2 => {
      const zz = z + s * (L + (0.3 - L) * t), q = 1 - (1 - t) ** 2;
      return [zz, base(zz) + up * (0.12 + (drop - 0.12) * q * (0.55 + 0.45 * t))];
    });
  };
  const A = sideOf(-1), B = sideOf(1).reverse();
  return [[A[0][0], base(A[0][0]) - up * 0.12], ...A, ...B, [B[4][0], base(B[4][0]) - up * 0.12]];
}

function chord(b: MeshBuilder, x: number) {
  const lod = b.lod, zs = range(-HALF, HALF, b.pick(PANELS, 12, 6));
  const h = CHORD, g = GH;
  const vert = (o: number, y0: number, y1: number) => zs.map((z): P3[] => [[x + o, topY(z) + y0, z], [x + o, topY(z) + y1, z]]);
  const flat = (o0: number, o1: number, y: number) => zs.map((z): P3[] => [[x + o0, topY(z) + y, z], [x + o1, topY(z) + y, z]]);
  if (lod === 0) {
    // Inverted trough: two riveted webs, an overhanging cover plate and angle flanges.
    for (const f of [-1, 1]) {
      b.shade({ phase: h }, () => sheet(b, S.steel, vert(f * g, -h, -0.04), [f, 0, 0], { uv: (i, j) => [zs[i] + HALF, j * h] }));
      b.shade({ ao: 0.55, glow: 0.4 }, () => sheet(b, S.steel, vert(f * (g - 0.04), -h, -0.04), [-f, 0, 0]));
      sheet(b, S.steel, vert(f * (g + 0.1), -0.06, 0.01), [f, 0, 0]);
      sheet(b, S.steel, vert(f * (g + 0.07), -h, -h + 0.05), [f, 0, 0]);
      sheet(b, S.steel, flat(f * g, f * (g + 0.07), -h + 0.05), NY);
      sheet(b, S.steel, flat(f * (g - 0.16), f * (g + 0.07), -h), DOWN);
    }
    b.shade({ phase: 0.92 }, () => sheet(b, S.steel, flat(-g - 0.1, g + 0.1, 0.01), NY, { uv: (i, j) => [zs[i] + HALF, j * 0.92] }));
    b.shade({ ao: 0.5 }, () => sheet(b, S.steel, flat(-g - 0.1, g + 0.1, -0.06), DOWN));
    // Lacing across the open underside of the trough.
    for (let i = 1; i < PANELS - 1; i++) for (let k = 0; k < 4; k++) {
      const za = nodeZ(i + k / 4), zb = nodeZ(i + (k + 1) / 4), s = k % 2 ? 1 : -1;
      bar(b, S.lacing, [x - s * 0.24, topY(za) - h + 0.02, za], [x + s * 0.24, topY(zb) - h + 0.02, zb], 0.07, 0.02, NY, 'flat');
    }
  } else {
    skin(b, S.steel, zs.map((z) => rect(2 * g + 0.12, h, x, topY(z) - h / 2).map(([a, c]): P3 => [a, c, z])), { closed: true, hard: true });
  }
  // Lower chord
  const low = lod === 0 ? chamfer(2 * g + 0.04, 0.7, 0.03) : rect(2 * g, 0.7);
  skin(b, S.steel, zs.map((z) => low.map(([a, c]): P3 => [x + a, lowY(z) - 0.1 + c, z])), { closed: true, hard: true });
}

function vertical(b: MeshBuilder, x: number, z: number, y0: number, y1: number, dir: number) {
  const n = Math.max(2, Math.round((y1 - y0 - 1.5) / 0.42));
  for (const f of [-1, 1]) {
    const o = x + f * (GH - 0.06);
    for (const e of [-1, 1]) {
      bx(b, S.web, o - 0.025, y0, z + e * 0.19 - 0.06, o + 0.025, y1, z + e * 0.19 + 0.06, 'bt');
      bx(b, S.lacing, o - 0.06, y0, z + e * 0.24 - 0.015, o + 0.06, y1, z + e * 0.24 + 0.015, 'bt');
    }
    const la = y0 + 0.8, lb = y1 - 0.7;
    for (let j = 0; j < n; j++) {
      const ya = la + ((lb - la) * j) / n, yb = la + ((lb - la) * (j + 1)) / n;
      bar(b, S.lacing, [o, ya, z - 0.17], [o, yb, z + 0.17], 0.08, 0.02, NX);
      bar(b, S.lacing, [o - f * 0.025, ya, z + 0.17], [o - f * 0.025, yb, z - 0.17], 0.08, 0.02, NX, 'flat');
    }
    for (const y of [la - 0.1, lb + 0.1]) bx(b, S.web, o - 0.03, y - 0.14, z - 0.2, o + 0.03, y + 0.14, z + 0.2, 'bt');
    const m = side(x + f * (GH + 0.015));
    const reach = Math.min(1.15, (y1 - y0) * 0.3);
    gusset(b, S.steel, gussetShape(z, (q) => topY(q) - CHORD, -1, reach, dir), 0.03, m);
    gusset(b, S.steel, gussetShape(z, (q) => lowY(q) + 0.2, 1, reach * 0.95, -dir), 0.03, m);
  }
  // Diaphragms between the two faces
  for (const t of [0.35, 0.65]) { const y = y0 + (y1 - y0) * t; bx(b, S.lacing, x - GH + 0.08, y, z - 0.15, x + GH - 0.08, y + 0.03, z + 0.15, 'xX'); }
}

/** Solid plated end panel with stiffeners and modelled rivets. */
function endPanel(b: MeshBuilder, x: number, za: number, zb: number) {
  const q: P2[] = [[za, lowY(za)], [zb, lowY(zb)], [zb, topY(zb) - CHORD + 0.1], [za, topY(za) - CHORD + 0.1]];
  if (b.lod) { plate(b, S.steel, q, [], 2 * GH, side(x), b.lod === 1); return; }
  const dir = Math.sign(zb - za);
  for (const f of [-1, 1]) {
    const o = x + f * (GH - 0.04);
    gusset(b, S.steel, q, 0.05, side(o));
    for (const t of [0.02, 0.36, 0.68, 0.99]) {
      const z = za + (zb - za) * t, y1 = topY(z) - CHORD;
      // Paired angle stiffeners
      bx(b, S.steel, o - 0.05, lowY(z), z - 0.16, o + 0.05, y1, z + 0.16, 'bt');
      for (const d of [-0.03, 0.03]) bx(b, S.steel, o, lowY(z), z + d - 0.015, o + f * 0.17, y1, z + d + 0.015, 'bt' + (f > 0 ? 'x' : 'X'));
    }
    b.begin(S.rivet);
    for (const t of [0.02, 0.36, 0.68, 0.99]) for (const d of [-0.11, 0.11]) {
      const z = za + (zb - za) * t + d;
      for (let y = lowY(z) + 0.4; y < topY(z) - CHORD - 0.08; y += 0.15) rivet(b, [o + f * 0.05, y, z], [f, 0, 0], 0.024);
    }
  }
  const y0 = lowY(za), y1 = topY(za);
  gusset(b, S.steel, [[-GH, y0], [GH, y0], [GH, y1], [-GH, y1]], 0.06, place(x, 0, za));
  b.begin(S.rivet);
  gusset(b, S.steel, [[-GH + 0.06, y1 - 1.7], [GH - 0.06, y1 - 1.7], [GH - 0.06, y1 - 0.02], [-GH + 0.06, y1 - 0.02]], 0.03, place(x, 0, za - dir * 0.045));
  b.begin(S.rivet);
  for (const o of [-0.24, -0.1, 0.1, 0.24]) for (let y = y0 + 0.4; y < y1 - 0.1; y += 0.17) rivet(b, [x + o, y, za - dir * (y > y1 - 1.7 ? 0.06 : 0.03)], [0, 0, -dir], 0.028);
}

export function truss(b: MeshBuilder, x: number) {
  const lod = b.lod;
  chord(b, x);
  const lo = (i: number, o = 0): P3 => [x + o, lowY(nodeZ(i)), nodeZ(i)];
  const hi = (i: number, o = 0, d = CHORD - 0.1): P3 => [x + o, topY(nodeZ(i)) - d, nodeZ(i)];
  const faces = lod === 0 ? [-GH + 0.07, GH - 0.07] : [0];
  for (let i = 0; i <= PANELS; i++) {
    const z = nodeZ(i), y0 = lowY(z), y1 = topY(z) - CHORD + 0.05, k = Math.min(i, PANELS - i);
    if (k > 1) {
      if (lod === 2) { if (i % 2 === 0) bar(b, S.steel, lo(i), hi(i, 0, 0.5), 0.55, 0.5, NX, 'flat'); }
      else if (lod === 1) bar(b, S.web, lo(i), hi(i), 0.45, 2 * GH, NX);
      else {
        vertical(b, x, z, y0, y1, k >= 6 ? 0 : i < PANELS / 2 ? 1 : -1);
        // Uplight fittings beside the girder foot
        for (const f of [-1, 1]) {
          const o = x + f * (GH + 0.14);
          bx(b, S.iron, o - 0.08, y0 + 0.1, z - 0.14, o + 0.08, y0 + 0.36, z + 0.14, 'bt');
          b.begin(S.led); face(b, [[o - 0.08, y0 + 0.36, z - 0.14], [o + 0.08, y0 + 0.36, z - 0.14], [o + 0.08, y0 + 0.36, z + 0.14], [o - 0.08, y0 + 0.36, z + 0.14]], NY);
        }
      }
    }
    if (i === PANELS) break;
    const p = Math.min(i, PANELS - 1 - i), dir = i < PANELS / 2 ? 1 : -1;
    const A = dir > 0 ? i : i + 1, B = A + dir; // A is the outer node
    if (p === 0) { endPanel(b, x, nodeZ(A), nodeZ(B)); continue; }
    const w = p < 4 ? 0.46 : 0.38;
    for (const f of faces) {
      const out = Math.sign(f);
      if (p >= 6) {
        member(b, hi(A, f), lo(B, f), 0.3, out);
        member(b, lo(A, f * 1.06), hi(B, f * 1.06), 0.3, out);
        if (lod === 0) { const c = mix(hi(A, f), lo(B, f), 0.5); gusset(b, S.steel, [[c[2] - 0.3, c[1]], [c[2], c[1] - 0.4], [c[2] + 0.3, c[1]], [c[2], c[1] + 0.4]], 0.03, side(c[0] + out * 0.05)); }
      } else {
        member(b, hi(A, f), lo(B, f), w, out);
        // Mid-height strut across the taller single-diagonal panels
        if (p >= 4 && lod === 0) bar(b, S.web, mix(lo(A, f * 0.9), hi(A, f * 0.9), 0.42), mix(lo(B, f * 0.9), hi(B, f * 0.9), 0.42), 0.16, 0.08, NX);
        if (p <= 2 && lod < 2) {
          // Doubled diagonals near the bearings
          const sh = (v: P3, d: number): P3 => [v[0] + out * 0.015, v[1], v[2] + d];
          member(b, sh(hi(A, f), dir * 0.85), sh(lo(B, f), dir * 0.85), w, out, false);
          member(b, mix(sh(hi(A, f), 0), lo(A, f), 0.42), sh(lo(B, f), -dir * 1.1), w, out, false);
        }
        if (p === 1 && lod === 0) {
          const za = nodeZ(A), zt = za + dir * 2.2;
          gusset(b, S.web, [[za, lowY(za)], [za + dir * 1.1, lowY(za)], [za, topY(za) - CHORD]], 0.04, side(x + f));
          gusset(b, S.steel, [[za, topY(za) - 0.6], [zt, topY(zt) - 0.6], [za, topY(za) - 1.8]], 0.04, side(x + f * 1.12));
        }
      }
    }
    if (lod === 0 && p >= 3) tie(b, x, hi(A), lo(B), p >= 6 ? 0.3 : w);
  }
}

/** Arched, latticed cross bracing over each carriageway. */
export function braces(b: MeshBuilder) {
  const lod = b.lod, D = 0.5;
  for (const i of BRACES) {
    const z = nodeZ(i);
    for (let g = 0; g < 2; g++) {
      const x0 = GIRDERS[g] + GH, x1 = GIRDERS[g + 1] - GH;
      const P = (t: number, dy = 0, dz = 0): P3 => [x0 + (x1 - x0) * t, braceY(z, t) + dy, z + dz];
      const N = b.pick(16, 8, 4), ts = range(0, 1, N);
      if (lod === 2) { for (let j = 0; j < N; j++) bar(b, S.steel, P(ts[j], D / 2), P(ts[j + 1], D / 2), D, 0.3, NZ, 'flat'); continue; }
      b.shade({ glow: 1.6 }, () => {
        for (const dy of [0.04, D - 0.04]) b.sweep(S.steel, ts.map((t) => P(t, dy)), rect(0.32, 0.07));
        if (lod === 1) sheet(b, S.laceWeb, ts.map((t) => [P(t, 0.05), P(t, D - 0.05)]), NZ, { uv: (k, j) => [ts[k] * 9, j] });
        else {
          for (const f of [-1, 1]) for (let j = 0; j < N; j++) {
            bar(b, S.lacing, P(ts[j], 0.07, f * 0.12), P(ts[j + 1], D - 0.07, f * 0.12), 0.06, 0.02, NZ, 'flat');
            bar(b, S.lacing, P(ts[j], D - 0.07, f * 0.12), P(ts[j + 1], 0.07, f * 0.12), 0.06, 0.02, NZ, 'flat');
          }
          for (const e of [0, 1]) {
            const s = e ? -1 : 1, x = e ? x1 : x0, y = braceY(z, 0), q = braceY(z, 1.1 / (x1 - x0)) - y;
            for (const f of [-1, 1]) gusset(b, S.steel, [[0, -0.7], [0, 1.1], [s * 1.1, q + D + 0.03], [s * 1.1, q - 0.03], [s * 0.35, -0.15]], 0.04, place(x, y, z + f * 0.18));
          }
        }
      });
      const c = P(0.5);
      lantern(b, c[0], c[1] - LAMP_DROP, z, 1.05);
      iron(b, [[c[0], c[1] + 0.05, z], [c[0], c[1] - LAMP_DROP + 0.7, z]], lod ? 0.04 : 0.02);
      if (lod === 0) for (const s of [-1, 1]) {
        iron(b, curl(c[0] + s * 0.22, c[1] - 0.3, z, 0.22, s > 0 ? Math.PI : 0, -s * 5, 8), 0.018);
        iron(b, [[c[0] + s * 0.8, c[1] - 0.02, z], [c[0] + s * 0.45, c[1] - 0.2, z], [c[0] + s * 0.05, c[1] - 0.6, z]], 0.018, 5);
      }
    }
  }
}
