// Raised walkways, shopfronts and furnished interiors of 1–7 Club Street.
import { awning, FASCIA, plant, wall } from './facade';
import { ALL, BOT, FRONT, glowSign, hash, joinery, lamp, M, paint, S, TOP, wood } from './kit';
import type { Hex, HeroSurface, Pen } from './kit';
import { barStool, cabinet, chair, discSign, IN, lit, palm, pendant, plate, sapling, standee, trestle } from './props';

/** Floor level and depth of the walkway. */
export const FL = 0.48, WAY = 1.9, HEAD = 3.55;
const STEP = S('granite', '#4e4c4a', { wear: 0.35, rough: 0.6 });
const FLOOR = S('tile', '#5c5854', { wear: 0.3, rough: 0.55, fill: 0.1 });
const DARKJ = joinery('#34302e', { fill: 0.08 });

/** Three dark steps up to a walkway between a and b. */
function steps(k: Pen, a: number, b: number, fl = FL, way = WAY) {
  k.use(STEP);
  for (let i = 0; i < 3; i++) k.box(a, -0.3, -0.75, b, (fl * (i + 1)) / 3 - (i === 2 ? 0.01 : 0), 0.05 - i * 0.27, FRONT | TOP);
  k.use(FLOOR); k.flat(a, b, -way, -0.49, fl);
}
function soffit(k: Pen, a: number, b: number, head: number, way: number, col: Hex) {
  k.use(wall('#d8d6d0', { fill: 0.25, indoor: 0.2 })); k.flat(a, b, -way, -0.35, head + 0.15, true);
  k.use(lamp(col, 1.4));
  for (const x of [a + (b - a) * 0.28, a + (b - a) * 0.72]) k.lathe(x, head + 0.12, -way / 2 - 0.15, [[0, 0], [0.09, 0.005], [0.09, 0.03]], 10);
}
/** Walkway recess: side cheeks, beam and soffit. */
function porch(k: Pen, a: number, b: number, surf: HeroSurface, col: Hex, head = HEAD, way = WAY) {
  k.use({ ...surf, fill: 0.18 }); k.side(a, 0, head + 0.15, -way, 0, 1); k.side(b, 0, head + 0.15, -way, 0, -1);
  k.use(surf); k.box(a, head, -0.35, b, head + 0.15, 0, BOT | 2);
  steps(k, a, b, FL, way); soffit(k, a, b, head, way, col);
}

interface Room { a: number; b: number; d0: number; d1: number; c: number; L: Pen; R: Pen }
function shell(k: Pen, n: string, a: number, W: number, D: number, d0: number, g: number, fill = 0.2): Room {
  const b = a + W, d1 = d0 - D, c = FL + 3;
  const t = (s: string, o = {}) => k.use(lit(n + s, g, { fill, ...o }));
  t('F', { rough: 0.4 }).flat(a, b, d1, d0, FL); t('C').flat(a, b, d1, d0, c, true);
  t('L').side(a, FL, c, d1, d0, 1); t('R').side(b, FL, c, d1, d0, -1); t('B').rect(a, FL, b, c, d1);
  return { a, b, d0, d1, c, L: k.sub(a, d0, a, d1, FL), R: k.sub(b, d1, b, d0, FL) };
}
function glazing(k: Pen, s0: number, s1: number, h1: number, d: number, fr: HeroSurface, n: number, kick = 0) {
  k.use(M.glass); k.rect(s0, FL + kick, s1, h1, d);
  k.use(fr);
  if (kick) k.box(s0, FL, d - 0.04, s1, FL + kick, d + 0.04, 19);
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(x - 0.04, FL + kick, d - 0.04, x + 0.04, h1, d + 0.04, 15); }
  k.box(s0, h1 - 0.08, d - 0.04, s1, h1, d + 0.04, 35); k.box(s0, FL + kick, d - 0.04, s1, FL + kick + 0.08, d + 0.04, 19);
  k.box(s0, h1 - 0.55, d - 0.03, s1, h1 - 0.49, d + 0.03, 51);
}
function table(k: Pen, x: number, z: number, r: number, top: HeroSurface, h = 0.75) {
  k.use(top); k.cyl(x, z, r, FL + h - 0.04, FL + h, 12); k.lathe(x, FL + h - 0.04, z, [[0, 0], [r, 0.001]], 12);
  k.use(IN('steel-dark', '#2a2a2a')); k.cyl(x, z, 0.03, FL, FL + h - 0.04, 6); k.cyl(x, z, 0.2, FL, FL + 0.03, 8);
}
const cup = (k: Pen, x: number, z: number, h: number, c: Hex = '#eeeae2') => { k.use(IN('paint', c)); k.cyl(x, z, 0.035, h, h + 0.09, 6, 0.045); };
/** Dark fascia band over an awning. */
function fascia(k: Pen, a: number, b: number, h: number) {
  k.use(paint(FASCIA, { rough: 0.7, wear: 0.25 }));
  k.mould(a, b, [[0, h], [0.1, h], [0.1, h + 0.12], [0.14, h + 0.15], [0.14, h + 0.26], [0, h + 0.3]]); }

