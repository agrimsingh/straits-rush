// Ground-floor plan of Maybank Tower and the 2024 lobby fit-out.
import { at } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Vec3 } from '../../../core/types';
import { atm, beam, blob, cafeChair, cafeTable, camera, facing, paint, piano, sofa, X } from './fixtures';
import { K, PH, Run, S, T } from './kit';
import type { P2 } from './kit';

export const BASE = 15.6;     // underside of the podium
export const FLOOR = 0.45;    // lobby floor
export const WALK = 0.05;     // colonnade floor
export const HALL = 6.6;      // lobby ceiling and underside of the blue fascia
export const GV = 18.0;       // ground glass line on the front
export const GU = 3.9;        // ground glass line on the north side
export const BACK = 12.2;     // back wall of the lobby
export const SPLIT = 36.0;    // where the low lobby opens into the tall entrance hall

/** Fillet a polyline corner. */
export function fillet(a: P2, b: P2, c: P2, r: number, n: number): P2[] {
  const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const p: P2 = [b[0] + ((a[0] - b[0]) / l1) * r, b[1] + ((a[1] - b[1]) / l1) * r], q: P2 = [b[0] + ((c[0] - b[0]) / l2) * r, b[1] + ((c[1] - b[1]) / l2) * r];
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n, s = 1 - t; return [s * s * p[0] + 2 * s * t * b[0] + t * t * q[0], s * s * p[1] + 2 * s * t * b[1] + t * t * q[1]]; });
}

export const REAR_END = 41.5;
/** Ground glazing from the rear corner around to the core on the north side. */
export function glassLine(k: K, n: number) {
  const a: P2 = [REAR_END, 1.0], b: P2 = [48.6, 1.0], c: P2 = [42.4, GV], d: P2 = [GU, GV], e: P2 = [GU, 10.9];
  const c1 = fillet(a, b, c, 4, n), c2 = fillet(b, c, d, 2.4, n);
  const R = new Run(k, [a, ...c1, ...c2, d, e]);
  return { R, sA: R.arc[1], sB: R.arc[1 + n], sC: R.arc[2 + n], sD: R.arc[2 + 2 * n], sE: R.arc[3 + 2 * n] };
}

const glowWood: HeroSurface = paint('#eadcc6', 0.7, { glow: 0.4, glowColor: '#ffe0b8' });
const slat: HeroSurface = paint('#cdb898', 0.6, { glow: 0.08, glowColor: '#ffdcb0' });
const rib: HeroSurface = paint('#c9b394', 0.55);
const cloud: HeroSurface = { mat: 'emissive', tint: '#e6e2dc', glow: 0.45, glowColor: '#fff0dc' };
const starry: HeroSurface = paint('#4a4a4c', 0.7);
const screens: HeroSurface[] = [
  { mat: 'emissive', tint: '#7d8ea0', glow: 0.3, glowColor: '#b4c6dc' },
  { mat: 'emissive', tint: '#8a8f92', glow: 0.26, glowColor: '#c4c8cc' },
  { mat: 'emissive', tint: '#6c7f96', glow: 0.3, glowColor: '#a0b8d4' },
];

