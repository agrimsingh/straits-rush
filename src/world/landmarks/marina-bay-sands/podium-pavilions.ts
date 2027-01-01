import type { MeshBuilder } from '../_kit/kit';
import { face, faceUV, mix3, patch, range, tri, UP, up3, type P3 } from './podium-geo';
import type { Mats } from './podium-mats';
import { DOME_C, DOME_R, TERR, terrPt, terrRing, terrSpan, W } from './podium-plan';
import * as S from './site';

/** Event Plaza: a timber deck with curved terraces stepping down to the water. */
export function plaza(b: MeshBuilder, M: Mats) {
  b.extrude(M.concrete, S.PLAZA, -4, 0.2, { top: M.timber });
  const st = b.lod === 2 ? 4 : 1, n = b.pick(16, 8, 3);
  for (let k = 0; k < TERR.n; k += st) {
    const y = 0.2 + (k + st) * TERR.rise;
    b.extrude(M.riser, terrRing(k, k + st, n), -0.5, y, { top: M.timber, smooth: 30 });
    if (!b.near) continue;
    const r = TERR.r0 + k * TERR.dr - 0.04, a = terrSpan(k), A = range(-a, a, n);
    for (let q = 1; q < n - 1; q += 3) {
      const p = terrPt(r, A[q]), c = terrPt(r, A[q + 1]);
      b.shade({ glow: 0.3 }, () => face(b, M.led, up3(p, y - 0.1), up3(c, y - 0.1), up3(c, y - 0.06), up3(p, y - 0.06), [TERR.c[0] - p[0], 0, TERR.c[1] - p[1]]));
    }
  }
  if (b.lod < 2) {
    // stair aisles cut across the terraces
    for (const s of [-0.5, 0, 0.5]) {
      const a = s * terrSpan(3), r0 = TERR.r0 - 0.5, r1 = TERR.r0 + TERR.n * TERR.dr;
      const y1 = 0.2 + TERR.n * TERR.rise + 0.05;
      const q = (r: number, o: number, y: number) => up3(terrPt(r, a + o / r), y);
      face(b, M.pave, q(r0, -1.2, 0.4), q(r0, 1.2, 0.4), q(r1, 1.2, y1), q(r1, -1.2, y1), UP);
    }
  }
}

/** Crystal Pavilion: faceted glass leaning out over a sloping plinth, with a taller prism to the north. */
export function crystal(b: MeshBuilder, M: Mats) {
  b.extrude(M.concrete, S.CRYSTAL_PIER, -8, -1.2, { top: M.pave });
  const c = W(621, -238);
  const at = (pts: number[][]): P3[] => pts.map(([x, y, z]) => [c[0] + x, y, c[1] + z]);
  const solid = (lo: P3[], hi: P3[], split: number[], seed: number) => {
    const n = lo.length;
    const mid = lo.reduce<P3>((a, p) => [a[0] + p[0] / n, 0, a[2] + p[2] / n], [0, 0, 0]);
    const midH = hi.reduce<P3>((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, a[2] + p[2] / n], [0, 0, 0]);
    let u = seed * 14;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, w = Math.max(2.8, Math.round(Math.hypot(hi[i][0] - hi[j][0], hi[i][2] - hi[j][2]) / 2.8) * 2.8);
      const m0 = mix3(lo[i], hi[i], split[i]), m1 = mix3(lo[j], hi[j], split[j]), q = mix3(m0, m1, 0.5);
      const f: P3 = [q[0] - mid[0], -2, q[2] - mid[2]];
      face(b, M.crystalBase, lo[i], lo[j], m1, m0, f, [u, -2, u + w, 3]);
      // whole rows of panes on each facet, so the modelled members sit on the shader grid
      const rows = Math.max(2, Math.round((hi[i][1] - m0[1]) / 2.2)), cols = Math.round(w / 2.8), u0 = Math.round(u / 8.4) * 8.4;
      b.shade({ glow: [1, 0.8, 1.1, 0.85][(i + seed) % 4], phase: (i + seed) % 3 === 1 ? 1 : 0 }, () =>
        faceUV(b, M.crystalFrit, [m0, m1, hi[j], hi[i]], [[u0, 0], [u0 + w, 0], [u0 + w, rows * 2.2], [u0, rows * 2.2]], f));
      if (b.near) {
        for (let k = 3; k < cols - 1; k += 3) b.strut(M.dark, mix3(m0, m1, k / cols), mix3(hi[i], hi[j], k / cols), 0.09, 4);
        b.detail('high', (d) => { for (let k = 2; k < rows; k += 2) d.strut(M.dark, mix3(m0, hi[i], k / rows), mix3(m1, hi[j], k / rows), 0.06, 3); }, { light: 'none' });
      }
      if (b.near) { b.strut(M.dark, lo[i], hi[i], 0.14, 4); b.strut(M.dark, hi[i], hi[j], 0.16, 4); b.strut(M.dark, m0, m1, 0.15, 4); }
      tri(b, M.crystalBase, hi[i], hi[j], [midH[0], midH[1] + 0.8, midH[2]], UP);
      u += w;
    }
  };
  // main hull
  solid(at([[-13, -1.5, 0], [-9, -1.5, 12], [3, -1.5, 17], [14, -1.5, -4], [10, -1.5, -11], [-4, -1.5, -11]]),
    at([[-21.5, 12.5, -1], [-15, 11, 16], [3, 11.5, 23], [21, 14, -6.5], [15.5, 14.5, -15.5], [-5, 14, -15.5]]), [0.3, 0.42, 0.3, 0.22, 0.3, 0.25], 0);
  // north prism
  solid(at([[-7, -1.5, -12], [-1, -1.5, -12], [-1.5, -1.5, -22], [-7.5, -1.5, -22]]),
    at([[-11, 17, -10], [1, 16, -11], [-2, 19.5, -27.5], [-9.5, 20, -27.5]]), [0.2, 0.2, 0.3, 0.3], 1);
  // south wing
  solid(at([[-6, -1.5, 15], [0, -1.5, 15], [0, -1.5, 27], [-6, -1.5, 27]]),
    at([[-9, 10, 14], [2.5, 10.5, 14], [1, 8.5, 30.5], [-7, 8, 30.5]]), [0.35, 0.35, 0.45, 0.45], 2);
  if (b.lod < 2) {
    // covered walkway to the shore
    const A = up3(W(624, -211), 2.2), B = up3(W(647, -202), 3);
    b.beam(M.lip, A, B, 4.5, 0.4, true);
    if (b.near) for (let k = 0; k <= 4; k++) { const p = mix3(A, B, k / 4); b.strut(M.steel, [p[0], -1.5, p[2]], p, 0.15, 4); }
  }
}

