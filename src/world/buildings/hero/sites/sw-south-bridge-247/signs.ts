// Signs on the street face, shared by LOD0 and LOD1.
import { disc } from './common';
import { ROW } from './kit';
import type { Kit } from './kit';
import { C, M } from './look';
import { REC265, U, mid } from './plan';
import { blade, board } from './props';

const f = ROW;

export function signs(k: Kit) {
  // 247: Atasbid banner
  board(k, f, U[0] + 0.3, 3.5, U[1] - 0.35, 4.5, 0.1, 0.16, 'atasbid', 0.12, C('#34343a'));

  // 249: raised name and tall blade
  k.letters(f, 'zijing', mid(1), 4.0, 0, C('#eef0ee', { glow: 0.2, glowColor: '#fff4e8' }));
  blade(k, f, U[1] + 0.2, 4.7, 9.6, 0.85, 'ziblade', 1.0, C('#c8c8c4'), 0.3);

  // 251, 253: On Cheong plaques
  for (const [i, y] of [[2, 4.6], [3, 4.9]]) { const c = mid(i); board(k, f, c - 0.6, y - 0.6, c + 0.6, y + 0.6, 0, 0.1, 'oncheong', 1.1, C('#3e5444')); }
  blade(k, f, U[3] + 0.25, 9.5, 10.6, 1.1, 'oncheong', 1.1, C('#3e5444'), 0.3);

  // 255: Heng Fatt, an unlit painted board
  let a = U[4], b = U[5], c = mid(4);
  board(k, f, a + 0.2, 3.78, b - 0.2, 5.17, 0, 0.25, 'hengfatt', 0.05, C('#8a7a72'));
  k.sign(f, c - 1.6, 7.8, c - 0.8, 8.6, 0.32, '當', '#c4b8a0', 0, 'serif');
  k.sign(f, c + 0.8, 7.8, c + 1.6, 8.6, 0.32, '恒', '#c4b8a0', 0, 'serif');
  if (k.near) for (const e of [-1.7, 0, 1.7]) {
    k.use(M.iron); k.rod(k.p(f, c + e, 5.17, 0.1), k.p(f, c + e, 5.65, 0.7), 0.015, 4);
    k.use(C('#4a4a4c')); k.box(f, c + e - 0.12, 5.5, 0.65, c + e + 0.12, 5.7, 0.78, 63);
  }
  disc(k, f, b - 0.2, 6.7, 0.5, 'dang', 0.3, C('#b8b4ac'), 0.3);

  // 257: Kim Joo Guan
  b = U[6]; c = mid(5);
  board(k, f, c - 1.05, 3.75, c + 1.05, 4.85, 0.05, 0.3, 'kjg', 1.0, C('#8a7e78'));
  blade(k, f, b - 0.3, 3.75, 4.2, 1.0, 'kjgblade', 0.8, C('#7a706a'), 0.2);

  // 259: Atelier
  a = U[6]; c = mid(6);
  blade(k, f, a + 0.25, 5.0, 7.2, 0.6, 'hostel', 0.18, M.iron, 0.2);
  k.letters(f, 'atelier', c, 3.93, 0, C('#cfc6b4', { rough: 0.4, glow: 2.2, glowColor: '#fff0d8' }));

  // 263: Coller
  disc(k, f, U[8] + 0.2, 4.5, 0.38, 'coller', 0.2, M.iron, 0.15);

  // 265: Industrious
  k.letters(f, 'industrious', mid(9), 4.0, REC265, C('#d8d4c0', { rough: 0.5, glow: 0.9, glowColor: '#fff0d8' }));
}
