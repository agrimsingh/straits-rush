// The planted colonnade of Supertree Grove and the food hall under its east side, after photos.
import { Leaf, type Cell } from '../../stretch/nature/assets';
import { fbm } from '../../stretch/nature/site';
import { forgiving } from '../../stretch/nature/species';
import { GLOW, PLAIN, Rng, SCAN, add, clamp, dirOf, lift, mul, norm, outward, pbr, ss, sub, UP, type V } from '../../../trackside/it/garden/geo';
import { boulder } from '../../../trackside/it/garden/kit';
import { makePlants, type Plant } from '../../../trackside/it/garden/plants';
import { CODE, Kit, P, along, block, disc, endWall, outOf, patch, post, ring, sweep, VINE_TILE, type Prof, type Seated } from './kit';
import { APRON, EAVES, SOFFIT, TERRACE, TOP, WALK } from './plan';

const M = {
  concrete: pbr('concrete'), board: pbr('concrete-board'), white: pbr('concrete-white'), stone: pbr('stone'), granite: pbr('granite-grain'),
  timber: pbr('timber-grain'), boards: pbr('timber'), steel: pbr('steel-dark'), paint: pbr('painted-metal'), leaf: pbr('foliage'),
  gravel: pbr('gravel'), tile: pbr('tile'), fabric: pbr('fabric'),
};
const CON: V = [0.4, 0.385, 0.355], COL: V = [0.56, 0.53, 0.48], SOF: V = [0.36, 0.34, 0.31], WALL: V = [0.6, 0.57, 0.53];
const FLOOR: V = [0.46, 0.43, 0.38], IRON: V = [0.045, 0.045, 0.05], WOOD: V = [0.32, 0.2, 0.11], DARKWOOD: V = [0.13, 0.09, 0.065];
/** Warm white under the walk and amber in the food hall, after night photos. Luminance near 1. */
export const LAMP: V = [1.3, 0.96, 0.66], HALL: V = [1.28, 0.97, 0.66];
const LEAFY: V = [1.12, 1.0, 0.78];
const CROWN = SOFFIT + 0.55, SPRING = SOFFIT - 0.9, CEIL = SOFFIT + 0.25;

export interface Flora { plants: Record<string, Plant>; C: Record<string, Cell>[] }
export const flora = (cells: Record<string, Cell>[]): Flora => ({ plants: makePlants(cells), C: cells.map(forgiving) });

/** Strength of each bay's fittings: runs of lit bays with dimmer ones between. */
export const level = (S: Seated, b: number) => {
  const h = fbm(b * 0.45 + S.run.length, 3.1);
  // The first bays seen from the approach stay lit.
  const lead = S.run.def.id === 'east' ? 1 - ss(3, 6, b) : 0;
  return Math.max(0.5 + 0.75 * clamp((h - 0.3) / 0.4), lead);
};

/** How heavily vines hang at `s`. */
const growth = (S: Seated, s: number) => {
  const g = ss(0.38, 0.6, fbm(s * 0.09 + S.run.pts[0][0] * 0.1, 7.7));
  // A deep curtain hangs where the walk meets the approach.
  return S.run.def.id === 'east' ? Math.max(g, 1 - ss(18, 30, s)) : S.run.def.id === 'south' ? Math.max(g, 0.5) : g;
};

export function buildRun(K: Kit, S: Seated, F: Flora) {
  const r = S.run, lod = K.lod, step = lod === 0 ? r.bay / 4 : lod === 1 ? r.bay / 2 : r.bay * 2;
  K.mark(); K.floor = S.y(r.length / 2);
  const spans: [number, number, boolean][] = [];
  if (r.hall[1] > r.hall[0]) {
    if (r.hall[0] > 0) spans.push([0, r.hall[0], false]);
    spans.push([r.hall[0], r.hall[1], true]);
    if (r.hall[1] < r.bays) spans.push([r.hall[1], r.bays, false]);
  } else spans.push([0, r.bays, false]);

  for (const [b0, b1, hall] of spans) {
    const s0 = b0 * r.bay, s1 = b1 * r.bay;
    if (hall) hallShell(K, S, s0, s1, step); else walkShell(K, S, s0, s1, step);
  }
  deck(K, S, step);
  bank(K, S, F, step);
  ends(K, S, F);
  for (let b = 0; b <= r.bays; b++) column(K, S, F, b);
  for (let b = 0; b < r.bays; b++) {
    if (r.isHall(b)) hallBay(K, S, F, b); else walkBay(K, S, F, b);
    greenery(K, S, F, b);
  }
  vines(K, S);
  K.zone(0);
}

const seed = (S: Seated, b: number, k: number) => new Rng(Math.floor(S.run.pts[0][0] * 7 + S.run.pts[0][1]) * 131 + b * 17 + k);

// ------------------------------------------------------------------ shell

function floorOf(K: Kit, S: Seated, s0: number, s1: number, back: number, step: number) {
  K.zone(0.2); K.use(M.granite, [0.3, 0.29, 0.28]);
  sweep(K, S, s0, s1, [[-APRON, -2.5, 0.5], [-APRON, 0, 0.8]], step);
  K.zone(0.6); K.use(CODE.floor, FLOOR);
  sweep(K, S, s0, s1, K.lod === 0 ? [[-APRON, 0, 0.9], [-0.6, 0, 1], [0.8, 0, 1], [2.2, 0, 1], [back - 1.2, 0, 0.9]] : [[-APRON, 0, 0.9], [1, 0, 1], [back, 0, 0.8]], step);
  if (K.lod === 0) {
    // Dark band and the strip of crazy paving along the wall.
    K.use(M.granite, [0.1, 0.1, 0.1]); sweep(K, S, s0, s1, [[back - 1.2, 0, 0.9], [back - 0.95, 0, 0.9]], step);
    K.use(SCAN.concrete, [0.8, 0.72, 0.62]); sweep(K, S, s0, s1, [[back - 0.95, 0, 0.8], [back, 0, 0.6]], step, { k: 0.6 });
  }
}

