import type { MeshBuilder } from '../_kit/kit';
import type { Vec2 } from '../_kit/meta';
import { doorway, glazedFront } from './podium-doors';
import { DOWN, face, faceUV, mix3, patch, range, UP, up3, type P2, type P3 } from './podium-geo';
import { frontMats, type Mats } from './podium-mats';
import { ARCH, DOOR_H, ENTRANCES, GAL_TOP, LINK_COLS, LINK_HW, LINK_ROOF, LINK_T0, LINK_T1, LINK_Y, linkAt, linkEnd } from './podium-plan';

/** Sweeping arched canopy over the Bayfront entrance to the southern view corridor. */
export function arch(b: MeshBuilder, M: Mats) {
  const D = ENTRANCES[2];
  const local = (p: Vec2): P2 => { const x = p[0] - D.p[0], z = p[1] - D.p[1]; return [x * D.u[0] + z * D.u[1], x * D.out[0] + z * D.out[1]]; };
  // The lip overhangs the mapped mouth; the rear edge meets the glazed front.
  const lip = ARCH.map((p) => { const q = local(p); return [q[0], q[1] + 4] as P2; });
  const rear = [D.x0, D.x1];
  const far = b.lod === 2;
  b.at(D.p[0], 0, D.p[1], D.rot, () => {
    const A = range(0, 1, b.pick(20, 10, 5));
    const G = (u: number, t: number, dy = 0): P3 => {
      const rise = Math.sin(Math.PI * (0.7 * u + 0.12));
      const swell = 2.5 * Math.sin(t * (Math.PI / 2));
      const x1 = lip[0][0] + (lip[1][0] - lip[0][0]) * u, z1 = lip[0][1] + (lip[1][1] - lip[0][1]) * u;
      const x0 = rear[0] + (rear[1] - rear[0]) * u;
      return [x0 + (x1 - x0) * t, 16.5 + 7 * rise + swell * (0.4 + rise * 0.6) + dy, z1 * t];
    };
    const T = range(0, 1, b.pick(7, 3, 2));
    patch(b, M.vault, A, T, G, (u, t) => [t * 22, u * 40], UP);
    if (!far) {
      patch(b, M.vaultUnder, A, T, (u, t) => G(u, t, -0.3), (u, t) => [t * 22, u * 40], DOWN);
      b.tube(M.steelWarm, A.map((u) => G(u, 1)), 0.7, { radial: b.pick(8, 4), caps: false });
      if (b.near) {
        for (const t of [0.3, 0.6, 0.8]) b.tube(M.steelWarm, A.map((u) => G(u, t, -0.4)), 0.3, { radial: 4, caps: false });
        for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) b.tube(M.steelWarm, T.map((t) => G(u, t, -0.4)), 0.2, { radial: 4, caps: false });
      }
    }
    for (const u of [0, 1]) {
      for (const t of far ? [0.95] : [0.05, 0.95]) { const p = G(u, t); b.block(M.pier, p[0], -1, p[2], 1.8, p[1] + 1.3, 1.8, { top: false }); }
      const p = G(u, 0.6), q = G(u, 0);
      for (const sg of [-1, 1]) face(b, M.wall, [p[0], -1, p[2]], [q[0], -1, q[2]], q, p, [sg, 0, 0]);
    }
    const top = (x: number) => G((x - D.x0) / (D.x1 - D.x0), 0)[1];
    glazedFront(b, M.portalBay, D, D.x0, D.x1, top, b.pick(12, 6, 4), -(D.x0 + D.x1) / 2, [-13.8, 8.7]);
    patch(b, M.spill, [0, 1], [0, 1.3], (u, t) => { const p = G(u, t); return [p[0], 0.34, p[2]]; }, (u, t) => [u * 40, t * 20], UP);
    if (!far) {
      b.box(M.white, [D.x0, DOOR_H + 0.4, 0], [D.x1, DOOR_H + 1.4, 3.5], { bottom: M.soffit });
      b.box(M.white, [D.x0, GAL_TOP - 0.3, 0], [D.x1, GAL_TOP + 0.4, 0.8], { bottom: M.soffitDim });
      b.box(M.dark, [-8, 10.0, 0], [8, 10.15, 0.9], { bottom: true });
      for (const u of [0.12, 0.28, 0.42, 0.76, 0.9]) { const p = G(u, 0); b.block(M.steelWarm, p[0], 0, 0.3, 0.4, p[1], 0.6, { top: false }); }
      for (const sg of [-1, 1]) b.block(M.pier, sg * (D.hw + 6), 0, 3, 0.7, DOOR_H + 0.4, 0.7, { top: false });
    }
    if (b.near) {
      // modelled mullions and transoms on the portal glazing
      const s = frontMats().mullion, c = (D.x0 + D.x1) / 2;
      for (let k = -7; k <= 7; k++) {
        const x = c + k * 3;
        if (x < D.x0 + 0.5 || x > D.x1 - 0.5) continue;
        b.box(s, [x - 0.07, Math.abs(x) < D.hw + 0.2 ? DOOR_H + 1.4 : 0, -0.05], [x + 0.07, top(x), 0.35], { top: false });
      }
      for (let y = 1.5; y < 23; y += 3) {
        if (y < DOOR_H + 1.5 || Math.abs(y - GAL_TOP) < 1) continue;
        let a = D.x0, e = D.x1;
        while (a < e && top(a) < y + 0.3) a += 0.5;
        while (e > a && top(e) < y + 0.3) e -= 0.5;
        if (e - a > 1) b.box(s, [a, y - 0.07, -0.05], [e, y + 0.07, 0.25], { bottom: true });
      }
    }
    if (b.near) for (const sg of [0, 1]) {
      const p = G(sg, 0.95), k = sg ? -1 : 1, foot: P3 = [p[0], 9, p[2]];
      b.strut(M.steelWarm, foot, G(sg + k * 0.15, 1), 0.25, 6);
      b.strut(M.steelWarm, foot, G(sg + k * 0.08, 0.8), 0.2, 6);
    }
  });
  if (b.near) doorway(b, M, D);
}