/** Wavy, backlit slatted wall over the rooms. */
function waveWall(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number) {
  const tiers = 4, th = (y1 - y0) / tiers, n = Math.round((s1 - s0) / 0.5);
  const edge = (j: number, s: number) => y0 + j * th + (j === tiers ? 0 : 0.28 * Math.sin(s * 0.55 + j * 0.9) + 0.12 * Math.sin(s * 1.3 + j));
  const P = (s: number, y: number, d: number) => at(f, s, k.g + y, d);
  for (let j = 0; j < tiers; j++) {
    const d = 0.25 + (j % 2) * 0.18 + j * 0.06;
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, a0 = edge(j, a), b0 = edge(j, b), a1 = edge(j + 1, a), b1 = edge(j + 1, b);
      k.use(glowWood); k.m.quad(P(a, a0, d), P(b, b0, d), P(b, b1, d), P(a, a1, d));
      k.use(rib);
      const e = d + 0.22;
      k.m.quad(P(a, a0 - 0.05, e), P(b, b0 - 0.05, e), P(b, b0 + 0.06, e), P(a, a0 + 0.06, e));
      k.m.quad(P(a, a0 - 0.05, 0), P(b, b0 - 0.05, 0), P(b, b0 - 0.05, e), P(a, a0 - 0.05, e));
      k.m.quad(P(a, a0 + 0.06, e), P(b, b0 + 0.06, e), P(b, b0 + 0.06, d), P(a, a0 + 0.06, d));
    }
    k.use(slat);
    for (let s = s0 + 0.08; s < s1; s += 0.14) k.box(f, s - 0.025, edge(j, s) + 0.05, d, s + 0.035, edge(j + 1, s), d + 0.12, 13);
  }
}

/** Backlit drum of timber slats. */
function drum(k: K, u: number, v: number, r: number, y0: number, y1: number) {
  k.use(glowWood).cyl(u, v, r, y0, y1, 16, r, false);
  k.use(slat);
  const n = Math.round(r * 40);
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; k.box(facing(k, u + Math.cos(a) * r, v + Math.sin(a) * r, Math.cos(a), Math.sin(a)), -0.035, y0, 0, 0.035, y1, 0.1, 13); }
  k.use(rib); for (let y = y0 + 0.1; y < y1; y += 0.7) k.cyl(u, v, r + 0.16, y, y + 0.08, 16, r + 0.16, true);
}

/** Timber column whose ribs fan out across the ceiling. */
function tree(k: K, u: number, v: number) {
  const r = 0.8, y0 = FLOOR, yb = 3.6;
  k.use(glowWood).cyl(u, v, r - 0.05, y0, yb + 0.4, 20, r - 0.05, false);
  k.use(slat);
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; k.box(facing(k, u + Math.cos(a) * r, v + Math.sin(a) * r, Math.cos(a), Math.sin(a)), -0.04, y0, -0.06, 0.04, yb + 0.3, 0.05, 13); }
  k.use(rib);
  const n = 16;
  for (let i = 0; i < n; i++) {
    // fan toward the back wall and along the lobby
    const a = Math.PI * (0.95 + (1.1 * i) / (n - 1)), du = Math.cos(a), dv = Math.sin(a);
    let reach = 4.5 + 3.5 * Math.abs(du);
    if (dv < -0.05) reach = Math.min(reach, (v - BACK - 0.6) / -dv);
    const pts: Vec3[] = [];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8, q = t * Math.PI / 2, rad = r + 2.2 * (1 - Math.cos(q)) + (reach - r - 2.2) * t * t;
      pts.push(k.p(u + du * rad, yb + (HALL - 0.12 - yb) * Math.sin(q), v + dv * rad));
    }
    const o = k.p(u, 0, v), s = k.p(u - dv, 0, v + du);
    beam(k, pts, 0.14, 0.07, [s[0] - o[0], 0, s[2] - o[2]]);
  }
}

function pendant(k: K, u: number, v: number, y: number, r: number, i: number) {
  k.use(cloud); blob(k, k.p(u, y, v), r, 0.75, i * 1.7);
  k.use(X.black).cyl(u, v, 0.01, y + r * 0.6, HALL, 4, 0.01, false);
}

/** Black-framed glass room front. */
function room(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number) {
  k.use(T.frost).rect(f, s0, y0, s1, y1, 0.05);
  k.use(X.black);
  const n = Math.max(1, Math.round((s1 - s0) / 1.2));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.box(f, s - 0.05, y0, 0, s + 0.05, y1, 0.2, 13); }
  k.box(f, s0, y1 - 0.08, 0, s1, y1, 0.2, 33);
}

