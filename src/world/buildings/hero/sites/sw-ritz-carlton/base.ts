// The foot of the tower: conservatories in the portals, the vaulted entrance hall and the covered drive.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit, P2 } from './kit';
import { LEN } from './layout';
import { ind, M, WARM } from './look';
import { across, circle, door, downlight, glaze, mapped, revealRing, sub } from './parts';
import { BD, C, DR0, DR1, DRH, F, FD, fr, HALL, NE, P0, PORTALS, VR, VY } from './plan';

const LINING: HeroSurface = { mat: 'paint', tint: '#c8bca8', sculpt: 'vaultin', indoor: 0.5, glow: 0.45, glowColor: '#ffd6a0' };

/**
 * Barrel vault along the depth of frame f, centred on s = c. Angles run from a0 to a1 (0 points to +s).
 * Each facet carries one tile of glazing, or with `whole` its share of one tile spanning the arc.
 */
export function vault(k: Kit, f: HeroFrame, c: number, y: number, r: number, a0: number, a1: number, d0: number, d1: number, m: HeroSurface, inward = false, ry = r, whole = false) {
  const arc = Math.abs(a1 - a0) * r, na = Math.max(3, Math.round(arc / [2.4, 4.5, 5][k.lod])), nd = Math.max(1, Math.round((d1 - d0) / [2.4, 9, 12][k.lod]));
  const P = (i: number, j: number): Vec3 => { const a = a0 + ((a1 - a0) * i) / na; return k.p(f, c + Math.cos(a) * r, y + Math.sin(a) * ry, d0 + ((d1 - d0) * j) / nd); };
  k.use(m);
  for (let i = 0; i < na; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5)) / na, sg = inward ? -1 : 1, n: Vec3 = [f.t[0] * Math.cos(a) * sg, Math.sin(a) * sg, f.t[1] * Math.cos(a) * sg];
    for (let j = 0; j < nd; j++) {
      if (!whole || k.far) { k.quadT(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), n); continue; }
      const A = P(i, j), B = P(i, j + 1), Cc = P(i + 1, j + 1), D = P(i + 1, j), v0 = i / na, v1 = (i + 1) / na;
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) k.uvq(A, B, Cc, D, [[0, v0], [1, v0], [1, v1], [0, v1]], n);
      else k.uvq(B, A, D, Cc, [[1, v0], [0, v0], [0, v1], [1, v1]], n);
    }
  }
}

/** Ribs following a vault. */
function ribs(k: Kit, f: HeroFrame, c: number, y: number, r: number, a0: number, a1: number, d0: number, d1: number, step: number, m: HeroSurface, ry = r, w = 0.09) {
  if (!k.near) return;
  k.use(m);
  const n = Math.max(1, Math.round((d1 - d0) / step)), seg = 14;
  for (let j = 0; j <= n; j++) {
    const d = d0 + ((d1 - d0) * j) / n;
    k.tube(f, Array.from({ length: seg + 1 }, (_, i): Vec3 => { const a = a0 + ((a1 - a0) * i) / seg; return [c + Math.cos(a) * r, y + Math.sin(a) * ry, d]; }), w, 4);
  }
}

/** Glazed end of a vault in the plane of f. */
function gable(k: Kit, f: HeroFrame, c: number, y: number, r: number, ry: number, d: number, base = y) {
  const n = [12, 8, 6][k.lod], pts: P2[] = Array.from({ length: n + 1 }, (_, i): P2 => [c + Math.cos((i / n) * Math.PI) * r, y + Math.sin((i / n) * Math.PI) * ry]);
  if (base < y) { pts.push([c - r, base]); pts.unshift([c + r, base]); }
  k.use({ mat: 'paint', tint: '#7c8888', rough: 0.3, glow: 0.2, glowColor: '#ffd6a0' }); k.shape(f, pts, d);
  if (!k.near) return;
  k.use(M.white);
  for (let x = c - r + 1.2; x < c + r - 0.5; x += 1.2) k.bar(f, x, base, x, y + ry * Math.sqrt(1 - ((x - c) / r) ** 2), 0.08, d, d + 0.06);
  for (let h = base + 1.2; h < y + ry - 0.4; h += 1.2) { const w = h <= y ? r : r * Math.sqrt(1 - ((h - y) / ry) ** 2); k.bar(f, c - w, h, c + w, h, 0.08, d, d + 0.06); }
}

