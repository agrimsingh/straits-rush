// Ying Fo Fui Kun, 98 Telok Ayer Street: a grey Hakka clan hall behind two round columns, with white curved gables on Cross Street.
import type { HeroFrame, HeroSurface } from '../../api';
import { blob, mappedWall, N3, OUTB, profileWall, slope } from './kit';
import type { Hole, Kit } from './kit';
import * as L from './look';

const f = L.TF, E = f.len, C = E / 2, LEN = L.TLEN;
const Y = 0.2, EAVE = 7.7, WALL = 0.4, BAY = -2.0, BACK = -3.4, COL = 2.95, CD = -0.7;

const GREY = L.plaster('#74767a', { age: 0.5 });
const GREY_L = L.lit(GREY, 0.07, 3.5, 5, '#fff0e0');
const WHITE = L.plaster('#d6d4ce', { age: 0.15 });
const WHITE_L = L.lit(WHITE, 0.03, 2, 6, '#fff0e0');
const FRONT = L.art('front', 0.22, { mat: 'plaster', tint: '#7a7c80', glowColor: '#fff0e4' });
const SIDE = L.art('side', 0.09, { mat: 'plaster', tint: '#dcdad4', glowColor: '#f4f0ea' });
const FMAP: Hole = [0, 0, E, 8];

/** Height of the gable wall at `x` metres behind the front. */
function crest(x: number) {
  const g = (c: number, top: number, w: number) => { const u = Math.min(1, Math.max(0, (Math.abs(x - c) - 0.7) / w)); return (top - 7.3) * (1 - u) ** 1.7; };
  return 7.3 + Math.max(g(5.2, 10.6, 5.4), g(17.4, 10.2, 5.6), 0.75 * Math.max(0, 1 - x / 3), 0.5 * Math.max(0, 1 - (LEN - x) / 3));
}

function barred(k: Kit, [a, y0, b, y1]: Hole, d: number, seed: number, l: number) {
  k.use(GREY).reveal(f, a, y0, b, y1, d - 0.25, d);
  k.pane(f, a, y0, b, y1, d - 0.25, L.win('home', seed, l, { tint: '#2a2624' }));
  k.use(L.WOOD);
  k.bar(f, a, y0 + 0.05, b, y0 + 0.05, 0.1, d - 0.25, d - 0.12); k.bar(f, a, y1 - 0.05, b, y1 - 0.05, 0.1, d - 0.25, d - 0.12);
  k.bar(f, a + 0.05, y0, a + 0.05, y1, 0.1, d - 0.25, d - 0.12); k.bar(f, b - 0.05, y0, b - 0.05, y1, 0.1, d - 0.25, d - 0.12);
  for (let i = 1; i < 6; i++) { const x = a + ((b - a) * i) / 6; k.bar(f, x, y0, x, y1, 0.06, d - 0.2, d - 0.12); }
}

/** Seated stone guardian lion on a plinth. */
function lion(k: Kit, s: number, d: number, q = 1, st: HeroSurface = L.STONE) {
  const h = Y + 0.45 * q, B = (x: number, y: number, z: number, a: number, b: number, c: number) => blob(k, f, s + x * q, h + y * q, d + z * q, a * q, b * q, c * q, 10, 6);
  k.use(st).box(f, s - 0.3 * q, Y, d - 0.4 * q, s + 0.3 * q, h, d + 0.4 * q);
  k.box(f, s - 0.34 * q, h - 0.08 * q, d - 0.44 * q, s + 0.34 * q, h, d + 0.44 * q, OUTB);
  B(0, 0.28, -0.12, 0.22, 0.3, 0.26); B(0, 0.45, 0.06, 0.18, 0.3, 0.18);
  B(0, 0.78, 0.08, 0.23, 0.22, 0.2); B(0, 0.72, 0.27, 0.12, 0.09, 0.09);
  for (const o of [-1, 1]) { B(o * 0.12, 0.22, 0.22, 0.07, 0.24, 0.08); B(o * 0.17, 0.95, 0.06, 0.06, 0.07, 0.05); B(o * 0.2, 0.18, -0.1, 0.08, 0.18, 0.2); }
}

