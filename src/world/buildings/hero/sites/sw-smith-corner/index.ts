// 252–264 South Bridge Road and 2–4 Smith Street, Chinatown: the corner terrace at the Smith Street turn.
import { at, defineHero } from '../../api';
import type { HeroFinish } from '../../reflections';
import type { HeroBuilding } from '../../api';
import { casement, course, pipe, room } from './facade';
import { FIT, WALK, walkway } from './ground';
import { ALL, art, CLAY_TILE, CLAY_TILE_DARK, CORRUGATED, hash, joinery, lamp, lime, M, mixHex, mute, NIGHT, paint, Pen, plaster, ROW, S, shadeHex, TERRACOTTA } from './kit';
import type { HeroSurface, Hex, Vec2 } from './kit';
import { acUnit, cctv, meter, plate } from './props';
import { SMITH, UNITS, wallOf } from './units';
import type { Unit } from './units';

const IDS = ['w172769031', 'w172769033', 'w172769035', 'w172769037', 'w172769055', 'w172769057', 'w172769061', 'w172768818', 'w172769277'];

/** Height of the block behind the pitched roof. */
const rearOf = (u: Unit) => (u.no === 252 ? 7.6 : u.no === 264 ? 6.2 : 6.6 + (u.no % 3) * 0.4);
const pitchOf = (u: Unit) => (u.tier ? 0.42 : (u.roof[1] - u.roof[0]) / (u.roof[2] / 2));
const flank = (c: Hex, lod: number, wear = 0.45): HeroSurface => (lod ? plaster(c) : { ...lime(c, wear, 0.85), age: 0.45 });
/** Depth of the lower skirt and height of the riser on two-tier roofs. */
const SKIRT = 2.0, RISE = 1.0;

/** Roofline from the street to the back eave, in (depth behind the front, h). */
function line(u: Unit): Vec2[] {
  const [t, r, sp] = u.roof;
  if (!u.tier) return [[0, t], [sp / 2, r], [sp, t]];
  const h = t + SKIRT * pitchOf(u);
  return [[0, t], [SKIRT, h], [SKIRT, h + RISE], [5.6, r], [sp, t + 0.5]];
}
const heightAt = (u: Unit, x: number) => {
  const L = line(u);
  for (let i = 1; i < L.length; i++) if (x <= L[i][0] && L[i][0] > L[i - 1][0]) return L[i - 1][1] + ((L[i][1] - L[i - 1][1]) * (x - L[i - 1][0])) / (L[i][0] - L[i - 1][0]);
  return rearOf(u);
};

/** Gable outline in (d, h). */
function outline(u: Unit, lo: number): Vec2[] {
  const [, , sp, D] = u.roof, o: Vec2[] = [[0, lo], ...line(u).map(([x, h]) => [-x, h] as Vec2)];
  if (D > sp) o.push([-sp, rearOf(u)], [-D, rearOf(u)], [-D, lo]); else o.push([-sp, lo]);
  return o;
}