/** Conservatories lying along the slab inside the two outer portals. */
function sideHalls(k: Kit) {
  for (const i of [0, 2]) {
    const [s0, s1] = PORTALS[i], g = across(F, s0, -15, 12, 1), r = 6, y = P0 + 1.2, ry = 5.6;
    vault(k, g, r, y, r, 0, Math.PI, 0.6, s1 - s0 - 0.6, M.vaultLo, false, ry, true);
    ribs(k, g, r, y, r + 0.05, 0, Math.PI, 0.6, s1 - s0 - 0.6, 2.4, M.white, ry + 0.05);
    k.use(M.blockE); k.box(F, s0 + 0.6, P0, -15, s1 - 0.6, y, -3, 3);
    if (i === 2 && !k.far) { k.use(M.white); k.box(F, s0 + 8, y + 4, -12, s0 + 13, y + 7.4, -7, 31); }
  }
}

/** Stone base under the legs on the rear; the tower draws the bay side. */
function plinth(k: Kit) {
  k.use(M.stone);
  k.rect(NE, 0, -1, LEN - PORTALS[2][1] + 0.3, P0);
}

/** The tube-shaped hall that runs from the rear block through the middle portal to the round window. */
function hall(k: Kit) {
  const back = -33;
  // Rear and middle lengths sit on the portal floor.
  const cut = Math.asin((P0 - VY) / VR);
  vault(k, F, C, VY, VR, cut, Math.PI - cut, back, FD, M.vault, false, VR, true);
  ribs(k, F, C, VY, VR + 0.06, cut, Math.PI - cut, back, BD, 2.4, M.white);
  ribs(k, F, C, VY, VR + 0.06, cut, Math.PI - cut, BD + 1, FD, 2.4, M.white);
  gable(k, fr(C + 8, back, C - 8, back), 8, P0, Math.cos(cut) * VR, VY + VR - P0, 0);
  // Front length, open underneath to the drive.
  const top = Math.asin((DRH + 0.8 - VY) / VR), hw = Math.cos(top) * VR, wallTop = DRH + 1.0;
  vault(k, F, C, VY, VR, top, Math.PI - top, FD, HALL, M.vault, false, VR, true);
  ribs(k, F, C, VY, VR + 0.06, top, Math.PI - top, FD, HALL, 2.4, M.white);
  if (k.near) {
    vault(k, F, C, VY, VR - 0.15, top, Math.PI - top, FD, HALL, LINING, true);
    ribs(k, F, C, VY, VR - 0.3, top, Math.PI - top, FD + 0.3, HALL - 0.3, 2.4, ind('paint', '#e0d8c8'), VR - 0.3, 0.14);
  }
  for (const e of [-1, 1]) {
    const g = across(F, C + e * (hw + 0.4), FD, HALL - FD, e), u = (d: number) => (e > 0 ? HALL - d : d - FD);
    const o0 = Math.min(u(DR0), u(DR1)), o1 = Math.max(u(DR0), u(DR1));
    // Side wall with an arched opening for the drive.
    const arch: P2[] = Array.from({ length: 9 }, (_, i): P2 => [o0 + ((o1 - o0) * i) / 8, DRH - 0.9 + 0.9 * Math.sin((i / 8) * Math.PI)]);
    const o: P2[] = [[0, -0.5], [o0, -0.5], ...arch, [o1, -0.5], [g.len, -0.5], [g.len, wallTop], [0, wallTop]];
    k.use(M.block); k.fill(g, o, 0);
    k.use(ind('limestone', '#c6c2bc')); k.fill(g, o, -0.8, [], true);
    k.use(M.blockE);
    const hole: P2[] = [[o0, -0.5], [o1, -0.5], ...arch.slice().reverse()];
    revealRing(k, g, hole, -0.8, 0, (i) => i === 0);
    if (!k.far) for (const d of k.near ? [16.2, 18.6, 21] : [16.2, 21]) buttress(k, e, d);
  }
  // Drive floor.
  k.use(M.pave); k.floor(F, C - 8, FD, C + 8, HALL, 0.08);
  // Lobby front on the tower side, under the great faceted window.
  const lw = sub(F, C - 7.8, C + 7.8, FD);
  k.use(M.block); k.wall(lw, 0, -0.5, 15.6, DRH + 0.6, 0, [[3.8, 0.08, 11.8, 4.4]]);
  k.use(M.blockE); k.reveal(lw, 3.8, 0.08, 11.8, 4.4, -0.8, 0);
  glaze(k, lw, 3.8, 0.08, 11.8, 4.4, -0.8, mapped('lobby', 71, 0.7), { bay: 2, rows: [3.1], frame: M.brass });
  door(k, lw, 7.8, 0.08, -0.8, M.brass, 3, 3);
  const up = sub(F, C - 7.8, C + 7.8, FD);
  k.use(ind('limestone', '#c6c2bc')); k.rect(up, 0, DRH + 0.6, 15.6, VY + VR);
  if (k.near) {
    k.use(ind('paint', '#b89a70', { glow: 0.5, glowColor: '#ffc890' })); k.shape(up, circle(7.8, VY + 1, 5.6, 12), 0.05);
    k.use(ind('paint', '#e4dccc'));
    const A = circle(7.8, VY + 1, 5.6, 12), B = circle(7.8, VY + 1, 3, 6);
    for (let i = 0; i < 12; i++) {
      const a = A[i], b = A[(i + 1) % 12], c = B[i >> 1];
      k.bar(up, a[0], a[1], b[0], b[1], 0.22, 0.05, 0.3); k.bar(up, a[0], a[1], c[0], c[1], 0.18, 0.05, 0.25);
      if (i % 2 === 0) { const n = B[((i >> 1) + 1) % 6]; k.bar(up, c[0], c[1], n[0], n[1], 0.2, 0.05, 0.3); }
    }
  }
  k.light(k.p(F, C, 5, 9.5), WARM, 2, 14, undefined, undefined, true);
  k.light(k.p(F, C, VY, 16), WARM, 1.5, 16);
  screen(k);
}