function column(k: Kit, s: number) {
  const [x, , z] = k.p(f, s, 0, CD), seg = k.near ? 20 : 8;
  const st = L.lit(L.plaster('#a4a4a2', { age: 0.3 }), 0.1, 3, 6, '#fff0e0');
  k.use(st).cyl(x, z, 0.4, Y, 6.75, seg, 0.34, false);
  k.use(L.WOOD).box(f, s - 0.5, 6.75, CD - 0.5, s + 0.5, 7.0, CD + 0.5, 63);
  k.box(f, s - 0.16, 7.0, BAY - 1.4, s + 0.16, 7.4, 0.35, 63);
  if (!k.near) return;
  k.use(L.STONE).cyl(x, z, 0.5, Y, Y + 0.18, seg, 0.44);
  // gilded brackets under the eave
  k.use(L.GOLD);
  for (const o of [-1, 1]) { blob(k, f, s + o * 0.3, 7.25, CD + 0.55, 0.1, 0.16, 0.12, 8, 5); k.box(f, s + o * 0.3 - 0.06, 7.4, CD + 0.2, s + o * 0.3 + 0.06, 7.5, CD + 0.8, 63); }
  blob(k, f, s, 7.2, 0.4, 0.14, 0.2, 0.1, 8, 5);
  k.contact(f, s, CD, Y, 0.9, 0.9, 0.5);
}

/** Arched name board between the columns. */
function arch(k: Kit) {
  const n = k.near ? 20 : 6, hw = 2.7, map: Hole = [C - hw, 4.2, C + hw, 6.4], d = CD + 0.05;
  const mid = (u: number) => 5.75 - u * u;
  for (let i = 0; i < n; i++) {
    const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1, a = C + u0 * hw, b = C + u1 * hw, y0 = mid(u0), y1 = mid(u1), t = 0.55;
    k.use(L.art('arch', 0.35, { tint: '#d8d4c8', glowColor: '#fff0dc' })).mapped(f, [[a, y0 - t], [b, y1 - t], [b, y1 + t], [a, y0 + t]], d, map);
    k.use(L.paint('#cfcabc'));
    k.quadT(k.p(f, a, y0 - t, d), k.p(f, b, y1 - t, d), k.p(f, b, y1 - t, d - 0.12), k.p(f, a, y0 - t, d - 0.12), [0, -1, 0]);
    k.quadT(k.p(f, a, y0 + t, d), k.p(f, b, y1 + t, d), k.p(f, b, y1 + t, d - 0.12), k.p(f, a, y0 + t, d - 0.12), [0, 1, 0]);
    if (k.near) k.quad(k.p(f, b, y1 - t, d - 0.12), k.p(f, a, y0 - t, d - 0.12), k.p(f, a, y0 + t, d - 0.12), k.p(f, b, y1 + t, d - 0.12));
  }
}