function moss(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, seed: number) {
  k.use(X.black).box(f, s0 - 0.1, y0, 0, s1 + 0.1, y1, 0.1);
  k.flay(f, PH.moss, s0, y0 + 0.1, s1, y1, 1.8, 1.8, 0.12, seed);
}

/** Escalator pair rising along +s of the frame. */
function escalators(k: K, f: HeroFrame, len: number, rise: number) {
  for (const d of [0.7, 2.1]) {
    const P = (s: number, y: number, o: number) => at(f, s, k.g + FLOOR + y, d + o);
    const pr: [number, number][] = [[0, 0], [1.2, 0], [len - 1.2, rise], [len, rise]];
    for (let i = 0; i < 3; i++) {
      const [a, ya] = pr[i], [b, yb] = pr[i + 1];
      k.use(X.grey); k.m.quad(P(a, ya, 0.5), P(b, yb, 0.5), P(b, yb, -0.5), P(a, ya, -0.5));
      k.use(T.fix); k.m.quad(P(a, ya - 0.6, 0.6), P(b, yb - 0.6, 0.6), P(b, yb + 0.1, 0.6), P(a, ya + 0.1, 0.6));
      k.m.quad(P(b, yb - 0.6, -0.6), P(a, ya - 0.6, -0.6), P(a, ya + 0.1, -0.6), P(b, yb + 0.1, -0.6));
      for (const o of [-0.58, 0.58]) {
        k.use(T.canopy); k.m.quad(P(a, ya, o), P(b, yb, o), P(b, yb + 1, o), P(a, ya + 1, o));
        k.use(X.black); beam(k, [P(a, ya + 1, o), P(b, yb + 1, o)], 0.08);
      }
    }
  }
}