/** Stone screen at the end of the hall, its round opening breaking through the top. */
function screen(k: Kit) {
  const g = sub(F, C - 9, C + 9, HALL), n = [32, 20, 12][k.lod], R = VR - 0.35, T = 16.5;
  const ang = Math.asin((T - VY) / R), arc: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = ang - ((Math.PI + 2 * ang) * i) / n; arc.push([9 + Math.cos(t) * R, VY + Math.sin(t) * R]); }
  const o: P2[] = [[0, -0.5], [6.8, -0.5], [6.8, 3.8], [11.2, 3.8], [11.2, -0.5], [18, -0.5], [18, T], ...arc, [0, T]];
  k.use(M.block); k.fill(g, o, 0.6); k.fill(g, o, -0.4, [], true);
  k.use(M.blockE); revealRing(k, g, arc.slice().reverse(), -0.4, 0.6, (i) => i === n);
  k.side(g, 0, -0.4, 0.6, -0.5, T, -1); k.side(g, 18, -0.4, 0.6, -0.5, T, 1);
  k.floor(g, 0, -0.4, arc[n][0], 0.6, T); k.floor(g, arc[0][0], -0.4, 18, 0.6, T);
  k.reveal(g, 6.8, 0, 11.2, 3.8, -0.4, 0.6);
  glaze(k, g, 6.8, 0.05, 11.2, 3.8, -0.3, mapped('lobby', 72, 0.7), { bay: 1.5, frame: M.brass });
  door(k, g, 9, 0.05, -0.3, M.brass);
  k.light(k.p(g, 9, 3, 3), WARM, 1.4, 12, undefined, undefined, false, true);
  for (const s of [1.2, 16.8]) k.light(k.p(g, s, 0.5, 2.4), '#ffe6c8', 0.6, 14, [0, 1, 0], 0.8);
  // Rim and glazing of the round window.
  const ring = circle(9, VY, R + 0.1, n);
  k.use(M.white);
  if (k.near) {
    k.tube(g, [...ring, ring[0]].map(([s, h]): Vec3 => [s, h, 0.1]), 0.28, 6);
    k.use(M.clear); k.shape(g, ring, 0);
    k.use(M.white);
    for (let x = -6; x <= 6; x += 1.5) { const w = Math.sqrt(R * R - x * x); k.rect(g, 9 + x - 0.03, VY - w, 9 + x + 0.03, VY + w, 0.03); k.rect(g, 9 - w, VY + x - 0.03, 9 + w, VY + x + 0.03, 0.03); }
  } else { k.use({ mat: 'paint', tint: '#6c7472', rough: 0.3, glow: 0.3, glowColor: '#ffcc90' }); k.shape(g, ring, 0); }
}

