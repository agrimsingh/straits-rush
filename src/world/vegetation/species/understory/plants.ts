// Per-species generators. Sizes follow core/catalog.ts.
import { Rng, add, clamp01, madd, mix, mul, norm, sub, type V3 } from '../../core/build';
import type { SpeciesId } from '../../core/catalog';
import { bush, canes, petiolate, rosette, stand, turf } from './forms';
import { GOLD, Kit, TAU, UP, WOOD, az } from './kit';

export interface PlantForm { gen: (K: Kit, v: number) => void; sway: number; branchSway: number; clear?: number; occ?: number;
  /** Variants beyond the catalog count, and per-variant heights (0 keeps the catalog height). */
  variants?: number; height?: (v: number) => number }
const O: V3 = [0, 0, 0];

// --- hedges ------------------------------------------------------------------
interface HedgeO {
  H: number; D: number; cells: string[]; scale: number; spacing: number; tint: V3; mass: string;
  /** New growth kept to the crown and upper face. */
  flush?: string; flushP?: number;
}
function hedge(K: Kit, v: number, o: HedgeO) {
  const { H, D, cells, scale, spacing, tint, mass } = o;
  const L = 3, R = K.r('hedge');
  const size = K.nat(cells[0]) * scale;
  const inset = size * 0.24, hd = D / 2 - inset, top = H - inset, rr = Math.min(0.3, D * 0.36);
  const ph = [R.range(0, 6), R.range(0, 6), R.range(0, 6)];
  // 3–5 cm of periodic undulation, so neighbouring segments meet at the same profile.
  const wob = (x: number, s: number) => {
    const u = (x / L) * TAU;
    return Math.sin(u * 2 + s * 1.7) * 0.014 + Math.sin(u * 5 + ph[1] + s) * 0.008 * (1 + v * 0.3);
  };
  const circ = Math.max(0.02, hd - rr), cy = top - rr;
  /** Point on the cross-section at parameter t: 0 back foot, 0.5 crown, 1 front foot. */
  const half = cy + rr * 1.5708 + circ;
  const prof = (t: number, sink = 0): [y: number, z: number, ny: number, nz: number] => {
    const s = t < 0.5 ? 1 : -1, a = (t < 0.5 ? t : 1 - t) * 2 * half, r2 = rr - sink;
    if (a < cy) return [a, s * (hd - sink), 0, s];
    if (a < cy + rr * 1.5708) { const e = (a - cy) / rr; return [cy + Math.sin(e) * r2, s * (circ + Math.cos(e) * r2), Math.sin(e), s * Math.cos(e)]; }
    return [cy + r2, s * Math.max(0, half - a), 1, 0];
  };
  K.field = (p) => {
    const qy = Math.max(0.15, Math.min(cy, p[1])), qz = Math.max(-circ, Math.min(circ, p[2]));
    return norm([(p[0] - Math.max(-L / 2 + 0.1, Math.min(L / 2 - 0.1, p[0]))) * 0.4, p[1] - qy + 0.35 * D, p[2] - qz * 0.5]);
  };
  const pick = (r: Rng, y: number) => {
    if (o.flush) {
      const k = clamp01((y - H * 0.68) / (H * 0.25));
      if (r.chance((o.flushP ?? 0.5) * k * k)) return o.flush;
    }
    return r.pick(cells);
  };

  // Closed core shell. Panels overlap along X and around the profile.
  const sink = 0.08;
  const cols = 4, bands = H > 1 ? 5 : 3;
  const span = L + 0.16, seg = span / cols;
  if (K.lod === 0) for (let i = 0; i < cols; i++) for (let j = 0; j < bands; j++) {
    const r = R.fork(`core${i}.${j}`);
    K.branch(r, mul(tint, 0.85)); K.ao = 0.9;
    const x0 = -span / 2 + seg * i - (i ? seg * 0.12 : 0), x1 = -span / 2 + seg * (i + 1) + (i < cols - 1 ? seg * 0.12 : 0);
    const t0 = Math.max(0, (j - 0.1) / bands), t1 = Math.min(1, (j + 1.1) / bands);
    K.panel(mass, 1, 3, (u, w) => {
      const x = x0 + (x1 - x0) * u, [y, z, ny, nz] = prof(t0 + (t1 - t0) * w, sink + (i % 2) * 0.012);
      const d = wob(x, Math.sign(z));
      return [x, y + ny * d, z + nz * d];
    }, [0.12, 0.12, 0.88, 0.82], r.chance(0.5));
  }
  // End caps of the core.
  if (K.lod === 0) for (const s of [-1, 1]) {
    const n = H > 1 ? 3 : 1;
    for (let j = 0; j < n; j++) {
      K.branch(R, mul(tint, 0.85)); K.ao = 0.9;
      K.panel(mass, 2, 2, (u, w) => {
        const y = ((j + w) / n) * (top - sink - 0.02), k = y > cy ? Math.sqrt(Math.max(0, 1 - ((y - cy) / (rr - sink)) ** 2)) : 1;
        return [s * (L / 2 - 0.08 - Math.abs(u - 0.5) * 0.16), y, (u - 0.5) * 2 * (circ + (rr - sink) * k)];
      }, [0.15, 0.12, 0.85, 0.8]);
    }
  }

  if (K.lod === 0) {
    const nx = Math.round(L / spacing), nt = Math.round((2 * half) / spacing);
    let idx = 0;
    const emit = (r: Rng, c: V3, n: V3, cell: string, sc: number, dim = 1) => {
      const i = idx++;
      K.phase = r.next();
      const patch = 1 + 0.1 * Math.sin(c[0] * 2.3 + ph[0]) * Math.sin(c[1] * 3.1 + c[2] * 4 + ph[2]);
      K.tint = K.vary(r, mul(tint, patch * (0.6 + 0.4 * dim)));
      K.ao = (0.92 + 0.08 * clamp01(c[1] / H + 0.2)) * dim;
      let grow: V3 = n[1] > 0.7 ? r.dir() : [r.gauss() * 0.7, 1, r.gauss() * 0.3];
      grow = norm(madd(grow, n, -(grow[0] * n[0] + grow[1] * n[1] + grow[2] * n[2])));
      // Clipped: cards lie close to the surface.
      const d = norm(madd(grow, n, r.range(0.02, 0.18)));
      const face = norm(madd(n, r.dir(), 0.28));
      const sz = K.nat(cell) * scale * sc * r.range(0.85, 1.1);
      K.spray(cell, madd(madd(c, d, -sz * 0.5), n, r.range(0.0, 0.03)), d, face, r, sz, { ridge: i % 4 === 0, tilt: 0.2, osc: 0.4 });
    };
    for (let j = 0; j < nt; j++) for (let i = 0; i < nx; i++) {
      const r = R.fork(idx + 1000);
      const [y, z, ny, nz] = prof(0.03 + (0.94 * (j + r.next())) / nt);
      const x = -L / 2 + ((i + (j % 2) * 0.5 + r.range(-0.2, 0.7)) / nx) * L;
      const w = wob(x, Math.sign(z));
      emit(r, [x, Math.max(0.12, y + ny * w), z + nz * w], [0, ny, nz], pick(r, y), 1);
    }
    for (const s of [-1, 1]) {
      const ny = Math.max(3, Math.round(H / (spacing * 1.4))), nz = Math.max(3, Math.round(D / (spacing * 1.4)));
      for (let a = 0; a < ny; a++) for (let b = 0; b < nz; b++) {
        const r = R.fork(9000 + a * 20 + b + s * 1000);
        const zz = ((b + r.next()) / nz - 0.5) * hd * 2, yy = 0.15 + ((a + r.next()) / ny) * (top - 0.2);
        emit(r, [s * (L / 2 - 0.02 - (zz / hd) ** 2 * 0.08), yy, zz], norm([s, 0.2 + Math.max(0, yy - cy) * 3, zz * 1.5]), pick(r, yy), 0.9);
      }
    }
  } else {
    // Distant levels: a recessed spine of mass cards under overlapping leafy clusters.
    const mc = K.cell(mass), asp = mc.sizeM[0] / mc.sizeM[1];
    const mw = Math.min(1.4, (H - 0.05) * asp), mh = mw / asp;
    const nc = Math.ceil(L / (mw * 0.7)), nr = Math.ceil((H - 0.1) / (mh * 0.75));
    for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
      const r = R.fork(`s${i}.${j}`); K.branch(r, tint); K.ao = 0.95;
      const x = (i / (nc - 1) - 0.5) * (L - mw * 0.7), y = mh * 0.45 + (nr > 1 ? (j / (nr - 1)) * (H - 0.1 - mh * 0.9) : 0);
      for (const s of [-1, 1]) K.spray(mass, [x, y, s * hd * 0.55], UP, [r.gauss() * 0.15, 0.1, s], r, mw, { centred: true, tilt: 0.1, osc: 0.2 });
      if (j === nr - 1) K.spray(mass, [x, top - 0.1, 0], [0.1, 0.05, 1], UP, r, Math.min(mw, D * asp * 0.9), { centred: true, tilt: 0.1, osc: 0.2 });
    }
    const ln = 'lod-cluster.' + lodName(cells[0]);
    const big = Math.min(D, H) * K.L(1, 0.85, 0.95) + (H > 1 ? 0.1 : 0);
    const nx = Math.round(L / (big * K.L(1, 0.42, 0.6))), nt = Math.max(3, Math.round((2 * half) / (big * K.L(1, 0.42, 0.7))));
    for (let j = 0; j < nt; j++) for (let i = 0; i < nx; i++) {
      const r = R.fork(`l${i}.${j}`);
      const [y, z, ny, nz] = prof(0.06 + (0.88 * (j + 0.2 + r.next() * 0.6)) / nt, 0.0);
      const x = -L / 2 + 0.15 + ((i + (j % 2) * 0.4 + r.next() * 0.6) / nx) * (L - 0.3);
      const n: V3 = [0, ny, nz];
      K.branch(r, tint); K.ao = 0.85 + 0.15 * clamp01(y / H + 0.2);
      const cell = pick(r, y);
      const use = cell === o.flush ? cell : ln;
      const sz = (use === ln ? big : big * 0.7) * r.range(0.85, 1.1);
      const c: V3 = [x, Math.max(sz * 0.38, Math.min(H - sz * (ny > 0.7 ? 0.1 : 0.36), y)), nz === 0 ? z * 0.5 : z * 0.85];
      let g: V3 = ny > 0.7 ? [r.gauss(), 0, r.gauss()] : [r.gauss() * 0.8, 1, 0];
      g = norm(madd(g, n, -(g[0] * n[0] + g[1] * n[1] + g[2] * n[2])));
      K.spray(use, c, norm(madd(g, n, 0.08)), norm(madd(n, r.dir(), 0.2)), r, sz, { centred: true, tilt: 0.2, osc: 0.3 });
    }
    for (const s of [-1, 1]) for (let a = 0; a < (H > 1 ? 3 : 1); a++) {
      const r = R.fork(`e${s}${a}`); K.branch(r, tint);
      K.spray(ln, [s * (L / 2 - 0.02), H > 1 ? 0.4 + a * 0.5 : H * 0.5, 0], UP, [s, 0.2, 0], r, Math.min(D, H) * 1.05, { centred: true, tilt: 0.3, osc: 0.2 });
    }
  }
  K.ao = 1;
}

