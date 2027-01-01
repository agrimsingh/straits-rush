import { Rng } from '../../../../core/rng';
import { Batch, type V3 } from '../../kit/batch';
import { cap, face, grid, Kit, offset, P, rbox, S, sized, sweep } from './geo';
import { pod } from './hall';
import * as L from './layout';
import type { P2 } from './layout';
import * as props from './props';
import { letters, moulding } from './relief';
import type { Signs } from './signs';

const { F1, F2, FC, FV, VAULT, FC2 } = L;
const WHITE = S(0xbcbab5, 0.55, P.grain), RIBM = S(0xcacac6, 0.5, P.grain), STEEL = S(0xb4b4b2, 0.34, P.metal, 1), WOOD = S(0x5e3a28, 0.4, P.wood);
const GLASSC = S(0x8fa8a0), SOFFIT = S(0xa9a69f, 0.85, P.plaster), STONE = S(0xa5a097, 0.5, P.stone), SOIL = S(0x23301c, 0.9, P.grain);
const Y0 = F2 - 0.7, SX = VAULT.cx + VAULT.rx, TOP2 = F2 + L.SHOP2;
const within = (x: number, z: number, m = 0) => z > L.frontZ(x) + m && z < L.backZ(x) - m;
const ceilAt = (t: number): P2 => { const x = VAULT.cx + (L.CEIL_X - VAULT.cx) * t; return [x, L.ceilY(x)]; };
const vlen = ((VAULT.rx + VAULT.ry) * 0.5 * Math.PI) / 2;

function along(b: Batch, prof: (t: number) => P2, n: number, nz: number, facing: (t: number) => V3, length: number, z0 = (x: number) => L.frontZ(x), z1 = (x: number) => L.backZ(x)) {
  grid(b, n, nz, (u, v) => { const [x, y] = prof(u); return [x, y, z0(x) + (z1(x) - z0(x)) * v]; }, facing, (u, _v, p) => [p[2], u * length]);
}
/** Inward normal of a counter-clockwise section curve. */
function inward(f: (t: number) => P2, t: number): P2 {
  const a = f(Math.max(0, t - 0.01)), c = f(Math.min(1, t + 0.01)), l = Math.hypot(c[0] - a[0], c[1] - a[1]);
  return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l];
}
function arc(b: Batch, f: (t: number) => P2, n: number, z: number, w: number, d: number, t0 = 0, t1 = 1) {
  const pt = (t: number, o: number, oz: number): V3 => { const p = f(t), q = inward(f, t); return [p[0] + q[0] * o, p[1] + q[1] * o, z + oz]; };
  const T = (u: number) => t0 + (t1 - t0) * u;
  grid(b, n, 1, (u, v) => pt(T(u), d, (v - 0.5) * w), (u) => [...inward(f, T(u)), 0]);
  grid(b, n, 1, (u, v) => pt(T(u), v * d, w / 2), [0, 0, 1]);
  grid(b, n, 1, (u, v) => pt(T(u), v * d, -w / 2), [0, 0, -1]);
}
function span(f: (t: number) => P2, z: number, m: number): P2 {
  let t0 = 0, t1 = 1;
  while (t0 < 1 && !within(f(t0)[0], z, m)) t0 += 0.05;
  while (t1 > t0 && !within(f(t1)[0], z, m)) t1 -= 0.05;
  return [t0, t1];
}

