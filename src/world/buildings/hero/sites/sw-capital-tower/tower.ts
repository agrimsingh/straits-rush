// Shaft, tapered high zone and crown of Capital Tower.
import type { Vec3 } from '../../../core/types';
import type { HeroWindow } from '../../api';
import { ALL, DN, F, FR, LT, M, NHIGH, NLOW, NMID, OUT, P, P3, POD, RT, S_, TOP, UP, Y, beam, cub, cyl, face, grid, mir, runs, taper, wall } from './kit';
import { MOD, floorAt, spanAt } from './lights';
import { wordmark } from './mark';
import type { Dir, K, Mat, Wall } from './kit';
import { curtain, ledge, mullions, plant, punched, ribbons } from './parts';

const DIRS: Dir[] = ['s', 'n', 'e', 'w'];
const FOOT = POD.top, NBASE = 9, ANNEX_END = -11.5;

/** Side of a recess. The furthest LOD lights it from a few samples, so keep it in shade there. */
const reveal = (k: K): Mat => (k.lod === 2 ? M.reveal : 'white');

/** Recessed glazed slot. */
function slot(w: Wall, half: number, d: number, y0: number, n: number) {
  curtain(w, -half, half, y0, n, -d, 'curtain', { spand: 1.2, bars: false, run: 6 });
  w.rev(M.spandrel, -half, half, y0, y0 + n * F, -d, 0, w.k.lod === 2 ? LT | RT : LT | RT | DN | UP);
}

/** Flat saucer dome with a thick rim and an arched underside. */
function dome(k: K, z: number) {
  const R = 9.8, D = 6.4, y0 = Y.low1 + 1.0, nu = [20, 10, 4][k.lod], nv = [6, 3, 1][k.lod];
  const pt = (u: number, r: number, y: number): Vec3 => { const th = (u - 0.5) * Math.PI; return [Math.sin(th) * R * r, y, z + Math.cos(th) * D * r]; };
  grid(k, M.dome, nu, nv, (u, v) => { const ph = v * Math.PI * 0.49; return pt(u, Math.cos(ph), y0 + 0.8 + Math.sin(ph) * 2.8); });
  grid(k, M.dome, nu, 1, (u, v) => pt(u, 1.01, y0 + v * 0.8));
  if (k.lod < 2) grid(k, M.soffit, nu, 2, (u, v) => pt(1 - u, 1 - v * 0.98, y0 + v * 0.6));
}

function front(k: K) {
  const w = wall(k, 's', P.bz), bx = 4.4, lod = k.lod;
  for (const s of [-1, 1]) {
    const outer = s > 0 ? RT : LT, inner = s > 0 ? LT : RT;
    ribbons(w, ...mir(s, P.edge, P.bx), Y.low0, NLOW, 'bandW', -P.back, outer);
    w.e('pink', s * P.edge, Y.low0, Y.low1, -P.back, 0, s);
    w.h(M.soffit, ...mir(s, P.edge, P.bx), Y.low1, -P.back, 0, true);
    ribbons(w, ...mir(s, P.inner, P.edge), Y.low0, NBASE, 'bandP', 0, outer | inner);
    curtain(w, ...mir(s, P.slot, P.inner), Y.low0, NBASE, -0.15, 'curtain', { spand: 1.2, run: 4.2 });
    ribbons(w, ...mir(s, bx, P.edge), Y.box0, NLOW - NBASE, 'bandP', 0, outer);
    plant(w, ...mir(s, 16, P.bx), Y.low1, Y.mid0, 2, 0);
    ribbons(w, ...mir(s, P.slot, P.bx), Y.mid0, NMID, 'bandW', 0, outer | inner);
  }
  curtain(w, -16, 16, Y.low1, 2, -0.15, 'curtain', { spand: 1.2 });
  slot(w, P.slot, P.slotD, Y.low0, NBASE);
  slot(w, P.slot, P.slotD, Y.mid0, NMID);
  for (const s of [-1, 1]) ledge(w, ...mir(s, bx, 20), Y.low1 + 0.6, 3.6, -0.2);
  // glazed box under the dome
  const top = Y.low1 + 1.6, d = 3.4;
  curtain(w, -bx, bx, Y.box0, 3, d, 'curtain', { spand: 0.8, run: 4.4, bars: false });
  w.q(M.spandrel, -bx, bx, Y.low1, top, d);
  for (const s of [-1, 1]) {
    if (lod === 2) w.sidePane(s * bx, Y.box0, top, -0.2, d, s, w.desk(0.8, floorAt(Y.box0), 'curtain', { room: 'plant', cell: [3.4, F], litShare: 0.3 }));
    else for (let i = 0; i < 3; i++) w.sidePane(s * bx, Y.box0 + i * F, Y.box0 + (i + 1) * F, -0.2, d, s, w.desk(i === 1 && s > 0 ? 0.8 : 0, floorAt(Y.box0) + i, 'curtain'));
    if (lod < 2) w.e(M.spandrel, s * bx, Y.low1, top, -0.2, d, s);
  }
  w.h(M.dark, -bx, bx, Y.box0, -P.slotD, d, true);
  if (lod < 2) for (let i = 0; i <= 6; i++) { const u = -bx + (2 * bx * i) / 6; w.box(M.fin, u - 0.1, u + 0.1, Y.box0, top, d, d + 0.3, FR | LT | RT); }
  dome(k, P.bz - 0.2);
}