// --- drape -------------------------------------------------------------------
const DROPS = [
  [0.6, 0.9, 1.5, 2.0, 1.8, 1.1, 0.6, 0.55, 0.8, 1.3, 1.2, 0.7, 1.0, 1.6, 0.9],
  [1.2, 1.4, 0.8, 0.55, 0.6, 1.0, 1.7, 2.0, 1.9, 1.4, 0.9, 0.6, 0.7, 1.1, 0.6],
];
function drape(K: Kit, v: number) {
  const R = K.r('drape'), cell = v ? 'boug1' : 'boug0';
  K.floor = -99;
  K.bendAt = (p) => clamp01(-p[1] / 2 + 0.1);
  K.field = (p) => norm([p[0] * 0.15, 0.75 + Math.max(-0.4, p[1] * 0.3), -1]);
  const strands = 15;
  let idx = 0;
  const put = (r: Rng, p: V3, d: V3, leafy: boolean, s = 1) => {
    const i = idx++;
    K.tint = K.vary(r);
    const face = norm(madd(norm([0, p[1] > 0 ? 0.8 : 0.2, -1]), r.dir(), 0.6));
    if (!K.keep(i, 3, 8)) return;
    const c = leafy ? 'bougleaf' : cell;
    const ctr: V3 = [p[0] * (K.lod ? 0.9 : 1), Math.max(K.lod ? -1.7 : -9, Math.min(p[1], K.lod ? -0.05 : 9)), p[2] - (K.lod ? 0.05 : 0)];
    if (!K.lod) K.spray(c, madd(p, d, -0.25), d, face, r, 0.6 * s * r.range(0.85, 1.15), { ridge: i % 2 === 0 });
    else K.tuft(cell, p, norm([d[0], d[1], d[2] * 0.4]), face, r, (0.62 * s) / K.nat(cell), cell, { centre: ctr, max: 0.95 * s });
  };
  for (let s = 0; s < strands; s++) {
    const r = R.fork(s); K.phase = r.next();
    const x0 = -1.2 + (2.4 * (s + r.next() * 0.8)) / strands;
    // Irregular hem between 0.5 and 2 m.
    const drop = DROPS[v][s] + r.range(-0.08, 0.08) - 0.15;
    const drift = r.gauss() * 0.2, out = r.range(0.35, 0.6);
    const at = (t: number): V3 => {
      const y = 0.25 - (drop + 0.25) * t;
      const z = 0.15 - (out + 0.15) * Math.min(1, Math.pow(t * 4, 0.6)) * (1 - 0.45 * t);
      return [Math.max(-1.25, Math.min(1.25, x0 + drift * t)), y, z];
    };
    if (K.lod === 0) K.stem([0, 0.08, 0.2, 0.5, 0.95].map(at), 0.012, 0.004, WOOD);
    const n = Math.round(4 + drop * 6);
    for (let i = 0; i < n; i++) {
      const q = r.fork(i), t = (i / n) ** 1.25;
      const p = add(at(t), [q.gauss() * 0.12 * (1 - t * 0.7), q.gauss() * 0.05, q.gauss() * 0.08]);
      const d = norm([q.gauss() * 0.7, 0.5 - t * 2.6, -0.5 + t * 0.4]);
      put(q, p, d, q.chance(0.12 + 0.3 * (1 - t)), t > 0.75 ? 0.75 : 1);
    }
  }
  // Mound sitting on the planter behind the lip.
  for (let i = 0; i < 36; i++) {
    const q = R.fork(100 + i), x = -1.2 + (2.4 * (i + q.next())) / 36;
    put(q, [x, 0.12 + q.range(0, 0.22), q.range(-0.3, 0.25)], norm([q.gauss() * 0.5, q.range(-0.1, 0.8), -0.6 + q.gauss() * 0.5]), q.chance(0.25));
  }
}

