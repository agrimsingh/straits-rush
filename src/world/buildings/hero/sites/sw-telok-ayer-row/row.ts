// 110-116 Telok Ayer Street: four two-storey shophouses and the tall weathered gable wall of 110 on Cross Street.
import { shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { blob, Q, OUTB, profileWall, shift, slope } from './kit';
import type { Hole, Kit } from './kit';
import * as L from './look';

const f = L.RF, Y = 0.15, SOF = 3.7, EAVE = 7.6, RIDGE = 10.1, WAY = -2.2;

interface House { wall: Hex; trim: Hex; join: Hex; leaf: Hex; awn: Hex; art?: Hole; val: number; room: HeroRoom; up: number; kind: 'grid' | 'louvre' | 'tall' }
// south-west to north-east
const HOUSES: House[] = [
  { wall: '#d6bc62', trim: '#c8ae58', join: '#3a3634', leaf: '#3a3634', awn: '#26388a', art: L.SIGN.marukyu, val: 3, room: 'cafe', up: 0, kind: 'grid' },
  { wall: '#dedcd6', trim: '#2c3a5c', join: '#e2e0da', leaf: '#2c3a5c', awn: '#3c3330', val: 2, room: 'shop', up: 0, kind: 'louvre' },
  { wall: '#e4e2dc', trim: '#2c3a5c', join: '#e6e2d8', leaf: '#d8d0c0', awn: '#c04a58', art: L.SIGN.mugung, val: 1, room: 'restaurant', up: 0.3, kind: 'tall' },
  { wall: '#3a3c40', trim: '#2e3034', join: '#c8c8c4', leaf: '#2a3e8a', awn: '#262628', val: 0, room: 'restaurant', up: 0.4, kind: 'tall' },
];
// Night photos of the row: upper walls near 0.65 of the shopfronts' luma and about a third of upper windows lit.
const wallOf = (c: Hex) => L.lit(L.plaster(c), 0.06, 3.2, 4);
const trimOf = (c: Hex) => L.lit(L.paint(c, { mat: 'plaster', detail: 0.3 }), 0.05, 3.2, 4);

/** One louvred leaf standing in its own frame. */
function leaf(k: Kit, g: HeroFrame, y0: number, w: number, h: number, s: HeroSurface) {
  k.use(s);
  k.bar(g, 0.04, y0, 0.04, y0 + h, 0.08, -0.03, 0.03); k.bar(g, w - 0.04, y0, w - 0.04, y0 + h, 0.08, -0.03, 0.03);
  for (const y of [0.05, h / 2, h - 0.05]) k.bar(g, 0, y0 + y, w, y0 + y, 0.1, -0.03, 0.03);
  for (let y = 0.14; y < h - 0.1; y += 0.09) k.quad(k.p(g, 0.06, y0 + y, 0.025), k.p(g, w - 0.06, y0 + y, 0.025), k.p(g, w - 0.06, y0 + y + 0.09, -0.02), k.p(g, 0.06, y0 + y + 0.09, -0.02));
  k.quad(k.p(g, w, y0, -0.025), k.p(g, 0, y0, -0.025), k.p(g, 0, y0 + h, -0.025), k.p(g, w, y0 + h, -0.025));
}
/** Leaf hinged at (s, h) and swung out by `ang` radians; dir 1 lies toward +s when shut. */
function swing(k: Kit, s: number, h: number, dir: 1 | -1, ang: number, w: number, ht: number, sf: HeroSurface) {
  const c = Math.cos(ang) * dir, o = Math.sin(ang), t: [number, number] = [f.t[0] * c + f.n[0] * o, f.t[1] * c + f.n[1] * o];
  const [x, , z] = k.p(f, s, 0, 0.05);
  leaf(k, { o: [x, z], t, n: [-t[1], t[0]], len: w }, h, w, ht, sf);
}

function opening(k: Kit, H: House, [a, y0, b, y1]: Hole, seed: number, l: number) {
  const d = -0.28, J = L.paint(H.join, { rough: 0.5 }), c = (a + b) / 2;
  k.use(L.plaster(shadeHex(H.wall, 0.85))).reveal(f, a, y0, b, y1, d, 0);
  const tall = H.kind === 'tall', mid = tall ? y0 + 1.05 : y0;
  k.pane(f, a, mid, b, y1, d, L.win('home', seed, l, { blind: l ? 0.2 : 0.5 }));
  k.use(trimOf(H.trim));
  const t = H.kind === 'louvre' ? 0.16 : 0.1;
  k.box(f, a - t, y0 - t, 0, a, y1 + t, 0.07, 13); k.box(f, b, y0 - t, 0, b + t, y1 + t, 0.07, 13);
  k.ledge(f, a - t - 0.05, y1, 0, b + t + 0.05, y1 + t + 0.04, 0.12);
  k.ledge(f, a - t - 0.05, y0 - t - 0.04, 0, b + t + 0.05, y0, 0.16);
  k.use(J);
  k.bar(f, a + 0.04, y0, a + 0.04, y1, 0.08, d, d + 0.08); k.bar(f, b - 0.04, y0, b - 0.04, y1, 0.08, d, d + 0.08);
  k.bar(f, a, y1 - 0.04, b, y1 - 0.04, 0.08, d, d + 0.08); k.bar(f, a, mid + 0.04, b, mid + 0.04, 0.08, d, d + 0.08);
  const lf = L.paint(H.leaf, { rough: 0.55 }), w = (b - a) / 2;
  if (tall) {
    k.bar(f, c, y0, c, y1, 0.08, d, d + 0.08); k.bar(f, a, (mid + y1) / 2, b, (mid + y1) / 2, 0.05, d, d + 0.06);
    k.box(f, a, y0, d, b, mid, d + 0.05, 1);
    if (H.val === 0) { k.use(L.paint('#a8aaa8')); for (let x = a + 0.15; x < b - 0.1; x += 0.16) k.bar(f, x, y0 + 0.1, x, mid - 0.1, 0.07, d + 0.05, d + 0.1); }
    else { k.use(L.paint(H.trim)); for (const x of [a + w / 2, b - w / 2]) k.box(f, x - w / 2 + 0.12, y0 + 0.15, d + 0.05, x + w / 2 - 0.12, mid - 0.12, d + 0.09); }
    swing(k, a - t, mid, 1, 2.6, w * 0.75, y1 - mid, lf); swing(k, b + t, mid, -1, 2.6, w * 0.75, y1 - mid, lf);
  } else if (H.kind === 'louvre') {
    for (const x of [a, c]) shut(k, x, y0, w, y1 - y0, J, lf);
  } else {
    for (let i = 1; i < 3; i++) { const x = a + ((b - a) * i) / 3; k.bar(f, x, y0, x, y1, 0.1, d, d + 0.1); }
    for (let i = 0; i < 3; i++) { const x = a + ((b - a) * (i + 0.5)) / 3; k.bar(f, x, y0, x, y1, 0.04, d, d + 0.05); }
    for (const y of [0.33, 0.66]) k.bar(f, a, y0 + (y1 - y0) * y, b, y0 + (y1 - y0) * y, 0.04, d, d + 0.05);
  }
}
/** Shut louvred leaf with a light frame. */
function shut(k: Kit, x: number, y: number, w: number, h: number, J: HeroSurface, lf: HeroSurface) {
  const g = shift(f, x, -0.12);
  k.use(lf);
  for (let v = 0.1; v < h - 0.1; v += 0.09) k.quad(k.p(g, 0.06, y + v, 0.02), k.p(g, w - 0.06, y + v, 0.02), k.p(g, w - 0.06, y + v + 0.09, -0.03), k.p(g, 0.06, y + v + 0.09, -0.03));
  k.use(J);
  k.bar(g, 0.04, y, 0.04, y + h, 0.08, -0.04, 0.04); k.bar(g, w - 0.04, y, w - 0.04, y + h, 0.08, -0.04, 0.04);
  for (const v of [0.05, h / 2, h - 0.05]) k.bar(g, 0, y + v, w, y + v, 0.1, -0.04, 0.04);
}

function awning(k: Kit, H: House, a: number, b: number) {
  const h0 = SOF - 0.05, h1 = 2.95, o = 1.9, v = 0.4;
  const cloth: HeroSurface = { mat: 'fabric', tint: H.awn, rough: 0.9, detail: 0.3, bounce: 0.5, glow: 0.08, glowColor: '#ffe0c0' };
  const under: HeroSurface = { ...cloth, tint: shadeHex(H.awn, 0.8), glow: 0.16, glowColor: L.WARM };
  const P = (s: number, t: number) => k.p(f, s, h0 + (h1 - h0) * t, o * t);
  if (H.art) k.use(L.art('signs', 0.45, { tint: H.awn, bounce: 0.5 })).uvq(P(a, 1), P(b, 1), P(b, 0), P(a, 0), H.art);
  else k.use(cloth).quad(P(a, 1), P(b, 1), P(b, 0), P(a, 0));
  k.use(under).quad(P(a, 0), P(b, 0), P(b, 1), P(a, 1));
  k.quad(k.p(f, b, h1 - v, o), k.p(f, a, h1 - v, o), k.p(f, a, h1, o), k.p(f, b, h1, o));
  k.use(L.art('signs', 0.6, { tint: H.awn })).cell(f, a, h1 - v, b, h1, o, L.SIGN.valance(H.val));
  if (!k.near) return;
  k.use(L.IRON);
  for (const x of [a + 0.1, b - 0.1]) k.rod(k.p(f, x, 2.7, 0), k.p(f, x, h1 - 0.04, o - 0.05), 0.025, 4);
}

function house(k: Kit, H: House, i: number) {
  const a = L.BAYS[i], b = L.BAYS[i + 1], w = b - a, c = (a + b) / 2, D = L.DEPTH[i];
  const shop = L.win(H.room, 110 + i * 7, [0.9, 0.6, 0.85, 0.7][i], { see: 0.8, kelvin: [3400, 4000, 3000, 2700][i] });
  // roof
  k.use({ ...L.CLAY, tint: ['#8e5442', '#9a5e48', '#a06048', '#8a5244'][i] });
  slope(k, f, a, b, 0.6, EAVE - 0.23, -6.4, RIDGE); slope(k, f, a, b, -12.8, EAVE, -6.4, RIDGE);
  slope(k, f, a, b, -D, 7.0, -12.8, 7.5);
  k.use(L.WOOD).quad(k.p(f, a, EAVE - 0.12, 0), k.p(f, b, EAVE - 0.12, 0), k.p(f, b, EAVE - 0.35, 0.6), k.p(f, a, EAVE - 0.35, 0.6));
  k.rect(f, a, EAVE - 0.35, b, EAVE - 0.23, 0.6);
  // party and rear walls
  const plain = L.plaster('#c8c4bc', { age: 0.5 });
  const prof: [number, number][] = [[0, EAVE + 0.4], [6.4, RIDGE + 0.4], [12.8, EAVE + 0.4], [13.2, EAVE], [D, EAVE]];
  k.use(plain).rect({ o: Q(f, b, -D), t: [-f.t[0], -f.t[1]], n: [-f.n[0], -f.n[1]], len: w }, 0, -1, w, EAVE, 0);
  const rev = prof.map(([s, h]): [number, number] => [D - s, h]).reverse();
  if (i < 3) {
    // fin on the party wall, carried down where this house runs deeper than its neighbour
    profileWall(k, L.across(f, b, 0, 1), prof, 6.5, 0);
    profileWall(k, L.across(f, b - 0.25, -D, -1), rev, 6.5, 0);
    k.rect(L.across(f, b, 0, 1), L.DEPTH[i + 1], -1, D, 6.5, 0);
    if (k.near) for (let j = 0; j + 1 < prof.length; j++) { const [s0, h0] = prof[j], [s1, h1] = prof[j + 1]; k.quadT(k.p(f, b - 0.25, h0, -s0), k.p(f, b, h0, -s0), k.p(f, b, h1, -s1), k.p(f, b - 0.25, h1, -s1), [0, 1, 0]); }
  }
  if (i === 0) profileWall(k, L.across(f, a, -D, -1), rev, -1, 0);

  if (!k.near) {
    k.pane(f, a, 0, b, SOF, -0.5, { ...shop, frame: [0.15, 0.05], frameColor: H.trim });
    k.pane(f, a, SOF, b, EAVE, 0, L.win('home', i, H.up, { cell: [w / 2, EAVE - SOF], litShare: 0.5, frame: [0.7, 0.35], frameColor: H.wall }));
    if (!k.far) awning(k, H, a + 0.1, b - 0.1);
    return;
  }
  // ground floor
  const T = trimOf(H.trim);
  k.use(T).bevel(f, a, -1, -0.45, a + 0.25, SOF, 0); k.bevel(f, b - 0.25, -1, -0.45, b, SOF, 0);
  k.box(f, a, SOF - 0.3, -0.45, b, SOF, 0, 35);
  k.use({ mat: 'plaster', tint: '#8a847c', bounce: 0.5, glow: 0.1, glowColor: L.WARM }).flat(f, a, b, WAY, -0.45, SOF, true);
  k.use(L.plaster(shadeHex(H.wall, 0.8), { glow: 0.08, glowColor: L.WARM }));
  k.jamb(f, a + 0.25, 0, SOF, WAY, -0.45, 1); k.jamb(f, b - 0.25, 0, SOF, WAY, -0.45, -1);
  k.rect(f, a + 0.25, 3.1, b - 0.25, SOF, WAY);
  k.pane(f, a + 0.25, Y, b - 0.25, 3.1, WAY, shop);
  k.use(L.paint(i === 3 ? '#1e1e20' : '#4a3a30'));
  for (let j = 0; j <= 3; j++) k.bar(f, a + 0.3 + ((w - 0.6) * j) / 3, Y, a + 0.3 + ((w - 0.6) * j) / 3, 3.1, 0.1, WAY, WAY + 0.1);
  k.bar(f, a + 0.25, 2.6, b - 0.25, 2.6, 0.1, WAY, WAY + 0.1);
  k.use(L.LAMP).flat(f, c - 0.2, c + 0.2, -1.4, -1.0, SOF - 0.02, true);
  k.light(k.p(f, c, 3.0, -0.8), L.WARM, 0.5, 5);
  awning(k, H, a + 0.08, b - 0.08);
  // upper floor
  const ow = H.kind === 'tall' ? 0.85 : 1.15, off = w * 0.24;
  const holes: Hole[] = H.kind === 'grid' ? [[a + 0.55, 5.0, b - 0.55, 6.9]]
    : [-1, 1].map((o): Hole => [c + o * off - ow / 2, H.kind === 'tall' ? 4.3 : 4.9, c + o * off + ow / 2, 6.8]);
  k.use(wallOf(H.wall)).wall(f, a, SOF, b, EAVE, 0, holes);
  holes.forEach((o, j) => opening(k, H, o, 300 + i * 11 + j, j ? 0 : H.up));
  k.use(T);
  k.box(f, a, SOF, 0, a + 0.2, EAVE, 0.1, 13); k.box(f, b - 0.2, SOF, 0, b, EAVE, 0.1, 13);
  k.ledge(f, a, SOF, 0, b, SOF + 0.3, 0.16);
  k.mould(f, a, b, [[0, EAVE - 0.6], [0.12, EAVE - 0.55], [0.14, EAVE - 0.4], [0.25, EAVE - 0.3], [0.25, EAVE - 0.2]]);
  k.use(L.WOOD); for (let x = a + 0.3; x < b - 0.1; x += 0.5) k.rod(k.p(f, x, EAVE - 0.18, 0.2), k.p(f, x, EAVE - 0.33, 0.58), 0.05, 4);
  if (i === 0) {
    k.use(L.art('signs', 0.3)).cell(f, a + 0.6, 4.05, a + 1.5, 4.95, 0.06, L.SIGN.board);
    const g = L.across(f, b - 0.3, 0.1, 1); k.use(L.paint(H.awn)).box(g, 0, 5.2, -0.06, 1.0, 5.7, 0.06, 63);
    k.use(L.art('signs', 0.6)).cell(g, 0, 5.2, 1.0, 5.7, 0.07, L.SIGN.blade);
  }
  if (i === 2) k.use(L.paint('#c8c8c4')).rod(k.p(f, a + 0.3, SOF, 0.2), k.p(f, a + 0.3, EAVE - 0.3, 0.2), 0.06, 6);
  if (i === 3) {
    k.use(L.art('signs', 0.4)).cell(f, a + 0.4, 3.95, a + 1.4, 4.2, 0.18, L.SIGN.plate);
    k.use({ mat: 'emissive', tint: '#b02820', glow: 0.7, glowColor: '#ff4028' }); blob(k, f, b - 0.9, 2.3, -1.0, 0.25, 0.38, 0.25);
    k.use(L.IRON).rod(k.p(f, b - 0.9, 2.6, -1.0), k.p(f, b - 0.9, SOF, -1.0), 0.015, 4);
  }
  // a menu stand or planter in the five-foot way
  if (i === 1 || i === 2) { k.use(L.WOOD).box(f, a + 0.6, Y, -1.3, a + 1.15, 1.1, -1.2, 63); k.use(L.paint('#d8d0c0')).rect(f, a + 0.66, 0.5, a + 1.09, 1.04, -1.19); }
}

/** Gable wall of 110 and the covered walkway beside it. */
function gable(k: Kit) {
  const g = L.RS, D = g.len, map: Hole = [0, 0, D, 10.6];
  const prof: [number, number][] = [[0, EAVE + 0.4], [6.4, RIDGE + 0.4], [12.8, EAVE + 0.4], [13.2, EAVE], [D, EAVE]];
  const wall = L.art('gable', L.GABLE, { mat: 'plaster-rough', tint: '#d4d1ca', glowColor: '#fff0e0', weather: 0.2 });
  k.use(wall);
  if (k.far) { k.rect(g, 0, 0, D, 3.3); k.use(wall, true); profileWall(k, g, prof, 3.3, 0); }
  else profileWall(k, g, prof, 0, 0, map);
  const pale = L.plaster('#cfcbc4', { age: 0.35, glow: L.GABLE * 0.25, glowColor: '#fff0e0' });
  k.use(pale).rect(g, 0, -1, D, 0.01, -0.01);
  profileWall(k, L.across(f, f.len - 0.3, -D, -1), prof.map(([s, h]): [number, number] => [D - s, h]).reverse(), 6.5, 0);
  for (let j = 0; j + 1 < prof.length; j++) {
    const [s0, h0] = prof[j], [s1, h1] = prof[j + 1];
    k.use(pale).quadT(k.p(g, s0, h0, 0), k.p(g, s1, h1, 0), k.p(g, s1, h1, -0.3), k.p(g, s0, h0, -0.3), [0, 1, 0]);
    if (k.near) {
      k.use(L.paint('#86604f', { mat: 'plaster', glow: L.GABLE * 0.3, glowColor: '#ffe8d8' })).quad(k.p(g, s0, h0 - 0.14, 0.07), k.p(g, s1, h1 - 0.14, 0.07), k.p(g, s1, h1 + 0.03, 0.07), k.p(g, s0, h0 + 0.03, 0.07));
      k.quadT(k.p(g, s0, h0 + 0.03, 0.07), k.p(g, s1, h1 + 0.03, 0.07), k.p(g, s1, h1 + 0.03, -0.3), k.p(g, s0, h0 + 0.03, -0.3), [0, 1, 0]);
    }
  }
  k.use(pale).rect(f, f.len - 0.3, EAVE - 0.1, f.len, EAVE + 0.4, 0.01);
  if (k.near) {
    // String course and a pier at the break between the two roofs, carrying the wall's own light.
    k.use(L.lit(pale, L.GABLE * 0.5, 3.4, 3, '#fff0e0')).ledge(g, 0, 3.95, 0, D, 4.15, 0.14);
    k.use(pale).box(g, 12.5, 0, 0, 13.0, EAVE + 0.3, 0.18, 28); k.box(g, D - 0.45, 0, 0, D, EAVE, 0.16, 28);
    k.use(wall).mrect(g, 12.5, 0, 13.0, EAVE + 0.3, 0.18, map); k.mrect(g, D - 0.45, 0, D, EAVE, 0.16, map);
    k.use(L.lit(L.plaster('#8c8c8a', { age: 0.5 }), L.GABLE * 0.6, 1, 3, '#f2eee8')).box(g, 0, -1, 0, D, 0.5, 0.05, 29);
    k.use(L.lit(L.paint('#9a9a98'), L.GABLE * 0.6, 2.6, 2.4, '#f2eee8')).rod(k.p(g, 13.3, 0, 0.2), k.p(g, 13.3, EAVE, 0.2), 0.07, 4);
    k.rod(k.p(g, 0.5, 0, 0.2), k.p(g, 0.5, EAVE, 0.2), 0.06, 4);
  }
  // covered linkway
  const s0 = 0.6, s1 = D + 2, d0 = 0.3, d1 = 3.1, h = 3.1;
  const roof: HeroSurface = { mat: 'corrugated', tint: '#6e5e52', metal: 0.2, rough: 0.6, wear: 0.4, bounce: 0.4 };
  k.use(roof).extrude(g, s0, s1, [[d0, h], [d1, h], [d1, h + 0.2], [(d0 + d1) / 2, h + 0.5], [d0, h + 0.2]]);
  k.use({ mat: 'paint', tint: '#8a7c70', rough: 0.7, bounce: 0.5, glow: 0.06, glowColor: L.WARM }).flat(g, s0, s1, d0, d1, h, true);
  k.use({ mat: 'paving', tint: '#8e867c', rough: 0.8, wear: 0.4, bounce: 0.4 }).box(g, s0 - 0.6, -1, 0, s1, 0.12, d1 + 0.2, 29);
  const post: HeroSurface = { mat: 'paint', tint: '#5a4a40', rough: 0.5, metal: 0.3, bounce: 0.4 };
  for (let s = s0 + 0.3; s < s1 - 2; s += k.near ? 3.7 : 7.4) {
    k.use(post);
    for (const d of [d0 + 0.15, d1 - 0.15]) k.box(g, s - 0.07, 0.1, d - 0.07, s + 0.07, h, d + 0.07, 15);
    if (k.near) {
      k.box(g, s - 0.05, h - 0.15, d0 + 0.1, s + 0.05, h, d1 - 0.1, 44);
      k.use(L.LAMP).flat(g, s + 1.4, s + 2.4, 1.6, 1.8, h - 0.02, true);
      k.light(k.p(g, s + 1.9, h - 0.4, 1.7), L.WARM, 0.15, 5);
    }
  }
  k.use(post).box(g, s0, h - 0.15, d1 - 0.2, s1, h, d1 - 0.1, OUTB);
}

export function row(k: Kit) {
  HOUSES.forEach((H, i) => house(k, H, i));
  gable(k);
  k.use(L.TILEF).box(f, 0, -1, WAY, f.len, Y, 0.2, 29);
}
