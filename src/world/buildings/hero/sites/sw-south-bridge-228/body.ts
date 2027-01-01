// Gable wall over the mosque forecourt, the chamfered corner with its balcony, the Pagoda Street side and the roofs.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { balustrade, cornice, course, finial, pilaster, window } from './front';
import { F, OUTB, ROW, W, shift } from './kit';
import type { Hole, Kit } from './kit';
import { A, C, M, P, skin, WALL, lit } from './look';
import { ARC, CHAMFER, GABLE, GLEN, GPROF, GTOP, OPEN, PAGODA, ROWS, SILL, TOP, U } from './plan';
import { WALK, plant } from './props';

function gable(k: Kit) {
  const f = GABLE, L = f.len, box: Hole = [0, 0, GLEN, GTOP];
  const prof = GPROF.map(([s, h], i): [number, number] => [i === GPROF.length - 1 ? L : s, h]);
  const surf = k.far ? C('#a8a8a6', { glow: 0.03, glowColor: '#e4e8ff' }) : skin('gable', '#b4b4b2', 0.2, '#e8e4f0');
  k.use(surf);
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, ha] = prof[i], [b, hb] = prof[i + 1];
    k.mapped(f, [[a, 0], [b, 0], [b, hb], [a, ha]], 0, box);
  }
  k.use(M.rear); k.rect(f, 0, -0.5, L, 0);
  // Inner face and coping of the parapet.
  k.skyline(f, prof, TOP - 0.4, 0.3, -0.01);
  if (k.far) return;
  k.use(P('#b0b0ac'));
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, ha] = prof[i], [b, hb] = prof[i + 1];
    k.bar(f, a, ha - 0.08, b, hb - 0.08, 0.18, -0.02, 0.08);
  }
  for (const y of [6.6, 10.4]) {
    k.use(P('#b8b8b4')); k.box(f, 7.1, y - 0.06, 0, 8.1, y + 0.66, 0.06, 60);
    k.use(A('vent', '#888888', 0.03)); k.rect(f, 7.15, y, 8.05, y + 0.6, 0.04);
  }
}