function walkShell(K: Kit, S: Seated, s0: number, s1: number, step: number) {
  floorOf(K, S, s0, s1, WALK, step);
  K.zone(1); K.use(CODE.wash, WALL, 3.8);
  sweep(K, S, s0, s1, K.lod === 0 ? [[WALK, 0, 0.7], [WALK, 1.1, 0.95], [WALK, 2.3, 1], [WALK, SPRING, 0.8]] : [[WALK, 0, 0.8], [WALK, 1.8, 1], [WALK, SPRING, 0.9]], step, { ku: 1 / S.run.bay });
  K.use(M.board, SOF);
  sweep(K, S, s0, s1, vault(K.lod), step, { smooth: true });
}

/** Board-marked soffit curving down into the back wall. */
function vault(lod: number): Prof {
  const v: Prof = [[WALK, SPRING, 0.7]];
  const n = lod === 0 ? 5 : lod === 1 ? 2 : 1, R = CROWN - SPRING;
  for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; v.push([WALK - R * (1 - Math.cos(a)) * 1.2, SPRING + R * Math.sin(a), 0.75 + 0.2 * (i / n)]); }
  if (lod === 0) v.push([2.2, CROWN - 0.05, 1], [0.6, CROWN - 0.3, 1]);
  v.push([-EAVES, SOFFIT, 0.9]);
  return v;
}
const flat = (lod: number): Prof => (lod === 0 ? [[TERRACE, CEIL, 0.8], [2.3, CEIL + 0.1, 1], [0.5, CEIL, 1], [-EAVES, SOFFIT, 0.9]] : [[TERRACE, CEIL, 0.9], [-EAVES, SOFFIT, 0.9]]);