// --- layered roadside bed ----------------------------------------------------
interface MoundO {
  x0: number; x1: number; z: number; h: number; d: number;
  cells: string[]; mass: string; n: number; scale?: number; tint?: V3;
  /** Length of the rounded end caps. */
  cap?: number; core?: boolean; wave?: number;
}

/**
 * Dense drift of foliage along X. A closed shell fills it down to the soil and both ends
 * round off into caps; sprays break up the surface.
 */
function mound(K: Kit, key: string, o: MoundO) {
  const R = K.r(key), ph = R.range(0, TAU), len = o.x1 - o.x0, sc = o.scale ?? 1.1;
  const cap = Math.min(len / 2, o.cap ?? 0.45), xm = (o.x0 + o.x1) / 2, half = len / 2 - cap;
  const prev = K.field;
  K.field = (p) => {
    const dx = (p[0] - Math.max(xm - half, Math.min(xm + half, p[0]))) / cap;
    return norm([dx, (p[1] - o.h * 0.3) / o.h + 0.45, (p[2] - o.z) / (o.d * 0.5)]);
  };
  /** 0 on the straight run, ±1 at the tips. */
  const endAt = (x: number) => { const q = x - xm; return Math.sign(q) * clamp01((Math.abs(q) - half) / cap); };
  const round = (e: number) => Math.sqrt(Math.max(0, 1 - e * e));
  const hAt = (x: number) => o.h * (1 - (o.wave ?? 0.1) * (0.5 + 0.5 * Math.sin((x / 4) * TAU * 2 + ph)));
  /** Surface point: x along, a across (-1 front foot, 0 crown, 1 back foot). */
  const at = (x: number, a: number, k = 1): V3 => {
    const e = endAt(x), f = round(e * 0.97), ang = a * 1.5708;
    const sn = Math.sin(ang), cs = Math.max(0, Math.cos(ang));
    return [x, hAt(x) * k * Math.pow(cs, 0.75) * (0.25 + 0.75 * f) * (cs > 0.001 ? 1 : 0), o.z + o.d * 0.5 * k * Math.sign(sn) * Math.pow(Math.abs(sn), 0.8) * (0.2 + 0.8 * f)];
  };
  if (o.core !== false) {
    const c = K.cell(o.mass), asp = c.sizeM[0] / c.sizeM[1];
    const k = K.L(0.86, 0.92, 0.97);
    const cols = Math.max(1, Math.round(len / Math.max(0.7, o.h * asp * K.L(0.75, 0.9, 1.0))));
    const seg = len / cols;
    for (let i = 0; i < cols; i++) for (const s of [-1, 1]) {
      const r = R.fork(`c${i}${s}`);
      K.branch(r, mul(o.tint ?? [1, 1, 1], K.L(0.85, 0.95, 1))); K.ao = K.L(0.85, 0.9, 0.95);
      const xa = o.x0 + seg * i - (i ? seg * 0.15 : 0), xb = o.x0 + seg * (i + 1) + (i < cols - 1 ? seg * 0.15 : 0);
      const edge = i === 0 || i === cols - 1;
      K.panel(o.mass, edge ? K.L(3, 2, 2) : K.L(2, 1, 1), K.L(3, 3, 2), (u, w) => at(xa + (xb - xa) * u, s * (1 - w * 1.25), k - (i % 2) * 0.02),
        [0.14, 0.1, 0.86, K.lod ? 0.95 : 0.8], r.chance(0.5));
    }
    // Close the tips.
    for (const s of [-1, 1]) {
      K.ao = K.L(0.65, 0.9, 0.95);
      const x = xm + s * (half + cap * 0.93);
      K.panel(o.mass, 1, 1, (u, w) => { const p = at(x, (u - 0.5) * 1.6, k); return [x + s * 0.02 * w, w ? hAt(x) * k * 0.42 : 0, p[2] * (w ? 0.8 : 1) + o.z * (w ? 0.2 : 0)]; }, [0.3, 0.2, 0.7, 0.6]);
    }
  }
  const stride = K.lod === 2 ? 14 : 5;
  for (let i = 0; i < o.n; i++) {
    if (!K.keep(i, stride, stride)) continue;
    const r = R.fork(i);
    const x = o.x0 + len * ((i * 0.618034 + r.next() * 0.05) % 1);
    // Most cards face the road; some sit low to cover the foot.
    const side = i % 3 === 2 ? 1 : -1, a = side * Math.pow(r.next(), 0.8) * 0.92;
    const e = endAt(x), ang = a * 1.5708;
    const out = norm([e * 1.3, Math.cos(ang) + 0.1, Math.sin(ang) * (1 - Math.abs(e) * 0.5)]);
    const cell = o.cells.length === 1 ? o.cells[0] : o.cells[Math.floor(((Math.sin(x * 2.1 + ph) * 0.5 + 0.5) * 0.6 + r.next() * 0.4) * o.cells.length) % o.cells.length];
    K.branch(r, o.tint);
    K.ao = 0.88 + 0.12 * clamp01(1 - Math.abs(a));
    const d = norm(add(mul(out, 0.45), [r.gauss() * 0.6, 0.6, r.gauss() * 0.3]));
    const f = norm(madd(out, r.dir(), 0.5));
    const s = 0.5 * sc * r.range(0.85, 1.15) * (1 - Math.abs(e) * 0.25);
    const p = at(x, a, 0.95);
    const c: V3 = [p[0], Math.max(0.16, p[1]), p[2]];
    if (K.lod) {
      const max = Math.max(0.55, o.h * 0.95);
      const q = at(xm + (x - xm) * 0.93, a * 0.85, 0.85);
      K.tuft(cell, c, d, f, r, s / K.nat(cell), lodName(cell), { centre: [q[0], Math.max(max * 0.36, q[1]), q[2]], max });
    } else K.spray(cell, madd(c, d, -s * 0.5), d, f, r, s);
  }
  K.ao = 1; K.field = prev;
}
const lodName = (c: string) => c.replace(/^(murraya|syzygium)\d$/, '$1');