/** Slab edge and balustrade along a path whose left-hand normal points into the void. */
function edge(k: Kit, o: P2[]) {
  const b = k.a, p = offset(o, -0.14);
  b.use(WHITE); sweep(b, o, [[-0.08, Y0], [0.03, Y0 + 0.08], [0.03, Y0 + 0.16], [-0.03, Y0 + 0.2], [-0.03, Y0 + 0.26], [0.02, Y0 + 0.3], [0.02, F2 - 0.2], [0.08, F2 - 0.16], [0.08, F2 - 0.12], [-0.02, F2 - 0.1]], true);
  b.use(S(0x5c5a56, 0.4, P.metal, 0.5)); sweep(b, o, [[-0.02, F2 - 0.1], [0.005, F2 - 0.09], [0.005, F2 - 0.01], [-0.02, F2]], true);
  b.use(STEEL); sweep(b, p, [[0.05, F2], [0.05, F2 + 0.1], [-0.05, F2 + 0.1]]);
  b.use(WOOD); sweep(b, p, [[-0.04, F2 + 1.02], [0.05, F2 + 1.04], [0.03, F2 + 1.1], [-0.03, F2 + 1.1], [-0.05, F2 + 1.04], [-0.04, F2 + 1.02]]);
  k.g.use(GLASSC); k.g.light = [0.4, 0.1, 0.5, 0]; sweep(k.g, p, [[0, F2 + 0.1], [0, F2 + 1.03]]); k.g.light = null;
  b.use(STEEL);
  let acc = 0.8;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], c = p[i + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    while (acc < l) { const x = a[0] + ((c[0] - a[0]) * acc) / l, z = a[1] + ((c[1] - a[1]) * acc) / l; b.box(x - 0.02, F2 + 0.1, z - 0.02, x + 0.02, F2 + 1.03, z + 0.02, 'yY'); acc += 1.8; }
    acc -= l;
  }
}

const NAMES = ['LONGCHAMP', 'TUMI', 'AESOP', 'RIMOWA', 'SWAROVSKI', 'LACOSTE', 'PANDORA', 'DIESEL', 'FURLA', 'TED BAKER'];
const FRONTS: [number, number, number][] = [[0x2a2a2c, 0xc8a080, 1], [0xb8b0a2, 0x8a6040, 0], [0x4a3a30, 0xd0a070, 1], [0x6a6c70, 0x7090b0, 1], [0xc4c0b8, 0xb05040, 0], [0x1e2a30, 0xa0a890, 1]];

