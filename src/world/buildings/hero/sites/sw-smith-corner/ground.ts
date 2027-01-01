// Five-foot way, shopfronts and furnished interiors.
import type { HeroRoom } from '../../api';
import { ALL, art, BOT, FRONT, hash, joinery, lamp, LEFT, M, mixHex, mod, mute, paint, plaster, RIGHT, S, shadeHex, TERRACOTTA, TOP } from './kit';
import type { Hex, HeroSurface, Pen, Vec2, Vec3 } from './kit';
import { cabinet, chair, counter, IN, KEY, KEY2, lantern, lit, pendant, plate, standee, tint } from './props';

export const WALK = 0.12;

export interface Shop {
  /** Height of the walkway opening and depth of the walkway. */
  head: number; way: number;
  pier: Hex; ceil: Hex; floor: Hex;
  room: HeroRoom; light: Hex; kelvin: number;
  /** Night output; shops that close early stay dim. */
  power: number; live?: boolean; spill?: boolean;
  /** Width of each half pier. */
  pw?: number;
  /** Extra daylight inside an open, pale shop. */
  day?: number;
}

/** Interior surface; `day` keeps the old scale and also sets how much lamplight it takes. */
const I = (mat: HeroSurface['mat'], c: Hex, day = 0.55, o: Partial<HeroSurface> = {}) => IN(mat, mute(c, 0.08), Math.round(day * 16) / 20, o);

/** Walkway floor, soffit and the two half piers. `top` is where the upper facade starts. */
export function walkway(k: Pen, sh: Shop, top: number, beam: HeroSurface, ends: [boolean, boolean] = [false, false]) {
  const W = k.w, way = -sh.way, y = WALK, soff = sh.head + 0.2, pw = sh.pw ?? 0.3;
  k.use({ ...TERRACOTTA, tint: mixHex(TERRACOTTA.tint!, sh.floor, 0.5), wear: 0.35 });
  const xs = [0, 0.6, W / 2, W - 0.6, W], zs = [0.02, -0.6, way], fl: Vec2[] = zs.flatMap((v) => xs.map((u) => [u, v] as Vec2)), fi: number[] = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const o = j * 5 + i; fi.push(o, o + 1, o + 6, o, o + 6, o + 5); }
  k.m.raw(fl.map(([u, v]) => k.p(u, y, v)), fl.map(() => [0, 1, 0]), fl.map(([u, v]) => [(u + v) * 0.7071, (v - u) * 0.7071]), fi);
  k.use(S('granite', '#8c8880', { wear: 0.5, rough: 0.8 })); k.rect(0, -0.4, W, y, 0.02);
  if (ends[0]) k.side(0, -0.4, y, way, 0.02, -1);
  if (ends[1]) k.side(W, -0.4, y, way, 0.02, 1);
  k.use(beam); k.box(0, sh.head, -0.4, W, top, 0, FRONT | BOT | 2);
  if (ends[0]) k.side(0, sh.head, top, way, 0, -1);
  if (ends[1]) k.side(W, sh.head, top, way, 0, 1);
  k.use({ ...plaster(sh.ceil, 0.25), indoor: 0.25, fill: sh.day }); k.flat(0, W, way, -0.4, soff, true);
  k.use({ ...plaster(sh.pier, 0.3), indoor: 0.2, fill: sh.day });
  for (const [x, dir, end] of [[0, 1, ends[0]], [W, -1, ends[1]]] as const) {
    const a = dir > 0 ? x : x - pw, b = a + pw;
    k.box(a, sh.head - 0.1, way, b, soff, -0.4, (dir > 0 ? RIGHT : LEFT) | BOT);
    if (end) k.side(x, sh.head - 0.1, sh.head, way, -0.4, dir > 0 ? -1 : 1);
  }
  for (const [x, dir] of [[0, 1], [W, -1]] as const) {
    const a = dir > 0 ? x : x - pw, b = a + pw, c = { ...plaster(sh.pier, 0.3), age: 0.35, fill: sh.day ? sh.day / 2 : undefined };
    k.use(c); k.box(a, y, -0.45, b, sh.head, -0.04, 14); k.bevel(a, y, b, sh.head, -0.04, 0, 0.04);
    k.use(plaster(shadeHex(sh.pier, 0.82), 0.7)); k.box(a, y, -0.47, b, y + 0.3, 0.02, 31);
  }
  k.use(paint('#b4b0a6', { wear: 0.4 })); k.box(0, sh.head - 0.06, -0.3, W, sh.head, -0.25, 35);
  k.use(lamp(sh.light, 1.8 * sh.power));
  for (const x of [W * 0.3, W * 0.7]) k.lathe(x, soff - 0.04, way / 2 - 0.1, [[0, 0], [0.11, 0.005], [0.11, 0.04]], 10);
  // light leaves the shop mouth and falls off across the walkway
  if (sh.power > 0.2) k.light(W / 2, y + 2.1, way + 0.4, sh.light, 1.1 * sh.power, 5, { dir: [0, -0.45, 1], cone: 1.05 });
  if (sh.live || sh.spill) k.light(W / 2, 2.4, 0.3, mixHex(sh.light, '#ffa860', sh.kelvin > 4500 ? 0.15 : 0.4), 1.3 * sh.power, 10, { spill: true, live: sh.live, dir: [0, -1, 1.1], cone: 1.0 });
}