/** North-east face with the scenic lift shaft. */
function back(k: K) {
  const w = wall(k, 'n', P.bz), L = 4.8, pier = 7;
  for (const s of [-1, 1]) {
    const [a, e] = mir(s, pier, P.bx);
    ribbons(w, a, e, Y.low0 - 2 * F, 2, 'bandW', 0, 0, FOOT - 0.2);
    ribbons(w, a, e, Y.low0, NLOW, 'bandP');
    plant(w, a, e, Y.low1, Y.mid0, 3);
    ribbons(w, a, e, Y.mid0, NMID, 'bandW');
    ledge(w, ...mir(s, pier, 21), Y.low1 + 0.6, 3, -0.2);
    w.box('white', ...mir(s, L, pier), FOOT - 0.2, Y.mid1, -0.3, 1.2, FR | LT | RT);
  }
  w.cells(-L, L, FOOT - 0.2, Y.mid1, 0.5, 'curtain', [3.2, F], { room: 'plant', lit: 0.4, litShare: 0.25, kelvin: 6000 });
  if (k.lod < 2) for (const u of [-1.6, 1.6]) w.box(M.gap, u - 0.25, u + 0.25, FOOT, Y.mid1, 0.5, 1.0, FR | LT | RT);
}


/** Returns of the bays and the corner faces beside them. */
function corners(k: K, dir: 's' | 'n') {
  const sg = dir === 's' ? 1 : -1, c = wall(k, dir, P.hz);
  for (const s of [-1, 1]) {
    const [a, e] = mir(s, P.bx, P.hx), wrap = s > 0 ? RT : LT;
    const r = wall(k, s * sg > 0 ? 'e' : 'w', P.bx);
    const [r0, r1] = mir(-s, P.hz, dir === 's' ? P.bz - P.back : P.bz);
    const ends = s < 0 ? RT : LT;
    if (dir === 's') {
      ribbons(r, ...mir(-s, P.hz, POD.zu), 7 * F, 1, 'bandW', 0, 0, FOOT - 0.2);
      ribbons(r, r0, r1, Y.low0 - F, 1 + NLOW, 'bandW', 0, ends);
    } else {
      r.q('white', r0, r1, FOOT - 0.2, Y.low0 - F);
      ribbons(r, r0, r1, Y.low0 - F, 1 + NLOW, 'bandW', 0, ends);
    }
    r.q('plant', r0, r1, Y.low1, Y.mid0, 0, 3);
    if (dir === 's') r.e(reveal(k), s < 0 ? r1 : r0, Y.low1, Y.mid1, 0, P.back, -s);
    ribbons(r, r0, r1, Y.mid0, NMID, 'bandW', 0, ends);
    punched(c, a, e, Y.low0 - 2 * F, 2 + NLOW, 1, 0, wrap);
    plant(c, a, e, Y.low1, Y.mid0, 1, 0);
    punched(c, a, e, Y.mid0, NMID, 1, 0, wrap);
  }
}

