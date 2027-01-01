import { ellipseRing, type MeshBuilder } from '../_kit/kit';
import type { Vec2 } from '../_kit/meta';
import { P2d, rotAt } from './layout';
import { bar, dir3, dist2, face, faceUV, mix2, mix3, neg, off2, patch, UP, up3, wallUV, type P2, type P3 } from './podium-geo';
import type { Mats } from './podium-mats';
import { DROP, DROP_COLS, PLANT_BACK, PLANT_BODY, PLANT_FRONT as F, PLANT_H as H } from './podium-plan';

const GAL = 14.5; // floor of the open gallery under the roof

/** Plant house north of tower 3: mesh-screened flanks, a raking white band and an open gallery under a white roof. */
export function plantHouse(b: MeshBuilder, M: Mats) {
  const far = b.lod === 2, L = F.len;
  const ss = F.samples();
  const out = F.n(L / 2);
  const rest: Vec2[] = [F.pts[F.pts.length - 1], ...PLANT_BACK, F.pts[0]];
  const c: P2 = [208, -185];

  // screened flanks
  patch(b, M.plant, ss, [-2, GAL], (t, y) => F.p(t, 0, y), (t, y) => [t, y], out);
  let u = 0;
  for (let i = 1; i < rest.length - 1; i++) {
    const a = rest[i], e = rest[i + 1], l = dist2(a, e);
    wallUV(b, M.plant, a, e, -2, GAL, dir3(c, mix2(a, e, 0.5)), u, u + l);
    u += l;
  }
  // recessed core and roof slab
  const core = PLANT_BODY.map((p) => mix2(p, c, 0.12));
  b.extrude(M.plantCore, core, GAL, H - 1.4, { top: false, smooth: 0 });
  if (!far) patch(b, M.plant, ss, [GAL + 0.4, H - 1.4], (t, y) => F.p(t, -0.9, y), (t, y) => [t, y], out);
  b.cap(M.deck, PLANT_BODY, GAL);
  b.extrude(M.fascia, PLANT_BODY, H - 1.4, H, { top: M.deck, bottom: M.soffitDim, smooth: 0 });

  // solid south end, leaning out over the drop-off
  const A = rest[0], B = rest[1], d = dir3(A, B), south: P3 = [-d[2], 0, d[0]];
  const sOut = (south[0] * (A[0] - c[0]) + south[2] * (A[1] - c[1])) > 0 ? south : neg(south);
  const foot = (k: number) => up3(off2(mix2(A, B, 0.12 + k * 0.76), sOut, 0.2), -1);
  const head = (k: number) => up3(off2(mix2(A, B, -0.06 + k * 1.1), sOut, 2.5), H + 0.6);
  const w = dist2(A, B);
  faceUV(b, M.plantEnd, [foot(0), foot(1), head(1), head(0)], [[w * 0.12, -1], [w * 0.88, -1], [w * 1.04, H], [-w * 0.06, H]], sOut);
  for (const k of [0, 1]) {
    const q = k ? B : A, f = k ? d : neg(d);
    face(b, M.plantEnd, foot(k), up3(q, -1), up3(q, H), head(k), f);
  }
  face(b, M.deck, head(0), head(1), up3(B, H), up3(A, H), UP);

  // white band raking down toward the north
  const band = (t: number) => 3 + (GAL - 3.5) * (t / L);
  const bt = F.samples(0, L);
  const R = (t: number, o: number, dy: number) => F.p(t, o, band(t) + dy);
  patch(b, M.fascia, bt, [0, 2.2], (t, y) => R(t, 1.4, y), (t, y) => [t, y], out);
  if (!far) {
    patch(b, M.fascia, bt, [0, 1.4], (t, o) => R(t, o, 2.2), (t, o) => [t, o], UP);
    patch(b, M.soffitDim, bt, [0, 1.4], (t, o) => R(t, o, 0), (t, o) => [t, o], [0, -1, 0]);
    bar(b, M.fascia, F, ss, -0.5, 0.5, GAL - 0.6, GAL + 0.4);
    bar(b, M.concrete, F, ss, -0.5, 0.4, -1, 1.0);
    const n = 13;
    for (let i = 0; i <= n; i++) {
      const t = 1 + ((L - 2) * i) / n, p = F.at(t, -0.6);
      b.block(M.meshPost, p[0], GAL, p[1], 0.5, H - GAL - 1.4, 0.5, { rotY: F.rot(t), top: false });
      if (b.near) {
        if (i < n && i % 2 === 0) b.strut(M.metal, F.p(t, -0.6, GAL + 0.4), F.p(t + (L - 2) / n, -0.6, H - 1.4), 0.14, 4);
      }
    }
    // fans on the roof
    for (const [x, z] of [[208, -150], [210, -172], [211, -194], [211, -216]]) {
      b.cylinder(M.metal, x, H, z, 4.5, 1.5, b.pick(14, 8), { top: false });
      b.cap(M.dark, ellipseRing(x, z, 4.4, 4.4, b.pick(14, 8)), H + 1.3);
    }
  }
  if (b.near) plantDetail(b, M, L, foot, head, sOut);
  dropOff(b, M);
}