/** No. 1: Gelato Messina. */
function messina(k: Pen, surf: HeroSurface) {
  const a = 0.55, b = 5.2, d = -WAY, top = HEAD + 0.15, h1 = FL + 2.7;
  porch(k, a, b, surf, '#ffe2c0');
  const oak = joinery('#b07c50', { fill: 0.15 });
  k.use(oak); k.wall(a, FL, b, top, [[a + 0.15, FL, b - 0.15, h1]], d);
  k.use(glowSign('messina', 0.9)); k.rect(0.8, h1 + 0.05, 4.95, h1 + 0.48, d + 0.02);
  glazing(k, a + 0.15, 3.7, h1, d - 0.05, oak, 3, 0.1);
  k.use(oak); k.box(3.7, h1 - 0.08, d - 0.09, b - 0.15, h1, d - 0.01, 35); k.box(b - 0.2, FL, d - 0.09, b - 0.12, h1, d - 0.01, 15);
  const r = shell(k, 'm', 0.6, 4.55, 6.5, d - 0.02, 0.5, 0.2);
  const marble = IN('marble', '#c8c6c0', 0.4, { rough: 0.3, fill: 0.15 }), green = IN('fabric', '#4a6a50', 0.5, { fill: 0.25 });
  // long gelato counter down the right side
  const cx = 3.3, z0 = d - 5.4, z1 = d - 1.6;
  k.use(IN('timber', '#9a6c48', 0.4, { fill: 0.15 })); k.box(cx + 0.02, FL, z0, cx + 0.78, FL + 0.88, z1 - 0.02, 15);
  k.use(marble); k.box(cx, FL + 0.88, z0, cx + 0.8, FL + 0.95, z1, 31);
  k.use(lit('gelato', 0.9, { fill: 0.4, glowColor: '#ffffff' }));
  const G = k.sub(cx + 0.1, z1 - 0.2, cx + 0.1, z0 + 0.2, FL + 0.96);
  G.m.quad(G.p(0, 0, 0), G.p(G.w, 0, 0), G.p(G.w, 0.12, -0.6), G.p(0, 0.12, -0.6));
  k.use(M.glass); k.q([cx + 0.05, FL + 0.95, z1 - 0.2], [cx + 0.05, FL + 0.95, z0 + 0.2], [cx + 0.2, FL + 1.3, z0 + 0.2], [cx + 0.2, FL + 1.3, z1 - 0.2], [-1, 0.4, 0]);
  k.use(IN('steel-brushed', '#8a8a86', 0.3)); k.box(cx + 0.72, FL + 0.95, z0 + 0.2, cx + 0.8, FL + 1.12, z1 - 0.2, 31);
  k.box(cx + 0.18, FL + 1.29, z0 + 0.2, cx + 0.22, FL + 1.32, z1 - 0.2, ALL);
  k.use(IN('timber', '#a87850', 0.5, { fill: 0.25 })); k.box(cx - 0.02, FL, z0, cx + 0.82, FL + 0.12, z1 + 0.02, 15);
  k.use(lit('flavours', 0.8, { fill: 0.35 })); r.R.rect(1.6, 1.35, 4.8, 2.55, 0.03);
  cabinet(r.R, 2.0, 0.95, 4.4, 1.3, 0, 0.2, 'tins', IN('timber', '#a87850'), 0.6);
  // green banquette and marble tables on the left
  k.use(green); k.box(0.6, FL, d - 4.6, 1.1, FL + 0.45, d - 0.8, 31); k.box(0.6, FL + 0.45, d - 4.6, 0.72, FL + 1.0, d - 0.8, 31);
  for (const t of [1.5, 2.8, 4.0]) {
    table(k, 1.5, d - t, 0.32, marble); chair(k, 2.05, FL, d - t, -1.5708, '#4a6a50');
    cup(k, 1.45, d - t + 0.1, FL + 0.75, '#c8604a'); cup(k, 1.6, d - t - 0.1, FL + 0.75);
  }
  for (const t of [1.6, 3.4, 5.2]) pendant(k, 2.6, r.c, d - t, '#ffe6c8');
  // oak portal across the room
  k.use(IN('timber', '#b08058', 0.5, { fill: 0.25 })); k.box(0.6, r.c - 0.35, d - 5.9, 5.15, r.c, d - 5.6, 35);
  standee(k, 0.75, FL, -1.0, 'specials', 0.35, 0.9);
  k.use(wood('#a87c54', { fill: 0.1 })); k.box(1.9, FL + 0.4, d + 0.12, 3.4, FL + 0.45, d + 0.5, ALL);
  k.use(M.iron); for (const x of [2.05, 3.25]) k.box(x - 0.02, FL, d + 0.15, x + 0.02, FL + 0.4, d + 0.47, 15);
  k.light(2.9, 2.6, 0.6, '#ffdcb0', 0.8, 10, { live: true, dir: [0, -1, 0.9], cone: 1.0 });
}

