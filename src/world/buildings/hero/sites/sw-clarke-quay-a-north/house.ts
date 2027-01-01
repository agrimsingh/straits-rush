// The River House: a 19th-century Teochew mansion of three halls and two courtyards behind an open forecourt.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit, P2 } from './kit';
import { C, joinery, lamp, M, paint, relief, stone, sunk, tiles, trim, under, vary, wall, weathered, wood } from './look';
import { across, band, board, disc, flood, glass, moved, pipe, turned } from './parts';
import { AXIS, B0, B5, GD, GS, HD, HK, HLEN, HOUSE, HS, HW, JD, JS, on, REAR0, REAR1 } from './plan';
import { aframe, chair, host, table } from './props';
import { hall, mapped } from './rooms';

const c = HW / 2, R0 = c - 3.6, R1 = c + 3.6;
const STEP = 0.3, PORCH = 3.15, BAL = 4.65, EAVE = 7.15, CEAVE = 7.6, RIDGE = 10.6, REC = 1.7, BREC = 1.5;
const WARM: Hex = '#ffb070';
const LIME = wall(C.lime, 0.45), CARVE: HeroSurface = { mat: 'timber', tint: '#352e2b', wear: 0.3, rough: 0.6, bounce: 0.5 };
const SLATE: HeroSurface = { mat: 'plaster-rough', tint: '#4c4e54', wear: 0.4, rough: 0.8, bounce: 0.4 };

/** Lattice window sunk in the wall inside a projecting teak frame. */
function fretWin(k: Kit, f: HeroFrame, x: number, h0: number, ht: number, lit: number) {
  const w = 0.62, h1 = h0 + ht, J = joinery(C.teak, 0.4);
  if (k.far) { k.use(J); k.rect(f, x - w, h0, x + w, h1, 0.05); return; }
  const g = -0.18;
  k.use(sunk(LIME)); k.reveal(f, x - w, h0, x + w, h1, g, 0);
  k.pic('fret', f, x - w, h0, x + w, h1, g, lit, { tint: C.teak, glowColor: '#ffb060', sculpt: { tile: 'fret', recess: [0.18, 0.18] } });
  k.use(J);
  k.soft(f, x - w - 0.1, h0 - 0.12, 0, x + w + 0.1, h0, 0.12, 0.02); k.soft(f, x - w - 0.1, h1, 0, x + w + 0.1, h1 + 0.1, 0.1, 0.02);
  for (const s of [x - w - 0.08, x + w]) k.box(f, s, h0, 0, s + 0.08, h1, 0.06, 13);
  if (!k.near) return;
  // Raised lattice bars over the backing.
  const a = x - w + 0.14, b = x + w - 0.14, y0 = h0 + 0.14, y1 = h1 - 0.14;
  const X = (u: number) => a + ((b - a) * u) / 8, Y = (v: number) => y1 - ((y1 - y0) * v) / 10;
  const seg = (u0: number, v0: number, u1: number, v1: number) => k.bar(f, X(u0), Y(v0), X(u1), Y(v1), 0.04, g, g + 0.05);
  for (const su of [0, 1]) for (const sv of [0, 1]) {
    const U = (u: number) => (su ? 8 - u : u), V = (v: number) => (sv ? 10 - v : v);
    seg(U(2), V(0), U(2), V(2)); seg(U(2), V(2), U(0), V(2)); seg(U(3), V(0), U(3), V(3)); seg(U(3), V(3), U(0), V(3));
    seg(U(0), V(4.2), U(2.5), V(4.2));
  }
  seg(2.5, 4.2, 2.5, 5.8); seg(5.5, 4.2, 5.5, 5.8); seg(3, 3, 5, 3); seg(3, 7, 5, 7); seg(4, 3, 4, 7); seg(2.5, 5, 5.5, 5);
  k.stain(f, x - w, x + w, h0 - 0.12, Math.min(0.8, h0 - 0.2), 0, 0.7);
}
const fretHole = (x: number, h0: number, ht: number): Hole => [x - 0.62, h0, x + 0.62, h0 + ht];

/** Shaped dark plaque over a window. */
function plaque(k: Kit, f: HeroFrame, x: number, y: number, w = 1.1, m: HeroSurface = LIME) {
  if (k.far) return;
  const h = w / 2, o: P2[] = [[x - w / 2, y - h * 0.3], [x - w * 0.3, y - h / 2], [x + w * 0.3, y - h / 2], [x + w / 2, y - h * 0.3], [x + w / 2, y + h * 0.2], [x + w * 0.15, y + h * 0.3], [x, y + h * 0.55], [x - w * 0.15, y + h * 0.3], [x - w / 2, y + h * 0.2]];
  k.use({ ...CARVE, fill: m.fill }); k.slab(f, o, 0, 0.05);
  k.use({ ...relief(vary(CARVE, 1.3), 'plaque'), fill: m.fill }); k.rect(f, x - w * 0.4, y - h * 0.32, x + w * 0.4, y + h * 0.22, 0.06);
}

