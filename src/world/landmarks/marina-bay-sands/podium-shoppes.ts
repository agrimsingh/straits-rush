import { rng, type MeshBuilder } from '../_kit/kit';
import type { Vec2 } from '../_kit/meta';
import { contents, doorway, glazedFront } from './podium-doors';
import { dir3, dist2, DOWN, face, faceUV, mix2, mix3, neg, off2, patch, range, UP, up3, wallUV, type P2, type P3 } from './podium-geo';
import type { Mats } from './podium-mats';
import { backing, openSpan, promenade, WALK, walkY } from './podium-promenade';
import { can, canDepth, canE, DOOR_H, doorAt, GAL_TOP, EAVE_E, EAVE_Y, ENTRANCES, FRONT_T, FRONTS, LIP_E, MOUTHS, roofY, RUNS, shellAt, SHELL_E, SHELL_RUN, SHOP_E, SHOP_TOP, SLAT_E } from './podium-plan';
import * as S from './site';

// Arc length along the frontage, snapped so each canopy bay is one 7.5 m module.
const U = (i: number) => i * 7.5;
const at = (i: number, e: number, y: number) => up3(canE(i, e), y);
const outward = (i: number) => dir3(can(i, 0), can(i, 1));

export function shoppes(b: MeshBuilder, M: Mats) {
  RUNS.forEach(([r0, r1], k) => run(b, M, r0, r1, k));
  corridor(b, M, 0);
  corridor(b, M, 1);
}

