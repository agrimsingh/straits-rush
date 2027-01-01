// Modelled shopfronts along the promenade side of The Shoppes.
import { rng, type MeshBuilder } from '../_kit/kit';
import { FLOOR, type Bay, type Ground } from './podium-front';
import { bx, cb, face, range, up3, wz, type P2, type P3 } from './podium-geo';
import { frontMats, type FrontMats, type Mats } from './podium-mats';
import { can, canE, RUNS, SHOP_E, SHOP_TOP } from './podium-plan';
import { promenadeRoom } from './podium-rooms';

const at = (i: number, e: number, y: number) => up3(canE(i, e), y);
const out = (i: number): P3 => { const a = can(i, 0), c = can(i, 1), l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[0] - a[0]) / l, 0, (c[1] - a[1]) / l]; };
const BACK_E = 12;

/** Profile of the granite walk: [metres out from the glass, height]. It eases down into the promenade. */
export const WALK: [number, number][] = [[-0.7, 0.35], [3.2, 0.35], [4.4, 0.31], [6.0, 0.2], [7.6, 0.09], [9.0, 0.02], [10.5, -0.06]];
export function walkY(d: number) {
  for (let i = 1; i < WALK.length; i++) if (d <= WALK[i][0]) { const [a, y] = WALK[i - 1], [c, z] = WALK[i]; return y + ((z - y) * (d - a)) / (c - a); }
  return 0;
}

/** The end module of each run stays closed where it meets the corridors. */
export const openSpan = (k: number): [number, number] => [RUNS[k][0] + 1, RUNS[k][1] - 1];

/** A straight frame on the chord between two plan points, +z facing the bay. */
function frame(a: P2, c: P2, o: P3, i: number, ground: Ground, depth: number, inset: number, r: number): Bay {
  let [p, q] = [a, c];
  let L = Math.hypot(q[0] - p[0], q[1] - p[1]), u: P2 = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
  if (-u[1] * o[0] + u[0] * o[2] < 0) { [p, q] = [c, a]; u = [-u[0], -u[1]]; }
  L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const n: P2 = [-u[1], u[0]], x0 = inset, x1 = L - inset;
  return { hall: 3, i, t0: 0, t1: L, w: L, upper: 'grid', ground, o: p, u, n, rot: Math.atan2(n[0], n[1]), x0, x1, z: 0, back: -depth,
    ex: L / 2, ew: 1.0, ed: 0.5, r };
}

/** Southern run: one continuous curtain wall between close stainless mullions. */
function curtainWall(b: MeshBuilder, F: FrontMats, q: Bay) {
  const n = Math.max(4, Math.round(q.w / 1.25));
  wz(b, F.glassSouth, 0, q.w, 0.3, SHOP_TOP, 0);
  for (let i = 0; i < n; i++) cb(b, F.stainless, (q.w * i) / n, 0.3, 0.03, 0.07, SHOP_TOP - 0.3, 0.1, 'ktb');
  bx(b, F.stainless, 0, 4.1, -0.04, q.w, 4.2, 0.1, 'klr');
  bx(b, F.stainless, 0, 0.3, -0.04, q.w, 0.39, 0.08, 'klrb');
  if (q.i % 3 === 0) for (const s of [-0.15, 0.15]) cb(b, F.stainless, q.w / 2 + s, FLOOR + 0.8, 0.14, 0.04, 1.1, 0.05, 'k');
}

/** Northern runs: shopfronts between slim pale piers. */
function shopfront(b: MeshBuilder, F: FrontMats, q: Bay, joined: boolean) {
  const { x0, x1 } = q, n = Math.max(3, Math.round((x1 - x0) / 1.8));
  wz(b, F.glass, x0, x1, 0.3, SHOP_TOP, 0);
  for (let i = 1; i < n; i++) cb(b, F.shopPier, x0 + ((x1 - x0) * i) / n, 0.3, 0.02, 0.035, SHOP_TOP - 0.3, 0.07, 'ktb');
  bx(b, F.shopPier, x0, 3.9, -0.03, x1, 3.97, 0.08, 'klr');
  if (joined) cb(b, F.shopPier, 0, 0.3, 0.02, 0.06, SHOP_TOP - 0.3, 0.1, 'ktb');
  else bx(b, F.shopPier, -0.2, 0.3, -0.3, 0.2, SHOP_TOP, 0.12, 'ktb');
  for (const s of [-0.15, 0.15]) cb(b, F.stainless, q.w / 2 + s, FLOOR + 0.8, 0.12, 0.04, 1.1, 0.05, 'k');
}

/** Café chair on four legs, its back toward `side` along x. */
function chair(b: MeshBuilder, M: Mats, x: number, y: number, z: number, side: number, seat: number) {
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cb(b, M.dark, x + u * 0.19, y - 0.05, z + v * 0.19, 0.035, u === side ? seat + 0.5 : seat + 0.05, 0.035, 'tb');
  cb(b, M.dark, x, y + seat, z, 0.44, 0.05, 0.44, '');
  cb(b, M.dark, x + side * 0.2, y + seat + 0.22, z, 0.04, 0.22, 0.44, '');
  if (seat > 0.6) cb(b, M.dark, x, y + 0.28, z, 0.38, 0.025, 0.38, 'tb');
}