/** Framing and services on the plant house. */
function plantDetail(b: MeshBuilder, M: Mats, L: number, foot: (k: number) => P3, head: (k: number) => P3, sOut: P3) {
  const ss = F.samples();
  // Perforated mesh over a pale frame, with cross bracing.
  const n = Math.round(L / 4.5), step = L / n;
  for (let y = 2.25; y < GAL - 1; y += 2.25) bar(b, M.meshPost, F, ss, 0, 0.08, y - 0.04, y + 0.04, { caps: false });
  for (let i = 0; i <= n; i++) {
    const t = Math.min(L - 0.25, Math.max(0.25, i * step)), p = F.at(t, 0.08);
    b.block(M.meshPost, p[0], 1, p[1], 0.4, GAL - 1.6, 0.16, { rotY: F.rot(t), top: false });
    if (i === n) continue;
    if (i % 4 === 1) for (const y of [2.25, 6.75]) {
      b.strut(M.metal, F.p(t, 0.05, y), F.p(t + step, 0.05, y + 4.5), 0.05, 3);
      b.strut(M.metal, F.p(t + step, 0.05, y), F.p(t, 0.05, y + 4.5), 0.05, 3);
    }
    const m = t + step / 2, g = F.at(m, -1.8);
    if (i % 2) b.block(M.metal, g[0], GAL, g[1], 3, 1.6 + (i % 3) * 0.4, 1.4, { rotY: F.rot(m) });
  }
  b.tube(M.metal, F.samples(1, L - 1).map((t) => F.p(t, -0.3, GAL + 1.5)), 0.05, { radial: 3, caps: false });
  // ribs and a vent band on the leaning end wall
  const on = (k: number, v: number, o: number): P3 => { const p = mix3(mix3(foot(0), foot(1), k), mix3(head(0), head(1), k), v); return [p[0] + sOut[0] * o, p[1], p[2] + sOut[2] * o]; };
  for (let i = 0; i <= 10; i++) b.beam(M.dark, on(i / 10, 0, 0.05), on(i / 10, 1, 0.05), 0.08, 0.1);
  b.beam(M.fascia, on(0, 1, 0.1), on(1, 1, 0.1), 0.5, 0.6);
  // fan blades and roof ducts
  for (const [x, z] of [[208, -150], [210, -172], [211, -194], [211, -216]]) {
    b.cylinder(M.metal, x, H + 1.3, z, 0.8, 0.3, 8);
    for (let k = 0; k < 6; k++) { const a = k * 1.047; b.beam(M.metal, [x, H + 1.4, z], [x + Math.cos(a) * 4.2, H + 1.4, z + Math.sin(a) * 4.2], 0.7, 0.08); }
  }
  b.beam(M.metal, [215, H + 0.8, -150], [217, H + 0.8, -225], 1.4, 1.4, true);
}

/** White space-frame canopy over the drop-off. */
export function dropOff(b: MeshBuilder, M: Mats) {
  const { s0, s1, d0, d1, y } = DROP, sm = (s0 + s1) / 2, dm = (d0 + d1) / 2, o = P2d(sm, dm);
  const hx = (d1 - d0) / 2, hz = (s1 - s0) / 2, dep = 1.6;
  const far = b.lod === 2;
  b.at(o[0], 0, o[1], rotAt(sm), () => {
    b.box(M.fascia, [-hx, y + dep, -hz], [hx, y + dep + 0.5, hz], { bottom: M.soffit, top: M.canopy });
    if (far) { b.box(M.steel, [-hx, y, -hz], [hx, y + dep, hz]); }
    else {
      const truss = (a: P3, e: P3) => {
        const len = Math.hypot(e[0] - a[0], e[2] - a[2]), n = Math.round(len / b.pick(1.6, 3.2));
        const at = (i: number, up: number): P3 => { const p = mix3(a, e, i / n); return [p[0], y + up * dep, p[2]]; };
        b.beam(M.steel, at(0, 0), at(n, 0), 0.25, 0.25, true);
        b.beam(M.steel, at(0, 1), at(n, 1), 0.2, 0.2);
        for (let i = 0; i < n; i++) b.strut(M.steel, at(i, i % 2), at(i + 1, 1 - (i % 2)), b.pick(0.09, 0.14), 3);
      };
      const ex = hx - 0.3, ez = hz - 0.3;
      for (const k of [-1, 1]) { truss([k * ex, 0, -ez], [k * ex, 0, ez]); truss([-ex, 0, k * ez], [ex, 0, k * ez]); }
      for (const k of b.near ? [-0.45, 0, 0.45] : [0]) truss([-ex, 0, k * ez], [ex, 0, k * ez]);
      if (b.near) truss([0, 0, -ez], [0, 0, ez]);
    }
  });
  for (const [s, d] of DROP_COLS) {
    const [x, z] = P2d(s, d);
    b.cylinder(M.pier, x, -1, z, 0.45, y + 1, b.pick(10, 6, 4), { top: false });
    if (b.near) for (const [ds, dd] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) b.strut(M.steel, [x, y - 3, z], up3(P2d(s + ds, d + dd), y), 0.14, 4);
  }
}
