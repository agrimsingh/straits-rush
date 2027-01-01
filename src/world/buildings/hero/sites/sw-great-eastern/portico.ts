// The Doric portico in the recess on Pickering Street.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { FLR } from './ground';
import type { Hole, Kit } from './kit';
import { art, C, lamp, M, shopGlass, sunk } from './look';
import { contact, down, letters, logo } from './parts';
import { BACKV, F, FRONT, MID, NOTCH, TOP, V0 } from './plan';

const STY = 0.75; // stylobate
const CAP = 10.6, ENT = 14.6, APEX = 18.2;
const E0 = 3.5, E1 = 36.5, CD = -2.2, BACK = -(BACKV - V0);

/** Fluted, tapering shaft. */
function shaft(k: Kit, x: number, z: number, r0: number, r1: number, h0: number, h1: number) {
  const N = 20, pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  const prof = [[0, 1, 0], [0.15, 1, 0.4], [0.575, 0.93, 0], [1, 1, -0.4]];
  for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) {
    const b = pos.length;
    for (const [t, rr, tilt] of [prof[j], prof[j + 1]]) {
      const a = ((i + t) / N) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a), na = a + (j ? tilt : 0);
      const n: Vec3 = [Math.cos(na), 0, -Math.sin(na)];
      for (const [q, y] of [[0, h0], [0.4, h0 + (h1 - h0) * 0.4], [1, h1]]) {
        const r = (r0 + (r1 - r0) * q * q) * rr;
        pos.push([x + c * r, k.g + y, z + s * r]); nn.push(n); uv.push([a * r0, y]);
      }
    }
    for (let q = 0; q < 2; q++) idx.push(b + q, b + q + 3, b + q + 4, b + q, b + q + 4, b + q + 1);
  }
  k.m.raw(pos, nn, uv, idx);
}

function column(k: Kit, f: HeroFrame, s: number) {
  const [x, , z] = k.p(f, s, 0, CD);
  k.use(M.column);
  if (k.far) { k.box(f, s - 0.9, STY, CD - 0.9, s + 0.9, CAP, CD + 0.9, 1); return; }
  if (!k.near) { k.cyl(x, z, 1.0, STY, CAP, 8, 0.88, false); return; }
  k.bevel(f, s - 1.25, STY, CD - 1.25, s + 1.25, STY + 0.35, CD + 1.25, 0.05); k.box(f, s - 1.25, STY, CD - 1.25, s + 1.25, STY + 0.35, CD, 2);
  k.cyl(x, z, 1.18, STY + 0.35, STY + 0.55, 24, 1.15, false); k.cyl(x, z, 1.15, STY + 0.55, STY + 0.7, 24, 1.02, false);
  shaft(k, x, z, 1.02, 0.88, STY + 0.7, CAP - 0.9);
  k.cyl(x, z, 0.93, CAP - 0.95, CAP - 0.8, 24, 0.93, false);
  k.cyl(x, z, 0.9, CAP - 0.8, CAP - 0.35, 24, 1.2, false);
  k.box(f, s - 1.25, CAP - 0.35, CD - 1.25, s + 1.25, CAP, CD + 1.25, 47);
  contact(k, f, s, CD, 2.2, STY, 0.5);
  k.light(k.p(f, s, STY + 0.4, CD + 2.0), C.wash, 0.9, 10, [-f.n[0] * 0.35, 1, -f.n[1] * 0.35], 0.6);
}