function run(b: MeshBuilder, M: Mats, r0: number, r1: number, k: number) {
  const far = b.lod === 2;
  const step = b.pick(1, 2, 4);
  const I = range(r0, r1, Math.max(1, Math.round((r1 - r0) / step)));
  const SV = range(0, 1, b.pick(7, 4, 2));
  const shellTop = SHELL_E + SHELL_RUN;
  const shellH = shellAt(1)[1] - EAVE_Y;
  // Split into chunks so each patch has a sensible facing.
  for (let c = r0; c < r1; c += 8) {
    const J = I.filter((i) => i >= c && i <= c + 8);
    if (J[0] !== c) J.unshift(c);
    if (J[J.length - 1] !== Math.min(r1, c + 8)) J.push(Math.min(r1, c + 8));
    const out = outward((J[0] + J[J.length - 1]) / 2);
    const inner = (i: number) => canDepth(i);
    // roof
    const E = range(0, 1, b.pick(6, 3, 2));
    const e0 = b.near ? SLAT_E : LIP_E;
    const roofP = (i: number, t: number, dy = 0) => { const e = e0 + (inner(i) - e0) * t; return at(i, e, roofY(e) + dy); };
    patch(b, M.canopy, J, E, (i, t) => roofP(i, t), (i, t) => [t * 30, U(i)], UP);
    patch(b, M.wall, J, [14, roofY(40)], (i, y) => up3(can(i, 0), y), (i, y) => [U(i), y], neg(out));
    // ground shops and forecourt spill
    const [o0, o1] = openSpan(k), closed = b.near ? (j: number) => J[j] < o0 || J[j] >= o1 : undefined;
    b.shade({ phase: k }, () => patch(b, M.shop, J, [0, 1], (i, v) => at(i, SHOP_E, v ? SHOP_TOP : 0.3), (i, v) => [U(i), v ? 4.69 : 0.01], out, closed));
    if (!far) {
      // Where the plinth runs on past the walk, the granite stays level with it.
      const level = (i: number) => Math.min(1, Math.max(0, Math.min(i - 30, 43.5 - i)));
      const D = (b.near ? WALK : [WALK[0], WALK[1], WALK[3], WALK[6]]).map(([d]) => d);
      patch(b, M.graniteWalk, J, D, (i, d) => at(i, SHOP_E - d, Math.max(walkY(d), level(i) > 0 ? 0.35 - (1 - level(i)) * 0.5 - Math.max(0, d - 7.6) * 0.025 : -1)), (i, d) => [U(i), d], UP);
      // eave over the shops
      patch(b, M.eave, J, [SHOP_TOP, EAVE_Y], (i, y) => at(i, EAVE_E, y), (i, y) => [U(i), y], out);
      patch(b, M.eaveSoffit, J, [EAVE_E, SHOP_E], (i, e) => at(i, e, SHOP_TOP), (i, e) => [U(i), e + 0.2], DOWN);
      patch(b, M.eave, J, [EAVE_E, SHELL_E + 0.2], (i, e) => at(i, e, EAVE_Y), (i, e) => [U(i), e], UP);
    }
    // curved upper glazing
    const sh = (i: number, v: number) => { const [e, y] = shellAt(v); return at(i, e, far && v === 0 ? SHOP_TOP : y); };
    const shUV = (i: number, v: number): P2 => [U(i), ((shellAt(v)[1] - EAVE_Y) / shellH) * 12.5];
    patch(b, M.shell, J, SV, sh, shUV, [out[0], 0.6, out[2]]);
    // cantilevered lip
    patch(b, M.lip, J, [-0.45, 0.1], (i, y) => at(i, LIP_E, roofY(LIP_E) + y), (i, y) => [U(i), y + 16], out);
    if (!far) {
      const under = b.near ? [SLAT_E, shellTop + 0.5] : [LIP_E, 4, shellTop + 0.5];
      patch(b, M.slats, J, under, (i, e) => at(i, e, roofY(e) - 0.35), (i, e) => [U(i), e], DOWN);
      if (b.near) {
        // open louvres in the outer cantilever
        for (let e = LIP_E + 0.7; e < SLAT_E; e += 0.6) {
          patch(b, M.slats, J, [0, 1], (i, v) => at(i, e + v * 0.4, roofY(e) - 0.55 + v * 0.45), (i, v) => [U(i), e + v * 0.3], [out[0], -0.8, out[2]]);
          patch(b, M.canopy, J, [0, 1], (i, v) => at(i, e + v * 0.4, roofY(e) - 0.53 + v * 0.45), (i, v) => [U(i), e], [-out[0], 0.8, -out[2]]);
        }
      }
    }
  }

  if (b.near) { promenade(b, M, k); backing(b, M, r0, r1); }
  for (const [i, o] of [[r0, r0 + 1], [r1, r1 - 1]]) endWall(b, M, i, dir3(can(o, 0.5), can(i, 0.5)), SV, i === 0);
  if (far) return;

  const R = rng('shoppes' + k);
  for (let i = r0; i <= r1; i++) {
    const d = canDepth(i);
    if (b.near) {
      // ribs over the roof and under the cantilever
      b.sweep(M.rib, [LIP_E, 3, SLAT_E, shellTop].map((e) => at(i, e, roofY(e) - 0.4)), [[-0.18, -0.35], [0.18, -0.35], [0.18, 0.35], [-0.18, 0.35]], { caps: false });
      b.tube(M.lip, range(SLAT_E, d, 4).map((e) => at(i, e, roofY(e) + 0.08)), 0.16, { radial: 3, caps: false });
      if (i > r0 && i < r1) {
        b.tube(M.metal, SV.map((v) => { const [e, y] = shellAt(v); return at(i, e - 0.08, y + 0.05); }), 0.14, { radial: 3, caps: false });
        for (const f of [1 / 3, 2 / 3]) b.tube(M.metal, SV.map((v) => { const [e, y] = shellAt(v); return at(i + f, e - 0.05, y + 0.03); }), 0.05, { radial: 3, caps: false });
        const p = canE(i, SHOP_E - 0.15), q = canE(i + 0.5, SHOP_E - 0.15), rot = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
        const pick = R();
        if (pick < 0.55 && (i < openSpan(k)[0] || i > openSpan(k)[1])) b.block(pick < 0.25 ? M.stone : M.dark, p[0], 0.3, p[1], pick < 0.25 ? 0.9 : 0.35, SHOP_TOP - 0.3, 0.5, { rotY: rot, top: false });
      }
    }
    if ((i - r0) % 5 === 2 && i < r1 - 1.5) mast(b, M, i);
  }
}

/** A-frame mast staying the canopy. */
function mast(b: MeshBuilder, M: Mats, i: number) {
  const d = canDepth(i), top = at(i, d - 3, 40);
  const r = b.pick(0.5, 0.65);
  for (const di of [-0.45, 0.45]) b.tube(M.mast, [at(i + di, d - 1, roofY(d) - 1), top], (t) => r * (1 - 0.4 * t), { radial: b.pick(6, 3), caps: false });
  for (const di of [-1, 1]) {
    b.strut(M.steel, top, at(i + di, 4, roofY(4)), b.pick(0.14, 0.28), 3);
    if (b.near) b.strut(M.steel, mix3(at(i, d - 2, roofY(d)), top, 0.55), at(i + di * 0.5, d * 0.55, roofY(d * 0.55)), 0.08, 3);
  }
  if (b.near) b.strut(M.steel, top, at(i, d + 12, 22), 0.09, 3);
}