function roof(k: Pen, u: Unit, i: number) {
  const W = k.w, [t, r, sp] = u.roof, e = u.eave, p = pitchOf(u), te = t - e * p;
  const base = i % 3 === 1 ? CLAY_TILE_DARK : CLAY_TILE;
  const tile: HeroSurface = { ...base, fill: 0.15, tint: mixHex(base.tint!, '#a86a50', Math.round(hash(i, 5) * 4) / 10), rough: 0.82 + (i % 3) * 0.05 };
  const f = e ? 0 : 0.25;
  k.use(tile);
  const slope = (h0: number, d0: number, h1: number, d1: number) => {
    if (d0 > d1) k.m.quad(k.p(0, h0, d0), k.p(W, h0, d0), k.p(W, h1, d1), k.p(0, h1, d1), [u.s0, 0]);
    else k.m.quad(k.p(W, h0, d0), k.p(0, h0, d0), k.p(0, h1, d1), k.p(W, h1, d1), [u.s0, 0]);
  };
  if (u.tier) {
    const [, A, B, C, E] = line(u), q = (C[1] - B[1]) / (C[0] - B[0]), o = 0.45, ue = B[1] - o * q;
    slope(te, e, A[1], -SKIRT); slope(ue, o - SKIRT, C[1], -C[0]); slope(E[1], -sp, C[1], -C[0]);
    k.use({ ...plaster('#a4443e', 0.3), fill: 0.25 }); k.rect(0, A[1] - 0.05, W, B[1], -SKIRT);
    if (k.lod < 2) {
      k.use(M.soffitWood); k.q([0, ue - 0.08, o - SKIRT], [W, ue - 0.08, o - SKIRT], [W, B[1] - 0.08, -SKIRT], [0, B[1] - 0.08, -SKIRT], [0, -1, 0]);
      k.use(paint('#5e5a58', { wear: 0.35 })); k.box(0, ue - 0.14, o - SKIRT - 0.05, W, ue + 0.02, o - SKIRT + 0.08, 49);
    }
    if (!k.lod) { k.use(lime('#a8a094', 0.5)); k.mould(0, W, [[-C[0] + 0.16, r - 0.1], [-C[0] + 0.1, r + 0.14], [-C[0] - 0.1, r + 0.14], [-C[0] - 0.16, r - 0.1]], false); }
  } else {
    slope(e ? te : t + f * p, e ? e : -f, r, -sp / 2); slope(t, -sp, r, -sp / 2);
  }
  if (u.jack && k.lod < 2) {
    // raised clerestory astride the ridge
    const a = 0.9, b = W - 0.9, c = -sp / 2, h = r + 0.55, hw = 1.0;
    k.use(plaster(u.jack, 0.4)); k.box(a, r - 0.5, c - hw, b, h, c + hw, 15);
    if (!k.lod) { k.use(art('louvre', { tint: shadeHex(u.jack, 0.7) })); k.tiles(a + 0.2, r + 0.02, b - 0.2, h - 0.1, c + hw + 0.01, 0.6); }
    k.use(tile);
    k.m.quad(k.p(a - 0.25, h - 0.12, c + hw + 0.3), k.p(b + 0.25, h - 0.12, c + hw + 0.3), k.p(b + 0.25, h + 0.5, c), k.p(a - 0.25, h + 0.5, c));
    k.m.quad(k.p(b + 0.25, h - 0.12, c - hw - 0.3), k.p(a - 0.25, h - 0.12, c - hw - 0.3), k.p(a - 0.25, h + 0.5, c), k.p(b + 0.25, h + 0.5, c));
    k.use(plaster(u.jack, 0.4));
    for (const [x, dir] of [[a, -1], [b, 1]] as const) k.profile([[c + hw, h], [c, h + 0.48], [c - hw, h]], x, dir);
  } else if (!k.lod && !u.tier) { k.use(lime('#a8a094', 0.5)); k.mould(0, W, [[-sp / 2 + 0.16, r - 0.1], [-sp / 2 + 0.1, r + 0.14], [-sp / 2 - 0.1, r + 0.14], [-sp / 2 - 0.16, r - 0.1]], false); }
  if (!e || k.lod > 1) return;
  k.use(M.soffitWood); k.q([0, te - 0.1, e], [W, te - 0.1, e], [W, t - 0.1, 0], [0, t - 0.1, 0], [0, -1, 0]);
  if (k.lod) return;
  for (let x = 0.35; x < W; x += 0.6) k.mould(x - 0.04, x + 0.04, [[0, t - 0.2], [e - 0.05, te - 0.2], [e - 0.05, te - 0.1], [0, t - 0.1]]);
  for (const [x, dir] of [[0.01, -1], [W - 0.01, 1]] as const) k.profile([[0, t - 0.12], [e, te - 0.12], [e, te], [0, t]], x, dir);
  const tones = [0.8, 0.9, 1.0].map((v) => ({ ...tile, tint: shadeHex(tile.tint!, v) }));
  for (let x = 0.02, n = 0; x < W - 0.25; x += 0.3, n++) { k.use(tones[Math.floor(hash(i, n, 7) * 3)]); k.mould(x, x + 0.26, [[e - 0.1, te - 0.02], [e + 0.04, te - 0.04], [e + 0.04, te + 0.06], [e - 0.3, te + 0.3 * p]], false); }
  k.use(paint('#6e6a66', { wear: 0.35, rough: 0.65 }));
  k.mould(0.03, W - 0.03, [[e - 0.05, te - 0.18], [e + 0.08, te - 0.18], [e + 0.13, te - 0.11], [e + 0.13, te - 0.02], [e - 0.05, te - 0.02]]);
}