export function portico(k: Kit) {
  const f = FRONT, L = f.len, c = L / 2, D = -1.0;
  // Side walls of the recess.
  for (const g of [F(MID + NOTCH, V0, MID + NOTCH, BACKV), F(MID - NOTCH, BACKV, MID - NOTCH, V0)]) { k.use(M.stone); k.rect(g, 0, -1, g.len, TOP); }
  // Steps and floor.
  k.use(M.pave);
  if (k.near) for (let i = 0; i < 4; i++) k.box(f, 0, -1, BACK, L, FLR + (i + 1) * 0.15, 0.6 - i * 0.4, 17);
  else k.box(f, 0, -1, BACK, L, STY, 0, 17);

  // Back wall with the tall lobby opening.
  const main: Hole = [c - 6.5, STY, c + 6.5, 8.2], sides: Hole[] = [[2, STY, 10, 5.2], [L - 10, STY, L - 2, 5.2]];
  const holes = [main, ...sides];
  k.use({ ...M.stone, bounce: 0.6 }); k.wall(f, 0, STY, L, TOP, BACK, k.far ? [] : holes);
  for (const o of holes) {
    const w = shopGlass(o[0] * 7 + 3, 0.7, { room: o === main ? 'lobby' : 'shop', kelvin: 3000, depth: 10 });
    if (k.far) { k.pane(f, ...o, BACK + 0.05, w); continue; }
    k.use(sunk(M.trim, 0.7)); k.reveal(f, ...o, BACK - 0.8, BACK);
    if (o === main && k.near) hall(k, f, o, BACK - 0.8);
    else k.pane(f, ...o, BACK - 0.8, w);
    if (k.near && o !== main) { k.use(M.bronze); for (let x = o[0] + 2; x < o[2] - 1; x += 2) k.bar(f, x, o[1], x, o[3], 0.08, BACK - 0.8, BACK - 0.7); }
  }
  if (k.near) {
    // Red lettering on a plinth before the doors.
    k.use(M.dark); k.box(f, c - 3.2, STY, -6.2, c + 3.2, STY + 0.5, -5.6, 31);
    k.sign(f, c - 3, STY + 0.55, c + 3, STY + 1.35, -5.8, 'Reach for Greatness', '#b8323a', 0.6, 'serif');
  }

  for (let i = 0; i < 6; i++) column(k, f, E0 + 1.5 + (i * (E1 - E0 - 3)) / 5);

  // Entablature.
  k.use(M.soffit); k.floor(f, E0, BACK, E1, D, CAP, true);
  if (k.near) for (let i = 0; i < 5; i++) {
    const x = E0 + 1.5 + ((i + 0.5) * (E1 - E0 - 3)) / 5;
    for (const z of [-4.5, -8.5]) { down(k, f, x - 1, CAP, z); down(k, f, x + 1, CAP, z); }
    k.light(k.p(f, x, CAP - 0.6, -6.5), C.warm, 1.1, 12, [0, -1, 0], 1.3);
  }
  k.spill(k.p(f, c, 4, 1.5), C.warm, 1.4, 12);
  k.use(M.trim); k.box(f, E0, CAP, BACK, E1, ENT, D, 13);
  k.use(M.deck); k.floor(f, E0, BACK, E1, D - 1.5, ENT);
  if (!k.far) {
    k.use(M.trim);
    k.mould(f, E0, E1, [[D, 12.0], [D + 0.12, 12.0], [D + 0.12, 12.2], [D, 12.2]], 0, 0);
    k.mould(f, E0, E1, [[D, 13.8], [D + 0.3, 13.9], [D + 0.7, 14.15], [D + 0.7, ENT], [D, ENT]], 0, 0);
  }
  if (k.near) {
    // Triglyphs and dentils.
    for (let i = 0; i <= 10; i++) {
      const x = E0 + 1.5 + (i * (E1 - E0 - 3)) / 10;
      for (const o of [-0.42, 0, 0.42]) k.bevel(f, x + o - 0.14, 12.2, D, x + o + 0.14, 13.8, D + 0.12, 0.05, 45);
      k.box(f, x - 0.6, 11.85, D, x + 0.6, 12.0, D + 0.1, 45);
    }
    for (let x = E0 + 0.2; x < E1 - 0.2; x += 0.45) k.box(f, x, 13.72, D + 0.1, x + 0.22, 13.95, D + 0.42, 45);
    // Glass canopies either side.
    for (const [a, b] of [[0, E0], [E1, L]]) { k.use({ mat: 'glass-clear', tint: '#a8c0b8', frost: 0.3 }); k.floor(f, a, BACK, b, D, 13.2); k.use(M.alu); for (let z = D; z > BACK; z -= 2.2) k.box(f, a, 13.05, z - 0.05, b, 13.2, z + 0.05, 47); }
  }
  k.use(M.ink);
  if (!k.far) letters(k, f, 'sans', 'GREAT EASTERN CENTRE', E0 + 3, 10.95, 0.75, E1 - E0 - 6, D, D + 0.08, k.near, true);

  // Pediment.
  const tri: [number, number][] = [[E0, ENT], [E1, ENT], [c, APEX]];
  k.use(M.trim);
  if (k.far) { k.shape(f, tri, D); return; }
  k.slab(f, tri, D - 1.5, D);
  k.bar(f, E0 - 0.3, ENT - 0.05, c, APEX + 0.05, 0.45, D, D + 0.6); k.bar(f, c, APEX + 0.05, E1 + 0.3, ENT - 0.05, 0.45, D, D + 0.6);
  if (k.near) {
    logo(k, f, c - 2.3, ENT + 0.95, 1.5, D, sunk(M.trim, 0.85));
    k.sign(f, c - 2.4, ENT + 0.2, c + 2.4, ENT + 0.85, D + 0.05, '大東方中心', '#7a7068', 0.05, 'serif');
    for (const x of [c - 8, c, c + 8]) k.light(k.p(f, x, 11, 6), C.wash, 1.0, 18, [-f.n[0], 0.5, -f.n[1]], 0.8);
  }
}