export function lobby(k: K) {
  const { R, sD } = glassLine(k, 6);
  const y = FLOOR, sSplit = sD + (R.L(sD)[0] - SPLIT);
  k.indoor = true;

  // ---- shell ----
  const low: P2[] = [[GU, 10.9], [GU, GV], [SPLIT, GV], [SPLIT, 7.5], [28, 7.5], [28, 10.9]];
  const tall: P2[] = [...R.line(0, sSplit, 0), [SPLIT, 7.5], [REAR_END, 7.5]];
  k.use(S.wood).cap(low, y - 0.01); k.hlay(PH.parquet, GU, 10.9, SPLIT, GV, y, 3.2);
  k.use(S.marble).cap(tall, y);
  k.use(S.ceil).cap(low, HALL, true); k.cap(tall, BASE - 0.02, true);

  // back wall of the lobby, s = 0 at u = 28 running north
  const bk = k.f([28, BACK], [GU, BACK]);
  const B = (u: number) => 28 - u;
  k.use(S.wallIn).rect(bk, 0, y, bk.len, HALL);
  const end = k.f([12.4, 9.6], [GU, 9.6]);
  k.use(S.wallIn).rect(end, 0, y, end.len, HALL);
  k.use(S.wallIn).cap([[GU, 9.6], [12.4, 9.6], [12.4, 10.9], [GU, 10.9]], HALL, true);
  k.use(S.wood).cap([[GU, 9.6], [12.4, 9.6], [12.4, 10.9], [GU, 10.9]], y);
  k.use(S.wallIn).rect(k.f([GU, 9.6], [GU, 10.9]), 0, y, 1.3, HALL);
  // step wall between the two back lines
  k.rect(k.f([12.4, BACK], [12.4, 9.6]), 0, y, 2.6, HALL);

  // escalator recess
  const esc = k.f([SPLIT, 7.5], [28, 7.5]);
  k.use(S.wallIn).rect(esc, 0, y, esc.len, HALL);
  k.rect(k.f([28, 7.5], [28, BACK]), 0, y, BACK - 7.5, HALL);
  // tall hall walls
  const hw = k.f([REAR_END, 1.0], [REAR_END, 7.5]), hb = k.f([REAR_END, 7.5], [SPLIT, 7.5]);
  k.use(S.wallIn).rect(hw, 0, y, hw.len, BASE); k.rect(hb, 0, y, hb.len, BASE);
  const sp = k.f([SPLIT, 7.5], [SPLIT, GV]);
  k.use(S.wallIn).rect(sp, 0, HALL, sp.len, BASE);

  // ---- feature wall ----
  const top = 3.3;
  waveWall(k, bk, B(27.6), B(12.6), top, HALL);
  moss(k, bk, B(27.4), B(24.6), y, top - 0.2, 3);
  moss(k, bk, B(18.6), B(16.6), y, top - 0.2, 4);
  // media wall
  const m0 = B(24.4), m1 = B(18.8);
  k.use(X.black).box(bk, m0, y + 0.5, 0, m1, top - 0.3, 0.2);
  for (let j = 0; j < 3; j++) {
    const h = (top - 0.8 - y) / 3;
    k.use(screens[j]).rect(bk, m0 + 0.05, y + 0.5 + j * h, m1 - 0.05, y + 0.5 + (j + 1) * h, 0.21);
  }
  room(k, bk, B(15.4), B(12.6), y, top - 0.1);
  drum(k, 16.0, BACK + 0.3, 0.55, y, top);
  drum(k, 28.0, BACK + 0.2, 0.6, y, top);
  // café counter at the north end
  k.use(X.black).rect(end, 0, y, end.len, top + 0.5);
  k.use(S.wood).lbox(6.5, 13.6, 7.3, 16.4, y, y + 1.0, 31); k.use(S.marble).lbox(6.4, 13.5, 7.4, 16.5, y + 1.0, y + 1.06, 63);
  k.use(T.fix).lbox(6.7, 14.2, 7.1, 14.9, y + 1.06, y + 1.5, 31);
  k.use(S.wood).box(end, 1, y, 0, end.len - 1, y + 0.95, 0.6);
  for (let j = 0; j < 2; j++) k.use(S.lampDim).box(end, 1.5, y + 1.6 + j * 0.5, 0, end.len - 1.5, y + 1.64 + j * 0.5, 0.25, 49);

  // ---- furniture ----
  tree(k, 12.5, 17.0); tree(k, 25.9, 17.0);
  piano(k, facing(k, 14.6, 16.6, 0.6, 0.8), y);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cafeTable(k, facing(k, 17.6 + i * 2.7 + (j % 2) * 0.3, 13.9 + j * 1.6, 1, 0.1 * j), y);
  // lounge
  k.use(X.rug).cap([[8.2, 13.2], [11.4, 13.2], [11.4, 17.4], [8.2, 17.4]], y + 0.015);
  sofa(k, facing(k, 9.8, 13.6, 0, 1), 0, y, 0, 2.2);
  sofa(k, facing(k, 8.6, 15.4, 1, 0), 0, y, 0); sofa(k, facing(k, 11.0, 15.2, -1, 0.2), 0, y, 0);
  k.use(S.marble).cyl(9.8, 15.2, 0.45, y, y + 0.42, 14);
  // long counter by the glass
  k.use(S.marble).lbox(27.6, 15.0, 34.6, 15.9, y + 0.72, y + 0.78, 63); k.lbox(33.8, 15.9, 34.6, 17.6, y + 0.72, y + 0.78, 63);
  k.use(S.wood).lbox(28, 15.2, 34.2, 15.7, y, y + 0.72, 15);
  for (let u = 28.4; u < 33.5; u += 1.3) { cafeChair(k, facing(k, u, 14.6, 0, 1), y, X.grey); cafeChair(k, facing(k, u, 16.3, 0, -1), y, X.grey); }
  // corner seats
  k.use(X.black).cyl(40.2, 16.6, 0.6, y, y + 0.45, 14);
  k.use(S.marble).cyl(4.6, 17.3, 0.4, y, y + 0.45, 12);

  // ---- ceiling ----
  const Q = k.rng(91);
  for (let i = 0; i < 7; i++) {
    const cu = 14 + i * 3.4, cv = 14.6 + (i % 2) * 1.2, ring: P2[] = [];
    for (let j = 0; j < 14; j++) { const a = (j / 14) * Math.PI * 2, r = 1 + 0.25 * Math.sin(a * 3 + i); ring.push([cu + Math.cos(a) * 2.0 * r, cv + Math.sin(a) * 1.0 * r]); }
    k.use(starry).cap(ring, HALL - 0.03, true);
    k.use(S.lampCool);
    for (let j = 0; j < 10; j++) { const u = cu + Q.range(-1.4, 1.4), v = cv + Q.range(-0.6, 0.6); k.lbox(u, v, u + 0.05, v + 0.05, HALL - 0.04, HALL, 32); }
  }
  for (let i = 0; i < 12; i++) pendant(k, 14.5 + i * 1.9 + Q.range(-0.4, 0.4), 14.2 + (i % 3) * 1.1, Q.range(4.3, 5.4), Q.range(0.3, 0.45), i);
  for (let u = 6; u < SPLIT; u += 4) { k.use(X.grey).cyl(u, 13.4, 0.3, HALL - 0.04, HALL, 12, 0.3, false); k.use(S.dark).lbox(u - 0.2, 13.2, u + 0.2, 13.6, HALL - 0.04, HALL, 32); }
  camera(k, bk, 6, HALL, 4.5); camera(k, bk, 20, HALL, 4.5);

  // ---- escalators and entrance hall ----
  escalators(k, k.f([35.8, 8.0], [28.4, 8.0]), 7.4, 3.4);
  for (let i = 0; i < 2; i++) atm(k, hb, 0.8 + i * 1.3, y);
  for (let i = 0; i < 2; i++) atm(k, hw, 3.6 + i * 1.3, y);
  // mezzanine with its green glass band
  const mz = 7.2, edge: P2[] = [[REAR_END, 4.0], [44.6, 4.6], [41.0, 14.5], [SPLIT, 15.0]];
  const M = new Run(k, edge), slab: P2[] = [...edge, [SPLIT, 7.5], [REAR_END, 7.5]];
  k.use(S.ceil).cap(slab, mz, true); k.cap(slab, mz + 0.5); M.wall(0, M.len, mz, mz + 0.5);
  k.use(T.film); M.wall(0, M.len, mz + 0.5, mz + 1.8, -0.1);
  k.use(T.fix); M.bar(0, M.len, mz + 1.8, mz + 1.86, -0.14, -0.06);
  k.use(S.lampDim); M.sweep(0.5, M.len - 0.5, mz - 0.02, -0.8, mz - 0.02, -0.6);
  k.use(S.wallIn).cyl(42.6, 7.0, 0.45, y, BASE, 16, 0.45, false);
  for (let s = 3; s < sSplit - 1; s += 2.5) for (const z of [-1.5, -3]) k.use(S.lampDim).box(R.frame(s), -0.12, BASE - 0.06, z - 0.12, 0.12, BASE, z + 0.12, 32);
  k.indoor = false;

  for (let u = 7; u < SPLIT; u += 6) k.m.light({ pos: k.p(u, 4.5, 15.2), color: '#ffdcb0', intensity: 1.0, range: 10, spill: false });
  for (const s of [4, 10, 16]) k.flight(R.frame(s), 0, 5, -2.5, '#ffe8cc', 1.0, 10);
  k.flight(R.frame(10), 0, 12, -2.5, '#ffe8cc', 1.0, 12);
  k.light(k.p(38.5, 11, 12), '#ffe8cc', 1.0, 12); k.light(k.p(39, 4, 14.5), '#ffe8cc', 0.9, 9);
}