type Comp = (K: Kit, key: string, at: V3, k: number) => void;
const aro = (cell: string, h: number, n: number, leaf: number): Comp => (K, key, at, k) => petiolate(K, key, { at, h: h * k, rad: h * 0.55, cell, n, leaf, stride: [2, 1] });
const ti = (c: number): Comp => (K, key, at, k) => canes(K, key, { at, h: 1.3 * k, rad: 0.5, n: 2, cell: 'ti' + c, per: 10, leaf: 0.4 });
const hel = (v: number): Comp => (K, key, at, k) => stand(K, key, { at, h: 1.3 * k, rad: 0.6, n: 4, v, sz: 0.6, leaf: 0.5 });
const frn: Comp = (K, key, at, k) => rosette(K, key, { at, h: 0.6 * k, rad: 0.55, cell: 'fern0', lodCell: 'fern', n: 10, leaf: 0.7 * k, stride: [2, 2] });

// Modelled on Marina Bay corridor planting. Variants 0-3 keep their assigned streets.
const BEDS: { front: string; mid: string[]; drift: string[]; drift2?: string[]; back: string[]; acc: Comp[] }[] = [
  // Bayfront Avenue: flowering median with ixora and bougainvillea between burgundy sweeps.
  { front: 'turf0', mid: ['murraya0', 'ixora0'], drift: ['purple'], drift2: ['boug0'], back: ['purple', 'murraya0'], acc: [ti(0), aro('heart', 1.2, 8, 0.48)] },
  // Nicoll Highway: yellow-green drifts over dense green, paddles behind.
  { front: 'turf0', mid: ['murraya0', 'duranta', 'murraya0'], drift: ['duranta'], back: ['syzygium1', 'murraya0'], acc: [hel(0), aro('split', 1.25, 7, 0.6)] },
  // Waterfront promenade: ixora and soft bougainvillea flowers among green.
  { front: 'turf0', mid: ['ixora2', 'murraya1'], drift: ['boug0'], drift2: ['ixora1'], back: ['murraya0', 'murraya1'], acc: [aro('alocasia', 1.3, 6, 0.6), hel(1)] },
  // Sheares Avenue: deep green shade planting, ferns and heliconia.
  { front: 'turf2', mid: ['syzygium1', 'bougleaf'], drift: ['purple'], drift2: ['murraya0'], back: ['syzygium1', 'bougleaf'], acc: [hel(0), aro('split', 1.25, 7, 0.6)] },
];
/** Calm single-species masses: 4 deep green, 5 burgundy. */
export const CALM_HEIGHT = 0.72;

