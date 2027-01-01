// 211-217 South Bridge Road: Art Deco block, BEAT. Arts Hostel over Chuan Yang Ji.
import { art, bladeT, disc, fascia, field, inner as innerWall, pierSkin, room, signT, standee, wallT, way } from './art';
import type { HeroFrame } from '../../api';
import { F, OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, G, M, P, PT, R, T } from './look';
import { ARC, B0, B1, BACK, BW, HB } from './plan';
import { WALK, bin, casement, firebreak, gable, glazing, lantern, pipe, plant } from './props';

const X = (i: number) => B0 + i * BW;
const MID = X(2);
const WIN0 = 6.25, WIN1 = 7.7;

function vent(k: Kit, f: HeroFrame, s: number, h: number) {
  k.use(M.void); k.shape(f, [[s - 0.07, h - 0.08], [s + 0.07, h - 0.08], [s + 0.07, h + 0.1]], 0.01);
  k.use(P('#c9c6c0')); k.bar(f, s - 0.09, h - 0.1, s + 0.09, h - 0.1, 0.04, 0, 0.03);
}

/** Upper wall of the block, with its halo-lit lettering baked in. */
export function beatWall(k: Kit, holes: Hole[] = []) {
  [[B0, MID], [MID, B1]].forEach(([a, b], i) => field(k, ROW, wallT(`wb${i}`, M.wBeat.tint!, 0.4, '#e8ecff'), [a, HB.open, b, HB.top], holes));
}

export function beatSigns(k: Kit) {
  const f = ROW;
  // 211-213 fascia
  fascia(k, f, 'orange', B0 + 0.3, HB.open, MID - 0.3, 4.62, 0.14, C('#a8561e'), 1.0, '#c27a48');
  // 215-217 roundels
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
    const s = X(2 + j) + 0.95 + (i * (BW - 1.9)) / 3, h = 5.15;
    if (k.near) { k.use(C('#c8b8b0')); k.slab(f, k.oval(s, h, 0.34, 0.34, 16), 0, 0.07); }
    k.tex(signT(`o${j * 4 + i}`, 0.9, '#8a3a34', '#ffd8c8')); disc(k, f, s, h, 0.34, 0.08, k.near ? 16 : 10);
  }
  // hostel lettering
  k.sign(f, MID + 0.7, 9.3, MID + 2.6, 9.95, 0.03, 'BEAT.', '#2c2c2e', 0.3);
  k.sign(f, MID + 2.8, 9.25, MID + 4.0, 9.9, 0.03, 'Arts', '#2c2c2e', 0.3, 'serif');
  k.sign(f, MID + 0.7, 8.55, MID + 3.2, 8.88, 0.03, 'H O S T E L', '#2c2c2e', 0.3);
  k.sign(f, X(3) + 1.0, 8.55, B1 - 0.7, 8.88, 0.03, 'CHINATOWN', '#2c2c2e', 0.3);
  // blades
  bladeT(k, f, 'hostel', B0 + 0.75, 4.75, 8.05, 0.78, M.steel, 0.45, 0.3, '#c8d0d4');
  bladeT(k, f, 'cyb', MID + 0.6, 6.2, 8.1, 0.85, M.alu, 1.1, 0.3, '#a01c14');
  bladeT(k, f, 'event', B1 - 0.3, 4.6, 7.5, 1.0, M.steel, 0.45, 0.35, '#3a3c68', 0.02);
}