/** Glazed screen with mullions. */
export function glazing(k: Pen, s0: number, s1: number, h1: number, d: number, fr: HeroSurface, kick = 0, bay = 1.1, t = 0.035) {
  const h0 = WALK;
  k.use(M.glass); k.rect(s0, h0 + kick, s1, h1, d);
  k.use(fr);
  if (kick) k.box(s0, h0, d - 0.05, s1, h0 + kick, d + 0.04, 17);
  const n = Math.max(1, Math.round((s1 - s0) / bay));
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(x - t, h0 + kick, d - 0.04, x + t, h1, d + 0.04, 15); }
  k.box(s0, h1 - 0.08, d - 0.04, s1, h1, d + 0.04, FRONT | BOT | 2);
  k.box(s0, h0 + kick, d - 0.04, s1, h0 + kick + 0.08, d + 0.04, FRONT | TOP | 2);
}
const handles = (k: Pen, x: number, d: number) => { k.use(M.steel); for (const o of [-0.1, 0.1]) k.box(x + o - 0.015, WALK + 0.9, d + 0.04, x + o + 0.015, WALK + 1.5, d + 0.09, ALL); };

function stair(k: Pen, a: number, b: number, h: number, d: number, door?: Hex) {
  const y = WALK;
  if (door) {
    k.use(paint(door, { detail: 0.3, indoor: 0.2 })); k.reveal(a, y, b, h, d - 0.12, d); k.rect(a, y, b, h, d - 0.12);
    k.border(a, y, b, h, 0.06, d, d + 0.03, false);
    k.use(M.steel); k.box(b - 0.14, y + 1.0, d - 0.12, b - 0.1, y + 1.12, d - 0.06);
    return;
  }
  k.use(I('plaster', '#8a847c', 0.15)); k.reveal(a, y, b, h + 1, d - 3.6, d); k.rect(a, y, b, h + 1, d - 3.6);
  k.use(I('tile', '#5a4a44', 0.15));
  for (let i = 0; i < 9; i++) k.box(a, y, d - 3.6, b, y + 0.18 * (i + 1), d - 0.7 - i * 0.28, FRONT | TOP);
  k.flat(a, b, d - 0.7, d, y);
}

interface Room { a: number; b: number; d0: number; d1: number; c: number; mid: number; L: Pen; R: Pen; D: number; g: number }

/** Shell of a furnished room; its walls, floor and ceiling carry painted light pools from the atlas. */
function shell(k: Pen, sh: Shop, n: string, a: number, W: number, D: number, wall: Hex): Room {
  const b = a + W, d0 = -sh.way, d1 = d0 - D, y = WALK, c = y + 3, g = 0.4 * sh.power;
  const t = (s: string, o = {}) => k.use(lit(n + s, g, sh.day ? { fill: sh.day, indoor: 0.5, ...o } : o));
  t('F', { rough: 0.4 }).flat(a, b, d1, d0, y); t('C').flat(a, b, d1, d0, c, true);
  t('L').side(a, y, c, d1, d0, 1); t('R').side(b, y, c, d1, d0, -1); t('B').rect(a, y, b, c, d1);
  k.use(IN('plaster', wall, 0.2)); k.back(a, 2.4, b, c, d0 - 0.01); k.back(a, y, a + 0.3, 2.4, d0 - 0.01); k.back(b - 0.3, y, b, 2.4, d0 - 0.01);
  return { a, b, d0, d1, c, mid: (a + b) / 2, L: k.sub(a, d0, a, d1), R: k.sub(b, d1, b, d0), D, g };
}