/** No. 3: entrance to the stair and the bar upstairs. */
function entrance(k: Pen, surf: HeroSurface) {
  const a = 6.45, b = 7.65, h1 = FL + 2.5;
  k.use(surf); k.reveal(a, FL, b, h1, -0.5, 0);
  k.use(STEP); for (let i = 0; i < 3; i++) k.box(a - 0.1, -0.3, -0.5, b + 0.1, (FL * (i + 1)) / 3, 0.55 - i * 0.25, 29);
  k.use(IN('plaster', '#b8ac98', 0.35)); k.reveal(a, FL, b, h1 + 1.2, -5, -0.5); k.rect(a, FL, b, h1 + 1.2, -5);
  k.use(IN('timber', '#6a4c38', 0.35));
  for (let i = 0; i < 12; i++) k.box(a, FL, -5, b, FL + 0.18 * (i + 1), -1.4 - i * 0.27, FRONT | TOP);
  k.flat(a, b, -1.4, -0.5, FL);
  k.use(lamp('#ffc890', 1.2, { indoor: 0.8 })); k.box(a, FL + 2.0, -2.6, a + 0.08, FL + 2.2, -2.45, ALL);
  k.use(DARKJ); k.border(a, FL, b, h1, 0.08, -0.5, -0.44, false);
  const D = k.sub(a + 0.05, -0.5, a + 0.35, -1.6, FL);
  D.use(joinery('#3a302a', { indoor: 0.3 })); D.box(0, 0, -0.03, 1.1, 2.45, 0.03, ALL);
  plate(k, 5.98, 1.7, 6.38, 2.26, 0.05, 'yenplate', '#1e1e20', 0.5);
  plate(k, 7.75, 1.6, 8.15, 2.2, 0.05, 'notice', '#3a8ab0', 0.15, 0.01);
  sapling(k, 8.5, 0, 0.6, 1.05, 1);
}

