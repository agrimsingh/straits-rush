import type { MeshBuilder, Surf } from '../_kit/kit';
import { bar, bx, chamfer, face, hexa, iSection, range, rect, ring, rod, skin, type P2, type P3 } from '../_river-bridges/shape';
import { NX, NY, NZ, sheet } from './geom';
import { ABUT, ARCH_D, CHANNEL_DEPTH, deckY, underDepth, EDGE, GH, GIRDERS, GX, HALF, LANE, LANE_HALF, nodeZ, PANELS, PZ, RX, STONE_SIDE } from './layout';
import { S } from './look';

const DOWN: P3 = [0, -1, 0];
const along = (zs: number[], x: number, dy: number): P3[] => zs.map((z) => [x, deckY(z) + dy, z]);
const strip = (b: MeshBuilder, s: Surf, zs: number[], xs: number[], dy: number, out: P3 = NY) =>
  sheet(b, s, zs.map((z) => xs.map((x): P3 => [x, deckY(z) + dy, z])), out, { uv: (i, j) => [xs[j], zs[i]] });
const SOFFIT = 0.35;
/** Longitudinal member from `top` below the deck down to `bottom(z)`. */
const run = (b: MeshBuilder, s: Surf, zs: number[], x: number, top: number, bottom: (z: number) => number, prof: P2[]) =>
  skin(b, s, zs.map((z) => prof.map(([a, c]): P3 => [x + a, deckY(z) - top - (0.5 - c) * (bottom(z) - top), z])), { closed: true, hard: true });
export const laneSurface = (s: number) => (s === STONE_SIDE ? S.pave : S.asphalt);

export function deck(b: MeshBuilder) {
  const lod = b.lod, n = b.pick(PANELS, 12, 6);
  const zs = range(-HALF - 1, HALF + 1, n), under = range(-ABUT - 0.5, ABUT + 0.5, n);
  for (const s of [-1, 1]) {
    const c = s * LANE;
    const xs = (lod ? [-1, 1] : [-1, -0.75, 0, 0.75, 1]).map((k) => c + (k * GX) / 2);
    b.shade({ ao: (x) => 0.7 + 0.3 * Math.min(1, (GX / 2 - Math.abs(x - c)) / 1.2) }, () => strip(b, laneSurface(s), zs, xs, 0.03));
    strip(b, S.walk, zs, [s * GX, s * EDGE], 0.05);
    sheet(b, S.fascia, under.map((z): P3[] => [[s * EDGE, deckY(z) - 0.34, z], [s * EDGE, deckY(z) + 0.05, z]]), [s, 0, 0]);
    if (lod === 2) continue;
    for (const e of [-1, 1]) {
      const kx = c + e * (LANE_HALF + 0.12);
      kerb(b, kx, e);
      const reach = kerbReach(kx, e), rz = range(-reach, reach, n), rx = kx + e * 0.06;
      for (const h of lod ? [1.0] : [0.6, 1.0]) b.tube(S.pipe, along(rz, rx, h), lod ? 0.05 : 0.032, { radial: lod ? 3 : 6 });
      if (lod === 0) for (let i = 0; i <= PANELS * 2; i++) {
        const z = -reach + 0.1 + ((2 * reach - 0.2) * i) / (PANELS * 2);
        rod(b, S.pipe, [rx, deckY(z) + 0.2, z], [rx, deckY(z) + 1.0, z], 0.03, 4);
      }
    }
  }
  // Dark understructure
  b.shade({ ao: 0.6 }, () => {
    const soffit = (z: number) => (lod === 2 ? underDepth(z) - 0.15 : SOFFIT);
    sheet(b, S.under, under.map((z) => [-GX, GX].map((x): P3 => [x, deckY(z) - soffit(z), z])), DOWN, { uv: (i, j) => [j ? GX : -GX, under[i]] });
    for (const s of [-1, 1]) strip(b, S.under, under, [s * GX, s * EDGE], -0.32, DOWN);
    for (const x of lod === 2 ? [-GX, GX] : GIRDERS) run(b, S.under, under, x, SOFFIT, underDepth, rect(0.78, 1));
    if (lod === 2) return;
    for (const x of lod ? [-4.6, 4.6] : [-6.9, -4.6, -2.3, 2.3, 4.6, 6.9]) run(b, S.under, under, x, SOFFIT, () => SOFFIT + 0.3, lod ? rect(0.25, 1) : iSection(0.28, 1, 0.04, 0.15));
    for (let i = 1; i < PANELS; i++) {
      const z = nodeZ(i), y = deckY(z), d = underDepth(z);
      bx(b, S.under, -GX, y - d + 0.1, z - 0.1, GX, y - SOFFIT, z + 0.1, 'txX');
      if (lod === 0) bx(b, S.under, -GX, y - d + 0.05, z - 0.2, GX, y - d + 0.1, z + 0.2, 'xX');
    }
    // Service mains carried under the deck
    if (lod === 0) for (const s of [-1, 1]) for (const [o, r] of [[8.2, 0.16], [3.45, 0.12]]) {
      b.tube(S.under, under.map((z): P3 => [s * o, deckY(z) - SOFFIT - r - 0.6 * (underDepth(z) - CHANNEL_DEPTH), z]), r, { radial: 6, caps: false });
    }
  });
}

/** Kerbs run on to the masonry: to the archway outside, and to the centre pier inside. */
const kerbReach = (kx: number, e: number) => (kx * e > 0 ? PZ - ARCH_D / 2 + 0.05 : PZ - 1.05);

