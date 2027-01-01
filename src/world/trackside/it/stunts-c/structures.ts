import { M, S, Xf, scaleHex } from '../../../lookdev/stretch/dress/geo';
import { GALV, banner, board, bollard, cone, crate, fender, flood, lace, rail, scaffold, tent, truss, type Build } from './kit';
import { X } from './material';

/** Floating platform in frame f (origin at the water, centre of the near edge), extending to -z. Returns deck height. */
export function pontoon(K: Build, f: Xf, L: number, D: number, o: { barge?: boolean; y?: number } = {}): number {
  const g = K.g, d = K.fine, r = K.rng, look = K.L, h = L / 2;
  g.f = d.f = f;
  const y = o.y ?? (o.barge ? 0.9 : 0.5);
  if (o.barge) {
    // Steel barge with raked ends.
    const rk = 0.8;
    g.m(X.hull, look.hull);
    g.quad([-h + rk, -0.4, 0], [h - rk, -0.4, 0], [h, y - 0.1, 0], [-h, y - 0.1, 0], 0.7);
    g.quad([h - rk, -0.4, -D], [-h + rk, -0.4, -D], [-h, y - 0.1, -D], [h, y - 0.1, -D], 0.7);
    g.quad([h - rk, -0.4, 0], [h - rk, -0.4, -D], [h, y - 0.1, -D], [h, y - 0.1, 0], 0.7);
    g.quad([-h + rk, -0.4, -D], [-h + rk, -0.4, 0], [-h, y - 0.1, 0], [-h, y - 0.1, -D], 0.7);
    g.m(X.hull, 0x8a8e92).bx(-h - 0.04, y - 0.22, -D - 0.04, h + 0.04, y - 0.02, 0.04, 8);
    for (let x = -h + 1.5; x < h - 1; x += 3) fender(d, x, y - 0.5, 0.12, 0.28);
    for (const sx of [-1, 1]) { bollard(d, sx * (h - 0.5), y, -0.4); bollard(d, sx * (h - 0.5), y, -D + 0.4); }
    d.img(K.img('hull', r.i(2)), 0, S.atlas, 0xc8c8c8).panel(-h + 1.9, y - 0.75, -h + 2.9, y - 0.25, 0.01);
  } else {
    // Separate float modules under a framed deck.
    const n = Math.max(1, Math.round(L / 2)), m = L / n;
    g.flat(0x15171a, 1).bx(-h + 0.1, -0.3, -D + 0.15, h - 0.1, y - 0.15, -0.15, 12, 0.4);
    for (let i = 0; i < n; i++) {
      const x = -h + (i + 0.5) * m;
      g.m(X.poly, scaleHex(look.float, r.r(0.85, 1.1)));
      g.bx(x - m / 2 + 0.05, -0.3, -D + 0.05, x + m / 2 - 0.05, y - 0.16, -0.05, 12 | (i ? 2 : 0) | (i < n - 1 ? 1 : 0), 0.6);
    }
    g.m(X.beam, 0x5c4432).bx(-h, y - 0.18, -D, h, y - 0.02, 0, 4);
    g.m(S.rubber, 0x222224).tube([[-h, y - 0.1, 0.05], [h, y - 0.1, 0.05]], 0.07, 6);
    for (let x = -h + 1.2; x < h - 0.5; x += 3.4) fender(d, x, y - 0.28, 0.14, 0.22);
  }
  // Deck with boards across.
  g.m(look.walkSurf, look.walk);
  g.quadW(f.p(-h, y, 0), f.p(h, y, 0), f.p(h, y, -D), f.p(-h, y, -D), 1, 1, [0, 0, 0, L, D, L, D, 0]);
  // Safety edge.
  g.m(M.paint, 0xb8963e).top(-h, -0.14, h, -0.04, y + 0.006);
  return y;
}

/** Mooring pile with a collar. */
export function pile(K: Build, f: Xf, x: number, z: number, top = 2.2) {
  const g = K.g; g.f = f;
  g.m(X.beam, 0x5c4432).cyl(x, -0.5, z, 0.22, top + 0.5, 10);
  g.m(M.paint, 0xc8a030).cyl(x, top - 0.3, z, 0.225, 0.3, 10);
  g.m(X.galv, 0x70747a).cyl(x, 0.3, z, 0.3, 0.2, 10);
}