/** Party walls, rear block and a little rooftop plant. */
function body(k: Pen, u: Unit, row: Unit[], i: number) {
  const W = k.w, [t, , sp, D] = u.roof, rr = rearOf(u);
  for (const [s, dir] of [[0, -1], [W, 1]] as const) {
    const nb = row[i + dir];
    if (!nb) continue;
    const lo = Math.min(nb.roof[0], nb.roof[3] > nb.roof[2] ? rearOf(nb) : nb.roof[0]) - 0.4;
    k.use(flank(u.side, k.lod));
    if (D > nb.roof[3]) k.profile(outline(u, -0.5), s, dir); else k.profile(outline(u, lo), s, dir);
    if (!k.lod && u.shop.head !== nb.shop.head) { k.use({ ...plaster(u.shop.pier, 0.3), indoor: 0.2 }); k.side(s, Math.min(u.shop.head, nb.shop.head), Math.max(u.shop.head, nb.shop.head) + 0.2, -Math.max(u.shop.way, nb.shop.way), 0, dir > 0 ? -1 : 1); }
    if (!k.lod && dir > 0 && Math.abs(nb.roof[0] - t) < 1 && !u.eave && !nb.eave) {
      k.use(lime('#b4aea4', 0.5, 1));
      const a: Vec2 = [-0.25, t + 0.3], b: Vec2 = [-sp / 2, u.roof[1] + 0.3], c: Vec2 = [-sp, t + 0.3];
      for (const [p, q] of [[a, b], [b, c]]) {
        k.q([s - 0.12, p[1], p[0]], [s + 0.12, p[1], p[0]], [s + 0.12, q[1], q[0]], [s - 0.12, q[1], q[0]], [0, 1, 0]);
        k.q([s - 0.12, p[1] - 0.8, p[0]], [s - 0.12, q[1] - 0.8, q[0]], [s - 0.12, q[1], q[0]], [s - 0.12, p[1], p[0]], [-1, 0, 0]);
        k.q([s + 0.12, p[1] - 0.8, p[0]], [s + 0.12, q[1] - 0.8, q[0]], [s + 0.12, q[1], q[0]], [s + 0.12, p[1], p[0]], [1, 0, 0]);
      }
    }
  }
  const rc = flank(u.no === 252 ? u.side : mixHex(u.side, '#b8b4aa', 0.6), k.lod, 0.55);
  k.use(rc);
  if (D <= sp) { k.back(0, -0.5, W, t, -sp); return; }
  k.back(0, rr, W, t, -sp); k.back(0, -0.5, W, rr, -D);
  k.use(i % 4 === 2 ? CORRUGATED : M.deck); k.flat(0, W, -D, -sp, rr);
  if (k.lod) return;
  k.use(M.ac); k.box(1.0, rr, -sp - 2.6, 2.0, rr + 0.8, -sp - 2.0, 31); k.box(2.3, rr, -sp - 2.6, 3.3, rr + 0.8, -sp - 2.0, 31);
  if (D < 20) return;
  if (i % 3 === 2) { k.use(M.steel); k.cyl(W - 1.3, -17, 0.7, rr + 0.3, rr + 1.8, 10); k.use(M.concrete); k.box(W - 2.0, rr, -17.7, W - 0.6, rr + 0.3, -16.3, 31); }
  else if (i % 3 === 0 && u.no !== 252) { k.use(rc); k.box(1.5, rr, -19, 3.8, rr + 2.2, -16.5, 31); }
  // plain back-lane face
  const B = k.sub(W, -D, 0, -D);
  B.use(joinery('#3e3a38', { wear: 0.45 })); B.rect(0.7, 0, 1.8, 2.2, 0.02);
  B.use(M.darkGlass); B.rect(2.6, 5.0, 3.8, 6.0, 0.02);
  acUnit(B, 3.0, 3.4); if (u.no === 252) { acUnit(B, 1.6, 3.4); acUnit(B, 4.4, 3.4); }
}

/** Frame on an exposed end wall. Left ends run from the rear to the street, right ends from the street back. */
const endFrame = (k: Pen, u: Unit, right: boolean) => (right ? k.sub(k.w, 0, k.w, -u.roof[3]) : k.sub(0, -u.roof[3], 0, 0));