/** Glazed end of a canopy run, following the quarter-vault section. */
function endWall(b: MeshBuilder, M: Mats, i: number, f: P3, SV: number[], south: boolean) {
  const d = canDepth(i), far = b.lod === 2;
  const shellTop = SHELL_E + SHELL_RUN;
  const y0 = far ? 0 : EAVE_Y;
  const prof: [number, number][] = [...SV.map((v) => { const [e, y] = shellAt(v); return [e, v === 0 ? y0 : y] as [number, number]; }), [d, roofY(d)], [d, y0]];
  const cE = (d + SHELL_E) / 2;
  const s = south ? M.portalEnd : M.foyer;
  const uv = (e: number, y: number): P2 => (south ? [((e - cE) / ((d - SHELL_E) / 2)) * 10.99, Math.max(0.01, y - EAVE_Y)] : [e, y - EAVE_Y + 6.5]);
  // fan from the inner bottom corner
  const o = prof[prof.length - 1];
  for (let k = 0; k < prof.length - 2; k++) {
    const A = at(i, o[0], o[1]), B = at(i, prof[k][0], prof[k][1]), C = at(i, prof[k + 1][0], prof[k + 1][1]);
    triUV(b, s, [A, B, C], [uv(o[0], o[1]), uv(...prof[k]), uv(...prof[k + 1])], f);
  }
  if (!far) {
    wallUV(b, M.shop, canE(i, SHOP_E), canE(i, d), 0.3, SHOP_TOP, f, 900 + i * 7.5, 900 + i * 7.5 + d - SHOP_E, 0.01, 4.69);
    const along = (e: number, off: number, y: number) => up3(off2(canE(i, e), f, off), y);
    face(b, M.lip, along(EAVE_E, 1.5, SHOP_TOP), along(d, 1.5, SHOP_TOP), along(d, 1.5, EAVE_Y), along(EAVE_E, 1.5, EAVE_Y), f);
    face(b, M.soffit, along(EAVE_E, 0, SHOP_TOP), along(d, 0, SHOP_TOP), along(d, 1.5, SHOP_TOP), along(EAVE_E, 1.5, SHOP_TOP), DOWN);
    face(b, M.lip, along(EAVE_E, 0, EAVE_Y), along(d, 0, EAVE_Y), along(d, 1.5, EAVE_Y), along(EAVE_E, 1.5, EAVE_Y), UP);
    face(b, M.lip, along(EAVE_E, 0, SHOP_TOP), along(EAVE_E, 1.5, SHOP_TOP), along(EAVE_E, 1.5, EAVE_Y), along(EAVE_E, 0, EAVE_Y), outward(i));
    if (b.near) for (let e = 6; e < d; e += 7) { const [x, z] = off2(canE(i, e), f, 1.1); b.block(M.pier, x, 0.3, z, 0.6, SHOP_TOP - 0.3, 0.6, { top: false }); }
  }
  patch(b, M.lip, [LIP_E, 3, shellTop, 22, d], [-0.6, 0.1], (e, y) => at(i, e, roofY(e) + y), (e, y) => [e, y + 16], f);
}

function triUV(b: MeshBuilder, s: Mats[keyof Mats], p: [P3, P3, P3], t: [P2, P2, P2], f: P3) {
  const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  b.begin(s);
  const id = p.map((q, k) => b.vert(q[0], q[1], q[2], f[0], f[1], f[2], t[k][0], t[k][1]));
  if (n[0] * f[0] + n[1] * f[1] + n[2] * f[2] >= 0) b.tri(id[0], id[1], id[2]); else b.tri(id[0], id[2], id[1]);
}