/** Stepped stone cantilever carrying the eave. */
function corbel(k: Kit, f: HeroFrame, s: number, h: number, reach: number, m: HeroSurface = stone('#a8a49c')) {
  if (k.far) return;
  k.use(m);
  k.box(f, s - 0.14, h - 0.28, 0, s + 0.14, h, reach, 45);
  if (!k.near) return;
  k.box(f, s - 0.12, h - 0.52, 0, s + 0.12, h - 0.28, reach * 0.65, 45);
  k.box(f, s - 0.1, h - 0.74, 0, s + 0.1, h - 0.52, reach * 0.35, 45);
  const g = across(f, s, 0, reach, 1);
  k.use(stone('#8e8a84')); k.slab(g, disc(reach * 0.5, h - 0.6, 0.1, 8), -0.24, -0.04);
}

/** Height of a concave Teochew roof slope at v (0 eave, 1 ridge). */
const slope = (v: number) => 0.45 * v + 0.55 * v * v;

/** One curved roof slope from eave (d0, h0) up to ridge (d1, h1), its ends lifting by `lift`. */
function pitch(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, h0: number, d1: number, h1: number, lift: number, m: HeroSurface, fine: boolean) {
  const nu = fine ? 10 : 2, nv = fine ? 5 : k.far ? 1 : 3, L = s1 - s0;
  const up = (u: number, v: number) => { const e = Math.max(0, 1 - (Math.min(u, 1 - u) * L) / 2.2); return lift * e * e * (0.5 + v * 0.5); };
  const at = (u: number, v: number): Vec3 => [s0 + L * u, h0 + (h1 - h0) * slope(v) + up(u, v), d0 + (d1 - d0) * v];
  k.use(m); k.grid(f, nu, nv, at, [0, 1, 0]);
  if (!fine) return at;
  // Thick eave edge with rolled tile ends.
  const n = Math.floor(L / 0.25), dir = Math.sign(d0 - d1);
  k.use(SLATE); k.grid(f, nu, 1, (u, v) => { const [s, h, d] = at(u, 0); return [s, h - 0.24 * (1 - v) + 0.02, d]; }, [f.n[0] * dir, 0, f.n[1] * dir]);
  k.use(vary(SLATE, 1.2));
  for (let i = 0; i < n; i++) { const [s, h] = at((i + 0.5) / n, 0); k.shape(f, [[s - 0.09, h - 0.1], [s + 0.09, h - 0.1], [s + 0.07, h + 0.06], [s - 0.07, h + 0.06]], d0 + dir * 0.04); }
  return at;
}

/** Ridge beam whose ends sweep up into swallowtails. */
function ridge(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, h: number, fine: boolean, art = false) {
  const ht = 0.5, t = 0.16;
  k.use(SLATE);
  if (!fine) { k.box(f, s0, h - 0.1, d - t, s1, h + ht, d + t, 31); return; }
  k.box(f, s0 + 1, h - 0.1, d - t, s1 - 1, h + ht, d + t, 19);
  if (art) k.pic('ridgeart', f, s0 + 1.1, h + 0.05, s1 - 1.1, h + ht - 0.05, d + t + 0.01, 0, { bounce: 0.5 });
  k.use(vary(SLATE, 1.2)); k.box(f, s0 + 1, h + ht, d - t - 0.05, s1 - 1, h + ht + 0.08, d + t + 0.05, 63);
  for (const dir of [-1, 1]) {
    const e = dir < 0 ? s0 + 1 : s1 - 1;
    const pts: P2[] = [[e, h - 0.1], [e + dir * 0.9, h + 0.05], [e + dir * 1.5, h + 0.5], [e + dir * 1.9, h + 1.25], [e + dir * 1.3, h + 0.8], [e + dir * 0.6, h + 0.58], [e, h + ht]];
    k.use(SLATE); k.fill(f, pts, d + 0.1); k.fill(f, pts, d - 0.1, [], true);
    k.tube(f, [[e, h + ht + 0.04, d], [e + dir * 0.6, h + 0.62, d], [e + dir * 1.3, h + 0.84, d], [e + dir * 1.9, h + 1.3, d]], 0.1, 5);
    k.tube(f, [[e + dir * 0.9, h + 0.1, d], [e + dir * 1.5, h + 0.5, d], [e + dir * 2.0, h + 0.9, d]], 0.07, 4);
    ornament(k, f, e + dir * 0.5, h + 0.6, d, 0.8);
  }
}