/** Enclosed link bridge with deep fascias, a planted roof and paired columns. */
export function linkBridge(b: MeshBuilder, M: Mats) {
  const t0 = LINK_T0 - 5, t1 = LINK_T1, y = LINK_Y, w = LINK_HW, roofY = y + 4;
  const far = b.lod === 2;
  const end = (o: number) => linkAt(linkEnd(o), o);
  const strip = (o0: number, o1: number): P2[] => [linkAt(t0, o0), end(o0), end(o1), linkAt(t0, o1)];
  // The deck stops just short of the doorway threshold.
  b.extrude(M.white, strip(-w, w), y - 1.5, y + 0.6, { bottom: M.soffitDim, top: far, smooth: 0 });
  b.extrude(M.white, strip(-w - 0.5, w + 0.5), roofY, LINK_ROOF, { bottom: M.soffit, top: M.lawn, smooth: 0 });
  const o = linkAt(0, 0);
  for (const sg of [-1, 1]) {
    const g = sg * (w - 0.35), a = linkAt(t0, g), c = end(g), m = linkAt(0, sg);
    const f: P3 = [m[0] - o[0], 0, m[1] - o[1]];
    faceUV(b, M.bridge, [up3(a, y + 0.6), up3(c, y + 0.6), up3(c, roofY), up3(a, roofY)], [[0, 0.6], [84, 0.6], [84, 3.98], [0, 3.98]], f);
    if (far) continue;
    // upstand along the deck edge, sitting on the deck
    b.extrude(M.white, strip(sg * (w - 0.4), sg * (w + 0.2)), y - 1.4, y + 0.75, { bottom: true, smooth: 0 });
    if (b.near) {
      for (let t = t0 + 1; t < t1 - 1; t += 2) { const p = linkAt(t, sg * (w - 0.3)); b.block((t - t0 - 1) % 6 === 0 ? M.steel : M.metal, p[0], y + 0.6, p[1], 0.12, 3.4, 0.12, { top: false }); }
      const e = (t: number, yy: number) => up3(linkAt(t, sg * (w + 0.23)), yy);
      b.shade({ glow: 0.4 }, () => face(b, M.led, e(4, y - 1.1), e(t1 - 8, y - 1.1), e(t1 - 8, y - 1.0), e(4, y - 1.0), f));
    }
  }
  if (!far) b.cap(M.pave, strip(-w + 0.4, w - 0.4), y + 0.58);
  if (far) return;
  for (const [x, z] of LINK_COLS) {
    b.cylinder(M.pier, x, -1, z, 0.85, y - 0.4, b.pick(14, 6), { top: false });
    if (b.near) b.cylinder(M.concrete, x, -1, z, 1.1, 1.8, 14);
  }
  for (let i = 0; i < LINK_COLS.length; i += 2) {
    const A = up3(LINK_COLS[i], y - 1.9), B = up3(LINK_COLS[i + 1], y - 1.9);
    b.beam(M.white, mix3(A, B, -0.15), mix3(A, B, 1.15), 2, 0.9, true);
  }
}
