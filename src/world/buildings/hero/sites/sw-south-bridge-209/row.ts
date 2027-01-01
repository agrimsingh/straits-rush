// 219-225 South Bridge Road: four individual two-storey shophouses.
import { art, bladeT, cloth, fascia, field, inner, pane, pierSkin, room, standee, wallT, way } from './art';
import type { HeroSurface, HeroWindow } from '../../api';
import { F, OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, Fab, M, P, PT, R, T, clay } from './look';
import { ARC, B0, BACK, HB, HU, U } from './plan';
import { WALK, ac, bin, casement, cone, fanlight, firebreak, gable, glazing, picture, pipe, plant, shutters } from './props';

const f = ROW;
const mid = (i: number) => (U[i] + U[i + 1]) / 2;
const hotel = (seed: number, lit = 0): HeroWindow => ({ room: 'home', lit, kelvin: 3000, blind: 0.25, seed, reflect: 0.5 });

/** Weathered upper wall of one unit, lit by its sign. */
export function unitWall(k: Kit, i: number, wall: HeroSurface, holes: Hole[] = [], d = 0) {
  field(k, f, wallT(`w${i}`, wall.tint!, 0.45, i === 0 ? '#eef0ff' : '#ffdcb8'), [U[i], HU[i].open, U[i + 1], HU[i].top], holes, d);
}

export function rowSigns(k: Kit) {
  // 219
  let a = U[0], b = U[1];
  fascia(k, f, 'f219', a + 0.05, 3.3, b - 0.05, 4.25, 0.22, C('#8a8478'), 0.7, '#e8e2d2');
  // 221
  a = U[1]; b = U[2];
  fascia(k, f, 'f221', a + 0.2, 3.3, b - 0.2, 4.2, 0.2, C('#b8b8b0'), 0.9, '#2a6448');
  bladeT(k, f, 'b221', b - 0.15, 4.6, 6.3, 0.8, M.alu, 1.1, 0.3, '#1c4a38');
  cloth(k, f, 'green', a + 0.3, b - 0.3, 3.25, 0.6, 0.32, 0, 0.22, 0.3, '#2a6250');
  // 223
  a = U[2]; b = U[3];
  k.sign(f, a + 1.0, 4.25, b - 0.6, 4.65, 0.03, 'EYE PLACE', '#c8a04c', 1.6, 'serif');
  cloth(k, f, 'blk', a + 0.25, b - 0.25, 4.1, 0.6, 0.32, 0, 0.22, 0.3, '#2a2a2e');
  // 225
  a = U[3]; b = U[4];
  fascia(k, f, 'f225', a + 0.3, 3.65, b - 0.3, 4.75, 0.12, C('#3a2234'), 0.8, '#5a3c52');
}

function piers(k: Kit, i: number, wall: HeroSurface, w = 0.22) {
  for (const s of [U[i], U[i + 1] - w]) {
    k.use({ ...wall, wear: 0.6 }); k.bevel(f, s, -0.3, -0.45, s + w, 0.6, 0.03, 0.03, 15);
    k.use(wall); k.bevel(f, s, 0.6, -0.45, s + w, HU[i].open + 0.05, 0.03, 0.03, 15);
    if (s > U[i]) pierSkin(k, f, s, -0.45, 0, HU[i].open, wall.tint!);
  }
}

function arcade(k: Kit, i: number, col = '#ffd0a0', pw = 0.9, live = false) {
  way(k, f, U[i], U[i + 1], ARC, HU[i].open, col, 0.25 + pw * 0.15);
  k.use(M.lamp); k.flat(f, mid(i) - 0.5, -1.3, mid(i) + 0.5, -1.15, HU[i].open - 0.01, true);
  k.light(k.p(f, mid(i), HU[i].open - 0.5, -1.2), col, pw, 6.5);
  if (i !== 1) k.spill(f, mid(i) + (i === 3 ? 1 : 0), 3.0, col, pw, live);
}