/** Cluster of cut-porcelain ornament on a roof corner. */
function ornament(k: Kit, f: HeroFrame, s: number, h: number, d: number, z = 1) {
  if (!k.near) return;
  const r = new Rng(Math.round(s * 50 + h * 20 + d * 10) + 500);
  const cols: Hex[] = ['#5e504c', '#525a55', '#6a6458', '#50555e', '#4a4c52'];
  for (let i = 0; i < 6; i++) {
    const q = r.range(0.07, 0.13) * z, x = s + r.range(-0.25, 0.25) * z, y = h + r.range(0, 0.4) * z;
    k.use({ mat: 'tile', tint: cols[i % 5], rough: 0.5, bounce: 0.4 }); k.lathe2(f, x, d + r.range(-0.1, 0.1), [[0.001, y - q], [q, y - q * 0.3], [q * 0.7, y + q * 0.5], [0.001, y + q * 1.3]], 6);
  }
}

/** Gable wall closing the end of a hall, following the roof curve. */
function gable(k: Kit, f: HeroFrame, s: number, dir: number, d0: number, dm: number, d1: number, h0: number, h1: number, m: HeroSurface, inset = 0.4) {
  const n = k.near ? 5 : 2, pts: Vec3[] = [];
  const H = (d: number) => { const v = d > dm ? (d0 - d) / (d0 - dm) : (d - d1) / (dm - d1); return h0 + (h1 - h0) * slope(Math.max(0, v)); };
  const a = d0 - inset, b = d1 + inset;
  pts.push(k.p(f, s, h0 - 0.6, a));
  for (let i = 0; i <= n; i++) { const d = a + ((dm - a) * i) / n; pts.push(k.p(f, s, H(d) - 0.05, d)); }
  for (let i = 1; i <= n; i++) { const d = dm + ((b - dm) * i) / n; pts.push(k.p(f, s, H(d) - 0.05, d)); }
  pts.push(k.p(f, s, h0 - 0.6, b));
  k.use(m);
  const g = across(f, s, b, a - b, dir);
  const loc = pts.map((p): P2 => [(p[0] - g.o[0]) * g.t[0] + (p[2] - g.o[1]) * g.t[1], p[1] - k.g]);
  k.fill(g, loc, 0);
}

/** A hall under a gabled roof running across the plot. */
function block(k: Kit, f: HeroFrame, d0: number, d1: number, h0: number, h1: number, front: boolean) {
  const dm = (d0 + d1) / 2, o = 0.5;
  k.use(vary(LIME, 0.97));
  k.box(f, 0, -0.3, d1, HW, h0 + 0.2, d0, front ? 15 : 14);
  gable(k, f, 0, -1, d0 + o, dm, d1 - o, h0, h1, vary(LIME, 0.97), o); gable(k, f, HW, 1, d0 + o, dm, d1 - o, h0, h1, vary(LIME, 0.97), o);
  pitch(k, f, -0.3, HW + 0.3, d0 + o, h0, dm, h1, 0.3, tiles(), false);
  pitch(k, f, -0.3, HW + 0.3, d1 - o, h0, dm, h1, 0.3, tiles('#46484e'), false);
  ridge(k, f, 0.6, HW - 0.6, dm, h1, k.near && !front);
}

/** Lower tiled roof linking two halls over a courtyard. */
function court(k: Kit, f: HeroFrame, d0: number, d1: number) {
  const h = 6.7, top = h + 1.5, dm = (d0 + d1) / 2, m = vary(LIME, 0.95);
  k.use(m); k.box(f, 0, -0.3, d1, HW, h + 0.1, d0, 12);
  gable(k, f, 0, -1, d0, dm, d1, h, top, m, 0); gable(k, f, HW, 1, d0, dm, d1, h, top, m, 0);
  pitch(k, f, -0.25, HW + 0.25, d0, h, dm, top, 0, tiles('#4e5056'), false);
  pitch(k, f, -0.25, HW + 0.25, d1, h, dm, top, 0, tiles('#44464c'), false);
  ridge(k, f, 0, HW, dm, top - 0.15, false);
}