function corridor(b: MeshBuilder, M: Mats, idx: number) {
  const far = b.lod === 2;
  const [m0w, e0, e1, m1w] = MOUTHS[idx];
  const D = ENTRANCES[idx], live = D.live;
  // The south vault ends at the Bayfront entrance.
  const B = ENTRANCES[2];
  const m0e: Vec2 = idx ? e0 : doorAt(B, B.x0, -0.6), m1e: Vec2 = idx ? e1 : doorAt(B, B.x1, -0.6);
  const nu = b.pick(8, 4, 2), nt = b.pick(12, 6, 3);
  const wid = dist2(m0w, m1w), len = dist2(m0w, m0e), spring = 16;
  const quad = [m0w, m0e, m1e, m1w];
  if (live && b.near) {
    // Hollow shell around the galleria, closed by stand-in end walls.
    b.cap(M.deck, quad, spring);
    b.cap(M.soffitDim, [m0w, m0e, m1e, m1w, FRONTS[0][0], FRONTS[0][1]], GAL_TOP, true);
    wallUV(b, M.wall, m0w, m0e, GAL_TOP, spring, dir3(m1w, m0w));
    wallUV(b, M.wall, m1w, m1e, GAL_TOP, spring, dir3(m0w, m1w));
    wallUV(b, M.wall, m0e, m1e, GAL_TOP, spring, [B.out[0], 0, B.out[1]]);
    contents(b, true, () => wallUV(b, M.wall, m0w, m1w, -1, GAL_TOP, dir3(m0e, m0w)));
  } else {
    b.extrude(M.wall, idx ? S.CORR2 : S.CORR1, -3, spring, { top: M.deck });
    b.extrude(idx ? M.foyer : M.wall, quad, -3, spring, { top: M.deck, smooth: 0 });
  }
  const f = (u: number, t: number): P3 => up3(mix2(mix2(m0w, m1w, t), mix2(m0e, m1e, t), u), spring + Math.sin(Math.PI * t) * Math.min(7, wid * 0.26));
  const NT = range(0, 1, nt);
  patch(b, M.vault, range(0, 1, nu), NT, f, (u, t) => [u * len, t * wid], UP);
  for (const [u, dir] of [[0, dir3(m0e, m0w)], [1, dir3(m0w, m0e)]] as [number, P3][])
    patch(b, M.foyer, NT, [0, 1], (t, v) => { const p = f(u, t); return v ? p : [p[0], spring - 0.1, p[2]]; }, (t, v) => [t * 22, 6.5 + v * 6], dir);
  if (b.near) for (let k = 0; k <= 8; k++) b.tube(M.lip, NT.map((t) => f(k / 8, t)), k === 8 || k === 0 ? 0.5 : 0.25, { radial: 4, caps: false });

  // Broad arched canopy over the mouth.
  const [c0, c1] = S.CAN_CUTS[idx];
  const rise = idx ? 4.5 : 6.5;
  const g = (t: number, s: number, dy = 0): P3 => {
    const i = c0 + (c1 - c0) * s, e = (1 - t) * canDepth(i);
    return up3(can(i, t), roofY(e) + dy + Math.pow(Math.sin(Math.PI * s), 0.8) * rise);
  };
  const w2 = dist2(can(c0, 1), can(c1, 1)), G = range(0, 1, nt + 4), T = range(0, 1.04, b.pick(6, 3, 2));
  patch(b, M.vault, T, G, (t, s) => g(t, s), (t, s) => [t * 33, s * w2], UP);
  if (!far) {
    patch(b, M.vaultUnder, T, G, (t, s) => g(t, s, -0.3), (t, s) => [t * 33, s * w2], DOWN);
    b.tube(M.steelWarm, G.map((s) => g(1.04, s, -0.2)), 0.5, { radial: b.pick(8, 4), caps: false });
    if (b.near) {
      for (const t of [0.2, 0.4, 0.6, 0.8]) b.tube(M.steelWarm, G.map((s) => g(t, s, -0.45)), 0.25, { radial: 4, caps: false });
      for (let k = 1; k < 10; k++) b.tube(M.steelWarm, T.map((t) => g(t, k / 10, -0.4)), 0.15, { radial: 3, caps: false });
    }
  }

  // Entrance front: a tall glazed portal between solid piers, flanked by shops.
  const [f0, f1] = FRONTS[idx], ft = FRONT_T[idx];
  const hw = dist2(f0, f1) / 2, pw = Math.min(D.pw, hw), mid = (D.x0 + D.x1) / 2;
  const sOfX = (x: number) => Math.min(1, Math.max(0, 0.5 - (x - mid) / (2 * hw)));
  const top = (x: number) => g(ft, sOfX(x))[1];
  b.cap(M.deck, [m1w, f0, f1, m0w], spring);
  const along: P3 = [D.u[0], 0, D.u[1]];
  const y0 = live && b.near ? GAL_TOP : -1;
  wallUV(b, M.wall, m1w, f0, y0, spring, neg(along));
  wallUV(b, M.wall, f1, m0w, y0, spring, along);
  // close the gap between the box roof and the canopy behind the front
  patch(b, M.wall, range(D.x0, D.x1, 8), [0, 1], (x, v) => { const p = g(0, sOfX(x)); return v ? p : [p[0], spring - 1, p[2]]; }, (x, v) => [x, v * 8], [-D.out[0], 0, -D.out[1]]);
  for (const s of [0, 1]) patch(b, M.wall, [0, ft], [0, 1], (t, v) => { const p = g(t, s); return v ? p : [p[0], spring - 1, p[2]]; }, (t, v) => [t * 30, v * 5], s ? neg(along) : along);

  b.at(D.p[0], 0, D.p[1], D.rot, () => {
    glazedFront(b, idx ? M.portalNorth : M.portalMain, D, -pw, pw, top, b.pick(10, 6, 3));
    for (const [xa, xb] of [[D.x0, -pw], [pw, D.x1]]) {
      if (xb - xa < 1) continue;
      const xs = range(xa, xb, 4), hi = live && b.near ? GAL_TOP : 6.5;
      patch(b, M.foyer, xs, [0, 1], (x, v) => [x, v ? top(x) : hi, -0.6], (x, v) => [x, v ? top(x) : hi], [0, 0, 1]);
      contents(b, live, () => {
        if (hi > 6.5) faceUV(b, M.foyer, [[xa, 6.5, -0.6], [xb, 6.5, -0.6], [xb, hi, -0.6], [xa, hi, -0.6]], [[xa, 6.5], [xb, 6.5], [xb, hi], [xa, hi]], [0, 0, 1]);
        faceUV(b, M.shop, [[xa, 0.3, -0.6], [xb, 0.3, -0.6], [xb, 5, -0.6], [xa, 5, -0.6]], [[1500, 0.01], [1500 + xb - xa, 0.01], [1500 + xb - xa, 4.69], [1500, 4.69]], [0, 0, 1]);
      });
      b.box(M.white, [xa, 5, -0.8], [xb, 6.6, 1.2], { bottom: M.soffit });
      if (live && b.near) b.box(M.white, [xa, GAL_TOP - 0.3, -0.8], [xb, GAL_TOP + 0.3, 0.1], { bottom: M.soffitDim });
    }
    patch(b, M.spill, [D.x0, D.x1], [-0.6, 16], (x, z) => [x, 0.34, z], (x, z) => [x, z], UP);
    if (far) return;
    for (const sg of [-1, 1]) {
      const x = sg * Math.min(pw, hw - 0.8);
      b.block(M.pier, x, 0, 0.6, 2.2, top(x) + 0.3, 2.6, { top: false });
    }
    b.box(M.white, [-pw, DOOR_H, 0], [pw, DOOR_H + 1.0, 1.0], { bottom: M.soffit });
    if (live) b.box(M.white, [-pw, GAL_TOP - 0.3, 0], [pw, GAL_TOP + 0.3, 0.6], { bottom: M.soffitDim });
    if (b.near) {
      for (let x = -Math.floor(pw / 3) * 3; x < pw - 1; x += 3) if (x > -pw + 1) b.box(M.metal, [x - 0.1, DOOR_H + 1, 0], [x + 0.1, top(x), 0.6], { top: false });
      for (let y = 7.5; y < 24; y += 3) {
        let e = pw;
        while (e > 1 && top(e) < y + 0.3) e -= 0.5;
        if (e > 1) b.box(M.metal, [-e, y - 0.08, 0], [e, y + 0.08, 0.4], { bottom: true });
      }
    }
    // rail carrying the lettering
    b.box(M.dark, [-pw + 2, 10.0, 0], [pw - 2, 10.15, 0.9], { bottom: true });
  });
  if (b.near) doorway(b, M, D);
}
