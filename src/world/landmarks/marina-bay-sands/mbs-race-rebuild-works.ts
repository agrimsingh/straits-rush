// Rebuilt link bridge and plant house.
import { ellipseRing, type MeshBuilder } from '../_kit/kit';
import type { Vec2 } from '../_kit/meta';
import { rmats } from './mbs-race-rebuild-mats';
import { bar, bx, dir3, dist2, DOWN, face, faceUV, mix2, mix3, neg, off2, patch, UP, up3, wallUV, type P2, type P3 } from './podium-geo';
import type { Mats } from './podium-mats';
import { LINK_A, LINK_B, LINK_HW, LINK_ROOF, LINK_T0, LINK_Y, linkEnd, PLANT_BACK, PLANT_BODY, PLANT_FRONT as F, PLANT_H as H } from './podium-plan';

const NONE = { phase: 63, glow: 1 };

/** Enclosed link bridge: coffered soffit, deep fascias, framed glazing and paired round columns. */
export function rebuiltBridge(b: MeshBuilder, M: Mats) {
  const R = rmats(), t0 = LINK_T0 - 5, y = LINK_Y, w = LINK_HW, roofY = y + 4;
  const L = Math.hypot(LINK_B[0] - LINK_A[0], LINK_B[1] - LINK_A[1]), u = [(LINK_B[0] - LINK_A[0]) / L, (LINK_B[1] - LINK_A[1]) / L];
  // In this frame x runs along the bridge and z across it.
  const rot = Math.atan2(-u[1], u[0]);
  const end = (o: number) => linkEnd(o), t1 = Math.min(end(-w), end(w));
  b.at(LINK_A[0], 0, LINK_A[1], rot, () => b.shade(NONE, () => {
    const slab = (s: typeof R.bridge, hw: number, y0: number, y1: number, under: typeof R.bridge, over: typeof R.bridge | false) =>
      b.extrude(s, [[t0, -hw], [end(-hw), -hw], [end(hw), hw], [t0, hw]], y0, y1, { bottom: under, top: over, smooth: 0 });
    slab(R.bridge, w, y - 1.3, y + 0.6, R.bridgeSoffit, false);
    slab(R.bridge, w + 0.5, roofY, LINK_ROOF, R.bridgeSoffit, M.lawn);
    b.cap(M.pave, [[t0, -w + 0.4], [end(-w), -w + 0.4], [end(w), w - 0.4], [t0, w - 0.4]], y + 0.58);
    for (const sg of [-1, 1]) {
      const g = sg * (w - 0.35), e = end(g);
      faceUV(b, R.bridgeGlass, [[t0, y + 0.6, g], [e, y + 0.6, g], [e, roofY, g], [t0, roofY, g]], [[t0, 0], [e, 0], [e, 3.4], [t0, 3.4]], [0, 0, sg]);
      const za = Math.min(sg * (w - 0.4), sg * (w + 0.2)), zc = Math.max(sg * (w - 0.4), sg * (w + 0.2));
      // edge girder dropping below the soffit
      bx(b, R.bridge, t0, y - 1.75, za, t1, y + 0.75, zc, '');
      // cornice on the roof fascia
      bx(b, R.bridge, t0, roofY - 0.05, Math.min(sg * (w + 0.5), sg * (w + 0.65)), t1, roofY + 0.25, Math.max(sg * (w + 0.5), sg * (w + 0.65)), '');
      if (b.near) {
        for (let t = t0 + 1; t < e - 1; t += 2) {
          const major = Math.round((t - t0 - 1) / 2) % 3 === 0, k = major ? 0.14 : 0.06;
          bx(b, major ? R.bridge : R.bridgeTrim, t - k, y + 0.6, g - 0.1, t + k, roofY, g + 0.1 + (major ? 0.1 : 0), 'tb');
        }
        bx(b, R.bridgeTrim, t0, y + 3.2, g - 0.06, e, y + 3.28, g + 0.06, 'lr');
      }
    }
    // Coffers under the deck.
    const step = b.pick(3, 6);
    for (let t = Math.ceil((t0 + 6) / step) * step; t < t1 - 1; t += step) bx(b, R.bridge, t - 0.18, y - 1.7, -w + 0.4, t + 0.18, y - 1.3, w - 0.4, 'tfk');
    bx(b, R.bridge, t0, y - 1.6, -0.15, t1, y - 1.3, 0.15, 't');
    for (const t of [40, 62]) {
      for (const o of [-2.6, 2.6]) {
        b.cylinder(R.bridge, t, -1, o, 0.85, y - 0.4, b.pick(18, 8), { top: false });
        if (b.near) {
          b.cylinder(R.bridgeTrim, t, -1, o, 1.05, 1.8, 18);
          b.cylinder(R.bridge, t, y - 3.2, o, 0.85, 1.0, 18, { rTop: 1.15, top: false });
          b.shade({ glow: 1.4 }, () => b.cylinder(R.lampWhite, t, 0.8, o, 1.0, 0.04, 18));
        }
      }
      bx(b, R.bridge, t - 1.1, y - 2.35, -3.5, t + 1.1, y - 1.3, 3.5, 't');
    }
  }));
}