/** The street front. */
function front(k: Kit) {
  const f = HOUSE, wings = [R0 / 2, HW - R0 / 2], lo = 0.45, hi = 4.55, lh = 1.7, hh = 1.5;
  const holes: Hole[] = [[R0, -0.3, R1, PORCH], [R0, BAL, R1, CEAVE + 0.4], ...(k.far ? [] : wings.flatMap((x) => [fretHole(x, lo, lh), fretHole(x, hi, hh)]))];
  k.use(LIME); k.face(f, 0, -0.3, HW, EAVE + 0.15, 0, holes);
  wings.forEach((x, i) => { fretWin(k, f, x, lo, lh, i ? 0.4 : 0.3); fretWin(k, f, x, hi, hh, i ? 0.25 : 0.45); plaque(k, f, x, 6.5); });
  if (!k.far) { k.use(stone('#9a968e')); for (const [a, b] of [[0, R0], [R1, HW]]) k.box(f, a, -0.3, 0, b, 0.2, 0.04, 29); }

  // Beam over the porch: polychrome frieze, white scroll band and parapet.
  if (!k.far) {
    k.pic('frieze', f, R0 + 0.05, PORCH + 0.1, R1 - 0.05, PORCH + 0.52, 0.06, 0, { tint: '#b0a898' });
    k.use(trim(C.trim)); k.box(f, R0, PORCH, 0, R1, PORCH + 0.1, 0.1, 49); k.box(f, R0, PORCH + 0.52, 0, R1, PORCH + 0.6, 0.12, 49);
    k.use(relief(trim(C.trim), 'scroll')); k.rect(f, R0, PORCH + 0.6, c, PORCH + 0.98, 0.05); k.rect(f, c, PORCH + 0.6, R1, PORCH + 0.98, 0.05);
    k.use(trim(C.trim)); k.box(f, R0, PORCH + 0.98, 0, R1, PORCH + 1.06, 0.12, 49);
    k.use(SLATE); k.box(f, R0, BAL - 0.05, -0.3, R1, BAL + 0.08, 0.06, 63);
    k.use(LIME); k.box(f, R0, BAL - 0.3, -0.25, R1, BAL, 0, 2); k.box(f, R0, PORCH, -0.3, R1, PORCH + 0.01, 0, 32);
  }

  // Porch.
  const B = moved(f, -REC), IN = under(LIME, 0.35);
  k.use(stone('#a09a90')); k.box(f, R0, -0.3, -REC, R1, STEP, 0.3, 17);
  if (!k.far) k.box(f, c - 1.6, -0.3, 0.3, c + 1.6, STEP / 2, 0.65, 29);
  k.use(under(wood('#3a2c24'), 0.3)); k.floor(f, R0, -REC, R1, 0, PORCH, true);
  k.use(IN); k.side(f, R0, -REC, 0, 0, PORCH, 1); k.side(f, R1, -REC, 0, 0, PORCH, -1);
  const door: Hole = [c - 0.8, STEP, c + 0.8, 2.6];
  if (!k.near) {
    k.use(CARVE); k.rect(B, R0, STEP, R1, PORCH);
    k.pane(B, ...door, 0.04, mapped('restaurant', 2, 0.9, 2600));
    if (!k.far) { k.use(stone()); for (const s of [-3.45, -1.95, 1.95, 3.45]) k.box(f, c + s - 0.12, STEP, -0.3, c + s + 0.12, PORCH, -0.06, 13); }
  } else {
    k.use(IN); k.wall(B, R0, STEP, R1, PORCH, 0, [door]);
    k.use(stone('#6e6a64')); k.reveal(B, ...door, -0.3, 0);
    k.soft(B, door[0] - 0.22, STEP, 0, door[0], door[3], 0.1, 0.02, 13); k.soft(B, door[2], STEP, 0, door[2] + 0.22, door[3], 0.1, 0.02, 13);
    k.soft(B, door[0] - 0.3, door[3], 0, door[2] + 0.3, door[3] + 0.22, 0.14, 0.02);
    hall(k, B, c - 2.4, c + 2.4, -0.3, 6.5, 3.6, STEP);
    // Carved panels in three registers.
    const panel = (a: number, b: number, y0: number, y1: number, t: string) => {
      k.use(under(CARVE, 0.3)); k.box(B, a, y0, 0, b, y1, 0.05, 60);
      k.use({ ...relief(CARVE, t), fill: 0.28 }); k.rect(B, a, y0, b, y1, 0.05);
    };
    for (const dir of [-1, 1]) {
      const X = (a: number, b: number): [number, number] => (dir < 0 ? [c - b, c - a] : [c + a, c + b]);
      const [a0, a1] = X(1.1, 2.22), [b0, b1] = X(2.3, 3.5);
      panel(a0, a1, 0.4, 0.92, 'carve3'); panel(a0, a1, 1.04, 2.22, 'carve2'); panel(a0, a1, 2.38, 3.0, 'carve3');
      panel(b0, b1, 0.4, 0.92, 'carve3'); panel(b0, b1, 1.04, 2.22, 'carve1'); panel(b0, b1, 2.38, 3.0, 'carve3');
      const G = across(f, dir < 0 ? R0 : R1, -REC, REC, -dir);
      k.use({ ...relief(CARVE, 'carve1'), fill: 0.3 }); k.rect(G, 0.3, 1.05, 1.4, 2.15, 0.03);
    }
    panel(c - 1.0, c + 1.0, 2.86, 3.1, 'carve3');
    // Stone columns with carved capitals.
    for (const s of [-1.95, 1.95]) {
      k.use(under(stone(), 0.25)); k.bevel(f, c + s - 0.13, STEP, -0.35, c + s + 0.13, PORCH, -0.09, 0.03, 13); k.box(f, c + s - 0.13, STEP, -0.35, c + s + 0.13, PORCH, -0.09, 2);
      k.soft(f, c + s - 0.18, STEP, -0.4, c + s + 0.18, STEP + 0.3, -0.04, 0.03, 31);
      k.box(f, c + s - 0.1, PORCH - 0.3, -REC, c + s + 0.1, PORCH, -0.35, 44);
      corbel(k, f, c + s, PORCH, 0.35);
    }
    for (const s of [R0 + 0.12, R1 - 0.12]) { k.use(under(stone(), 0.25)); k.bevel(f, s - 0.12, STEP, -0.25, s + 0.12, 2.6, 0.05, 0.03, 13); corbel(k, f, s, 2.85, 0.4); }
    k.use(lamp('#ffb870', 1.2, '#c8a070')); k.lathe2(f, c, -0.9, [[0.001, 2.68], [0.17, 2.76], [0.2, 2.92], [0.12, 3.08], [0.001, 3.12]], 10);
    k.light(k.p(f, c, 2.6, -0.8), WARM, 1.6, 6);
    for (const s of [-2.7, 2.7]) k.light(k.p(f, c + s, 2.9, -0.5), '#ffc088', 0.8, 4, [0, -1, 0], 1.2);
    host(k, f, c + 1.5, 1.0, 0.05, -0.2, '#3a2a22');
  }

  // Upper balcony.
  const U = moved(f, -BREC), IU = sunk(under(vary(LIME, 0.85), 0.1), 0.65);
  k.use(stone('#8a847c')); k.floor(f, R0, -BREC, R1, -0.25, BAL - 0.25);
  k.use(IU); k.side(f, R0, -BREC, 0, BAL - 0.25, CEAVE + 0.9, 1); k.side(f, R1, -BREC, 0, BAL - 0.25, CEAVE + 0.9, -1);
  k.use(under(wood('#3a2c24'), 0.3)); k.quadT(k.p(f, R0, CEAVE - 0.1, 0.5), k.p(f, R1, CEAVE - 0.1, 0.5), k.p(f, R1, CEAVE + 0.8, -BREC), k.p(f, R0, CEAVE + 0.8, -BREC), [0, -1, 0]);
  k.use(IU); k.rect(U, R0, BAL - 0.25, R1, CEAVE + 0.9);
  const sw = 3.6, n = 6, y0 = BAL - 0.2, y1 = 6.6;
  if (k.far) k.pane(U, c - sw / 2, y0, c + sw / 2, y1, 0.05, mapped('restaurant', 1, 0.8, 2600));
  else {
    k.use(under(wood('#4a3024'), 0.3)); k.rect(U, c - sw / 2 - 0.1, y0, c + sw / 2 + 0.1, 7.1, 0.03);
    for (let i = 0; i < n; i++) {
      const a = c - sw / 2 + (sw * i) / n, b = a + sw / n;
      k.pic('screen', U, a + 0.02, y0, b - 0.02, y1, 0.05, 0.7, { fill: 0.15, glowColor: '#ffb870' });
      if (k.near) { k.use(under(joinery('#5a3a28'), 0.3)); k.bar(U, a, y0, a, y1, 0.07, 0.03, 0.12); }
    }
    if (k.near) { k.use(under(joinery('#5a3a28'), 0.3)); k.bar(U, c + sw / 2, y0, c + sw / 2, y1, 0.07, 0.03, 0.12); k.bar(U, c - sw / 2, y1, c + sw / 2, y1, 0.1, 0.03, 0.13); }
    for (const dir of [-1, 1]) {
      const x = c + dir * 2.75, y = 4.95, r = 0.5;
      k.art('round', 0.15, { fill: 0.15, glowColor: '#ffb870' }); k.cutout(U, disc(x, y, r, k.near ? 18 : 10), 0.04, [x - r, y - r, x + r, y + r]);
      k.use(under(CARVE, 0.3)); band(k, U, x, y, r - 0.08, r + 0.2, 0, 0.16, k.near ? 18 : 10, 0, Math.PI * 2);
      plaque(k, U, x, 5.95, 0.8, IU);
    }
    // Dark posts and hanging carved brackets.
    k.use(under(wood('#2e2622'), 0.3));
    for (const dir of [-1, 1]) {
      const x = c + dir * 2.05;
      k.box(f, x - 0.13, BAL - 0.25, -0.4, x + 0.13, CEAVE, -0.14, 15);
      k.box(f, x - 0.1, CEAVE - 0.3, -BREC, x + 0.1, CEAVE, 0.9, 45);
      if (k.near) { k.use(under(wood('#5a4030'), 0.3)); k.lathe2(f, x, 0.7, [[0.001, CEAVE - 0.95], [0.1, CEAVE - 0.85], [0.14, CEAVE - 0.6], [0.12, CEAVE - 0.3]], 6); k.use(under(wood('#2e2622'), 0.3)); }
    }
    k.box(f, R0, CEAVE - 0.45, -0.38, R1, CEAVE - 0.1, -0.16, 35);
    k.pic('crest', f, c - 0.4, 6.5, c + 0.4, 7.15, -0.1, 0.25, { fill: 0.2 });
    if (k.near) {
      k.use({ ...relief(CARVE, 'carve3'), fill: 0.3 });
      for (const [a, b] of [[R0, c - 2.15], [c - 1.95, c - 0.4], [c + 0.4, c + 1.95], [c + 2.15, R1]]) k.rect(f, a, CEAVE - 1.0, b, CEAVE - 0.45, -0.25);
      k.light(k.p(f, c, 6.7, -0.7), WARM, 1.5, 6);
    }
  }
  for (const s of [0.15, HW - 0.15]) corbel(k, f, s, EAVE, 0.75);
  for (const s of [R0 - 0.1, R1 + 0.1]) corbel(k, f, s, CEAVE, 1.05);
}

