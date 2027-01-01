// Shopfronts, the rooms behind them and the furniture they share with the terrace.
import { mixHex } from '../../../core/geom';
import type { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroSurface } from '../../api';
import { hinge } from './kit';
import type { Kit } from './kit';
import { GLASS, STEEL, art, bulb, dark, inner, paint, wood } from './look';
import type { Tenant } from './look';

export const FL = 0.1;
type Skin = (m: HeroMat, c: Hex) => HeroSurface;
const outdoor: Skin = (mat, tint) => ({ mat, tint, wear: 0.3 });
const indoor = (t: Tenant): Skin => (m, c) => inner(m, c, 0.08, t.warm);

/** Chair facing +d. */
function chair(k: Kit, f: HeroFrame, S: Skin, col: Hex) {
  k.use(S('timber', col));
  k.box(f, -0.21, 0.42, -0.21, 0.21, 0.46, 0.21, 31);
  k.box(f, -0.2, 0.72, -0.23, 0.2, 0.88, -0.2, 31);
  for (const x of [-0.18, 0.18]) { k.box(f, x - 0.018, 0, -0.21, x + 0.018, 0.88, -0.175, 13); k.box(f, x - 0.018, 0, 0.16, x + 0.018, 0.42, 0.195, 13); }
}
function stool(k: Kit, f: HeroFrame, S: Skin, col: Hex, h: number) {
  k.use(S('timber', col));
  k.box(f, -0.17, h - 0.05, -0.17, 0.17, h, 0.17, 31);
  for (const x of [-0.14, 0.14]) for (const z of [-0.14, 0.14]) k.box(f, x - 0.02, 0, z - 0.02, x + 0.02, h - 0.05, z + 0.02, 13);
  k.box(f, -0.14, 0.28, 0.13, 0.14, 0.31, 0.15, 17); k.box(f, 0.13, 0.28, -0.14, 0.15, 0.31, 0.14, 24);
}
/** Table top with a setting. */
function setting(k: Kit, f: HeroFrame, S: Skin, y: number, n: number) {
  k.use(S('paint', '#e4e0d8'));
  for (let i = 0; i < n; i++) { const x = (i % 2 ? 1 : -1) * 0.2, z = n > 2 ? (i < 2 ? -0.18 : 0.18) : 0; k.cyl(x, z, 0.1, y, y + 0.015, 6); }
  k.use(S('paint', '#c8a060')); k.cyl(0.05, 0.12, 0.035, y, y + 0.13, 5, 0.04);
  k.use(S('timber', '#2a2420')); k.box(f, -0.08, y, -0.16, 0.02, y + 0.08, -0.08, 29);
}
function table(k: Kit, f: HeroFrame, S: Skin, top: Hex, h: number, w: number, l: number, n: number) {
  k.use(S('steel-dark', '#2a2a2a')); k.box(f, -0.035, 0, -0.035, 0.035, h - 0.04, 0.035, 13); k.box(f, -0.22, 0, -0.22, 0.22, 0.03, 0.22, 17);
  k.use(S('timber', top)); k.box(f, -w / 2, h - 0.045, -l / 2, w / 2, h, l / 2, 63);
  if (n) setting(k, f, S, h, n);
}
export function tableSet(k: Kit, f: HeroFrame, s: number, d: number, y: number, key: string, S: Skin, seat: Hex, top: Hex, high: boolean, n = 2, ang = 0) {
  const h = high ? 1.05 : 0.76;
  k.put(k.mod(`t${key}${high}${n}`, (q, g) => table(q, g, S, top, h, 0.7, 0.8, n)), f, s, y, d, ang);
  const c = k.mod(`c${key}${high}`, (q, g) => (high ? stool(q, g, S, seat, 0.75) : chair(q, g, S, seat)));
  for (const o of [-1, 1]) k.put(c, f, s + o * 0.62 * Math.cos(ang), y, d + o * 0.62 * Math.sin(ang), ang - (o * Math.PI) / 2);
}
export const terraceSet = (k: Kit, f: HeroFrame, s: number, d: number, v: number, ang: number, y = 0) =>
  tableSet(k, f, s, d, y, `o${v % 3}`, outdoor, ['#6a4a34', '#5a4030', '#7a5a40'][v % 3], ['#7a5640', '#6a4c38', '#86664a'][v % 3], v % 3 !== 2, v % 2 ? 2 : 0, ang);