function bed(K: Kit, v: number) {
  const R = K.r('bed'), mass = 'mass.bed' + v;
  K.cheap = true;
  if (v >= 4) {
    const cells = v === 4 ? ['syzygium1', 'syzygium1', 'bougleaf'] : ['purple'];
    const tint: V3 = v === 4 ? [0.9, 0.95, 0.95] : [0.95, 0.9, 0.95];
    mound(K, 'calm', { x0: -2.2, x1: 2.2, z: 0, h: 0.7, d: 1.6, cells, mass, n: 230, scale: v === 4 ? 1.0 : 1.05, tint, cap: 0.6, wave: 0.08 });
    return;
  }
  const B = BEDS[v];
  // Low front band.
  for (let i = 0; i < 26; i++) {
    const r = R.fork(i), x = -1.95 + (3.9 * (i + r.next())) / 26, z = -0.7 + (i % 2) * 0.12 + Math.max(0, Math.abs(x) - 1.6) * 0.5 + r.gauss() * 0.03;
    turf(K, r, [x, 0, z], i % 3 ? 'turf0' : B.front, 0.72, i, [3, 6], [1.05, 1.1, 0.9]);
  }
  if (K.lod === 2) {
    mound(K, 'far', { x0: -2.2, x1: 2.2, z: 0.1, h: 0.95, d: 1.45, cells: B.mid, mass, n: 110, scale: 1.2, cap: 0.55 });
  } else {
    mound(K, 'front', { x0: -2.15, x1: 2.15, z: -0.45, h: 0.45, d: 0.6, cells: ['murraya1', 'murraya0'], mass: 'mass.green', n: 34, scale: 0.9, tint: [1.05, 1.05, 1] });
    mound(K, 'mid', { x0: -2.2, x1: 2.2, z: -0.1, h: 0.78, d: 0.9, cells: B.mid, mass, n: 64, scale: 1.15, cap: 0.55 });
    const dx = -1.1 + ((v * 1.7) % 1) * 2.2 * 0.5;
    mound(K, 'd1', { x0: dx - 0.7, x1: dx + 0.7, z: -0.32, h: 0.72, d: 0.6, cells: B.drift, mass, n: 24, cap: 0.5, core: false });
    mound(K, 'd2', { x0: dx + 1.0, x1: Math.min(1.9, dx + 2.2), z: -0.3, h: 0.7, d: 0.6, cells: B.drift2 ?? B.drift, mass, n: 20, cap: 0.5, core: false });
    mound(K, 'back', { x0: -2.15, x1: 2.15, z: 0.42, h: 1.02, d: 0.85, cells: B.back, mass, n: 52, scale: 1.3, cap: 0.55 });
    if (v === 3 || v === 1) for (const x of [-1.4, 1.2]) frn(K, 'f' + x, [x, 0, -0.4], 1);
  }
  B.acc.forEach((c, i) => {
    const r = R.fork(300 + i), x = -0.9 + i * 1.8 + r.gauss() * 0.2;
    c(K, 'acc' + i, [x, 0, 0.35 + r.gauss() * 0.05], i === 1 ? 1.05 : r.range(0.95, 1.0));
  });
}