/** Front hall roof: a raised centre bay between lower wings. */
function frontRoof(k: Kit) {
  const f = HOUSE, dm = -4.2, d1 = -8.6, fine = k.near;
  k.use(vary(LIME, 0.97)); k.box(f, 0, -0.3, d1, HW, EAVE + 0.2, -REC, 14);
  for (const s of [0, HW]) k.side(f, s, -REC, 0, -0.3, EAVE + 0.15, s ? 1 : -1);
  gable(k, f, 0, -1, 0.8, dm, d1 - 0.5, EAVE, RIDGE - 0.8, LIME, 0.8); gable(k, f, HW, 1, 0.8, dm, d1 - 0.5, EAVE, RIDGE - 0.8, LIME, 0.8);
  for (const [a, b] of [[-0.35, R0], [R1, HW + 0.35]]) {
    pitch(k, f, a, b, 0.8, EAVE, dm, RIDGE - 0.8, 0.35, tiles(), fine);
    k.use(under(wood('#3a2c24'), 0.25)); k.quadT(k.p(f, a, EAVE - (fine ? 0.2 : 0.05), 0.8), k.p(f, b, EAVE - (fine ? 0.2 : 0.05), 0.8), k.p(f, b, EAVE + 0.15, 0), k.p(f, a, EAVE + 0.15, 0), [0, -1, 0]);
  }
  pitch(k, f, -0.35, HW + 0.35, d1 - 0.5, EAVE, dm, RIDGE - 0.8, 0.3, tiles('#46484e'), false);
  const a = R0 - 0.8, b = R1 + 0.8;
  const at = pitch(k, f, a, b, 1.15, CEAVE, dm, RIDGE, 0.4, tiles('#50525a'), fine);
  pitch(k, f, a, b, d1 - 0.5, CEAVE - 0.2, dm, RIDGE, 0.3, tiles('#46484e'), false);
  k.use(under(wood('#3a2c24'), 0.25)); k.quadT(k.p(f, a, CEAVE - (fine ? 0.2 : 0.05), 1.15), k.p(f, b, CEAVE - (fine ? 0.2 : 0.05), 1.15), k.p(f, b, CEAVE + 0.1, 0), k.p(f, a, CEAVE + 0.1, 0), [0, -1, 0]);
  // Close the step between the two roof levels.
  gable(k, f, R0 - 0.4, -1, 1.15, dm, d1 - 0.5, CEAVE, RIDGE, SLATE, 1.2); gable(k, f, R1 + 0.4, 1, 1.15, dm, d1 - 0.5, CEAVE, RIDGE, SLATE, 1.2);
  ridge(k, f, R0 + 0.3, R1 - 0.3, dm, RIDGE, fine, true);
  if (k.far) return;
  // Decorative band partway up the centre slope.
  const [, h, d] = at(0.5, 0.4);
  k.use(SLATE); k.box(f, R0 + 0.2, h - 0.2, d - 0.8, R1 - 0.2, h + 0.6, d, 29);
  k.pic('ridgeart', f, R0 + 0.3, h + 0.12, R1 - 0.3, h + 0.54, d + 0.01, 0, { bounce: 0.5 });
  if (!fine) return;
  // Small figures along the top of the band and raised mouldings on its face.
  k.use(vary(SLATE, 1.15)); k.box(f, R0 + 0.15, h + 0.56, d - 0.8, R1 - 0.15, h + 0.66, d + 0.06, 61); k.box(f, R0 + 0.15, h, d - 0.1, R1 - 0.15, h + 0.1, d + 0.06, 49);
  for (const x of [-2.2, -1.1, 0, 1.1, 2.2]) ornament(k, f, c + x, h + 0.66, d - 0.15, 0.6);
  for (const dir of [-1, 1]) {
    const e = dir < 0 ? a : b, w = dir < 0 ? -0.35 : HW + 0.35;
    k.use(SLATE);
    k.tube(f, [[e - dir * 1.2, CEAVE + 0.1, 1.1], [e - dir * 0.4, CEAVE + 0.25, 1.15], [e + dir * 0.1, CEAVE + 0.7, 1.25]], 0.09, 5);
    k.tube(f, [[w - dir * 1.2, EAVE + 0.1, 0.75], [w - dir * 0.4, EAVE + 0.25, 0.8], [w + dir * 0.1, EAVE + 0.65, 0.9]], 0.09, 5);
    // Curled gable fin on each wing.
    const x = w - dir * 1.5;
    k.tube(f, [[x - dir * 0.9, EAVE + 0.35, -0.6], [x - dir * 0.2, EAVE + 0.5, -0.6], [x + dir * 0.1, EAVE + 0.9, -0.6], [x + dir * 0.1, EAVE + 1.4, -0.6]], 0.13, 5);
    ornament(k, f, e - dir * 0.3, CEAVE + 0.35, 0.9); ornament(k, f, w - dir * 0.3, EAVE + 0.3, 0.55); ornament(k, f, c + dir * 3.4, h + 0.6, d - 0.2, 1.1);
    // Verge along the centre slope.
    k.use(SLATE); k.tube(f, [0, 0.25, 0.5, 0.75, 1].map((v): Vec3 => { const p = at(dir < 0 ? 0.01 : 0.99, v); return [p[0], p[1] + 0.08, p[2]]; }), 0.1, 4);
  }
}