function chamfer(k: Kit) {
  const f = CHAMFER, L = f.len, c = L / 2, trim = lit(M.trim, 0.08, '#ffe6cc');
  const holes = ROWS.map(([y0, y1]): Hole => [c - 1.5, y0, c + 1.5, y1]);
  if (k.far) { k.use(C(WALL)); k.rect(f, 0, 0, L, TOP + 1); return; }
  k.use(lit(M.wall, 0.09, '#ffe6cc')); k.wall(f, 0, OPEN, L, TOP, 0, holes);
  holes.forEach((h, r) => window(k, f, h, 4, r ? undefined : { cols: [1, 2], room: 0, glow: 0.15 }));
  course(k, f, 0, L, trim); cornice(k, f, 0, L); balustrade(k, f, 0.8, L - 0.8);
  for (const s of [0.45, L - 0.45]) { pilaster(k, f, s, 0.4, trim); finial(k, f, s); }
  // Balcony on curved brackets.
  const a = 1.0, b = L - 1.0, pr = 1.3, y = SILL - 0.1;
  k.use(trim); k.bevel(f, a, y - 0.3, 0, b, y, pr, 0.3, 61);
  k.box(f, a + 0.3, y, pr - 0.18, b - 0.3, y + 0.95, pr, 63);
  for (const s of [a, b - 0.18]) k.box(f, s, y, 0, s + 0.18, y + 0.95, pr - 0.3, 63);
  for (const e of [0, 1]) {
    const s0 = e ? b : a, s1 = e ? b - 0.3 : a + 0.3;
    k.quadT(k.p(f, s0, y, pr - 0.3), k.p(f, s1, y, pr), k.p(f, s1, y + 0.95, pr), k.p(f, s0, y + 0.95, pr - 0.3), [f.n[0], 0, f.n[1]]);
  }
  k.box(f, a + 0.25, y + 0.95, pr - 0.24, b - 0.25, y + 1.07, pr + 0.06, 63);
  for (const s of [a + 0.5, b - 0.5]) {
    const g = k.side(f, s, 0, pr - 0.1, 1);
    k.slab(g, [[0, y - 1.6], [0.25, y - 1.6], [0.5, y - 0.9], [pr - 0.1, y - 0.3], [0, y - 0.3]], -0.15, 0.15);
  }
  k.use(A('leaf', '#4a6a34', 0.08, '#ffe6cc', { mat: 'foliage' }));
  k.rect(f, a + 0.3, y + 0.9, b - 0.3, y + 1.6, pr - 0.3);
  if (k.near) for (let i = 0; i < 5; i++) plant(k, f, a + 0.7 + i * ((b - a - 1.4) / 4), pr - 0.5, i % 2 ? 2 : 0, i, 0.9, y + 0.5);
  // Recessed entrance below.
  k.use(lit(M.low, 0.12, '#ffd8a8', 2.5, 3));
  k.box(f, 0, -0.3, -0.6, 0.8, OPEN, 0.1, 15);
  const g = shift(f, 0, -ARC);
  k.rect(g, 0.5, 0, L - 0.6, OPEN);
  k.pane(g, 1.5, WALK, L - 1.2, 3.1, 0.03, { room: 'cafe', lit: 0.6, kelvin: 3000, seed: 41, bars: [3, 1] });
  k.use({ ...M.floor, glow: 0.25, glowColor: '#ffd8a8' }); k.flat(f, 0, -ARC, L, 0.1, WALK);
  k.use(M.kerb); k.rect(f, 0, -0.4, L, WALK, 0.1);
  const wedge = (h: number, down: boolean) => k.polyT([k.p(f, L, h, 0), k.p(f, L, h, -ARC), k.p(ROW, 0, h, -ARC)], [0, down ? -1 : 1, 0]);
  wedge(WALK, false);
  k.use({ ...M.soffit, glow: 0.3, glowColor: '#ffd8a8' }); k.flat(f, 0, -ARC, L, 0, OPEN, true); wedge(OPEN, true);
  k.use(lit(M.low, 0.12, '#ffd8a8', 2.5, 3));
  k.quadT(k.p(g, L - 0.6, 0), k.p(ROW, 0, 0, -ARC), k.p(ROW, 0, OPEN, -ARC), k.p(g, L - 0.6, OPEN), [ROW.n[0], 0, ROW.n[1]]);
}

function pagoda(k: Kit) {
  const f = PAGODA, L = f.len, n = 4, w = L / n;
  if (k.far) { k.use(C(WALL)); k.rect(f, 0, 0, L, TOP + 1); return; }
  const holes: Hole[] = [];
  for (let i = 0; i < n; i++) for (const [y0, y1] of ROWS) holes.push([(i + 0.5) * w - 1.3, y0, (i + 0.5) * w + 1.3, y1]);
  k.use(lit(M.wall, 0.08, '#ffd8b0')); k.wall(f, 0, OPEN, L, TOP, 0, holes);
  for (const h of holes) {
    k.use(M.reveal); k.reveal(f, ...h, -0.25, 0);
    k.use(A('win4', '#8a8c8e', 0.05, '#e4e8ff')); k.rect(f, ...h, -0.25);
  }
  const trim = lit(M.trim, 0.08, '#ffd8b0');
  course(k, f, 0, L, trim); cornice(k, f, 0, L);
  for (let i = 0; i <= n; i++) { k.use(trim); k.box(f, Math.max(0, i * w - 0.35), -0.3, -0.5, Math.min(L, i * w + 0.35), TOP + 1.2, 0.2, 31); }
  k.use(trim); k.box(f, 0, TOP, -0.3, L, TOP + 1, 0, 19);
  const g = shift(f, 0, -ARC);
  k.use(lit(M.low, 0.1, '#ffd0a0', 2.5, 4)); k.rect(g, 0, 0, L + 1, OPEN);
  for (let i = 0; i < n; i++) k.pane(g, i * w + 0.6, WALK, (i + 1) * w - 0.6, 3.1, 0.03, { room: 'shop', lit: i % 2 ? 0.5 : 0.2, kelvin: 3200, seed: 50 + i, bars: [3, 1] });
  k.use({ ...M.floor, glow: 0.2, glowColor: '#ffd0a0' }); k.flat(f, 0, -ARC, L, 0.1, WALK);
  k.use({ ...M.soffit, glow: 0.25, glowColor: '#ffd0a0' }); k.flat(f, 0, -ARC, L, 0, OPEN, true);
  k.use(M.rear); k.rect(k.side(f, 0.3, -ARC, 0, 1), 0, 0, ARC, OPEN);
}

