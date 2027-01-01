// The Canning Lane side and the stair tower behind the first bay.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { hinge } from './kit';
import type { Hole, Kit } from './kit';
import { BAYS, FLOOR, GABLE, STEEL, art, bulb, dark, hash, inner, paint, plaster, trimOf, win, wood, worn } from './look';
import { blockSign, cctv, cornice, downpipe, pilaster, streetPlate, window } from './parts';
import { DEPTH, EAVE, F2, RIDGE, ROW } from './plan';
import { endWall, fin, range } from './roof';
import { LOW } from './row';

const RAIL = { mat: 'steel-dark', tint: '#4a4c4e', rough: 0.6 } as const;

export function west(k: Kit) {
  const b = BAYS[0], wall = plaster(b.wall, 0.35), trim = trimOf(b.wall), r = hash(50);
  // s runs from the rear (0) to the river corner (DEPTH)
  const f = hinge(ROW.f, 0, -DEPTH, Math.PI / 2), L = DEPTH;
  // the gable parapet runs level from the ridge back to the tower
  const crest = LOW(RIDGE) + 0.35;
  k.use(wall);
  k.polyT([k.p(f, L, EAVE, 0), k.p(f, L - RIDGE, crest, 0), k.p(f, 0, crest, 0), k.p(f, 0, EAVE, 0)], [f.n[0], 0, f.n[1]]);
  tower(k);
  if (!k.far) {
    k.use(trim); k.box(f, L - TQ, crest - 0.1, -0.3, L - RIDGE, crest + 0.05, 0.06, 19);
    k.bar(f, L, EAVE, L - RIDGE, crest, 0.16, -0.3, 0.06);
    k.use(wall); k.side(ROW.f, 0.3, EAVE, crest, -TQ, -RIDGE, 1);
    k.polyT([k.p(ROW.f, 0.3, EAVE, 0), k.p(ROW.f, 0.3, crest, -RIDGE), k.p(ROW.f, 0.3, EAVE, -RIDGE)], [ROW.f.t[0], 0, ROW.f.t[1]]);
  }
  if (!k.near) {
    k.use(wall); k.rect(f, 0, -0.4, L, EAVE, 0);
    if (!k.far) {
      k.use(RAIL); k.box(f, L - 11, F2 - 0.2, 0, L - 7.5, F2, 1.4, 61);
      k.quad(k.p(f, L - 16, 0, 1.4), k.p(f, L - 11, F2, 1.4), k.p(f, L - 11, F2, 0), k.p(f, L - 16, 0, 0));
      k.pane(f, L - 3.6, 0, L - 2.3, 3, 0.03, { room: 'cafe', lit: 0.8, kelvin: 2800 });
    }
    return;
  }
  const side: Hole = [L - 3.6, -0.3, L - 2.3, 3.0], door: Hole = [L - 9.6, F2, L - 8.6, F2 + 2.3], w2: Hole = [L - 13.2, F2 + 0.9, L - 12.2, F2 + 2.3], w3: Hole = [L - 3.6, F2 + 0.9, L - 2.5, F2 + 2.3];
  k.use(wall); k.wall(f, 0, -0.4, L, EAVE, 0, [side, door, w2, w3]);
  k.use(worn(wall, 0.7)); k.wall(f, 0, -0.4, L, 0.7, 0.01, [side]);
  // side entrance lined with the pink mural
  k.use(worn(wall, 0.5)); k.reveal(f, side[0], 0, side[2], side[3], -1.2, 0);
  k.use(art('mpink', 0.25, { indoor: 0.8, glowColor: '#ffe0e8' }));
  k.side(f, side[0] + 0.02, 0.05, side[3], -1.2, -0.05, 1); k.side(f, side[2] - 0.02, 0.05, side[3], -1.2, -0.05, -1);
  k.use(FLOOR); k.flat(f, side[0], side[2], -1.2, 0.1, 0.05);
  k.pane(f, side[0], 0, side[2], side[3], -1.2, { room: 'cafe', lit: 1, kelvin: 2800, seed: 12, reflect: 0.1, depth: 5 });
  k.use(wood('#26262c')); k.box(f, side[0], 2.6, -1.2, side[2], 2.68, -1.1, 49);
  k.lamp(k.p(f, (side[0] + side[2]) / 2, 2.7, -0.6), '#ffd0b0', 1, 4);
  k.use(inner('plaster', '#806070')); k.flat(f, side[0], side[2], -1.2, 0, side[3] - 0.01, true);
  k.use(STEEL); k.box(f, L - 5.0, 0.8, 0, L - 4.1, 2.15, 0.05, 61);
  k.use(art('poster', 0.3)); k.rect(f, L - 4.95, 0.85, L - 4.15, 2.1, 0.06);
  streetPlate(k, f, L - 2.9, 3.25, 0, 'CANNING LANE');
  cctv(k, f, L - 0.8, 3.5, 0); cctv(k, ROW.f, 0.3, 3.5, 0);
  k.use(trim); cornice(k, f, L - 7, L, F2 - 0.3, 0, 0.7);
  pilaster(k, f, L - 0.25, 0.5, F2, EAVE - 0.2, 0, wall, trim);
  blockSign(k, f, L - 4.8, F2 + 2.9, 0);
  // conduit
  k.use(paint('#8a9a94')); k.tube([k.p(f, 1, F2 + 2.6, 0.04), k.p(f, L - 5.6, F2 + 2.6, 0.04), k.p(f, L - 5.6, crest - 0.3, 0.04)], 0.025, 4);
  k.use(paint('#a8aca8')); k.box(f, L - 5.75, F2 + 2.45, 0, L - 5.45, F2 + 2.75, 0.12, 61);
  window(k, f, w3[0], w3[1], w3[2], w3[3], 0, wall, '#e6dccb', win(r, 0, 'home'), r, { closed: true, rec: 0.2 });
  window(k, f, w2[0], w2[1], w2[2], w2[3], 0, wall, '#e6dccb', win(r, 0.5, 'home'), r, { open: 0.3 });
  // stair door
  k.use(wall); k.reveal(f, door[0], door[1], door[2], door[3], -0.2, 0);
  k.pane(f, door[0], door[1], door[2], door[3], -0.2, win(r, 0.5, 'home'));
  k.use(wood('#e6dccb')); k.box(f, door[0] + 0.47, door[1], -0.2, door[0] + 0.53, door[3], -0.13, 13); k.box(f, door[0], door[1], -0.2, door[2], door[1] + 0.9, -0.14, 17);
  stair(k, f, L - 16.2, L - 10.8, L - 7.6);
  // service door under the landing and a meter box
  k.use(paint('#7a9a90')); k.box(f, L - 9.8, 0, 0, L - 8.8, 2.2, 0.04, 29);
  k.use(paint('#b0b4b0', 0.6)); k.box(f, L - 6.9, 1.0, 0, L - 6.2, 1.9, 0.2, 61);
  k.use(paint('#8a9a94')); k.tube([k.p(f, L - 6.55, 1.9, 0.06), k.p(f, L - 6.55, F2 + 2.6, 0.06)], 0.03, 4);
  downpipe(k, f, L - 0.75, 0, EAVE - 0.2, 0.1, dark(b.wall, 0.95));
}