/** Side gate into the fire alley and the rear halls, in house units. */
function rest(k: Kit) {
  const f = HOUSE, jw = (JS - HS) / HK, gw = (GS - HS) / HK;
  court(k, f, -8.6, -13.5); block(k, f, -13.5, -23, 7.6, 10.8, true); court(k, f, -23, -27); block(k, f, -27, -HLEN, 7.4, 10.0, true);
  // Alleys either side.
  k.use(M.deck); k.floor(f, gw, -HLEN, jw, -1, 3.2);
  k.use(vary(LIME, 0.95)); k.rect(f, gw, -0.3, 0, EAVE, -0.05);
  // Rear front with YANG's door.
  const Rr = turned(f, HW, -HLEN, Math.PI);
  if (!k.far) {
    k.pane(Rr, c - 1.2, 0, c + 1.2, 2.8, 0.04, { ...mapped('lobby', 3, 0.6, 3000), bars: [2, 1], frameColor: '#1c1c1e' });
    board(k, Rr, c - 1.4, 3.1, c + 1.4, 3.9, 0, 'yang', '#141416', 0.8);
    for (const x of [2.5, HW - 2.5]) k.pane(Rr, x - 0.6, 5.2, x + 0.6, 6.8, 0.04, { ...glass(new Rng(x * 10), 0), bars: [2, 2], frameColor: C.teak });
  }
  // Gate.
  const G = moved(f, -0.8), gc = (HW + jw) / 2;
  k.use(LIME); k.rect(G, HW, -0.3, jw, 3.4);
  k.use(tiles()); k.sheet(G, [HW, 3.3, 0.7], [jw, 3.3, 0.7], [jw, 4.0, -0.6], [HW, 4.0, -0.6]);
  k.use(LIME); k.box(G, HW, 3.2, -1.0, jw, 3.95, -0.6, 1);
  if (!k.far) {
    k.use(relief(joinery(C.teak), 'door')); k.rect(G, gc - 0.65, 0, gc, 2.5, 0.04); k.rect(G, gc, 0, gc + 0.65, 2.5, 0.04);
    if (k.near) { k.use(stone()); for (const s of [gc - 0.8, gc + 0.65]) k.box(G, s, 0, 0, s + 0.15, 2.5, 0.12, 13); k.box(G, gc - 0.85, 2.5, 0, gc + 0.85, 2.7, 0.15, 61); }
  }
}