function pendant(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, t: Tenant) {
  const y = ceil - drop, [x, , z] = k.p(f, s, 0, d);
  k.use(STEEL); k.box(f, s - 0.012, y, d - 0.012, s + 0.012, ceil, d + 0.012, 5);
  if (t.key === 'ls') {
    k.use(bulb('#ff8a40', 1.6)); k.cyl(x, z, 0.08, y - 0.42, y - 0.22, 8, 0.2, false); k.cyl(x, z, 0.2, y - 0.22, y, 8, 0.08, false);
  } else if (t.key === 'cl' || t.key === 'chup') {
    k.use(bulb(t.warm, 2.6)); k.cyl(x, z, 0.05, y - 0.14, y - 0.06, 6, 0.07, false); k.cyl(x, z, 0.07, y - 0.06, y, 6, 0.03, false);
  } else {
    k.use(inner('bronze', '#8a6a40', 0.15, t.warm)); k.cyl(x, z, 0.2, y - 0.2, y, 8, 0.05, false);
    k.use(bulb(t.warm, 2.4)); k.flat(f, s - 0.13, s + 0.13, d - 0.13, d + 0.13, y - 0.19, true);
  }
}

function backBar(k: Kit, f: HeroFrame, a: number, b: number, back: number, t: Tenant) {
  k.use(inner('timber', t.joinery, 0.08, t.warm)); k.box(f, a - 0.08, FL, back, b + 0.08, 1.05, back + 0.4, 29);
  k.box(f, a - 0.08, 2.75, back, b + 0.08, 2.9, back + 0.3, 61);
  k.use(art(t.bar, 0.4, { indoor: 0.7 })); k.rect(f, a, 1.1, b, 2.75, back + 0.04);
  k.use(inner('timber', '#3a2618', 0.1, t.warm));
  for (let i = 0; i < 3; i++) k.box(f, a, 1.1 + i * 0.55, back, b, 1.14 + i * 0.55, back + 0.26, 49);
  k.lamp(k.p(f, (a + b) / 2, 2.4, back + 0.8), t.warm, 1.0, 4);
}
function counter(k: Kit, f: HeroFrame, a: number, b: number, d: number, t: Tenant, r: Rng) {
  k.use(inner(t.key === 'oc' || t.key === 'cl' ? 'tile' : 'timber', t.key === 'gb' ? '#2a2626' : t.key === 'cl' ? '#3e5a58' : '#5a3a26', 0.1, t.warm));
  k.box(f, a, FL, d - 0.55, b, 1.08, d, 13);
  k.use(inner('timber', dark(t.seat, 0.8), 0.1, t.warm));
  for (let x = a + 0.25; x < b - 0.1; x += 0.5) k.box(f, x - 0.03, FL + 0.1, d, x + 0.03, 1.0, d + 0.03, 13);
  k.use(inner('marble', '#c8bcae', 0.12, t.warm)); k.box(f, a - 0.05, 1.08, d - 0.6, b + 0.05, 1.13, d + 0.1, 31);
  k.use(bulb(t.accent, 0.9)); k.rect(f, a + 0.05, 1.02, b - 0.05, 1.06, d + 0.035);
  const st = k.mod(`s${t.key}`, (q, g) => stool(q, g, indoor(t), t.seat, 0.78));
  for (let x = a + 0.4; x < b - 0.2; x += 0.8) k.put(st, f, x, FL, d + 0.45, r.range(-0.3, 0.3));
  k.use(inner('steel-brushed', '#b0b0b0', 0.1)); k.box(f, a + 0.5, 1.13, d - 0.45, a + 0.9, 1.5, d - 0.38, 29);
  k.use(inner('paint', '#c08040', 0.2, t.warm)); for (let i = 0; i < 3; i++) { const [x, , z] = k.p(f, b - 0.5 - i * 0.5, 0, d - 0.1); k.cyl(x, z, 0.04, 1.13, 1.27, 5); }
}
function picture(k: Kit, f: HeroFrame, s: number, h: number, w: number, hh: number, d: number, region: string, t: Tenant) {
  k.use(inner('timber', '#2a1e16', 0.08, t.warm)); k.box(f, s - w / 2 - 0.05, h - 0.05, d, s + w / 2 + 0.05, h + hh + 0.05, d + 0.04, 61);
  k.use(art(region, 0.12, { indoor: 0.55, glowColor: t.warm })); k.rect(f, s - w / 2, h, s + w / 2, h + hh, d + 0.05);
}
function sconce(k: Kit, f: HeroFrame, s: number, h: number, power = 0.6) {
  k.use(STEEL); k.box(f, s - 0.03, h + 0.08, 0, s + 0.03, h + 0.12, 0.1, 60);
  k.use(bulb('#ffc080', 1.6)); k.box(f, s - 0.06, h, 0.08, s + 0.06, h + 0.22, 0.18, 61);
  k.lamp(k.p(f, s, h + 0.1, 0.5), '#ffc080', power, 2.8);
}
function festoon(k: Kit, a: Vec3, b: Vec3, sag: number, n: number, col: Hex) {
  const P = (i: number): Vec3 => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; };
  k.use(STEEL); k.tube(Array.from({ length: 7 }, (_, i) => P((i * n) / 6)), 0.012, 3);
  k.use(bulb(col, 2.4));
  for (let i = 1; i < n; i++) { const p = P(i); k.cyl(p[0], p[2], 0.035, p[1] - k.g - 0.1, p[1] - k.g - 0.02, 4, 0.02, false); }
}