/** Body behind the facade: party walls, roof and air well. */
function body(k: Kit, i: number, eave: number, ridge: number, wall: HeroSurface, tint: string, len = 11, rearTop = 6.6) {
  const a = U[i], b = U[i + 1], d1 = -len, d2 = d1 - 3.5;
  k.use(R(wall.tint!, 0.45));
  for (const [g, flipd] of [[F(a, BACK, a, 0), true], [F(b, 0, b, BACK), false]] as const) {
    const L = g.len, seg = (p: number, q: number, y0: number, y1: number) => (flipd ? k.rect(g, L - q, y0, L - p, y1) : k.rect(g, p, y0, q, y1));
    seg(0, ARC, HU[i].open, eave); seg(ARC, len, -0.3, eave); seg(len, len + 3.5, -0.3, 6.2); seg(len + 3.5, L, -0.3, rearTop);
  }
  if (i < 2) { k.use(wall); k.rect(f, a, HU[i].top - 0.3, b, eave, -0.3); }
  gable(k, f, a, b, -0.3, d1, eave, ridge, wall, tint, i < 2);
  const r1 = F(b, d1, a, d1); k.use(wall); k.rect(r1, 0, 3.6, r1.len, eave);
  k.use(M.roof); k.flat(f, a, d2, b, d1, 3.6);
  k.use(wall); k.rect(f, a, 3.6, b, rearTop, d2);
  k.pane(f, a + 1.2, 4.4, b - 1.2, 5.8, d2 + 0.02, { ...hotel(700 + i), bars: [3, 2] });
  k.pane(r1, 1.4, 4.4, 3.0, 5.8, 0.02, { ...hotel(710 + i), bars: [2, 2] });
  ac(k, r1, 3.8, 4.2);
  gable(k, f, a, b, d2 - 0.1, BACK, rearTop, rearTop + 1.8, wall, tint, false);
}