function front(k: Kit) {
  const R0 = C - 2.2, R1 = C + 2.2;
  const door: Hole = [C - 0.85, Y, C + 0.85, 2.95];
  const wins: Hole[] = [[1.0, 1.7, 2.2, 3.3], [1.0, 5.4, 2.2, 6.9], [E - 2.2, 1.7, E - 1.0, 3.3], [E - 2.2, 5.4, E - 1.0, 6.9]];
  if (!k.near) {
    k.use(FRONT).mrect(f, WALL, 0, E - WALL, 8, BAY, FMAP);
    k.use(L.paint('#7a1c1c', { glow: 0.15, glowColor: '#ff6040' })).rect(f, ...door, BAY + 0.05);
    k.use(L.WOOD); for (const w of wins) k.rect(f, ...w, BAY + 0.05);
    return;
  }
  k.use(FRONT);
  mappedWall(k, f, WALL, 0, R0, 8, BAY, wins.slice(0, 2), FMAP);
  mappedWall(k, f, R1, 0, E - WALL, 8, BAY, wins.slice(2), FMAP);
  mappedWall(k, f, R0, 0, R1, 8, BACK, [door], FMAP);
  wins.forEach((w, i) => barred(k, w, BAY, 20 + i, i === 2 ? 0.35 : 0));
  k.use(GREY_L).jamb(f, R0, 0, 8, BACK, BAY, 1); k.jamb(f, R1, 0, 8, BACK, BAY, -1);
  // timber tie beams
  k.use(L.WOOD);
  for (const [a, b] of [[WALL, R0], [R1, E - WALL]]) k.box(f, a, 4.3, BAY, b, 4.5, BAY + 0.25, 49);
  for (const o of [-1, 1]) k.box(f, C + o * COL - 0.1, 4.3, BAY, C + o * COL + 0.1, 4.5, CD, 44);
  k.box(f, WALL, 7.25, CD - 0.15, E - WALL, 7.6, CD + 0.15, 35);
  // entrance
  k.use(L.STONE).reveal(f, ...door, BACK - 0.3, BACK);
  k.use(L.art('signs', 0.35, { glowColor: '#ffd0b0' })).cell(f, ...door, BACK - 0.3, L.SIGN.doors);
  k.use(L.STONE);
  k.box(f, door[0] - 0.25, Y, BACK, door[0], door[3], BACK + 0.08, 13); k.box(f, door[2], Y, BACK, door[2] + 0.25, door[3], BACK + 0.08, 13);
  k.box(f, door[0] - 0.3, door[3], BACK, door[2] + 0.3, door[3] + 0.3, BACK + 0.12, OUTB);
  k.box(f, C - 1.15, 3.3, BACK, C + 1.15, 4.3, BACK + 0.1, 60);
  k.use(L.art('signs', 0.4, { glowColor: '#ffe0b0' })).cell(f, C - 1.15, 3.3, C + 1.15, 4.3, BACK + 0.1, L.SIGN.plaque);
  k.use(L.IRON);
  for (let i = 0; i <= 10; i++) { const x = door[0] + 0.05 + (i * 1.6) / 10; k.bar(f, x, Y, x, door[3], 0.025, BACK - 0.08, BACK - 0.05); }
  for (const y of [0.5, 1.5, 2.6]) k.bar(f, door[0], y, door[2], y, 0.03, BACK - 0.08, BACK - 0.05);
  for (const o of [-0.9, 0, 0.9]) { k.rod(k.p(f, C + o, 4.75, BACK), k.p(f, C + o, 4.8, BACK + 0.5), 0.02, 4); k.use(L.LAMP).box(f, C + o - 0.1, 4.68, BACK + 0.42, C + o + 0.1, 4.78, BACK + 0.58, 63); k.use(L.IRON); }
  k.use(L.art('signs', 0.4));
  k.cell(f, C - 1.95, 1.5, C - 1.45, 2.1, BACK + 0.03, L.SIGN.gold); k.cell(f, C + 1.5, 0.9, C + 2.0, 2.0, BACK + 0.03, L.SIGN.gold);
  k.use(L.LAMP); for (const o of [-1.6, 1.6]) blob(k, f, C + o, 2.6, BACK + 0.04, 0.16, 0.08, 0.08, 8, 4);
  k.use(L.paint('#6a2420')).shape(f, Array.from({ length: 12 }, (_, i): [number, number] => [C + 1.75 + 0.18 * Math.cos(i * 0.5236), 2.25 + 0.18 * Math.sin(i * 0.5236)]), BACK + 0.03);
  lion(k, 1.5, -0.8); lion(k, E - 1.5, -0.8);
  for (const o of [-1, 1]) lion(k, C + o * 2.25, CD + 0.3, 0.6, L.paint('#c8c6c0'));
  for (const s of [1.8, C, E - 1.8]) k.light(k.p(f, s, 5.5, -0.6), '#ffe8d0', 0.3, 6);
}