function strips(k: Pen, r: Room, col: Hex, n = 4, glow = 1.2) {
  k.use(lamp(col, glow, { indoor: 0.9 }));
  for (let i = 0; i < n; i++) { const z = r.d0 - 1 - (i * (r.D - 2)) / Math.max(1, n - 1); k.flat(r.mid - 0.8, r.mid + 0.8, z - 0.06, z + 0.06, r.c - 0.01, true); }
}
/** Track of spotlights running into the room. */
function track(k: Pen, r: Room, x: number) {
  k.use(I('steel-dark', '#222222')); k.box(x - 0.025, r.c - 0.06, r.d1 + 0.5, x + 0.025, r.c, r.d0 - 0.5, 44);
  for (let z = r.d0 - 0.8; z > r.d1 + 0.6; z -= 1.1) { k.use(I('steel-dark', '#222222')); k.cyl(x, z, 0.045, r.c - 0.2, r.c - 0.06, 6, 0.045, false); k.use(lamp('#ffd8a8', 1.8, { indoor: 0.8 })); k.lathe(x, r.c - 0.205, z, [[0, 0], [0.04, 0.002]], 6); }
}
const clutter = (k: Pen, x: number, z: number, h = 0.75) => { k.use(I('paint', '#f0ece4')); k.cyl(x + 0.12, z + 0.05, 0.04, WALK + h, WALK + h + 0.1, 6); k.cyl(x - 0.12, z - 0.08, 0.11, WALK + h, WALK + h + 0.015, 8); };

/** Rail of hanging garments along s of frame F. */
function rack(F: Pen, s0: number, s1: number, d: number, v: number, pal: Hex[], outdoor = false, len = 0.9) {
  const md = mod(F.m, `rack${v % 3}${pal[0]}${outdoor ? 'o' : 'i'}${len}`, (q) => {
    const mk = (mat: HeroSurface['mat'], c: Hex) => (outdoor ? S(mat, mute(c, 0.15), { wear: 0.1, rough: 0.9, detail: 0.5 }) : I(mat, c, 0.55, { rough: 0.9 }));
    q.use(mk('steel-brushed', '#a0a0a0')); q.tube([0, 1.6, 0], [1.6, 1.6, 0], 0.018, 5);
    for (const x of [0.02, 1.58]) { q.tube([x, 0, 0], [x, 1.6, 0], 0.018, 5); q.tube([x, 0.03, -0.25], [x, 0.03, 0.25], 0.02, 4); }
    let x = 0.1, i = 0;
    while (x < 1.5) {
      const c = pal[Math.floor(hash(v, i, 3) * pal.length)], n = 2 + Math.floor(hash(v, i, 4) * 3), l = len * (0.8 + hash(v, i, 5) * 0.35);
      for (let j = 0; j < n && x < 1.52; j++, x += 0.075) {
        q.use(mk('fabric', shadeHex(c, 0.92 + (j % 2) * 0.1)));
        const w = 0.24 + hash(v, i, j) * 0.03, t = 1.52, o: Vec2[] = [[-0.06, t], [0.06, t], [w, t - 0.12], [w - 0.02, t - l], [-w + 0.02, t - l], [-w, t - 0.12]];
        q.profile(o, x + 0.025, 1); q.profile(o, x - 0.025, -1);
        q.rect(x - 0.025, t - l, x + 0.025, t - 0.12, w - 0.01);
        q.q([x - 0.025, t - 0.12, w], [x + 0.025, t - 0.12, w], [x + 0.025, t, 0.06], [x - 0.025, t, 0.06], [0, 1, 1]);
      }
      x += 0.04; i++;
    }
  });
  F.place(md, s0, WALK, d, { scale: [(s1 - s0) / 1.6, 1, 1] });
}

/** Tailor's mannequin in a jacket. */
function mannequin(k: Pen, s: number, d: number, suit: Hex, shirt: Hex, ang = 0) {
  const md = mod(k.m, 'mannequin', (q) => {
    q.use(I('steel-dark', '#2a2a2a')); q.cyl(0, 0, 0.18, 0, 0.03, 10); q.cyl(0, 0, 0.02, 0, 0.9, 6);
    q.use(KEY);
    q.lathe(0, 0.82, 0, [[0.19, 0], [0.19, 0.1], [0.165, 0.32], [0.2, 0.52], [0.22, 0.62], [0.17, 0.68], [0.07, 0.72]], 12);
    for (const x of [-0.23, 0.23]) { q.lathe(x * 0.88, 1.38, 0, [[0.07, 0], [0.065, 0.06], [0, 0.1]], 8); q.tube([x * 0.9, 1.4, 0], [x * 1.08, 0.86, 0.05], 0.068, 8, 0.05); }
    q.use(KEY2); q.poly([[-0.07, 1.53, 0.16], [0.07, 1.53, 0.16], [0, 1.25, 0.2]], [0, 0.3, 1]);
    // headless dress form with a turned neck cap
    q.use(I('timber', '#6a4a34')); q.lathe(0, 1.52, 0, [[0.06, 0], [0.06, 0.06], [0.02, 0.08], [0.03, 0.11], [0, 0.14]], 8);
  });
  k.rot(s, d, ang).place(md, 0, WALK, 0, { scale: [1, 1, 0.65], surf: tint(I('fabric', suit), I('fabric', shirt)) });
}