function u219(k: Kit) {
  const a = U[0], b = U[1], { open, top } = HU[0], dep = -0.22, sill = 4.5, spring = 6.15, rx = 0.62, ry = 0.6;
  const cs = [mid(0) - 1.0, mid(0) + 1.0];
  unitWall(k, 0, M.w219, cs.map((c): Hole => [c - rx, sill, c + rx, spring + ry + 0.02]));
  cs.forEach((c, j) => {
    k.use(M.w219); k.jambs(f, c - rx, sill, c + rx, spring, dep, 0); k.spandrel(f, c, spring, rx, ry, spring + ry + 0.02, dep, 0);
    k.use(P('#cfc6b2', 0.3)); k.arch(f, c, spring, rx, ry, 0.1, -0.02, 0.06, 10);
    for (const e of [-1, 1]) k.box(f, c + e * (rx + 0.05) - 0.05, sill, 0, c + e * (rx + 0.05) + 0.05, spring, 0.06, 13);
    k.use(M.trim); k.box(f, c - rx - 0.16, sill - 0.1, 0, c + rx + 0.16, sill, 0.1, OUTB);
    fanlight(k, f, c, spring, rx, ry, dep + 0.03, C('#3f6e62', { rough: 0.1 }), C('#2c4c40'), 6);
    if (j) k.pane(f, c - rx, sill, c + rx, spring, dep, hotel(219));
    shutters(k, f, c - rx, sill, c + rx, spring, j ? -0.02 : dep + 0.08, M.shutter, j ? 0.75 : 0, j ? 0.3 : 0);
  });
  // projecting tiled eave
  k.use(clay('#9a5a40'));
  k.quad(k.p(f, a, top - 0.12, 0.6), k.p(f, b, top - 0.12, 0.6), k.p(f, b, top + 0.25, -0.3), k.p(f, a, top + 0.25, -0.3));
  k.use(P('#8a5440', 0.4)); for (let s = a + 0.12; s < b; s += 0.26) k.rod(k.p(f, s, top - 0.12, 0.5), k.p(f, s, top - 0.16, 0.64), 0.06, 5);
  k.use(T('#6a4a34')); k.quadT(k.p(f, a, top - 0.2, 0.6), k.p(f, b, top - 0.2, 0.6), k.p(f, b, top - 0.2, 0), k.p(f, a, top - 0.2, 0), [0, -1, 0]);
  k.rect(f, a, top - 0.2, b, top - 0.12, 0.6);
  for (let s = a + 0.3; s < b; s += 0.6) k.box(f, s, top - 0.3, 0, s + 0.08, top - 0.2, 0.55, 45);
  piers(k, 0, M.w219, 0.4);
  // sample boards on the piers
  for (const s of [a + 0.3, b - 0.3]) fascia(k, f, 'samples', s - 0.28, 1.0, s + 0.28, 3.1, 0.08, C('#d6d3ca'), 0.35, '#c8c4bc', 0.03);
  arcade(k, 0, '#ffe0b8', 1.0, true);
  const g = shift(f, 0, -ARC);
  inner(k, g, a, b, open, M.w219.tint!, [[a + 0.3, 0, b - 0.3, 2.9]]);
  k.sign(g, a + 0.8, 3.0, b - 0.8, 3.25, 0.02, 'BARAKKATH FRAME MAKER', '#222222', 0.4, 'condensed');
  room(k, g, a + 0.3, b - 0.3, -0.02, 2.9, { tile: 'r_frames', aspect: 1.33, g: 0.8, col: '#ffe8d0', floor: 'f_tile', fit: 'counter', body: '#3e6a58', top: '#b8b0a0', depth: 2.6, lean: 0.85 });
  standee(k, g, 'samples', b - 1.0, 0.15, 0.5, 1.8, 0.02, 0.3, 0.7);
  plant(k, f, b - 0.8, -0.35, 'palm', 0, WALK, 1.0); plant(k, f, b - 1.4, -0.3, 'small', 0, WALK, 1.2);
  bin(k, f, a + 0.9, -1.8);
  body(k, 0, top + 0.25, top + 2.6, M.w219, '#9a5a40');
  firebreak(k, f, b, -0.3, -11, top + 0.25, top + 2.6, M.party);
}