function roof(k: Kit) {
  const ring: Vec2[] = [W(0, -0.2), W(18.7, -0.2), W(17.6, -18.6), W(6.3, -18.6), W(1.2, -24.6), W(-3.9, -24.5), W(-3.1, -5.8)];
  k.use(M.roof); k.cap(ring, TOP - 0.2);
  // Pitched roof behind the gable.
  const P3 = (u: number, h: number, v: number): Vec3 => k.p(ROW, u, h, v);
  const e0 = 12.6, e1 = 15.7, e2 = 12.9, u0 = 6.5, u1 = 17.9;
  k.use(M.tile);
  k.quadT(P3(u0, e0, -1.2), P3(u1 + 0.8, e0, -1.2), P3(u1 + 0.4, e1, -7.6), P3(u0, e1, -7.6), [0, 1, 0]);
  k.quadT(P3(u0, e2, -14), P3(u1, e2, -14), P3(u1 + 0.4, e1, -7.6), P3(u0, e1, -7.6), [0, 1, 0]);
  k.use(M.rear);
  k.polyT([P3(u0, TOP - 0.2, -1.2), P3(u0, e1, -7.6), P3(u0, TOP - 0.2, -14)], [-ROW.t[0], 0, -ROW.t[1]]);
  k.quad(P3(u1, TOP - 0.2, -14), P3(u0, TOP - 0.2, -14), P3(u0, e2, -14), P3(u1, e2, -14));
  // Back of the front parapet.
  k.quad(P3(U[4], TOP - 0.2, -0.3), P3(0, TOP - 0.2, -0.3), P3(0, TOP + 0.1, -0.3), P3(U[4], TOP + 0.1, -0.3));
  // Rear walls.
  const rear: [number, number][] = [[17.78, -18.77], [6.35, -18.81], [1.21, -24.78], [-4.03, -24.62]];
  for (let i = 0; i + 1 < rear.length; i++) {
    const g: HeroFrame = F(...rear[i], ...rear[i + 1]);
    k.use(M.rear); k.rect(g, 0, -0.5, g.len, TOP + 0.4);
    k.quad(k.p(g, g.len, TOP - 0.2, -0.2), k.p(g, 0, TOP - 0.2, -0.2), k.p(g, 0, TOP + 0.4, -0.2), k.p(g, g.len, TOP + 0.4, -0.2));
    if (k.far) continue;
    for (let s = 1.5; s < g.len - 1.5; s += 4) for (const y of [6, 9.6]) k.pane(g, s, y, s + 1.4, y + 1.6, 0.03, { room: 'home', lit: (s + y) % 3 < 1 ? 0.4 : 0, seed: Math.round(s * 10 + y), bars: [2, 2], blind: 0.4 });
  }
  if (k.near) { k.use(M.ac); k.box(ROW, 1, TOP - 0.2, -12, 4, TOP + 1.6, -8); k.box(ROW, 9, TOP - 0.2, -17.5, 12, TOP + 0.8, -16); }
}

export function body(k: Kit) { gable(k); chamfer(k); pagoda(k); roof(k); }