/** Raked scaffold stand facing +z, front edge at z. */
export function stand(K: Build, f: Xf, x: number, y: number, z: number, L: number, rows: number, o: { roof?: boolean; fill?: number; i?: number } = {}) {
  const g = K.g, d = K.fine, r = K.rng, look = K.L;
  g.f = d.f = f.at(x, y, z);
  const h = L / 2, dep = 0.85, rise = 0.42, y0 = 0.7, D = rows * dep, top = y0 + (rows - 1) * rise;
  // Front skirt with sponsor boards.
  g.flat(0x1c1d1f, 1).panel(-h, 0, h, y0, -0.05, 0.5, 0.7);
  const nb = Math.max(1, Math.round(L / 3)), bw = L / nb;
  for (let i = 0; i < nb; i++) g.board(K.img('board', K.brand((o.i ?? 0) + (i % 2))), 0.4, 0xd0d0d0).panel(-h + i * bw + 0.03, 0.06, -h + (i + 1) * bw - 0.03, y0 - 0.04, 0.0);
  for (let k = 0; k < rows; k++) {
    const yy = y0 + k * rise, zz = -k * dep;
    g.m(X.tread, 0x8a8e92).top(-h, zz - dep, h, zz, yy);
    g.m(M['steel-dark'], 0x4a4c50).panel(-h, yy - (k ? rise : 0.1), h, yy, zz, 0.5, 0.9);
    // Seats in colour blocks, with an aisle.
    const aisle = L > 8 ? 0.6 : 0;
    for (const [a, b] of aisle ? [[-h + 0.2, -aisle], [aisle, h - 0.2]] : [[-h + 0.2, h - 0.2]]) {
      const col = look.seat[(Math.floor((k + (a < 0 ? 0 : 1)) / 2) + (o.i ?? 0)) % 2];
      g.m(X.poly, col).bx(a, yy + 0.4, zz - 0.7, b, yy + 0.45, zz - 0.3, 0);
      g.m(X.galv, 0x707478).bx(a, yy + 0.3, zz - 0.55, b, yy + 0.4, zz - 0.48, 4);
      const n = Math.floor((b - a) / 0.55);
      for (let i = 0; i < n; i++) {
        const sx = a + ((i + 0.5) * (b - a)) / n;
        d.m(X.poly, scaleHex(col, r.r(0.9, 1.05))).quad([sx - 0.22, yy + 0.45, zz - 0.68], [sx + 0.22, yy + 0.45, zz - 0.68], [sx + 0.2, yy + 0.82, zz - 0.78], [sx - 0.2, yy + 0.82, zz - 0.78], 0.7);
        if (r.p(o.fill ?? 0.55)) K.fan(g.f, sx, yy, zz - 0.5, true);
      }
    }
    if (aisle) g.m(X.tread, 0x9a9a90).bx(-aisle, yy - rise / 2, zz - 0.1, aisle, yy - 0.2, zz + 0.3, 8);
  }
  // Scaffold beneath.
  g.m(X.galv, GALV);
  const nbay = Math.max(1, Math.round(L / 2.4));
  for (let i = 0; i <= nbay; i++) {
    const xx = -h + (L * i) / nbay;
    g.bar([xx, 0, -D], [xx, top + 1.1, -D], 0.06);
    g.bar([xx, y0 - 0.1, 0], [xx, top - 0.1, -D], 0.07);
    if (i === 0 || i === nbay) {
      for (let k = 1; k < rows; k += 2) g.bar([xx, 0, -k * dep], [xx, y0 + k * rise, -k * dep], 0.06);
      g.bar([xx, 0.2, 0], [xx, 0.2, -D], 0.05);
      lace(g, [xx, 0.2, -D], [xx, y0, -0.2], 0.05);
      g.bar([xx, y0 + 1.05, 0], [xx, top + 1.05, -D + dep], 0.05);
      lace(g, [xx, y0 + 0.55, 0], [xx, top + 0.55, -D + dep], 0.04);
      g.bar([xx, 0, 0], [xx, y0 + 1.05, 0], 0.06);
    }
    if (i < nbay) { const x2 = xx + L / nbay; lace(g, [xx, 0.2, -D], [x2, top, -D], 0.05); lace(g, [x2, 0.2, -D], [xx, top, -D], 0.05); }
  }
  g.bar([-h, top + 1.1, -D], [h, top + 1.1, -D], 0.05); g.bar([-h, 0.2, -D], [h, 0.2, -D], 0.05);
  rail(g, [-h, -0.03], [h, -0.03], y0, 0.95);
  // Back screen.
  const ns = Math.max(1, Math.round(L / 4));
  for (let i = 0; i < ns; i++) banner(g, K.img('board', K.brand((o.i ?? 0) + 2)), -h + (L * i) / ns + 0.05, top + 0.1, -h + (L * (i + 1)) / ns - 0.05, top + 1.05, -D + 0.04, 0.03);
  if (o.roof) {
    // Cantilevered trusses carrying a tensioned membrane that sags between them.
    const H = top + 2.5, nb = Math.max(2, Math.round(L / 5)), bw = L / nb, zf = 0.3, zb = -D - 0.2;
    const yAt = (t: number) => H + 0.55 * t;
    for (let i = 0; i <= nb; i++) {
      const xx = -h + bw * i;
      g.m(X.galv, look.frame);
      g.bar([xx, 0, -D - 0.15], [xx, H + 1.1, -D - 0.15], 0.16, 0.22);
      g.bar([xx, H, zb], [xx, yAt(1), zf], 0.12, 0.16);
      g.bar([xx, H + 0.75, zb], [xx, yAt(1) + 0.08, zf], 0.08);
      for (let k = 0; k < 4; k++) {
        const t0 = k / 4, t1 = (k + 1) / 4, up = (t: number) => H + 0.75 + (yAt(1) + 0.08 - H - 0.75) * t;
        lace(d, [xx, yAt(t0), zb + (zf - zb) * t0], [xx, up(t1), zb + (zf - zb) * t1], 0.05);
        lace(d, [xx, yAt(t1), zb + (zf - zb) * t1], [xx, up(t1), zb + (zf - zb) * t1], 0.05);
      }
      lace(d, [xx, H + 1.1, -D - 0.15], [xx, yAt(0.6) + 0.3, zb + (zf - zb) * 0.6], 0.04);
      g.bar([xx, H - 1.2, -D - 0.15], [xx, yAt(0.25), zb + (zf - zb) * 0.25], 0.08);
    }
    g.m(X.galv, look.frame).bar([-h, yAt(1), zf], [h, yAt(1), zf], 0.12, 0.18);
    g.m(S.cloth, look.cloth);
    for (let i = 0; i < nb; i++) g.grid(4, 3, (u, v) => [-h + bw * (i + u), yAt(v) + 0.1 - 0.28 * Math.sin(u * Math.PI) * (0.4 + 0.6 * Math.sin(v * Math.PI)), zb + (zf - zb) * v], bw, zf - zb, true);
    // Valance and a short fascia.
    g.m(S.cloth, look.cloth2).quad2([-h, yAt(1) - 0.22, zf + 0.08], [h, yAt(1) - 0.22, zf + 0.08], [h, yAt(1) + 0.1, zf + 0.08], [-h, yAt(1) + 0.1, zf + 0.08]);
    const fw = Math.min(h, 3.6);
    banner(g, K.img('gantry', (o.i ?? 0) + 1), -fw, yAt(1) + 0.2 - fw / 4, fw, yAt(1) + 0.2, zf + 0.14, 0.02);
  }
  g.f = d.f = f;
}