function u221(k: Kit) {
  const a = U[1], b = U[2], { open, top } = HU[1], dep = -0.22, sill = 4.45, head = 6.35, w = 0.6;
  const cs = [mid(1) - 1.0, mid(1) + 1.0];
  unitWall(k, 1, M.w221, cs.map((c): Hole => [c - w, sill, c + w, head]));
  cs.forEach((c, j) => {
    k.use(M.w221); k.reveal(f, c - w, sill, c + w, head, dep, 0);
    if (j) pane(k, f, [c - w, sill, c + w, head], dep, 'win1', 0.5); else k.pane(f, c - w, sill, c + w, head, dep, hotel(221 + j, 0));
    shutters(k, f, c - w, sill, c + w, head, -0.02, M.shutter, j ? 0.25 : 0.6, j ? 0.1 : 0.45);
    k.use(M.trim); k.box(f, c - w - 0.1, head, 0, c + w + 0.1, head + 0.12, 0.08, OUTB);
  });
  // little balustrade
  k.use(M.trim); k.box(f, a + 0.4, 4.25, 0, b - 0.4, 4.33, 0.25, OUTB); k.box(f, a + 0.4, 4.75, 0.15, b - 0.4, 4.82, 0.25, 63);
  for (let s = a + 0.45; s < b - 0.4; s += 0.22) k.box(f, s, 4.33, 0.17, s + 0.07, 4.75, 0.23, 13);
  // zinc eave
  k.use(M.zinc);
  k.quad(k.p(f, a, top - 0.1, 0.7), k.p(f, b, top - 0.1, 0.7), k.p(f, b, top + 0.15, -0.3), k.p(f, a, top + 0.15, -0.3));
  k.quadT(k.p(f, a, top - 0.12, 0.7), k.p(f, b, top - 0.12, 0.7), k.p(f, b, top + 0.05, 0), k.p(f, a, top + 0.05, 0), [0, -1, 0]);
  k.rod(k.p(f, a, top - 0.12, 0.72), k.p(f, b, top - 0.12, 0.72), 0.08, 6);
  k.use(T('#5a4030')); for (let s = a + 0.4; s < b; s += 0.75) k.rod(k.p(f, s, top - 0.05, 0), k.p(f, s, top - 0.2, 0.65), 0.04, 4);
  piers(k, 1, M.w221);
  arcade(k, 1, '#ffd8a8', 1.0);
  const g = shift(f, 0, -ARC);
  inner(k, g, a, b, open, M.w221.tint!, [[a + 0.35, 0, b - 0.35, 2.8]], 0.3); k.use(M.w221); k.reveal(g, a + 0.35, WALK, b - 0.35, 2.8, -0.12, 0);
  glazing(k, g, a + 0.35, WALK, b - 0.35, 2.8, -0.12, M.alu, 3);
  room(k, g, a + 0.35, b - 0.35, -0.14, 2.8, { tile: 'r_jade', g: 1.0, col: '#ffdcb0', ceil: 'c_dark', depth: 2.6, lean: 0.85 });
  standee(k, g, 'jstand', a + 1.0, 0.9, 0.65, 1.6, 0.1, 0.55);
  plant(k, f, a + 0.6, -0.6, 'bush', 0, WALK, 1.1);
  plant(k, f, b - 0.7, -0.8, 'bush', 1, WALK, 1.2); plant(k, f, b - 1.3, -0.5, 'small', 1, WALK, 1.2);
  cone(k, f, b - 0.5, -0.3);
  body(k, 1, top + 0.15, top + 2.3, M.w221, '#8c5442', 12);
  // dormer seen behind the eave
  k.use(M.w221); k.box(f, mid(1) - 0.8, top + 0.6, -4, mid(1) + 0.8, top + 2.0, -2.4, 13);
  k.use(M.zinc); k.box(f, mid(1) - 0.95, top + 2.0, -4.2, mid(1) + 0.95, top + 2.12, -2.2, OUTB);
  k.pane(f, mid(1) - 0.5, top + 1.1, mid(1) + 0.5, top + 1.8, -2.38, { ...hotel(222), bars: [2, 1] });
}