/** Floating glass sphere store on its dark hull. */
export function dome(b: MeshBuilder, M: Mats) {
  const [x, z] = DOME_C, n = b.pick(48, 24, 10), m = b.pick(14, 7, 3), cy = 0.5;
  b.lathe(M.dark, [[12.5, -6], [14.2, -2.2], [14.2, -1.6]], x, 0, z, n);
  const A = range(0, Math.PI * 2, n), E = range(-0.15, 1.5707, m);
  const P = (a: number, e: number, r = DOME_R): P3 => [x + Math.cos(a) * Math.cos(e) * r, cy + Math.sin(e) * r, z + Math.sin(a) * Math.cos(e) * r];
  // two halves keep the winding test meaningful
  for (const h of [0, 1]) {
    const AA = A.slice(h * (n / 2), (h + 1) * (n / 2) + 1), mid = (h + 0.5) * Math.PI;
    b.shade({ glow: b.lod === 2 ? (_x, y) => (y > 4 && y < 14 ? 1.6 : 0.2) : 1 }, () =>
      patch(b, M.dome, AA, E, (a, e) => P(a, e), (a, e) => [(a / (Math.PI * 2)) * 91, Math.sin(e) * DOME_R], [Math.cos(mid), 0.5, Math.sin(mid)]));
  }
  if (b.lod < 2) for (let k = 0; k < 10; k++) b.tube(M.dark, E.slice(0, -1).map((e) => P((k / 10) * Math.PI * 2, e, DOME_R + 0.08)), b.pick(0.22, 0.35), { radial: 3, caps: false });
  // walkway to the shore
  const walk: P3[] = [up3(W(493, -34), -1.4), up3(W(494, -24), -1.3), up3(W(497, -17), -1.1), up3(W(503, -11), -0.8), up3(W(519, -1), -0.1)];
  b.sweep(M.concrete, walk, [[-2, -3], [2, -3], [2, 0], [-2, 0]]);
  if (b.near) {
    b.sweep(M.timber, walk.map((p) => [p[0], p[1] + 0.03, p[2]] as P3), [[-1.9, -0.05], [1.9, -0.05], [1.9, 0], [-1.9, 0]]);
    b.shade({ glow: 0.5 }, () => b.tube(M.led, walk.map((p) => [p[0] - 1.2, p[1] + 0.1, p[2] + 1.2] as P3), 0.06, { radial: 3, caps: false }));
  }
}