/** Wall wrapping the neighbour's infill and closing the mapped gap. */
function party(k: Kit) {
  const top = 8.7, W = wall('#dcd8ce', 0.5), end = -51;
  const A = on(AXIS, JS, JD), Z = on(AXIS, JS, end), S = frameOn(Z, A);
  k.use(W); k.face(S, 0, -0.3, S.len, top);
  const F = frameOn(A, B0);
  k.use(W); k.rect(F, 0, -0.3, F.len, top);
  const ring: Vec2[] = [A, B0, B5, REAR0, REAR1, on(AXIS, 0.2, end), Z];
  k.use(M.deck); k.cap(ring, top);
  const E = frameOn(REAR1, Z); k.use(W); k.rect(E, 0, -0.3, E.len, top);
  const E2 = frameOn(B5, REAR0); k.rect(E2, 0, -0.3, E2.len, top);
  if (k.far) return;
  // Coping, a string course and a downpipe break up the long wall.
  const T = trim('#e2ded4');
  k.use(T); k.box(S, 0, top - 0.1, -0.3, S.len + 0.1, top + 0.12, 0.1, 63); k.box(F, -0.1, top - 0.1, -0.3, F.len, top + 0.12, 0.1, 61);
  k.box(S, S.len - 12, 4.4, 0, S.len, 4.6, 0.08, 61);
  k.use(weathered(W, 0.4)); k.box(S, S.len - 12, -0.3, 0, S.len, 0.5, 0.05, 29);
  pipe(k, S, S.len - 1.2, 0, top - 0.1, '#d0ccc2');
  k.stain(S, S.len - 10, S.len - 1.6, top - 0.12, 1.6, 0, 0.7, 0.35);
  if (k.near) {
    // The name board stands on the return wall facing the street.
    board(k, F, 0.15, 3.0, F.len - 0.25, 3.6, 0, 'riverhouse', '#1e1c1c', 0.7);
    k.use(M.iron); k.box(S, S.len - 4.2, 1.2, 0, S.len - 3.6, 2.0, 0.15, 61);
  }
}