/** Kerb beside a girder; black and white blocks on the upstream carriageway. */
function kerb(b: MeshBuilder, kx: number, e: number) {
  const stone = Math.sign(kx) === STONE_SIDE, H = 0.22, R = kerbReach(kx, e);
  const prof = (z: number): P3[] => [[-0.13, 0], [-0.13, H - 0.03], [-0.1, H], [0.25, H], [0.25, 0]].map(([a, y]) => [kx + e * a, deckY(z) + y, z]);
  if (b.lod) { sheet(b, S.kerb, range(-R, R, 10).map((z) => prof(z).slice(0, 4)), [-e, 1, 0], { hard: true }); return; }
  const N = 62, L = (2 * R) / N;
  for (let i = 0; i < N; i++) {
    const z0 = -R + i * L, z1 = z0 + L - (stone ? 0 : 0.01);
    sheet(b, stone && i % 2 ? S.kerbDark : S.kerb, [prof(z0), prof(z1)], [-e, 1, 0], { hard: true, uv: (r, j) => [r ? z1 : z0, j * 0.2] });
  }
  for (const k of [-1, 1]) { b.begin(S.kerb); face(b, prof(k * (R - (k > 0 && !stone ? 0.01 : 0))), [0, 0, k]); }
  // Gully grates
  b.begin(S.drain);
  for (let i = 1; i < PANELS; i += 3) {
    const z = nodeZ(i) + 1.2, x0 = kx - e * 0.16, x1 = kx - e * 0.46;
    face(b, [[x0, deckY(z) + 0.045, z], [x1, deckY(z) + 0.045, z], [x1, deckY(z + 0.6) + 0.045, z + 0.6], [x0, deckY(z + 0.6) + 0.045, z + 0.6]], NY);
  }
}

export const SIGN_Z = [-9, 9];

/** Outriggers and the cast balustrade on the cantilevered footways. */
export function balustrade(b: MeshBuilder) {
  const lod = b.lod, z0 = -HALF - 0.9, N = 20, L = (-2 * z0) / N;
  for (const s of [-1, 1]) {
    const x = s * RX, zs = range(z0, -z0, b.pick(N, 10, 6)), X = (v: number) => s * v;
    const card = (y0: number, y1: number) => zs.map((z): P3[] => [[x, deckY(z) + y0, z], [x, deckY(z) + y1, z]]);
    if (lod === 2) {
      sheet(b, S.farRail, card(0.55, 1.05), [s, 0, 0]); sheet(b, S.farRail, card(0.55, 1.05), [-s, 0, 0]);
      continue;
    }
    b.sweep(S.rail, along(zs, x, 1.18), lod ? [[-0.06, -0.05], [0.06, -0.05], [0, 0.06]] : chamfer(0.1, 0.07, 0.02));
    if (lod === 1) sheet(b, S.laceRail, card(0.2, 1.14), [s, 0, 0], { uv: (i, j) => [zs[i], j] });
    else { b.sweep(S.rail, along(zs, x, 0.22), rect(0.06, 0.07)); b.sweep(S.rail, along(zs, x, 1.04), rect(0.04, 0.04)); }
    for (let i = 0; i <= N; i++) {
      const z = z0 + i * L, y = deckY(z);
      if (Math.abs(z) < ABUT) {
        const knee = (w: number): P3[] => [[X(GX + GH), y - 1.3, z - w], [X(EDGE + 0.14), y - 0.5, z - w], [X(EDGE + 0.14), y - 0.5, z + w], [X(GX + GH), y - 1.3, z + w],
          [X(GX + GH), y - 0.3, z - w], [X(EDGE + 0.14), y - 0.3, z - w], [X(EDGE + 0.14), y - 0.3, z + w], [X(GX + GH), y - 0.3, z + w]];
        b.shade({ ao: 0.65 }, () => hexa(b, S.under, knee(0.07), 't'));
        if (lod === 0) {
          bx(b, S.rail, X(EDGE - 0.02), y - 0.56, z - 0.09, X(EDGE + 0.2), y - 0.3, z + 0.09);
          bar(b, S.rail, [X(EDGE + 0.1), y - 0.35, z], [x + s * 0.05, y + 1.12, z], 0.1, 0.1, NZ);
        }
      }
      bx(b, S.rail, x - 0.055, y, z - 0.055, x + 0.055, y + 1.2, z + 0.055, 'bt');
      if (lod || i === N) continue;
      const M = 5, step = (L - 0.14) / M;
      for (let k = 0; k < M; k++) {
        const za = z + 0.07 + step * k, zb = za + step, zc = (za + zb) / 2;
        const ya = deckY(za), yb = deckY(zb);
        bar(b, S.rail, [x, ya + 0.24, za], [x, yb + 1.02, zb], 0.035, 0.025, NX, 'flat');
        bar(b, S.rail, [x + 0.005, ya + 1.02, za], [x + 0.005, yb + 0.24, zb], 0.035, 0.025, NX, 'flat');
        ring(b, S.rail, [x, deckY(zc) + 0.63, zc], NZ, NY, 0.17, 0.035, 0.04, 10, false);
        if (k) bar(b, S.rail, [x, ya + 0.22, za], [x, ya + 1.16, za], 0.04, 0.03, NX);
      }
    }
    if (lod === 0) for (const z of SIGN_Z) bx(b, S.board, X(EDGE + 0.02), deckY(z) - 0.3, z - 0.75, X(EDGE + 0.05), deckY(z), z + 0.75);
  }
}