/** No. 5: vacant unit behind a roller shutter. */
function vacant(k: Pen, surf: HeroSurface) {
  const a = 8.9, b = 13.4, d = -WAY, top = HEAD + 0.15;
  porch(k, a, b, surf, '#ffd8b0');
  k.use({ ...surf, fill: 0.2 }); k.wall(a, FL, b, top, [[9.15, FL, 10.15, FL + 2.4], [10.5, FL, 13.15, FL + 2.75]], d);
  k.reveal(9.15, FL, 10.15, FL + 2.4, d - 0.12, d); k.reveal(10.5, FL, 13.15, FL + 2.75, d - 0.12, d);
  k.use(joinery('#cfcac0', { fill: 0.2, wear: 0.3 })); k.rect(9.15, FL, 10.15, FL + 2.4, d - 0.12);
  k.panel(9.3, FL + 0.2, 10.0, FL + 1.0, d - 0.12, d - 0.09); k.panel(9.3, FL + 1.25, 10.0, FL + 2.2, d - 0.12, d - 0.09);
  k.use(M.steel); k.box(10.0, FL + 1.0, d - 0.12, 10.04, FL + 1.15, d - 0.06);
  plate(k, 9.45, FL + 1.45, 9.85, FL + 2.0, d - 0.085, 'note', '#000000', 0.1, 0);
  // modelled slats of the roller shutter
  k.use(S('aluminium', '#a8a6a0', { bounce: 0.3, rough: 0.55, wear: 0.25, age: 0.2 }));
  const slats: [number, number][] = [];
  for (let i = 0; i < 30; i++) { const y = FL + (i * 2.75) / 30; slats.push([d - 0.12, y], [d - 0.095, y + 0.03], [d - 0.1, y + 0.07]); }
  slats.push([d - 0.12, FL + 2.75]); k.mould(10.5, 13.15, slats, false);
  k.use(wood('#a87c54', { fill: 0.1 })); k.box(11.0, FL + 0.4, d + 0.15, 12.6, FL + 0.45, d + 0.5, ALL);
  k.use(M.iron); for (const x of [11.15, 12.45]) k.box(x - 0.02, FL, d + 0.18, x + 0.02, FL + 0.4, d + 0.47, 15);
  k.use(paint('#8a8a86', { fill: 0.15 })); k.box(10.45, FL + 2.75, d, 13.2, FL + 3.05, d + 0.25, 61);
  for (const x of [10.5, 13.1]) k.box(x, FL, d - 0.12, x + 0.05, FL + 2.75, d - 0.05, 13);
  sapling(k, 13.25, 0, 0.6, 1.15, 0);
}