/** Positions of the light pools painted into the interior wall texture. */
const POOLS = [0.2, 0.53, 0.86];

/** Room behind a shopfront at plane d. */
export function interior(k: Kit, f: HeroFrame, s0: number, s1: number, ceil: number, d: number, depth: number, t: Tenant, r: Rng, layout: number) {
  const b = d - depth, c = (s0 + s1) / 2, w = s1 - s0, S = indoor(t);
  const wall = inner(t.wallMat, mixHex(t.wall, '#a09a90', 0.2), 0.06, t.warm);
  const P = (s: number, h: number, q: number) => k.p(f, s, h, q);
  // side walls carry painted pools under the sconces and darken toward the back
  k.use({ mat: t.wallMat, atlas: { region: t.wallMat === 'brick' ? 'iw1' : 'iw0', mix: 0.8, scan: 0.4 }, tint: mixHex(t.wall, '#ffffff', 0.3), indoor: 0.45, glow: 0.12, glowColor: t.warm });
  k.grid(5, 3, (i, j) => P(s0, FL + (ceil - FL) * j, d - depth * i));
  k.grid(5, 3, (i, j) => P(s1, FL + (ceil - FL) * j, d - depth * i), 1, 1, true);
  k.use(inner(t.floorMat, t.floor, 0.05, t.warm)); k.panel(P(s0, FL, d), P(s1, FL, d), P(s1, FL, b), P(s0, FL, b));
  const darkCeil = t.key === 'chup' || t.key === 'gb' || t.key === 'cl';
  k.use(inner('plaster', darkCeil ? '#3e3836' : '#b0a08a', 0.08, t.warm)); k.panel(P(s0, ceil, b), P(s1, ceil, b), P(s1, ceil, d), P(s0, ceil, d), 1.4);
  k.use(inner('timber', darkCeil ? '#2a2420' : '#4a3020', 0.08, t.warm));
  for (let q = d - 0.9; q > b + 0.4; q -= 1.3) k.box(f, s0, ceil - 0.2, q - 0.08, s1, ceil, q + 0.08, 35);
  k.use(inner('timber', mixHex(t.joinery, '#6a4a34', 0.4), 0.08, t.warm));
  k.box(f, s0, FL, b, s0 + 0.04, 1.05, d - 0.1, 24); k.box(f, s1 - 0.04, FL, b, s1, 1.05, d - 0.1, 20);
  // frames on the side walls: L faces +s, R faces -s
  const L = hinge(f, s0, d, -Math.PI / 2), R = hinge(f, s1, b, Math.PI / 2);
  const set = (s: number, q: number, high = false, n = 2) => tableSet(k, f, s, q, FL, t.key, S, t.seat, '#7a5236', high, n);
  const deep = (a: number, z: number) => {
    k.use(wall); k.wall(f, s0, FL, s1, ceil, b, [[a, FL, z, 2.8]]);
    k.reveal(f, a, FL, z, 2.8, b - 0.4, b);
    k.pane(f, a, FL, z, 2.8, b - 0.4, { room: t.room, lit: 0.8, kelvin: r.pick([2500, 2700, 3000]), seed: r.int(1, 999), reflect: 0, depth: 7 });
    k.use(inner('timber', t.joinery, 0.08, t.warm)); k.box(f, a - 0.1, 2.8, b, z + 0.1, 2.95, b + 0.08, 61);
  };
  const high = t.key === 'chup' || t.key === 'cl';

  if (layout === 0) {
    k.use(wall); k.panel(P(s0, FL, b), P(s1, FL, b), P(s1, ceil, b), P(s0, ceil, b));
    const bw = Math.min(w - 0.8, 3.4);
    backBar(k, f, c - bw / 2, c + bw / 2, b, t); counter(k, f, c - bw / 2, c + bw / 2, b + 1.5, t, r);
    if (t.key === 'chup') { k.use(art('shots', 0.45, { indoor: 0.7 })); k.rect(f, c - 1.2, 2.95, c + 1.2, 3.6, b + 0.32); }
    set(c - w * 0.24, d - 1.2, high); set(c + w * 0.24, d - 1.6, high, 4); set(c - w * 0.22, d - 3.0, high, 4);
  } else if (layout === 1) {
    deep(c - 0.3, s1 - 0.4);
    picture(k, f, (s0 + c - 0.3) / 2, 1.4, Math.min(1.2, w / 2 - 0.8), 1.4, b, t.art, t);
    // banquette
    k.use(S('fabric', t.seat));
    k.box(f, s0 + 0.04, FL, b + 0.5, s0 + 0.6, 0.56, d - 0.5, 27); k.box(f, s0 + 0.04, 0.56, b + 0.5, s0 + 0.2, 1.25, d - 0.5, 27);
    const tb = k.mod(`t${t.key}false2`, (q, g) => table(q, g, S, '#7a5236', 0.76, 0.7, 0.8, 2));
    const ch = k.mod(`c${t.key}false`, (q, g) => chair(q, g, S, t.seat));
    for (let q = d - 1.2; q > b + 0.9; q -= 1.6) { k.put(tb, f, s0 + 1.1, FL, q); k.put(ch, f, s0 + 1.75, FL, q, -Math.PI / 2 + r.range(-0.15, 0.15)); }
    set(s1 - 1.15, d - 1.4, false, 4); set(s1 - 1.2, d - 3.2, false); if (depth > 6) set(s1 - 1.15, d - 5.0, false);
  } else {
    deep(s0 + 0.4, c + 0.2);
    backBar(k, f, c + 0.6, s1 - 0.3, b, t);
    // side bar along the right wall
    k.use(inner('timber', '#4a3022', 0.1, t.warm)); k.box(f, s1 - 1.5, FL, b + 1.0, s1 - 0.95, 1.08, d - 1.8, 31);
    k.use(inner('marble', '#c8bcae', 0.12, t.warm)); k.box(f, s1 - 1.6, 1.08, b + 0.95, s1 - 0.9, 1.13, d - 1.75, 31);
    k.use(art(t.bar, 0.4, { indoor: 0.7 })); k.rect(R, 1.2, 1.3, Math.min(depth - 2, 4.2), 2.7, 0.05);
    const st = k.mod(`s${t.key}`, (q, g) => stool(q, g, S, t.seat, 0.78));
    for (let q = d - 2.1; q > b + 1.1; q -= 0.85) k.put(st, f, s1 - 1.95, FL, q, r.range(0, 1));
    set(s0 + 1.2, d - 1.2, high); set(s0 + 1.3, d - 3.0, high, 4); set(s0 + 1.2, d - 4.8, high);
  }
  // side wall dressing
  if (t.key === 'chup' || t.key === 'cl') {
    k.use(art(t.key === 'chup' ? 'mchup' : 'mcl', 0.16, { indoor: 0.6, glowColor: '#ffe0d0' }));
    k.rect(L, 0.8, 1.1, 0.8 + (t.key === 'chup' ? 2.2 : 3.2), 3.2, 0.03);
    k.lamp(k.p(L, 2, 2.6, 1.0), t.accent, 0.8, 4);
    if (layout !== 2) { k.rect(R, depth * 0.25, 1.1, depth * 0.25 + (t.key === 'chup' ? 2.2 : 2.7), 3.2, 0.03); k.lamp(k.p(R, depth * 0.45, 2.6, 1.0), t.warm, 0.8, 4); picture(k, R, depth * 0.82, 1.6, 0.8, 1.0, 0, t.key === 'chup' ? 'poster' : layout ? 'art1' : 'art2', t); sconce(k, R, depth * 0.2, 2.05, 0.7); }
  } else {
    for (const u of POOLS) sconce(k, L, depth * u, 2.05, 0.7 - 0.3 * u);
    for (const u of [0.365, 0.695]) picture(k, L, depth * u, 1.6, 0.8, 1.0, 0, u < 0.5 ? t.art : 'art0', t);
    if (layout !== 2) { for (const u of POOLS) sconce(k, R, depth * u, 2.05, 0.7 - 0.3 * u); for (const u of [0.365, 0.695]) picture(k, R, depth * u, 1.6, 0.8, 1.0, 0, u < 0.5 ? 'art1' : t.art, t); }
  }
  if (t.key === 'cl') for (let q = d - 1; q > b + 1; q -= 2) festoon(k, P(s0 + 0.2, ceil - 0.3, q), P(s1 - 0.2, ceil - 0.3, q - 0.8), 0.4, 12, t.warm);
  const drop = high ? 0.9 : 1.1;
  for (let q = d - 1.4, i = 0; q > b + 1.2; q -= 1.9, i++) {
    for (const o of [-0.24, 0.24]) pendant(k, f, c + o * w, q, ceil, drop + r.range(-0.1, 0.1), t);
    // pools of light that weaken with depth
    k.lamp(P(c + (i % 2 ? 0.2 : -0.2) * w, ceil - drop - 0.6, q), i === 1 && darkCeil ? mixHex(t.warm, t.accent, 0.5) : t.warm, 1.5 - i * 0.35, 3.6);
  }
}