/** Scaffold camera and judging tower centred at (x, z), facing +z. */
export function tower(K: Build, f: Xf, x: number, y: number, z: number, H: number, o: { w?: number; i?: number; roof?: boolean; skin?: boolean } = {}) {
  const g = K.g, d = K.fine, look = K.L, w = (o.w ?? 2.6) / 2, i = o.i ?? 0;
  const F = f.at(x, y, z); g.f = d.f = F;
  scaffold(g, -w, w, -w, w, 0, H, 2.6, 2);
  // Ballast.
  g.m(M.concrete, 0x8e8c86);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * w, 0, sz * w, 0.5, 0.35, 0.5, 8, 0.7);
  g.m(X.ply, 0x9a8468).bx(-w - 0.1, H - 0.08, -w - 0.1, w + 0.1, H, w + 0.1, 0);
  g.m(M.paint, 0xc8a030).bx(-w - 0.12, H, -w - 0.12, w + 0.12, H + 0.15, w + 0.12, 12);
  const e = w + 0.08;
  rail(g, [-e, e], [e, e], H); rail(g, [e, e], [e, -e], H); rail(g, [e, -e], [-e, -e], H); rail(g, [-e, -e], [-e, e], H);
  // Ladder.
  d.m(X.galv, GALV);
  for (const s of [-0.22, 0.22]) lace(d, [s, 0, -w + 0.3], [s, H + 1, -w + 0.3], 0.04);
  for (let k = 0.3; k < H; k += 0.3) lace(d, [-0.22, k, -w + 0.3], [0.22, k, -w + 0.3], 0.03);
  if (o.skin !== false) for (let k = 0; k < 4; k++) g.in(F.at(0, 0, 0, (k * Math.PI) / 2), () => {
    if (k === 2) return;
    banner(g, K.img('tall', K.brand(i)), -w * 0.62, 0.9, w * 0.62, Math.min(H - 0.2, 0.9 + w * 3.7), w + 0.12, 0.05);
    banner(g, K.img('board', K.brand(i + 1)), -e, H + 0.15, e, H + 0.15 + (e * 2) / 4, e + 0.04, 0.02);
  });
  if (o.roof !== false) {
    g.m(X.galv, GALV);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.bar([sx * e, H, sz * e], [sx * e, H + 2.4 + (sz > 0 ? 0.3 : 0), sz * e], 0.05);
    g.m(S.cloth, look.cloth2).quad2([-e - 0.2, H + 2.75, e + 0.3], [e + 0.2, H + 2.75, e + 0.3], [e + 0.2, H + 2.4, -e - 0.2], [-e - 0.2, H + 2.4, -e - 0.2]);
  }
  // Broadcast camera on a tripod.
  d.m(M['steel-dark'], 0x303236);
  for (let k = 0; k < 3; k++) { const a = k * 2.1; lace(d, [Math.cos(a) * 0.4 - 0.4, H, Math.sin(a) * 0.4 + 0.6], [-0.4, H + 1.3, 0.6], 0.03); }
  d.box(-0.4, H + 1.3, 0.6, 0.28, 0.32, 0.6, 0); d.m(S.rubber, 0x151515).box(-0.4, H + 1.36, 1.05, 0.2, 0.2, 0.3, 0);
  K.person(F, -0.4, H, 0.05, 'work', { style: 'staff', pinned: true });
  K.person(F, 0.6, H, 0.7, 'watch', { style: 'staff' });
  if (K.night) { flood(K, g, -w * 0.6, H + 2.6, e + 0.3); flood(K, g, w * 0.6, H + 2.6, e + 0.3); }
  g.f = d.f = f;
}