function u223(k: Kit) {
  const a = U[2], b = U[3], c = mid(2), { open, top } = HU[2], dep = -0.25, s0 = c - 1.45, s1 = c + 1.45, h0 = 5.5, h1 = 6.9;
  unitWall(k, 2, M.w223, [[s0, h0, s1, h1]]); k.use(M.w223); k.reveal(f, s0, h0, s1, h1, dep, 0);
  // stained glass
  pane(k, f, [s0, h0, s1, h1], dep, 'stained', 0.6, '#ffe8d0');
  k.use(C('#b8b8b4'));
  for (let i = 0; i <= 4; i++) { const x = s0 + (i * (s1 - s0)) / 4; k.bar(f, x, h0, x, h1, 0.06, dep, dep + 0.06); }
  for (const y of [h0, h1]) k.bar(f, s0, y, s1, y, 0.06, dep, dep + 0.05);
  k.use(M.trim); k.box(f, s0 - 0.15, h1, 0, s1 + 0.15, h1 + 0.12, 0.11, OUTB); k.box(f, s0 - 0.1, h0 - 0.1, 0, s1 + 0.1, h0, 0.1, OUTB);
  // deco parapet with oval medallion and mast
  k.use(M.w223);
  k.box(f, a, top, -0.3, a + 0.5, top + 0.35, 0, 31); k.box(f, b - 0.5, top, -0.3, b, top + 0.35, 0, 31);
  k.slab(f, [[a + 0.5, top], [b - 0.5, top], [c + 0.6, top + 0.3], [c - 0.6, top + 0.3]], -0.3, 0);
  k.quad(k.p(f, b, top - 1.6, -0.3), k.p(f, a, top - 1.6, -0.3), k.p(f, a, top, -0.3), k.p(f, b, top, -0.3));
  k.use(M.trim); k.slab(f, k.oval(c, top + 0.05, 0.62, 0.42, 18), -0.3, 0.1);
  k.use(P('#c8b8a0')); k.arch(f, c, top + 0.05, 0.48, 0.3, 0.05, 0.1, 0.13, 16, 0, Math.PI * 2 - 1e-3);
  k.box(f, c - 1.1, top - 0.02, 0, c + 1.1, top + 0.06, 0.06, OUTB);
  k.use(M.alu); k.post(f, c, -0.2, 0.04, top, top + 2.2, 6);
  pipe(k, f, b - 0.15, 0, top - 1.5, C('#c8c8c4'), 0.06, 0.1);
  k.use(M.w223); k.box(f, a, open, 0, a + 0.3, top, 0.08, 13); k.box(f, b - 0.3, open, 0, b, top, 0.08, 13);
  piers(k, 2, M.w223, 0.3);
  arcade(k, 2, '#ffe8d0', 0.9);
  const g = shift(f, 0, -ARC);
  inner(k, g, a, b, open, M.w223.tint!, [[a + 0.5, 0, b - 0.5, 2.9]], 0.3, '#fff0e0'); k.use(M.w223); k.reveal(g, a + 0.5, WALK, b - 0.5, 2.9, -0.15, 0);
  glazing(k, g, a + 0.5, WALK, b - 0.5, 2.9, -0.15, M.shutter, 3, 2.4);
  k.use(M.shutter); for (let s = a + 0.6; s < b - 0.5; s += 0.2) k.box(g, s, 2.45, -0.15, s + 0.04, 2.9, -0.12, 13);
  room(k, g, a + 0.5, b - 0.5, -0.17, 2.9, { tile: 'r_optic', g: 0.85, col: '#fff0e0', floor: 'f_tile', lamps: 0, depth: 2.6, lean: 0.85 });
  bin(k, f, a + 0.5, -0.4); cone(k, f, b - 0.6, -1.2);
  body(k, 2, top - 1.5, top + 0.3, M.w223, '#965640');
}