/** Shopfront filling [s0,s1] x [0,top] at depth d. */
export function shopfront(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, depth: number, t: Tenant, r: Rng, layout: number, wall: HeroSurface) {
  const head = top - 0.4, ceil = Math.max(top + 0.3, 3.9);
  interior(k, f, s0, s1, ceil, d, depth, t, r, layout);
  const J = wood(t.joinery);
  k.use(wall); k.rect(f, s0, head, s1, top, d);
  k.use(inner('plaster', '#5a5048', 0.05)); k.box(f, s0, head, d - 0.2, s1, ceil, d, 34);
  k.use({ mat: 'granite', tint: '#77736c', wear: 0.4 }); k.box(f, s0, -0.3, d - 0.1, s1, FL, d + 0.25, 17);
  k.use(J);
  k.box(f, s0, FL, d - 0.1, s0 + 0.1, head, d + 0.05, 9); k.box(f, s1 - 0.1, FL, d - 0.1, s1, head, d + 0.05, 5);
  const a = s0 + 0.1, z = s1 - 0.1, n = Math.max(3, Math.round((z - a) / 1.0)), pw = (z - a) / n, tr = head - 0.45;
  k.box(f, a, tr - 0.06, d - 0.08, z, tr, d + 0.03, 49); k.box(f, a, head - 0.06, d - 0.08, z, head, d + 0.03, 33);
  k.use(GLASS); k.rect(f, a, tr, z, head, d - 0.03);
  k.use(J); for (let i = 1; i < n; i++) k.box(f, a + i * pw - 0.025, tr, d - 0.06, a + i * pw + 0.025, head, d, 13);
  const leaf = (g: HeroFrame, x0: number, x1: number, kick: number) => {
    k.use(GLASS); k.rect(g, x0, FL + kick, x1, tr - 0.06, -0.03);
    k.use(J);
    k.box(g, x0, FL, -0.07, x0 + 0.06, tr - 0.06, 0.02, 13); k.box(g, x1 - 0.06, FL, -0.07, x1, tr - 0.06, 0.02, 13);
    k.box(g, x0, FL, -0.07, x1, FL + kick, 0.01, 17);
    if (kick > 0.3) { k.box(g, (x0 + x1) / 2 - 0.02, FL + kick, -0.05, (x0 + x1) / 2 + 0.02, tr, 0, 13); k.box(g, x0, 1.7, -0.05, x1, 1.74, 0, 49); }
  };
  const g0 = hinge(f, 0, d, 0);
  if (t.front === 'open') {
    k.use(J);
    for (const x of [a, z - 0.12]) { k.box(f, x, FL, d - 0.6, x + 0.12, tr - 0.08, d - 0.54, 15); k.box(f, x, FL, d - 0.14, x + 0.12, tr - 0.08, d - 0.08, 15); k.box(f, x, FL, d - 0.6, x + 0.12, FL + 0.4, d - 0.08, 29); k.box(f, x, tr - 0.16, d - 0.6, x + 0.12, tr - 0.08, d - 0.08, 45); }
    k.use(GLASS); k.side(f, a + 0.06, FL + 0.4, tr - 0.16, d - 0.54, d - 0.14, 1); k.side(f, z - 0.06, FL + 0.4, tr - 0.16, d - 0.54, d - 0.14, -1);
  } else {
    const mid = Math.floor(n / 2);
    for (let i = 0; i < n; i++) {
      const x0 = a + i * pw;
      const open = t.front === 'half' ? i === mid || i === mid - 1 : i === mid;
      if (open) { if (i === mid) leaf(hinge(f, x0 + pw, d - 0.08, Math.PI + 1.3), 0, pw - 0.05, 0.3); continue; }
      leaf(g0, x0, x0 + pw, t.front === 'glass' ? 0.12 : 0.6);
      if (t.front === 'glass') { k.use({ mat: 'bronze', rough: 0.35 }); k.box(f, x0 + pw - 0.16, 0.95, d, x0 + pw - 0.13, 1.6, d + 0.07, 13); }
    }
  }
}

