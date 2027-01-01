// 18–21 North Canal Road: two-storey shophouses between Lucky Saigon and the back lane.
import { awning, board, course, downpipe, FLOOR, gableEnd, gableRoof, pilaster, plant, shell, shop, shuttered, spandrel, TILE, trim, wall, win } from './facade';
import { glowSign, joinery, M, paint, S, shadeHex } from './kit';
import type { Hex, Pen } from './kit';
import { acUnit } from './props';

interface House {
  no: number; col: Hex; eave: number; room: number; sign?: string; signEdge?: Hex;
  kind: 'green' | 'tall' | 'wide' | 'lilac';
}
export const HOUSES: House[] = [
  { no: 18, col: '#e2ded2', eave: 8.5, room: 0, sign: 'ibid', kind: 'green' },
  { no: 19, col: '#b9bdc0', eave: 9.0, room: 3, kind: 'tall' },
  { no: 20, col: '#9a9fa4', eave: 8.9, room: 1, sign: 'rogue', signEdge: '#969898', kind: 'wide' },
  { no: 21, col: '#cdd0d8', eave: 9.0, room: 2, sign: 'deadfall', kind: 'lilac' },
];
const WAY = 1.6, HEAD = 3.6, MID = 12.3, BACK = 24.6, RISE = 2.6, LILAC = '#a39cc4';

export function house(k: Pen, h: House) {
  const W = k.w, wallS = wall(h.col), T = trim(shadeHex(h.col, 1.04)), E = h.eave, seed = h.no * 10;
  const c1 = W * 0.3, c2 = W * 0.7;
  const wins = h.kind === 'wide' ? [[0.8, 5.0, W - 0.8, 7.8]]
    : h.kind === 'tall' ? [c1, c2].map((c) => [c - 0.62, 4.7, c + 0.62, 8.0])
    : [c1, c2].map((c) => [c - 0.65, 5.0, c + 0.65, Math.min(7.6, E - 1.0)]);
  shell(k, 0, HEAD, W, E, wins, wallS);
  wins.forEach((o, i) => {
    const lit = (h.no + i) % 2 ? 0.5 : 0;
    if (h.kind === 'green') shuttered(k, o, wallS, seed + i, '#24503e', 0, 0);
    else if (h.kind === 'tall') win(k, o, wallS, seed + i, { rows: 4, transom: 0.72, lit, col: '#2c2c2e', g: -0.32 });
    else if (h.kind === 'wide') win(k, o, wallS, seed + i, { n: 4, rows: 3, transom: 0.7, lit: 0.6, r: 'restaurant', blind: 0.1, g: -0.32 });
    else win(k, o, wallS, seed + i, { rows: 3, transom: 0.7, lit, col: '#3a3a44', g: -0.32 });
  });
  // five-foot way
  const open = [0.45, -0.5, W - 0.45, HEAD], door = [0.5, 0.15, W - 0.5, 3.1];
  if (k.lod === 2) { k.use(wallS); k.rect(0, -0.5, W, HEAD); shop(k, door, h.room); }
  else {
    shell(k, 0, -0.5, W, HEAD, [open], wallS);
    k.use(trim(h.col, { bounce: 0.45 })); k.side(0.45, 0.15, HEAD, -WAY, 0, 1); k.side(W - 0.45, 0.15, HEAD, -WAY, 0, -1); k.flat(0.45, W - 0.45, -WAY, 0, HEAD, true);
    k.use(FLOOR); k.box(0.45, -0.5, -WAY, W - 0.45, 0.15, 0, 17);
    const I = k.sub(0, -WAY, W, -WAY);
    shell(I, 0.45, 0.15, W - 0.45, HEAD, [door], S('paint', '#34302e', { bounce: 0.4 }));
    shop(I, door, h.room, -0.5, '#2a2624', 3, h.kind !== 'wide');
    if (h.sign && h.kind === 'green') board(I, W / 2 - 1, 3.12, W / 2 + 1, 3.58, 0, glowSign(h.sign, 0.8), h.signEdge);
    else if (h.sign) board(k, W / 2 - 1.1, 4.32, W / 2 + 1.1, 4.84, 0, glowSign(h.sign, 0.8), h.signEdge);
  }
  // relief
  for (const [a, b] of [[0, 0.4], [W - 0.4, W]]) { pilaster(k, a, b, 4.3, E - 0.5, T, 0.22); if (k.lod < 2) { k.use(T); k.box(a, -0.4, 0, b, HEAD, 0.1, 13); } }
  course(k, 0, W, 4.3, 0.26, 0.25, T);
  course(k, 0, W, E, 0.3, 0.25, T);
  if (!k.lod) {
    course(k, 0, W, E - 0.25, 0.14, 0.25, T);
    k.use(T);
    for (const [a, , b, t] of wins) { k.box(a - 0.15, t + 0.1, 0, b + 0.15, t + 0.28, 0.14); }
    if (h.kind === 'tall') for (const [a, b0, b, t] of wins) k.border(a, b0, b, t, 0.12, 0, 0.08, false);
  }
  if (h.kind === 'green') {
    k.use({ ...TILE, tint: '#2c5a48' }); k.m.quad(k.p(0.2, 4.25, 0.8), k.p(W - 0.2, 4.25, 0.8), k.p(W - 0.2, 4.75, 0), k.p(0.2, 4.75, 0));
    k.use(joinery('#d8d4c8', { bounce: 0.4 })); k.m.quad(k.p(W - 0.2, 4.2, 0.8), k.p(0.2, 4.2, 0.8), k.p(0.2, 4.7, 0), k.p(W - 0.2, 4.7, 0));
    k.rect(0.2, 4.15, W - 0.2, 4.25, 0.8);
    if (!k.lod) for (let i = 0; i < 3; i++) plant(k, 0.9 + i * 0.5, 0.15, -0.3, 1.5, '#8a5440', i);
  } else if (h.kind === 'wide') awning(k, 0.5, W - 0.5, HEAD + 0.2, 1.1, 0.4, S('fabric', '#4c5054', { rough: 0.9, bounce: 0.4 }), '#3a3c3e');
  else if (h.kind === 'lilac') { k.use(M.iron); k.box(0.4, HEAD + 0.1, 0, W - 0.4, HEAD + 0.22, 0.9, 61); }
  downpipe(k, 0.5, 0, E - 0.3, 0.3, 0.12);
  if (h.sign && !k.lod) k.light(W / 2, 3.0, 0.6, '#ffd0a0', 0.4, 9, { live: h.no === 20 });

  // roofs and party walls
  const party = h.kind === 'lilac' ? wall(LILAC) : wallS;
  for (const [a, b] of [[0, -MID], [-MID, -BACK]]) {
    gableRoof(k, 0, W, a === 0 ? 0.5 : a, b === -BACK ? b - 0.4 : b, E, E + RISE);
    if (a === 0 && k.lod < 2) { k.use(trim(h.col, { bounce: 0.5 })); k.flat(0, W, 0, 0.5, E - 0.03, true); k.use(paint('#8a8884')); k.box(0, E - 0.12, 0.45, W, E + 0.03, 0.6, 49); }
    if (h.no === 18) { k.use(wallS); k.side(W, -0.5, E, b, a, 1); } else gableEnd(k, W, a, b, -0.5, E + 0.05, E + RISE + 0.05, wallS, 1);
    if (h.kind === 'lilac') gableEnd(k, 0, a, b, E - 0.01, E + 0.05, E + RISE + 0.05, party, -1);
    else gableEnd(k, 0, a, b, -0.5, E + 0.05, E + RISE + 0.05, party, -1);
  }
  k.use(wallS); k.back(0, -0.5, W, E, -BACK);
  if (h.kind === 'lilac') lane(k.sub(0, -BACK, 0, 0), E);
}