/** White gable wall on Cross Street with its arched side entrance. */
function side(k: Kit) {
  const g = L.TS, n = k.near ? 64 : 16, map: Hole = [0, 0, LEN, 11];
  const top: [number, number][] = Array.from({ length: n + 1 }, (_, i) => { const s = (i / n) * LEN; return [s, crest(LEN - s)]; });
  const a0 = LEN - 2.3, a1 = LEN - 0.8, r = (a1 - a0) / 2, sp = 2.3, base = 3.6;
  k.use(SIDE, true);
  profileWall(k, g, top, base, 0, map);
  k.use(SIDE);
  if (!k.near) k.mrect(g, 0, 0, LEN, base, 0, map);
  else {
    k.mrect(g, 0, 0, a0, base, 0, map); k.mrect(g, a1, 0, LEN, base, 0, map);
    const arc = (i: number): [number, number] => { const t = Math.PI * (1 - i / 12); return [a0 + r + r * Math.cos(t), sp + r * Math.sin(t)]; };
    for (let i = 0; i < 12; i++) { const p = arc(i), q = arc(i + 1); k.mapped(g, [p, q, [q[0], base], [p[0], base]], 0, map); }
    k.use(GREY_L).jamb(g, a0, 0, sp, -WALL, 0, 1); k.jamb(g, a1, 0, sp, -WALL, 0, -1);
    for (let i = 0; i < 12; i++) { const p = arc(i), q = arc(i + 1), t = Math.PI * (1 - (i + 0.5) / 12); k.quadT(k.p(g, ...p, 0), k.p(g, ...q, 0), k.p(g, ...q, -WALL), k.p(g, ...p, -WALL), [-g.t[0] * Math.cos(t), -Math.sin(t), -g.t[1] * Math.cos(t)]); }
  }
  k.use(WHITE).rect(g, 0, -1, LEN, 0.01, -0.01);
  // string course and coping
  k.use(WHITE_L).mould(g, 0, LEN - 2.6, [[0, 3.9], [0.18, 4.0], [0.22, 4.12], [0.22, 4.18], [0, 4.28]]);
  k.use(WHITE);
  for (let i = 0; i < n; i++) {
    const [s0, h0] = top[i], [s1, h1] = top[i + 1];
    k.quadT(k.p(g, s0, h0, 0.06), k.p(g, s1, h1, 0.06), k.p(g, s1, h1, -WALL), k.p(g, s0, h0, -WALL), [0, 1, 0]);
    if (k.near) {
      k.quad(k.p(g, s0, h0 - 0.16, 0.06), k.p(g, s1, h1 - 0.16, 0.06), k.p(g, s1, h1, 0.06), k.p(g, s0, h0, 0.06));
      k.quadT(k.p(g, s0, h0 - 0.16, 0), k.p(g, s1, h1 - 0.16, 0), k.p(g, s1, h1 - 0.16, 0.06), k.p(g, s0, h0 - 0.16, 0.06), [0, -1, 0]);
      k.quad(k.p(g, s0, h0 - 1.05, 0.07), k.p(g, s1, h1 - 1.05, 0.07), k.p(g, s1, h1 - 0.9, 0.07), k.p(g, s0, h0 - 0.9, 0.07));
      k.quadT(k.p(g, s0, h0 - 1.05, 0), k.p(g, s1, h1 - 1.05, 0), k.p(g, s1, h1 - 1.05, 0.07), k.p(g, s0, h0 - 1.05, 0.07), [0, -1, 0]);
      k.quadT(k.p(g, s0, h0 - 0.9, 0.07), k.p(g, s1, h1 - 0.9, 0.07), k.p(g, s1, h1 - 0.9, 0), k.p(g, s0, h0 - 0.9, 0), [0, 1, 0]);
    }
    // inner face above the roof
    k.quadT(k.p(g, s0, 6.8, -WALL), k.p(g, s1, 6.8, -WALL), k.p(g, s1, h1, -WALL), k.p(g, s0, h0, -WALL), N3(g, -1));
  }
  // curled finials
  if (k.near) for (const x of [0.25, 5.2, 17.4, LEN - 0.25]) blob(k, g, LEN - x, crest(x) + 0.05, -0.2, 0.35, 0.3, 0.22, 10, 6);
  // end of the wall and its inner face in the porch
  k.use(WHITE_L).rect(f, 0, -1, WALL, crest(0), 0);
  k.use(GREY_L).jamb(f, WALL, 0, 6.8, BAY, 0, 1);
  k.jamb(f, E - WALL, 0, 6.8, BAY, 0, -1);
  k.use(WHITE_L).rect(f, E - WALL, -1, E, crest(0), 0);
}