const GAL = 14.5;

/** Plant house: mesh-clad flanks on a pale frame, a raking white band and a dark open gallery under the roof. */
export function rebuiltPlant(b: MeshBuilder, M: Mats) {
  const R = rmats(), L = F.len, ss = F.samples(), out = F.n(L / 2);
  const rest: Vec2[] = [F.pts[F.pts.length - 1], ...PLANT_BACK, F.pts[0]];
  const c: P2 = [208, -185];
  b.shade(NONE, () => {
    patch(b, R.screen, ss, [-2, GAL], (t, y) => F.p(t, -0.4, y), (t, y) => [t, y], out);
    let u = 0;
    for (let i = 1; i < rest.length - 1; i++) {
      const a = rest[i], e = rest[i + 1], l = dist2(a, e);
      wallUV(b, R.screenSide, a, e, -2, GAL, dir3(c, mix2(a, e, 0.5)), u, u + l);
      u += l;
    }
    const core = PLANT_BODY.map((p) => mix2(p, c, 0.12));
    b.extrude(R.plantDark, core, GAL, H - 1.4, { top: false, smooth: 0 });
    patch(b, R.screenTop, ss, [GAL + 0.4, H - 1.4], (t, y) => F.p(t, -2.6, y), (t, y) => [t, y], out);
    b.cap(M.deck, PLANT_BODY, GAL);
    b.extrude(R.fascia, PLANT_BODY, H - 1.4, H, { top: M.deck, bottom: R.fascia, smooth: 0 });

    const A = rest[0], B = rest[1], d = dir3(A, B), south: P3 = [-d[2], 0, d[0]];
    const sOut = (south[0] * (A[0] - c[0]) + south[2] * (A[1] - c[1])) > 0 ? south : neg(south);
    const foot = (k: number) => up3(off2(mix2(A, B, 0.12 + k * 0.76), sOut, 0.2), -1);
    const head = (k: number) => up3(off2(mix2(A, B, -0.06 + k * 1.1), sOut, 2.5), H + 0.6);
    const w = dist2(A, B);
    faceUV(b, R.plantEnd, [foot(0), foot(1), head(1), head(0)], [[w * 0.12, -1], [w * 0.88, -1], [w * 1.04, H], [-w * 0.06, H]], sOut);
    for (const k of [0, 1]) face(b, R.plantEnd, foot(k), up3(k ? B : A, -1), up3(k ? B : A, H), head(k), k ? d : neg(d));
    face(b, M.deck, head(0), head(1), up3(B, H), up3(A, H), UP);
    // Close the gap between the recessed screen and the end wall.
    face(b, R.plantEnd, F.p(L, -0.4, -1), F.p(L, 0.3, -1), F.p(L, 0.3, GAL), F.p(L, -0.4, GAL), out);

    const band = (t: number) => 3 + (GAL - 3.5) * (t / L);
    const Q = (t: number, o: number, dy: number) => F.p(t, o, band(t) + dy);
    patch(b, R.band, ss, [0, 2.2], (t, y) => Q(t, 1.4, y), (t, y) => [t, y], out);
    patch(b, R.fascia, ss, [-0.4, 1.4], (t, o) => Q(t, o, 2.2), (t, o) => [t, o], UP);
    patch(b, R.fascia, ss, [-0.4, 1.4], (t, o) => Q(t, o, 0), (t, o) => [t, o], DOWN);
    for (const [t, s] of [[0, -1], [L, 1]]) { const n = F.n(t); face(b, R.fascia, Q(t, -0.4, 0), Q(t, 1.4, 0), Q(t, 1.4, 2.2), Q(t, -0.4, 2.2), [n[2] * s, 0, -n[0] * s]); }

    bar(b, R.fascia, F, ss, -0.6, 0.5, GAL - 0.6, GAL + 0.4);
    bar(b, R.plantBase, F, ss, -0.6, 0.4, -1, 1.0);

    // Frame standing proud of the louvres.
    const n = Math.round(L / 4.5), step = L / n;
    for (const y of [4.5, 9, 13.5]) bar(b, R.post, F, ss, -0.4, 0.1, y - 0.18, y + 0.18, { caps: false });
    for (let i = 0; i <= n; i++) {
      const t = Math.min(L - 0.3, Math.max(0.3, i * step)), p = F.at(t, -0.1);
      b.block(R.post, p[0], 1, p[1], 0.5, GAL - 1.6, 0.6, { rotY: F.rot(t), top: false });
      if (i % 2 === 0) { const g = F.at(t, -0.6); b.block(R.post, g[0], GAL, g[1], 0.5, H - GAL - 1.4, 0.5, { rotY: F.rot(t), top: false }); }
      if (i === n) continue;
      const m = t + step / 2;
      if (b.near) {
        if (i % 4 === 1) for (const y of [4.5, 9]) {
          b.strut(R.post, F.p(t, 0, y), F.p(t + step, 0, y + 4.5), 0.08, 4);
          b.strut(R.post, F.p(t + step, 0, y), F.p(t, 0, y + 4.5), 0.08, 4);
        }
        if (i % 2 === 0 && i < n - 1) b.strut(R.post, F.p(t, -0.6, GAL + 0.4), F.p(t + 2 * step, -0.6, H - 1.4), 0.14, 4);
        const g = F.at(m, -1.6);
        if (i % 3 === 1) b.block(R.plantDark, g[0], GAL, g[1], 2.6, 1.4 + (i % 2) * 0.5, 1.2, { rotY: F.rot(m) });
      }
    }
    if (b.near) {
      b.tube(R.post, F.samples(1, L - 1).map((t) => F.p(t, -0.3, GAL + 1.5)), 0.05, { radial: 3, caps: false });
      const on = (k: number, v: number, o: number): P3 => { const p = mix3(mix3(foot(0), foot(1), k), mix3(head(0), head(1), k), v); return [p[0] + sOut[0] * o, p[1], p[2] + sOut[2] * o]; };
      for (let i = 0; i <= 10; i++) b.beam(R.post, on(i / 10, 0, 0.1), on(i / 10, 1, 0.1), 0.2, 0.25);
      b.beam(R.fascia, on(0, 1, 0.1), on(1, 1, 0.1), 0.5, 0.6);
      b.beam(M.metal, [215, H + 0.8, -150], [217, H + 0.8, -225], 1.4, 1.4, true);
    }
    for (const [x, z] of [[208, -150], [210, -172], [211, -194], [211, -216]]) {
      b.cylinder(M.metal, x, H, z, 4.5, 1.5, b.pick(14, 8), { top: false });
      b.cap(M.dark, ellipseRing(x, z, 4.4, 4.4, b.pick(14, 8)), H + 1.3);
    }
  });
}