function u225(k: Kit) {
  const a = U[3], b = U[4], c = mid(3), { open, top } = HU[3], dep = -0.22, sill = 5.25, head = 6.95, w = 0.48;
  const cs = [c - 1.3, c, c + 1.3];
  unitWall(k, 3, M.w225, cs.map((x): Hole => [x - w, sill, x + w, head]));
  cs.forEach((x, j) => {
    k.use(M.w225); k.reveal(f, x - w, sill, x + w, head, dep, 0);
    if (j === 1) k.pane(f, x - w, sill, x + w, head, dep, hotel(225));
    shutters(k, f, x - w, sill, x + w, head, j === 1 ? -0.02 : dep + 0.08, M.shutter, j === 1 ? 0.6 : 0, 0, true);
  });
  k.use(M.trim);
  k.mould(f, a + 0.3, b - 0.3, [[0, head + 0.05], [0.06, head + 0.05], [0.06, head + 0.15], [0.11, head + 0.2], [0.11, head + 0.28], [0, head + 0.28]]);
  k.box(f, a + 0.3, sill - 0.12, 0, b - 0.3, sill, 0.1, OUTB);
  for (const x of [a, b - 0.32]) { k.use({ ...M.w225, wear: 0.6 }); k.box(f, x, -0.3, -0.45, x + 0.32, 0.6, 0.1, 15); k.use(M.w225); k.box(f, x, 0.6, -0.45, x + 0.32, top, 0.1, 15); }
  // stepped parapet with the brown emblem
  k.box(f, c - 0.9, top, -0.3, c + 0.9, top + 0.3, 0.02, 31);
  k.quad(k.p(f, b, top - 1.8, -0.3), k.p(f, a, top - 1.8, -0.3), k.p(f, a, top, -0.3), k.p(f, b, top, -0.3));
  k.use(M.trim); k.box(f, a - 0.02, top - 0.12, -0.35, b + 0.05, top + 0.02, 0.22, OUTB); k.box(f, c - 0.95, top + 0.25, -0.35, c + 0.95, top + 0.37, 0.22, OUTB);
  k.use(M.brown);
  for (let j = 0; j < 3; j++) { const hw = 0.6 - j * 0.1, y = top - 0.35 - j * 0.25; k.box(f, c - hw, y, 0, c + hw, y + 0.13, 0.1, OUTB); }
  k.box(f, c - 0.07, top - 1.1, 0, c + 0.07, top - 0.1, 0.12, OUTB);
  k.use(M.brown); k.post(f, c, -0.25, 0.05, top, top + 2.0, 6);
  arcade(k, 3, '#ffd8c0', 1.0);
  const g = shift(f, 0, -ARC);
  inner(k, g, a, b, open, M.w225.tint!, [[a + 0.4, 0, b - 0.4, 2.9]], 0.25, '#ffe0d0'); k.use(M.w225); k.reveal(g, a + 0.4, WALK, b - 0.4, 2.9, -0.12, 0);
  glazing(k, g, a + 0.4, WALK, b - 0.4, 2.9, -0.12, M.alu, 3);
  k.use(C('#4a2a44')); k.box(g, a + 0.4, 2.95, 0, b - 0.4, 3.4, 0.05, OUTB);
  art(k, g, 'i225', c - 0.8, 2.95, c + 0.8, 3.4, 0.06, 0.7);
  room(k, g, a + 0.4, b - 0.4, -0.14, 2.9, { tile: 'r_crystal', g: 0.95, col: '#ffe8e0', floor: 'f_tile', lamps: 0, depth: 2.6, lean: 0.85 });
  standee(k, g, 'sstand', c + 0.6, 0.7, 0.65, 1.5, 0.1, 0.5);
  bin(k, f, a + 0.6, -0.4); plant(k, f, b - 0.7, -0.6, 'small', 2, WALK, 1.4);
  lane(k, a, b, open);
}