/** Curved stone rib under the flank of the vault. */
function buttress(k: Kit, e: number, d: number) {
  const g = fr(C, d, C + 1, d), pts: P2[] = [];
  // The outer edge stays clear of the side wall all the way up to where it meets the vault.
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([e * (9 - 1.5 * Math.sin((t * Math.PI) / 2) ** 0.8), -0.3 + 10.6 * t]); }
  // Its inner edge follows the vault so that it never shows through the lining.
  const skin = (h: number) => Math.sqrt((VR - 0.07) ** 2 - (h - VY) ** 2), foot = VY - Math.sqrt((VR - 0.07) ** 2 - 5.2 ** 2);
  const inner: P2[] = [10.3, 9.4, 8.5, 7.7].map((h): P2 => [e * skin(h), h]);
  const o: P2[] = [[e * 5.2, -0.3], ...pts, ...inner, [e * 5.2, foot]];
  k.use(M.blockE); k.fill(g, o, 0.35); k.fill(g, o, -0.35, [], true);
  const r = e > 0 ? o : o.slice().reverse();
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length];
    if (a[1] < 0 && b[1] < 0) return;
    k.quadT(k.p(g, a[0], a[1], -0.35), k.p(g, b[0], b[1], -0.35), k.p(g, b[0], b[1], 0.35), k.p(g, a[0], a[1], 0.35), [g.t[0] * (b[1] - a[1]), a[0] - b[0], g.t[1] * (b[1] - a[1])]);
  });
}