/** Timing cabin: a clad hut with a glazed front, a deck and a roof terrace. */
export function cabin(K: Build, f: Xf, x: number, y: number, z: number, w = 4, dep = 2.4, i = 0) {
  const g = K.g, d = K.fine, F = f.at(x, y, z), h = w / 2, H = 2.7; g.f = d.f = F;
  const wood = 0x8a6a4c, trim = 0x2e3236;
  g.m(M.paint, 0x55585c).bx(-h, 0, -dep, h, 0.15, 0.02, 8);
  g.m(X.boards, wood).bx(-h, 0.15, -dep, h, 1.05, 0, 12, 0.75);
  g.m(X.boards, wood).bx(-h, 1.05, -dep, h, H, -dep + 0.1, 12);
  g.m(X.boards, wood).bx(-h, 2.25, -dep, h, H, 0, 12);
  g.m(M['steel-dark'], trim);
  for (const sx of [-1, 1]) { g.box(sx * (h - 0.07), 0.15, -0.07, 0.16, H - 0.15, 0.16); g.box(sx * (h - 0.07), 0.15, -dep + 0.07, 0.16, H - 0.15, 0.16); }
  g.m(X.glass, 0xffffff, 0, 0.5);
  const pane = (x0: number, x1: number, zz: number) => g.quadW(g.f.p(x0, 1.05, zz), g.f.p(x1, 1.05, zz), g.f.p(x1, 2.25, zz), g.f.p(x0, 2.25, zz), 1, 1, [0, 0, 1, 0, 1, 0.99, 0, 0.99]);
  pane(-h + 0.12, h - 0.12, -0.12);
  for (const sx of [-1, 1]) g.in(F.at(sx * (h - 0.1), 0, -dep / 2, (sx * Math.PI) / 2), () => pane(-dep / 2 + 0.1, dep / 2 - 0.1, 0));
  g.m(M['steel-dark'], trim);
  for (let k = -h + 1.2; k < h - 0.5; k += 1.2) g.box(k, 1.05, -0.1, 0.06, 1.2, 0.08, 12);
  g.bx(-h, 1.0, -0.15, h, 1.06, 0.25, 0);
  // Roof slab with an overhang, and a railed terrace above.
  g.bx(-h - 0.2, H, -dep - 0.2, h + 0.2, H + 0.16, 0.7, 0);
  g.m(X.boards, 0x8e7254).top(-h - 0.1, -dep - 0.1, h + 0.1, 0.6, H + 0.17);
  const e = h + 0.12, t = H + 0.16;
  rail(g, [-e, 0.62], [e, 0.62], t, 1.0); rail(g, [-e, -dep - 0.12], [e, -dep - 0.12], t, 1.0);
  for (const sx of [-1, 1]) rail(g, [sx * e, 0.62], [sx * e, -dep - 0.12], t, 1.0);
  banner(g, K.img('board', K.brand(i)), -h + 0.4, t + 0.15, h - 0.4, t + 0.15 + Math.min(0.8, (w - 0.8) / 4), 0.66, 0.02);
  // Stair up one end.
  d.m(X.galv, GALV);
  for (const sx of [0.15, 0.85]) d.bar([h + sx, 0, 0.6], [h + sx, t, -dep + 0.3], 0.05, 0.14);
  for (let k = 1; k < 9; k++) { const q = k / 9; d.box(h + 0.5, t * q, 0.6 + (-dep - 0.3) * q, 0.7, 0.04, 0.26, 0); }
  K.person(F, -h * 0.4, t, 0.1, 'watch', { style: 'staff', pinned: true });
  K.person(F, h * 0.35, t, -0.3, 'photo', { style: 'staff' });
  K.lamp(F.p(0, 1.8, 1.2), 8, 8);
  g.f = d.f = f;
}