/** Upright quad along the run with an explicit uv rectangle. */
function face(K: Kit, S: Seated, a: number, b: number, d: number, h0: number, h1: number, u0: number, v0: number, u1: number, v1: number) {
  const g = K.g, k = g.count, N = outOf(S, (a + b) / 2);
  g.vert(P(S, a, d, h0), N, u0, v0); g.vert(P(S, b, d, h0), N, u1, v0); g.vert(P(S, b, d, h1), N, u1, v1); g.vert(P(S, a, d, h1), N, u0, v1);
  g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
}
/** The same across the run, facing `dir`. */
function across(K: Kit, S: Seated, s: number, d0: number, d1: number, h0: number, h1: number, dir: number, u0: number, v0: number, u1: number, v1: number) {
  const g = K.g, k = g.count, N = mul(along(S, s), dir), [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  g.vert(P(S, s, a, h0), N, u0, v0); g.vert(P(S, s, b, h0), N, u1, v0); g.vert(P(S, s, b, h1), N, u1, v1); g.vert(P(S, s, a, h1), N, u0, v1);
  g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
}

const ROOM = 4.4;

function hallShell(K: Kit, S: Seated, s0: number, s1: number, step: number) {
  const D = S.run.def.depth - 0.4, R = seed(S, 0, 9);
  floorOf(K, S, s0, s1, TERRACE, step);
  K.zone(1); K.use(M.board, SOF);
  sweep(K, S, s0, s1, flat(K.lod), step, { smooth: true });
  if (K.lod === 2) {
    K.use(CODE.glass, mul(HALL, 0.8));
    const n = Math.round((s1 - s0) / S.run.bay);
    for (let i = 0; i < n; i++) { const a = s0 + i * S.run.bay; face(K, S, a, a + S.run.bay, TERRACE, 0, CEIL, a, 0, a + S.run.bay, CEIL); }
    return;
  }
  // The room behind the glazing.
  K.use(CODE.floor, [0.34, 0.3, 0.26]); sweep(K, S, s0, s1, [[TERRACE, 0, 0.8], [(TERRACE + D) / 2, 0, 1], [D, 0, 0.8]], step);
  K.use(CODE.room, mul(HALL, 0.12)); sweep(K, S, s0, s1, [[D, ROOM, 1], [TERRACE, ROOM, 1]], step);
  const n = Math.max(1, Math.round((s1 - s0) / 3.1)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, u0 = ((i >= n - 2 ? 2 - (n - 1 - i) : (i * 3 + (i >> 2)) % 4)) / 4, lit = i >= n - 4 ? 1.2 : 0.6 + 0.8 * clamp((fbm(i * 0.4, 5.5) - 0.3) / 0.4);
    // Some stretches of the back wall are plain plaster between the stalls.
    if (i % 6 === 4 && i < n - 4) {
      K.use(M.white, [0.36, 0.33, 0.3]); face(K, S, a, a + w, D, 0, ROOM, a, 0, a + w, ROOM);
      continue;
    }
    K.use(CODE.stalls, mul(HALL, lit * R.r(0.95, 1.3)));
    face(K, S, a, a + w, D, 0, ROOM, u0, 1, u0 + 0.25, 0);
    K.use(M.boards, [0.22, 0.14, 0.09]); sweep(K, S, a + 0.15, a + w - 0.15, [[D - 1.2, 0, 0.6], [D - 1.2, 1.0, 1]], w);
    K.use(M.granite, [0.5, 0.48, 0.45]); sweep(K, S, a + 0.15, a + w - 0.15, [[D - 1.25, 1.0, 1], [D - 0.7, 1.0, 1]], w);
    // Piers between stalls.
    K.use(M.concrete, [0.3, 0.29, 0.28]); K.g.beam(P(S, a, D - 0.6, 0), P(S, a, D - 0.6, ROOM), 0.3, 1.2, { ch: 0, seg: 9, caps: false, ref: outOf(S, a) });
  }
  // Cross beams under the ceiling give the room depth.
  K.use(M.boards, DARKWOOD);
  for (let s = s0 + 1.5; s < s1 - 1; s += K.lod ? 6 : 3) K.g.beam(P(S, s, TERRACE, ROOM - 0.2), P(S, s, D, ROOM - 0.2), 0.15, 0.35, { ch: 0, seg: 99, caps: false, skip: 0 });
  for (const [s, dir] of [[s0, 1], [s1, -1]]) {
    const end = s <= 0.01 || s >= S.run.length - 0.01;
    if (end) continue;
    K.use(CODE.stalls, mul(HALL, 0.9)); across(K, S, s + dir * 0.02, TERRACE, D, 0, CEIL, dir, 0.25, 1, 0.75, 0);
    K.use(M.concrete, CON); endWall(K, S, s, TERRACE, WALK, 0, CROWN, -dir);
  }
}

function deck(K: Kit, S: Seated, step: number) {
  const L = S.run.length, D = S.run.def.depth, e = -EAVES;
  K.zone(0);
  // Deep fascia: a plain lower band, three grooves and a cast relief parapet.
  K.use(M.concrete, CON);
  if (K.lod === 0) {
    sweep(K, S, 0, L, [[e + 0.06, SOFFIT, 0.8], [e, SOFFIT + 0.06, 0.9], [e, SOFFIT + 0.5, 1]], step);
    K.use(M.concrete, mul(CON, 0.55)); sweep(K, S, 0, L, [[e, SOFFIT + 0.5, 0.5], [e + 0.05, SOFFIT + 0.55, 0.4], [e + 0.05, SOFFIT + 0.72, 0.4], [e, SOFFIT + 0.77, 0.6]], step);
    K.use(M.concrete, CON); sweep(K, S, 0, L, [[e + 0.05, SOFFIT + 0.61, 0.7], [e + 0.01, SOFFIT + 0.62, 0.9], [e + 0.01, SOFFIT + 0.66, 0.9], [e + 0.05, SOFFIT + 0.67, 0.7]], step);
  } else sweep(K, S, 0, L, [[e, SOFFIT, 0.8], [e, SOFFIT + 0.77, 1]], step);
  K.use(CODE.relief, mul(CON, 0.95), 2.6); sweep(K, S, 0, L, [[e, SOFFIT + 0.77, 0.9], [e, TOP, 1]], step);
  K.use(M.concrete, CON);
  sweep(K, S, 0, L, [[e, TOP, 1], [e + 0.35, TOP, 1]], step);
  // Planted roof and the walk along it.
  K.use(M.leaf, [0.03, 0.045, 0.025]);
  sweep(K, S, 0, L, K.lod < 2 ? [[e + 0.35, TOP - 0.05, 0.7], [0.8, TOP + 0.4, 1], [2.6, TOP + 0.1, 0.8]] : [[e + 0.35, TOP, 0.8], [D, TOP, 0.8]], step, { smooth: true });
  if (K.lod < 2) {
    K.use(M.concrete, [0.25, 0.24, 0.23]); sweep(K, S, 0, L, [[2.6, TOP + 0.1, 0.8], [4.6, TOP + 0.1, 0.9]], step);
    K.use(SCAN.grass, [0.8, 0.85, 0.75]); sweep(K, S, 0, L, [[4.6, TOP + 0.1, 0.8], [(4.6 + D) / 2, TOP + 0.4, 1], [D, TOP, 0.8]], step, { k: 0.4, smooth: true });
  }
  if (K.lod === 0) {
    // Railing of the roof walk.
    K.use(M.steel, IRON);
    sweep(K, S, 0, L, [[2.5, TOP + 1.1, 1], [2.5, TOP + 1.16, 1]], step);
    sweep(K, S, 0, L, [[2.5, TOP + 0.6, 1], [2.5, TOP + 0.64, 1]], step);
    for (let s = 0.5; s < L; s += 3.1) K.g.beam(P(S, s, 2.5, TOP), P(S, s, 2.5, TOP + 1.15), 0.05, 0.05, { ch: 0, seg: 9, caps: false });
  }
}

function ends(K: Kit, S: Seated, F: Flora) {
  const r = S.run, D = r.def.depth;
  for (const [s, dir, b] of [[0, -1, 0], [r.length, 1, r.bays - 1]]) {
    const hall = r.isHall(b), back = hall ? TERRACE : WALK, R = seed(S, b, 5);
    K.zone(0); K.use(M.concrete, CON);
    // The end of the deck follows the soffit, so the walk stays open.
    const v = hall ? flat(K.lod) : vault(K.lod), n = mul(along(S, s), dir);
    for (let i = 0; i < v.length - 1; i++) {
      const [d0, h0] = v[i], [d1, h1] = v[i + 1];
      K.g.quad(P(S, s, d0, h0), P(S, s, d1, h1), P(S, s, d1, TOP), P(S, s, d0, TOP), n, 0.85, 1, 1, d0, h0);
    }
    endWall(K, S, s, back, D, SOFFIT, TOP, dir, 0.85, 1);
    endWall(K, S, s, -APRON, D, -2.5, 0, dir, 0.5, 0.8);
    if (hall) {
      // The food hall closes with a last stall inside and glazing that wraps around its end.
      K.use(CODE.glass, mul(HALL, 0.9)); across(K, S, s, back, D, 0, SOFFIT, dir, back, 0, D, SOFFIT);
      if (K.lod === 2) continue;
      K.zone(1);
      K.use(CODE.stalls, mul(HALL, 1.2)); across(K, S, s - dir * 0.1, back, D - 0.4, 0, CEIL, -dir, 0.25, 1, 0.75, 0);
      K.use(M.steel, IRON); block(K, S, s - dir * 0.1, back, 0, 0.3, CEIL, 0.3);
      // A timber screen closes the terrace, so the open end does not read as a gap from the approach.
      const e = s - dir * 0.4;
      K.use(M.boards, [0.16, 0.11, 0.08]); endWall(K, S, e, 0.3, back, 0, CEIL, -dir, 0.7, 0.9);
      K.use(M.timber, [0.36, 0.22, 0.12]);
      for (let d = 0.7; d < back - 0.2; d += K.lod ? 0.8 : 0.4) K.g.beam(P(S, e - dir * 0.08, d, 0), P(S, e - dir * 0.08, d, CEIL), 0.12, 0.14, { ch: 0, seg: 9, caps: false });
      if (K.lod === 0) {
        F.plants.philo(K.g, R, P(S, e - dir * 0.8, 2.2, 0), 1.5, true);
        K.lamps.push({ p: P(S, e - dir * 1.5, 2.2, 3.8), c: HALL, I: 6, r: 6, dir: norm(add(n, [0, -1, 0])), cone: 0.1, soft: 2, zone: 1 });
      }
      K.zone(0);
      continue;
    }
    // The closed end is grown over with creeper and shrubs.
    K.use(CODE.bank, [0.8, 0.9, 0.75]); endWall(K, S, s, back, D, 0, SOFFIT, dir, 0.5, 0.9);
    if (K.lod === 2) continue;
    const B = F.C[Leaf.Broad];
    for (let i = 0; i < (K.lod ? 3 : 7); i++) {
      const d = back + 0.3 + ((D - back - 0.6) * i) / (K.lod ? 2 : 6), size = R.r(2.0, 3.2);
      clump(K, B[`lod-cluster${i % 4}`], P(S, s + dir * R.r(0.4, 1.0), d, size * 0.35 + (i % 2) * 1.6), n, size, mul([0.95, 1.0, 0.9], R.r(0.8, 1.05)), R);
    }
    if (K.lod === 0) K.lamps.push({ p: P(S, s + dir * 2.5, back + 1, 0.5), c: LEAFY, I: 5, r: 8, dir: norm(add(mul(n, -0.5), UP)), cone: 0.3, soft: 3, hard: 0.5, zone: 0 });
  }
}

// ------------------------------------------------------------------ bays

function column(K: Kit, S: Seated, F: Flora, b: number) {
  const r = S.run, s = Math.min(r.length - 0.5, Math.max(0.5, b * r.bay)), o = P(S, s, 0, 0), hall = r.isHall(b) && r.isHall(b - 1);
  const top = (hall ? CEIL : CROWN - 0.3) + 0.1, R = seed(S, b, 1);
  K.zone(0.7);
  if (hall && b % 2 === 0) K.use(CODE.creeper, [0.36, 0.36, 0.34], 0.6); else K.use(M.white, mul(COL, R.r(0.92, 1.05)));
  const rad = 0.4;
  if (K.lod === 0) post(K, o, rad, [0, 0.5, 1.6, 2.8, top - 0.6, top], 14, (i) => [0.65, 0.9, 1, 1, 0.95, 0.8][i], (i) => rad * [1, 1, 1.01, 1.03, 1.06, 1.08][i]);
  else if (K.lod === 1) post(K, o, rad, [0, top * 0.5, top], 8, (i) => [0.75, 1, 0.85][i]);
  else { post(K, o, rad, [0, top], 5); return; }
  // Light thrown back off the forecourt onto the outer face.
  if (K.lod === 0) K.lamps.push({ p: P(S, s + 2.0, -1.6, 0.6), c: hall ? HALL : LAMP, I: 2.6 * level(S, b), r: 5.5, soft: 3, zone: 1, leaf: 0.8 });
  if (hall && b % 3) return;
  // Round pit of gravel with a dark rim, planted.
  K.zone(0.5);
  const c = P(S, s, -0.45, 0.012);
  if (K.lod === 0) {
    K.use(M.granite, [0.1, 0.1, 0.1]); disc(K, c, 1.2, 14);
    K.use(M.gravel, [0.4, 0.37, 0.32]); disc(K, lift(c, 0.01), 1.0, 14);
  }
  const kind = R.pick(['philo', 'alo', 'heart', 'shrub', 'philo', 'cover', 'ginger']);
  const near = K.lod === 0 && S.near(s);
  const f = outOf(S, s), t = along(S, s);
  const at = add(add(o, f, 0.85), t, R.r(-0.3, 0.3));
  F.plants[kind](K.g, R, at, kind === 'shrub' ? 0.75 : kind === 'cover' ? 1.7 : R.r(1.1, 1.45), !near);
  if (near) F.plants[R.pick(['cover', 'fern', 'heart'])](K.g, R, add(add(o, f, 0.35), t, 0.8), 1.1, false);
}

function downlight(K: Kit, p: V, k: number, c: V = LAMP, size = 1) {
  if (K.lod === 0) { K.use(GLOW, mul(c, 2.6 * k)); ring(K, p, 0.26 * size, 0.4 * size, 12); }
  else if (K.lod === 1) { K.use(GLOW, mul(c, 2 * k)); disc(K, p, 0.35 * size, 6, -1); }
  if (K.lod === 0) K.glows.push({ p: lift(p, -0.15), size: 0.5, k: 0.5 * k, c });
}

function walkBay(K: Kit, S: Seated, F: Flora, b: number) {
  const r = S.run, s0 = b * r.bay, sm = s0 + r.bay / 2, k = level(S, b), R = seed(S, b, 2);
  K.zone(1);
  for (const [u, d] of [[0.27, 1.3], [0.73, 3.0]]) {
    const p = P(S, s0 + u * r.bay, d, CROWN - (d < 2 ? 0.2 : 0.06));
    downlight(K, p, k);
    if (K.lod === 0) K.lamps.push({ p: lift(p, -0.5), c: LAMP, I: 15 * k, r: 8, dir: [0, -1, 0], cone: 0.25, soft: 3, zone: 1 });
  }
  if (K.lod === 0) {
    // Light bounced around under the deck, and a wash down the relief wall.
    K.lamps.push({ p: P(S, sm, 2.2, 1.0), c: LAMP, I: 3.2 * k, r: 6.5, soft: 5, zone: 1, wrap: 0.6, leaf: 1.2 });
    K.lamps.push({ p: P(S, sm, WALK - 1.8, 3.6), c: LAMP, I: 9 * k, r: 6, dir: norm(add(mul(outOf(S, sm), -1), [0, -0.8, 0])), cone: 0.2, soft: 2.5, zone: 1 });
  }
  if (K.lod === 2) return;
  const out = outOf(S, sm), t = along(S, sm), pick = R.next();
  if (pick < 0.6) {
    // Timber bench on concrete feet.
    const q = sm + R.r(-0.8, 0.8), d = WALK - 0.75;
    K.use(M.timber, mul(WOOD, R.r(0.85, 1.15)));
    if (K.lod === 0) for (let i = 0; i < 4; i++) K.g.box(P(S, q, d - 0.2 + i * 0.13, 0.4), t, 2.4, 0.06, 0.11, { ch: 0, seg: 9 });
    else block(K, S, q, d, 0.4, 2.4, 0.07, 0.5);
    K.use(M.concrete, CON); for (const o of [-0.9, 0.9]) block(K, S, q + o, d, 0, 0.12, 0.4, 0.42);
    if (K.lod === 0) for (const o of [-0.6, 0.55]) if (R.next() < 0.65) K.seats.push({ p: P(S, q + o, d - 0.05, 0), face: out, pose: R.pick(['sit', 'sitphone', 'sit', 'drink']), seat: 0.46 });
  } else if (pick < 0.72) {
    // Service door set flush in the wall.
    const d = WALK - 0.03;
    K.use(M.paint, [0.5, 0.49, 0.46]);
    patch(K, P(S, sm - 0.9, d, 0), P(S, sm + 0.9, d, 0), P(S, sm + 0.9, d, 2.4), P(S, sm - 0.9, d, 2.4), out, 2, 2, 0.7, 0.9);
    K.use(M.steel, [0.08, 0.08, 0.08]);
    for (const o of [-0.92, 0, 0.92]) K.g.beam(P(S, sm + o, d - 0.02, 0), P(S, sm + o, d - 0.02, 2.42), 0.05, 0.05, { ch: 0, seg: 9, caps: false });
    K.g.beam(P(S, sm - 0.94, d - 0.02, 2.42), P(S, sm + 0.94, d - 0.02, 2.42), 0.05, 0.05, { ch: 0, seg: 9, caps: false });
  } else if (pick < 0.9) {
    // Planter against the wall.
    K.use(M.stone, [0.3, 0.29, 0.27]); block(K, S, sm, WALK - 0.5, 0, 2.6, 0.5, 0.8);
    for (const o of K.lod ? [0] : [-0.8, 0, 0.8]) F.plants[R.pick(['heart', 'fern', 'philo'])](K.g, R, P(S, sm + o, WALK - 0.5, 0.5), 0.9, K.lod > 0 || !S.near(sm));
  }
  if (K.lod === 0 && R.next() < 0.6) {
    const q = P(S, sm + R.r(-2, 2), R.r(1.2, 3), 0);
    K.seats.push({ p: q, face: norm(add(out, t, R.r(-1, 1))), pose: R.pick(['talk', 'look', 'phone', 'photo', 'wait']) });
    if (R.next() < 0.5) K.seats.push({ p: add(q, t, 0.8), face: mul(t, -1), pose: 'talk' });
  }
}

// ------------------------------------------------------------------ food hall

function table(K: Kit, S: Seated, s: number, d: number, R: Rng, round: boolean, people: boolean) {
  const o = P(S, s, d, 0), t = along(S, s), f = outOf(S, s), far = K.lod > 0;
  if (round) {
    K.use(M.granite, [0.5, 0.48, 0.44]); post(K, o, 0.16, [0, 0.72], far ? 4 : 8, () => 0.7);
    post(K, o, 0.6, [0.72, 0.77], far ? 6 : 12); disc(K, lift(o, 0.77), 0.6, far ? 6 : 12);
  } else {
    K.use(M.timber, mul(WOOD, 1.1)); K.g.box(lift(o, 0.72), t, 1.5, 0.05, 0.8, { ch: 0, seg: 9 });
    K.use(M.steel, IRON); for (const x of [-0.6, 0.6]) K.g.box(add(o, t, x), t, 0.05, 0.72, 0.6, { ch: 0, seg: 9, caps: false });
  }
  const spots: V[] = round ? [add(o, t, 0.9), add(o, t, -0.9), add(o, f, -0.9)] : [add(add(o, t, 0.38), f, 0.7), add(add(o, t, -0.38), f, 0.7), add(add(o, t, 0.38), f, -0.7), add(add(o, t, -0.38), f, -0.7)];
  for (const q of spots) {
    const face = norm(sub(o, q));
    K.use(M.paint, [0.07, 0.065, 0.06]);
    K.g.box(lift(q, 0.42), face, 0.42, 0.04, 0.42, { ch: 0, seg: 9 });
    if (!far) {
      K.g.box(lift(add(q, face, -0.2), 0.46), face, 0.03, 0.4, 0.4, { ch: 0, seg: 9, caps: false });
      K.g.box(q, face, 0.05, 0.42, 0.05, { ch: 0, seg: 9, caps: false });
    }
    if (people && R.next() < 0.65) K.seats.push({ p: q, face, pose: R.pick(['eat', 'eat', 'drink', 'sit']), seat: 0.46 });
  }
}

function sign(K: Kit, S: Seated, s: number, d: number, h: number, w: number, row: number, k: number) {
  // Seen from the grove, travel runs to the right.
  K.use(CODE.signs, [k, k, k]);
  face(K, S, s - w / 2, s + w / 2, d, h, h + w / 4, 0, (row + 1) / 4, 1, row / 4);
}

function rockery(K: Kit, S: Seated, F: Flora, s: number, d: number, R: Rng) {
  const o = P(S, s, d, 0), far = K.lod > 0, n = far ? 7 : 12, det = far ? 0 : 1;
  K.use(M.stone, [0.3, 0.29, 0.27]);
  K.g.lathe(o, [[1.6, 0], [1.6, 0.6], [1.42, 0.6]], n);
  K.use(PLAIN, [0.05, 0.04, 0.03]); disc(K, lift(o, 0.55), 1.45, n, 1, 0.6);
  // Stacked crag of fractured stone.
  const tone: V = [0.5, 0.48, 0.44];
  boulder(K.g, R, lift(o, 0.5), 0.85, 1.5, 0.75, tone, det);
  boulder(K.g, R, add(lift(o, 1.5), [0.1, 0, 0.05]), 0.6, 1.3, 0.55, tone, det);
  boulder(K.g, R, add(lift(o, 0.5), dirOf(1, 0), 0.7), 0.5, 0.8, 0.5, tone, det);
  if (!far) boulder(K.g, R, add(lift(o, 0.5), dirOf(3.6, 0), 0.75), 0.45, 0.6, 0.5, tone, 0);
  for (let i = 0; i < (far ? 3 : 8); i++) F.plants[R.pick(['fern', 'heart', 'philo'])](K.g, R, add(lift(o, 0.55), dirOf(i * 0.8, 0), 1.15), 1.0, far);
  if (!far) {
    F.plants.fern(K.g, R, lift(o, 2.75), 1.0, false);
    F.plants.heart(K.g, R, add(lift(o, 1.7), outOf(S, s), 0.5), 0.8, false);
    K.lamps.push({ p: add(lift(o, 0.8), outOf(S, s), 1.8), c: HALL, I: 2, r: 5, dir: norm(add(mul(outOf(S, s), -0.6), UP)), cone: 0.4, soft: 2, zone: 1 });
  }
}

function hallBay(K: Kit, S: Seated, F: Flora, b: number) {
  const r = S.run, i = b - r.hall[0], count = r.hall[1] - r.hall[0], s0 = b * r.bay, s1 = s0 + r.bay, sm = (s0 + s1) / 2, R = seed(S, b, 3);
  const D = r.def.depth - 0.4, entry = i === Math.floor(count / 2) - 1 || i === count - 2, k = entry || i === count - 1 ? 1.15 : 0.75 + 0.5 * R.next();
  K.zone(1);
  const p = P(S, sm, 2.0, 3.6);
  if (K.lod === 0) {
    K.use(M.steel, IRON); K.g.beam(P(S, sm, 2.0, CEIL + 0.1), lift(p, 0.05), 0.02, 0.02, { ch: 0, seg: 9, caps: false });
    K.lamps.push({ p: lift(p, -0.2), c: HALL, I: 12 * k, r: 8, dir: [0, -1, 0], cone: 0.1, soft: 3, zone: 1 });
    K.lamps.push({ p: P(S, sm, TERRACE - 0.6, 1.8), c: HALL, I: 5 * k, r: 7, soft: 4, zone: 1, wrap: 0.4 });
    K.lamps.push({ p: P(S, sm, TERRACE + 2.5, 3.4), c: HALL, I: 11 * k, r: 8, soft: 4, zone: 1, wrap: 0.4 });
    K.lamps.push({ p: P(S, sm, D - 2.2, 3.0), c: HALL, I: 7 * k, r: 6, soft: 3, zone: 1, wrap: 0.4 });
  }
  downlight(K, p, k, HALL, 1.3);
  if (K.lod === 2) return;
  // Broad pendant discs inside, as in photos of the hall.
  for (const u of [0.28, 0.72]) {
    const q = P(S, s0 + u * r.bay, TERRACE + R.r(1.6, 3.2), R.r(2.7, 3.3)), rad = R.r(0.4, 0.6);
    K.use(CODE.room, mul(HALL, 2.4 * k)); disc(K, q, rad, K.lod ? 6 : 12, -1);
    post(K, q, rad, [0, 0.07], K.lod ? 6 : 12);
    if (K.lod === 0) {
      K.use(M.steel, IRON); K.g.beam(q, [q[0], S.y(sm) + ROOM, q[2]], 0.02, 0.02, { ch: 0, seg: 9, caps: false });
      K.glows.push({ p: lift(q, -0.1), size: 0.6, k: 0.35, c: HALL });
    }
  }

  // Dark-framed glazing; entrance bays stand open under a sign.
  const head = entry ? 3.0 : CEIL;
  K.use(M.steel, IRON);
  const mull = (s: number, h0 = 0) => K.g.beam(P(S, s, TERRACE, h0), P(S, s, TERRACE, head), 0.09, 0.13, { ch: 0, seg: 9, caps: false });
  const bar = (h: number, t = 0.09) => K.g.beam(P(S, s0, TERRACE, h), P(S, s1, TERRACE, h), 0.13, t, { ch: 0, seg: 9, caps: false });
  mull(s0); mull(s1);
  if (entry) {
    K.use(M.timber, [0.38, 0.22, 0.11]);
    for (const s of [s0 + 0.6, s1 - 0.6]) block(K, S, s, TERRACE, 0, 0.3, head, 0.4);
    block(K, S, sm, TERRACE, head - 0.1, r.bay - 1.0, 0.2, 0.4);
    K.use(M.concrete, [0.07, 0.07, 0.075]); sweep(K, S, s0, s1, [[TERRACE - 0.1, head, 0.5], [TERRACE - 0.1, CEIL + 0.1, 0.5]], r.bay / 2);
    sign(K, S, sm, TERRACE - 0.14, head + 0.25, 4.2, i === count - 2 ? 1 : 0, 1.8);
    if (K.lod === 0) for (let j = 0; j < 3; j++) K.seats.push({ p: P(S, sm + R.r(-1.8, 1.8), TERRACE + R.r(-1.5, 1.5), 0), face: mul(outOf(S, sm), R.next() < 0.5 ? 1 : -1), pose: R.pick(['talk', 'look', 'phone', 'wait']) });
  } else {
    for (let j = 1; j < 4; j++) mull(s0 + (j * r.bay) / 4);
    bar(2.9); bar(0.05);
    // Every third bay keeps its upper lights glazed over.
    if (i % 3 === 2 && i < count - 1) { K.use(CODE.pane, mul(HALL, 0.3)); face(K, S, s0, s1, TERRACE + 0.03, 2.9, CEIL, s0, 2.9, s1, CEIL); }
    if (i === 1 || i === count - 4) {
      K.use(M.concrete, [0.08, 0.08, 0.08]); block(K, S, sm, TERRACE + 1.2, 3.1, 3.2, 0.95, 0.1);
      sign(K, S, sm, TERRACE + 1.13, 3.2, 3.0, i === 1 ? 2 : 3, 1.7);
    }
  }
  // Terrace.
  if (i === 2) rockery(K, S, F, sm, 2.1, R);
  else if (!entry) {
    table(K, S, s0 + r.bay * 0.28, 1.4, R, i % 2 === 0, K.lod === 0);
    table(K, S, s0 + r.bay * 0.72, 2.8, R, i % 2 === 1, K.lod === 0);
  }
  if (entry) table(K, S, s0 + r.bay * 0.5, TERRACE + 3.0, R, true, K.lod === 0);
  else {
    table(K, S, s0 + r.bay * 0.3, TERRACE + 1.8, R, false, K.lod === 0);
    if (K.lod === 0) table(K, S, s0 + r.bay * 0.75, TERRACE + 3.3, R, true, true);
  }
  if (K.lod === 0 && i % 2 === 0) K.seats.push({ p: P(S, sm, D - 0.4, 0), face: outOf(S, sm), pose: 'work' });
}

// ------------------------------------------------------------------ planting

/** One continuous curtain along the run. `drop` gives the share of the tile's strands kept at each place. */
function curtain(K: Kit, S: Seated, s0: number, s1: number, d: number, top: number, drop: (s: number) => number, code: number, tone: V, off: number) {
  const g = K.g, step = K.lod === 0 ? 1.25 : K.lod === 1 ? 2.5 : 6, n = Math.max(1, Math.ceil((s1 - s0) / step)), rows = K.lod === 0 ? 4 : K.lod === 1 ? 2 : 1, b = g.count;
  K.use(code, tone);
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, N = norm(add(outOf(S, s), UP, 0.3)), L = Math.min(0.97, drop(s) / VINE_TILE);
    const wave = 0.16 * Math.sin(s * 1.3 + off) + 0.12 * Math.sin(s * 0.47 + off);
    g.gloss = L;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, v = t * L, h = v * VINE_TILE, bulge = 0.25 * Math.sin(Math.min(1, h / 1.2) * Math.PI * 0.5) + wave;
      g.vert(P(S, s, d - bulge, top - h + wave * (1 - t)), N, (s + off) / VINE_TILE + 0.03 * t * Math.sin(s * 0.8), 0.01 + v, 0.7 + 0.3 * t);
    }
  }
  g.grid(b, n + 1, rows + 1);
}