function hall(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number) {
  const b = d - 9, c = (s0 + s1) / 2;
  const inn = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'marble', tint, rough: 0.4, indoor: 0.6, ...o });
  k.use(inn('#b8ac9c', { mat: 'granite-polished', rough: 0.2 })); k.fineFloor(f, s0, b, s1, d, h0, false, 1.5);
  k.use(inn('#d8ccb8', { mat: 'plaster' })); k.fineFloor(f, s0, b, s1, d, h1, true, 1.5);
  k.use(inn('#c8b8a0')); k.fine(f, s0, h0, s1, h1, b, 1.5);
  k.mesh(k.p(f, s0, h0, d), k.p(f, s0, h0, b), k.p(f, s0, h1, b), k.p(f, s0, h1, d), 1.5);
  k.mesh(k.p(f, s1, h0, b), k.p(f, s1, h0, d), k.p(f, s1, h1, d), k.p(f, s1, h1, b), 1.5);
  k.use(art('art', { indoor: 0.7, glow: 0.4, glowColor: '#ffd8a8', fill: 0.4 })); k.rect(f, c - 4, h0 + 0.8, c + 4, h0 + 6.8, b + 0.05);
  k.use(inn('#5a4636', { mat: 'timber' })); k.box(f, c - 2.5, h0, b + 2, c + 2.5, h0 + 1.1, b + 2.8, 29);
  // Cluster of pendant lamps.
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, r = 0.4 + (i % 5) * 0.45, x = c + Math.cos(a) * r, z = d - 4.5 + Math.sin(a) * r, y = h1 - 1.6 - (i % 4) * 0.45;
    k.use(M.dark); k.box(f, x - 0.01, y + 0.5, z - 0.01, x + 0.01, h1, z + 0.01, 5);
    k.use(lamp('#ffc070', 2.2, '#e8c890')); k.box(f, x - 0.06, y, z - 0.06, x + 0.06, y + 0.5, z + 0.06, 47);
  }
  for (const x of [c - 3.5, c + 3.5]) k.light(k.p(f, x, h1 - 1.5, d - 4.5), '#ffcc90', 1.6, 11);
  k.use(M.glass); k.rect(f, s0, h0, s1, h1, d);
  k.use(M.bronze);
  for (let i = 1; i < 6; i++) { const x = s0 + ((s1 - s0) * i) / 6; k.bar(f, x, h0, x, h1, 0.1, d, d + 0.12); }
  for (const y of [h0 + 3.2, h0 + 5.4]) k.box(f, s0, y, d, s1, y + 0.12, d + 0.12, 49);
}