function endWall(F: Pen, u: Unit, right: boolean, wall: HeroSurface, cuts: number[][] = []) {
  const [t, , sp, D] = u.roof, w = u.shop.way, y = u.base;
  const [l0, l1] = right ? [w, D] : [0, D - w], [f0, f1] = right ? [0, sp] : [D - sp, D];
  F.use(wall);
  F.wall(l0, -0.5, l1, y, cuts);
  F.wall(f0, y, f1, t, cuts);
  if (D > sp) F.wall(right ? sp : 0, y, right ? D : D - sp, rearOf(u), cuts);
  const L = line(u).map(([x, h]) => [right ? x : D - x, h] as Vec2);
  F.shape(u.tier ? [...L, [sp, t]] : L);
}

function coping(F: Pen, u: Unit, right: boolean, surf: HeroSurface) {
  const [, , sp, D] = u.roof, L = line(u).map(([x, h]) => [right ? x : D - x, h] as Vec2);
  F.use(surf);
  for (let i = 1; i < L.length; i++) {
    const [a, b] = L[i - 1][0] < L[i][0] ? [L[i - 1], L[i]] : [L[i], L[i - 1]];
    if (b[0] - a[0] > 0.1) F.slab([[a[0], a[1] - 0.1], [b[0], b[1] - 0.1], [b[0], b[1] + 0.14], [a[0], a[1] + 0.14]], -0.25, 0.05, true);
  }
  if (D > sp) F.box(right ? sp : 0, rearOf(u) - 0.1, -0.25, right ? D : D - sp, rearOf(u) + 0.1, 0.05, ALL);
}

function door(F: Pen, o: number[], wall: HeroSurface, col: Hex) {
  const [a, y0, b, y1] = o;
  F.use(wall); F.reveal(a, y0, b, y1, -0.18, 0);
  F.use(joinery(col, { wear: 0.3 })); F.rect(a, y0, b, y1, -0.18);
  F.panel(a + 0.15, y0 + 0.2, b - 0.15, y0 + 1.0, -0.18, -0.15); F.panel(a + 0.15, y0 + 1.2, b - 0.15, y1 - 0.15, -0.18, -0.15);
  F.use(M.concrete); F.box(a - 0.15, -0.3, -0.18, b + 0.15, y0, 0.3, 29);
}

function wallLamp(F: Pen, x: number, h: number, power = 0.5) {
  F.use(M.iron); F.box(x - 0.1, h, 0, x + 0.1, h + 0.14, 0.28, ALL); F.use(lamp('#ffc890', 1.2)); F.flat(x - 0.08, x + 0.08, 0.1, 0.26, h - 0.01, true);
  F.light(x, h - 0.3, 0.6, '#ffc890', power, 5, { dir: [0, -1, 0], cone: 1.1, spill: false });
}