/** No. 7: Merci Marcel. */
function marcel(k: Pen, surf: HeroSurface) {
  const a = 14.2, b = 18.35, way = 1.6, d = -way, head = 3.4, top = head + 0.15, h1 = FL + 2.8;
  porch(k, a, b, surf, '#ffc890', head, way);
  k.use(DARKJ); k.wall(a, FL, b, top, [[a + 0.1, FL, b - 0.1, h1]], d);
  glazing(k, a + 0.1, 15.5, h1, d - 0.05, DARKJ, 2, 0.5);
  glazing(k, 17.0, b - 0.1, h1, d - 0.05, DARKJ, 2, 0.5);
  k.use(DARKJ); k.box(15.5, h1 - 0.1, d - 0.09, 17.0, h1, d - 0.01, 35);
  for (let i = 0; i < 3; i++) k.box(15.55 + i * 0.07, FL, d - 0.7, 15.6 + i * 0.07, h1 - 0.1, d - 0.1, 15);
  const r = shell(k, 'r', 14.1, 4.4, 7.0, d - 0.02, 0.6, 0.12);
  const top2 = IN('timber', '#7a5438', 0.5, { fill: 0.2 });
  for (const [x, t] of [[15.0, 1.3], [17.5, 1.5], [15.0, 3.2], [17.4, 3.6]]) {
    table(k, x, d - t, 0.38, top2); chair(k, x, FL, d - t + 0.6, 0, '#6a4a34', 'slat'); chair(k, x, FL, d - t - 0.6, 3.14, '#6a4a34', 'slat');
    cup(k, x + 0.1, d - t, FL + 0.75); pendant(k, x, r.c, d - t, '#ffc080');
  }
  k.use(IN('timber', '#5a3e2c', 0.5, { fill: 0.2 })); k.box(14.3, FL, d - 6.0, 16.6, FL + 1.05, d - 5.4, 28);
  k.use(lit('walnut', 0.6, { fill: 0.25 })); k.rect(14.3, FL, 16.6, FL + 1.05, d - 5.4);
  k.use(top2); k.box(14.25, FL + 1.05, d - 6.05, 16.65, FL + 1.1, d - 5.35, ALL);
  k.use(lit('wine', 0.8, { fill: 0.3 })); k.rect(14.3, FL + 1.3, 16.6, FL + 2.6, r.d1 + 0.03);
  for (let z = d - 0.8; z > r.d1; z -= 1.2) { k.use(IN('timber', '#4a3628', 0.3)); k.box(14.1, r.c - 0.16, z - 0.07, 18.5, r.c, z + 0.07, 35); }
  // terrace under the awning
  trestle(k, 14.5, 16.3, 0.5, 1.1, 0, 1.05); barStool(k, 14.9, 0, 1.45); barStool(k, 15.8, 0, 1.5);
  trestle(k, 16.9, 17.8, 0.4, 1.2, 0, 0.75, '#7a5a40');
  chair(k, 16.6, 0, 0.8, 1.5708, '#8a6a4a', 'slat', true); chair(k, 18.1, 0, 0.85, -1.5708, '#8a6a4a', 'slat', true);
  k.use(paint('#e8e4dc')); for (const x of [15.0, 15.9]) k.cyl(x, 0.8 + hash(x * 10) * 0.1, 0.04, 1.05, 1.17, 6);
  palm(k, 13.95, 0, 0.45, 1.25, 0); palm(k, 18.45, 0, 0.4, 1.1, 1);
  plant(k, 14.45, FL, -0.9, 1.6, '#2e2c2a', 1); plant(k, 18.05, FL, -0.9, 1.5, '#2e2c2a', 2);
  standee(k, 16.3, 0, 1.9, 'chalk', -0.4, 0.9);
  k.light(16.3, 2.5, 1.0, '#ffc080', 0.9, 10, { live: true, dir: [0, -1, 0.8], cone: 1.0 });
}

/** Awnings and projecting signs, kept at LOD1. */
export function canopies(k: Pen) {
  if (k.lod === 2) return;
  fascia(k, 0.6, 5.15, HEAD + 0.2); fascia(k, 8.95, 13.35, HEAD + 0.2); fascia(k, 14.2, 18.35, 3.6);
  awning(k, 0.75, 5.05, HEAD + 0.12, 1.6, '#3c3d40', { drop: 0.6, val: 0.24, top: 'awdark', fill: 0.1 });
  awning(k, 9.05, 13.25, HEAD + 0.12, 1.4, '#7e7c76', { drop: 0.45, val: 0.12, top: 'awgrey' });
  awning(k, 14.0, 18.6, 3.55, 2.2, '#646c64', { drop: 0.75, val: 0.32, top: 'awsage', front: 'vasage', fill: 0.05 });
  discSign(k, 5.5, 2.6, 'mdisc', '#4f7a5c', 0.3, 0.25, 0.8);
}

export function ground(k: Pen, surf: HeroSurface) {
  messina(k, surf); entrance(k, surf); vacant(k, surf); marcel(k, surf);
  sapling(k, 0.25, 0, 0.75, 1.0, 0);
  for (const [x, n] of [[5.5, '1'], [8.75, '5'], [13.95, '7']] as const) plate(k, x - 0.1, 2.2, x + 0.1, 2.4, 0.145, 'n' + n, '#000000', 0.1, 0);
  }