function clump(K: Kit, cell: Cell, c: V, face: V, size: number, tone: V, R: Rng, ao = 0.8) {
  const nrm = outward(add(add(c, face, -size * 0.5), UP, -size * 0.3), 0.5);
  K.g.c = tone; K.g.ao = 1;
  const d = norm(add(UP, [R.r(-0.4, 0.4), 0, R.r(-0.4, 0.4)]));
  K.g.card(cell, add(c, d, -size * (0.5 - cell.pivot[1])), d, norm(add(face, [R.r(-0.5, 0.5), R.r(0, 0.6), R.r(-0.5, 0.5)])), size, nrm, ao * 0.6, ao);
}

function vines(K: Kit, S: Seated) {
  const r = S.run, hallAt = (s: number) => (r.hall[1] > r.hall[0] ? ss(r.hall[0] * r.bay - 4, r.hall[0] * r.bay + 2, s) : 0);
  // Shorter over the middle of some bays, so the lit walk shows through.
  const w = (s: number) => growth(S, s) * (0.6 + 0.7 * fbm(s * 0.35, 1.7));
  const tone: V = [1.1, 1.12, 1.08];
  // Vines over the fascia catch the light spilling from under the deck.
  K.zone(0.4);
  curtain(K, S, 0, r.length, -EAVES - 0.06, TOP + 0.3, (s) => (1.3 + 4.0 * w(s)) * (1 - 0.6 * hallAt(s)), CODE.vines, tone, 0);
  if (K.lod < 2) curtain(K, S, 0.3, r.length - 0.3, -EAVES - 0.3, TOP + 0.4, (s) => (1.4 + 3.8 * w(s + 7)) * (1 - 0.5 * hallAt(s)), CODE.sparse, mul(tone, 1.15), 2.3);
  if (K.lod === 0) for (let b = 0; b < r.bays; b++) {
    const sm = (b + 0.5) * r.bay;
    K.lamps.push({ p: P(S, sm, -EAVES - 2.0, 1.6), c: r.isHall(b) ? HALL : [1.25, 1.0, 0.8], I: 11 * level(S, b), r: 8, soft: 5, zone: 1, hard: 0.2, wrap: 0.6 });
  }
}