export function beat(k: Kit) {
  const f = ROW, { open, top } = HB, dep = -0.25;
  // ----- upper wall -----
  const holes: Hole[] = [], wins: [number, number, boolean][] = [];
  for (let i = 0; i < 4; i++) for (const e of [-1, 1]) wins.push([X(i) + BW / 2 + e * 1.0, 0.55, i >= 2]);
  for (const [c, w] of wins) holes.push([c - w, WIN0, c + w, WIN1]);
  beatWall(k, holes);
  wins.forEach(([c, w, framed], i) => {
    k.use(framed ? M.maroon : M.wBeat); k.reveal(f, c - w, WIN0, c + w, WIN1, dep, 0);
    casement(k, f, c - w, WIN0, c + w, WIN1, dep, C('#8d8a80'), i === 5 ? 'win1' : { room: i % 2 ? 'home' : 'hotel', lit: 0, kelvin: 3200 + i * 150, blind: 0.4 + (i % 3) * 0.2, seed: 300 + i, reflect: 0.5 }, 2, 4);
    k.use(M.maroonT);
    if (framed) {
      const t = 0.13;
      k.box(f, c - w - t, WIN0 - t, 0, c - w, WIN1 + t, 0.12, OUTB); k.box(f, c + w, WIN0 - t, 0, c + w + t, WIN1 + t, 0.12, OUTB);
      k.box(f, c - w, WIN1, 0, c + w, WIN1 + t, 0.12, 49); k.box(f, c - w, WIN0 - t, 0, c + w, WIN0, 0.12, 49);
      k.box(f, c - w + 0.1, WIN1 + 0.3, 0, c + w - 0.1, WIN1 + 0.45, 0.05, OUTB);
      k.use(M.void); k.rect(f, c - w + 0.15, WIN1 + 0.34, c + w - 0.15, WIN1 + 0.41, 0.055);
    }
  });
  k.use(M.maroonT); k.box(f, B0, WIN0 - 0.14, 0, MID, WIN0, 0.1, OUTB);
  // vent pattern
  for (let r = 0; r < 3; r++) for (let s = B0 + 1.1 + (r % 2) * 0.5; s < MID - 0.7; s += 1.0) vent(k, f, s, 8.45 + r * 0.7);
  // deco line motif with a house peak
  const pk = X(3) + 0.5, ly = 9.05;
  k.use(C('#3a3a3c'));
  k.bar(f, MID + 0.6, ly, pk - 0.3, ly, 0.08, 0, 0.04); k.bar(f, pk + 0.3, ly, B1 - 0.6, ly, 0.08, 0, 0.04);
  k.bar(f, pk - 0.3, ly, pk - 0.3, ly + 0.3, 0.08, 0, 0.04); k.bar(f, pk + 0.3, ly, pk + 0.3, ly + 0.3, 0.08, 0, 0.04);
  k.bar(f, pk - 0.32, ly + 0.28, pk, ly + 0.6, 0.08, 0, 0.04); k.bar(f, pk + 0.32, ly + 0.28, pk, ly + 0.6, 0.08, 0, 0.04);
  k.use(M.maroon); k.slab(f, [[pk - 0.45, top + 0.1], [pk - 0.4, top - 0.4], [pk, top - 0.75], [pk + 0.4, top - 0.4], [pk + 0.45, top + 0.1]], -0.2, 0.15);
  k.use(M.gold); k.slab(f, k.oval(pk, top - 0.3, 0.16, 0.16, 10), 0.15, 0.2);
  // coping and pilasters
  k.use(M.maroon); k.box(f, B0, top - 0.1, -0.3, B1, top + 0.06, 0.08, 63 & ~12);
  k.use(M.wBeat); k.quad(k.p(f, B1, top - 1.2, -0.25), k.p(f, B0, top - 1.2, -0.25), k.p(f, B0, top, -0.25), k.p(f, B1, top, -0.25));
  for (const x of [B0 + 0.22, MID, B1 - 0.22]) {
    k.use({ ...M.maroon, wear: 0.6 }); k.bevel(f, x - 0.25, -0.3, -0.55, x + 0.25, 0.7, 0.12, 0.04, 15);
    k.use(M.maroon); k.bevel(f, x - 0.25, 0.7, -0.55, x + 0.25, top + 0.15, 0.12, 0.04, 31);
    k.box(f, x - 0.3, top + 0.1, -0.55, x + 0.3, top + 0.25, 0.17, OUTB);
    for (const e of x === MID ? [-1, 1] : [x < MID ? 1 : -1]) {
      pipe(k, f, x + e * 0.36, 0, 8.6, M.maroonT, 0.075, 0.14);
      k.rod(k.p(f, x + e * 0.36, 8.6, 0.14), k.p(f, x + e * 0.1, 8.95, 0.14), 0.075, 8);
    }
  }
  for (const x of [X(1), X(3)]) {
    k.use({ ...M.maroon, wear: 0.6 }); k.bevel(f, x - 0.3, -0.3, -0.8, x + 0.3, 0.7, 0.02, 0.04, 15);
    k.use(M.maroon); k.bevel(f, x - 0.3, 0.7, -0.8, x + 0.3, open + 0.1, 0.02, 0.04, 15);
    pierSkin(k, f, x - 0.3, -0.8, -0.02, open, M.maroon.tint!, 0.3);
  }
  k.use(M.maroon); k.box(f, X(3) - 0.3, open, 0, X(3) + 0.3, 8.4, 0.14, OUTB);
  k.stack(f, X(3) - 0.15, 2.3, X(3) + 0.15, 3.3, 0.04, '215', '#ece6da', 0.3, 'sans');
  k.stack(k.side(f, X(3) - 0.3, -0.7, -0.1, -1), 0.15, 2.3, 0.45, 3.3, 0.02, '215', '#ece6da', 0.3, 'sans');
  beatSigns(k);

  // ----- five-foot way -----
  way(k, f, B0, B1, ARC, open, '#ffd0a0', 0.35);
  for (let i = 0; i < 4; i++) {
    const c = X(i) + BW / 2;
    lantern(k, f, c + (i % 2 ? 0.4 : -0.3), open - 0.5, -1.2, open, 0.4);
    k.light(k.p(f, c, open - 1.1, -1.3), '#ffc090', 0.8, 7);
    k.use(M.lamp); for (const e of [-1.3, 1.3]) k.flat(f, c + e - 0.08, -0.7, c + e + 0.08, -0.54, open - 0.01, true);
  }
  k.spill(f, X(1) + 1, 3.3, '#ffb070', 1.2, true); k.spill(f, X(3) + 1.5, 3.3, '#ffb880', 1.0);
  // ----- shopfront -----
  const g = shift(f, 0, -ARC), inner = P('#d8d2c6', 0.08), gt = 2.85;
  const ops: Hole[] = [[B0 + 1.7, 0, MID - 0.7, gt], [MID + 0.5, 0.5, X(3) - 0.5, gt], [X(3) + 0.45, 0.5, X(3) + 2.4, gt], [X(3) + 2.7, 0, B1 - 0.45, gt]];
  innerWall(k, g, B0, B1, open, inner.tint!, ops, 0.3, '#ffd4b0');
  for (const [a, y, b, t] of ops) { k.use(inner); k.reveal(g, a, Math.max(y, WALK), b, t, -0.15, 0); }
  glazing(k, g, ops[0][0], WALK, ops[0][2], gt, -0.15, M.steel, 4, 2.4);
  glazing(k, g, ops[1][0], 0.5, ops[1][2], gt, -0.15, M.steel, 2);
  glazing(k, g, ops[2][0], 0.5, ops[2][2], gt, -0.15, M.steel, 2);
  glazing(k, g, ops[3][0], WALK, ops[3][2], gt, -0.15, T('#6a4030'), 1, 2.4);
  art(k, g, 'food0', ops[1][0] + 0.04, 0.55, ops[1][2] - 0.04, 1.7, -0.17, 0.45, '#c8c4bc');
  art(k, g, 'food1', ops[2][0] + 0.04, 0.55, ops[2][2] - 0.04, 1.6, -0.17, 0.45, '#c8c4bc');
  // hostel door
  k.use(PT('#34363a')); k.box(g, B0 + 0.45, WALK, 0, B0 + 1.5, 2.5, 0.04);
  k.use(G('#e8e8e8', 0.8)); k.box(g, B0 + 0.4, 2.6, 0, B0 + 1.55, 3.0, 0.08, OUTB);
  k.sign(g, B0 + 0.5, 2.68, B0 + 1.45, 2.92, 0.1, 'BEAT.', '#222222', 0.2);
  // maroon lattice transom and plaques
  k.tex(signT('lattice', 0.4, '#6a2a26')); k.crop(g, ops[0][0], gt + 0.05, ops[0][2], gt + 0.4, 0.01, [0, 0, ops[0][2] - ops[0][0], 1]);
  for (const c of [X(0) + BW / 2 + 0.6, X(1) + BW / 2]) fascia(k, g, 'plaque', c - 0.7, gt + 0.3, c + 0.7, gt + 0.85, 0.06, C('#5a2420'), 0.7);
  [B0 + 1.98, MID - 0.45].forEach((s, i) => fascia(k, g, `cp${i}`, s - 0.2, 0.6, s + 0.2, 2.8, 0.04, C('#9a3a22'), 0.6, '#9a3a22', -0.1));
  standee(k, g, 'menu', X(1) - 1.2, 0.4, 0.7, 1.0, 0.8, 0.5);
  standee(k, g, 'stand', MID - 1.3, 0.5, 0.75, 1.8, 0.08, 0.45);
  plant(k, f, B1 - 0.9, -0.6, 'tall', 0); plant(k, f, X(3) + 0.8, -0.5, 'bush', 1); bin(k, f, X(3) - 0.9, -0.45);

  // ----- dining rooms -----
  const half = (ops[0][0] + ops[0][2]) / 2;
  room(k, g, ops[0][0], half, -0.17, gt, { tile: 'r_mutton', g: 0.9, col: '#ffdcb4', fit: 'table', seat: '#7a2a22', depth: 2.6, lean: 0.85 });
  room(k, g, half, ops[0][2], -0.17, gt, { tile: 'r_hotpot', g: 0.9, col: '#ffdcb4', seat: '#7a2a22', depth: 2.6, lean: 0.85, ceil: 'c_dark' });
  room(k, g, ops[1][0], ops[1][2], -0.19, gt, { tile: 'r_noodle', g: 0.8, col: '#ffe0c0', floor: 'f_tile', u: 0.2 });
  room(k, g, ops[2][0], ops[3][2], -0.19, gt, { tile: 'r_noodle', g: 0.8, col: '#ffe0c0', floor: 'f_tile', u: 0.8 });

  // ----- body -----
  k.use(R('#c4bfb6', 0.45));
  const south = F(B1, 0, B1, BACK);
  k.rect(south, ARC, -0.3, south.len, top); k.rect(south, 0, open, ARC, top);
  const north = F(B0, BACK, B0, 0); k.rect(north, 0, -0.3, north.len - ARC, top);
  k.use(M.roof); k.flat(f, B0, BACK, B1, -0.25, top - 1.0);
  // pitched roofs behind the parapet, as on the neighbouring terraces
  for (let i = 0; i < 2; i++) {
    const a = X(i * 2) + 0.2, b = X(i * 2 + 2) - 0.2;
    gable(k, f, a, b, -1.2, -12, top - 1, top + 0.9, M.party, i ? '#965640' : '#8c5442', true);
    gable(k, f, a, b, -16, BACK + 0.4, top - 1, top + 0.4, M.party, '#7e5446', false);
  }
  firebreak(k, f, MID, -1.2, -12, top - 1, top + 0.9, M.party, 0.3);
  k.use(M.party); for (const x of [B0, B1 - 0.25]) k.box(f, x, top - 1, BACK, x + 0.25, top, -0.25, 31);
  k.use(C('#9aa0a4')); k.post(f, MID + 3, -14, 0.8, top - 1, top + 0.3, 10, 0.8, true);
  k.use(M.ac); k.box(f, B0 + 3, top - 1, -15, B0 + 5, top - 0.1, -13.5, 31);
}