/** Tenant sign on the front beam. */
export function fascia(k: Kit, f: HeroFrame, c: number, h: number, d: number, t: Tenant, w = 2.4) {
  const hh = w / 4;
  k.use(paint(t.board, 0.5)); k.box(f, c - w / 2 - 0.04, h - 0.04, d, c + w / 2 + 0.04, h + hh + 0.04, d + 0.08, 61);
  k.use(art(t.key, 0.9, { rough: 0.5 })); k.rect(f, c - w / 2, h, c + w / 2, h + hh, d + 0.09);
  k.light(k.p(f, c, h - 0.3, d + 0.8), t.warm, 0.5, 3.5);
}

/** Freestanding backlit menu. */
export function menuStand(k: Kit, f: HeroFrame, s: number, d: number, region: string, ang = 0.3, y = 0) {
  const g = hinge(f, s, d, ang);
  k.use(STEEL); k.box(g, -0.3, y, -0.2, 0.3, y + 0.06, 0.2, 31); k.box(g, -0.04, y, -0.04, 0.04, y + 0.7, 0.04, 15);
  k.box(g, -0.36, y + 0.65, -0.06, 0.36, y + 1.85, 0.06, 63);
  k.use(art(region, 0.8, { rough: 0.35 })); k.rect(g, -0.32, y + 0.7, 0.32, y + 1.8, 0.07);
  k.light(k.p(g, 0, y + 1.2, 0.6), '#ffe0c0', 0.4, 3);
}
export function chalkBoard(k: Kit, f: HeroFrame, s: number, d: number, ang = 0.4) {
  const g = hinge(f, s, d, ang);
  k.use({ mat: 'timber', tint: '#6a4a30' });
  k.quad(k.p(g, -0.32, 0, 0.25), k.p(g, 0.32, 0, 0.25), k.p(g, 0.32, 1.2, 0), k.p(g, -0.32, 1.2, 0));
  k.quad(k.p(g, 0.32, 0, -0.25), k.p(g, -0.32, 0, -0.25), k.p(g, -0.32, 1.2, 0), k.p(g, 0.32, 1.2, 0));
  k.use(art('chalk', 0, { rough: 0.9 }));
  k.quad(k.p(g, -0.27, 0.3, 0.2), k.p(g, 0.27, 0.3, 0.2), k.p(g, 0.27, 1.12, 0.03), k.p(g, -0.27, 1.12, 0.03));
}
export { festoon };