/** Turned vessel: vase, jar or bowl. */
function vessel(k: Pen, s: number, h: number, d: number, kind: number, size: number, col: Hex, outdoor = false) {
  const P: Vec2[][] = [
    [[0.08, 0], [0.14, 0.1], [0.15, 0.2], [0.08, 0.32], [0.07, 0.38], [0.1, 0.42]],
    [[0.1, 0], [0.17, 0.08], [0.18, 0.18], [0.13, 0.26], [0.08, 0.28], [0.03, 0.33]],
    [[0.07, 0], [0.08, 0.03], [0.18, 0.1], [0.2, 0.15]],
  ];
  const md = mod(k.m, `vessel${kind % 3}`, (q) => { q.use(KEY); q.lathe(0, 0, 0, P[kind % 3], 10); });
  k.place(md, s, h, d, { scale: [size, size, size], surf: tint(outdoor ? paint(col, { rough: 0.5 }) : I('paint', col, 0.55, { rough: 0.35 })) });
}

function table(k: Pen, s0: number, s1: number, d0: number, d1: number, h: number, col: Hex) {
  k.use(I('timber', col)); k.box(s0, WALK + h - 0.05, d0, s1, WALK + h, d1, ALL);
  for (const x of [s0 + 0.04, s1 - 0.1]) for (const z of [d0 + 0.04, d1 - 0.1]) k.box(x, WALK, z, x + 0.06, WALK + h - 0.05, z + 0.06, 15);
}

/** Display chiller on a base. */
function showcase(k: Pen, s0: number, s1: number, d: number, base: Hex, tile: string, g = 0.8) {
  const y = WALK, body = I('paint', base, 0.6);
  k.use(body); k.box(s0, y, d - 0.7, s1, y + 0.6, d, 31);
  cabinet(k, s0, y + 0.6, s1, y + 1.3, d - 0.7, d - 0.05, tile, body, g);
}
const note = (k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, g = 0.3) => plate(k, s0, h0, s1, h1, d, tile, '#000000', g, 0);
const front = (c: Hex): HeroSurface => ({ ...plaster(c, 0.3), indoor: 0.25 });

const SUITS = ['#2e3440', '#4a4c52', '#6a645c', '#3a3a3a', '#8a8070', '#5a4a44'];
const CLOTHES = ['#8a3a3a', '#3a4a6a', '#c8b8a0', '#4a6a5a', '#b08050', '#2e2e30', '#a86a78'];
const CHINA = ['#d8d4c8', '#4a6a8a', '#8a9a88', '#6a4a38', '#a88a58', '#c8c0b0'];