function stair(k: Kit, f: HeroFrame, a: number, m: number, z: number) {
  const W = 1.4, n = 20, P = (s: number, h: number, d: number) => k.p(f, s, h, d);
  k.use({ mat: 'concrete', tint: '#8a8884', wear: 0.5 }); k.box(f, m, F2 - 0.18, 0, z, F2, W, 61);
  k.use(RAIL);
  for (let i = 0; i < n; i++) { const s = a + ((m - a) * i) / n, h = (F2 * (i + 1)) / n; k.box(f, s, h - 0.05, 0.15, s + (m - a) / n + 0.03, h, W - 0.1, 53); }
  for (const d of [0.15, W - 0.1]) {
    const t: Vec3 = [f.n[0], 0, f.n[1]];
    k.quadT(P(a, -0.1, d), P(m, F2 - 0.3, d), P(m, F2, d), P(a, 0.2, d), t); k.quadT(P(a, -0.1, d), P(m, F2 - 0.3, d), P(m, F2, d), P(a, 0.2, d), [-t[0], 0, -t[2]]);
  }
  // raking props under the landing
  k.rod(P(z - 0.2, F2 - 0.18, W - 0.15), P(z - 0.6, 0, 0.3), 0.07, 6); k.rod(P(m + 0.2, F2 - 0.18, W - 0.15), P(m + 0.6, 0, 0.3), 0.07, 6);
  k.rod(P(z - 0.2, F2 - 0.18, W - 0.15), P(z - 0.2, 0, W - 0.15), 0.07, 6);
  for (let j = 1; j <= 6; j++) {
    const h = j * 0.17, rr = j === 6 ? 0.03 : 0.012;
    k.tube([P(a, h + 0.1, W - 0.05), P(m, F2 + h, W - 0.05), P(z - 0.05, F2 + h, W - 0.05), P(z - 0.05, F2 + h, 0)], rr, 4);
  }
  for (let i = 0; i <= 4; i++) { const t = i / 4; k.rod(P(a + (m - a) * t, F2 * t, W - 0.05), P(a + (m - a) * t, F2 * t + 1.05, W - 0.05), 0.025, 4); }
  for (const s of [m + 1.6, z - 0.05]) k.rod(P(s, F2, W - 0.05), P(s, F2 + 1.05, W - 0.05), 0.025, 4);
  k.use(art('kk', 0.6)); k.rect(f, m + 0.3, F2 + 0.3, z - 0.3, F2 + 0.95, W);
  k.use(art('mchup', 0.2)); k.quad(k.p(f, a + 1.2, F2 * 1.2 / (m - a) + 0.4, W), k.p(f, m - 0.2, F2 + 0.25, W), k.p(f, m - 0.2, F2 + 0.8, W), k.p(f, a + 1.2, F2 * 1.2 / (m - a) + 0.95, W));
}