function roofs(k: Kit) {
  const a = WALL, b = E - WALL;
  const runs: [number, number, number, number][] = [[0.7, EAVE - 0.25, -5.2, 10.0], [-10.8, 7.1, -5.2, 10.0], [-12.2, 7.1, -17.4, 9.6], [-LEN, 7.1, -17.4, 9.6]];
  k.use(L.CLAY); for (const [d0, h0, d1, h1] of runs) slope(k, f, a, b, d0, h0, d1, h1);
  k.flat(f, a, b, -12.2, -10.8, 7.1);
  k.use(L.WOOD).quad(k.p(f, a, 9.0, -3.4), k.p(f, b, 9.0, -3.4), k.p(f, b, EAVE - 0.4, 0.7), k.p(f, a, EAVE - 0.4, 0.7));
  k.rect(f, a, EAVE - 0.4, b, EAVE - 0.25, 0.7);
  if (!k.near) return;
  for (let s = a + 0.3; s < b; s += 0.6) k.rod(k.p(f, s, 8.95, -3.4), k.p(f, s, EAVE - 0.45, 0.65), 0.06, 4);
  k.use(L.paint('#8a5040', { mat: 'plaster' }));
  for (const [d, h] of [[-5.2, 10.0], [-17.4, 9.6]]) k.box(f, a, h - 0.1, d - 0.2, b, h + 0.3, d + 0.2, 19);
}

function hidden(k: Kit) {
  const back: HeroFrame = L.across(L.TS, 0, 0, -1, E), far = L.across(f, E, 0, 1, LEN);
  k.use(WHITE).rect(back, 0, -1, E, 7.8, 0);
  const top: [number, number][] = Array.from({ length: 17 }, (_, i) => { const s = (i / 16) * LEN; return [s, crest(s)]; });
  profileWall(k, far, top, -1, 0);
  k.use(GREY); profileWall(k, L.across(f, E - WALL, -LEN, -1, LEN), top.map(([s]): [number, number] => [s, crest(LEN - s)]), 6.8, 0);
  if (!k.near) return;
  for (let i = 0; i < 16; i++) { const [s0, h0] = top[i], [s1, h1] = top[i + 1]; k.use(WHITE).quadT(k.p(far, s0, h0, 0), k.p(far, s1, h1, 0), k.p(far, s1, h1, -WALL), k.p(far, s0, h0, -WALL), [0, 1, 0]); }
  k.use(L.WOOD); for (const s of [3, 5, 7, 9]) k.rect(back, s, 5.2, s + 0.9, 6.6, 0.03);
}

export function temple(k: Kit) {
  front(k); side(k); roofs(k); hidden(k); arch(k);
  column(k, C - COL); column(k, C + COL);
  k.use(L.TILEF).flat(f, 0, E, BACK, 0.3, Y);
  k.use(L.STONE).box(f, 0, -1, -0.2, E, Y, 0.3, 13);
}