export const FIT: Record<number, (k: Pen, sh: Shop) => void> = {
  // Pure Pandan: white stair door on the left, pastry counter on the right
  264(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2, g = paint('#3e9a50', { indoor: 0.25, detail: 0.3 });
    k.use(g); k.wall(0, WALK, W, top, [[0.35, WALK, 1.2, 2.5], [1.4, WALK, W - 0.3, 2.55]], d);
    stair(k, 0.35, 1.2, 2.5, d, '#e4e2dc');
    plate(k, 2.3, 2.6, 3.8, 2.95, d, 'pandan', '#3a8a4a', 0.5, 0.05);
    const r = shell(k, sh, 'p', 1.3, 3.6, 6, '#dcdcd4');
    glazing(k, 2.9, W - 0.3, 2.55, d - 0.05, M.steel, 0.1, 2);
    showcase(k, 3.0, W - 0.4, d - 0.4, '#d8d8d0', 'case1', 0.6);
    counter(k, 2.6, r.b, WALK, d - 3.8, '#c8c8c0', '#e0e0dc', 'slats', 0.4);
    strips(k, r, '#f4f4ec', 3, 0.8);
  },
  // BBQ Box: tall lit menu on the left, dark glazed front
  262(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2, fr = paint('#2a2a2c', { rough: 0.5 });
    k.use(paint('#b8b4ac', { indoor: 0.25 })); k.wall(0, WALK, W, top, [[1.4, WALK, W - 0.35, 2.55]], d);
    plate(k, 1.5, 2.62, 4.9, 3.22, d, 'bbqtab', '#3a2a20', 0.4);
    const F = k.rot(0.4, -0.75, 0.3);
    F.use(M.iron); F.box(0, WALK, -0.12, 0.75, 2.6, 0, ALL);
    note(F, 0.05, 0.3, 0.7, 2.55, 0, 'menu1', 0.9);
    glazing(k, 1.4, W - 0.35, 2.55, d - 0.05, fr, 0, 1.2); handles(k, W - 1.55, d - 0.05);
    note(k, 1.5, 0.25, 3.5, 1.2, d - 0.03, 'poster', 0.35);
    note(k, W - 1.6, 2.15, W - 0.45, 2.44, d - 0.03, 'open2', 0.7);
    note(k, 3.0, 1.4, 3.3, 1.78, d - 0.03, 'note4', 0.3);
    const r = shell(k, sh, 'q', 1.2, 4.0, 6.5, '#6a5a4c');
    for (let i = 0; i < 3; i++) {
      const z = d - 1.8 - i * 1.7; table(k, 2.0, 3.0, z - 0.4, z + 0.4, 0.75, '#8a6444'); clutter(k, 2.5, z);
      chair(k, 1.65, WALK, z, 1.5708, '#5a4434'); chair(k, 3.35, WALK, z, -1.5708, '#5a4434'); pendant(k, 2.5, r.c, z, '#ffc080');
    }
    counter(r.R, 0.8, 3.2, WALK, 1.1, '#6a4a34', '#3a3430', 'slats2', 0.5);
  },
  // China Fenjiu: gold signboard, red lanterns and couplets
  260(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2, fr = joinery('#5a3a2c');
    k.use(front('#8a8a88')); k.wall(0, WALK, W, top, [[0.8, WALK, W - 0.6, 2.6]], d);
    plate(k, W / 2 - 0.85, 2.75, W / 2 + 1.05, 3.37, d, 'fj', '#3a2418', 0.5, 0.06);
    for (const x of [1.2, W - 1.0]) lantern(k, x, top, d + 0.6, 'round', '#c0302a', 0.3, 0.3);
    plate(k, 0.38, 0.45, 0.68, 2.45, d, 'cp1', '#3a2018', 0.3); plate(k, W - 0.5, 0.45, W - 0.2, 2.45, d, 'cp2', '#3a2018', 0.3);
    glazing(k, 0.8, W - 0.6, 2.6, d - 0.05, fr, 0, 1.0, 0.05); handles(k, (0.2 + W) / 2, d - 0.05);
    note(k, W - 1.3, 1.2, W - 0.9, 1.7, d - 0.03, 'note1');
    const r = shell(k, sh, 'f', 0.55, 4.3, 6.5, '#c8b8a0');
    for (const t of [2.2, 4.4]) {
      table(k, r.mid - 0.6, r.mid + 0.6, d - t - 0.4, d - t + 0.4, 0.85, '#6a3a28');
      for (let i = 0; i < 4; i++) vessel(k, r.mid - 0.4 + i * 0.27, WALK + 0.85, d - t, i, 0.8, i % 2 ? '#b03a30' : '#e0dcd4');
      pendant(k, r.mid, r.c, d - t, '#ffc890', 'globe');
    }
  },
  // Calendar Coffee: pale cafe behind clear glass
  258(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2;
    k.use(front('#d8d0c0')); k.wall(0, WALK, W, top, [[0.9, WALK, W - 0.4, 2.6]], d);
    glazing(k, 0.9, W - 0.4, 2.6, d - 0.05, joinery('#8a6a50'), 0, 1.4, 0.04); handles(k, W - 1.8, d - 0.05);
    standee(k, 0.45, WALK, d + 0.6, 'menu3', 0.5, 1.2);
    const r = shell(k, sh, 'c', 0.6, 4.6, 6.5, '#e4dccb');
    k.use(I('fabric', '#b89a90')); k.box(0.6, WALK, d - 4, 1.3, WALK + 0.42, d - 1.8, 31); k.box(0.6, WALK + 0.42, d - 4, 0.8, WALK + 0.85, d - 1.8, 31);
    table(k, 1.7, 2.3, d - 3.5, d - 2.3, 0.45, '#9a7450'); clutter(k, 2.0, d - 2.9, 0.45);
    k.use(I('fabric', '#c8b898')); k.box(1.8, WALK, d - 4.6, 2.5, WALK + 0.15, d - 3.9, 31);
    for (const t of [1.2, 2.8]) { table(k, 4.2, 4.9, d - t - 0.35, d - t + 0.35, 0.75, '#b08a60'); clutter(k, 4.55, d - t); chair(k, 3.85, WALK, d - t, 1.5708, '#8a6444'); pendant(k, 4.5, r.c, d - t, '#ffd8a8'); }
    counter(k, 2.8, r.b, WALK, d - 4.8, '#c8b090', '#e8e4dc');
    k.use(I('steel-brushed', '#b8b8b8')); k.box(3.6, WALK + 1, d - 5.3, 4.3, WALK + 1.4, d - 4.95, 31);
    pendant(k, 2.0, r.c, d - 2.9, '#ffd8a8');
  },
  // East Inspirations: open front packed with antiques
  256(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2;
    k.use(front('#8e8e8c')); k.wall(0, WALK, W, top, [[0.4, WALK, W - 0.4, 2.6]], d);
    plate(k, W / 2 - 0.9, 2.5, W / 2 + 0.9, 3.04, d, 'ei', '#2a2624', 0.3);
    const r = shell(k, sh, 'e', 0.25, 4.9, 6.5, '#cfc6b4');
    k.use(I('timber', '#4a3a30')); for (let z = d - 0.6; z > r.d1; z -= 0.9) k.box(r.a, r.c - 0.18, z - 0.06, r.b, r.c, z + 0.06, 35);
    const body = I('timber', '#6a4a30', 0.4);
    for (const x of [0.5, 3.6]) cabinet(r.L, x, WALK, x + 1.6, WALK + 2.4, 0, 0.4, 'curio', body, 0.12);
    for (const x of [0.6, 3.0]) cabinet(r.R, x, WALK, x + 1.6, WALK + 2.4, 0, 0.4, 'curio', body, 0.1);
    table(k, 3.0, 4.3, d - 1.3, d - 0.5, 0.8, '#b08a58'); table(k, 2.3, 3.3, d - 4.2, d - 3.0, 0.75, '#5a3a28');
    for (let i = 0; i < 6; i++) vessel(k, 3.15 + (i % 3) * 0.45, WALK + 0.8, d - 0.7 - Math.floor(i / 3) * 0.4, i, 0.6 + hash(i, 2) * 0.4, CHINA[i]);
    for (let i = 0; i < 6; i++) vessel(k, 2.55 + (i % 2) * 0.5, WALK + 0.75, d - 3.25 - Math.floor(i / 2) * 0.35, i + 1, 0.8 + hash(i, 3) * 0.5, CHINA[(i + 2) % 6]);
    // gilt standing figure on the left of the entrance
    k.use(I('timber', '#3a2a20')); k.box(1.1, WALK, d - 1.0, 1.7, WALK + 0.4, d - 0.4, 31);
    k.use(I('bronze', '#b89850', 0.6, { metal: 0.6, rough: 0.45 }));
    k.lathe(1.4, WALK + 0.4, d - 0.7, [[0.26, 0], [0.24, 0.2], [0.17, 0.7], [0.2, 1.0], [0.18, 1.15], [0.07, 1.25], [0.11, 1.35], [0.1, 1.48], [0.04, 1.55], [0, 1.65]], 12);
    for (const x of [0.9, W - 0.9]) { k.use(I('fabric', '#d0a040', 0.6)); k.lathe(x, 1.95, d - 0.25, [[0.05, 0], [0.16, 0.1], [0.18, 0.25], [0.14, 0.4], [0.05, 0.48]], 10); k.use(I('fabric', '#4a7a40', 0.6)); k.cyl(x, d - 0.25, 0.14, 2.4, 2.6, 8, 0.04); }
    strips(k, r, '#fff0dc', 3, 0.3);
  },
  // Happy Harry's Tailors: open front with mannequins and suit racks
  254(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2;
    k.use(front('#9a9a98')); k.wall(0, WALK, W, top, [[0.4, WALK, W - 0.4, 2.6]], d);
    standee(k, 0.5, WALK, d + 0.4, 'menu2', 0.4);
    const r = shell(k, sh, 't', 0.25, 5.0, 6.5, '#d4ccbc');
    mannequin(k, 1.9, d - 0.6, '#2e3440', '#e0e0dc', 0.2); mannequin(k, 3.9, d - 0.7, '#6a645c', '#c8d0dc', -0.3); mannequin(k, 2.9, d - 2.4, '#4a4c52', '#e0dcd0');
    for (let i = 0; i < 2; i++) { rack(r.L, 1.4 + i * 2.2, 3.0 + i * 2.2, 0.35, i, SUITS); rack(r.R, 2.4 + i * 2, 4.0 + i * 2, 0.35, i + 1, SUITS); }
    table(k, 2.2, 3.4, d - 5, d - 4.1, 0.85, '#7a5a40');
    for (let i = 0; i < 5; i++) { k.use(I('fabric', SUITS[i])); k.tube([2.3, WALK + 0.92, d - 4.9 + i * 0.17], [3.3, WALK + 0.92, d - 4.9 + i * 0.17], 0.075, 8); }
    strips(k, r, '#f8f4ec', 3, 0.3);
  },
  // 7-Eleven: stair gap on the left, bright convenience store
  252(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2;
    k.use(front('#8a8a8a')); k.wall(0, WALK, W, top, [[0.35, WALK, 1.25, 2.4], [1.45, WALK, W - 0.3, 2.45]], d);
    stair(k, 0.35, 1.25, 2.4, d);
    sevenBand(k, 1.45, W - 0.3, 2.45, 2.95, d + 0.1, 0.6, 'band2');
    glazing(k, 1.45, W - 0.3, 2.45, d - 0.05, M.steel, 0, 1.2); handles(k, 3.3, d - 0.05);
    note(k, 1.6, 0.5, 2.4, 1.7, d - 0.03, 'promo1', 0.6);
    note(k, W - 1.2, 0.9, W - 0.5, 1.9, d - 0.03, 'promo2', 0.6);
    note(k, 2.9, 1.1, 3.2, 1.18, d - 0.03, 'stickers', 0.4);
    const r = shell(k, sh, 's', 1.35, 3.9, 6.5, '#e4e4e0'), white = IN('paint', '#d8d8d4', 0.6, { glowColor: '#ffffff' });
    for (let i = 0; i < 2; i++) {
      const z = d - 2.6 - i * 2.1;
      k.use(white); k.box(2.9, WALK, z - 0.7, 4.7, WALK + 1.4, z, 28);
      k.use(lit('stock', 0.7, { glowColor: '#ffffff' })); k.rect(2.9, WALK, 4.7, WALK + 1.4, z);
    }
    counter(k, 1.4, 2.6, WALK, d - 1.4, '#d8d8d4', '#8a8a88', 'till', 0.6);
    k.use(I('steel-dark', '#303030')); k.box(1.8, WALK + 1, d - 1.8, 2.15, WALK + 1.3, d - 1.7, 31);
    strips(k, r, '#f4f8ff', 5, 1.6);
  },
  // KELE: open warm bakery with the copper pineapple
  2(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2;
    k.use(plaster(sh.pier, 0.2)); k.wall(0, WALK, W, top, [[0.35, WALK, W - 0.35, top]], d);
    const r = shell(k, sh, 'k', 0.35, 4.3, 6, '#e8dcc8');
    const L = (mat: HeroSurface['mat'], c: Hex) => I(mat, c, 0.6, { fill: 0.7, indoor: 0.45 });
    // wide counter with a rounded left end
    const z = d - 2.3, x0 = 1.9, x1 = 3.9, curve: Vec2[] = [];
    for (let i = 0; i <= 8; i++) { const g = Math.PI + (i / 8) * (Math.PI / 2); curve.push([x0 + 0.4 + Math.cos(g) * 0.4, z - 0.4 - Math.sin(g) * 0.4]); }
    curve.unshift([x0, z - 0.9]); curve.push([x1, z]);
    k.use(L('paint', '#e0c4a0')); k.band(curve, () => WALK, () => WALK + 0.75); k.side(x1, WALK, WALK + 0.75, z - 0.9, z, 1);
    k.use(L('paint', '#f0e4d0')); k.poly(curve.map(([x, q]) => [x, WALK + 0.75, q] as Vec3), [0, 1, 0]);
    cabinet(k, 2.35, WALK + 0.75, 3.7, WALK + 1.25, z - 0.7, z - 0.1, 'case2', L('paint', '#e0c4a0'), 0.8);
    counter(k, 1.0, W - 0.8, WALK, r.d1 + 1.2, '#d8c8b0', '#ece4d6');
    track(k, r, 1.4); track(k, r, 3.6);
    pineapple(k, W - 1.05, -0.75);
  },
  // Abba's Dept. Store: clothes racks spilling into the walkway
  4(k, sh) {
    const W = k.w, d = -sh.way, top = sh.head + 0.2;
    k.use(front('#d8d4cc')); k.wall(0, WALK, W, top, [[0.4, WALK, W - 1.5, 2.7], [W - 1.3, WALK, W - 0.35, 2.6]], d);
    stair(k, W - 1.3, W - 0.35, 2.6, d, '#dcdad4');
    const r = shell(k, sh, 'a', 0.3, 3.75, 6, '#d8d4cc');
    rack(k, 0.5, 2.0, d + 0.45, 0, CLOTHES, true); rack(k, 2.3, 3.8, d + 0.4, 1, CLOTHES, true, 0.75);
    rack(r.L, 1.2, 2.9, 0.35, 0, CLOTHES); rack(r.R, 1.2, 2.9, 0.35, 2, SUITS);
    mannequin(k, r.mid, d - 2.5, '#3a4a6a', '#e0e0dc');
    strips(k, r, '#f4f4f0', 3, 1.0);
  },
};