/** Planted earth bank that buries the back of the deck. */
function bank(K: Kit, S: Seated, F: Flora, step: number) {
  const r = S.run, D = r.def.depth, L = r.length, g = K.g;
  const n = Math.max(2, Math.ceil(L / (step * (K.lod === 0 ? 2 : 1.5)))), rows = K.lod === 0 ? 4 : K.lod === 1 ? 2 : 1;
  const st = Array.from({ length: n + 1 }, (_, i) => {
    const s = (L * i) / n, [x, z] = r.xz(s, D), room = S.room ? S.room(x, z) - 4 : 6;
    const W = clamp(room, 1.2, 6) * (0.55 + 0.45 * ss(0, 8, Math.min(s, L - s))), [fx, fz] = r.xz(s, D + W);
    return { W, lo: (S.ground ? Math.min(S.ground(fx, fz), S.y(s) + 2) - S.y(s) : 0) - 0.4 };
  });
  const at = (s: number, t: number): V => {
    const { W, lo } = st[Math.round((s / L) * n)], d = D - 0.3 + (W + 0.3) * t;
    const bump = 0.5 * (fbm(s * 0.2, t * 2) - 0.5) * Math.sin(t * Math.PI);
    return P(S, s, d, TOP + (lo - TOP) * (t * t * 0.6 + t * 0.4) + bump + 0.6 * Math.sin(t * Math.PI));
  };
  K.zone(0); K.use(CODE.bank, [0.8, 0.9, 0.75]);
  const b = g.count;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n, N = norm(add(mul(outOf(S, s), -1), UP, 0.9));
    for (let j = 0; j <= rows; j++) g.vert(at(s, j / rows), N, s, (j / rows) * 8, 1 - 0.5 * (j / rows));
  }
  g.grid(b, n + 1, rows + 1);
  for (const [s, dir] of [[0, -1], [L, 1]]) {
    const N = mul(along(S, s), dir), o = P(S, s, D - 0.3, -2);
    for (let j = 0; j < rows; j++) {
      const i0 = g.count, p = at(s, j / rows), q = at(s, (j + 1) / rows);
      g.vert(o, N, 0, 0, 0.5); g.vert(p, N, j * 2, 6, 0.8); g.vert(q, N, j * 2 + 2, 6, 0.8); g.idx.push(i0, i0 + 1, i0 + 2);
    }
  }
  if (K.lod === 2) return;
  const B = F.C[Leaf.Broad], R = seed(S, 0, 11), gap = K.lod ? 4.5 : 2.2;
  for (let s = 1; s < L; s += gap) {
    const size = R.r(3, 4.6) * (K.lod ? 1.3 : 1), t = R.r(0.15, 0.85);
    clump(K, B[`lod-cluster${Math.floor(R.next() * 4)}`], lift(at(s, t), size * 0.2), mul(outOf(S, s), -1), size, mul([0.85, 0.95, 0.85], R.r(0.75, 1.05)), R, 0.75);
  }
}