/** Short faces toward Cecil Street and Robinson Road. */
function end(k: K, dir: 'e' | 'w') {
  const w = wall(k, dir, P.hx);
  for (const s of [-1, 1]) {
    const [a, e] = mir(s, P.notch, P.hz), wrap = s > 0 ? RT : LT;
    if (dir === 'w' && s < 0) {
      // the plant annex covers the rear of the lower floors
      punched(w, ANNEX_END, e, Y.low0 - 2 * F, 5, 2);
      punched(w, a, e, Y.low0 + 3 * F, NLOW - 3, 3, 0, wrap);
    } else punched(w, a, e, Y.low0 - 2 * F, 2 + NLOW, 3, 0, wrap);
    plant(w, a, e, Y.low1, Y.mid0, 3, 0);
    punched(w, a, e, Y.mid0, NMID, 3, 0, wrap);
  }
  w.rev(reveal(k), -P.notch, P.notch, FOOT - 0.2, Y.mid1, -P.notchD, 0, LT | RT);
  ribbons(w, -P.notch, P.notch, Y.low0 - 2 * F, 2 + NLOW, 'bandW', -P.notchD, 0, FOOT - 0.2);
  if (k.lod < 2) w.box('white', -0.5, 0.5, Y.low0 - F, Y.mid1, -P.notchD - 0.3, -P.notchD + 0.15, FR | LT | RT);
  w.q('plant', -P.notch, P.notch, Y.low1, Y.mid0, -P.notchD, 3);
  ribbons(w, -P.notch, P.notch, Y.mid0, NMID, 'bandW', -P.notchD);
}

/** Point on a face of the tapered high zone; t runs 0..1 left to right. */
function hp(k: K, dir: Dir, t: number, y: number, o = 0): Vec3 {
  const T = taper(y), x = T.x + o, z = T.z + o, f = t * 2 - 1;
  switch (dir) {
    case 's': return P3(k, f * x, y, z);
    case 'n': return P3(k, -f * x, y, -z);
    case 'e': return P3(k, x, y, -f * z);
    case 'w': return P3(k, -x, y, f * z);
    default: { const never: never = dir; return never; }
  }
}