/** Four-storey tower rising behind the first bay. */
const TQ = 12.5;
function tower(k: Kit) {
  const f = ROW.f, s0 = 0.05, s1 = 7.0, q0 = TQ, q1 = DEPTH - 0.05, top = 17.2, mid = (q0 + q1) / 2;
  const mint: HeroSurface = { ...plaster(BAYS[0].wall, 0.35), glow: 0.1, glowColor: '#80f0a0' }, P = (q: number) => top + 0.5 * (q < mid ? q - q0 : q1 - q);
  k.use(mint); k.box(f, s0, 7, -q1, s1, top, -q0, 11);
  endWall(k, f, s0, q0, mid, q1, 7, P, -1, GABLE); endWall(k, f, s1, q0, mid, q1, top, P, 1, mint);
  range(k, f, s0 - 0.3, s1 + 0.3, mid, q1 + 0.3, P, 4, BAYS[0].wall, -(q0 - 0.5), q0);
  const g = hinge(f, s0, -q1, Math.PI / 2), c = (s0 + s1) / 2;
  const grille = (q: HeroFrame, s: number, h: number, lit: number, d = 0) => {
    k.pane(q, s - 0.7, h, s + 0.7, h + 1.4, d + 0.03, { room: 'home', lit, kelvin: 2800, seed: 31, bars: [4, 4], frameColor: '#e0dcd4', reflect: 0.5 });
    if (!k.near) return;
    k.use(wood('#e0dcd4'));
    for (let i = 0; i <= 4; i++) { k.box(q, s - 0.73 + i * 0.35, h, d, s - 0.67 + i * 0.35, h + 1.4, d + 0.1, 13); k.box(q, s - 0.7, h + i * 0.35 - 0.03, d, s + 0.7, h + i * 0.35 + 0.03, d + 0.1, 49); }
  };
  grille(f, c - 0.3, 12.9, 0.4, -q0); grille(g, 2.2, 12.9, 0);
  if (k.near) {
    downpipe(k, f, s1 - 0.5, 9, top - 0.3, -q0 + 0.1, dark(BAYS[0].wall, 0.95), 0.45);
    k.light(k.p(f, c, 11.5, -q0 + 1.5), '#90f0b0', 1.4, 10, [-f.n[0] * 0.4, 1, -f.n[1] * 0.4], 1.0);
  }
}

/** Return wall where the wing steps back. */
export function step(k: Kit) {
  endWall(k, ROW.f, ROW.len, 0, RIDGE, DEPTH, -0.4, LOW, 1, plaster(BAYS[8].wall, 0.4), 0.8);
  fin(k, ROW.f, ROW.len - 0.15, RIDGE, DEPTH, LOW, '#d0ccc4', 0.85);
  if (!k.near) return;
  const g = hinge(ROW.f, ROW.len, 0, -Math.PI / 2), r = hash(60);
  k.use(trimOf(BAYS[8].wall)); cornice(k, g, 0, 7.4, F2 - 0.3, 0, 0.7);
  k.use(bulb('#ffc080', 1.5)); k.box(g, 3.4, 3.0, 0, 3.6, 3.25, 0.15, 61);
  k.light(k.p(g, 3.5, 3.1, 0.5), '#ffc080', 0.6 + r.range(0, 0.2), 4);
  k.use(art('m3', 0.6)); k.rect(g, 3.0, 1.0, 4.0, 2.65, 0.06);
  k.use(STEEL); k.box(g, 2.95, 0.95, 0, 4.05, 2.7, 0.05, 61);
}