/** Third gallery and the tall vault. Everything here above KNEE is folded in depth. */
export function* upper(signs: Signs, low: Kit, leaves: Batch) {
  const k = new Kit(sized(120000), sized(20000), new Batch(), new Batch()), sky = new Batch(), ends = new Batch(), b = k.a, r = new Rng('shoppes-upper');
  const back = FC2 - 2.0;

  // ---- gallery slab ----
  const zA = L.frontZ(L.edge2(16)), zB = L.backZ(L.edge2(125));
  const run = (za: number, zb: number): P2[] => { const n = Math.max(1, Math.ceil((zb - za) / 1.5)); return Array.from({ length: n + 1 }, (_, i) => { const z = za + ((zb - za) * i) / n; return [L.edge2(z), z] as P2; }); };
  const ring: P2[] = [[back, L.frontZ(back)], ...run(zA, zB), [back, L.backZ(back)]];
  b.use(SOFFIT); cap(b, ring, Y0, false);
  b.use(S(0xa09888, 0.3, P.stone)); cap(b, ring, F2);
  edge(k, run(zA, zB).reverse()); yield;
  for (let q = L.Z_GRID - 13.5; q < zB - 2; q += 9) if (q > zA + 2) pod(b, L.edge2(q), Y0 + 0.15, q, 0, 1.0);

  // ---- third-level shopfronts ----
  const first = 25.5;
  b.use(STONE);
  for (const [za, zb] of [[L.frontZ(FC2), first], [124.5, L.backZ(FC2)]]) face(b, [FC2, F2, za], [FC2, F2, zb], [FC2, TOP2, zb], [FC2, TOP2, za], [1, 0, 0]);
  for (let i = 0; i < 11; i++) {
    const [fas, acc, pale] = FRONTS[(i * 5) % FRONTS.length], w = 4.5, hd = 3.3;
    yield;
    k.at(FC2, F2, first + 4.5 + i * 9, Math.PI / 2, () => {
      const fm = S(fas, 0.35, i % 3 ? P.marbleDark : P.stone), pier = i % 2 ? 0.9 : 0.5, x = w - pier, D = 1.9, z0 = -0.35;
      b.use(fm).box(-w, hd, z0, w, L.SHOP2, 0.05, 'xXYz');
      b.box(-w, 0, z0, -x, hd, 0.05, 'xyYz'); b.box(x, 0, z0, w, hd, 0.05, 'XyYz');
      moulding(b, -w, w, 0.05, [[0, L.SHOP2 - 0.2], [0.1, L.SHOP2 - 0.15], [0.18, L.SHOP2 - 0.08], [0.18, L.SHOP2]]);
      b.use(S(0x3a3633, 0.3, P.marbleDark)); for (const s of [-1, 1]) b.box(Math.min(s * x, s * w), 0, 0.05, Math.max(s * x, s * w), 0.3, 0.12, 'yz');
      // a real room behind the glass
      const wall = S([0xb8ab98, 0xa8a49c, 0x9a8470, 0xc0b8ac][i % 4], 0.8, P.plaster);
      b.light = [0, 1, 2.0, 0.3];
      b.use(wall); face(b, [-x, 0, -D], [x, 0, -D], [x, hd, -D], [-x, hd, -D], [0, 0, 1]);
      b.light = [0, 0.8, 1.5, 0.3];
      for (const s of [-1, 1]) face(b, [s * x, 0, z0], [s * x, 0, -D], [s * x, hd, -D], [s * x, hd, z0], [-s, 0, 0]);
      b.use(S(0x8a8074, 0.4, P.stone)); face(b, [-x, 0.01, z0], [x, 0.01, z0], [x, 0.01, -D], [-x, 0.01, -D], [0, 1, 0]);
      b.use(wall); face(b, [-x, hd, z0], [x, hd, z0], [x, hd, -D], [-x, hd, -D], [0, -1, 0]);
      b.use(S(0xffe0b8, 0.5, 0, 0, 2.5)); face(b, [-x + 0.3, hd - 0.02, -D + 0.4], [x - 0.3, hd - 0.02, -D + 0.4], [x - 0.3, hd - 0.02, -D + 0.5], [-x + 0.3, hd - 0.02, -D + 0.5], [0, -1, 0]);
      b.light = [0, 1, 2.0, 0.3];
      const cols = [acc, 0x2a2a2c, 0xc8b8a0, 0x6a4a3a];
      for (let j = 0; j < 4; j++) {
        const y = 0.5 + j * 0.55;
        b.use(S(0x4a3a2e, 0.5, P.wood)).box(-x + 0.3, y - 0.05, -D, x - 0.3, y, -D + 0.35, 'z');
        for (let q = -x + 0.6; q < x - 0.5; q += 0.55) if (r.chance(0.8)) b.use(S(r.pick(cols), 0.6)).cube(q, y, -D + 0.18, r.range(0.2, 0.35), r.range(0.15, 0.38), 0.2, 'yz');
      }
      for (const s of [-1, 1]) {
        const q = s * (x + 1.4) / 2;
        if (i % 2) { b.use(S(acc, 0.8)).lathe(q, 0, -0.9, [[0.1, 0], [0.2, 0.9], [0.18, 1.45], [0, 1.5]], 6); b.use(S(0xc4b8aa, 0.5)).lathe(q, 1.52, -0.9, [[0.05, 0], [0.09, 0.12], [0, 0.25]], 6); }
        else { b.use(S(0xcfc7ba, 0.4)).cube(q, 0, -0.9, 1.2, 0.85, 0.5, 'y'); b.use(S(acc, 0.5)).cube(q - 0.25, 0.85, -0.9, 0.35, 0.28, 0.15, 'y'); b.cube(q + 0.25, 0.85, -0.9, 0.3, 0.22, 0.15, 'y'); }
      }
      b.light = null;
      b.use(S(i % 2 ? 0x2a2a2a : 0xb09a70, 0.35, P.metal, 0.8));
      for (const q of [-1.4, 1.4]) b.box(q - 0.05, 0, z0 - 0.06, q + 0.05, hd, z0 + 0.08, 'yYz');
      b.box(-x, hd - 0.1, z0 - 0.06, x, hd, z0 + 0.08, 'Yz');
      if (i % 3 === 0) { b.use(S(0xffe0b8, 0.5, 0, 0, 1.6)); b.box(-x, hd - 0.02, 0.05, x, hd + 0.02, 0.07); }
      const lab = signs.text(NAMES[i % NAMES.length], i % 2 ? 'grotesk' : 'serif', 500, 0.1), sh = Math.min(0.45, 5 / lab.aspect);
      k.t.light = [0, 1, 1.6, 0.3];
      letters(k.t, lab.rect, 0, hd + (L.SHOP2 - 0.2 - hd - sh) / 2, 0.08, sh * lab.aspect, sh, S(pale ? 0xf0e2c8 : 0x3a3028, 0.4, 31, 0, pale ? 1.3 : 0), S(0x4a4038, 0.5, 31)); k.t.light = null;
    });
  }

  // ---- clerestory and columns ----
  const cx = L.CEIL_X, ch = L.ceilY(cx) - TOP2;
  b.use(S(0xb0aea9, 0.55, P.panel)); along(b, (t) => [cx, TOP2 + ch * t], 2, 8, () => [1, 0, 0], ch);
  b.use(S(0xb4b2ad, 0.8, P.plaster)); along(b, (t) => [cx + (FC2 + 0.3 - cx) * t, TOP2], 1, 4, () => [0, -1, 0], 1);
  b.use(WHITE); b.box(cx, TOP2, L.frontZ(cx), FC2 + 0.25, TOP2 + 0.3, L.backZ(cx), 'x');
  for (let q = L.Z_GRID - 18; q < 128; q += 4.5) {
    if (!within(cx, q, 0.5)) continue;
    const mid = (q - L.Z_GRID + 27) % 9 > 1;
    b.use(WHITE); rbox(b, cx, mid ? TOP2 : F2, q - 0.25, FC2 + 0.45, L.ceilY(FC2 + 0.45) - 0.3, q + 0.25, 0.03, true);
    if (mid) pod(b, FC2 + 0.4, TOP2 + 0.2, q, 0, 1.8);
    if (within(cx, q + 4.2)) {
      yield;
      const y0 = TOP2 + 0.5, y1 = TOP2 + ch - 0.8;
      sky.use(0xc8c8c4); face(sky, [cx + 0.02, y0, q + 0.35], [cx + 0.02, y0, q + 4.15], [cx + 0.02, y1, q + 4.15], [cx + 0.02, y1, q + 0.35], [1, 0, 0]);
      b.use(RIBM);
      for (let i = 0; i <= 4; i++) { const m = q + 0.35 + i * 0.95; b.box(cx, y0, m - 0.04, cx + 0.2, y1, m + 0.04, 'xyY'); }
      for (const y of [y0, (y0 + y1) / 2, y1]) b.box(cx, y - 0.05, q + 0.35, cx + 0.22, y + 0.05, q + 4.15, 'x');
      b.use(WHITE); b.box(cx, y1 + 0.1, q + 0.2, cx + 0.4, y1 + 0.35, q + 4.3, 'xzZ');
      b.use(S(0xffd8a0, 0.5, 0, 0, 1.8)); b.box(cx + 0.05, y1 + 0.35, q + 0.4, cx + 0.25, y1 + 0.38, q + 4.1, 'y');
    }
  }

  // ---- ceiling ----
  b.use(S(0xb09a80, 0.7, P.slat)); along(b, ceilAt, 12, 8, () => [0.3, -1, 0], 11);
  b.use(RIBM); b.box(VAULT.cx - 0.15, L.CROWN - 0.5, L.frontZ(VAULT.cx), VAULT.cx + 0.15, L.CROWN, L.backZ(VAULT.cx), 'zZY');
  for (let q = L.Z_GRID - 22.5; q < 128; q += 4.5) {
    const [t0, t1] = span(ceilAt, q, 0.3);
    if (t1 - t0 <= 0.15) continue;
    b.use(WHITE); arc(b, ceilAt, 10, q, 0.4, 0.55, t0, t1);
    if (t1 - t0 > 0.99 && (q - L.Z_GRID + 27) % 27 === 0 && within(cx, q + 4.8) && within(VAULT.cx, q + 4.8)) {
      const at = (t: number, o: number): V3 => { const [x, y] = ceilAt(t); return [x, y - 0.25, q + o]; };
      b.beam(at(0.55, 0), at(0.55, 4.5), 0.22, 0.3); b.beam(at(0.55, 4.5), at(0.12, 0), 0.22, 0.3); b.beam(at(0.55, 4.5), at(0.98, 0), 0.22, 0.3);
    }
  }
  yield;

  // ---- vault ----
  sky.use(0xe2e6e6);
  along(sky, (t) => { const [x, y] = L.vaultAt(t), n = inward(L.vaultAt, t); return [x - n[0] * 0.2, y - n[1] * 0.2]; }, L.PURLINS, 8, (t) => [...inward(L.vaultAt, t), 0], vlen);
  // springing beam
  b.use(WHITE); b.box(SX - 0.4, Y0, L.frontZ(SX - 0.4), SX + 0.2, F2 - 0.01, L.backZ(SX - 0.4), 'X');
  let nr = 0;
  b.use(RIBM);
  for (let i = -24; L.Z_GRID + i * L.RIB < 128; i++) {
    const q = L.Z_GRID + i * L.RIB, main = i % 3 === 0, [t0, t1] = span(L.vaultAt, q, 0.1);
    if (++nr % 5 === 0) yield;
    if (t1 - t0 > 0.1) arc(b, L.vaultAt, Math.max(2, Math.round((main ? 22 : 16) * (t1 - t0))), q, main ? 0.2 : 0.08, main ? 0.6 : 0.18, t0, t1);
  }
  for (let i = 0; i <= L.PURLINS; i++) {
    if (i % 8 === 7) yield;
    const t = i / L.PURLINS, [x, y] = L.vaultAt(t), [nx, ny] = inward(L.vaultAt, t), big = i % 7 === 0;
    b.beam([x + nx * 0.1, y + ny * 0.1, L.frontZ(x)], [x + nx * 0.1, y + ny * 0.1, L.backZ(x)], big ? 0.14 : 0.07, big ? 0.22 : 0.12, [nx, ny, 0]);
  }
  // louvre blades hung inside the upper bays, tilted across the arc
  k.d.use(S(0xd8d6d0, 0.6, P.louvre));
  for (let i = Math.ceil(L.LOUVRE * L.PURLINS); i < L.PURLINS; i++) {
    yield;
    for (let j = 0; j < 2; j++) {
      const t = (i + (j + 0.5) / 2) / L.PURLINS, [x, y] = L.vaultAt(t), [nx, ny] = inward(L.vaultAt, t);
      // blade direction: mostly inward, leaning along the tangent
      const dx = nx * 0.55 - ny * 0.83, dy = ny * 0.55 + nx * 0.83, o = 0.24, w = 0.3;
      const A: P2 = [x + nx * o, y + ny * o], B: P2 = [A[0] + dx * w, A[1] + dy * w], n: V3 = [-dy, dx, 0];
      for (let s = 0; s < 6; s++) {
        const za = L.frontZ(x) + ((L.backZ(x) - L.frontZ(x)) * s) / 6, zb = L.frontZ(x) + ((L.backZ(x) - L.frontZ(x)) * (s + 1)) / 6;
        const q: V3[] = [[A[0], A[1], za], [A[0], A[1], zb], [B[0], B[1], zb], [B[0], B[1], za]];
        face(k.d, q[0], q[1], q[2], q[3], n, [za, 0, zb, 1]); face(k.d, q[0], q[1], q[2], q[3], [dy, -dx, 0], [za, 0, zb, 1]);
      }
    }
  }

  // ---- end glazing above the third floor ----
  for (const end of [0, 1]) {
    yield;
    const fz = end ? L.backZ : L.frontZ, sg = end ? -1 : 1, nrm: V3 = [0, 0, sg];
    const xs: number[] = [cx];
    for (let x = FC; x < SX - 1; x += x < VAULT.cx - 0.1 ? (VAULT.cx - FC) / 4 : (SX - VAULT.cx) / 9) xs.push(x);
    xs.push(SX);
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i], x1 = xs[i + 1], z0 = fz(x0), z1 = fz(x1), t0 = L.roofY(Math.max(x0, cx + 0.001)) + 0.1, t1 = L.roofY(x1) + 0.1;
      ends.use(0xe2e6e6); face(ends, [x0, F2, z0 - sg * 0.15], [x1, F2, z1 - sg * 0.15], [x1, t1, z1 - sg * 0.15], [x0, t0, z0 - sg * 0.15], nrm, [x0, F2, x1, t1]);
      b.use(WHITE);
      for (const s of [sg, -sg]) face(b, [x0, Y0, z0], [x1, Y0, z1], [x1, F2, z1], [x0, F2, z0], [0, 0, s]);
      for (let y = F2 + 1.8; y < Math.min(t0, t1) - 0.4; y += 1.8) b.beam([x0, y, z0], [x1, y, z1], 0.1, 0.25);
      b.beam([x0, t0 - 0.3, z0], [x1, t1 - 0.3, z1], 0.35, 0.4);
      b.box(x0 - 0.08, F2, z0 - 0.25, x0 + 0.08, t0, z0 + 0.25, 'yY');
    }
  }

  // ---- foot of the vault on the walkable floor ----
  const lb = low.a, gx = L.GALLERY_X, ge = L.GALLERY_END, top1 = F1 + L.SHOP1_V;
  sky.use(0xe2e6e6);
  along(sky, (t) => [SX + 0.2, F1 + (Y0 - F1) * t], 1, 4, () => [-1, 0, 0], 4);
  for (let q = 6; q < 124; q += 1.5) if (q < ge && within(SX, q, 0.1)) { const w = q % 4.5 === 3 ? 0.08 : 0.035; lb.use(RIBM).box(SX - 0.2, F1, q - w, SX, Y0, q + w, 'yY'); }
  lb.use(RIBM);
  for (const y of [F1 + 1.4, F1 + 2.8]) lb.box(SX - 0.12, y, L.frontZ(SX), SX, y + 0.07, ge);
  lb.use(WHITE); lb.box(gx, F1, L.frontZ(gx), gx + 0.12, F1 + 0.6, ge, 'y');
  lb.use(SOIL); cap(lb, [[gx + 0.1, L.frontZ(gx + 0.1)], [SX + 0.2, L.frontZ(SX + 0.2)], [SX + 0.2, ge], [gx + 0.1, ge]], F1 + 0.55);
  for (let q = L.frontZ(gx + 0.6) + 0.3; q < ge - 0.4; q += 0.6) {
    if (++nr % 8 === 0) yield;
    props.shrub(leaves, r, gx + 0.45 + r.next() * 0.3, F1 + 0.45, q, r.range(0.4, 0.55), 12, 0.8);
    if (nr % 7 === 0) props.palm(leaves, r, gx + 0.3, F1 + 0.55, q, 2.8, 8);
  }
  lb.use(S(0x9a968e, 0.6, P.plaster)); cap(lb, [[FV, ge], [SX + 0.2, ge], [SX + 0.2, L.backZ(SX + 0.2)], [FV, L.backZ(FV)]], Y0 - 0.08);
  lb.use(STONE); face(lb, [FV, top1 - 0.05, ge], [SX + 0.2, top1 - 0.05, ge], [SX + 0.2, Y0, ge], [FV, Y0, ge], [0, 0, -1]);
  lb.use(WHITE); lb.box(FV, top1 - 0.08, ge, FV + 0.1, Y0, L.backZ(FV));
  lb.use(SOIL); cap(lb, [[FV + 0.1, ge + 0.1], [FV + 0.9, ge + 0.1], [FV + 0.9, L.backZ(FV + 0.9)], [FV + 0.1, L.backZ(FV + 0.1)]], Y0 - 0.05);
  for (let q = ge + 0.5; q < L.backZ(FV) - 0.5; q += 0.8) { if (++nr % 8 === 0) yield; props.shrub(leaves, r, FV + 0.45, Y0 - 0.12, q, r.range(0.36, 0.5), 10, 0.7); }
  // close the wedge beside the end glazing
  for (const [fz, s] of [[L.frontZ, 1], [L.backZ, -1]] as const) {
    sky.use(0xe2e6e6);
    grid(sky, 4, 1, (u, v) => { const x = FV + (SX + 0.2 - FV) * u; return [x, F1 + (Y0 - F1) * v, fz(x)]; }, [0, 0, s]);
    lb.use(RIBM);
    for (let x = FV + 1.3; x < SX - 0.3; x += 1.3) lb.box(x - 0.04, F1, fz(x) - 0.05, x + 0.04, Y0, fz(x) + 0.05, 'yY');
    for (let y = F1 + 1.2; y < Y0 - 0.3; y += 1.6) lb.beam([FV, y, fz(FV)], [SX, y, fz(SX)], 0.07, 0.12);
  }
  return { k, sky, ends };
}