/** Fountain grass: fans of blades that arch outward in geometry as well as in the texture. */
function fountain(K: Kit, key: string, at: V3, cell: string, h: number, n = 6) {
  const R = K.r(key), off = R.range(0, TAU), pf = K.field, pv = K.vol;
  K.field = undefined; K.vol = { c: at, r: [h * 0.6, h, h * 0.6] };
  for (let i = 0; i < n; i++) {
    const r = R.fork(i); K.branch(r);
    if (!K.keep(i, 2, 3)) continue;
    const a = off + i * GOLD + r.gauss() * 0.2, u = (i + 0.5) / n;
    K.blade(cell, add(at, add(mul(az(a), 0.03 * h), [0, -0.03, 0])), a, h * r.range(1.05, 1.25) * K.L(1, 1.05, 1.1), {
      rise: 1.5 - u * 0.55, fall: (0.5 + u * 1.1) * K.L(1, 1, 0.8), roll: r.gauss() * 0.5, fold: 0.3, segs: K.L(4, 3, 2), cols: K.L(2, 1, 1), wide: K.L(0.75, 0.85, 0.8) });
  }
  K.field = pf; K.vol = pv;
}

function patch(K: Kit, n: number, rad: number, each: (r: Rng, p: V3, i: number, e: number) => void) {
  const R = K.r('patch'), ph = R.range(0, 6);
  for (let i = 0; i < n; i++) {
    const r = R.fork(i), e = Math.sqrt((i + 0.5) / n), a = i * GOLD + r.gauss() * 0.2;
    const d = rad * e * (1 + 0.1 * Math.sin(a * 3 + ph));
    each(r, [Math.cos(a) * d, 0, Math.sin(a) * d], i, e);
  }
}

/** Thin, irregular film of creeper: runners climb from a few roots and branch sideways. */
function climber(K: Kit, v: number) {
  const R = K.r('climb');
  K.bendAt = () => 0.1;
  K.field = (p) => norm([p[0] * 0.1, 0.5, -1]);
  let i = 0;
  const put = (r: Rng, x: number, y: number, dx: number, dy: number, s: number, flowery = false) => {
    const k = i++;
    if (!K.keep(k, 3, 7)) return;
    K.branch(r);
    const big = s * K.L(1, 1.45, 2.0);
    const cx = Math.max(-1.5 + big * 0.4, Math.min(1.5 - big * 0.4, x)), cy = Math.max(big * 0.4, Math.min(3 - big * 0.4, y));
    const c = flowery ? 'boug0' : 'creeper';
    K.spray(c, [cx, cy, -0.04 - r.range(0, 0.1) - (flowery ? 0.06 : 0)], norm([dx, dy, -0.06]), norm([r.gauss() * 0.12, 0.12, -1]), r, big, { centred: true, osc: 0.2, ridge: false, tilt: 0.2 });
  };
  const roots = v ? [-1.0, -0.2, 0.5, 1.1] : [-1.2, -0.6, 0, 0.6, 1.2];
  roots.forEach((rx, j) => {
    const r = R.fork(j);
    const H = j === 1 ? 2.9 : r.range(v ? 1.3 : 1.8, 2.7);
    let x = rx, y = 0.2, ang = r.gauss() * 0.15;
    const pts: V3[] = [[x, 0, -0.03]];
    while (y < H) {
      ang = ang * 0.8 + r.gauss() * 0.3;
      x = Math.max(-1.35, Math.min(1.35, x + Math.sin(ang) * 0.22)); y += 0.2;
      pts.push([x, y, -0.03]);
      const t = y / H;
      put(r, x + r.gauss() * 0.08, y, Math.sin(ang) + r.gauss() * 0.4, 1, 0.75 - t * 0.3, v === 1 && t > 0.6 && r.chance(0.35));
      if (r.chance(1.0 - t * 0.55)) {
        // Side runner.
        const sd = r.chance(0.5) ? 1 : -1, m = 1 + r.int(3);
        for (let q = 1; q <= m; q++) put(r, x + sd * q * 0.24, y + q * 0.08, sd, 0.5, (0.65 - q * 0.1) * (1 - t * 0.3));
      }
    }
    if (K.lod === 0) K.stem(pts.filter((_, q) => q % 3 === 0).concat(pts.length % 3 === 1 ? [] : [pts[pts.length - 1]]), 0.008, 0.003, WOOD);
  });
  // Denser skirt along the foot.
  for (let q = 0; q < 16; q++) put(R, -1.3 + (2.6 * (q + R.next())) / 16, R.range(0.25, 0.7), R.gauss() * 0.5, 1, 0.75);
}