/** Mohamed Ali Lane flank: a long front block, then a single-storey rear extension. */
function lane(k: Kit, a: number, b: number, open: number) {
  const eave = HU[3].top - 1.6, L1 = 15, ext = 3.9, wall = R('#d4d1ca', 0.3, { detail: 0.4 }), low = R('#bdb8ae', 0.7);
  k.use(M.party);
  const n = F(a, BACK, a, 0); k.rect(n, n.len - L1, -0.3, n.len - ARC, eave); k.rect(n, n.len - ARC, open, n.len, eave); k.rect(n, 0, -0.3, n.len - L1, ext);
  const s = F(b, 0, b, BACK); // s along this frame is the distance behind the front
  k.use(wall); k.rect(s, 0, open, ARC, eave);
  const wins: Hole[] = [[5.6, 5.3, 6.7, 6.9], [9.4, 5.3, 10.5, 6.9], [12.4, 5.3, 13.5, 6.9]];
  const doors: Hole[] = [[8.2, -0.3, 9.3, 2.5], [13.2, -0.3, 14.5, 2.7]];
  k.wall(s, ARC, 0.6, L1, eave, 0, [...wins, ...doors], [3.9]);
  k.use(low); k.wall(s, ARC, -0.3, L1, 0.6, 0, doors);
  wins.forEach(([p, q, r, t], j) => {
    k.use(wall); k.reveal(s, p, q, r, t, -0.2, 0);
    if (j === 1) casement(k, s, p, q, r, t, -0.2, M.shutter, hotel(900 + j, 0.35), 2, 3);
    else shutters(k, s, p, q, r, t, -0.12, M.shutter, 0, 0, true);
    k.use(M.trim); k.box(s, p - 0.15, t + 0.05, 0, r + 0.15, t + 0.13, 0.3, OUTB); k.box(s, p - 0.08, q - 0.1, 0, r + 0.08, q, 0.08, OUTB);
  });
  doors.forEach(([p, , r, t], j) => {
    k.use(wall); k.reveal(s, p, 0, r, t, -0.2, 0);
    k.use(PT(j ? '#5a3430' : '#d4d4d0')); k.rect(s, p, 0, r, t, -0.2);
    k.use(M.iron); k.box(s, r - 0.22, 1.0, -0.2, r - 0.17, 1.3, -0.14);
    k.use(M.kerb); k.box(s, p - 0.1, -0.3, 0, r + 0.1, 0.15, 0.3);
  });
  // barrel canopy over the side entrance
  k.use(Fab('#6a3434'));
  const arc = (i: number, x: number) => { const t = (i / 6) * Math.PI / 2; return k.p(s, x, 2.8 + Math.cos(t) * 0.6, Math.sin(t) * 0.7); };
  for (let i = 0; i < 6; i++) k.quadT(arc(i, 13.0), arc(i, 14.7), arc(i + 1, 14.7), arc(i + 1, 13.0), [s.n[0], 1, s.n[1]]);
  for (const [x, g] of [[13.0, -1], [14.7, 1]]) k.polyT([k.p(s, x, 2.8, 0), ...[0, 1, 2, 3, 4, 5, 6].map((i) => arc(i, x))], [s.t[0] * g, 0, s.t[1] * g]);
  k.flat(s, 13.0, 0, 14.7, 0.7, 2.8, true);
  // poster near the corner
  k.use(C('#3a3430')); k.box(s, 2.8, 4.2, 0, 4.6, 7.2, 0.05, OUTB);
  picture(k, s, 3.7, 5.7, 1.7, 2.9, '#3a3430', '#a08a68', 0.02);
  k.use(C('#2a2624')); k.box(s, 3.3, 1.2, 0, 4.0, 2.6, 0.04, OUTB);
  k.sign(s, 3.38, 1.8, 3.92, 2.0, 0.06, 'SUSUFU', '#e0c8a0', 0.5, 'serif');
  ac(k, s, 7.5, 5.5); ac(k, s, 11.4, 5.4); ac(k, s, 11.4, 6.3);
  pipe(k, s, 8.0, 0, eave, C('#c0c0bc')); pipe(k, s, 14.85, 0, eave, C('#c0c0bc'));
  k.use(M.trim); k.box(s, 0, 3.9, 0, L1, 4.02, 0.06, OUTB);
  // rear extension
  const ex: Hole[] = [[17, -0.3, 18.5, 2.6], [20.8, -0.3, 23.6, 2.9]];
  k.use(wall); k.wall(s, L1, 0.6, s.len, ext, 0, ex);
  k.use(low); k.wall(s, L1, -0.3, s.len, 0.6, 0, ex);
  k.use(M.trim); k.box(s, L1, ext - 0.1, -0.2, s.len, ext + 0.05, 0.05, OUTB);
  for (const [p, , r, t] of ex) { k.use(wall); k.reveal(s, p, 0, r, t, -0.18, 0); }
  k.pane(s, 17, 0, 18.5, 2.6, -0.18, { room: 'kopitiam', lit: 0.3, kelvin: 3000, seed: 77, reflect: 0.4 });
  k.use(M.iron); k.bar(s, 17.75, 0, 17.75, 2.6, 0.06, -0.18, -0.12); k.bar(s, 17, 2.2, 18.5, 2.2, 0.06, -0.18, -0.12);
  k.use(C('#cfcfca', { wear: 0.4 })); k.rect(s, 20.8, 0, 23.6, 2.9, -0.18);
  k.use(M.shutter);
  for (let i = 0; i <= 3; i++) { const x = 20.85 + i * 0.9; k.box(s, x - 0.05, 0, -0.18, x + 0.05, 2.9, -0.13, 13); }
  for (let j = 0; j <= 4; j++) k.box(s, 20.8, 0.1 + j * 0.67, -0.18, 23.6, 0.2 + j * 0.67, -0.14, 49);
  for (const p of [6.5, 24.4]) { k.use(M.iron); k.box(s, p - 0.03, 3.2, 0, p + 0.03, 3.26, 0.3); k.use(M.lamp); k.box(s, p - 0.1, 2.95, 0.2, p + 0.1, 3.2, 0.4, 63); k.light(k.p(s, p, 2.8, 0.6), '#ffc890', 0.6, 6); }
  k.use(M.roof); k.flat(f, a, BACK, b, -L1, ext - 0.05);
  // set-back upper room on the extension roof
  k.use(wall); k.box(f, a + 0.2, ext - 0.05, -22, b - 1.6, 6.4, -L1, 30);
  k.use(clay('#965640')); k.quad(k.p(f, b - 1.2, 6.3, -22.3), k.p(f, b - 1.2, 6.3, -L1), k.p(f, a + 0.2, 7.6, -L1), k.p(f, a + 0.2, 7.6, -22.3));
  k.use(wall); k.polyT([k.p(f, a + 0.2, 6.4, -22), k.p(f, b - 1.6, 6.4, -22), k.p(f, a + 0.2, 7.55, -22)], [-f.n[0], 0, -f.n[1]]);
  k.rect(F(a + 0.2, -22, a + 0.2, -L1), 0, 6.4, 7, 7.55);
  k.pane(s, 17, 4.8, 20.5, 5.9, -1.58, { ...hotel(227), bars: [4, 2], frame: [0.1, 0.05], frameColor: '#dcdad3' });
  gable(k, f, a, b, -0.3, -L1, eave, eave + 2.4, wall, '#a06048');
  const r1 = F(b, -L1, a, -L1); k.use(wall); k.rect(r1, 0, ext - 0.1, r1.len, eave);
  k.pane(r1, 0.3, 6.6, 1.4, 7.8, 0.02, { ...hotel(226), bars: [2, 2] });
  ac(k, r1, 0.8, 4.6);
  firebreak(k, f, a, -0.3, -11, HU[2].top - 1.5, HU[2].top + 0.3, M.party);
}