/** Covered drive curving away on each side of the hall: arched white frames, roofed near the hall and open beyond. */
function drive(k: Kit, e: number) {
  const mid = (DR0 + DR1) / 2, hw = (DR1 - DR0) / 2 + 0.4, H = 5.6;
  const path: P2[] = [];
  const N = 9;
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = 7.6 + t * 27, bend = Math.max(0, t - 0.35) / 0.65;
    path.push([C + e * x, mid + bend * bend * 13]);
  }
  const at = (i: number, o: number): P2 => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [path[i][0] - ((b[1] - a[1]) / l) * o, path[i][1] + ((b[0] - a[0]) / l) * o];
  };
  const V = (p: P2, h: number) => k.p(F, p[0], h, p[1]);
  const strip = (i: number, o0: number, o1: number, h: number, up = 1) => k.quadT(V(at(i, o0), h), V(at(i + 1, o0), h), V(at(i + 1, o1), h), V(at(i, o1), h), [0, up, 0]);
  const roofed = 5, lane = hw - 1.0;
  for (let i = 0; i < N; i++) {
    const A = at(i, -hw), B = at(i + 1, -hw), Cc = at(i + 1, hw), D = at(i, hw);
    if (!k.far) { k.use(M.setts); strip(i, -hw, hw, 0.06); }
    if (i < roofed) {
      k.use(M.deckL); strip(i, -hw, hw, H + 0.7);
      k.use(M.driveSoffit); strip(i, -hw, hw, H + 0.6, -1);
      if (k.near) {
        // Timber joists under the roof.
        k.use({ mat: 'timber', tint: '#7e6c5e', rough: 0.7, wear: 0.1 });
        for (let j = -3; j <= 3; j++) {
          const p = at(i, j * 1.2), q = at(i + 1, j * 1.2), g = fr(p[0], p[1], q[0], q[1]);
          k.box(g, 0, H + 0.36, -0.07, g.len, H + 0.6, 0.07, 44);
        }
        if (i) for (const o of [-1.8, 1.8]) { const a = at(i, o), b = at(i + 1, o); downlight(k, F, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, H + 0.6, 0.14); }
      }
    } else if (k.far) continue;
    for (const [p, q] of [[A, B], [D, Cc]]) {
      const g = fr(p[0], p[1], q[0], q[1]);
      k.use(M.colonnade); k.box(g, -0.1, H, -0.25, g.len + 0.1, H + 0.8, 0.25, k.near ? 63 : 3);
    }
    if (k.near && i) for (const sg of [-1, 1]) {
      // Raised verge carrying the posts.
      k.use(M.kerb); strip(i, sg * lane, sg * (hw + 0.6), 0.2);
      for (const [o, dir] of [[sg * lane, -sg], [sg * (hw + 0.6), sg]]) {
        const p = V(at(i, o), 0), q = V(at(i, o + dir), 0);
        k.quadT(V(at(i, o), -0.1), V(at(i + 1, o), -0.1), V(at(i + 1, o), 0.2), V(at(i, o), 0.2), [q[0] - p[0], 0, q[2] - p[2]]);
      }
    }
  }
  if (k.far) return;
  for (let i = 1; i <= N; i += k.near ? 1 : 2) {
    const A = at(i, -hw), B = at(i, hw), g = fr(A[0], A[1], B[0], B[1]), L = g.len;
    k.use(M.colonnade);
    for (const s of [0, L]) { k.bevel(g, s - 0.32, -0.2, -0.32, s + 0.32, H, 0.32, 0.1, 15); if (k.near) k.box(g, s - 0.32, -0.2, -0.32, s + 0.32, H, 0.32, 2); }
    if (k.near) {
      // The arch keeps its depth across the span, rising toward the middle.
      const n = 12, rise = (j: number) => 0.55 * Math.sin((j / n) * Math.PI), lift = i < roofed ? 0 : 1;
      const lo: P2[] = Array.from({ length: n + 1 }, (_, j): P2 => [(L * j) / n, H - 0.25 + rise(j)]);
      const hi: P2[] = lo.map(([s, h]): P2 => [s, H + 0.8 + (h - H + 0.25) * lift]);
      const o = [...lo, ...hi.slice().reverse()];
      k.fill(g, o, 0.24); k.fill(g, o, -0.24, [], true);
      for (let j = 0; j < n; j++) for (const [r, up] of [[lo, -1], [hi, 1]] as [P2[], number][]) k.quadT(k.p(g, ...r[j], -0.24), k.p(g, ...r[j + 1], -0.24), k.p(g, ...r[j + 1], 0.24), k.p(g, ...r[j], 0.24), [0, up, 0]);
      if (i < N) for (const sg of [-1, 1]) {
        const a = at(i, sg * (lane - 0.5)), b = at(i + 1, sg * (lane - 0.5));
        stanchion(k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      }
    } else k.box(g, 0, H, -0.22, L, H + 0.8, 0.22, 35);
    if (i < roofed && i % 2) k.light(V(path[i], H - 1), WARM, 0.8, 10, undefined, undefined, false, i === 3);
  }
}

/** Steel queue post along the edge of the drive. */
function stanchion(k: Kit, s: number, d: number) {
  k.inst('stanchion', F, s, 0.06, d, (q, L) => {
    q.use(M.steel); q.lathe2(L, 0, 0, [[0.17, 0], [0.16, 0.04], [0.04, 0.08], [0.03, 0.1], [0.03, 0.92], [0.045, 0.95], [0.03, 1], [0.001, 1.01]], 8);
  });
}

export function base(k: Kit) { plinth(k); sideHalls(k); hall(k); drive(k, -1); drive(k, 1); }