/** Long arching shoot that leaves the crown and droops. */
function shoot(K: Kit, r: Rng, cell: string, a: number, from: V3, reach: number, lift: number, drop: number, n = 6) {
  K.branch(r);
  const on = (t: number): V3 => add(from, add(mul(az(a + t * 0.25), reach * t), [0, lift * Math.sin(t * 2.2) - drop * t * t, 0]));
  if (K.lod === 0) K.stem([0, 0.25, 0.5, 0.75, 1].map(on), 0.01, 0.003, WOOD);
  for (let j = 0; j < n; j++) {
    const t = 0.35 + (0.65 * j) / (n - 1), d = norm(sub(on(t), on(t - 0.15)));
    if (!K.keep(j, 2, 3)) continue;
    const p = on(t);
    K.spray(cell, madd(p, d, -0.15), norm(add(d, mul(r.dir(), 0.4))), norm(add(az(a + r.gauss() * 0.8), [0, 0.6, 0])), r, K.L(0.42, 0.55, 0.7) * (1.1 - t * 0.3), { ridge: j % 2 === 0 });
  }
}

export const FORMS: Partial<Record<SpeciesId, PlantForm>> = {
  'bougainvillea': { sway: 0.04, branchSway: 0.03, clear: 0.2, gen: (K, v) => {
    const cell = 'boug' + v, base = { at: O, cell, alt: 'bougleaf', altP: 0.3, scale: 1.0, clear: -0.1 };
    const R = K.r('shoots');
    if (v === 0) {
      // Broad, low sprawl with shoots running out sideways.
      bush(K, 'b', { ...base, h: 1.35, rad: 1.15, n: 140, limbs: 10, sprawl: 0.8, sz: 0.85 });
      for (let i = 0; i < 5; i++) shoot(K, R.fork(i), cell, i * 1.3 + R.next(), [0, 0.8, 0], 1.05, 0.75, 0.9);
    } else if (v === 1) {
      // Tall, leaning mass.
      bush(K, 'b', { ...base, h: 1.7, rad: 0.85, n: 120, limbs: 9, sprawl: 0.3, lean: [0.4, 0.1], upright: 0.3 });
      bush(K, 'c', { ...base, at: [-0.55, 0, 0.2], h: 0.9, rad: 0.55, n: 36, limbs: 4, sprawl: 0.5, stems: false });
      for (let i = 0; i < 4; i++) shoot(K, R.fork(i), cell, i * 1.6 + 0.4, [0.3, 1.1, 0.1], 0.85, 0.6, 1.0);
    } else {
      // Two uneven lobes.
      bush(K, 'b', { ...base, at: [0.4, 0, -0.1], h: 1.6, rad: 0.75, n: 95, limbs: 7, sprawl: 0.4, loose: 1.2 });
      bush(K, 'c', { ...base, at: [-0.5, 0, 0.25], h: 1.15, rad: 0.7, n: 65, limbs: 5, sprawl: 0.6 });
      for (let i = 0; i < 4; i++) shoot(K, R.fork(i), cell, 2 + i * 1.5, [0.3, 1.0, -0.1], 0.95, 0.6, 0.8, 5);
    }
  } },
  'bougainvillea-drape': { sway: 0.05, branchSway: 0.025, gen: drape, occ: 0.35 },
  'ixora': { sway: 0.02, branchSway: 0.015, gen: (K, v) => {
    // Natural card size keeps the flower heads near 10 cm.
    const base = { at: O, cell: ['ixora' + v, 'ixora' + v, 'murraya0'], sprawl: 0.1, scale: 0.95, upright: 0.8, clear: 0.0, loose: 1.2 };
    if (v === 0) bush(K, 'b', { ...base, h: 1.05, rad: 0.62, n: 130, limbs: 10 });
    else if (v === 1) {
      bush(K, 'b', { ...base, at: [0.2, 0, 0], h: 1.08, rad: 0.48, n: 85, limbs: 7, lean: [0.12, 0] });
      bush(K, 'c', { ...base, at: [-0.28, 0, 0.1], h: 0.75, rad: 0.42, n: 50, limbs: 5, lean: [-0.1, 0.05] });
    } else bush(K, 'b', { ...base, h: 0.98, rad: 0.7, n: 140, limbs: 12, sz: 0.8, lean: [-0.12, 0.08], upright: 0.5, loose: 1.4 });
  } },
  'heliconia': { sway: 0.05, branchSway: 0.03, clear: 0.25, gen: (K, v) => stand(K, 'h', { at: O, h: 1.4, rad: 0.65, n: 20, v }) },
  'ti-plant': { sway: 0.035, branchSway: 0.025, clear: 0.35, gen: (K, v) => canes(K, 'c', { at: O, h: 1.5, rad: 0.5, n: 6, cell: 'ti' + v, per: 14 }) },
  'hedge-low': { sway: 0.008, branchSway: 0.008, occ: 0.35, gen: (K, v) => hedge(K, v, { H: 0.8, D: 0.8, cells: v ? ['murraya1', 'murraya1', 'murraya0'] : ['murraya0', 'murraya1', 'murraya0'], scale: 0.8, spacing: 0.15, tint: v ? [1.3, 1.2, 0.9] : [1.25, 1.18, 0.9], mass: 'mass.green' }) },
  'hedge-tall': { sway: 0.02, branchSway: 0.012, occ: 0.35, gen: (K, v) => hedge(K, v, { H: 1.8, D: 1.0, cells: ['syzygium1'], scale: 1.1, spacing: 0.205, tint: [1.12, 1.1, 0.95], mass: 'mass.green1', flush: 'syzygium0', flushP: v ? 0.25 : 0.7 }) },
  'bed-layered': { sway: 0.03, branchSway: 0.02, gen: bed, variants: 6, height: (v) => (v >= 4 ? CALM_HEIGHT : 0) },
  'broadleaf-cluster': { sway: 0.03, branchSway: 0.03, clear: 0.2, gen: (K, v) => {
    if (v === 0) petiolate(K, 'p', { at: O, h: 1.3, rad: 0.9, cell: 'split', n: 32, leaf: 0.82, stalk: [0.07, 0.1, 0.04] });
    if (v === 1) petiolate(K, 'p', { at: O, h: 1.35, rad: 0.9, cell: 'alocasia', n: 24, leaf: 0.85, up: 0.75, droop: 1.3, stalk: [0.1, 0.15, 0.05], stride: [2, 1] });
    if (v === 2) {
      petiolate(K, 'p', { at: O, h: 1.3, rad: 0.8, cell: 'heart', n: 20, leaf: 0.62 });
      petiolate(K, 'q', { at: [0.25, 0, 0.2], h: 0.8, rad: 0.65, cell: 'heartlime', n: 14, leaf: 0.4, stride: [2, 2] });
    }
  } },
  'groundcover': { sway: 0.02, branchSway: 0.015, occ: 0.3, gen: (K, v) => patch(K, 46, 0.66, (r, p, i, e) => turf(K, r, p, v === 1 && i % 3 === 0 ? 'turf0' : 'turf' + v, 0.78 - e * 0.15, i, [3, 7])) },
  'flower-bed': { sway: 0.015, branchSway: 0.012, occ: 0.3, gen: (K, v) => {
    const R = K.r('f'), alt = ['bloom1', 'bloom2', 'bloom0'][v];
    K.field = (p) => norm([p[0] * 0.6, 1, p[2] * 0.6]);
    patch(K, 70, 0.75, (r, p, i, e) => {
      K.branch(r);
      const a = Math.atan2(p[2], p[0]) + r.gauss() * 0.6;
      const cell = (v === 2 ? p[0] + p[2] * 0.5 > 0.25 : v === 1 ? e > 0.75 : i % 7 === 0) ? alt : 'bloom' + v;
      const d = az(a, 1.45 - e * 0.8 + R.range(-0.2, 0.2)), f = az(a + r.gauss() * 0.5, 0.6);
      if (!K.keep(i, 3, 8)) return;
      const c: V3 = [p[0] * K.L(1, 0.95, 0.8), 0.27 - e * 0.08, p[2] * K.L(1, 0.95, 0.8)];
      K.tuft(cell, madd(c, d, -0.2), K.lod === 2 ? az(a, 0.7) : d, f, r, 1.05, cell, { centre: c, max: K.lod === 2 ? 0.75 : 0.6 });
    });
  } },
  'fern-clump': { sway: 0.035, branchSway: 0.025, gen: (K, v) => rosette(K, 'r', { at: O, h: 0.7, rad: 0.62, cell: 'fern0', lodCell: 'fern', n: v ? 34 : 28, leaf: 0.85, rise: v ? 1.3 : 1.15, fall: v ? 1.3 : 1.6, tint: v ? [0.9, 0.95, 1.05] : [1.1, 1.05, 0.9] }) },
  'hibiscus': { sway: 0.03, branchSway: 0.02, clear: 0.15, gen: (K, v) => bush(K, 'b', { at: O, h: 1.6, rad: v ? 0.85 : 0.75, cell: v ? 'hibiscus1' : 'hibiscus', alt: 'bougleaf', altP: 0.15, n: v ? 170 : 150, limbs: v ? 11 : 8, clear: 0.05, sprawl: 0.1, upright: v ? 0.2 : 0.6, lean: v ? [0.2, 0.1] : [0, 0] }) },
  'ornamental-grass': { sway: 0.06, branchSway: 0.03, occ: 0.3, gen: (K, v) => fountain(K, 'g', O, 'plumes' + v, 1.05, 20) },
  'creeper-wall': { sway: 0, branchSway: 0.006, gen: climber, occ: 0.2 },
  'wild-scrub': { sway: 0.05, branchSway: 0.04, clear: 0.3, gen: (K, v) => {
    bush(K, 'b', { at: O, h: 2.8, rad: 1.55, cell: 'scrub', alt: 'bougleaf', altP: 0.15, n: 180, limbs: 9, scale: 0.7, sprawl: 0.5, clear: 0.0, loose: 1.3, stride: [4, 10], maxCard: K.lod === 1 ? 1.25 : 1.9 });
    bush(K, 'b2', { at: [v ? -0.8 : 0.8, 0, -0.6], h: 1.6, rad: 0.8, cell: 'scrub', n: 32, limbs: 4, scale: 0.7, stride: [4, 12], stems: false, tint: [1.15, 1.1, 0.9] });
    K.cheap = K.lod === 2;
    petiolate(K, 'p', { at: [-0.6, 0, 0.6], h: 1.3, rad: 0.8, cell: 'alocasia', n: 6, leaf: 0.8, up: 0.9 });
    K.cheap = false;
    fountain(K, 'g', [0.5, 0, 1.0], 'plumes1', 1.1, 4);
    fountain(K, 'g2', [-0.9, 0, -0.6], 'plumes1', 1.0, 4);
  } },
};