/** Rear walls on the back lane. */
function rear(k: Kit) {
  const g = F(U[4], BACK, B0, BACK), at = (u: number) => U[4] - u;
  const segs: [number, number, number][] = [[U[3], U[4], 3.9], [U[2], U[3], 6.6], [U[1], U[2], 6.6], [U[0], U[1], 6.6], [B0, U[0], HB.top]];
  for (const [a, b, t] of segs) { k.use(M.rear); k.rect(g, at(b), 0.7, at(a), t); k.use(M.foot); k.rect(g, at(b), -0.3, at(a), 0.7); }
  let i = 0;
  for (let u = 3.2; u < 31; u += 4.4, i++) {
    const s = at(u);
    k.use(PT(i % 2 ? '#5a6a60' : '#8a8a84')); k.box(g, s - 0.6, 0, 0, s + 0.6, 2.3, 0.05);
    k.pane(g, s - 0.7, 4.3, s + 0.7, 5.6, 0.02, { ...hotel(500 + i, i === 2 ? 0.4 : 0), bars: [2, 2] });
    ac(k, g, s + 1.4, 3.2);
    pipe(k, g, s - 1.8, 0, 6.5, C('#9a9890'));
    if (u < 17) k.pane(g, s - 0.7, 7.6, s + 0.7, 8.9, 0.02, { ...hotel(600 + i), bars: [2, 2] });
  }
}

export function row(k: Kit) { u219(k); u221(k); u223(k); u225(k); rowSigns(k); rear(k); }