function greenery(K: Kit, S: Seated, F: Flora, b: number) {
  const r = S.run, s0 = b * r.bay, sm = s0 + r.bay / 2, R = seed(S, b, 4), hall = r.isHall(b);
  const B = F.C[Leaf.Broad], H = F.C[Leaf.Hedge], U = F.C[Leaf.Under], Fn = F.C[Leaf.Fine];
  const out = outOf(S, sm), near = K.lod === 0 && S.near(sm);

  // Shrubs and bougainvillea along the roof edge.
  K.zone(0);
  const bloom = fbm(sm * 0.05, 21.3 + r.length) > (hall ? 0.42 : 0.52);
  const greens = [B['lod-cluster0'], B['lod-cluster1'], B['lod-cluster2'], B['lod-cluster3'], Fn['lod-rain5']];
  const n = K.lod === 0 ? (hall ? 14 : 10) : K.lod === 1 ? 5 : 2;
  for (let i = 0; i < n; i++) {
    const s = s0 + ((i + R.r(0.1, 0.9)) / n) * r.bay, size = (K.lod === 0 ? 1.8 : K.lod === 1 ? 2.4 : 3.2) * R.r(0.75, 1.3);
    const c = P(S, s, R.r(-1.0, 1.8), TOP + size * R.r(0.1, 0.35));
    clump(K, R.pick(greens), c, outOf(S, s), size, mul([0.95, 1.0, 0.9], R.r(0.75, 1.1)), R, 0.9);
    if (bloom && R.next() < 0.5) {
      const q = P(S, s + R.r(-0.4, 0.4), R.r(-1.3, -0.4), TOP + R.r(0.0, 0.7));
      clump(K, H['lod-cluster.boug0'], q, outOf(S, s), (K.lod ? 1.7 : 1.2) * R.r(0.8, 1.3), [1.0, 0.9, 1.0], R, 1);
    }
  }
  if (K.lod < 2) {
    // Taller growth further back on the deck.
    const D = r.def.depth;
    for (let i = 0; i < (K.lod ? 2 : 4); i++) {
      const s = s0 + R.r(0, r.bay), size = R.r(2.8, 4.6);
      clump(K, R.pick([B['lod-cluster4'], B['lod-cluster5'], Fn['lod-rain6']]), P(S, s, R.r(4.8, D - 0.8), TOP + size * 0.3), out, size, mul([0.85, 0.95, 0.85], R.r(0.8, 1.05)), R, 0.8);
    }
    const pick = R.next();
    if (near && pick < 0.45) F.plants[R.pick(['lady', 'ginger', 'lowfan', 'cane'])](K.g, R, P(S, sm + R.r(-2, 2), 1.4, TOP + 0.2), 1.1, true);
    else if (pick < 0.7) clump(K, R.pick([U['lod-cluster.alo0'], U['lod-cluster.heli1'], U['lod-cluster.split0']]), P(S, sm, 0.4, TOP + 1.0), out, 2.4, [1, 1.05, 1], R);
  }
  // Uplights pick out some of the planting; a faint wash keeps the fascia readable.
  if (K.lod === 0) {
    if (b % 3 === 1 || (hall && b % 2 === 0)) {
      K.lamps.push({ p: P(S, sm, -EAVES - 1.4, TOP - 1.0), c: LEAFY, I: 6, r: 8, dir: norm(add(mul(out, -0.6), UP)), cone: 0.3, soft: 3, hard: 0.3 });
    }
    K.lamps.push({ p: P(S, sm, -EAVES - 4, 1.5), c: hall ? HALL : LAMP, I: 5 * level(S, b), r: 10, soft: 8, zone: 0, hard: 0.6, leaf: hall ? 0.6 : 0.9, wrap: 0.3 });
  }
}