/** Big screen on a truss frame. */
export function screen(K: Build, f: Xf, x: number, y: number, z: number, w = 5, lift = 2.2) {
  const g = K.g, F = f.at(x, y, z), h = (w * 9) / 16 / 1.125; g.f = F;
  g.m(X.galv, K.L.frame);
  for (const s of [-1, 1]) { truss(g, [s * w * 0.35, 0, -0.5], [s * w * 0.35, lift + h, -0.5], 0.4, 0.8, false); g.bar([s * w * 0.35, lift + h * 0.6, -0.6], [s * w * 0.35, 0, -2.4], 0.1); }
  g.m(M.concrete, 0x8a8884); for (const s of [-1, 1]) g.box(s * w * 0.35, 0, -1.3, 1, 0.5, 2.6, 8, 0.7);
  g.m(M['steel-dark'], 0x26282a).bx(-w / 2 - 0.12, lift - 0.12, -0.3, w / 2 + 0.12, lift + h + 0.12, 0, 0);
  g.img(K.img('screen'), 1.1, S.screen).panel(-w / 2, lift, w / 2, lift + h, 0.01);
  g.f = f;
}

/** Truss gantry across the course at s. `foot` gives the base height of each leg relative to the course. */
export function gantry(K: Build, s: number, o: { H?: number; e?: number; i?: number; foot?: number; slim?: boolean } = {}) {
  const g = K.g, d = K.fine, look = K.L, f = K.across(s), H = o.H ?? 7.5, e = o.e ?? 1.4, i = o.i ?? 0;
  // Local +x is the driver's right.
  const xl = -(K.edge(s, 1) + e), xr = K.edge(s, -1) + e, span = xr - xl, mid = (xl + xr) / 2;
  const w = span > 24 ? 0.8 : 0.6, dep = o.slim ? 1.0 : 1.5, foot = o.foot ?? 0;
  g.f = d.f = f;
  for (const x of [xl, xr]) {
    g.m(X.galv, look.frame);
    truss(g, [x, foot, 0], [x, H + dep + 0.3, 0], w, 0.9, K.hi);
    g.bar([x, foot + 3, 0], [x, foot, 2.2], 0.08); g.bar([x, foot + 3, 0], [x, foot, -2.2], 0.08);
    g.m(M.concrete, 0x8e8c86).cbox(x, foot, 0, 1.5, 0.8, 1.5, 0.05, 0.7);
    for (const z of [-2.2, 2.2]) g.box(x, foot, z, 0.8, 0.5, 0.8, 8, 0.7);
    g.m(S.hazard, 0xd0a020).bx(x - 0.76, foot + 0.5, -0.76, x + 0.76, foot + 0.75, 0.76, 12);
    // Knee brace.
    g.m(X.galv, look.frame); const k = x < mid ? 1 : -1;
    g.bar([x, H - 1.8, 0], [x + k * 1.8, H, 0], 0.1);
    banner(g, K.img('tall', K.brand(i + (x < mid ? 0 : 1))), x - 0.6, foot + 1.6, x + 0.6, Math.min(H - 1.2, foot + 5.2), w / 2 + 0.08, 0.03);
  }
  g.m(X.galv, look.frame);
  for (const y of [H, H + dep]) for (const z of [-0.4, 0.4]) g.bar([xl, y, z], [xr, y, z], 0.09);
  const n = Math.round(span / 1.4);
  for (let k = 0; k < n; k++) {
    const a = xl + (span * k) / n, b = xl + (span * (k + 1)) / n;
    for (const z of [-0.4, 0.4]) lace(g, [a, k % 2 ? H : H + dep, z], [b, k % 2 ? H + dep : H, z], 0.06);
    lace(g, [a, H, -0.4], [b, H, 0.4], 0.05);
  }
  const bw = Math.min(span - 3, o.slim ? 10 : 16), bh = Math.min(2, bw / 8);
  board(g, K.img('gantry', i), mid - bw / 2, H + dep / 2 - bh / 2, mid + bw / 2, H + dep / 2 + bh / 2, 0.55, { em: 0.6 });
  g.board(K.img('gantry', i + 1), 0.5, 0xd8d8d8).back(mid - bw / 2, H + dep / 2 - bh / 2, mid + bw / 2, H + dep / 2 + bh / 2, -0.5);
  g.m(M['steel-dark'], 0x34363a).bx(mid - bw / 2, H + dep / 2 - bh / 2, -0.49, mid + bw / 2, H + dep / 2 + bh / 2, -0.45, 32);
  // Signal panel.
  if (!o.slim) {
    g.m(M['steel-dark'], 0x202224).bx(mid - 1.3, H - 1.5, -0.1, mid + 1.3, H - 0.2, 0.1, 0);
    g.img(K.img('start'), 0.9, S.screen).panel(mid - 1.2, H - 1.45, mid + 1.2, H - 0.25, 0.11);
    for (const x of [-1, 1]) g.m(X.galv, GALV).bar([mid + x, H - 0.3, 0], [mid + x, H, 0], 0.05);
  }
  // Speakers, a camera and lamps.
  for (const [x, k] of [[xl, 1], [xr, -1]] as const) {
    d.m(M.paint, 0x26282a);
    for (let j = 0; j < 3; j++) d.in(f.tilt(x + k * 1.0, H - 0.6 - j * 0.36, 0.2, 0.1 * j), () => d.box(0, 0, 0, 0.7, 0.33, 0.45, 0));
    d.m(M.paint, 0xd8d8d4).box(x + k * 3, H - 0.55, 0.5, 0.25, 0.25, 0.5, 0);
  }
  const nl = Math.max(2, Math.round(span / 5));
  for (let k = 0; k < nl; k++) {
    const x = xl + (span * (k + 0.5)) / nl;
    if (Math.abs(x - mid) < 1.8) continue;
    flood(K, K.night ? g : d, x, H - 0.55, 0.3, 16, 16);
  }
  g.f = d.f = new Xf();
}