function highZone(k: K) {
  const lod = k.lod, t0 = taper(Y.high0), seg = NHIGH;
  const ys = Array.from({ length: seg + 1 }, (_, i) => Y.high0 + ((Y.high1 - Y.high0) * i) / seg);
  for (const dir of DIRS) {
    const long = dir === 's' || dir === 'n', w = wall(k, dir, long ? t0.z : t0.x), h = long ? t0.x : t0.z;
    plant(w, -h, h, Y.mid1, Y.high0, long ? 10 : 8);
    const cw = wall(k, dir, long ? P.hz : P.hx), ch = long ? P.hx : P.hz;
    if (long) {
      ledge(wall(k, dir, P.bz), -P.bx - 2, P.bx + 2, Y.mid1 + 1.2, 2.6, -0.5);
      for (const s of [-1, 1]) ledge(cw, ...mir(s, P.bx, ch + 2), Y.mid1 + 0.4, 2.2, -0.3);
    } else ledge(cw, -ch - 2, ch + 2, Y.mid1 + 0.4, 2.2, -0.3);
  }
  cub(k, M.roof, -P.hx, 0, -P.hz, P.hx, Y.mid1, P.hz, UP);
  cub(k, M.roof, -P.bx, 0, -P.bz, P.bx, Y.mid1, P.bz, UP);

  DIRS.forEach((dir) => {
    const long = dir === 's' || dir === 'n', w = wall(k, dir, 0);
    const r0 = long ? Y.hbox1 : Y.high0, r1 = Y.high0 + (long ? 8 : 9) * F, rd = long ? 1.2 : 1.6;
    const half = (y: number) => (long ? 0.05 : 0.07 * (1 - (y - r0) / (r1 - r0)) + 0.004);
    const q = (l0: number, h0: number, l1: number, h1: number, a: number, c: number, o: number, win: HeroWindow) =>
      k.m.window(hp(k, dir, l0, a, o), hp(k, dir, h0, a, o), hp(k, dir, h1, c, o), hp(k, dir, l1, c, o), win);
    const run = (l0: number, h0: number, l1: number, h1: number, a: number, c: number, o = 0) => {
      const len = (h0 - l0) * 2 * (long ? t0.x : t0.z), fl = floorAt(a), u0 = (l0 - 0.5) * 2 * (long ? t0.x : t0.z);
      const L = (f: number) => l0 + (h0 - l0) * f, U = (f: number) => l1 + (h1 - l1) * f;
      for (const [p, r, v] of runs(w.side, fl, u0, u0 + len)) {
        const f0 = (p - u0) / len, f1 = (r - u0) / len;
        q(L(f0), L(f1), U(f0), U(f1), a, c, o, w.desk(v, fl, 'high'));
      }
    };
    if (lod === 2) {
      // pairs of floors, split in two across the face
      for (let i = 0; i < NHIGH; i += 2) {
        const j = Math.min(NHIGH, i + (i === NHIGH - 3 ? 3 : 2)), a = ys[i], c = ys[j], W2 = 2 * (long ? t0.x : t0.z);
        for (const [s0, s1] of [[0, 0.5], [0.5, 1]]) {
          let sh = 0, sum = 0;
          for (let f = i; f < j; f++) { const [p, v] = spanAt(w.side, floorAt(ys[f]), (s0 - 0.5) * W2, (s1 - 0.5) * W2); sh += p; sum += p * v; }
          const share = sh / (j - i);
          q(s0, s1, s0, s1, a, c, 0, w.far(share, sh > 0 ? sum / sh : 0.8, floorAt(a), 'high', MOD, F));
        }
        if (j === NHIGH) break;
      }
      return;
    }
    const cuts = [...new Set([...ys, r0, r1])].sort((p, r) => p - r);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], c = cuts[i + 1];
      if (a >= r0 - 1e-6 && c <= r1 + 1e-6) {
        const ha = half(a), hc = half(c);
        run(0, 0.5 - ha, 0, 0.5 - hc, a, c); run(0.5 + ha, 1, 0.5 + hc, 1, a, c);
        run(0.5 - ha, 0.5 + ha, 0.5 - hc, 0.5 + hc, a, c, -rd);
        const t = w.f.t;
        face(k, M.spandrel, [hp(k, dir, 0.5 - ha, a), hp(k, dir, 0.5 - ha, a, -rd), hp(k, dir, 0.5 - hc, c, -rd), hp(k, dir, 0.5 - hc, c)], [t[0], 0, t[1]]);
        face(k, M.spandrel, [hp(k, dir, 0.5 + ha, a), hp(k, dir, 0.5 + ha, a, -rd), hp(k, dir, 0.5 + hc, c, -rd), hp(k, dir, 0.5 + hc, c)], [-t[0], 0, -t[1]]);
        if (Math.abs(a - r0) < 1e-6) face(k, M.gap, [hp(k, dir, 0.5 - ha, a), hp(k, dir, 0.5 + ha, a), hp(k, dir, 0.5 + ha, a, -rd), hp(k, dir, 0.5 - ha, a, -rd)], [0, 1, 0]);
        if (long && Math.abs(c - r1) < 1e-6) face(k, M.gap, [hp(k, dir, 0.5 - hc, c), hp(k, dir, 0.5 + hc, c), hp(k, dir, 0.5 + hc, c, -rd), hp(k, dir, 0.5 - hc, c, -rd)], [0, -1, 0]);
      } else run(0, 1, 0, 1, a, c);
    }
    if (!lod) {
      // floor lines
      for (let i = 1; i < NHIGH; i++) { const y = Y.high0 + i * F; face(k, M.fin, [hp(k, dir, 0, y - 0.12, 0.12), hp(k, dir, 1, y - 0.12, 0.12), hp(k, dir, 1, y + 0.12, 0.12), hp(k, dir, 0, y + 0.12, 0.12)]); }
    }
  });

  for (const dir of ['s', 'n'] as const) {
    const w = wall(k, dir, 25.2), h = 20;
    curtain(w, -h, h, Y.mid1 + 1.2, 7, 0, 'curtain', { fh: (Y.hbox1 - Y.mid1 - 1.2) / 7, spand: 0.8, run: 8, bars: false });
    for (const s of [-1, 1]) w.sidePane(s * h, Y.mid1 + 1.2, Y.hbox1, -8, 0, s, w.desk(0.8, floorAt(Y.high0), 'curtain', { room: 'plant', cell: [4, F], litShare: 0.25, frame: [0, 0.2], frameColor: '#2c3a48' }));
    w.h(M.roof, -h, h, Y.hbox1, -8, 0);
    ledge(w, -h - 1.5, h + 1.5, Y.hbox1 + 0.8, 2.6, -0.5);
    mullions(w, -h, h, Y.mid1 + 1.2, Y.hbox1, 0, 3.2);
    if (dir === 'n') {
      w.box(M.spandrel, -4.8, 4.8, Y.mid1 + 1.2, Y.high0 + 2 * F, 0, 0.8, FR | LT | RT);
      ledge(w, -6.5, 6.5, Y.high0 + 2 * F + 0.6, 2.2, -0.5);
    }
  }
}

