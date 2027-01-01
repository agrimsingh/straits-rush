// Five-foot way, the four shops and their signs.
import type { Hex, Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { A, C, Fab, M, T, skin, lit } from './look';
import { ARC, OPEN, SILL, U, mid } from './plan';
import { WALK, awning, bin, bistro, blade, board, glazing, hinge, plant, vase } from './props';

interface Shop { tile: string; avg: Hex; wall: Hex; floor: Hex; light: Hex; glow: number; depth: number }
const SHOPS: Shop[] = [
  { tile: 'cafe', avg: '#8a7058', wall: '#cdbb9c', floor: '#8a8078', light: '#ffd8a8', glow: 0.55, depth: 2.4 },
  { tile: 'furniture', avg: '#4a382c', wall: '#8a7460', floor: '#5a4636', light: '#ffc890', glow: 0.7, depth: 2.8 },
  { tile: 'frames', avg: '#8a7050', wall: '#c8b898', floor: '#8a8478', light: '#f4f4ff', glow: 0.6, depth: 2.8 },
  { tile: 'laundry', avg: '#a8a8a8', wall: '#d8d8d4', floor: '#b0b0ac', light: '#e8f0ff', glow: 0.55, depth: 3.0 },
];

/** Room behind a shopfront carrying the generated interior: its middle on the back wall, its sides folded onto the returns. */
export function room(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, top: number, o: Shop) {
  const b = d - o.depth, y = WALK + 0.02, pic = A(o.tile, o.avg, o.glow, o.light, { indoor: 0.6 });
  const P = (s: number, h: number, z: number) => k.p(f, s, h, z);
  const T3 = (s: number, h: number): [number, number, number] => [f.t[0] * s, h, f.t[1] * s];
  const uv = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  // Drivers approach from +s, so the fit-out runs on a slant from the front left to the back right.
  const A0 = d - 0.35, B1 = s1 - (s1 - s0) * 0.1;
  k.use(pic);
  k.tex([P(s0, y, A0), P(B1, y, b), P(B1, top, b), P(s0, top, A0)], uv(0.02, 0.04, 0.98, 0.96), [f.n[0], 0, f.n[1]]);
  k.tex([P(s0, y, d), P(s0, y, A0), P(s0, top, A0), P(s0, top, d)], uv(0, 0.04, 0.1, 0.96), T3(1, 0));
  k.tex([P(s1, y, b), P(s1, y, d), P(s1, top, d), P(s1, top, b)], uv(0.9, 0.04, 0.3, 0.96), T3(-1, 0));
  k.tex([P(B1, y, b), P(s1, y, b), P(s1, top, b), P(B1, top, b)], uv(0.95, 0.04, 1, 0.96), [f.n[0], 0, f.n[1]]);
  k.use(A('f_tile', o.floor, o.glow * 0.8, o.light, { indoor: 0.6 }));
  k.tex([P(s0, y, d), P(s1, y, d), P(s1, y, b), P(s0, y, b)], uv(0, 0, 1, 1), [0, 1, 0]);
  k.use(A('c_pale', o.wall, o.glow * 0.8, o.light, { indoor: 0.6 }));
  k.tex([P(s0, top, b), P(s1, top, b), P(s1, top, d), P(s0, top, d)], uv(0, 0, 1, 1), [0, -1, 0]);
  return b;
}
function inside(k: Kit, o: Shop, fn: () => void) {
  k.indoor = 0.6; k.amb = +(o.glow * 0.6).toFixed(2); k.ambCol = o.light; fn(); k.indoor = 0; k.amb = 0;
}

/** Stacked pair of front-loading washers facing +d. */
function washer(k: Kit, f: HeroFrame, s: number, d: number) {
  const steel = C('#b8bcc0', { rough: 0.3, metal: 0.6 });
  k.use(steel); k.box(f, s - 0.36, WALK, d - 0.7, s + 0.36, 2.0, d, 31);
  for (const y of [0.6, 1.5]) {
    k.use(C('#d0d4d8', { rough: 0.25, metal: 0.7 })); k.shape(f, k.oval(s, y, 0.28, 0.28, 14), d + 0.01);
    k.use(C('#20262c', { rough: 0.1 })); k.shape(f, k.oval(s, y, 0.21, 0.21, 14), d + 0.02);
    k.use(C('#30343a')); k.rect(f, s - 0.3, y + 0.32, s + 0.3, y + 0.42, d + 0.01);
  }
}

function pier(k: Kit, s0: number, s1: number, surf: HeroSurface, col: Hex) {
  k.use(surf); k.bevel(ROW, s0, -0.3, -0.6, s1, OPEN, 0.12, 0.04, 15);
  k.use(skin('cheek', '#c8c7c2', 0.22, col)); k.rect(k.side(ROW, s1 + 0.006, -0.6, 0.08, 1), 0, 0, 0.68, OPEN);
  if (k.near) { k.box(ROW, s0 - 0.05, -0.3, -0.65, s1 + 0.05, 0.6, 0.17, 31); k.box(ROW, s0 - 0.05, OPEN - 0.3, -0.65, s1 + 0.05, OPEN, 0.17, 47); }
}

export function shops(k: Kit) {
  const f = ROW, g = shift(f, 0, -ARC), L = U[4];
  if (k.far) {
    SHOPS.forEach((o, i) => k.pane(f, U[i], 0, U[i + 1], OPEN, -0.5, { room: 'shop', lit: 0.7, seed: 20 + i, frame: [0.2, 0.1], frameColor: '#c8c8c4' }));
    return;
  }
  for (let i = 0; i < 4; i++) {
    const o = SHOPS[i], a = U[i], b = U[i + 1], c = mid(i), pw = 0.4;
    const wall = lit(M.low, o.glow * 0.25, o.light, 2.5, 3);
    pier(k, i ? a - pw : 0, a + pw, wall, o.light);
    if (i === 3) pier(k, L - 0.8, L, wall, o.light);
    // Walkway and ceiling.
    const uv: Vec2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    k.use(A('walk', '#8a6a5a', o.glow * 0.6, o.light));
    k.tex([k.p(f, a, WALK, 0.15), k.p(f, b, WALK, 0.15), k.p(f, b, WALK, -ARC), k.p(f, a, WALK, -ARC)], uv, [0, 1, 0]);
    k.use(M.kerb); k.rect(f, a, -0.4, b, WALK, 0.15);
    const ceil: HeroSurface = { ...M.soffit, glow: o.glow * 0.45, glowColor: o.light };
    k.use(A('soffit', '#c8c4bc', o.glow * 0.5, o.light));
    k.tex([k.p(f, a, OPEN, 0), k.p(f, b, OPEN, 0), k.p(f, b, OPEN, -ARC), k.p(f, a, OPEN, -ARC)], uv, [0, -1, 0]);
    k.use(ceil);
    k.box(f, a - 0.15, OPEN - 0.35, -ARC, a + 0.15, OPEN, -0.6, 44);
    k.use({ ...M.lamp, glowColor: o.light }); for (const e of [-0.8, 0.8]) k.flat(f, c + e - 0.15, -1.6, c + e + 0.15, -1.3, OPEN - 0.02, true);
    k.light(k.p(f, c, OPEN - 0.6, -1.3), o.light, 0.8, 5);

    const x0 = a + (i ? 0.3 : 0.5), x1 = b - (i === 3 ? 1.0 : 0.3), top = 3.15;
    const hole: Hole = [x0, WALK, x1, top];
    const back = lit(M.low, o.glow * 0.4, o.light, 2.2, 3);
    k.use(skin('winner', '#c8c7c2', o.glow * 0.4, o.light)); k.mappedWall(g, a, 0, b, OPEN, 0, [hole]); k.use(back);
    if (!k.near) { k.use(A(o.tile, o.avg, o.glow, o.light)); k.rect(g, x0, WALK, x1, top); continue; }
    k.jambs(g, x0, WALK, x1, top, -0.2, 0, false); k.flat(g, x0, -0.2, x1, 0, top, true);
    const r0 = x0 - 0.25, r1 = x1 + 0.25, d = -0.2;
    room(k, g, r0, r1, d, top + 0.2, o);
    inside(k, o, () => {
      k.use(C(o.wall));
      for (const [p, q, r, t] of [[r0, WALK, x0, top + 0.2], [x1, WALK, r1, top + 0.2], [x0, top, x1, top + 0.2]]) k.quad(k.p(g, r, q, d), k.p(g, p, q, d), k.p(g, p, t, d), k.p(g, r, t, d));
      if (i === 3) {
        for (let j = 0; j < 2; j++) washer(k, hinge(g, x1 - 1.6 + j * 0.1, d - 1.0 - j * 0.85, 0.5, -0.86), 0, 0);
      } else if (i === 2) {
        for (let j = 0; j < 7; j++) {
          const s = x1 - 1.4 + j * 0.12, h = 1.0 + ((j * 5) % 4) * 0.15;
          k.use(T(['#6a4a2a', '#b08a48', '#2a2420', '#c8b898'][j % 4])); k.box(g, s, WALK, d - 1.4, s + 0.05, h, d - 0.6, 63);
        }
      } else if (i === 1) {
        const wood = T('#4a2a1e', { rough: 0.4 }), m = c + 0.6;
        k.use(wood); k.box(g, m - 0.8, 0.9, d - 1.5, m + 0.8, 0.98, d - 0.9, 63);
        for (const e of [-0.7, 0.62]) for (const z of [d - 1.45, d - 1.03]) k.box(g, m + e, WALK, z, m + e + 0.08, 0.9, z + 0.08, 15);
        vase(k, g, m - 0.4, 0.98, d - 1.2, '#d8dce4', 1.6); vase(k, g, m + 0.4, 0.98, d - 1.2, '#3e5a94', 1.3);
      } else {
        bistro(k, g, c + 0.5, d - 0.9, 0.4);
      }
    });
    if (i === 0) glazing(k, g, x0, WALK, x1, top, -0.1, M.frame, 2, 2.6);
    if (i === 1) glazing(k, g, x0 + 1.4, WALK, x1, top, -0.1, M.frame, 2);
    if (i === 2) { k.use(C('#202024')); k.box(g, x0, top - 0.32, -0.1, x1, top, 0.05, OUTB); k.art(g, 'sLed', x0, top - 0.32, x1, top, 0.06, 1.2, '#e8f0ff'); }
    if (i === 3) glazing(k, g, x0, WALK, x0 + 1.6, top, -0.1, M.alu, 1, 2.6);
  }
  // Closed end of the walkway beside the mosque.
  k.use(lit(M.low, 0.2, '#e8f0ff', 2.5, 3));
  const e = k.side(f, L - 0.8, -ARC, -0.6, -1); k.rect(e, 0, 0, e.len, OPEN);
  k.art(k.side(f, L, -0.6, 0.1, 1), 'roll', 0.08, 1.2, 0.62, 2.5, 0.015, 0.4);

  // Signs.
  const white = C('#b0b0ac');
  board(k, f, U[3] + 0.35, OPEN + 0.02, L - 0.35, OPEN + 0.84, 0.3, 0.5, 'sLaundry', 0.9, C('#1c2c78'), '#d0e0ff');
  // Turned a little toward the road so the face reads from the chase camera.
  const bf = hinge(f, L - 0.45, 0.3, 0.93, 0.36);
  blade(k, bf, 0, 6.75, 9.3, 0.95, 'bLaundry', 0.9, C('#7a1848'), 0.35, '#ff2c90');
  blade(k, bf, 0, 6.0, 6.75, 0.95, 'b24', 0.7, C('#1e6a48'), 0.35, '#30e080');
  { // round light box under the blade
    const s = 0, h = 5.55, r = 0.36, z = 0.85, f = bf;
    k.use(white); k.rod(k.p(f, s - 0.07, h, z), k.p(f, s + 0.07, h, z), r + 0.03, 18);
    for (const dir of [-1, 1] as const) k.disc(k.side(f, s + dir * 0.07, z - r, z + r, dir), 'disc', r, h, r, 0.01, 0.7, 18, '#a8c4ff');
    k.use(M.iron); k.box(f, s - 0.02, h, -0.05, s + 0.02, h + 0.04, z - r, 60);
  }
  k.light(k.p(f, L - 1.4, 7.4, 1.2), '#ff4098', 0.8, 3.5);
  k.light(k.p(f, L - 1.4, 5.0, 1.4), '#80a8ff', 0.7, 4);

  board(k, f, U[2] + 0.5, OPEN - 0.25, U[3] - 0.3, OPEN + 0.68, 0.12, 0.3, 'sFrames', 0.35, white, '#eef2ff');
  blade(k, f, U[2], 4.3, 5.7, 0.72, 'bFrames', 0.5, white, 0.5);
  k.light(k.p(f, U[2] + 0.6, 5.0, 1.5), '#c8dcff', 0.6, 4);

  board(k, g, mid(1) - 1.9, 3.18, mid(1) + 1.9, 3.68, 0, 0.08, 'sFurn', 1.0, T('#3a2a20'), '#ffd8a0');

  k.art(f, 'sCafe', 0.9, OPEN + 0.32, U[1] - 0.5, OPEN + 1.3, 0.02, 0.3, '#fff0e0');
  awning(k, f, 0.85, U[1] - 0.48, OPEN + 0.25, 1.05, 0.62, Fab('#a8242c', { glow: 0.12, glowColor: '#ffd0b0' }), 0.28, 0.05, false, C('#d8d8d4'), ['canvas', 'valance', 0.35]);
  for (const s of [0.4, U[1]]) blade(k, hinge(f, s, 0.36, 0.95, 0.3), 0, 6.6, 9.0, 0.6, 'banner', 0.25, C('#225a38'), 0.25);

  if (!k.near) return;
  for (const [s, t] of [[L - 1.5, 'roll'], [U[3] - 0.9, 'standee']] as const) {
    const q = hinge(f, s, -1.5, 0.5, -0.86), h = t === 'roll' ? 1.8 : 1.2;
    k.use(C('#303034')); k.box(q, -0.35, WALK, -0.05, 0.35, WALK + h, 0, 62); k.art(q, t, -0.33, WALK + 0.1, 0.33, WALK + h - 0.02, 0, 0.45);
  }
  for (const e of [-0.4, 0.8]) { k.use(M.iron); k.rod(k.p(f, mid(0) + e, SILL - 0.3, 0), k.p(f, mid(0) + e, SILL - 0.2, 0.5), 0.02, 4); k.box(f, mid(0) + e - 0.1, SILL - 0.28, 0.45, mid(0) + e + 0.1, SILL - 0.18, 0.6, 63); }
  // Clutter in the walkway.
  bin(k, f, U[1] - 0.75, -0.75); bin(k, f, U[1] + 0.8, -0.8, '#44584a'); bin(k, f, U[2] + 1.6, -0.8);
  plant(k, f, U[1] + 0.9, -1.9, 1, 0, 0.9); plant(k, f, 0.9, -1.9, 0, 1);
  k.use(C('#303034')); k.box(f, U[2] + 0.7, WALK, -1.3, U[2] + 0.76, 1.9, -0.7, 63);
  k.art(k.side(f, U[2] + 0.76, -1.3, -0.7, 1), 'standee', 0.02, 1.0, 0.58, 1.88, 0.01, 0.4);
  k.art(f, 'samples', U[3] - 0.3, 1.3, U[3] + 0.3, 2.6, 0.13, 0.3);
  // A-frame menu by the cafe.
  k.use(C('#2a2a2a')); k.box(f, U[1] - 1.0, WALK, -1.4, U[1] - 0.95, 1.2, -0.9, 63);
  k.use(C('#c8c0b0', { glow: 0.2 })); k.rect(k.side(f, U[1] - 0.95, -1.4, -0.9, 1), 0.06, 0.5, 0.44, 1.1, 0.01);
}