/** Lilac flank of no. 21 on the back lane. */
function lane(k: Pen, E: number) {
  const L = k.w, surf = wall(LILAC), T = trim('#b4aed0');
  const wins = [[L - 5.5, 5.0, L - 4.3, 6.6], [L - 9.5, 6.6, L - 8.3, 8.0], [L - 16, 5.2, L - 14.8, 6.8], [4, 5.2, 5.2, 6.8]];
  const arch = [L - 1.6, 0.15, L - 0.4, 3.2];
  shell(k, 0, -0.5, L, E, [...wins, arch], surf);
  wins.forEach((o, i) => win(k, o, surf, 300 + i, { col: '#d8d8d8', rows: 3 }));
  if (k.lod === 2) return;
  k.use(surf); spandrel(k, L - 1.0, 2.6, 0.6, 0.6, 3.2, -0.45, 0, k.lod ? 4 : 10);
  k.use(T); k.side(arch[0], 0.15, 2.6, -0.45, 0, 1); k.side(arch[2], 0.15, 2.6, -0.45, 0, -1);
  if (!k.lod) { acUnit(k, L - 12, 4.0); acUnit(k, 8, 4.0); }
  if (!k.lod) { k.use(paint('#c8c8cc')); k.tube([L - 7, 0, 0.1], [L - 7, E, 0.1], 0.06, 6); }
}