/** The 7-Eleven lightbox: three stripes either side of the centred mark. */
export function sevenBand(k: Pen, s0: number, s1: number, h0: number, h1: number, d: number, glow = 0.7, tile = 'band1') {
  k.use(paint('#c8c8c4', { rough: 0.5 })); k.box(s0, h0, d - 0.1, s1, h1, d, 60);
  k.use(art(tile, { glow, glowColor: '#ffffff', wear: 0, rough: 0.5 })); k.rect(s0, h0, s1, h1, d);
}

/** Faceted copper pineapple outside KELE. */
function pineapple(k: Pen, s: number, d: number) {
  const y = WALK + 0.04, n = 12, rows = 8, H = 1.55;
  k.use(S('concrete', '#a89888', { wear: 0.2 })); k.cyl(s, d, 0.5, WALK, y, 16);
  const tones = ['#d8843e', '#c47034', '#e89a50'].map((c) => S('paint', c, { metal: 0.25, rough: 0.5, wear: 0.05, detail: 0.2, fill: 0.3 }));
  const R = (t: number) => 0.62 * Math.pow(Math.sin(Math.PI * (0.14 + t * 0.74)), 0.7);
  const P = (i: number, j: number, o = 0): Vec3 => { const g = ((i + (j % 2) * 0.5) / n) * 6.2832, t = j / rows, r = R(t) + o; return [s + Math.cos(g) * r, y + t * H, d + Math.sin(g) * r]; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + (j % 2), j + 1);
    const m: Vec3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const out: Vec3 = [m[0] - s, 0, m[2] - d], l = Math.hypot(out[0], out[2]), q: Vec3 = [m[0] + (out[0] / l) * 0.06, m[1], m[2] + (out[2] / l) * 0.06];
    k.use(tones[(i + j) % 3]); k.poly([a, b, q], out); k.use(tones[(i + j + 1) % 3]); k.poly([b, c, q], out); k.use(tones[(i + j + 2) % 3]); k.poly([c, a, q], out);
    const f = P(i + (j % 2) + 1, j + 1);
    k.use(tones[(i * 2 + j) % 3]); k.poly([b, f, c], out);
  }
  k.use(tones[1]); k.poly(Array.from({ length: n }, (_, i) => P(i, rows)), [0, 1, 0]);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) {
    const g = i * 0.698 + r * 0.35, c = Math.cos(g), sn = Math.sin(g), L = [0.55, 0.42, 0.25][r], up = [0.4, 0.52, 0.62][r], b = y + H - 0.12;
    const A: Vec3 = [s + c * 0.15 - sn * 0.16, b, d + sn * 0.15 + c * 0.16], B: Vec3 = [s + c * 0.15 + sn * 0.16, b, d + sn * 0.15 - c * 0.16];
    const C: Vec3 = [s + c * L * 0.6, b + up * 0.7, d + sn * L * 0.6], T: Vec3 = [s + c * L, b + up, d + sn * L];
    k.use(tones[(i + r) % 3]);
    for (const f of [1, -1]) { k.poly([A, C, T], [c * f, 0.8 * f, sn * f]); k.poly([B, C, T], [c * f, 0.8 * f, sn * f]); }
    k.use({ ...tones[(i + r) % 3], fill: 0.8 }); k.poly([A, B, C], [c, -0.3, sn]); k.poly([A, C, T], [c, -0.3, sn]); k.poly([B, C, T], [c, -0.3, sn]);
  }
}