/** Tables under parasols outside the southern restaurants. */
function terrace(b: MeshBuilder, M: Mats, q: Bay) {
  for (const f of [0.28, 0.72]) {
    const x = q.w * f, z = 2.2, y = walkY(z);
    b.cylinder(M.dark, x, y, z, 0.04, 2.5, 4, { top: false });
    b.cylinder(M.stone, x, y + 0.72, z, 0.45, 0.05, 10, { bottom: true });
    for (const s of [-1, 1]) chair(b, M, x + s * 0.8, y, z, s, 0.43);
    b.lathe(M.eave, [[1.4, 2.5], [0, 3.0]], x, 0.2, z, 8);
    b.lathe(M.eaveSoffit, [[0, 2.98], [1.4, 2.48]], x, 0.2, z, 8);
  }
}

/** High tables and stools against the northern restaurant fronts. */
function stools(b: MeshBuilder, M: Mats, q: Bay) {
  for (const f of [0.25, 0.7]) {
    const x = q.w * f, z = 1.3, y = walkY(z);
    b.cylinder(M.dark, x, y, z, 0.04, 1.02, 4, { top: false });
    b.cylinder(M.dark, x, y, z, 0.25, 0.03, 8);
    cb(b, M.dark, x, y + 1.02, z, 0.7, 0.05, 0.7, '');
    for (const s of [-1, 1]) chair(b, M, x + s * 0.7, y, z, s, 0.72);
  }
}

/** Use of each module: restaurants in the south and at the north end, boutiques between. */
function useOf(k: number, i: number): Ground {
  if (k === 0) return 'dining';
  if (k === 2 && i >= 66) return i === 67 || i === 74 ? 'boutique' : 'dining';
  return i % 7 === 4 ? 'dining' : 'boutique';
}

export function promenade(b: MeshBuilder, M: Mats, k: number) {
  const F = frontMats(), [i0, i1] = openSpan(k), R = rng('promenade' + k);
  for (let i = i0; i < i1; i++) {
    const r = R(), ground = useOf(k, i);
    // Restaurants run several modules long behind shared glazing.
    const joins = (j: number) => j > i0 && j < i1 && j % 3 !== 0 && (k === 0 || (useOf(k, j) === 'dining' && useOf(k, j - 1) === 'dining'));
    const inset = k === 0 ? 0.05 : ground === 'dining' ? 0.02 : 0.2;
    const q = frame(canE(i, SHOP_E), canE(i + 1, SHOP_E), out(i + 0.5), i, ground, 7, inset, r);
    b.at(q.o[0], 0, q.o[1], q.rot, () => {
      const loc = (k: number, e: number, inset: number): P2 => {
        const p = canE(k, e), dx = p[0] - q.o[0], dz = p[1] - q.o[1];
        return [dx * q.u[0] + dz * q.u[1] + inset, dx * q.n[0] + dz * q.n[1]];
      };
      const [a, c] = loc(i, SHOP_E, 0)[0] < 1 ? [i, i + 1] : [i + 1, i], e = SHOP_E + 7.5;
      if (k === 0) curtainWall(b, F, q); else shopfront(b, F, q, joins(a));
      const g = k ? 0.1 : 0;
      promenadeRoom(b, F, q, [loc(a, SHOP_E, k ? q.x0 : 0), loc(c, SHOP_E, k ? -q.x0 : 0), loc(c, e, -g), loc(a, e, g)], [joins(a), joins(c)]);
      if (k > 0 && (c === i1 || c === i0)) bx(b, F.shopPier, q.w - 0.2, 0.3, -0.3, q.w + 0.2, SHOP_TOP, 0.12, 'ktb');
      if (k === 0 && i % 7 === 3) terrace(b, M, q);
      if (k === 2 && ground === 'dining' && i % 3 !== 1) stools(b, M, q);
      b.detail('high', (d) => {
        bx(d, k === 0 ? F.stainless : F.shopPier, q.x0, SHOP_TOP - 0.12, -0.04, q.x1, SHOP_TOP, 0.12, 'klrt');
        if (i % 4 === 0) d.cylinder(F.stainless, 0, 0.3, 1.2, 0.28, 0.95, 10);
      }, { light: 'none' });
    });
  }
}

/** Closed backing behind the modelled rooms. */
export function backing(b: MeshBuilder, M: Mats, r0: number, r1: number) {
  const I = range(r0, r1, Math.max(1, Math.round((r1 - r0) / 4)));
  for (let j = 0; j + 1 < I.length; j++) face(b, M.dark, at(I[j], BACK_E, 0), at(I[j + 1], BACK_E, 0), at(I[j + 1], BACK_E, 19), at(I[j], BACK_E, 19), out(I[j]));
}