/** Loose equipment on a deck. */
export function clutter(K: Build, f: Xf, x: number, y: number, z: number) {
  const d = K.fine, r = K.rng; d.f = f.at(x, y, z, r.r(-0.3, 0.3));
  crate(d, 0, 0, 0, 1.1, 0.7, 0.6); crate(d, 0.05, 0.71, 0, 0.9, 0.5, 0.55, 0x3a3e46);
  crate(d, 1.2, 0, 0.1, 0.8, 0.6, 0.6, 0x34404e);
  d.m(X.poly, 0xd8d6d0).box(-1.1, 0, 0, 0.7, 0.45, 0.45); d.m(X.poly, 0x2c5a8a).box(-1.1, 0.45, 0, 0.72, 0.08, 0.47);
  cone(d, 2.0, 0, 0.5);
  d.f = f;
}

export function shelter(K: Build, f: Xf, x: number, y: number, z: number, w = 3) {
  const g = K.g, d = K.fine; g.f = d.f = f;
  tent(K, g, x, y, z, w, K.L.cloth);
  d.m(M.paint, 0xd0cec8).box(x, y + 0.72, z + 0.4, 1.8, 0.04, 0.7, 0);
  d.m(X.galv, GALV); for (const s of [-0.8, 0.8]) d.box(x + s, y, z + 0.4, 0.04, 0.72, 0.6);
  K.person(f, x - 0.4, y, z - 0.2, 'work', { style: 'staff', pinned: true });
  K.person(f, x + 0.7, y, z + 1.1, 'watch', { style: 'staff' });
}