/** The Temple Street flank of no. 252, with its street-opera mural. */
function templeFlank(k: Pen, u: Unit) {
  const F = endFrame(k, u, true), wall = flank(u.side, k.lod, 0.4), D = u.roof[3];
  const w1 = [3.9, 5.3, 5.0, 6.6], w2 = [15.6, 5.5, 16.6, 6.7], dr = [19.3, 0.35, 20.4, 2.75], w3 = [22.4, 1.4, 23.6, 2.7];
  endWall(F, u, true, wall, k.lod ? [] : [w1, w2, dr, w3]);
  const mur: HeroSurface = art('mural', { rough: 0.9, wear: 0.1, glow: 0.08, glowColor: '#ffe8d0' });
  if (k.lod === 2) { F.use(S('plaster', '#6a6a58')); F.rect(8, 0.2, 17, 4.2, 0.03); return; }
  F.use(mur); F.pic([[0, 0], [12, 0], [12, 3.5], [10.6, 4.3], [6.6, 5.2], [2.6, 4.4], [0, 3.4]].map(([x, y]) => [6.4 + x, 0.1 + y] as Vec2), 0.012);
  const pil = flank(shadeHex(u.side, 1.04), k.lod, 0.4);
  F.use(pil);
  for (const x of [2.2, 5.9, 14.6, 18.5, D - 0.45]) F.box(x, x === 14.6 ? 5.3 : -0.4, 0, x + 0.45, Math.min(heightAt(u, x), heightAt(u, x + 0.45)), 0.07, 29);
  if (k.lod) { F.use(M.darkGlass); for (const o of [w1, w2, dr, w3]) F.rect(o[0], o[1], o[2], o[3], 0.02); return; }
  coping(F, u, true, pil);
  const c = { col: '#8a4044', leaves: 2, rows: 2, recess: 0.18, trim: '#8a4044' };
  casement(F, w1, c, wall, room(2521, 0.3, 'cafe'));
  casement(F, w2, c, wall, room(2522, 0));
  casement(F, w3, { ...c, rows: 1 }, wall, room(2523, 0));
  F.use(paint('#8a4044')); for (let x = w3[0] + 0.15; x < w3[2] - 0.1; x += 0.15) F.box(x - 0.015, w3[1], 0, x + 0.015, w3[3], 0.03, 13);
  // MOZmoji entrance on two steps
  door(F, dr, wall, '#d4d4d0');
  F.use(M.concrete); F.box(dr[0] - 0.3, -0.3, 0, dr[2] + 0.3, 0.17, 0.6, 29);
  plate(F, 19.15, 3.05, 20.55, 3.45, 0, 'moz', '#000000', 0.5, 0);
  F.use(paint('#e8e8e4', { glow: 0.4, glowColor: '#fff4e8' })); F.box(20.9, 2.3, 0.05, 20.96, 2.7, 0.55, ALL);
  wallLamp(F, 19.85, 3.7, 0.45);
  plate(F, 3.0, 0.9, 3.4, 2.0, 0, 'heritage', '#000000', 0.15, 0);
  plate(F, 3.0, 2.95, 4.0, 3.2, 0, 'temple', '#000000', 0.1, 0);
  // conduit and horn speakers
  F.use(paint('#7a8088', { wear: 0.3 })); F.pipe([[2.7, 3.35, 0.04], [5.2, 3.35, 0.04], [5.2, 5.1, 0.04]], 0.025, 5);
  F.use(paint('#c8c8c4', { wear: 0.3 }));
  for (const [x, y] of [[5.5, 5.0], [17.9, 3.9]]) { F.tube([x, y, 0], [x, y, 0.2], 0.03, 5); F.tube([x, y, 0.2], [x - 0.15, y - 0.08, 0.5], 0.05, 10, 0.17); }
  cctv(F, 2.9, 4.4);
  // two small floods washing the mural
  for (const x of [9.5, 15]) F.light(x, 6.2, 2.2, '#ffd8b0', 0.45, 8, { dir: [0, -1, -0.6], cone: 0.9, spill: false });
}

/** Walls left open where no. 266 drops out in races, and the lane side of no. 4. */
function openEnd(k: Pen, u: Unit, right: boolean) {
  const F = endFrame(k, u, right), wall = flank(u.side, k.lod), D = u.roof[3];
  const wins: number[][] = u.no === 264 ? [[2.0, 4.4, 3.1, 5.7], [6.5, 4.6, 7.7, 6.2], [10.0, 4.6, 11.2, 6.2]]
    : u.no === 2 ? [[3.4, 4.4, 4.6, 6.0], [7.0, 4.4, 8.2, 6.0]] : [[4.5, 5.0, 5.6, 6.5], [4.5, 8.3, 5.6, 9.8]];
  const dr = u.no === 264 ? [1.8, 0.15, 3.0, 2.5] : u.no === 2 ? [7.0, 0.15, 8.2, 2.5] : [2.0, 0.15, 3.1, 2.4];
  endWall(F, u, right, wall, k.lod ? [] : [...wins, dr]);
  if (k.lod) { if (k.lod === 1) { F.use(M.darkGlass); for (const o of [...wins, dr]) F.rect(o[0], o[1], o[2], o[3], 0.02); } return; }
  const trim = plaster(shadeHex(u.side, 0.93), 0.45);
  coping(F, u, right, trim);
  course(F, 0, D, u.base + 0.15, 0.08, 0.15, trim);
  if (u.no === 4) course(F, 0, D, 7.3, 0.08, 0.15, trim);
  wins.forEach((o, i) => casement(F, o, { col: u.no === 2 ? '#dcdcd8' : '#7e4448', leaves: 2, rows: 3, recess: 0.16 }, wall, room(u.no * 11 + i, i === 1 && u.no !== 4 ? 0.35 : 0)));
  door(F, dr, wall, '#4a3a34');
  wallLamp(F, (dr[0] + dr[2]) / 2, 2.75);
  const [l0, l1] = right ? [u.shop.way, D] : [0, D - u.shop.way];
  F.use(S('concrete', '#8a857c', { wear: 0.7 })); F.box(l0, -0.4, 0, dr[0] - 0.15, 0.4, 0.04, 29); F.box(dr[2] + 0.15, -0.4, 0, l1, 0.4, 0.04, 29);
  pipe(F, u.no === 264 ? 4.9 : right ? 9.6 : 0.8, 0, u.no === 264 ? 7.3 : u.roof[0], '#9a9a96');
  if (u.no === 264) { acUnit(F, 9.0, 3.6); meter(F, 6.0, 1.3, 2.9); cctv(F, l1 - 0.5, 2.7); }
  else if (u.no === 2) { acUnit(F, 5.8, 3.5); meter(F, 4.2, 1.3, 2.9); }
  else acUnit(F, 4.0, 3.6);
}