function crown(k: K) {
  const lod = k.lod, t = taper(Y.high1), SX = 22, SZ = 14, CX = 21.5, CZ = 13.5;
  const ex = t.x + 2.4, ez = t.z + 2.4, ey = Y.sign0;
  const ring = (x: number, z: number, y: number): Vec3[] => [P3(k, -x, y, z), P3(k, x, y, z), P3(k, x, y, -z), P3(k, -x, y, -z)];
  const A = ring(t.x - 0.2, t.z - 0.2, Y.high1 - 0.6), B = ring(ex, ez, ey - 0.4);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(k, M.soffit, [A[i], A[j], B[j], B[i]], [0, -1, 0]); }
  cub(k, M.ledge, -ex, ey - 0.4, -ez, ex, ey, ez, 31);
  const signWall = S_('panel', '#b8bcc0', { rough: 0.5 });
  for (const dir of DIRS) {
    const long = dir === 's' || dir === 'n', h = long ? SX : SZ, w = wall(k, dir, long ? SZ : SX);
    if (dir === 'w') plant(w, -h, h, Y.sign0, Y.sign1, 6);
    else {
      for (const s of [-1, 1]) plant(w, ...mir(s, h - 6, h), Y.sign0, Y.sign1, 1);
      w.q(signWall, -h + 6, h - 6, Y.sign0, Y.sign1);
    }
    // the blue wordmark is the one accent under a dark crown
    if (dir !== 'e') wordmark(w, Y.sign0 + 0.8, 13, 0.2);
  }
  cub(k, M.roof, -SX, 0, -SZ, SX, Y.sign1, SZ, UP);
  const cx = CX - 2.2, cz = CZ - 2.2;
  for (const dir of DIRS) {
    const long = dir === 's' || dir === 'n', h = long ? cx : cz, w = wall(k, dir, long ? cz : cx);
    w.cells(-h, h, Y.sign1, Y.pent1, 0, 'high', [3, 5], { room: 'plant', lit: 0.35, litShare: 0.12, kelvin: 6600 });
    w.q(M.slatD, -h, h, Y.pent1, Y.roof - 0.6);
  }
  [Y.pent1 - 0.5, Y.pent1 + 2.3, Y.pent1 + 5.1, Y.pent1 + 7.9].forEach((y, i) => {
    const x = CX + 0.8 - i * 0.6, z = CZ + 0.8 - i * 0.6;
    if (lod === 2) { cub(k, M.crown, -x, y - 0.35, -z, x, y + 0.35, z, 47); return; }
    for (const dir of DIRS) {
      const long = dir === 's' || dir === 'n', h = long ? x : z, w = wall(k, dir, long ? z : x), ext = long ? h : h - 3.2;
      w.box(M.fin, -ext, ext, y - 0.22, y + 0.22, -3.2, 0, (long ? (lod ? 61 : 63) : FR | UP | DN));
    }
  });
  if (lod < 2) for (const dir of DIRS) {
    const long = dir === 's' || dir === 'n', h = long ? CX : CZ, n = long ? 7 : 5, w = wall(k, dir, (long ? CZ : CX) - 0.6);
    const U = (i: number) => -h + 1.2 + ((2 * h - 2.4) * i) / (n - 1);
    for (let i = 0; i < n; i++) {
      w.box(M.fin, U(i) - 0.18, U(i) + 0.18, Y.sign1, Y.roof - 0.6, -1.6, 0.3, FR | LT | RT);
      if (!lod && i < n - 1) beam(k, M.fin, w.p(U(i), Y.pent1 + (i % 2 ? 7.9 : 0), -0.6), w.p(U(i + 1), Y.pent1 + (i % 2 ? 0 : 7.9), -0.6), 0.18);
    }
  }
  cub(k, M.ledge, -19.5, Y.roof - 0.7, -11.5, 19.5, Y.roof, 11.5, 47);
  cub(k, M.roof, -19.5, 0, -11.5, 19.5, Y.roof, 11.5, UP);
  const mx = 4, mz = -7.5;
  cyl(k, M.steel, mx, mz, 0.9, Y.roof, TOP - 4, [8, 6, 4][lod], 0.4);
  cyl(k, M.steel, mx, mz, 0.3, TOP - 4, TOP, 4, 0.12);
  if (lod < 2) {
    for (const [dx, dz, h] of [[1.3, 0, 6], [-1.2, 0.6, 5], [0, -1.3, 7]]) cyl(k, M.steel, mx + dx, mz + dz, 0.25, Y.roof, Y.roof + h, 5);
    cub(k, M.steel, mx - 2, Y.roof, mz - 2, mx + 2, Y.roof + 1.5, mz + 2, OUT);
  }
  cub(k, M.beacon, mx - 0.35, TOP - 0.2, mz - 0.35, mx + 0.35, TOP + 0.5, mz + 0.35, ALL);
}

export function tower(k: K) {
  front(k); back(k); corners(k, 's'); corners(k, 'n'); end(k, 'e'); end(k, 'w'); highZone(k); crown(k);
}