/** Open forecourt with YIN's tables. */
function forecourt(k: Kit) {
  const f = HOUSE, jw = JS - HS, y = 0.05, m = c * HK, w = HW * HK;
  const ring: Vec2[] = [on(AXIS, GS, GD), on(AXIS, JS, JD), on(AXIS, JS, HD - 1), on(AXIS, GS, HD - 1)];
  k.use({ mat: 'paving', tint: '#9a948a', wear: 0.4, rough: 0.85, sculpt: { tile: 'pave', scale: 1.5 }, age: 0.5 }); k.cap(ring, y);
  if (!k.near) return;
  const top = { mat: 'marble', tint: '#cfc8bc', rough: 0.4 } as HeroSurface, seat = paint('#2a2626', { rough: 0.6 }), red = paint('#7a2a28', { rough: 0.8 });
  const spots: [number, number, number][] = [[4.6, 2.4, 0.1], [10.6, 2.6, -0.2], [5.0, 4.8, 0.3], [11.4, 5.2, 0.05], [13.8, 3.4, 0.5], [3.4, 6.6, -0.3]];
  spots.forEach(([s, d, a], i) => table(k, f, s, d, y, top, seat, M.iron, { a, seed: 20 + i, set: i < 3, kind: 'slat', four: i === 3, pad: red }));
  // Low lounge seats by the side wall.
  for (const d of [1.6, 3.0]) chair(k, f, jw - 0.6, d, y, 0, paint('#8a847c', { rough: 0.9 }), M.iron, 'tub');
  aframe(k, f, 2.2, 8.2, y, 0.4);
  for (const x of [0.5, w - 0.5]) flood(k, f, x, 0.4, WARM, 0.65, 7);
  for (const x of [(R0 - 0.3) * HK, (R1 + 0.3) * HK]) flood(k, f, x, 3.4, '#ffc088', 0.5, 5);
  k.light(k.p(f, m, 3.0, 3.5), '#ffb878', 0.9, 12, [f.n[0] * 0.3, -1, f.n[1] * 0.3], 1.3, true);
  k.light(k.p(f, m, EAVE * HK + 0.5, 4), '#ffb070', 1.6, 12, [-f.n[0], 0.4, -f.n[1]], 0.9);
}

export function house(k: Kit) { k.scaled(HOUSE, HK, () => { front(k); frontRoof(k); rest(k); }); party(k); forecourt(k); k.flush(); }