function distant(k: Pen, u: Unit) {
  const W = k.w, sh = u.shop, win = { room: sh.room, lit: 0.8 * NIGHT * sh.power, kelvin: sh.kelvin, depth: 7, seed: u.no };
  if (k.lod === 1) {
    const way = -sh.way;
    k.use({ ...TERRACOTTA, tint: mixHex(TERRACOTTA.tint!, sh.floor, 0.5) }); k.flat(0, W, way, 0, WALK);
    k.use(wallOf(u, 1)); k.box(0, sh.head, -0.4, W, u.base, 0, 33);
    k.use(plaster(sh.ceil)); k.flat(0, W, way, -0.4, sh.head, true);
    k.use(plaster(sh.pier)); k.box(0, 0, -0.45, 0.3, sh.head, 0, 13); k.box(W - 0.3, 0, -0.45, W, sh.head, 0, 13);
    k.pane(0, 0, W, sh.head, way, { ...win, bars: [4, 1] });
    u.front(k, u, wallOf(u, 1));
    return;
  }
  k.pane(0, 0, W, u.base, 0, { ...win, frame: [0.15, 0.05], frameColor: mute(sh.pier) });
  const top = Math.max(u.top, u.peak - 0.3);
  k.pane(0, u.base, W, top, 0, { room: 'home', lit: 0.5, litShare: u.no === 262 || u.no === 252 ? 0.5 : 0, kelvin: 3000, cell: [W / 2, top - u.base], frame: [0.4, 0.3], frameColor: mixHex(mute(u.wall), u.win, 0.12), seed: u.no });
  if (u.no === 254) { k.use(S('panel', '#d8a040', { glow: 0.15 })); k.rect(0.45, 3.0, W - 0.45, 4.3, 0.05); }
  if (u.no === 252) { k.use(S('panel', '#c8d0c8', { glow: 0.5 })); k.rect(0.35, 2.95, W - 0.35, 3.55, 0.05); }
  if (u.no === 4) { k.use(S('panel', '#2e3a5a', { glow: 0.3 })); k.rect(0, 2.95, W, 3.75, 0.05); }
}

const FINISH: HeroFinish = {
  preset: 'new',
  probes: [{ pos: at(ROW, 18, 4.05 + 1.8, 1.0), facing: ROW.n, self: true, reach: 12, near: 0.3, box: { axis: ROW.n, front: 14, back: 4, side: 24, down: 1.8, up: 30 } }],
  glass: { grime: 0.3, distort: 0.6, gain: 1.3, falloff: 0.6 },
  clear: 2.2,
  weather: 0.35,
};

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-smith-corner',
  replaces: IDS,
  relief: false,
  finish: FINISH,
  sculpt: 'sculpt.json',
  atlas: { fallback: '#a8a49c' },
  build({ lod, m, b }) {
    const R = new Pen(m, ROW, b[0]?.groundY ?? 4.05, lod);
    // Smith Street front, from no. 4 toward no. 2
    const T = R.sub(-6.4, -25.2, -6.4, -14.7);
    for (const [F, row, off] of [[R, UNITS, 0], [T, SMITH, 7]] as const) row.forEach((u, i) => {
      const k = F.sub(u.s0, 0, u.s1, 0);
      body(k, u, row, i); roof(k, u, i + off);
      if (i === 0) openEnd(k, u, false);
      if (i === row.length - 1) { if (u.no === 252) templeFlank(k, u); else openEnd(k, u, true); }
      if (lod) { distant(k, u); return; }
      walkway(k, u.shop, u.base, wallOf(u, 0), [i === 0, i === row.length - 1]);
      FIT[u.no](k, u.shop);
      u.front(k, u, wallOf(u, 0));
    });
  },
})];
